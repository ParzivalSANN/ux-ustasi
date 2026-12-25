/** Bağışın süreç zaman çizelgesi: Bağış alındı → Kuruma aktarıldı → Harcandı → Kanıt yüklendi (saf fonksiyonlar). */

export const DONATION_STEPS = ['received', 'transferred', 'spent', 'proof'] as const;
export type DonationStep = (typeof DONATION_STEPS)[number];

export interface Proof {
  kind: 'photo' | 'invoice';
  url: string;
  caption: string;
}

export interface TimelineEntry {
  step: DonationStep;
  /** ISO tarih */
  at: string;
  proof?: Proof;
}

export type AdvanceProblem = 'OUT_OF_ORDER' | 'DATE_BEFORE_PREVIOUS' | 'PROOF_REQUIRED' | 'ALREADY_DONE' | 'BAD_DATE';
export type AdvanceResult = { ok: true; timeline: TimelineEntry[] } | { ok: false; problem: AdvanceProblem };

export function currentStep(timeline: readonly TimelineEntry[]): DonationStep | null {
  return timeline.at(-1)?.step ?? null;
}

export function nextStep(timeline: readonly TimelineEntry[]): DonationStep | null {
  return DONATION_STEPS[timeline.length] ?? null;
}

/**
 * Bir sonraki adıma geçiş: adım atlanamaz, geri gidilemez, tarih bir öncekinden önce olamaz,
 * "Kanıt yüklendi" adımı fotoğraf ya da fatura ister.
 */
export function advanceTimeline(timeline: readonly TimelineEntry[], step: DonationStep, at: string, proof?: Proof): AdvanceResult {
  const expected = nextStep(timeline);
  if (expected === null || timeline.some((e) => e.step === step)) return { ok: false, problem: 'ALREADY_DONE' };
  if (step !== expected) return { ok: false, problem: 'OUT_OF_ORDER' };
  const t = Date.parse(at);
  if (Number.isNaN(t)) return { ok: false, problem: 'BAD_DATE' };
  const prev = timeline.at(-1);
  if (prev && t < Date.parse(prev.at)) return { ok: false, problem: 'DATE_BEFORE_PREVIOUS' };
  if (step === 'proof' && (!proof || !proof.url)) return { ok: false, problem: 'PROOF_REQUIRED' };
  return { ok: true, timeline: [...timeline, step === 'proof' ? { step, at, proof } : { step, at }] };
}

/** Örnek kanıt görseli (public/patili/ornek-kanit.svg); gerçek yüklemeler admin panelinden gelecek. */
export const SAMPLE_PROOF: Proof = { kind: 'photo', url: '/patili/ornek-kanit.svg', caption: 'Örnek kanıt fotoğrafı' };
