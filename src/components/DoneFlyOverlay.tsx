import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, PhoneCall } from 'lucide-react';
import {
  computeFlyDelta,
  DONE_FLY_DURATION_MS,
  DONE_MODAL_HOLD_MS,
  DoneFlyItem,
  FlyDelta,
  formatDoneFlyLeadMeta,
  pickVisibleTargetRect,
} from '../utils/doneFlyLogic';

interface DoneFlyOverlayProps {
  item: DoneFlyItem | null;
  queuedCount?: number;
  onLand: () => void;
  onComplete: (key: string) => void;
}

export function DoneFlyOverlay({
  item,
  queuedCount = 0,
  onLand,
  onComplete,
}: DoneFlyOverlayProps) {
  const [phase, setPhase] = useState<'modal' | 'flying'>('modal');
  const [flyActive, setFlyActive] = useState(false);
  const [flyDelta, setFlyDelta] = useState<FlyDelta>({ dx: 0, dy: 0, targetScale: 0.25 });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const onLandRef = useRef(onLand);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onLandRef.current = onLand;
  }, [onLand]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!item) return;

    setPhase('modal');
    setFlyActive(false);
    setFlyDelta({ dx: 0, dy: 0, targetScale: 0.25 });

    let raf1: number | null = null;
    let raf2: number | null = null;
    let flyEndTimer: number | null = null;

    // Snappier hold if another lead is already waiting in the rapid-click queue
    const holdDuration = queuedCount > 0 ? Math.min(DONE_MODAL_HOLD_MS, 540) : DONE_MODAL_HOLD_MS;

    const holdTimer = window.setTimeout(() => {
      const cardRect = cardRef.current?.getBoundingClientRect() ?? {
        left: window.innerWidth / 2 - 170,
        top: window.innerHeight / 2 - 70,
        width: 340,
        height: 140,
      };

      const desktopTabEl = document.querySelector('[data-testid="nav-item-agent-today-calls"]');
      const mobileBtnEl = document.querySelector('[data-testid="mobile-today-calls-btn"]');
      const mobileMenuEl = document.querySelector('[aria-label="Open navigation menu"]');

      const targetRect = pickVisibleTargetRect([
        desktopTabEl?.getBoundingClientRect(),
        mobileBtnEl?.getBoundingClientRect(),
        mobileMenuEl?.getBoundingClientRect(),
      ]);

      const delta = targetRect
        ? computeFlyDelta(cardRect, targetRect)
        : { dx: -220, dy: -180, targetScale: 0.24 };

      setFlyDelta(delta);
      setPhase('flying');

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setFlyActive(true);
        });
      });

      flyEndTimer = window.setTimeout(() => {
        onLandRef.current();
        onCompleteRef.current(item.key);
      }, DONE_FLY_DURATION_MS);
    }, holdDuration);

    return () => {
      window.clearTimeout(holdTimer);
      if (flyEndTimer !== null) window.clearTimeout(flyEndTimer);
      if (raf1 !== null) window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
    };
    // Intentionally keyed only on item.key so queuedCount updates mid-flight do not reset active timers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.key]);

  if (!item) return null;

  const { title, phoneDisplay } = formatDoneFlyLeadMeta(item.customerName, item.phone);

  const flyingStyle =
    phase === 'flying'
      ? {
          transform: flyActive
            ? `translate3d(${flyDelta.dx}px, ${flyDelta.dy}px, 0) scale(${flyDelta.targetScale})`
            : 'translate3d(0px, 0px, 0) scale(1)',
          opacity: flyActive ? 0 : 1,
          transition: `transform ${DONE_FLY_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${DONE_FLY_DURATION_MS}ms cubic-bezier(0.55, 0, 1, 0.45)`,
          willChange: 'transform, opacity',
        }
      : undefined;

  return (
    <div
      data-testid="done-fly-overlay"
      data-phase={phase}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[65] pointer-events-none flex items-center justify-center p-4 overflow-hidden print:hidden"
    >
      {/* Subtle backdrop blur during Step 1 (Modal), fades away as card takes flight */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 bg-slate-950/20 dark:bg-slate-950/40 backdrop-blur-[2px] transition-opacity duration-200 ${
          phase === 'modal' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Centered Lead Card -> Glides to Today calls tab */}
      <div
        ref={cardRef}
        data-testid="done-fly-card"
        style={flyingStyle}
        className={`relative w-full max-w-sm rounded-2xl p-5 bg-white/95 dark:bg-slate-900/95 border border-emerald-500/35 dark:border-emerald-400/30 shadow-2xl ${
          phase === 'modal' ? 'runbd-done-modal-in' : ''
        }`}
      >
        <div className="flex items-start gap-3.5">
          <div className="runbd-done-check-pop w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Moved to Today calls
            </p>
            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate mt-0.5">
              {title}
            </h3>
            <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-1">
              {phoneDisplay}
            </p>

            <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Today calls</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
