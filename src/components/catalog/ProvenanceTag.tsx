import * as React from 'react';

import { Badge } from '@/components/ui/badge';

export interface ProvenanceTagProps {
  raw: unknown;
  /** Ana kartlarda ham slot yolu yerine gösterilecek sade Türkçe alan adı */
  fieldLabel?: string;
  /** Teknik görünümlerde opsiyonel ham slot yolu */
  slotPath?: string;
}

function isValidHttpUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val);
}

/**
 * Köken (provenance) göstergesi: yalnızca renkle değil biçimle de ayrışır.
 * - user: dolu koyu mürekkep etiket
 * - sample: kesikli çerçeve
 * - source: çerçeveli kutu + url ve accessed atıf satırı (eksikse ikaz turuncusu)
 */
export function ProvenanceTag({
  raw,
  fieldLabel,
  slotPath,
}: ProvenanceTagProps) {
  const renderSuffix = (mutedOnDark = false) => {
    if (fieldLabel) {
      return (
        <span className={mutedOnDark ? 'opacity-85' : 'text-[#6f655c]'}>
          · {fieldLabel}
        </span>
      );
    }
    if (slotPath) {
      return (
        <code
          className={`font-tech-mono text-[11px] ${mutedOnDark ? 'opacity-85' : ''}`}
        >
          {slotPath}
        </code>
      );
    }
    return null;
  };

  if (typeof raw !== 'object' || raw === null) {
    return (
      <div
        className="inline-flex flex-wrap items-center gap-1.5"
        data-provenance="missing"
      >
        <Badge variant="warning">
          <span>Köken eksik</span>
          {renderSuffix(false)}
        </Badge>
      </div>
    );
  }

  const record = raw as Record<string, unknown>;
  const provenance =
    typeof record.provenance === 'string' ? record.provenance : undefined;

  if (provenance === 'user') {
    return (
      <div
        className="inline-flex flex-wrap items-center gap-1.5"
        data-provenance="user"
      >
        <Badge variant="solid">
          <span>Kullanıcı verisi</span>
          {renderSuffix(true)}
        </Badge>
      </div>
    );
  }

  if (provenance === 'sample') {
    return (
      <div
        className="inline-flex flex-wrap items-center gap-1.5"
        data-provenance="sample"
      >
        <Badge variant="dashed">
          <span>Örnek veri</span>
          {renderSuffix(false)}
        </Badge>
      </div>
    );
  }

  if (provenance === 'source') {
    const citation = record.citation as Record<string, unknown> | undefined;
    const validUrl = isValidHttpUrl(citation?.url);
    const validDate = isValidDateString(citation?.accessed);

    if (!validUrl || !validDate) {
      return (
        <div
          className="inline-flex flex-wrap items-center gap-1.5"
          data-provenance="source-missing-citation"
        >
          <Badge variant="warning">
            <span>Kaynak: Atıf eksik</span>
            {renderSuffix(false)}
          </Badge>
        </div>
      );
    }

    const citationUrl = citation!.url as string;
    const accessed = citation!.accessed as string;
    let displayHost = citationUrl;
    try {
      displayHost = new URL(citationUrl).hostname;
    } catch {
      displayHost = citationUrl;
    }

    return (
      <div
        className="inline-flex max-w-full flex-wrap items-center gap-1.5"
        data-provenance="source"
      >
        <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-full border-[1.5px] border-[#e5d7c4] bg-[#ffffff] px-2 py-0.5 text-xs text-[#1f1a17]">
          <span className="font-semibold">
            Kaynak{fieldLabel ? ` (${fieldLabel})` : ''}
          </span>
          <span aria-hidden="true" className="text-[#e5d7c4]">
            |
          </span>
          <a
            href={citationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-tech-mono break-all underline decoration-[#1f1a17] underline-offset-2 hover:bg-[#f7efe4]"
          >
            {displayHost}
          </a>
          <span className="text-[11px] text-[#6f655c]">
            erişim: {accessed}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1.5"
      data-provenance="invalid"
    >
      <Badge variant="warning">
        <span>Geçersiz köken</span>
        {provenance ? (
          <code className="font-tech-mono text-[11px]">{provenance}</code>
        ) : null}
      </Badge>
    </div>
  );
}
