import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKGROUND_POLL_INTERVAL_MS,
  BOOTSTRAP_FRESHNESS_MS,
  buildBootstrapCacheKey,
  createCoalescedScheduler,
  FOCUS_REFRESH_COOLDOWN_MS,
  HISTORY_FRESHNESS_MS,
  InFlightDeduplicator,
  isBootstrapFresh,
  isHistoryScopeFresh,
  normalizeHistoryScopeKey,
  shouldPollBackground,
  shouldRefreshOnFocus,
} from './supabaseQueryCache';

test('buildBootstrapCacheKey and normalizeHistoryScopeKey produce deterministic keys', () => {
  assert.equal(buildBootstrapCacheKey('admin', '2026-12-02'), 'admin:2026-12-02');
  assert.equal(normalizeHistoryScopeKey({ kind: 'week' }), 'week');
  assert.equal(normalizeHistoryScopeKey({ kind: 'month' }), 'month');
  assert.equal(normalizeHistoryScopeKey({ kind: 'all' }), 'all');
  assert.equal(normalizeHistoryScopeKey({ kind: 'kawsar_all' }), 'kawsar_all');
  assert.equal(normalizeHistoryScopeKey({ kind: 'date', date: ' 2026-11-28 ' }), 'date:2026-11-28');
  assert.equal(
    normalizeHistoryScopeKey({ kind: 'custom', startDate: '2026-11-25', endDate: '2026-11-20' }),
    'custom:2026-11-20:2026-11-25'
  );
});

test('isBootstrapFresh enforces cache key, dirty flag, and TTL expiration', () => {
  const entry = {
    key: 'admin:2026-12-02',
    fetchedAt: 1_000_000,
    dirty: false,
    data: { ok: true },
  };

  assert.equal(
    isBootstrapFresh(entry, 'admin:2026-12-02', 1_000_000 + BOOTSTRAP_FRESHNESS_MS - 1),
    true
  );
  assert.equal(
    isBootstrapFresh(entry, 'admin:2026-12-02', 1_000_000 + BOOTSTRAP_FRESHNESS_MS),
    false
  );
  assert.equal(isBootstrapFresh(entry, 'agent:2026-12-02', 1_000_500), false);
  assert.equal(isBootstrapFresh(entry, 'admin:2026-12-03', 1_000_500), false);
  assert.equal(
    isBootstrapFresh({ ...entry, dirty: true }, 'admin:2026-12-02', 1_000_500),
    false
  );
  assert.equal(isBootstrapFresh(null, 'admin:2026-12-02', 1_000_500), false);
});

test('shouldRefreshOnFocus and shouldPollBackground respect cooldowns, visibility, and in-flight locks', () => {
  const lastFetched = 500_000;

  // Focus cooldown gating
  assert.equal(shouldRefreshOnFocus(lastFetched, lastFetched + 5_000, FOCUS_REFRESH_COOLDOWN_MS, false), false);
  assert.equal(
    shouldRefreshOnFocus(lastFetched, lastFetched + FOCUS_REFRESH_COOLDOWN_MS, FOCUS_REFRESH_COOLDOWN_MS, false),
    true
  );
  assert.equal(
    shouldRefreshOnFocus(lastFetched, lastFetched + FOCUS_REFRESH_COOLDOWN_MS + 10_000, FOCUS_REFRESH_COOLDOWN_MS, true),
    false
  );

  // Background poll gating
  assert.equal(
    shouldPollBackground(lastFetched, false, lastFetched + BACKGROUND_POLL_INTERVAL_MS + 1_000, BACKGROUND_POLL_INTERVAL_MS, false),
    false
  );
  assert.equal(
    shouldPollBackground(lastFetched, true, lastFetched + BACKGROUND_POLL_INTERVAL_MS - 10, BACKGROUND_POLL_INTERVAL_MS, false),
    false
  );
  assert.equal(
    shouldPollBackground(lastFetched, true, lastFetched + BACKGROUND_POLL_INTERVAL_MS, BACKGROUND_POLL_INTERVAL_MS, true),
    false
  );
  assert.equal(
    shouldPollBackground(lastFetched, true, lastFetched + BACKGROUND_POLL_INTERVAL_MS, BACKGROUND_POLL_INTERVAL_MS, false),
    true
  );
});

test('isHistoryScopeFresh caches per scope and lets all subsume narrower scopes without false month->week subsumption', () => {
  const now = 2_000_000;
  const scopes: Record<string, number> = {
    month: now - 10_000,
    'date:2026-11-29': now - 5_000,
  };

  assert.equal(isHistoryScopeFresh(scopes, { kind: 'month' }, now, HISTORY_FRESHNESS_MS), true);
  assert.equal(isHistoryScopeFresh(scopes, { kind: 'date', date: '2026-11-29' }, now, HISTORY_FRESHNESS_MS), true);
  // Cross-month week must NOT be falsely subsumed by month
  assert.equal(isHistoryScopeFresh(scopes, { kind: 'week' }, now, HISTORY_FRESHNESS_MS), false);

  // Expired scope triggers reload
  assert.equal(
    isHistoryScopeFresh(scopes, { kind: 'month' }, now + HISTORY_FRESHNESS_MS, HISTORY_FRESHNESS_MS),
    false
  );

  // Fresh 'all' subsumes everything
  const allLoaded = { all: now - 1_000 };
  assert.equal(isHistoryScopeFresh(allLoaded, { kind: 'week' }, now, HISTORY_FRESHNESS_MS), true);
  assert.equal(isHistoryScopeFresh(allLoaded, { kind: 'date', date: '2026-11-20' }, now, HISTORY_FRESHNESS_MS), true);
  assert.equal(isHistoryScopeFresh(allLoaded, { kind: 'kawsar_all' }, now, HISTORY_FRESHNESS_MS), true);
});

test('InFlightDeduplicator shares a single execution for concurrent callers and resets after settlement', async () => {
  const dedup = new InFlightDeduplicator();
  let calls = 0;

  const p1 = dedup.run('bootstrap:admin', async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return `result-${calls}`;
  });
  const p2 = dedup.run('bootstrap:admin', async () => {
    calls += 1;
    return `result-${calls}`;
  });

  assert.equal(dedup.has('bootstrap:admin'), true);
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, 'result-1');
  assert.equal(r2, 'result-1');
  assert.equal(calls, 1);
  assert.equal(dedup.has('bootstrap:admin'), false);

  // Subsequent run executes freshly
  const r3 = await dedup.run('bootstrap:admin', async () => {
    calls += 1;
    return `result-${calls}`;
  });
  assert.equal(r3, 'result-2');
  assert.equal(calls, 2);
});

test('createCoalescedScheduler batches rapid consecutive schedules into one trailing execution', async () => {
  let runs = 0;
  const scheduler = createCoalescedScheduler(() => {
    runs += 1;
  }, 25);

  scheduler.schedule();
  scheduler.schedule();
  scheduler.schedule();
  assert.equal(scheduler.isScheduled(), true);
  assert.equal(runs, 0);

  await new Promise((r) => setTimeout(r, 50));
  assert.equal(runs, 1);
  assert.equal(scheduler.isScheduled(), false);

  // Cancel prevents execution
  scheduler.schedule();
  scheduler.cancel();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(runs, 1);
});
