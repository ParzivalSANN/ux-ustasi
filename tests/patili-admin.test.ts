import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { MockAdminApi } from '@/lib/patili/admin';
import { can, DEMO_USERS, PERMISSIONS, ROLES, type Session } from '@/lib/patili/auth';
import { applyCatalog, currentCatalog, DEFAULT_CATALOG, GRID_COLS, setGridSize, validateCatalog } from '@/lib/patili/config';
import { SAMPLE_PROOF } from '@/lib/patili/donation';
import { CHUNK, findFreeAnchor, rectPlotIds, validatePlacement } from '@/lib/patili/layout';
import { MockDb } from '@/lib/patili/mock-db';
import { screenName } from '@/lib/patili/moderation';
import { MockOrganizationsApi, validateOrganization } from '@/lib/patili/organizations';
import { spent } from '@/lib/patili/rules';
import { MockPlotsApi } from '@/lib/patili/service';

const [ADMIN, MOD, ORG_USER] = DEMO_USERS as [Session, Session, Session];

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

function setup(storage = memoryStorage()) {
  const db = new MockDb(storage);
  const plots = new MockPlotsApi({ seed: 7, storage, db });
  return { storage, db, plots, admin: new MockAdminApi(plots) };
}

afterEach(() => {
  applyCatalog(DEFAULT_CATALOG);
  setGridSize(80, 50);
});

describe('Yetkiler', () => {
  it('gives every role exactly the permissions in the table', () => {
    for (const [action, roles] of Object.entries(PERMISSIONS)) {
      for (const role of ROLES) {
        const s: Session = { userId: 'x', name: 'x', role, organizationId: 'org-patiyuva' };
        assert.equal(can(s, action as keyof typeof PERMISSIONS), roles.includes(role), `${role} ${action}`);
      }
    }
    assert.equal(can(null, 'dashboard.view'), false);
  });

  it('keeps moderators away from money and config, and org staff inside their own organization', () => {
    for (const a of ['garden.revoke', 'refund.complete', 'catalog.edit', 'orgs.edit', 'audit.view'] as const) assert.equal(can(MOD, a), false, a);
    for (const a of ['map.lock', 'garden.hideName', 'moderation.decide'] as const) assert.equal(can(MOD, a), true, a);
    assert.equal(can(ORG_USER, 'donations.advance', { organizationId: 'org-patiyuva' }), true);
    assert.equal(can(ORG_USER, 'donations.advance', { organizationId: 'org-mirmir' }), false);
    assert.equal(can(ORG_USER, 'map.lock'), false);
  });

  it('refuses and audits unauthorized calls', async () => {
    const { admin, plots } = setup();
    const res = await admin.revokeGarden(MOD, plots.adminDonors()[0]!.id, 'deneme');
    assert.equal(!res.ok && res.error.code, 'FORBIDDEN');
    const log = await admin.auditLog(ADMIN);
    assert.ok(log.ok && log.data[0]!.action === 'auth.denied' && log.data[0]!.actor.role === 'moderator');
    assert.equal((await admin.auditLog(MOD)).ok, false);
  });
});

describe('Bağış süreci (panel)', () => {
  it('lets org staff advance only their own donations, requires proof, and audits each step', async () => {
    const { admin, plots } = setup();
    const own = plots.adminDonors().find((d) => d.organizationId === 'org-patiyuva' && d.timeline.length === 1)!;
    const other = plots.adminDonors().find((d) => d.organizationId !== 'org-patiyuva')!;
    assert.equal((await admin.advanceDonation(ORG_USER, { gardenId: other.id })).ok, false);

    const list = await admin.donations(ORG_USER);
    assert.ok(list.ok && list.data.every((r) => r.organizationId === 'org-patiyuva'));

    assert.ok((await admin.advanceDonation(ORG_USER, { gardenId: own.id })).ok); // aktarıldı
    assert.ok((await admin.advanceDonation(ORG_USER, { gardenId: own.id })).ok); // harcandı
    const noProof = await admin.advanceDonation(ORG_USER, { gardenId: own.id });
    assert.equal(noProof.ok, false);
    const badProof = await admin.advanceDonation(ORG_USER, { gardenId: own.id, proof: { kind: 'photo', url: 'javascript:alert(1)', caption: 'x' } });
    assert.equal(badProof.ok, false);
    const done = await admin.advanceDonation(ORG_USER, { gardenId: own.id, proof: SAMPLE_PROOF });
    assert.ok(done.ok && done.data.donor.timeline.length === 4);

    const log = await admin.auditLog(ADMIN);
    assert.ok(log.ok);
    assert.equal(log.data.filter((e) => e.action === 'donation.advance' && e.target === own.id).length, 3);
  });

  it('persists another donor’s timeline for the next session', async () => {
    const { admin, plots, storage } = setup();
    const d = plots.adminDonors().find((x) => x.timeline.length === 1)!;
    await admin.advanceDonation(ADMIN, { gardenId: d.id });
    const again = setup(storage);
    assert.equal(again.plots.adminDonors().find((x) => x.id === d.id)!.timeline.length, 2);
  });
});

describe('Kurumlar ve katalog', () => {
  it('validates, creates, edits and verifies organizations; the public list follows', async () => {
    const { admin, db } = setup();
    const input = { name: 'Deneme Barınağı', city: 'Trabzon', type: 'barinak' as const, description: 'Deneme amaçlı bir barınak kaydı.', logo: { initials: 'DB', color: '#336699' }, needs: ['mama' as const] };
    assert.ok(validateOrganization({ ...input, logo: { initials: 'ABCD', color: 'red' } }).length >= 2);
    assert.equal((await admin.saveOrganization(MOD, input)).ok, false);
    const created = await admin.saveOrganization(ADMIN, input);
    assert.ok(created.ok && !created.data.org.verified);
    const id = created.ok ? created.data.org.id : '';
    assert.ok((await admin.saveOrganization(ADMIN, { ...input, id, needs: ['mama', 'su'] })).ok);
    assert.ok((await admin.setOrganizationVerified(ADMIN, id, true)).ok);
    const pub = await new MockOrganizationsApi(db).list({ city: 'Trabzon' });
    assert.ok(pub.ok && pub.data[0]!.verified && pub.data[0]!.needs.length === 2);
  });

  it('edits prices, impacts and active flags; servers reject inactive packages and components', async () => {
    const { admin, plots } = setup();
    const bad = currentCatalog();
    bad.components.mama!.price = 0;
    assert.ok(validateCatalog(bad).length > 0);
    assert.equal((await admin.updateCatalog(ADMIN, bad)).ok, false);

    const next = currentCatalog();
    next.components.mama!.price = 60;
    next.components.asi!.active = false;
    next.packages.koru!.active = false;
    const res = await admin.updateCatalog(ADMIN, next);
    assert.ok(res.ok);
    assert.equal(spent(['mama']), 60);

    const snap = await plots.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 3, 3, () => 0)!;
    const koru = await plots.reserveGarden({ packageId: 'koru', organizationId: 'org-sokakkedileri', ...spot, name: 'Berk', amount: 1000, items: Array.from({ length: 9 }, () => []) });
    assert.equal(koru.ok, false);
    const asi = await plots.reserveGarden({ packageId: 'bahce', organizationId: 'org-sokakkedileri', ...spot, name: 'Berk', amount: 500, items: [['asi'], [], [], []] });
    assert.equal(!asi.ok && asi.error.message, 'Bu bileşen şu an sunulmuyor.');
    const log = await admin.auditLog(ADMIN);
    assert.ok(log.ok && log.data[0]!.detail.includes('mama fiyat 50→60'));
  });
});

describe('Harita yönetimi ve moderasyon', () => {
  it('locks a free plot so nobody can claim it, and keeps the lock after reload', async () => {
    const { admin, plots, storage } = setup();
    const snap = await plots.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const id = rectPlotIds({ ...spot, w: 2, h: 1 })[0]!;
    assert.equal((await admin.setPlotLocked(ORG_USER, id, true)).ok, false);
    assert.ok((await admin.setPlotLocked(MOD, id, true)).ok);
    const claim = await plots.claimGarden({ packageId: 'fide', organizationId: 'org-sokakkedileri', ...spot, name: 'Berk', amount: 100 });
    assert.equal(!claim.ok && claim.error.message, 'Bu arsa yönetim tarafından kapatıldı.');
    const again = setup(storage);
    const snap2 = await again.plots.getPlots();
    assert.ok(snap2.ok && snap2.data.plots[id]!.locked && !validatePlacement(snap2.data.plots, { ...spot, w: 2, h: 1 }).ok);
    const owned = snap.data.donors[0]!;
    assert.equal((await admin.setPlotLocked(ADMIN, rectPlotIds(owned)[0]!, true)).ok, false);
  });

  it('hides a garden name from others but not from its owner', async () => {
    const { admin, plots } = setup();
    const snap = await plots.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const mine = await plots.claimGarden({ packageId: 'fide', organizationId: 'org-sokakkedileri', ...spot, name: 'Berk', amount: 100 });
    assert.ok(mine.ok);
    const other = snap.data.donors[0]!;
    assert.ok((await admin.setNameHidden(MOD, other.id, true)).ok);
    assert.ok((await admin.setNameHidden(MOD, mine.data.donor.id, true)).ok);
    const after = await plots.getPlots();
    assert.ok(after.ok);
    assert.equal(after.data.donors.find((d) => d.id === other.id)!.name, '');
    assert.equal(after.data.donors.find((d) => d.id === mine.data.donor.id)!.name, 'Berk');
  });

  it('revokes a garden with a refund process and tells its owner', async () => {
    const { admin, plots, storage } = setup();
    const snap = await plots.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const mine = await plots.claimGarden({ packageId: 'fide', organizationId: 'org-sokakkedileri', ...spot, name: 'Berk', amount: 250 });
    assert.ok(mine.ok);
    const id = mine.data.donor.id;
    assert.equal((await admin.revokeGarden(ADMIN, id, '  ')).ok, false);
    const res = await admin.revokeGarden(ADMIN, id, 'Uygunsuz içerik');
    assert.ok(res.ok && res.data.revocation.refund === 'pending');
    const again = setup(storage);
    const summary = await again.plots.getSummary();
    assert.ok(summary.ok && !summary.data.myGardenIds.includes(id) && summary.data.myRevoked[0]!.reason === 'Uygunsuz içerik');
    const s2 = await again.plots.getPlots();
    assert.ok(s2.ok && rectPlotIds({ ...spot, w: 2, h: 1 }).every((p) => s2.data.plots[p]!.ownerId === null));
    assert.ok((await again.admin.completeRefund(ADMIN, id)).ok);
    assert.equal((await again.admin.completeRefund(ADMIN, id)).ok, false);
  });

  it('queues suspicious names and clears them on a moderator decision', async () => {
    const { admin } = setup();
    const q = await admin.moderationQueue(MOD);
    assert.ok(q.ok && q.data.length >= 2);
    const a = q.data[0]!;
    const b = q.data[1]!;
    assert.ok((await admin.moderate(MOD, a.gardenId, 'approve')).ok);
    assert.ok((await admin.moderate(MOD, b.gardenId, 'hide')).ok);
    const q2 = await admin.moderationQueue(MOD);
    assert.ok(q2.ok && !q2.data.some((x) => x.gardenId === a.gardenId || x.gardenId === b.gardenId));
  });

  it('screens names: blocks profanity (also disguised), queues insults, leaves normal names alone', () => {
    for (const ok of ['Ayşe K.', 'Işık Bahçesi', 'Eksik Pati', 'Sikke Ailesi', 'Malatya Dostları']) assert.equal(screenName(ok).level, 'ok', ok);
    for (const bad of ['0r0spu', 'Ş e r e f s i z', 'siiik', 'S.İ.K', 'yarrakkk']) assert.equal(screenName(bad).level, 'blocked', bad);
    assert.equal(screenName('Salak Kedi Sever').level, 'suspicious');
  });

  it('blocks profane names at reservation', async () => {
    const { plots } = setup();
    const snap = await plots.getPlots();
    assert.ok(snap.ok);
    const spot = findFreeAnchor(snap.data.plots, 2, 1, () => 0)!;
    const res = await plots.reserveGarden({ packageId: 'fide', organizationId: 'org-sokakkedileri', ...spot, name: 'orospu', amount: 100, items: [[], []] });
    assert.equal(!res.ok && res.error.message, 'Bu ad kullanılamaz; lütfen başka bir ad yaz.');
  });

  it('builds a dashboard with occupancy and per-organization totals', async () => {
    const { admin, plots } = setup();
    const d = await admin.dashboard(ORG_USER);
    assert.ok(d.ok);
    const donors = plots.adminDonors();
    assert.equal(d.data.totalDonation, donors.reduce((n, x) => n + x.amount, 0));
    assert.equal(d.data.byOrg.reduce((n, x) => n + x.total, 0), d.data.totalDonation);
    assert.ok(d.data.occupancy > 0.25 && d.data.occupancy < 0.5);
    assert.equal(d.data.recent.length, 8);
  });
});

describe('Parçalı yükleme ve büyük harita', () => {
  it('serves the map in chunks that add up to the whole', async () => {
    const { plots } = setup();
    const all = await plots.getPlots();
    const summary = await plots.getSummary();
    assert.ok(all.ok && summary.ok);
    let count = 0;
    const donorIds = new Set<string>();
    for (let cy = 0; cy < Math.ceil(summary.data.rows / CHUNK); cy += 1) {
      for (let cx = 0; cx < Math.ceil(summary.data.cols / CHUNK); cx += 1) {
        const c = await plots.getChunk({ cx, cy });
        assert.ok(c.ok);
        count += c.data.plots.length;
        c.data.donors.forEach((d) => donorIds.add(d.id));
      }
    }
    assert.equal(count, all.data.plots.length);
    assert.equal(donorIds.size, all.data.donors.length);
    assert.equal(summary.data.ownedPlots, all.data.plots.filter((p) => p.ownerId).length);
    assert.equal((await plots.getChunk({ cx: 99, cy: 0 })).ok, false);
    const free = await plots.findFree({ packageId: 'koru' });
    assert.ok(free.ok && free.data.anchor && validatePlacement(all.data.plots, { ...free.data.anchor, w: 3, h: 3 }).ok);
  });

  it('seeds a 20.000-plot map when asked', async () => {
    const big = new MockPlotsApi({ seed: 7, grid: { cols: 200, rows: 100 } });
    const s = await big.getSummary();
    assert.ok(s.ok && s.data.cols * s.data.rows === 20000 && GRID_COLS === 200);
    assert.ok(s.data.ownedPlots / 20000 > 0.25);
  });
});
