import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToYmd,
  assignLeadsRoundRobin,
  authenticateUser,
  buildDhakaFollowUpIso,
  buildSafeExternalUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  carryOverPendingLeads,
  clampDateToDhakaToday,
  convertBengaliDigitsToEnglish,
  normalizeWhatsAppPhone,
  openWhatsAppChat,
  WHATSAPP_WINDOW_NAME,
  computeAgentPerformance,
  computeDashboardMetrics,
  computeDaysRemaining,
  computeEffectiveRenewalStatus,
  computeFinalDailySummary,
  computeKawsarPostStats,
  createManualPaidCustomer,
  createPaidCustomerFromLead,
  sanitizePaidPackageName,
  deduplicateSameDayCallLogs,
  detectDeviceClockAhead,
  doesPhoneMatchSearch,
  doesRecordMatchAgent,
  doesRecordMatchCollector,
  filterAdminDistributionLeads,
  filterAgentAssignedQueueLeads,
  filterAgentBootstrapLeads,
  filterAgentWorkspaceLeads,
  filterCollectorTodayLeads,
  filterTodayCallLogs,
  filterTodayDuplicateAttempts,
  filterTodayLeads,
  filterTodayPosts,
  findDuplicateLead,
  findDuplicatePost,
  findExistingTodayCallLog,
  coerceLeadDateCandidate,
  formatDateRangeLabel,
  formatDateTime,
  formatLeadAddedOnLabel,
  formatShortDate,
  formatTime,
  generateDailyReportCsv,
  generateFinalDailySummaryCsv,
  generatePaidCustomersCsv,
  getActiveAgents,
  getAgentTodayCallLogs,
  getCopyablePhoneNumber,
  getDhakaDateString,
  getDhakaFollowUpFields,
  getDueRenewalCustomers,
  getLeadCollectedYmd,
  getNextDayYmd,
  getNextRoundRobinAgent,
  getScheduledFollowUps,
  isLeadActiveInAgentWorkspace,
  isLeadCarriedOver,
  isLeadFromHistoricalSheet,
  isPreviousDayLead,
  isTimestampToday,
  isValidPostUrl,
  normalizeBdPhone,
  normalizeFacebookUrl,
  normalizePhoneNumber,
  normalizePostUrl,
  normalizeVehicleType,
  PAID_PACKAGE_PRESETS,
  REPEAT_SELLER_TAG,
  appendRepeatSellerNote,
  hasRepeatSellerTag,
  isRepeatSellerOverrideActive,
  parseCsvLeads,
  parseDateToYmd,
  reconcileConfirmedOrders,
  reconcileConfirmedOrdersFromCallsAndPaid,
  removeRepeatSellerNoteTag,
  renewPaidCustomer,
  resolveLeadCollectionDateRaw,
  resolvePhoneInputPaste,
  resolveSearchInputPaste,
  updateLeadDetails,
  updatePaidCustomerDetails,
  upsertTodayCallLogInList,
} from './leadLogic';
import { DATA_COLLECTORS, DEMO_USERS } from '../data/seedData';
import { authenticateServerTeamUser } from '../server/teamUsers';
import { CALL_STATUSES, CallLog, ContentPost, DuplicateAttempt, Lead, PaidCustomer, User, VEHICLE_TYPES } from '../types';

const mockAgents: User[] = [
  { id: 'a1', name: 'Tanjin', email: 'tanjin@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'TJ' },
  { id: 'a2', name: 'Kathy', email: 'kathy@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'KT' },
  { id: 'a3', name: 'Tania', email: 'tania@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'TN' },
  { id: 'a4', name: 'Shanaz', email: 'shanaz@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'SH' },
  { id: 'a5', name: 'Sizon', email: 'sizon@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'SZ' },
  { id: 'a6', name: 'Sakib', email: 'sakib@runbd.com', password: '123', role: 'agent', title: 'Agent', avatarInitials: 'SK' },
];

const existingLeads: Lead[] = [
  {
    id: 'L-1',
    customerName: 'Rafiqul Islam',
    phone: '01711223344',
    rawPhone: '+8801711223344',
    facebookLink: 'https://www.facebook.com/rafiqul.islam.bd/',
    normalizedFacebookLink: 'facebook.com/rafiqul.islam.bd',
    notes: 'Interested in wholesale',
    collectorId: 'c1',
    collectorName: 'Collector 1',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    status: 'Order Confirmed',
    followUpAt: null,
    lastCallNotes: 'Confirmed 5 units',
    createdAt: '2026-11-17T08:00:00.000Z',
    updatedAt: '2026-11-17T09:00:00.000Z',
  },
];

test('normalizeBdPhone treats +8801, 8801, 0088, +88, and 01 as identical canonical 01XXXXXXXXX', () => {
  assert.equal(normalizeBdPhone('+8801711223344'), '01711223344');
  assert.equal(normalizeBdPhone('8801711223344'), '01711223344');
  assert.equal(normalizeBdPhone('008801711223344'), '01711223344');
  assert.equal(normalizeBdPhone('0088 01711-223344'), '01711223344');
  assert.equal(normalizeBdPhone('01711223344'), '01711223344');
  assert.equal(normalizeBdPhone('+88 01711-223344'), '01711223344');
  assert.equal(normalizeBdPhone('881711223344'), '01711223344');
  assert.equal(normalizeBdPhone('1711223344'), '01711223344');
  assert.equal(normalizeBdPhone('01211223344'), null); // invalid BD operator prefix 012
  assert.equal(normalizeBdPhone('12345'), null);
});

test('normalizeFacebookUrl standardizes protocol, repeated subdomains, permalinks, and trailing slashes', () => {
  assert.equal(
    normalizeFacebookUrl('https://www.facebook.com/Rafiqul.Islam.BD/?ref=bookmarks'),
    'facebook.com/rafiqul.islam.bd'
  );
  assert.equal(
    normalizeFacebookUrl('http://m.facebook.com/rafiqul.islam.bd/'),
    'facebook.com/rafiqul.islam.bd'
  );
  assert.equal(
    normalizeFacebookUrl('https://www.m.facebook.com/rafiqul.islam.bd/?mibextid=ZbWKwL'),
    'facebook.com/rafiqul.islam.bd'
  );
  assert.equal(
    normalizeFacebookUrl('https://facebook.com/profile.php?id=10008452100&sk=about'),
    'facebook.com/profile.php?id=10008452100'
  );
  assert.equal(
    normalizeFacebookUrl('https://www.facebook.com/permalink.php?story_fbid=998877&id=112233&ref=share'),
    'facebook.com/permalink.php?story_fbid=998877&id=112233'
  );
});

test('findDuplicateLead detects duplicates by normalized phone or normalized Facebook URL', () => {
  const phoneDup = findDuplicateLead(existingLeads, '8801711223344', 'https://facebook.com/someone.else');
  assert.equal(phoneDup?.matchedBy, 'phone');
  assert.equal(phoneDup?.lead.id, 'L-1');

  const fbDup = findDuplicateLead(existingLeads, '01819998877', 'http://m.facebook.com/rafiqul.islam.bd');
  assert.equal(fbDup?.matchedBy, 'facebook');
  assert.equal(fbDup?.lead.id, 'L-1');

  const unique = findDuplicateLead(existingLeads, '01911002233', 'https://facebook.com/unique.person');
  assert.equal(unique, null);
});

test('parseCsvLeads validates rows, catches existing and intra-batch duplicates', () => {
  const csv = [
    'Name,Phone,Facebook_Link',
    'New Customer 1,+8801812345678,https://facebook.com/new.cust1',
    'Duplicate Existing,01711223344,https://facebook.com/other',
    'Duplicate Batch,8801812345678,https://facebook.com/new.cust2',
    'Invalid Phone,011999,https://facebook.com/bad.phone',
    'New Customer 2,01912345678,https://facebook.com/new.cust2',
  ].join('\n');

  const preview = parseCsvLeads(csv, existingLeads);
  assert.equal(preview.length, 5);
  assert.equal(preview[0].status, 'valid');
  assert.equal(preview[1].status, 'duplicate');
  assert.equal(preview[2].status, 'duplicate');
  assert.equal(preview[3].status, 'invalid');
  assert.equal(preview[4].status, 'valid');
});

test('assignLeadsRoundRobin distributes equally across 6 agents and respects autoAssign toggle', () => {
  const batch = Array.from({ length: 8 }, (_, i) => ({
    id: `N-${i}`,
    customerName: `Customer ${i}`,
    phone: `0171000000${i}`,
    rawPhone: `0171000000${i}`,
    facebookLink: '',
    normalizedFacebookLink: '',
    notes: '',
    collectorId: 'collector-farhan',
    collectorName: 'Farhan',
    status: 'Pending' as const,
    followUpAt: null,
    lastCallNotes: '',
    createdAt: '2026-11-17T10:00:00.000Z',
    updatedAt: '2026-11-17T10:00:00.000Z',
  }));

  const { assignedLeads, nextIndex } = assignLeadsRoundRobin(batch, mockAgents, 0, true);
  assert.deepEqual(
    assignedLeads.map((l) => l.assignedAgentName),
    ['Tanjin', 'Kathy', 'Tania', 'Shanaz', 'Sizon', 'Sakib', 'Tanjin', 'Kathy']
  );
  assert.equal(nextIndex, 2);

  const disabled = assignLeadsRoundRobin(batch.slice(0, 2), mockAgents, 2, false);
  assert.equal(disabled.assignedLeads[0].assignedAgentId, null);
  assert.equal(disabled.nextIndex, 2);
});

test('computeDashboardMetrics and computeAgentPerformance calculate conversion rate accurately', () => {
  const now = new Date('2026-11-17T12:00:00.000Z');
  const logs: CallLog[] = [
    {
      id: 'CL-1',
      leadId: 'L-1',
      customerName: 'Rafiqul Islam',
      phone: '01711223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Done',
      followUpAt: null,
      timestamp: '2026-11-17T09:00:00.000Z',
    },
  ];
  const metrics = computeDashboardMetrics(
    existingLeads,
    logs,
    { preset: 'all', startDate: '', endDate: '' },
    now
  );
  assert.equal(metrics.totalLeads, 1);
  assert.equal(metrics.orderConfirmedCount, 1);
  assert.equal(metrics.conversionRate, 100);

  const perf = computeAgentPerformance(
    mockAgents,
    existingLeads,
    logs,
    { preset: 'all', startDate: '', endDate: '' },
    now
  );
  assert.equal(perf[0].agentName, 'Tanjin');
  assert.equal(perf[0].conversions, 1);
  assert.equal(perf[0].successRate, 100);
});

test('Click-to-Call and WhatsApp link builders format Bangladeshi numbers properly', () => {
  assert.equal(buildTelUrl('01711223344'), 'tel:+8801711223344');
  assert.equal(normalizeWhatsAppPhone('01711223344'), '8801711223344');
  assert.equal(normalizeWhatsAppPhone('+880 1711-223344'), '8801711223344');
  assert.equal(normalizeWhatsAppPhone('008801711223344'), '8801711223344');
  assert.equal(normalizeWhatsAppPhone('1711223344'), '8801711223344');
  assert.equal(
    buildWhatsAppUrl('+8801711223344'),
    'https://web.whatsapp.com/send?phone=8801711223344'
  );
  assert.equal(
    buildWhatsAppUrl('01812345678'),
    'https://web.whatsapp.com/send?phone=8801812345678'
  );
});

test('openWhatsAppChat reuses single named tab runbd_whatsapp_tab and falls back cleanly when popups are blocked', () => {
  const openCalls: Array<{ url: string; target?: string; features?: string }> = [];
  let focusCount = 0;

  const mockWin = {
    open: (url: string, target?: string, features?: string) => {
      openCalls.push({ url, target, features });
      return {
        focus: () => {
          focusCount += 1;
        },
      };
    },
  };

  const first = openWhatsAppChat('01711223344', { win: mockWin });
  const second = openWhatsAppChat('+880 1812-345678', { win: mockWin });

  assert.equal(WHATSAPP_WINDOW_NAME, 'runbd_whatsapp_tab');
  assert.equal(first.opened, true);
  assert.equal(first.fallbackUsed, false);
  assert.equal(second.opened, true);
  assert.equal(focusCount, 2);
  assert.deepEqual(openCalls, [
    {
      url: 'https://web.whatsapp.com/send?phone=8801711223344',
      target: 'runbd_whatsapp_tab',
      features: undefined,
    },
    {
      url: 'https://web.whatsapp.com/send?phone=8801812345678',
      target: 'runbd_whatsapp_tab',
      features: undefined,
    },
  ]);

  // Popup-blocked fallback clicks a temporary <a target="runbd_whatsapp_tab">
  let blockedCallbackCalled = false;
  let clickedAnchor: { href: string; target: string } | null = null;
  let removed = false;

  const blockedRes = openWhatsAppChat('01911223344', {
    win: {
      open: () => null,
    },
    doc: {
      createElement: () => {
        const el = {
          href: '',
          target: '',
          style: {},
          click: () => {
            clickedAnchor = { href: el.href, target: el.target };
          },
          remove: () => {
            removed = true;
          },
        };
        return el;
      },
      body: {
        appendChild: () => {},
      },
    },
    onPopupBlocked: () => {
      blockedCallbackCalled = true;
    },
  });

  assert.equal(blockedRes.opened, false);
  assert.equal(blockedRes.fallbackUsed, true);
  assert.equal(blockedCallbackCalled, true);
  assert.deepEqual(clickedAnchor, {
    href: 'https://web.whatsapp.com/send?phone=8801911223344',
    target: 'runbd_whatsapp_tab',
  });
  assert.equal(removed, true);
});

test('authenticateUser and authenticateServerTeamUser verify credentials for Admin, 6 Agents, 2 Collectors & Poster Kawsar', async () => {
  const validPairs: Array<[string, string, string, string, string]> = [
    ['admin@runbd', 'admin@/#312', 'admin', 'Jahid Islam', 'admin-1'],
    ['tazin@runbd', 'tazin@/#312', 'agent', 'Tanjin', 'agent-tanjin'],
    ['kathy@runbd', 'kathy@/#312', 'agent', 'Kathy', 'agent-kathy'],
    ['tania@runbd', 'tania@/#312', 'agent', 'Tania', 'agent-tania'],
    ['shanaz@runbd', 'shanaz@/#312', 'agent', 'Shanaz', 'agent-shanaz'],
    ['sizon@runbd', 'sizon@/#312', 'agent', 'Sizon', 'agent-sizon'],
    ['sakib@runbd', 'sakib@/#312', 'agent', 'Sakib', 'agent-sakib'],
    ['farhan@runbd', 'farhan@/#312', 'collector', 'Farhan', 'collector-farhan'],
    ['naim@runbd', 'naim@/#312', 'collector', 'Naim', 'collector-naim'],
    ['kawsar@runbd', 'kawsar@/#312', 'poster', 'Kawsar', 'poster-kawsar'],
  ];

  for (const [username, password, expectedRole, expectedName, expectedId] of validPairs) {
    const user = authenticateUser(DEMO_USERS, username, password);
    assert.ok(user, `Expected valid client login for ${username}`);
    assert.equal(user.role, expectedRole);
    assert.equal(user.name, expectedName);
    assert.equal(user.id, expectedId);

    const serverRes = await authenticateServerTeamUser(username, password);
    if (serverRes.ok) {
      assert.equal(serverRes.user.role, expectedRole);
      assert.equal(serverRes.user.name, expectedName);
      assert.equal(serverRes.user.id, expectedId);
    } else {
      assert.equal(
        serverRes.reason,
        'inactive',
        `Expected valid or intentionally deactivated server login for ${username}, got ${serverRes.reason}`
      );
    }
  }

  assert.equal(DATA_COLLECTORS.length, 2);
  assert.deepEqual(
    DATA_COLLECTORS.map((c) => c.name),
    ['Farhan', 'Naim']
  );

  // Case-insensitive username, case-sensitive exact password
  assert.equal(authenticateUser(DEMO_USERS, 'TAZIN@RUNBD', 'tazin@/#312')?.name, 'Tanjin');
  assert.equal(authenticateUser(DEMO_USERS, 'KAWSAR@RUNBD', 'kawsar@/#312')?.id, 'poster-kawsar');
  assert.equal(authenticateUser(DEMO_USERS, 'kawsar@runbd', 'Kawsar@/#312'), null);
  const badServer = await authenticateServerTeamUser('kawsar@runbd', 'wrong');
  assert.equal(badServer.ok, false);
  assert.equal(authenticateUser(DEMO_USERS, 'tazin@runbd', 'Tazin@/#312'), null);
  // Cross-agent password rejected
  assert.equal(authenticateUser(DEMO_USERS, 'tazin@runbd', 'kathy@/#312'), null);
  // Old generic collector rejected
  assert.equal(authenticateUser(DEMO_USERS, 'collector@runbd', 'collector@/#312'), null);
  // Old password rejected
  assert.equal(authenticateUser(DEMO_USERS, 'admin@runbd', 'password123'), null);
});

test('generateDailyReportCsv compiles daily calls, successful orders, and follow-ups for all 6 agents plus TOTAL', () => {
  const reportDate = new Date('2026-11-17T15:00:00+06:00');
  const todayIso = new Date('2026-11-17T11:30:00+06:00').toISOString();
  const followUpIso = new Date('2026-11-17T16:00:00+06:00').toISOString();
  const yesterdayIso = new Date('2026-11-16T11:30:00+06:00').toISOString();

  const sampleLeads: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-T1',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Order Confirmed',
      followUpAt: null,
    },
    {
      ...existingLeads[0],
      id: 'L-K1',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      status: 'Busy / Call Later',
      followUpAt: followUpIso,
    },
  ];

  const sampleLogs: CallLog[] = [
    {
      id: 'C-1',
      leadId: 'L-T1',
      customerName: 'Cust 1',
      phone: '01711223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Done',
      followUpAt: null,
      timestamp: todayIso,
    },
    {
      id: 'C-2',
      leadId: 'L-K1',
      customerName: 'Cust 2',
      phone: '01811223344',
      agentId: 'a2',
      agentName: 'Kathy',
      previousStatus: 'Pending',
      newStatus: 'Busy / Call Later',
      notes: 'Call later',
      followUpAt: followUpIso,
      timestamp: todayIso,
    },
    {
      id: 'C-OLD',
      leadId: 'L-T1',
      customerName: 'Old Call',
      phone: '01711223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Yesterday',
      followUpAt: null,
      timestamp: yesterdayIso,
    },
  ];

  const csv = generateDailyReportCsv(mockAgents, sampleLeads, sampleLogs, reportDate);
  assert.ok(csv.startsWith('\uFEFF'), 'Should include UTF-8 BOM for Excel compatibility');
  const lines = csv.replace('\uFEFF', '').split('\n');
  assert.equal(lines.length, 8); // header + 6 agents + TOTAL
  assert.ok(lines[1].includes('2026-11-17,Tanjin,1,1,0,0,100%'));
  assert.ok(lines[2].includes('2026-11-17,Kathy,1,0,0,1,0%'));
  assert.ok(lines[6].includes('2026-11-17,Sakib,0,0,0,0,0%'));
  assert.ok(lines[7].includes('2026-11-17,TOTAL,2,1,0,1,50%'));
});

test('strict duplicate detection handles +8800, spaces, missing leading 0, and fb.me links', () => {
  assert.equal(normalizeBdPhone('+880 01711-223344'), '01711223344');
  assert.equal(normalizeBdPhone('1711223344'), '01711223344');

  const dup1 = findDuplicateLead(existingLeads, '+880 01711 223344', '');
  assert.equal(dup1?.matchedBy, 'phone');

  const dup2 = findDuplicateLead(existingLeads, '1711223344', '');
  assert.equal(dup2?.matchedBy, 'phone');

  const dupFb = findDuplicateLead(existingLeads, '01999887766', 'https://fb.me/Rafiqul.Islam.BD/');
  assert.equal(dupFb?.matchedBy, 'facebook');
});

test('getScheduledFollowUps includes both today and future scheduled follow-ups sorted chronologically', () => {
  const todayFollowUp = '2026-11-17T16:00:00.000Z';
  const futureFollowUp = '2026-11-20T10:30:00.000Z';
  const leadsList: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-FUTURE',
      assignedAgentId: 'a1',
      status: 'Interested',
      followUpAt: futureFollowUp,
    },
    {
      ...existingLeads[0],
      id: 'L-TODAY',
      assignedAgentId: 'a1',
      status: 'Busy / Call Later',
      followUpAt: todayFollowUp,
    },
    {
      ...existingLeads[0],
      id: 'L-NONE',
      assignedAgentId: 'a1',
      status: 'Pending',
      followUpAt: null,
    },
    {
      ...existingLeads[0],
      id: 'L-OTHER-AGENT',
      assignedAgentId: 'a2',
      status: 'Interested',
      followUpAt: futureFollowUp,
    },
  ];

  const queue = getScheduledFollowUps(leadsList, 'a1');
  assert.equal(queue.length, 2);
  assert.equal(queue[0].id, 'L-TODAY');
  assert.equal(queue[1].id, 'L-FUTURE');
});

test('Kawsar dual-link URL normalization, duplicate prevention, and live stats counters work accurately', () => {
  assert.equal(isValidPostUrl('https://facebook.com/runbd/posts/12345'), true);
  assert.equal(isValidPostUrl('runbd.com/products/hoodie'), true);
  assert.equal(isValidPostUrl('not a url'), false);

  assert.equal(
    normalizePostUrl('https://www.facebook.com/runbd/posts/12345/?fbclid=abc&utm_source=fb'),
    normalizePostUrl('http://m.facebook.com/runbd/posts/12345')
  );

  const now = new Date('2026-11-18T12:00:00+06:00');
  const todayIso = new Date('2026-11-18T09:30:00+06:00').toISOString();
  const yesterdayIso = new Date('2026-11-17T09:30:00+06:00').toISOString();

  const posts: ContentPost[] = [
    {
      id: 'POST-1',
      facebookLink: 'https://www.facebook.com/runbd/posts/12345/',
      normalizedFacebookLink: normalizePostUrl('https://www.facebook.com/runbd/posts/12345/'),
      websiteLink: 'https://runbd.com/products/winter-hoodie',
      normalizedWebsiteLink: normalizePostUrl('https://runbd.com/products/winter-hoodie'),
      note: 'Winter Hoodie Launch',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: todayIso,
    },
    {
      id: 'POST-2',
      facebookLink: '',
      normalizedFacebookLink: '',
      websiteLink: 'https://runbd.com/products/summer-tee',
      normalizedWebsiteLink: normalizePostUrl('https://runbd.com/products/summer-tee'),
      note: 'Website Only Listing',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: yesterdayIso,
    },
  ];

  // Duplicate check catches Facebook link variant
  const dupFb = findDuplicatePost(
    posts,
    'https://m.facebook.com/runbd/posts/12345?fbclid=xyz',
    'https://runbd.com/products/new-item'
  );
  assert.equal(dupFb?.post.id, 'POST-1');
  assert.equal(dupFb?.matchedField, 'Facebook Link');

  // Duplicate check catches Website link variant
  const dupWeb = findDuplicatePost(
    posts,
    'https://facebook.com/runbd/posts/99999',
    'https://www.runbd.com/products/winter-hoodie/'
  );
  assert.equal(dupWeb?.post.id, 'POST-1');
  assert.equal(dupWeb?.matchedField, 'Website Link');

  const unique = findDuplicatePost(
    posts,
    'https://facebook.com/runbd/posts/77777',
    'https://runbd.com/products/new-jacket'
  );
  assert.equal(unique, null);

  const stats = computeKawsarPostStats(posts, now);
  assert.equal(stats.todayCount, 1);
  assert.equal(stats.facebookCount, 1);
  assert.equal(stats.websiteCount, 2);
  assert.equal(stats.totalCount, 2);
});

test('computeFinalDailySummary and generateFinalDailySummaryCsv consolidate 6 agents, Farhan/Naim, and Kawsar by date', () => {
  const targetDate = '2026-11-18';
  const targetIso = new Date('2026-11-18T10:00:00+06:00').toISOString();
  const otherDayIso = new Date('2026-11-17T10:00:00+06:00').toISOString();

  const collectors: User[] = [
    { id: 'collector-farhan', name: 'Farhan', email: 'farhan@runbd', password: '123', role: 'collector', title: 'Collector', avatarInitials: 'FR' },
    { id: 'collector-naim', name: 'Naim', email: 'naim@runbd', password: '123', role: 'collector', title: 'Collector', avatarInitials: 'NM' },
  ];

  const sampleLeads: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-10',
      collectorId: 'collector-farhan',
      collectorName: 'Farhan',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Order Confirmed',
      createdAt: targetIso,
    },
    {
      ...existingLeads[0],
      id: 'L-11',
      collectorId: 'collector-naim',
      collectorName: 'Naim',
      assignedAgentId: 'a6',
      assignedAgentName: 'Sakib',
      status: 'Interested',
      createdAt: targetIso,
    },
    {
      ...existingLeads[0],
      id: 'L-OLD',
      collectorId: 'collector-farhan',
      collectorName: 'Farhan',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      status: 'Pending',
      createdAt: otherDayIso,
    },
  ];

  const sampleLogs: CallLog[] = [
    {
      id: 'CL-10',
      leadId: 'L-10',
      customerName: 'Cust 10',
      phone: '01711223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Confirmed',
      followUpAt: null,
      timestamp: targetIso,
    },
    {
      id: 'CL-11',
      leadId: 'L-11',
      customerName: 'Cust 11',
      phone: '01811223344',
      agentId: 'a6',
      agentName: 'Sakib',
      previousStatus: 'Pending',
      newStatus: 'Interested',
      notes: 'Interested',
      followUpAt: null,
      timestamp: targetIso,
    },
  ];

  const samplePosts: ContentPost[] = [
    {
      id: 'P-1',
      facebookLink: 'https://facebook.com/runbd/posts/1',
      normalizedFacebookLink: 'facebook.com/runbd/posts/1',
      websiteLink: 'https://runbd.com/p/1',
      normalizedWebsiteLink: 'runbd.com/p/1',
      note: 'Launch',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: targetIso,
    },
    {
      id: 'P-2',
      facebookLink: '',
      normalizedFacebookLink: '',
      websiteLink: 'https://runbd.com/p/2',
      normalizedWebsiteLink: 'runbd.com/p/2',
      note: 'Web only',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: targetIso,
    },
  ];

  const summary = computeFinalDailySummary(
    mockAgents,
    collectors,
    sampleLeads,
    sampleLogs,
    samplePosts,
    targetDate
  );

  assert.equal(summary.agents.length, 6);
  // Historical L-OLD assigned to Kathy (a2) on otherDayIso must NOT appear in targetDate assignedLeads or pending
  const tanjinRow = summary.agents.find((a) => a.agentId === 'a1');
  const kathyRow = summary.agents.find((a) => a.agentId === 'a2');
  const sakibRow = summary.agents.find((a) => a.agentId === 'a6');
  assert.equal(tanjinRow?.assignedLeads, 1);
  assert.equal(tanjinRow?.orderConfirmed, 1);
  assert.equal(kathyRow?.assignedLeads, 0);
  assert.equal(kathyRow?.pending, 0);
  assert.equal(sakibRow?.assignedLeads, 1);
  assert.equal(sakibRow?.interested, 1);
  assert.equal(summary.agentTotals.assignedLeads, 2);
  assert.equal(summary.agentTotals.callsMade, 2);
  assert.equal(summary.agentTotals.orderConfirmed, 1);
  assert.equal(summary.agentTotals.interested, 1);
  assert.equal(summary.agentTotals.pending, 0);
  assert.equal(summary.collectors[0].leadsCollectedOnDate, 1); // Farhan on targetDate
  assert.equal(summary.collectors[1].leadsCollectedOnDate, 1); // Naim on targetDate
  assert.equal(summary.totalCollectedOnDate, 2);
  assert.equal(summary.kawsar.facebookLinks, 1);
  assert.equal(summary.kawsar.websiteLinks, 2);

  const csv = generateFinalDailySummaryCsv(summary);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`CALL CENTER AGENTS PERFORMANCE (${targetDate})`));
  assert.ok(csv.includes(`DATA COLLECTORS (${targetDate})`));
  assert.ok(csv.includes(`CONTENT & LINK POSTER (KAWSAR - ${targetDate})`));
  assert.ok(!csv.includes('All Time'));
  assert.ok(csv.includes('Kawsar,2,1,2'));
});

test('Today-only filters isolate current day records so agents, collectors, and poster reset to 0 daily', () => {
  const now = new Date('2026-11-21T09:15:00+06:00');
  const todayIso = new Date('2026-11-21T08:30:00+06:00').toISOString();
  const yesterdayIso = new Date('2026-11-20T23:50:00+06:00').toISOString();

  assert.equal(isTimestampToday(todayIso, now), true);
  assert.equal(isTimestampToday(yesterdayIso, now), false);

  const mixedLeads: Lead[] = [
    { ...existingLeads[0], id: 'L-YEST', createdAt: yesterdayIso, updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-TODAY', createdAt: todayIso, updatedAt: todayIso },
  ];
  assert.deepEqual(
    filterTodayLeads(mixedLeads, now).map((l) => l.id),
    ['L-TODAY']
  );
  assert.equal(filterTodayLeads([{ ...existingLeads[0], id: 'L-YEST', createdAt: yesterdayIso }], now).length, 0);

  const mixedLogs: CallLog[] = [
    {
      id: 'C-YEST',
      leadId: 'L-YEST',
      customerName: 'Old',
      phone: '01711223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Interested',
      notes: '',
      followUpAt: null,
      timestamp: yesterdayIso,
    },
    {
      id: 'C-TODAY',
      leadId: 'L-TODAY',
      customerName: 'New',
      phone: '01811223344',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: '',
      followUpAt: null,
      timestamp: todayIso,
    },
  ];
  assert.deepEqual(
    filterTodayCallLogs(mixedLogs, now).map((c) => c.id),
    ['C-TODAY']
  );

  const mixedPosts: ContentPost[] = [
    {
      id: 'P-YEST',
      facebookLink: 'https://facebook.com/runbd/posts/old',
      normalizedFacebookLink: 'facebook.com/runbd/posts/old',
      websiteLink: 'https://runbd.com/old',
      normalizedWebsiteLink: 'runbd.com/old',
      note: 'Yesterday post',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: yesterdayIso,
    },
  ];
  assert.equal(filterTodayPosts(mixedPosts, now).length, 0);
  const kawsarDayStartStats = computeKawsarPostStats(mixedPosts, now);
  assert.equal(kawsarDayStartStats.todayCount, 0);
  assert.equal(kawsarDayStartStats.todayFacebookCount, 0);
  assert.equal(kawsarDayStartStats.todayWebsiteCount, 0);

  const mixedDups: DuplicateAttempt[] = [
    {
      id: 'D-YEST',
      collectorId: 'collector-farhan',
      collectorName: 'Farhan',
      attemptedName: 'Old',
      attemptedPhone: '01711223344',
      attemptedFacebook: '',
      matchedBy: 'phone',
      existingCollectorName: 'Naim',
      existingDate: yesterdayIso,
      timestamp: yesterdayIso,
    },
    {
      id: 'D-TODAY',
      collectorId: 'collector-farhan',
      collectorName: 'Farhan',
      attemptedName: 'New',
      attemptedPhone: '01811223344',
      attemptedFacebook: '',
      matchedBy: 'phone',
      existingCollectorName: 'Naim',
      existingDate: yesterdayIso,
      timestamp: todayIso,
    },
  ];
  assert.deepEqual(
    filterTodayDuplicateAttempts(mixedDups, now).map((d) => d.id),
    ['D-TODAY']
  );
});

test('Paid Customers: createPaidCustomerFromLead sets Today and +30 days, renewPaidCustomer extends +1 month, and 2-day advance alerts scope cleanly', () => {
  const now = new Date('2026-11-20T10:00:00+06:00'); // 2026-11-20 Asia/Dhaka
  assert.equal(addDaysToYmd('2026-11-20', 30), '2026-12-20');
  assert.equal(addDaysToYmd('2026-11-20', 2), '2026-11-22');

  const lead: Lead = {
    ...existingLeads[0],
    id: 'RBD-ORDER-1',
    customerName: 'Nusrat Jahan',
    phone: '01812345678',
    rawPhone: '+8801812345678',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    status: 'Order Confirmed',
    lastCallNotes: '1 month subscription confirmed',
  };

  const created = createPaidCustomerFromLead(lead, now);
  assert.equal(created.id, 'PC-RBD-ORDER-1');
  assert.equal(created.leadId, 'RBD-ORDER-1');
  assert.equal(created.confirmedDate, '2026-11-20');
  assert.equal(created.renewalDate, '2026-12-20');
  assert.equal(created.renewalStatus, 'Active');
  assert.equal(computeDaysRemaining(created.renewalDate, now), 30);
  assert.equal(computeEffectiveRenewalStatus(created, now), 'Active');

  const due2Days: PaidCustomer = {
    ...created,
    id: 'PC-DUE-2',
    customerName: 'Due In 2 Days',
    renewalDate: '2026-11-22',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    renewalStatus: 'Active',
  };
  const dueTodayOtherAgent: PaidCustomer = {
    ...created,
    id: 'PC-DUE-0',
    customerName: 'Due Today',
    renewalDate: '2026-11-20',
    assignedAgentId: 'a2',
    assignedAgentName: 'Kathy',
    renewalStatus: 'Active',
  };
  const alreadyExpired: PaidCustomer = {
    ...created,
    id: 'PC-EXP',
    customerName: 'Expired Customer',
    renewalDate: '2026-11-18',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    renewalStatus: 'Active',
  };
  const explicitlyExpiredToday: PaidCustomer = {
    ...created,
    id: 'PC-EXP-FLAG',
    customerName: 'Explicitly Expired',
    renewalDate: '2026-11-21',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    renewalStatus: 'Expired',
  };

  assert.equal(computeEffectiveRenewalStatus(alreadyExpired, now), 'Expired');

  const allDue = getDueRenewalCustomers(
    [created, due2Days, dueTodayOtherAgent, alreadyExpired, explicitlyExpiredToday],
    now
  );
  assert.deepEqual(
    allDue.map((d) => d.customer.id),
    ['PC-DUE-0', 'PC-DUE-2']
  );
  assert.equal(allDue[0].daysRemaining, 0);
  assert.equal(allDue[1].daysRemaining, 2);

  // Agent scoping shows only that agent's due renewals
  const agent1Due = getDueRenewalCustomers(
    [created, due2Days, dueTodayOtherAgent, alreadyExpired],
    now,
    'a1'
  );
  assert.deepEqual(
    agent1Due.map((d) => d.customer.id),
    ['PC-DUE-2']
  );

  // Renewing extends +30 days from existing future renewalDate and clears the 2-day alert
  const renewed = renewPaidCustomer(due2Days, now);
  assert.equal(renewed.renewalStatus, 'Renewed');
  assert.equal(renewed.renewalDate, '2026-12-22');
  assert.equal(computeDaysRemaining(renewed.renewalDate, now), 32);
  assert.equal(getDueRenewalCustomers([renewed], now).length, 0);

  // Renewing an expired customer extends +30 days from Today (not old past date)
  const renewedExpired = renewPaidCustomer(alreadyExpired, now);
  assert.equal(renewedExpired.renewalStatus, 'Renewed');
  assert.equal(renewedExpired.renewalDate, '2026-12-20');

  const csv = generatePaidCustomersCsv([due2Days, renewed], now);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(
    csv.includes(
      'Customer Name,Phone,Assigned Agent,Package,Confirmed Date,Renewal Date,Days Remaining,Renewal Status,Notes'
    )
  );
  assert.ok(
    csv.includes(
      'Due In 2 Days,01812345678,Tanjin,Not Assigned,2026-11-20,2026-11-22,2,Active,1 month subscription confirmed'
    )
  );
});

test('filterTodayLeads strictly checks collectedDate/date/createdAt (including bare YYYY-MM-DD) and never falls back to updatedAt or missing date', () => {
  const now = new Date('2026-11-21T10:30:00+06:00'); // 2026-11-21 Asia/Dhaka
  const todayIso = new Date('2026-11-21T09:00:00+06:00').toISOString();

  assert.equal(parseDateToYmd('2026-11-20'), '2026-11-20');
  assert.equal(parseDateToYmd('2026-11-21'), '2026-11-21');
  assert.equal(parseDateToYmd(''), null);
  assert.equal(parseDateToYmd(undefined), null);

  const leadsToCheck: Lead[] = [
    { ...existingLeads[0], id: 'L-BARE-YEST', createdAt: '2026-11-20', updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-COLLECTED-YEST', collectedDate: '2026-11-20', createdAt: todayIso, updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-LEGACY-YEST', date: '2026-11-20', createdAt: todayIso, updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-MISSING-DATE', createdAt: '', updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-BARE-TODAY', createdAt: '2026-11-21', updatedAt: todayIso },
    { ...existingLeads[0], id: 'L-ISO-TODAY', createdAt: todayIso, updatedAt: todayIso },
  ];

  assert.equal(getLeadCollectedYmd(leadsToCheck[0]), '2026-11-20');
  assert.equal(getLeadCollectedYmd(leadsToCheck[3]), null);

  const result = filterTodayLeads(leadsToCheck, now);
  assert.deepEqual(
    result.map((l) => l.id),
    ['L-BARE-TODAY', 'L-ISO-TODAY']
  );
});

test('getAgentTodayCallLogs strictly isolates Today logs per agent and sorts newest-first', () => {
  const now = new Date('2026-11-21T16:00:00+06:00'); // 2026-11-21 Asia/Dhaka
  const todayMorning = new Date('2026-11-21T09:15:00+06:00').toISOString();
  const todayAfternoon = new Date('2026-11-21T14:30:00+06:00').toISOString();
  const yesterdayIso = new Date('2026-11-20T18:00:00+06:00').toISOString();
  const followUpIso = new Date('2026-11-22T11:00:00+06:00').toISOString();

  const logs: CallLog[] = [
    {
      id: 'CL-YEST-A1',
      leadId: 'L-1',
      customerName: 'Yesterday Lead',
      phone: '01711000001',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Interested',
      notes: 'From yesterday',
      followUpAt: null,
      timestamp: yesterdayIso,
    },
    {
      id: 'CL-TODAY-A2',
      leadId: 'L-2',
      customerName: 'Kathy Lead',
      phone: '01711000002',
      agentId: 'a2',
      agentName: 'Kathy',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Other agent call today',
      followUpAt: null,
      timestamp: todayAfternoon,
    },
    {
      id: 'CL-TODAY-A1-EARLY',
      leadId: 'L-3',
      customerName: 'First Call Today',
      phone: '01711000003',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Busy / Call Later',
      notes: 'Call back tomorrow',
      followUpAt: followUpIso,
      timestamp: todayMorning,
    },
    {
      id: 'CL-TODAY-A1-LATE',
      leadId: 'L-4',
      customerName: 'Second Call Today',
      phone: '01711000004',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Interested',
      newStatus: 'Order Confirmed',
      notes: 'Confirmed order',
      followUpAt: null,
      timestamp: todayAfternoon,
    },
    {
      id: 'CL-INVALID-TS',
      leadId: 'L-5',
      customerName: 'Bad Date Lead',
      phone: '01711000005',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Pending',
      notes: '',
      followUpAt: null,
      timestamp: '',
    },
  ];

  const a1Today = getAgentTodayCallLogs(logs, 'a1', now);
  assert.deepEqual(
    a1Today.map((c) => c.id),
    ['CL-TODAY-A1-LATE', 'CL-TODAY-A1-EARLY']
  );
  assert.equal(a1Today.length, 2);

  const a2Today = getAgentTodayCallLogs(logs, 'a2', now);
  assert.deepEqual(
    a2Today.map((c) => c.id),
    ['CL-TODAY-A2']
  );

  // Fresh day with no calls returns 0 for agent a3
  assert.equal(getAgentTodayCallLogs(logs, 'a3', now).length, 0);
});

test('Done status is available in CALL_STATUSES and excludes leads from scheduled follow-ups', () => {
  assert.equal(CALL_STATUSES.includes('Done'), true);

  const leadsList: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-DONE',
      assignedAgentId: 'a1',
      status: 'Done',
      followUpAt: '2026-11-21T16:00:00.000Z',
    },
    {
      ...existingLeads[0],
      id: 'L-INT',
      assignedAgentId: 'a1',
      status: 'Interested',
      followUpAt: '2026-11-21T17:00:00.000Z',
    },
  ];

  const queue = getScheduledFollowUps(leadsList, 'a1');
  assert.deepEqual(
    queue.map((l) => l.id),
    ['L-INT']
  );
});

test('getActiveAgents, getNextRoundRobinAgent, and assignLeadsRoundRobin skip disabled agents cleanly', () => {
  const disabledIds = ['a3', 'a6']; // Tania and Sakib marked Absent/OFF
  const active = getActiveAgents(mockAgents, disabledIds);
  assert.deepEqual(
    active.map((a) => a.name),
    ['Tanjin', 'Kathy', 'Shanaz', 'Sizon']
  );

  assert.equal(getNextRoundRobinAgent(mockAgents, 0, disabledIds)?.name, 'Tanjin');
  assert.equal(getNextRoundRobinAgent(mockAgents, 2, disabledIds)?.name, 'Shanaz');
  assert.equal(getNextRoundRobinAgent(mockAgents, 4, disabledIds)?.name, 'Tanjin');

  const batch = Array.from({ length: 6 }, (_, i) => ({
    id: `SKIP-${i}`,
    customerName: `Customer ${i}`,
    phone: `0172000000${i}`,
    rawPhone: `0172000000${i}`,
    facebookLink: '',
    normalizedFacebookLink: '',
    notes: '',
    collectorId: 'collector-farhan',
    collectorName: 'Farhan',
    status: 'Pending' as const,
    followUpAt: null,
    lastCallNotes: '',
    createdAt: '2026-11-22T10:00:00.000Z',
    updatedAt: '2026-11-22T10:00:00.000Z',
  }));

  const { assignedLeads, nextIndex } = assignLeadsRoundRobin(
    batch,
    mockAgents,
    1,
    true,
    disabledIds
  );
  assert.deepEqual(
    assignedLeads.map((l) => l.assignedAgentName),
    ['Kathy', 'Shanaz', 'Sizon', 'Tanjin', 'Kathy', 'Shanaz']
  );
  assert.equal(
    assignedLeads.some((l) => l.assignedAgentName === 'Tania' || l.assignedAgentName === 'Sakib'),
    false
  );
  assert.equal(nextIndex, 3);
  assert.equal(getNextRoundRobinAgent(mockAgents, nextIndex, disabledIds)?.name, 'Sizon');

  // If all agents are disabled, leaves unassigned gracefully
  const allDisabled = mockAgents.map((a) => a.id);
  assert.equal(getNextRoundRobinAgent(mockAgents, 0, allDisabled), null);
  const unassigned = assignLeadsRoundRobin(batch.slice(0, 2), mockAgents, 0, true, allDisabled);
  assert.deepEqual(
    unassigned.assignedLeads.map((l) => l.assignedAgentName),
    [null, null]
  );
});

test('filterAgentAssignedQueueLeads excludes Done leads by default while keeping Done accessible when explicitly filtered', () => {
  const queueLeads: Lead[] = [
    { ...existingLeads[0], id: 'Q-PENDING', customerName: 'Rahim', phone: '01711111111', status: 'Pending', lastCallNotes: '' },
    { ...existingLeads[0], id: 'Q-INTERESTED', customerName: 'Karim', phone: '01722222222', status: 'Interested', lastCallNotes: 'Wants callback' },
    { ...existingLeads[0], id: 'Q-DONE-1', customerName: 'Salam', phone: '01733333333', status: 'Done', lastCallNotes: 'Completed' },
    { ...existingLeads[0], id: 'Q-CONFIRMED', customerName: 'Jabbar', phone: '01744444444', status: 'Order Confirmed', lastCallNotes: '' },
  ];

  // Default ALL filter removes Done leads automatically
  const defaultQueue = filterAgentAssignedQueueLeads(queueLeads, 'ALL', '');
  assert.deepEqual(
    defaultQueue.map((l) => l.id),
    ['Q-PENDING', 'Q-INTERESTED', 'Q-CONFIRMED']
  );

  // Search under ALL still excludes Done leads
  const searchUnderAll = filterAgentAssignedQueueLeads(queueLeads, 'ALL', 'Salam');
  assert.equal(searchUnderAll.length, 0);

  // Explicit Done filter displays Done leads cleanly
  const doneOnly = filterAgentAssignedQueueLeads(queueLeads, 'Done', '');
  assert.deepEqual(
    doneOnly.map((l) => l.id),
    ['Q-DONE-1']
  );

  // Explicit Interested filter narrows to Interested only
  const interestedOnly = filterAgentAssignedQueueLeads(queueLeads, 'Interested', 'callback');
  assert.deepEqual(
    interestedOnly.map((l) => l.id),
    ['Q-INTERESTED']
  );
});

test('1 phone / lead = max 1 Today call entry per day: deduplicateSameDayCallLogs, upsertTodayCallLogInList, and KPI metrics', () => {
  const now = new Date('2026-11-22T16:30:00+06:00'); // 2026-11-22 Asia/Dhaka
  const morningIso = new Date('2026-11-22T10:00:00+06:00').toISOString();
  const afternoonIso = new Date('2026-11-22T14:00:00+06:00').toISOString();
  const yesterdayIso = new Date('2026-11-21T15:00:00+06:00').toISOString();

  // Existing duplicate Today logs for the same phone (+880 1817-705593 vs 01817705593)
  // plus a valid call from Yesterday for the same number (different day must stay separate)
  const rawLogs: CallLog[] = [
    {
      id: 'CL-OLD-DUP',
      leadId: 'L-1817',
      customerName: 'Nadia Akter',
      phone: '+880 1817-705593',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Interested',
      notes: 'First call today',
      followUpAt: null,
      timestamp: morningIso,
    },
    {
      id: 'CL-NEW-DUP',
      leadId: 'L-1817',
      customerName: 'Nadia Akter',
      phone: '01817705593',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Interested',
      newStatus: 'Done',
      notes: 'Second update same day',
      followUpAt: null,
      timestamp: afternoonIso,
    },
    {
      id: 'CL-YEST-SAME-PHONE',
      leadId: 'L-1817',
      customerName: 'Nadia Akter',
      phone: '01817705593',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Busy / Call Later',
      notes: 'Called yesterday',
      followUpAt: null,
      timestamp: yesterdayIso,
    },
  ];

  // 1) Deduplication keeps newest entry per day (Today=1, Yesterday=1 -> total 2 across days)
  const dedupedAll = deduplicateSameDayCallLogs(rawLogs);
  assert.deepEqual(
    dedupedAll.map((c) => c.id),
    ['CL-NEW-DUP', 'CL-YEST-SAME-PHONE']
  );

  // 2) Today calls & Agent Today calls count as 1 unique call (keeping newest status Done)
  const todayCalls = filterTodayCallLogs(rawLogs, now);
  assert.deepEqual(
    todayCalls.map((c) => c.id),
    ['CL-NEW-DUP']
  );
  const agentTodayCalls = getAgentTodayCallLogs(rawLogs, 'a1', now);
  assert.equal(agentTodayCalls.length, 1);
  assert.equal(agentTodayCalls[0].newStatus, 'Done');

  // 3) Admin KPIs, Leaderboard, Daily CSV, and Final Daily Summary count 1 unique call Today
  const leadsForMetric: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-1817',
      customerName: 'Nadia Akter',
      phone: '01817705593',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Done',
      createdAt: morningIso,
      updatedAt: afternoonIso,
    },
  ];
  const metrics = computeDashboardMetrics(
    leadsForMetric,
    rawLogs,
    { preset: 'today', startDate: '', endDate: '' },
    now
  );
  assert.equal(metrics.callsMadeToday, 1);
  assert.equal(metrics.totalCallsInRange, 1);

  const perf = computeAgentPerformance(
    mockAgents,
    leadsForMetric,
    rawLogs,
    { preset: 'today', startDate: '', endDate: '' },
    now
  );
  assert.equal(perf.find((p) => p.agentId === 'a1')?.totalCalls, 1);

  const summary = computeFinalDailySummary(
    mockAgents,
    [],
    leadsForMetric,
    rawLogs,
    [],
    '2026-11-22'
  );
  const tanjinSummary = summary.agents.find((a) => a.agentId === 'a1');
  assert.equal(tanjinSummary?.callsMade, 1);
  assert.equal(tanjinSummary?.done, 1);
  assert.equal(tanjinSummary?.interested, 0);
  assert.equal(summary.agentTotals.callsMade, 1);

  const csv = generateDailyReportCsv(mockAgents, leadsForMetric, rawLogs, now);
  assert.ok(csv.includes('2026-11-22,Tanjin,1,'));
  assert.ok(csv.includes('2026-11-22,TOTAL,1,'));

  // 4) Upsert in place finds existing Today entry (even with 880/01 phone formatting difference)
  const existingToday = findExistingTodayCallLog(
    rawLogs,
    'a1',
    'Tanjin',
    'L-1817',
    '8801817705593',
    '2026-11-22'
  );
  assert.equal(existingToday?.id, 'CL-NEW-DUP');

  const eveningIso = new Date('2026-11-22T16:15:00+06:00').toISOString();
  const updatedList = upsertTodayCallLogInList(rawLogs, {
    id: existingToday!.id,
    leadId: 'L-1817',
    customerName: 'Nadia Akter',
    phone: '01817705593',
    agentId: 'a1',
    agentName: 'Tanjin',
    previousStatus: 'Pending',
    newStatus: 'Order Confirmed',
    notes: 'Confirmed in evening',
    followUpAt: null,
    timestamp: eveningIso,
  });
  // Only 1 Today row (collapsed older CL-OLD-DUP) + 1 Yesterday row
  assert.deepEqual(
    updatedList.map((c) => `${c.id}:${c.newStatus}`),
    ['CL-NEW-DUP:Order Confirmed', 'CL-YEST-SAME-PHONE:Busy / Call Later']
  );
});

test('getCopyablePhoneNumber returns clean 11-digit BD number and buildSafeExternalUrl validates external links', () => {
  assert.equal(getCopyablePhoneNumber('+880 1675-962466'), '01675962466');
  assert.equal(getCopyablePhoneNumber('8801711223344'), '01711223344');
  assert.equal(getCopyablePhoneNumber('1812345678'), '01812345678');

  assert.equal(
    buildSafeExternalUrl('facebook.com/rafiqul.islam'),
    'https://facebook.com/rafiqul.islam'
  );
  assert.equal(
    buildSafeExternalUrl('https://www.facebook.com/share/p/123'),
    'https://www.facebook.com/share/p/123'
  );
  assert.equal(buildSafeExternalUrl('javascript:alert(1)'), null);
  assert.equal(buildSafeExternalUrl('   '), null);
});

test('Asia/Dhaka (UTC+6) date formatting, zero double-shift on bare YYYY-MM-DD, clock-ahead clamp, and collector Today filter', () => {
  // 17:59:59Z = 23:59:59 Dhaka (still Nov 23); 18:00:00Z = 00:00:00 Dhaka (Nov 24)
  assert.equal(getDhakaDateString(new Date('2026-11-23T17:59:59.000Z')), '2026-11-23');
  assert.equal(getDhakaDateString(new Date('2026-11-23T18:00:00.000Z')), '2026-11-24');

  // Bare YYYY-MM-DD strings must format directly with zero UTC/local shift
  assert.equal(formatShortDate('2026-11-23'), 'Nov 23, 2026');
  assert.equal(formatDateTime('2026-11-23'), 'Nov 23, 2026');
  assert.equal(formatTime('2026-11-23'), '');

  // Timestamps format in Asia/Dhaka
  assert.equal(formatShortDate('2026-11-23T17:30:00.000Z'), 'Nov 23, 2026');
  assert.equal(formatShortDate('2026-11-23T18:30:00.000Z'), 'Nov 24, 2026');

  // Future-date clamp prevents ahead device clock from saving tomorrow's date
  const clampedFuture = clampDateToDhakaToday('2026-11-24T01:00:00+06:00', '2026-11-23');
  assert.equal(clampedFuture.ymd, '2026-11-23');
  assert.equal(clampedFuture.wasClamped, true);
  assert.equal(clampedFuture.originalYmd, '2026-11-24');

  const unclampedToday = clampDateToDhakaToday('2026-11-23T22:00:00+06:00', '2026-11-23');
  assert.equal(unclampedToday.ymd, '2026-11-23');
  assert.equal(unclampedToday.wasClamped, false);

  // Device clock-ahead detection against server clock
  const aheadResult = detectDeviceClockAhead(
    new Date('2026-11-24T02:00:00+06:00'),
    new Date('2026-11-23T23:55:00+06:00')
  );
  assert.equal(aheadResult.isAhead, true);
  assert.equal(aheadResult.dhakaTodayYmd, '2026-11-23');
  assert.equal(aheadResult.deviceYmd, '2026-11-24');

  const normalResult = detectDeviceClockAhead(
    new Date('2026-11-23T23:55:00+06:00'),
    new Date('2026-11-23T23:55:00+06:00')
  );
  assert.equal(normalResult.isAhead, false);

  // Follow-up helpers round-trip cleanly in Dhaka +06:00
  const followUpIso = buildDhakaFollowUpIso('2026-11-24', '14:30');
  assert.equal(followUpIso, '2026-11-24T08:30:00.000Z');
  assert.deepEqual(getDhakaFollowUpFields(followUpIso), { date: '2026-11-24', time: '14:30' });

  // Collector Today guard surfaces both Today (Nov 23) and previously mis-dated future leads (Nov 24), excluding Yesterday (Nov 22)
  const dhakaNow = new Date('2026-11-23T23:00:00+06:00');
  const collectorLeads: Lead[] = [
    { ...existingLeads[0], id: 'L-YEST', collectedDate: '2026-11-22', createdAt: '2026-11-22T10:00:00+06:00' },
    { ...existingLeads[0], id: 'L-TODAY', collectedDate: '2026-11-23', createdAt: '2026-11-23T22:50:00+06:00' },
    { ...existingLeads[0], id: 'L-FUTURE-MISDATED', collectedDate: '2026-11-24', createdAt: '2026-11-24T00:05:00+06:00' },
    { ...existingLeads[0], id: 'L-NO-DATE', collectedDate: undefined, date: undefined, createdAt: '' },
  ];
  assert.deepEqual(
    filterCollectorTodayLeads(collectorLeads, dhakaNow).map((l) => l.id),
    ['L-TODAY', 'L-FUTURE-MISDATED']
  );
});

test('VEHICLE_TYPES, normalizeVehicleType (Track -> Truck), and Bulk CSV Vehicle_Type header parsing work seamlessly', () => {
  assert.deepEqual(VEHICLE_TYPES, [
    'Car',
    'Bike',
    'Truck',
    'Bus',
    'Pickup Truck',
    'Workshop',
    'Accessories',
    'Rent a Car',
  ]);

  assert.equal(normalizeVehicleType('car'), 'Car');
  assert.equal(normalizeVehicleType('  BIKE '), 'Bike');
  assert.equal(normalizeVehicleType('Track'), 'Truck');
  assert.equal(normalizeVehicleType('track'), 'Truck');
  assert.equal(normalizeVehicleType('truck'), 'Truck');
  assert.equal(normalizeVehicleType('bus'), 'Bus');
  assert.equal(normalizeVehicleType('pickup'), 'Pickup Truck');
  assert.equal(normalizeVehicleType('Pick up   truck'), 'Pickup Truck');
  assert.equal(normalizeVehicleType('workshop'), 'Workshop');
  assert.equal(normalizeVehicleType('Work Shop'), 'Workshop');
  assert.equal(normalizeVehicleType('accessories'), 'Accessories');
  assert.equal(normalizeVehicleType('Accessory'), 'Accessories');
  assert.equal(normalizeVehicleType('rent a car'), 'Rent a Car');
  assert.equal(normalizeVehicleType('rent-a-car'), 'Rent a Car');
  assert.equal(normalizeVehicleType('rentacar'), 'Rent a Car');
  assert.equal(normalizeVehicleType('Rafiqul Islam'), 'Rafiqul Islam');
  assert.equal(normalizeVehicleType('   '), '');

  const csv = [
    'Vehicle_Type,Phone,Facebook_Link',
    'car,+8801812345678,https://facebook.com/car.owner',
    'Track,01912345678,https://facebook.com/truck.owner',
    'pickup truck,01612345678,https://facebook.com/pickup.owner',
    'workshop,01512345678,https://facebook.com/workshop.owner',
    'accessories,01412345678,https://facebook.com/accessories.owner',
    'rent-a-car,01312345678,https://facebook.com/rentacar.owner',
    ',01799887766,https://facebook.com/missing.vehicle',
  ].join('\n');

  const preview = parseCsvLeads(csv, existingLeads);
  assert.equal(preview.length, 7);
  assert.equal(preview[0].status, 'valid');
  assert.equal(preview[0].customerName, 'Car');
  assert.equal(preview[1].status, 'valid');
  assert.equal(preview[1].customerName, 'Truck');
  assert.equal(preview[2].status, 'valid');
  assert.equal(preview[2].customerName, 'Pickup Truck');
  assert.equal(preview[3].status, 'valid');
  assert.equal(preview[3].customerName, 'Workshop');
  assert.equal(preview[4].status, 'valid');
  assert.equal(preview[4].customerName, 'Accessories');
  assert.equal(preview[5].status, 'valid');
  assert.equal(preview[5].customerName, 'Rent a Car');
  assert.equal(preview[6].status, 'invalid');
});

test('Multi-platform post links: normalizePostUrl, findDuplicatePost, computeKawsarPostStats, and Final Daily Summary CSV support TikTok, Instagram, and Twitter', () => {
  // 1. Social URL normalization strips tracking params and normalizes twitter.com <-> x.com
  assert.equal(
    normalizePostUrl('https://www.tiktok.com/@runbd/video/74123456789?is_from_webapp=1&sender_device=pc'),
    'tiktok.com/@runbd/video/74123456789'
  );
  assert.equal(
    normalizePostUrl('https://www.instagram.com/p/C9abc123XYZ/?igsh=MzRlODBiNWFlZA=='),
    'instagram.com/p/c9abc123xyz'
  );
  assert.equal(
    normalizePostUrl('https://twitter.com/runbd/status/185000111222?s=20&t=abcd'),
    'x.com/runbd/status/185000111222'
  );
  assert.equal(
    normalizePostUrl('https://x.com/runbd/status/185000111222/'),
    'x.com/runbd/status/185000111222'
  );

  const todayIso = new Date().toISOString();
  const existingPosts: ContentPost[] = [
    {
      id: 'PST-MULTI-1',
      facebookLink: 'https://facebook.com/runbd/posts/101',
      normalizedFacebookLink: 'facebook.com/runbd/posts/101',
      websiteLink: '',
      normalizedWebsiteLink: '',
      tiktokLink: 'https://www.tiktok.com/@runbd/video/74123456789',
      normalizedTiktokLink: 'tiktok.com/@runbd/video/74123456789',
      instagramLink: 'https://www.instagram.com/p/C9abc123XYZ/',
      normalizedInstagramLink: 'instagram.com/p/c9abc123xyz',
      twitterLink: 'https://x.com/runbd/status/185000111222',
      normalizedTwitterLink: 'x.com/runbd/status/185000111222',
      note: 'Multi-channel launch',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: todayIso,
    },
    {
      id: 'PST-TT-ONLY',
      facebookLink: '',
      normalizedFacebookLink: '',
      websiteLink: 'https://runbd.com/offer',
      normalizedWebsiteLink: 'runbd.com/offer',
      tiktokLink: 'https://www.tiktok.com/@runbd/video/999888777',
      normalizedTiktokLink: 'tiktok.com/@runbd/video/999888777',
      note: 'Web + TikTok promo',
      posterId: 'poster-kawsar',
      posterName: 'Kawsar',
      createdAt: todayIso,
    },
  ];

  // 2. Duplicate detection matches TikTok, Instagram, and Twitter variants
  const ttDup = findDuplicatePost(
    existingPosts,
    '',
    '',
    'https://www.tiktok.com/@runbd/video/74123456789?is_from_webapp=1'
  );
  assert.equal(ttDup?.matchedField, 'TikTok Link');
  assert.equal(ttDup?.post.id, 'PST-MULTI-1');

  const igDup = findDuplicatePost(
    existingPosts,
    '',
    '',
    '',
    'https://instagram.com/p/C9abc123XYZ?igsh=xyz'
  );
  assert.equal(igDup?.matchedField, 'Instagram Link');
  assert.equal(igDup?.post.id, 'PST-MULTI-1');

  const twDup = findDuplicatePost(
    existingPosts,
    '',
    '',
    '',
    '',
    'https://twitter.com/runbd/status/185000111222?s=46&t=foo'
  );
  assert.equal(twDup?.matchedField, 'Twitter Link');
  assert.equal(twDup?.post.id, 'PST-MULTI-1');

  const uniqueRes = findDuplicatePost(
    existingPosts,
    '',
    '',
    'https://www.tiktok.com/@runbd/video/555444333',
    'https://www.instagram.com/p/BRANDNEW/',
    'https://x.com/runbd/status/99999999'
  );
  assert.equal(uniqueRes, null);

  // 3. Stats & Final Daily Summary include all 5 platforms
  const stats = computeKawsarPostStats(existingPosts);
  assert.equal(stats.totalCount, 2);
  assert.equal(stats.facebookCount, 1);
  assert.equal(stats.websiteCount, 1);
  assert.equal(stats.tiktokCount, 2);
  assert.equal(stats.instagramCount, 1);
  assert.equal(stats.twitterCount, 1);
  assert.equal(stats.todayTiktokCount, 2);
  assert.equal(stats.todayInstagramCount, 1);
  assert.equal(stats.todayTwitterCount, 1);

  const todayYmd = getDhakaDateString(new Date(todayIso));
  const summary = computeFinalDailySummary(mockAgents, DATA_COLLECTORS, [], [], existingPosts, todayYmd);
  assert.equal(summary.kawsar.entriesCount, 2);
  assert.equal(summary.kawsar.facebookLinks, 1);
  assert.equal(summary.kawsar.websiteLinks, 1);
  assert.equal(summary.kawsar.tiktokLinks, 2);
  assert.equal(summary.kawsar.instagramLinks, 1);
  assert.equal(summary.kawsar.twitterLinks, 1);

  const csv = generateFinalDailySummaryCsv(summary);
  assert.ok(csv.includes('TikTok Links,Instagram Links,Twitter Links'));
  assert.ok(csv.includes('Kawsar,2,1,1,2,1,1'));
});

test('Paid Customer Admin edits: PAID_PACKAGE_PRESETS, updatePaidCustomerDetails, and CSV Package column', () => {
  assert.ok(PAID_PACKAGE_PRESETS.includes('1-Month Premium'));

  const base: PaidCustomer = {
    id: 'PC-EDIT-1',
    leadId: 'L-EDIT-1',
    customerName: 'Shafiqul Islam',
    phone: '01711223344',
    assignedAgentId: 'a1',
    assignedAgentName: 'Tanjin',
    confirmedDate: '2026-11-20',
    renewalDate: '2026-12-20',
    renewalStatus: 'Active',
    lastRenewedAt: null,
    packageName: '',
    notes: 'Initial note',
    createdAt: '2026-11-20T09:00:00.000Z',
    updatedAt: '2026-11-20T09:00:00.000Z',
  };

  const now = new Date('2026-11-24T11:30:00+06:00');
  const updated = updatePaidCustomerDetails(
    base,
    {
      customerName: 'Shafiqul Islam Updated',
      phone: '+880 1812-345678',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      confirmedDate: '2026-11-21',
      renewalDate: '2027-02-21',
      renewalStatus: 'Renewed',
      packageName: '3-Month Package',
      notes: 'Upgraded to 3-Month plan',
    },
    now
  );

  assert.equal(updated.customerName, 'Shafiqul Islam Updated');
  assert.equal(updated.phone, '01812345678');
  assert.equal(updated.assignedAgentId, 'a2');
  assert.equal(updated.assignedAgentName, 'Kathy');
  assert.equal(updated.confirmedDate, '2026-11-21');
  assert.equal(updated.renewalDate, '2027-02-21');
  assert.equal(updated.renewalStatus, 'Renewed');
  assert.equal(updated.packageName, '3-Month Package');
  assert.equal(updated.notes, 'Upgraded to 3-Month plan');
  assert.equal(updated.lastRenewedAt, now.toISOString());
  assert.equal(updated.updatedAt, now.toISOString());

  const csv = generatePaidCustomersCsv([updated], now);
  assert.ok(csv.includes('3-Month Package'));
  assert.ok(csv.includes('Upgraded to 3-Month plan'));
});

test('Lead Edit helpers: findDuplicateLead excludeLeadId and updateLeadDetails normalization', () => {
  const leadsPool: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-EDIT-SELF',
      customerName: 'Car',
      phone: '01711223344',
      rawPhone: '01711223344',
      facebookLink: 'https://www.facebook.com/car.owner.1/',
      normalizedFacebookLink: 'facebook.com/car.owner.1',
      notes: 'Original note',
      collectorId: 'c1',
      collectorName: 'Farhan',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Pending',
      lastCallNotes: '',
    },
    {
      ...existingLeads[0],
      id: 'L-OTHER',
      customerName: 'Bike',
      phone: '01819998877',
      rawPhone: '01819998877',
      facebookLink: 'https://facebook.com/bike.other',
      normalizedFacebookLink: 'facebook.com/bike.other',
    },
  ];

  // Keeping same phone & FB on L-EDIT-SELF does NOT self-trigger duplicate when excludeLeadId is provided
  assert.equal(
    findDuplicateLead(leadsPool, '+880 1711-223344', 'https://m.facebook.com/car.owner.1', {
      excludeLeadId: 'L-EDIT-SELF',
    }),
    null
  );

  // Changing phone or FB to match L-OTHER triggers duplicate
  const phoneDup = findDuplicateLead(leadsPool, '8801819998877', 'https://facebook.com/car.owner.1', {
    excludeLeadId: 'L-EDIT-SELF',
  });
  assert.equal(phoneDup?.matchedBy, 'phone');
  assert.equal(phoneDup?.lead.id, 'L-OTHER');

  const fbDup = findDuplicateLead(leadsPool, '01955443322', 'https://www.facebook.com/bike.other?ref=share', {
    excludeLeadId: 'L-EDIT-SELF',
  });
  assert.equal(fbDup?.matchedBy, 'facebook');
  assert.equal(fbDup?.lead.id, 'L-OTHER');

  const now = new Date('2026-11-24T15:00:00+06:00');
  const updated = updateLeadDetails(
    leadsPool[0],
    {
      customerName: 'workshop',
      phone: '+880 1955-443322',
      facebookLink: 'https://www.facebook.com/workshop.updated/?ref=share',
      assignedAgentId: 'a6',
      assignedAgentName: 'Sakib',
      status: 'Interested',
      notes: 'Fixed vehicle type and phone',
    },
    now
  );

  assert.equal(updated.customerName, 'Workshop');
  assert.equal(updated.phone, '01955443322');
  assert.equal(updated.normalizedFacebookLink, 'facebook.com/workshop.updated');
  assert.equal(updated.assignedAgentId, 'a6');
  assert.equal(updated.assignedAgentName, 'Sakib');
  assert.equal(updated.status, 'Interested');
  assert.equal(updated.notes, 'Fixed vehicle type and phone');
  assert.equal(updated.updatedAt, now.toISOString());
});

test('sanitizePaidPackageName strips ISO and JS Date timestamp strings while keeping real package names', () => {
  assert.equal(sanitizePaidPackageName('1-Month Standard'), '1-Month Standard');
  assert.equal(sanitizePaidPackageName('  3-Month Pro - 2500 BDT '), '3-Month Pro - 2500 BDT');
  assert.equal(sanitizePaidPackageName('2026-11-24T12:00:00.000Z'), '');
  assert.equal(sanitizePaidPackageName('Tue Nov 24 2026 12:00:00 GMT+0600 (Bangladesh Standard Time)'), '');
  assert.equal(sanitizePaidPackageName(new Date('2026-11-24T12:00:00.000Z')), '');
  assert.equal(sanitizePaidPackageName(null), '');
});

test('createManualPaidCustomer validates BD phone, blocks duplicates, and defaults renewalDate to +30 days', () => {
  const now = new Date('2026-11-25T10:30:00+06:00');
  const existing: PaidCustomer[] = [
    {
      id: 'PC-EXIST-1',
      leadId: 'L-EXIST-1',
      customerName: 'Car',
      phone: '01711223344',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      confirmedDate: '2026-11-20',
      renewalDate: '2026-12-20',
      renewalStatus: 'Active',
      lastRenewedAt: null,
      packageName: '1-Month Basic',
      notes: '',
      createdAt: '2026-11-20T09:00:00.000Z',
      updatedAt: '2026-11-20T09:00:00.000Z',
    },
  ];

  // Duplicate phone rejected regardless of +880 formatting
  const dupRes = createManualPaidCustomer(
    {
      customerName: 'Workshop',
      phone: '+880 1711-223344',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      packageName: '1-Month Premium',
    },
    existing,
    now
  );
  assert.equal(dupRes.ok, false);
  if (!dupRes.ok) {
    assert.ok(dupRes.error.includes('already exists'));
  }

  // Invalid phone rejected
  const badPhone = createManualPaidCustomer(
    {
      customerName: 'Car',
      phone: '12345',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      packageName: '1-Month Standard',
    },
    existing,
    now
  );
  assert.equal(badPhone.ok, false);

  // Valid manual Paid Customer succeeds with normalized phone, vehicle type, and +30d renewal
  const okRes = createManualPaidCustomer(
    {
      customerName: 'rent-a-car',
      phone: '+880 1855-667788',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      packageName: '3-Month Package',
      notes: 'Cash paid',
    },
    existing,
    now
  );
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.ok(okRes.customer.id.startsWith('PC-MAN-'));
    assert.equal(okRes.customer.leadId, '');
    assert.equal(okRes.customer.customerName, 'Rent a Car');
    assert.equal(okRes.customer.phone, '01855667788');
    assert.equal(okRes.customer.assignedAgentName, 'Kathy');
    assert.equal(okRes.customer.confirmedDate, '2026-11-25');
    assert.equal(okRes.customer.renewalDate, '2026-12-25');
    assert.equal(okRes.customer.packageName, '3-Month Package');
    assert.equal(okRes.customer.renewalStatus, 'Active');
  }
});

test('Pending lead carryOverPendingLeads supports single/bulk, specific/keep/round-robin, and preserves original metadata', () => {
  const now = new Date('2026-11-26T10:00:00+06:00');
  const nextDayYmd = getNextDayYmd(now);
  assert.equal(nextDayYmd, '2026-11-27');

  const pool: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-PREV-1',
      customerName: 'Workshop',
      phone: '01710000001',
      rawPhone: '01710000001',
      notes: 'Original collector note A',
      lastCallNotes: '',
      collectorId: 'c1',
      collectorName: 'Farhan',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Pending',
      followUpAt: null,
      createdAt: '2026-11-25T11:00:00+06:00',
      collectedDate: '2026-11-25',
      updatedAt: '2026-11-25T11:00:00+06:00',
    },
    {
      ...existingLeads[0],
      id: 'L-PREV-2',
      customerName: 'Rent a Car',
      phone: '01710000002',
      rawPhone: '01710000002',
      notes: 'Original collector note B',
      lastCallNotes: 'Called once',
      collectorId: 'c2',
      collectorName: 'Rafi',
      assignedAgentId: 'a2',
      assignedAgentName: 'Kathy',
      status: 'Pending',
      followUpAt: null,
      createdAt: '2026-11-24T15:00:00+06:00',
      collectedDate: '2026-11-24',
      updatedAt: '2026-11-24T15:00:00+06:00',
    },
    {
      ...existingLeads[0],
      id: 'L-TODAY-1',
      customerName: 'Car',
      phone: '01710000003',
      rawPhone: '01710000003',
      notes: 'Today note',
      lastCallNotes: '',
      collectorId: 'c1',
      collectorName: 'Farhan',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      status: 'Pending',
      followUpAt: null,
      createdAt: '2026-11-26T09:00:00+06:00',
      collectedDate: '2026-11-26',
      updatedAt: '2026-11-26T09:00:00+06:00',
    },
  ];

  // 1. Specific agent reassignment + carry-over to Next Day (+1)
  const specificRes = carryOverPendingLeads(
    pool,
    mockAgents,
    {
      leadIds: ['L-PREV-1'],
      assignMode: 'specific',
      targetAgentId: 'a6',
      targetDateYmd: nextDayYmd,
      note: 'Priority morning call',
    },
    0,
    [],
    now
  );
  assert.equal(specificRes.updatedLeads.length, 1);
  const moved1 = specificRes.updatedLeads[0];
  assert.equal(moved1.assignedAgentId, 'a6');
  assert.equal(moved1.assignedAgentName, 'Sakib');
  assert.equal(moved1.status, 'Pending');
  assert.equal(moved1.notes, 'Original collector note A');
  assert.equal(moved1.lastCallNotes, 'Priority morning call');
  assert.equal(moved1.collectedDate, '2026-11-25');
  assert.equal(moved1.createdAt, '2026-11-25T11:00:00+06:00');
  assert.equal(parseDateToYmd(moved1.followUpAt), '2026-11-27');
  assert.equal(specificRes.previousAgentById['L-PREV-1'], 'Tanjin');

  // 2. Bulk round-robin skipping disabled agent ('a2') while keeping existing note + appending carry-over note
  const rrRes = carryOverPendingLeads(
    pool,
    mockAgents,
    {
      leadIds: ['L-PREV-1', 'L-PREV-2'],
      assignMode: 'round-robin',
      targetDateYmd: '2026-11-26',
      note: 'Follow up today',
    },
    0,
    ['a2'],
    now
  );
  assert.equal(rrRes.updatedLeads.length, 2);
  assert.equal(rrRes.updatedLeads[0].assignedAgentName, 'Tanjin');
  assert.equal(rrRes.updatedLeads[1].assignedAgentName, 'Tania');
  assert.equal(rrRes.updatedLeads[1].lastCallNotes, 'Called once · Follow up today');
  assert.equal(rrRes.nextRoundRobinIndex, 2);

  // 3. Keep current agent mode preserves existing assignment
  const keepRes = carryOverPendingLeads(
    pool,
    mockAgents,
    {
      leadIds: ['L-PREV-2'],
      assignMode: 'keep',
      targetDateYmd: nextDayYmd,
    },
    0,
    [],
    now
  );
  assert.equal(keepRes.updatedLeads[0].assignedAgentId, 'a2');
  assert.equal(keepRes.updatedLeads[0].assignedAgentName, 'Kathy');
});

test('filterAgentWorkspaceLeads, filterAgentBootstrapLeads, and filterAdminDistributionLeads handle carried-over & previous-day leads cleanly without mutating filterTodayLeads', () => {
  const nowToday = new Date('2026-11-26T12:00:00+06:00');
  const nowTomorrow = new Date('2026-11-27T12:00:00+06:00');

  const leadsPool: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-PREV-UNSCHEDULED',
      customerName: 'Car',
      phone: '01711111111',
      status: 'Pending',
      followUpAt: null,
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      createdAt: '2026-11-25T10:00:00+06:00',
      collectedDate: '2026-11-25',
    },
    {
      ...existingLeads[0],
      id: 'L-CARRIED-TODAY',
      customerName: 'Workshop',
      phone: '01711111112',
      status: 'Pending',
      followUpAt: buildDhakaFollowUpIso('2026-11-26', '10:00'),
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      createdAt: '2026-11-25T11:00:00+06:00',
      collectedDate: '2026-11-25',
    },
    {
      ...existingLeads[0],
      id: 'L-CARRIED-TOMORROW',
      customerName: 'Accessories',
      phone: '01711111113',
      status: 'Pending',
      followUpAt: buildDhakaFollowUpIso('2026-11-27', '10:00'),
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      createdAt: '2026-11-25T12:00:00+06:00',
      collectedDate: '2026-11-25',
    },
    {
      ...existingLeads[0],
      id: 'L-CARRIED-DONE',
      customerName: 'Bike',
      phone: '01711111114',
      status: 'Done',
      followUpAt: buildDhakaFollowUpIso('2026-11-26', '10:00'),
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      createdAt: '2026-11-25T12:00:00+06:00',
      collectedDate: '2026-11-25',
    },
    {
      ...existingLeads[0],
      id: 'L-COLLECTED-TODAY',
      customerName: 'Bus',
      phone: '01711111115',
      status: 'Pending',
      followUpAt: null,
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      createdAt: '2026-11-26T09:00:00+06:00',
      collectedDate: '2026-11-26',
    },
  ];

  // Historical filterTodayLeads stays strictly Today-collected only
  assert.deepEqual(
    filterTodayLeads(leadsPool, nowToday).map((l) => l.id),
    ['L-COLLECTED-TODAY']
  );

  // Previous-day detection
  assert.equal(isPreviousDayLead(leadsPool[0], nowToday), true);
  assert.equal(isPreviousDayLead(leadsPool[4], nowToday), false);
  assert.equal(isLeadCarriedOver(leadsPool[1], nowToday), true);
  assert.equal(isLeadCarriedOver(leadsPool[0], nowToday), false);

  // Agent workspace queue on Nov 26: shows Today collected + carried over for Today (not unscheduled prev, not tomorrow, not closed Done)
  assert.equal(isLeadActiveInAgentWorkspace(leadsPool[0], nowToday), false);
  assert.equal(isLeadActiveInAgentWorkspace(leadsPool[1], nowToday), true);
  assert.equal(isLeadActiveInAgentWorkspace(leadsPool[2], nowToday), false);
  assert.deepEqual(
    filterAgentWorkspaceLeads(leadsPool, nowToday).map((l) => l.id),
    ['L-CARRIED-TODAY', 'L-COLLECTED-TODAY']
  );

  // Agent workspace queue on Nov 27: tomorrow's carried-over lead automatically becomes active
  assert.deepEqual(
    filterAgentWorkspaceLeads(leadsPool, nowTomorrow).map((l) => l.id),
    ['L-CARRIED-TODAY', 'L-CARRIED-TOMORROW']
  );

  // Agent bootstrap keeps Today's leads + BOTH today-due and tomorrow-scheduled active leads
  assert.deepEqual(
    filterAgentBootstrapLeads(leadsPool, nowToday).map((l) => l.id),
    ['L-CARRIED-TODAY', 'L-CARRIED-TOMORROW', 'L-COLLECTED-TODAY']
  );

  // Admin distribution scopes
  assert.deepEqual(
    filterAdminDistributionLeads(leadsPool, 'pending_previous', nowToday).map((l) => l.id),
    ['L-PREV-UNSCHEDULED', 'L-CARRIED-TODAY', 'L-CARRIED-TOMORROW']
  );
  assert.deepEqual(
    filterAdminDistributionLeads(leadsPool, 'today_and_carryover', nowToday).map((l) => l.id),
    ['L-CARRIED-TODAY', 'L-CARRIED-TOMORROW', 'L-COLLECTED-TODAY']
  );
  assert.deepEqual(
    filterAdminDistributionLeads(leadsPool, 'scheduled_carryover', nowToday).map((l) => l.id),
    ['L-CARRIED-TODAY', 'L-CARRIED-TOMORROW']
  );
});

test('doesRecordMatchAgent & doesRecordMatchCollector match exact IDs, synthetic IDs, and reject cross-matches of distinct active IDs', () => {
  const knownAgents = new Set(['agent-tanjin', 'custom-agent-99']);
  const tanjin = { id: 'agent-tanjin', name: 'Tanjin' };
  const customAgent = { id: 'custom-agent-99', name: 'Tanjin' };

  assert.equal(doesRecordMatchAgent('agent-tanjin', 'Old Name', tanjin, knownAgents), true);
  assert.equal(doesRecordMatchAgent('a1', ' tanjin ', tanjin, knownAgents), true);
  assert.equal(doesRecordMatchAgent('', 'Tanjin', customAgent, knownAgents), true);
  // Different active non-synthetic ID should not cross-match even with same display name
  assert.equal(doesRecordMatchAgent('custom-agent-99', 'Tanjin', tanjin, knownAgents), false);

  const knownCollectors = new Set(['collector-farhan', 'custom-col-7']);
  const farhan = { id: 'collector-farhan', name: 'Farhan' };
  assert.equal(doesRecordMatchCollector('collector-farhan', '', farhan, knownCollectors), true);
  assert.equal(doesRecordMatchCollector('legacy-c1', 'FARHAN', farhan, knownCollectors), true);
  assert.equal(doesRecordMatchCollector('custom-col-7', 'Farhan', farhan, knownCollectors), false);
});

test('reconcileConfirmedOrders & Analytics/FinalDailySummary reconcile Paid Customers cleanly without double-counting or NaN', () => {
  const now = new Date('2026-11-30T14:00:00+06:00');
  const todayIso = new Date('2026-11-30T09:30:00+06:00').toISOString();
  const prevDayIso = new Date('2026-11-28T09:30:00+06:00').toISOString();

  // Empty dataset yields 0 across all KPIs, zero NaN
  const emptyMetrics = computeDashboardMetrics([], [], { preset: 'today', startDate: '', endDate: '' }, now, []);
  assert.equal(emptyMetrics.totalLeads, 0);
  assert.equal(emptyMetrics.orderConfirmedCount, 0);
  assert.equal(emptyMetrics.conversionRate, 0);
  assert.equal(Number.isNaN(emptyMetrics.conversionRate), false);

  const leadsPool: Lead[] = [
    {
      ...existingLeads[0],
      id: 'L-TODAY-1',
      customerName: 'Car',
      phone: '01711000001',
      assignedAgentId: 'agent-tanjin',
      assignedAgentName: 'Tanjin',
      status: 'Order Confirmed',
      collectedDate: '2026-11-30',
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    {
      ...existingLeads[0],
      id: 'L-CARRIED-1',
      customerName: 'Workshop',
      phone: '01711000002',
      assignedAgentId: 'agent-kathy',
      assignedAgentName: 'Kathy',
      status: 'Order Confirmed',
      collectedDate: '2026-11-28',
      createdAt: prevDayIso,
      updatedAt: todayIso,
    },
  ];

  const callLogsPool: CallLog[] = [
    {
      id: 'CL-T1',
      leadId: 'L-TODAY-1',
      customerName: 'Car',
      phone: '01711000001',
      agentId: 'a1',
      agentName: 'Tanjin',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Confirmed by Tanjin',
      followUpAt: null,
      timestamp: todayIso,
    },
    {
      id: 'CL-CARRIED-K',
      leadId: 'L-CARRIED-1',
      customerName: 'Workshop',
      phone: '01711000002',
      agentId: 'agent-kathy',
      agentName: 'Kathy',
      previousStatus: 'Pending',
      newStatus: 'Order Confirmed',
      notes: 'Carried-over lead confirmed today',
      followUpAt: null,
      timestamp: todayIso,
    },
  ];

  const paidPool: PaidCustomer[] = [
    // Matches L-TODAY-1 -> must NOT double-count with L-TODAY-1 or CL-T1
    {
      id: 'PC-L-TODAY-1',
      leadId: 'L-TODAY-1',
      customerName: 'Car',
      phone: '+8801711000001',
      assignedAgentId: 'agent-tanjin',
      assignedAgentName: 'Tanjin',
      confirmedDate: '2026-11-30',
      renewalDate: '2026-12-30',
      renewalStatus: 'Active',
      lastRenewedAt: null,
      packageName: '1-Month Standard',
      notes: '',
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    // Matches L-CARRIED-1 -> counts under Today for Kathy (both in CallLog and PaidCustomer, deduped to 1)
    {
      id: 'PC-L-CARRIED-1',
      leadId: 'L-CARRIED-1',
      customerName: 'Workshop',
      phone: '01711000002',
      assignedAgentId: 'agent-kathy',
      assignedAgentName: 'Kathy',
      confirmedDate: '2026-11-30',
      renewalDate: '2026-12-30',
      renewalStatus: 'Active',
      lastRenewedAt: null,
      packageName: '1-Month Standard',
      notes: '',
      createdAt: todayIso,
      updatedAt: todayIso,
    },
    // Manual Paid Customer added by Admin for Tanjin today (no Lead or CallLog)
    {
      id: 'PC-MAN-TODAY-9',
      leadId: '',
      customerName: 'Rent a Car',
      phone: '01855998877',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      confirmedDate: '2026-11-30',
      renewalDate: '2026-12-30',
      renewalStatus: 'Active',
      lastRenewedAt: null,
      packageName: '1-Month Premium',
      notes: 'Direct add',
      createdAt: todayIso,
      updatedAt: todayIso,
    },
  ];

  // Direct reconciliation tests
  assert.equal(reconcileConfirmedOrders([leadsPool[0]], [paidPool[0], paidPool[2]]).length, 2);
  assert.equal(
    reconcileConfirmedOrdersFromCallsAndPaid([callLogsPool[0]], [paidPool[0], paidPool[2]]).length,
    2
  );

  const todayFilter = { preset: 'today' as const, startDate: '', endDate: '' };
  const todayMetrics = computeDashboardMetrics(leadsPool, callLogsPool, todayFilter, now, paidPool);
  assert.equal(todayMetrics.totalLeads, 1); // L-TODAY-1
  assert.equal(todayMetrics.callsMadeToday, 2);
  // Paid orders confirmed today = PC-L-TODAY-1 + PC-L-CARRIED-1 + PC-MAN-TODAY-9 = 3
  assert.equal(todayMetrics.orderConfirmedCount, 3);
  assert.equal(Number.isNaN(todayMetrics.conversionRate), false);

  const perfToday = computeAgentPerformance(mockAgents, leadsPool, callLogsPool, todayFilter, now, paidPool);
  const tanjinToday = perfToday.find((p) => p.agentName === 'Tanjin');
  const kathyToday = perfToday.find((p) => p.agentName === 'Kathy');
  assert.equal(tanjinToday?.orderConfirmed, 2); // L-TODAY-1 + PC-MAN-TODAY-9
  assert.equal(kathyToday?.orderConfirmed, 1); // PC-L-CARRIED-1

  const summary = computeFinalDailySummary(
    mockAgents,
    [],
    leadsPool,
    callLogsPool,
    [],
    '2026-11-30',
    paidPool
  );
  assert.equal(summary.agentTotals.callsMade, 2);
  assert.equal(summary.agentTotals.orderConfirmed, 3);
  assert.equal(summary.agents.find((a) => a.agentName === 'Tanjin')?.orderConfirmed, 2);
  assert.equal(summary.agents.find((a) => a.agentName === 'Kathy')?.orderConfirmed, 1);

  assert.equal(formatDateRangeLabel(todayFilter, now), '2026-11-30');
  const csv = generateDailyReportCsv(mockAgents, leadsPool, callLogsPool, now, todayFilter, paidPool);
  assert.ok(csv.includes('2026-11-30,Tanjin,1,2,0,0,100%'));
  assert.ok(csv.includes('2026-11-30,Kathy,1,1,0,0,100%'));
  assert.ok(csv.includes('2026-11-30,TOTAL,2,3,0,0,100%'));
});

test('convertBengaliDigitsToEnglish and normalizePhoneNumber handle Bengali digits, spaces, dashes, and +880/880 prefixes', () => {
  assert.equal(convertBengaliDigitsToEnglish('০১৭৪০৮০৩৪৪৭'), '01740803447');
  assert.equal(convertBengaliDigitsToEnglish('+৮৮০ ১৭৪০-৮০৩৪৪৭'), '+880 1740-803447');
  assert.equal(convertBengaliDigitsToEnglish('Car ০১২৩৪৫৬৭৮৯'), 'Car 0123456789');

  assert.equal(normalizePhoneNumber('০১৭৪০৮০৩৪৪৭'), '01740803447');
  assert.equal(normalizePhoneNumber('০১৭৪০-৮০৩-৪৪৭'), '01740803447');
  assert.equal(normalizePhoneNumber('+৮৮০ ১৭৪০-৮০৩৪৪৭'), '01740803447');
  assert.equal(normalizePhoneNumber('৮৮০১৭৪০৮০৩৪৪৭'), '01740803447');
  assert.equal(normalizePhoneNumber('০০৮৮০১৭৪০৮০৩৪৪৭'), '01740803447');
  assert.equal(normalizeBdPhone('০১৭৪০৮০৩৪৪৭'), '01740803447');
  assert.equal(normalizePhoneNumber('০১২৩৪৫৬৭৮৯০'), null); // 012 is invalid operator
});

test('resolvePhoneInputPaste and resolveSearchInputPaste convert Bengali digits, strip spaces/dashes/+880, and preserve cursor', () => {
  // Full Bengali phone paste
  assert.deepEqual(resolvePhoneInputPaste('', '০১৭৪০৮০৩৪৪৭', 0, 0), {
    value: '01740803447',
    cursor: 11,
  });

  // Full +880 formatted Bengali/English paste
  assert.deepEqual(resolvePhoneInputPaste('', '+৮৮০ ১৭৪০-৮০৩৪৪৭', 0, 0), {
    value: '01740803447',
    cursor: 11,
  });
  assert.deepEqual(resolvePhoneInputPaste('', '880 1740-803447', 0, 0), {
    value: '01740803447',
    cursor: 11,
  });

  // Partial paste at cursor in the middle preserves position cleanly
  assert.deepEqual(resolvePhoneInputPaste('0173447', '৪০৮০', 3, 3), {
    value: '01740803447',
    cursor: 11,
  });
  assert.deepEqual(resolvePhoneInputPaste('017447', '০-৮', 3, 3), {
    value: '01708447',
    cursor: 5,
  });

  // Search box paste normalizes phone-like pastes while keeping text intact
  assert.deepEqual(resolveSearchInputPaste('', '+৮৮০ ১৭৪০-৮০৩৪৪৭', 0, 0), {
    value: '01740803447',
    cursor: 11,
  });
  assert.deepEqual(resolveSearchInputPaste('', 'Jahid ০১৭৪০', 0, 0), {
    value: 'Jahid 01740',
    cursor: 11,
  });
});

test('duplicate detection, CSV parsing, Paid Customer creation, and search filters match Bengali numeral inputs seamlessly', () => {
  // Duplicate check matches English stored lead when given Bengali numerals
  const dup = findDuplicateLead(existingLeads, '০১৭১১-২২৩৩৪৪', '');
  assert.ok(dup);
  assert.equal(dup?.matchedBy, 'phone');
  assert.equal(dup?.lead.id, 'L-1');

  // CSV parsing handles Bengali digits cleanly
  const csvRows = parseCsvLeads('Vehicle_Type,Phone,Facebook_Link\nBike,+৮৮০ ১৭৪০-৮০৩৪৪৭,', existingLeads);
  assert.equal(csvRows.length, 1);
  assert.equal(csvRows[0]?.status, 'valid');
  assert.equal(csvRows[0]?.normalizedPhone, '01740803447');

  // Paid customer creation converts Bengali digits to English 01XXXXXXXXX
  const paidRes = createManualPaidCustomer(
    {
      customerName: 'Car',
      phone: '০১৭৪০-৮০৩৪৪৭',
      assignedAgentId: 'a1',
      assignedAgentName: 'Tanjin',
      packageName: '1-Month Package',
      confirmedDate: '2026-12-04',
    },
    []
  );
  assert.equal(paidRes.ok, true);
  assert.equal(paidRes.customer?.phone, '01740803447');

  // Search matcher finds English phone from Bengali, formatted, or partial queries
  assert.equal(doesPhoneMatchSearch('01740803447', '০১৭৪০৮০৩৪৪৭'), true);
  assert.equal(doesPhoneMatchSearch('01740803447', '+৮৮০ ১৭৪০-৮০৩৪৪৭'), true);
  assert.equal(doesPhoneMatchSearch('01740803447', '৮০৩৪৪৭'), true);
  assert.equal(doesPhoneMatchSearch('01740803447', 'Car'), false);

  const filteredQueue = filterAgentAssignedQueueLeads(existingLeads, 'ALL', '০১৭১১-২২৩৩৪৪');
  assert.equal(filteredQueue.length, 1);
  assert.equal(filteredQueue[0]?.id, 'L-1');
});

test('Repeat Seller override helpers: note tagging, phone-bound unlock, and multi-vehicle reconciliation', () => {
  // Note tagging & idempotency
  assert.equal(appendRepeatSellerNote(''), REPEAT_SELLER_TAG);
  assert.equal(
    appendRepeatSellerNote('Yamaha R15 listing'),
    `${REPEAT_SELLER_TAG} Yamaha R15 listing`
  );
  assert.equal(
    appendRepeatSellerNote(`${REPEAT_SELLER_TAG} Yamaha R15 listing`),
    `${REPEAT_SELLER_TAG} Yamaha R15 listing`
  );
  assert.equal(hasRepeatSellerTag(`${REPEAT_SELLER_TAG} Yamaha R15 listing`), true);
  assert.equal(hasRepeatSellerTag('new vehicle'), false);
  assert.equal(
    removeRepeatSellerNoteTag(`${REPEAT_SELLER_TAG} Yamaha R15 listing`),
    'Yamaha R15 listing'
  );
  assert.equal(removeRepeatSellerNoteTag(REPEAT_SELLER_TAG), '');

  // Override activation only matches the exact normalized phone number (auto-invalidates on change)
  assert.equal(isRepeatSellerOverrideActive('01309005207', '+880 1309-005207'), true);
  assert.equal(isRepeatSellerOverrideActive('01309005207', '০১৩০৯০০৫২০৭'), true);
  assert.equal(isRepeatSellerOverrideActive('01309005207', '01309005208'), false);
  assert.equal(isRepeatSellerOverrideActive(null, '01309005207'), false);

  // findDuplicateLead with allowRepeatSellerPhone skips phone collision while still catching duplicate FB links
  const samePhoneOtherFb = findDuplicateLead(
    existingLeads,
    '01711223344',
    'https://facebook.com/new.vehicle.post',
    { allowRepeatSellerPhone: true }
  );
  assert.equal(samePhoneOtherFb, null);

  const samePhoneSameFb = findDuplicateLead(
    existingLeads,
    '01711223344',
    existingLeads[0].facebookLink,
    { allowRepeatSellerPhone: true }
  );
  assert.equal(samePhoneSameFb?.matchedBy, 'facebook');

  // Reconcile confirmed orders across two different vehicles listed by the same repeat seller phone
  const repeatLeads: Lead[] = [
    {
      ...existingLeads[0],
      id: 'RBD-CAR-1',
      customerName: 'Car',
      phone: '01309005207',
      status: 'Order Confirmed',
    },
    {
      ...existingLeads[0],
      id: 'RBD-BIKE-2',
      customerName: 'Bike',
      phone: '01309005207',
      notes: `${REPEAT_SELLER_TAG} Yamaha R15`,
      status: 'Order Confirmed',
    },
  ];
  const repeatPaid: PaidCustomer[] = [
    createPaidCustomerFromLead(repeatLeads[0]),
    createPaidCustomerFromLead(repeatLeads[1]),
  ];
  const reconciled = reconcileConfirmedOrders(repeatLeads, repeatPaid);
  assert.equal(reconciled.length, 2);
  assert.deepEqual(
    reconciled.map((r) => r.leadId),
    ['RBD-CAR-1', 'RBD-BIKE-2']
  );
});

test('Duplicate Added On date resolution handles all date fields, Google Sheet serials, and Historical Sheet fallback', () => {
  // Rejects empty strings and 1970 sentinel values
  assert.equal(coerceLeadDateCandidate(''), null);
  assert.equal(coerceLeadDateCandidate('Historical Sheet'), null);
  assert.equal(coerceLeadDateCandidate('1970-01-01'), null);
  assert.equal(coerceLeadDateCandidate('1970-01-01T00:00:00.000Z'), null);

  // Supports bare dates, ISO strings, and Google Sheets serial numbers
  assert.equal(coerceLeadDateCandidate('2026-11-28'), '2026-11-28');
  assert.equal(coerceLeadDateCandidate(46354), '2026-11-28'); // Excel/Sheets serial for 2026-11-28
  assert.equal(
    coerceLeadDateCandidate('2026-11-20T04:35:32.000Z'),
    '2026-11-20T04:35:32.000Z'
  );

  // resolveLeadCollectionDateRaw skips empty createdAt and 1970 sentinels to pick updatedAt/date/collectedDate
  assert.equal(
    resolveLeadCollectionDateRaw({
      id: 'RBD-IMP-14364',
      createdAt: '',
      updatedAt: '2026-11-20T04:35:32.000Z',
    }),
    '2026-11-20T04:35:32.000Z'
  );
  assert.equal(
    resolveLeadCollectionDateRaw({
      id: 'SHEET-1',
      createdAt: '1970-01-01T00:00:00.000Z',
      collected_date: '2026-12-01',
    }),
    '2026-12-01'
  );
  assert.equal(
    resolveLeadCollectionDateRaw({
      id: 'SHEET-2',
      added_on: '2026-11-18T10:15:00+06:00',
    }),
    '2026-11-18T04:15:00.000Z'
  );

  // isLeadFromHistoricalSheet distinguishes regular leads vs historical sheet matches
  assert.equal(
    isLeadFromHistoricalSheet({ id: 'RBD-999', collectorName: 'Farhan', createdAt: '2026-12-02T10:15:00Z' }),
    false
  );
  assert.equal(
    isLeadFromHistoricalSheet({ id: 'RBD-IMP-14364', collectorName: 'User', createdAt: '' }),
    true
  );
  assert.equal(
    isLeadFromHistoricalSheet({ id: 'SHEET-PH-1711223344', collectorName: 'Naim', createdAt: '' }),
    true
  );

  // formatLeadAddedOnLabel formats normal leads cleanly without Historical Sheet suffix
  assert.equal(
    formatLeadAddedOnLabel({
      id: 'RBD-2026-1',
      collectorName: 'Farhan',
      createdAt: '2026-12-02T10:15:00.000Z', // 04:15 PM Asia/Dhaka
    }),
    'Dec 2, 2026, 04:15 PM'
  );

  // Historical sheet row with valid timestamp appends " • Historical Sheet"
  assert.equal(
    formatLeadAddedOnLabel({
      id: 'RBD-IMP-14364',
      collectorName: 'User',
      createdAt: '',
      updatedAt: '2026-11-20T04:35:32.000Z', // 10:35 AM Asia/Dhaka
      fromHistoricalSheet: true,
    }),
    'Nov 20, 2026, 10:35 AM • Historical Sheet'
  );

  // Historical sheet row with bare date appends " • Historical Sheet" without bogus midnight time
  assert.equal(
    formatLeadAddedOnLabel({
      id: 'SHEET-ROW-5',
      collectorName: 'Historical Sheet',
      createdAt: '1970-01-01T00:00:00.000Z',
      date: '2026-11-28',
    }),
    'Nov 28, 2026 • Historical Sheet'
  );

  // Truly dateless historical row falls back to "Historical Sheet"
  assert.equal(
    formatLeadAddedOnLabel({
      id: 'SHEET-NO-DATE',
      collectorName: 'Historical Sheet',
      createdAt: '1970-01-01T00:00:00.000Z',
    }),
    'Historical Sheet'
  );
});




