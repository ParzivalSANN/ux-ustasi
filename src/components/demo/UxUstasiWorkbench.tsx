'use client';

import * as React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';

import { CanvasBuilder } from '@/components/demo/CanvasBuilder';
import { ClaudeBuddy } from '@/components/demo/ClaudeBuddy';
import { CriticReportPanel } from '@/components/demo/CriticReportPanel';
import { FullTransformedSiteView } from '@/components/demo/FullTransformedSiteView';
import { LivePlacementStage } from '@/components/demo/LivePlacementStage';
import { SiteAnalysisPanel } from '@/components/demo/SiteAnalysisPanel';
import {
  SourceTabs,
  TargetPageViewport,
  type ViewportSourceMode,
} from '@/components/demo/TargetPageViewport';
import { TracePlayerPanel } from '@/components/demo/TracePlayerPanel';
import {
  WorkflowStepper,
  type WorkflowStepNumber,
} from '@/components/demo/WorkflowStepper';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  buildNoInterventionRecording,
  buildSiteAnalysisFromPreset,
  buildSiteAnalysisFromProbe,
} from '@/lib/site-analysis';
import {
  buildAuditPayloadFromProbe,
  type UrlProbeResult,
} from '@/lib/url-probe';
import { validateContextJson } from '@/player/ndjson';
import { DEMO_PRESETS, type DemoPreset } from '@/player/presets';
import { deriveStageSnapshot } from '@/player/stage';
import { useTracePlayer } from '@/player/useTracePlayer';
import type { OrchMode, PagePlan, PlanMode } from '@/types/contracts';

function summarizeProvenanceCounts(page: PagePlan | null): {
  user: number;
  sample: number;
  sourceValid: number;
  sourceMissingCitation: number;
} {
  const counts = {
    user: 0,
    sample: 0,
    sourceValid: 0,
    sourceMissingCitation: 0,
  };
  if (!page) return counts;

  for (const sec of page.sections) {
    if (sec.d !== 'SELECT') continue;
    for (const val of Object.values(sec.slots)) {
      if (typeof val === 'object' && val !== null && 'provenance' in val) {
        const rec = val as unknown as Record<string, unknown>;
        if (rec.provenance === 'user') counts.user += 1;
        else if (rec.provenance === 'sample') counts.sample += 1;
        else if (rec.provenance === 'source') {
          const cit = rec.citation as Record<string, unknown> | undefined;
          if (
            cit &&
            typeof cit.url === 'string' &&
            typeof cit.accessed === 'string'
          ) {
            counts.sourceValid += 1;
          } else {
            counts.sourceMissingCitation += 1;
          }
        }
      }
    }
  }
  return counts;
}

export function UxUstasiWorkbench() {
  const initialPreset = DEMO_PRESETS[0]!;
  const [selectedPreset, setSelectedPreset] =
    React.useState<DemoPreset>(initialPreset);
  // intent: sistemin siteden ürettiği görev (kullanıcıya gösterilmez); userNote: kullanıcının ek isteği
  const [intent, setIntent] = React.useState(initialPreset.intent);
  const [userNote, setUserNote] = React.useState('');
  const withNote = (base: string) =>
    userNote.trim()
      ? `${base}

Kullanıcının ek isteği: ${userNote.trim()}`
      : base;
  const [mode, setMode] = React.useState<PlanMode>(initialPreset.mode);
  const [orchMode, setOrchMode] = React.useState<OrchMode>(
    initialPreset.orch_mode,
  );
  const [contextJson, setContextJson] = React.useState(
    initialPreset.contextJson,
  );
  const [showInlineDataEditor, setShowInlineDataEditor] = React.useState(false);
  const [submitWarning, setSubmitWarning] = React.useState<string | null>(null);

  // 3 Adımlı Akış: 1 Sayfa/Hedef -> 2 Canlı Yerleştirme ve Düzeltme -> 3 Sonuç ve Denetim
  const [currentStep, setCurrentStep] = React.useState<WorkflowStepNumber>(1);
  const [stepDirection, setStepDirection] = React.useState<1 | -1>(1);
  const [visitedSteps, setVisitedSteps] = React.useState<WorkflowStepNumber[]>([
    1,
  ]);
  const [showTechnicalDetails, setShowTechnicalDetails] = React.useState(false);

  // Adım 1: Hedef Sayfa / URL durumu
  const [urlInput, setUrlInput] = React.useState('');
  const [activeUrl, setActiveUrl] = React.useState<string | null>(null);
  const [viewportSource, setViewportSource] =
    React.useState<ViewportSourceMode>('internal');
  const [probeMessage, setProbeMessage] = React.useState<string | null>(null);
  const [probeTitle, setProbeTitle] = React.useState<string | null>(null);
  const [probeResult, setProbeResult] = React.useState<UrlProbeResult | null>(
    null,
  );
  const [isProbing, setIsProbing] = React.useState(false);
  const [sourceTab, setSourceTab] = React.useState<'url' | 'preset' | 'canvas'>('url');
  // Kendi sitem sekmesinde URL açılmadan analiz/kurulum gösterilmez
  const awaitingUrl = sourceTab === 'url' && !activeUrl;

  const player = useTracePlayer();
  const initializedRef = React.useRef(false);

  const jsonCheck = React.useMemo(
    () => validateContextJson(contextJson),
    [contextJson],
  );

  // 1. Adım detaylı site analizi (harici URL veya hazır örnek sayfa)
  const isExternalViewport =
    viewportSource === 'iframe' || viewportSource === 'fetched-html';
  const siteAnalysis = React.useMemo(() => {
    if (isExternalViewport && probeResult) {
      return buildSiteAnalysisFromProbe(probeResult);
    }
    return buildSiteAnalysisFromPreset(selectedPreset);
  }, [isExternalViewport, probeResult, selectedPreset]);

  const hasExternalDefiniteSlop = Boolean(
    isExternalViewport && siteAnalysis.hasDefiniteSlop,
  );

  // Tek doğruluk kaynağı: üst durum rozeti ve alt özet çubuğu aynı hesaptan gelir
  const stageSnapshot = React.useMemo(
    () =>
      deriveStageSnapshot(
        player.visibleEvents,
        player.state.page,
        player.state.criticReport,
        player.finished,
        player.state.error,
        hasExternalDefiniteSlop,
      ),
    [
      player.visibleEvents,
      player.state.page,
      player.state.criticReport,
      player.finished,
      player.state.error,
      hasExternalDefiniteSlop,
    ],
  );

  const auditSummary = stageSnapshot.auditSummary;

  const provenanceCounts = React.useMemo(
    () => summarizeProvenanceCounts(player.state.page),
    [player.state.page],
  );

  React.useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      player.loadRecording(initialPreset.recording);
    }
  }, [initialPreset, player]);

  const goToStep = (nextStep: WorkflowStepNumber) => {
    setStepDirection(nextStep >= currentStep ? 1 : -1);
    setCurrentStep(nextStep);
    setVisitedSteps((prev) =>
      prev.includes(nextStep) ? prev : [...prev, nextStep],
    );
  };

  const handleSelectPreset = (preset: DemoPreset) => {
    setSelectedPreset(preset);
    setIntent(preset.intent);
    setMode(preset.mode);
    setOrchMode(preset.orch_mode);
    setContextJson(preset.contextJson);
    setSubmitWarning(null);
    setActiveUrl(null);
    setViewportSource('internal');
    setProbeMessage(null);
    setProbeTitle(null);
    setProbeResult(null);
    player.loadRecording(preset.recording);
  };

  const switchToInternal = () => {
    setActiveUrl(null);
    setViewportSource('internal');
    setProbeMessage(null);
    setProbeTitle(null);
    setProbeResult(null);
    setIntent(selectedPreset.intent);
    setContextJson(selectedPreset.contextJson);
    setMode(selectedPreset.mode);
  };

  const handleOpenUrl = (normalizedUrl: string, probe: UrlProbeResult) => {
    const resolvedUrl = probe.finalUrl ?? normalizedUrl;
    setActiveUrl(resolvedUrl);
    setProbeTitle(probe.extracted?.title ?? probe.title ?? null);
    setProbeResult(probe);
    setSubmitWarning(null);

    if (probe.embeddable) {
      setViewportSource('iframe');
      setProbeMessage(null);
      const nextPayload = buildAuditPayloadFromProbe(probe);
      setIntent(nextPayload.intent);
      setContextJson(nextPayload.contextJson);
      setMode('page');
    } else if (probe.extracted && !probe.blockedByBotOrAccess) {
      setViewportSource('fetched-html');
      setProbeMessage(
        probe.reason ??
          'Iframe engellendi; sayfa içeriği sunucu üzerinden çekilip ayrıştırıldı.',
      );
      const nextPayload = buildAuditPayloadFromProbe(probe);
      setIntent(nextPayload.intent);
      setContextJson(nextPayload.contextJson);
      setMode('page');
    } else {
      setViewportSource('fallback-internal');
      setProbeMessage(
        probe.reason ??
          'Hedef adres açılamadı veya erişim engeli döndürdü; hazır sayfa görünümüne geçildi.',
      );
    }
  };

  const handleAuditExternalPage = () => {
    if (!probeResult) {
      startLiveBuild();
      return;
    }

    // Kesin slop yoksa ve kullanıcı ek istek yazmadıysa model çağrılmaz: sayfa olduğu gibi korunur
    const probeAnalysis = buildSiteAnalysisFromProbe(probeResult);
    if (!probeAnalysis.hasDefiniteSlop && !userNote.trim()) {
      setSubmitWarning(null);
      goToStep(2);
      player.loadRecording(buildNoInterventionRecording(probeAnalysis));
      return;
    }

    const nextPayload = buildAuditPayloadFromProbe(probeResult);
    const parsedCheck = validateContextJson(nextPayload.contextJson);
    setIntent(nextPayload.intent);
    setContextJson(nextPayload.contextJson);
    setMode('page');
    setSubmitWarning(null);
    goToStep(2);

    void player.runLiveStream({
      intent: withNote(nextPayload.intent),
      mode: 'page',
      orch_mode: orchMode,
      data: parsedCheck.ok ? parsedCheck.data : undefined,
      page_context: nextPayload.pageContext,
    });
  };

  const startLiveBuild = () => {
    if (intent.trim().length === 0) {
      setSubmitWarning('Lütfen kurmak istediğiniz sayfa veya bileşen hedefini yazın.');
      goToStep(1);
      return;
    }

    if (!jsonCheck.ok) {
      setSubmitWarning(
        'Örnek veri JSON alanında sözdizimi hatası var; lütfen düzeltin.',
      );
      setShowInlineDataEditor(true);
      goToStep(1);
      return;
    }

    if (activeUrl && probeResult) {
      handleAuditExternalPage();
      return;
    }

    setSubmitWarning(null);
    goToStep(2);

    const enrichedIntent =
      activeUrl && !intent.includes(activeUrl)
        ? `[Hedef Sayfa: ${activeUrl}${probeTitle ? ` (${probeTitle})` : ''}] ${intent}`
        : intent;

    void player.runLiveStream({
      intent: withNote(enrichedIntent),
      mode,
      orch_mode: orchMode,
      data: jsonCheck.data,
    });
  };

  const startSamplePlayback = () => {
    setSubmitWarning(null);
    goToStep(2);
    player.loadRecording(selectedPreset.recording);
  };

  const hasEvents = player.state.queue.length > 0;
  const isPlaying =
    player.state.status === 'playing' && !player.state.reducedMotion;
  const atEnd =
    player.state.cursor >= player.state.queue.length &&
    player.state.streamEnded;
  const hasAuditWarning =
    Boolean(player.state.error) || auditSummary.openIssueCount > 0;

  const stepVariants = player.state.reducedMotion
    ? {
        initial: { opacity: 1, x: 0 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 1, x: 0 },
      }
    : {
        initial: (dir: 1 | -1) => ({ opacity: 0, x: dir * 80, rotate: dir * 1.5, scale: 0.96, filter: 'blur(6px)' }),
        animate: { opacity: 1, x: 0, rotate: 0, scale: 1, filter: 'blur(0px)' },
        exit: (dir: 1 | -1) => ({ opacity: 0, x: dir * -80, rotate: dir * -1.5, scale: 0.96, filter: 'blur(6px)' }),
      };

  const stepTransition = player.state.reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 260, damping: 28 };

  return (
    <MotionConfig
      reducedMotion={player.state.reducedMotion ? 'always' : 'user'}
    >
      <div className="min-h-dvh text-[#1f1a17]">
        <a
          href="#workbench-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:border focus:border-[#e5d7c4] focus:bg-[#ffffff] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold"
        >
          Ana çalışma alanına atla
        </a>

        <header className="sticky top-0 z-30 border-b border-[#efe4d6] bg-white/80 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <ClaudeBuddy size={30} />
              <h1 className="m-0 text-xl font-extrabold tracking-tight text-[#1f1a17]">
                UX Ustası
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={auditSummary.statusBadgeVariant}>
                {auditSummary.statusBadgeLabel}
              </Badge>
            </div>
          </div>
        </header>

        <main
          id="workbench-main"
          className="mx-auto w-full max-w-[1680px] space-y-5 px-3 py-5 sm:px-6 lg:px-8 sm:py-6"
        >
          {/* Üst 3 Adımlı Ok (Chevron) Stepper */}
          <WorkflowStepper
            currentStep={currentStep}
            completedSteps={visitedSteps}
            reducedMotion={player.state.reducedMotion}
            hasWarningOnAudit={hasAuditWarning}
            onSelectStep={goToStep}
          />

          <AnimatePresence mode="wait" custom={stepDirection}>
            <motion.div
              key={currentStep}
              custom={stepDirection}
              variants={stepVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={stepTransition}
              data-active-step={currentStep}
            >
              {/* ADIM 1: SAYFA / HEDEF */}
              {currentStep === 1 && sourceTab === 'canvas' ? (
                <div className="space-y-4">
                  <SourceTabs
                    value={sourceTab}
                    onChange={(key) => {
                      setSourceTab(key);
                      if (key === 'preset' && viewportSource !== 'internal') {
                        switchToInternal();
                      }
                    }}
                  />
                  <CanvasBuilder
                    reducedMotion={player.state.reducedMotion}
                    onExit={() => setSourceTab('url')}
                  />
                </div>
              ) : currentStep === 1 ? (
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_auto_minmax(400px,1fr)] gap-5 items-start">
                  <TargetPageViewport
                    compactTargetOnly
                    selectedPreset={selectedPreset}
                    intent={intent}
                    urlInput={urlInput}
                    activeUrl={activeUrl}
                    viewportSource={viewportSource}
                    probeMessage={probeMessage}
                    probeTitle={probeTitle}
                    probeResult={probeResult}
                    isProbing={isProbing}
                    activeTab="target"
                    page={player.state.page}
                    criticReport={player.state.criticReport}
                    isStreaming={player.state.streamActive}
                    isFinished={player.finished}
                    visibleCount={player.visibleEvents.length}
                    totalCount={player.state.queue.length}
                    onActiveTabChange={() => {}}
                    onSelectPreset={handleSelectPreset}
                    onUrlInputChange={setUrlInput}
                    onOpenUrl={handleOpenUrl}
                    onFallbackToInternal={(reason) => {
                      setViewportSource('fallback-internal');
                      setProbeMessage(reason);
                    }}
                    onSwitchToInternal={switchToInternal}
                    onStartProbing={() => setIsProbing(true)}
                    onStopProbing={() => setIsProbing(false)}
                    onAuditExternalPage={handleAuditExternalPage}
                    sourceTab={sourceTab}
                    onSourceTabChange={setSourceTab}
                  />

                  {/* iki panel arası animasyonlu ok */}
                  <div
                    aria-hidden="true"
                    className="flex justify-center xl:sticky xl:top-[45vh] xl:self-start xl:pt-40"
                  >
                    <motion.div
                      animate={
                        player.state.reducedMotion ? undefined : { x: [0, 8, 0] }
                      }
                      transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="flex h-12 w-12 rotate-90 items-center justify-center rounded-full bg-[#d97757] text-white shadow-[0_10px_24px_-10px_rgba(181,83,47,0.9)] xl:rotate-0"
                    >
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </motion.div>
                  </div>

                  <section
                    aria-labelledby="step1-goal-heading"
                    className="drafting-sheet p-5 sm:p-6 space-y-4"
                  >
                    {/* Harici URL erişim/bot engeline takıldıysa bunu açıkça bildir */}
                    {viewportSource === 'fallback-internal' &&
                    probeResult?.blockedByBotOrAccess ? (
                      <div
                        role="status"
                        data-blocked-url-analysis-notice="true"
                        className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3.5 py-2.5 text-xs text-[#be123c] space-y-1"
                      >
                        <div className="font-bold">
                          Harici URL Analiz Edilemedi ({probeResult.host})
                        </div>
                        <p className="m-0 leading-relaxed">
                          {probeResult.reason ??
                            'Erişim veya bot koruması nedeniyle hedef adresin HTML içeriği çekilemedi.'}{' '}
                          Aşağıda yedek olarak seçili hazır sayfanın analizi
                          gösteriliyor.
                        </p>
                      </div>
                    ) : null}

                    {/* 1. Aşama: Detaylı Site Analizi ve Kesin Slop Raporu */}
                    {awaitingUrl ? (
                      <div
                        data-site-analysis-awaiting="true"
                        className="rounded-3xl border-2 border-dashed border-[#e5d7c4] bg-[#fff8ef] p-5 text-center space-y-1"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#6f655c]">
                          Analiz
                        </div>
                        <p className="m-0 text-sm font-bold text-[#1f1a17]">
                          {isProbing ? 'Site taranıyor…' : 'Site açılınca burada slop analizi görünecek'}
                        </p>
                      </div>
                    ) : (
                      <SiteAnalysisPanel
                        analysis={siteAnalysis}
                        isProbing={isProbing}
                      />
                    )}

                    <div className="space-y-1 border-t border-[#efe4d6] pt-3.5">
                      <h2
                        id="step1-goal-heading"
                        className="text-base sm:text-lg font-bold text-[#1f1a17] m-0"
                      >
                        Ne yapalım?
                      </h2>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="step1-goal-textarea"
                        className="block text-xs font-bold text-[#1f1a17]"
                      >
                        Ekstra isteğin (isteğe bağlı)
                      </label>
                      <textarea
                        id="step1-goal-textarea"
                        rows={7}
                        value={userNote}
                        onChange={(e) => {
                          setSubmitWarning(null);
                          setUserNote(e.target.value);
                        }}
                        placeholder={`${siteAnalysis.siteName} zaten analiz edildi. Ek bir isteğin varsa yaz…
örn. CTA butonlarını daha belirgin yap, fiyat bölümünü sadeleştir.`}
                        className="w-full min-h-[180px] resize-y rounded-2xl border border-[#e5d7c4] bg-[#fff8ef] px-4 py-3 text-[15px] leading-relaxed text-[#1f1a17] placeholder:text-[#a89c90] focus:border-[#d97757]"
                      />
                    </div>

                    {/* İsteğe Bağlı Örnek Veri Düzenleyici */}
                    <div className="rounded-2xl bg-[#fff8ef] px-3.5 py-2 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#6f655c]">
                          Örnek veri
                        </span>
                        <Button
                          variant="outline"
                          size="compact"
                          aria-expanded={showInlineDataEditor}
                          onClick={() =>
                            setShowInlineDataEditor((prev) => !prev)
                          }
                        >
                          {showInlineDataEditor ? 'Gizle' : 'Düzenle'}
                        </Button>
                      </div>

                      {showInlineDataEditor ? (
                        <textarea
                          id="step1-context-json"
                          aria-label="Örnek veri JSON"
                          rows={5}
                          spellCheck={false}
                          value={contextJson}
                          onChange={(e) => {
                            setSubmitWarning(null);
                            setContextJson(e.target.value);
                          }}
                          aria-invalid={!jsonCheck.ok}
                          className={`font-tech-mono w-full rounded-xl border px-3 py-2 text-xs leading-relaxed text-[#1f1a17] ${
                            !jsonCheck.ok
                              ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                              : 'border-[#e5d7c4] bg-[#ffffff]'
                          }`}
                        />
                      ) : null}

                      {!jsonCheck.ok ? (
                        <p
                          role="alert"
                          className="m-0 text-xs font-medium text-[#be123c]"
                        >
                          {jsonCheck.error}
                        </p>
                      ) : null}
                    </div>

                    {submitWarning ? (
                      <p
                        role="alert"
                        className="m-0 border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3.5 py-2.5 text-xs font-medium text-[#be123c]"
                      >
                        {submitWarning}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#efe4d6] pt-4">
                      <div className="flex flex-wrap gap-2.5">
                        <Button
                          variant="primary"
                          disabled={player.state.streamActive || !jsonCheck.ok || awaitingUrl}
                          onClick={startLiveBuild}
                        >
                          {player.state.streamActive
                            ? 'Kuruluyor...'
                            : 'Sayfayı Kur'}
                        </Button>
                        <Button
                          variant="outline"
                          disabled={player.state.streamActive}
                          onClick={startSamplePlayback}
                        >
                          Örneği Oynat
                        </Button>
                      </div>

                      <Button variant="subtle" onClick={() => goToStep(2)}>
                        İleri →
                      </Button>
                    </div>
                  </section>
                </div>
              ) : null}

              {/* ADIM 2: CANLI YERLEŞTİRME VE DÜZELTME */}
              {currentStep === 2 ? (
                <section
                  aria-labelledby="step-2-heading"
                  className="drafting-sheet p-5 sm:p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#efe4d6] pb-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <h2
                        id="step-2-heading"
                        className="text-lg sm:text-xl font-bold text-[#1f1a17] m-0"
                      >
                        Canlı yerleştirme
                      </h2>
                      <p className="text-sm text-[#6f655c] m-0 line-clamp-1">
                        {siteAnalysis.siteName}
                        {userNote.trim() ? ` · “${userNote.trim()}”` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Button
                        variant="primary"
                        size="compact"
                        disabled={player.state.streamActive || !jsonCheck.ok || awaitingUrl}
                        onClick={startLiveBuild}
                      >
                        {player.state.streamActive
                          ? 'Kuruluyor...'
                          : 'Sayfayı Kur'}
                      </Button>
                      <Button
                        variant="outline"
                        size="compact"
                        disabled={player.state.streamActive}
                        onClick={startSamplePlayback}
                      >
                        Örneği Oynat
                      </Button>
                    </div>
                  </div>

                  {/* Taşmasız Oynatıcı Kontrolleri */}
                  <div className="rounded-2xl bg-[#fff8ef] px-3.5 py-3">
                    {player.state.reducedMotion ? (
                      <p
                        role="status"
                        className="m-0 text-xs font-medium text-[#1f1a17]"
                      >
                        Azaltılmış hareket: sonuç doğrudan gösteriliyor.
                      </p>
                    ) : (
                      <div
                        role="toolbar"
                        aria-label="Canlı yerleştirme oynatıcı kontrolleri"
                        className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2"
                      >
                        <Button
                          variant="primary"
                          size="compact"
                          disabled={!hasEvents && !player.state.streamActive}
                          onClick={isPlaying ? player.pause : player.play}
                          aria-pressed={isPlaying}
                          className="w-full sm:w-auto"
                        >
                          {isPlaying ? 'Duraklat' : 'Oynat'}
                        </Button>

                        <Button
                          variant="outline"
                          size="compact"
                          disabled={!hasEvents || atEnd}
                          onClick={player.stepForward}
                          className="w-full sm:w-auto"
                        >
                          Adım İleri
                        </Button>

                        <div
                          role="group"
                          aria-label="Oynatma hızı"
                          className="inline-flex w-full sm:w-auto justify-center rounded-xl border border-[#e5d7c4] bg-[#ffffff] p-0.5"
                        >
                          {([1, 2] as const).map((spd) => {
                            const active = player.state.speed === spd;
                            return (
                              <button
                                key={spd}
                                type="button"
                                aria-pressed={active}
                                onClick={() => player.setSpeed(spd)}
                                className={`font-tech-mono flex-1 sm:flex-initial min-h-[38px] sm:min-h-[32px] min-w-[40px] rounded-full px-2.5 text-xs font-semibold transition-colors ${
                                  active
                                    ? 'bg-[#1f1a17] text-[#fff8ef]'
                                    : 'text-[#1f1a17] hover:bg-[#f7efe4]'
                                }`}
                              >
                                {spd}x
                              </button>
                            );
                          })}
                        </div>

                        <Button
                          variant="subtle"
                          size="compact"
                          disabled={!hasEvents || atEnd}
                          onClick={player.skipToEnd}
                          className="w-full sm:w-auto"
                        >
                          Atla
                        </Button>

                        <Button
                          variant="subtle"
                          size="compact"
                          disabled={!hasEvents}
                          onClick={player.replay}
                          className="col-span-2 sm:col-span-1 w-full sm:w-auto"
                        >
                          Baştan Oynat
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Canlı Sahne: (1) Hedef Sayfa | (Orta) Yeşil/Kırmızı Deneme Matrisi | (2) Sayfa Üzerinde Canlı Müdahale */}
                  <LivePlacementStage
                    visibleEvents={player.visibleEvents}
                    totalEvents={player.state.queue.length}
                    page={player.state.page}
                    criticReport={player.state.criticReport}
                    isPlaybackComplete={player.finished}
                    reducedMotion={player.state.reducedMotion}
                    isStreaming={player.state.streamActive}
                    errorMessage={player.state.error}
                    targetPreset={selectedPreset}
                    activeUrl={activeUrl}
                    viewportSource={viewportSource}
                    probeTitle={probeTitle}
                    probeResult={probeResult}
                    siteAnalysis={siteAnalysis}
                    onRetryLive={startLiveBuild}
                    onPlaySample={startSamplePlayback}
                    onViewFullSite={() => goToStep(3)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#efe4d6] pt-4">
                    <Button variant="subtle" onClick={() => goToStep(1)}>
                      ← Geri
                    </Button>
                    <Button variant="primary" onClick={() => goToStep(3)}>
                      Sonucu Gör →
                    </Button>
                  </div>
                </section>
              ) : null}

              {/* ADIM 3: SONUÇ VE DENETİM */}
              {currentStep === 3 ? (
                <section
                  aria-labelledby="step-3-heading"
                  className="drafting-sheet p-5 sm:p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#efe4d6] pb-4">
                    <div className="space-y-1 min-w-0">
                      <h2
                        id="step-3-heading"
                        className="text-lg sm:text-xl font-bold text-[#1f1a17] m-0"
                      >
                        Yeni site hazır
                      </h2>
                      <p className="text-sm text-[#6f655c] m-0">
                        {auditSummary.summarySentence}
                      </p>
                    </div>

                    <Badge variant={auditSummary.statusBadgeVariant}>
                      {auditSummary.statusBadgeLabel}
                    </Badge>
                  </div>

                  {/* Bağlamsal Model Hatası Kartı */}
                  {player.state.error ? (
                    <div
                      role="alert"
                      data-contextual-audit-error="true"
                      className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] p-4 space-y-2.5 text-sm text-[#be123c]"
                    >
                      <div className="font-bold">Model Yanıt Durumu</div>
                      <p className="m-0 text-xs sm:text-sm break-words">
                        {player.state.error}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="warning"
                          size="compact"
                          onClick={startLiveBuild}
                        >
                          Tekrar Dene
                        </Button>
                        <Button
                          variant="outline"
                          size="compact"
                          onClick={startSamplePlayback}
                        >
                          Örneği Oynat
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {/* Tek Kaynaklı Denetim ve Veri Kökeni Özeti */}
                  <dl className="grid grid-cols-2 md:grid-cols-4 gap-3.5 m-0">
                    <div className="rounded-2xl bg-[#fff8ef] px-4 py-3.5 space-y-1">
                      <dt className="text-xs text-[#6f655c]">
                        Kontrol Edilen Kural
                      </dt>
                      <dd className="m-0 text-xl font-bold tabular-nums text-[#1f1a17]">
                        {auditSummary.checkedRuleCount}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-[#fff8ef] px-4 py-3.5 space-y-1">
                      <dt className="text-xs text-[#6f655c]">Onarılan Alan</dt>
                      <dd className="m-0 text-xl font-bold tabular-nums text-[#1f1a17]">
                        {auditSummary.repairedFieldCount}
                      </dd>
                    </div>
                    <div
                      className={`border px-4 py-3.5 space-y-1 ${
                        auditSummary.openIssueCount > 0
                          ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                          : 'border-[#efe4d6] bg-[#fff8ef]'
                      }`}
                    >
                      <dt
                        className={`text-xs ${
                          auditSummary.openIssueCount > 0
                            ? 'text-[#be123c] font-semibold'
                            : 'text-[#6f655c]'
                        }`}
                      >
                        Açık Sorun
                      </dt>
                      <dd
                        className={`m-0 text-xl font-bold tabular-nums ${
                          auditSummary.openIssueCount > 0
                            ? 'text-[#be123c]'
                            : 'text-[#1f1a17]'
                        }`}
                      >
                        {auditSummary.openIssueCount}
                      </dd>
                    </div>
                    <div className="rounded-2xl bg-[#fff8ef] px-4 py-3.5 space-y-1">
                      <dt className="text-xs text-[#6f655c]">
                        Veri Kökeni (K / Ö / Kaynak)
                      </dt>
                      <dd className="m-0 text-lg font-bold tabular-nums text-[#1f1a17]">
                        {provenanceCounts.user} / {provenanceCounts.sample} /{' '}
                        {provenanceCounts.sourceValid}
                        {provenanceCounts.sourceMissingCitation > 0 ? (
                          <span className="ml-1.5 text-xs text-[#be123c]">
                            ({provenanceCounts.sourceMissingCitation} atıf
                            eksik)
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  </dl>

                  {/* Değişmiş Sitenin Tam Hali (Nihai Sayfa Görünümü + Önce/Sonra Karşılaştırma) */}
                  <div
                    data-final-page-preview="true"
                    className="space-y-3 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-[#1f1a17] m-0">
                        Sitenin yeni hali
                      </h3>
                    </div>
                    <FullTransformedSiteView
                      preset={selectedPreset}
                      page={player.state.page}
                      activeUrl={activeUrl}
                      viewportSource={viewportSource}
                      probeTitle={probeTitle}
                      probeResult={probeResult}
                      siteAnalysis={siteAnalysis}
                      isCleanNoIntervention={auditSummary.isCleanNoIntervention}
                    />
                  </div>

                  {/* İsteğe Bağlı Açılan Teknik detay */}
                  <div className="border border-[#efe4d6] bg-[#fff8ef] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-[#1f1a17] m-0">
                          Ham Teknik Detay ve JSON
                        </h3>
                      </div>
                      <Button
                        variant="outline"
                        size="compact"
                        aria-expanded={showTechnicalDetails}
                        onClick={() => setShowTechnicalDetails((prev) => !prev)}
                      >
                        {showTechnicalDetails ? 'Gizle' : 'Aç'}
                      </Button>
                    </div>

                    {showTechnicalDetails ? (
                      <div className="space-y-4 border-t border-[#efe4d6] pt-4">
                        <CriticReportPanel
                          page={player.state.page}
                          criticReport={player.state.criticReport}
                        />

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                          <div className="border border-[#efe4d6] bg-[#ffffff] p-4 space-y-3 min-w-0">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label
                                  htmlFor="audit-mode-select"
                                  className="block text-xs font-semibold text-[#1f1a17]"
                                >
                                  Plan kipi (
                                  <code className="font-tech-mono">mode</code>)
                                </label>
                                <Select
                                  value={mode}
                                  onValueChange={(val) =>
                                    setMode(val as PlanMode)
                                  }
                                >
                                  <SelectTrigger id="audit-mode-select">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="single">
                                      single (Tek bölüm)
                                    </SelectItem>
                                    <SelectItem value="page">
                                      page (Çok bölümlü)
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className="space-y-1">
                                <label
                                  htmlFor="audit-orch-select"
                                  className="block text-xs font-semibold text-[#1f1a17]"
                                >
                                  Denetim kipi (
                                  <code className="font-tech-mono">
                                    orch_mode
                                  </code>
                                  )
                                </label>
                                <Select
                                  value={orchMode}
                                  onValueChange={(val) =>
                                    setOrchMode(val as OrchMode)
                                  }
                                >
                                  <SelectTrigger id="audit-orch-select">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="strict">
                                      strict (Sıkı)
                                    </SelectItem>
                                    <SelectItem value="balanced">
                                      balanced (Dengeli)
                                    </SelectItem>
                                    <SelectItem value="audit">
                                      audit (İzleme)
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            {player.state.page ? (
                              <pre className="font-tech-mono max-h-72 overflow-auto border border-[#efe4d6] bg-[#fff8ef] p-3 text-[11px] leading-relaxed text-[#1f1a17] m-0">
                                {JSON.stringify(
                                  {
                                    page_status: player.state.page.page_status,
                                    model: player.state.page.model,
                                    sections: player.state.page.sections,
                                    unresolved: player.state.page.unresolved,
                                  },
                                  null,
                                  2,
                                )}
                              </pre>
                            ) : null}
                          </div>

                          <TracePlayerPanel
                            state={player.state}
                            visibleEvents={player.visibleEvents}
                            onPlay={player.play}
                            onPause={player.pause}
                            onStepForward={player.stepForward}
                            onSetSpeed={player.setSpeed}
                            onSkipToEnd={player.skipToEnd}
                            onReplay={player.replay}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#efe4d6] pt-4">
                    <Button variant="subtle" onClick={() => goToStep(2)}>
                      ← Geri
                    </Button>
                    <Button variant="primary" onClick={() => goToStep(1)}>
                      Yeni Site Dene
                    </Button>
                  </div>
                </section>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
}
