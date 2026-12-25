import * as React from 'react';

import { Badge } from '@/components/ui/badge';
import type { CriticReport, PagePlan } from '@/types/contracts';

export interface CriticReportPanelProps {
  page: PagePlan | null;
  criticReport: CriticReport | null;
}

export function CriticReportPanel({
  page,
  criticReport,
}: CriticReportPanelProps) {
  if (!page || !criticReport) {
    return (
      <div className="border border-dashed border-[#e5d7c4] bg-[#fff8ef] p-5 text-sm text-[#6f655c]">
        Denetim raporu, plan tamamlandığında burada görüntülenir.
      </div>
    );
  }

  return (
    <div className="space-y-4 min-w-0">
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 m-0">
        <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3">
          <dt className="text-xs text-[#6f655c]">Sayfa Durumu</dt>
          <dd className="m-0 mt-1">
            <code className="font-tech-mono text-xs font-semibold text-[#1f1a17]">
              {page.page_status}
            </code>
          </dd>
        </div>
        <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3">
          <dt className="text-xs text-[#6f655c]">Hata Sayısı</dt>
          <dd
            className={`m-0 mt-1 text-base font-bold tabular-nums ${
              criticReport.error_count > 0 ? 'text-[#be123c]' : 'text-[#1f1a17]'
            }`}
          >
            {criticReport.error_count}
          </dd>
        </div>
        <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3">
          <dt className="text-xs text-[#6f655c]">Uyarı Sayısı</dt>
          <dd className="m-0 mt-1 text-base font-bold tabular-nums text-[#1f1a17]">
            {criticReport.warning_count}
          </dd>
        </div>
        <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3">
          <dt className="text-xs text-[#6f655c]">Çözülemeyen</dt>
          <dd
            className={`m-0 mt-1 text-base font-bold tabular-nums ${
              criticReport.unresolved.length > 0
                ? 'text-[#be123c]'
                : 'text-[#1f1a17]'
            }`}
          >
            {criticReport.unresolved.length}
          </dd>
        </div>
      </dl>

      {criticReport.unresolved.length > 0 ? (
        <section
          aria-labelledby="unresolved-heading"
          className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] p-4 space-y-2.5"
        >
          <h3
            id="unresolved-heading"
            className="text-sm font-bold text-[#be123c]"
          >
            Çözülemeyen İhlaller ve Veri/Atıf Eksikleri (
            <code className="font-tech-mono text-xs">unresolved</code>)
          </h3>
          <ul className="space-y-2 m-0 p-0 list-none">
            {criticReport.unresolved.map((item, idx) => (
              <li
                key={`${item.code}-${item.slot ?? idx}`}
                className="border border-[#fb7185] bg-[#ffffff] p-2.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="warning">
                    <code className="font-tech-mono text-[11px]">
                      {item.code}
                    </code>
                  </Badge>
                  {item.section_id ? (
                    <code className="font-tech-mono text-[#6f655c]">
                      {item.section_id}
                    </code>
                  ) : null}
                  {item.slot ? (
                    <code className="font-tech-mono text-[#1f1a17]">
                      slots.{item.slot}
                    </code>
                  ) : null}
                </div>
                <p className="text-[#be123c] font-medium break-words">
                  {item.message}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3 text-xs text-[#1f1a17]">
          Çözülemeyen veri, köken veya atıf ihlali bulunmuyor.
        </div>
      )}

      {criticReport.issues.length > 0 ? (
        <section aria-labelledby="all-issues-heading" className="space-y-2">
          <h3
            id="all-issues-heading"
            className="text-sm font-bold text-[#1f1a17]"
          >
            Denetleyici Bulguları
          </h3>
          <ul className="space-y-2 m-0 p-0 list-none">
            {criticReport.issues.map((issue, idx) => (
              <li
                key={`${issue.code}-${idx}`}
                className={`border p-3 text-xs space-y-1 ${
                  issue.severity === 'error'
                    ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                    : 'border-[#e5d7c4] bg-[#fff8ef]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={issue.severity === 'error' ? 'warning' : 'neutral'}
                  >
                    <code className="font-tech-mono text-[11px]">
                      {issue.code}
                    </code>
                  </Badge>
                  <code className="font-tech-mono text-[11px] text-[#6f655c]">
                    {issue.category}
                  </code>
                  {issue.slot ? (
                    <code className="font-tech-mono text-[11px] text-[#1f1a17]">
                      slots.{issue.slot}
                    </code>
                  ) : null}
                </div>
                <p
                  className={
                    issue.severity === 'error'
                      ? 'text-[#be123c] font-medium'
                      : 'text-[#1f1a17]'
                  }
                >
                  {issue.message}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
