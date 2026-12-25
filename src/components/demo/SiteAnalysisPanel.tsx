'use client';

import * as React from 'react';

import { Badge } from '@/components/ui/badge';
import type { SiteAnalysisSummary } from '@/lib/site-analysis';

export interface SiteAnalysisPanelProps {
  analysis: SiteAnalysisSummary;
  isProbing?: boolean;
}

export function SiteAnalysisPanel({
  analysis,
  isProbing = false,
}: SiteAnalysisPanelProps) {
  const verdictVariant =
    analysis.verdict === 'definite_slop'
      ? 'warning'
      : analysis.verdict === 'advisory_only'
        ? 'framed'
        : 'solid';

  const verdictBadgeLabel =
    analysis.verdict === 'definite_slop'
      ? `${analysis.definiteCount} Kesin Slop`
      : analysis.verdict === 'advisory_only'
        ? `${analysis.advisoryCount} Gözlem`
        : 'Temiz · Slop Yok';

  return (
    <div
      data-site-analysis-report="true"
      data-analysis-verdict={analysis.verdict}
      className={`rounded-3xl border p-4 space-y-3 min-w-0 ${
        analysis.hasDefiniteSlop
          ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]/65'
          : 'border-[#047857] bg-[#ecfdf5]/65'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#6f655c]">
            Analiz
          </div>
          <h3 className="text-sm font-bold text-[#1f1a17] m-0 break-words">
            {isProbing ? 'Site taranıyor ve analiz ediliyor...' : analysis.headline}
          </h3>
        </div>
        <Badge variant={verdictVariant}>{verdictBadgeLabel}</Badge>
      </div>

      {/* Taranan Temel Yapısal Metrikler */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 m-0">
        <div className="rounded-2xl bg-white px-3 py-2">
          <dt className="text-[10px] font-medium text-[#6f655c]">Bölüm</dt>
          <dd className="m-0 text-sm font-bold tabular-nums text-[#1f1a17]">
            {analysis.metrics.sectionCount}
          </dd>
        </div>
        <div className="rounded-2xl bg-white px-3 py-2">
          <dt className="text-[10px] font-medium text-[#6f655c]">Kelime</dt>
          <dd className="m-0 text-sm font-bold tabular-nums text-[#1f1a17]">
            {analysis.metrics.wordCount}
          </dd>
        </div>
        <div className="rounded-2xl bg-white px-3 py-2">
          <dt className="text-[10px] font-medium text-[#6f655c]">H1 Başlık</dt>
          <dd
            className={`m-0 text-sm font-bold tabular-nums ${
              analysis.metrics.h1Count !== 1 && analysis.sourceKind === 'external-url'
                ? 'text-[#be123c]'
                : 'text-[#1f1a17]'
            }`}
          >
            {analysis.metrics.h1Count}
          </dd>
        </div>
        <div className="rounded-2xl bg-white px-3 py-2">
          <dt className="text-[10px] font-medium text-[#6f655c]">
            Eksik Alt Metin
          </dt>
          <dd
            className={`m-0 text-sm font-bold tabular-nums ${
              analysis.metrics.missingAltCount > 0
                ? 'text-[#be123c]'
                : 'text-[#1f1a17]'
            }`}
          >
            {analysis.metrics.missingAltCount}
          </dd>
        </div>
      </dl>

      {/* Kesin Slop / UX Bulguları Listesi */}
      {analysis.findings.length > 0 ? (
        <ul
          data-analysis-findings-list="true"
          className="m-0 p-0 list-none space-y-2"
        >
          {analysis.findings.map((finding) => (
            <li
              key={finding.id}
              data-finding-severity={finding.severity}
              className="rounded-2xl bg-white text-xs"
            >
              <details className="group">
              <summary className="flex list-none flex-wrap items-center justify-between gap-1.5 px-3 py-2">
                <span className="font-bold text-[#1f1a17] break-words">
                  {finding.title}
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    finding.severity === 'definite'
                      ? 'bg-[#be123c] text-[#ffffff]'
                      : 'bg-[#f7efe4] text-[#6f655c]'
                  }`}
                >
                  {finding.severity === 'definite' ? 'Kesin Slop' : 'Gözlem'}
                </span>
              </summary>
              <div className="space-y-1 px-3 pb-2.5">
                <p className="m-0 text-[11px] text-[#6f655c] break-words">
                  {finding.evidence}
                </p>
                <p className="m-0 text-[11px] text-[#047857] break-words">
                  → {finding.recommendation}
                </p>
              </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl bg-white px-3 py-2.5 text-xs text-[#065f46]">
          Belirgin slop yok.
        </div>
      )}

    </div>
  );
}
