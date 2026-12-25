/**
 * Patili Arsalar: bileşen ve hayvan kuralları tek yerden.
 * Yeni bileşen: PLOT_COMPONENTS'e bir kayıt + models.tsx'te MODEL_PARTS'a parçaları.
 * Yeni hayvan: ANIMAL_RULES'a bir kayıt + models.tsx'te ANIMAL_PARTS'a gövde parçaları.
 */

export const COMPONENT_CATEGORIES = [
  { id: 'barinak', name: 'Barınak' },
  { id: 'beslenme', name: 'Beslenme' },
  { id: 'doga', name: 'Doğa' },
  { id: 'saglik', name: 'Sağlık' },
] as const;
export type CategoryId = (typeof COMPONENT_CATEGORIES)[number]['id'];

export interface PlotComponent {
  id: string;
  name: string;
  category: CategoryId;
  price: number; // ₺
  impact: string; // bağışın gerçek karşılığı
  keywords: readonly string[]; // "Jev'e sor" kural tabanlı eşleşme için
}

export const PLOT_COMPONENTS = [
  { id: 'kulube', category: 'barinak', name: 'Köpek kulübesi', price: 250, impact: 'barınağa 1 kulübe', keywords: ['köpek', 'kulübe', 'barınak'] },
  { id: 'kedievi', category: 'barinak', name: 'Kedi evi', price: 150, impact: 'sokağa 1 kedi evi', keywords: ['kedi', 'sokak'] },
  { id: 'mama', category: 'beslenme', name: 'Mama kabı', price: 50, impact: '1 kg mama', keywords: ['mama', 'besin', 'aç', 'yemek', 'köpek', 'kedi'] },
  { id: 'su', category: 'beslenme', name: 'Su kabı', price: 20, impact: '1 temiz su kabı', keywords: ['su', 'susuz'] },
  { id: 'agac', category: 'doga', name: 'Ağaç', price: 80, impact: '1 fidan', keywords: ['ağaç', 'fidan', 'kuş', 'arı', 'doğa'] },
  { id: 'yemlik', category: 'doga', name: 'Kuş yemliği', price: 40, impact: '1 yemlik + yem', keywords: ['kuş', 'yem'] },
  { id: 'cicek', category: 'doga', name: 'Çiçek tarhı', price: 30, impact: 'arıya çiçek', keywords: ['çiçek', 'arı', 'bahçe'] },
  { id: 'asi', category: 'saglik', name: 'Aşı çadırı', price: 300, impact: '1 hayvanın aşısı', keywords: ['aşı', 'sağlık', 'veteriner', 'hasta'] },
] as const satisfies readonly PlotComponent[];

export type ComponentId = (typeof PLOT_COMPONENTS)[number]['id'];

export const COMPONENT_BY_ID: Record<ComponentId, PlotComponent> = Object.fromEntries(
  PLOT_COMPONENTS.map((c) => [c.id, c]),
) as unknown as Record<ComponentId, PlotComponent>;

/** Her grup için çiftteki farklı bir bileşen gerekir (aynı bileşen iki gruba sayılmaz). */
export interface AnimalRule {
  id: string;
  name: string;
  emoji: string;
  requires: ComponentId[][]; // [['kulube'], ['mama','su']] = kulübe VE (mama VEYA su)
  keywords: string[];
}

export const ANIMAL_RULES = [
  { id: 'kopek', name: 'Köpek', emoji: '🐕', requires: [['kulube'], ['mama', 'su']], keywords: ['köpek'] },
  { id: 'kedi', name: 'Kedi', emoji: '🐈', requires: [['kedievi'], ['mama', 'su']], keywords: ['kedi'] },
  { id: 'kus', name: 'Kuş', emoji: '🐦', requires: [['yemlik'], ['agac']], keywords: ['kuş'] },
  { id: 'ari', name: 'Arı', emoji: '🐝', requires: [['cicek'], ['agac', 'cicek']], keywords: ['arı', 'bal'] },
] as const satisfies readonly AnimalRule[];

export type AnimalId = (typeof ANIMAL_RULES)[number]['id'];

export const DONATION_AMOUNTS = [100, 250, 500, 1000, 2500] as const;

/** Arsa paketleri: w x h arsalık dikdörtgen; minDonation altındaki bağışla sahiplenilemez. */
export const PLOT_PACKAGES = [
  { id: 'fide', name: 'Fide', w: 2, h: 1, minDonation: 100 },
  { id: 'bahce', name: 'Bahçe', w: 2, h: 2, minDonation: 250 },
  { id: 'ciftlik', name: 'Çiftlik', w: 3, h: 2, minDonation: 500 },
  { id: 'koru', name: 'Koru', w: 3, h: 3, minDonation: 1000 },
] as const;
export type PackageId = (typeof PLOT_PACKAGES)[number]['id'];
export type PlotPackage = (typeof PLOT_PACKAGES)[number];
export const PACKAGE_BY_ID = Object.fromEntries(PLOT_PACKAGES.map((p) => [p.id, p])) as unknown as Record<PackageId, PlotPackage>;

/** Bir bahçeye aynı türden en fazla bu kadar hayvan taşınabilir. */
export const MAX_PER_SPECIES = 3;
/** Ödeme adımında arsanın bağışçıya ayrıldığı süre */
export const RESERVATION_MINUTES = 10;

// Harita: varsayılan 80x50 arsa (4.000), 10x10'luk mahalleler. Boyut sunucudan gelir (setGridSize);
// ESM canlı bağlama sayesinde içe aktaranlar güncel değeri görür.
export let GRID_COLS = 80;
export let GRID_ROWS = 50;
export function setGridSize(cols: number, rows: number) {
  if (cols % BLOCK !== 0 || rows % BLOCK !== 0) throw new Error('Izgara mahalle boyutunun katı olmalı.');
  GRID_COLS = cols;
  GRID_ROWS = rows;
}
export const BLOCK = 10;
export const SLOTS_PER_PLOT = 4;

/** Bir hayvan kuralı en fazla bu kadar gruptan oluşabilir (çift = 2 arsa; panel ve öneri mantığı buna göre). */
export const MAX_RULE_GROUPS = 2;

/** Kuralların biçimini denetler; sorun listesini döndürür (boş liste = geçerli). */
export function validateAnimalRules(
  rules: readonly { id: string; requires: readonly (readonly string[])[] }[],
  knownComponents: readonly string[] = PLOT_COMPONENTS.map((c) => c.id),
): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.id)) problems.push(`"${rule.id}": aynı id iki kez tanımlı.`);
    seen.add(rule.id);
    if (rule.requires.length === 0) problems.push(`"${rule.id}": en az 1 grup gerekli.`);
    if (rule.requires.length > MAX_RULE_GROUPS) {
      problems.push(`"${rule.id}": ${rule.requires.length} grup var, en fazla ${MAX_RULE_GROUPS} olabilir.`);
    }
    rule.requires.forEach((group, i) => {
      if (group.length === 0) problems.push(`"${rule.id}": ${i + 1}. grup boş.`);
      for (const c of group) {
        if (!knownComponents.includes(c)) problems.push(`"${rule.id}": "${c}" bileşeni PLOT_COMPONENTS içinde yok.`);
      }
    });
  }
  return problems;
}

// Config yüklenirken denetle: hatalı kural eklendiği anda (geliştirmede ve testte) görünür olsun
const ruleProblems = validateAnimalRules(ANIMAL_RULES);
if (ruleProblems.length > 0) {
  throw new Error(`Patili Arsalar: ANIMAL_RULES geçersiz:\n- ${ruleProblems.join('\n- ')}`);
}

// ------------------------------------------------------------------ Düzenlenebilir katalog (yönetim paneli)

export interface CatalogState {
  components: Record<string, { price: number; impact: string; active: boolean }>;
  packages: Record<string, { minDonation: number; active: boolean }>;
  animals: Record<string, { active: boolean }>;
}

function snapshotCatalog(): CatalogState {
  return {
    components: Object.fromEntries(PLOT_COMPONENTS.map((c) => [c.id, { price: c.price, impact: c.impact, active: isComponentActive(c.id) }])),
    packages: Object.fromEntries(PLOT_PACKAGES.map((p) => [p.id, { minDonation: p.minDonation, active: isPackageActive(p.id) }])),
    animals: Object.fromEntries(ANIMAL_RULES.map((a) => [a.id, { active: isAnimalActive(a.id) }])),
  };
}

const inactive = { components: new Set<string>(), packages: new Set<string>(), animals: new Set<string>() };
export const isComponentActive = (id: string) => !inactive.components.has(id);
export const isPackageActive = (id: string) => !inactive.packages.has(id);
export const isAnimalActive = (id: string) => !inactive.animals.has(id);

/** Kod içindeki varsayılanlar (ilk yüklemedeki hâl) */
export const DEFAULT_CATALOG: CatalogState = snapshotCatalog();
export const currentCatalog = snapshotCatalog;

/**
 * Katalog değişikliklerini (fiyat, karşılık, aktif/pasif) uygular. Nesneler yerinde güncellenir ki
 * COMPONENT_BY_ID / PACKAGE_BY_ID kullanan her yer yeni değeri görsün.
 * ponytail: modül düzeyinde değişken durum; gerçek API'de katalog sunucudan gelir ve istemci yalnızca okur.
 */
export function applyCatalog(c: CatalogState) {
  for (const comp of PLOT_COMPONENTS as unknown as { id: string; price: number; impact: string }[]) {
    const o = c.components[comp.id];
    if (!o) continue;
    comp.price = o.price;
    comp.impact = o.impact;
    if (o.active) inactive.components.delete(comp.id);
    else inactive.components.add(comp.id);
  }
  for (const pkg of PLOT_PACKAGES as unknown as { id: string; minDonation: number }[]) {
    const o = c.packages[pkg.id];
    if (!o) continue;
    pkg.minDonation = o.minDonation;
    if (o.active) inactive.packages.delete(pkg.id);
    else inactive.packages.add(pkg.id);
  }
  for (const a of ANIMAL_RULES) {
    const o = c.animals[a.id];
    if (!o) continue;
    if (o.active) inactive.animals.delete(a.id);
    else inactive.animals.add(a.id);
  }
}

/** Panelden gelen kataloğun denetimi; sorun listesi (boş = geçerli). */
export function validateCatalog(c: CatalogState): string[] {
  const problems: string[] = [];
  for (const comp of PLOT_COMPONENTS) {
    const o = c.components[comp.id];
    if (!o) problems.push(`${comp.name}: eksik.`);
    else {
      if (!Number.isInteger(o.price) || o.price < 1 || o.price > 10000) problems.push(`${comp.name}: fiyat 1–10.000 ₺ arası tam sayı olmalı.`);
      if (!o.impact.trim() || o.impact.length > 60) problems.push(`${comp.name}: karşılık 1–60 karakter olmalı.`);
    }
  }
  for (const pkg of PLOT_PACKAGES) {
    const o = c.packages[pkg.id];
    if (!o) problems.push(`${pkg.name}: eksik.`);
    else if (!(DONATION_AMOUNTS as readonly number[]).includes(o.minDonation)) problems.push(`${pkg.name}: en az tutar bağış seçeneklerinden biri olmalı.`);
  }
  if (!PLOT_PACKAGES.some((p) => c.packages[p.id]?.active)) problems.push('En az bir paket aktif olmalı.');
  if (!PLOT_COMPONENTS.some((p) => c.components[p.id]?.active)) problems.push('En az bir bileşen aktif olmalı.');
  return problems;
}

/** Bileşen önizleme şeridindeki kare sayısı (three içermeyen modüllerden de okunur) */
export const SPRITE_FRAMES = 24;
