'use client';

import { create } from 'zustand';

import { applyCatalog, GRID_COLS, GRID_ROWS, isPackageActive, PACKAGE_BY_ID, PLOT_PACKAGES, setGridSize, type ComponentId, type PackageId } from '@/lib/patili/config';
import { MockDb } from '@/lib/patili/mock-db';
import { canGoTo, CHECKOUT_STEPS, emptyItems, isExpired, stepBlocker, type CheckoutDraft, type CheckoutStep } from '@/lib/patili/checkout';
import { MockPaymentProvider, type CheckoutSession, type PaymentProvider } from '@/lib/patili/payments';
import { nextStep, SAMPLE_PROOF } from '@/lib/patili/donation';
import { t } from '@/lib/patili/i18n';
import {
  addressCode,
  anchorAround,
  chunksFor,
  parseAddressCode,
  plotId,
  validatePlacement,
  type Rect,
} from '@/lib/patili/layout';
import { MockOrganizationsApi, type Organization, type OrganizationsApi } from '@/lib/patili/organizations';
import {
  gardenPlotIds,
  MockPlotsApi,
  PLACEMENT_MESSAGES,
  type ApiResult,
  type Donor,
  type Plot,
  type PlotsApi,
  type PlotsSummary,
  type Reservation,
} from '@/lib/patili/service';

import { MockAdminApi, type AdminApi } from '@/lib/patili/admin';

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // erişilemiyorsa kalıcılık olmadan devam
  }
}

const memory = new Map<string, string>();
const memoryStorage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };

let payments: PaymentProvider | null = null;
/** Ödeme sağlayıcısı tek yerde: iyzico/PayTR bağlanınca burada değişir. */
const getPayments = () => (payments ??= new MockPaymentProvider(browserStorage() ?? memoryStorage));

let mockDb: MockDb | null = null;
/** Mock "sunucu veritabanı" (yönetim değişiklikleri); yönetim paneli de aynısını kullanır. */
export const getMockDb = () => (mockDb ??= new MockDb(browserStorage()));

/** ?arsa=20000: performans ölçümü için 200x100 harita */
export function gridFromUrl(): { cols: number; rows: number } | undefined {
  const n = Number(new URLSearchParams(window.location.search).get('arsa'));
  return n === 20000 ? { cols: 200, rows: 100 } : undefined;
}

/** Hangi API'nin kullanılacağı tek yerde: Cloudflare hazır olunca burada değiştirilir. */
function createPlotsApi(): PlotsApi {
  // ?cakisma=1: sahiplenmede "başkası önce davrandı" hatasını denemek için
  const conflict = new URLSearchParams(window.location.search).get('cakisma') === '1';
  return new MockPlotsApi({ storage: browserStorage(), conflictProbability: conflict ? 1 : 0, latencyMs: 250, payments: getPayments(), db: getMockDb(), grid: gridFromUrl() });
}

/** Yönetim paneli: köyle aynı Mock veritabanı ve harita boyutu. */
export function createAdminApi(): AdminApi {
  return new MockAdminApi(new MockPlotsApi({ storage: browserStorage(), payments: getPayments(), db: getMockDb(), grid: gridFromUrl() }));
}

let api: PlotsApi | null = null;
const getApi = () => (api ??= createPlotsApi());
let orgApi: OrganizationsApi | null = null;
const getOrgApi = () => (orgApi ??= new MockOrganizationsApi(getMockDb()));
/** Aynı anda bir parça için tek istek */
const inflight = new Set<string>();

/** Parçası henüz yüklenmemiş arsalar için yer tutucu ızgara */
function placeholderPlots(cols: number, rows: number): Plot[] {
  const plots: Plot[] = new Array(cols * rows);
  for (let y = 0; y < rows; y += 1) for (let x = 0; x < cols; x += 1) plots[y * cols + x] = { id: y * cols + x, x, y, ownerId: null, items: [] };
  return plots;
}
/** Testler veya ileride CloudflarePlotsApi / CloudflareOrganizationsApi için. */
export function setPlotsApi(next: PlotsApi) {
  api = next;
}
export function setOrganizationsApi(next: OrganizationsApi) {
  orgApi = next;
}
export function setPaymentProvider(next: PaymentProvider) {
  payments = next;
}

export type CheckoutProblem = { kind: 'failed' | 'cancelled' | 'expired' | 'taken' | 'error'; message: string };

/** Bağış akışı: Paket ve konum → Kurum → Bahçeni kur → Özet → Ödeme → Teşekkür */
export interface Checkout extends CheckoutDraft {
  step: CheckoutStep;
  reservation: Reservation | null;
  session: CheckoutSession | null;
  problem: CheckoutProblem | null;
  busy: boolean;
  /** Ödeme tamamlanınca oluşan bahçe */
  donorId: string | null;
}

/** Yeni alan seçilince akış baştan; ad, tutar ve kurum korunur. */
function freshCheckout(packageId: PackageId, prev: Checkout | null): Checkout {
  const min = PACKAGE_BY_ID[packageId].minDonation;
  return {
    step: 'package',
    packageId,
    name: prev?.name ?? '',
    amount: Math.max(prev?.amount ?? 250, min),
    organizationId: prev?.organizationId ?? null,
    items: emptyItems(packageId),
    reservation: null,
    session: null,
    problem: null,
    busy: false,
    donorId: null,
  };
}

/** Ödeme adımında ayrılmış arsa varken harita seçimi değişmez (Vazgeç düğmesi bırakır). */
const paying = (c: Checkout | null) => c?.step === 'payment' && c.reservation !== null;

function release(c: Checkout | null) {
  if (c?.reservation) void getApi().releaseReservation({ reservationId: c.reservation.id });
}

/** Sahnede bir kez oynayacak animasyonlar için olay damgaları. */
export interface PlaceEvent {
  plotId: number;
  slot: number;
  at: number;
}

export type Selection = { kind: 'garden'; id: string } | { kind: 'free'; x: number; y: number } | null;

interface PatiliState {
  orgs: Record<string, Organization>;
  /** Kanıt yüklenince sahnede teşekkür animasyonu için */
  lastProof: { gardenId: string; at: number } | null;
  plots: Plot[];
  donors: Record<string, Donor>;
  myGardenIds: string[];
  selection: Selection;
  /** Boş alan seçiminde ve hayalet önizlemede kullanılan paket */
  packageId: PackageId;
  /** Hayalet önizleme için imlecin altındaki arsa */
  hoverPlot: number | null;
  /** Geçersiz bir alana dokunulunca panelde gösterilen neden */
  placementError: string | null;
  /** Kendi bahçede Jev/temizle için seçili arsa (bahçe içi sıra) */
  targetPlot: number;
  flyTo: { rect: Rect; at: number } | null;
  lastPlace: PlaceEvent | null;
  lastClaim: { gardenId: string; at: number } | null;
  ready: boolean;
  /** Sayaçlar ve kendi bahçelerim (harita parçaları ayrıca yüklenir) */
  summary: PlotsSummary | null;
  /** "cx,cy" → yüklendi */
  loadedChunks: Record<string, true>;
  /** Düşük donanım / düşük FPS: gölge, parçacık yok, DPR 1 */
  lightMode: boolean;
  lightModeReason: 'auto-cpu' | 'auto-fps' | 'manual' | null;
  loadError: string | null;
  checkout: Checkout | null;
  /** Bağış akışındaki "Bahçeni kur" düzenleyicisi (taslak, henüz sahiplenilmemiş) */
  draftEditorOpen: boolean;
  /** "Bahçeni kur" düzenleyicisinin açık olduğu bahçe */
  editorGardenId: string | null;

  init: () => Promise<void>;
  /** Görünür bölgedeki parçaları yükler (yüklenmiş olanları atlar; force ile yeniden) */
  ensureChunks: (keys: string[], force?: boolean) => Promise<void>;
  refreshSummary: () => Promise<void>;
  setLightMode: (on: boolean, reason: PatiliState['lightModeReason']) => void;
  selectGarden: (id: string, fly?: boolean) => void;
  /** İmlecin altındaki arsaya göre paket alanını seçer; geçersizse nedeni placementError'a yazar. */
  selectFreeAt: (px: number, py: number) => void;
  clearSelection: () => void;
  selectByCode: (code: string) => boolean;
  setPackage: (id: PackageId) => void;
  setHoverPlot: (id: number | null) => void;
  setTargetPlot: (i: number) => void;
  findEmpty: () => Promise<void>;
  updateCheckout: (patch: Partial<Pick<CheckoutDraft, 'name' | 'amount' | 'organizationId' | 'items'>>) => void;
  goCheckoutStep: (step: CheckoutStep) => void;
  /** Özetten ödemeye: alanı ayırır (gerekirse) ve sağlayıcıda ödeme oturumu açar */
  pay: () => Promise<void>;
  /** Barındırılan ödeme sayfası döndüğünde: sonucu doğrular, başarılıysa bahçeyi verir */
  paymentReturned: () => Promise<void>;
  /** Geri sayım bitti: alan hâlâ boş mu, başkası mı aldı */
  reservationTimedOut: () => Promise<void>;
  /** Yalnızca geliştirme demosu: rezervasyonun süresini bitirir */
  debugExpireReservation: (takenByOther: boolean) => void;
  finishCheckout: () => void;
  openDraftEditor: () => void;
  closeDraftEditor: () => void;
  /** Yönetici işlemi (şimdilik yalnızca geliştirme demosu): süreci bir adım ilerletir */
  advanceDonation: (gardenId: string) => Promise<ApiResult<{ donor: Donor }>>;
  place: (gardenId: string, component: ComponentId, plotIndex?: number) => Promise<ApiResult<{ plot: Plot }>>;
  clearPlot: (gardenId: string, plotIndex: number) => Promise<ApiResult<{ plot: Plot }>>;
  increaseDonation: (gardenId: string, extra: number) => Promise<ApiResult<{ donor: Donor }>>;
  saveGarden: (gardenId: string, items: ComponentId[][]) => Promise<ApiResult<{ plots: Plot[] }>>;
  openEditor: (gardenId: string) => void;
  closeEditor: () => void;
}

const replacePlots = (plots: Plot[], changed: Plot[]) => {
  const byId = new Map(changed.map((p) => [p.id, p]));
  return plots.map((p) => byId.get(p.id) ?? p);
};
/** Sunucunun bildirdiği sahibi haritaya işler (haritayı baştan yüklemeden). */
function markOwner(owner: Donor) {
  const ids = new Set(gardenPlotIds(owner));
  usePatili.setState((st) => ({
    plots: st.plots.map((p) => (ids.has(p.id) ? { ...p, ownerId: owner.id } : p)),
    donors: { ...st.donors, [owner.id]: owner },
  }));
}

const notMine = { ok: false as const, error: { code: 'NOT_OWNER' as const, message: 'Bu bahçe senin değil.' } };

/** Seçili bahçeyi URL hash'ine yazar (paylaşılabilir adres); seçim kalkınca temizler. */
function writeHash(code: string | null) {
  try {
    const url = `${window.location.pathname}${window.location.search}${code ? `#${code}` : ''}`;
    window.history.replaceState(null, '', url);
  } catch {
    // test ortamı
  }
}

export const usePatili = create<PatiliState>((set, get) => ({
  orgs: {},
  lastProof: null,
  plots: [],
  donors: {},
  myGardenIds: [],
  selection: null,
  packageId: 'fide',
  hoverPlot: null,
  placementError: null,
  targetPlot: 0,
  flyTo: null,
  lastPlace: null,
  lastClaim: null,
  ready: false,
  summary: null,
  loadedChunks: {},
  lightMode: false,
  lightModeReason: null,
  loadError: null,
  checkout: null,
  draftEditorOpen: false,
  editorGardenId: null,

  init: async () => {
    if (get().ready) return;
    const [res, orgRes] = await Promise.all([getApi().getSummary(), getOrgApi().list()]);
    if (!res.ok || !orgRes.ok) {
      set({ loadError: (!res.ok ? res.error : !orgRes.ok ? orgRes.error : null)?.message ?? '' });
      return;
    }
    const sum = res.data;
    // Harita boyutu ve katalog sunucudan
    if (sum.cols !== GRID_COLS || sum.rows !== GRID_ROWS) setGridSize(sum.cols, sum.rows);
    applyCatalog(sum.catalog);
    const packageId = isPackageActive(get().packageId) ? get().packageId : PLOT_PACKAGES.find((p) => isPackageActive(p.id))?.id ?? 'fide';
    set({
      orgs: Object.fromEntries(orgRes.data.map((o) => [o.id, o])),
      plots: placeholderPlots(sum.cols, sum.rows),
      donors: Object.fromEntries(sum.myGardens.map((d) => [d.id, d])),
      myGardenIds: sum.myGardenIds,
      summary: sum,
      packageId,
      ready: true,
      loadError: null,
    });
  },

  ensureChunks: async (keys, force = false) => {
    const loaded = get().loadedChunks;
    const todo = keys.filter((k) => (force || !loaded[k]) && !inflight.has(k));
    if (todo.length === 0) return;
    todo.forEach((k) => inflight.add(k));
    const results = await Promise.all(
      todo.map(async (k) => {
        const [cx, cy] = k.split(',').map(Number) as [number, number];
        const res = await getApi().getChunk({ cx, cy });
        inflight.delete(k);
        return { k, res };
      }),
    );
    set((st) => {
      const plots = st.plots.slice();
      const donors = { ...st.donors };
      const loadedChunks = { ...st.loadedChunks };
      for (const { k, res } of results) {
        if (!res.ok) continue;
        for (const p of res.data.plots) plots[p.id] = p;
        for (const d of res.data.donors) donors[d.id] = d;
        loadedChunks[k] = true;
      }
      return { plots, donors, loadedChunks };
    });
  },

  refreshSummary: async () => {
    const res = await getApi().getSummary();
    if (res.ok) set({ summary: res.data });
  },

  setLightMode: (on, reason) => set({ lightMode: on, lightModeReason: on ? reason : null }),

  selectGarden: (id, fly = true) => {
    const d = get().donors[id];
    if (!d || paying(get().checkout)) return;
    writeHash(addressCode(d));
    release(get().checkout);
    set({
      selection: { kind: 'garden', id },
      targetPlot: 0,
      checkout: null,
      placementError: null,
      flyTo: fly ? { rect: d, at: Date.now() } : get().flyTo,
    });
  },

  selectFreeAt: (px, py) => {
    const s = get();
    if (paying(s.checkout)) return;
    const pkg = PACKAGE_BY_ID[s.packageId];
    const anchor = anchorAround(px, py, pkg.w, pkg.h);
    const rect = { ...anchor, w: pkg.w, h: pkg.h };
    const keys = chunksFor(rect);
    if (!keys.every((k) => s.loadedChunks[k])) {
      void s.ensureChunks(keys).then(() => get().selectFreeAt(px, py));
      return;
    }
    const check = validatePlacement(s.plots, rect);
    if (!check.ok) {
      set({ placementError: PLACEMENT_MESSAGES[check.problem], selection: null });
      return;
    }
    writeHash(null);
    release(s.checkout);
    set({ selection: { kind: 'free', ...anchor }, placementError: null, checkout: freshCheckout(s.packageId, s.checkout), flyTo: { rect, at: Date.now() } });
  },

  clearSelection: () => {
    writeHash(null);
    release(get().checkout);
    set({ selection: null, checkout: null, placementError: null });
  },

  /** "#C4-7-3": bahçeyse seçip uçar, boşsa o noktada paket alanı seçmeyi dener (önce o parçayı yükler). */
  selectByCode: (code) => {
    const at = parseAddressCode(code);
    if (!at || get().plots.length === 0) return false;
    void get()
      .ensureChunks(chunksFor({ x: at.x, y: at.y, w: 1, h: 1 }))
      .then(() => {
        const s = get();
        const ownerId = s.plots[plotId(at.x, at.y)]?.ownerId;
        if (ownerId) s.selectGarden(ownerId);
        else s.selectFreeAt(at.x, at.y);
      });
    return true;
  },

  setPackage: (id) => {
    const s = get();
    // Seçili boş alan yeni pakete sığmıyorsa seçim kalkar (hayalet yeniden seçtirir)
    if (s.selection?.kind === 'free') {
      const pkg = PACKAGE_BY_ID[id];
      const ok = validatePlacement(s.plots, { x: s.selection.x, y: s.selection.y, w: pkg.w, h: pkg.h }).ok;
      release(s.checkout);
      set({
        packageId: id,
        selection: ok ? s.selection : null,
        placementError: ok ? null : t.packages.noLongerFits,
        checkout: ok ? freshCheckout(id, s.checkout) : null,
      });
      return;
    }
    set({ packageId: id, placementError: null });
  },

  setHoverPlot: (id) => {
    if (get().hoverPlot !== id) set({ hoverPlot: id });
  },

  setTargetPlot: (i) => set({ targetPlot: i }),

  findEmpty: async () => {
    if (paying(get().checkout)) return;
    const pkg = PACKAGE_BY_ID[get().packageId];
    // Sunucu tüm haritaya bakar; seçilen alanın parçası yüklenir
    const res = await getApi().findFree({ packageId: pkg.id });
    const anchor = res.ok ? res.data.anchor : null;
    if (!anchor) {
      set({ placementError: res.ok ? t.packages.noSpace : res.error.message });
      return;
    }
    await get().ensureChunks(chunksFor({ ...anchor, w: pkg.w, h: pkg.h }));
    const s = get();
    if (paying(s.checkout)) return;
    writeHash(null);
    release(s.checkout);
    set({
      selection: { kind: 'free', ...anchor },
      placementError: null,
      checkout: freshCheckout(s.packageId, s.checkout),
      flyTo: { rect: { ...anchor, w: pkg.w, h: pkg.h }, at: Date.now() },
    });
  },

  updateCheckout: (patch) => {
    const c = get().checkout;
    if (c && !c.reservation) set({ checkout: { ...c, ...patch } });
  },

  goCheckoutStep: (step) => {
    const c = get().checkout;
    if (!c || !canGoTo(c.step, step, c)) return;
    // Özetin gerisine dönülürse tutar/bahçe değişebilir: rezervasyon bırakılır
    const back = CHECKOUT_STEPS.indexOf(step) < CHECKOUT_STEPS.indexOf('summary');
    if (back) release(c);
    set({ checkout: { ...c, step, problem: null, session: null, reservation: back ? null : c.reservation } });
  },

  pay: async () => {
    const s = get();
    const c = s.checkout;
    if (!c || c.busy || s.selection?.kind !== 'free' || stepBlocker('summary', c) || !c.organizationId) return;
    const { x, y } = s.selection;
    set({ checkout: { ...c, busy: true, problem: null } });
    const fail = (problem: CheckoutProblem) => {
      const cur = get().checkout;
      if (cur) set({ checkout: { ...cur, busy: false, problem, session: null } });
    };

    let reservation = c.reservation && !isExpired(c.reservation.expiresAt, Date.now()) ? c.reservation : null;
    if (!reservation) {
      const res = await getApi().reserveGarden({ packageId: c.packageId, organizationId: c.organizationId, x, y, name: c.name, amount: c.amount, items: c.items });
      if (!get().checkout) {
        if (res.ok) void getApi().releaseReservation({ reservationId: res.data.reservation.id });
        return;
      }
      if (!res.ok) {
        if (res.error.code === 'ALREADY_OWNED') {
          if (res.error.owner) markOwner(res.error.owner);
          return fail({ kind: 'taken', message: t.checkout.taken });
        }
        return fail({ kind: 'error', message: res.error.message });
      }
      reservation = res.data.reservation;
    }
    const org = get().orgs[c.organizationId];
    const session = await getPayments().createCheckout({ reservationId: reservation.id, amount: c.amount, description: t.checkout.payDescription(org?.name ?? '') });
    const cur = get().checkout;
    if (!cur) return;
    if (!session.ok) {
      set({ checkout: { ...cur, reservation } });
      return fail({ kind: 'error', message: session.error.message });
    }
    set({ checkout: { ...cur, step: 'payment', reservation, session: session.data, busy: false, problem: null } });
  },

  paymentReturned: async () => {
    const c = get().checkout;
    if (!c?.session || !c.reservation || c.busy) return;
    set({ checkout: { ...c, busy: true } });
    const result = await getPayments().getResult(c.session.id);
    const patch = (p: Partial<Checkout>) => {
      const cur = get().checkout;
      if (cur) set({ checkout: { ...cur, busy: false, ...p } });
    };
    if (!result.ok) return patch({ problem: { kind: 'error', message: result.error.message }, session: null });
    const { status, failureReason } = result.data;
    if (status === 'pending') return patch({});
    if (status === 'failed') return patch({ problem: { kind: 'failed', message: t.checkout.failed(failureReason ?? '') }, session: null });
    if (status === 'cancelled') return patch({ problem: { kind: 'cancelled', message: t.checkout.cancelled }, session: null });

    const done = await getApi().completeReservation({ reservationId: c.reservation.id, checkoutId: c.session.id });
    if (!done.ok) {
      if (done.error.owner) markOwner(done.error.owner);
      const kind = done.error.code === 'ALREADY_OWNED' ? 'taken' : done.error.code === 'RESERVATION_EXPIRED' ? 'expired' : 'error';
      return patch({ problem: { kind, message: done.error.message }, session: null, reservation: kind === 'error' ? c.reservation : null });
    }
    const { donor } = done.data;
    const ids = gardenPlotIds(donor);
    const byId = new Map(ids.map((id, i) => [id, c.reservation!.items[i] ?? []]));
    writeHash(addressCode(donor));
    set((st) => ({
      plots: st.plots.map((p) => (byId.has(p.id) ? { ...p, ownerId: donor.id, items: [...byId.get(p.id)!] } : p)),
      donors: { ...st.donors, [donor.id]: donor },
      myGardenIds: [...st.myGardenIds, donor.id],
      lastClaim: { gardenId: donor.id, at: Date.now() },
      // Harita artık bahçeyi gösterir; panelde teşekkür ekranı kalır
      selection: { kind: 'garden', id: donor.id },
    }));
    patch({ step: 'done', donorId: donor.id, reservation: null, session: null, problem: null });
    void get().refreshSummary();
  },

  reservationTimedOut: async () => {
    const c = get().checkout;
    if (!c?.reservation) return;
    const rect = c.reservation;
    set({ checkout: { ...c, reservation: null, session: null, busy: true } });
    // Sunucudaki güncel durum: alan bu arada alındı mı? (yalnızca o parçalar yeniden yüklenir)
    await get().ensureChunks(chunksFor(rect), true);
    const cur = get().checkout;
    if (!cur) return;
    const taken = !validatePlacement(get().plots, rect).ok;
    set({ checkout: { ...cur, busy: false, problem: taken ? { kind: 'taken', message: t.checkout.taken } : { kind: 'expired', message: t.checkout.expired } } });
  },

  debugExpireReservation: (takenByOther) => {
    const c = get().checkout;
    const a = getApi();
    if (!c?.reservation || !(a instanceof MockPlotsApi)) return;
    a.debugExpireReservation(c.reservation.id, takenByOther);
    set({ checkout: { ...c, reservation: { ...c.reservation, expiresAt: Date.now() - 1 } } });
  },

  finishCheckout: () => {
    const id = get().checkout?.donorId;
    set({ checkout: null });
    if (id) get().selectGarden(id);
  },

  openDraftEditor: () => set({ draftEditorOpen: true }),
  closeDraftEditor: () => set({ draftEditorOpen: false }),

  place: async (gardenId, component, plotIndex) => {
    const s = get();
    const d = s.donors[gardenId];
    if (!d || !s.myGardenIds.includes(gardenId)) return notMine;
    const id = gardenPlotIds(d)[plotIndex ?? s.targetPlot]!;
    const slot = s.plots[id]!.items.length;
    const res = await getApi().placeComponent({ plotId: id, component });
    if (res.ok) set((st) => ({ plots: replacePlots(st.plots, [res.data.plot]), lastPlace: { plotId: id, slot, at: Date.now() } }));
    return res;
  },

  clearPlot: async (gardenId, plotIndex) => {
    const d = get().donors[gardenId];
    if (!d) return notMine;
    const res = await getApi().clearPlot({ plotId: gardenPlotIds(d)[plotIndex]! });
    if (res.ok) set((st) => ({ plots: replacePlots(st.plots, [res.data.plot]) }));
    return res;
  },

  increaseDonation: async (gardenId, extra) => {
    const res = await getApi().increaseDonation({ gardenId, extra });
    if (res.ok) set((st) => ({ donors: { ...st.donors, [res.data.donor.id]: res.data.donor } }));
    return res;
  },

  saveGarden: async (gardenId, items) => {
    const res = await getApi().saveGarden({ gardenId, items });
    if (res.ok) {
      set((st) => ({ plots: replacePlots(st.plots, res.data.plots) }));
      void get().refreshSummary();
    }
    return res;
  },

  advanceDonation: async (gardenId) => {
    const d = get().donors[gardenId];
    const step = d ? nextStep(d.timeline) : null;
    if (!d || !step) return { ok: false, error: { code: 'INVALID', message: t.timeline.done } };
    const res = await getApi().advanceDonation({ gardenId, step, proof: step === 'proof' ? SAMPLE_PROOF : undefined });
    if (res.ok) {
      set((st) => ({
        donors: { ...st.donors, [gardenId]: res.data.donor },
        lastProof: step === 'proof' ? { gardenId, at: Date.now() } : st.lastProof,
      }));
    }
    return res;
  },

  openEditor: (gardenId) => set({ editorGardenId: gardenId }),
  closeEditor: () => set({ editorGardenId: null }),
}));
