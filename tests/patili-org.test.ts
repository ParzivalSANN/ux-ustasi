import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { advanceTimeline, currentStep, nextStep, SAMPLE_PROOF, type TimelineEntry } from '@/lib/patili/donation';
import { findFreeAnchor, rectPlotIds } from '@/lib/patili/layout';
import { filterOrganizations, MockOrganizationsApi, SAMPLE_ORGANIZATIONS } from '@/lib/patili/organizations';
import { ruleHints, suggestComponents } from '@/lib/patili/rules';
import { gardenItems, MockPlotsApi } from '@/lib/patili/service';

const T = (d: number) => new Date(Date.UTC(2026, 10, d)).toISOString();

describe('Bağış süreci durum geçişleri', () => {
  it('advances strictly in order, with non-decreasing dates and proof on the last step', () => {
    let tl: TimelineEntry[] = [];
    assert.equal(nextStep(tl), 'received');
    const skip = advanceTimeline(tl, 'spent', T(1));
    assert.equal(!skip.ok && skip.problem, 'OUT_OF_ORDER');

    const r1 = advanceTimeline(tl, 'received', T(2));
    assert.ok(r1.ok);
    tl = r1.ok ? r1.timeline : tl;
    const back = advanceTimeline(tl, 'transferred', T(1));
    assert.equal(!back.ok && back.problem, 'DATE_BEFORE_PREVIOUS');
    const bad = advanceTimeline(tl, 'transferred', 'dün');
    assert.equal(!bad.ok && bad.problem, 'BAD_DATE');
    const again = advanceTimeline(tl, 'received', T(3));
    assert.equal(!again.ok && again.problem, 'ALREADY_DONE');

    for (const step of ['transferred', 'spent'] as const) {
      const r = advanceTimeline(tl, step, T(5));
      assert.ok(r.ok);
      tl = r.ok ? r.timeline : tl;
    }
    const noProof = advanceTimeline(tl, 'proof', T(6));
    assert.equal(!noProof.ok && noProof.problem, 'PROOF_REQUIRED');
    const done = advanceTimeline(tl, 'proof', T(6), SAMPLE_PROOF);
    assert.ok(done.ok);
    tl = done.ok ? done.timeline : tl;
    assert.equal(currentStep(tl), 'proof');
    assert.equal(nextStep(tl), null);
    assert.equal(advanceTimeline(tl, 'proof', T(7), SAMPLE_PROOF).ok, false);
  });
});

describe('Kurumlar', () => {
  it('filters by city and type, verified first', async () => {
    const ist = filterOrganizations(SAMPLE_ORGANIZATIONS, { city: 'İstanbul' });
    assert.ok(ist.length >= 2 && ist.every((o) => o.city === 'İstanbul'));
    const samsunVet = filterOrganizations(SAMPLE_ORGANIZATIONS, { city: 'Samsun', type: 'veteriner' });
    assert.deepEqual(samsunVet.map((o) => o.id), ['org-karadenizvet']);
    const all = filterOrganizations(SAMPLE_ORGANIZATIONS, {});
    const firstUnverified = all.findIndex((o) => !o.verified);
    assert.ok(all.slice(firstUnverified).every((o) => !o.verified));
    const res = await new MockOrganizationsApi().list({ type: 'kediEvi' });
    assert.ok(res.ok && res.data.length === 2 && res.data.every((o) => o.type === 'kediEvi'));
  });

  it('suggests only components the organization needs', () => {
    const picks = suggestComponents('köpek', 500, [], ['kedievi', 'mama', 'su']);
    assert.ok(picks.every((c) => ['kedievi', 'mama', 'su'].includes(c)));
    assert.ok(!picks.includes('kulube'));
  });

  it('does not hint at animals the organization cannot support', () => {
    const kanatlar = SAMPLE_ORGANIZATIONS.find((o) => o.id === 'org-kanatlar')!.needs;
    assert.ok(ruleHints(['su']).hints.length > 0); // kurumsuz: köpek/kedi ipucu
    assert.deepEqual(ruleHints(['su'], kanatlar).hints, []);
    assert.deepEqual(ruleHints(['yemlik'], kanatlar).hints, ['Kuş gelmesi için bir ağaç daha ekle.']);
  });
});

describe('PlotsApi: kurum ve süreç', () => {
  it('seeds gardens with items only from their organization needs and an ordered timeline', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const byId = new Map(SAMPLE_ORGANIZATIONS.map((o) => [o.id, o]));
    for (const d of snap.data.donors) {
      const org = byId.get(d.organizationId);
      assert.ok(org, d.id);
      assert.ok(gardenItems(snap.data.plots, d).every((c) => org.needs.includes(c)));
      assert.ok(d.timeline.length >= 1 && d.timeline[0]!.step === 'received');
      for (let i = 1; i < d.timeline.length; i += 1) assert.ok(d.timeline[i]!.at >= d.timeline[i - 1]!.at);
    }
  });

  it('requires an organization, rejects components it does not need, and advances the donation', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const noOrg = await api.claimGarden({ organizationId: 'yok', packageId: 'fide', ...spot, name: 'Berk', amount: 250 });
    assert.equal(!noOrg.ok && noOrg.error.code, 'INVALID');

    const res = await api.claimGarden({ organizationId: 'org-kanatlar', packageId: 'fide', ...spot, name: 'Berk', amount: 250 });
    assert.ok(res.ok);
    const id = res.ok ? res.data.donor.id : '';
    assert.deepEqual(res.ok && res.data.donor.timeline.map((e) => e.step), ['received']);
    const [p0] = rectPlotIds({ ...spot, w: 2, h: 1 });
    const kulube = await api.placeComponent({ plotId: p0!, component: 'kulube' });
    assert.equal(!kulube.ok && kulube.error.code, 'NOT_NEEDED');
    assert.ok((await api.placeComponent({ plotId: p0!, component: 'yemlik' })).ok);
    const save = await api.saveGarden({ gardenId: id, items: [['mama'], []] });
    assert.equal(!save.ok && save.error.code, 'NOT_NEEDED');

    const early = await api.advanceDonation({ gardenId: id, step: 'proof', proof: SAMPLE_PROOF });
    assert.equal(!early.ok && early.error.code, 'INVALID');
    assert.ok((await api.advanceDonation({ gardenId: id, step: 'transferred' })).ok);
    assert.ok((await api.advanceDonation({ gardenId: id, step: 'spent' })).ok);
    const fin = await api.advanceDonation({ gardenId: id, step: 'proof', proof: SAMPLE_PROOF });
    assert.ok(fin.ok && fin.data.donor.timeline.at(-1)?.proof?.url === SAMPLE_PROOF.url);
  });

  it('upgrades a saved garden without an organization', async () => {
    const m = new Map<string, string>();
    const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const snap = await new MockPlotsApi({ seed: 7 }).getPlots();
    assert.ok(snap.ok);
    const pair = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    storage.setItem('patili-arsalar:me', JSON.stringify({ donor: { id: 'me_old', name: 'Eski', amount: 250, pair: pair.y * 80 + pair.x }, items: [['kedievi'], ['mama']] }));
    const migrated = await new MockPlotsApi({ seed: 7, storage }).getPlots();
    assert.ok(migrated.ok);
    const d = migrated.data.donors.find((x) => x.id === 'me_old')!;
    const org = SAMPLE_ORGANIZATIONS.find((o) => o.id === d.organizationId)!;
    assert.ok(org.needs.includes('kedievi') && org.needs.includes('mama'));
    assert.equal(d.timeline[0]?.step, 'received');
  });
});
