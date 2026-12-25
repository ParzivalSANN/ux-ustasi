import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { certificateLines } from '@/lib/patili/certificate';
import { canGoTo, emptyItems, formatCountdown, remainingMs, RESERVATION_MS, stepBlocker, summarize, type CheckoutDraft } from '@/lib/patili/checkout';
import { findFreeAnchor } from '@/lib/patili/layout';
import { MockPaymentProvider, resolveMockSession } from '@/lib/patili/payments';
import { MockPlotsApi, type ReserveInput } from '@/lib/patili/service';

const ORG = 'org-sokakkedileri'; // kedievi, mama, su, asi

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

async function setup() {
  let clock = Date.UTC(2026, 11, 20, 10, 0, 0);
  const storage = memoryStorage();
  const payments = new MockPaymentProvider(storage);
  const api = new MockPlotsApi({ seed: 7, payments, now: () => clock });
  const snap = await api.getPlots();
  assert.ok(snap.ok);
  const spot = findFreeAnchor(snap.data.plots, 2, 2, () => 0)!;
  const input: ReserveInput = { packageId: 'bahce', organizationId: ORG, ...spot, name: 'Berk', amount: 250, items: [['kedievi'], ['su'], [], []] };
  const pay = async (reservationId: string, outcome: 'succeeded' | 'failed' | 'cancelled', amount = 250) => {
    const s = await payments.createCheckout({ reservationId, amount, description: 'test' });
    assert.ok(s.ok);
    resolveMockSession(storage, s.data.id, outcome);
    return s.data.id;
  };
  return { api, payments, input, pay, advance: (ms: number) => (clock += ms), now: () => clock };
}

describe('Bağış akışı adımları', () => {
  const d: CheckoutDraft = { packageId: 'bahce', name: '', amount: 250, organizationId: null, items: emptyItems('bahce') };

  it('blocks each step until its fields are complete', () => {
    assert.equal(stepBlocker('package', d), 'NAME');
    assert.equal(stepBlocker('package', { ...d, name: 'Berk', amount: 100 }), 'AMOUNT');
    assert.equal(stepBlocker('package', { ...d, name: 'Berk' }), null);
    assert.equal(stepBlocker('org', { ...d, name: 'Berk' }), 'ORG');
    assert.equal(stepBlocker('build', { ...d, name: 'Berk', organizationId: ORG, items: [['asi'], [], [], []] }), 'OVER_BUDGET');
    assert.equal(stepBlocker('summary', { ...d, name: 'Berk', organizationId: ORG }), null);
  });

  it('allows going back freely but forward only through completed steps; payment opens only from the flow', () => {
    const ok = { ...d, name: 'Berk', organizationId: ORG };
    assert.equal(canGoTo('package', 'org', d), false);
    assert.equal(canGoTo('package', 'org', ok), true);
    assert.equal(canGoTo('org', 'summary', ok), true);
    assert.equal(canGoTo('summary', 'payment', ok), false);
    assert.equal(canGoTo('summary', 'package', d), true);
    assert.equal(canGoTo('done', 'summary', ok), false);
  });

  it('formats the countdown and summarizes components with their impact', () => {
    assert.equal(formatCountdown(RESERVATION_MS), '10:00');
    assert.equal(formatCountdown(65_400), '01:06');
    assert.equal(formatCountdown(-5), '00:00');
    assert.equal(remainingMs(1000, 4000), 0);
    const s = summarize([['mama', 'su'], ['mama']], 250);
    assert.deepEqual(s.lines.map((l) => [l.component, l.count, l.total]), [['mama', 2, 100], ['su', 1, 20]]);
    assert.equal(s.lines[0]!.impact, '1 kg mama');
    assert.equal(s.left, 130);
  });
});

describe('Rezervasyon ve ödeme (PlotsApi + PaymentProvider)', () => {
  it('holds the area for exactly 10 minutes', async () => {
    const { api, input, advance, now } = await setup();
    const r = await api.reserveGarden(input);
    assert.ok(r.ok);
    assert.equal(r.data.reservation.expiresAt - now(), RESERVATION_MS);
    advance(RESERVATION_MS - 1000);
    const blocked = await api.reserveGarden({ ...input, name: 'Başkası' });
    assert.equal(!blocked.ok && blocked.error.code, 'ALREADY_OWNED');
    advance(1000);
    assert.ok((await api.reserveGarden({ ...input, name: 'Başkası' })).ok);
  });

  it('validates the draft garden when reserving', async () => {
    const { api, input } = await setup();
    const notNeeded = await api.reserveGarden({ ...input, items: [['kulube'], [], [], []] });
    assert.equal(!notNeeded.ok && notNeeded.error.code, 'NOT_NEEDED');
    const over = await api.reserveGarden({ ...input, items: [['asi'], [], [], []] });
    assert.equal(!over.ok && over.error.code, 'OVER_BUDGET');
    const shape = await api.reserveGarden({ ...input, items: [[]] });
    assert.equal(!shape.ok && shape.error.code, 'INVALID');
  });

  it('grants the garden only after the provider confirms the payment', async () => {
    const { api, input, pay } = await setup();
    const r = await api.reserveGarden(input);
    assert.ok(r.ok);
    const id = r.data.reservation.id;

    const failed = await api.completeReservation({ reservationId: id, checkoutId: await pay(id, 'failed') });
    assert.equal(!failed.ok && failed.error.code, 'PAYMENT_NOT_VERIFIED');
    const cancelled = await api.completeReservation({ reservationId: id, checkoutId: await pay(id, 'cancelled') });
    assert.equal(!cancelled.ok && cancelled.error.code, 'PAYMENT_NOT_VERIFIED');
    const wrongAmount = await api.completeReservation({ reservationId: id, checkoutId: await pay(id, 'succeeded', 100) });
    assert.equal(!wrongAmount.ok && wrongAmount.error.code, 'PAYMENT_NOT_VERIFIED');

    const okId = await pay(id, 'succeeded');
    const done = await api.completeReservation({ reservationId: id, checkoutId: okId });
    assert.ok(done.ok);
    const snap = await api.getPlots();
    assert.ok(snap.ok && snap.data.myGardenIds.includes(done.data.donor.id));
    assert.deepEqual(snap.data.plots[input.y * 80 + input.x]!.items, ['kedievi']);
    // Aynı ödeme ikinci kez kullanılamaz
    const again = await api.completeReservation({ reservationId: id, checkoutId: okId });
    assert.equal(again.ok, false);
  });

  it('refunds and reports RESERVATION_EXPIRED when paid after the hold ran out', async () => {
    const { api, payments, input, pay, advance } = await setup();
    const r = await api.reserveGarden(input);
    assert.ok(r.ok);
    const checkoutId = await pay(r.data.reservation.id, 'succeeded');
    advance(RESERVATION_MS);
    const res = await api.completeReservation({ reservationId: r.data.reservation.id, checkoutId });
    assert.equal(!res.ok && res.error.code, 'RESERVATION_EXPIRED');
    const status = await payments.getResult(checkoutId);
    assert.ok(status.ok && status.data.status === 'refunded');
  });

  it('reports ALREADY_OWNED (and refunds) when someone else took the area after expiry', async () => {
    const { api, payments, input, pay } = await setup();
    const r = await api.reserveGarden(input);
    assert.ok(r.ok);
    const checkoutId = await pay(r.data.reservation.id, 'succeeded');
    assert.ok(api.debugExpireReservation(r.data.reservation.id, true));
    const res = await api.completeReservation({ reservationId: r.data.reservation.id, checkoutId });
    assert.equal(!res.ok && res.error.code, 'ALREADY_OWNED');
    assert.ok(!res.ok && res.error.owner?.name === 'Başka bir bağışçı');
    const status = await payments.getResult(checkoutId);
    assert.ok(status.ok && status.data.status === 'refunded');
  });

  it('frees the area when the reservation is released', async () => {
    const { api, input } = await setup();
    const r = await api.reserveGarden(input);
    assert.ok(r.ok);
    assert.ok((await api.releaseReservation({ reservationId: r.data.reservation.id })).ok);
    assert.ok((await api.reserveGarden({ ...input, name: 'Başkası' })).ok);
  });

  it('only resolves a pending mock session once and refunds only successful payments', async () => {
    const storage = memoryStorage();
    const p = new MockPaymentProvider(storage);
    const s = await p.createCheckout({ reservationId: 'r1', amount: 250, description: 'x' });
    assert.ok(s.ok);
    assert.equal((await p.refund(s.data.id)).ok, false);
    assert.ok(resolveMockSession(storage, s.data.id, 'cancelled'));
    assert.equal(resolveMockSession(storage, s.data.id, 'succeeded'), false);
    const r = await p.getResult(s.data.id);
    assert.ok(r.ok && r.data.status === 'cancelled');
  });
});

describe('Sahiplik belgesi', () => {
  it('lists address, code, package, organization, amount, date and components', () => {
    const lines = certificateLines({
      name: 'Berk',
      address: 'Mahalle B-5 · Sıra 3 · Arsa 1–2',
      code: 'B5-3-1',
      packageName: 'Fide',
      orgName: 'Mırmır Kedi Evi',
      amount: 250,
      date: new Date(Date.UTC(2026, 11, 20)),
      components: [],
    });
    assert.deepEqual(
      lines.map((l) => l.value),
      ['Mahalle B-5 · Sıra 3 · Arsa 1–2', '#B5-3-1', 'Fide', 'Mırmır Kedi Evi', '250 ₺', '20 Aralık 2026', 'Henüz bileşen yok'],
    );
  });
});
