import type {
  DataProvenance,
  ModelAdapterConfig,
  OrchConfig,
  OrchMode,
} from '@/types/contracts';

export const DEFAULT_GEMINI_NEON_PROVIDER = 'gemini-neon' as const;
export const DEFAULT_GEMINI_NEON_MODEL = 'gemini-neon' as const;
export const DEFAULT_GEMINI_NEON_DISPLAY_NAME = 'Gemini Neon' as const;
export const DEFAULT_GEMINI_NEON_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-neon:generateContent' as const;
export const DEFAULT_ORCH_MODE: OrchMode = 'strict';
export const DEFAULT_MAX_REPAIR_ATTEMPTS = 2;
export const DEFAULT_MAX_INVALID_COMPONENT_RETRIES = 1;
export const DEFAULT_ALLOWED_PROVENANCES: readonly DataProvenance[] = [
  'user',
  'sample',
  'source',
];

const VALID_ORCH_MODES: readonly OrchMode[] = ['strict', 'balanced', 'audit'];

export function resolveOrchMode(raw?: string): OrchMode {
  if (raw && (VALID_ORCH_MODES as readonly string[]).includes(raw)) {
    return raw as OrchMode;
  }
  return DEFAULT_ORCH_MODE;
}

export function createDefaultGeminiNeonAdapterConfig(
  overrides: Partial<ModelAdapterConfig> = {},
): ModelAdapterConfig {
  const model =
    overrides.model ??
    process.env.GEMINI_NEON_MODEL ??
    DEFAULT_GEMINI_NEON_MODEL;

  const endpoint =
    overrides.endpoint ??
    process.env.GEMINI_NEON_ENDPOINT ??
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  return {
    provider: overrides.provider ?? DEFAULT_GEMINI_NEON_PROVIDER,
    model,
    endpoint,
    api_key: overrides.api_key ?? process.env.GEMINI_NEON_API_KEY,
    temperature: overrides.temperature ?? 0.1,
    max_output_tokens: overrides.max_output_tokens ?? 2048,
  };
}

export function createDefaultOrchConfig(
  overrides: Partial<OrchConfig> = {},
): OrchConfig {
  return {
    mode: overrides.mode ?? resolveOrchMode(process.env.ORCH_MODE),
    default_model:
      overrides.default_model ??
      overrides.adapter?.model ??
      process.env.GEMINI_NEON_MODEL ??
      DEFAULT_GEMINI_NEON_MODEL,
    max_repair_attempts:
      overrides.max_repair_attempts ?? DEFAULT_MAX_REPAIR_ATTEMPTS,
    max_invalid_component_retries:
      overrides.max_invalid_component_retries ??
      DEFAULT_MAX_INVALID_COMPONENT_RETRIES,
    allowed_provenances:
      overrides.allowed_provenances ?? DEFAULT_ALLOWED_PROVENANCES,
    adapter: createDefaultGeminiNeonAdapterConfig(overrides.adapter),
  };
}
