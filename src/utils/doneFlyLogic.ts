import { formatBdPhoneDisplay } from './leadLogic';

export interface DoneFlyItem {
  key: string;
  leadId: string;
  customerName: string;
  phone: string;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlyDelta {
  dx: number;
  dy: number;
  targetScale: number;
}

export const DONE_MODAL_HOLD_MS = 840;
export const DONE_FLY_DURATION_MS = 680;
export const DONE_LAND_PULSE_MS = 740;
export const DONE_QUEUE_MAX_SIZE = 3;

export function enqueueDoneFlyItem(
  queue: DoneFlyItem[],
  item: DoneFlyItem,
  maxQueueSize = DONE_QUEUE_MAX_SIZE
): DoneFlyItem[] {
  if (queue.some((existing) => existing.leadId === item.leadId)) {
    return queue;
  }
  const next = [...queue, item];
  if (next.length <= maxQueueSize) {
    return next;
  }
  // Keep index 0 (currently animating) and the latest (maxQueueSize - 1) queued items
  const active = next[0];
  const tail = next.slice(next.length - (maxQueueSize - 1));
  return [active, ...tail];
}

export function pickVisibleTargetRect(
  candidates: Array<RectLike | null | undefined>
): RectLike | null {
  for (const rect of candidates) {
    if (rect && rect.width > 0 && rect.height > 0) {
      return rect;
    }
  }
  return null;
}

export function computeFlyDelta(sourceRect: RectLike, targetRect: RectLike): FlyDelta {
  const sourceCenterX = sourceRect.left + sourceRect.width / 2;
  const sourceCenterY = sourceRect.top + sourceRect.height / 2;
  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;

  const dx = Math.round((targetCenterX - sourceCenterX) * 100) / 100;
  const dy = Math.round((targetCenterY - sourceCenterY) * 100) / 100;

  const rawScale =
    sourceRect.width > 0 ? (targetRect.width * 0.45) / sourceRect.width : 0.24;
  const targetScale = Math.min(0.38, Math.max(0.18, Math.round(rawScale * 100) / 100));

  return { dx, dy, targetScale };
}

export function formatDoneFlyLeadMeta(
  customerName: string,
  phone: string
): { title: string; phoneDisplay: string } {
  const trimmedName = customerName.trim();
  const title = trimmedName.length > 0 ? trimmedName : 'Customer Lead';
  const phoneDisplay = phone.trim() ? formatBdPhoneDisplay(phone) : 'No phone';
  return { title, phoneDisplay };
}
