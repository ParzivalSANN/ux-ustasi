/**
 * UX Ustası — Core Contract, Data Provenance, Critic, Decision & Orchestration Types
 *
 * Kurallar:
 * 1. Veri (data) slotlarında asla varsayılan/uydurma değer bulunmaz; her veri alanı
 *    provenance ('user' | 'sample' | 'source') taşır ve provenance === 'source'
 *    ise citation: { url, accessed } zorunludur.
 * 2. Taşma (current > target) kuralında clamp_mode yoktur: bar_percent her zaman
 *    %100'de kesilir; gerçek percent ve overflow bilgisi ProgressDerived içinde korunur.
 * 3. Katalog genişletilebilir Base Component sözleşmeleri içerir (16 temel bileşen);
 *    CatalogGapNotice bir UI bileşeni değildir, SectionDecision içinde d: 'NO_FIT'
 *    ve missing alanı olarak temsil edilir.
 */

export const BASE_COMPONENT_IDS = [
  'HeroSection',
  'NavigationHeaderBar',
  'FeatureGrid',
  'ProgressTrackCard',
  'MetricTileGrid',
  'SegmentedViewContainer',
  'StepGuideSection',
  'ComparisonMatrix',
  'PricingTierGrid',
  'LogoTrustStrip',
  'StatusAlertBanner',
  'FaqAccordion',
  'TestimonialQuoteCard',
  'PrimaryActionBlock',
  'DataTableSummary',
  'FooterInfoBar',
] as const;

export type BaseComponentId = (typeof BASE_COMPONENT_IDS)[number];

export type ComponentCategory =
  | 'hero'
  | 'content'
  | 'progress'
  | 'metrics'
  | 'navigation'
  | 'guidance'
  | 'comparison'
  | 'pricing'
  | 'feedback'
  | 'support'
  | 'social_proof'
  | 'conversion'
  | 'data'
  | 'footer';

export type DataProvenance = 'user' | 'sample' | 'source';

export interface SourceCitation {
  url: string;
  accessed: string;
}

export interface UserOrSampleDataValue<T> {
  value: T;
  provenance: 'user' | 'sample';
  citation?: undefined;
}

export interface SourceDataValue<T> {
  value: T;
  provenance: 'source';
  citation: SourceCitation;
}

export type DataValue<T = unknown> =
  | UserOrSampleDataValue<T>
  | SourceDataValue<T>;

/**
 * ProgressTrackCard için türetilen ilerleme metrikleri.
 * clamp_mode seçeneği yoktur: bar_percent her zaman [0, 100] aralığında kesilir.
 */
export interface ProgressDerived {
  /** Gerçek oran (%), current > target durumunda 100'ü aşabilir. */
  percent: number;
  /** Görsel progress bar yüzdesi, her zaman [0, 100] aralığında kesilir. */
  bar_percent: number;
  /** current > target durumunda true. */
  overflow: boolean;
  /** Taşan mutlak miktar: max(0, current - target). */
  overflow_amount: number;
  /** %100 üzerindeki taşma yüzdesi: max(0, percent - 100). */
  overflow_percent: number;
}

export type SlotKind = 'copy' | 'data' | 'config';

export type DataSlotShape =
  | 'number'
  | 'string'
  | 'boolean'
  | 'metric_list'
  | 'table_columns'
  | 'table_rows'
  | 'feature_items'
  | 'step_items'
  | 'faq_items'
  | 'segment_views'
  | 'link_list'
  | 'quote_meta'
  | 'pricing_tiers'
  | 'comparison_rows'
  | 'trust_logos';

interface BaseSlotSpec {
  name: string;
  required: boolean;
  description: string;
}

export interface CopySlotSpec extends BaseSlotSpec {
  kind: 'copy';
  default: string;
  max_length?: number;
  max_chars?: number;
}

/**
 * Veri (data) slotlarında asla varsayılan veya uydurma değer eklenemez.
 * Tüm çalışma zamanı değerleri DataValue<T> sarmalayıcısı ile provenance taşımalıdır.
 */
export interface DataSlotSpec extends BaseSlotSpec {
  kind: 'data';
  value_shape: DataSlotShape;
  requires_provenance: true;
  unit_hint?: string;
  min_items?: number;
  max_items?: number;
  default?: never;
}

export interface ConfigSlotSpec extends BaseSlotSpec {
  kind: 'config';
  allowed_values?: readonly (string | number | boolean)[];
  default?: string | number | boolean;
}

export type SlotSpec = CopySlotSpec | DataSlotSpec | ConfigSlotSpec;

export interface AccessibilitySpec {
  landmark_or_role: string;
  heading_hierarchy: string;
  keyboard_support: readonly string[];
  aria_requirements: readonly string[];
  screen_reader_notes: string;
  motion_and_contrast: string;
}

export interface ComponentContract {
  id: BaseComponentId;
  name: string;
  category: ComponentCategory;
  summary: string;
  supported_intents: readonly string[];
  not_suitable_for: readonly string[];
  slots: readonly SlotSpec[];
  accessibility: AccessibilitySpec;
  derived_fields?: readonly (keyof ProgressDerived)[];
}

export type SlotValueMap = Record<
  string,
  string | number | boolean | DataValue<unknown>
>;

export interface SectionSelectDecision {
  section_id: string;
  intent: string;
  d: 'SELECT';
  component: BaseComponentId;
  reason: string;
  slots: SlotValueMap;
  derived?: ProgressDerived;
  confidence?: number;
  missing?: undefined;
}

/**
 * CatalogGapNotice bir UI bileşeni değildir; karar şemasında d: 'NO_FIT' ve
 * missing alanı ile temsil edilir.
 */
export interface SectionNoFitDecision {
  section_id: string;
  intent: string;
  d: 'NO_FIT';
  component?: undefined;
  missing: string[];
  reason: string;
  suggested_note?: string;
}

export type SectionDecision = SectionSelectDecision | SectionNoFitDecision;

export type PlanMode = 'single' | 'page';

export type PageStatus = 'COMPLETE' | 'PARTIAL_NO_FIT' | 'NO_FIT';

export type OrchMode = 'strict' | 'balanced' | 'audit';

export type TraceEventType =
  | 'shortlist'
  | 'select'
  | 'fill'
  | 'check'
  | 'violation'
  | 'repair'
  | 'fallback'
  | 'no_fit';

export type OrchStepName =
  | 'shortlist'
  | 'select'
  | 'fill'
  | 'check'
  | 'repair'
  | 'fallback'
  | 'no_fit';

export type CriticRuleCode =
  | 'SLOT_BUDGET_LIMIT'
  | 'NO_CONSECUTIVE_DUPLICATE'
  | 'NO_FIT_PLACEHOLDER_MARKED'
  | 'DERIVED_PERCENT_MATCH'
  | 'NON_NEGATIVE_METRICS'
  | 'OVERFLOW_DISPLAY_RULE'
  | 'NO_SYSTEM_META_TERMS'
  | 'MISSING_PROVENANCE'
  | 'MISSING_SOURCE_CITATION'
  | 'PROVENANCE_NOT_ALLOWED'
  | 'INVALID_CITATION_FORMAT'
  | 'FABRICATED_DATA_DEFAULT'
  | 'FORBIDDEN_CLAMP_MODE'
  | 'INVALID_BAR_PERCENT'
  | 'UNKNOWN_COMPONENT'
  | 'MISSING_REQUIRED_SLOT'
  | 'NO_FIT_EMPTY_MISSING'
  | 'COPY_LANGUAGE_MISMATCH'
  | 'CTA_NOT_IN_SOURCE';

export type CriticCategory =
  | 'structural'
  | 'arithmetic'
  | 'lexical'
  | 'provenance'
  | 'contract';

export type CriticSeverity = 'error' | 'warning';

export interface OrchViolation {
  code: CriticRuleCode;
  category?: CriticCategory;
  severity?: CriticSeverity;
  section_id?: string;
  component?: BaseComponentId;
  slot?: string;
  slot_kind?: SlotKind;
  repairable?: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export interface CriticIssue {
  code: CriticRuleCode;
  category: CriticCategory;
  severity: CriticSeverity;
  section_id?: string;
  component?: BaseComponentId;
  slot?: string;
  slot_kind?: SlotKind;
  repairable: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export interface UnresolvedIssue {
  code: CriticRuleCode;
  section_id?: string;
  component?: BaseComponentId;
  slot?: string;
  message: string;
  reason:
    | 'data_issue'
    | 'provenance_issue'
    | 'citation_issue'
    | 'structural_warning'
    | 'catalog_gap';
}

export interface CriticReport {
  passed: boolean;
  error_count: number;
  warning_count: number;
  issues: CriticIssue[];
  unresolved: UnresolvedIssue[];
  checked_sections: number;
  checked_at: string;
}

export interface CriticOptions {
  orch_mode?: OrchMode;
  allowed_provenances?: readonly DataProvenance[];
  extra_meta_terms?: readonly string[];
  /** Hedef sayfanın dili; tr dışındaysa Türkçe copy ihlal sayılır. */
  content_lang?: string;
  /** Hedef sayfadaki gerçek bağlantı/düğme metinleri; CTA slotları bunlardan biri olmalı. */
  source_cta_labels?: readonly string[];
}

export interface TraceEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: TraceEventType;
  step: OrchStepName;
  timestamp: string;
  section_id?: string;
  component?: BaseComponentId;
  model?: string;
  duration_ms?: number;
  message: string;
  payload?: TPayload;
}

export interface PagePlan {
  plan_id: string;
  intent: string;
  mode: PlanMode;
  orch_mode: OrchMode;
  model: string;
  page_status: PageStatus;
  sections: SectionDecision[];
  has_catalog_gaps: boolean;
  gap_count: number;
  unresolved: UnresolvedIssue[];
  trace: TraceEvent[];
  created_at: string;
}

export interface ModelAdapterConfig {
  provider: 'gemini-neon' | (string & {});
  model: string;
  endpoint: string;
  api_key?: string;
  temperature?: number;
  max_output_tokens?: number;
}

export interface OrchConfig {
  mode: OrchMode;
  default_model: string;
  max_repair_attempts: number;
  max_invalid_component_retries?: number;
  allowed_provenances?: readonly DataProvenance[];
  adapter: ModelAdapterConfig;
}

export interface ShortlistCandidate {
  component: BaseComponentId;
  score: number;
  matched_intents: string[];
}

export interface DecisionAdapterRequest {
  section_id: string;
  intent: string;
  mode: PlanMode;
  catalog_summary_text: string;
  shortlist: ShortlistCandidate[];
  user_data?: Record<string, unknown>;
}

export interface DecisionAdapterResult {
  decision: SectionDecision;
  model: string;
  raw_output?: string;
}

export type RepairTargetScope = 'copy_slot' | 'invalid_component';

export interface RepairAdapterRequest {
  section_id: string;
  intent: string;
  previous_decision: SectionDecision;
  violations: OrchViolation[];
  catalog_summary_text: string;
  attempt: number;
  target_scope?: RepairTargetScope;
  target_slot?: string;
}

export interface RepairAdapterResult {
  decision: SectionDecision;
  model: string;
  repaired: boolean;
  repaired_copy_value?: string;
  raw_output?: string;
}

export interface DecisionAdapter {
  readonly name: string;
  readonly model: string;
  decide(request: DecisionAdapterRequest): Promise<DecisionAdapterResult>;
}

export interface RepairAdapter {
  readonly name: string;
  readonly model: string;
  repair(request: RepairAdapterRequest): Promise<RepairAdapterResult>;
}

export interface OrchStepContext {
  plan_id: string;
  section_id: string;
  intent: string;
  mode: PlanMode;
  config: OrchConfig;
  shortlist: ShortlistCandidate[];
  decision?: SectionDecision;
  violations: OrchViolation[];
  unresolved: UnresolvedIssue[];
  repair_attempts: number;
  invalid_component_retries: number;
  trace: TraceEvent[];
  user_data?: Record<string, unknown>;
  critic_options?: CriticOptions;
  on_trace?: (event: TraceEvent) => void;
  decision_adapter: DecisionAdapter;
  repair_adapter: RepairAdapter;
}

export interface OrchStepOutcome {
  step: OrchStepName;
  next_step: OrchStepName | 'done';
  context: OrchStepContext;
}

export interface OrchStepDefinition {
  name: OrchStepName;
  description: string;
  uses_model_adapter: boolean;
  emits: readonly TraceEventType[];
  run(context: OrchStepContext): Promise<OrchStepOutcome>;
}
