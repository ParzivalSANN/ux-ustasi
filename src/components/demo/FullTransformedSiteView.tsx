'use client';

import * as React from 'react';

import { SectionRenderer } from '@/components/catalog/SectionRenderer';
import { LiveModifiedSite } from '@/components/demo/LiveModifiedSite';
import {
  TargetPagePreview,
  type PreviewSourceMode,
} from '@/components/demo/TargetPagePreview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { SiteAnalysisSummary } from '@/lib/site-analysis';
import type { UrlProbeResult } from '@/lib/url-probe';
import type { DemoPreset } from '@/player/presets';
import type { PagePlan } from '@/types/contracts';

export interface FullTransformedSiteViewProps {
  preset: DemoPreset;
  page: PagePlan | null;
  activeUrl?: string | null;
  viewportSource?: PreviewSourceMode;
  probeTitle?: string | null;
  probeResult?: UrlProbeResult | null;
  siteAnalysis?: SiteAnalysisSummary | null;
  isCleanNoIntervention?: boolean;
}

export function FullTransformedSiteView({
  preset,
  page,
  activeUrl = null,
  viewportSource = 'internal',
  probeTitle = null,
  probeResult = null,
  siteAnalysis = null,
  isCleanNoIntervention = false,
}: FullTransformedSiteViewProps) {
  const [viewMode, setViewMode] = React.useState<'full' | 'compare'>('full');
  const [highlightUpgraded, setHighlightUpgraded] = React.useState(true);

  const isExternal =
    viewportSource === 'iframe' || viewportSource === 'fetched-html';
  const siteBrand = isExternal
    ? probeResult?.host || probeTitle || siteAnalysis?.siteName || 'Hedef Site'
    : preset.targetPage.brandName;
  const siteTitle = isExternal
    ? probeResult?.extracted?.title || probeTitle || siteBrand
    : preset.targetPage.pageTitle;
  const siteUrl = isExternal
    ? probeResult?.finalUrl ?? activeUrl ?? preset.targetPage.internalPath
    : preset.targetPage.internalPath;

  const sections = page?.sections ?? [];
  const hasHeroReplacement = sections.some(
    (s) => s.d === 'SELECT' && s.component === 'HeroSection',
  );

  // Özgün sayfadaki korunacak diğer bölümleri hazırla (değiştirilen bölge dışındaki tam site bütünlüğü)
  const preservedBlocks = React.useMemo(() => {
    if (isExternal) {
      // Harici sitede asla hazır örnek sayfanın verisine düşme
      const sourceSections = probeResult?.extracted?.sections ?? [];
      // HeroSection yerleştirildiyse ilk H1/Hero bloğunu yeni bileşenle değiştir, kalan tüm bölümleri koru
      const remaining = hasHeroReplacement
        ? sourceSections.slice(1)
        : sourceSections;
      return remaining.map((sec, idx) => ({
        id: `ext-sec-${idx}`,
        label: sec.tag,
        heading: sec.heading,
        // Başlığın altında metin yoksa dolgu cümlesi yazılmaz
        body: sec.excerpt,
        meta: undefined as string | undefined,
      }));
    }

    const blocks = preset.targetPage.pageBlocks;
    // İlk blok yerine güncellenen bileşen geldiyse kalan blokları tam site içinde koru
    const remaining =
      sections.length > 0 && blocks.length > 1 ? blocks.slice(1) : blocks;
    return remaining.map((block, idx) => ({
      id: `preset-sec-${idx}`,
      label: block.label,
      heading: block.heading,
      body: block.body,
      meta: block.meta,
    }));
  }, [isExternal, probeResult, hasHeroReplacement, siteBrand, preset, sections.length]);

  const navLinks = React.useMemo(() => {
    if (isExternal) {
      return (probeResult?.extracted?.links ?? []).slice(0, 5);
    }
    return preset.targetPage.elementsOnPage.slice(0, 4).map((el) => ({
      text: el.slice(0, 32),
      href: '#',
    }));
  }, [isExternal, probeResult, preset]);

  if (isCleanNoIntervention) {
    return (
      <div data-full-transformed-site="clean" className="space-y-3 min-w-0">
        <div
          role="status"
          className="border-[1.5px] border-[#047857] bg-[#ecfdf5] px-4 py-3 text-xs sm:text-sm font-semibold text-[#065f46]"
        >
          Sayfa temiz — slop/ihlal tespit edilmedi, sayfaya müdahale edilmedi.
          Aşağıda sitenin özgün tam görünümü korunmuştur.
        </div>
        <TargetPagePreview
          preset={preset}
          activeUrl={activeUrl}
          viewportSource={viewportSource}
          probeTitle={probeTitle}
          probeResult={probeResult}
          size="expanded"
          untouchedVerified
        />
      </div>
    );
  }

  if (!page || sections.length === 0) {
    return (
      <div className="border border-dashed border-[#efe4d6] bg-[#fff8ef] p-6 min-h-[240px] flex items-center justify-center text-sm text-[#6f655c]">
        Henüz oluşturulmuş bir sayfa yok. 1. adımdan bir site analiz edip
        yerleştirmeyi başlatın.
      </div>
    );
  }

  const transformedCanvas = (
    <div
      data-full-transformed-site="true"
      className="border-[1.5px] border-[#e5d7c4] bg-[#ffffff] min-w-0 overflow-hidden"
    >
      {/* Tarayıcı / Site Üst Şeridi */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5d7c4] bg-[#f7efe4] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full bg-[#047857] shrink-0"
          />
          <span className="font-bold text-[#1f1a17] break-words">
            {siteBrand}
          </span>
          <Badge variant="solid">Değişmiş Tam Site</Badge>
        </div>
        <code className="font-tech-mono text-[11px] text-[#6f655c] break-all">
          {siteUrl}
        </code>
      </div>

      {/* Site Üst Gezinme Çubuğu (Header) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#efe4d6] bg-[#ffffff] px-5 py-3.5">
        <div className="space-y-0.5 min-w-0">
          <div className="text-sm sm:text-base font-bold text-[#1f1a17] break-words">
            {siteTitle}
          </div>
          <div className="text-[11px] text-[#6f655c]">
            {isExternal
              ? probeResult?.extracted?.description ||
                `${siteBrand} — UX Ustası tarafından güncellenen tam sayfa görünümü`
              : preset.targetPage.overview}
          </div>
        </div>
        {navLinks.length > 0 ? (
          <nav
            aria-label="Site gezinme bağlantıları"
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            {navLinks.map((link, idx) =>
              link.href !== '#' ? (
                <a
                  key={`${link.href}-${idx}`}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-[#efe4d6] bg-[#fff8ef] px-2.5 py-1 text-[11px] font-medium text-[#1f1a17] hover:border-[#e5d7c4]"
                >
                  {link.text}
                </a>
              ) : (
                <span
                  key={`${link.text}-${idx}`}
                  className="rounded-full border border-[#efe4d6] bg-[#fff8ef] px-2.5 py-1 text-[11px] text-[#6f655c]"
                >
                  {link.text}
                </span>
              ),
            )}
          </nav>
        ) : null}
      </div>

      {/* Tam Site İçerik Gövdesi: Yerleştirilen / İyileştirilen Bileşenler + Korunan Özgün Bölümler */}
      <div className="bg-[#fff8ef] p-5 sm:p-6 min-h-[520px] lg:min-h-[600px] space-y-6">
        {/* İyileştirilen / Yerleştirilen Bölümler */}
        <div className="space-y-4">
          {sections.map((section) => (
            <div
              key={section.section_id}
              data-transformed-region={section.section_id}
              className={
                highlightUpgraded
                  ? section.d === 'NO_FIT'
                    ? 'border-2 border-dashed border-[#fb7185] bg-[#fff1f2]/65 p-3.5 sm:p-4 space-y-2.5'
                    : 'border-2 border-[#047857] bg-[#ecfdf5]/55 p-3.5 sm:p-4 space-y-2.5'
                  : 'space-y-2'
              }
            >
              {highlightUpgraded ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 font-semibold ${
                      section.d === 'NO_FIT'
                        ? 'bg-[#be123c] text-[#ffffff]'
                        : 'bg-[#047857] text-[#fff8ef]'
                    }`}
                  >
                    {section.d === 'NO_FIT'
                      ? 'Katalog Dışı Alan (Boşluk İşaretlendi)'
                      : 'UX Ustası ile Yenilenen Bölüm'}
                  </span>
                  <span className="text-[#6f655c]">
                    {section.d === 'SELECT'
                      ? `Bileşen: ${section.component}`
                      : 'Özel bileşen gerektiriyor'}
                  </span>
                </div>
              ) : null}
              <SectionRenderer decision={section} />
            </div>
          ))}
        </div>

        {/* Sitenin Korunan Özgün Bölümleri */}
        {preservedBlocks.length > 0 ? (
          <div
            data-preserved-site-sections="true"
            className="space-y-3 border-t border-[#efe4d6] pt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs sm:text-sm font-bold text-[#1f1a17] m-0">
                Sitenin Korunan Diğer Bölümleri ({preservedBlocks.length})
              </h4>
              {highlightUpgraded ? (
                <span className="rounded-full border border-[#efe4d6] bg-[#ffffff] px-2 py-0.5 text-[10px] font-semibold text-[#6f655c]">
                  Sorunsuz bölümler özgün haliyle korundu
                </span>
              ) : null}
            </div>

            <div
              className={`grid gap-3.5 ${
                preservedBlocks.length >= 3
                  ? 'grid-cols-1 md:grid-cols-3'
                  : preservedBlocks.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1'
              }`}
            >
              {preservedBlocks.map((block) => (
                <article
                  key={block.id}
                  className="border border-[#efe4d6] bg-[#ffffff] p-4 space-y-1.5 min-w-0"
                >
                  <div className="text-[11px] font-semibold text-[#6f655c]">
                    {block.label}
                  </div>
                  <h5 className="text-sm font-bold text-[#1f1a17] m-0 break-words">
                    {block.heading}
                  </h5>
                  {block.body ? (
                    <p className="text-xs sm:text-sm text-[#6f655c] leading-relaxed m-0 break-words">
                      {block.body}
                    </p>
                  ) : null}
                  {block.meta ? (
                    <div className="pt-1 text-xs font-medium text-[#1f1a17]">
                      {block.meta}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Site Alt Bilgi Şeridi (Footer) */}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#efe4d6] bg-[#f7efe4] px-5 py-3 text-[11px] text-[#6f655c]">
        <span>
          <strong className="text-[#1f1a17]">{siteBrand}</strong> · UX Ustası
          son görünümü (uydurma veri eklenmedi)
        </span>
        <code className="font-tech-mono text-[10px] text-[#6f655c]">
          {sections.length} güncellenen / {preservedBlocks.length} korunan bölüm
        </code>
      </footer>
    </div>
  );

  // Harici sitede "sonra" görünümü sitenin gerçek HTML'i + yerleştirilen bileşen (canlı iframe)
  const afterView =
    isExternal && siteUrl.startsWith('http') ? (
      <LiveModifiedSite url={siteUrl} sections={sections} highlight={highlightUpgraded} />
    ) : (
      transformedCanvas
    );

  return (
    <div className="space-y-3 min-w-0">
      {/* Üst Görünüm Kontrolleri: Değişmiş Tam Site vs Önce/Sonra + Değişen Bölge Vurgusu */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Nihai site görünüm kipi"
          className="inline-flex rounded-xl border border-[#e5d7c4] bg-[#ffffff] p-0.5"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'full'}
            onClick={() => setViewMode('full')}
            className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors ${
              viewMode === 'full'
                ? 'bg-[#1f1a17] text-[#fff8ef]'
                : 'text-[#1f1a17] hover:bg-[#f7efe4]'
            }`}
          >
            Değişmiş Tam Site
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'compare'}
            onClick={() => setViewMode('compare')}
            className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors ${
              viewMode === 'compare'
                ? 'bg-[#1f1a17] text-[#fff8ef]'
                : 'text-[#1f1a17] hover:bg-[#f7efe4]'
            }`}
          >
            Önce / Sonra Karşılaştırma
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="compact"
          aria-pressed={highlightUpgraded}
          onClick={() => setHighlightUpgraded((prev) => !prev)}
        >
          {highlightUpgraded
            ? 'Değişen Bölge İşaretini Gizle'
            : 'Değişen Bölgeleri İşaretle'}
        </Button>
      </div>

      {viewMode === 'compare' ? (
        <div
          data-before-after-compare="true"
          className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start"
        >
          <div className="space-y-2 min-w-0">
            <div className="text-xs font-bold text-[#6f655c]">
              Önce · Özgün Site
            </div>
            <TargetPagePreview
              preset={preset}
              activeUrl={activeUrl}
              viewportSource={viewportSource}
              probeTitle={probeTitle}
              probeResult={probeResult}
              size="standard"
            />
          </div>
          <div className="space-y-2 min-w-0">
            <div className="text-xs font-bold text-[#065f46]">
              Sonra · Değişmiş Tam Site
            </div>
            {afterView}
          </div>
        </div>
      ) : (
        afterView
      )}
    </div>
  );
}
