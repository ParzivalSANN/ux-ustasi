import { performance } from 'node:perf_hooks';

import { BASE_COMPONENT_CATALOG } from '@/catalog/components';
import {
  INTENTS_DATASET,
  type EvalDataset,
  type EvalIntentItem,
  type ExpectedDecisionKind,
} from '@/eval/dataset';
import {
  createDefaultOrchConfig,
  generatePagePlan,
  isBaseComponentId,
  type GeneratePageDeps,
} from '@/orch';
import type { BaseComponentId, PlanMode } from '@/types/contracts';

export type BenchmarkMethodId = 'keyword' | 'embedding' | 'gemini-neon-orch';

export interface MethodPrediction {
  intent_id: string;
  mode: PlanMode;
  predicted_decision: ExpectedDecisionKind;
  predicted_components: string[];
  predicted_missing: string[];
  invalid_component_ids: string[];
  latency_ms: number;
  exact_match: boolean;
  acceptable_set_match: boolean;
}

export interface MethodMetrics {
  total_intents: number;
  exact_match_count: number;
  exact_match_rate: number;
  acceptable_set_match_count: number;
  acceptable_set_match_rate: number;
  single_exact_rate: number;
  page_acceptable_rate: number;
  no_fit_detection_rate: number;
  total_predicted_ids: number;
  invalid_id_count: number;
  invalid_id_rate: number;
  latency_p50_ms: number;
  latency_p95_ms: number;
  latency_mean_ms: number;
}

export interface MethodBenchmarkReport {
  method: BenchmarkMethodId;
  label: string;
  status: 'EXECUTED' | 'SKIPPED_NO_API_KEY';
  skip_reason?: string;
  metrics: MethodMetrics | null;
  predictions: MethodPrediction[];
}

export interface BenchmarkSummaryReport {
  generated_at: string;
  dataset_version: string;
  total_intents: number;
  single_count: number;
  page_count: number;
  methods: MethodBenchmarkReport[];
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

function round4(value: number): number {
  return Number(value.toFixed(4));
}

export function computePercentile(
  values: readonly number[],
  percentile: number,
): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((percentile / 100) * sorted.length) - 1;
  const idx = Math.min(sorted.length - 1, Math.max(0, rank));
  return round3(sorted[idx]!);
}

function jaccardSimilarity(a: readonly string[], b: readonly string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const item of setA) {
    if (!setB.has(item)) return false;
  }
  return true;
}

export function scorePrediction(
  item: EvalIntentItem,
  raw: {
    predicted_decision: ExpectedDecisionKind;
    predicted_components: string[];
    predicted_missing: string[];
    extra_invalid_ids?: string[];
    latency_ms: number;
  },
): MethodPrediction {
  const uniquePredComponents = Array.from(new Set(raw.predicted_components));
  const invalidFromPred = uniquePredComponents.filter(
    (id) => !isBaseComponentId(id),
  );
  const invalid_component_ids = Array.from(
    new Set([...invalidFromPred, ...(raw.extra_invalid_ids ?? [])]),
  );

  const validPredicted = uniquePredComponents.filter((id) =>
    isBaseComponentId(id),
  );
  const hasNoInvalid = invalid_component_ids.length === 0;

  const exact_match =
    hasNoInvalid &&
    raw.predicted_decision === item.expected_decision &&
    sameSet(validPredicted, item.expected_components);

  let acceptable_set_match = false;
  if (hasNoInvalid) {
    if (item.expected_decision === 'NO_FIT') {
      acceptable_set_match = raw.predicted_decision === 'NO_FIT';
    } else if (item.expected_decision === 'SELECT') {
      if (item.mode === 'single') {
        acceptable_set_match =
          raw.predicted_decision === 'SELECT' &&
          sameSet(validPredicted, item.expected_components);
      } else {
        acceptable_set_match =
          raw.predicted_decision === 'SELECT' &&
          jaccardSimilarity(validPredicted, item.expected_components) >= 0.6;
      }
    } else if (item.expected_decision === 'PARTIAL_NO_FIT') {
      acceptable_set_match =
        raw.predicted_decision === 'PARTIAL_NO_FIT' &&
        raw.predicted_missing.length > 0 &&
        jaccardSimilarity(validPredicted, item.expected_components) >= 0.5;
    }
  }

  return {
    intent_id: item.id,
    mode: item.mode,
    predicted_decision: raw.predicted_decision,
    predicted_components: uniquePredComponents,
    predicted_missing: raw.predicted_missing,
    invalid_component_ids,
    latency_ms: round3(raw.latency_ms),
    exact_match,
    acceptable_set_match,
  };
}

export function aggregateMetrics(
  items: readonly EvalIntentItem[],
  predictions: readonly MethodPrediction[],
): MethodMetrics {
  const total = predictions.length;
  const itemById = new Map(items.map((item) => [item.id, item]));

  let exactCount = 0;
  let acceptableCount = 0;
  let singleTotal = 0;
  let singleExact = 0;
  let pageTotal = 0;
  let pageAcceptable = 0;
  let noFitTotal = 0;
  let noFitDetected = 0;
  let totalPredictedIds = 0;
  let invalidIdCount = 0;
  const latencies: number[] = [];

  for (const pred of predictions) {
    const item = itemById.get(pred.intent_id);
    if (pred.exact_match) exactCount += 1;
    if (pred.acceptable_set_match) acceptableCount += 1;

    if (pred.mode === 'single') {
      singleTotal += 1;
      if (pred.exact_match) singleExact += 1;
    } else {
      pageTotal += 1;
      if (pred.acceptable_set_match) pageAcceptable += 1;
    }

    if (
      item &&
      (item.expected_decision === 'NO_FIT' ||
        item.expected_decision === 'PARTIAL_NO_FIT')
    ) {
      noFitTotal += 1;
      if (
        pred.predicted_decision === 'NO_FIT' ||
        pred.predicted_decision === 'PARTIAL_NO_FIT'
      ) {
        noFitDetected += 1;
      }
    }

    totalPredictedIds +=
      pred.predicted_components.length +
      pred.invalid_component_ids.filter(
        (id) => !pred.predicted_components.includes(id),
      ).length;
    invalidIdCount += pred.invalid_component_ids.length;
    latencies.push(pred.latency_ms);
  }

  const meanLatency =
    latencies.length > 0
      ? latencies.reduce((acc, v) => acc + v, 0) / latencies.length
      : 0;

  return {
    total_intents: total,
    exact_match_count: exactCount,
    exact_match_rate: total > 0 ? round4(exactCount / total) : 0,
    acceptable_set_match_count: acceptableCount,
    acceptable_set_match_rate: total > 0 ? round4(acceptableCount / total) : 0,
    single_exact_rate: singleTotal > 0 ? round4(singleExact / singleTotal) : 0,
    page_acceptable_rate:
      pageTotal > 0 ? round4(pageAcceptable / pageTotal) : 0,
    no_fit_detection_rate:
      noFitTotal > 0 ? round4(noFitDetected / noFitTotal) : 0,
    total_predicted_ids: totalPredictedIds,
    invalid_id_count: invalidIdCount,
    invalid_id_rate:
      totalPredictedIds > 0 ? round4(invalidIdCount / totalPredictedIds) : 0,
    latency_p50_ms: computePercentile(latencies, 50),
    latency_p95_ms: computePercentile(latencies, 95),
    latency_mean_ms: round3(meanLatency),
  };
}

// ============================================================================
// Yöntem 1: Basit Kural / Anahtar Kelime Eşleştirmesi
// ============================================================================

const KEYWORD_RULES: Record<BaseComponentId, readonly string[]> = {
  HeroSection: [
    'hero',
    'açılış alanı',
    'açılış ekranı',
    'açılış vitrini',
    'değer önerisi',
    'karşılama başlığı',
    'karşılama hero',
  ],
  FeatureGrid: [
    'özellik',
    'özellikleri',
    'özellik ızgarası',
    'kartlarda göster',
  ],
  ProgressTrackCard: [
    'ilerleme',
    'hedef aşımı',
    'hedefinin',
    'tamamladığını',
    'doluluk',
    'ilerleme kartı',
  ],
  MetricTileGrid: [
    'kpi',
    'metrik',
    'istatistik',
    'göstergeleri',
    'karolarında',
  ],
  SegmentedViewContainer: [
    'sekme',
    'sekmeli',
    'görünüm kapsayıcısı',
    'aylık ve yıllık',
    'aylık/yıllık',
  ],
  StepGuideSection: [
    'adım',
    'nasıl çalışır',
    'rehber',
    'kurulum rehberi',
    'adım rehberi',
  ],
  FaqAccordion: [
    'sss',
    'sık sorulan',
    'akordeon',
    'sorular',
    'soruları',
  ],
  TestimonialQuoteCard: [
    'alıntı',
    'referans alıntısı',
    'müşteri yorumu',
    'başarı alıntısı',
  ],
  PrimaryActionBlock: [
    'eylem bloğu',
    'aksiyon bloğu',
    'çağrı bloğu',
    'demo talep',
  ],
  DataTableSummary: [
    'tablo',
    'tablosu',
    'tablosunda',
    'satırlarını',
    'karşılaştırma tablosu',
  ],
  FooterInfoBar: [
    'alt bilgi',
    'footer',
    'telif metni',
    'gizlilik politikası',
  ],
  NavigationHeaderBar: [
    'üst gezinme',
    'üst menü',
    'navbar',
    'navigasyon çubuğu',
    'header',
  ],
  ComparisonMatrix: [
    'karşılaştırma matrisi',
    'farkları',
    'yan yana gösteren',
    'önce ve sonra',
    'manuel süreç',
  ],
  PricingTierGrid: [
    'fiyatlandırma',
    'abonelik paket',
    'plan kartları',
    'ücretlendirme',
    'paketler',
  ],
  LogoTrustStrip: [
    'güven ve iş ortağı',
    'iş ortağı şeridi',
    'müşteri logoları',
    'sertifika',
    'iso 27001',
    'soc 2',
  ],
  StatusAlertBanner: [
    'durum ve duyuru',
    'sistem bakımı',
    'bakım bildirimi',
    'duyuru bandı',
    'bilgi bandı',
  ],
};

const KEYWORD_NO_FIT_SIGNALS: ReadonlyArray<{
  pattern: string;
  capability: string;
}> = [
  { pattern: 'harita', capability: 'InteractiveMap' },
  { pattern: 'canlı destek', capability: 'LiveChatWidget' },
  { pattern: 'sohbet penceresi', capability: 'LiveChatWidget' },
  { pattern: 'kredi kartı', capability: 'CheckoutPaymentForm' },
  { pattern: 'ödeme tahsilat', capability: 'CheckoutPaymentForm' },
  { pattern: 'kanban', capability: 'KanbanBoard' },
  { pattern: 'sürükleyip', capability: 'DragAndDropColumn' },
  { pattern: 'mum grafiği', capability: 'CandlestickChart' },
  { pattern: 'masa planı', capability: 'InteractiveSeatMap' },
  { pattern: 'takvim rezervasyon', capability: 'CalendarBookingPicker' },
  { pattern: 'sanal tur', capability: 'VirtualTourViewer' },
  { pattern: 'video editör', capability: 'VideoTimelineEditor' },
  { pattern: 'canlı yayın', capability: 'LiveStreamPlayer' },
  { pattern: 'dosya yükleme', capability: 'FileUploadManager' },
];

export function predictKeyword(item: EvalIntentItem): MethodPrediction {
  const start = performance.now();
  const normalized = item.intent.toLocaleLowerCase('tr-TR');

  const missing: string[] = [];
  for (const sig of KEYWORD_NO_FIT_SIGNALS) {
    if (normalized.includes(sig.pattern) && !missing.includes(sig.capability)) {
      missing.push(sig.capability);
    }
  }

  const scored: Array<{ id: BaseComponentId; hits: number }> = [];
  for (const [compId, keywords] of Object.entries(KEYWORD_RULES) as Array<
    [BaseComponentId, readonly string[]]
  >) {
    let hits = 0;
    for (const kw of keywords) {
      if (normalized.includes(kw)) hits += 1;
    }
    if (hits > 0) {
      scored.push({ id: compId, hits });
    }
  }
  scored.sort((a, b) => b.hits - a.hits);

  let predicted_decision: ExpectedDecisionKind;
  let predicted_components: string[];

  if (item.mode === 'single') {
    if (missing.length > 0) {
      predicted_decision = 'NO_FIT';
      predicted_components = [];
    } else if (scored.length > 0) {
      predicted_decision = 'SELECT';
      predicted_components = [scored[0]!.id];
    } else {
      predicted_decision = 'NO_FIT';
      predicted_components = [];
      missing.push('unmatched_keyword_intent');
    }
  } else {
    predicted_components = scored.map((s) => s.id);
    if (predicted_components.length === 0) {
      predicted_decision = 'NO_FIT';
      if (missing.length === 0) missing.push('unmatched_page_intent');
    } else if (missing.length > 0) {
      predicted_decision = 'PARTIAL_NO_FIT';
    } else {
      predicted_decision = 'SELECT';
    }
  }

  const latency_ms = performance.now() - start;
  return scorePrediction(item, {
    predicted_decision,
    predicted_components,
    predicted_missing: missing,
    latency_ms,
  });
}

// ============================================================================
// Yöntem 2: Yerel Deterministik Embedding (TF-IDF + Karakter N-Gram Kosinüs)
// ============================================================================

type SparseVector = Map<string, number>;

function extractEmbeddingFeatures(text: string): string[] {
  const cleaned = text
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const features: string[] = [];
  const words = cleaned.split(' ').filter((w) => w.length >= 2);
  for (const word of words) {
    features.push(`w:${word}`);
    const padded = `^${word}$`;
    for (let i = 0; i <= padded.length - 3; i += 1) {
      features.push(`c3:${padded.slice(i, i + 3)}`);
    }
    if (padded.length >= 4) {
      for (let i = 0; i <= padded.length - 4; i += 1) {
        features.push(`c4:${padded.slice(i, i + 4)}`);
      }
    }
  }
  return features;
}

function buildTfVector(text: string, idf: Map<string, number>): SparseVector {
  const features = extractEmbeddingFeatures(text);
  const counts = new Map<string, number>();
  for (const f of features) {
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }

  const vec: SparseVector = new Map();
  let normSq = 0;
  for (const [feat, tf] of counts.entries()) {
    const weight = (1 + Math.log(tf)) * (idf.get(feat) ?? 1);
    vec.set(feat, weight);
    normSq += weight * weight;
  }

  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (const [feat, val] of vec.entries()) {
      vec.set(feat, val / norm);
    }
  }
  return vec;
}

function cosineSimilarity(a: SparseVector, b: SparseVector): number {
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of smaller.entries()) {
    const other = larger.get(k);
    if (other !== undefined) {
      dot += v * other;
    }
  }
  return dot;
}

interface EmbeddingIndex {
  idf: Map<string, number>;
  positiveVectors: Array<{ id: BaseComponentId; vec: SparseVector }>;
  negativeVectors: Array<{ label: string; vec: SparseVector }>;
}

let cachedEmbeddingIndex: EmbeddingIndex | null = null;

function getEmbeddingIndex(): EmbeddingIndex {
  if (cachedEmbeddingIndex) return cachedEmbeddingIndex;

  const positiveDocs = BASE_COMPONENT_CATALOG.map((contract) => ({
    id: contract.id,
    text: [
      contract.name,
      contract.summary,
      ...contract.supported_intents,
      ...contract.slots.map((s) => s.description),
    ].join(' '),
  }));

  const negativeDocs: Array<{ label: string; text: string }> = [
    ...BASE_COMPONENT_CATALOG.flatMap((contract) =>
      contract.not_suitable_for.map((anti, idx) => ({
        label: `avoid:${contract.id}:${idx}`,
        text: anti,
      })),
    ),
    {
      label: 'InteractiveMap',
      text: 'etkileşimli harita şube pin konum seçici mahalle harita filtresi',
    },
    {
      label: 'LiveChatWidget',
      text: 'canlı destek sohbet penceresi anlık mesajlaşma temsilci',
    },
    {
      label: 'CheckoutPaymentForm',
      text: 'kredi kartı numarası CVV 3D Secure ödeme tahsilat formu',
    },
    {
      label: 'KanbanBoard',
      text: 'sürükle bırak görev kartları kanban panosu sütunlar',
    },
    {
      label: 'CandlestickChart',
      text: 'hisse senedi mum grafiği candlestick hareketli ortalama indikatör',
    },
    {
      label: 'CalendarBookingPicker',
      text: 'masa planı seçici tarih saat takvim rezervasyon modülü',
    },
    {
      label: 'VideoTimelineEditor',
      text: 'zaman çizelgeli video editörü canlı yayın akış oynatıcısı dosya yükleme yöneticisi',
    },
  ];

  const allDocs = [
    ...positiveDocs.map((d) => d.text),
    ...negativeDocs.map((d) => d.text),
  ];
  const df = new Map<string, number>();
  for (const doc of allDocs) {
    const uniqueFeats = new Set(extractEmbeddingFeatures(doc));
    for (const f of uniqueFeats) {
      df.set(f, (df.get(f) ?? 0) + 1);
    }
  }

  const totalDocs = allDocs.length;
  const idf = new Map<string, number>();
  for (const [f, count] of df.entries()) {
    idf.set(f, Math.log((1 + totalDocs) / (1 + count)) + 1);
  }

  cachedEmbeddingIndex = {
    idf,
    positiveVectors: positiveDocs.map((d) => ({
      id: d.id,
      vec: buildTfVector(d.text, idf),
    })),
    negativeVectors: negativeDocs.map((d) => ({
      label: d.label,
      vec: buildTfVector(d.text, idf),
    })),
  };

  return cachedEmbeddingIndex;
}

function splitPageClauses(intent: string): string[] {
  const afterColon = intent.includes(':')
    ? intent.slice(intent.indexOf(':') + 1)
    : intent;
  const rawParts = afterColon
    .split(/,| ve | ile |;/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 6);
  return rawParts.length > 0 ? rawParts : [intent];
}

export function predictEmbedding(item: EvalIntentItem): MethodPrediction {
  const start = performance.now();
  const index = getEmbeddingIndex();

  const scoreClause = (clause: string) => {
    const vec = buildTfVector(clause, index.idf);
    let bestPos: { id: BaseComponentId; score: number } = {
      id: 'HeroSection',
      score: 0,
    };
    for (const entry of index.positiveVectors) {
      const sim = cosineSimilarity(vec, entry.vec);
      if (sim > bestPos.score) {
        bestPos = { id: entry.id, score: sim };
      }
    }

    let bestNeg: { label: string; score: number } = { label: '', score: 0 };
    for (const entry of index.negativeVectors) {
      const sim = cosineSimilarity(vec, entry.vec);
      if (sim > bestNeg.score) {
        bestNeg = { label: entry.label, score: sim };
      }
    }
    return { bestPos, bestNeg };
  };

  let predicted_decision: ExpectedDecisionKind;
  const predicted_components: string[] = [];
  const predicted_missing: string[] = [];

  if (item.mode === 'single') {
    const { bestPos, bestNeg } = scoreClause(item.intent);
    if (bestNeg.score >= bestPos.score * 0.95 && bestNeg.score >= 0.14) {
      predicted_decision = 'NO_FIT';
      predicted_missing.push(bestNeg.label);
    } else if (bestPos.score >= 0.08) {
      predicted_decision = 'SELECT';
      predicted_components.push(bestPos.id);
    } else {
      predicted_decision = 'NO_FIT';
      predicted_missing.push('low_embedding_similarity');
    }
  } else {
    const clauses = splitPageClauses(item.intent);
    for (const clause of clauses) {
      const { bestPos, bestNeg } = scoreClause(clause);
      if (bestNeg.score >= bestPos.score * 0.95 && bestNeg.score >= 0.15) {
        if (!predicted_missing.includes(bestNeg.label)) {
          predicted_missing.push(bestNeg.label);
        }
      } else if (bestPos.score >= 0.1) {
        if (!predicted_components.includes(bestPos.id)) {
          predicted_components.push(bestPos.id);
        }
      }
    }

    if (predicted_components.length === 0) {
      predicted_decision = 'NO_FIT';
      if (predicted_missing.length === 0) {
        predicted_missing.push('low_embedding_similarity');
      }
    } else if (predicted_missing.length > 0) {
      predicted_decision = 'PARTIAL_NO_FIT';
    } else {
      predicted_decision = 'SELECT';
    }
  }

  const latency_ms = performance.now() - start;
  return scorePrediction(item, {
    predicted_decision,
    predicted_components,
    predicted_missing,
    latency_ms,
  });
}

// ============================================================================
// Yöntem 3: Varsayılan Gemini Neon Karar Hattı (orch)
// ============================================================================

export function isGeminiNeonConfigured(
  deps: GeneratePageDeps = {},
): boolean {
  if (deps.decision_adapter && deps.repair_adapter) {
    return true;
  }
  const config = createDefaultOrchConfig(deps.config);
  const key = config.adapter.api_key?.trim();
  return Boolean(
    key &&
      key !== 'your_gemini_neon_api_key_here' &&
      config.adapter.model?.trim() &&
      config.adapter.endpoint?.trim(),
  );
}

export async function predictGeminiNeonOrch(
  item: EvalIntentItem,
  deps: GeneratePageDeps = {},
): Promise<MethodPrediction> {
  const start = performance.now();
  const sectionsInput =
    item.mode === 'page'
      ? splitPageClauses(item.intent).map((clause, idx) => ({
          section_id: `sec_${idx + 1}`,
          intent: clause,
        }))
      : undefined;

  const result = await generatePagePlan(
    {
      intent: item.intent,
      mode: item.mode,
      orch_mode: 'strict',
      sections: sectionsInput,
    },
    deps,
  );
  const latency_ms = performance.now() - start;

  const predicted_components: string[] = [];
  const predicted_missing: string[] = [];
  for (const sec of result.page.sections) {
    if (sec.d === 'SELECT') {
      predicted_components.push(sec.component);
    } else {
      predicted_missing.push(...sec.missing);
    }
  }

  const extraInvalidIds: string[] = [];
  for (const ev of result.trace) {
    if (ev.type === 'violation') {
      const payload = ev.payload as Record<string, unknown> | undefined;
      if (
        payload?.code === 'UNKNOWN_COMPONENT' &&
        typeof payload.invalid_component === 'string'
      ) {
        extraInvalidIds.push(payload.invalid_component);
      }
    }
  }

  const predicted_decision: ExpectedDecisionKind =
    result.page.page_status === 'COMPLETE'
      ? 'SELECT'
      : result.page.page_status === 'PARTIAL_NO_FIT'
        ? 'PARTIAL_NO_FIT'
        : 'NO_FIT';

  return scorePrediction(item, {
    predicted_decision,
    predicted_components,
    predicted_missing,
    extra_invalid_ids: extraInvalidIds,
    latency_ms,
  });
}

export async function runBenchmark(
  dataset: EvalDataset = INTENTS_DATASET,
  deps: GeneratePageDeps = {},
): Promise<BenchmarkSummaryReport> {
  const items = dataset.items;

  // 1. Basit kural / anahtar kelime
  const keywordPredictions = items.map((item) => predictKeyword(item));
  const keywordReport: MethodBenchmarkReport = {
    method: 'keyword',
    label: 'Basit Kural / Anahtar Kelime Eşleştirmesi',
    status: 'EXECUTED',
    metrics: aggregateMetrics(items, keywordPredictions),
    predictions: keywordPredictions,
  };

  // 2. Embedding tabanlı eşleştirme
  const embeddingPredictions = items.map((item) => predictEmbedding(item));
  const embeddingReport: MethodBenchmarkReport = {
    method: 'embedding',
    label: 'Embedding Tabanlı Eşleştirme (TF-IDF + N-Gram Kosinüs)',
    status: 'EXECUTED',
    metrics: aggregateMetrics(items, embeddingPredictions),
    predictions: embeddingPredictions,
  };

  // 3. Varsayılan Gemini Neon karar hattı (orch)
  let geminiReport: MethodBenchmarkReport;
  if (!isGeminiNeonConfigured(deps)) {
    geminiReport = {
      method: 'gemini-neon-orch',
      label: 'Varsayılan Gemini Neon Karar Hattı (orch)',
      status: 'SKIPPED_NO_API_KEY',
      skip_reason:
        'GEMINI_NEON_API_KEY ortamda tanımlı değil; sahte/uydurma ölçüm üretilmedi.',
      metrics: null,
      predictions: [],
    };
  } else {
    const geminiPredictions: MethodPrediction[] = [];
    for (const item of items) {
      geminiPredictions.push(await predictGeminiNeonOrch(item, deps));
    }
    geminiReport = {
      method: 'gemini-neon-orch',
      label: 'Varsayılan Gemini Neon Karar Hattı (orch)',
      status: 'EXECUTED',
      metrics: aggregateMetrics(items, geminiPredictions),
      predictions: geminiPredictions,
    };
  }

  return {
    generated_at: new Date().toISOString(),
    dataset_version: dataset.version,
    total_intents: items.length,
    single_count: items.filter((i) => i.mode === 'single').length,
    page_count: items.filter((i) => i.mode === 'page').length,
    methods: [keywordReport, embeddingReport, geminiReport],
  };
}
