import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSubscriptionMonths,
  calculateOrderPrice,
  calculateSubscriptionBill,
  canTransitionOrderStatus,
  countPdfPagesFromBuffer,
  evaluateSubscriptionAccess,
  getQueueAheadCount,
  isPairingCodeExpired,
  parsePageRange,
  selectOptimalPrinter,
  toBnDigits,
  validateBdPhone,
} from './mudronCore';
import type { AgentComputer, PrintOrder, ShopPricing } from './types';

const pricing: ShopPricing = {
  bwA4Single: 3,
  bwA4Duplex: 5,
  colorA4Single: 10,
  colorA4Duplex: 18,
  legalMultiplier: 1.5,
  a3Multiplier: 2,
};

test('toBnDigits converts ASCII digits to Bengali numerals', () => {
  assert.equal(toBnDigits(300), '৩০০');
  assert.equal(toBnDigits('Token #28'), 'Token #২৮');
});

test('parsePageRange parses single, comma, range, and Bengali digits', () => {
  assert.deepEqual(parsePageRange('all', 5).pages, [1, 2, 3, 4, 5]);
  assert.deepEqual(parsePageRange('1-3, 5', 6).pages, [1, 2, 3, 5]);
  assert.deepEqual(parsePageRange('১-২, ৪', 5).pages, [1, 2, 4]);
  assert.equal(parsePageRange('1-9', 5).valid, false);
  assert.equal(parsePageRange('5-2', 5).valid, false);
});

test('calculateOrderPrice computes B&W, color, duplex, legal, and A3 correctly', () => {
  const bw = calculateOrderPrice({
    selectedPagesCount: 10,
    copies: 2,
    colorMode: 'bw',
    paperSize: 'A4',
    printSide: 'single',
    pricing,
  });
  assert.equal(bw.totalSheets, 20);
  assert.equal(bw.totalPrice, 60);

  const duplex = calculateOrderPrice({
    selectedPagesCount: 5,
    copies: 1,
    colorMode: 'bw',
    paperSize: 'A4',
    printSide: 'duplex',
    pricing,
  });
  assert.equal(duplex.totalSheets, 3);
  assert.equal(duplex.totalPrice, 15);

  const colorA3 = calculateOrderPrice({
    selectedPagesCount: 2,
    copies: 3,
    colorMode: 'color',
    paperSize: 'A3',
    printSide: 'single',
    pricing,
  });
  assert.equal(colorA3.unitPrice, 20);
  assert.equal(colorA3.totalPrice, 120);

  const bwA5 = calculateOrderPrice({
    selectedPagesCount: 4,
    copies: 1,
    colorMode: 'bw',
    paperSize: 'A5',
    printSide: 'single',
    pricing,
  });
  assert.equal(bwA5.unitPrice, 2.25);
  assert.equal(bwA5.totalPrice, 9);
});

test('selectOptimalPrinter routes color to color printer and B&W to dedicated B&W printer', () => {
  const computers: AgentComputer[] = [
    {
      id: 'pc-1',
      shopId: 'shop-1',
      hostname: 'COUNTER-PC',
      osVersion: 'Windows 11 64-bit',
      agentVersion: '1.0.0',
      online: true,
      lastHeartbeatAt: new Date().toISOString(),
      pairedAt: new Date().toISOString(),
      printers: [
        {
          id: 'p-bw',
          name: 'Canon iR 2520',
          model: 'Canon imageRUNNER 2520',
          connection: 'LAN',
          supportsColor: false,
          supportsDuplex: true,
          paperSizes: ['A4', 'Legal', 'A3'],
          enabled: true,
          status: 'ready',
          totalPrintedJobs: 100,
        },
        {
          id: 'p-color',
          name: 'Epson L3250',
          model: 'Epson EcoTank L3250',
          connection: 'USB',
          supportsColor: true,
          supportsDuplex: false,
          paperSizes: ['A4'],
          enabled: true,
          status: 'ready',
          totalPrintedJobs: 40,
        },
      ],
    },
  ];

  const colorRoute = selectOptimalPrinter(
    { colorMode: 'color', paperSize: 'A4', printSide: 'single' },
    computers,
    [],
  );
  assert.equal(colorRoute?.printerId, 'p-color');

  const bwRoute = selectOptimalPrinter(
    { colorMode: 'bw', paperSize: 'A4', printSide: 'duplex' },
    computers,
    [],
  );
  assert.equal(bwRoute?.printerId, 'p-bw');

  const unavailableA3Color = selectOptimalPrinter(
    { colorMode: 'color', paperSize: 'A3', printSide: 'single' },
    computers,
    [],
  );
  assert.equal(unavailableA3Color, null);
});

test('calculateSubscriptionBill applies term discounts and 50% referral credit cap', () => {
  const twoDevices1m = calculateSubscriptionBill({
    deviceCount: 2,
    months: 1,
    referralBalance: 0,
    applyReferralCredit: false,
  });
  assert.equal(twoDevices1m.totalPayable, 600);

  const twoDevices6mWithReferral = calculateSubscriptionBill({
    deviceCount: 2,
    months: 6,
    referralBalance: 5000,
    applyReferralCredit: true,
  });
  assert.equal(twoDevices6mWithReferral.subtotal, 3600);
  assert.equal(twoDevices6mWithReferral.termDiscountAmount, 360);
  assert.equal(twoDevices6mWithReferral.referralCreditUsed, 1620); // 50% of 3240
  assert.equal(twoDevices6mWithReferral.totalPayable, 1620);
});

test('pairing expiry, status transitions, queue count, phone validation, PDF count', () => {
  assert.equal(isPairingCodeExpired(new Date(Date.now() - 1000).toISOString()), true);
  assert.equal(isPairingCodeExpired(new Date(Date.now() + 60000).toISOString()), false);

  assert.equal(canTransitionOrderStatus('pending', 'printing'), true);
  assert.equal(canTransitionOrderStatus('completed', 'pending'), false);
  assert.equal(canTransitionOrderStatus('failed', 'printing'), true);

  assert.equal(validateBdPhone('01712345678'), true);
  assert.equal(validateBdPhone('+8801521505130'), true);
  assert.equal(validateBdPhone('12345'), false);

  const fakePdf = '/Type /Pages /Count 3 /Type /Page /Type /Page /Type /Page';
  assert.equal(countPdfPagesFromBuffer(fakePdf), 3);

  const baseOrder = {
    shopId: 's1',
    status: 'pending',
  } as PrintOrder;
  const o1: PrintOrder = { ...baseOrder, id: '1', createdAt: '2026-01-01T10:00:00Z' };
  const o2: PrintOrder = { ...baseOrder, id: '2', createdAt: '2026-01-01T10:05:00Z' };
  assert.equal(getQueueAheadCount(o2, [o1, o2]), 1);
  assert.equal(getQueueAheadCount(o1, [o1, o2]), 0);
});

test('evaluateSubscriptionAccess blocks inactive and expired shops and allows active plans', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const activeRes = evaluateSubscriptionAccess(
    { subscriptionStatus: 'active', subscriptionEndsAt: '2027-01-10T12:00:00Z' },
    now,
  );
  assert.equal(activeRes.active, true);
  assert.equal(activeRes.status, 'active');
  assert.equal(activeRes.daysRemaining, 13);

  const inactiveRes = evaluateSubscriptionAccess(
    { subscriptionStatus: 'inactive', subscriptionEndsAt: '2027-01-10T12:00:00Z' },
    now,
  );
  assert.equal(inactiveRes.active, false);
  assert.equal(inactiveRes.status, 'inactive');
  assert.ok(inactiveRes.reason && inactiveRes.reason.length > 0);

  const expiredByDate = evaluateSubscriptionAccess(
    { subscriptionStatus: 'active', subscriptionEndsAt: '2026-12-20T12:00:00Z' },
    now,
  );
  assert.equal(expiredByDate.active, false);
  assert.equal(expiredByDate.status, 'expired');
});

test('addSubscriptionMonths adds calendar months and clamps month-end dates', () => {
  assert.equal(
    addSubscriptionMonths(Date.parse('2026-12-29T10:00:00.000Z'), 12),
    '2027-12-29T10:00:00.000Z',
  );
  assert.equal(
    addSubscriptionMonths(Date.parse('2027-01-31T08:30:00.000Z'), 1),
    '2027-02-28T08:30:00.000Z',
  );
  assert.equal(
    addSubscriptionMonths(Date.parse('2028-01-31T08:30:00.000Z'), 1),
    '2028-02-29T08:30:00.000Z',
  );
});

