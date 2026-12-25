/**
 * Bağış akışının saf kuralları: adımlar, adım geçiş engelleri, rezervasyon süresi, özet satırları.
 * UI ve testler aynı fonksiyonları kullanır.
 */
import { COMPONENT_BY_ID, PACKAGE_BY_ID, RESERVATION_MINUTES, type ComponentId, type PackageId } from '@/lib/patili/config';
import { spent } from '@/lib/patili/rules';

export const CHECKOUT_STEPS = ['package', 'org', 'build', 'summary', 'payment', 'done'] as const;
export type CheckoutStep = (typeof CHECKOUT_STEPS)[number];

export const RESERVATION_MS = RESERVATION_MINUTES * 60 * 1000;

export interface CheckoutDraft {
  packageId: PackageId;
  name: string;
  amount: number;
  organizationId: string | null;
  /** Bahçe içi arsa sırasıyla bileşenler (w*h uzunlukta) */
  items: ComponentId[][];
}

/** Bir sonraki adıma geçmeyi engelleyen ilk neden; yoksa null. */
export type StepBlocker = 'NAME' | 'AMOUNT' | 'ORG' | 'OVER_BUDGET';

export function stepBlocker(step: CheckoutStep, d: CheckoutDraft): StepBlocker | null {
  const order = CHECKOUT_STEPS.indexOf(step);
  if (order >= CHECKOUT_STEPS.indexOf('package')) {
    if (!d.name.trim()) return 'NAME';
    if (d.amount < PACKAGE_BY_ID[d.packageId].minDonation) return 'AMOUNT';
  }
  if (order >= CHECKOUT_STEPS.indexOf('org') && !d.organizationId) return 'ORG';
  if (order >= CHECKOUT_STEPS.indexOf('build') && spent(d.items.flat()) > d.amount) return 'OVER_BUDGET';
  return null;
}

/** Hedef adıma gidilebilir mi: geri her zaman, ileri yalnızca aradaki adımların hepsi tamamsa (ödeme/teşekkür akışla açılır). */
export function canGoTo(from: CheckoutStep, to: CheckoutStep, d: CheckoutDraft): boolean {
  const a = CHECKOUT_STEPS.indexOf(from);
  const b = CHECKOUT_STEPS.indexOf(to);
  if (b <= a) return from !== 'done';
  if (b > CHECKOUT_STEPS.indexOf('summary')) return false;
  return stepBlocker(CHECKOUT_STEPS[b - 1]!, d) === null;
}

export const emptyItems = (packageId: PackageId): ComponentId[][] => {
  const p = PACKAGE_BY_ID[packageId];
  return Array.from({ length: p.w * p.h }, () => []);
};

export const remainingMs = (expiresAt: number, now: number) => Math.max(0, expiresAt - now);
export const isExpired = (expiresAt: number, now: number) => now >= expiresAt;

/** 9:05 → "09:05" */
export function formatCountdown(ms: number): string {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export interface SummaryLine {
  component: ComponentId;
  count: number;
  total: number;
  impact: string;
}

/** Özet: bileşenler adetleriyle, karşılıkları ve tutarları; kalan bütçe sonra bahçede kullanılabilir. */
export function summarize(items: readonly ComponentId[][], amount: number): { lines: SummaryLine[]; used: number; left: number } {
  const counts = new Map<ComponentId, number>();
  for (const c of items.flat()) counts.set(c, (counts.get(c) ?? 0) + 1);
  const lines = [...counts].map(([component, count]) => ({
    component,
    count,
    total: COMPONENT_BY_ID[component].price * count,
    impact: COMPONENT_BY_ID[component].impact,
  }));
  const used = spent(items.flat());
  return { lines, used, left: amount - used };
}
