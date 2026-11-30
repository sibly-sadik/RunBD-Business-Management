export type RunBDLogoVariant = 'sidebar' | 'login' | 'mobile-header';

export interface RunBDLogoSizeSpec {
  iconBoxClass: string;
  wordmarkClass: string;
  gapClass: string;
  showWordmark: boolean;
}

export const LOGO_LOOP_DURATION_MS = 6000;
export const LOGO_BURST_DURATION_MS = 1250;
export const LOGO_BURST_COOLDOWN_MS = 900;

export function getRunBDLogoSizeSpec(variant: RunBDLogoVariant): RunBDLogoSizeSpec {
  if (variant === 'login') {
    return {
      iconBoxClass: 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl',
      wordmarkClass: 'text-lg sm:text-xl font-bold tracking-tight',
      gapClass: 'gap-2.5 sm:gap-3',
      showWordmark: true,
    };
  }
  if (variant === 'mobile-header') {
    return {
      iconBoxClass: 'w-8 h-8 rounded-lg',
      wordmarkClass: 'text-sm font-bold tracking-tight',
      gapClass: 'gap-2',
      showWordmark: false,
    };
  }
  return {
    iconBoxClass: 'w-9 h-9 rounded-lg',
    wordmarkClass: 'text-base font-bold tracking-tight',
    gapClass: 'gap-2.5',
    showWordmark: true,
  };
}

export function canTriggerLogoBurst(params: {
  lastTriggeredAt: number;
  now: number;
  prefersReducedMotion: boolean;
  cooldownMs?: number;
}): boolean {
  if (params.prefersReducedMotion) return false;
  const cooldown = params.cooldownMs ?? LOGO_BURST_COOLDOWN_MS;
  return params.now - params.lastTriggeredAt >= cooldown;
}
