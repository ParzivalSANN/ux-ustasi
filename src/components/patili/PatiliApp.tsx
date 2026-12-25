'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { animate, motion, useReducedMotion } from 'framer-motion';

import { SPRITE_FRAMES } from '@/lib/patili/config';
import { accentBtn, btn, disabledReasonCls, ghostBtn } from '@/components/patili/ui';
import type { ZoomCommand } from '@/components/patili/VillageScene';
import type { PlotPicker } from '@/components/patili/GardenEditorScene';
import {
  ANIMAL_RULES,
  COMPONENT_BY_ID,
  DONATION_AMOUNTS,
  PACKAGE_BY_ID,
  isPackageActive,
  PLOT_PACKAGES,
  RESERVATION_MINUTES,
  SLOTS_PER_PLOT,
  type ComponentId,
} from '@/lib/patili/config';
import { canGoTo, CHECKOUT_STEPS, formatCountdown, remainingMs, stepBlocker, summarize, type CheckoutStep, type StepBlocker } from '@/lib/patili/checkout';
import { renderCertificatePng } from '@/lib/patili/certificate';
import { PAYMENT_RETURN_MESSAGE } from '@/lib/patili/payments';
import { DONATION_STEPS, type TimelineEntry } from '@/lib/patili/donation';
import { t } from '@/lib/patili/i18n';
import { citiesOf, filterOrganizations, ORG_TYPES, type Organization, type OrgType } from '@/lib/patili/organizations';
import { addressCode, chunkCount, formatAddress, type Rect } from '@/lib/patili/layout';
import { animalsFor, spent, suggestComponents } from '@/lib/patili/rules';
import { gardenPlotIds, gardenItems, type Donor } from '@/lib/patili/service';
import { usePatili } from '@/lib/patili/store';

// WebGL yalnızca tarayıcıda
const VillageScene = dynamic(() => import('@/components/patili/VillageScene').then((m) => m.VillageScene), {
  ssr: false,
});
const GardenEditor = dynamic(() => import('@/components/patili/GardenEditor').then((m) => m.GardenEditor), { ssr: false });

const ANIMAL_BY_ID = Object.fromEntries(ANIMAL_RULES.map((a) => [a.id, a]));
const INCREASE_STEP = 100;
const card = 'rounded-2xl bg-white p-3 dark:bg-[#2b241f]';
const muted = 'text-[#5b4a3a] dark:text-[#c9b8a4]';
const alertCls =
  'm-0 rounded-2xl bg-[#fff1e6] px-3 py-2 text-sm font-bold text-[#7a3510] dark:bg-[#3a2418] dark:text-[#ffd2b0]';

function Counter({ value, format }: { value: number; format: (n: number) => string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = React.useState(value);
  const prev = React.useRef(value);
  React.useEffect(() => {
    if (reduced) {
      setShown(value);
      prev.current = value;
      return;
    }
    const controls = animate(prev.current, value, { duration: 0.9, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) });
    prev.current = value;
    return () => controls.stop();
  }, [value, reduced]);
  return <span className="tabular-nums">{format(shown)}</span>;
}

export function PatiliApp() {
  const reduced = Boolean(useReducedMotion());
  const init = usePatili((s) => s.init);
  const ready = usePatili((s) => s.ready);
  const summary = usePatili((s) => s.summary);
  const loadedCount = usePatili((s) => Object.keys(s.loadedChunks).length);
  const lightMode = usePatili((s) => s.lightMode);
  const lightModeReason = usePatili((s) => s.lightModeReason);
  const setLightMode = usePatili((s) => s.setLightMode);
  const findEmpty = usePatili((s) => s.findEmpty);
  const loadError = usePatili((s) => s.loadError);
  const selection = usePatili((s) => s.selection);
  const editorGardenId = usePatili((s) => s.editorGardenId);
  const closeEditor = usePatili((s) => s.closeEditor);
  const draftEditorOpen = usePatili((s) => s.draftEditorOpen);
  const closeDraftEditor = usePatili((s) => s.closeDraftEditor);
  const checkout = usePatili((s) => s.checkout);
  const updateCheckout = usePatili((s) => s.updateCheckout);
  const selectByCode = usePatili((s) => s.selectByCode);
  const [zoomCmd, setZoomCmd] = React.useState<ZoomCommand>(null);
  const [evening, setEvening] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(true);
  const [sceneReady, setSceneReady] = React.useState(false);
  // 3D paketi (~200 KB) ilk boyamayı geciktirmesin: veri gelince ve tarayıcı boşa çıkınca indirilir
  const [sceneWanted, setSceneWanted] = React.useState(false);
  React.useEffect(() => {
    if (!ready) return;
    if (!('requestIdleCallback' in window)) return void setSceneWanted(true);
    const h = window.requestIdleCallback(() => setSceneWanted(true), { timeout: 1500 });
    return () => window.cancelIdleCallback(h);
  }, [ready]);

  React.useEffect(() => {
    void init();
    // Zayıf cihaz: baştan hafif mod (FPS düşüşünü sahnedeki PerformanceMonitor yakalar)
    if ((navigator.hardwareConcurrency ?? 8) <= 4) usePatili.getState().setLightMode(true, 'auto-cpu');
  }, [init]);
  // Paylaşım linki: /patili-arsalar#C4-7-3 haritayı o bahçeye uçurup seçer
  React.useEffect(() => {
    if (!ready) return;
    if (window.location.hash) selectByCode(window.location.hash);
    const onHash = () => selectByCode(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ready, selectByCode]);
  // Mobilde bir alan seçilince alttaki sayfa açılır
  React.useEffect(() => {
    if (selection) setSheetOpen(true);
  }, [selection]);

  // Sayaçlar tüm haritayı kapsar; yüklü parçalardan değil sunucu özetinden gelir
  const stats = { plots: summary?.ownedPlots ?? 0, donors: summary?.donors ?? 0, total: summary?.total ?? 0, animals: summary?.animals ?? 0 };
  const loading = !loadError && (!sceneReady || loadedCount === 0);

  const num = (n: number) => n.toLocaleString('tr-TR');
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#cfe7f5] text-[#2b2118] dark:text-[#f5ede3]" style={{ fontFamily: 'var(--font-nunito)' }}>
      <style>{`@keyframes patili-spin{to{background-position-x:-${SPRITE_FRAMES * 48}px}}.patili-spin{animation:patili-spin 2.4s steps(${SPRITE_FRAMES}) infinite}.patili-stats{top:auto!important;left:auto!important;right:12px!important;bottom:calc(60dvh + 12px)!important}@media (min-width:1024px){.patili-stats{right:404px!important;bottom:12px!important}}@keyframes patili-pop{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.2);opacity:1}100%{transform:scale(1)}}.patili-pop{animation:patili-pop .6s cubic-bezier(.2,1.4,.4,1) both}@keyframes patili-heart{0%{transform:translate(-50%,0) scale(.6);opacity:0}20%{opacity:1}100%{transform:translate(-50%,-48px) scale(1.1);opacity:0}}.patili-heart{color:#e0457b;font-size:14px;animation:patili-heart 1.6s ease-out 3 both}@media (prefers-reduced-motion:reduce){.patili-pop,.patili-heart{animation:none}}`}</style>
      <div className="absolute inset-0">
        {sceneWanted ? <VillageScene evening={evening} reduced={reduced} zoomCmd={zoomCmd} paused={editorGardenId !== null || draftEditorOpen} onReady={() => setSceneReady(true)} /> : null}
      </div>
      {loading ? <LoadingOverlay ready={ready} sceneReady={sceneReady} loaded={loadedCount} /> : null}

      {/* Üst şerit: başlık + sayaçlar + eylemler (dar ekranda alt satıra sarar) */}
      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start gap-2 p-3 sm:gap-3 sm:p-4 lg:pr-[404px]">
        <div className="pointer-events-auto rounded-3xl bg-white/95 px-4 py-2.5 shadow-sm dark:bg-[#231d19]/95">
          <h1 className="m-0 text-xl font-bold leading-tight sm:text-2xl" style={{ fontFamily: 'var(--font-fredoka)' }}>
            🐾 {t.app.title}
          </h1>
          <dl className="m-0 mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] sm:grid-cols-4 sm:text-xs">
            {(
              [
                [t.app.stats.plots, stats.plots, num],
                [t.app.stats.donors, stats.donors, num],
                [t.app.stats.total, stats.total, t.common.currency],
                [t.app.stats.animals, stats.animals, num],
              ] as const
            ).map(([label, v, format]) => (
              <div key={label} className="min-w-0">
                <dt className={`whitespace-nowrap ${muted}`}>{label}</dt>
                <dd className="m-0 whitespace-nowrap text-sm font-extrabold sm:text-base">
                  <Counter value={v} format={format} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <button type="button" className={`pointer-events-auto ${accentBtn}`} onClick={() => void findEmpty()}>
          {t.app.findEmpty}
        </button>
        <div className="pointer-events-auto ml-auto flex gap-2">
          <button type="button" aria-label={t.app.zoomIn} className={`${ghostBtn} w-11 px-0 text-xl`} onClick={() => setZoomCmd({ kind: 'in', at: Date.now() })}>
            +
          </button>
          <button type="button" aria-label={t.app.zoomOut} className={`${ghostBtn} w-11 px-0 text-xl`} onClick={() => setZoomCmd({ kind: 'out', at: Date.now() })}>
            −
          </button>
          <button type="button" className={ghostBtn} onClick={() => setZoomCmd({ kind: 'all', at: Date.now() })}>
            {t.app.zoomAll}
          </button>
          <button type="button" aria-pressed={evening} aria-label={evening ? t.app.toDay : t.app.toEvening} className={`${ghostBtn} w-11 px-0`} onClick={() => setEvening((e) => !e)}>
            {evening ? '🌇' : '☀️'}
          </button>
          <button
            type="button"
            aria-pressed={lightMode}
            title={lightMode && lightModeReason ? t.perf.lightReasons[lightModeReason] : undefined}
            className={`${ghostBtn} w-11 px-0 sm:w-auto sm:px-4 ${lightMode ? '!bg-[#2b2118] !text-white dark:!bg-[#f5ede3] dark:!text-[#2b2118]' : ''}`}
            onClick={() => setLightMode(!lightMode, 'manual')}
          >
            <span aria-hidden="true">🪶</span>
            <span className="sr-only sm:not-sr-only sm:ml-1">{t.perf.lightMode}</span>
          </button>
        </div>
      </header>

      {loadError ? (
        <p role="alert" className="absolute left-1/2 top-1/2 m-0 -translate-x-1/2 rounded-2xl bg-white px-5 py-3 font-bold text-[#7a3510]">
          {t.app.loadError(loadError)}
        </p>
      ) : null}
      <p className={`absolute bottom-2 left-3 m-0 hidden rounded-full bg-white/90 px-3 py-1 text-[11px] dark:bg-[#231d19]/90 lg:block ${muted}`}>{t.app.sampleNote}</p>

      {/* Panel: ≥1024px sağda (380px), altında tam genişlik alttan açılan sayfa */}
      <aside
        className={`absolute inset-x-0 bottom-0 z-10 flex max-h-[60dvh] flex-col rounded-t-3xl bg-[#fffaf3] shadow-[0_-10px_30px_-12px_rgba(60,40,20,0.35)] transition-transform dark:bg-[#1c1714] lg:inset-x-auto lg:bottom-3 lg:right-3 lg:top-3 lg:max-h-none lg:w-[380px] lg:rounded-3xl ${
          sheetOpen ? 'translate-y-0' : 'translate-y-[calc(100%-52px)] lg:translate-y-0'
        }`}
      >
        <button type="button" className="flex min-h-[44px] shrink-0 items-center justify-center lg:hidden" aria-expanded={sheetOpen} aria-label={sheetOpen ? t.app.sheetClose : t.app.sheetOpen} onClick={() => setSheetOpen((o) => !o)}>
          <span className="h-1.5 w-12 rounded-full bg-[#c9b8a4]" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-5 lg:pt-5">
          <Panel reduced={reduced} />
          <p className={`m-0 mt-4 text-[11px] lg:hidden ${muted}`}>{t.app.sampleNote}</p>
        </div>
      </aside>

      {editorGardenId ? <GardenEditor gardenId={editorGardenId} reduced={reduced} onClose={closeEditor} /> : null}
      {draftEditorOpen && checkout?.organizationId ? (
        <GardenEditor
          reduced={reduced}
          onClose={closeDraftEditor}
          target={{
            w: PACKAGE_BY_ID[checkout.packageId].w,
            h: PACKAGE_BY_ID[checkout.packageId].h,
            amount: checkout.amount,
            organizationId: checkout.organizationId,
            items: checkout.items,
            onSave: (items) => updateCheckout({ items }),
            increase: (() => {
              const next = DONATION_AMOUNTS.find((a) => a > checkout.amount);
              return next ? { by: next - checkout.amount, apply: () => updateCheckout({ amount: next }) } : null;
            })(),
          }}
        />
      ) : null}
    </div>
  );
}

function LoadingOverlay({ ready, sceneReady, loaded }: { ready: boolean; sceneReady: boolean; loaded: number }) {
  const { cols, rows } = chunkCount();
  const total = cols * rows;
  const steps = [
    { label: t.perf.loadingSteps.data, done: ready },
    { label: t.perf.loadingSteps.scene, done: sceneReady },
    { label: t.perf.loadingSteps.chunks(loaded, total), done: loaded > 0 },
  ];
  const value = steps.filter((s) => s.done).length;
  return (
    <div className="absolute inset-0 z-[5] grid place-items-center bg-[#cfe7f5]" role="status" aria-live="polite">
      {/* iskelet: soluk arsa ızgarası */}
      <div aria-hidden="true" className="absolute inset-0 animate-pulse opacity-60 motion-reduce:animate-none" style={{ backgroundImage: 'linear-gradient(#b9d99a 2px,transparent 2px),linear-gradient(90deg,#b9d99a 2px,transparent 2px)', backgroundSize: '28px 28px', backgroundColor: '#d7ecc0' }} />
      <div className="relative w-[min(320px,85vw)] rounded-3xl bg-white/95 p-5 text-[#2b2118] shadow-sm">
        <p className="m-0 font-bold" style={{ fontFamily: 'var(--font-fredoka)' }}>🐾 {t.perf.progressLabel}</p>
        <progress className="mt-3 h-2 w-full accent-[#FF7A1A]" max={steps.length} value={value} aria-label={t.perf.progressLabel} />
        <ul className="m-0 mt-3 list-none space-y-1 p-0 text-sm">
          {steps.map((s) => (
            <li key={s.label} className={s.done ? '' : 'text-[#5b4a3a]'}>
              <span aria-hidden="true">{s.done ? '✓' : '…'}</span> {s.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function RevokedNotice() {
  const revoked = usePatili((s) => s.summary?.myRevoked);
  if (!revoked?.length) return null;
  return (
    <div className="space-y-2">
      {revoked.map((r) => (
        <p key={r.donorId} role="status" className={alertCls}>
          {t.mine.revoked(r.name, r.reason)} {r.refund === 'refunded' ? t.mine.refundDone : t.mine.refundPending}
        </p>
      ))}
    </div>
  );
}

function Panel({ reduced }: { reduced: boolean }) {
  const selection = usePatili((s) => s.selection);
  const plots = usePatili((s) => s.plots);
  const donors = usePatili((s) => s.donors);
  const myGardenIds = usePatili((s) => s.myGardenIds);
  const clearSelection = usePatili((s) => s.clearSelection);
  const checkout = usePatili((s) => s.checkout);

  if (!selection || plots.length === 0) {
    return (
      <div className="space-y-5">
        <RevokedNotice />
        <RulesCard />
        <MyGardensList />
      </div>
    );
  }
  const garden = selection.kind === 'garden' ? donors[selection.id] : undefined;
  const key = selection.kind === 'garden' ? selection.id : `free-${selection.x}-${selection.y}`;
  return (
    <motion.div key={key} initial={reduced ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <button type="button" className="min-h-[44px] text-sm font-bold text-[#a14a0b] dark:text-[#ffa25c]" onClick={clearSelection}>
        {t.common.clearSelection}
      </button>
      {checkout?.step === 'done' ? (
        <CheckoutFlow reduced={reduced} />
      ) : selection.kind === 'free' ? (
        <CheckoutFlow reduced={reduced} />
      ) : garden && myGardenIds.includes(garden.id) ? (
        <MyGarden garden={garden} reduced={reduced} />
      ) : garden ? (
        <OtherGarden garden={garden} />
      ) : null}
      {selection.kind === 'garden' ? <MyGardensList /> : null}
    </motion.div>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="m-0 text-xl font-bold [overflow-wrap:anywhere]" style={{ fontFamily: 'var(--font-fredoka)' }}>
      {children}
    </h2>
  );
}

function PackagePicker() {
  const packageId = usePatili((s) => s.packageId);
  const setPackage = usePatili((s) => s.setPackage);
  return (
    <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
      <legend className="text-sm font-extrabold">{t.packages.title}</legend>
      <div className="grid grid-cols-2 gap-2">
        {PLOT_PACKAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={packageId === p.id}
            disabled={!isPackageActive(p.id)}
            onClick={() => setPackage(p.id)}
            className={`min-h-[44px] min-w-0 rounded-2xl border-2 px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${packageId === p.id ? 'border-[#FF7A1A] bg-white dark:bg-[#2b241f]' : 'border-[#e6d9c6] bg-white/70 dark:border-[#4a4038] dark:bg-[#2b241f]/70'}`}
          >
            <span className="flex items-center gap-2">
              {/* paket şeklinin küçük çizimi */}
              <span aria-hidden="true" className="grid shrink-0 gap-px" style={{ gridTemplateColumns: `repeat(${p.w}, 8px)` }}>
                {Array.from({ length: p.w * p.h }, (_, i) => (
                  <span key={i} className={`h-2 w-2 rounded-[2px] ${packageId === p.id ? 'bg-[#4f9c3a]' : 'bg-[#a9d774]'}`} />
                ))}
              </span>
              <b className="text-sm">{p.name}</b>
            </span>
            <span className={`mt-0.5 block whitespace-nowrap text-xs tabular-nums ${muted}`}>{t.packages.size(p.w, p.h)}</span>
            <span className={`block whitespace-nowrap text-xs tabular-nums ${muted}`}>{isPackageActive(p.id) ? t.packages.min(t.common.currency(p.minDonation)) : t.packages.inactive}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function RulesCard() {
  const placementError = usePatili((s) => s.placementError);
  return (
    <div className="space-y-4">
      <H2>{t.rules.title}</H2>
      <p className={`m-0 text-sm ${muted}`}>{t.rules.intro}</p>
      <PackagePicker />
      <p className={`m-0 text-xs ${muted}`}>{t.packages.ghostHint}</p>
      {placementError ? (
        <p role="alert" className={alertCls}>
          {placementError}
        </p>
      ) : null}
      <div className={card}>
        <h3 className="m-0 mb-2 text-sm font-extrabold">{t.rules.cardTitle}</h3>
        <ul className="m-0 list-none space-y-1.5 p-0 text-sm">
          {ANIMAL_RULES.map((r) => (
            <li key={r.id}>
              <span className="mr-1.5" aria-hidden="true">
                {r.emoji}
              </span>
              <b>{r.name}:</b> {r.requires.map((g) => g.map((c) => COMPONENT_BY_ID[c].name).join(t.rules.or)).join(t.rules.and)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Adres + paylaşım linkini kopyalama (pano yoksa linki seçilebilir alanda gösterir). */
function AddressBlock({ rect, own }: { rect: Rect; own: boolean }) {
  const [state, setState] = React.useState<'idle' | 'copied' | 'failed'>('idle');
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}#${addressCode(rect)}`;
  const share = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className={`space-y-2 ${card}`}>
      <div>
        <div className={`text-xs font-bold ${muted}`}>{t.address.label}</div>
        <div className="text-sm font-bold">{formatAddress(rect)}</div>
      </div>
      <button type="button" className={`${ghostBtn} w-full`} onClick={() => void share()}>
        🔗 {own ? t.address.share : t.address.shareOther}
      </button>
      {state === 'copied' ? (
        <p role="status" className="m-0 text-xs font-bold text-[#22401a] dark:text-[#bfe3a8]">
          {t.address.copied}
        </p>
      ) : null}
      {state === 'failed' ? (
        <label className="block space-y-1 text-xs">
          <span className="font-bold">{t.address.copyFailed}</span>
          <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label={t.address.linkLabel} className="min-h-[44px] w-full rounded-xl border border-[#cdbba3] bg-[#fffaf3] px-2 dark:border-[#5b4e43] dark:bg-[#1c1714]" />
        </label>
      ) : null}
    </div>
  );
}

function MyGardensList() {
  const myGardenIds = usePatili((s) => s.myGardenIds);
  const donors = usePatili((s) => s.donors);
  const selection = usePatili((s) => s.selection);
  const selectGarden = usePatili((s) => s.selectGarden);
  if (myGardenIds.length === 0) return null;
  return (
    <section aria-labelledby="my-gardens" className="space-y-2">
      <h3 id="my-gardens" className="m-0 text-sm font-extrabold">
        🏡 {t.myGardens.title} ({myGardenIds.length})
      </h3>
      <ul className="m-0 list-none space-y-1.5 p-0">
        {myGardenIds.map((id) => {
          const d = donors[id];
          if (!d) return null;
          const current = selection?.kind === 'garden' && selection.id === id;
          return (
            <li key={id}>
              <button
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => selectGarden(id)}
                className={`min-h-[44px] w-full rounded-2xl border px-3 py-2 text-left text-sm ${current ? 'border-[#FF7A1A] bg-white dark:bg-[#2b241f]' : 'border-[#e6d9c6] bg-white/70 hover:border-[#b85a10] dark:border-[#4a4038] dark:bg-[#2b241f]/70'}`}
              >
                <b>{PACKAGE_BY_ID[d.packageId].name}</b> · {formatAddress(d)} {current ? <span className={muted}>{t.myGardens.current}</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function OrgLogo({ org }: { org: Organization }) {
  return (
    <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-extrabold text-white" style={{ backgroundColor: org.logo.color }}>
      {org.logo.initials}
    </span>
  );
}

function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#e3f4dc] px-2 py-0.5 text-[11px] font-bold text-[#22401a] dark:bg-[#1e2b18] dark:text-[#bfe3a8]">✓ {t.org.verified}</span>
  ) : (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border border-dashed border-[#a8957c] px-2 py-0.5 text-[11px] font-bold ${muted}`}>{t.org.unverified}</span>
  );
}

function OrgCard({ org, compact = false }: { org: Organization; compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <OrgLogo org={org} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <b className="text-sm">{org.name}</b>
          <VerifiedBadge verified={org.verified} />
        </div>
        <div className={`text-xs ${muted}`}>
          {org.city} · {t.org.types[org.type]}
        </div>
        {compact ? null : (
          <>
            <p className="m-0 text-xs">{org.description}</p>
            <p className={`m-0 text-xs ${muted}`}>
              {t.org.needs} {org.needs.map((c) => COMPONENT_BY_ID[c].name).join(', ')}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** Şehir ve türe göre süzülebilir kurum seçimi (radyo grubu). */
function OrgPicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const orgs = usePatili((s) => s.orgs);
  const [city, setCity] = React.useState<string>('');
  const [type, setType] = React.useState<OrgType | ''>('');
  const list = filterOrganizations(Object.values(orgs), { city: city || null, type: type || null });
  return (
    <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
      <legend className="text-sm font-extrabold">{t.org.title}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1 text-xs font-bold">
          <span>{t.org.cityLabel}</span>
          <select value={city} onChange={(e) => setCity(e.target.value)} className="min-h-[44px] w-full rounded-xl border border-[#cdbba3] bg-white px-2 text-sm dark:border-[#5b4e43] dark:bg-[#2b241f]">
            <option value="">{t.org.cityAll}</option>
            {citiesOf(Object.values(orgs)).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-bold">
          <span>{t.org.typeLabel}</span>
          <select value={type} onChange={(e) => setType(e.target.value as OrgType | '')} className="min-h-[44px] w-full rounded-xl border border-[#cdbba3] bg-white px-2 text-sm dark:border-[#5b4e43] dark:bg-[#2b241f]">
            <option value="">{t.org.typeAll}</option>
            {ORG_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {t.org.types[tp]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div role="radiogroup" aria-label={t.org.title} className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
        {list.length === 0 ? <p className={`m-0 text-sm ${muted}`}>{t.org.none}</p> : null}
        {list.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`block w-full rounded-2xl border-2 p-3 text-left ${value === o.id ? 'border-[#FF7A1A] bg-white dark:bg-[#2b241f]' : 'border-[#e6d9c6] bg-white/70 dark:border-[#4a4038] dark:bg-[#2b241f]/70'}`}
          >
            <OrgCard org={o} />
          </button>
        ))}
      </div>
      <p className={`m-0 text-[11px] ${muted}`}>{t.org.sampleNote}</p>
    </fieldset>
  );
}

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Bağışın yolculuğu: tamamlanan adımlar tarihli, sıradaki "bekleniyor". */
function Timeline({ timeline }: { timeline: TimelineEntry[] }) {
  return (
    <section aria-labelledby="timeline-title" className={`space-y-2 ${card}`}>
      <h3 id="timeline-title" className="m-0 text-sm font-extrabold">
        {t.timeline.title}
      </h3>
      <ol className="m-0 list-none space-y-0 p-0">
        {DONATION_STEPS.map((step, i) => {
          const entry = timeline[i];
          const isNext = !entry && i === timeline.length;
          return (
            <li key={step} className="relative flex gap-3 pb-3 last:pb-0">
              {i < DONATION_STEPS.length - 1 ? (
                <span aria-hidden="true" className={`absolute left-[11px] top-6 h-[calc(100%-18px)] w-0.5 ${entry ? 'bg-[#4f9c3a]' : 'bg-[#e6d9c6] dark:bg-[#4a4038]'}`} />
              ) : null}
              <span
                aria-hidden="true"
                className={`relative grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${entry ? 'bg-[#4f9c3a] text-white' : isNext ? 'border-2 border-[#FF7A1A] bg-white text-[#a14a0b] dark:bg-[#2b241f]' : 'border-2 border-[#e6d9c6] bg-white dark:border-[#4a4038] dark:bg-[#2b241f]'}`}
              >
                {entry ? '✓' : i + 1}
              </span>
              <div className="min-w-0 text-sm">
                <div className="font-bold">{t.timeline.steps[step]}</div>
                <div className={`text-xs ${muted}`}>{entry ? dateFmt.format(new Date(entry.at)) : t.timeline.pending}</div>
                {entry?.proof ? (
                  <a href={entry.proof.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-[44px] items-center gap-2 text-xs font-bold text-[#a14a0b] underline dark:text-[#ffa25c]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={entry.proof.url} alt={entry.proof.caption} width={64} height={44} className="h-11 w-16 rounded-lg object-cover" />
                    {t.timeline.proofLink}
                  </a>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const GardenPreview = dynamic(() => import('@/components/patili/GardenEditorScene').then((m) => m.GardenEditorScene), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm">{t.app.loading}</div>,
});

function NavButtons({ onBack, onNext, nextLabel, blocker, busy = false }: { onBack?: () => void; onNext: () => void; nextLabel: string; blocker: StepBlocker | null; busy?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        {onBack ? (
          <button type="button" className={ghostBtn} onClick={onBack}>
            {t.checkout.back}
          </button>
        ) : null}
        <button type="button" className={`${accentBtn} flex-1`} disabled={blocker !== null || busy} aria-describedby={blocker ? 'step-reason' : undefined} onClick={onNext}>
          {nextLabel}
        </button>
      </div>
      {blocker ? (
        <p id="step-reason" className={`m-0 text-center ${disabledReasonCls}`}>
          {t.checkout.blockers[blocker]}
        </p>
      ) : null}
    </div>
  );
}

function Stepper({ step }: { step: CheckoutStep }) {
  const go = usePatili((s) => s.goCheckoutStep);
  const c = usePatili((s) => s.checkout);
  const at = CHECKOUT_STEPS.indexOf(step);
  return (
    <nav aria-label={t.checkout.stepsLabel} className="space-y-1.5">
      <ol className="m-0 flex list-none items-center gap-1 p-0">
        {CHECKOUT_STEPS.map((s, i) => {
          const reachable = c !== null && s !== step && i < at && canGoTo(step, s, c) && step !== 'payment';
          const cls = `grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold ${
            i < at ? 'bg-[#3f9c4a] text-white' : i === at ? 'bg-[#FF7A1A] text-[#2b2118]' : 'border border-[#cdbba3] bg-white text-[#5b4a3a] dark:border-[#5b4e43] dark:bg-[#2b241f] dark:text-[#c9b8a4]'
          }`;
          return (
            <li key={s} className="flex flex-1 items-center gap-1 last:flex-none">
              {reachable ? (
                <button type="button" className="-m-2 grid min-h-[44px] min-w-[44px] place-items-center rounded-full" aria-label={t.checkout.steps[s]} onClick={() => go(s)}>
                  <span className={cls}>✓</span>
                </button>
              ) : (
                <span className={cls} aria-current={i === at ? 'step' : undefined} aria-label={t.checkout.steps[s]}>
                  {i < at ? '✓' : i + 1}
                </span>
              )}
              {i < CHECKOUT_STEPS.length - 1 ? <span aria-hidden="true" className={`h-0.5 flex-1 rounded ${i < at ? 'bg-[#3f9c4a]' : 'bg-[#e6d9c6] dark:bg-[#4a4038]'}`} /> : null}
            </li>
          );
        })}
      </ol>
      <p className={`m-0 text-xs font-bold ${muted}`}>{t.checkout.stepOf(at + 1, CHECKOUT_STEPS.length, t.checkout.steps[step])}</p>
    </nav>
  );
}

function CheckoutFlow({ reduced }: { reduced: boolean }) {
  const c = usePatili((s) => s.checkout);
  const selection = usePatili((s) => s.selection);
  if (!c) return null;
  const pkg = PACKAGE_BY_ID[c.packageId];
  const rect = selection?.kind === 'free' ? { x: selection.x, y: selection.y, w: pkg.w, h: pkg.h } : null;
  return (
    <div className="space-y-4">
      <Stepper step={c.step} />
      {c.step === 'package' && rect ? <PackageStep rect={rect} /> : null}
      {c.step === 'org' ? <OrgStep /> : null}
      {c.step === 'build' ? <BuildStep /> : null}
      {c.step === 'summary' && rect ? <SummaryStep rect={rect} /> : null}
      {c.step === 'payment' ? <PaymentStep /> : null}
      {c.step === 'done' ? <ThankYou reduced={reduced} /> : null}
    </div>
  );
}

function PackageStep({ rect }: { rect: Rect }) {
  const c = usePatili((s) => s.checkout)!;
  const update = usePatili((s) => s.updateCheckout);
  const go = usePatili((s) => s.goCheckoutStep);
  const pkg = PACKAGE_BY_ID[c.packageId];
  return (
    <div className="space-y-4">
      <H2>{t.claim.title(pkg.name)}</H2>
      <p className="m-0 text-sm">
        <b>{formatAddress(rect)}</b>
        <span className={`block text-xs ${muted}`}>{t.packages.size(pkg.w, pkg.h)}</span>
      </p>
      <PackagePicker />
      <label className="block space-y-1.5">
        <span className="text-sm font-bold">{t.claim.nameLabel}</span>
        <input
          value={c.name}
          onChange={(e) => update({ name: e.target.value })}
          maxLength={40}
          autoComplete="nickname"
          className="min-h-[44px] w-full rounded-2xl border border-[#cdbba3] bg-white px-4 text-base focus:border-[#b85a10] focus:outline-none focus:ring-2 focus:ring-[#FF7A1A]/40 dark:border-[#5b4e43] dark:bg-[#2b241f]"
          placeholder={t.claim.namePlaceholder}
        />
      </label>
      <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
        <legend className="text-sm font-bold">{t.claim.amountLegend}</legend>
        {/* Dar ekranda 2 sütun; tutarlar asla satır kırmaz; paket minimumunun altındakiler pasif */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {DONATION_AMOUNTS.map((a) => {
            const below = a < pkg.minDonation;
            return (
              <button
                key={a}
                type="button"
                aria-pressed={c.amount === a}
                disabled={below}
                title={below ? t.claim.belowMin(pkg.name, t.common.currency(pkg.minDonation)) : undefined}
                onClick={() => update({ amount: a })}
                className={`${btn} px-2 text-sm tabular-nums ${c.amount === a ? 'bg-[#FF7A1A] text-[#2b2118]' : 'border border-[#e6d9c6] bg-white dark:border-[#4a4038] dark:bg-[#2b241f]'}`}
              >
                {t.common.currency(a)}
              </button>
            );
          })}
        </div>
        {DONATION_AMOUNTS.some((a) => a < pkg.minDonation) ? (
          <p className={`m-0 ${disabledReasonCls}`}>{t.claim.belowMin(pkg.name, t.common.currency(pkg.minDonation))}</p>
        ) : null}
      </fieldset>
      <NavButtons onNext={() => go('org')} nextLabel={t.checkout.next} blocker={stepBlocker('package', c)} />
    </div>
  );
}

function OrgStep() {
  const c = usePatili((s) => s.checkout)!;
  const update = usePatili((s) => s.updateCheckout);
  const go = usePatili((s) => s.goCheckoutStep);
  const orgs = usePatili((s) => s.orgs);
  return (
    <div className="space-y-4">
      <OrgPicker
        value={c.organizationId}
        onChange={(id) => {
          // Yeni kurumun istemediği bileşenler taslaktan çıkar
          const needs = orgs[id]?.needs ?? [];
          update({ organizationId: id, items: c.items.map((p) => p.filter((x) => needs.includes(x))) });
        }}
      />
      <NavButtons onBack={() => go('package')} onNext={() => go('build')} nextLabel={t.checkout.next} blocker={stepBlocker('org', c)} />
    </div>
  );
}

function BuildStep() {
  const c = usePatili((s) => s.checkout)!;
  const go = usePatili((s) => s.goCheckoutStep);
  const open = usePatili((s) => s.openDraftEditor);
  const used = spent(c.items.flat());
  const any = c.items.some((p) => p.length > 0);
  return (
    <div className="space-y-4">
      <H2>{t.checkout.steps.build}</H2>
      <p className={`m-0 text-sm ${muted}`}>{t.checkout.buildIntro}</p>
      <div className={`space-y-1 text-sm ${card}`}>
        <div className="flex justify-between gap-2">
          <span className="font-bold">{t.mine.budget}</span>
          <span className="whitespace-nowrap font-bold tabular-nums">{t.mine.budgetLeft(t.common.currency(c.amount - used), t.common.currency(c.amount))}</span>
        </div>
        {any ? (
          <ul className="m-0 list-none space-y-0.5 p-0">
            {c.items.map((p, i) =>
              p.length ? (
                <li key={i}>
                  <b>{t.common.plotN(i + 1)}:</b> <PlotContents items={p} />
                </li>
              ) : null,
            )}
          </ul>
        ) : (
          <p className={`m-0 ${muted}`}>{t.checkout.buildEmpty}</p>
        )}
      </div>
      <button type="button" className={`${ghostBtn} w-full`} onClick={open}>
        {any ? t.checkout.buildEdit : t.checkout.buildOpen}
      </button>
      <NavButtons onBack={() => go('org')} onNext={() => go('summary')} nextLabel={t.checkout.next} blocker={stepBlocker('build', c)} />
    </div>
  );
}

function SummaryStep({ rect }: { rect: Rect }) {
  const c = usePatili((s) => s.checkout)!;
  const org = usePatili((s) => (c.organizationId ? s.orgs[c.organizationId] : undefined));
  const go = usePatili((s) => s.goCheckoutStep);
  const pay = usePatili((s) => s.pay);
  const { lines, left } = summarize(c.items, c.amount);
  return (
    <div className="space-y-4">
      <H2>{t.checkout.steps.summary}</H2>
      <dl className={`m-0 space-y-3 text-sm ${card}`}>
        <div className="flex items-baseline justify-between gap-2">
          <dt className="font-bold">{t.checkout.netAmount}</dt>
          <dd className="m-0 text-xl font-extrabold tabular-nums">{t.common.currency(c.amount)}</dd>
        </div>
        <div>
          <dt className={`text-xs font-bold ${muted}`}>{t.checkout.orgLabel}</dt>
          <dd className="m-0 font-bold">{org?.name}</dd>
        </div>
        <div>
          <dt className={`text-xs font-bold ${muted}`}>{t.checkout.addressLabel}</dt>
          <dd className="m-0 font-bold">{formatAddress(rect)}</dd>
        </div>
        <div>
          <dt className={`text-xs font-bold ${muted}`}>{t.checkout.packageLabel}</dt>
          <dd className="m-0">
            {PACKAGE_BY_ID[c.packageId].name} · {t.packages.size(rect.w, rect.h)}
          </dd>
        </div>
        <div>
          <dt className={`text-xs font-bold ${muted}`}>{t.checkout.componentsLabel}</dt>
          <dd className="m-0">
            {lines.length ? (
              <ul className="m-0 list-none space-y-1 p-0">
                {lines.map((l) => (
                  <li key={l.component} className="flex justify-between gap-2">
                    <span>
                      {l.count}× {COMPONENT_BY_ID[l.component].name} <span className={muted}>· {l.impact}</span>
                    </span>
                    <span className="whitespace-nowrap tabular-nums">{t.common.currency(l.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className={muted}>{t.checkout.noComponents}</span>
            )}
            {lines.length && left > 0 ? <p className={`m-0 mt-1 text-xs ${muted}`}>{t.checkout.left(t.common.currency(left))}</p> : null}
          </dd>
        </div>
      </dl>
      <p className="m-0 rounded-2xl bg-[#fff4d6] p-3 text-sm font-bold text-[#5c3d00] dark:bg-[#3a3018] dark:text-[#ffe3a3]">ℹ️ {t.checkout.receiptNote}</p>
      <p className={`m-0 text-xs ${muted}`}>{t.checkout.reserveNote(RESERVATION_MINUTES)}</p>
      <ProblemBox />
      <NavButtons onBack={() => go('build')} onNext={() => void pay()} nextLabel={c.busy ? t.checkout.preparing : t.checkout.toPayment} blocker={stepBlocker('summary', c)} busy={c.busy} />
    </div>
  );
}

/** Ödeme ve rezervasyon hataları: neden + ne yapılabileceği */
function ProblemBox() {
  const c = usePatili((s) => s.checkout);
  const pay = usePatili((s) => s.pay);
  const findEmpty = usePatili((s) => s.findEmpty);
  const clearSelection = usePatili((s) => s.clearSelection);
  const p = c?.problem;
  const ref = React.useRef<HTMLDivElement>(null);
  // Hata, uzun panelde (dar ekran) görünür alana gelsin
  React.useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, [p]);
  if (!c || !p) return null;
  return (
    <div ref={ref} role="alert" className="space-y-2 rounded-2xl border border-[#f2b38a] bg-[#fff1e6] p-4 text-sm text-[#7a3510] dark:border-[#7a4a2a] dark:bg-[#3a2418] dark:text-[#ffd2b0]">
      <p className="m-0 font-bold">{p.message}</p>
      <div className="flex flex-wrap gap-2">
        {p.kind === 'taken' ? (
          <button type="button" className={accentBtn} onClick={findEmpty}>
            {t.checkout.findAnother}
          </button>
        ) : (
          <button type="button" className={accentBtn} disabled={c.busy} onClick={() => void pay()}>
            {p.kind === 'expired' ? t.checkout.reReserve : t.checkout.retry}
          </button>
        )}
        {p.kind !== 'taken' && c.step === 'payment' ? (
          <button type="button" className={ghostBtn} onClick={clearSelection}>
            {t.checkout.leave}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Countdown({ expiresAt }: { expiresAt: number }) {
  const timedOut = usePatili((s) => s.reservationTimedOut);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = remainingMs(expiresAt, now);
  React.useEffect(() => {
    if (left === 0) void timedOut();
  }, [left, timedOut]);
  const urgent = left < 60_000;
  return (
    <div className={`flex items-center justify-between gap-2 rounded-2xl p-3 text-sm font-bold ${urgent ? 'bg-[#fff1e6] text-[#7a3510] dark:bg-[#3a2418] dark:text-[#ffd2b0]' : 'bg-[#eaf6e4] text-[#22401a] dark:bg-[#1f2e1a] dark:text-[#bfe3a8]'}`}>
      <span>⏳ {t.checkout.reservedFor}</span>
      {/* Ekran okuyucuya her saniye değil, yalnızca dakika değişince */}
      <span className="text-lg tabular-nums" aria-hidden="true">
        {formatCountdown(left)}
      </span>
      <span className="sr-only" aria-live="polite">
        {Math.ceil(left / 60_000)} dk
      </span>
    </div>
  );
}

function PaymentStep() {
  const c = usePatili((s) => s.checkout)!;
  const returned = usePatili((s) => s.paymentReturned);
  const debugExpire = usePatili((s) => s.debugExpireReservation);
  const clearSelection = usePatili((s) => s.clearSelection);
  const sessionId = c.session?.id;
  // Barındırılan sayfa bitince üst pencereye haber verir; sonucu yine sunucudan doğrularız
  React.useEffect(() => {
    if (!sessionId) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const data = e.data as { type?: string; checkoutId?: string } | null;
      if (data?.type === PAYMENT_RETURN_MESSAGE && data.checkoutId === sessionId) void returned();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sessionId, returned]);
  return (
    <div className="space-y-4">
      <H2>{t.checkout.steps.payment}</H2>
      {c.reservation ? <Countdown expiresAt={c.reservation.expiresAt} /> : null}
      <ProblemBox />
      {c.busy ? (
        <p role="status" className="m-0 text-sm font-bold">
          {t.checkout.checking}
        </p>
      ) : null}
      {c.session && !c.busy ? (
        <>
          <iframe src={c.session.hostedUrl} title={t.checkout.frameTitle} className="block h-[400px] w-full rounded-2xl border border-[#e6d9c6] bg-white dark:border-[#4a4038]" />
          <p className={`m-0 text-xs ${muted}`}>🔒 {t.checkout.secureNote}</p>
          <button type="button" className={`${ghostBtn} w-full`} onClick={clearSelection}>
            {t.checkout.leave}
          </button>
        </>
      ) : null}
      {process.env.NODE_ENV === 'development' && c.reservation ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-[#a8957c] p-3">
          <p className={`m-0 text-xs font-bold ${muted}`}>🧪 {t.checkout.demoLabel}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${ghostBtn} !whitespace-normal text-xs`} onClick={() => debugExpire(false)}>
              {t.checkout.demoExpire}
            </button>
            <button type="button" className={`${ghostBtn} !whitespace-normal text-xs`} onClick={() => debugExpire(true)}>
              {t.checkout.demoTaken}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ThankYou({ reduced }: { reduced: boolean }) {
  const c = usePatili((s) => s.checkout)!;
  const donor = usePatili((s) => (c.donorId ? s.donors[c.donorId] : undefined));
  const plots = usePatili((s) => s.plots);
  const org = usePatili((s) => (c.organizationId ? s.orgs[c.organizationId] : undefined));
  const finish = usePatili((s) => s.finishCheckout);
  const pickerRef = React.useRef<PlotPicker | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [cert, setCert] = React.useState<'idle' | 'busy' | 'failed'>('idle');
  const items = React.useMemo(() => (donor ? gardenPlotIds(donor).map((id) => [...(plots[id]?.items ?? [])]) : []), [donor, plots]);
  if (!donor) return null;

  const download = async () => {
    setCert('busy');
    try {
      await document.fonts.ready;
      const root = rootRef.current!;
      const css = getComputedStyle(root);
      const snapshot = root.querySelector('canvas');
      const blob = await renderCertificatePng(
        {
          name: donor.name,
          address: formatAddress(donor),
          code: addressCode(donor),
          packageName: PACKAGE_BY_ID[donor.packageId].name,
          orgName: org?.name ?? '',
          amount: donor.amount,
          date: new Date(donor.timeline[0]?.at ?? Date.now()),
          components: summarize(items, donor.amount).lines.map((l) => `${l.count}× ${COMPONENT_BY_ID[l.component].name} (${l.impact})`),
        },
        snapshot,
        { display: css.getPropertyValue('--font-fredoka') || 'sans-serif', body: css.getPropertyValue('--font-nunito') || 'sans-serif' },
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = t.certificate.fileName(addressCode(donor));
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCert('idle');
    } catch {
      setCert('failed');
    }
  };

  return (
    <div ref={rootRef} className="space-y-4">
      <motion.div initial={reduced ? false : { scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-1">
        <H2>{t.checkout.thanksTitle(donor.name)}</H2>
        <p className={`m-0 text-sm ${muted}`}>{t.checkout.thanksBody(org?.name ?? '')}</p>
      </motion.div>
      <div className="h-[220px] overflow-hidden rounded-2xl" role="img" aria-label={t.checkout.previewLabel}>
        <GardenPreview draft={items} w={donor.w} h={donor.h} hoverPlot={null} lastAdded={null} pickerRef={pickerRef} onPlotClick={() => {}} onPlotHover={() => {}} armed={false} reduced={reduced} capture />
      </div>
      <AddressBlock rect={donor} own />
      <button type="button" className={`${accentBtn} w-full !whitespace-normal`} disabled={cert === 'busy'} onClick={() => void download()}>
        {cert === 'busy' ? t.checkout.certificateBusy : t.checkout.certificate}
      </button>
      {cert === 'failed' ? (
        <p role="alert" className={alertCls}>
          {t.checkout.certificateFailed}
        </p>
      ) : null}
      <button type="button" className={`${ghostBtn} w-full`} onClick={finish}>
        {t.checkout.goToGarden}
      </button>
    </div>
  );
}

function PlotContents({ items }: { items: ComponentId[] }) {
  return items.length === 0 ? <span className={muted}>{t.common.empty}</span> : <>{items.map((c) => COMPONENT_BY_ID[c].name).join(', ')}</>;
}

/** Aynı türden birden fazla hayvan: "🐈 Kedi ×2" */
const animalList = (ids: string[]) => {
  const counts = new Map<string, number>();
  ids.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));
  return [...counts].map(([s, n]) => `${ANIMAL_BY_ID[s]!.emoji} ${ANIMAL_BY_ID[s]!.name}${n > 1 ? ` ×${n}` : ''}`).join(', ');
};

function PlotGrid({ garden, selectable }: { garden: Donor; selectable: boolean }) {
  const plots = usePatili((s) => s.plots);
  const targetPlot = usePatili((s) => s.targetPlot);
  const setTargetPlot = usePatili((s) => s.setTargetPlot);
  const ids = gardenPlotIds(garden);
  return (
    <div className={`grid gap-2 ${garden.w >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role={selectable ? 'radiogroup' : undefined} aria-label={t.editor.plotsLabel}>
      {ids.map((id, i) =>
        selectable ? (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={targetPlot === i}
            onClick={() => setTargetPlot(i)}
            className={`min-h-[44px] min-w-0 rounded-2xl border-2 p-2.5 text-left text-xs ${targetPlot === i ? 'border-[#FF7A1A] bg-white dark:bg-[#2b241f]' : 'border-transparent bg-white/70 dark:bg-[#2b241f]/70'}`}
          >
            <div className={`font-bold ${muted}`}>{t.common.plotSlots(i + 1, plots[id]!.items.length, SLOTS_PER_PLOT)}</div>
            <PlotContents items={plots[id]!.items} />
          </button>
        ) : (
          <div key={id} className={`min-w-0 text-xs ${card}`}>
            <div className={`font-bold ${muted}`}>{t.common.plotN(i + 1)}</div>
            <PlotContents items={plots[id]!.items} />
          </div>
        ),
      )}
    </div>
  );
}

function OtherGarden({ garden }: { garden: Donor }) {
  const plots = usePatili((s) => s.plots);
  const org = usePatili((s) => s.orgs[garden.organizationId]);
  const animals = animalsFor(gardenItems(plots, garden));
  return (
    <div className="space-y-3">
      <H2>{garden.name ? t.other.title(garden.name) : t.other.hiddenTitle}</H2>
      <p className="m-0 text-sm">
        <b>{PACKAGE_BY_ID[garden.packageId].name}</b> · {t.other.donation} <b className="whitespace-nowrap tabular-nums">{t.common.currency(garden.amount)}</b>
      </p>
      <AddressBlock rect={garden} own={false} />
      {org ? (
        <div className={card}>
          <OrgCard org={org} compact />
        </div>
      ) : null}
      <Timeline timeline={garden.timeline} />
      <PlotGrid garden={garden} selectable={false} />
      <p className="m-0 text-sm">
        {t.other.animals} {animals.length ? animalList(animals) : t.common.animalsNone}
      </p>
    </div>
  );
}

function MyGarden({ garden, reduced }: { garden: Donor; reduced: boolean }) {
  const plots = usePatili((s) => s.plots);
  const targetPlot = usePatili((s) => s.targetPlot);
  const place = usePatili((s) => s.place);
  const clearPlot = usePatili((s) => s.clearPlot);
  const increaseDonation = usePatili((s) => s.increaseDonation);
  const openEditor = usePatili((s) => s.openEditor);
  const advanceDonation = usePatili((s) => s.advanceDonation);
  const org = usePatili((s) => s.orgs[garden.organizationId]);
  const lastProof = usePatili((s) => s.lastProof);
  const [intent, setIntent] = React.useState('');
  const [jevReply, setJevReply] = React.useState<string | null>(null);
  const [jevBusy, setJevBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const run = async (fn: () => Promise<{ ok: boolean; error?: { message: string } }>) => {
    setActionError(null);
    const res = await fn();
    if (!res.ok) setActionError(res.error?.message ?? t.mine.failed);
  };
  const ids = gardenPlotIds(garden);
  const items = gardenItems(plots, garden);
  const used = spent(items);
  const left = garden.amount - used;
  const animals = animalsFor(items);
  const names = (list: ComponentId[]) => list.map((c) => COMPONENT_BY_ID[c].name).join(' + ');

  const askJev = async () => {
    const picks = suggestComponents(intent, left, items, org?.needs);
    if (picks.length === 0) return setJevReply(t.jev.noSuggestion);
    setJevBusy(true);
    setJevReply(t.jev.suggesting(names(picks)));
    for (const c of picks) {
      const s = usePatili.getState();
      // Önce seçili arsa, doluysa ilk boş yuvalı arsa
      const order = [s.targetPlot, ...ids.keys()];
      const index = order.find((i) => s.plots[ids[i]!]!.items.length < SLOTS_PER_PLOT);
      if (index === undefined) break;
      const res = await place(garden.id, c, index);
      if (!res.ok) {
        setJevReply(t.jev.failed(res.error.message));
        setJevBusy(false);
        return;
      }
      await new Promise((r) => setTimeout(r, reduced ? 0 : 650));
    }
    const got = animalsFor(gardenItems(usePatili.getState().plots, garden));
    setJevReply(t.jev.placed(names(picks), got.map((s) => ANIMAL_BY_ID[s]!.emoji).join(' ')));
    setJevBusy(false);
  };
  const jevDisabled = jevBusy || !intent.trim();

  return (
    <div className="space-y-4">
      <H2>{t.mine.title(garden.name)}</H2>
      {garden.nameHidden ? <p className={alertCls}>{t.mine.nameHidden}</p> : null}
      {garden.timeline.some((e) => e.step === 'proof') ? (
        <motion.p
          key={lastProof?.gardenId === garden.id ? lastProof.at : 'static'}
          role="status"
          initial={reduced || lastProof?.gardenId !== garden.id ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 14 }}
          className="m-0 flex items-start gap-2 rounded-2xl bg-[#fff4d6] p-3 text-sm font-bold text-[#5c3d00] dark:bg-[#3a2e12] dark:text-[#ffe3a3]"
        >
          <span aria-hidden="true" className="text-xl leading-none">💛</span>
          {t.timeline.thanks}
        </motion.p>
      ) : null}
      <AddressBlock rect={garden} own />
      {org ? (
        <div className={card}>
          <OrgCard org={org} compact />
        </div>
      ) : null}
      <Timeline timeline={garden.timeline} />
      {process.env.NODE_ENV === 'development' && garden.timeline.length < DONATION_STEPS.length ? (
        <button type="button" className={`${ghostBtn} w-full !whitespace-normal text-sm`} onClick={() => void run(() => advanceDonation(garden.id))}>
          🧪 {t.timeline.demoAdvance}
        </button>
      ) : null}

      <div className="space-y-1">
        <div className="flex justify-between gap-2 text-sm">
          <span>
            {t.mine.budget} · <b>{PACKAGE_BY_ID[garden.packageId].name}</b>
          </span>
          <span className="whitespace-nowrap font-bold tabular-nums">{t.mine.budgetLeft(t.common.currency(left), t.common.currency(garden.amount))}</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-[#efe4d6] dark:bg-[#3a312b]" role="progressbar" aria-valuemin={0} aria-valuemax={garden.amount} aria-valuenow={used} aria-label={t.mine.budgetAria}>
          <motion.div className="h-full rounded-full bg-[#FF7A1A]" initial={false} animate={{ width: `${(used / garden.amount) * 100}%` }} transition={reduced ? { duration: 0 } : { duration: 0.4 }} />
        </div>
      </div>

      <button type="button" className={`${accentBtn} w-full`} onClick={() => openEditor(garden.id)}>
        🌱 {t.mine.openEditor}
      </button>

      <PlotGrid garden={garden} selectable />

      {actionError ? (
        <p role="alert" className={alertCls}>
          {actionError}
        </p>
      ) : null}
      <p className="m-0 text-sm">
        {t.mine.animals} {animals.length ? animalList(animals) : t.mine.animalsNone}
      </p>

      <form
        className={`space-y-2 ${card}`}
        onSubmit={(e) => {
          e.preventDefault();
          if (!jevDisabled) void askJev();
        }}
      >
        <label htmlFor="jev" className="text-sm font-extrabold">
          {t.jev.label}
        </label>
        <div className="flex gap-2">
          <input
            id="jev"
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            placeholder={t.jev.placeholder}
            className="min-h-[44px] min-w-0 flex-1 rounded-2xl border border-[#cdbba3] bg-[#fffaf3] px-3 text-sm focus:border-[#b85a10] focus:outline-none dark:border-[#5b4e43] dark:bg-[#1c1714]"
          />
          <button type="submit" disabled={jevDisabled} aria-describedby={!intent.trim() ? 'jev-reason' : undefined} className={accentBtn}>
            {t.jev.ask}
          </button>
        </div>
        {!intent.trim() ? (
          <p id="jev-reason" className={`m-0 ${disabledReasonCls}`}>
            {t.jev.needText}
          </p>
        ) : null}
        {jevReply ? (
          <p role="status" className="m-0 text-sm">
            {jevReply}
          </p>
        ) : null}
      </form>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghostBtn} onClick={() => void run(() => clearPlot(garden.id, targetPlot))}>
          {t.mine.clear(targetPlot + 1)}
        </button>
        <button type="button" className={ghostBtn} onClick={() => void run(() => increaseDonation(garden.id, INCREASE_STEP))}>
          {t.mine.increase(t.common.currency(INCREASE_STEP))}
        </button>
      </div>
    </div>
  );
}
