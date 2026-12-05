import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  PlusCircle,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CALL_STATUSES,
  CallStatus,
  CsvPreviewRow,
  DuplicateAttempt,
  Lead,
  User,
  VEHICLE_TYPES,
} from '../types';
import {
  REPEAT_SELLER_TAG,
  appendRepeatSellerNote,
  convertBengaliDigitsToEnglish,
  detectDeviceClockAhead,
  extractPhoneCoreKey,
  filterCollectorTodayLeads,
  filterTodayDuplicateAttempts,
  findDuplicateLead,
  formatBdPhoneDisplay,
  formatDateTime,
  formatLeadAddedOnLabel,
  formatShortDate,
  getAuthoritativeDhakaTodayYmd,
  getEstimatedServerNow,
  hasRepeatSellerTag,
  isRepeatSellerOverrideActive,
  LeadEditInput,
  normalizePhoneNumber,
  openWhatsAppChat,
  parseCsvLeads,
  removeRepeatSellerNoteTag,
  resolveLeadCollectionDateRaw,
} from '../utils/leadLogic';
import {
  handleBengaliPhoneChange,
  handleBengaliPhonePaste,
} from '../utils/phoneInput';
import { StatusBadge } from './StatusBadge';

interface DataCollectionViewProps {
  currentUser: User;
  allLeads: Lead[];
  agents?: User[];
  duplicateAttempts: DuplicateAttempt[];
  autoAssignEnabled: boolean;
  onCheckPhoneDuplicate?: (rawPhone: string) => Promise<{
    ok: boolean;
    isDuplicate: boolean;
    duplicate?: { lead: Lead; matchedBy: 'phone' | 'facebook' };
    error?: string;
  }>;
  onAddSingleLead: (input: {
    customerName: string;
    rawPhone: string;
    facebookLink: string;
    notes: string;
    allowRepeatSeller?: boolean;
  }) => Promise<{
    ok: boolean;
    error?: string;
    duplicate?: { lead: Lead; matchedBy: 'phone' | 'facebook' };
  }>;
  onImportBulkLeads: (validRows: CsvPreviewRow[]) => Promise<void> | void;
  onRecordDuplicateAttempt: (attempt: Omit<DuplicateAttempt, 'id' | 'timestamp'>) => void;
  onUpdateLead?: (
    leadId: string,
    updates: LeadEditInput
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onDeleteLead?: (leadId: string) => Promise<void> | void;
}

export function DataCollectionView({
  currentUser,
  allLeads,
  agents = [],
  duplicateAttempts,
  autoAssignEnabled,
  onCheckPhoneDuplicate,
  onAddSingleLead,
  onImportBulkLeads,
  onRecordDuplicateAttempt,
  onUpdateLead,
  onDeleteLead,
}: DataCollectionViewProps) {
  const [activeMode, setActiveMode] = useState<'single' | 'bulk'>('single');
  const [customerName, setCustomerName] = useState<string>('Car');
  const [rawPhone, setRawPhone] = useState('');
  const [facebookLink, setFacebookLink] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [duplicateModal, setDuplicateModal] = useState<{
    matchedBy: 'phone' | 'facebook';
    existingLead: Lead;
  } | null>(null);
  const [sheetDuplicate, setSheetDuplicate] = useState<{
    matchedBy: 'phone' | 'facebook';
    lead: Lead;
  } | null>(null);
  const [repeatSellerApprovedPhone, setRepeatSellerApprovedPhone] = useState<string | null>(null);
  const [phoneCheck, setPhoneCheck] = useState<{
    status: 'idle' | 'checking' | 'available' | 'duplicate' | 'error';
    phone: string;
    message?: string;
  }>({ status: 'idle', phone: '' });
  const phoneCheckReqRef = useRef(0);
  const inFlightPhoneRef = useRef('');
  const recordedDupPhoneRef = useRef('');
  const submitBtnRef = useRef<HTMLButtonElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);

  // Bulk CSV state
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Admin-only Edit & Delete modal state
  const isAdmin = currentUser.role === 'admin';
  const canEdit = isAdmin && Boolean(onUpdateLead);
  const canDelete = isAdmin && Boolean(onDeleteLead);
  const showActions = canEdit || canDelete;

  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [editVehicleType, setEditVehicleType] = useState<string>('Car');
  const [editPhone, setEditPhone] = useState('');
  const [editFacebookLink, setEditFacebookLink] = useState('');
  const [editAgentId, setEditAgentId] = useState('');
  const [editStatus, setEditStatus] = useState<CallStatus>('Pending');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingLead, setDeletingLead] = useState<Lead | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    if (!editingLead && !deletingLead) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (!savingEdit) setEditingLead(null);
        if (!deletingBusy) setDeletingLead(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingLead, deletingLead, savingEdit, deletingBusy]);

  const editNormalizedPhone = useMemo(() => normalizePhoneNumber(editPhone), [editPhone]);
  const editAllowRepeatSellerPhone = useMemo(() => {
    if (!editingLead || !editNormalizedPhone) return false;
    const sameCore =
      extractPhoneCoreKey(editingLead.phone || editingLead.rawPhone) ===
      extractPhoneCoreKey(editNormalizedPhone);
    return sameCore && (hasRepeatSellerTag(editNotes) || hasRepeatSellerTag(editingLead.notes));
  }, [editingLead, editNormalizedPhone, editNotes]);
  const editLiveDuplicate = useMemo(() => {
    if (!editingLead) return null;
    if (!editPhone.trim() && !editFacebookLink.trim()) return null;
    return findDuplicateLead(allLeads, editPhone, editFacebookLink, {
      excludeLeadId: editingLead.id,
      allowRepeatSellerPhone: editAllowRepeatSellerPhone,
    });
  }, [allLeads, editingLead, editPhone, editFacebookLink, editAllowRepeatSellerPhone]);

  const openEditModal = (lead: Lead) => {
    if (!canEdit) return;
    setEditingLead(lead);
    setEditVehicleType(lead.customerName || 'Car');
    setEditPhone(lead.phone || lead.rawPhone || '');
    setEditFacebookLink(lead.facebookLink || '');
    setEditAgentId(lead.assignedAgentId ?? '');
    setEditStatus(lead.status);
    setEditNotes(lead.notes || '');
    setEditError('');
    setSavingEdit(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !editingLead || !onUpdateLead) return;

    const cleanVehicle = editVehicleType.trim();
    if (!cleanVehicle) {
      setEditError('Vehicle Type / Customer Name is required.');
      return;
    }

    const normalized = normalizePhoneNumber(editPhone);
    if (!normalized) {
      setEditError('Enter a valid Bangladeshi phone number (e.g. 01712345678).');
      return;
    }

    const dup = findDuplicateLead(allLeads, normalized, editFacebookLink, {
      excludeLeadId: editingLead.id,
      allowRepeatSellerPhone: editAllowRepeatSellerPhone,
    });
    if (dup) {
      setEditError(
        `Duplicate ${dup.matchedBy === 'phone' ? 'phone number' : 'Facebook link'} already belongs to ${dup.lead.customerName} (${formatBdPhoneDisplay(dup.lead.phone)}).`
      );
      return;
    }

    const matchedAgent = editAgentId
      ? agents.find((a) => a.id === editAgentId) ?? null
      : null;
    const assignedAgentId = editAgentId ? matchedAgent?.id ?? editAgentId : null;
    const assignedAgentName = editAgentId
      ? matchedAgent?.name ?? editingLead.assignedAgentName ?? null
      : null;

    setSavingEdit(true);
    setEditError('');
    try {
      const result = await onUpdateLead(editingLead.id, {
        customerName: cleanVehicle,
        phone: normalized,
        facebookLink: editFacebookLink.trim(),
        assignedAgentId,
        assignedAgentName,
        status: editStatus,
        notes: editNotes.trim(),
      });
      if (result && !result.ok) {
        setEditError(result.error ?? 'Could not update lead.');
        return;
      }
      setEditingLead(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canDelete || !deletingLead || !onDeleteLead) return;
    setDeletingBusy(true);
    try {
      await onDeleteLead(deletingLead.id);
      setDeletingLead(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  // Real-time normalization & duplicate detection
  const normalizedPhone = useMemo(() => normalizePhoneNumber(rawPhone), [rawPhone]);
  const repeatSellerUnlocked = useMemo(
    () => isRepeatSellerOverrideActive(repeatSellerApprovedPhone, rawPhone),
    [repeatSellerApprovedPhone, rawPhone]
  );
  const rawPhoneOrFbDuplicate = useMemo(() => {
    if (!rawPhone.trim() && !facebookLink.trim()) return null;
    return findDuplicateLead(allLeads, rawPhone, facebookLink);
  }, [allLeads, rawPhone, facebookLink]);
  const liveDuplicate = useMemo(() => {
    if (!rawPhone.trim() && !facebookLink.trim()) return null;
    return findDuplicateLead(allLeads, rawPhone, facebookLink, {
      allowRepeatSellerPhone: repeatSellerUnlocked,
    });
  }, [allLeads, rawPhone, facebookLink, repeatSellerUnlocked]);
  const activeDuplicate =
    liveDuplicate ??
    (repeatSellerUnlocked && sheetDuplicate?.matchedBy === 'phone' ? null : sheetDuplicate);
  const repeatSellerPreviousLead = useMemo(() => {
    if (!repeatSellerUnlocked) return null;
    if (rawPhoneOrFbDuplicate?.matchedBy === 'phone') return rawPhoneOrFbDuplicate.lead;
    if (sheetDuplicate?.matchedBy === 'phone') return sheetDuplicate.lead;
    return null;
  }, [repeatSellerUnlocked, rawPhoneOrFbDuplicate, sheetDuplicate]);

  const handleAllowRepeatSeller = () => {
    const targetPhone = normalizePhoneNumber(rawPhone);
    if (!targetPhone) return;
    setRepeatSellerApprovedPhone(targetPhone);
    setNotes((prev) => appendRepeatSellerNote(prev));
    setDuplicateModal(null);
    setFormError('');
    requestAnimationFrame(() => {
      notesInputRef.current?.focus();
    });
  };

  const handleCancelRepeatSeller = () => {
    setRepeatSellerApprovedPhone(null);
    setNotes((prev) => removeRepeatSellerNoteTag(prev));
    setFormError('');
  };

  const clockStatus = useMemo(
    () => detectDeviceClockAhead(new Date(), getEstimatedServerNow()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allLeads.length]
  );
  const todayStr = getAuthoritativeDhakaTodayYmd();

  // Include today's Asia/Dhaka leads and safely surface any mis-dated future leads so none disappear
  const mySubmissions = useMemo(() => {
    const collectorTodayLeads = filterCollectorTodayLeads(allLeads);
    const list =
      currentUser.role === 'admin'
        ? collectorTodayLeads
        : collectorTodayLeads.filter((l) => l.collectorId === currentUser.id);
    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [allLeads, currentUser]);

  const myDuplicates = useMemo(() => {
    const todayDups = filterTodayDuplicateAttempts(duplicateAttempts);
    const list =
      currentUser.role === 'admin'
        ? todayDups
        : todayDups.filter((d) => d.collectorId === currentUser.id);
    return [...list].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [duplicateAttempts, currentUser]);

  const flagDuplicateFound = (
    dup: { matchedBy: 'phone' | 'facebook'; lead: Lead },
    checkedPhone: string
  ) => {
    setSheetDuplicate(dup);
    setPhoneCheck({
      status: 'duplicate',
      phone: checkedPhone,
      message: `Duplicate found — already registered to ${dup.lead.customerName}.`,
    });
    if (recordedDupPhoneRef.current !== checkedPhone) {
      recordedDupPhoneRef.current = checkedPhone;
      onRecordDuplicateAttempt({
        collectorId: currentUser.id,
        collectorName: currentUser.name,
        attemptedName: customerName.trim(),
        attemptedPhone:
          normalizePhoneNumber(rawPhone) ??
          convertBengaliDigitsToEnglish(rawPhone).trim(),
        attemptedFacebook: facebookLink.trim(),
        matchedBy: dup.matchedBy,
        existingCollectorName: dup.lead.collectorName,
        existingDate: resolveLeadCollectionDateRaw(dup.lead) || dup.lead.createdAt,
      });
    }
    setDuplicateModal({
      matchedBy: dup.matchedBy,
      existingLead: dup.lead,
    });
    setFormError(
      `Duplicate Found: ${dup.lead.customerName} · Agent: ${
        dup.lead.assignedAgentName ?? 'Unassigned'
      } · Status: ${dup.lead.status} · Collector: ${
        dup.lead.collectorName
      } (${formatLeadAddedOnLabel(dup.lead)})`
    );
  };

  const runEarlyPhoneCheck = async (trigger: 'blur' | 'button') => {
    const targetPhone = normalizePhoneNumber(rawPhone);
    if (!targetPhone) {
      if (trigger === 'button') {
        setPhoneCheck({
          status: 'error',
          phone: rawPhone.trim(),
          message:
            'Enter a valid Bangladeshi phone number (e.g. 01712345678) before checking.',
        });
      }
      return;
    }

    if (repeatSellerUnlocked) {
      return;
    }

    if (inFlightPhoneRef.current === targetPhone) {
      return;
    }

    if (
      trigger === 'blur' &&
      phoneCheck.phone === targetPhone &&
      phoneCheck.status !== 'idle'
    ) {
      return;
    }

    if (
      trigger === 'button' &&
      phoneCheck.phone === targetPhone &&
      phoneCheck.status === 'duplicate' &&
      activeDuplicate
    ) {
      setDuplicateModal({
        matchedBy: activeDuplicate.matchedBy,
        existingLead: activeDuplicate.lead,
      });
      return;
    }

    const localPhoneDup = findDuplicateLead(allLeads, targetPhone, '');
    if (localPhoneDup) {
      flagDuplicateFound(localPhoneDup, targetPhone);
      return;
    }

    if (!onCheckPhoneDuplicate) {
      return;
    }

    const reqId = ++phoneCheckReqRef.current;
    inFlightPhoneRef.current = targetPhone;
    setPhoneCheck({
      status: 'checking',
      phone: targetPhone,
      message: 'Checking Sheet...',
    });

    try {
      const res = await onCheckPhoneDuplicate(rawPhone);
      if (phoneCheckReqRef.current !== reqId) return;

      if (!res.ok) {
        setPhoneCheck({
          status: 'error',
          phone: targetPhone,
          message:
            res.error ??
            'Could not verify number with Google Sheets. Number was not marked available.',
        });
        return;
      }

      if (res.isDuplicate && res.duplicate) {
        flagDuplicateFound(res.duplicate, targetPhone);
        return;
      }

      setSheetDuplicate(null);
      setPhoneCheck({
        status: 'available',
        phone: targetPhone,
        message: 'Available — Not a duplicate in Sheet',
      });
    } catch (err) {
      if (phoneCheckReqRef.current !== reqId) return;
      setPhoneCheck({
        status: 'error',
        phone: targetPhone,
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Could not verify number with Google Sheets.',
      });
    } finally {
      if (inFlightPhoneRef.current === targetPhone) {
        inFlightPhoneRef.current = '';
      }
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    phoneCheckReqRef.current += 1;
    inFlightPhoneRef.current = '';
    setFormError('');

    if (!customerName.trim()) {
      setFormError('Vehicle Type is required.');
      return;
    }

    if (!normalizedPhone) {
      setFormError(
        'Enter a valid Bangladeshi phone number (e.g. 01712345678, 8801712345678, or +8801712345678).'
      );
      return;
    }

    if (activeDuplicate) {
      onRecordDuplicateAttempt({
        collectorId: currentUser.id,
        collectorName: currentUser.name,
        attemptedName: customerName.trim(),
        attemptedPhone:
          normalizedPhone ?? convertBengaliDigitsToEnglish(rawPhone).trim(),
        attemptedFacebook: facebookLink.trim(),
        matchedBy: activeDuplicate.matchedBy,
        existingCollectorName: activeDuplicate.lead.collectorName,
        existingDate:
          resolveLeadCollectionDateRaw(activeDuplicate.lead) ||
          activeDuplicate.lead.createdAt,
      });
      setDuplicateModal({
        matchedBy: activeDuplicate.matchedBy,
        existingLead: activeDuplicate.lead,
      });
      setFormError(
        `Duplicate Found: ${activeDuplicate.lead.customerName} · Agent: ${
          activeDuplicate.lead.assignedAgentName ?? 'Unassigned'
        } · Status: ${activeDuplicate.lead.status} · Collector: ${
          activeDuplicate.lead.collectorName
        } (${formatLeadAddedOnLabel(activeDuplicate.lead)})`
      );
      return;
    }

    const effectiveNotes = repeatSellerUnlocked
      ? appendRepeatSellerNote(notes)
      : notes.trim();

    setSubmitting(true);
    try {
      const res = await onAddSingleLead({
        customerName: customerName.trim(),
        rawPhone: normalizedPhone,
        facebookLink: facebookLink.trim(),
        notes: effectiveNotes,
        allowRepeatSeller: repeatSellerUnlocked,
      });

      if (!res.ok) {
        if (res.duplicate) {
          setSheetDuplicate(res.duplicate);
          setDuplicateModal({
            matchedBy: res.duplicate.matchedBy,
            existingLead: res.duplicate.lead,
          });
        }
        setFormError(res.error ?? 'Could not add lead.');
        return;
      }

      phoneCheckReqRef.current += 1;
      inFlightPhoneRef.current = '';
      recordedDupPhoneRef.current = '';
      setPhoneCheck({ status: 'idle', phone: '' });
      setSheetDuplicate(null);
      setRepeatSellerApprovedPhone(null);
      setCustomerName('Car');
      setRawPhone('');
      setFacebookLink('');
      setNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result ?? '');
      const parsed = parseCsvLeads(content, allLeads);
      setCsvPreview(parsed);
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      'Vehicle_Type,Phone,Facebook_Link',
      'Car,+8801700000001,https://facebook.com/example.profile1',
      'Bike,01800000002,https://facebook.com/example.profile2',
      'Truck,01900000003,https://facebook.com/example.profile3',
      'Workshop,01600000004,https://facebook.com/example.profile4',
      'Accessories,01500000005,https://facebook.com/example.profile5',
      'Rent a Car,01300000006,https://facebook.com/example.profile6',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'runbd_sample_leads.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const validCsvRows = useMemo(
    () => csvPreview.filter((r) => r.status === 'valid'),
    [csvPreview]
  );
  const dupCsvCount = useMemo(
    () => csvPreview.filter((r) => r.status === 'duplicate').length,
    [csvPreview]
  );
  const invalidCsvCount = useMemo(
    () => csvPreview.filter((r) => r.status === 'invalid').length,
    [csvPreview]
  );

  const handleConfirmImport = async () => {
    if (validCsvRows.length === 0 || importingCsv) return;
    setImportingCsv(true);
    try {
      await onImportBulkLeads(validCsvRows);
      setCsvPreview([]);
      setCsvFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Data Collection Workspace
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time BD phone normalization, duplicate blocking, and{' '}
            {autoAssignEnabled ? 'Round-Robin auto-assignment' : 'manual queue staging'}.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Lead entry mode"
          className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'single'}
            onClick={() => setActiveMode('single')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeMode === 'single'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Single Lead Entry
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'bulk'}
            onClick={() => setActiveMode('bulk')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeMode === 'bulk'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Bulk CSV Upload
          </button>
        </div>
      </div>

      {clockStatus.isAhead && (
        <div
          role="status"
          data-testid="clock-ahead-warning"
          className="flex items-start gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Device clock ({clockStatus.deviceYmd}) appears ahead of Asia/Dhaka today (
            <strong className="font-mono">{todayStr}</strong>). New leads are automatically saved with{' '}
            <strong className="font-mono">{todayStr}</strong> so they stay in Today&apos;s queue.
          </span>
        </div>
      )}

      {/* Today-only Collector Stats (Historical rows remain in Google Sheets) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="app-kpi-card p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Collected Today ({todayStr})
            </p>
            <p
              data-testid="collector-today-count"
              className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400"
            >
              {mySubmissions.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Resets to 0 daily &middot; Live Sheet duplicate check active on submit
            </p>
          </div>
        </div>
        <div className="app-kpi-card p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Blocked Duplicates Today
            </p>
            <p
              data-testid="collector-dup-today-count"
              className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400"
            >
              {myDuplicates.length}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Checked directly against full Google Sheets Master_Data
            </p>
          </div>
        </div>
      </div>

      {/* Entry Form or Bulk CSV */}
      {activeMode === 'single' ? (
        <section className="glass-panel rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Add New Customer Lead
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Auto-Assign:{' '}
              <strong className={autoAssignEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {autoAssignEnabled ? 'Round-Robin ON' : 'Manual Queue'}
              </strong>
            </span>
          </div>

          {activeDuplicate && (
            <div
              role="alert"
              data-testid="duplicate-warning-banner"
              className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 px-4 py-3 text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-start gap-3 min-w-0">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-sm space-y-1 min-w-0">
                  <p className="font-semibold">
                    Duplicate Found ({activeDuplicate.matchedBy === 'phone' ? 'Phone Number' : 'Facebook Link'}): Submission Blocked
                  </p>
                  <p className="text-xs text-amber-800/90 dark:text-amber-200/90">
                    Vehicle/Customer: <strong>{activeDuplicate.lead.customerName}</strong> · Assigned Agent:{' '}
                    <strong>{activeDuplicate.lead.assignedAgentName ?? 'Unassigned'}</strong> · Status:{' '}
                    <strong>{activeDuplicate.lead.status}</strong> · Collector:{' '}
                    <strong>{activeDuplicate.lead.collectorName}</strong> · Added On:{' '}
                    <strong data-testid="duplicate-banner-added-on">
                      {formatLeadAddedOnLabel(activeDuplicate.lead)}
                    </strong>
                  </p>
                  {(activeDuplicate.lead.lastCallNotes || activeDuplicate.lead.notes) && (
                    <p
                      data-testid="duplicate-previous-notes"
                      className="text-xs text-amber-900/90 dark:text-amber-100/90 bg-amber-100/80 dark:bg-amber-500/15 rounded-md px-2.5 py-1 inline-block max-w-full break-words"
                    >
                      Previous Notes:{' '}
                      <strong>{activeDuplicate.lead.lastCallNotes || activeDuplicate.lead.notes}</strong>
                    </p>
                  )}
                  {repeatSellerUnlocked && activeDuplicate.matchedBy === 'facebook' && (
                    <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                      Phone repeat-seller override is active, but this Facebook link already belongs to another listing. Clear or paste the new vehicle&apos;s post URL.
                    </p>
                  )}
                </div>
              </div>

              {activeDuplicate.matchedBy === 'phone' && normalizedPhone && (
                <div className="flex items-center shrink-0 sm:pl-2">
                  <button
                    type="button"
                    data-testid="allow-repeat-seller-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleAllowRepeatSeller}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600/40 dark:border-emerald-400/40 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>+ Allow as New Vehicle (Repeat Seller)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {repeatSellerUnlocked && !activeDuplicate && (
            <div
              role="status"
              data-testid="repeat-seller-active-banner"
              className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/40 px-4 py-3 text-emerald-950 dark:text-emerald-100"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                    Repeat Seller Override Active — New Vehicle Listing Unlocked
                  </p>
                  <p className="text-emerald-800/90 dark:text-emerald-200/90">
                    Select the new <strong>Vehicle Type</strong>, add the new Facebook post link (if available), and mention the new car/bike model in <strong>Optional Notes</strong> so agents see it&apos;s a separate vehicle.
                  </p>
                  {repeatSellerPreviousLead && (
                    <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                      Previous listing: <strong>{repeatSellerPreviousLead.customerName}</strong> ·{' '}
                      {repeatSellerPreviousLead.assignedAgentName ?? 'Unassigned'} ·{' '}
                      {repeatSellerPreviousLead.status} ({formatLeadAddedOnLabel(repeatSellerPreviousLead)})
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                data-testid="cancel-repeat-seller-btn"
                onClick={handleCancelRepeatSeller}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Cancel Override</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSingleSubmit} className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4" noValidate>
            <div>
              <label
                htmlFor="lead-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Vehicle Type *{repeatSellerUnlocked ? ' (Select new vehicle)' : ''}
              </label>
              <select
                id="lead-name"
                data-testid="vehicle-type-select"
                required
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setFormError('');
                }}
                className={`w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 cursor-pointer ${
                  repeatSellerUnlocked
                    ? 'border-emerald-400 dark:border-emerald-500/60 ring-1 ring-emerald-500/20'
                    : 'border-slate-300 dark:border-slate-800'
                }`}
              >
                {VEHICLE_TYPES.map((vehicle) => (
                  <option key={vehicle} value={vehicle}>
                    {vehicle}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="lead-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Phone Number (BD) *
                </label>
                {rawPhone.trim() && (
                  <span
                    className={`text-[11px] font-mono ${
                      normalizedPhone
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {normalizedPhone ? `Normalized: ${normalizedPhone}` : 'Invalid BD format'}
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-stretch gap-2">
                <input
                  id="lead-phone"
                  type="tel"
                  placeholder="+8801712345678 or 01712345678"
                  value={rawPhone}
                  onChange={(e) => {
                    handleBengaliPhoneChange(e, setRawPhone);
                    phoneCheckReqRef.current += 1;
                    inFlightPhoneRef.current = '';
                    recordedDupPhoneRef.current = '';
                    setSheetDuplicate(null);
                    setRepeatSellerApprovedPhone(null);
                    setNotes((prev) => removeRepeatSellerNoteTag(prev));
                    setPhoneCheck({ status: 'idle', phone: '' });
                    setFormError('');
                  }}
                  onPaste={(e) => {
                    const pasted = handleBengaliPhonePaste(e, rawPhone, setRawPhone);
                    if (pasted !== null) {
                      phoneCheckReqRef.current += 1;
                      inFlightPhoneRef.current = '';
                      recordedDupPhoneRef.current = '';
                      setSheetDuplicate(null);
                      setRepeatSellerApprovedPhone(null);
                      setNotes((prev) => removeRepeatSellerNoteTag(prev));
                      setPhoneCheck({ status: 'idle', phone: '' });
                      setFormError('');
                    }
                  }}
                  onBlur={(e) => {
                    if (e.relatedTarget === submitBtnRef.current) return;
                    void runEarlyPhoneCheck('blur');
                  }}
                  className="min-w-0 flex-1 px-3.5 py-2.5 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                />
                <button
                  type="button"
                  data-testid="check-phone-button"
                  disabled={phoneCheck.status === 'checking' || submitting}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void runEarlyPhoneCheck('button')}
                  className="app-btn-secondary px-3.5 py-2.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {phoneCheck.status === 'checking' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                      <span>Checking Sheet...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Check Number</span>
                    </>
                  )}
                </button>
              </div>

              {phoneCheck.status === 'checking' && (
                <p
                  data-testid="phone-check-loading"
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Checking Sheet for existing leads...</span>
                </p>
              )}

              {phoneCheck.status === 'available' && !activeDuplicate && (
                <p
                  data-testid="phone-check-available"
                  className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{phoneCheck.message ?? 'Available — Not a duplicate in Sheet'}</span>
                </p>
              )}

              {phoneCheck.status === 'error' && (
                <p
                  role="alert"
                  data-testid="phone-check-error"
                  className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{phoneCheck.message}</span>
                </p>
              )}

              {phoneCheck.status === 'duplicate' && activeDuplicate && !repeatSellerUnlocked && (
                <p
                  data-testid="phone-check-duplicate"
                  className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Duplicate found in Sheet/database ({activeDuplicate.lead.customerName}) — submission blocked.
                  </span>
                </p>
              )}

              {repeatSellerUnlocked && (
                <p
                  data-testid="phone-check-repeat-seller"
                  className="mt-1.5 flex items-start gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Repeat Seller override active — ready to submit new vehicle for this phone.
                  </span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="lead-facebook"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Facebook Profile / Page Link{repeatSellerUnlocked ? ' (New vehicle post URL)' : ''}
              </label>
              <input
                id="lead-facebook"
                type="url"
                placeholder={
                  repeatSellerUnlocked
                    ? 'Paste the new vehicle post link (if available)...'
                    : 'https://facebook.com/username'
                }
                value={facebookLink}
                onChange={(e) => {
                  setFacebookLink(e.target.value);
                  setSheetDuplicate((prev) =>
                    prev?.matchedBy === 'facebook' ? null : prev
                  );
                  setFormError('');
                }}
                className={`w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 ${
                  repeatSellerUnlocked
                    ? 'border-emerald-400 dark:border-emerald-500/60'
                    : 'border-slate-300 dark:border-slate-800'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="lead-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Optional Notes{repeatSellerUnlocked ? ' (Tagged for Repeat Seller)' : ''}
              </label>
              <input
                ref={notesInputRef}
                id="lead-notes"
                type="text"
                placeholder={
                  repeatSellerUnlocked
                    ? `${REPEAT_SELLER_TAG} Add car/bike model, year, or city...`
                    : 'Campaign source, product inquiry, or city...'
                }
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={`w-full px-3.5 py-2.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-950 border text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 ${
                  repeatSellerUnlocked
                    ? 'border-emerald-400 dark:border-emerald-500/60 ring-1 ring-emerald-500/20'
                    : 'border-slate-300 dark:border-slate-800'
                }`}
              />
              {repeatSellerUnlocked && (
                <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Tip: Add the new vehicle model/details after <span className="font-mono">{REPEAT_SELLER_TAG}</span> so agents recognize it immediately.
                </p>
              )}
            </div>

            {formError && !activeDuplicate && (
              <div
                role="alert"
                data-testid="lead-form-error"
                className="md:col-span-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                {formError}
              </div>
            )}

            <div className="md:col-span-2 flex items-center justify-end pt-2">
              <button
                ref={submitBtnRef}
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                  activeDuplicate
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                <PlusCircle className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Checking Google Sheets...'
                    : activeDuplicate
                    ? 'Submission Blocked (Duplicate)'
                    : repeatSellerUnlocked
                    ? 'Submit New Vehicle (Repeat Seller)'
                    : 'Submit Lead'}
                </span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Bulk CSV Lead Upload
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload a <code className="font-mono">.csv</code> file with columns:{' '}
                <code className="font-mono">Vehicle_Type, Phone, Facebook_Link</code>
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors self-start cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample CSV</span>
            </button>
          </div>

          <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 text-center bg-slate-50/50 dark:bg-slate-950/40">
            <FileUp className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {csvFileName ? `Loaded: ${csvFileName}` : 'Choose a CSV file to validate and preview'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Every row is normalized and checked live against Google Sheets Master_Data before import.
            </p>
            <input
              ref={fileInputRef}
              id="csv-upload-input"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="sr-only"
            />
            <label
              htmlFor="csv-upload-input"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Select CSV File</span>
            </label>
          </div>

          {csvPreview.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
                  <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                    Valid: <strong>{validCsvRows.length}</strong>
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 tabular-nums">
                    Duplicates: <strong>{dupCsvCount}</strong>
                  </span>
                  <span className="text-rose-600 dark:text-rose-400 tabular-nums">
                    Invalid: <strong>{invalidCsvCount}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  disabled={validCsvRows.length === 0 || importingCsv}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {importingCsv
                      ? 'Checking Sheets & Importing...'
                      : `Import ${validCsvRows.length} Valid Lead${validCsvRows.length === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="app-table-head">
                      <th className="py-2.5 px-3 font-semibold">Row</th>
                      <th className="py-2.5 px-3 font-semibold">Vehicle Type</th>
                      <th className="py-2.5 px-3 font-semibold">Normalized Phone</th>
                      <th className="py-2.5 px-3 font-semibold">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {csvPreview.map((row) => (
                      <tr key={row.rowNumber} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                          #{row.rowNumber}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {row.customerName || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.normalizedPhone ?? row.rawPhone ?? '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.status === 'valid' ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              Ready to import
                            </span>
                          ) : row.status === 'duplicate' ? (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              {row.reason}
                            </span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400 font-medium">
                              {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Submission History & Duplicate Alerts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Submission History */}
        <section className="xl:col-span-9 glass-panel rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {currentUser.role === 'admin'
                  ? "Today's Collected Leads (All Collectors)"
                  : "My Today's Submissions"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {mySubmissions.length} valid lead{mySubmissions.length === 1 ? '' : 's'} recorded today ({todayStr})
              </p>
            </div>
          </div>

          {mySubmissions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No leads submitted today ({todayStr}) yet. Use the form above to add a lead.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="app-table-head">
                      <th className="py-3 px-2.5 font-semibold">Vehicle / Customer</th>
                      <th className="py-3 px-2.5 font-semibold">Phone</th>
                      <th className="py-3 px-2.5 font-semibold">Assigned Agent</th>
                      <th className="py-3 px-2.5 font-semibold">Status</th>
                      <th className="py-3 px-2.5 font-semibold">Added</th>
                      {showActions && (
                        <th className="py-3 px-2.5 font-semibold text-right">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {mySubmissions.slice(0, 15).map((lead) => (
                      <tr
                        key={lead.id}
                        data-testid={`collected-row-${lead.id}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-2.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {lead.customerName}
                            </span>
                            {hasRepeatSellerTag(lead.notes) && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold whitespace-nowrap">
                                Repeat Seller
                              </span>
                            )}
                          </div>
                          {lead.facebookLink && (
                            <a
                              href={
                                lead.facebookLink.startsWith('http')
                                  ? lead.facebookLink
                                  : `https://${lead.facebookLink}`
                              }
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline mt-0.5 whitespace-nowrap"
                            >
                              <span>Facebook Profile</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                          {lead.notes && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2 max-w-xs">
                              {lead.notes}
                            </p>
                          )}
                          {isAdmin && lead.collectorName && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
                              Collector: {lead.collectorName}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {formatBdPhoneDisplay(lead.phone)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openWhatsAppChat(lead.phone)}
                              aria-label={`WhatsApp ${lead.customerName}`}
                              className="p-1 rounded bg-slate-200/80 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {lead.assignedAgentName ?? (
                            <span className="text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          <StatusBadge status={lead.status} compact />
                        </td>
                        <td className="py-3 px-2.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatShortDate(lead.createdAt)}
                        </td>
                        {showActions && (
                          <td className="py-3 px-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canEdit && (
                                <button
                                  type="button"
                                  data-testid={`edit-lead-btn-${lead.id}`}
                                  aria-label={`Edit ${lead.customerName} (${lead.phone})`}
                                  onClick={() => openEditModal(lead)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  data-testid={`delete-lead-btn-${lead.id}`}
                                  aria-label={`Delete ${lead.customerName} (${lead.phone})`}
                                  onClick={() => setDeletingLead(lead)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-300/80 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
                {mySubmissions.slice(0, 15).map((lead) => (
                  <div
                    key={lead.id}
                    data-testid={`collected-card-${lead.id}`}
                    className="p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {lead.customerName}
                          </p>
                          {hasRepeatSellerTag(lead.notes) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold whitespace-nowrap">
                              Repeat Seller
                            </span>
                          )}
                        </div>
                        {lead.facebookLink && (
                          <a
                            href={
                              lead.facebookLink.startsWith('http')
                                ? lead.facebookLink
                                : `https://${lead.facebookLink}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline mt-0.5"
                          >
                            <span>Facebook Profile</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <StatusBadge status={lead.status} compact />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatBdPhoneDisplay(lead.phone)}
                        </span>
                        <button
                          type="button"
                          onClick={() => openWhatsAppChat(lead.phone)}
                          aria-label={`WhatsApp ${lead.customerName}`}
                          className="p-1 rounded bg-slate-200/80 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatShortDate(lead.createdAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span>
                        Agent:{' '}
                        <strong className="text-slate-900 dark:text-slate-200">
                          {lead.assignedAgentName ?? 'Unassigned'}
                        </strong>
                      </span>
                      {isAdmin && lead.collectorName && (
                        <span>
                          Collector:{' '}
                          <strong className="text-slate-900 dark:text-slate-200">
                            {lead.collectorName}
                          </strong>
                        </span>
                      )}
                    </div>

                    {lead.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {lead.notes}
                      </p>
                    )}

                    {showActions && (
                      <div className="flex items-center gap-2 pt-1">
                        {canEdit && (
                          <button
                            type="button"
                            data-testid={`edit-lead-btn-mobile-${lead.id}`}
                            aria-label={`Edit ${lead.customerName} (${lead.phone})`}
                            onClick={() => openEditModal(lead)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            data-testid={`delete-lead-btn-mobile-${lead.id}`}
                            aria-label={`Delete ${lead.customerName} (${lead.phone})`}
                            onClick={() => setDeletingLead(lead)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-300/80 dark:border-rose-500/40 bg-rose-50/70 dark:bg-rose-500/10 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Duplicate Alerts Log */}
        <section className="xl:col-span-3 glass-panel rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Duplicate Alerts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {myDuplicates.length} blocked submission{myDuplicates.length === 1 ? '' : 's'}
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>

          {myDuplicates.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No duplicate attempts blocked yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {myDuplicates.map((dup) => (
                <li key={dup.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {dup.attemptedName || 'Unnamed Entry'}
                    </span>
                    <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                      {dup.matchedBy === 'phone' ? 'Phone Match' : 'FB Match'}
                    </span>
                  </div>
                  <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {dup.attemptedPhone}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Originally added by <strong>{dup.existingCollectorName}</strong> on{' '}
                    {formatLeadAddedOnLabel({
                      createdAt: dup.existingDate,
                      collectorName: dup.existingCollectorName,
                    })}
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Blocked {formatDateTime(dup.timestamp)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Prominent Duplicate Blocked Error Modal */}
      {duplicateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-blocked-modal-title"
          className="app-modal-backdrop"
        >
          <div className="app-modal-panel max-w-md border-rose-300 dark:border-rose-500/40">
            <div className="px-6 py-4 bg-rose-50 dark:bg-rose-500/10 border-b border-rose-200 dark:border-rose-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <h3
                  id="duplicate-blocked-modal-title"
                  className="text-base font-bold text-rose-900 dark:text-rose-200"
                >
                  Duplicate Lead Blocked
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDuplicateModal(null)}
                aria-label="Close duplicate warning modal"
                className="p-1 rounded-lg text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-500/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                This lead cannot be submitted because a matching{' '}
                <strong>
                  {duplicateModal.matchedBy === 'phone' ? 'Phone Number' : 'Facebook Link'}
                </strong>{' '}
                already exists in the RunBD database.
              </p>

              <div className="rounded-xl p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Customer Name</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {duplicateModal.existingLead.customerName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Assigned Agent</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {duplicateModal.existingLead.assignedAgentName ?? 'Unassigned'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Status</span>
                  <StatusBadge status={duplicateModal.existingLead.status} compact />
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Collector</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    {duplicateModal.existingLead.collectorName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Normalized Phone</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {formatBdPhoneDisplay(duplicateModal.existingLead.phone)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Added On</span>
                  <span
                    data-testid="duplicate-modal-added-on"
                    className="font-mono text-slate-900 dark:text-slate-100 text-right"
                  >
                    {formatLeadAddedOnLabel(duplicateModal.existingLead)}
                  </span>
                </div>
                {(duplicateModal.existingLead.lastCallNotes || duplicateModal.existingLead.notes) && (
                  <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <span className="text-slate-500 dark:text-slate-400 block">Previous Notes</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 block break-words">
                      {duplicateModal.existingLead.lastCallNotes || duplicateModal.existingLead.notes}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {duplicateModal.matchedBy === 'phone' && normalizedPhone && (
                  <button
                    type="button"
                    data-testid="modal-allow-repeat-seller-btn"
                    onClick={handleAllowRepeatSeller}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-600/40 dark:border-emerald-400/40 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>+ Allow as New Vehicle (Repeat Seller)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDuplicateModal(null)}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Understood
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin-Only Edit Collected Lead Modal */}
      {canEdit && editingLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-lead-modal-title"
          className="app-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingEdit) setEditingLead(null);
          }}
        >
          <div className="app-modal-panel max-w-lg max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="edit-lead-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-white"
                >
                  Edit Collected Lead
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Updates sync immediately to Agent queues, Supabase, and Google Sheets.
                </p>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingLead(null)}
                aria-label="Close edit lead modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4 overflow-y-auto">
              {editError && (
                <div className="flex items-start gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="edit-lead-vehicle"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Vehicle Type *
                  </label>
                  <select
                    id="edit-lead-vehicle"
                    required
                    value={editVehicleType}
                    onChange={(e) => setEditVehicleType(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    {!(VEHICLE_TYPES as readonly string[]).includes(editVehicleType) &&
                      editVehicleType.trim() && (
                        <option value={editVehicleType}>{editVehicleType}</option>
                      )}
                    {VEHICLE_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="edit-lead-phone"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Phone Number (BD) *
                    </label>
                    {editNormalizedPhone && !editLiveDuplicate && (
                      <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        ✓ {editNormalizedPhone}
                      </span>
                    )}
                  </div>
                  <input
                    id="edit-lead-phone"
                    type="tel"
                    required
                    value={editPhone}
                    onChange={(e) => {
                      handleBengaliPhoneChange(e, setEditPhone);
                      if (editError) setEditError('');
                    }}
                    onPaste={(e) => {
                      const pasted = handleBengaliPhonePaste(e, editPhone, setEditPhone);
                      if (pasted !== null && editError) setEditError('');
                    }}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  {editLiveDuplicate && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                      Duplicate {editLiveDuplicate.matchedBy === 'phone' ? 'phone' : 'Facebook link'} on {editLiveDuplicate.lead.customerName} ({formatBdPhoneDisplay(editLiveDuplicate.lead.phone)}).
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-lead-facebook"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Facebook Profile URL
                  </label>
                  <input
                    id="edit-lead-facebook"
                    type="text"
                    value={editFacebookLink}
                    onChange={(e) => {
                      setEditFacebookLink(e.target.value);
                      if (editError) setEditError('');
                    }}
                    placeholder="https://facebook.com/username"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-lead-agent"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Assigned Agent
                  </label>
                  <select
                    id="edit-lead-agent"
                    value={editAgentId}
                    onChange={(e) => setEditAgentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Unassigned</option>
                    {editingLead.assignedAgentId &&
                      !agents.some((a) => a.id === editingLead.assignedAgentId) && (
                        <option value={editingLead.assignedAgentId}>
                          {editingLead.assignedAgentName ?? editingLead.assignedAgentId}
                        </option>
                      )}
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-lead-status"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Status
                  </label>
                  <select
                    id="edit-lead-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as CallStatus)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {CALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-lead-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="edit-lead-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional vehicle or collector notes..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingLead(null)}
                  className="app-btn-secondary px-4 py-2 text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || Boolean(editLiveDuplicate)}
                  data-testid="save-lead-edit-btn"
                  className="app-btn-primary px-5 py-2 text-xs disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Delete Lead Confirmation Modal */}
      {canDelete && deletingLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-lead-modal-title"
          className="app-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingBusy) setDeletingLead(null);
          }}
        >
          <div className="app-modal-panel max-w-md">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="delete-lead-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Delete Collected Lead
              </h2>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingLead(null)}
                aria-label="Close delete lead confirmation modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Delete{' '}
                <strong className="text-slate-900 dark:text-white">
                  {deletingLead.customerName}
                </strong>{' '}
                (<span className="font-mono">{formatBdPhoneDisplay(deletingLead.phone)}</span>)?
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                This permanently removes the lead from Data Collection, Agent queues, Supabase (
                <code className="font-mono">leads</code>), and Google Sheets (
                <code className="font-mono">Master_Data</code>,{' '}
                <code className="font-mono">Collector_&lt;Name&gt;</code>, and{' '}
                <code className="font-mono">Agent_&lt;Name&gt;</code>) so it will not reappear on
                sync.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deletingBusy}
                  onClick={() => setDeletingLead(null)}
                  className="app-btn-secondary px-4 py-2 text-xs disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingBusy}
                  data-testid="confirm-delete-lead-btn"
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
                >
                  {deletingBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Delete Lead</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
