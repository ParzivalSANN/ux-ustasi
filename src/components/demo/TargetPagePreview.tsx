'use client';

import * as React from 'react';

import { Badge } from '@/components/ui/badge';
import type { UrlProbeResult } from '@/lib/url-probe';
import type { DemoPreset } from '@/player/presets';

export type PreviewSourceMode =
  | 'internal'
  | 'iframe'
  | 'fetched-html'
  | 'fallback-internal';

export interface TargetPagePreviewProps {
  preset: DemoPreset;
  activeUrl?: string | null;
  viewportSource?: PreviewSourceMode;
  probeTitle?: string | null;
  probeResult?: UrlProbeResult | null;
  compact?: boolean;
  /** Geniş/ferah önizleme boyutu (özellikle Adım 1 ve Adım 3 Nihai Sayfa Görünümü için) */
  size?: 'compact' | 'standard' | 'expanded';
  /** Temiz denetim durumunda sayfanın dokunulmadan korunduğunu işaretler */
  untouchedVerified?: boolean;
  onIframeError?: () => void;
}

export function TargetPagePreview({
  preset,
  activeUrl = null,
  viewportSource = 'internal',
  probeTitle = null,
  probeResult = null,
  compact = false,
  size,
  untouchedVerified = false,
  onIframeError,
}: TargetPagePreviewProps) {
  const { targetPage } = preset;
  const resolvedSize = size ?? (compact ? 'compact' : 'standard');

  const isIframe = viewportSource === 'iframe' && Boolean(activeUrl);
  const isFetchedHtml =
    viewportSource === 'fetched-html' && Boolean(probeResult?.extracted);

  const displayBrand = isIframe
    ? probeResult?.title || probeTitle || probeResult?.host || 'Harici Sayfa'
    : isFetchedHtml
      ? probeResult!.host
      : targetPage.brandName;

  const displayUrl =
    isIframe || isFetchedHtml
      ? probeResult?.finalUrl ?? activeUrl ?? targetPage.internalPath
      : targetPage.internalPath;

  const sourceLabel = isIframe
    ? 'Canlı iframe'
    : isFetchedHtml
      ? 'Çekilen URL İçeriği'
      : viewportSource === 'fallback-internal'
        ? 'Hazır Sayfa (Yedek)'
        : 'Hazır Sayfa';

  const sourceKindAttr = isIframe
    ? 'live-iframe'
    : isFetchedHtml
      ? 'fetched-html'
      : 'preset';

  const iframeHeightClass =
    resolvedSize === 'expanded'
      ? 'h-[540px] lg:h-[640px]'
      : resolvedSize === 'standard'
        ? 'h-[520px] lg:h-[600px]'
        : 'h-[480px] lg:h-[560px]';

  const articleHeightClass =
    resolvedSize === 'expanded'
      ? 'min-h-[520px] lg:min-h-[600px] p-5 sm:p-6'
      : resolvedSize === 'standard'
        ? 'min-h-[420px] lg:min-h-[500px] p-5 sm:p-6'
        : 'min-h-[400px] lg:min-h-[480px] p-4';

  return (
    <div
      data-target-page-surface="true"
      data-source-kind={sourceKindAttr}
      data-untouched-verified={untouchedVerified ? 'true' : undefined}
      className={`border bg-[#ffffff] min-w-0 ${
        untouchedVerified ? 'border-[1.5px] border-[#047857]' : 'border-[#efe4d6]'
      }`}
    >
      {/* Sayfa Adres / Kaynak Çerçeve Şeridi */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe4d6] bg-[#f7efe4] px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 rounded-full shrink-0 ${
              untouchedVerified ? 'bg-[#047857]' : 'bg-[#1f1a17]'
            }`}
          />
          <span className="font-bold text-[#1f1a17] break-words">
            {displayBrand}
          </span>
          <Badge variant={isIframe ? 'solid' : isFetchedHtml ? 'framed' : 'neutral'}>
            {sourceLabel}
          </Badge>
        </div>
        <code className="font-tech-mono text-[10px] text-[#6f655c] break-all">
          {displayUrl}
        </code>
      </div>

      {isIframe && activeUrl ? (
        <iframe
          src={activeUrl}
          title={probeTitle || `Hedef sayfa: ${activeUrl}`}
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerPolicy="no-referrer"
          onError={onIframeError}
          className={`block w-full border-0 bg-white ${iframeHeightClass}`}
        />
      ) : isFetchedHtml && probeResult?.extracted ? (
        <article
          data-target-view="fetched-html"
          className={`bg-[#fff8ef] space-y-4 min-w-0 flex flex-col justify-between ${articleHeightClass}`}
        >
          <div className="space-y-4">
            {/* Çekilen URL Başlık ve Meta Açıklaması */}
            <div className="space-y-1.5 border-b border-[#efe4d6] pb-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="framed">Sunucu Ayrıştırması</Badge>
                <span className="text-[11px] font-medium text-[#6f655c] tabular-nums">
                  {probeResult.extracted.wordCount} kelime · erişim:{' '}
                  {probeResult.extracted.extractedAt}
                </span>
                {untouchedVerified ? (
                  <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 text-[11px] font-semibold text-[#fff8ef]">
                    Değişiklik Yapılmadı
                  </span>
                ) : null}
              </div>
              <h4
                className={`font-bold text-[#1f1a17] break-words m-0 ${
                  resolvedSize === 'compact'
                    ? 'text-base sm:text-lg'
                    : 'text-lg sm:text-xl'
                }`}
              >
                {probeResult.extracted.title}
              </h4>
              {probeResult.extracted.description ? (
                <p className="text-xs sm:text-sm leading-relaxed text-[#6f655c] m-0 max-w-4xl">
                  {probeResult.extracted.description}
                </p>
              ) : null}
            </div>

            {/* Çıkarılan Temel UX / İçerik Sinyalleri */}
            {probeResult.extracted.uxSignals.length > 0 ? (
              <div
                data-extracted-ux-signals="true"
                className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] p-3.5 space-y-1.5"
              >
                <div className="text-xs font-bold text-[#be123c]">
                  Gözlemlenen UX / İçerik Sinyalleri (
                  {probeResult.extracted.uxSignals.length})
                </div>
                <ul className="m-0 pl-4 space-y-1 text-xs text-[#be123c] list-disc">
                  {probeResult.extracted.uxSignals.map((sig, idx) => (
                    <li key={idx} className="break-words">
                      {sig}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="border border-[#047857] bg-[#ecfdf5] px-3.5 py-2.5 text-xs font-medium text-[#065f46]">
                Ön HTML incelemesinde eksik H1, meta açıklama veya yer tutucu
                metin saptanmadı.
              </div>
            )}

            {/* Sayfadan Çıkarılan Bölümler */}
            {probeResult.extracted.sections.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-bold text-[#1f1a17]">
                  Sayfadan Çıkarılan Bölümler (
                  {probeResult.extracted.sections.length})
                </div>
                <div
                  className={`grid gap-3 ${
                    resolvedSize === 'compact'
                      ? 'grid-cols-1'
                      : 'grid-cols-1 md:grid-cols-2'
                  }`}
                >
                  {probeResult.extracted.sections.map((sec, idx) => (
                    <div
                      key={`${sec.tag}-${idx}`}
                      className="border border-[#efe4d6] bg-[#ffffff] p-3.5 space-y-1 min-w-0"
                    >
                      <div className="flex items-center gap-2">
                        <code className="font-tech-mono rounded-full bg-[#f7efe4] px-1.5 py-0.5 text-[10px] font-semibold text-[#1f1a17]">
                          {sec.tag}
                        </code>
                        <span className="text-xs sm:text-sm font-bold text-[#1f1a17] break-words">
                          {sec.heading}
                        </span>
                      </div>
                      {sec.excerpt ? (
                        <p className="text-xs text-[#6f655c] leading-relaxed m-0 break-words">
                          {sec.excerpt}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-[#efe4d6] bg-[#ffffff] p-3.5 text-xs text-[#6f655c]">
                Bu sayfanın sunucu HTML yanıtında belirgin başlık veya metin
                paragrafı bulunamadı.
              </div>
            )}
          </div>

          {/* Sayfadan Çıkarılan Bağlantılar */}
          {probeResult.extracted.links.length > 0 ? (
            <div className="border-t border-[#efe4d6] pt-3 space-y-1.5">
              <div className="text-[11px] font-bold text-[#6f655c]">
                Sayfadaki Öne Çıkan Bağlantılar (
                {probeResult.extracted.links.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {probeResult.extracted.links.map((link, idx) => (
                  <a
                    key={`${link.href}-${idx}`}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-full border border-[#efe4d6] bg-[#ffffff] px-2 py-1 text-[11px] text-[#1f1a17] underline decoration-[#e5d7c4] underline-offset-2 hover:border-[#e5d7c4]"
                  >
                    {link.text}
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </article>
      ) : (
        <article
          data-target-view="internal"
          className={`bg-[#fff8ef] space-y-4 min-w-0 flex flex-col justify-between ${articleHeightClass}`}
        >
          <div className="space-y-4">
            <div className="space-y-1.5 border-b border-[#efe4d6] pb-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="neutral">{targetPage.categoryLabel}</Badge>
                {untouchedVerified ? (
                  <span className="inline-flex items-center rounded-full bg-[#047857] px-2 py-0.5 text-[11px] font-semibold text-[#fff8ef]">
                    Değişiklik Yapılmadı
                  </span>
                ) : null}
              </div>
              <h4
                className={`font-bold text-[#1f1a17] break-words m-0 ${
                  resolvedSize === 'compact'
                    ? 'text-base sm:text-lg'
                    : 'text-lg sm:text-xl'
                }`}
              >
                {targetPage.pageTitle}
              </h4>
              <p className="text-xs sm:text-sm leading-relaxed text-[#6f655c] m-0 max-w-4xl">
                {targetPage.overview}
              </p>
            </div>

            <div
              className={`grid gap-3 ${
                resolvedSize === 'compact'
                  ? 'grid-cols-1'
                  : targetPage.pageBlocks.length >= 3
                    ? 'grid-cols-1 md:grid-cols-3'
                    : 'grid-cols-1 md:grid-cols-2'
              }`}
            >
              {targetPage.pageBlocks.map((block, idx) => (
                <div
                  key={`${block.label}-${idx}`}
                  className="border border-[#efe4d6] bg-[#ffffff] p-3.5 sm:p-4 space-y-1.5 min-w-0"
                >
                  <div className="text-[11px] font-semibold text-[#6f655c]">
                    {block.label}
                  </div>
                  <div className="text-sm font-bold text-[#1f1a17] break-words">
                    {block.heading}
                  </div>
                  <p className="text-xs sm:text-sm text-[#6f655c] leading-relaxed m-0 break-words">
                    {block.body}
                  </p>
                  {block.meta ? (
                    <div className="pt-1 text-xs font-medium text-[#1f1a17]">
                      {block.meta}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {targetPage.elementsOnPage.length > 0 ? (
            <div className="border-t border-[#efe4d6] pt-3 flex flex-wrap gap-2">
              {targetPage.elementsOnPage.map((el, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center rounded-full border border-[#efe4d6] bg-[#ffffff] px-2.5 py-1 text-[11px] text-[#6f655c]"
                >
                  {el}
                </span>
              ))}
            </div>
          ) : null}
        </article>
      )}
    </div>
  );
}
