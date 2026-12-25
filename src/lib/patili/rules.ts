import {
  isAnimalActive,
  isComponentActive,
  ANIMAL_RULES,
  COMPONENT_BY_ID,
  MAX_PER_SPECIES,
  PLOT_COMPONENTS,
  type AnimalId,
  type ComponentId,
} from '@/lib/patili/config';
import { t } from '@/lib/patili/i18n';

type Groups = readonly (readonly ComponentId[])[];

/**
 * Bir kuralı tekrar tekrar karşılar: her hayvan kendi bileşenlerini tüketir (aynı türden en fazla MAX_PER_SPECIES).
 * Türler birbirinden bağımsız sayılır: bir mama kabı hem köpeği hem kediyi besleyebilir.
 */
function matchRule(groups: Groups, items: readonly ComponentId[]): { count: number; left: ComponentId[]; used: ComponentId[] } {
  let left = [...items];
  const used: ComponentId[] = [];
  let count = 0;
  while (count < MAX_PER_SPECIES) {
    const pool = [...left];
    const took: ComponentId[] = [];
    const ok = groups.every((group) => {
      const i = pool.findIndex((c) => group.includes(c));
      if (i < 0) return false;
      took.push(pool.splice(i, 1)[0]!);
      return true;
    });
    if (!ok) break;
    left = pool;
    used.push(...took);
    count += 1;
  }
  return { count, left, used };
}

/** Bahçenin tüm arsalarındaki bileşenlere göre gelen hayvanlar (aynı türden birden fazla olabilir). */
export function animalsFor(items: readonly ComponentId[]): AnimalId[] {
  const result: AnimalId[] = [];
  for (const rule of ANIMAL_RULES) {
    if (!isAnimalActive(rule.id)) continue; // panelden pasife alınan hayvan gelmez
    const { count } = matchRule(rule.requires as Groups, items);
    for (let i = 0; i < count; i += 1) result.push(rule.id);
  }
  return result;
}

export function spent(items: readonly ComponentId[]): number {
  return items.reduce((sum, id) => sum + COMPONENT_BY_ID[id].price, 0);
}

/**
 * "Jev'e sor" için kural tabanlı öneri: niyetteki kelimelerle eşleşen hayvan kuralını
 * bütçeye sığacak en ucuz bileşenlerle tamamlar; hayvan bulunamazsa anahtar kelimeyle eşleşen bileşenleri önerir.
 * Sonra gerçek Jev modeline bağlanacak; imza aynı kalmalı.
 */
export function suggestComponents(
  intent: string,
  budget: number,
  existing: readonly ComponentId[] = [],
  /** Kurumun ihtiyaç listesi: verilirse yalnızca bunlar önerilir */
  allowed?: readonly ComponentId[],
): ComponentId[] {
  const text = intent.toLocaleLowerCase('tr');
  const ok = (c: ComponentId) => isComponentActive(c) && (!allowed || allowed.includes(c));
  const cheapest = (group: readonly ComponentId[]) =>
    [...group].filter(ok).sort((a, b) => COMPONENT_BY_ID[a].price - COMPONENT_BY_ID[b].price)[0];

  const picks: ComponentId[] = [];
  let left = budget;
  const take = (id: ComponentId) => {
    if (COMPONENT_BY_ID[id].price > left) return false;
    picks.push(id);
    left -= COMPONENT_BY_ID[id].price;
    return true;
  };

  const rules = ANIMAL_RULES.filter((r) => r.keywords.some((k) => text.includes(k)));
  for (const rule of rules) {
    // Kurum bu hayvan için gereken bir grubu hiç karşılamıyorsa kural atlanır (yarım hayvan önermeyelim)
    if (rule.requires.some((g) => !(g as readonly ComponentId[]).some(ok))) continue;
    const pool = [...existing, ...picks];
    for (const group of rule.requires) {
      const i = pool.findIndex((c) => (group as readonly ComponentId[]).includes(c));
      if (i >= 0) pool.splice(i, 1);
      else take(cheapest(group as readonly ComponentId[])!);
    }
  }
  if (picks.length === 0) {
    for (const c of PLOT_COMPONENTS) {
      if (ok(c.id) && c.keywords.some((k) => text.includes(k))) take(c.id);
    }
  }
  return picks;
}

const lower = (s: string) => s.toLocaleLowerCase('tr');
const groupNames = (group: readonly ComponentId[], sep: string) =>
  group.map((c) => COMPONENT_BY_ID[c].name).join(sep);

/** Kart metni: bu bileşen hangi hayvanı, hangi bileşenlerle birlikte getirir. */
export function attractsText(component: ComponentId): string[] {
  const lines: string[] = [];
  for (const rule of ANIMAL_RULES) {
    const groups = rule.requires as readonly (readonly ComponentId[])[];
    const own = groups.findIndex((g) => g.includes(component));
    if (own < 0) continue;
    const partners = groups.filter((_, i) => i !== own);
    lines.push(
      partners.length === 0
        ? t.hints.attractsSelf(rule.name)
        : t.hints.attractsWith(partners.map((g) => groupNames(g, t.rules.or)).join(t.rules.and), rule.name),
    );
  }
  return lines;
}

/** Canlı kural ipuçları: tamamlanan hayvanlar + yarıda kalan kurallar için eksik grubu söyler. */
export function ruleHints(items: readonly ComponentId[], allowed?: readonly ComponentId[]): { complete: AnimalId[]; hints: string[] } {
  const complete = animalsFor(items);
  // Tamamlanan hayvanların kullandığı bileşenler düşülür: kedi için konan su, köpek kuralını "başlatmış" sayılmaz
  const free = [...items];
  const matches = ANIMAL_RULES.map((rule) => ({ rule, ...matchRule(rule.requires as Groups, items) }));
  for (const m of matches) {
    for (const c of m.used) {
      const i = free.indexOf(c);
      if (i >= 0) free.splice(i, 1);
    }
  }
  const hints: string[] = [];
  for (const { rule, count, left } of matches) {
    if (count >= MAX_PER_SPECIES) continue;
    // Kurum bu hayvanın bir grubunu hiç karşılamıyorsa (ör. kulübe istemiyor) ipucu verilmez; seçenekler kurumunkilere daraltılır
    const groups = (rule.requires as Groups).map((g) => (allowed ? g.filter((c) => allowed.includes(c)) : g));
    if (groups.some((g) => g.length === 0)) continue;
    if (!groups.some((g) => free.some((c) => g.includes(c)))) continue; // başlanmamış kural: gürültü olmasın
    const pool = [...left];
    const missing = groups.filter((g) => {
      const i = pool.findIndex((c) => g.includes(c));
      if (i < 0) return true;
      pool.splice(i, 1);
      return false;
    });
    if (missing.length > 0) hints.push(t.hints.need(rule.name, lower(groupNames(missing[0]!, ' ya da '))));
  }
  return { complete, hints };
}
