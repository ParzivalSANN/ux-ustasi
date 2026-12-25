import type { CriticReport, PagePlan, TraceEvent } from '@/types/contracts';

export type NdjsonChunkEvent =
  | { event: 'trace'; data: TraceEvent }
  | {
      event: 'result';
      data: {
        page: PagePlan;
        criticReport: CriticReport;
        trace: TraceEvent[];
      };
    }
  | {
      event: 'error';
      status?: number;
      error: { code: string; message: string };
    };

export function parseNdjsonLine(line: string): NdjsonChunkEvent | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const parsed = JSON.parse(trimmed) as NdjsonChunkEvent;
  if (
    parsed &&
    typeof parsed === 'object' &&
    (parsed.event === 'trace' ||
      parsed.event === 'result' ||
      parsed.event === 'error')
  ) {
    return parsed;
  }
  return null;
}

export async function consumeNdjsonStream(
  stream: ReadableStream<Uint8Array>,
  handlers: {
    onTrace: (event: TraceEvent) => void;
    onResult: (data: {
      page: PagePlan;
      criticReport: CriticReport;
      trace: TraceEvent[];
    }) => void;
    onError: (message: string) => void;
  },
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx);
        buffer = buffer.slice(newlineIdx + 1);
        const parsed = parseNdjsonLine(line);
        if (parsed) {
          if (parsed.event === 'trace') handlers.onTrace(parsed.data);
          else if (parsed.event === 'result') handlers.onResult(parsed.data);
          else if (parsed.event === 'error') {
            handlers.onError(
              parsed.error?.message || 'Akış sırasında bir hata oluştu.',
            );
          }
        }
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const tail = buffer.trim();
    if (tail) {
      const parsed = parseNdjsonLine(tail);
      if (parsed) {
        if (parsed.event === 'trace') handlers.onTrace(parsed.data);
        else if (parsed.event === 'result') handlers.onResult(parsed.data);
        else if (parsed.event === 'error') {
          handlers.onError(
            parsed.error?.message || 'Akış sırasında bir hata oluştu.',
          );
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export interface ContextJsonValidation {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

/**
 * Bağlam JSON girişini istemci tarafında doğrular; bozuk JSON varsa istek göndermeden
 * satır içi uyarı üretir.
 */
export function validateContextJson(raw: string): ContextJsonValidation {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, data: undefined };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : 'Sözdizimi hatası tespit edildi.';
    return {
      ok: false,
      error: `Geçersiz JSON sözdizimi: ${detail}`,
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      error:
        'Bağlam JSON girişi bir anahtar-değer nesnesi olmalıdır (ör. { "current": { "value": 156, "provenance": "user" } }).',
    };
  }

  return {
    ok: true,
    data: parsed as Record<string, unknown>,
  };
}
