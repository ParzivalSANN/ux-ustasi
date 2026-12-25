'use client';

import * as React from 'react';
import { motion } from 'framer-motion';

import { SectionRenderer } from '@/components/catalog/SectionRenderer';
import { CriticReportPanel } from '@/components/demo/CriticReportPanel';
import { TargetPagePreview } from '@/components/demo/TargetPagePreview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  normalizeAndValidateTargetUrl,
  type UrlProbeResult,
} from '@/lib/url-probe';
import { DEMO_PRESETS, type DemoPreset } from '@/player/presets';
import type { CriticReport, PagePlan, SectionDecision } from '@/types/contracts';

export type ViewportSourceMode =
  | 'internal'
  | 'iframe'
  | 'fetched-html'
  | 'fallback-internal';

export type SourceTab = 'url' | 'preset' | 'canvas';

/** Kaynak sekmeleri: hem site penceresinde hem boş tuvalin üstünde görünür (geri dönüş hep elde). */
export function SourceTabs({
  value,
  onChange,
}: {
  value: SourceTab;
  onChange: (tab: SourceTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Site kaynağı"
      className="grid w-full max-w-lg grid-cols-3 rounded-full bg-[#f7efe4] p-1"
    >
      {(
        [
          ['url', 'Kendi sitem'],
          ['preset', 'Örnek sayfa'],
          ['canvas', 'Boş tuval'],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={`relative isolate min-h-[40px] rounded-full text-sm font-bold transition-colors ${
            value === key ? 'text-white' : 'text-[#6f655c] hover:text-[#1f1a17]'
          }`}
        >
          {value === key ? (
            <motion.span
              layoutId="source-tab-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="absolute inset-0 -z-10 rounded-full bg-[#d97757]"
            />
          ) : null}
          {label}
        </button>
      ))}
    </div>
  );
}

export interface TargetPageViewportProps {
  selectedPreset: DemoPreset;
  intent: string;
  urlInput: string;
  activeUrl: string | null;
  viewportSource: ViewportSourceMode;
  probeMessage: string | null;
  probeTitle: string | null;
  probeResult?: UrlProbeResult | null;
  isProbing: boolean;
  activeTab: 'target' | 'output' | 'critic';
  compactTargetOnly?: boolean;
  page: PagePlan | null;
  criticReport: CriticReport | null;
  isStreaming: boolean;
  isFinished: boolean;
  visibleCount: number;
  totalCount: number;
  onActiveTabChange: (tab: 'target' | 'output' | 'critic') => void;
  onSelectPreset: (preset: DemoPreset) => void;
  onUrlInputChange: (value: string) => void;
  onOpenUrl: (normalizedUrl: string, probe: UrlProbeResult) => void;
  onFallbackToInternal: (reason: string) => void;
  onSwitchToInternal: () => void;
  onStartProbing: () => void;
  onStopProbing: () => void;
  onAuditExternalPage?: () => void;
  /** Kaynak sekmesi üst bileşende tutulur: sağ panel URL açılmadan analiz göstermesin. */
  sourceTab?: 'url' | 'preset' | 'canvas';
  onSourceTabChange?: (tab: 'url' | 'preset' | 'canvas') => void;
}

export function TargetPageViewport({
  selectedPreset,
  intent,
  urlInput,
  activeUrl,
  viewportSource,
  probeMessage,
  probeTitle,
  probeResult = null,
  isProbing,
  activeTab,
  compactTargetOnly = false,
  page,
  criticReport,
  isStreaming,
  isFinished,
  visibleCount,
  totalCount,
  onActiveTabChange,
  onSelectPreset,
  onUrlInputChange,
  onOpenUrl,
  onFallbackToInternal,
  onSwitchToInternal,
  onStartProbing,
  onStopProbing,
  onAuditExternalPage,
  sourceTab = 'preset',
  onSourceTabChange = () => {},
}: TargetPageViewportProps) {
  const [urlError, setUrlError] = React.useState<string | null>(null);
  const [frameWidth, setFrameWidth] = React.useState<'full' | 'mobile'>('full');

  const activeSections: SectionDecision[] =
    isFinished && page ? page.sections : [];

  const handleUrlSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validation = normalizeAndValidateTargetUrl(urlInput);
    if (!validation.ok || !validation.normalizedUrl || !validation.host) {
      setUrlError(validation.error ?? 'Geçersiz URL.');
      return;
    }

    setUrlError(null);
    onStartProbing();

    try {
      const response = await fetch('/api/probe-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: validation.normalizedUrl }),
      });

      if (!response.ok) {
        onFallbackToInternal(
          'URL denetim servisi yanıt veremedi; dahili sayfa görünümüne geçildi.',
        );
        return;
      }

      const probe = (await response.json()) as UrlProbeResult;
      onOpenUrl(validation.normalizedUrl, probe);
    } catch {
      onFallbackToInternal(
        'Hedef URL denetlenirken bağlantı hatası oluştu; dahili sayfa görünümüne geçildi.',
      );
    } finally {
      onStopProbing();
    }
  };

  return (
    <section
      id="target-viewport"
      aria-labelledby="target-viewport-heading"
      className="drafting-sheet min-w-0"
    >
      {/* Üst Pafta Araç Çubuğu: Hazır Sayfa Seçici + Genişlik Seçimi */}
      <div className="rounded-t-[28px] border-b border-[#efe4d6] bg-[#fff8ef] p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <h2
              id="target-viewport-heading"
              className="text-base font-bold text-[#1f1a17]"
            >
              Site
            </h2>
          </div>

          <div
            role="group"
            aria-label="Görünüm genişliği"
            className="inline-flex rounded-xl border border-[#e5d7c4] bg-[#fff8ef] p-0.5"
          >
            <button
              type="button"
              aria-pressed={frameWidth === 'full'}
              onClick={() => setFrameWidth('full')}
              className={`min-h-[36px] rounded-full px-2.5 text-xs font-semibold transition-colors ${
                frameWidth === 'full'
                  ? 'bg-[#1f1a17] text-[#fff8ef]'
                  : 'text-[#1f1a17] hover:bg-[#f7efe4]'
              }`}
            >
              Tam Genişlik
            </button>
            <button
              type="button"
              aria-pressed={frameWidth === 'mobile'}
              onClick={() => setFrameWidth('mobile')}
              className={`font-tech-mono min-h-[36px] rounded-full px-2.5 text-xs font-semibold transition-colors ${
                frameWidth === 'mobile'
                  ? 'bg-[#1f1a17] text-[#fff8ef]'
                  : 'text-[#1f1a17] hover:bg-[#f7efe4]'
              }`}
            >
              390px
            </button>
          </div>
        </div>

        <SourceTabs
          value={sourceTab}
          onChange={(key) => {
            setUrlError(null);
            onSourceTabChange(key);
            if (key === 'preset' && viewportSource !== 'internal') {
              onSwitchToInternal();
            }
          }}
        />

        <div className="min-w-0">
          {sourceTab === 'preset' ? (
          <div className="space-y-1 min-w-0">
            <label
              htmlFor="viewport-preset-select"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Hazır örnek sayfa
            </label>
            <Select
              value={selectedPreset.id}
              onValueChange={(val) => {
                const found = DEMO_PRESETS.find((p) => p.id === val);
                if (found) {
                  setUrlError(null);
                  onSelectPreset(found);
                }
              }}
            >
              <SelectTrigger
                id="viewport-preset-select"
                aria-label="Hazır örnek sayfa"
              >
                <SelectValue placeholder="Hazır sayfa seçin" />
              </SelectTrigger>
              <SelectContent>
                {DEMO_PRESETS.map((preset) => (
                  <SelectItem key={preset.id} value={preset.id}>
                    {preset.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          ) : (
          /* URL Adres Çubuğu */
          <form
            onSubmit={handleUrlSubmit}
            noValidate
            className="space-y-1 min-w-0"
          >
            <label
              htmlFor="target-url-input"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              URL
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="target-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlError(null);
                  onUrlInputChange(e.target.value);
                }}
                placeholder="https://example.com"
                aria-invalid={Boolean(urlError)}
                aria-describedby={urlError ? 'target-url-error' : undefined}
                className="font-tech-mono min-h-[44px] min-w-[180px] flex-1 rounded-xl border border-[#e5d7c4] bg-[#ffffff] px-3 py-2 text-xs text-[#1f1a17] placeholder:text-[#6f655c]"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={isProbing}
                className="shrink-0"
              >
                {isProbing ? 'Denetleniyor...' : 'URL Aç'}
              </Button>
            </div>
          </form>
          )}
        </div>

        {urlError ? (
          <p
            id="target-url-error"
            role="alert"
            className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3 py-2 text-xs font-medium text-[#be123c]"
          >
            {urlError}
          </p>
        ) : null}

        {/* Adres / Durum Şeridi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border border-[#e5d7c4] bg-[#ffffff] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Badge
              variant={
                viewportSource === 'iframe'
                  ? 'solid'
                  : viewportSource === 'fetched-html'
                    ? 'framed'
                    : viewportSource === 'fallback-internal'
                      ? 'warning'
                      : 'neutral'
              }
            >
              <span>
                {viewportSource === 'iframe'
                  ? 'Kaynak: Canlı iframe'
                  : viewportSource === 'fetched-html'
                    ? 'Kaynak: Çekilen URL İçeriği'
                    : viewportSource === 'fallback-internal'
                      ? 'Erişim Engellendi: Hazır Sayfa'
                      : 'Kaynak: Hazır Sayfa'}
              </span>
            </Badge>
            <code className="font-tech-mono break-all text-[#6f655c]">
              {viewportSource === 'iframe' || viewportSource === 'fetched-html'
                ? probeResult?.finalUrl ?? activeUrl ?? selectedPreset.targetPage.internalPath
                : selectedPreset.targetPage.internalPath}
            </code>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(viewportSource === 'iframe' ||
              viewportSource === 'fetched-html') &&
            onAuditExternalPage ? (
              <Button
                type="button"
                variant="primary"
                size="compact"
                disabled={isStreaming}
                onClick={onAuditExternalPage}
              >
                Bu Sayfayı Denetle
              </Button>
            ) : null}

            {(viewportSource === 'iframe' || viewportSource === 'fetched-html') &&
            activeUrl ? (
              <a
                href={probeResult?.finalUrl ?? activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[#1f1a17] underline-offset-2 text-[#1f1a17] hover:bg-[#f7efe4] px-1 py-0.5"
              >
                Yeni sekmede aç
              </a>
            ) : null}

            {viewportSource === 'iframe' && activeUrl ? (
              <button
                type="button"
                onClick={() =>
                  onFallbackToInternal(
                    'Kullanıcı tercihiyle hazır sayfa görünümüne geçildi.',
                  )
                }
                className="rounded-xl border border-[#e5d7c4] bg-[#fff8ef] px-2 py-1 text-xs text-[#1f1a17] hover:border-[#e5d7c4]"
              >
                Yüklenmedi mi?
              </button>
            ) : null}
          </div>
        </div>

        {(viewportSource === 'fallback-internal' ||
          viewportSource === 'fetched-html') &&
        probeMessage ? (
          <div
            role="status"
            data-viewport-fallback="true"
            className="flex flex-wrap items-center justify-between gap-2 border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3 py-2.5 text-xs font-medium text-[#be123c]"
          >
            <span className="break-words flex-1 min-w-0">{probeMessage}</span>
            {viewportSource === 'fetched-html' && onAuditExternalPage ? (
              <Button
                type="button"
                variant="warning"
                size="compact"
                disabled={isStreaming}
                onClick={onAuditExternalPage}
              >
                Bu Sayfayı Denetle
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Pencere İçerik Alanı */}
      <div className="p-3 sm:p-4 min-w-0">
        {compactTargetOnly && sourceTab === 'url' && !activeUrl ? (
          <div
            data-awaiting-url="true"
            className="flex min-h-[320px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#e5d7c4] bg-[#fff8ef] px-6 text-center"
          >
            <p className="m-0 text-base font-bold text-[#1f1a17]">
              {isProbing ? 'Site açılıyor…' : 'Henüz site açılmadı'}
            </p>
            <p className="m-0 text-sm text-[#6f655c]">
              Yukarıya bir URL yazıp “URL Aç”a bas.
            </p>
          </div>
        ) : compactTargetOnly ? (
          <div
            className={
              frameWidth === 'mobile'
                ? 'mx-auto w-full max-w-[390px]'
                : 'w-full min-w-0'
            }
          >
            <TargetPagePreview
              preset={selectedPreset}
              activeUrl={activeUrl}
              viewportSource={viewportSource}
              probeTitle={probeTitle}
              probeResult={probeResult}
              size="standard"
              onIframeError={() =>
                onFallbackToInternal(
                  'Tarayıcı iframe yüklemesini engelledi; dahili sayfa görünümüne geçildi.',
                )
              }
            />
          </div>
        ) : (
        <Tabs
          value={activeTab}
          onValueChange={(val) =>
            onActiveTabChange(val as 'target' | 'output' | 'critic')
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList aria-label="Sayfa penceresi görünümleri">
              <TabsTrigger value="target">Hedef Sayfa</TabsTrigger>
              <TabsTrigger value="output">
                UX Ustası Çıktısı
                {activeSections.length > 0 ? (
                  <code className="font-tech-mono ml-1.5 text-[11px]">
                    ({activeSections.length})
                  </code>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="critic">
                Denetim Raporu
                {criticReport ? (
                  <code className="font-tech-mono ml-1.5 text-[11px]">
                    ({criticReport.error_count}H/{criticReport.warning_count}U)
                  </code>
                ) : null}
              </TabsTrigger>
            </TabsList>

            {criticReport && criticReport.unresolved.length > 0 ? (
              <Badge variant="warning">
                <span>{criticReport.unresolved.length} çözülemeyen kayıt</span>
              </Badge>
            ) : null}
          </div>

          {/* 1. Hedef Sayfa Görünümü (iframe veya dahili sayfa paftası) */}
          <TabsContent value="target">
            <div
              className={
                frameWidth === 'mobile'
                  ? 'mx-auto w-full max-w-[390px] border border-[#e5d7c4] bg-[#fff8ef]'
                  : 'w-full min-w-0'
              }
            >
              {viewportSource === 'iframe' && activeUrl ? (
                <div className="border border-[#e5d7c4] bg-[#ffffff]">
                  <iframe
                    src={activeUrl}
                    title={probeTitle || `Hedef sayfa: ${activeUrl}`}
                    sandbox="allow-scripts allow-same-origin allow-forms"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      onFallbackToInternal(
                        'Tarayıcı iframe yüklemesini engelledi; dahili sayfa görünümüne geçildi.',
                      )
                    }
                    className="block h-[520px] lg:h-[600px] w-full border-0 bg-white"
                  />
                </div>
              ) : (
                <article
                  data-target-view="internal"
                  className="border border-[#e5d7c4] bg-[#fff8ef] p-4 sm:p-5 space-y-4 min-w-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#e5d7c4] pb-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">
                          {selectedPreset.targetPage.categoryLabel}
                        </Badge>
                        {probeTitle ? (
                          <Badge variant="framed">{probeTitle}</Badge>
                        ) : null}
                      </div>
                      <h3 className="text-lg font-bold text-[#1f1a17] break-words">
                        {probeTitle || selectedPreset.targetPage.pageTitle}
                      </h3>
                    </div>
                    <code className="font-tech-mono text-xs text-[#6f655c]">
                      {selectedPreset.id}
                    </code>
                  </div>

                  <p className="text-sm text-[#1f1a17]">
                    {selectedPreset.targetPage.overview}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="border border-[#e5d7c4] bg-[#ffffff] p-3.5 space-y-2 min-w-0">
                      <h4 className="text-xs font-bold text-[#1f1a17]">
                        Sayfa Kapsamı ve Bileşen İhtiyaçları
                      </h4>
                      <ul className="space-y-1.5 text-xs text-[#6f655c] pl-4 m-0 list-disc">
                        {selectedPreset.targetPage.elementsOnPage.map(
                          (item, idx) => (
                            <li key={idx} className="break-words">
                              {item}
                            </li>
                          ),
                        )}
                      </ul>
                    </div>

                    <div className="border border-[#e5d7c4] bg-[#ffffff] p-3.5 space-y-2 min-w-0">
                      <h4 className="text-xs font-bold text-[#1f1a17]">
                        Aktif İstek Bağlamı (UX Ustası Girdisi)
                      </h4>
                      <p className="text-xs text-[#1f1a17] break-words">
                        {intent}
                      </p>
                      <p className="text-[11px] text-[#6f655c]">
                        Sağdaki panelden isteği veya JSON verisini düzenleyip
                        canlı NDJSON akışını bu sayfa üzerinde çalıştırabilirsiniz.
                      </p>
                    </div>
                  </div>
                </article>
              )}
            </div>
          </TabsContent>

          {/* 2. UX Ustası Çıktısı (11 Base Component + Provenance + NO_FIT Paftaları) */}
          <TabsContent value="output">
            <div
              className={
                frameWidth === 'mobile'
                  ? 'mx-auto w-full max-w-[390px] space-y-4'
                  : 'w-full min-w-0 space-y-4'
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6f655c]">
                <span>
                  Köken biçimleri: dolu (kullanıcı), kesikli (örnek), çerçeveli
                  (kaynak + atıf).
                </span>
                {page ? (
                  <code className="font-tech-mono font-semibold text-[#1f1a17]">
                    page_status:{page.page_status}
                  </code>
                ) : null}
              </div>

              {isStreaming && !isFinished ? (
                <div
                  role="status"
                  className="border border-dashed border-[#e5d7c4] bg-[#fff8ef] p-5 text-sm text-[#1f1a17]"
                >
                  Karar ve doğrulama adımları akıştan alınıyor...
                </div>
              ) : !isFinished && totalCount > 0 ? (
                <div
                  role="status"
                  className="border border-dashed border-[#e5d7c4] bg-[#fff8ef] p-5 space-y-2 text-sm text-[#1f1a17]"
                >
                  <p className="font-semibold">
                    İzleme oynatılıyor ({visibleCount}/{totalCount})
                  </p>
                  <p className="text-xs text-[#6f655c]">
                    Nihai paftayı hemen görmek için kurgu panelindeki
                    &ldquo;Atla&rdquo; düğmesini kullanabilirsiniz.
                  </p>
                </div>
              ) : activeSections.length > 0 ? (
                <div className="space-y-4 min-w-0">
                  {activeSections.map((section) => (
                    <SectionRenderer
                      key={section.section_id}
                      decision={section}
                    />
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-[#e5d7c4] bg-[#fff8ef] p-5 text-sm text-[#6f655c]">
                  Henüz çıktı üretilmedi. Sağdaki panelden &ldquo;Canlı
                  Çalıştır&rdquo; veya &ldquo;Hazır Kaydı Oynat&rdquo; ile
                  başlayın.
                </div>
              )}
            </div>
          </TabsContent>

          {/* 3. Deterministik Critic Denetim Raporu */}
          <TabsContent value="critic">
            <CriticReportPanel page={page} criticReport={criticReport} />
          </TabsContent>
        </Tabs>
        )}
      </div>
    </section>
  );
}
