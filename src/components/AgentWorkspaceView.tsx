import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ExternalLink,
  MessageCircle,
  PhoneCall,
  Save,
  Search,
  X,
} from 'lucide-react';
import { CALL_STATUSES, CallLog, CallStatus, Lead, PaidCustomer, User } from '../types';
import {
  buildDhakaFollowUpIso,
  buildSafeExternalUrl,
  buildTelUrl,
  doesRecordMatchAgent,
  DueRenewalItem,
  extractPhoneCoreKey,
  filterAgentAssignedQueueLeads,
  filterAgentWorkspaceLeads,
  formatBdPhoneDisplay,
  formatDateTime,
  formatShortDate,
  formatTime,
  getAgentTodayCallLogs,
  getDhakaFollowUpFields,
  getLeadCollectedYmd,
  getLocalDateString,
  getScheduledFollowUps,
  isFollowUpDueToday,
  isLeadCarriedOver,
  isLeadCollectedToday,
  openWhatsAppChat,
  parseDateToYmd,
  reconcileConfirmedOrders,
} from '../utils/leadLogic';
import { DONE_LAND_PULSE_MS } from '../utils/doneFlyLogic';
import {
  handleBengaliSearchChange,
  handleBengaliSearchPaste,
} from '../utils/phoneInput';
import { CopyPhoneButton } from './CopyPhoneButton';
import { RenewalAlertBanner } from './RenewalAlertBanner';
import { StatusBadge } from './StatusBadge';

interface AgentWorkspaceViewProps {
  agent: User;
  leads: Lead[];
  callLogs: CallLog[];
  paidCustomers: PaidCustomer[];
  callScript: string;
  dueRenewals: DueRenewalItem[];
  onMarkPaidCustomerRenewed?: (customerId: string) => void;
  onOpenPaidCustomers: () => void;
  onOpenTodayCalls?: () => void;
  todayCallsPulseKey?: number;
  onTriggerDoneAnimation?: (lead: Lead) => void;
  onUpdateCallScript: (script: string) => void;
  onPhoneCopied?: (cleanPhone: string) => void;
  onLogCall: (input: {
    leadId: string;
    newStatus: CallStatus;
    followUpAt: string | null;
    notes: string;
  }) => void;
}

export function AgentWorkspaceView({
  agent,
  leads,
  callLogs,
  paidCustomers,
  callScript,
  dueRenewals,
  onMarkPaidCustomerRenewed: _onMarkPaidCustomerRenewed,
  onOpenPaidCustomers,
  onOpenTodayCalls,
  todayCallsPulseKey = 0,
  onTriggerDoneAnimation,
  onUpdateCallScript,
  onPhoneCopied,
  onLogCall,
}: AgentWorkspaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<CallStatus | 'ALL'>('ALL');
  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptDraft, setScriptDraft] = useState(callScript);
  const [isHeaderTodayPulsing, setIsHeaderTodayPulsing] = useState(false);

  useEffect(() => {
    if (!todayCallsPulseKey) return;
    setIsHeaderTodayPulsing(true);
    const timer = window.setTimeout(() => {
      setIsHeaderTodayPulsing(false);
    }, DONE_LAND_PULSE_MS);
    return () => window.clearTimeout(timer);
  }, [todayCallsPulseKey]);

  // Call Logging Modal state
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const [modalStatus, setModalStatus] = useState<CallStatus>('Pending');
  const [modalFollowUpDate, setModalFollowUpDate] = useState('');
  const [modalFollowUpTime, setModalFollowUpTime] = useState('');
  const [modalNotes, setModalNotes] = useState('');

  const todayStr = getLocalDateString();

  // Active Daily Queue: Today's assigned leads + active/due carried-over leads
  const myLeads = useMemo(
    () =>
      filterAgentWorkspaceLeads(leads)
        .filter((l) => doesRecordMatchAgent(l.assignedAgentId, l.assignedAgentName, agent))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [leads, agent]
  );

  const myCallHistory = useMemo(
    () => getAgentTodayCallLogs(callLogs, agent.id, undefined, agent.name),
    [callLogs, agent.id, agent.name]
  );

  const myCallsToday = myCallHistory.length;

  const scheduledFollowUps = useMemo(
    () => getScheduledFollowUps(leads, agent.id, agent.name),
    [leads, agent.id, agent.name]
  );

  const todayFollowUpsCount = useMemo(
    () => scheduledFollowUps.filter((l) => isFollowUpDueToday(l.followUpAt)).length,
    [scheduledFollowUps]
  );

  const upcomingScheduledCount = useMemo(
    () =>
      scheduledFollowUps.filter(
        (l) => (parseDateToYmd(l.followUpAt) ?? '') > todayStr
      ).length,
    [scheduledFollowUps, todayStr]
  );

  const pendingFollowUpCount = useMemo(
    () =>
      myLeads.filter(
        (l) =>
          l.status === 'Pending' ||
          l.status === 'Busy / Call Later' ||
          l.status === 'Interested' ||
          Boolean(l.followUpAt)
      ).length,
    [myLeads]
  );

  const confirmedCount = useMemo(() => {
    const todayLeads = myLeads.filter((l) => isLeadCollectedToday(l));
    const todayPaid = paidCustomers.filter(
      (c) =>
        doesRecordMatchAgent(c.assignedAgentId, c.assignedAgentName, agent) &&
        parseDateToYmd(c.confirmedDate) === todayStr
    );
    const reconciled = reconcileConfirmedOrders(todayLeads, todayPaid);
    const seenLeadIds = new Set(reconciled.map((r) => r.leadId).filter(Boolean));
    const seenPhones = new Set(reconciled.map((r) => r.phoneCore).filter(Boolean));
    let count = reconciled.length;
    for (const c of myCallHistory) {
      if (c.newStatus !== 'Order Confirmed') continue;
      const lid = String(c.leadId ?? '').trim();
      const ph = extractPhoneCoreKey(c.phone ?? '');
      if (lid && seenLeadIds.has(lid)) continue;
      if (ph && seenPhones.has(ph)) continue;
      if (lid) seenLeadIds.add(lid);
      if (ph) seenPhones.add(ph);
      count++;
    }
    return count;
  }, [myLeads, paidCustomers, agent, todayStr, myCallHistory]);

  const activeQueueLeads = useMemo(
    () => myLeads.filter((l) => l.status !== 'Done'),
    [myLeads]
  );

  const doneLeadsCount = myLeads.length - activeQueueLeads.length;

  const filteredLeads = useMemo(
    () => filterAgentAssignedQueueLeads(myLeads, statusFilter, searchQuery),
    [myLeads, searchQuery, statusFilter]
  );

  const handleQuickDone = (lead: Lead) => {
    onLogCall({
      leadId: lead.id,
      newStatus: 'Done',
      followUpAt: null,
      notes: lead.lastCallNotes || '',
    });
    onTriggerDoneAnimation?.(lead);
  };

  const openCallModal = (lead: Lead) => {
    setActiveLead(lead);
    setModalStatus(lead.status);
    setModalNotes(lead.lastCallNotes || '');
    const followUpFields = getDhakaFollowUpFields(lead.followUpAt);
    setModalFollowUpDate(followUpFields.date);
    setModalFollowUpTime(followUpFields.time);
  };

  const highlightFollowUp =
    modalStatus === 'Busy / Call Later' || modalStatus === 'Interested';

  const handleSaveCallLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLead) return;

    let followUpIso: string | null = null;
    if (
      modalStatus !== 'Done' &&
      (highlightFollowUp || modalStatus === 'Switched Off / No Answer') &&
      modalFollowUpDate
    ) {
      followUpIso = buildDhakaFollowUpIso(modalFollowUpDate, modalFollowUpTime || '10:00');
    }

    onLogCall({
      leadId: activeLead.id,
      newStatus: modalStatus,
      followUpAt: followUpIso,
      notes: modalNotes.trim(),
    });
    setActiveLead(null);
  };

  const handleSaveScript = () => {
    onUpdateCallScript(scriptDraft);
  };

  return (
    <div className="space-y-6">
      {/* 2-Day Advance Renewal Notification Banner */}
      <RenewalAlertBanner
        dueItems={dueRenewals}
        audience="agent"
        onViewAllPaidCustomers={onOpenPaidCustomers}
      />

      {/* Dedicated Agent Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            My Call Queue &middot; {agent.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Today ({todayStr}) &middot; Assigned leads, calls, and callbacks reset daily.
          </p>
        </div>

        {onOpenTodayCalls && (
          <button
            type="button"
            data-testid="mobile-today-calls-btn"
            data-pulsing={isHeaderTodayPulsing ? 'true' : 'false'}
            onClick={onOpenTodayCalls}
            className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors self-start sm:self-auto cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
              isHeaderTodayPulsing
                ? 'runbd-tab-land-pulse border-emerald-500/60 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Today calls</span>
            <span
              className={`font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded transition-colors ${
                isHeaderTodayPulsing
                  ? 'runbd-badge-land-pop bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {myCallsToday}
            </span>
          </button>
        )}
      </div>

      {/* Personal Today-Only KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="app-kpi-card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Assigned Leads</p>
          <p
            data-testid="agent-assigned-counter"
            className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
          >
            {myLeads.length}
          </p>
        </div>
        <div className="app-kpi-card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Calls Made</p>
          <p
            data-testid="agent-calls-counter"
            className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400"
          >
            {myCallsToday}
          </p>
        </div>
        <div className="app-kpi-card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Confirmed Orders</p>
          <p
            data-testid="agent-confirmed-counter"
            className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400"
          >
            {confirmedCount}
          </p>
        </div>
        <div className="app-kpi-card p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending / Follow-up
          </p>
          <p
            data-testid="agent-followup-counter"
            className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400"
          >
            {pendingFollowUpCount}
          </p>
          {scheduledFollowUps.length > 0 && (
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {scheduledFollowUps.length} scheduled callback{scheduledFollowUps.length === 1 ? '' : 's'}
            </p>
          )}
        </div>
      </div>

      {/* Scheduled Follow-ups Queue */}
      <section
        data-testid="scheduled-followups-panel"
        className="glass-panel rounded-2xl p-5 border-amber-300/60 dark:border-amber-500/30"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Scheduled Follow-ups
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Active callbacks for {agent.name} ({todayFollowUpsCount} due today)
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2.5 py-1 rounded-md whitespace-nowrap">
            {scheduledFollowUps.length} scheduled
          </span>
        </div>

        {scheduledFollowUps.length === 0 ? (
          <p className="pt-4 text-sm text-slate-500 dark:text-slate-400">
            No follow-up callbacks scheduled yet. Log a call as &ldquo;Interested&rdquo; or
            &ldquo;Busy / Call Later&rdquo; with a follow-up date to add it here.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {scheduledFollowUps.map((lead) => {
              const isToday = isFollowUpDueToday(lead.followUpAt);
              const isOverdue =
                lead.followUpAt ? new Date(lead.followUpAt).getTime() < Date.now() : false;
              const badgeLabel = lead.followUpAt
                ? isToday
                  ? `Today · ${formatTime(lead.followUpAt)}`
                  : formatDateTime(lead.followUpAt)
                : 'Scheduled';
              const carriedOver = isLeadCarriedOver(lead);
              const displayNote = lead.lastCallNotes || lead.notes;
              return (
              <div
                key={lead.id}
                className="rounded-xl p-4 bg-slate-50/85 dark:bg-slate-950/55 border border-slate-200/75 dark:border-slate-800/80 flex flex-col justify-between gap-3 transition-colors hover:border-slate-300/80 dark:hover:border-slate-700/80"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {lead.customerName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        {carriedOver && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 whitespace-nowrap">
                            Carried Over ·{' '}
                            {formatShortDate(getLeadCollectedYmd(lead) || lead.createdAt)}
                          </span>
                        )}
                        {buildSafeExternalUrl(lead.facebookLink) && (
                          <a
                            href={buildSafeExternalUrl(lead.facebookLink) as string}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            data-testid={`followup-fb-link-${lead.id}`}
                            className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            <span>Facebook</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums px-2 py-0.5 rounded whitespace-nowrap shrink-0 ${
                        isOverdue
                          ? 'text-rose-700 dark:text-rose-300 bg-rose-500/15'
                          : isToday
                          ? 'text-amber-700 dark:text-amber-300 bg-amber-500/15'
                          : 'text-sky-700 dark:text-sky-300 bg-sky-500/15'
                      }`}
                    >
                      {badgeLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 mt-2">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatBdPhoneDisplay(lead.phone)}
                      </p>
                      <CopyPhoneButton
                        phone={lead.phone}
                        customerName={lead.customerName}
                        onCopied={onPhoneCopied}
                      />
                    </div>
                    <StatusBadge status={lead.status} compact />
                  </div>
                  {displayNote && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                      {displayNote}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
                  <a
                    href={buildTelUrl(lead.phone)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openWhatsAppChat(lead.phone)}
                    aria-label={`WhatsApp ${lead.customerName}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-slate-200/90 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCallModal(lead)}
                    className="py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    Log
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Editable Call Script Panel */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setScriptOpen((prev) => !prev)}
          aria-expanded={scriptOpen}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/50"
        >
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-4 h-4 text-emerald-500" />
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              Call Script Reference (Editable)
            </span>
          </div>
          {scriptOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {scriptOpen && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <label htmlFor="call-script-textarea" className="sr-only">
              Editable Call Script
            </label>
            <textarea
              id="call-script-textarea"
              rows={7}
              value={scriptDraft}
              onChange={(e) => setScriptDraft(e.target.value)}
              className="w-full p-3.5 rounded-xl text-sm leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:border-emerald-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveScript}
                className="app-btn-primary px-4 py-2 text-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Script</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Assigned Leads Section */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              My Assigned Leads
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Showing {filteredLeads.length} of{' '}
              {statusFilter === 'ALL' ? activeQueueLeads.length : myLeads.length}{' '}
              {statusFilter === 'ALL' ? 'active' : 'assigned'} leads
              {statusFilter === 'ALL' && doneLeadsCount > 0
                ? ` · ${doneLeadsCount} moved to Today calls`
                : ''}
              {upcomingScheduledCount > 0
                ? ` · ${upcomingScheduledCount} scheduled for upcoming day${
                    upcomingScheduledCount === 1 ? '' : 's'
                  }`
                : ''}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search assigned leads"
                placeholder="Search name or phone..."
                value={searchQuery}
                onChange={(e) => handleBengaliSearchChange(e, setSearchQuery)}
                onPaste={(e) => handleBengaliSearchPaste(e, searchQuery, setSearchQuery)}
                className="w-full sm:w-56 pl-9 pr-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:border-emerald-500"
              />
            </div>

            <select
              aria-label="Filter leads by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as CallStatus | 'ALL')}
              className="px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 focus-visible:border-emerald-500 cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              {CALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredLeads.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {statusFilter === 'ALL' && !searchQuery.trim() && doneLeadsCount > 0
              ? 'All assigned leads have been marked Done and moved to Today calls.'
              : 'No leads match your current filter.'}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="app-table-head">
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Phone & Quick Contact</th>
                    <th className="py-3 px-4 font-semibold">Added Date</th>
                    <th className="py-3 px-4 font-semibold">Current Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredLeads.map((lead) => {
                    const carriedOver = isLeadCarriedOver(lead);
                    const displayNote = lead.lastCallNotes || lead.notes;
                    return (
                    <tr
                      key={lead.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {lead.customerName}
                          </span>
                          {carriedOver && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Carried Over
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {buildSafeExternalUrl(lead.facebookLink) && (
                            <a
                              href={buildSafeExternalUrl(lead.facebookLink) as string}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              <span>Facebook</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {displayNote && (
                            <>
                              {buildSafeExternalUrl(lead.facebookLink) && (
                                <span aria-hidden="true">·</span>
                              )}
                              <span className="truncate max-w-[220px]">{displayNote}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatBdPhoneDisplay(lead.phone)}
                          </span>
                          <CopyPhoneButton
                            phone={lead.phone}
                            customerName={lead.customerName}
                            onCopied={onPhoneCopied}
                          />
                          <a
                            href={buildTelUrl(lead.phone)}
                            aria-label={`Call ${lead.customerName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                          >
                            <PhoneCall className="w-3 h-3" />
                            <span>Call</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => openWhatsAppChat(lead.phone)}
                            aria-label={`WhatsApp ${lead.customerName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                          >
                            <MessageCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span>WhatsApp</span>
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {formatShortDate(lead.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={lead.status} compact />
                        {lead.followUpAt && (
                          <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                            Follow-up: {formatDateTime(lead.followUpAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {lead.status !== 'Done' && (
                            <button
                              type="button"
                              onClick={() => handleQuickDone(lead)}
                              aria-label={`Mark ${lead.customerName} as Done`}
                              data-testid={`quick-done-btn-${lead.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Done</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openCallModal(lead)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                          >
                            Log Call
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLeads.map((lead) => {
                const carriedOver = isLeadCarriedOver(lead);
                const displayNote = lead.lastCallNotes || lead.notes;
                return (
                <div key={lead.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {lead.customerName}
                        </p>
                        {carriedOver && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                            Carried Over
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {formatBdPhoneDisplay(lead.phone)}
                        </p>
                        <CopyPhoneButton
                          phone={lead.phone}
                          customerName={lead.customerName}
                          onCopied={onPhoneCopied}
                        />
                      </div>
                    </div>
                    <StatusBadge status={lead.status} compact />
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Added {formatShortDate(lead.createdAt)}</span>
                    {buildSafeExternalUrl(lead.facebookLink) && (
                      <a
                        href={buildSafeExternalUrl(lead.facebookLink) as string}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium"
                      >
                        <span>Facebook</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  {displayNote && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100/70 dark:bg-slate-800/50 rounded-lg px-3 py-2">
                      {displayNote}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <a
                      href={buildTelUrl(lead.phone)}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => openWhatsAppChat(lead.phone)}
                      aria-label={`WhatsApp ${lead.customerName}`}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>WhatsApp</span>
                    </button>
                    {lead.status !== 'Done' && (
                      <button
                        type="button"
                        onClick={() => handleQuickDone(lead)}
                        aria-label={`Mark ${lead.customerName} as Done`}
                        data-testid={`mobile-quick-done-btn-${lead.id}`}
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCallModal(lead)}
                      className={`inline-flex items-center justify-center py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer ${
                        lead.status === 'Done' ? 'col-span-2' : ''
                      }`}
                    >
                      Log Call
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Call Logging & Status Update Modal */}
      {activeLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-call-modal-title"
          className="app-modal-backdrop"
        >
          <div className="app-modal-panel max-w-lg">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3
                  id="log-call-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-white"
                >
                  Log Call — {activeLead.customerName}
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatBdPhoneDisplay(activeLead.phone)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveLead(null)}
                aria-label="Close call logging modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCallLog} className="p-6 space-y-4">
              <div>
                <label
                  htmlFor="call-status-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Call Status *
                </label>
                <select
                  id="call-status-select"
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value as CallStatus)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                >
                  {CALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {/* Follow-up Scheduler */}
              {modalStatus === 'Done' ? (
                <div
                  data-testid="no-followup-notice"
                  className="rounded-xl p-4 border bg-teal-50/80 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/30"
                >
                  <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                    No Follow-up Scheduled
                  </p>
                  <p className="text-[11px] text-teal-700/90 dark:text-teal-300/80 mt-0.5">
                    Calls marked <span className="font-semibold">Done</span> are recorded directly
                    in <span className="font-semibold">Today calls</span> without adding a
                    follow-up schedule.
                  </p>
                </div>
              ) : (
                <div
                  className={`rounded-xl p-4 border transition-colors ${
                    highlightFollowUp
                      ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Follow-up Scheduler
                    </span>
                    {highlightFollowUp && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Recommended for {modalStatus}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="followup-date"
                        className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Date
                      </label>
                      <input
                        id="followup-date"
                        type="date"
                        value={modalFollowUpDate}
                        onChange={(e) => setModalFollowUpDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="followup-time"
                        className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                      >
                        Time
                      </label>
                      <input
                        id="followup-time"
                        type="time"
                        value={modalFollowUpTime}
                        onChange={(e) => setModalFollowUpTime(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="call-notes-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Call Notes
                </label>
                <textarea
                  id="call-notes-input"
                  rows={3}
                  placeholder="Summarize customer response, delivery address, or next steps..."
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveLead(null)}
                  className="app-btn-secondary px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="app-btn-primary px-5 py-2 text-xs"
                >
                  Save Call Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
