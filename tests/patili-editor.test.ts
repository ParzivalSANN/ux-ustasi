import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const ORG = 'org-sokakkedileri'; // kedievi, mama, su, asi ister

import { COMPONENT_CATEGORIES, PLOT_COMPONENTS } from '@/lib/patili/config';
import {
  addToDraft,
  canAfford,
  freePlot,
  historyInit,
  historyPush,
  historyRedo,
  historyUndo,
  removeFromDraft,
  type Draft,
} from '@/lib/patili/garden-draft';
import { attractsText, ruleHints } from '@/lib/patili/rules';
import { findFreeAnchor } from '@/lib/patili/layout';
import { MockPlotsApi } from '@/lib/patili/service';

describe('Bahçeni kur: kart metinleri ve ipuçları', () => {
  it('every component has a known category', () => {
    const ids = COMPONENT_CATEGORIES.map((c) => c.id) as string[];
    for (const c of PLOT_COMPONENTS) assert.ok(ids.includes(c.category), c.id);
  });

  it('describes which animal a component attracts and with what', () => {
    assert.deepEqual(attractsText('kedievi'), ['Mama kabı veya Su kabı ile birlikte kedi getirir']);
    assert.deepEqual(attractsText('mama'), [
      'Köpek kulübesi ile birlikte köpek getirir',
      'Kedi evi ile birlikte kedi getirir',
    ]);
    assert.deepEqual(attractsText('asi'), []);
  });

  it('gives a live hint only for started rules and celebrates completed ones', () => {
    assert.deepEqual(ruleHints([]), { complete: [], hints: [] });
    assert.deepEqual(ruleHints(['kedievi']).hints, ['Kedi gelmesi için bir mama kabı ya da su kabı daha ekle.']);
    assert.deepEqual(ruleHints(['cicek']).hints, ['Arı gelmesi için bir ağaç ya da çiçek tarhı daha ekle.']);
    const done = ruleHints(['kedievi', 'su']);
    assert.deepEqual(done.complete, ['kedi']);
    assert.equal(done.hints.length, 0);
  });
});

describe('Bahçeni kur: taslak ve geçmiş', () => {
  const empty: Draft = [[], []];

  it('adds within slot and budget limits', () => {
    let d = empty;
    for (let i = 0; i < 4; i += 1) {
      const r = addToDraft(d, 0, 'su', 1000);
      assert.ok(r.ok);
      if (r.ok) d = r.draft;
    }
    assert.deepEqual(addToDraft(d, 0, 'su', 1000), { ok: false, reason: 'PLOT_FULL' });
    assert.equal(freePlot(d, 0), 1);
    assert.deepEqual(addToDraft(d, 1, 'kulube', 100), { ok: false, reason: 'OVER_BUDGET' }); // 80 + 250 > 100
    assert.equal(canAfford(d, 'mama', 100), false);
    assert.equal(canAfford(d, 'su', 100), true);
    assert.deepEqual(removeFromDraft(d, 0, 0)[0]!.length, 3);
    assert.equal(empty[0]!.length, 0, 'taslak değişmez kalmalı');
  });

  it('undoes and redoes, and a new edit clears redo', () => {
    let h = historyInit<Draft>(empty);
    h = historyPush(h, [['su'], []]);
    h = historyPush(h, [['su', 'mama'], []]);
    h = historyUndo(h);
    assert.deepEqual(h.present, [['su'], []]);
    h = historyRedo(h);
    assert.deepEqual(h.present, [['su', 'mama'], []]);
    h = historyUndo(historyUndo(h));
    assert.deepEqual(h.present, empty);
    assert.equal(historyUndo(h), h, 'başta geri al etkisiz');
    h = historyPush(h, [[], ['agac']]);
    assert.equal(h.future.length, 0);
  });
});

describe('PlotsApi.saveGarden', () => {
  it('saves the whole garden and validates on the server side', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const pair = spot.y * 80 + spot.x;

    const before = await api.saveGarden({ gardenId: 'yok', items: [['su'], []] });
    assert.equal(!before.ok && before.error.code, 'NOT_OWNER');

    const claimed = await api.claimGarden({ organizationId: ORG, packageId: 'fide', ...spot, name: 'Berk', amount: 250 });
    assert.ok(claimed.ok);
    const gardenId = claimed.ok ? claimed.data.donor.id : '';
    const ok = await api.saveGarden({ gardenId, items: [['kedievi'], ['su', 'mama']] });
    assert.ok(ok.ok);
    const after = await api.getPlots();
    assert.ok(after.ok);
    assert.deepEqual(after.data.plots[pair]!.items, ['kedievi']);
    assert.deepEqual(after.data.plots[pair + 1]!.items, ['su', 'mama']);

    const over = await api.saveGarden({ gardenId, items: [['asi'], ['kedievi']] }); // 450 > 250
    assert.equal(!over.ok && over.error.code, 'OVER_BUDGET');
    const full = await api.saveGarden({ gardenId, items: [['su', 'su', 'su', 'su', 'su'], []] });
    assert.equal(!full.ok && full.error.code, 'PLOT_FULL');
    const bad = await api.saveGarden({ gardenId, items: [['roket' as never], []] });
    assert.equal(!bad.ok && bad.error.code, 'INVALID');
  });
});
