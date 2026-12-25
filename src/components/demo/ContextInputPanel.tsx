'use client';

import * as React from 'react';

import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { validateContextJson } from '@/player/ndjson';
import { DEMO_PRESETS, type DemoPreset } from '@/player/presets';
import type { OrchMode, PlanMode } from '@/types/contracts';

export interface ContextInputPanelProps {
  selectedPresetId: string;
  intent: string;
  mode: PlanMode;
  orchMode: OrchMode;
  contextJson: string;
  isStreaming: boolean;
  onSelectPreset: (preset: DemoPreset) => void;
  onIntentChange: (value: string) => void;
  onModeChange: (value: PlanMode) => void;
  onOrchModeChange: (value: OrchMode) => void;
  onContextJsonChange: (value: string) => void;
  onRunLive: (parsedData?: Record<string, unknown>) => void;
  onPlayPresetRecording: (preset: DemoPreset) => void;
}

export function ContextInputPanel({
  selectedPresetId,
  intent,
  mode,
  orchMode,
  contextJson,
  isStreaming,
  onSelectPreset,
  onIntentChange,
  onModeChange,
  onOrchModeChange,
  onContextJsonChange,
  onRunLive,
  onPlayPresetRecording,
}: ContextInputPanelProps) {
  const [submitWarning, setSubmitWarning] = React.useState<string | null>(null);

  const jsonCheck = React.useMemo(
    () => validateContextJson(contextJson),
    [contextJson],
  );

  const activePreset =
    DEMO_PRESETS.find((p) => p.id === selectedPresetId) ?? DEMO_PRESETS[0]!;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (intent.trim().length === 0) {
      setSubmitWarning('Lütfen istek (intent) alanını doldurun.');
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
    <section
      aria-labelledby="input-panel-heading"
      className="drafting-sheet p-4 space-y-4 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5d7c4] pb-2.5">
        <h2
          id="input-panel-heading"
          className="text-base font-bold text-[#1f1a17]"
        >
          İstek ve Bağlam Girişi
        </h2>
        <code className="font-tech-mono text-xs text-[#6f655c]">
          POST /api/generate?stream=1
        </code>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor="preset-select"
            className="block text-xs font-semibold text-[#1f1a17]"
          >
            Hazır örnek senaryo
          </label>
          <Select
            value={selectedPresetId}
            onValueChange={(val) => {
              const found = DEMO_PRESETS.find((p) => p.id === val);
              if (found) {
                setSubmitWarning(null);
                onSelectPreset(found);
              }
            }}
          >
            <SelectTrigger id="preset-select" aria-label="Hazır örnek senaryo">
              <SelectValue placeholder="Örnek senaryo seçin" />
            </SelectTrigger>
            <SelectContent>
              {DEMO_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  {preset.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-[#6f655c]">{activePreset.summary}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="plan-mode-select"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Plan kipi (<code className="font-tech-mono">mode</code>)
            </label>
            <Select
              value={mode}
              onValueChange={(val) => onModeChange(val as PlanMode)}
            >
              <SelectTrigger id="plan-mode-select" aria-label="Plan kipi">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="single">single (Tek bölüm)</SelectItem>
                <SelectItem value="page">page (Çok bölümlü sayfa)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="orch-mode-select"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Denetim kipi (<code className="font-tech-mono">orch_mode</code>)
            </label>
            <Select
              value={orchMode}
              onValueChange={(val) => onOrchModeChange(val as OrchMode)}
            >
              <SelectTrigger id="orch-mode-select" aria-label="Denetim kipi">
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
          <label
            htmlFor="intent-textarea"
            className="block text-xs font-semibold text-[#1f1a17]"
          >
            Özel istek metni (Türkçe)
          </label>
          <textarea
            id="intent-textarea"
            rows={3}
            value={intent}
            onChange={(e) => {
              setSubmitWarning(null);
              onIntentChange(e.target.value);
            }}
            placeholder="Örn: Aylık satış hedefi ilerleme kartı oluştur."
            className="w-full rounded-xl border border-[#e5d7c4] bg-[#fff8ef] px-3 py-2 text-sm text-[#1f1a17] placeholder:text-[#6f655c]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="context-json-textarea"
              className="block text-xs font-semibold text-[#1f1a17]"
            >
              Bağlam veri JSON (<code className="font-tech-mono">data</code>)
            </label>
            <span className="text-[11px] text-[#6f655c]">
              Her veri alanı <code className="font-tech-mono">provenance</code>{' '}
              taşımalıdır
            </span>
          </div>
          <textarea
            id="context-json-textarea"
            rows={5}
            spellCheck={false}
            value={contextJson}
            onChange={(e) => {
              setSubmitWarning(null);
              onContextJsonChange(e.target.value);
            }}
            aria-invalid={!jsonCheck.ok}
            aria-describedby={
              !jsonCheck.ok ? 'context-json-error' : undefined
            }
            className={`font-tech-mono w-full rounded-xl border px-3 py-2 text-xs leading-relaxed text-[#1f1a17] bg-[#fff8ef] ${
              !jsonCheck.ok
                ? 'border-[1.5px] border-[#fb7185] bg-[#fff1f2]'
                : 'border-[#e5d7c4]'
            }`}
          />
          {!jsonCheck.ok ? (
            <p
              id="context-json-error"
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

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="submit"
            variant="primary"
            disabled={isStreaming || !jsonCheck.ok}
            className="flex-1 min-w-[160px]"
          >
            {isStreaming ? 'Akış alınıyor...' : 'Canlı Çalıştır (NDJSON)'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isStreaming}
            onClick={() => {
              setSubmitWarning(null);
              onPlayPresetRecording(activePreset);
            }}
            className="flex-1 min-w-[150px]"
          >
            Hazır Kaydı Oynat
          </Button>
        </div>
      </form>
    </section>
  );
}
