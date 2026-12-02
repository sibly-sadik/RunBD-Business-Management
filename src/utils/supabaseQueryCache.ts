import type { UserRole } from '../types';

export const BOOTSTRAP_FRESHNESS_MS = 90_000;
export const FOCUS_REFRESH_COOLDOWN_MS = 60_000;
export const BACKGROUND_POLL_INTERVAL_MS = 120_000;
export const HISTORY_FRESHNESS_MS = 180_000;
export const AUDIT_LOGS_FRESHNESS_MS = 120_000;
export const TEAM_DIRECTORY_FRESHNESS_MS = 120_000;
export const ROUTING_SETTINGS_FRESHNESS_MS = 20_000;
export const MUTATION_COALESCE_DELAY_MS = 2_500;

export type HistoryScopeRequest =
  | { kind: 'week' }
  | { kind: 'month' }
  | { kind: 'all' }
  | { kind: 'custom'; startDate: string; endDate: string }
  | { kind: 'date'; date: string }
  | { kind: 'kawsar_all' };

export interface BootstrapCacheEntry<T> {
  key: string;
  fetchedAt: number;
  dirty: boolean;
  data: T;
}

export interface ScopeTimestampMap {
  [scopeKey: string]: number;
}

export function buildBootstrapCacheKey(role: UserRole, todayYmd: string): string {
  return `${role}:${todayYmd}`;
}

export function normalizeHistoryScopeKey(req: HistoryScopeRequest): string {
  switch (req.kind) {
    case 'week':
      return 'week';
    case 'month':
      return 'month';
    case 'all':
      return 'all';
    case 'kawsar_all':
      return 'kawsar_all';
    case 'date':
      return `date:${req.date.trim()}`;
    case 'custom': {
      const start = req.startDate.trim();
      const end = req.endDate.trim();
      return start <= end ? `custom:${start}:${end}` : `custom:${end}:${start}`;
    }
  }
}

export function isBootstrapFresh<T>(
  entry: BootstrapCacheEntry<T> | null | undefined,
  key: string,
  nowMs: number = Date.now(),
  freshnessMs: number = BOOTSTRAP_FRESHNESS_MS
): boolean {
  if (!entry) return false;
  if (entry.key !== key) return false;
  if (entry.dirty) return false;
  return nowMs - entry.fetchedAt < freshnessMs;
}

export function shouldRefreshOnFocus(
  lastFetchedAt: number,
  nowMs: number = Date.now(),
  cooldownMs: number = FOCUS_REFRESH_COOLDOWN_MS,
  hasInFlight: boolean = false
): boolean {
  if (hasInFlight) return false;
  if (lastFetchedAt <= 0) return true;
  return nowMs - lastFetchedAt >= cooldownMs;
}

export function shouldPollBackground(
  lastFetchedAt: number,
  isVisible: boolean,
  nowMs: number = Date.now(),
  intervalMs: number = BACKGROUND_POLL_INTERVAL_MS,
  hasInFlight: boolean = false
): boolean {
  if (!isVisible || hasInFlight) return false;
  if (lastFetchedAt <= 0) return true;
  return nowMs - lastFetchedAt >= intervalMs;
}

/**
 * Checks whether a historical scope is already satisfied cleanly in memory
 * (either directly cached within TTL, or subsumed by a wider fresh scope such as 'all' or 'month').
 */
export function isHistoryScopeFresh(
  loadedScopes: ScopeTimestampMap,
  req: HistoryScopeRequest,
  nowMs: number = Date.now(),
  freshnessMs: number = HISTORY_FRESHNESS_MS
): boolean {
  const isFreshTs = (ts: number | undefined): boolean =>
    typeof ts === 'number' && ts > 0 && nowMs - ts < freshnessMs;

  if (isFreshTs(loadedScopes.all)) {
    return true;
  }

  const key = normalizeHistoryScopeKey(req);
  if (isFreshTs(loadedScopes[key])) {
    return true;
  }

  return false;
}

/**
 * Deduplicates concurrent identical async calls so rapid back-to-back callers share
 * a single in-flight Promise without firing duplicate network requests.
 */
export class InFlightDeduplicator {
  private readonly pending = new Map<string, Promise<unknown>>();

  run<T>(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = Promise.resolve()
      .then(factory)
      .finally(() => {
        if (this.pending.get(key) === promise) {
          this.pending.delete(key);
        }
      });

    this.pending.set(key, promise);
    return promise;
  }

  has(key: string): boolean {
    return this.pending.has(key);
  }

  clear(): void {
    this.pending.clear();
  }
}

/**
 * Trailing-edge coalesced scheduler to batch rapid consecutive action triggers
 * (e.g., logging several calls or editing rows) into a single delayed execution.
 */
export function createCoalescedScheduler(
  fn: () => void | Promise<void>,
  delayMs: number = MUTATION_COALESCE_DELAY_MS
): {
  schedule: () => void;
  cancel: () => void;
  flush: () => void;
  isScheduled: () => boolean;
} {
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const flush = () => {
    cancel();
    void fn();
  };

  const schedule = () => {
    cancel();
    timerId = setTimeout(() => {
      timerId = null;
      void fn();
    }, delayMs);
  };

  return {
    schedule,
    cancel,
    flush,
    isScheduled: () => timerId !== null,
  };
}
