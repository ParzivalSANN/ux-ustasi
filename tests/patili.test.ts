import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

const ORG = 'org-sokakkedileri'; // kedievi, mama, su, asi ister

import { GRID_COLS, GRID_ROWS, MAX_PER_SPECIES, PACKAGE_BY_ID } from '@/lib/patili/config';
import {
  addressCode,
  anchorAround,
  findFreeAnchor,
  formatAddress,
  parseAddressCode,
  rectPlotIds,
  validatePlacement,
} from '@/lib/patili/layout';
import { animalsFor, spent, suggestComponents } from '@/lib/patili/rules';
import { gardenItems, MockPlotsApi, seedPlots, type Plot } from '@/lib/patili/service';

describe('Patili Arsalar kuralları', () => {
  it('matches animal rules with distinct items per group', () => {
    assert.deepEqual(animalsFor(['kulube', 'mama']), ['kopek']);
    assert.deepEqual(animalsFor(['kulube']), []);
    assert.deepEqual(animalsFor(['cicek']), []); // arı: çiçek + (ağaç veya ikinci çiçek)
    assert.deepEqual(animalsFor(['cicek', 'cicek']), ['ari']);
    assert.deepEqual(animalsFor(['kedievi', 'kulube', 'su']).sort(), ['kedi', 'kopek']);
    assert.deepEqual(animalsFor(['yemlik', 'agac', 'cicek']).sort(), ['ari', 'kus']);
  });

  it('lets bigger gardens host several animals of a kind, capped per species', () => {
    assert.deepEqual(animalsFor(['kedievi', 'su', 'kedievi', 'mama']), ['kedi', 'kedi']);
    // 2 kulübe, 1 mama: ikinci köpek için yiyecek yok
    assert.deepEqual(animalsFor(['kulube', 'kulube', 'mama']), ['kopek']);
    const many = Array.from({ length: 6 }, () => ['kedievi', 'su'] as const).flat();
    assert.equal(animalsFor(many).filter((a) => a === 'kedi').length, MAX_PER_SPECIES);
  });

  it('suggests components that complete the intended animal within budget', () => {
    const picks = suggestComponents('kedilere yardım etmek istiyorum', 250);
    assert.deepEqual(picks, ['kedievi', 'su']);
    assert.ok(spent(picks) <= 250);
    assert.deepEqual(animalsFor(picks), ['kedi']);
    assert.ok(spent(suggestComponents('köpeklere yardım', 100)) <= 100);
    assert.deepEqual(suggestComponents('kedi', 250, ['kedievi']), ['su']);
  });

  it('builds a deterministic seeded map (~34% plots owned, several package sizes, valid gardens)', () => {
    const a = seedPlots(42);
    const b = seedPlots(42);
    assert.equal(a.plots.length, GRID_COLS * GRID_ROWS);
    assert.deepEqual(a.donors.slice(0, 5), b.donors.slice(0, 5));
    const ratio = a.plots.filter((p) => p.ownerId !== null).length / a.plots.length;
    assert.ok(ratio > 0.28 && ratio < 0.4, `oran ${ratio}`);
    assert.ok(new Set(a.donors.map((d) => d.packageId)).size >= 3, 'farklı paketler');
    for (const d of a.donors) {
      assert.ok(spent(gardenItems(a.plots, d)) <= d.amount);
      assert.ok(d.amount >= PACKAGE_BY_ID[d.packageId].minDonation);
      for (const id of rectPlotIds(d)) assert.equal(a.plots[id]!.ownerId, d.id);
    }
  });
});

describe('Paket yerleşimi ve adres', () => {
  const empty = (): Plot[] =>
    Array.from({ length: GRID_COLS * GRID_ROWS }, (_, id) => ({ id, x: id % GRID_COLS, y: Math.floor(id / GRID_COLS), ownerId: null, items: [] }));

  it('accepts a package fully inside one neighborhood', () => {
    assert.deepEqual(validatePlacement(empty(), { x: 3, y: 3, w: 3, h: 3 }), { ok: true });
    assert.deepEqual(validatePlacement(empty(), { x: 7, y: 7, w: 3, h: 3 }), { ok: true }); // 7..9 aynı mahalle
  });

  it('rejects crossing a road / neighborhood border, leaving the map, or overlapping', () => {
    assert.equal((validatePlacement(empty(), { x: 9, y: 0, w: 2, h: 1 }) as { problem: string }).problem, 'CROSSES_ROAD');
    assert.equal((validatePlacement(empty(), { x: 0, y: 9, w: 2, h: 2 }) as { problem: string }).problem, 'CROSSES_ROAD');
    assert.equal((validatePlacement(empty(), { x: 79, y: 0, w: 2, h: 1 }) as { problem: string }).problem, 'OUT_OF_BOUNDS');
    assert.equal((validatePlacement(empty(), { x: -1, y: 0, w: 2, h: 1 }) as { problem: string }).problem, 'OUT_OF_BOUNDS');
    const plots = empty();
    plots[1 * GRID_COLS + 4]!.ownerId = 'd1';
    assert.deepEqual(validatePlacement(plots, { x: 3, y: 0, w: 2, h: 2 }), { ok: false, problem: 'OCCUPIED', ownerId: 'd1' });
  });

  it('centers the ghost on the hovered plot and finds free spots', () => {
    assert.deepEqual(anchorAround(5, 5, 3, 3), { x: 4, y: 4 });
    assert.deepEqual(anchorAround(5, 5, 2, 1), { x: 5, y: 5 });
    const at = findFreeAnchor(empty(), 3, 3, () => 0);
    assert.ok(at && validatePlacement(empty(), { ...at, w: 3, h: 3 }).ok);
  });

  it('formats readable addresses and share codes that round-trip', () => {
    // Mahalle C-4 = mahalle satırı 3 (y 20..29), sütunu 4 (x 30..39)
    const fide = { x: 32, y: 26, w: 2, h: 1 };
    assert.equal(formatAddress(fide), 'Mahalle C-4 · Sıra 7 · Arsa 3–4');
    assert.equal(addressCode(fide), 'C4-7-3');
    assert.equal(formatAddress({ x: 30, y: 20, w: 3, h: 3 }), 'Mahalle C-4 · Sıra 1–3 · Arsa 1–3');
    assert.deepEqual(parseAddressCode('#C4-7-3'), { x: 32, y: 26 });
    assert.deepEqual(parseAddressCode('c4-7-3'), { x: 32, y: 26 });
    for (const bad of ['', '#Z9-1-1', '#A0-1-1', '#A1-11-1', '#A1-1-0', 'merhaba', '#F1-1-1']) assert.equal(parseAddressCode(bad), null, bad);
  });
});

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('MockPlotsApi (PlotsApi sözleşmesi)', () => {
  const freeSpot = (plots: Plot[], w: number, h: number) => findFreeAnchor(plots, w, h, () => 0)!;

  it('claims packages, enforces min donation and placement, and reports ALREADY_OWNED with the owner', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const owned = snap.data.donors[0]!;
    const taken = await api.claimGarden({ organizationId: ORG, packageId: 'fide', x: owned.x, y: owned.y, name: 'Berk', amount: 250 });
    assert.equal(!taken.ok && taken.error.code, 'ALREADY_OWNED');
    if (!taken.ok) assert.equal(taken.error.owner?.id, owned.id);

    const spot = freeSpot(snap.data.plots, 3, 3);
    const low = await api.claimGarden({ organizationId: ORG, packageId: 'koru', ...spot, name: 'Berk', amount: 500 });
    assert.equal(!low.ok && low.error.code, 'INVALID');
    const road = await api.claimGarden({ organizationId: ORG, packageId: 'fide', x: 9, y: 0, name: 'Berk', amount: 250 });
    assert.equal(!road.ok && road.error.code, 'INVALID');

    const res = await api.claimGarden({ organizationId: ORG, packageId: 'koru', ...spot, name: 'Berk', amount: 1000 });
    assert.ok(res.ok);
    const after = await api.getPlots();
    assert.ok(after.ok);
    assert.deepEqual(after.data.myGardenIds, [res.ok ? res.data.donor.id : '']);
    assert.equal(rectPlotIds({ ...spot, w: 3, h: 3 }).filter((id) => after.data.plots[id]!.ownerId === (res.ok ? res.data.donor.id : '')).length, 9);
  });

  it('lets one user own several gardens', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const a = freeSpot(snap.data.plots, 2, 1);
    assert.ok((await api.claimGarden({ organizationId: ORG, packageId: 'fide', ...a, name: 'Berk', amount: 100 })).ok);
    const snap2 = await api.getPlots();
    assert.ok(snap2.ok);
    const b = freeSpot(snap2.data.plots, 2, 2);
    assert.ok((await api.claimGarden({ organizationId: ORG, packageId: 'bahce', ...b, name: 'Berk', amount: 250 })).ok);
    const after = await api.getPlots();
    assert.ok(after.ok && after.data.myGardenIds.length === 2);
  });

  it('simulates a concurrent claim (someone else was first)', async () => {
    const api = new MockPlotsApi({ seed: 7, conflictProbability: 1 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const spot = freeSpot(snap.data.plots, 2, 2);
    const res = await api.claimGarden({ organizationId: ORG, packageId: 'bahce', ...spot, name: 'Berk', amount: 250 });
    assert.equal(!res.ok && res.error.code, 'ALREADY_OWNED');
    const after = await api.getPlots();
    assert.ok(after.ok && after.data.plots[spot.y * GRID_COLS + spot.x]!.ownerId !== null && after.data.myGardenIds.length === 0);
  });

  it('enforces ownership, slot limit and budget across all plots of a garden', async () => {
    const api = new MockPlotsApi({ seed: 7 });
    const snap = await api.getPlots();
    assert.ok(snap.ok);
    const notMine = await api.placeComponent({ plotId: rectPlotIds(snap.data.donors[0]!)[0]!, component: 'su' });
    assert.equal(!notMine.ok && notMine.error.code, 'NOT_OWNER');

    const spot = freeSpot(snap.data.plots, 2, 2);
    const claimed = await api.claimGarden({ organizationId: ORG, packageId: 'bahce', ...spot, name: 'Berk', amount: 250 });
    assert.ok(claimed.ok);
    const id = claimed.ok ? claimed.data.donor.id : '';
    const [p0, , p2] = rectPlotIds({ ...spot, w: 2, h: 2 });
    for (let i = 0; i < 4; i += 1) assert.ok((await api.placeComponent({ plotId: p0!, component: 'su' })).ok);
    assert.equal((await api.placeComponent({ plotId: p0!, component: 'su' }).then((r) => !r.ok && r.error.code)), 'PLOT_FULL');
    assert.equal((await api.placeComponent({ plotId: p2!, component: 'asi' }).then((r) => !r.ok && r.error.code)), 'OVER_BUDGET'); // 80 + 300 > 250
    assert.ok((await api.increaseDonation({ gardenId: id, extra: 250 })).ok);
    assert.ok((await api.placeComponent({ plotId: p2!, component: 'asi' })).ok);

    const save = await api.saveGarden({ gardenId: id, items: [['kedievi'], ['su'], [], ['mama']] });
    assert.ok(save.ok);
    const wrong = await api.saveGarden({ gardenId: id, items: [['su'], []] });
    assert.equal(!wrong.ok && wrong.error.code, 'INVALID');
  });

  it('restores my gardens from storage and migrates the old single-pair record', async () => {
    const storage = memoryStorage();
    const first = new MockPlotsApi({ seed: 7, storage });
    const snap = await first.getPlots();
    assert.ok(snap.ok);
    const spot = freeSpot(snap.data.plots, 3, 2);
    const res = await first.claimGarden({ organizationId: ORG, packageId: 'ciftlik', ...spot, name: 'Berk', amount: 500 });
    assert.ok(res.ok);
    await first.placeComponent({ plotId: rectPlotIds({ ...spot, w: 3, h: 2 })[4]!, component: 'kedievi' });

    const again = await new MockPlotsApi({ seed: 7, storage }).getPlots();
    assert.ok(again.ok);
    assert.deepEqual(again.data.myGardenIds, [res.ok ? res.data.donor.id : '']);
    assert.deepEqual(again.data.plots[rectPlotIds({ ...spot, w: 3, h: 2 })[4]!]!.items, ['kedievi']);

    // Aşama 1 kaydı (tek çift) yeni biçime taşınır
    const legacy = memoryStorage();
    const pair = freeSpot(snap.data.plots, 2, 1);
    legacy.setItem('patili-arsalar:me', JSON.stringify({ donor: { id: 'me_old', name: 'Eski', amount: 250, pair: pair.y * GRID_COLS + pair.x }, items: [['su'], ['mama']] }));
    const migrated = await new MockPlotsApi({ seed: 7, storage: legacy }).getPlots();
    assert.ok(migrated.ok);
    assert.deepEqual(migrated.data.myGardenIds, ['me_old']);
    const d = migrated.data.donors.find((x) => x.id === 'me_old')!;
    assert.deepEqual([d.packageId, d.w, d.h], ['fide', 2, 1]);
  });
});

describe('Hayvan kuralı doğrulaması', () => {
  it('accepts the shipped rules', async () => {
    const { ANIMAL_RULES, validateAnimalRules } = await import('@/lib/patili/config');
    assert.deepEqual(validateAnimalRules(ANIMAL_RULES), []);
  });

  it('rejects rules with more than 2 groups, empty groups and unknown components', async () => {
    const { validateAnimalRules } = await import('@/lib/patili/config');
    const problems = validateAnimalRules([
      { id: 'uc', requires: [['kulube'], ['mama'], ['su']] },
      { id: 'bos', requires: [] },
      { id: 'grup', requires: [[]] },
      { id: 'yok', requires: [['roket']] },
      { id: 'uc', requires: [['su']] },
    ]);
    assert.ok(problems.some((p) => p.includes('"uc": 3 grup var, en fazla 2')));
    assert.ok(problems.some((p) => p.includes('"bos": en az 1 grup')));
    assert.ok(problems.some((p) => p.includes('"grup": 1. grup boş')));
    assert.ok(problems.some((p) => p.includes('"roket" bileşeni')));
    assert.ok(problems.some((p) => p.includes('"uc": aynı id iki kez')));
  });
});
