import { useEffect, useRef, useState } from 'react';
import {
  canTriggerLogoBurst,
  getRunBDLogoSizeSpec,
  LOGO_BURST_DURATION_MS,
  RunBDLogoVariant,
} from '../utils/logoAnimationLogic';

interface RunBDLogoProps {
  variant?: RunBDLogoVariant;
  testId?: string;
}

const RUNBD_LOGO_SRC = '/assets/aistudio/WhatsApp_Image_2026-10-29_at_11.52.03_ee88581e.jpeg';

export function RunBDLogo({ variant = 'sidebar', testId = 'runbd-brand-logo' }: RunBDLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [isBursting, setIsBursting] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const lastBurstRef = useRef(0);
  const burstTimerRef = useRef<number | null>(null);

  const spec = getRunBDLogoSizeSpec(variant);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
      }
    };
  }, []);

  const handleTriggerBurst = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const now = Date.now();
    if (
      !canTriggerLogoBurst({
        lastTriggeredAt: lastBurstRef.current,
        now,
        prefersReducedMotion: prefersReduced,
      })
    ) {
      return;
    }

    lastBurstRef.current = now;
    setBurstKey((prev) => prev + 1);
    setIsBursting(true);

    if (burstTimerRef.current !== null) {
      window.clearTimeout(burstTimerRef.current);
    }
    burstTimerRef.current = window.setTimeout(() => {
      setIsBursting(false);
    }, LOGO_BURST_DURATION_MS);
  };

  const animGroupKey = isBursting ? `burst-${burstKey}` : 'loop';

  return (
    <div
      data-testid={testId}
      data-bursting={isBursting ? 'true' : 'false'}
      onMouseEnter={handleTriggerBurst}
      className={`inline-flex items-center select-none shrink-0 ${spec.gapClass}`}
    >
      {/* Animated Icon Badge + Halo + Sparkle Particles */}
      <div key={`badge-${animGroupKey}`} className="relative shrink-0">
        {/* Subtle expanding golden/emerald halo ring */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-0.5 rounded-xl border border-amber-400/55 dark:border-emerald-400/60 ${
            isBursting ? 'runbd-logo-halo-burst' : 'runbd-logo-halo-loop'
          }`}
        />

        {/* Animated 4-point sparkle stars around the icon badge */}
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          className={`pointer-events-none absolute -top-1.5 -right-1.5 w-3 h-3 text-amber-400 dark:text-amber-300 ${
            isBursting ? 'runbd-logo-sparkle-burst' : 'runbd-logo-sparkle-loop'
          }`}
        >
          <path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8Z" />
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          style={{ animationDelay: isBursting ? '90ms' : '110ms' }}
          className={`pointer-events-none absolute -bottom-1 -left-1.5 w-2.5 h-2.5 text-cyan-400 dark:text-sky-300 ${
            isBursting ? 'runbd-logo-sparkle-burst' : 'runbd-logo-sparkle-loop'
          }`}
        >
          <path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8Z" />
        </svg>

        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="currentColor"
          style={{ animationDelay: isBursting ? '140ms' : '180ms' }}
          className={`pointer-events-none absolute -top-1 -left-1 w-2 h-2 text-emerald-400 dark:text-emerald-300 ${
            isBursting ? 'runbd-logo-sparkle-burst' : 'runbd-logo-sparkle-loop'
          }`}
        >
          <path d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8Z" />
        </svg>

        {/* Icon Image Box with Diagonal Energy Light Streak */}
        <div
          className={`relative overflow-hidden border border-slate-200 dark:border-slate-700/80 shadow-xs bg-white dark:bg-slate-900 flex items-center justify-center ${
            spec.iconBoxClass
          } ${isBursting ? 'runbd-logo-icon-burst' : 'runbd-logo-icon-loop'}`}
        >
          {!imgFailed ? (
            <img
              src={RUNBD_LOGO_SRC}
              alt="RunBD Logo"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-xs font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              RB
            </span>
          )}

          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 -left-4 w-5 bg-gradient-to-r from-transparent via-amber-200/85 to-cyan-200/85 ${
              isBursting ? 'runbd-logo-icon-streak-burst' : 'runbd-logo-icon-streak-loop'
            }`}
          />
        </div>
      </div>

      {/* RunBD Wordmark with Synchronized Energy Streak + Accent Illumination */}
      {spec.showWordmark && (
        <span
          key={`word-${animGroupKey}`}
          className={`relative inline-flex items-center overflow-hidden whitespace-nowrap ${spec.wordmarkClass}`}
        >
          <span className="text-slate-900 dark:text-white">RunBD</span>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 bg-gradient-to-r from-amber-500 via-emerald-500 to-sky-500 dark:from-amber-300 dark:via-emerald-300 dark:to-sky-300 bg-clip-text text-transparent ${
              isBursting ? 'runbd-logo-word-glow-burst' : 'runbd-logo-word-glow-loop'
            }`}
          >
            RunBD
          </span>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 -left-5 w-6 bg-gradient-to-r from-transparent via-amber-300/75 to-emerald-300/75 dark:via-amber-200/80 dark:to-sky-300/80 ${
              isBursting ? 'runbd-logo-word-streak-burst' : 'runbd-logo-word-streak-loop'
            }`}
          />
        </span>
      )}
    </div>
  );
}
