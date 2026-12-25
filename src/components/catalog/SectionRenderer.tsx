'use client';

import * as React from 'react';

import { COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import { NoFitPlate } from '@/components/catalog/NoFitPlate';
import { ProvenanceTag } from '@/components/catalog/ProvenanceTag';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { computeProgressDerived } from '@/orch/validators';
import type {
  SectionDecision,
  SectionSelectDecision,
} from '@/types/contracts';

export interface HighlightSlotInfo {
  slot: string;
  status: 'violation' | 'repaired' | 'fallback';
  note: string;
  beforeValue?: string;
  afterValue?: string;
  reducedMotion?: boolean;
}

export interface SectionRendererProps {
  decision: SectionDecision;
  highlightSlot?: HighlightSlotInfo;
  onActionClick?: (label: string, sectionId: string) => void;
}

function readCopy(
  slots: Record<string, unknown>,
  key: string,
  fallback = '',
): string {
  const val = slots[key];
  return typeof val === 'string' ? val : fallback;
}

function readDataValue<T = unknown>(
  slots: Record<string, unknown>,
  key: string,
): { raw: unknown; value: T | undefined } {
  const raw = slots[key];
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    return { raw, value: (raw as { value: T }).value };
  }
  return { raw, value: undefined };
}

function MissingDataNotice({ fieldLabel }: { fieldLabel: string }) {
  return (
    <div
      role="status"
      className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3 py-2.5 text-sm text-[#be123c]"
    >
      <span className="font-semibold">Veri sağlanmadı: </span>
      <span>{fieldLabel}</span>
      <span className="block text-xs mt-0.5">
        Sözleşme gereği eksik veri alanı için varsayılan veya uydurma değer
        üretilmez.
      </span>
    </div>
  );
}

function HighlightedField({
  slotName,
  highlightSlot,
  children,
}: {
  slotName: string;
  highlightSlot?: HighlightSlotInfo;
  children: React.ReactNode;
}) {
  if (!highlightSlot || highlightSlot.slot !== slotName) {
    return <>{children}</>;
  }

  const isViolation = highlightSlot.status === 'violation';
  const isFallback = highlightSlot.status === 'fallback';

  return (
    <div
      data-highlighted-field={slotName}
      data-highlight-status={highlightSlot.status}
      data-repair-diff={!isViolation && (highlightSlot.beforeValue || highlightSlot.afterValue) ? 'true' : undefined}
      className={`border-[2px] px-3 py-2.5 space-y-1.5 ${
        highlightSlot.reducedMotion
          ? 'transition-none'
          : 'transition-all duration-200'
      } ${
        isViolation
          ? 'border-[#fb7185] bg-[#fff1f2] ring-2 ring-[#fb7185]/25'
          : 'border-[#047857] bg-[#f0fdf4] ring-2 ring-[#047857]/25'
      }`}
    >
      {/* Tek ve temiz satır: durum rozeti + varsa üstü çizili önceki değer */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
            isViolation
              ? 'bg-[#be123c] text-[#ffffff]'
              : 'bg-[#047857] text-[#fff8ef]'
          }`}
        >
          {isViolation
            ? 'İhlal'
            : isFallback
              ? 'Güvenli Varsayılan'
              : 'Onarıldı'}
        </span>

        {!isViolation && highlightSlot.beforeValue ? (
          <span className="text-[#6f655c] break-words">
            <span className="font-semibold text-[#be123c]">Önce: </span>
            <span className="line-through">{highlightSlot.beforeValue}</span>
          </span>
        ) : null}

        {isViolation ? (
          <span className="font-medium text-[#be123c] break-words">
            {highlightSlot.note}
          </span>
        ) : null}
      </div>

      {/* Doğrudan bileşenin gerçek alanı (ihlalli metin veya yeni onarılan metin) */}
      <div>{children}</div>
    </div>
  );
}

function SectionFrame({
  decision,
  children,
}: {
  decision: SectionSelectDecision;
  children: React.ReactNode;
}) {
  const friendlyName =
    COMPONENT_CONTRACT_MAP[decision.component]?.name ?? decision.component;

  return (
    <article
      data-component={decision.component}
      data-section-id={decision.section_id}
      className="drafting-sheet min-w-0"
    >
      <div data-section-chrome="true" className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5d7c4] bg-[#f7efe4] px-4 py-2">
        <span className="text-xs font-semibold text-[#1f1a17]">
          {friendlyName}
        </span>
        <Badge variant="neutral">
          <span>Yerleştirildi</span>
        </Badge>
      </div>
      <div className="p-4 sm:p-5 min-w-0">{children}</div>
    </article>
  );
}

export function SectionRenderer({
  decision,
  highlightSlot,
  onActionClick,
}: SectionRendererProps) {
  const [actionNote, setActionNote] = React.useState<string | null>(null);

  if (decision.d === 'NO_FIT') {
    return <NoFitPlate decision={decision} />;
  }

  const slots = (decision.slots ?? {}) as Record<string, unknown>;
  const triggerAction = (label: string) => {
    setActionNote(`Önizleme eylemi kaydedildi: "${label}"`);
    onActionClick?.(label, decision.section_id);
  };

  switch (decision.component) {
    case 'HeroSection': {
      const eyebrow = readCopy(slots, 'eyebrow');
      const headline = readCopy(slots, 'headline');
      const subheadline = readCopy(slots, 'subheadline');
      const primaryCta = readCopy(slots, 'primary_cta_label');
      const secondaryCta = readCopy(slots, 'secondary_cta_label');
      const centered = slots.alignment === 'center';
      const headingId = `${decision.section_id}-hero-heading`;

      return (
        <SectionFrame decision={decision}>
          <section
            aria-labelledby={headingId}
            className={centered ? 'text-center space-y-4' : 'space-y-4'}
          >
            {eyebrow ? (
              <p className="text-xs font-semibold text-[#6f655c]">{eyebrow}</p>
            ) : null}
            <HighlightedField slotName="headline" highlightSlot={highlightSlot}>
              <h2
                id={headingId}
                className="text-xl sm:text-2xl font-bold tracking-tight text-[#1f1a17] break-words m-0"
              >
                {headline}
              </h2>
            </HighlightedField>
            <HighlightedField
              slotName="subheadline"
              highlightSlot={highlightSlot}
            >
              <p className="max-w-2xl text-sm sm:text-base text-[#6f655c] break-words m-0">
                {subheadline}
              </p>
            </HighlightedField>
            <div
              className={`flex flex-wrap gap-2.5 pt-1 ${centered ? 'justify-center' : ''}`}
            >
              {primaryCta ? (
                <Button
                  variant="primary"
                  onClick={() => triggerAction(primaryCta)}
                >
                  {primaryCta}
                </Button>
              ) : null}
              {secondaryCta ? (
                <Button
                  variant="outline"
                  onClick={() => triggerAction(secondaryCta)}
                >
                  {secondaryCta}
                </Button>
              ) : null}
            </div>
            {actionNote ? (
              <p role="status" className="text-xs text-[#6f655c]">
                {actionNote}
              </p>
            ) : null}
          </section>
        </SectionFrame>
      );
    }

    case 'FeatureGrid': {
      const title = readCopy(slots, 'section_title');
      const desc = readCopy(slots, 'section_description');
      const { raw, value } = readDataValue<
        Array<{ title?: string; description?: string }>
      >(slots, 'items');
      const items = Array.isArray(value) ? value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="section_title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {desc ? (
                  <p className="text-sm text-[#6f655c] m-0">{desc}</p>
                ) : null}
              </div>
              <ProvenanceTag raw={raw} fieldLabel="Özellikler" />
            </div>
            {items ? (
              <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-0 m-0 list-none">
                {items.map((item, idx) => (
                  <li
                    key={`${item.title ?? 'item'}-${idx}`}
                    className="border border-[#e5d7c4] bg-[#fff8ef] p-3.5 space-y-1.5 min-w-0"
                  >
                    <h3 className="text-sm font-semibold text-[#1f1a17] break-words">
                      {item.title ?? `Öğe ${idx + 1}`}
                    </h3>
                    {item.description ? (
                      <p className="text-xs sm:text-sm text-[#6f655c] break-words">
                        {item.description}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <MissingDataNotice fieldLabel="Özellik listesi" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'ProgressTrackCard': {
      const title = readCopy(slots, 'title');
      const subtitle = readCopy(slots, 'subtitle');
      const unitLabel = readCopy(slots, 'unit_label', 'birim');
      const overflowBadgeLabel = readCopy(
        slots,
        'overflow_badge_label',
        'Hedef Aşıldı',
      );
      const currentData = readDataValue<number>(slots, 'current');
      const targetData = readDataValue<number>(slots, 'target');

      const hasNumbers =
        typeof currentData.value === 'number' &&
        typeof targetData.value === 'number' &&
        Number.isFinite(currentData.value) &&
        Number.isFinite(targetData.value) &&
        targetData.value > 0;

      const derived =
        decision.derived ??
        (hasNumbers
          ? computeProgressDerived(currentData.value!, targetData.value!)
          : undefined);

      const barPercent = derived
        ? Math.min(100, Math.max(0, derived.bar_percent))
        : 0;
      const valueText = derived
        ? derived.overflow
          ? `%${derived.percent} (hedef %${derived.overflow_percent} aşıldı, ilerleme çubuğu %100 sınırında)`
          : `%${derived.percent}`
        : 'İlerleme verisi eksik';

      return (
        <SectionFrame decision={decision}>
          <div
            className="space-y-4"
            data-overflow={derived ? String(derived.overflow) : 'false'}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {subtitle ? (
                  <p className="text-sm text-[#6f655c] m-0">{subtitle}</p>
                ) : null}
              </div>
              {derived?.overflow ? (
                <HighlightedField
                  slotName="overflow_badge_label"
                  highlightSlot={highlightSlot}
                >
                  <Badge variant="solid">{overflowBadgeLabel}</Badge>
                </HighlightedField>
              ) : null}
            </div>

            {hasNumbers && derived ? (
              <div className="space-y-3">
                <Progress value={barPercent} valueText={valueText} />

                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm m-0">
                  <div className="border border-[#e5d7c4] bg-[#fff8ef] p-2.5">
                    <dt className="text-xs text-[#6f655c]">
                      Gerçekleşen / Hedef
                    </dt>
                    <dd className="m-0 mt-0.5 font-semibold tabular-nums text-[#1f1a17]">
                      {currentData.value!.toLocaleString('tr-TR')} /{' '}
                      {targetData.value!.toLocaleString('tr-TR')} {unitLabel}
                    </dd>
                  </div>
                  <div className="border border-[#e5d7c4] bg-[#fff8ef] p-2.5">
                    <dt className="text-xs text-[#6f655c]">Gerçekleşen Oran</dt>
                    <dd className="m-0 mt-0.5 font-semibold tabular-nums text-[#1f1a17]">
                      %{derived.percent}
                    </dd>
                  </div>
                  <div className="border border-[#e5d7c4] bg-[#fff8ef] p-2.5">
                    <dt className="text-xs text-[#6f655c]">İlerleme Çubuğu</dt>
                    <dd className="m-0 mt-0.5 font-semibold tabular-nums text-[#1f1a17]">
                      %{barPercent}
                      {derived.overflow ? (
                        <span className="ml-1.5 text-xs font-normal text-[#6f655c]">
                          (Taşma: +%{derived.overflow_percent})
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-2">
                  <HighlightedField
                    slotName="current"
                    highlightSlot={highlightSlot}
                  >
                    <ProvenanceTag
                      raw={currentData.raw}
                      fieldLabel="Gerçekleşen"
                    />
                  </HighlightedField>
                  <HighlightedField
                    slotName="target"
                    highlightSlot={highlightSlot}
                  >
                    <ProvenanceTag raw={targetData.raw} fieldLabel="Hedef" />
                  </HighlightedField>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {typeof currentData.value !== 'number' ? (
                  <MissingDataNotice fieldLabel="Gerçekleşen değer" />
                ) : null}
                {typeof targetData.value !== 'number' ? (
                  <MissingDataNotice fieldLabel="Hedef değer" />
                ) : null}
              </div>
            )}
          </div>
        </SectionFrame>
      );
    }

    case 'MetricTileGrid': {
      const title = readCopy(slots, 'section_title');
      const desc = readCopy(slots, 'section_description');
      const { raw, value } = readDataValue<
        Array<{
          label?: string;
          value?: number | string;
          unit?: string;
          delta?: string;
        }>
      >(slots, 'metrics');
      const metrics = Array.isArray(value) ? value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="section_title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {desc ? (
                  <p className="text-sm text-[#6f655c] m-0">{desc}</p>
                ) : null}
              </div>
              <ProvenanceTag raw={raw} fieldLabel="Metrikler" />
            </div>

            {metrics ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 m-0">
                {metrics.map((m, idx) => (
                  <div
                    key={`${m.label ?? 'metric'}-${idx}`}
                    className="border border-[#e5d7c4] bg-[#fff8ef] p-3.5 space-y-1 min-w-0"
                  >
                    <dt className="text-xs font-medium text-[#6f655c] break-words">
                      {m.label ?? `Metrik ${idx + 1}`}
                    </dt>
                    <dd className="m-0 text-xl font-bold tabular-nums text-[#1f1a17] break-words">
                      {typeof m.value === 'number'
                        ? m.value.toLocaleString('tr-TR')
                        : String(m.value ?? '')}
                      {m.unit ? (
                        <span className="ml-1 text-xs font-normal text-[#6f655c]">
                          {m.unit}
                        </span>
                      ) : null}
                    </dd>
                    {m.delta ? (
                      <dd className="m-0 text-xs text-[#6f655c]">{m.delta}</dd>
                    ) : null}
                  </div>
                ))}
              </dl>
            ) : (
              <MissingDataNotice fieldLabel="Metrik verileri" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'SegmentedViewContainer': {
      const title = readCopy(slots, 'section_title');
      const desc = readCopy(slots, 'section_description');
      const { raw, value } = readDataValue<
        Array<{ id?: string; label?: string; content?: string }>
      >(slots, 'views');
      const views = Array.isArray(value) && value.length > 0 ? value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="section_title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {desc ? (
                  <p className="text-sm text-[#6f655c] m-0">{desc}</p>
                ) : null}
              </div>
              <ProvenanceTag raw={raw} fieldLabel="Görünümler" />
            </div>

            {views ? (
              <Tabs defaultValue={views[0]?.id ?? 'view-0'}>
                <TabsList aria-label={title || 'Görünüm sekmeleri'}>
                  {views.map((view, idx) => (
                    <TabsTrigger
                      key={view.id ?? `view-${idx}`}
                      value={view.id ?? `view-${idx}`}
                    >
                      {view.label ?? `Sekme ${idx + 1}`}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {views.map((view, idx) => (
                  <TabsContent
                    key={view.id ?? `view-${idx}`}
                    value={view.id ?? `view-${idx}`}
                  >
                    <div className="border border-[#e5d7c4] bg-[#fff8ef] p-3.5 text-sm text-[#1f1a17]">
                      {view.content ?? ''}
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            ) : (
              <MissingDataNotice fieldLabel="Sekmeli görünümler" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'StepGuideSection': {
      const title = readCopy(slots, 'section_title');
      const desc = readCopy(slots, 'section_description');
      const { raw, value } = readDataValue<
        Array<{ title?: string; description?: string }>
      >(slots, 'steps');
      const steps = Array.isArray(value) ? value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="section_title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {desc ? (
                  <p className="text-sm text-[#6f655c] m-0">{desc}</p>
                ) : null}
              </div>
              <ProvenanceTag raw={raw} fieldLabel="Adımlar" />
            </div>

            {steps ? (
              <ol className="space-y-2.5 p-0 m-0 list-none">
                {steps.map((step, idx) => (
                  <li
                    key={`${step.title ?? 'step'}-${idx}`}
                    className="flex gap-3 border border-[#e5d7c4] bg-[#fff8ef] p-3"
                  >
                    <span
                      aria-hidden="true"
                      className="font-tech-mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#e5d7c4] bg-[#1f1a17] text-xs font-semibold text-[#fff8ef]"
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-sm font-semibold text-[#1f1a17] break-words">
                        {step.title ?? `Adım ${idx + 1}`}
                      </h3>
                      {step.description ? (
                        <p className="text-xs sm:text-sm text-[#6f655c] break-words">
                          {step.description}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <MissingDataNotice fieldLabel="Süreç adımları" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'FaqAccordion': {
      const title = readCopy(slots, 'section_title');
      const desc = readCopy(slots, 'section_description');
      const allowMultiple = slots.allow_multiple_open === true;
      const { raw, value } = readDataValue<
        Array<{ question?: string; answer?: string }>
      >(slots, 'items');
      const items = Array.isArray(value) ? value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1 min-w-0 flex-1">
                <HighlightedField
                  slotName="section_title"
                  highlightSlot={highlightSlot}
                >
                  <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                    {title}
                  </h2>
                </HighlightedField>
                {desc ? (
                  <p className="text-sm text-[#6f655c] m-0">{desc}</p>
                ) : null}
              </div>
              <ProvenanceTag raw={raw} fieldLabel="Sorular" />
            </div>

            {items ? (
              allowMultiple ? (
                <Accordion
                  type="multiple"
                  className="border border-[#e5d7c4] bg-[#fff8ef] px-2"
                >
                  {items.map((item, idx) => (
                    <AccordionItem key={idx} value={`faq-${idx}`}>
                      <AccordionTrigger>
                        {item.question ?? `Soru ${idx + 1}`}
                      </AccordionTrigger>
                      <AccordionContent>{item.answer ?? ''}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              ) : (
                <Accordion
                  type="single"
                  collapsible
                  className="border border-[#e5d7c4] bg-[#fff8ef] px-2"
                >
                  {items.map((item, idx) => (
                    <AccordionItem key={idx} value={`faq-${idx}`}>
                      <AccordionTrigger>
                        {item.question ?? `Soru ${idx + 1}`}
                      </AccordionTrigger>
                      <AccordionContent>{item.answer ?? ''}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              )
            ) : (
              <MissingDataNotice fieldLabel="Sık sorulan sorular" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'TestimonialQuoteCard': {
      const title = readCopy(slots, 'section_title');
      const contextNote = readCopy(slots, 'context_note');
      const quoteData = readDataValue<string>(slots, 'quote');
      const authorData = readDataValue<{
        name?: string;
        role?: string;
        organization?: string;
      }>(slots, 'author');

      return (
        <SectionFrame decision={decision}>
          <figure className="m-0 space-y-3">
            {title ? (
              <h2 className="text-base font-bold text-[#1f1a17] m-0">{title}</h2>
            ) : null}
            {typeof quoteData.value === 'string' ? (
              <blockquote className="m-0 border-l-2 border-[#e5d7c4] bg-[#fff8ef] px-4 py-3 text-sm sm:text-base text-[#1f1a17]">
                &ldquo;{quoteData.value}&rdquo;
              </blockquote>
            ) : (
              <MissingDataNotice fieldLabel="Alıntı metni" />
            )}
            {authorData.value ? (
              <figcaption className="text-xs sm:text-sm text-[#6f655c]">
                <cite className="not-italic font-semibold text-[#1f1a17]">
                  {authorData.value.name ?? ''}
                </cite>
                {authorData.value.role ? `, ${authorData.value.role}` : ''}
                {authorData.value.organization
                  ? ` (${authorData.value.organization})`
                  : ''}
                {contextNote ? ` · ${contextNote}` : ''}
              </figcaption>
            ) : (
              <MissingDataNotice fieldLabel="Kişi bilgisi" />
            )}
            <div className="flex flex-wrap gap-2">
              <ProvenanceTag raw={quoteData.raw} fieldLabel="Alıntı" />
              <ProvenanceTag raw={authorData.raw} fieldLabel="Yazar" />
            </div>
          </figure>
        </SectionFrame>
      );
    }

    case 'PrimaryActionBlock': {
      const headline = readCopy(slots, 'headline');
      const description = readCopy(slots, 'description');
      const primaryLabel = readCopy(slots, 'primary_action_label');
      const secondaryLabel = readCopy(slots, 'secondary_action_label');

      return (
        <SectionFrame decision={decision}>
          <section className="border border-[#e5d7c4] bg-[#f7efe4] p-4 sm:p-5 space-y-3">
            <HighlightedField slotName="headline" highlightSlot={highlightSlot}>
              <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                {headline}
              </h2>
            </HighlightedField>
            <HighlightedField
              slotName="description"
              highlightSlot={highlightSlot}
            >
              <p className="text-sm text-[#6f655c] m-0">{description}</p>
            </HighlightedField>
            <div className="flex flex-wrap gap-2.5 pt-1">
              {primaryLabel ? (
                <Button
                  variant="primary"
                  onClick={() => triggerAction(primaryLabel)}
                >
                  {primaryLabel}
                </Button>
              ) : null}
              {secondaryLabel ? (
                <Button
                  variant="outline"
                  onClick={() => triggerAction(secondaryLabel)}
                >
                  {secondaryLabel}
                </Button>
              ) : null}
            </div>
            {actionNote ? (
              <p role="status" className="text-xs text-[#6f655c]">
                {actionNote}
              </p>
            ) : null}
          </section>
        </SectionFrame>
      );
    }

    case 'DataTableSummary': {
      const title = readCopy(slots, 'section_title');
      const caption = readCopy(slots, 'caption');
      const emptyCopy = readCopy(
        slots,
        'empty_state_copy',
        'Gösterilecek kayıt bulunmuyor.',
      );
      const colsData = readDataValue<string[]>(slots, 'columns');
      const rowsData = readDataValue<Array<Record<string, unknown> | unknown[]>>(
        slots,
        'rows',
      );
      const columns = Array.isArray(colsData.value) ? colsData.value : null;
      const rows = Array.isArray(rowsData.value) ? rowsData.value : null;

      return (
        <SectionFrame decision={decision}>
          <section className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <HighlightedField
                slotName="section_title"
                highlightSlot={highlightSlot}
              >
                <h2 className="text-lg font-bold text-[#1f1a17] m-0">
                  {title}
                </h2>
              </HighlightedField>
              <div className="flex flex-wrap gap-1.5">
                <ProvenanceTag raw={colsData.raw} fieldLabel="Sütunlar" />
                <ProvenanceTag raw={rowsData.raw} fieldLabel="Satırlar" />
              </div>
            </div>

            {columns && rows ? (
              <div
                role="region"
                aria-label={title || 'Özet veri tablosu'}
                tabIndex={0}
                className="w-full overflow-x-auto border border-[#e5d7c4] bg-[#fff8ef]"
              >
                <table className="w-full border-collapse text-left text-sm">
                  {caption ? (
                    <caption className="border-b border-[#e5d7c4] px-3 py-2 text-left text-xs text-[#6f655c]">
                      {caption}
                    </caption>
                  ) : null}
                  <thead>
                    <tr className="border-b border-[#e5d7c4] bg-[#f7efe4]">
                      {columns.map((col) => (
                        <th
                          key={col}
                          scope="col"
                          className="px-3 py-2 text-xs font-semibold text-[#1f1a17] whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, columns.length)}
                          className="px-3 py-4 text-xs text-[#6f655c]"
                        >
                          {emptyCopy}
                        </td>
                      </tr>
                    ) : (
                      rows.map((row, rowIdx) => (
                        <tr
                          key={rowIdx}
                          className="border-b border-[#e5d7c4] last:border-b-0"
                        >
                          {columns.map((col, colIdx) => {
                            const cellVal = Array.isArray(row)
                              ? row[colIdx]
                              : row[col];
                            return (
                              <td
                                key={`${rowIdx}-${col}`}
                                className="px-3 py-2 tabular-nums text-[#1f1a17]"
                              >
                                {cellVal !== undefined && cellVal !== null
                                  ? String(cellVal)
                                  : ''}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-2">
                {!columns ? <MissingDataNotice fieldLabel="Tablo sütunları" /> : null}
                {!rows ? <MissingDataNotice fieldLabel="Tablo satırları" /> : null}
              </div>
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'FooterInfoBar': {
      const brandName = readCopy(slots, 'brand_name');
      const tagline = readCopy(slots, 'tagline');
      const copyrightText = readCopy(slots, 'copyright_text');
      const linksData = readDataValue<Array<{ label?: string; href?: string }>>(
        slots,
        'links',
      );
      const links = Array.isArray(linksData.value) ? linksData.value : null;

      return (
        <SectionFrame decision={decision}>
          <div className="flex flex-col gap-3 border-t-2 border-[#e5d7c4] pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold text-[#1f1a17]">{brandName}</div>
              {tagline ? (
                <p className="text-xs text-[#6f655c] m-0">{tagline}</p>
              ) : null}
              <p className="text-xs text-[#6f655c] m-0">{copyrightText}</p>
            </div>
            {links ? (
              <div className="space-y-1.5">
                <nav
                  aria-label="Alt bilgi bağlantıları"
                  className="flex flex-wrap gap-3 text-xs"
                >
                  {links.map((link, idx) => (
                    <a
                      key={`${link.label ?? 'link'}-${idx}`}
                      href={link.href ?? '#workbench-main'}
                      className="underline decoration-[#1f1a17] underline-offset-2 text-[#1f1a17] hover:bg-[#f7efe4] px-1 py-0.5"
                    >
                      {link.label ?? `Bağlantı ${idx + 1}`}
                    </a>
                  ))}
                </nav>
                <ProvenanceTag raw={linksData.raw} fieldLabel="Bağlantılar" />
              </div>
            ) : null}
          </div>
        </SectionFrame>
      );
    }

    case 'NavigationHeaderBar': {
      const brandName = readCopy(slots, 'brand_name', 'Ürün Adı');
      const primaryCta = readCopy(slots, 'primary_cta_label', 'Hemen Başla');
      const secondaryCta = readCopy(slots, 'secondary_cta_label');
      const linksData = readDataValue<Array<{ label?: string; href?: string }>>(
        slots,
        'links',
      );
      const links = Array.isArray(linksData.value) ? linksData.value : null;

      return (
        <SectionFrame decision={decision}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#e5d7c4] pb-3">
              <HighlightedField
                slotName="brand_name"
                highlightSlot={highlightSlot}
              >
                <span className="text-base font-bold tracking-tight text-[#1f1a17]">
                  {brandName}
                </span>
              </HighlightedField>

              {links ? (
                <nav
                  aria-label="Ana gezinme"
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  {links.map((link, idx) => (
                    <a
                      key={`${link.label ?? 'nav'}-${idx}`}
                      href={link.href ?? '#workbench-main'}
                      className="rounded-full border border-[#efe4d6] bg-[#fff8ef] px-2.5 py-1.5 font-medium text-[#1f1a17] hover:border-[#e5d7c4]"
                    >
                      {link.label ?? `Bağlantı ${idx + 1}`}
                    </a>
                  ))}
                </nav>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {secondaryCta ? (
                  <Button
                    variant="subtle"
                    size="compact"
                    onClick={() =>
                      onActionClick?.(secondaryCta, decision.section_id)
                    }
                  >
                    {secondaryCta}
                  </Button>
                ) : null}
                <HighlightedField
                  slotName="primary_cta_label"
                  highlightSlot={highlightSlot}
                >
                  <Button
                    variant="primary"
                    size="compact"
                    onClick={() =>
                      onActionClick?.(primaryCta, decision.section_id)
                    }
                  >
                    {primaryCta}
                  </Button>
                </HighlightedField>
              </div>
            </div>

            {links ? (
              <ProvenanceTag
                raw={linksData.raw}
                fieldLabel="Gezinme bağlantıları"
              />
            ) : (
              <MissingDataNotice fieldLabel="Gezinme bağlantıları" />
            )}
          </div>
        </SectionFrame>
      );
    }

    case 'ComparisonMatrix': {
      const title = readCopy(slots, 'section_title', 'Seçenek Karşılaştırması');
      const description = readCopy(slots, 'section_description');
      const leftLabel = readCopy(slots, 'left_label', 'Mevcut Yaklaşım');
      const rightLabel = readCopy(slots, 'right_label', 'Önerilen Yaklaşım');
      const rowsData = readDataValue<
        Array<{ criterion?: string; left?: string; right?: string }>
      >(slots, 'rows');
      const rows = Array.isArray(rowsData.value) ? rowsData.value : null;

      return (
        <SectionFrame decision={decision}>
          <section
            aria-labelledby={`cmp-${decision.section_id}`}
            className="space-y-3"
          >
            <div className="space-y-1">
              <HighlightedField
                slotName="section_title"
                highlightSlot={highlightSlot}
              >
                <h3
                  id={`cmp-${decision.section_id}`}
                  className="text-base sm:text-lg font-bold text-[#1f1a17] m-0"
                >
                  {title}
                </h3>
              </HighlightedField>
              {description ? (
                <HighlightedField
                  slotName="section_description"
                  highlightSlot={highlightSlot}
                >
                  <p className="text-sm text-[#6f655c] m-0">{description}</p>
                </HighlightedField>
              ) : null}
            </div>

            {rows ? (
              <div className="space-y-2.5">
                <div
                  tabIndex={0}
                  className="overflow-x-auto border border-[#e5d7c4] bg-[#ffffff]"
                >
                  <table className="w-full border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#e5d7c4] bg-[#f7efe4]">
                        <th
                          scope="col"
                          className="px-3 py-2.5 font-bold text-[#1f1a17]"
                        >
                          Ölçüt
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 font-bold text-[#6f655c]"
                        >
                          {leftLabel}
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 font-bold text-[#065f46] bg-[#ecfdf5]"
                        >
                          {rightLabel}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, idx) => (
                        <tr
                          key={`${row.criterion ?? 'row'}-${idx}`}
                          className="border-b border-[#efe4d6] last:border-b-0"
                        >
                          <th
                            scope="row"
                            className="px-3 py-2.5 font-semibold text-[#1f1a17]"
                          >
                            {row.criterion ?? `Ölçüt ${idx + 1}`}
                          </th>
                          <td className="px-3 py-2.5 text-[#6f655c]">
                            {row.left ?? '—'}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#065f46] bg-[#ecfdf5]/45">
                            {row.right ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ProvenanceTag
                  raw={rowsData.raw}
                  fieldLabel="Karşılaştırma satırları"
                />
              </div>
            ) : (
              <MissingDataNotice fieldLabel="Karşılaştırma satırları" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'PricingTierGrid': {
      const title = readCopy(slots, 'section_title', 'Şeffaf Planlar');
      const description = readCopy(slots, 'section_description');
      const billingNote = readCopy(slots, 'billing_note');
      const tiersData = readDataValue<
        Array<{
          name?: string;
          price?: string;
          period?: string;
          description?: string;
          features?: string[];
          cta_label?: string;
          recommended?: boolean;
        }>
      >(slots, 'tiers');
      const tiers = Array.isArray(tiersData.value) ? tiersData.value : null;

      return (
        <SectionFrame decision={decision}>
          <section
            aria-labelledby={`pricing-${decision.section_id}`}
            className="space-y-3.5"
          >
            <div className="space-y-1">
              <HighlightedField
                slotName="section_title"
                highlightSlot={highlightSlot}
              >
                <h3
                  id={`pricing-${decision.section_id}`}
                  className="text-base sm:text-lg font-bold text-[#1f1a17] m-0"
                >
                  {title}
                </h3>
              </HighlightedField>
              {description ? (
                <HighlightedField
                  slotName="section_description"
                  highlightSlot={highlightSlot}
                >
                  <p className="text-sm text-[#6f655c] m-0">{description}</p>
                </HighlightedField>
              ) : null}
            </div>

            {tiers ? (
              <div className="space-y-3">
                <div
                  className={`grid gap-3 ${
                    tiers.length >= 3
                      ? 'grid-cols-1 md:grid-cols-3'
                      : tiers.length === 2
                        ? 'grid-cols-1 md:grid-cols-2'
                        : 'grid-cols-1'
                  }`}
                >
                  {tiers.map((tier, idx) => (
                    <article
                      key={`${tier.name ?? 'tier'}-${idx}`}
                      className={`flex flex-col justify-between gap-3 border p-4 min-w-0 ${
                        tier.recommended
                          ? 'border-[2px] border-[#047857] bg-[#ecfdf5]/45'
                          : 'border-[#efe4d6] bg-[#fff8ef]'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#1f1a17] m-0">
                            {tier.name ?? `Paket ${idx + 1}`}
                          </h4>
                          {tier.recommended ? (
                            <Badge variant="solid">Önerilen</Badge>
                          ) : null}
                        </div>

                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-bold tabular-nums text-[#1f1a17]">
                            {tier.price ?? '—'}
                          </span>
                          {tier.period ? (
                            <span className="text-xs text-[#6f655c]">
                              / {tier.period}
                            </span>
                          ) : null}
                        </div>

                        {tier.description ? (
                          <p className="text-xs text-[#6f655c] m-0">
                            {tier.description}
                          </p>
                        ) : null}

                        {Array.isArray(tier.features) &&
                        tier.features.length > 0 ? (
                          <ul className="m-0 pl-4 space-y-1 text-xs text-[#1f1a17] list-disc">
                            {tier.features.map((feat, fIdx) => (
                              <li key={fIdx}>{feat}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>

                      <Button
                        variant={tier.recommended ? 'primary' : 'outline'}
                        size="compact"
                        onClick={() =>
                          onActionClick?.(
                            tier.cta_label ?? tier.name ?? 'Planı Seç',
                            decision.section_id,
                          )
                        }
                      >
                        {tier.cta_label ?? 'Planı İncele'}
                      </Button>
                    </article>
                  ))}
                </div>

                {billingNote ? (
                  <p className="text-xs text-[#6f655c] m-0">{billingNote}</p>
                ) : null}
                <ProvenanceTag
                  raw={tiersData.raw}
                  fieldLabel="Fiyatlandırma paketleri"
                />
              </div>
            ) : (
              <MissingDataNotice fieldLabel="Fiyatlandırma paketleri" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'LogoTrustStrip': {
      const heading = readCopy(
        slots,
        'heading',
        'Güvenen Ekipler ve Standartlar',
      );
      const logosData = readDataValue<
        Array<{ name?: string; note?: string } | string>
      >(slots, 'logos');
      const logos = Array.isArray(logosData.value) ? logosData.value : null;

      return (
        <SectionFrame decision={decision}>
          <section
            aria-labelledby={`trust-${decision.section_id}`}
            className="space-y-3"
          >
            <HighlightedField slotName="heading" highlightSlot={highlightSlot}>
              <h3
                id={`trust-${decision.section_id}`}
                className="text-xs sm:text-sm font-bold text-[#6f655c] m-0"
              >
                {heading}
              </h3>
            </HighlightedField>

            {logos ? (
              <div className="space-y-2.5">
                <ul className="m-0 p-0 list-none flex flex-wrap gap-2">
                  {logos.map((entry, idx) => {
                    const name =
                      typeof entry === 'string'
                        ? entry
                        : entry.name ?? `Kurum ${idx + 1}`;
                    const note =
                      typeof entry === 'string' ? undefined : entry.note;
                    return (
                      <li
                        key={`${name}-${idx}`}
                        className="inline-flex items-center gap-1.5 border border-[#efe4d6] bg-[#fff8ef] px-3 py-1.5 text-xs"
                      >
                        <span className="font-bold text-[#1f1a17]">{name}</span>
                        {note ? (
                          <span className="text-[11px] text-[#6f655c]">
                            · {note}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                <ProvenanceTag
                  raw={logosData.raw}
                  fieldLabel="Güven ve iş ortağı listesi"
                />
              </div>
            ) : (
              <MissingDataNotice fieldLabel="Güven ve iş ortağı listesi" />
            )}
          </section>
        </SectionFrame>
      );
    }

    case 'StatusAlertBanner': {
      const title = readCopy(slots, 'title', 'Sistem Durumu Bilgisi');
      const message = readCopy(
        slots,
        'message',
        'Güncel hizmet durumu ve önemli bildirimler burada paylaşılır.',
      );
      const actionLabel = readCopy(slots, 'action_label');
      const tone = readCopy(slots, 'tone', 'info');

      const isWarning = tone === 'warning';
      const isSuccess = tone === 'success';
      const toneBadge = isWarning ? 'Uyarı' : isSuccess ? 'Onay' : 'Bilgi';

      return (
        <SectionFrame decision={decision}>
          <div
            role={isWarning ? 'alert' : 'status'}
            className={`flex flex-wrap items-center justify-between gap-3 border-[1.5px] px-4 py-3 ${
              isWarning
                ? 'border-[#fb7185] bg-[#fff1f2] text-[#be123c]'
                : isSuccess
                  ? 'border-[#047857] bg-[#ecfdf5] text-[#065f46]'
                  : 'border-[#e5d7c4] bg-[#fff8ef] text-[#1f1a17]'
            }`}
          >
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    isWarning ? 'warning' : isSuccess ? 'solid' : 'framed'
                  }
                >
                  {toneBadge}
                </Badge>
                <HighlightedField
                  slotName="title"
                  highlightSlot={highlightSlot}
                >
                  <span className="text-sm font-bold">{title}</span>
                </HighlightedField>
              </div>
              <HighlightedField
                slotName="message"
                highlightSlot={highlightSlot}
              >
                <p className="text-xs sm:text-sm m-0 leading-relaxed">
                  {message}
                </p>
              </HighlightedField>
            </div>

            {actionLabel ? (
              <Button
                variant={isWarning ? 'warning' : 'outline'}
                size="compact"
                onClick={() =>
                  onActionClick?.(actionLabel, decision.section_id)
                }
              >
                {actionLabel}
              </Button>
            ) : null}
          </div>
        </SectionFrame>
      );
    }
  }
}
