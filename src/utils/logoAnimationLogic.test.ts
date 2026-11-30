import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTriggerLogoBurst,
  getRunBDLogoSizeSpec,
  LOGO_BURST_COOLDOWN_MS,
} from './logoAnimationLogic';

test('getRunBDLogoSizeSpec returns matching sizes and wordmark flags for all variants', () => {
  const sidebar = getRunBDLogoSizeSpec('sidebar');
  assert.equal(sidebar.showWordmark, true);
  assert.match(sidebar.iconBoxClass, /w-9 h-9/);

  const login = getRunBDLogoSizeSpec('login');
  assert.equal(login.showWordmark, true);
  assert.match(login.iconBoxClass, /sm:w-10/);

  const mobileHeader = getRunBDLogoSizeSpec('mobile-header');
  assert.equal(mobileHeader.showWordmark, false);
  assert.match(mobileHeader.iconBoxClass, /w-8 h-8/);
});

test('canTriggerLogoBurst enforces cooldown and respects prefersReducedMotion', () => {
  assert.equal(
    canTriggerLogoBurst({
      lastTriggeredAt: 1000,
      now: 1000 + LOGO_BURST_COOLDOWN_MS - 10,
      prefersReducedMotion: false,
    }),
    false
  );

  assert.equal(
    canTriggerLogoBurst({
      lastTriggeredAt: 1000,
      now: 1000 + LOGO_BURST_COOLDOWN_MS,
      prefersReducedMotion: false,
    }),
    true
  );

  assert.equal(
    canTriggerLogoBurst({
      lastTriggeredAt: 0,
      now: 5000,
      prefersReducedMotion: true,
    }),
    false
  );
});
