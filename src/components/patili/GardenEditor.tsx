'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';

import type { PlotPicker } from '@/components/patili/GardenEditorScene';
import { getPreviewSprites } from '@/components/patili/preview-sprites';
import { accentBtn, disabledReasonCls, ghostBtn, SpritePreview } from '@/components/patili/ui';
import {
  ANIMAL_RULES,
  COMPONENT_BY_ID,
  COMPONENT_CATEGORIES,
  isComponentActive,
  PLOT_COMPONENTS,
  SLOTS_PER_PLOT,
  type CategoryId,
  type ComponentId,
} from '@/lib/patili/config';
import {
  addToDraft,
  canAfford,
  draftItems,
  freePlot,
  historyInit,
  historyPush,
  historyRedo,
  historyUndo,
  remainingBudget,
  removeFromDraft,
  sameDraft,
  type Draft,
} from '@/lib/patili/garden-draft';
import { t } from '@/lib/patili/i18n';
import { attractsText, ruleHints, spent } from '@/lib/patili/rules';
import { gardenPlotIds } from '@/lib/patili/service';
import { usePatili } from '@/lib/patili/store';

const GardenEditorScene = dynamic(() => import('@/components/patili/GardenEditorScene').then((m) => m.GardenEditorScene), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-[#5b4a3a]">{t.app.loading}</div>,
});

const ANIMAL_BY_ID = Object.fromEntries(ANIMAL_RULES.map((a) => [a.id, a]));
const INCREASE_STEP = 100;

/** Bağış akışında henüz sahiplenilmemiş bahçe: taslak akışın içinde tutulur, kaydetmek akışa yazar. */
export interface DraftTarget {
  w: number;
  h: number;
  amount: number;
  organizationId: string;
  items: Draft;
  onSave: (items: Draft) => void;
  /** Bir üst bağış tutarına geçiş (yoksa null) */
  increase: { by: number; apply: () => void } | null;
}

export function GardenEditor({ gardenId, target, reduced, onClose }: { gardenId?: string; target?: DraftTarget; reduced: boolean; onClose: () => void }) {
  const plots = usePatili((s) => s.plots);
  const donor = usePatili((s) => (gardenId ? s.donors[gardenId] ?? null : null));
  const saveGarden = usePatili((s) => s.saveGarden);
  const increaseDonation = usePatili((s) => s.increaseDonation);
  const g = target ?? (donor ? { w: donor.w, h: donor.h, amount: donor.amount, organizationId: donor.organizationId } : null);
  const org = usePatili((s) => (g ? s.orgs[g.organizationId] : undefined));
  const increase = target ? target.increase : gardenId ? { by: INCREASE_STEP, apply: () => void increaseDonation(gardenId, INCREASE_STEP) } : null;
  const needed = (c: ComponentId) => Boolean(org?.needs.includes(c));

  const initial = React.useMemo<Draft>(() => {
    if (target) return target.items.map((p) => [...p]);
    if (!donor) return [];
    return gardenPlotIds(donor).map((id) => [...plots[id]!.items]);
    // düzenleyici açıldığı andaki bahçe; sonraki değişiklikler taslakta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [history, setHistory] = React.useState(() => historyInit<Draft>(initial));
  const draft = history.present;
  const [category, setCategory] = React.useState<CategoryId | 'all'>('all');
  const [selected, setSelected] = React.useState<ComponentId | null>(null);
  const [hoverPlot, setHoverPlot] = React.useState<number | null>(null);
  const [lastAdded, setLastAdded] = React.useState<{ plot: number; index: number; at: number } | null>(null);
  const [live, setLive] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const [sprites, setSprites] = React.useState<Record<string, string>>({});
  const pickerRef = React.useRef<PlotPicker | null>(null);
  const titleRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    titleRef.current?.focus();
    try {
      setSprites(getPreviewSprites());
    } catch {
      // WebGL yoksa önizlemesiz
    }
  }, []);

  const budget = g?.amount ?? 0;
  const left = remainingBudget(draft, budget);
  const used = spent(draftItems(draft));
  const dirty = !sameDraft(draft, initial);
  const allFull = freePlot(draft) === null;
  const { complete, hints } = ruleHints(draftItems(draft), org?.needs);

  const place = (c: ComponentId, plot: number | null) => {
    const target = plot ?? freePlot(draft);
    if (target === null) return setError(t.editor.plotFull);
    const res = addToDraft(draft, target, c, budget);
    if (!res.ok) return setError(res.reason === 'PLOT_FULL' ? t.editor.plotFull : t.editor.locked);
    setError(null);
    setHistory((h) => historyPush(h, res.draft));
    setLastAdded({ plot: target, index: res.draft[target]!.length - 1, at: performance.now() });
    setLive(t.editor.placedLive(COMPONENT_BY_ID[c].name, target + 1));
    setSelected(null);
  };

  const remove = (plot: number, index: number) => {
    const c = draft[plot]![index]!;
    setHistory((h) => historyPush(h, removeFromDraft(h.present, plot, index)));
    setLive(t.editor.removedLive(COMPONENT_BY_ID[c].name));
  };

  const requestClose = React.useCallback(() => {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }, [dirty, onClose]);

  const save = async () => {
    if (target) {
      target.onSave(draft);
      onClose();
      return;
    }
    if (!gardenId) return;
    setSaving(true);
    setError(null);
    const res = await saveGarden(gardenId, draft);
    setSaving(false);
    if (res.ok) onClose();
    else setError(res.error.message);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscard) setConfirmDiscard(false);
        else if (selected) setSelected(null);
        else requestClose();
      } else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        setHistory(historyUndo);
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        setHistory(historyRedo);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDiscard, selected, requestClose]);

  if (!g) return null;
  // Kurumun talep ettikleri önce; talep etmedikleri kilitli olarak sonda
  const cards = PLOT_COMPONENTS.filter((c) => isComponentActive(c.id) && (category === 'all' || c.category === category)).sort((a, b) => Number(needed(b.id)) - Number(needed(a.id)));

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#2b2118]/50 lg:p-6" role="presentation">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="editor-title"
        initial={reduced ? false : { opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#fffaf3] text-[#2b2118] dark:bg-[#1c1714] dark:text-[#f5ede3] lg:h-[92dvh] lg:max-w-[1240px] lg:rounded-3xl lg:shadow-2xl"
        style={{ fontFamily: 'var(--font-nunito)' }}
      >
        {/* Üst şerit: başlık, bütçe, geri al/yinele, vazgeç/kaydet */}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#efe4d6] px-4 py-3 dark:border-[#3a312b] sm:px-5">
          <h2 id="editor-title" ref={titleRef} tabIndex={-1} className="m-0 text-xl font-bold outline-none" style={{ fontFamily: 'var(--font-fredoka)' }}>
            {t.editor.title}
          </h2>
          <div className="order-3 min-w-[200px] flex-1 basis-full sm:order-none sm:basis-auto">
            <div className="flex justify-between gap-2 text-sm">
              <span>{t.editor.budget}</span>
              <span className="whitespace-nowrap font-bold tabular-nums">{t.mine.budgetLeft(t.common.currency(left), t.common.currency(budget))}</span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#efe4d6] dark:bg-[#3a312b]" role="progressbar" aria-label={t.mine.budgetAria} aria-valuemin={0} aria-valuemax={budget} aria-valuenow={used}>
              <motion.div className="h-full rounded-full bg-[#FF7A1A]" initial={false} animate={{ width: `${Math.min(100, (used / Math.max(1, budget)) * 100)}%` }} transition={reduced ? { duration: 0 } : { duration: 0.3 }} />
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={`${ghostBtn} w-11 px-0`} aria-label={t.editor.undo} title={`${t.editor.undo} (Ctrl+Z)`} disabled={history.past.length === 0} onClick={() => setHistory(historyUndo)}>
              ↶
            </button>
            <button type="button" className={`${ghostBtn} w-11 px-0`} aria-label={t.editor.redo} title={`${t.editor.redo} (Ctrl+Y)`} disabled={history.future.length === 0} onClick={() => setHistory(historyRedo)}>
              ↷
            </button>
            <button type="button" className={ghostBtn} onClick={requestClose}>
              {t.editor.cancel}
            </button>
            <button type="button" className={accentBtn} disabled={saving} onClick={() => void save()}>
              {saving ? t.editor.saving : t.editor.save}
            </button>
          </div>
        </header>

        {/* Mobilde tek sütun ekran genişliğiyle sınırlı (minmax(0,1fr)): içerik sütunu genişletemez */}
        {/* Mobilde gövde tek parça kayar (bahçe sabit yükseklikte); geniş ekranda sütunlar kendi içinde kayar */}
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto lg:grid-cols-[minmax(340px,400px)_minmax(0,1fr)] lg:content-stretch lg:overflow-hidden">
          {/* Orta: büyütülmüş bahçe (mobilde üstte) */}
          <section aria-label={t.editor.dialogLabel} className="relative flex min-w-0 flex-col lg:order-2 lg:min-h-0">
            <div
              className="relative h-[36dvh] min-h-[220px] lg:h-auto lg:min-h-0 lg:flex-1"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setHoverPlot(pickerRef.current?.(e.clientX, e.clientY) ?? null);
              }}
              onDragLeave={() => setHoverPlot(null)}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain') as ComponentId;
                setHoverPlot(null);
                if (COMPONENT_BY_ID[id]) place(id, pickerRef.current?.(e.clientX, e.clientY) ?? null);
              }}
            >
              <GardenEditorScene
                draft={draft}
                w={g.w}
                h={g.h}
                hoverPlot={hoverPlot}
                lastAdded={lastAdded}
                pickerRef={pickerRef}
                armed={selected !== null}
                reduced={reduced}
                onPlotHover={(plot) => selected && setHoverPlot(plot)}
                onPlotClick={(plot) => selected && place(selected, plot)}
              />
              <p className="pointer-events-none absolute left-3 top-3 m-0 max-w-[80%] rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#3d2f22] dark:bg-[#231d19]/90 dark:text-[#f5ede3]">
                {selected ? t.editor.selected(COMPONENT_BY_ID[selected].name) : t.editor.dragHint}
              </p>
            </div>

            {/* Seçili kart için erişilebilir yerleştirme + arsa içerikleri + ipuçları */}
            <div className="space-y-3 border-t border-[#efe4d6] p-3 dark:border-[#3a312b] sm:p-4">
              {selected ? (
                <div className="flex flex-wrap gap-2">
                  {draft.map((plotItems, side) => (
                    <button key={side} type="button" className={`${accentBtn} px-3 text-sm`} disabled={plotItems.length >= SLOTS_PER_PLOT} onClick={() => place(selected, side)}>
                      {t.editor.putOn(side + 1)}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className={`grid grid-cols-2 gap-2 ${g.w >= 3 ? 'sm:grid-cols-3' : ''}`} aria-label={t.editor.plotsLabel}>
                {draft.map((_, side) => (
                  <div key={side} className="min-w-0 rounded-2xl bg-white p-2.5 text-sm dark:bg-[#2b241f]">
                    <div className="text-xs font-bold text-[#5b4a3a] dark:text-[#c9b8a4]">{t.common.plotSlots(side + 1, draft[side]!.length, SLOTS_PER_PLOT)}</div>
                    {draft[side]!.length === 0 ? (
                      <span className="text-[#5b4a3a] dark:text-[#c9b8a4]">{t.common.empty}</span>
                    ) : (
                      <ul className="m-0 mt-1 flex list-none flex-wrap gap-1 p-0">
                        {draft[side]!.map((c, i) => (
                          <li key={`${c}-${i}`}>
                            <button
                              type="button"
                              onClick={() => remove(side, i)}
                              aria-label={t.editor.remove(COMPONENT_BY_ID[c].name, side + 1)}
                              className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-full border border-[#e6d9c6] bg-[#fffaf3] px-2 text-xs hover:border-[#b85a10] dark:border-[#4a4038] dark:bg-[#1c1714]"
                            >
                              {COMPONENT_BY_ID[c].name} <span aria-hidden="true">✕</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
              <div className="rounded-2xl bg-[#eef7e6] p-3 text-sm text-[#22401a] dark:bg-[#1e2b18] dark:text-[#d7efc8]" role="status">
                <b className="mr-1">{t.editor.hintsTitle}:</b>
                {complete.length > 0 ? complete.map((a) => t.hints.complete(`${ANIMAL_BY_ID[a]!.emoji} ${ANIMAL_BY_ID[a]!.name}`)).join(' ') + ' ' : ''}
                {hints.length > 0 ? hints.join(' ') : complete.length === 0 ? t.editor.noHints : ''}
              </div>
              {error ? (
                <p role="alert" className="m-0 rounded-2xl bg-[#fff1e6] px-3 py-2 text-sm font-bold text-[#7a3510] dark:bg-[#3a2418] dark:text-[#ffd2b0]">
                  {error}
                </p>
              ) : null}
            </div>
          </section>

          {/* Sol: kategoriler + kartlar */}
          <section aria-label={t.editor.categories} className="flex min-w-0 flex-col border-t lg:min-h-0 border-[#efe4d6] dark:border-[#3a312b] lg:order-1 lg:border-r lg:border-t-0">
            {org ? <p className="m-0 px-3 pt-3 text-xs font-semibold text-[#5b4a3a] dark:text-[#c9b8a4] sm:px-4">{t.editor.orgLine(org.name)}</p> : null}
            <div role="tablist" aria-label={t.editor.categories} className="flex flex-wrap gap-1.5 p-3 sm:px-4">
              {(['all', ...COMPONENT_CATEGORIES.map((c) => c.id)] as const).map((id) => {
                const label = id === 'all' ? t.editor.all : COMPONENT_CATEGORIES.find((c) => c.id === id)!.name;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={category === id}
                    onClick={() => setCategory(id)}
                    className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-sm font-bold ${category === id ? 'bg-[#2b2118] text-white dark:bg-[#f5ede3] dark:text-[#1c1714]' : 'border border-[#e6d9c6] bg-white text-[#3d2f22] dark:border-[#4a4038] dark:bg-[#2b241f] dark:text-[#f5ede3]'}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <ul className="m-0 grid list-none grid-cols-1 content-start gap-2 p-3 pt-0 sm:grid-cols-2 sm:px-4 lg:min-h-0 lg:flex-1 lg:grid-cols-1 lg:overflow-y-auto">
              {cards.map((c) => {
                const affordable = canAfford(draft, c.id, budget);
                const notNeeded = !needed(c.id);
                const locked = notNeeded || !affordable || allFull;
                const reasonId = `reason-${c.id}`;
                const attracts = attractsText(c.id);
                return (
                  <li key={c.id}>
                    <div
                      className={`rounded-2xl border-2 p-2.5 transition-colors ${selected === c.id ? 'border-[#FF7A1A] bg-white dark:bg-[#2b241f]' : locked ? 'border-dashed border-[#c9b8a4] bg-[#f4ede3] dark:border-[#5b4e43] dark:bg-[#241e1a]' : 'border-transparent bg-white dark:bg-[#2b241f]'}`}
                    >
                      <button
                        type="button"
                        draggable={!locked}
                        aria-disabled={locked}
                        aria-pressed={selected === c.id}
                        aria-describedby={locked ? reasonId : undefined}
                        onDragStart={(e) => {
                          if (locked) return e.preventDefault();
                          e.dataTransfer.setData('text/plain', c.id);
                          e.dataTransfer.effectAllowed = 'copy';
                          setSelected(c.id);
                        }}
                        onClick={() => !locked && setSelected((s) => (s === c.id ? null : c.id))}
                        className={`flex w-full items-start gap-3 text-left ${locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
                      >
                        <span className={`h-12 w-12 shrink-0 ${locked ? 'grayscale' : ''}`}>
                          <SpritePreview src={sprites[c.id]} reduced={reduced} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <b className="text-sm">{c.name}</b>
                            <span className="whitespace-nowrap text-sm font-extrabold tabular-nums">{t.common.currency(c.price)}</span>
                          </span>
                          <span className="block text-xs text-[#5b4a3a] dark:text-[#c9b8a4]">{c.impact}</span>
                          <span className="mt-1 block text-xs text-[#22401a] dark:text-[#bfe3a8]">
                            {attracts.length ? attracts.join(' · ') : t.editor.attractsNone}
                          </span>
                        </span>
                      </button>
                      {locked ? (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span id={reasonId} className={disabledReasonCls}>
                            🔒 {notNeeded ? t.editor.notNeeded : allFull ? t.editor.plotFull : t.editor.locked}
                          </span>
                          {!affordable && !notNeeded && increase ? (
                            <button type="button" className={`${ghostBtn} min-h-[36px] px-3 text-xs`} onClick={increase.apply}>
                              {t.editor.increase(t.common.currency(increase.by))}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <p className="sr-only" aria-live="polite">
          {live}
        </p>

        {confirmDiscard ? (
          <div className="absolute inset-0 z-10 grid place-items-center bg-[#2b2118]/40 p-4" role="alertdialog" aria-modal="true" aria-labelledby="discard-title">
            <div className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-5 dark:bg-[#2b241f]">
              <p id="discard-title" className="m-0 font-bold">
                {t.editor.discardTitle}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" className={ghostBtn} autoFocus onClick={() => setConfirmDiscard(false)}>
                  {t.editor.keepEditing}
                </button>
                <button type="button" className={accentBtn} onClick={onClose}>
                  {t.editor.discardConfirm}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}

