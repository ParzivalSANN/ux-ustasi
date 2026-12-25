import * as React from 'react';

import { Badge } from '@/components/ui/badge';
import type { SectionNoFitDecision } from '@/types/contracts';

export interface NoFitPlateProps {
  decision: SectionNoFitDecision;
}

/**
 * CatalogGapNotice bir UI bileşeni değildir; karar şemasındaki d: 'NO_FIT'
 * kaydı kesik çizgi ve teknik çapraz tarama ile eksik yeteneği göstererek render edilir.
 */
export function NoFitPlate({ decision }: NoFitPlateProps) {
  return (
    <section
      aria-label={`Katalog boşluğu: ${decision.section_id}`}
      data-decision="NO_FIT"
      className="border-[1.5px] border-dashed border-[#e5d7c4] bg-[#fff8ef]"
    >
      <div className="no-fit-hatch flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#e5d7c4] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="dashed">
            <code className="font-tech-mono text-[11px]">NO_FIT</code>
          </Badge>
          <span className="text-xs font-semibold text-[#1f1a17]">
            Katalog Boşluğu
          </span>
        </div>
        <code className="font-tech-mono text-xs text-[#6f655c]">
          {decision.section_id}
        </code>
      </div>

      <div className="space-y-3 p-4">
        <p className="text-sm text-[#1f1a17]">{decision.reason}</p>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[#6f655c]">
            Eksik yetenekler
          </div>
          {decision.missing.length > 0 ? (
            <ul className="flex flex-wrap gap-2 p-0 m-0 list-none">
              {decision.missing.map((cap) => (
                <li key={cap}>
                  <Badge variant="framed">
                    <code className="font-tech-mono text-xs">{cap}</code>
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <Badge variant="warning">
              <span>missing alanı boş</span>
            </Badge>
          )}
        </div>

        <p className="text-xs text-[#6f655c]">
          İstek özeti: {decision.intent}
        </p>
      </div>
    </section>
  );
}
