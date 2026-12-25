import type {
  SiteAnalysisMetrics,
  SiteSlopFinding,
  UrlProbeResult,
} from '@/lib/url-probe';
import type { DemoPreset } from '@/player/presets';
import { critiqueSections } from '@/rules/critic';
import type { CriticReport, PagePlan, TraceEvent } from '@/types/contracts';

export type SiteAnalysisVerdict = 'definite_slop' | 'advisory_only' | 'clean';

export interface SiteAnalysisSummary {
  sourceKind: 'external-url' | 'preset';
  siteName: string;
  siteUrl: string;
  verdict: SiteAnalysisVerdict;
  hasDefiniteSlop: boolean;
  definiteCount: number;
  advisoryCount: number;
  findings: SiteSlopFinding[];
  metrics: SiteAnalysisMetrics;
  headline: string;
  nextStepBrief: string;
  scannedSections: Array<{
    tag: string;
    heading: string;
    excerpt: string;
  }>;
  links: Array<{ text: string; href: string }>;
}

/**
 * Harici URL probe sonucundan 1. adım detaylı analiz raporu ve 2. adıma taşınacak
 * kesin slop / iyileştirme tespit özetini üretir.
 */
export function buildSiteAnalysisFromProbe(
  probe: UrlProbeResult,
): SiteAnalysisSummary {
  const extracted = probe.extracted;
  const siteName = extracted?.title ?? probe.title ?? probe.host;
  const siteUrl = probe.finalUrl ?? probe.url;

  const findings: SiteSlopFinding[] = extracted?.findings
    ? extracted.findings
    : (extracted?.uxSignals ?? []).map((signal, idx) => ({
        id: `signal_${idx + 1}`,
        severity: 'definite' as const,
        category: 'structure' as const,
        area: 'Sayfa Yapısı',
        title: signal,
        evidence: signal,
        recommendation: 'İlgili alan uygun katalog bileşeni ile sadeleştirilmeli.',
      }));

  const definiteFindings = findings.filter((f) => f.severity === 'definite');
  const advisoryFindings = findings.filter((f) => f.severity === 'advisory');
  const hasDefiniteSlop =
    extracted?.hasDefiniteSlop ?? definiteFindings.length > 0;

  const metrics: SiteAnalysisMetrics = extracted?.metrics ?? {
    h1Count: extracted?.sections.filter((s) => s.tag === 'H1').length ?? 0,
    headingCount: extracted?.sections.length ?? 0,
    sectionCount: extracted?.sections.length ?? 0,
    wordCount: extracted?.wordCount ?? 0,
    imageCount: 0,
    missingAltCount: 0,
    linkCount: extracted?.links.length ?? 0,
    hasMetaDescription: Boolean(extracted?.description),
  };

  const verdict: SiteAnalysisVerdict = hasDefiniteSlop
    ? 'definite_slop'
    : advisoryFindings.length > 0
      ? 'advisory_only'
      : 'clean';

  const headline = hasDefiniteSlop
    ? `${definiteFindings.length} kesin slop / UX sorunu tespit edildi`
    : advisoryFindings.length > 0
      ? `Kesin slop yok; ${advisoryFindings.length} düşük öncelikli gözlem bulundu`
      : 'Kesin slop tespit edilmedi — sayfa yapısı temiz görünüyor';

  const nextStepBrief = hasDefiniteSlop
    ? `2. adımda bu ${definiteFindings.length} kesin bulgu için katalog bileşenleri denenip yalnızca daha iyi sonuç verenler sayfaya yerleştirilecek.`
    : '2. adımda sayfa kurallara göre doğrulanacak; gereksiz değişiklik yapılmayacak ve özgün sayfa korunacak.';

  return {
    sourceKind: 'external-url',
    siteName,
    siteUrl,
    verdict,
    hasDefiniteSlop,
    definiteCount: definiteFindings.length,
    advisoryCount: advisoryFindings.length,
    findings,
    metrics,
    headline,
    nextStepBrief,
    scannedSections: extracted?.sections ?? [],
    links: extracted?.links ?? [],
  };
}

/**
 * Hazır örnek sayfa (preset) için deterministik ön analiz raporu üretir.
 * Böylece 1. adımda yapılan analiz bulguları 2. adıma tutarlı şekilde aktarılır.
 */
export function buildSiteAnalysisFromPreset(
  preset: DemoPreset,
): SiteAnalysisSummary {
  const { targetPage } = preset;
  const scannedSections = targetPage.pageBlocks.map((block, idx) => ({
    tag: idx === 0 ? 'H1' : 'H2',
    heading: block.heading,
    excerpt: block.body,
  }));

  const wordCount = [
    targetPage.pageTitle,
    targetPage.overview,
    ...targetPage.pageBlocks.flatMap((b) => [b.heading, b.body]),
  ]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

  const metrics: SiteAnalysisMetrics = {
    h1Count: 1,
    headingCount: targetPage.pageBlocks.length,
    sectionCount: targetPage.pageBlocks.length,
    wordCount,
    imageCount: 0,
    missingAltCount: 0,
    linkCount: targetPage.elementsOnPage.length,
    hasMetaDescription: true,
  };

  if (targetPage.isCleanBaseline) {
    return {
      sourceKind: 'preset',
      siteName: targetPage.pageTitle,
      siteUrl: targetPage.internalPath,
      verdict: 'clean',
      hasDefiniteSlop: false,
      definiteCount: 0,
      advisoryCount: 0,
      findings: [],
      metrics,
      headline: 'Kesin slop tespit edilmedi — sayfa temiz',
      nextStepBrief:
        '2. adımda kurallar doğrulanacak; kesin bir sorun olmadığı için sayfaya dokunulmayacak.',
      scannedSections,
      links: [],
    };
  }

  // Kayıttaki gerçek violation / fallback / no_fit olaylarından somut analiz bulguları türet
  const findings: SiteSlopFinding[] = [];
  for (const ev of preset.recording.trace) {
    const payload = ev.payload as Record<string, unknown> | undefined;
    if (ev.type === 'violation') {
      const prevVal =
        typeof payload?.previous_value === 'string'
          ? payload.previous_value
          : undefined;
      findings.push({
        id: `preset_finding_${ev.id}`,
        severity: 'definite',
        category:
          payload?.code === 'NO_SYSTEM_META_TERMS' ? 'slop_copy' : 'structure',
        area:
          typeof payload?.slot === 'string'
            ? `Bölüm Alanı (${payload.slot})`
            : 'Sayfa Bileşeni',
        title: ev.message,
        evidence: prevVal
          ? `Mevcut hatalı metin: "${prevVal}"`
          : 'Denetim öncesi içerikte kural ihlali saptandı.',
        recommendation:
          'Uygun katalog bileşeni denenip ihlal eden alan kurala uygun metinle güncellenmeli.',
      });
    } else if (ev.type === 'no_fit') {
      const missing = Array.isArray(payload?.missing)
        ? payload.missing.map(String)
        : [];
      findings.push({
        id: `preset_nofit_${ev.id}`,
        severity: 'definite',
        category: 'structure',
        area: 'Katalog Yetenek Kapsamı',
        title: 'Katalog dışı etkileşimli bölüm ihtiyacı',
        evidence:
          missing.length > 0
            ? `Eksik yetenekler: ${missing.join(', ')}`
            : ev.message,
        recommendation:
          'Katalog uydurmak yerine eksik yetenek kesik çizgili boşluk bildirimiyle açıkça işaretlenmeli.',
      });
    }
  }

  if (findings.length === 0) {
    findings.push({
      id: `preset_upgrade_${preset.id}`,
      severity: 'definite',
      category: 'structure',
      area: targetPage.categoryLabel,
      title: 'Bölüm yapısı standart katalog bileşeniyle güçlendirilebilir',
      evidence: targetPage.overview,
      recommendation:
        'Aday bileşenler denenip veri kökeni/atıf kurallarına göre daha net bir yerleşim kurulacak.',
    });
  }

  return {
    sourceKind: 'preset',
    siteName: targetPage.pageTitle,
    siteUrl: targetPage.internalPath,
    verdict: 'definite_slop',
    hasDefiniteSlop: true,
    definiteCount: findings.length,
    advisoryCount: 0,
    findings,
    metrics,
    headline: `${findings.length} kesin slop / yapısal bulgu tespit edildi`,
    nextStepBrief: `2. adımda bu ${findings.length} bulgu aktarılacak; aday bileşenler denenip daha iyi sonuç verenler canlı yerleştirilecek.`,
    scannedSections,
    links: [],
  };
}

/**
 * Kesin slop yoksa model çağrılmaz: sahneye "kontrol edildi, dokunulmadı" diyen yerel bir kayıt verilir.
 * Böylece temiz sayfalarda kota harcanmaz ve model gereksiz bileşen/NO_FIT üretemez.
 */
export function buildNoInterventionRecording(analysis: SiteAnalysisSummary): {
  page: PagePlan;
  criticReport: CriticReport;
  trace: TraceEvent[];
} {
  const now = new Date().toISOString();
  const trace: TraceEvent[] = [
    {
      id: 'local_check_1',
      type: 'check',
      step: 'check',
      timestamp: now,
      message: `${analysis.siteName}: bileşenle düzeltilecek kesin slop yok, sayfaya dokunulmadı.`,
      payload: { passed: true, advisory_count: analysis.advisoryCount },
    },
  ];
  return {
    page: {
      plan_id: `local_${Date.now()}`,
      intent: `${analysis.siteName} sayfasına dokunma.`,
      mode: 'page',
      orch_mode: 'strict',
      model: 'çağrılmadı',
      page_status: 'COMPLETE',
      sections: [],
      has_catalog_gaps: false,
      gap_count: 0,
      unresolved: [],
      trace,
      created_at: now,
    },
    criticReport: critiqueSections([]),
    trace,
  };
}
