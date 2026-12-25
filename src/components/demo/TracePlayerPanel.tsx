'use client';

import * as React from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { PlaybackSpeed, TracePlayerState } from '@/player/engine';
import type { TraceEvent, TraceEventType } from '@/types/contracts';

export interface TracePlayerPanelProps {
  state: TracePlayerState;
  visibleEvents: TraceEvent[];
  embedded?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStepForward: () => void;
  onSetSpeed: (speed: PlaybackSpeed) => void;
  onSkipToEnd: () => void;
  onReplay: () => void;
}

const EVENT_LABELS: Record<TraceEventType, string> = {
  shortlist: 'Aday Daraltma',
  select: 'Bileşen Seçimi',
  fill: 'Slot Bağlama',
  check: 'Denetim',
  violation: 'İhlal',
  repair: 'Hedefli Onarım',
  fallback: 'Varsayılana Dönüş',
  no_fit: 'Katalog Boşluğu',
};

function getEventBadgeVariant(
  type: TraceEventType,
): 'neutral' | 'solid' | 'dashed' | 'framed' | 'warning' {
  switch (type) {
    case 'violation':
      return 'warning';
    case 'no_fit':
      return 'dashed';
    case 'select':
    case 'fallback':
      return 'solid';
    case 'repair':
      return 'framed';
    default:
      return 'neutral';
  }
}

export function TracePlayerPanel({
  state,
  visibleEvents,
  embedded = false,
  onPlay,
  onPause,
  onStepForward,
  onSetSpeed,
  onSkipToEnd,
  onReplay,
}: TracePlayerPanelProps) {
  const hasEvents = state.queue.length > 0;
  const isPlaying = state.status === 'playing' && !state.reducedMotion;
  const atEnd = state.cursor >= state.queue.length && state.streamEnded;

  return (
    <section
      aria-labelledby="trace-player-heading"
      className={
        embedded
          ? 'space-y-3.5 min-w-0'
          : 'drafting-sheet p-4 space-y-3.5 min-w-0'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5d7c4] pb-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h3
            id="trace-player-heading"
            className="text-sm font-bold text-[#1f1a17]"
          >
            İzleme Oynatıcısı
          </h3>
          <Badge variant="neutral">
            <code className="font-tech-mono text-[11px]">
              {visibleEvents.length}/{state.queue.length}
            </code>
          </Badge>
        </div>
        <span className="font-tech-mono text-xs text-[#6f655c]">
          {state.reducedMotion
            ? 'statik'
            : state.streamActive
              ? 'akış-açık'
              : state.status}
        </span>
      </div>

      {state.reducedMotion ? (
        <div
          role="status"
          className="border border-[#e5d7c4] bg-[#f7efe4] px-3 py-2 text-xs text-[#1f1a17]"
        >
          Azaltılmış hareket tercihi etkin: animasyonlu geçişler kapatıldı, tüm
          adımlar ve nihai durum doğrudan listeleniyor.
        </div>
      ) : (
        <div
          role="toolbar"
          aria-label="İzleme oynatma kontrolleri"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 min-w-0"
        >
          <Button
            variant="primary"
            size="compact"
            disabled={!hasEvents && !state.streamActive}
            onClick={isPlaying ? onPause : onPlay}
            aria-pressed={isPlaying}
            className="w-full sm:w-auto"
          >
            {isPlaying ? 'Duraklat' : 'Oynat'}
          </Button>

          <Button
            variant="outline"
            size="compact"
            disabled={!hasEvents || atEnd}
            onClick={onStepForward}
            className="w-full sm:w-auto"
          >
            Adım İleri
          </Button>

          <div
            role="group"
            aria-label="Oynatma hızı"
            className="inline-flex w-full sm:w-auto justify-center rounded-xl border border-[#e5d7c4] bg-[#fff8ef] p-0.5"
          >
            {([1, 2] as const).map((spd) => {
              const active = state.speed === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSetSpeed(spd)}
                  className={`font-tech-mono flex-1 sm:flex-initial min-h-[38px] sm:min-h-[32px] min-w-[40px] rounded-full px-2.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1f1a17] text-[#fff8ef]'
                      : 'text-[#1f1a17] hover:bg-[#f7efe4]'
                  }`}
                >
                  {spd}x
                </button>
              );
            })}
          </div>

          <Button
            variant="subtle"
            size="compact"
            disabled={!hasEvents || atEnd}
            onClick={onSkipToEnd}
            className="w-full sm:w-auto"
          >
            Atla
          </Button>

          <Button
            variant="subtle"
            size="compact"
            disabled={!hasEvents}
            onClick={onReplay}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto"
          >
            Baştan Oynat
          </Button>
        </div>
      )}

      {state.error ? (
        <div
          role="alert"
          className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3 py-2.5 text-xs font-medium text-[#be123c] break-words"
        >
          {state.error}
        </div>
      ) : null}

      {visibleEvents.length === 0 ? (
        <p className="border border-dashed border-[#e5d7c4] bg-[#fff8ef] px-3 py-4 text-xs text-[#6f655c]">
          {state.streamActive
            ? 'NDJSON akışından ilk izleme olayı bekleniyor...'
            : 'Henüz oynatılan izleme olayı yok. Bir örnek senaryo oynatın veya canlı istek başlatın.'}
        </p>
      ) : (
        <ol
          aria-live={state.reducedMotion ? 'off' : 'polite'}
          className="max-h-[400px] space-y-2 overflow-y-auto pr-1 m-0 p-0 list-none"
        >
          {visibleEvents.map((event, idx) => {
            const isViolation = event.type === 'violation';
            const payload = event.payload as Record<string, unknown> | undefined;
            const ruleCode =
              typeof payload?.code === 'string' ? payload.code : undefined;
            const slotName =
              typeof payload?.slot === 'string'
                ? payload.slot
                : typeof payload?.target_slot === 'string'
                  ? payload.target_slot
                  : undefined;

            return (
              <li
                key={event.id}
                className={`border px-3 py-2 text-xs min-w-0 ${
                  state.reducedMotion ? '' : 'trace-step-animate'
                } ${
                  isViolation
                    ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                    : 'border-[#e5d7c4] bg-[#fff8ef]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <code className="font-tech-mono text-[11px] text-[#6f655c]">
                      #{String(idx + 1).padStart(2, '0')}
                    </code>
                    <Badge variant={getEventBadgeVariant(event.type)}>
                      <code className="font-tech-mono text-[11px]">
                        {event.type}
                      </code>
                    </Badge>
                    <span className="font-medium text-[#1f1a17]">
                      {EVENT_LABELS[event.type]}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {event.section_id ? (
                      <code className="font-tech-mono text-[11px] text-[#6f655c]">
                        {event.section_id}
                      </code>
                    ) : null}
                    {event.component ? (
                      <code className="font-tech-mono text-[11px] font-semibold text-[#1f1a17]">
                        {event.component}
                      </code>
                    ) : null}
                  </div>
                </div>

                <p
                  className={`mt-1 break-words ${
                    isViolation ? 'text-[#be123c] font-medium' : 'text-[#1f1a17]'
                  }`}
                >
                  {event.message}
                </p>

                {ruleCode || slotName ? (
                  <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#6f655c]">
                    {ruleCode ? (
                      <code className="font-tech-mono text-[#be123c]">
                        {ruleCode}
                      </code>
                    ) : null}
                    {slotName ? (
                      <code className="font-tech-mono">slots.{slotName}</code>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
