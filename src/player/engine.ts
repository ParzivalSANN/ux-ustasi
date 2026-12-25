import type {
  CriticReport,
  PagePlan,
  TraceEvent,
  TraceEventType,
} from '@/types/contracts';

export type PlayerStatus = 'idle' | 'playing' | 'paused' | 'completed';

export type PlaybackSpeed = 1 | 2;

export interface TracePlayerState {
  queue: TraceEvent[];
  cursor: number;
  status: PlayerStatus;
  speed: PlaybackSpeed;
  reducedMotion: boolean;
  streamActive: boolean;
  streamEnded: boolean;
  page: PagePlan | null;
  criticReport: CriticReport | null;
  error: string | null;
}

export type TracePlayerAction =
  | { type: 'START_STREAM'; reducedMotion?: boolean }
  | { type: 'ENQUEUE_EVENT'; event: TraceEvent }
  | {
      type: 'LOAD_RESULT';
      page: PagePlan;
      criticReport: CriticReport;
      trace: TraceEvent[];
      autoPlay?: boolean;
    }
  | { type: 'STREAM_ERROR'; message: string }
  | { type: 'TICK' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STEP_FORWARD' }
  | { type: 'SET_SPEED'; speed: PlaybackSpeed }
  | { type: 'SKIP_TO_END' }
  | { type: 'REPLAY' }
  | { type: 'SET_REDUCED_MOTION'; reducedMotion: boolean }
  | { type: 'RESET' };

const BASE_DELAY_MS: Record<TraceEventType, number> = {
  shortlist: 380,
  select: 440,
  fill: 360,
  check: 340,
  violation: 520,
  repair: 480,
  fallback: 480,
  no_fit: 480,
};

export function getStepDelayMs(
  event: TraceEvent | undefined,
  speed: PlaybackSpeed,
): number {
  const base = event ? (BASE_DELAY_MS[event.type] ?? 380) : 380;
  return Math.max(120, Math.round(base / speed));
}

export function createInitialPlayerState(
  reducedMotion = false,
): TracePlayerState {
  return {
    queue: [],
    cursor: 0,
    status: 'idle',
    speed: 1,
    reducedMotion,
    streamActive: false,
    streamEnded: false,
    page: null,
    criticReport: null,
    error: null,
  };
}

function mergeTraceQueue(
  existing: TraceEvent[],
  incoming: TraceEvent[],
): TraceEvent[] {
  if (existing.length === 0) {
    return [...incoming];
  }
  const seen = new Set(existing.map((e) => e.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      merged.push(item);
      seen.add(item.id);
    }
  }
  return merged;
}

export function tracePlayerReducer(
  state: TracePlayerState,
  action: TracePlayerAction,
): TracePlayerState {
  switch (action.type) {
    case 'RESET':
      return createInitialPlayerState(state.reducedMotion);

    case 'START_STREAM': {
      const reducedMotion = action.reducedMotion ?? state.reducedMotion;
      return {
        ...createInitialPlayerState(reducedMotion),
        speed: state.speed,
        status: reducedMotion ? 'completed' : 'playing',
        streamActive: true,
        streamEnded: false,
      };
    }

    case 'ENQUEUE_EVENT': {
      const alreadyExists = state.queue.some((e) => e.id === action.event.id);
      const nextQueue = alreadyExists
        ? state.queue
        : [...state.queue, action.event];

      if (state.reducedMotion) {
        return {
          ...state,
          queue: nextQueue,
          cursor: nextQueue.length,
          status: state.streamEnded ? 'completed' : 'playing',
        };
      }

      return {
        ...state,
        queue: nextQueue,
        status: state.status === 'idle' ? 'playing' : state.status,
      };
    }

    case 'LOAD_RESULT': {
      const mergedQueue = mergeTraceQueue(state.queue, action.trace);

      if (state.reducedMotion) {
        return {
          ...state,
          queue: mergedQueue,
          cursor: mergedQueue.length,
          status: 'completed',
          streamActive: false,
          streamEnded: true,
          page: action.page,
          criticReport: action.criticReport,
          error: null,
        };
      }

      const shouldAutoPlay = action.autoPlay ?? true;
      const alreadyAtEnd = state.cursor >= mergedQueue.length;
      const nextStatus: PlayerStatus = alreadyAtEnd
        ? 'completed'
        : state.status === 'paused'
          ? 'paused'
          : shouldAutoPlay
            ? 'playing'
            : 'paused';

      return {
        ...state,
        queue: mergedQueue,
        status: nextStatus,
        streamActive: false,
        streamEnded: true,
        page: action.page,
        criticReport: action.criticReport,
        error: null,
      };
    }

    case 'STREAM_ERROR':
      return {
        ...state,
        streamActive: false,
        streamEnded: true,
        status: state.queue.length > 0 ? 'paused' : 'idle',
        error: action.message,
      };

    case 'TICK': {
      if (state.status !== 'playing') {
        return state;
      }
      if (state.cursor < state.queue.length) {
        const nextCursor = state.cursor + 1;
        const done = nextCursor >= state.queue.length && state.streamEnded;
        return {
          ...state,
          cursor: nextCursor,
          status: done ? 'completed' : 'playing',
        };
      }
      if (state.streamEnded) {
        return {
          ...state,
          status: 'completed',
        };
      }
      return state;
    }

    case 'PLAY': {
      if (state.queue.length === 0 && !state.streamActive) {
        return state;
      }
      if (state.reducedMotion) {
        return {
          ...state,
          cursor: state.queue.length,
          status: 'completed',
        };
      }
      const restartFromZero =
        state.cursor >= state.queue.length && state.streamEnded;
      return {
        ...state,
        cursor: restartFromZero ? 0 : state.cursor,
        status: 'playing',
      };
    }

    case 'PAUSE': {
      if (state.status !== 'playing') {
        return state;
      }
      return {
        ...state,
        status: 'paused',
      };
    }

    case 'STEP_FORWARD': {
      if (state.cursor >= state.queue.length) {
        return {
          ...state,
          status: state.streamEnded ? 'completed' : 'paused',
        };
      }
      const nextCursor = state.cursor + 1;
      const done = nextCursor >= state.queue.length && state.streamEnded;
      return {
        ...state,
        cursor: nextCursor,
        status: done ? 'completed' : 'paused',
      };
    }

    case 'SET_SPEED':
      return {
        ...state,
        speed: action.speed,
      };

    case 'SKIP_TO_END':
      return {
        ...state,
        cursor: state.queue.length,
        status: state.streamEnded ? 'completed' : 'paused',
      };

    case 'REPLAY': {
      if (state.queue.length === 0) {
        return state;
      }
      if (state.reducedMotion) {
        return {
          ...state,
          cursor: state.queue.length,
          status: 'completed',
        };
      }
      return {
        ...state,
        cursor: 0,
        status: 'playing',
      };
    }

    case 'SET_REDUCED_MOTION': {
      if (action.reducedMotion) {
        return {
          ...state,
          reducedMotion: true,
          cursor: state.queue.length,
          status: state.queue.length > 0 && state.streamEnded ? 'completed' : state.status,
        };
      }
      return {
        ...state,
        reducedMotion: false,
      };
    }
  }
}

export function getVisibleTraceEvents(state: TracePlayerState): TraceEvent[] {
  if (state.reducedMotion) {
    return state.queue;
  }
  return state.queue.slice(0, state.cursor);
}

export function isPlaybackFinished(state: TracePlayerState): boolean {
  if (state.reducedMotion) {
    return state.page !== null;
  }
  return (
    state.page !== null &&
    state.streamEnded &&
    state.cursor >= state.queue.length
  );
}
