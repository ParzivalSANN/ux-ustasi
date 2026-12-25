'use client';

import * as React from 'react';

import { TracePlayerPanel } from '@/components/demo/TracePlayerPanel';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import type { PlaybackSpeed, TracePlayerState } from '@/player/engine';
import { validateContextJson } from '@/player/ndjson';
import type { DemoPreset } from '@/player/presets';
import type { OrchMode, PlanMode, TraceEvent } from '@/types/contracts';

export interface StudioControlPanelProps {
  activePreset: DemoPreset;
  activeUrl: string | null;
  intent: string;
  mode: PlanMode;
  orchMode: OrchMode;
  contextJson: string;
  playerState: TracePlayerState;
  visibleEvents: TraceEvent[];
  onIntentChange: (value: string) => void;
  onModeChange: (value: PlanMode) => void;
  onOrchModeChange: (value: OrchMode) => void;
  onContextJsonChange: (value: string) => void;
  onRunLive: (parsedData?: Record<string, unknown>) => void;
  onPlayPresetRecording: (preset: DemoPreset) => void;
  onPlay: () => void;
  onPause: () => void;
  onStepForward: () => void;
  onSetSpeed: (speed: PlaybackSpeed) => void;
  onSkipToEnd: () => void;
  onReplay: () => void;
}

export function StudioControlPanel({
  activePreset,
  activeUrl,
  intent,
  mode,
  orchMode,
  contextJson,
  playerState,
  visibleEvents,
  onIntentChange,
  onModeChange,
  onOrchModeChange,
  onContextJsonChange,
  onRunLive,
  onPlayPresetRecording,
  onPlay,
  onPause,
  onStepForward,
  onSetSpeed,
  onSkipToEnd,
  onReplay,
}: StudioControlPanelProps) {
  const [submitWarning, setSubmitWarning] = React.useState<string | null>(null);
  const [showContextEditor, setShowContextEditor] = React.useState(true);

  const jsonCheck = React.useMemo(
    () => validateContextJson(contextJson),
    [contextJson],
  );

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (intent.trim().length === 0) {
      setSubmitWarning('Lütfen hedef sayfa için bir istek metni girin.');
      return;
    }

    if (!jsonCheck.ok) {
      setSubmitWarning(
        jsonCheck.error ??
          'Bağlam JSON verisi geçersiz; istek gönderilmedi.',
      );
      return;
    }

    setSubmitWarning(null);
    onRunLive(jsonCheck.data);
  };

  return (
    <aside
      aria-labelledby="studio-panel-heading"
      className="drafting-sheet p-4 space-y-4 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5d7c4] pb-2.5">
        <div className="space-y-0.5 min-w-0">
          <h2
            id="studio-panel-heading"
            className="text-base font-bold text-[#1f1a17]"
          >
            UX Ustası Denetim ve Kurgu Paneli
          </h2>
          <code className="font-tech-mono block truncate text-[11px] text-[#6f655c]">
            {activeUrl ?? activePreset.targetPage.internalPath}
          </code>
        </div>
        <code className="font-tech-mono text-[11px] text-[#6f655c]">
          /api/generate?stream=1
        </code>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-3 min-w-0">
        <div className="space-y-1.5">
          <label
            htmlFor="studio-intent-textarea"
            className="block text-xs font-semibold text-[#1f1a17]"
          >
            Sayfa / bileşen isteği (intent)
          </label>
          <textarea
            id="studio-intent-textarea"
            rows={3}
            value={intent}
            onChange={(e) => {
              setSubmitWarning(null);
              onIntentChange(e.target.value);
            }}
            placeholder="Açık olan hedef sayfa için UX Ustası isteğinizi yazın..."
            className="w-full rounded-xl border border-[#e5d7c4] bg-[#fff8ef] px-3 py-2 text-sm text-[#1f1a17] placeholder:text-[#6f655c]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1 min-w-0">
            <label
              htmlFor="studio-mode-select"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Plan kipi (<code className="font-tech-mono">mode</code>)
            </label>
            <Select
              value={mode}
              onValueChange={(val) => onModeChange(val as PlanMode)}
            >
              <SelectTrigger id="studio-mode-select" aria-label="Plan kipi">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="single">single (Tek bölüm)</SelectItem>
                <SelectItem value="page">page (Çok bölümlü)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1 min-w-0">
            <label
              htmlFor="studio-orch-select"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Denetim (<code className="font-tech-mono">orch_mode</code>)
            </label>
            <Select
              value={orchMode}
              onValueChange={(val) => onOrchModeChange(val as OrchMode)}
            >
              <SelectTrigger id="studio-orch-select" aria-label="Denetim kipi">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="strict">strict (Sıkı)</SelectItem>
                <SelectItem value="balanced">balanced (Dengeli)</SelectItem>
                <SelectItem value="audit">audit (İzleme)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="studio-context-json"
              className="text-xs font-semibold text-[#1f1a17]"
            >
              Bağlam verisi (<code className="font-tech-mono">data</code> JSON)
            </label>
            <button
              type="button"
              aria-expanded={showContextEditor}
              onClick={() => setShowContextEditor((prev) => !prev)}
              className="font-tech-mono rounded-full border border-[#e5d7c4] bg-[#fff8ef] px-2 py-0.5 text-[11px] text-[#1f1a17] hover:border-[#e5d7c4]"
            >
              {showContextEditor ? 'Gizle' : 'Düzenle'}
            </button>
          </div>

          {showContextEditor ? (
            <textarea
              id="studio-context-json"
              rows={4}
              spellCheck={false}
              value={contextJson}
              onChange={(e) => {
                setSubmitWarning(null);
                onContextJsonChange(e.target.value);
              }}
              aria-invalid={!jsonCheck.ok}
              aria-describedby={
                !jsonCheck.ok ? 'studio-context-json-error' : undefined
              }
              className={`font-tech-mono w-full rounded-xl border px-3 py-2 text-xs leading-relaxed text-[#1f1a17] ${
                !jsonCheck.ok
                  ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                  : 'border-[#e5d7c4] bg-[#fff8ef]'
              }`}
            />
          ) : null}

          {!jsonCheck.ok ? (
            <p
              id="studio-context-json-error"
              role="alert"
              className="text-xs font-medium text-[#be123c] break-words"
            >
              {jsonCheck.error} (Hatalı JSON düzeltilmeden istek gönderilmez.)
            </p>
          ) : null}
        </div>

        {submitWarning && jsonCheck.ok ? (
          <p
            role="alert"
            className="border-[1.5px] border-[#fb7185] bg-[#fff1f2] px-3 py-2 text-xs font-medium text-[#be123c]"
          >
            {submitWarning}
          </p>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <Button
            type="submit"
            variant="primary"
            disabled={playerState.streamActive || !jsonCheck.ok}
            className="w-full"
          >
            {playerState.streamActive
              ? 'Akış alınıyor...'
              : 'Canlı Çalıştır (NDJSON)'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={playerState.streamActive}
            onClick={() => {
              setSubmitWarning(null);
              onPlayPresetRecording(activePreset);
            }}
            className="w-full"
          >
            Hazır Kaydı Oynat
          </Button>
        </div>
      </form>

      <Separator />

      <TracePlayerPanel
        embedded
        state={playerState}
        visibleEvents={visibleEvents}
        onPlay={onPlay}
        onPause={onPause}
        onStepForward={onStepForward}
        onSetSpeed={onSetSpeed}
        onSkipToEnd={onSkipToEnd}
        onReplay={onReplay}
      />
    </aside>
  );
}
