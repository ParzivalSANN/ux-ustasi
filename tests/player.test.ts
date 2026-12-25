import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createInitialPlayerState,
  getStepDelayMs,
  getVisibleTraceEvents,
  isPlaybackFinished,
  tracePlayerReducer,
} from '@/player/engine';
import { consumeNdjsonStream, validateContextJson } from '@/player/ndjson';
import { DEMO_PRESETS } from '@/player/presets';
import {
  deriveComponentCompatibility,
  deriveStageSnapshot,
} from '@/player/stage';
import type { TraceEvent } from '@/types/contracts';

const sampleTrace: TraceEvent[] = DEMO_PRESETS[0]!.recording.trace;

describe('Trace Player Engine & NDJSON Client (src/player/)', () => {
  it('supports live queueing, Play/Pause, Step Forward, 1x/2x speed, Skip, and Replay', () => {
    let state = createInitialPlayerState(false);

    // Canlı akış başlat ve olayları kuyruğa ekle
    state = tracePlayerReducer(state, { type: 'START_STREAM' });
    assert.equal(state.streamActive, true);
    assert.equal(state.status, 'playing');

    state = tracePlayerReducer(state, {
      type: 'ENQUEUE_EVENT',
      event: sampleTrace[0]!,
    });
    state = tracePlayerReducer(state, {
      type: 'ENQUEUE_EVENT',
      event: sampleTrace[1]!,
    });
    assert.equal(state.queue.length, 2);
    assert.equal(state.cursor, 0);

    // TICK ile kendi ritminde ilerler
    state = tracePlayerReducer(state, { type: 'TICK' });
    assert.equal(state.cursor, 1);
    assert.equal(getVisibleTraceEvents(state).length, 1);

    // Duraklat + Adım İleri
    state = tracePlayerReducer(state, { type: 'PAUSE' });
    assert.equal(state.status, 'paused');
    state = tracePlayerReducer(state, { type: 'STEP_FORWARD' });
    assert.equal(state.cursor, 2);
    assert.equal(state.status, 'paused');

    // Hız 1x -> 2x gecikmeyi yarıya indirir
    const d1 = getStepDelayMs(sampleTrace[0], 1);
    const d2 = getStepDelayMs(sampleTrace[0], 2);
    assert.ok(d2 < d1, '2x hızda adım gecikmesi 1x hıza göre daha kısa olmalı');
    state = tracePlayerReducer(state, { type: 'SET_SPEED', speed: 2 });
    assert.equal(state.speed, 2);

    // Nihai sonucu yükle (mevcut kuyrukla birleşir)
    const rec = DEMO_PRESETS[0]!.recording;
    state = tracePlayerReducer(state, {
      type: 'LOAD_RESULT',
      page: rec.page,
      criticReport: rec.criticReport,
      trace: rec.trace,
    });
    assert.equal(state.queue.length, rec.trace.length);
    assert.equal(isPlaybackFinished(state), false);

    // Atla (Skip) -> son adıma gider ve tamamlanır
    state = tracePlayerReducer(state, { type: 'SKIP_TO_END' });
    assert.equal(state.cursor, rec.trace.length);
    assert.equal(state.status, 'completed');
    assert.equal(isPlaybackFinished(state), true);

    // Baştan Oynat (Replay) -> cursor=0 ve playing
    state = tracePlayerReducer(state, { type: 'REPLAY' });
    assert.equal(state.cursor, 0);
    assert.equal(state.status, 'playing');
  });

  it('reveals all steps and final state immediately when prefers-reduced-motion is active', () => {
    const rec = DEMO_PRESETS[2]!.recording;
    let state = createInitialPlayerState(true);

    state = tracePlayerReducer(state, {
      type: 'LOAD_RESULT',
      page: rec.page,
      criticReport: rec.criticReport,
      trace: rec.trace,
    });

    assert.equal(state.reducedMotion, true);
    assert.equal(state.cursor, rec.trace.length);
    assert.equal(state.status, 'completed');
    assert.equal(getVisibleTraceEvents(state).length, rec.trace.length);
    assert.equal(isPlaybackFinished(state), true);
  });

  it('consumes chunked NDJSON streams reliably across partial line boundaries', async () => {
    const encoder = new TextEncoder();
    const rec = DEMO_PRESETS[0]!.recording;
    const fullNdjson = [
      JSON.stringify({ event: 'trace', data: rec.trace[0] }),
      JSON.stringify({ event: 'trace', data: rec.trace[1] }),
      JSON.stringify({
        event: 'result',
        data: {
          page: rec.page,
          criticReport: rec.criticReport,
          trace: rec.trace,
        },
      }),
    ].join('\n');

    // Satır ortasından bölünmüş parçalarla akış oluştur
    const mid = Math.floor(fullNdjson.length / 2);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(fullNdjson.slice(0, mid)));
        controller.enqueue(encoder.encode(fullNdjson.slice(mid) + '\n'));
        controller.close();
      },
    });

    const receivedTraces: TraceEvent[] = [];
    let receivedResult = false;
    const errors: string[] = [];

    await consumeNdjsonStream(stream, {
      onTrace: (ev) => receivedTraces.push(ev),
      onResult: () => {
        receivedResult = true;
      },
      onError: (msg) => errors.push(msg),
    });

    assert.equal(receivedTraces.length, 2);
    assert.equal(receivedResult, true);
    assert.equal(errors.length, 0);
  });

  it('validates context JSON on client and rejects malformed JSON or non-object roots', () => {
    assert.equal(validateContextJson('').ok, true);
    assert.equal(
      validateContextJson('{"current":{"value":10,"provenance":"user"}}').ok,
      true,
    );

    const syntaxErr = validateContextJson('{ "current": ');
    assert.equal(syntaxErr.ok, false);
    assert.ok(syntaxErr.error);

    const arrayErr = validateContextJson('[1, 2, 3]');
    assert.equal(arrayErr.ok, false);
    assert.ok(arrayErr.error);
  });

  it('derives live placement stage progression across shortlist, select, violation, repair, fallback, and no_fit', () => {
    const overflowRec = DEMO_PRESETS[0]!.recording;
    // Adım 1: shortlist
    const snap1 = deriveStageSnapshot(overflowRec.trace.slice(0, 1), overflowRec.page);
    assert.ok(snap1.shortlistedComponents.includes('ProgressTrackCard'));
    assert.equal(snap1.placedComponents.length, 0);

    // Adım 2: select -> raftan sayfaya taşındı
    const snap2 = deriveStageSnapshot(overflowRec.trace.slice(0, 2), overflowRec.page);
    assert.deepEqual(snap2.placedComponents, ['ProgressTrackCard']);
    assert.equal(snap2.sections[0]?.phase, 'selected');

    // Adım 5: violation -> canlı ihlal işaretlendi
    const snap5 = deriveStageSnapshot(overflowRec.trace.slice(0, 5), overflowRec.page);
    assert.equal(snap5.hasLiveViolation, true);
    assert.equal(snap5.sections[0]?.phase, 'violation');
    assert.equal(snap5.sections[0]?.violationSlot, 'title');

    // Adım 6: repair -> onarıldı, ihlal temizlendi ve tutarlı özet güncellendi
    const snap6 = deriveStageSnapshot(
      overflowRec.trace.slice(0, 6),
      overflowRec.page,
      overflowRec.criticReport,
      false,
    );
    assert.equal(snap6.hasLiveViolation, false);
    assert.equal(snap6.sections[0]?.phase, 'repaired');
    assert.equal(snap6.sections[0]?.repairedSlot, 'title');
    assert.equal(snap6.auditSummary.repairedFieldCount, 1);
    assert.equal(snap6.auditSummary.openIssueCount, 0);

    // Tamamlanmış oynatmada üst durum ve alt özet sayıları çelişmez
    const snapFinal = deriveStageSnapshot(
      overflowRec.trace,
      overflowRec.page,
      overflowRec.criticReport,
      true,
    );
    assert.equal(snapFinal.auditSummary.checkedRuleCount, 10);
    assert.equal(snapFinal.auditSummary.repairedFieldCount, 1);
    assert.equal(snapFinal.auditSummary.openIssueCount, 0);
    assert.match(
      snapFinal.auditSummary.summarySentence,
      /10 kural kontrol edildi, 1 alan onarıldı, açık hata kalmadı/,
    );

    // NO_FIT senaryosu: eksik yetenekler kesik çizgili bölümde işaretlenir
    const noFitRec = DEMO_PRESETS[2]!.recording;
    const snapNoFit = deriveStageSnapshot(
      noFitRec.trace,
      noFitRec.page,
      noFitRec.criticReport,
      true,
    );
    const gapSection = snapNoFit.sections.find((s) => s.phase === 'no_fit');
    assert.ok(gapSection, 'NO_FIT bölümü sahnede işaretlenmeli');
    assert.ok(gapSection.missing?.includes('InteractiveSeatMap'));
    assert.equal(snapNoFit.auditSummary.noFitCount, 1);
    assert.equal(snapNoFit.auditSummary.openIssueCount, 0);

    // Model hatası durumunda özet ve aktif durum çelişmez
    const snapError = deriveStageSnapshot(
      overflowRec.trace.slice(0, 1),
      null,
      null,
      false,
      'Karar/onarım modeli şu anda yanıt veremedi.',
    );
    assert.equal(snapError.auditSummary.statusBadgeLabel, 'Model Yanıt Vermedi');
    assert.equal(snapError.auditSummary.statusBadgeVariant, 'warning');
    assert.match(snapError.activeStepLabel, /durduruldu/i);
    assert.match(snapError.auditSummary.summarySentence, /durdu/i);

    // Temiz sayfa (MiniRota): slop/ihlal yoksa isCleanNoIntervention=true ve uyumluluk matrisi yeşil/kırmızı ayrılır
    const miniRotaPreset = DEMO_PRESETS.find((p) => p.id === 'minirota-clean')!;
    assert.ok(miniRotaPreset, 'MiniRota temiz sayfa örneği tanımlı olmalı');
    const snapClean = deriveStageSnapshot(
      miniRotaPreset.recording.trace,
      miniRotaPreset.recording.page,
      miniRotaPreset.recording.criticReport,
      true,
    );
    assert.equal(snapClean.auditSummary.isCleanNoIntervention, true);
    assert.match(
      snapClean.auditSummary.summarySentence,
      /Sayfa temiz — slop\/ihlal tespit edilmedi, sayfaya müdahale edilmedi/,
    );
    const matrix = deriveComponentCompatibility(snapClean);
    assert.equal(matrix.compatible.length, 2);
    assert.equal(matrix.incompatible.length, 14);
    assert.equal(matrix.missingCapabilities.length, 0);

    // NO_FIT vakasında eksik yetenekler kırmızı/missing grubuna düşer
    const noFitMatrix = deriveComponentCompatibility(snapNoFit);
    assert.ok(noFitMatrix.missingCapabilities.includes('InteractiveSeatMap'));
    assert.ok(noFitMatrix.missingCapabilities.includes('CalendarBookingPicker'));

    // Harici sitede kesin slop varsa doğrulanan yeni bileşen daha iyi olduğu için yerleştirilir (temiz/dokunulmadı olarak iptal edilmez)
    const snapExternalSlop = deriveStageSnapshot(
      miniRotaPreset.recording.trace,
      miniRotaPreset.recording.page,
      miniRotaPreset.recording.criticReport,
      true,
      null,
      true,
    );
    assert.equal(snapExternalSlop.auditSummary.isCleanNoIntervention, false);
    const extMatrix = deriveComponentCompatibility(snapExternalSlop);
    assert.ok(
      extMatrix.compatible.some((r) => r.trialState === 'accepted'),
      'Kesin slop tespit edilen harici sitede doğrulanan bileşen accepted olarak yerleştirilmeli',
    );
  });
});
