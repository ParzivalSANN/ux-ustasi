import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { NoFitPlate } from '@/components/catalog/NoFitPlate';
import { ProvenanceTag } from '@/components/catalog/ProvenanceTag';
import { SectionRenderer } from '@/components/catalog/SectionRenderer';
import { ContextInputPanel } from '@/components/demo/ContextInputPanel';
import { FullTransformedSiteView } from '@/components/demo/FullTransformedSiteView';
import { LivePlacementStage } from '@/components/demo/LivePlacementStage';
import { SiteAnalysisPanel } from '@/components/demo/SiteAnalysisPanel';
import { StudioControlPanel } from '@/components/demo/StudioControlPanel';
import { TargetPageViewport } from '@/components/demo/TargetPageViewport';
import { TracePlayerPanel } from '@/components/demo/TracePlayerPanel';
import { UxUstasiWorkbench } from '@/components/demo/UxUstasiWorkbench';
import {
  WORKFLOW_STEPS,
  WorkflowStepper,
} from '@/components/demo/WorkflowStepper';
import { buildSiteAnalysisFromPreset } from '@/lib/site-analysis';
import { computeProgressDerived } from '@/orch/validators';
import { createInitialPlayerState, tracePlayerReducer } from '@/player/engine';
import { DEMO_PRESETS } from '@/player/presets';
import type { SectionDecision } from '@/types/contracts';

describe('UI Render Layer, Target Page Viewport & Trace Player Components', () => {
  it('differentiates provenance by shape and text (user solid, sample dashed, source framed + citation, missing citation warning)', () => {
    const userHtml = renderToStaticMarkup(
      React.createElement(ProvenanceTag, {
        raw: { value: 156, provenance: 'user' },
        slotPath: 'slots.current',
      }),
    );
    assert.match(userHtml, /data-provenance="user"/);
    assert.match(userHtml, /bg-\[#ecfdf5\]/);
    assert.match(userHtml, /Kullanıcı verisi/);

    const sampleHtml = renderToStaticMarkup(
      React.createElement(ProvenanceTag, {
        raw: { value: 100, provenance: 'sample' },
      }),
    );
    assert.match(sampleHtml, /data-provenance="sample"/);
    assert.match(sampleHtml, /border-dashed/);
    assert.match(sampleHtml, /Örnek veri/);

    const sourceHtml = renderToStaticMarkup(
      React.createElement(ProvenanceTag, {
        raw: {
          value: 1850,
          provenance: 'source',
          citation: {
            url: 'https://eticaret.gov.tr/istatistikler',
            accessed: '2026-12-15',
          },
        },
      }),
    );
    assert.match(sourceHtml, /data-provenance="source"/);
    assert.match(sourceHtml, /eticaret\.gov\.tr/);
    assert.match(sourceHtml, /erişim: 2026-12-15/);

    const missingCitationHtml = renderToStaticMarkup(
      React.createElement(ProvenanceTag, {
        raw: { value: 420, provenance: 'source' },
        slotPath: 'slots.current',
      }),
    );
    assert.match(
      missingCitationHtml,
      /data-provenance="source-missing-citation"/,
    );
    assert.match(missingCitationHtml, /#be123c/);
    assert.match(missingCitationHtml, /Atıf eksik/);
  });

  it('renders NO_FIT sections with dashed border, technical hatching, and missing capabilities', () => {
    const html = renderToStaticMarkup(
      React.createElement(NoFitPlate, {
        decision: {
          section_id: 'sec_2',
          intent: 'Masa planı seçici',
          d: 'NO_FIT',
          missing: ['InteractiveSeatMap', 'CalendarBookingPicker'],
          reason: 'Katalogda masa planı veya takvim seçicisi bulunmuyor.',
        },
      }),
    );

    assert.match(html, /data-decision="NO_FIT"/);
    assert.match(html, /border-dashed/);
    assert.match(html, /no-fit-hatch/);
    assert.match(html, /InteractiveSeatMap/);
    assert.match(html, /CalendarBookingPicker/);
  });

  it('renders ProgressTrackCard overflow clamped at 100% visually while preserving percent=130 and overflow=true', () => {
    const decision: SectionDecision = {
      section_id: 'sec_ov',
      intent: 'Hedef aşımı',
      d: 'SELECT',
      component: 'ProgressTrackCard',
      reason: 'İlerleme kartı',
      slots: {
        title: 'Satış Hedefi',
        unit_label: 'müşteri',
        overflow_badge_label: 'Hedef Aşıldı',
        current: { value: 156, provenance: 'user' },
        target: { value: 120, provenance: 'user' },
      },
      derived: computeProgressDerived(156, 120),
    };

    const html = renderToStaticMarkup(
      React.createElement(SectionRenderer, { decision }),
    );

    assert.match(html, /aria-valuenow="100"/);
    assert.match(html, /width:100%/);
    assert.match(html, /%130/);
    assert.match(html, /data-overflow="true"/);
    assert.match(html, /Hedef Aşıldı/);
    assert.match(html, /Gerçekleşen/);
    assert.match(html, /İlerleme Çubuğu/);
    assert.equal(html.includes('slots.current'), false);
    assert.equal(html.includes('slots.target'), false);
    assert.equal(html.includes('bar_percent'), false);
  });

  it('renders TargetPageViewport in iframe mode and falls back cleanly to internal page view when blocked', () => {
    const preset = DEMO_PRESETS[2]!;
    const baseProps = {
      selectedPreset: preset,
      intent: preset.intent,
      urlInput: 'https://example.com',
      activeUrl: 'https://example.com',
      probeTitle: 'Example Domain',
      isProbing: false,
      activeTab: 'target' as const,
      page: preset.recording.page,
      criticReport: preset.recording.criticReport,
      isStreaming: false,
      isFinished: true,
      visibleCount: preset.recording.trace.length,
      totalCount: preset.recording.trace.length,
      onActiveTabChange: () => {},
      onSelectPreset: () => {},
      onUrlInputChange: () => {},
      onOpenUrl: () => {},
      onFallbackToInternal: () => {},
      onSwitchToInternal: () => {},
      onStartProbing: () => {},
      onStopProbing: () => {},
    };

    const iframeHtml = renderToStaticMarkup(
      React.createElement(TargetPageViewport, {
        ...baseProps,
        viewportSource: 'iframe',
        probeMessage: null,
      }),
    );
    assert.match(iframeHtml, /<iframe/);
    assert.match(iframeHtml, /https:\/\/example\.com/);
    assert.match(iframeHtml, /Canlı iframe/);

    const fallbackHtml = renderToStaticMarkup(
      React.createElement(TargetPageViewport, {
        ...baseProps,
        viewportSource: 'fallback-internal',
        probeMessage:
          'Hedef site X-Frame-Options (SAMEORIGIN) başlığı ile iframe yerleşimini engelliyor.',
      }),
    );
    assert.equal(fallbackHtml.includes('<iframe'), false);
    assert.match(fallbackHtml, /data-viewport-fallback="true"/);
    assert.match(fallbackHtml, /data-target-view="internal"/);
    assert.match(fallbackHtml, /X-Frame-Options/);

    // Iframe engellendiğinde sunucudan çekilen HTML içeriği hazır senaryoyla karışmadan gösterilir ve "Bu Sayfayı Denetle" sunulur
    const fetchedHtml = renderToStaticMarkup(
      React.createElement(TargetPageViewport, {
        ...baseProps,
        compactTargetOnly: true,
        viewportSource: 'fetched-html',
        probeMessage:
          'Hedef site X-Frame-Options (SAMEORIGIN) başlığı ile iframe yerleşimini engelliyor. Sayfa içeriği sunucu üzerinden güvenle çekilip ayrıştırıldı.',
        probeResult: {
          url: 'https://ornek-rota.com/',
          finalUrl: 'https://ornek-rota.com/',
          host: 'ornek-rota.com',
          embeddable: false,
          sourceKind: 'fetched-html',
          title: 'Çocuğunuzun Güvenli Rotası',
          extracted: {
            title: 'Çocuğunuzun Güvenli Rotası',
            description: 'Okul ve servis rotaları için veli takip ekranı.',
            sections: [
              {
                tag: 'H1',
                heading: 'Anlık Rota Takibi',
                excerpt: 'Güzergah ve durak bilgileri tek ekranda.',
              },
            ],
            links: [
              { text: 'Rotalar', href: 'https://ornek-rota.com/rotalar' },
            ],
            wordCount: 84,
            uxSignals: ['1 görselde açıklayıcı alt metin (alt) eksik veya boş.'],
            extractedAt: '2026-12-15',
          },
        },
        onAuditExternalPage: () => {},
      }),
    );
    assert.match(fetchedHtml, /data-target-view="fetched-html"/);
    assert.match(fetchedHtml, /Kaynak: Çekilen URL İçeriği/);
    assert.match(fetchedHtml, /Çocuğunuzun Güvenli Rotası/);
    assert.match(fetchedHtml, /Anlık Rota Takibi/);
    assert.match(fetchedHtml, /Bu Sayfayı Denetle/);
    assert.equal(
      fetchedHtml.includes(preset.targetPage.pageTitle),
      false,
      'Çekilen URL görünümünde seçili hazır senaryo başlığı karışmamalı',
    );
  });

  it('shows inline warning and disables submit in StudioControlPanel and ContextInputPanel when JSON is malformed', () => {
    const preset = DEMO_PRESETS[0]!;
    const playerState = tracePlayerReducer(createInitialPlayerState(false), {
      type: 'LOAD_RESULT',
      page: preset.recording.page,
      criticReport: preset.recording.criticReport,
      trace: preset.recording.trace,
    });

    const studioHtml = renderToStaticMarkup(
      React.createElement(StudioControlPanel, {
        activePreset: preset,
        activeUrl: null,
        intent: preset.intent,
        mode: 'single',
        orchMode: 'strict',
        contextJson: '{ bozuk json',
        playerState,
        visibleEvents: preset.recording.trace.slice(0, 2),
        onIntentChange: () => {},
        onModeChange: () => {},
        onOrchModeChange: () => {},
        onContextJsonChange: () => {},
        onRunLive: () => {},
        onPlayPresetRecording: () => {},
        onPlay: () => {},
        onPause: () => {},
        onStepForward: () => {},
        onSetSpeed: () => {},
        onSkipToEnd: () => {},
        onReplay: () => {},
      }),
    );

    assert.match(studioHtml, /UX Ustası Denetim ve Kurgu Paneli/);
    assert.match(studioHtml, /role="alert"/);
    assert.match(studioHtml, /Geçersiz JSON sözdizimi/);
    assert.match(studioHtml, /disabled=""/);
    assert.match(studioHtml, /Baştan Oynat/);

    const legacyHtml = renderToStaticMarkup(
      React.createElement(ContextInputPanel, {
        selectedPresetId: preset.id,
        intent: preset.intent,
        mode: 'single',
        orchMode: 'strict',
        contextJson: '{ bozuk json',
        isStreaming: false,
        onSelectPreset: () => {},
        onIntentChange: () => {},
        onModeChange: () => {},
        onOrchModeChange: () => {},
        onContextJsonChange: () => {},
        onRunLive: () => {},
        onPlayPresetRecording: () => {},
      }),
    );
    assert.match(legacyHtml, /role="alert"/);
  });

  it('renders full transport controls normally and static step list under prefers-reduced-motion', () => {
    const rec = DEMO_PRESETS[0]!.recording;

    const normalState = tracePlayerReducer(createInitialPlayerState(false), {
      type: 'LOAD_RESULT',
      page: rec.page,
      criticReport: rec.criticReport,
      trace: rec.trace,
    });

    const normalHtml = renderToStaticMarkup(
      React.createElement(TracePlayerPanel, {
        state: normalState,
        visibleEvents: rec.trace.slice(0, 2),
        onPlay: () => {},
        onPause: () => {},
        onStepForward: () => {},
        onSetSpeed: () => {},
        onSkipToEnd: () => {},
        onReplay: () => {},
      }),
    );

    assert.match(normalHtml, /Duraklat/);
    assert.match(normalHtml, /Adım İleri/);
    assert.match(normalHtml, /1x/);
    assert.match(normalHtml, /2x/);
    assert.match(normalHtml, /Atla/);
    assert.match(normalHtml, /Baştan Oynat/);

    const reducedState = tracePlayerReducer(createInitialPlayerState(true), {
      type: 'LOAD_RESULT',
      page: rec.page,
      criticReport: rec.criticReport,
      trace: rec.trace,
    });

    const reducedHtml = renderToStaticMarkup(
      React.createElement(TracePlayerPanel, {
        state: reducedState,
        visibleEvents: rec.trace,
        onPlay: () => {},
        onPause: () => {},
        onStepForward: () => {},
        onSetSpeed: () => {},
        onSkipToEnd: () => {},
        onReplay: () => {},
      }),
    );

    assert.match(reducedHtml, /Azaltılmış hareket tercihi etkin/);
    assert.equal(reducedHtml.includes('trace-step-animate'), false);
    assert.match(reducedHtml, /7\/7/);
  });

  it('renders LivePlacementStage shelf (11 components), live violation callout, repaired state, and NO_FIT gap plate', () => {
    const overflowRec = DEMO_PRESETS[0]!.recording;

    // İhlal adımında (5. olay) hatalı metin doğrudan bileşen kartının içinde ikaz çerçevesiyle görünür (tekrarlı üst kutu yok)
    const violationHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: overflowRec.trace.slice(0, 5),
        totalEvents: overflowRec.trace.length,
        page: overflowRec.page,
        reducedMotion: false,
        isStreaming: false,
      }),
    );
    assert.match(violationHtml, /data-catalog-shelf="true"/);
    assert.match(
      violationHtml,
      /data-shelf-item="ProgressTrackCard" data-shelf-state="placed"/,
    );
    assert.match(violationHtml, /data-highlighted-field="title"/);
    assert.match(violationHtml, /data-highlight-status="violation"/);
    assert.match(violationHtml, /data-changed-region-surround="violation"/);
    assert.match(violationHtml, /data-region-change-tag="violation"/);
    assert.match(violationHtml, /İhlal Bölgesi/);
    assert.match(violationHtml, /bar_percent Çeyreklik Müşteri Hedefi/);
    assert.equal(violationHtml.includes('data-live-violation="true"'), false);

    // Onarım adımında (6. olay) önceki değer + Onarıldı rozeti + yeni başlık doğrudan kart alanının içinde TEK yerde görünür ve bölgenin çevresi belirgin çerçevelenir
    const repairedHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: overflowRec.trace.slice(0, 6),
        totalEvents: overflowRec.trace.length,
        page: overflowRec.page,
        criticReport: overflowRec.criticReport,
        isPlaybackComplete: false,
        reducedMotion: true,
        isStreaming: false,
      }),
    );
    assert.equal(repairedHtml.includes('data-live-repaired="true"'), false);
    assert.match(repairedHtml, /data-changed-region-surround="repaired"/);
    assert.match(repairedHtml, /data-region-change-tag="repaired"/);
    assert.match(repairedHtml, /Önce → Yeni/);
    assert.match(repairedHtml, /transition-none/);
    assert.match(repairedHtml, /data-highlighted-field="title"/);
    assert.match(repairedHtml, /data-highlight-status="repaired"/);
    assert.match(repairedHtml, /data-repair-diff="true"/);
    assert.equal(
      (repairedHtml.match(/Önce:/g) ?? []).length,
      1,
      'Önce: ifadesi tekrarlanmadan yalnızca onarılan kart alanında tek kez görünmeli',
    );
    assert.match(repairedHtml, /bar_percent Çeyreklik Müşteri Hedefi/);
    assert.match(repairedHtml, /Çeyreklik Yeni Müşteri Hedefi/);
    assert.match(repairedHtml, /Onarıldı/);
    assert.match(repairedHtml, /Adım 6 \/ 7/);
    assert.match(repairedHtml, /data-consistent-summary-bar="true"/);
    assert.match(repairedHtml, /Onarılan alan: 1/);
    assert.match(repairedHtml, /%130/);
    assert.match(repairedHtml, /aria-valuenow="100"/);

    // Tüm olaylar tamamlandığında sayaç açıkça "Tamamlandı (Y / Y)" gösterir
    const completedHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: overflowRec.trace,
        totalEvents: overflowRec.trace.length,
        page: overflowRec.page,
        criticReport: overflowRec.criticReport,
        isPlaybackComplete: true,
        reducedMotion: true,
        isStreaming: false,
      }),
    );
    assert.match(completedHtml, /Tamamlandı \(7 \/ 7\)/);

    // NO_FIT senaryosunda kesik çizgili eksik bölüm görünür
    const noFitRec = DEMO_PRESETS[2]!.recording;
    const noFitHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: noFitRec.trace,
        totalEvents: noFitRec.trace.length,
        page: noFitRec.page,
        reducedMotion: true,
        isStreaming: false,
      }),
    );
    assert.match(noFitHtml, /data-stage-phase="no_fit"/);
    assert.match(noFitHtml, /InteractiveSeatMap/);

    // Bağlamsal model hatası kartı sahne içinde görünür ve "Tamamlandı" / "Yerleştiriliyor" / boş kutuyla çelişmez
    const errorHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: overflowRec.trace.slice(0, 1),
        totalEvents: 1,
        page: null,
        reducedMotion: true,
        isStreaming: false,
        errorMessage: 'Karar/onarım modeli şu anda yanıt veremedi.',
        onRetryLive: () => {},
        onPlaySample: () => {},
      }),
    );
    assert.match(errorHtml, /data-contextual-model-error="true"/);
    assert.match(errorHtml, /Model Yanıt Durumu/);
    assert.match(errorHtml, /Model Yanıt Vermedi/);
    assert.match(errorHtml, /Durdu \(1 \/ 1\)/);
    assert.match(errorHtml, /Tekrar Dene/);
    assert.match(errorHtml, /Hazır Örneği Oynat/);
    assert.equal(errorHtml.includes('Tamamlandı (1 / 1)'), false);
    assert.equal(errorHtml.includes('Yerleştiriliyor'), false);
    assert.equal(errorHtml.includes('Sayfa yerleşimi hazır bekliyor'), false);

    // 3 bölgeli düzen (1: Hedef Sayfa | Orta: Yeşil/Kırmızı Matris | 2: Sayfa Üzerinde Canlı Müdahale) ve temiz sayfa kuralı
    const miniRotaPreset = DEMO_PRESETS.find((p) => p.id === 'minirota-clean')!;
    const cleanHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: miniRotaPreset.recording.trace,
        totalEvents: miniRotaPreset.recording.trace.length,
        page: miniRotaPreset.recording.page,
        criticReport: miniRotaPreset.recording.criticReport,
        isPlaybackComplete: true,
        reducedMotion: true,
        isStreaming: false,
        targetPreset: miniRotaPreset,
      }),
    );
    assert.match(cleanHtml, /data-stage-panel="target"/);
    assert.match(cleanHtml, /data-stage-panel="matrix"/);
    assert.match(cleanHtml, /data-stage-panel="live-fix"/);
    assert.match(cleanHtml, /data-compatibility-group="compatible"/);
    assert.match(cleanHtml, /data-compatibility-group="incompatible"/);
    assert.match(cleanHtml, /data-compatibility-status="compatible"/);
    assert.match(cleanHtml, /data-compatibility-status="incompatible"/);
    assert.match(cleanHtml, /data-clean-no-intervention="true"/);
    assert.match(cleanHtml, /data-untouched-verified="true"/);
    assert.match(
      cleanHtml,
      /Sayfa temiz — slop\/ihlal tespit edilmedi, sayfaya müdahale edilmedi/,
    );
    assert.equal(
      cleanHtml.includes('data-in-place-page-canvas="true"'),
      false,
      'Temiz sayfada yeni müdahale tuvali uydurulmamalı',
    );
    assert.equal(
      cleanHtml.includes('data-changed-region-surround='),
      false,
      'Temiz sayfada çevre vurgu çerçevesi gösterilmemeli',
    );

    // NO_FIT senaryosunda eksik yetenekler matriste kırmızı Katalog Dışı olarak işaretlenir
    assert.match(noFitHtml, /data-compatibility-status="missing"/);
    assert.match(noFitHtml, /Katalog Dışı/);
  });

  it('renders 3-step WorkflowStepper where only steps before currentStep are completed', () => {
    assert.equal(WORKFLOW_STEPS.length, 3);

    // completedSteps [1, 2, 3] geçilse bile currentStep=2 iken yalnız Adım 1 completed, Adım 2 current, Adım 3 upcoming olmalı
    const stepperHtml = renderToStaticMarkup(
      React.createElement(WorkflowStepper, {
        currentStep: 2,
        completedSteps: [1, 2, 3],
        reducedMotion: false,
        hasWarningOnAudit: true,
        onSelectStep: () => {},
      }),
    );
    assert.match(stepperHtml, /data-workflow-stepper="true"/);
    assert.match(stepperHtml, /Analiz/);
    assert.match(stepperHtml, /Yerleştir/);
    assert.match(stepperHtml, /Sonuç/);
    assert.match(stepperHtml, /data-step-button="1" data-step-state="completed"/);
    assert.match(stepperHtml, /aria-current="step" data-step-button="2" data-step-state="current"/);
    assert.match(stepperHtml, /data-step-button="3" data-step-state="upcoming"/);
    assert.match(stepperHtml, /Uyarı/);

    const workbenchHtml = renderToStaticMarkup(
      React.createElement(UxUstasiWorkbench),
    );
    assert.match(workbenchHtml, /data-workflow-stepper="true"/);
    assert.match(workbenchHtml, /data-active-step="1"/);
    // Kendi sitem sekmesinde URL açılmadan analiz gösterilmez, bekleme durumu görünür
    assert.match(workbenchHtml, /data-site-analysis-awaiting="true"/);
    assert.equal(workbenchHtml.includes('data-site-analysis-report="true"'), false);
    assert.match(workbenchHtml, /max-w-\[1680px\]/);
    assert.match(workbenchHtml, /id="target-url-input"/);
    assert.match(workbenchHtml, /Sayfayı Kur/);
  });

  it('renders Step 1 SiteAnalysisPanel, Step 2 analysis handoff + trial states, and Step 3 FullTransformedSiteView', () => {
    const overflowPreset = DEMO_PRESETS[0]!;
    const analysis = buildSiteAnalysisFromPreset(overflowPreset);

    const analysisHtml = renderToStaticMarkup(
      React.createElement(SiteAnalysisPanel, { analysis }),
    );
    assert.match(analysisHtml, /data-site-analysis-report="true"/);
    assert.match(analysisHtml, /Kesin Slop/);
    assert.match(analysisHtml, /data-analysis-findings-list="true"/);

    // Step 2: 1. adımdan gelen bulgu aktarımı + deneme kararları görünür
    const stageWithHandoff = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: overflowPreset.recording.trace,
        totalEvents: overflowPreset.recording.trace.length,
        page: overflowPreset.recording.page,
        criticReport: overflowPreset.recording.criticReport,
        isPlaybackComplete: true,
        reducedMotion: true,
        isStreaming: false,
        targetPreset: overflowPreset,
        siteAnalysis: analysis,
        onViewFullSite: () => {},
      }),
    );
    assert.match(stageWithHandoff, /data-step1-analysis-handoff="true"/);
    assert.match(stageWithHandoff, /Daha İyi · Yerleştirildi/);
    assert.match(stageWithHandoff, /Değişmiş Sitenin Tam Halini Gör/);

    // Step 3: Değişmiş sitenin tam hali (güncellenen bölüm + korunan özgün bölümler + karşılaştırma düğmesi)
    const fullSiteHtml = renderToStaticMarkup(
      React.createElement(FullTransformedSiteView, {
        preset: overflowPreset,
        page: overflowPreset.recording.page,
        siteAnalysis: analysis,
        isCleanNoIntervention: false,
      }),
    );
    assert.match(fullSiteHtml, /data-full-transformed-site="true"/);
    assert.match(fullSiteHtml, /Değişmiş Tam Site/);
    assert.match(fullSiteHtml, /Önce \/ Sonra Karşılaştırma/);
    assert.match(fullSiteHtml, /UX Ustası ile Yenilenen Bölüm/);
    assert.match(fullSiteHtml, /data-preserved-site-sections="true"/);
  });

  it('renders all 5 newly added catalog components with provenance and highlights verified upgrade regions', () => {
    const newDecisions: SectionDecision[] = [
      {
        section_id: 'n1',
        intent: 'Üst gezinme çubuğu',
        d: 'SELECT',
        component: 'NavigationHeaderBar',
        reason: 'Sade üst menü',
        slots: {
          brand_name: 'MiniRota',
          primary_cta_label: 'Rotaları Gör',
          links: {
            value: [{ label: 'Ana Sayfa', href: 'https://minirota.local/' }],
            provenance: 'user',
          },
        },
      },
      {
        section_id: 'n2',
        intent: 'Fiyatlandırma planları',
        d: 'SELECT',
        component: 'PricingTierGrid',
        reason: 'Şeffaf planlar',
        slots: {
          section_title: 'Planlar',
          tiers: {
            value: [
              {
                name: 'Ekip',
                price: '₺1.490',
                period: 'ay',
                features: ['Sınırsız denetim'],
                recommended: true,
              },
            ],
            provenance: 'user',
          },
        },
      },
      {
        section_id: 'n3',
        intent: 'Karşılaştırma matrisi',
        d: 'SELECT',
        component: 'ComparisonMatrix',
        reason: 'Önce/sonra farkları',
        slots: {
          section_title: 'Farklar',
          left_label: 'Önce',
          right_label: 'Sonra',
          rows: {
            value: [{ criterion: 'Hız', left: 'Yavaş', right: 'Anlık' }],
            provenance: 'user',
          },
        },
      },
      {
        section_id: 'n4',
        intent: 'Güven şeridi',
        d: 'SELECT',
        component: 'LogoTrustStrip',
        reason: 'Sertifikalar',
        slots: {
          heading: 'Standartlar',
          logos: {
            value: [{ name: 'ISO 27001', note: 'Doğrulandı' }],
            provenance: 'user',
          },
        },
      },
      {
        section_id: 'n5',
        intent: 'Durum bandı',
        d: 'SELECT',
        component: 'StatusAlertBanner',
        reason: 'Bilgi bandı',
        slots: {
          title: 'Planlı Bakım',
          message: 'Pazar 03:00-03:30 arasında bakım yapılacaktır.',
          tone: 'warning',
        },
      },
    ];

    for (const dec of newDecisions) {
      const html = renderToStaticMarkup(
        React.createElement(SectionRenderer, { decision: dec }),
      );
      assert.ok(html.length > 80, `${dec.d === 'SELECT' ? dec.component : ''} render edilmeli`);
    }

    // Yeni SaaS presetindeki puanlı adaylar + verified yeşil çevre vurgusu doğrulanır
    const saasPreset = DEMO_PRESETS.find(
      (p) => p.id === 'saas-pricing-comparison',
    )!;
    assert.ok(saasPreset, 'saas-pricing-comparison hazır senaryosu tanımlı olmalı');
    const stageHtml = renderToStaticMarkup(
      React.createElement(LivePlacementStage, {
        visibleEvents: saasPreset.recording.trace,
        totalEvents: saasPreset.recording.trace.length,
        page: saasPreset.recording.page,
        criticReport: saasPreset.recording.criticReport,
        isPlaybackComplete: true,
        reducedMotion: true,
        isStreaming: false,
        targetPreset: saasPreset,
      }),
    );
    assert.match(stageHtml, /uyum:6/);
    assert.match(stageHtml, /data-changed-region-surround="verified"/);
    assert.match(stageHtml, /Daha İyi · Yerleştirildi/);
  });
});
