import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFlyDelta,
  DoneFlyItem,
  enqueueDoneFlyItem,
  formatDoneFlyLeadMeta,
  pickVisibleTargetRect,
} from './doneFlyLogic';

test('enqueueDoneFlyItem deduplicates rapid clicks on same lead and caps backlog while keeping active item', () => {
  const a: DoneFlyItem = { key: '1', leadId: 'L-1', customerName: 'Car', phone: '01711111111' };
  const b: DoneFlyItem = { key: '2', leadId: 'L-2', customerName: 'Bike', phone: '01722222222' };
  const c: DoneFlyItem = { key: '3', leadId: 'L-3', customerName: 'Truck', phone: '01733333333' };
  const d: DoneFlyItem = { key: '4', leadId: 'L-4', customerName: 'Bus', phone: '01744444444' };

  let q = enqueueDoneFlyItem([], a);
  q = enqueueDoneFlyItem(q, { ...a, key: '1b' }); // duplicate leadId ignored
  assert.equal(q.length, 1);

  q = enqueueDoneFlyItem(q, b);
  q = enqueueDoneFlyItem(q, c);
  assert.deepEqual(
    q.map((x) => x.leadId),
    ['L-1', 'L-2', 'L-3']
  );

  // Adding 4th keeps active L-1 and latest 2 (L-3, L-4)
  q = enqueueDoneFlyItem(q, d, 3);
  assert.deepEqual(
    q.map((x) => x.leadId),
    ['L-1', 'L-3', 'L-4']
  );
});

test('pickVisibleTargetRect skips zero-sized hidden sidebar rects and returns visible target', () => {
  const hiddenSidebar = { left: 0, top: 0, width: 0, height: 0 };
  const mobileButton = { left: 20, top: 110, width: 140, height: 36 };

  assert.deepEqual(pickVisibleTargetRect([null, hiddenSidebar, mobileButton]), mobileButton);
  assert.equal(pickVisibleTargetRect([null, hiddenSidebar]), null);
});

test('computeFlyDelta calculates accurate center-to-center translation and bounded targetScale', () => {
  const modalCard = { left: 540, top: 380, width: 360, height: 140 }; // center: (720, 450)
  const sidebarTab = { left: 12, top: 128, width: 232, height: 40 }; // center: (128, 148)

  const delta = computeFlyDelta(modalCard, sidebarTab);
  assert.equal(delta.dx, -592);
  assert.equal(delta.dy, -302);
  assert.ok(delta.targetScale >= 0.18 && delta.targetScale <= 0.38);
});

test('formatDoneFlyLeadMeta formats title fallback and BD phone cleanly', () => {
  const formatted = formatDoneFlyLeadMeta('  Car Accessory  ', '01712345678');
  assert.equal(formatted.title, 'Car Accessory');
  assert.match(formatted.phoneDisplay, /\+880\s*1712-345678/);

  const fallback = formatDoneFlyLeadMeta('   ', '');
  assert.equal(fallback.title, 'Customer Lead');
  assert.equal(fallback.phoneDisplay, 'No phone');
});
