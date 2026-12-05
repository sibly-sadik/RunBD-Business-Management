import { DEFAULT_CALL_SCRIPT } from '../data/seedData';
import { supabase } from '../lib/supabase';
import {
  AppSettings,
  AuditAction,
  AuditLog,
  CALL_STATUSES,
  CallLog,
  CallStatus,
  ContentPost,
  DuplicateAttempt,
  Lead,
  PaidCustomer,
  PostLinkField,
  RENEWAL_STATUSES,
  RenewalStatus,
  UserRole,
} from '../types';
import {
  addDaysToYmd,
  clampDateToDhakaToday,
  extractPhoneCoreKey,
  getAuthoritativeDhakaTodayYmd,
  getLocalDateString,
  normalizeBdPhone,
  normalizeFacebookUrl,
  normalizePostUrl,
  normalizeVehicleType,
  parseDateToYmd,
  resolveLeadCollectionDateRaw,
  sanitizePaidPackageName,
} from './leadLogic';
import { FALLBACK_GOOGLE_SHEETS_WEBHOOK_URL } from './sheetsSync';
import {
  AUDIT_LOGS_FRESHNESS_MS,
  HistoryScopeRequest,
  InFlightDeduplicator,
  ROUTING_SETTINGS_FRESHNESS_MS,
} from './supabaseQueryCache';

export interface SupabaseLeadRow {
  id: string;
  customer_name: string;
  phone: string;
  raw_phone?: string | null;
  phone_normalized: string;
  facebook_link: string | null;
  facebook_normalized: string | null;
  notes?: string | null;
  collector_id?: string | null;
  collector_name: string | null;
  assigned_agent_id?: string | null;
  assigned_agent_name: string | null;
  status: string;
  follow_up_at: string | null;
  last_call_notes: string | null;
  collected_date: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseCallLogRow {
  id: string;
  lead_id: string;
  customer_name: string;
  phone: string;
  agent_id?: string | null;
  agent_name: string;
  previous_status: string;
  new_status: string;
  notes: string | null;
  follow_up_at: string | null;
  call_date: string;
  created_at: string;
}

export interface SupabasePaidCustomerRow {
  id: string;
  lead_id?: string | null;
  customer_name: string;
  phone: string;
  facebook_link?: string | null;
  assigned_agent_id?: string | null;
  assigned_agent_name: string | null;
  confirmed_date: string;
  renewal_date: string;
  renewal_status: string;
  last_renewed_at?: string | null;
  package_name?: string | null;
  notes: string | null;
  created_at?: string | null;
  updated_at: string;
}

let supabaseSupportsPaidPackageColumn: boolean | null = null;

export interface SupabaseContentPostRow {
  id: string;
  title: string | null;
  facebook_link: string | null;
  facebook_normalized: string | null;
  website_link: string | null;
  website_normalized: string | null;
  tiktok_link?: string | null;
  tiktok_normalized?: string | null;
  instagram_link?: string | null;
  instagram_normalized?: string | null;
  twitter_link?: string | null;
  twitter_normalized?: string | null;
  poster_id?: string | null;
  poster_name?: string | null;
  posted_date: string;
  created_at: string;
}

export interface SupabaseDuplicateAttemptRow {
  id: string;
  attempted_phone: string | null;
  attempted_fb: string | null;
  attempted_name?: string | null;
  collector_id?: string | null;
  collector_name: string | null;
  matched_by?: string | null;
  existing_lead_id: string | null;
  existing_collector_name?: string | null;
  existing_date?: string | null;
  attempt_date: string;
  created_at: string;
}

export interface SupabaseAuditLogRow {
  id: string;
  actor_id?: string | null;
  actor_name: string;
  actor_role?: string | null;
  action: string;
  details: string | null;
  created_at: string;
}

export interface SupabaseSettingsRow {
  id: string;
  auto_assign_enabled: boolean;
  round_robin_index: number;
  disabled_agents?: string[] | string | null;
  google_sheets_webhook_url: string;
  call_script: string;
  last_synced_at: string | null;
  updated_at: string;
}

export function sanitizeDisabledAgentIds(raw: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

export function isMissingColumnError(
  err: { code?: string; message?: string } | null,
  columnName?: string
): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toUpperCase();
  const msg = (err.message ?? '').toLowerCase();
  if (code === '42703' || code === 'PGRST204') return true;
  if (columnName && msg.includes(columnName.toLowerCase()) && (msg.includes('column') || msg.includes('schema cache'))) {
    return true;
  }
  return false;
}

function sanitizeCallStatus(raw: string | undefined | null): CallStatus {
  const val = (raw ?? '').trim();
  return (CALL_STATUSES as string[]).includes(val) ? (val as CallStatus) : 'Pending';
}

function sanitizeRenewalStatus(raw: string | undefined | null): RenewalStatus {
  const val = (raw ?? '').trim();
  return (RENEWAL_STATUSES as string[]).includes(val) ? (val as RenewalStatus) : 'Active';
}

function slugId(prefix: string, name: string | null | undefined): string {
  const slug = (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `${prefix}-${slug}` : '';
}

export function isSchemaMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = (err.code ?? '').toUpperCase();
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export function rowToLead(row: SupabaseLeadRow): Lead {
  const collectorName = row.collector_name?.trim() || 'Unknown';
  const assignedAgentName = row.assigned_agent_name?.trim() || null;
  const facebookLink = row.facebook_link ?? '';
  const resolvedCreatedAt =
    row.created_at &&
    row.created_at.trim() &&
    row.created_at.trim() !== '1970-01-01T00:00:00.000Z'
      ? row.created_at
      : resolveLeadCollectionDateRaw({
          created_at: row.created_at,
          collected_date: row.collected_date,
          updated_at: row.updated_at,
        }) || row.created_at;

  return {
    id: row.id,
    customerName: normalizeVehicleType(row.customer_name) || row.customer_name,
    phone: row.phone,
    rawPhone: row.raw_phone || row.phone,
    facebookLink,
    normalizedFacebookLink:
      row.facebook_normalized ?? (facebookLink ? normalizeFacebookUrl(facebookLink) : ''),
    notes: row.notes ?? '',
    collectorId: row.collector_id?.trim() || slugId('collector', collectorName) || 'collector-farhan',
    collectorName,
    assignedAgentId:
      row.assigned_agent_id?.trim() ||
      (assignedAgentName ? slugId('agent', assignedAgentName) : null),
    assignedAgentName,
    status: sanitizeCallStatus(row.status),
    followUpAt: row.follow_up_at,
    lastCallNotes: row.last_call_notes ?? '',
    createdAt: resolvedCreatedAt,
    updatedAt: row.updated_at,
    collectedDate: row.collected_date,
    date: row.collected_date,
  };
}

export function leadToSupabaseRow(lead: Lead): SupabaseLeadRow {
  const normalizedPhone =
    normalizeBdPhone(lead.phone || lead.rawPhone) ||
    lead.phone.trim() ||
    lead.rawPhone.trim();
  const facebookNormalized =
    lead.normalizedFacebookLink?.trim() || normalizeFacebookUrl(lead.facebookLink);
  const collectedDate = clampDateToDhakaToday(
    lead.collectedDate ?? lead.date ?? lead.createdAt,
    getAuthoritativeDhakaTodayYmd()
  ).ymd;

  return {
    id: lead.id,
    customer_name: normalizeVehicleType(lead.customerName) || lead.customerName,
    phone: normalizedPhone,
    raw_phone: lead.rawPhone || normalizedPhone,
    phone_normalized: normalizedPhone,
    facebook_link: lead.facebookLink ?? '',
    facebook_normalized: facebookNormalized,
    notes: lead.notes ?? '',
    collector_id: lead.collectorId,
    collector_name: lead.collectorName,
    assigned_agent_id: lead.assignedAgentId ?? null,
    assigned_agent_name: lead.assignedAgentName ?? null,
    status: sanitizeCallStatus(lead.status),
    follow_up_at: lead.followUpAt ?? null,
    last_call_notes: lead.lastCallNotes ?? '',
    collected_date: collectedDate,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
  };
}

export function rowToCallLog(row: SupabaseCallLogRow): CallLog {
  return {
    id: row.id,
    leadId: row.lead_id,
    customerName: normalizeVehicleType(row.customer_name) || row.customer_name,
    phone: row.phone,
    agentId: row.agent_id?.trim() || slugId('agent', row.agent_name) || 'agent-tanjin',
    agentName: row.agent_name,
    previousStatus: sanitizeCallStatus(row.previous_status),
    newStatus: sanitizeCallStatus(row.new_status),
    notes: row.notes ?? '',
    followUpAt: row.follow_up_at,
    timestamp: row.created_at,
  };
}

export function callLogToSupabaseRow(log: CallLog): SupabaseCallLogRow {
  const callDate = parseDateToYmd(log.timestamp) ?? getLocalDateString();
  return {
    id: log.id,
    lead_id: log.leadId,
    customer_name: normalizeVehicleType(log.customerName) || log.customerName,
    phone: normalizeBdPhone(log.phone) || log.phone,
    agent_id: log.agentId,
    agent_name: log.agentName,
    previous_status: sanitizeCallStatus(log.previousStatus),
    new_status: sanitizeCallStatus(log.newStatus),
    notes: log.notes ?? '',
    follow_up_at: log.followUpAt ?? null,
    call_date: callDate,
    created_at: log.timestamp,
  };
}

export function rowToPaidCustomer(row: SupabasePaidCustomerRow): PaidCustomer {
  const agentName = row.assigned_agent_name?.trim() || null;
  return {
    id: row.id,
    leadId: row.lead_id?.trim() || (row.id.startsWith('PC-MAN-') ? '' : row.id.replace(/^PC-/, '')),
    customerName: normalizeVehicleType(row.customer_name) || row.customer_name,
    phone: row.phone,
    assignedAgentId:
      row.assigned_agent_id?.trim() || (agentName ? slugId('agent', agentName) : null),
    assignedAgentName: agentName,
    confirmedDate: row.confirmed_date,
    renewalDate: row.renewal_date,
    renewalStatus: sanitizeRenewalStatus(row.renewal_status),
    lastRenewedAt: row.last_renewed_at ?? null,
    packageName: sanitizePaidPackageName(row.package_name),
    notes: row.notes ?? '',
    createdAt: row.created_at || row.updated_at,
    updatedAt: row.updated_at,
  };
}

export function paidCustomerToSupabaseRow(
  customer: PaidCustomer,
  facebookLink = ''
): SupabasePaidCustomerRow {
  return {
    id: customer.id,
    lead_id: customer.leadId,
    customer_name: normalizeVehicleType(customer.customerName) || customer.customerName,
    phone: normalizeBdPhone(customer.phone) || customer.phone.trim(),
    facebook_link: facebookLink,
    assigned_agent_id: customer.assignedAgentId ?? null,
    assigned_agent_name: customer.assignedAgentName ?? null,
    confirmed_date: customer.confirmedDate,
    renewal_date: customer.renewalDate,
    renewal_status: sanitizeRenewalStatus(customer.renewalStatus),
    last_renewed_at: customer.lastRenewedAt ?? null,
    package_name: sanitizePaidPackageName(customer.packageName),
    notes: customer.notes ?? '',
    created_at: customer.createdAt,
    updated_at: customer.updatedAt,
  };
}

function toLegacySupabasePaidCustomerRow(
  row: SupabasePaidCustomerRow
): SupabasePaidCustomerRow {
  const { package_name: _ignored, ...rest } = row;
  return rest;
}

export function rowToContentPost(row: SupabaseContentPostRow): ContentPost {
  const facebookLink = row.facebook_link ?? '';
  const websiteLink = row.website_link ?? '';
  const tiktokLink = row.tiktok_link ?? '';
  const instagramLink = row.instagram_link ?? '';
  const twitterLink = row.twitter_link ?? '';
  return {
    id: row.id,
    facebookLink,
    normalizedFacebookLink:
      row.facebook_normalized ?? (facebookLink ? normalizePostUrl(facebookLink) : ''),
    websiteLink,
    normalizedWebsiteLink:
      row.website_normalized ?? (websiteLink ? normalizePostUrl(websiteLink) : ''),
    tiktokLink,
    normalizedTiktokLink:
      row.tiktok_normalized ?? (tiktokLink ? normalizePostUrl(tiktokLink) : ''),
    instagramLink,
    normalizedInstagramLink:
      row.instagram_normalized ?? (instagramLink ? normalizePostUrl(instagramLink) : ''),
    twitterLink,
    normalizedTwitterLink:
      row.twitter_normalized ?? (twitterLink ? normalizePostUrl(twitterLink) : ''),
    note: row.title ?? '',
    posterId: row.poster_id?.trim() || 'poster-kawsar',
    posterName: row.poster_name?.trim() || 'Kawsar',
    createdAt: row.created_at,
  };
}

export function contentPostToSupabaseRow(post: ContentPost): SupabaseContentPostRow {
  const fbNorm = post.facebookLink
    ? post.normalizedFacebookLink || normalizePostUrl(post.facebookLink)
    : '';
  const webNorm = post.websiteLink
    ? post.normalizedWebsiteLink || normalizePostUrl(post.websiteLink)
    : '';
  const tiktokNorm = post.tiktokLink
    ? post.normalizedTiktokLink || normalizePostUrl(post.tiktokLink)
    : '';
  const igNorm = post.instagramLink
    ? post.normalizedInstagramLink || normalizePostUrl(post.instagramLink)
    : '';
  const twNorm = post.twitterLink
    ? post.normalizedTwitterLink || normalizePostUrl(post.twitterLink)
    : '';
  const postedDate = parseDateToYmd(post.createdAt) ?? getLocalDateString();
  return {
    id: post.id,
    title: post.note ?? '',
    facebook_link: post.facebookLink ?? '',
    facebook_normalized: fbNorm,
    website_link: post.websiteLink ?? '',
    website_normalized: webNorm,
    tiktok_link: post.tiktokLink ?? '',
    tiktok_normalized: tiktokNorm,
    instagram_link: post.instagramLink ?? '',
    instagram_normalized: igNorm,
    twitter_link: post.twitterLink ?? '',
    twitter_normalized: twNorm,
    poster_id: post.posterId,
    poster_name: post.posterName,
    posted_date: postedDate,
    created_at: post.createdAt,
  };
}

function toLegacySupabaseContentPostRow(row: SupabaseContentPostRow): SupabaseContentPostRow {
  return {
    id: row.id,
    title: row.title,
    facebook_link: row.facebook_link,
    facebook_normalized: row.facebook_normalized,
    website_link: row.website_link,
    website_normalized: row.website_normalized,
    poster_id: row.poster_id,
    poster_name: row.poster_name,
    posted_date: row.posted_date,
    created_at: row.created_at,
  };
}

export function rowToDuplicateAttempt(row: SupabaseDuplicateAttemptRow): DuplicateAttempt {
  const collectorName = row.collector_name?.trim() || 'Unknown';
  return {
    id: row.id,
    collectorId: row.collector_id?.trim() || slugId('collector', collectorName) || 'collector-farhan',
    collectorName,
    attemptedName: row.attempted_name ?? '',
    attemptedPhone: row.attempted_phone ?? '',
    attemptedFacebook: row.attempted_fb ?? '',
    matchedBy: row.matched_by === 'facebook' ? 'facebook' : 'phone',
    existingCollectorName: row.existing_collector_name ?? '',
    existingDate: row.existing_date ?? '',
    timestamp: row.created_at,
  };
}

export function duplicateAttemptToSupabaseRow(
  attempt: DuplicateAttempt,
  existingLeadId = ''
): SupabaseDuplicateAttemptRow {
  const attemptDate = parseDateToYmd(attempt.timestamp) ?? getLocalDateString();
  return {
    id: attempt.id,
    attempted_phone: attempt.attemptedPhone ?? '',
    attempted_fb: attempt.attemptedFacebook ?? '',
    attempted_name: attempt.attemptedName ?? '',
    collector_id: attempt.collectorId,
    collector_name: attempt.collectorName,
    matched_by: attempt.matchedBy,
    existing_lead_id: existingLeadId,
    existing_collector_name: attempt.existingCollectorName ?? '',
    existing_date: attempt.existingDate ?? '',
    attempt_date: attemptDate,
    created_at: attempt.timestamp,
  };
}

export function rowToAuditLog(row: SupabaseAuditLogRow): AuditLog {
  return {
    id: row.id,
    actorId: row.actor_id?.trim() || slugId('user', row.actor_name) || 'admin-1',
    actorName: row.actor_name,
    actorRole: (row.actor_role as UserRole) || 'admin',
    action: row.action as AuditAction,
    details: row.details ?? '',
    timestamp: row.created_at,
  };
}

export function rowToSettings(row: SupabaseSettingsRow): AppSettings {
  return {
    autoAssignEnabled: row.auto_assign_enabled,
    roundRobinIndex: row.round_robin_index,
    disabledAgentIds: sanitizeDisabledAgentIds(row.disabled_agents),
    googleSheetsWebhookUrl:
      row.google_sheets_webhook_url || FALLBACK_GOOGLE_SHEETS_WEBHOOK_URL,
    callScript: row.call_script || DEFAULT_CALL_SCRIPT,
    lastSyncedAt: row.last_synced_at,
  };
}

export const LEAD_SELECT_COLUMNS =
  'id, customer_name, phone, facebook_link, notes, collector_id, collector_name, assigned_agent_id, assigned_agent_name, status, follow_up_at, last_call_notes, collected_date, created_at, updated_at';

export const LEAD_DUP_CHECK_COLUMNS =
  'id, customer_name, phone, facebook_link, collector_id, collector_name, assigned_agent_id, assigned_agent_name, status, follow_up_at, last_call_notes, collected_date, created_at, updated_at';

export const CALL_LOG_SELECT_COLUMNS =
  'id, lead_id, customer_name, phone, agent_id, agent_name, previous_status, new_status, notes, follow_up_at, created_at';

export const CALL_LOG_DEDUP_SELECT_COLUMNS =
  'id, lead_id, phone, agent_id, agent_name, previous_status, call_date, created_at';

export const PAID_CUSTOMER_SELECT_COLUMNS =
  'id, lead_id, customer_name, phone, assigned_agent_id, assigned_agent_name, confirmed_date, renewal_date, renewal_status, last_renewed_at, package_name, notes, created_at, updated_at';

export const PAID_CUSTOMER_LEGACY_SELECT_COLUMNS =
  'id, lead_id, customer_name, phone, assigned_agent_id, assigned_agent_name, confirmed_date, renewal_date, renewal_status, last_renewed_at, notes, created_at, updated_at';

export const KAWSAR_POST_SELECT_COLUMNS =
  'id, title, facebook_link, website_link, tiktok_link, instagram_link, twitter_link, poster_id, poster_name, created_at';

export const KAWSAR_POST_LEGACY_SELECT_COLUMNS =
  'id, title, facebook_link, website_link, poster_id, poster_name, created_at';

export const DUPLICATE_ATTEMPT_SELECT_COLUMNS =
  'id, attempted_phone, attempted_fb, attempted_name, collector_id, collector_name, matched_by, existing_lead_id, existing_collector_name, existing_date, created_at';

export const AUDIT_LOG_SELECT_COLUMNS =
  'id, actor_id, actor_name, actor_role, action, details, created_at';

export const SETTINGS_SELECT_COLUMNS =
  'id, auto_assign_enabled, round_robin_index, disabled_agents, google_sheets_webhook_url, call_script, last_synced_at, updated_at';

export const SETTINGS_LEGACY_SELECT_COLUMNS =
  'id, auto_assign_enabled, round_robin_index, google_sheets_webhook_url, call_script, last_synced_at, updated_at';

export const SETTINGS_ROUTING_SELECT_COLUMNS =
  'auto_assign_enabled, round_robin_index, disabled_agents';

export const SETTINGS_ROUTING_LEGACY_SELECT_COLUMNS =
  'auto_assign_enabled, round_robin_index';

const KAWSAR_POST_LEGACY_NORM_COLUMNS = [
  'facebook_normalized',
  'website_normalized',
] as const;

const KAWSAR_POST_EXTENDED_NORM_COLUMNS = [
  'facebook_normalized',
  'website_normalized',
  'tiktok_normalized',
  'instagram_normalized',
  'twitter_normalized',
] as const;

let supabaseSupportsExtendedKawsarColumns: boolean | null = null;
let supabaseSupportsDisabledAgentsColumn: boolean | null = null;

export function resetSupabaseKawsarColumnCacheForTest(): void {
  supabaseSupportsExtendedKawsarColumns = null;
  supabaseSupportsPaidPackageColumn = null;
  supabaseSupportsDisabledAgentsColumn = null;
}

/**
 * Builds a safely quoted PostgREST `.or(...)` filter string from column/value equality pairs.
 */
export function buildPostgrestEqOrFilter(
  conditions: Array<{ column: string; value: string }>
): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const cond of conditions) {
    const col = cond.column.trim();
    const val = cond.value.trim();
    if (!col || !val) continue;
    const dedupKey = `${col}\u0000${val}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const escaped = val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    parts.push(`${col}.eq."${escaped}"`);
  }
  return parts.join(',');
}

const queryDeduplicator = new InFlightDeduplicator();

let routingSettingsCache: {
  fetchedAt: number;
  value: {
    autoAssignEnabled: boolean;
    roundRobinIndex: number;
    disabledAgentIds: string[];
    hasDisabledAgentsColumn: boolean;
  };
} | null = null;

export function invalidateRoutingSettingsCache(): void {
  routingSettingsCache = null;
}

let auditLogsCache: {
  fetchedAt: number;
  limit: number;
  logs: AuditLog[];
} | null = null;

export function invalidateAuditLogsCache(): void {
  auditLogsCache = null;
}

async function queryKawsarPostsWithFallback<T>(
  buildQuery: (columns: string) => PromiseLike<{
    data: T[] | null;
    error: { code?: string; message?: string } | null;
  }>
): Promise<{
  data: T[] | null;
  error: { code?: string; message?: string } | null;
}> {
  const primaryCols =
    supabaseSupportsExtendedKawsarColumns === false
      ? KAWSAR_POST_LEGACY_SELECT_COLUMNS
      : KAWSAR_POST_SELECT_COLUMNS;

  const res = await buildQuery(primaryCols);
  if (
    res.error &&
    supabaseSupportsExtendedKawsarColumns !== false &&
    (isMissingColumnError(res.error, 'tiktok_link') ||
      isMissingColumnError(res.error, 'instagram_link') ||
      isMissingColumnError(res.error, 'twitter_link'))
  ) {
    supabaseSupportsExtendedKawsarColumns = false;
    return await buildQuery(KAWSAR_POST_LEGACY_SELECT_COLUMNS);
  }
  if (!res.error && primaryCols === KAWSAR_POST_SELECT_COLUMNS) {
    supabaseSupportsExtendedKawsarColumns = true;
  }
  return res;
}

async function queryPaidCustomersWithFallback(
  limitCount: number
): Promise<{
  data: SupabasePaidCustomerRow[] | null;
  error: { code?: string; message?: string } | null;
}> {
  const primaryCols =
    supabaseSupportsPaidPackageColumn === false
      ? PAID_CUSTOMER_LEGACY_SELECT_COLUMNS
      : PAID_CUSTOMER_SELECT_COLUMNS;

  const res = await supabase
    .from('paid_customers')
    .select(primaryCols)
    .order('renewal_date', { ascending: true })
    .limit(limitCount);

  if (
    res.error &&
    supabaseSupportsPaidPackageColumn !== false &&
    isMissingColumnError(res.error, 'package_name')
  ) {
    supabaseSupportsPaidPackageColumn = false;
    const legacyRes = await supabase
      .from('paid_customers')
      .select(PAID_CUSTOMER_LEGACY_SELECT_COLUMNS)
      .order('renewal_date', { ascending: true })
      .limit(limitCount);
    return {
      data: (legacyRes.data as SupabasePaidCustomerRow[] | null) ?? null,
      error: legacyRes.error,
    };
  }
  if (!res.error && primaryCols === PAID_CUSTOMER_SELECT_COLUMNS) {
    supabaseSupportsPaidPackageColumn = true;
  }
  return {
    data: (res.data as SupabasePaidCustomerRow[] | null) ?? null,
    error: res.error,
  };
}

async function queryGlobalSettingsWithFallback(): Promise<{
  data: Partial<SupabaseSettingsRow> | null;
  error: { code?: string; message?: string } | null;
}> {
  const primaryCols =
    supabaseSupportsDisabledAgentsColumn === false
      ? SETTINGS_LEGACY_SELECT_COLUMNS
      : SETTINGS_SELECT_COLUMNS;

  const res = await supabase
    .from('app_settings')
    .select(primaryCols)
    .eq('id', 'global')
    .maybeSingle();

  if (
    res.error &&
    supabaseSupportsDisabledAgentsColumn !== false &&
    isMissingColumnError(res.error, 'disabled_agents')
  ) {
    supabaseSupportsDisabledAgentsColumn = false;
    const legacyRes = await supabase
      .from('app_settings')
      .select(SETTINGS_LEGACY_SELECT_COLUMNS)
      .eq('id', 'global')
      .maybeSingle();
    return {
      data: (legacyRes.data as Partial<SupabaseSettingsRow> | null) ?? null,
      error: legacyRes.error,
    };
  }
  if (!res.error && primaryCols === SETTINGS_SELECT_COLUMNS) {
    supabaseSupportsDisabledAgentsColumn = true;
  }
  return {
    data: (res.data as Partial<SupabaseSettingsRow> | null) ?? null,
    error: res.error,
  };
}

export async function fetchBootstrapFromSupabase(
  role: UserRole,
  todayYmd: string,
  options?: { scope?: 'today' | 'all' }
): Promise<{
  ok: boolean;
  scope?: 'today' | 'all';
  schemaMissing?: boolean;
  leads?: Lead[];
  callLogs?: CallLog[];
  contentPosts?: ContentPost[];
  paidCustomers?: PaidCustomer[];
  duplicateAttempts?: DuplicateAttempt[];
  auditLogs?: AuditLog[];
  settings?: AppSettings;
  settingsHasDisabledAgentsColumn?: boolean;
  error?: string;
}> {
  const scope: 'today' | 'all' =
    role === 'admin' && options?.scope === 'all' ? 'all' : 'today';

  return queryDeduplicator.run(`bootstrap:${role}:${todayYmd}:${scope}`, async () => {
    try {
      const isAdmin = role === 'admin';
      const needsLeads = isAdmin || role === 'agent' || role === 'collector';
      const needsCallLogs = isAdmin || role === 'agent';
      const needsPosts = isAdmin || role === 'poster';
      const needsPaid = isAdmin || role === 'agent';
      const needsDuplicates = isAdmin || role === 'collector';
      const needsAudit = isAdmin && scope === 'all';

      const leadsQuery = !needsLeads
        ? Promise.resolve({
            data: undefined as SupabaseLeadRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : isAdmin && scope === 'all'
        ? supabase
            .from('leads')
            .select(LEAD_SELECT_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(2000)
        : isAdmin
        ? supabase
            .from('leads')
            .select(LEAD_SELECT_COLUMNS)
            .or(`collected_date.gte.${todayYmd},follow_up_at.not.is.null,status.eq.Pending`)
            .order('created_at', { ascending: false })
            .limit(800)
        : role === 'agent'
        ? supabase
            .from('leads')
            .select(LEAD_SELECT_COLUMNS)
            .or(`collected_date.gte.${todayYmd},follow_up_at.not.is.null`)
            .order('updated_at', { ascending: false })
            .limit(1000)
        : supabase
            .from('leads')
            .select(LEAD_SELECT_COLUMNS)
            .gte('collected_date', todayYmd)
            .order('created_at', { ascending: false })
            .limit(500);

      const callLogsQuery = !needsCallLogs
        ? Promise.resolve({
            data: undefined as SupabaseCallLogRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : isAdmin && scope === 'all'
        ? supabase
            .from('call_logs')
            .select(CALL_LOG_SELECT_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(2000)
        : supabase
            .from('call_logs')
            .select(CALL_LOG_SELECT_COLUMNS)
            .eq('call_date', todayYmd)
            .order('created_at', { ascending: false })
            .limit(isAdmin ? 800 : 500);

      const postsQuery = !needsPosts
        ? Promise.resolve({
            data: undefined as SupabaseContentPostRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : queryKawsarPostsWithFallback<SupabaseContentPostRow>((cols) => {
            const base = supabase.from('kawsar_posts').select(cols);
            if (isAdmin && scope === 'all') {
              return base.order('created_at', { ascending: false }).limit(1000) as unknown as PromiseLike<{
                data: SupabaseContentPostRow[] | null;
                error: { code?: string; message?: string } | null;
              }>;
            }
            return base
              .eq('posted_date', todayYmd)
              .order('created_at', { ascending: false })
              .limit(300) as unknown as PromiseLike<{
              data: SupabaseContentPostRow[] | null;
              error: { code?: string; message?: string } | null;
            }>;
          });

      const paidQuery = !needsPaid
        ? Promise.resolve({
            data: undefined as SupabasePaidCustomerRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : queryPaidCustomersWithFallback(1000);

      const dupQuery = !needsDuplicates
        ? Promise.resolve({
            data: undefined as SupabaseDuplicateAttemptRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : isAdmin && scope === 'all'
        ? supabase
            .from('duplicate_attempts')
            .select(DUPLICATE_ATTEMPT_SELECT_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(500)
        : supabase
            .from('duplicate_attempts')
            .select(DUPLICATE_ATTEMPT_SELECT_COLUMNS)
            .eq('attempt_date', todayYmd)
            .order('created_at', { ascending: false })
            .limit(200);

      const auditQuery = !needsAudit
        ? Promise.resolve({
            data: undefined as SupabaseAuditLogRow[] | undefined,
            error: null as { code?: string; message?: string } | null,
          })
        : supabase
            .from('audit_logs')
            .select(AUDIT_LOG_SELECT_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(300);

      const settingsQuery = queryGlobalSettingsWithFallback();

      const [
        leadsRes,
        callLogsRes,
        postsRes,
        paidRes,
        dupRes,
        auditRes,
        settingsRes,
      ] = await Promise.all([
        leadsQuery,
        callLogsQuery,
        postsQuery,
        paidQuery,
        dupQuery,
        auditQuery,
        settingsQuery,
      ]);

      const primaryErr = leadsRes.error || (role === 'poster' ? postsRes.error : null);
      if (primaryErr) {
        return {
          ok: false,
          scope,
          schemaMissing: isSchemaMissingError(primaryErr),
          error: primaryErr.message,
        };
      }

      const hasDisabledColumn = Boolean(
        settingsRes.data &&
          'disabled_agents' in (settingsRes.data as Record<string, unknown>) &&
          (settingsRes.data as Record<string, unknown>).disabled_agents !== undefined
      );

      if (settingsRes.data) {
        routingSettingsCache = {
          fetchedAt: Date.now(),
          value: {
            autoAssignEnabled: Boolean(settingsRes.data.auto_assign_enabled),
            roundRobinIndex: Number(settingsRes.data.round_robin_index) || 0,
            disabledAgentIds: sanitizeDisabledAgentIds(settingsRes.data.disabled_agents),
            hasDisabledAgentsColumn: hasDisabledColumn,
          },
        };
      }

      if (Array.isArray(auditRes.data)) {
        auditLogsCache = {
          fetchedAt: Date.now(),
          limit: 300,
          logs: (auditRes.data as SupabaseAuditLogRow[]).map(rowToAuditLog),
        };
      }

      return {
        ok: true,
        scope,
        leads: Array.isArray(leadsRes.data)
          ? (leadsRes.data as SupabaseLeadRow[]).map(rowToLead)
          : undefined,
        callLogs: Array.isArray(callLogsRes.data)
          ? (callLogsRes.data as SupabaseCallLogRow[]).map(rowToCallLog)
          : undefined,
        contentPosts: Array.isArray(postsRes.data)
          ? (postsRes.data as SupabaseContentPostRow[]).map(rowToContentPost)
          : undefined,
        paidCustomers: Array.isArray(paidRes.data)
          ? (paidRes.data as SupabasePaidCustomerRow[]).map(rowToPaidCustomer)
          : undefined,
        duplicateAttempts: Array.isArray(dupRes.data)
          ? (dupRes.data as SupabaseDuplicateAttemptRow[]).map(rowToDuplicateAttempt)
          : undefined,
        auditLogs: Array.isArray(auditRes.data)
          ? (auditRes.data as SupabaseAuditLogRow[]).map(rowToAuditLog)
          : undefined,
        settings: settingsRes.data
          ? rowToSettings(settingsRes.data as SupabaseSettingsRow)
          : undefined,
        settingsHasDisabledAgentsColumn: hasDisabledColumn,
      };
    } catch (err) {
      return {
        ok: false,
        scope,
        error: err instanceof Error ? err.message : 'Supabase connection error.',
      };
    }
  });
}

export async function fetchHistoricalScopeFromSupabase(
  req: HistoryScopeRequest,
  todayYmd: string
): Promise<{
  ok: boolean;
  leads?: Lead[];
  callLogs?: CallLog[];
  contentPosts?: ContentPost[];
  duplicateAttempts?: DuplicateAttempt[];
  error?: string;
}> {
  const dedupKey =
    req.kind === 'custom'
      ? `history:custom:${req.startDate}:${req.endDate}`
      : req.kind === 'date'
      ? `history:date:${req.date}`
      : `history:${req.kind}`;

  return queryDeduplicator.run(dedupKey, async () => {
    try {
      if (req.kind === 'kawsar_all') {
        const postsRes = await queryKawsarPostsWithFallback<SupabaseContentPostRow>((cols) =>
          supabase
            .from('kawsar_posts')
            .select(cols)
            .order('created_at', { ascending: false })
            .limit(1000) as unknown as PromiseLike<{
            data: SupabaseContentPostRow[] | null;
            error: { code?: string; message?: string } | null;
          }>
        );
        if (postsRes.error) {
          return { ok: false, error: postsRes.error.message };
        }
        return {
          ok: true,
          contentPosts: ((postsRes.data ?? []) as SupabaseContentPostRow[]).map(rowToContentPost),
        };
      }

      let startYmd: string | null = null;
      let endYmd: string | null = null;
      if (req.kind === 'week') {
        startYmd = addDaysToYmd(todayYmd, -6);
        endYmd = todayYmd;
      } else if (req.kind === 'month') {
        startYmd = `${todayYmd.slice(0, 7)}-01`;
        endYmd = todayYmd;
      } else if (req.kind === 'date') {
        startYmd = req.date.trim();
        endYmd = req.date.trim();
      } else if (req.kind === 'custom') {
        const a = req.startDate.trim();
        const b = req.endDate.trim();
        if (a && b) {
          startYmd = a <= b ? a : b;
          endYmd = a <= b ? b : a;
        } else {
          startYmd = a || null;
          endYmd = b || null;
        }
      }

      let leadsQ = supabase.from('leads').select(LEAD_SELECT_COLUMNS);
      if (startYmd) leadsQ = leadsQ.gte('collected_date', startYmd);
      if (endYmd) leadsQ = leadsQ.lte('collected_date', endYmd);
      const leadsPromise = leadsQ.order('created_at', { ascending: false }).limit(2000);

      let logsQ = supabase.from('call_logs').select(CALL_LOG_SELECT_COLUMNS);
      if (startYmd) logsQ = logsQ.gte('call_date', startYmd);
      if (endYmd) logsQ = logsQ.lte('call_date', endYmd);
      const logsPromise = logsQ.order('created_at', { ascending: false }).limit(2000);

      const postsPromise = queryKawsarPostsWithFallback<SupabaseContentPostRow>((cols) => {
        let q = supabase.from('kawsar_posts').select(cols);
        if (startYmd) q = q.gte('posted_date', startYmd);
        if (endYmd) q = q.lte('posted_date', endYmd);
        return q.order('created_at', { ascending: false }).limit(1000) as unknown as PromiseLike<{
          data: SupabaseContentPostRow[] | null;
          error: { code?: string; message?: string } | null;
        }>;
      });

      let dupQ = supabase.from('duplicate_attempts').select(DUPLICATE_ATTEMPT_SELECT_COLUMNS);
      if (startYmd) dupQ = dupQ.gte('attempt_date', startYmd);
      if (endYmd) dupQ = dupQ.lte('attempt_date', endYmd);
      const dupPromise = dupQ.order('created_at', { ascending: false }).limit(500);

      const [leadsRes, logsRes, postsRes, dupRes] = await Promise.all([
        leadsPromise,
        logsPromise,
        postsPromise,
        dupPromise,
      ]);

      if (leadsRes.error) {
        return { ok: false, error: leadsRes.error.message };
      }

      return {
        ok: true,
        leads: ((leadsRes.data ?? []) as SupabaseLeadRow[]).map(rowToLead),
        callLogs: Array.isArray(logsRes.data)
          ? (logsRes.data as SupabaseCallLogRow[]).map(rowToCallLog)
          : undefined,
        contentPosts: Array.isArray(postsRes.data)
          ? (postsRes.data as SupabaseContentPostRow[]).map(rowToContentPost)
          : undefined,
        duplicateAttempts: Array.isArray(dupRes.data)
          ? (dupRes.data as SupabaseDuplicateAttemptRow[]).map(rowToDuplicateAttempt)
          : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load historical Supabase scope.',
      };
    }
  });
}

export async function fetchAuditLogsFromSupabase(
  limitCount = 200,
  options?: { force?: boolean }
): Promise<{ ok: boolean; auditLogs?: AuditLog[]; error?: string }> {
  const now = Date.now();
  if (
    !options?.force &&
    auditLogsCache &&
    auditLogsCache.limit >= limitCount &&
    now - auditLogsCache.fetchedAt < AUDIT_LOGS_FRESHNESS_MS
  ) {
    return { ok: true, auditLogs: auditLogsCache.logs };
  }

  return queryDeduplicator.run(`audit_logs:${limitCount}`, async () => {
    try {
      const { data, error } = await supabase
        .from('audit_logs')
        .select(AUDIT_LOG_SELECT_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(limitCount);

      if (error) {
        return { ok: false, error: error.message };
      }

      const logs = ((data ?? []) as SupabaseAuditLogRow[]).map(rowToAuditLog);
      auditLogsCache = {
        fetchedAt: Date.now(),
        limit: limitCount,
        logs,
      };
      return { ok: true, auditLogs: logs };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to fetch audit logs from Supabase.',
      };
    }
  });
}

export async function fetchRoutingSettingsFromSupabase(options?: {
  force?: boolean;
}): Promise<{
  autoAssignEnabled: boolean;
  roundRobinIndex: number;
  disabledAgentIds: string[];
  hasDisabledAgentsColumn: boolean;
} | null> {
  const now = Date.now();
  if (
    !options?.force &&
    routingSettingsCache &&
    now - routingSettingsCache.fetchedAt < ROUTING_SETTINGS_FRESHNESS_MS
  ) {
    return routingSettingsCache.value;
  }

  return queryDeduplicator.run('settings:routing', async () => {
    try {
      const primaryCols =
        supabaseSupportsDisabledAgentsColumn === false
          ? SETTINGS_ROUTING_LEGACY_SELECT_COLUMNS
          : SETTINGS_ROUTING_SELECT_COLUMNS;

      const primaryRes = await supabase
        .from('app_settings')
        .select(primaryCols)
        .eq('id', 'global')
        .maybeSingle();

      let data: Partial<SupabaseSettingsRow> | null =
        (primaryRes.data as Partial<SupabaseSettingsRow> | null) ?? null;
      let error = primaryRes.error;

      if (
        error &&
        supabaseSupportsDisabledAgentsColumn !== false &&
        isMissingColumnError(error, 'disabled_agents')
      ) {
        supabaseSupportsDisabledAgentsColumn = false;
        const legacyRes = await supabase
          .from('app_settings')
          .select(SETTINGS_ROUTING_LEGACY_SELECT_COLUMNS)
          .eq('id', 'global')
          .maybeSingle();
        data = (legacyRes.data as Partial<SupabaseSettingsRow> | null) ?? null;
        error = legacyRes.error;
      }

      if (error || !data) return null;
      if (primaryCols === SETTINGS_ROUTING_SELECT_COLUMNS) {
        supabaseSupportsDisabledAgentsColumn = true;
      }

      const row = data;
      const value = {
        autoAssignEnabled: Boolean(row.auto_assign_enabled),
        roundRobinIndex: Math.max(0, Math.floor(Number(row.round_robin_index) || 0)),
        disabledAgentIds: sanitizeDisabledAgentIds(row.disabled_agents),
        hasDisabledAgentsColumn:
          'disabled_agents' in (row as Record<string, unknown>) &&
          row.disabled_agents !== undefined,
      };
      routingSettingsCache = { fetchedAt: Date.now(), value };
      return value;
    } catch {
      return null;
    }
  });
}

export async function checkLeadDuplicateInSupabase(
  rawPhone: string,
  rawFacebookLink: string,
  options?: { excludeLeadId?: string }
): Promise<{
  ok: boolean;
  isDuplicate: boolean;
  matchedBy?: 'phone' | 'facebook';
  existingLead?: Lead;
  schemaMissing?: boolean;
  error?: string;
}> {
  const excludeId = options?.excludeLeadId?.trim();
  const phoneNorm = normalizeBdPhone(rawPhone);
  const fbNorm = normalizeFacebookUrl(rawFacebookLink);

  if (!phoneNorm && !fbNorm) {
    return { ok: true, isDuplicate: false };
  }

  try {
    const conditions: Array<{ column: string; value: string }> = [];
    if (phoneNorm) conditions.push({ column: 'phone_normalized', value: phoneNorm });
    if (fbNorm) conditions.push({ column: 'facebook_normalized', value: fbNorm });

    let query = supabase.from('leads').select(LEAD_DUP_CHECK_COLUMNS);
    if (conditions.length === 1) {
      query = query.eq(conditions[0].column, conditions[0].value);
    } else {
      query = query.or(buildPostgrestEqOrFilter(conditions));
    }
    if (excludeId) {
      query = query.neq('id', excludeId);
    }
    const { data, error } = await query.limit(1).maybeSingle();

    if (error) {
      return {
        ok: false,
        isDuplicate: false,
        schemaMissing: isSchemaMissingError(error),
        error: error.message,
      };
    }
    if (data) {
      const existingLead = rowToLead(data as SupabaseLeadRow);
      const existingPhoneNorm = normalizeBdPhone(existingLead.phone);
      const matchedBy: 'phone' | 'facebook' =
        phoneNorm && existingPhoneNorm === phoneNorm ? 'phone' : 'facebook';
      return {
        ok: true,
        isDuplicate: true,
        matchedBy,
        existingLead,
      };
    }

    return { ok: true, isDuplicate: false };
  } catch (err) {
    return {
      ok: false,
      isDuplicate: false,
      error: err instanceof Error ? err.message : 'Supabase duplicate check failed.',
    };
  }
}

export async function checkLeadsBatchDuplicateInSupabase(
  candidates: Array<{ phone: string; facebookLink: string }>
): Promise<{
  ok: boolean;
  byPhone: Map<string, Lead>;
  byFacebook: Map<string, Lead>;
  error?: string;
}> {
  const byPhone = new Map<string, Lead>();
  const byFacebook = new Map<string, Lead>();
  if (candidates.length === 0) {
    return { ok: true, byPhone, byFacebook };
  }

  const phoneNorms = Array.from(
    new Set(candidates.map((c) => normalizeBdPhone(c.phone)).filter((v): v is string => Boolean(v)))
  );
  const fbNorms = Array.from(
    new Set(candidates.map((c) => normalizeFacebookUrl(c.facebookLink)).filter(Boolean))
  );

  if (phoneNorms.length === 0 && fbNorms.length === 0) {
    return { ok: true, byPhone, byFacebook };
  }

  try {
    const CHUNK = 100;
    const ops: Array<PromiseLike<{ data: SupabaseLeadRow[] | null; error: { message: string } | null }>> = [];

    for (let i = 0; i < phoneNorms.length; i += CHUNK) {
      const slice = phoneNorms.slice(i, i + CHUNK);
      ops.push(
        supabase
          .from('leads')
          .select(LEAD_DUP_CHECK_COLUMNS)
          .in('phone_normalized', slice) as unknown as PromiseLike<{
          data: SupabaseLeadRow[] | null;
          error: { message: string } | null;
        }>
      );
    }

    for (let i = 0; i < fbNorms.length; i += CHUNK) {
      const slice = fbNorms.slice(i, i + CHUNK);
      ops.push(
        supabase
          .from('leads')
          .select(LEAD_DUP_CHECK_COLUMNS)
          .in('facebook_normalized', slice) as unknown as PromiseLike<{
          data: SupabaseLeadRow[] | null;
          error: { message: string } | null;
        }>
      );
    }

    const results = await Promise.all(ops);
    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) {
      return { ok: false, byPhone, byFacebook, error: firstErr.message };
    }

    for (const res of results) {
      for (const row of res.data ?? []) {
        const lead = rowToLead(row);
        const pNorm = normalizeBdPhone(lead.phone);
        if (pNorm && !byPhone.has(pNorm)) {
          byPhone.set(pNorm, lead);
        }
        const fNorm = lead.normalizedFacebookLink || normalizeFacebookUrl(lead.facebookLink);
        if (fNorm && !byFacebook.has(fNorm)) {
          byFacebook.set(fNorm, lead);
        }
      }
    }

    return { ok: true, byPhone, byFacebook };
  } catch (err) {
    return {
      ok: false,
      byPhone,
      byFacebook,
      error: err instanceof Error ? err.message : 'Batch duplicate lookup failed.',
    };
  }
}

export async function checkPostDuplicateInSupabase(
  rawFacebookLink: string,
  rawWebsiteLink: string,
  rawTiktokLink = '',
  rawInstagramLink = '',
  rawTwitterLink = ''
): Promise<{
  ok: boolean;
  isDuplicate: boolean;
  matchedField?: PostLinkField;
  existingPost?: ContentPost;
  schemaMissing?: boolean;
  error?: string;
}> {
  try {
    const targets: Array<{ field: PostLinkField; norm: string }> = [
      { field: 'Facebook Link' as PostLinkField, norm: rawFacebookLink.trim() ? normalizePostUrl(rawFacebookLink) : '' },
      { field: 'Website Link' as PostLinkField, norm: rawWebsiteLink.trim() ? normalizePostUrl(rawWebsiteLink) : '' },
      { field: 'TikTok Link' as PostLinkField, norm: rawTiktokLink.trim() ? normalizePostUrl(rawTiktokLink) : '' },
      { field: 'Instagram Link' as PostLinkField, norm: rawInstagramLink.trim() ? normalizePostUrl(rawInstagramLink) : '' },
      { field: 'Twitter Link' as PostLinkField, norm: rawTwitterLink.trim() ? normalizePostUrl(rawTwitterLink) : '' },
    ].filter((t) => Boolean(t.norm));

    if (targets.length === 0) {
      return { ok: true, isDuplicate: false };
    }

    const runLookup = async (useLegacyCols: boolean) => {
      const normCols = useLegacyCols
        ? KAWSAR_POST_LEGACY_NORM_COLUMNS
        : KAWSAR_POST_EXTENDED_NORM_COLUMNS;
      const selectCols = useLegacyCols
        ? KAWSAR_POST_LEGACY_SELECT_COLUMNS
        : KAWSAR_POST_SELECT_COLUMNS;

      const conditions: Array<{ column: string; value: string }> = [];
      for (const target of targets) {
        for (const col of normCols) {
          conditions.push({ column: col, value: target.norm });
        }
      }

      const orFilter = buildPostgrestEqOrFilter(conditions);
      return supabase
        .from('kawsar_posts')
        .select(selectCols)
        .or(orFilter)
        .limit(1)
        .maybeSingle();
    };

    const preferLegacy = supabaseSupportsExtendedKawsarColumns === false;
    let res = await runLookup(preferLegacy);

    if (
      res.error &&
      !preferLegacy &&
      (isMissingColumnError(res.error, 'tiktok_normalized') ||
        isMissingColumnError(res.error, 'instagram_normalized') ||
        isMissingColumnError(res.error, 'twitter_normalized') ||
        isMissingColumnError(res.error, 'tiktok_link') ||
        isMissingColumnError(res.error, 'instagram_link') ||
        isMissingColumnError(res.error, 'twitter_link'))
    ) {
      supabaseSupportsExtendedKawsarColumns = false;
      res = await runLookup(true);
    }

    if (res.error) {
      return {
        ok: false,
        isDuplicate: false,
        schemaMissing: isSchemaMissingError(res.error),
        error: res.error.message,
      };
    }

    if (res.data) {
      const existingPost = rowToContentPost(res.data as unknown as SupabaseContentPostRow);
      const existingNorms = new Set(
        [
          existingPost.normalizedFacebookLink,
          existingPost.normalizedWebsiteLink,
          existingPost.normalizedTiktokLink,
          existingPost.normalizedInstagramLink,
          existingPost.normalizedTwitterLink,
        ].filter(Boolean)
      );
      const matchedTarget =
        targets.find((t) => existingNorms.has(t.norm)) ?? targets[0];
      return {
        ok: true,
        isDuplicate: true,
        matchedField: matchedTarget.field,
        existingPost,
      };
    }

    return { ok: true, isDuplicate: false };
  } catch (err) {
    return {
      ok: false,
      isDuplicate: false,
      error: err instanceof Error ? err.message : 'Supabase post duplicate check failed.',
    };
  }
}

export async function createLeadInSupabase(
  lead: Lead,
  nextRoundRobinIndex: number,
  options?: { skipDuplicateCheck?: boolean }
): Promise<{
  ok: boolean;
  isDuplicate?: boolean;
  matchedBy?: 'phone' | 'facebook';
  existingLead?: Lead;
  error?: string;
}> {
  if (!options?.skipDuplicateCheck) {
    const dup = await checkLeadDuplicateInSupabase(
      lead.phone || lead.rawPhone,
      lead.facebookLink
    );
    if (dup.ok && dup.isDuplicate && dup.existingLead) {
      return {
        ok: false,
        isDuplicate: true,
        matchedBy: dup.matchedBy ?? 'phone',
        existingLead: dup.existingLead,
      };
    }
  }

  try {
    const row = leadToSupabaseRow(lead);
    const { error } = await supabase
      .from('leads')
      .upsert(row, { onConflict: 'id' });
    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase
      .from('app_settings')
      .update({
        round_robin_index: Math.max(0, Math.floor(nextRoundRobinIndex)),
        updated_at: new Date().toISOString(),
      })
      .eq('id', 'global');
    invalidateRoutingSettingsCache();

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save lead to Supabase.',
    };
  }
}

export async function importLeadsBatchInSupabase(
  leads: Lead[],
  nextRoundRobinIndex: number
): Promise<{ ok: boolean; error?: string }> {
  if (leads.length === 0) return { ok: true };
  try {
    const rows = leads.map(leadToSupabaseRow);
    const { error } = await supabase
      .from('leads')
      .upsert(rows, { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };

    await supabase
      .from('app_settings')
      .update({
        round_robin_index: Math.max(0, Math.floor(nextRoundRobinIndex)),
        updated_at: new Date().toISOString(),
      })
      .eq('id', 'global');
    invalidateRoutingSettingsCache();

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to batch import leads to Supabase.',
    };
  }
}

export async function updateLeadInSupabase(
  lead: Lead,
  paidCustomer?: PaidCustomer
): Promise<void> {
  const row = leadToSupabaseRow(lead);
  await supabase.from('leads').upsert(row, { onConflict: 'id' });
  if (paidCustomer) {
    await upsertPaidCustomerInSupabase(paidCustomer, lead.facebookLink);
  }
}

export async function deleteLeadInSupabase(
  leadId: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = leadId.trim();
  if (!cleanId) return { ok: false, error: 'Invalid lead ID.' };
  try {
    const { error } = await supabase.from('leads').delete().eq('id', cleanId);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete lead from Supabase.',
    };
  }
}

export type SupabaseCallLogDedupRow = Pick<
  SupabaseCallLogRow,
  'id' | 'lead_id' | 'phone' | 'agent_id' | 'agent_name' | 'previous_status' | 'call_date' | 'created_at'
>;

export function resolveUpsertSupabaseCallLogRow(
  candidate: SupabaseCallLogRow,
  existingSameDayRows: SupabaseCallLogDedupRow[]
): { rowToUpsert: SupabaseCallLogRow; duplicateIdsToDelete: string[] } {
  const candidateAgentName = (candidate.agent_name || '').trim().toLowerCase();
  const candidateAgentId = (candidate.agent_id || '').trim();
  const candidateLeadId = (candidate.lead_id || '').trim();
  const candidatePhoneCore = extractPhoneCoreKey(candidate.phone);

  const matching = existingSameDayRows
    .filter((row) => {
      if (row.call_date !== candidate.call_date) return false;
      const rowAgentName = (row.agent_name || '').trim().toLowerCase();
      const rowAgentId = (row.agent_id || '').trim();
      const sameAgent =
        (candidateAgentId && rowAgentId && candidateAgentId === rowAgentId) ||
        (candidateAgentName && rowAgentName && candidateAgentName === rowAgentName);
      if (!sameAgent) return false;

      if (candidateLeadId && row.lead_id && row.lead_id.trim() === candidateLeadId) {
        return true;
      }
      const rowPhoneCore = extractPhoneCoreKey(row.phone);
      return Boolean(candidatePhoneCore && rowPhoneCore && candidatePhoneCore === rowPhoneCore);
    })
    .sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

  if (matching.length === 0) {
    return { rowToUpsert: candidate, duplicateIdsToDelete: [] };
  }

  // Keep the primary (or candidate-id-matching) row, preserve original starting status, and clean any stale extras
  const exactIdMatch = matching.find((r) => r.id === candidate.id);
  const primary = exactIdMatch ?? matching[0];
  const earliest = matching[matching.length - 1];
  const duplicateIdsToDelete = matching
    .map((r) => r.id)
    .filter((id) => id !== primary.id);

  return {
    rowToUpsert: {
      ...candidate,
      id: primary.id,
      previous_status: sanitizeCallStatus(earliest.previous_status || candidate.previous_status),
    },
    duplicateIdsToDelete,
  };
}

export async function saveCallLogInSupabase(
  updatedLead: Lead,
  callLog: CallLog,
  paidCustomer?: PaidCustomer
): Promise<void> {
  const leadRow = leadToSupabaseRow(updatedLead);
  const candidateLogRow = callLogToSupabaseRow(callLog);

  let finalLogRow = candidateLogRow;
  let duplicateIdsToDelete: string[] = [];

  try {
    const agentFilter = buildPostgrestEqOrFilter([
      ...(candidateLogRow.agent_id
        ? [{ column: 'agent_id', value: candidateLogRow.agent_id }]
        : []),
      ...(candidateLogRow.agent_name
        ? [{ column: 'agent_name', value: candidateLogRow.agent_name }]
        : []),
    ]);
    let dedupQuery = supabase
      .from('call_logs')
      .select(CALL_LOG_DEDUP_SELECT_COLUMNS)
      .eq('call_date', candidateLogRow.call_date);
    if (agentFilter) {
      dedupQuery = dedupQuery.or(agentFilter);
    }
    const { data: existingRows } = await dedupQuery.limit(200);

    if (Array.isArray(existingRows) && existingRows.length > 0) {
      const resolved = resolveUpsertSupabaseCallLogRow(
        candidateLogRow,
        existingRows as SupabaseCallLogDedupRow[]
      );
      finalLogRow = resolved.rowToUpsert;
      duplicateIdsToDelete = resolved.duplicateIdsToDelete;
    }
  } catch {
    // Fall back to direct id upsert if lookup fails
  }

  const ops: Promise<unknown>[] = [
    Promise.resolve(supabase.from('leads').upsert(leadRow, { onConflict: 'id' })),
    Promise.resolve(supabase.from('call_logs').upsert(finalLogRow, { onConflict: 'id' })),
  ];

  if (duplicateIdsToDelete.length > 0) {
    ops.push(
      Promise.resolve(supabase.from('call_logs').delete().in('id', duplicateIdsToDelete))
    );
  }

  if (paidCustomer) {
    ops.push(upsertPaidCustomerInSupabase(paidCustomer, updatedLead.facebookLink));
  }

  await Promise.all(ops);
}

export async function createPostInSupabase(
  post: ContentPost,
  options?: { skipDuplicateCheck?: boolean }
): Promise<{
  ok: boolean;
  isDuplicate?: boolean;
  matchedField?: PostLinkField;
  existingPost?: ContentPost;
  error?: string;
}> {
  if (!options?.skipDuplicateCheck) {
    const dup = await checkPostDuplicateInSupabase(
      post.facebookLink,
      post.websiteLink,
      post.tiktokLink ?? '',
      post.instagramLink ?? '',
      post.twitterLink ?? ''
    );
    if (dup.ok && dup.isDuplicate && dup.existingPost) {
      return {
        ok: false,
        isDuplicate: true,
        matchedField: dup.matchedField ?? 'Facebook Link',
        existingPost: dup.existingPost,
      };
    }
  }

  try {
    const row = contentPostToSupabaseRow(post);
    if (supabaseSupportsExtendedKawsarColumns === false) {
      const legacyRes = await supabase
        .from('kawsar_posts')
        .upsert(toLegacySupabaseContentPostRow(row), { onConflict: 'id' });
      if (legacyRes.error) return { ok: false, error: legacyRes.error.message };
      return { ok: true };
    }
    const { error } = await supabase
      .from('kawsar_posts')
      .upsert(row, { onConflict: 'id' });
    if (error) {
      if (
        isMissingColumnError(error, 'tiktok_link') ||
        isMissingColumnError(error, 'instagram_link') ||
        isMissingColumnError(error, 'twitter_link')
      ) {
        supabaseSupportsExtendedKawsarColumns = false;
        const legacyRes = await supabase
          .from('kawsar_posts')
          .upsert(toLegacySupabaseContentPostRow(row), { onConflict: 'id' });
        if (legacyRes.error) return { ok: false, error: legacyRes.error.message };
        return { ok: true };
      }
      return { ok: false, error: error.message };
    }
    supabaseSupportsExtendedKawsarColumns = true;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save post to Supabase.',
    };
  }
}

export async function upsertPaidCustomerInSupabase(
  customer: PaidCustomer,
  facebookLink = ''
): Promise<{ ok: boolean; error?: string }> {
  try {
    const row = paidCustomerToSupabaseRow(customer, facebookLink);
    const payload =
      supabaseSupportsPaidPackageColumn === false
        ? toLegacySupabasePaidCustomerRow(row)
        : row;
    const { error } = await supabase
      .from('paid_customers')
      .upsert(payload, { onConflict: 'id' });
    if (error) {
      if (isMissingColumnError(error, 'package_name')) {
        supabaseSupportsPaidPackageColumn = false;
        const legacyRes = await supabase
          .from('paid_customers')
          .upsert(toLegacySupabasePaidCustomerRow(row), { onConflict: 'id' });
        if (legacyRes.error) return { ok: false, error: legacyRes.error.message };
        return { ok: true };
      }
      return { ok: false, error: error.message };
    }
    supabaseSupportsPaidPackageColumn = true;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save paid customer to Supabase.',
    };
  }
}

export async function deletePaidCustomerInSupabase(
  customerId: string,
  match?: { leadId?: string; phone?: string }
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = customerId.trim();
  const cleanLeadId = (match?.leadId ?? '').trim();
  const corePhone = extractPhoneCoreKey(match?.phone ?? '');
  if (!cleanId && !cleanLeadId && !corePhone) {
    return { ok: false, error: 'Invalid paid customer ID.' };
  }
  try {
    const idCandidates = Array.from(
      new Set(
        [
          cleanId,
          cleanLeadId ? `PC-${cleanLeadId}` : '',
          corePhone ? `SHEET-PC-${corePhone}` : '',
        ].filter(Boolean)
      )
    );
    const leadIdCandidates = Array.from(
      new Set(
        [
          cleanLeadId,
          cleanId.startsWith('PC-') && !cleanId.startsWith('PC-MAN-')
            ? cleanId.slice(3)
            : '',
        ].filter(Boolean)
      )
    );
    const phoneVariants = corePhone
      ? Array.from(
          new Set(
            [
              normalizeBdPhone(match?.phone ?? ''),
              `0${corePhone}`,
              `+880${corePhone}`,
              `880${corePhone}`,
              (match?.phone ?? '').trim(),
            ].filter(Boolean)
          )
        )
      : [];

    const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [];
    if (idCandidates.length > 0) {
      ops.push(supabase.from('paid_customers').delete().in('id', idCandidates));
    }
    if (leadIdCandidates.length > 0) {
      ops.push(supabase.from('paid_customers').delete().in('lead_id', leadIdCandidates));
    }
    if (phoneVariants.length > 0) {
      ops.push(supabase.from('paid_customers').delete().in('phone', phoneVariants));
    }

    const results = await Promise.all(ops);
    const firstErr = results.find((r) => r.error)?.error;
    if (firstErr) return { ok: false, error: firstErr.message };
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete paid customer from Supabase.',
    };
  }
}

export async function saveDuplicateAttemptInSupabase(
  attempt: DuplicateAttempt,
  existingLeadId = ''
): Promise<void> {
  const row = duplicateAttemptToSupabaseRow(attempt, existingLeadId);
  await supabase.from('duplicate_attempts').upsert(row, { onConflict: 'id' });
}

export async function saveAuditLogInSupabase(log: AuditLog): Promise<void> {
  await supabase.from('audit_logs').upsert(
    {
      id: log.id,
      actor_id: log.actorId,
      actor_name: log.actorName,
      actor_role: log.actorRole,
      action: log.action,
      details: log.details,
      created_at: log.timestamp,
    },
    { onConflict: 'id' }
  );
}

export async function fetchAppSettingsFromSupabase(): Promise<{
  settings: AppSettings;
  hasDisabledAgentsColumn: boolean;
} | null> {
  try {
    const { data, error } = await queryGlobalSettingsWithFallback();
    if (error || !data) return null;
    const row = data as SupabaseSettingsRow;
    return {
      settings: rowToSettings(row),
      hasDisabledAgentsColumn:
        'disabled_agents' in (row as unknown as Record<string, unknown>) &&
        row.disabled_agents !== undefined,
    };
  } catch {
    return null;
  }
}

export async function saveSettingsInSupabase(settings: AppSettings): Promise<void> {
  const payload = {
    id: 'global',
    auto_assign_enabled: Boolean(settings.autoAssignEnabled),
    round_robin_index: Math.max(0, Math.floor(Number(settings.roundRobinIndex) || 0)),
    disabled_agents: sanitizeDisabledAgentIds(settings.disabledAgentIds),
    google_sheets_webhook_url: settings.googleSheetsWebhookUrl,
    call_script: settings.callScript,
    last_synced_at: settings.lastSyncedAt,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('app_settings')
    .upsert(payload, { onConflict: 'id' });

  if (error && isMissingColumnError(error, 'disabled_agents')) {
    supabaseSupportsDisabledAgentsColumn = false;
    const { disabled_agents: _ignored, ...legacyPayload } = payload;
    await supabase.from('app_settings').upsert(legacyPayload, { onConflict: 'id' });
  }
  invalidateRoutingSettingsCache();
}

export async function syncPulledRecordsToSupabase(payload: {
  leads?: Lead[];
  callLogs?: CallLog[];
  contentPosts?: ContentPost[];
  paidCustomers?: PaidCustomer[];
}): Promise<void> {
  const ops: Promise<unknown>[] = [];

  if (payload.leads && payload.leads.length > 0) {
    ops.push(
      Promise.resolve(
        supabase
          .from('leads')
          .upsert(payload.leads.map(leadToSupabaseRow), { onConflict: 'id' })
      )
    );
  }
  if (payload.callLogs && payload.callLogs.length > 0) {
    ops.push(
      Promise.resolve(
        supabase
          .from('call_logs')
          .upsert(payload.callLogs.map(callLogToSupabaseRow), { onConflict: 'id' })
      )
    );
  }
  if (payload.contentPosts && payload.contentPosts.length > 0) {
    const postRows = payload.contentPosts.map(contentPostToSupabaseRow);
    const rowsToSend =
      supabaseSupportsExtendedKawsarColumns === false
        ? postRows.map(toLegacySupabaseContentPostRow)
        : postRows;
    ops.push(
      Promise.resolve(
        supabase.from('kawsar_posts').upsert(rowsToSend, { onConflict: 'id' })
      ).then(async (res) => {
        if (
          res.error &&
          (isMissingColumnError(res.error, 'tiktok_link') ||
            isMissingColumnError(res.error, 'instagram_link') ||
            isMissingColumnError(res.error, 'twitter_link'))
        ) {
          supabaseSupportsExtendedKawsarColumns = false;
          await supabase
            .from('kawsar_posts')
            .upsert(postRows.map(toLegacySupabaseContentPostRow), { onConflict: 'id' });
        }
      })
    );
  }
  if (payload.paidCustomers && payload.paidCustomers.length > 0) {
    const paidRows = payload.paidCustomers.map((c) => paidCustomerToSupabaseRow(c));
    const rowsToSend =
      supabaseSupportsPaidPackageColumn === false
        ? paidRows.map(toLegacySupabasePaidCustomerRow)
        : paidRows;
    ops.push(
      Promise.resolve(
        supabase.from('paid_customers').upsert(rowsToSend, { onConflict: 'id' })
      ).then(async (res) => {
        if (res.error && isMissingColumnError(res.error, 'package_name')) {
          supabaseSupportsPaidPackageColumn = false;
          await supabase
            .from('paid_customers')
            .upsert(paidRows.map(toLegacySupabasePaidCustomerRow), { onConflict: 'id' });
        }
      })
    );
  }

  await Promise.all(ops);
}
