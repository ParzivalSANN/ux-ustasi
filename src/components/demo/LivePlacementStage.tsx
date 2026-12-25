'use client';

import * as React from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  MotionConfig,
  motion,
} from 'framer-motion';

import { ClaudeBuddy } from '@/components/demo/ClaudeBuddy';
import { NoFitPlate } from '@/components/catalog/NoFitPlate';
import {
  SectionRenderer,
  type HighlightSlotInfo,
} from '@/components/catalog/SectionRenderer';
import {
  TargetPagePreview,
  type PreviewSourceMode,
} from '@/components/demo/TargetPagePreview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { SiteAnalysisSummary } from '@/lib/site-analysis';
import type { UrlProbeResult } from '@/lib/url-probe';
import { DEMO_PRESETS, type DemoPreset } from '@/player/presets';
import {
  deriveComponentCompatibility,
  deriveStageSnapshot,
  formatSlotLabelTr,
  type StageSectionItem,
} from '@/player/stage';
import type { CriticReport, PagePlan, TraceEvent } from '@/types/contracts';

export interface LivePlacementStageProps {
  visibleEvents: TraceEvent[];
  totalEvents: number;
  page: PagePlan | null;
  criticReport?: CriticReport | null;
  isPlaybackComplete?: boolean;
  reducedMotion: boolean;
  isStreaming: boolean;
  errorMessage?: string | null;
  targetPreset?: DemoPreset;
  activeUrl?: string | null;
  viewportSource?: PreviewSourceMode;
  probeTitle?: string | null;
  probeResult?: UrlProbeResult | null;
  siteAnalysis?: SiteAnalysisSummary | null;
  onRetryLive?: () => void;
  onPlaySample?: () => void;
  onViewFullSite?: () => void;
}

function getPhaseBadge(item: StageSectionItem): {
  label: string;
  variant: 'neutral' | 'solid' | 'dashed' | 'framed' | 'warning';
} {
  switch (item.phase) {
    case 'violation':
      return { label: 'İhlal İşaretlendi', variant: 'warning' };
    case 'repaired':
      return { label: 'Onarıldı', variant: 'framed' };
    case 'fallback':
      return { label: 'Güvenli Varsayılan', variant: 'solid' };
    case 'verified':
      return { label: 'Doğrulandı', variant: 'solid' };
    case 'filled':
      return { label: 'Alan Bağlandı', variant: 'framed' };
    case 'no_fit':
      return { label: 'Katalogda Yok', variant: 'dashed' };
    default:
      return { label: 'Eşleşti', variant: 'neutral' };
  }
}

function buildHighlightSlot(
  item: StageSectionItem,
  reducedMotion: boolean,
): HighlightSlotInfo | undefined {
  if (item.phase === 'violation' && item.violationSlot) {
    return {
      slot: item.violationSlot,
      status: 'violation',
      note: item.violationMessage ?? 'Bu alanda kural ihlali tespit edildi.',
      beforeValue: item.beforeValue,
      reducedMotion,
    };
  }
  if (
    (item.phase === 'repaired' || item.phase === 'fallback') &&
    item.repairedSlot
  ) {
    return {
      slot: item.repairedSlot,
      status: item.phase,
      note: item.repairNote ?? 'Kurala göre onarıldı.',
      beforeValue: item.beforeValue,
      afterValue: item.afterValue,
      reducedMotion,
    };
  }
  return undefined;
}

/**
 * İhlal adımında kullanıcının sayfa yüzeyinde hatalı metni gerçekten görebilmesi için
 * ilgili copy slotuna geçici olarak beforeValue değerini uygular; onarım adımında yeni değer oturur.
 */
function resolveDisplayDecision(
  item: StageSectionItem,
): StageSectionItem['decision'] {
  if (!item.decision || item.decision.d !== 'SELECT') {
    return item.decision;
  }
  if (
    item.phase === 'violation' &&
    item.violationSlot &&
    typeof item.beforeValue === 'string'
  ) {
    return {
      ...item.decision,
      slots: {
        ...item.decision.slots,
        [item.violationSlot]: item.beforeValue,
      },
    };
  }
  return item.decision;
}

export function LivePlacementStage({
  visibleEvents,
  totalEvents,
  page,
  criticReport = null,
  isPlaybackComplete = false,
  reducedMotion,
  isStreaming,
  errorMessage,
  targetPreset,
  activeUrl = null,
  viewportSource = 'internal',
  probeTitle = null,
  probeResult = null,
  siteAnalysis = null,
  onRetryLive,
  onPlaySample,
  onViewFullSite,
}: LivePlacementStageProps) {
  const activePreset = targetPreset ?? DEMO_PRESETS[0]!;
  const isExternalActive =
    viewportSource === 'iframe' || viewportSource === 'fetched-html';
  const activeCanvasBrand = isExternalActive
    ? probeResult?.host || probeTitle || 'Harici Sayfa'
    : activePreset.targetPage.brandName;
  const activeCanvasUrl = isExternalActive
    ? probeResult?.finalUrl ?? activeUrl ?? activePreset.targetPage.internalPath
    : activePreset.targetPage.internalPath;
  const hasError = Boolean(errorMessage);
  const hasExternalDefiniteSlop = Boolean(
    isExternalActive && siteAnalysis?.hasDefiniteSlop,
  );

  const snapshot = React.useMemo(
    () =>
      deriveStageSnapshot(
        visibleEvents,
        page,
        criticReport,
        isPlaybackComplete,
        errorMessage ?? null,
        hasExternalDefiniteSlop,
      ),
    [
      visibleEvents,
      page,
      criticReport,
      isPlaybackComplete,
      errorMessage,
      hasExternalDefiniteSlop,
    ],
  );

  const compatibility = React.useMemo(
    () => deriveComponentCompatibility(snapshot),
    [snapshot],
  );

  const springTransition = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 310, damping: 30 };


  const effectiveTotal = Math.max(totalEvents, visibleEvents.length);
  const isCompletedRun =
    !hasError &&
    (isPlaybackComplete ||
      (effectiveTotal > 0 &&
        visibleEvents.length >= effectiveTotal &&
        !isStreaming));

  const isCleanNoIntervention = snapshot.auditSummary.isCleanNoIntervention;

  // Claude taşıyıcı: yeni bölümler raftan sayfaya sırtta taşınır, inince görünür olur
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [delivered, setDelivered] = React.useState<Set<string>>(
    () => new Set(snapshot.sections.map((s) => s.section_id)),
  );
  const [trip, setTrip] = React.useState<{
    id: string;
    label: string;
    worried: boolean;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const deliver = React.useCallback((id: string) => {
    setDelivered((prev) => new Set(prev).add(id));
  }, []);

  const nextPending = reducedMotion
    ? undefined
    : snapshot.sections.find((s) => !delivered.has(s.section_id));

  React.useEffect(() => {
    // Baştan oynatıldıysa teslimat kaydını sıfırla
    if (snapshot.sections.length === 0 && delivered.size > 0) {
      setDelivered(new Set());
      setTrip(null);
    }
  }, [snapshot.sections.length, delivered.size]);

  React.useEffect(() => {
    if (trip || !nextPending) return;
    const root = stageRef.current;
    const from =
      (nextPending.component &&
        root?.querySelector(
          `[data-shelf-item="${CSS.escape(nextPending.component)}"]`,
        )) ||
      root?.querySelector('[data-stage-panel="matrix"]');
    const to = root?.querySelector(
      `[data-stage-section="${CSS.escape(nextPending.section_id)}"]`,
    );
    if (!root || !from || !to) {
      deliver(nextPending.section_id);
      return;
    }
    const r = root.getBoundingClientRect();
    const f = from.getBoundingClientRect();
    const t = to.getBoundingClientRect();
    setTrip({
      id: nextPending.section_id,
      label:
        nextPending.phase === 'no_fit'
          ? 'Katalogda yok?'
          : nextPending.componentLabel ?? 'Bileşen',
      worried: nextPending.phase === 'no_fit',
      x0: f.left - r.left + f.width / 2,
      y0: f.top - r.top,
      x1: t.left - r.left + Math.min(t.width / 2, 160),
      y1: t.top - r.top,
    });
  }, [trip, nextPending, deliver]);

  const isShown = (id: string) => reducedMotion || delivered.has(id);
  const landing = (id: string) =>
    isShown(id)
      ? { opacity: 1, scale: 1, y: 0, filter: 'grayscale(0)' }
      : { opacity: 0.18, scale: 0.97, y: 0, filter: 'grayscale(1)' };

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <LayoutGroup id="ux-ustasi-live-stage">
        <div className="space-y-4 min-w-0" data-live-stage="true">
          {/* 1. Adımdan Gelen Site Analizi ve Kesin Slop Tespiti Özeti */}
          {siteAnalysis ? (
            <div
              data-step1-analysis-handoff="true"
              className={`rounded-2xl border px-4 py-3 space-y-2 text-xs ${
                siteAnalysis.hasDefiniteSlop
                  ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]/80 text-[#1f1a17]'
                  : 'border-[#047857] bg-[#ecfdf5]/75 text-[#065f46]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      siteAnalysis.hasDefiniteSlop
                        ? 'bg-[#be123c] text-[#ffffff]'
                        : 'bg-[#047857] text-[#fff8ef]'
                    }`}
                  >
                    Analizden
                  </span>
                  <span className="font-bold text-xs sm:text-sm">
                    {siteAnalysis.headline}
                  </span>
                </div>
                <span className="text-[11px] font-medium opacity-85">
                  {siteAnalysis.metrics.sectionCount} bölüm ·{' '}
                  {siteAnalysis.metrics.wordCount} kelime tarandı
                </span>
              </div>

              {siteAnalysis.findings.length > 0 ? (
                <ul className="m-0 flex flex-wrap gap-1.5 p-0 list-none">
                  {siteAnalysis.findings.slice(0, 4).map((finding) => (
                    <li
                      key={finding.id}
                      title={finding.evidence}
                      className="flex items-center gap-1.5 rounded-full border border-[#fda4af] bg-white py-1 pl-1 pr-3 text-[11px] text-[#1f1a17]"
                    >
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          finding.severity === 'definite'
                            ? 'bg-[#be123c] text-[#ffffff]'
                            : 'bg-[#f7efe4] text-[#6f655c]'
                        }`}
                      >
                        {finding.severity === 'definite'
                          ? 'Kesin Slop'
                          : 'Gözlem'}
                      </span>
                      <span className="font-semibold break-words">
                        {finding.title}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-xs">
                  {siteAnalysis.nextStepBrief}
                </p>
              )}
            </div>
          ) : null}

          {/* Canlı Adım Anlatım Şeridi */}
          <div
            role="status"
            aria-live={reducedMotion ? 'off' : 'polite'}
            data-stage-top-status="true"
            className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <ClaudeBuddy
                size={46}
                walking={Boolean(trip) || (isStreaming && !isCompletedRun)}
                mood={
                  hasError || snapshot.activeStepType === 'violation'
                    ? 'worried'
                    : 'happy'
                }
              />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={snapshot.activeStepLabel}
                  initial={{ opacity: 0, x: -8, scale: 0.95 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  className={`min-w-0 rounded-2xl rounded-bl-sm border px-3.5 py-2 font-medium leading-snug break-words shadow-sm ${
                    hasError || snapshot.activeStepType === 'violation'
                      ? 'border-[#fda4af] bg-[#fff1f2] text-[#be123c]'
                      : isCleanNoIntervention
                        ? 'border-[#a7f3d0] bg-[#ecfdf5] text-[#065f46]'
                        : 'border-[#efe4d6] bg-white text-[#1f1a17]'
                  }`}
                >
                  {snapshot.activeStepLabel}
                </motion.span>
              </AnimatePresence>
            </div>
            <Badge
              data-step-counter="true"
              variant={
                hasError || snapshot.activeStepType === 'violation'
                  ? 'warning'
                  : isCompletedRun
                    ? 'solid'
                    : 'framed'
              }
            >
              <span>
                {hasError
                  ? effectiveTotal > 0
                    ? `Durdu (${visibleEvents.length} / ${effectiveTotal})`
                    : 'Durdu'
                  : isCompletedRun
                    ? `Tamamlandı (${effectiveTotal} / ${effectiveTotal})`
                    : `Adım ${visibleEvents.length} / ${effectiveTotal}`}
              </span>
            </Badge>
          </div>

          {/* 3 Bölgeli Ana Sahne: (1) Hedef Sayfa | (Orta) Yeşil/Kırmızı Uygunluk Matrisi | (2) Sayfa Üzerinde Canlı Müdahale */}
          <div
            ref={stageRef}
            className="relative grid grid-cols-1 xl:grid-cols-[minmax(0,1.05fr)_minmax(240px,280px)_minmax(0,1.25fr)] gap-4 items-start"
          >
            <AnimatePresence>
              {trip ? (
                <motion.div
                  key={trip.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-0 z-40"
                  initial={{ x: trip.x0 - 24, y: trip.y0 - 48, opacity: 0, scale: 0.5 }}
                  animate={{
                    x: [trip.x0 - 24, (trip.x0 + trip.x1) / 2 - 24, trip.x1 - 24],
                    y: [trip.y0 - 48, Math.min(trip.y0, trip.y1) - 110, trip.y1 - 48],
                    opacity: 1,
                    scale: 1,
                  }}
                  exit={{ opacity: 0, scale: 0.5, y: trip.y1 - 90, transition: { duration: 0.25 } }}
                  transition={{ duration: 1.4, ease: 'easeInOut', opacity: { duration: 0.2 }, scale: { duration: 0.2 } }}
                  onAnimationComplete={() => {
                    deliver(trip.id);
                    setTrip(null);
                  }}
                >
                  <ClaudeBuddy
                    walking
                    carrying={trip.label}
                    mood={trip.worried ? 'worried' : 'happy'}
                    facing={trip.x1 >= trip.x0 ? 1 : -1}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
            {/* 1. BÖLGE: HEDEF SAYFA (ÖZGÜN DURUM) */}
            <section
              aria-labelledby="stage-panel-1-heading"
              data-stage-panel="target"
              className="rounded-3xl border border-[#efe4d6] bg-white p-3.5 space-y-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#efe4d6] pb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-tech-mono inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1f1a17] text-[11px] font-bold text-[#fff8ef]">
                    1
                  </span>
                  <h3
                    id="stage-panel-1-heading"
                    className="text-sm font-bold text-[#1f1a17] m-0"
                  >
                    Önce
                  </h3>
                </div>
              </div>

              <TargetPagePreview
                preset={activePreset}
                activeUrl={activeUrl}
                viewportSource={viewportSource}
                probeTitle={probeTitle}
                probeResult={probeResult}
                size="compact"
              />
            </section>

            {/* ORTA BÖLGE: YEŞİL / KIRMIZI BİLEŞEN UYGUNLUK MATRİSİ */}
            <aside
              aria-labelledby="catalog-shelf-heading"
              data-stage-panel="matrix"
              className="rounded-3xl border border-[#efe4d6] bg-white p-3.5 space-y-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#efe4d6] pb-2">
                <h3
                  id="catalog-shelf-heading"
                  className="text-sm font-bold text-[#1f1a17] m-0"
                >
                  Bileşen rafı
                </h3>
                <span className="text-[11px] font-semibold tabular-nums text-[#6f655c]">
                  {compatibility.compatible.length} uygun /{' '}
                  {compatibility.incompatible.length} değil
                </span>
              </div>

              <div data-catalog-shelf="true" className="space-y-3 min-w-0">
                {/* Yeşil Grup: Uygun / Eşleşen Bileşenler */}
                <div
                  data-compatibility-group="compatible"
                  className="space-y-1.5 min-w-0"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#065f46]">
                    <span>Uygun Bileşenler</span>
                    <span className="tabular-nums">
                      {compatibility.compatible.length}
                    </span>
                  </div>

                  {compatibility.compatible.length === 0 ? (
                    <div className="border border-dashed border-[#efe4d6] bg-[#ffffff] px-2.5 py-2 text-[11px] text-[#6f655c]">
                      Eşleşme bekleniyor...
                    </div>
                  ) : (
                    <ul className="space-y-1.5 p-0 m-0 list-none">
                      {compatibility.compatible.map((row) => (
                        <li
                          key={row.id}
                          data-shelf-item={row.id}
                          data-shelf-state={row.placed ? 'placed' : 'candidate'}
                          data-compatibility-status="compatible"
                          data-trial-state={row.trialState}
                          className="min-w-0"
                        >
                          <motion.div
                            whileHover={reducedMotion ? undefined : { x: 3 }}
                            className={`flex items-center justify-between gap-1.5 border-[1.5px] px-2.5 py-1.5 text-xs ${
                              row.trialState === 'rejected'
                                ? 'border-[#6ee7b7] bg-[#fff8ef] text-[#6f655c]'
                                : 'border-[#047857] bg-[#ecfdf5] text-[#065f46]'
                            }`}
                          >
                            <span className="font-semibold leading-snug break-words min-w-0">
                              {row.name}
                              {row.trialScore !== undefined ? (
                                <span className="font-tech-mono ml-1 text-[10px] font-normal opacity-80">
                                  (uyum:{row.trialScore})
                                </span>
                              ) : null}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                row.trialState === 'rejected'
                                  ? 'bg-[#f7efe4] text-[#6f655c]'
                                  : row.trialState === 'testing'
                                    ? 'bg-[#1f1a17] text-[#fff8ef]'
                                    : 'bg-[#047857] text-[#fff8ef]'
                              }`}
                            >
                              {row.reasonLabel}
                            </span>
                          </motion.div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Kırmızı / İkaz Grubu: Katalog Dışı (NO_FIT) + Uygun Olmayan Bileşenler */}
                <div
                  data-compatibility-group="incompatible"
                  className="space-y-1.5 min-w-0 border-t border-[#efe4d6] pt-2.5"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#be123c]">
                    <span>Uygun Değil / Katalog Dışı</span>
                    <span className="tabular-nums">
                      {compatibility.incompatible.length +
                        compatibility.missingCapabilities.length}
                    </span>
                  </div>

                  <ul className="space-y-1.5 p-0 m-0 list-none">
                    {compatibility.missingCapabilities.map((missingCap) => (
                      <li
                        key={`missing-${missingCap}`}
                        data-compatibility-status="missing"
                        className="flex items-center justify-between gap-1.5 border-[1.5px] border-dashed border-[#fb7185] bg-[#fff1f2] px-2.5 py-1.5 text-xs text-[#be123c]"
                      >
                        <code className="font-tech-mono text-[11px] font-semibold break-all min-w-0">
                          {missingCap}
                        </code>
                        <span className="shrink-0 rounded-full bg-[#be123c] px-1.5 py-0.5 text-[10px] font-semibold text-[#ffffff]">
                          Katalog Dışı
                        </span>
                      </li>
                    ))}

                    {compatibility.incompatible.map((row) => (
                      <li
                        key={row.id}
                        data-shelf-item={row.id}
                        data-shelf-state="idle"
                        data-compatibility-status="incompatible"
                        className="flex items-center justify-between gap-1.5 border border-[#fda4af] bg-[#fff1f2]/65 px-2.5 py-1.5 text-xs text-[#9f1239]"
                      >
                        <span className="font-medium leading-snug break-words min-w-0">
                          {row.name}
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold">
                          Uygun Değil
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </aside>

            {/* 2. BÖLGE: DOĞRUDAN SAYFA ÜZERİNDE CANLI MÜDAHALE (SLOP YOKSA DOKUNULMAZ) */}
            <section
              aria-labelledby="live-layout-heading"
              data-stage-panel="live-fix"
              className="rounded-3xl border border-[#efe4d6] bg-white p-3.5 sm:p-4 space-y-3.5 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe4d6] pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-tech-mono inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1f1a17] text-[11px] font-bold text-[#fff8ef]">
                    2
                  </span>
                  <div className="space-y-0.5 min-w-0">
                    <h3
                      id="live-layout-heading"
                      className="text-sm font-bold text-[#1f1a17] m-0"
                    >
                      Canlı sayfa
                    </h3>
                  </div>
                </div>
              </div>

              {/* Bağlamsal Model Yanıt Durumu Kartı */}
              {errorMessage ? (
                <div
                  role="alert"
                  data-contextual-model-error="true"
                  className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] p-4 space-y-3 text-sm text-[#be123c]"
                >
                  <div className="space-y-1">
                    <div className="font-bold">Model Yanıt Durumu</div>
                    <p className="m-0 text-xs sm:text-sm leading-relaxed break-words">
                      {errorMessage}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {onRetryLive ? (
                      <Button
                        variant="warning"
                        size="compact"
                        onClick={onRetryLive}
                      >
                        Tekrar Dene
                      </Button>
                    ) : null}
                    {onPlaySample ? (
                      <Button
                        variant="outline"
                        size="compact"
                        onClick={onPlaySample}
                      >
                        Hazır Örneği Oynat
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* SLOP / İHLAL YOKSA: SAYFAYA DOKUNMA, ÖZGÜN SAYFAYI OLDUĞU GİBİ KORU */}
              {!hasError && isCleanNoIntervention ? (
                <div
                  data-clean-no-intervention="true"
                  className="space-y-3 min-w-0"
                >
                  <div
                    role="status"
                    className="border-[1.5px] border-[#047857] bg-[#ecfdf5] px-3.5 py-3 text-xs sm:text-sm text-[#065f46] space-y-1"
                  >
                    <div className="font-bold">
                      Sayfa temiz, dokunmadım ✨
                    </div>
                  </div>

                  <TargetPagePreview
                    preset={activePreset}
                    activeUrl={activeUrl}
                    viewportSource={viewportSource}
                    probeTitle={probeTitle}
                    probeResult={probeResult}
                    size="expanded"
                    untouchedVerified
                  />
                </div>
              ) : snapshot.sections.length === 0 ? (
                hasError ? null : (
                  <div className="border border-dashed border-[#efe4d6] bg-[#fff8ef] px-4 py-10 text-center space-y-1.5">
                    <p className="text-sm font-semibold text-[#1f1a17] m-0">
                      {isStreaming
                        ? 'Claude rafı karıştırıyor…'
                        : 'Oynat’a bas, Claude işe başlasın'}
                    </p>
                  </div>
                )
              ) : (
                /* SORUN / ONARIM / NO_FIT VARSA: DOĞRUDAN SAYFA ÇERÇEVESİ İÇİNDE YERİNDE MÜDAHALE */
                <div
                  data-in-place-page-canvas="true"
                  className="overflow-hidden rounded-2xl border border-[#efe4d6] bg-[#fff8ef] min-w-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe4d6] bg-[#f7efe4] px-3.5 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-[#1f1a17]">
                        {activeCanvasBrand} · Canlı Sayfa Yüzeyi
                      </span>
                      <span
                        data-trial-verdict-pill="true"
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          snapshot.hasLiveViolation
                            ? 'bg-[#be123c] text-[#ffffff]'
                            : isCompletedRun
                              ? 'bg-[#047857] text-[#fff8ef]'
                              : 'bg-[#1f1a17] text-[#fff8ef]'
                        }`}
                      >
                        {snapshot.hasLiveViolation
                          ? 'Deneme: İhlal düzeltiliyor'
                          : isCompletedRun
                            ? 'Karar: Daha iyi bileşen yerleştirildi'
                            : 'Deneme: Bileşen test ediliyor'}
                      </span>
                    </div>
                    <code className="font-tech-mono text-[11px] text-[#6f655c] break-all">
                      {activeCanvasUrl}
                    </code>
                  </div>

                  <div className="p-3.5 sm:p-4 space-y-4 min-w-0">
                    <AnimatePresence initial={false}>
                      {snapshot.sections.map((item) => {
                        const badge = getPhaseBadge(item);
                        const highlightSlot = buildHighlightSlot(
                          item,
                          reducedMotion,
                        );
                        const displayDecision = resolveDisplayDecision(item);

                        if (item.phase === 'no_fit') {
                          const noFitDecision =
                            item.decision && item.decision.d === 'NO_FIT'
                              ? item.decision
                              : {
                                  section_id: item.section_id,
                                  intent: page?.intent ?? '',
                                  d: 'NO_FIT' as const,
                                  missing: item.missing ?? [],
                                  reason: item.statusText,
                                };

                          return (
                            <motion.div
                              key={item.section_id}
                              layout={!reducedMotion}
                              initial={false}
                              animate={landing(item.section_id)}
                              transition={springTransition}
                              data-stage-section={item.section_id}
                              data-stage-phase="no_fit"
                              data-changed-region-surround="no_fit"
                              className={`space-y-2 border-2 border-dashed border-[#fb7185] bg-[#fff1f2]/85 p-3 ring-2 ring-[#fb7185]/15 ${
                                reducedMotion
                                  ? 'transition-none'
                                  : 'transition-all duration-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span
                                  data-region-change-tag="no_fit"
                                  className="inline-flex items-center rounded-full bg-[#be123c] px-2 py-0.5 font-semibold text-[#ffffff]"
                                >
                                  Katalog Dışı Bölge
                                </span>
                              </div>
                              <NoFitPlate decision={noFitDecision} />
                            </motion.div>
                          );
                        }

                        const isViolation = item.phase === 'violation';
                        const isRepaired =
                          item.phase === 'repaired' ||
                          item.phase === 'fallback';
                        const isVerifiedUpgrade =
                          item.phase === 'verified' && !isCleanNoIntervention;
                        const changedFieldLabel = formatSlotLabelTr(
                          isViolation ? item.violationSlot : item.repairedSlot,
                        );

                        return (
                          <motion.div
                            key={item.section_id}
                            layout={!reducedMotion}
                            initial={false}
                            animate={landing(item.section_id)}
                            transition={springTransition}
                            data-stage-section={item.section_id}
                            data-stage-phase={item.phase}
                            data-changed-region-surround={
                              isViolation
                                ? 'violation'
                                : isRepaired
                                  ? item.phase
                                  : isVerifiedUpgrade
                                    ? 'verified'
                                    : undefined
                            }
                            className={`space-y-2.5 min-w-0 ${
                              reducedMotion
                                ? 'transition-none'
                                : 'transition-all duration-200'
                            } ${
                              isViolation
                                ? 'border-2 border-dashed border-[#fb7185] border-l-4 border-l-[#be123c] bg-[#fff1f2] p-3.5 sm:p-4 ring-4 ring-[#fb7185]/15'
                                : isRepaired || isVerifiedUpgrade
                                  ? 'border-2 border-[#047857] border-l-4 border-l-[#047857] bg-[#d1fae5] p-3.5 sm:p-4 ring-4 ring-[#047857]/15'
                                  : 'border border-[#efe4d6] bg-[#ffffff] p-3 sm:p-3.5'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="text-xs sm:text-sm font-bold text-[#1f1a17]">
                                  {item.componentLabel ?? 'Bileşen'}
                                </span>
                                <Badge variant={badge.variant}>
                                  {badge.label}
                                </Badge>
                              </div>

                              {isViolation ? (
                                <div
                                  data-region-change-tag="violation"
                                  className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                >
                                  <span className="inline-flex items-center rounded-full bg-[#be123c] px-2 py-0.5 font-semibold text-[#ffffff]">
                                    İhlal Bölgesi
                                  </span>
                                  {changedFieldLabel ? (
                                    <span className="font-semibold text-[#be123c]">
                                      {changedFieldLabel} düzeltme bekliyor
                                    </span>
                                  ) : null}
                                </div>
                              ) : isRepaired ? (
                                <div
                                  data-region-change-tag={item.phase}
                                  className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                >
                                  <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 font-semibold text-[#fff8ef]">
                                    Önce → Yeni
                                  </span>
                                  <span className="inline-flex items-center rounded-full border border-[#047857] bg-[#ffffff] px-2 py-0.5 font-semibold text-[#065f46]">
                                    {item.phase === 'fallback'
                                      ? 'Güvenli Varsayılan'
                                      : 'Onarıldı'}
                                  </span>
                                  {changedFieldLabel ? (
                                    <span className="font-medium text-[#065f46]">
                                      {changedFieldLabel} yerinde güncellendi
                                    </span>
                                  ) : null}
                                </div>
                              ) : isVerifiedUpgrade ? (
                                <div
                                  data-region-change-tag="verified"
                                  className="flex flex-wrap items-center gap-1.5 text-[11px]"
                                >
                                  <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 font-semibold text-[#fff8ef]">
                                    Daha İyi · Yerleştirildi
                                  </span>
                                  <span className="font-medium text-[#065f46]">
                                    10/10 kural doğrulandı
                                  </span>
                                </div>
                              ) : null}
                            </div>

                            {/* Yalnızca belirli bir kart alanına bağlanamayan ihlallerde yedek uyarı göster */}
                            {isViolation &&
                            item.violationMessage &&
                            !highlightSlot ? (
                              <div
                                role="alert"
                                data-live-violation="true"
                                className="border-[1.5px] border-[#fb7185] bg-[#ffffff] px-3.5 py-2.5 text-xs text-[#be123c] space-y-1"
                              >
                                <div className="font-bold">
                                  Düzeltme gereken alan
                                </div>
                                <p className="m-0 leading-relaxed break-words">
                                  {item.violationMessage}
                                </p>
                              </div>
                            ) : null}

                            {displayDecision &&
                            displayDecision.d === 'SELECT' &&
                            item.phase !== 'selected' ? (
                              <SectionRenderer
                                decision={displayDecision}
                                highlightSlot={highlightSlot}
                              />
                            ) : (
                              <div className="border border-dashed border-[#047857] bg-[#ecfdf5]/60 px-4 py-4 text-xs text-[#065f46]">
                                {item.componentLabel ?? 'Bileşen'} sayfa
                                yüzeyinde eşleştirildi; alanlar denetleniyor...
                              </div>
                            )}
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Tutarlı Alt Özet Çubuğu (üst durum mesajıyla tek kaynaktan beslenir) */}
          <div
            data-consistent-summary-bar="true"
            className={`flex flex-wrap items-center justify-between gap-3 border px-4 py-3 text-xs ${
              hasError || snapshot.auditSummary.openIssueCount > 0
                ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2] text-[#be123c]'
                : isCleanNoIntervention
                  ? 'border-[1.5px] border-[#047857] bg-[#ecfdf5] text-[#065f46]'
                  : 'border-[#efe4d6] bg-[#fff8ef] text-[#1f1a17]'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Badge variant={snapshot.auditSummary.statusBadgeVariant}>
                {snapshot.auditSummary.statusBadgeLabel}
              </Badge>
              <span className="font-medium break-words">
                {snapshot.auditSummary.summarySentence}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold tabular-nums">
              <span>
                Kontrol edilen kural: {snapshot.auditSummary.checkedRuleCount}
              </span>
              <span>
                Onarılan alan: {snapshot.auditSummary.repairedFieldCount}
              </span>
              <span>
                Açık sorun: {snapshot.auditSummary.openIssueCount}
              </span>
              {isCompletedRun && !hasError && onViewFullSite ? (
                <Button
                  type="button"
                  variant="primary"
                  size="compact"
                  onClick={onViewFullSite}
                >
                  Değişmiş Sitenin Tam Halini Gör
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
