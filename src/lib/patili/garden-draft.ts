/** "Bahçeni kur" düzenleyicisinin taslak durumu ve geri al / yinele geçmişi (saf fonksiyonlar). */
import { COMPONENT_BY_ID, SLOTS_PER_PLOT, type ComponentId } from '@/lib/patili/config';
import { spent } from '@/lib/patili/rules';

/** Bahçedeki her arsanın içeriği, satır satır (sol üstten). Fide paketinde 2, Koru'da 9 arsa. */
export type Draft = ComponentId[][];

export function draftItems(d: Draft): ComponentId[] {
  return d.flat();
}

export type AddResult = { ok: true; draft: Draft } | { ok: false; reason: 'PLOT_FULL' | 'OVER_BUDGET' };

export function addToDraft(d: Draft, plot: number, c: ComponentId, budget: number): AddResult {
  if ((d[plot]?.length ?? SLOTS_PER_PLOT) >= SLOTS_PER_PLOT) return { ok: false, reason: 'PLOT_FULL' };
  if (spent([...draftItems(d), c]) > budget) return { ok: false, reason: 'OVER_BUDGET' };
  const next = d.map((p) => [...p]);
  next[plot]!.push(c);
  return { ok: true, draft: next };
}

export function removeFromDraft(d: Draft, plot: number, index: number): Draft {
  const next = d.map((p) => [...p]);
  next[plot]?.splice(index, 1);
  return next;
}

/** Yerleştirilebilecek ilk arsa (tercih edilen önce); hepsi doluysa null. */
export function freePlot(d: Draft, preferred = 0): number | null {
  if ((d[preferred]?.length ?? SLOTS_PER_PLOT) < SLOTS_PER_PLOT) return preferred;
  const i = d.findIndex((p) => p.length < SLOTS_PER_PLOT);
  return i >= 0 ? i : null;
}

export function remainingBudget(d: Draft, budget: number): number {
  return budget - spent(draftItems(d));
}

export function canAfford(d: Draft, c: ComponentId, budget: number): boolean {
  return COMPONENT_BY_ID[c].price <= remainingBudget(d, budget);
}

export const sameDraft = (a: Draft, b: Draft) =>
  a.length === b.length && a.every((p, i) => p.join() === b[i]!.join());

// ------------------------------------------------------------- Geri al / yinele

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const historyInit = <T,>(present: T): History<T> => ({ past: [], present, future: [] });

/** Yeni durum: yineleme geçmişi silinir. */
export function historyPush<T>(h: History<T>, next: T, limit = 50): History<T> {
  return { past: [...h.past, h.present].slice(-limit), present: next, future: [] };
}

export function historyUndo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future] };
}

export function historyRedo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1) };
}
