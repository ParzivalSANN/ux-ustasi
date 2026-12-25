'use client';

import * as React from 'react';

import {
  createInitialPlayerState,
  getStepDelayMs,
  getVisibleTraceEvents,
  isPlaybackFinished,
  tracePlayerReducer,
  type PlaybackSpeed,
  type TracePlayerState,
} from '@/player/engine';
import { consumeNdjsonStream } from '@/player/ndjson';
import type {
  CriticReport,
  OrchMode,
  PagePlan,
  PlanMode,
  TraceEvent,
} from '@/types/contracts';

export interface RunLiveGenerateParams {
  intent: string;
  mode: PlanMode;
  orch_mode: OrchMode;
  data?: Record<string, unknown>;
  page_context?: { lang?: string; cta_labels?: string[] };
}

export interface UseTracePlayerReturn {
  state: TracePlayerState;
  visibleEvents: TraceEvent[];
  finished: boolean;
  play: () => void;
  pause: () => void;
  stepForward: () => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  skipToEnd: () => void;
  replay: () => void;
  reset: () => void;
  loadRecording: (recording: {
    page: PagePlan;
    criticReport: CriticReport;
    trace: TraceEvent[];
  }) => void;
  runLiveStream: (params: RunLiveGenerateParams) => Promise<void>;
}

export function useTracePlayer(): UseTracePlayerReturn {
  const [state, dispatch] = React.useReducer(
    tracePlayerReducer,
    false,
    createInitialPlayerState,
  );
  const abortRef = React.useRef<AbortController | null>(null);

  // prefers-reduced-motion dinleyicisi
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    dispatch({ type: 'SET_REDUCED_MOTION', reducedMotion: mq.matches });

    const handler = (event: MediaQueryListEvent) => {
      dispatch({ type: 'SET_REDUCED_MOTION', reducedMotion: event.matches });
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Kuyruk ritmi zamanlayıcısı (reducedMotion aktifse zamanlayıcı çalışmaz)
  React.useEffect(() => {
    if (state.reducedMotion || state.status !== 'playing') {
      return;
    }
    if (state.cursor >= state.queue.length) {
      if (state.streamEnded) {
        dispatch({ type: 'TICK' });
      }
      return;
    }

    const nextEvent = state.queue[state.cursor];
    const delayMs = getStepDelayMs(nextEvent, state.speed);
    const timer = window.setTimeout(() => {
      dispatch({ type: 'TICK' });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    state.reducedMotion,
    state.status,
    state.cursor,
    state.queue,
    state.speed,
    state.streamEnded,
  ]);

  // Temizlik
  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadRecording = React.useCallback(
    (recording: {
      page: PagePlan;
      criticReport: CriticReport;
      trace: TraceEvent[];
    }) => {
      abortRef.current?.abort();
      dispatch({ type: 'RESET' });
      dispatch({
        type: 'LOAD_RESULT',
        page: recording.page,
        criticReport: recording.criticReport,
        trace: recording.trace,
        autoPlay: true,
      });
    },
    [],
  );

  const runLiveStream = React.useCallback(
    async (params: RunLiveGenerateParams) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatch({ type: 'START_STREAM' });

      try {
        const response = await fetch('/api/generate?stream=1', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          signal: controller.signal,
        });

        if (!response.ok) {
          let message = `İstek başarısız oldu (HTTP ${response.status}).`;
          try {
            const errJson = (await response.json()) as {
              error?: { message?: string };
            };
            if (errJson.error?.message) {
              message = errJson.error.message;
            }
          } catch {
            // Varsayılan mesaj korunur
          }
          dispatch({ type: 'STREAM_ERROR', message });
          return;
        }

        if (!response.body) {
          dispatch({
            type: 'STREAM_ERROR',
            message: 'Sunucudan akış gövdesi alınamadı.',
          });
          return;
        }

        await consumeNdjsonStream(response.body, {
          onTrace: (event) => dispatch({ type: 'ENQUEUE_EVENT', event }),
          onResult: (data) =>
            dispatch({
              type: 'LOAD_RESULT',
              page: data.page,
              criticReport: data.criticReport,
              trace: data.trace,
              autoPlay: true,
            }),
          onError: (message) => dispatch({ type: 'STREAM_ERROR', message }),
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return;
        }
        dispatch({
          type: 'STREAM_ERROR',
          message: 'Sunucuya bağlanırken bir ağ hatası oluştu.',
        });
      }
    },
    [],
  );

  return {
    state,
    visibleEvents: getVisibleTraceEvents(state),
    finished: isPlaybackFinished(state),
    play: React.useCallback(() => dispatch({ type: 'PLAY' }), []),
    pause: React.useCallback(() => dispatch({ type: 'PAUSE' }), []),
    stepForward: React.useCallback(() => dispatch({ type: 'STEP_FORWARD' }), []),
    setSpeed: React.useCallback(
      (speed: PlaybackSpeed) => dispatch({ type: 'SET_SPEED', speed }),
      [],
    ),
    skipToEnd: React.useCallback(() => dispatch({ type: 'SKIP_TO_END' }), []),
    replay: React.useCallback(() => dispatch({ type: 'REPLAY' }), []),
    reset: React.useCallback(() => {
      abortRef.current?.abort();
      dispatch({ type: 'RESET' });
    }, []),
    loadRecording,
    runLiveStream,
  };
}
