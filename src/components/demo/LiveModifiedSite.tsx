'use client';

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { NoFitPlate } from '@/components/catalog/NoFitPlate';
import { SectionRenderer } from '@/components/catalog/SectionRenderer';
import { buildInjectedBlock, buildModifiedSiteDoc } from '@/lib/live-site';
import type { SectionDecision } from '@/types/contracts';

/**
 * Sitenin gerçek HTML'i + yerleştirilen bileşen, iframe içinde canlı.
 * sandbox="allow-scripts" (same-origin yok): site script'leri çalışır ama bu uygulamaya erişemez.
 */
export function LiveModifiedSite({
  url,
  sections,
  highlight,
}: {
  url: string;
  sections: SectionDecision[];
  highlight: boolean;
}) {
  const [site, setSite] = React.useState<
    { status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; html: string; finalUrl: string }
  >({ status: 'loading' });

  React.useEffect(() => {
    let alive = true;
    setSite({ status: 'loading' });
    (async () => {
      try {
        const res = await fetch('/api/site-html', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const body = (await res.json()) as { html?: string; finalUrl?: string; error?: string };
        if (!res.ok || !body.html) throw new Error(body.error ?? 'Site çekilemedi.');
        if (alive) setSite({ status: 'ok', html: body.html, finalUrl: body.finalUrl ?? url });
      } catch (e) {
        if (alive) setSite({ status: 'error', message: e instanceof Error ? e.message : 'Site çekilemedi.' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [url]);

  const srcDoc = React.useMemo(() => {
    if (site.status !== 'ok') return null;
    const markup = sections
      .map((s) =>
        renderToStaticMarkup(
          s.d === 'SELECT' ? <SectionRenderer decision={s} /> : <NoFitPlate decision={s} />,
        ),
      )
      .join('');
    // Bu uygulamanın derlenmiş CSS'i (Tailwind) bileşenin Shadow DOM'una bağlanır
    const stylesheets = Array.from(document.styleSheets)
      .map((s) => s.href)
      .filter((h): h is string => Boolean(h && h.includes('/_next/static/css/')));
    return buildModifiedSiteDoc(
      site.html,
      site.finalUrl,
      buildInjectedBlock({ markup, stylesheets, highlight }),
    );
  }, [site, sections, highlight]);

  return (
    <div
      data-live-modified-site="true"
      className="overflow-hidden rounded-2xl border-[1.5px] border-[#047857] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe4d6] bg-[#ecfdf5] px-4 py-2 text-xs">
        <span className="font-bold text-[#065f46]">Canlı · gerçek site + yerleştirilen bileşen</span>
        <code className="font-tech-mono text-[11px] text-[#6f655c] break-all">{url}</code>
      </div>
      {srcDoc ? (
        <iframe
          title="Değişmiş site (canlı)"
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className="block h-[760px] w-full bg-white"
        />
      ) : (
        <div className="flex h-[300px] items-center justify-center px-6 text-center text-sm text-[#6f655c]">
          {site.status === 'error' ? `Canlı görünüm alınamadı: ${site.message}` : 'Site yükleniyor…'}
        </div>
      )}
    </div>
  );
}
