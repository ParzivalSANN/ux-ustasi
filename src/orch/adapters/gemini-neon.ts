import {
  createDefaultGeminiNeonAdapterConfig,
  DEFAULT_GEMINI_NEON_DISPLAY_NAME,
} from '@/orch/config';
import { BASE_COMPONENT_IDS } from '@/types/contracts';
import type {
  DecisionAdapter,
  DecisionAdapterRequest,
  DecisionAdapterResult,
  ModelAdapterConfig,
  RepairAdapter,
  RepairAdapterRequest,
  RepairAdapterResult,
  SectionDecision,
} from '@/types/contracts';

export class GeminiNeonConfigError extends Error {
  readonly code = 'MODEL_NOT_CONFIGURED' as const;

  constructor(message = 'Model/API yapılandırması eksik.') {
    super(message);
    this.name = 'GeminiNeonConfigError';
  }
}

export class GeminiNeonUpstreamError extends Error {
  readonly code = 'UPSTREAM_MODEL_ERROR' as const;
  readonly status?: number;

  constructor(
    message = 'Karar/onarım modeli şu anda yanıt veremedi.',
    status?: number,
  ) {
    super(message);
    this.name = 'GeminiNeonUpstreamError';
    this.status = status;
  }
}

export interface GeminiNeonTransportResponse {
  text: string;
}

export type GeminiNeonTransport = (params: {
  config: ModelAdapterConfig;
  systemPrompt: string;
  userPrompt: string;
}) => Promise<GeminiNeonTransportResponse>;

export function buildDecisionSystemPrompt(catalogSummaryText: string): string {
  return [
    `Sen UX Ustası karar adaptörüsün (varsayılan model: ${DEFAULT_GEMINI_NEON_DISPLAY_NAME}).`,
    'Yalnızca geçerli JSON döndür. Katalog dışı bileşen üretme.',
    `Eğer istek katalogdaki ${BASE_COMPONENT_IDS.length} bileşenle karşılanamıyorsa d: "NO_FIT" ve eksik yetenekleri listeleyen missing: string[] döndür.`,
    'Veri (data) slotları için asla uydurma veya varsayılan değer ekleme; yalnızca copy/config alanlarını üret.',
    'ProgressTrackCard için clamp_mode kullanma; görsel bar her zaman %100 kesilir, gerçek percent ve overflow ayrı tutulur.',
    '',
    catalogSummaryText,
  ].join('\n');
}

export function buildDecisionUserPrompt(request: DecisionAdapterRequest): string {
  return JSON.stringify(
    {
      task: 'section_decision',
      section_id: request.section_id,
      mode: request.mode,
      intent: request.intent,
      shortlist: request.shortlist,
      provided_data_keys: request.user_data
        ? Object.keys(request.user_data)
        : [],
      output_rule:
        'Dizi ([...]) DEĞİL, TEK BİR kök JSON nesnesi döndür; doğrudan d: "SELECT" veya d: "NO_FIT" içermelidir (select/no_fit anahtarı içine sarma). copy/config slot değerleri düz string/number/boolean olmalıdır.',
      example_select: {
        d: 'SELECT',
        component: 'BaseComponentId',
        reason: 'string',
        slots: { title: 'Düz string copy değeri' },
      },
      example_no_fit: {
        d: 'NO_FIT',
        missing: ['string'],
        reason: 'string',
      },
    },
    null,
    2,
  );
}

export function buildRepairSystemPrompt(
  catalogSummaryText: string,
  targetScope: RepairAdapterRequest['target_scope'] = 'copy_slot',
): string {
  if (targetScope === 'invalid_component') {
    return [
      `Sen UX Ustası bileşen düzeltme adaptörüsün (varsayılan model: ${DEFAULT_GEMINI_NEON_DISPLAY_NAME}).`,
      'Önceki karardaki component değeri katalog dışındaydı.',
      `Yalnızca katalogdaki ${BASE_COMPONENT_IDS.length} geçerli BaseComponentId değerinden birini seç veya uygun bileşen yoksa d: "NO_FIT" ve missing: string[] döndür.`,
      'Veri (data) slotlarına dokunma ve asla uydurma veri ekleme.',
      '',
      catalogSummaryText,
    ].join('\n');
  }

  return [
    `Sen UX Ustası hedefli copy onarım adaptörüsün (varsayılan model: ${DEFAULT_GEMINI_NEON_DISPLAY_NAME}).`,
    'Yalnızca ihlal eden tek copy slotunun metnini düzelt; başka hiçbir slota veya data slotuna dokunma.',
    'Kullanıcıya dönük metinde iç sistem terimleri kullanma, karakter sınırına uy ve boş string döndürme.',
    'Yalnızca geçerli JSON döndür: { "slot": "<slot_name>", "value": "<duzeltilmis_metin>" }.',
    '',
    catalogSummaryText,
  ].join('\n');
}

export function buildRepairUserPrompt(request: RepairAdapterRequest): string {
  return JSON.stringify(
    {
      task:
        request.target_scope === 'invalid_component'
          ? 'invalid_component_repair'
          : 'targeted_copy_slot_repair',
      attempt: request.attempt,
      section_id: request.section_id,
      intent: request.intent,
      target_scope: request.target_scope ?? 'copy_slot',
      target_slot: request.target_slot,
      previous_decision: request.previous_decision,
      violations: request.violations,
    },
    null,
    2,
  );
}

async function defaultGeminiNeonFetchTransport(params: {
  config: ModelAdapterConfig;
  systemPrompt: string;
  userPrompt: string;
}): Promise<GeminiNeonTransportResponse> {
  const apiKey = params.config.api_key?.trim();
  if (!apiKey || apiKey === 'your_gemini_neon_api_key_here') {
    throw new GeminiNeonConfigError(
      'GEMINI_NEON_API_KEY yapılandırılmamış. Lütfen ortam değişkenlerini kontrol edin.',
    );
  }

  if (!params.config.endpoint?.trim() || !params.config.model?.trim()) {
    throw new GeminiNeonConfigError(
      'GEMINI_NEON_MODEL veya GEMINI_NEON_ENDPOINT yapılandırması eksik.',
    );
  }

  const isThinkingModel = /gemini-(2\.5|3(\.\d+)?)-/i.test(params.config.model);
  const generationConfig: Record<string, unknown> = {
    temperature: params.config.temperature ?? 0.1,
    maxOutputTokens: Math.max(params.config.max_output_tokens ?? 2048, 4096),
    responseMimeType: 'application/json',
  };
  if (isThinkingModel) {
    // Düşünme tokenlarının JSON çıktısını kesmesini önlemek ve yanıt süresini kısaltmak için bütçe sınırı
    generationConfig.thinkingConfig = { thinkingBudget: 256 };
  }

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: params.systemPrompt }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: params.userPrompt }],
      },
    ],
    generationConfig,
  });

  // Geçici yoğunluk/kota/sunucu (500/502/503/504/429) dalgalanmalarında en fazla 2 kısa yeniden deneme yap
  const retryDelaysMs = [600, 1400];
  let response: Response | undefined;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    try {
      response = await fetch(params.config.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: requestBody,
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      if (attempt < retryDelaysMs.length) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelaysMs[attempt]),
        );
        continue;
      }
      throw new GeminiNeonUpstreamError(
        'Karar/onarım model servisine erişilemedi.',
      );
    }

    const isTransientStatus =
      response.status === 429 ||
      response.status === 500 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504;

    if (!response.ok && isTransientStatus && attempt < retryDelaysMs.length) {
      await new Promise((resolve) =>
        setTimeout(resolve, retryDelaysMs[attempt]),
      );
      continue;
    }

    break;
  }

  if (!response || !response.ok) {
    // Sağlayıcının ham hata gövdesini sızdırmadan güvenli hata fırlat
    throw new GeminiNeonUpstreamError(
      'Karar/onarım modeli isteği işleyemedi.',
      response?.status,
    );
  }

  let payload: {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    }>;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new GeminiNeonUpstreamError('Model yanıtı geçerli JSON değil.');
  }

  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  // Düşünme (thought: true) parçalarını atlayarak gerçek JSON çıktı metnini seç
  const nonThoughtTexts = parts
    .filter((p) => !p.thought && typeof p.text === 'string' && p.text.trim())
    .map((p) => p.text as string);
  const text =
    nonThoughtTexts.length > 0
      ? nonThoughtTexts.join('\n')
      : parts.find((p) => typeof p.text === 'string' && p.text.trim())?.text;

  if (!text) {
    throw new GeminiNeonUpstreamError(
      'Model yanıtında beklenen metin çıktısı bulunamadı.',
    );
  }

  return { text };
}

function normalizeModelSlots(
  rawSlots: unknown,
): Record<string, unknown> {
  if (!rawSlots || typeof rawSlots !== 'object' || Array.isArray(rawSlots)) {
    return {};
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawSlots as Record<string, unknown>)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const obj = val as Record<string, unknown>;
      // DataValue nesnelerine (provenance içeren) kesinlikle dokunma
      if ('provenance' in obj) {
        result[key] = val;
        continue;
      }
      if (obj.kind === 'copy' && typeof obj.value === 'string') {
        result[key] = obj.value;
        continue;
      }
      if (typeof obj.copy === 'string' && Object.keys(obj).length === 1) {
        result[key] = obj.copy;
        continue;
      }
    }
    result[key] = val;
  }
  return result;
}

function extractJsonString(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  return trimmed;
}

function parseDecisionJson(
  rawText: string,
  sectionId: string,
  intent: string,
): SectionDecision {
  let rawUnknown: unknown;
  try {
    rawUnknown = JSON.parse(extractJsonString(rawText));
  } catch {
    throw new GeminiNeonUpstreamError('Model kararı JSON olarak ayrıştırılamadı.');
  }

  // Bazı Gemini modelleri tek kararı [ { ... } ] dizisi veya { sections: [...] } / { select: {...} } içine sarabilir; güvenle aç
  let candidate: Record<string, unknown> | undefined;
  if (Array.isArray(rawUnknown)) {
    const first = rawUnknown.find(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item),
    );
    candidate = first;
  } else if (rawUnknown && typeof rawUnknown === 'object') {
    const rec = rawUnknown as Record<string, unknown>;
    if ('d' in rec) {
      candidate = rec;
    } else if (
      Array.isArray(rec.sections) &&
      rec.sections[0] &&
      typeof rec.sections[0] === 'object'
    ) {
      candidate = rec.sections[0] as Record<string, unknown>;
    } else if (rec.select && typeof rec.select === 'object') {
      candidate = rec.select as Record<string, unknown>;
    } else if (rec.no_fit && typeof rec.no_fit === 'object') {
      candidate = rec.no_fit as Record<string, unknown>;
    } else if (rec.decision && typeof rec.decision === 'object') {
      candidate = rec.decision as Record<string, unknown>;
    } else if (rec.result && typeof rec.result === 'object') {
      candidate = rec.result as Record<string, unknown>;
    } else {
      candidate = rec;
    }
  }

  if (!candidate) {
    throw new GeminiNeonUpstreamError(
      'Model çıktısı geçerli SectionDecision şemasına uymuyor.',
    );
  }

  const parsed = candidate as Partial<SectionDecision>;

  if (parsed.d === 'NO_FIT') {
    return {
      section_id: parsed.section_id ?? sectionId,
      intent: parsed.intent ?? intent,
      d: 'NO_FIT',
      missing: Array.isArray(parsed.missing) ? parsed.missing : [],
      reason: parsed.reason ?? 'Katalogda uygun bileşen bulunamadı.',
      suggested_note: parsed.suggested_note,
    };
  }

  if (parsed.d === 'SELECT' && parsed.component) {
    return {
      section_id: parsed.section_id ?? sectionId,
      intent: parsed.intent ?? intent,
      d: 'SELECT',
      component: parsed.component,
      reason: parsed.reason ?? 'Katalog eşleşmesi seçildi.',
      slots: normalizeModelSlots(parsed.slots) as SectionDecision & {
        d: 'SELECT';
      } extends { slots: infer S }
        ? S
        : never,
      derived: parsed.derived,
      confidence: parsed.confidence,
    };
  }

  throw new GeminiNeonUpstreamError(
    'Model çıktısı geçerli SectionDecision şemasına uymuyor.',
  );
}

function parseCopyRepairJson(
  rawText: string,
  request: RepairAdapterRequest,
): { decision: SectionDecision; repairedCopyValue?: string } {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(extractJsonString(rawText)) as Record<string, unknown>;
  } catch {
    throw new GeminiNeonUpstreamError(
      'Onarım modeli çıktısı JSON olarak ayrıştırılamadı.',
    );
  }

  // Hedefli copy slot yanıtı: { slot, value }
  if (
    request.target_scope === 'copy_slot' &&
    request.target_slot &&
    typeof parsed.value === 'string' &&
    request.previous_decision.d === 'SELECT'
  ) {
    const nextDecision: SectionDecision = {
      ...request.previous_decision,
      slots: {
        ...request.previous_decision.slots,
        [request.target_slot]: parsed.value,
      },
    };
    return {
      decision: nextDecision,
      repairedCopyValue: parsed.value,
    };
  }

  const decision = parseDecisionJson(rawText, request.section_id, request.intent);
  const repairedCopyValue =
    request.target_slot &&
    decision.d === 'SELECT' &&
    typeof decision.slots[request.target_slot] === 'string'
      ? (decision.slots[request.target_slot] as string)
      : undefined;

  return { decision, repairedCopyValue };
}

export class GeminiNeonDecisionAdapter implements DecisionAdapter {
  readonly name = 'gemini-neon-decision';
  readonly model: string;
  private readonly config: ModelAdapterConfig;
  private readonly transport: GeminiNeonTransport;

  constructor(
    config: Partial<ModelAdapterConfig> = {},
    transport: GeminiNeonTransport = defaultGeminiNeonFetchTransport,
  ) {
    this.config = createDefaultGeminiNeonAdapterConfig(config);
    this.model = this.config.model;
    this.transport = transport;
  }

  async decide(
    request: DecisionAdapterRequest,
  ): Promise<DecisionAdapterResult> {
    const systemPrompt = buildDecisionSystemPrompt(
      request.catalog_summary_text,
    );
    const userPrompt = buildDecisionUserPrompt(request);
    const { text } = await this.transport({
      config: this.config,
      systemPrompt,
      userPrompt,
    });

    const decision = parseDecisionJson(text, request.section_id, request.intent);
    return {
      decision,
      model: this.model,
      raw_output: text,
    };
  }
}

export class GeminiNeonRepairAdapter implements RepairAdapter {
  readonly name = 'gemini-neon-repair';
  readonly model: string;
  private readonly config: ModelAdapterConfig;
  private readonly transport: GeminiNeonTransport;

  constructor(
    config: Partial<ModelAdapterConfig> = {},
    transport: GeminiNeonTransport = defaultGeminiNeonFetchTransport,
  ) {
    this.config = createDefaultGeminiNeonAdapterConfig(config);
    this.model = this.config.model;
    this.transport = transport;
  }

  async repair(request: RepairAdapterRequest): Promise<RepairAdapterResult> {
    const systemPrompt = buildRepairSystemPrompt(
      request.catalog_summary_text,
      request.target_scope,
    );
    const userPrompt = buildRepairUserPrompt(request);
    const { text } = await this.transport({
      config: this.config,
      systemPrompt,
      userPrompt,
    });

    const { decision, repairedCopyValue } = parseCopyRepairJson(text, request);
    return {
      decision,
      model: this.model,
      repaired: true,
      repaired_copy_value: repairedCopyValue,
      raw_output: text,
    };
  }
}

export function createDefaultDecisionAdapter(
  config?: Partial<ModelAdapterConfig>,
  transport?: GeminiNeonTransport,
): DecisionAdapter {
  return new GeminiNeonDecisionAdapter(config, transport);
}

export function createDefaultRepairAdapter(
  config?: Partial<ModelAdapterConfig>,
  transport?: GeminiNeonTransport,
): RepairAdapter {
  return new GeminiNeonRepairAdapter(config, transport);
}
