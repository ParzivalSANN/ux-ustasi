import {
  GeminiNeonConfigError,
  GeminiNeonUpstreamError,
} from '@/orch/adapters/gemini-neon';
import { createDefaultOrchConfig } from '@/orch/config';
import {
  generatePagePlan,
  type GeneratePageDeps,
  type GeneratePageInput,
  type SectionPlanInput,
} from '@/orch/pipeline';
import type {
  DataProvenance,
  OrchMode,
  PlanMode,
  TraceEvent,
} from '@/types/contracts';

export const MAX_REQUEST_BODY_BYTES = 64 * 1024; // 64 KB
export const MAX_INTENT_LENGTH = 2000;
export const MAX_SECTIONS = 12;

const VALID_MODES: readonly PlanMode[] = ['single', 'page'];
const VALID_ORCH_MODES: readonly OrchMode[] = ['strict', 'balanced', 'audit'];
const VALID_PROVENANCES: readonly DataProvenance[] = [
  'user',
  'sample',
  'source',
];

export interface SanitizedApiError {
  code:
    | 'PAYLOAD_TOO_LARGE'
    | 'INVALID_JSON'
    | 'INVALID_REQUEST'
    | 'MODEL_NOT_CONFIGURED'
    | 'UPSTREAM_MODEL_ERROR'
    | 'INTERNAL_ERROR';
  message: string;
}

function jsonError(status: number, error: SanitizedApiError): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeError(err: unknown): {
  status: number;
  error: SanitizedApiError;
} {
  if (err instanceof GeminiNeonConfigError) {
    return {
      status: 503,
      error: {
        code: 'MODEL_NOT_CONFIGURED',
        message: 'Gemini Neon model/API yapılandırması eksik veya geçersiz.',
      },
    };
  }

  if (err instanceof GeminiNeonUpstreamError) {
    return {
      status: 502,
      error: {
        code: 'UPSTREAM_MODEL_ERROR',
        message: 'Karar/onarım modeli şu anda yanıt veremedi.',
      },
    };
  }

  return {
    status: 500,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'İstek işlenirken beklenmeyen bir hata oluştu.',
    },
  };
}

function validateGeneratePayload(
  body: unknown,
):
  | { ok: true; input: GeneratePageInput }
  | { ok: false; status: number; error: SanitizedApiError } {
  if (!isPlainObject(body)) {
    return {
      ok: false,
      status: 400,
      error: {
        code: 'INVALID_REQUEST',
        message: 'İstek gövdesi geçerli bir JSON nesnesi olmalıdır.',
      },
    };
  }

  if (typeof body.intent !== 'string' || body.intent.trim().length === 0) {
    return {
      ok: false,
      status: 400,
      error: {
        code: 'INVALID_REQUEST',
        message: '"intent" alanı boş olmayan bir metin olmalıdır.',
      },
    };
  }

  if (body.intent.length > MAX_INTENT_LENGTH) {
    return {
      ok: false,
      status: 413,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: `"intent" alanı en fazla ${MAX_INTENT_LENGTH} karakter olabilir.`,
      },
    };
  }

  let mode: PlanMode = 'single';
  if (body.mode !== undefined) {
    if (
      typeof body.mode !== 'string' ||
      !(VALID_MODES as readonly string[]).includes(body.mode)
    ) {
      return {
        ok: false,
        status: 400,
        error: {
          code: 'INVALID_REQUEST',
          message: '"mode" alanı yalnızca "single" veya "page" olabilir.',
        },
      };
    }
    mode = body.mode as PlanMode;
  }

  let orch_mode: OrchMode | undefined;
  if (body.orch_mode !== undefined) {
    if (
      typeof body.orch_mode !== 'string' ||
      !(VALID_ORCH_MODES as readonly string[]).includes(body.orch_mode)
    ) {
      return {
        ok: false,
        status: 400,
        error: {
          code: 'INVALID_REQUEST',
          message:
            '"orch_mode" alanı yalnızca "strict", "balanced" veya "audit" olabilir.',
        },
      };
    }
    orch_mode = body.orch_mode as OrchMode;
  }

  let data: Record<string, unknown> | undefined;
  if (body.data !== undefined) {
    if (!isPlainObject(body.data)) {
      return {
        ok: false,
        status: 400,
        error: {
          code: 'INVALID_REQUEST',
          message: '"data" alanı bir anahtar-değer nesnesi olmalıdır.',
        },
      };
    }
    data = body.data;
  }

  let sections: SectionPlanInput[] | undefined;
  if (body.sections !== undefined) {
    if (!Array.isArray(body.sections)) {
      return {
        ok: false,
        status: 400,
        error: {
          code: 'INVALID_REQUEST',
          message: '"sections" alanı bir dizi olmalıdır.',
        },
      };
    }

    if (body.sections.length > MAX_SECTIONS) {
      return {
        ok: false,
        status: 413,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: `"sections" dizisi en fazla ${MAX_SECTIONS} bölüm içerebilir.`,
        },
      };
    }

    sections = [];
    for (let i = 0; i < body.sections.length; i += 1) {
      const rawSec = body.sections[i];
      if (
        !isPlainObject(rawSec) ||
        typeof rawSec.intent !== 'string' ||
        rawSec.intent.trim().length === 0
      ) {
        return {
          ok: false,
          status: 400,
          error: {
            code: 'INVALID_REQUEST',
            message: `sections[${i}].intent boş olmayan bir metin olmalıdır.`,
          },
        };
      }
      if (rawSec.intent.length > MAX_INTENT_LENGTH) {
        return {
          ok: false,
          status: 413,
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `sections[${i}].intent en fazla ${MAX_INTENT_LENGTH} karakter olabilir.`,
          },
        };
      }
      if (rawSec.data !== undefined && !isPlainObject(rawSec.data)) {
        return {
          ok: false,
          status: 400,
          error: {
            code: 'INVALID_REQUEST',
            message: `sections[${i}].data bir nesne olmalıdır.`,
          },
        };
      }
      sections.push({
        section_id:
          typeof rawSec.section_id === 'string' ? rawSec.section_id : undefined,
        intent: rawSec.intent.trim(),
        data: rawSec.data as Record<string, unknown> | undefined,
      });
    }
  }

  let allowed_provenances: DataProvenance[] | undefined;
  if (body.allowed_provenances !== undefined) {
    if (
      !Array.isArray(body.allowed_provenances) ||
      body.allowed_provenances.length === 0 ||
      !body.allowed_provenances.every(
        (p) =>
          typeof p === 'string' &&
          (VALID_PROVENANCES as readonly string[]).includes(p),
      )
    ) {
      return {
        ok: false,
        status: 400,
        error: {
          code: 'INVALID_REQUEST',
          message:
            '"allowed_provenances" alanı "user", "sample", "source" değerlerinden oluşan boş olmayan bir dizi olmalıdır.',
        },
      };
    }
    allowed_provenances = body.allowed_provenances as DataProvenance[];
  }

  // İsteğe bağlı sayfa bağlamı: geçersiz alanlar sessizce düşürülür (yalnızca critic ipucu)
  let page_context: { lang?: string; cta_labels?: string[] } | undefined;
  if (isPlainObject(body.page_context)) {
    const pc = body.page_context;
    page_context = {
      lang:
        typeof pc.lang === 'string' && /^[a-zA-Z-]{2,10}$/.test(pc.lang)
          ? pc.lang.toLowerCase()
          : undefined,
      cta_labels: Array.isArray(pc.cta_labels)
        ? pc.cta_labels
            .filter((l): l is string => typeof l === 'string' && l.length <= 80)
            .slice(0, 60)
        : undefined,
    };
  }

  return {
    ok: true,
    input: {
      intent: body.intent.trim(),
      mode,
      orch_mode,
      sections,
      data,
      allowed_provenances,
      page_context,
    },
  };
}

function ensureDefaultAdapterConfigured(deps: GeneratePageDeps): void {
  if (deps.decision_adapter && deps.repair_adapter) {
    return;
  }
  const config = createDefaultOrchConfig(deps.config);
  const apiKey = config.adapter.api_key?.trim();
  if (
    !apiKey ||
    apiKey === 'your_gemini_neon_api_key_here' ||
    !config.adapter.model?.trim() ||
    !config.adapter.endpoint?.trim()
  ) {
    throw new GeminiNeonConfigError();
  }
}

export async function handleGenerateRequest(
  request: Request,
  deps: GeneratePageDeps = {},
): Promise<Response> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BODY_BYTES) {
      return jsonError(413, {
        code: 'PAYLOAD_TOO_LARGE',
        message: `İstek boyutu ${MAX_REQUEST_BODY_BYTES} bayt sınırını aşıyor.`,
      });
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonError(400, {
      code: 'INVALID_REQUEST',
      message: 'İstek gövdesi okunamadı.',
    });
  }

  const actualBytes = new TextEncoder().encode(rawBody).byteLength;
  if (actualBytes > MAX_REQUEST_BODY_BYTES) {
    return jsonError(413, {
      code: 'PAYLOAD_TOO_LARGE',
      message: `İstek boyutu ${MAX_REQUEST_BODY_BYTES} bayt sınırını aşıyor.`,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return jsonError(400, {
      code: 'INVALID_JSON',
      message: 'İstek gövdesi geçerli JSON formatında değil.',
    });
  }

  const validation = validateGeneratePayload(parsedBody);
  if (!validation.ok) {
    return jsonError(validation.status, validation.error);
  }

  try {
    ensureDefaultAdapterConfigured(deps);
  } catch (err) {
    const sanitized = sanitizeError(err);
    return jsonError(sanitized.status, sanitized.error);
  }

  const url = new URL(request.url, 'http://localhost');
  const shouldStream = url.searchParams.get('stream') === '1';

  if (shouldStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const enqueueLine = (obj: unknown): void => {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        };

        try {
          const result = await generatePagePlan(
            {
              ...validation.input,
              on_trace: (event: TraceEvent) => {
                enqueueLine({ event: 'trace', data: event });
              },
            },
            deps,
          );

          enqueueLine({
            event: 'result',
            data: {
              page: result.page,
              criticReport: result.criticReport,
              trace: result.trace,
            },
          });
        } catch (err) {
          const sanitized = sanitizeError(err);
          enqueueLine({
            event: 'error',
            status: sanitized.status,
            error: sanitized.error,
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  }

  try {
    const result = await generatePagePlan(validation.input, deps);
    return new Response(
      JSON.stringify({
        page: result.page,
        criticReport: result.criticReport,
        trace: result.trace,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      },
    );
  } catch (err) {
    const sanitized = sanitizeError(err);
    return jsonError(sanitized.status, sanitized.error);
  }
}
