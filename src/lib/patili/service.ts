/**
 * Patili Arsalar veri katmanı.
 *
 * UI yalnızca `PlotsApi` arayüzünü bilir. Şimdilik `MockPlotsApi` (tohumlu sahte veri, tarayıcıda localStorage);
 * ileride `CloudflarePlotsApi` (Workers + D1) aynı arayüzü uygulayacak. Kurallar (yerleşim, sahiplik, bütçe,
 * yuva sınırı) her zaman sunucu tarafında denetlenir; Mock da aynısını yapar ki UI gerçek hata akışına göre yazılsın.
 *
 * CloudflarePlotsApi için not: claimGarden tek bir atomik işlem olmalı. D1'de her arsa için `plots.plot_id` birincil
 * anahtar ve `owner_id`; sahiplenme `UPDATE plots SET owner_id=? WHERE plot_id IN (...) AND owner_id IS NULL`
 * ile yapılır, etkilenen satır sayısı paket boyutundan azsa işlem geri alınır ve ALREADY_OWNED + mevcut sahip döner.
 * Yerleşim kuralı (layout.ts → validatePlacement) sunucuda da aynen çalıştırılır.
 * Bağış akışı: reserveGarden (arsa 10 dk ayrılır; D1'de reservations tablosu, expires_at) → ödeme sağlayıcının
 * barındırılan sayfasında → completeReservation (Worker, ödemeyi sağlayıcıdan doğrular; süre dolduysa iade eder ve
 * arsayı vermez). Böylece "önce ödedi, sonra arsa gitti" durumunda para bizde kalmaz.
 */
import {
  applyCatalog,
  currentCatalog,
  DONATION_AMOUNTS,
  GRID_COLS,
  GRID_ROWS,
  isComponentActive,
  isPackageActive,
  PACKAGE_BY_ID,
  PLOT_COMPONENTS,
  PLOT_PACKAGES,
  setGridSize,
  SLOTS_PER_PLOT,
  type CatalogState,
  type ComponentId,
  type PackageId,
} from '@/lib/patili/config';
import { advanceTimeline, SAMPLE_PROOF, type DonationStep, type Proof, type TimelineEntry } from '@/lib/patili/donation';
import { chunkRect, findFreeAnchor, rectPlotIds, rectsOverlap, validatePlacement, type Rect } from '@/lib/patili/layout';
import { MockDb, type Revocation } from '@/lib/patili/mock-db';
import { screenName } from '@/lib/patili/moderation';
import { SAMPLE_ORGANIZATIONS, type Organization } from '@/lib/patili/organizations';
import { animalsFor, spent } from '@/lib/patili/rules';
import { RESERVATION_MS } from '@/lib/patili/checkout';
import type { PaymentProvider } from '@/lib/patili/payments';

export interface Plot {
  id: number; // y * GRID_COLS + x
  x: number;
  y: number;
  ownerId: string | null;
  items: ComponentId[];
  /** Yönetim tarafından kilitlendi: sahiplenilemez */
  locked?: boolean;
}

/** Bir bağışçının bahçesi: paketin dikdörtgeni (x, y sol üst arsa). */
export interface Donor extends Rect {
  id: string;
  name: string;
  amount: number;
  packageId: PackageId;
  /** Bağışın yönlendirildiği kurum */
  organizationId: string;
  /** Bağış alındı → Kuruma aktarıldı → Harcandı → Kanıt yüklendi */
  timeline: TimelineEntry[];
  /** Moderasyonla gizlenen ad (başkalarına ad boş gelir) */
  nameHidden?: boolean;
}

// ------------------------------------------------------------------ API sözleşmesi

export type PlotsApiErrorCode =
  | 'ALREADY_OWNED' // alanın bir kısmı başka bir bağışçıya ait (çoğunlukla eşzamanlı sahiplenme)
  | 'NOT_OWNER' // kullanıcı bu bahçenin sahibi değil
  | 'OVER_BUDGET' // bileşen kalan bütçeyi aşıyor
  | 'PLOT_FULL' // arsadaki yuvalar dolu
  | 'NOT_NEEDED' // bileşen, bahçenin kurumunun ihtiyaç listesinde yok
  | 'INVALID' // geçersiz girdi (ad, tutar, yerleşim, bilinmeyen bileşen...)
  | 'RESERVATION_EXPIRED' // rezervasyon süresi doldu (arsa hâlâ boş olabilir)
  | 'PAYMENT_NOT_VERIFIED' // ödeme sağlayıcıda başarılı görünmüyor
  | 'FORBIDDEN' // oturumun bu işleme yetkisi yok
  | 'NETWORK'; // sunucuya ulaşılamadı

export interface PlotsApiError {
  code: PlotsApiErrorCode;
  message: string; // kullanıcıya gösterilebilir Türkçe mesaj
  /** ALREADY_OWNED'da alanı tutan bahçe: UI haritayı yenilemeden işaretleyebilsin */
  owner?: Donor;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: PlotsApiError };

export interface PlotsSnapshot {
  plots: Plot[];
  donors: Donor[];
  /** Oturumdaki kullanıcının bahçeleri (gerçek API'de oturumdan, Mock'ta localStorage'tan) */
  myGardenIds: string[];
}

export interface ClaimInput {
  packageId: PackageId;
  organizationId: string;
  x: number;
  y: number;
  name: string;
  amount: number;
}

export interface ReserveInput extends ClaimInput {
  /** Bahçeni kur adımında hazırlanan taslak (satır satır, sol üstten) */
  items: ComponentId[][];
}

/** Ödeme süresince arsayı bağışçıya ayıran kayıt */
export interface Reservation extends Rect {
  id: string;
  packageId: PackageId;
  organizationId: string;
  name: string;
  amount: number;
  items: ComponentId[][];
  /** ms (epoch); sunucu saatine göre */
  expiresAt: number;
}

/** İlk açılış özeti: haritanın tamamını indirmeden sayaçlar ve kullanıcının kendi bahçeleri */
export interface PlotsSummary {
  cols: number;
  rows: number;
  ownedPlots: number;
  donors: number;
  total: number;
  animals: number;
  myGardens: Donor[];
  myGardenIds: string[];
  /** Sahibinden geri alınan kendi bahçelerim (iade süreciyle) */
  myRevoked: Revocation[];
  catalog: CatalogState;
}

export interface PlotsApi {
  /** Tüm harita (küçük haritalar ve testler için); büyük haritada getSummary + getChunk kullanılır */
  getPlots(): Promise<ApiResult<PlotsSnapshot>>;
  getSummary(): Promise<ApiResult<PlotsSummary>>;
  /** CHUNK x CHUNK arsalık parça ve onunla kesişen bahçeler */
  getChunk(input: { cx: number; cy: number }): Promise<ApiResult<{ plots: Plot[]; donors: Donor[] }>>;
  /** Paket için boş bir alan (sunucu tüm haritaya bakar) */
  findFree(input: { packageId: PackageId }): Promise<ApiResult<{ anchor: { x: number; y: number } | null }>>;
  /** Alanı RESERVATION_MINUTES süreyle ayırır; tüm girdiler (paket, kurum, taslak, bütçe) burada doğrulanır. */
  reserveGarden(input: ReserveInput): Promise<ApiResult<{ reservation: Reservation }>>;
  releaseReservation(input: { reservationId: string }): Promise<ApiResult<{ released: boolean }>>;
  /**
   * Ödeme sonrası: ödemeyi sağlayıcıdan doğrular ve bahçeyi verir. Rezervasyonun süresi dolmuşsa ödemeyi iade eder;
   * arsa bu arada alındıysa ALREADY_OWNED, hâlâ boşsa RESERVATION_EXPIRED döner.
   */
  completeReservation(input: { reservationId: string; checkoutId: string }): Promise<ApiResult<{ donor: Donor }>>;
  placeComponent(input: { plotId: number; component: ComponentId }): Promise<ApiResult<{ plot: Plot }>>;
  clearPlot(input: { plotId: number }): Promise<ApiResult<{ plot: Plot }>>;
  increaseDonation(input: { gardenId: string; extra: number }): Promise<ApiResult<{ donor: Donor }>>;
  /** Düzenleyicinin "Kaydet"i: bahçenin tüm arsalarını tek işlemde yazar (satır satır, sol üstten). */
  saveGarden(input: { gardenId: string; items: ComponentId[][] }): Promise<ApiResult<{ plots: Plot[] }>>;
  /**
   * Yönetici işlemi: bağışı süreçte bir sonraki adıma taşır (kanıt adımı fotoğraf/fatura ister).
   * Gerçek API'de yalnızca yetkili kurum/admin çağırabilir (AuthProvider, Aşama 5).
   */
  advanceDonation(input: { gardenId: string; step: DonationStep; at?: string; proof?: Proof }): Promise<ApiResult<{ donor: Donor }>>;
}

const fail = <T,>(code: PlotsApiErrorCode, message: string, owner?: Donor): ApiResult<T> => ({
  ok: false,
  error: { code, message, ...(owner ? { owner } : {}) },
});

// ------------------------------------------------------------------ Saf yardımcılar

export const gardenPlotIds = (d: Rect): number[] => rectPlotIds(d);

export function gardenItems(plots: readonly Plot[], d: Rect): ComponentId[] {
  return gardenPlotIds(d).flatMap((id) => plots[id]?.items ?? []);
}

export function gardenAnimals(plots: readonly Plot[], d: Rect) {
  return animalsFor(gardenItems(plots, d));
}

export const PLACEMENT_MESSAGES = {
  OUT_OF_BOUNDS: 'Paket haritanın dışına taşıyor.',
  CROSSES_ROAD: 'Paket yolu ya da mahalle sınırını geçiyor.',
  OCCUPIED: 'Bu alanın bir kısmı dolu.',
  LOCKED: 'Bu arsa yönetim tarafından kapatıldı.',
} as const;

/** Moderasyon kuyruğunu doldurmak için tohumda birkaç şüpheli ad (rastgelelik tüketmeden). */
const FLAGGED_SAMPLES = ['Salak Kedi Sever', 'Aptal Pati', 'Mal Bahçesi'];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Ayşe', 'Mehmet', 'Zeynep', 'Can', 'Elif', 'Burak', 'Deniz', 'Ece', 'Emre', 'Selin', 'Kerem', 'Defne', 'Mert', 'İrem', 'Ali', 'Naz', 'Ozan', 'Ceren', 'Umut', 'Melis'];
const LAST = 'ABCDEFGHİKLMNOPRSTUYZ';

// Dolu bahçelerde anlamlı içerik: önce bir hayvan kuralını tamamlayan ikili, kalan bütçeyle rastgele ekler
const STARTERS: ComponentId[][] = [
  ['kulube', 'mama'],
  ['kedievi', 'su'],
  ['yemlik', 'agac'],
  ['cicek', 'cicek'],
  ['agac', 'cicek'],
  ['kedievi', 'mama'],
];

// Örnek haritada paket dağılımı (çoğu Fide)
const PACKAGE_WEIGHTS: [PackageId, number][] = [
  ['fide', 0.7],
  ['bahce', 0.15],
  ['ciftlik', 0.1],
  ['koru', 0.05],
];

/** Sabit tohumlu örnek harita (arsaların ~%34'ü dolu, farklı paket boyutlarında). */
export function seedPlots(seed = 42): { plots: Plot[]; donors: Donor[] } {
  const rand = mulberry32(seed);
  const plots: Plot[] = [];
  for (let y = 0; y < GRID_ROWS; y += 1) {
    for (let x = 0; x < GRID_COLS; x += 1) plots.push({ id: y * GRID_COLS + x, x, y, ownerId: null, items: [] });
  }

  const donors: Donor[] = [];
  for (let y = 0; y < GRID_ROWS; y += 1) {
    for (let x = 0; x < GRID_COLS; x += 2) {
      if (rand() > 0.27) continue;
      let roll = rand();
      let pkgId: PackageId = 'fide';
      for (const [id, w] of PACKAGE_WEIGHTS) {
        if ((roll -= w) < 0) {
          pkgId = id;
          break;
        }
      }
      let pkg = PACKAGE_BY_ID[pkgId];
      if (!validatePlacement(plots, { x, y, w: pkg.w, h: pkg.h }).ok) pkg = PACKAGE_BY_ID.fide;
      const rect = { x, y, w: pkg.w, h: pkg.h };
      if (!validatePlacement(plots, rect).ok) continue;

      const amounts = DONATION_AMOUNTS.filter((a) => a >= pkg.minDonation);
      const amount = amounts[Math.floor(rand() * amounts.length)]!;
      const org = SAMPLE_ORGANIZATIONS[Math.floor(rand() * SAMPLE_ORGANIZATIONS.length)]!;
      const generated = `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}.`;
      const donor: Donor = {
        id: `d${y * GRID_COLS + x}`,
        name: donors.length % 97 === 13 ? FLAGGED_SAMPLES[Math.floor(donors.length / 97) % FLAGGED_SAMPLES.length]! : generated,
        amount,
        packageId: pkg.id,
        organizationId: org.id,
        timeline: seedTimeline(rand),
        ...rect,
      };
      donors.push(donor);

      const ids = rectPlotIds(rect);
      const items: ComponentId[] = [];
      // İçerik yalnızca kurumun ihtiyaç listesinden
      const starters = STARTERS.filter((st) => st.every((c) => org.needs.includes(c)));
      for (let k = 0; k < Math.ceil(ids.length / 2) && starters.length > 0; k += 1) {
        const starter = starters[Math.floor(rand() * starters.length)]!;
        for (const c of starter) if (spent([...items, c]) <= amount) items.push(c);
      }
      for (let tries = 0; tries < 3 * ids.length && items.length < SLOTS_PER_PLOT * ids.length; tries += 1) {
        const c = org.needs[Math.floor(rand() * org.needs.length)]!;
        if (spent([...items, c]) <= amount) items.push(c);
      }
      ids.forEach((id) => (plots[id]!.ownerId = donor.id));
      items.forEach((c, i) => plots[ids[i % ids.length]!]!.items.push(c));
    }
  }
  return { plots, donors };
}

/** Örnek süreç: bağış 1–60 gün önce alınmış, rastgele bir adıma kadar ilerlemiş. */
function seedTimeline(rand: () => number): TimelineEntry[] {
  const DAY = 86_400_000;
  let t = Date.UTC(2026, 11, 1) - Math.floor(rand() * 60) * DAY;
  const steps: DonationStep[] = ['received', 'transferred', 'spent', 'proof'];
  const reach = 1 + Math.floor(rand() * 4);
  const timeline: TimelineEntry[] = [];
  for (const step of steps.slice(0, reach)) {
    timeline.push(step === 'proof' ? { step, at: new Date(t).toISOString(), proof: SAMPLE_PROOF } : { step, at: new Date(t).toISOString() });
    t += (1 + Math.floor(rand() * 6)) * DAY;
  }
  return timeline;
}

// ------------------------------------------------------------------ Mock uygulama

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

interface SavedGarden {
  donor: Donor;
  items: ComponentId[][];
}

export interface MockPlotsApiOptions {
  seed?: number;
  /** Kendi bahçelerini saklamak için (tarayıcıda localStorage; testte sahte; null = kalıcılık yok) */
  storage?: KeyValueStorage | null;
  /** 0..1: claimGarden'da "başka biri önce davrandı" çakışmasını taklit eder (UI hatasını denemek için) */
  conflictProbability?: number;
  /** Ağ gecikmesi taklidi (ms) */
  latencyMs?: number;
  /** completeReservation'da ödemeyi doğrulamak için */
  payments?: PaymentProvider;
  /** Saat (testte ileri sarmak için) */
  now?: () => number;
  /** Yönetim değişiklikleri (kilit, gizleme, geri alma, kurumlar, katalog) */
  db?: MockDb;
  /** Harita boyutu (performans ölçümü: 200x100 = 20.000 arsa) */
  grid?: { cols: number; rows: number };
}

const STORAGE_KEY = 'patili-arsalar:gardens:v2';
/** Aşama 1 kaydı: tek bir 2 arsalık bahçe ({ donor: { pair }, items: [a, b] }) */
const LEGACY_KEY = 'patili-arsalar:me';

/** Sunucuyu taklit eder: durum bu nesnede tutulur, UI yalnızca dönen sonuçları kullanır. */
export class MockPlotsApi implements PlotsApi {
  private plots: Plot[];
  private donors = new Map<string, Donor>();
  private mine: string[] = [];
  readonly db: MockDb;
  private readonly storage: KeyValueStorage | null;
  private readonly conflictProbability: number;
  private readonly latencyMs: number;
  private readonly payments: PaymentProvider | null;
  private readonly now: () => number;
  private reservations = new Map<string, Reservation>();
  private usedCheckouts = new Set<string>();
  private reservationSeq = 0;

  constructor(options: MockPlotsApiOptions = {}) {
    if (options.grid) setGridSize(options.grid.cols, options.grid.rows);
    this.db = options.db ?? new MockDb(null);
    if (this.db.data.catalog) applyCatalog(this.db.data.catalog);
    const { plots, donors } = seedPlots(options.seed ?? 42);
    this.plots = plots;
    donors.forEach((d) => this.donors.set(d.id, d));
    this.storage = options.storage ?? null;
    this.conflictProbability = options.conflictProbability ?? 0;
    this.latencyMs = options.latencyMs ?? 0;
    this.payments = options.payments ?? null;
    this.now = options.now ?? Date.now;
    this.restore();
    this.applyDb();
  }

  /** Kurumlar: yönetimden düzenlenmiş liste, yoksa örnekler */
  private get orgs(): Map<string, Organization> {
    return new Map((this.db.data.orgs ?? SAMPLE_ORGANIZATIONS).map((o) => [o.id, o]));
  }

  /** Yönetim kayıtlarını tohumlu haritanın üstüne uygular. */
  private applyDb() {
    const { donors, locked, revoked } = this.db.data;
    for (const [id, patch] of Object.entries(donors)) {
      const d = this.donors.get(id);
      if (!d) continue;
      this.donors.set(id, { ...d, ...(patch.timeline ? { timeline: patch.timeline } : {}), nameHidden: patch.nameHidden ?? false });
    }
    for (const r of revoked) this.removeDonor(r.donorId);
    for (const id of locked) if (this.plots[id]) this.plots[id] = { ...this.plots[id]!, locked: true };
  }

  private removeDonor(id: string) {
    const d = this.donors.get(id);
    if (!d) return;
    rectPlotIds(d).forEach((pid) => (this.plots[pid] = { ...this.plots[pid]!, ownerId: null, items: [] }));
    this.donors.delete(id);
    if (this.mine.includes(id)) {
      this.mine = this.mine.filter((m) => m !== id);
      this.persist();
    }
  }

  /** Başkalarına gizlenen ad boş gelir; sahibi kendi adını görür. */
  private view(d: Donor): Donor {
    return d.nameHidden && !this.mine.includes(d.id) ? { ...d, name: '' } : { ...d };
  }

  private async wait() {
    if (this.latencyMs > 0) await new Promise((r) => setTimeout(r, this.latencyMs));
  }

  private loadSaved(): SavedGarden[] {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as SavedGarden[];
      // Eski tek-bahçe kaydını yeni biçime taşı (2 arsalık Fide)
      const legacy = this.storage?.getItem(LEGACY_KEY);
      if (legacy) {
        const old = JSON.parse(legacy) as { donor: { id: string; name: string; amount: number; pair: number }; items: ComponentId[][] };
        const x = old.donor.pair % GRID_COLS;
        const y = Math.floor(old.donor.pair / GRID_COLS);
        // kurum ve süreç alanları upgrade() içinde doldurulur
        return [{ donor: { id: old.donor.id, name: old.donor.name, amount: old.donor.amount, packageId: 'fide', x, y, w: 2, h: 1 } as Donor, items: old.items }];
      }
    } catch {
      // bozuk kayıt yok sayılır
    }
    return [];
  }

  /** Eski kayıtlarda kurum/süreç yok: içeriğe uyan ilk kurum atanır, süreç "alındı" ile başlar. */
  private upgrade(saved: SavedGarden): SavedGarden {
    const d = saved.donor as Partial<Donor> & Donor;
    if (d.organizationId && d.timeline) return saved;
    const items = saved.items.flat();
    const org = SAMPLE_ORGANIZATIONS.find((o) => items.every((c) => o.needs.includes(c))) ?? SAMPLE_ORGANIZATIONS[0]!;
    return {
      ...saved,
      donor: { ...d, organizationId: d.organizationId ?? org.id, timeline: d.timeline ?? [{ step: 'received', at: new Date().toISOString() }] },
    };
  }

  private restore() {
    for (const raw of this.loadSaved()) {
      const saved = this.upgrade(raw);
      if (this.db.data.revoked.some((r) => r.donorId === saved.donor.id)) continue;
      const ids = rectPlotIds(saved.donor);
      if (!validatePlacement(this.plots, saved.donor).ok) continue; // tohum değiştiyse çakışan kayıt atlanır
      ids.forEach((id, i) => (this.plots[id] = { ...this.plots[id]!, ownerId: saved.donor.id, items: (saved.items[i] ?? []).slice(0, SLOTS_PER_PLOT) }));
      this.donors.set(saved.donor.id, saved.donor);
      this.mine.push(saved.donor.id);
    }
  }

  private persist() {
    if (!this.storage) return;
    const data: SavedGarden[] = this.mine.map((id) => {
      const donor = this.donors.get(id)!;
      return { donor, items: rectPlotIds(donor).map((pid) => this.plots[pid]!.items) };
    });
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // gizli pencere vb.: kalıcılık yok ama uygulama çalışır
    }
  }

  /** Kullanıcının, bu arsayı içeren bahçesi */
  private myGardenOfPlot(plotId: number): Donor | null {
    const ownerId = this.plots[plotId]?.ownerId;
    return ownerId && this.mine.includes(ownerId) ? this.donors.get(ownerId) ?? null : null;
  }

  async getPlots(): Promise<ApiResult<PlotsSnapshot>> {
    await this.wait();
    return {
      ok: true,
      data: {
        plots: this.plots.map((p) => ({ ...p, items: [...p.items] })),
        donors: [...this.donors.values()].map((d) => this.view(d)),
        myGardenIds: [...this.mine],
      },
    };
  }

  async getSummary(): Promise<ApiResult<PlotsSummary>> {
    await this.wait();
    const donors = [...this.donors.values()];
    return {
      ok: true,
      data: {
        cols: GRID_COLS,
        rows: GRID_ROWS,
        ownedPlots: this.plots.reduce((n, p) => n + (p.ownerId ? 1 : 0), 0),
        donors: donors.length,
        total: donors.reduce((n, d) => n + d.amount, 0),
        animals: donors.reduce((n, d) => n + animalsFor(gardenItems(this.plots, d)).length, 0),
        myGardens: this.mine.map((id) => this.view(this.donors.get(id)!)),
        myGardenIds: [...this.mine],
        myRevoked: this.db.data.revoked.filter((r) => r.wasMine).map((r) => ({ ...r })),
        catalog: currentCatalog(),
      },
    };
  }

  async getChunk({ cx, cy }: { cx: number; cy: number }): Promise<ApiResult<{ plots: Plot[]; donors: Donor[] }>> {
    await this.wait();
    const rect = chunkRect(cx, cy);
    if (cx < 0 || cy < 0 || rect.w <= 0 || rect.h <= 0) return fail('INVALID', 'Geçersiz parça.');
    const plots = rectPlotIds(rect).map((id) => ({ ...this.plots[id]!, items: [...this.plots[id]!.items] }));
    const donors = [...this.donors.values()].filter((d) => rectsOverlap(d, rect)).map((d) => this.view(d));
    return { ok: true, data: { plots, donors } };
  }

  async findFree({ packageId }: { packageId: PackageId }): Promise<ApiResult<{ anchor: { x: number; y: number } | null }>> {
    await this.wait();
    const pkg = PACKAGE_BY_ID[packageId];
    if (!pkg || !isPackageActive(packageId)) return fail('INVALID', 'Bu paket şu an sunulmuyor.');
    return { ok: true, data: { anchor: findFreeAnchor(this.plots, pkg.w, pkg.h) } };
  }

  /** Paket, kurum, ad, tutar ve yerleşim doğrulaması; geçerse alanın dikdörtgeni. */
  private checkClaim({ packageId, organizationId, x, y, name, amount }: ClaimInput): ApiResult<{ rect: Rect; name: string }> {
    const pkg = PLOT_PACKAGES.find((p) => p.id === packageId);
    const trimmed = name.trim();
    if (!pkg) return fail('INVALID', 'Bilinmeyen paket.');
    if (!this.orgs.has(organizationId)) return fail('INVALID', 'Bağışın gideceği kurumu seç.');
    if (!trimmed || trimmed.length > 40) return fail('INVALID', 'Ad 1-40 karakter olmalı.');
    if (!isPackageActive(pkg.id)) return fail('INVALID', 'Bu paket şu an sunulmuyor.');
    if (screenName(trimmed).level === 'blocked') return fail('INVALID', 'Bu ad kullanılamaz; lütfen başka bir ad yaz.');
    if (!(DONATION_AMOUNTS as readonly number[]).includes(amount)) return fail('INVALID', 'Geçersiz bağış tutarı.');
    if (amount < pkg.minDonation) return fail('INVALID', `${pkg.name} paketi için en az ${pkg.minDonation} ₺ bağış gerekir.`);
    const rect: Rect = { x, y, w: pkg.w, h: pkg.h };

    // Eşzamanlı sahiplenme taklidi: başka bir bağışçı bu alanı az önce aldı
    if (validatePlacement(this.plots, rect).ok && Math.random() < this.conflictProbability) {
      const other: Donor = { id: `d${y * GRID_COLS + x}_x`, name: 'Başka bir bağışçı', amount: pkg.minDonation, packageId: pkg.id, organizationId, timeline: [{ step: 'received', at: new Date().toISOString() }], ...rect };
      this.donors.set(other.id, other);
      rectPlotIds(rect).forEach((id) => (this.plots[id] = { ...this.plots[id]!, ownerId: other.id }));
    }

    const check = validatePlacement(this.plots, rect);
    if (!check.ok) {
      if (check.problem === 'OCCUPIED') {
        return fail('ALREADY_OWNED', 'Bu alan az önce başka bir bağışçı tarafından sahiplenildi.', this.donors.get(check.ownerId!));
      }
      return fail('INVALID', PLACEMENT_MESSAGES[check.problem]);
    }
    const ids = new Set(rectPlotIds(rect));
    const held = [...this.reservations.values()].some((r) => this.now() < r.expiresAt && rectPlotIds(r).some((id) => ids.has(id)));
    if (held) return fail('ALREADY_OWNED', 'Bu alan şu an başka bir bağış için ayrılmış.');
    return { ok: true, data: { rect, name: trimmed } };
  }

  /** Taslak bahçe doğrulaması (saveGarden ile aynı kurallar) */
  private checkItems(items: ComponentId[][], rect: Rect, organizationId: string, amount: number, existing: readonly ComponentId[] = []): ApiResult<null> {
    if (!Array.isArray(items) || items.length !== rect.w * rect.h) return fail('INVALID', 'Geçersiz bahçe.');
    const known = new Set<string>(PLOT_COMPONENTS.map((c) => c.id));
    if (items.some((plot) => !Array.isArray(plot) || plot.some((c) => !known.has(c)))) return fail('INVALID', 'Bilinmeyen bileşen.');
    const needs = this.orgs.get(organizationId)?.needs ?? [];
    if (items.flat().some((c) => !needs.includes(c))) return fail('NOT_NEEDED', 'Seçtiğin kurum bu bileşenlerin bazılarını talep etmiyor.');
    // Pasif bileşen yeni eklenemez; bahçede zaten olanlar kalabilir
    const count = (list: readonly ComponentId[], c: ComponentId) => list.filter((x) => x === c).length;
    if (items.flat().some((c) => !isComponentActive(c) && count(items.flat(), c) > count(existing, c))) return fail('INVALID', 'Bu bileşen şu an sunulmuyor.');
    if (items.some((plot) => plot.length > SLOTS_PER_PLOT)) return fail('PLOT_FULL', `Bir arsaya en fazla ${SLOTS_PER_PLOT} bileşen konabilir.`);
    if (spent(items.flat()) > amount) return fail('OVER_BUDGET', 'Bahçe bağış tutarını aşıyor.');
    return { ok: true, data: null };
  }

  private grant(input: ClaimInput, rect: Rect, name: string, items: ComponentId[][]): Donor {
    const donor: Donor = { id: `me_${rect.x}_${rect.y}`, name, amount: input.amount, packageId: input.packageId, organizationId: input.organizationId, timeline: [{ step: 'received', at: new Date(this.now()).toISOString() }], ...rect };
    this.donors.set(donor.id, donor);
    rectPlotIds(rect).forEach((id, i) => (this.plots[id] = { ...this.plots[id]!, ownerId: donor.id, items: [...(items[i] ?? [])] }));
    this.mine.push(donor.id);
    this.persist();
    return donor;
  }

  /** Ödemesiz doğrudan sahiplenme: yalnızca testler ve tohum senaryoları için (PlotsApi'de yok). */
  async claimGarden(input: ClaimInput): Promise<ApiResult<{ donor: Donor }>> {
    await this.wait();
    const c = this.checkClaim(input);
    if (!c.ok) return c;
    return { ok: true, data: { donor: { ...this.grant(input, c.data.rect, c.data.name, []) } } };
  }

  async reserveGarden(input: ReserveInput): Promise<ApiResult<{ reservation: Reservation }>> {
    await this.wait();
    const c = this.checkClaim(input);
    if (!c.ok) return c;
    const items = this.checkItems(input.items, c.data.rect, input.organizationId, input.amount);
    if (!items.ok) return items;
    const reservation: Reservation = {
      id: `r${(this.reservationSeq += 1)}_${c.data.rect.x}_${c.data.rect.y}`,
      packageId: input.packageId,
      organizationId: input.organizationId,
      name: c.data.name,
      amount: input.amount,
      items: input.items.map((p) => [...p]),
      expiresAt: this.now() + RESERVATION_MS,
      ...c.data.rect,
    };
    this.reservations.set(reservation.id, reservation);
    return { ok: true, data: { reservation: { ...reservation } } };
  }

  async releaseReservation({ reservationId }: { reservationId: string }): Promise<ApiResult<{ released: boolean }>> {
    await this.wait();
    return { ok: true, data: { released: this.reservations.delete(reservationId) } };
  }

  async completeReservation({ reservationId, checkoutId }: { reservationId: string; checkoutId: string }): Promise<ApiResult<{ donor: Donor }>> {
    await this.wait();
    const r = this.reservations.get(reservationId);
    if (!r) return fail('INVALID', 'Rezervasyon bulunamadı.');
    const pay = this.payments ? await this.payments.getResult(checkoutId) : null;
    const verified = pay?.ok && pay.data.status === 'succeeded' && pay.data.amount === r.amount && pay.data.reservationId === r.id && !this.usedCheckouts.has(checkoutId);
    if (!verified) return fail('PAYMENT_NOT_VERIFIED', 'Ödeme doğrulanamadı; bağışın alınmadı.');
    this.usedCheckouts.add(checkoutId);

    if (this.now() >= r.expiresAt) {
      // Süre dolmuş: ödeme iade edilir, arsa verilmez
      this.reservations.delete(r.id);
      await this.payments!.refund(checkoutId);
      const check = validatePlacement(this.plots, r);
      if (!check.ok && check.problem === 'OCCUPIED') {
        return fail('ALREADY_OWNED', 'Rezervasyon süresi dolduğu için arsa bu arada başka bir bağışçıya geçti. Ödemen iade edildi.', this.donors.get(check.ownerId!));
      }
      return fail('RESERVATION_EXPIRED', 'Rezervasyon süresi doldu; ödemen iade edildi. Arsayı yeniden ayırabilirsin.');
    }
    this.reservations.delete(r.id);
    return { ok: true, data: { donor: { ...this.grant(r, r, r.name, r.items) } } };
  }

  /**
   * Yalnızca geliştirme demosu/test: rezervasyonun süresini bitirir; takenByOther ise alan başka bağışçıya geçer.
   * Gerçek API'de yok (süreyi sunucu saati bitirir, alanı başka kullanıcılar alır).
   */
  debugExpireReservation(reservationId: string, takenByOther: boolean): boolean {
    const r = this.reservations.get(reservationId);
    if (!r) return false;
    this.reservations.set(r.id, { ...r, expiresAt: this.now() - 1 });
    if (takenByOther && validatePlacement(this.plots, r).ok) {
      const other: Donor = { id: `d${r.y * GRID_COLS + r.x}_x`, name: 'Başka bir bağışçı', amount: r.amount, packageId: r.packageId, organizationId: r.organizationId, timeline: [{ step: 'received', at: new Date(this.now()).toISOString() }], x: r.x, y: r.y, w: r.w, h: r.h };
      this.donors.set(other.id, other);
      rectPlotIds(r).forEach((id) => (this.plots[id] = { ...this.plots[id]!, ownerId: other.id }));
    }
    return true;
  }

  async placeComponent({ plotId, component }: { plotId: number; component: ComponentId }): Promise<ApiResult<{ plot: Plot }>> {
    await this.wait();
    const garden = this.myGardenOfPlot(plotId);
    const plot = this.plots[plotId];
    if (!PLOT_COMPONENTS.some((c) => c.id === component)) return fail('INVALID', 'Bilinmeyen bileşen.');
    if (!garden || !plot) return fail('NOT_OWNER', 'Bu arsa senin değil.');
    if (!this.orgs.get(garden.organizationId)?.needs.includes(component)) return fail('NOT_NEEDED', 'Seçtiğin kurum bu bileşeni talep etmiyor.');
    if (!isComponentActive(component)) return fail('INVALID', 'Bu bileşen şu an sunulmuyor.');
    if (plot.items.length >= SLOTS_PER_PLOT) return fail('PLOT_FULL', `Bu arsada ${SLOTS_PER_PLOT} yuvanın hepsi dolu.`);
    if (spent([...gardenItems(this.plots, garden), component]) > garden.amount) {
      return fail('OVER_BUDGET', 'Bu bileşen kalan bütçeni aşıyor.');
    }
    const next = { ...plot, items: [...plot.items, component] };
    this.plots[plotId] = next;
    this.persist();
    return { ok: true, data: { plot: { ...next, items: [...next.items] } } };
  }

  async clearPlot({ plotId }: { plotId: number }): Promise<ApiResult<{ plot: Plot }>> {
    await this.wait();
    const plot = this.plots[plotId];
    if (!this.myGardenOfPlot(plotId) || !plot) return fail('NOT_OWNER', 'Bu arsa senin değil.');
    const next = { ...plot, items: [] };
    this.plots[plotId] = next;
    this.persist();
    return { ok: true, data: { plot: { ...next, items: [] } } };
  }

  async saveGarden({ gardenId, items }: { gardenId: string; items: ComponentId[][] }): Promise<ApiResult<{ plots: Plot[] }>> {
    await this.wait();
    const garden = this.mine.includes(gardenId) ? this.donors.get(gardenId) : undefined;
    if (!garden) return fail('NOT_OWNER', 'Bu bahçe senin değil.');
    const ids = rectPlotIds(garden);
    const check = this.checkItems(items, garden, garden.organizationId, garden.amount, gardenItems(this.plots, garden));
    if (!check.ok) return check;
    ids.forEach((id, i) => (this.plots[id] = { ...this.plots[id]!, items: [...items[i]!] }));
    this.persist();
    return { ok: true, data: { plots: ids.map((id) => ({ ...this.plots[id]!, items: [...this.plots[id]!.items] })) } };
  }

  async advanceDonation({ gardenId, step, at, proof }: { gardenId: string; step: DonationStep; at?: string; proof?: Proof }): Promise<ApiResult<{ donor: Donor }>> {
    await this.wait();
    const donor = this.donors.get(gardenId);
    if (!donor) return fail('INVALID', 'Bahçe bulunamadı.');
    const res = advanceTimeline(donor.timeline, step, at ?? new Date().toISOString(), proof);
    if (!res.ok) {
      const msg = {
        OUT_OF_ORDER: 'Süreç adımları sırayla ilerler.',
        DATE_BEFORE_PREVIOUS: 'Tarih bir önceki adımdan önce olamaz.',
        PROOF_REQUIRED: 'Kanıt adımı için fotoğraf ya da fatura gerekli.',
        ALREADY_DONE: 'Bu adım zaten tamamlandı.',
        BAD_DATE: 'Geçersiz tarih.',
      }[res.problem];
      return fail('INVALID', msg);
    }
    const next = { ...donor, timeline: res.timeline };
    this.donors.set(next.id, next);
    if (this.mine.includes(next.id)) this.persist();
    else {
      this.db.patchDonor(next.id, { timeline: next.timeline });
      this.db.save();
    }
    return { ok: true, data: { donor: { ...next, timeline: [...next.timeline] } } };
  }

  async increaseDonation({ gardenId, extra }: { gardenId: string; extra: number }): Promise<ApiResult<{ donor: Donor }>> {
    await this.wait();
    const donor = this.mine.includes(gardenId) ? this.donors.get(gardenId) : undefined;
    if (!donor) return fail('NOT_OWNER', 'Bu bahçe senin değil.');
    if (!Number.isFinite(extra) || extra <= 0) return fail('INVALID', 'Geçersiz tutar.');
    const next = { ...donor, amount: donor.amount + extra };
    this.donors.set(next.id, next);
    this.persist();
    return { ok: true, data: { donor: { ...next } } };
  }

  // ---------------------------------------------------------------- Yönetim (yalnızca MockAdminApi çağırır)

  adminDonors(): Donor[] {
    return [...this.donors.values()].map((d) => ({ ...d }));
  }

  adminPlots(): readonly Plot[] {
    return this.plots;
  }

  adminIsMine(id: string): boolean {
    return this.mine.includes(id);
  }

  adminSetLocked(plotId: number, locked: boolean): ApiResult<{ plot: Plot }> {
    const p = this.plots[plotId];
    if (!p) return fail('INVALID', 'Arsa bulunamadı.');
    if (locked && p.ownerId) return fail('INVALID', 'Sahibi olan arsa kilitlenemez; önce bahçeyi geri al.');
    this.plots[plotId] = { ...p, locked };
    this.db.data.locked = locked ? [...new Set([...this.db.data.locked, plotId])] : this.db.data.locked.filter((id) => id !== plotId);
    return { ok: true, data: { plot: { ...this.plots[plotId]! } } };
  }

  adminSetNameHidden(id: string, hidden: boolean): ApiResult<{ donor: Donor }> {
    const d = this.donors.get(id);
    if (!d) return fail('INVALID', 'Bahçe bulunamadı.');
    const next = { ...d, nameHidden: hidden };
    this.donors.set(id, next);
    this.db.patchDonor(id, { nameHidden: hidden });
    return { ok: true, data: { donor: { ...next } } };
  }

  adminApproveName(id: string): ApiResult<null> {
    if (!this.donors.has(id)) return fail('INVALID', 'Bahçe bulunamadı.');
    this.db.patchDonor(id, { nameApproved: true, nameHidden: false });
    this.donors.set(id, { ...this.donors.get(id)!, nameHidden: false });
    return { ok: true, data: null };
  }

  adminRevoke(id: string, reason: string): ApiResult<{ revocation: Revocation }> {
    const d = this.donors.get(id);
    if (!d) return fail('INVALID', 'Bahçe bulunamadı.');
    if (!reason.trim()) return fail('INVALID', 'Geri alma nedeni gerekli.');
    const revocation: Revocation = {
      donorId: d.id,
      name: d.name,
      organizationId: d.organizationId,
      amount: d.amount,
      reason: reason.trim(),
      at: new Date(this.now()).toISOString(),
      refund: 'pending',
      wasMine: this.mine.includes(d.id),
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
    };
    this.removeDonor(id);
    this.db.data.revoked.push(revocation);
    return { ok: true, data: { revocation } };
  }

  adminCompleteRefund(donorId: string): ApiResult<{ revocation: Revocation }> {
    const r = this.db.data.revoked.find((x) => x.donorId === donorId);
    if (!r) return fail('INVALID', 'Geri alma kaydı bulunamadı.');
    if (r.refund === 'refunded') return fail('INVALID', 'İade zaten tamamlandı.');
    r.refund = 'refunded';
    r.refundedAt = new Date(this.now()).toISOString();
    return { ok: true, data: { revocation: { ...r } } };
  }
}
