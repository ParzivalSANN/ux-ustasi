/**
 * Yönetim paneli servisi. Her işlem: yetki (auth.ts → can) → doğrulama → değişiklik → denetim kaydı.
 * Yetkisiz deneme de denetim kaydına "auth.denied" olarak düşer.
 * Gerçek API'de oturum, istekteki belirteçten sunucuda çözülür; Mock'ta Session nesnesi doğrudan verilir.
 */
import { can, type AdminAction, type Session } from '@/lib/patili/auth';
import { applyCatalog, currentCatalog, validateCatalog, type CatalogState } from '@/lib/patili/config';
import { currentStep, nextStep, type DonationStep, type Proof, type TimelineEntry } from '@/lib/patili/donation';
import { formatAddress } from '@/lib/patili/layout';
import type { AuditAction, AuditEntry, Revocation } from '@/lib/patili/mock-db';
import { screenName } from '@/lib/patili/moderation';
import { SAMPLE_ORGANIZATIONS, validateOrganization, type Organization, type OrganizationInput } from '@/lib/patili/organizations';
import type { PackageId } from '@/lib/patili/config';
import type { ApiResult, Donor, MockPlotsApi } from '@/lib/patili/service';

export interface DonationRow {
  gardenId: string;
  name: string;
  nameHidden: boolean;
  organizationId: string;
  orgName: string;
  amount: number;
  packageId: PackageId;
  address: string;
  step: DonationStep | null;
  receivedAt: string;
  timeline: TimelineEntry[];
}

export interface Dashboard {
  totalDonation: number;
  donorCount: number;
  ownedPlots: number;
  openPlots: number;
  /** 0..1: sahipli arsa / (tüm arsalar − kilitli) */
  occupancy: number;
  byOrg: { organizationId: string; name: string; total: number; count: number }[];
  recent: DonationRow[];
  moderationPending: number;
  refundsPending: number;
}

export interface DonationFilter {
  organizationId?: string;
  step?: DonationStep;
  q?: string;
}

export interface MapView {
  cols: number;
  rows: number;
  /** Arsa başına bir karakter: . boş, o sahipli, L kilitli */
  cells: string;
  /** Arsa → bahçe kimliği (sahipli arsalar) */
  owners: Record<number, string>;
}

export interface ModerationItem {
  gardenId: string;
  name: string;
  match: string;
  address: string;
}

export interface AdminApi {
  dashboard(s: Session): Promise<ApiResult<Dashboard>>;
  donations(s: Session, filter?: DonationFilter): Promise<ApiResult<DonationRow[]>>;
  /** Süreci bir adım ilerletir (aktarıldı → harcandı → kanıt); kanıt adımı fotoğraf/fatura ister */
  advanceDonation(s: Session, input: { gardenId: string; proof?: Proof }): Promise<ApiResult<{ donor: Donor }>>;
  organizations(s: Session): Promise<ApiResult<Organization[]>>;
  saveOrganization(s: Session, input: OrganizationInput & { id?: string }): Promise<ApiResult<{ org: Organization }>>;
  setOrganizationVerified(s: Session, id: string, verified: boolean): Promise<ApiResult<{ org: Organization }>>;
  catalog(s: Session): Promise<ApiResult<CatalogState>>;
  updateCatalog(s: Session, catalog: CatalogState): Promise<ApiResult<CatalogState>>;
  map(s: Session): Promise<ApiResult<MapView>>;
  garden(s: Session, gardenId: string): Promise<ApiResult<DonationRow>>;
  setPlotLocked(s: Session, plotId: number, locked: boolean): Promise<ApiResult<null>>;
  setNameHidden(s: Session, gardenId: string, hidden: boolean): Promise<ApiResult<null>>;
  revokeGarden(s: Session, gardenId: string, reason: string): Promise<ApiResult<{ revocation: Revocation }>>;
  revocations(s: Session): Promise<ApiResult<Revocation[]>>;
  completeRefund(s: Session, donorId: string): Promise<ApiResult<{ revocation: Revocation }>>;
  moderationQueue(s: Session): Promise<ApiResult<ModerationItem[]>>;
  moderate(s: Session, gardenId: string, decision: 'approve' | 'hide'): Promise<ApiResult<null>>;
  auditLog(s: Session): Promise<ApiResult<AuditEntry[]>>;
  /** Giriş/çıkış da kayda geçer */
  logAuth(s: Session, action: 'auth.signIn' | 'auth.signOut'): Promise<void>;
}

const fail = <T,>(message: string, code: 'INVALID' | 'FORBIDDEN' = 'INVALID'): ApiResult<T> => ({ ok: false, error: { code, message } });
const MAX_PROOF_BYTES = 400 * 1024;

export class MockAdminApi implements AdminApi {
  private seq = 0;
  constructor(
    private readonly plots: MockPlotsApi,
    private readonly now: () => number = Date.now,
  ) {}

  private get db() {
    return this.plots.db;
  }

  private orgList(): Organization[] {
    return this.db.data.orgs ?? SAMPLE_ORGANIZATIONS;
  }

  private log(s: Session, action: AuditAction, target: string, detail: string) {
    const entry: AuditEntry = {
      id: `a${this.now().toString(36)}${(this.seq += 1)}`,
      at: new Date(this.now()).toISOString(),
      actor: { id: s.userId, name: s.name, role: s.role },
      action,
      target,
      detail,
    };
    this.db.data.audit.push(entry);
    this.db.save();
  }

  /** Yetki yoksa kayda geçirip FORBIDDEN döner. */
  private deny(s: Session, action: AdminAction, target: string, scope?: { organizationId?: string }): ApiResult<never> | null {
    if (can(s, action, scope)) return null;
    this.log(s, 'auth.denied', target, `Yetkisiz deneme: ${action}`);
    return fail('Bu işlem için yetkin yok.', 'FORBIDDEN');
  }

  private row(d: Donor): DonationRow {
    const org = this.orgList().find((o) => o.id === d.organizationId);
    return {
      gardenId: d.id,
      name: d.name,
      nameHidden: Boolean(d.nameHidden),
      organizationId: d.organizationId,
      orgName: org?.name ?? d.organizationId,
      amount: d.amount,
      packageId: d.packageId,
      address: formatAddress(d),
      step: currentStep(d.timeline),
      receivedAt: d.timeline[0]?.at ?? '',
      timeline: d.timeline.map((e) => ({ ...e })),
    };
  }

  private visibleDonors(s: Session): Donor[] {
    const all = this.plots.adminDonors();
    return s.role === 'org' ? all.filter((d) => d.organizationId === s.organizationId) : all;
  }

  async dashboard(s: Session): Promise<ApiResult<Dashboard>> {
    const denied = this.deny(s, 'dashboard.view', 'pano');
    if (denied) return denied;
    const donors = this.plots.adminDonors();
    const plots = this.plots.adminPlots();
    const ownedPlots = plots.reduce((n, p) => n + (p.ownerId ? 1 : 0), 0);
    const lockedPlots = plots.reduce((n, p) => n + (p.locked ? 1 : 0), 0);
    const byOrg = new Map<string, { total: number; count: number }>();
    for (const d of donors) {
      const cur = byOrg.get(d.organizationId) ?? { total: 0, count: 0 };
      byOrg.set(d.organizationId, { total: cur.total + d.amount, count: cur.count + 1 });
    }
    const orgs = this.orgList();
    return {
      ok: true,
      data: {
        totalDonation: donors.reduce((n, d) => n + d.amount, 0),
        donorCount: donors.length,
        ownedPlots,
        openPlots: plots.length - lockedPlots,
        occupancy: ownedPlots / Math.max(1, plots.length - lockedPlots),
        byOrg: [...byOrg]
          .map(([organizationId, v]) => ({ organizationId, name: orgs.find((o) => o.id === organizationId)?.name ?? organizationId, ...v }))
          .sort((a, b) => b.total - a.total),
        recent: donors
          .map((d) => this.row(d))
          .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
          .slice(0, 8),
        moderationPending: (await this.queue()).length,
        refundsPending: this.db.data.revoked.filter((r) => r.refund === 'pending').length,
      },
    };
  }

  async donations(s: Session, f: DonationFilter = {}): Promise<ApiResult<DonationRow[]>> {
    const denied = this.deny(s, 'donations.view', 'bağışlar');
    if (denied) return denied;
    const q = f.q?.trim().toLocaleLowerCase('tr');
    const rows = this.visibleDonors(s)
      .map((d) => this.row(d))
      .filter((r) => (!f.organizationId || r.organizationId === f.organizationId) && (!f.step || r.step === f.step))
      .filter((r) => !q || r.name.toLocaleLowerCase('tr').includes(q) || r.address.toLocaleLowerCase('tr').includes(q))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    return { ok: true, data: rows };
  }

  async advanceDonation(s: Session, { gardenId, proof }: { gardenId: string; proof?: Proof }): Promise<ApiResult<{ donor: Donor }>> {
    const d = this.plots.adminDonors().find((x) => x.id === gardenId);
    if (!d) return fail('Bahçe bulunamadı.');
    const denied = this.deny(s, 'donations.advance', gardenId, { organizationId: d.organizationId });
    if (denied) return denied;
    const step = nextStep(d.timeline);
    if (!step) return fail('Bu bağışın süreci tamamlandı.');
    if (step === 'proof') {
      if (!proof) return fail('Kanıt adımı için fotoğraf ya da fatura yükle.');
      if (!['photo', 'invoice'].includes(proof.kind)) return fail('Kanıt türü geçersiz.');
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(proof.url) && !proof.url.startsWith('/patili/')) return fail('Kanıt PNG, JPEG ya da WEBP görsel olmalı.');
      if (proof.url.length * 0.75 > MAX_PROOF_BYTES) return fail('Kanıt görseli en fazla 400 KB olabilir.');
      if (proof.caption.length > 80) return fail('Açıklama en fazla 80 karakter olabilir.');
    }
    const res = await this.plots.advanceDonation({ gardenId, step, at: new Date(this.now()).toISOString(), ...(step === 'proof' ? { proof } : {}) });
    if (res.ok) this.log(s, 'donation.advance', gardenId, `${d.name || '(gizli ad)'} → ${step}${proof ? ` (${proof.kind})` : ''}`);
    return res;
  }

  async organizations(s: Session): Promise<ApiResult<Organization[]>> {
    const denied = this.deny(s, 'dashboard.view', 'kurumlar');
    if (denied) return denied;
    return { ok: true, data: this.orgList().map((o) => ({ ...o, needs: [...o.needs] })) };
  }

  async saveOrganization(s: Session, input: OrganizationInput & { id?: string }): Promise<ApiResult<{ org: Organization }>> {
    const denied = this.deny(s, 'orgs.edit', input.id ?? 'yeni kurum');
    if (denied) return denied;
    const problems = validateOrganization(input);
    if (problems.length) return fail(problems.join(' '));
    const list = [...this.orgList()];
    const clean = { name: input.name.trim(), city: input.city.trim(), type: input.type, description: input.description.trim(), logo: { ...input.logo }, needs: [...new Set(input.needs)] };
    let org: Organization;
    if (input.id) {
      const i = list.findIndex((o) => o.id === input.id);
      if (i < 0) return fail('Kurum bulunamadı.');
      org = { ...list[i]!, ...clean };
      list[i] = org;
      this.db.data.orgs = list;
      this.log(s, 'org.update', org.id, org.name);
    } else {
      org = { id: `org-${this.now().toString(36)}${(this.seq += 1)}`, verified: false, ...clean };
      list.push(org);
      this.db.data.orgs = list;
      this.log(s, 'org.create', org.id, org.name);
    }
    return { ok: true, data: { org: { ...org } } };
  }

  async setOrganizationVerified(s: Session, id: string, verified: boolean): Promise<ApiResult<{ org: Organization }>> {
    const denied = this.deny(s, 'orgs.verify', id);
    if (denied) return denied;
    const list = this.orgList().map((o) => ({ ...o }));
    const org = list.find((o) => o.id === id);
    if (!org) return fail('Kurum bulunamadı.');
    org.verified = verified;
    this.db.data.orgs = list;
    this.log(s, verified ? 'org.verify' : 'org.unverify', id, org.name);
    return { ok: true, data: { org } };
  }

  async catalog(s: Session): Promise<ApiResult<CatalogState>> {
    const denied = this.deny(s, 'dashboard.view', 'katalog');
    if (denied) return denied;
    return { ok: true, data: currentCatalog() };
  }

  async updateCatalog(s: Session, catalog: CatalogState): Promise<ApiResult<CatalogState>> {
    const denied = this.deny(s, 'catalog.edit', 'katalog');
    if (denied) return denied;
    const problems = validateCatalog(catalog);
    if (problems.length) return fail(problems.join(' '));
    const before = currentCatalog();
    applyCatalog(catalog);
    this.db.data.catalog = currentCatalog();
    this.log(s, 'catalog.update', 'katalog', catalogDiff(before, catalog).join('; ') || 'değişiklik yok');
    return { ok: true, data: currentCatalog() };
  }

  async map(s: Session): Promise<ApiResult<MapView>> {
    const denied = this.deny(s, 'dashboard.view', 'harita');
    if (denied) return denied;
    const plots = this.plots.adminPlots();
    const owners: Record<number, string> = {};
    let cells = '';
    for (const p of plots) {
      cells += p.locked ? 'L' : p.ownerId ? 'o' : '.';
      if (p.ownerId) owners[p.id] = p.ownerId;
    }
    const last = plots[plots.length - 1];
    return { ok: true, data: { cols: (last?.x ?? 0) + 1, rows: (last?.y ?? 0) + 1, cells, owners } };
  }

  async garden(s: Session, gardenId: string): Promise<ApiResult<DonationRow>> {
    const denied = this.deny(s, 'dashboard.view', gardenId);
    if (denied) return denied;
    const d = this.plots.adminDonors().find((x) => x.id === gardenId);
    return d ? { ok: true, data: this.row(d) } : fail('Bahçe bulunamadı.');
  }

  async setPlotLocked(s: Session, plotId: number, locked: boolean): Promise<ApiResult<null>> {
    const denied = this.deny(s, 'map.lock', `arsa ${plotId}`);
    if (denied) return denied;
    const res = this.plots.adminSetLocked(plotId, locked);
    if (!res.ok) return res;
    const p = res.data.plot;
    this.log(s, locked ? 'plot.lock' : 'plot.unlock', `arsa ${plotId}`, formatAddress({ x: p.x, y: p.y, w: 1, h: 1 }));
    return { ok: true, data: null };
  }

  async setNameHidden(s: Session, gardenId: string, hidden: boolean): Promise<ApiResult<null>> {
    const denied = this.deny(s, 'garden.hideName', gardenId);
    if (denied) return denied;
    const before = this.plots.adminDonors().find((d) => d.id === gardenId);
    const res = this.plots.adminSetNameHidden(gardenId, hidden);
    if (!res.ok) return res;
    this.log(s, hidden ? 'garden.hideName' : 'garden.showName', gardenId, before?.name ?? '');
    return { ok: true, data: null };
  }

  async revokeGarden(s: Session, gardenId: string, reason: string): Promise<ApiResult<{ revocation: Revocation }>> {
    const denied = this.deny(s, 'garden.revoke', gardenId);
    if (denied) return denied;
    const res = this.plots.adminRevoke(gardenId, reason);
    if (!res.ok) return res;
    const r = res.data.revocation;
    this.log(s, 'garden.revoke', gardenId, `${r.name} · ${r.amount} ₺ iade bekliyor · Neden: ${r.reason}`);
    return res;
  }

  async revocations(s: Session): Promise<ApiResult<Revocation[]>> {
    const denied = this.deny(s, 'dashboard.view', 'iadeler');
    if (denied) return denied;
    return { ok: true, data: this.db.data.revoked.map((r) => ({ ...r })).reverse() };
  }

  async completeRefund(s: Session, donorId: string): Promise<ApiResult<{ revocation: Revocation }>> {
    const denied = this.deny(s, 'refund.complete', donorId);
    if (denied) return denied;
    const res = this.plots.adminCompleteRefund(donorId);
    if (res.ok) this.log(s, 'refund.complete', donorId, `${res.data.revocation.name} · ${res.data.revocation.amount} ₺ iade edildi`);
    return res;
  }

  private async queue(): Promise<ModerationItem[]> {
    const patches = this.db.data.donors;
    return this.plots
      .adminDonors()
      .filter((d) => !d.nameHidden && !patches[d.id]?.nameApproved)
      .flatMap((d) => {
        const screen = screenName(d.name);
        return screen.level === 'ok' ? [] : [{ gardenId: d.id, name: d.name, match: screen.match, address: formatAddress(d) }];
      });
  }

  async moderationQueue(s: Session): Promise<ApiResult<ModerationItem[]>> {
    const denied = this.deny(s, 'dashboard.view', 'moderasyon');
    if (denied) return denied;
    return { ok: true, data: await this.queue() };
  }

  async moderate(s: Session, gardenId: string, decision: 'approve' | 'hide'): Promise<ApiResult<null>> {
    const denied = this.deny(s, 'moderation.decide', gardenId);
    if (denied) return denied;
    const name = this.plots.adminDonors().find((d) => d.id === gardenId)?.name ?? '';
    const res = decision === 'approve' ? this.plots.adminApproveName(gardenId) : this.plots.adminSetNameHidden(gardenId, true);
    if (!res.ok) return res;
    this.log(s, decision === 'approve' ? 'moderation.approve' : 'moderation.hide', gardenId, name);
    return { ok: true, data: null };
  }

  async auditLog(s: Session): Promise<ApiResult<AuditEntry[]>> {
    const denied = this.deny(s, 'audit.view', 'denetim kaydı');
    if (denied) return denied;
    return { ok: true, data: [...this.db.data.audit].reverse() };
  }

  async logAuth(s: Session, action: 'auth.signIn' | 'auth.signOut'): Promise<void> {
    this.log(s, action, s.userId, s.name);
  }
}

/** Denetim kaydı için okunur fark: "Mama kabı fiyat 50→60" */
export function catalogDiff(a: CatalogState, b: CatalogState): string[] {
  const out: string[] = [];
  for (const [id, v] of Object.entries(b.components)) {
    const o = a.components[id];
    if (!o) continue;
    if (o.price !== v.price) out.push(`${id} fiyat ${o.price}→${v.price}`);
    if (o.impact !== v.impact) out.push(`${id} karşılık "${o.impact}"→"${v.impact}"`);
    if (o.active !== v.active) out.push(`${id} ${v.active ? 'aktif' : 'pasif'}`);
  }
  for (const [id, v] of Object.entries(b.packages)) {
    const o = a.packages[id];
    if (!o) continue;
    if (o.minDonation !== v.minDonation) out.push(`${id} en az ${o.minDonation}→${v.minDonation}`);
    if (o.active !== v.active) out.push(`${id} ${v.active ? 'aktif' : 'pasif'}`);
  }
  for (const [id, v] of Object.entries(b.animals)) {
    const o = a.animals[id];
    if (o && o.active !== v.active) out.push(`${id} ${v.active ? 'aktif' : 'pasif'}`);
  }
  return out;
}
