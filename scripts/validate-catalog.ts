import { BASE_COMPONENT_CATALOG } from '@/catalog/components';
import {
  CATALOG_SUMMARY,
  formatCatalogSummaryForPrompt,
} from '@/catalog/summary';
import { validateEvalDataset } from '@/eval/dataset';
import {
  computeProgressDerived,
  createDefaultDecisionAdapter,
  createDefaultOrchConfig,
  createDefaultRepairAdapter,
  DEFAULT_GEMINI_NEON_MODEL,
  ORCH_STEP_ORDER,
  validateCatalogContracts,
  validateDataValue,
  validateSectionDecision,
} from '@/orch';
import { BASE_COMPONENT_IDS } from '@/types/contracts';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Doğrulama hatası: ${message}`);
  }
}

function main(): void {
  // 1. Base Component katalog sözleşmesi doğrulaması
  const expectedCount = BASE_COMPONENT_IDS.length;
  const catalogResult = validateCatalogContracts(BASE_COMPONENT_CATALOG);
  assert(
    catalogResult.ok,
    `Katalog sözleşmeleri geçersiz:\n- ${catalogResult.errors.join('\n- ')}`,
  );
  assert(
    catalogResult.component_count === expectedCount,
    `Katalog tam ${expectedCount} bileşen içermeli (bulunan: ${catalogResult.component_count})`,
  );

  // 2. Katalog özeti doğrulaması
  assert(
    CATALOG_SUMMARY.component_count === expectedCount,
    `CATALOG_SUMMARY bileşen sayısı ${expectedCount} olmalıdır.`,
  );
  const promptSummary = formatCatalogSummaryForPrompt();
  assert(
    promptSummary.includes('ProgressTrackCard') &&
      promptSummary.includes('NO_FIT') &&
      !promptSummary.includes('clamp_mode:'),
    'Sıkıştırılmış katalog özeti temel kuralları ve bileşenleri içermelidir.',
  );

  // 3. DataValue provenance ve source citation zorunluluğu testi
  const missingProv = validateDataValue('current', 42);
  assert(
    missingProv.some((v) => v.code === 'MISSING_PROVENANCE'),
    'provenance olmadan sayısal değer reddedilmelidir.',
  );

  const sourceNoCitation = validateDataValue('revenue', {
    value: 1500,
    provenance: 'source',
  });
  assert(
    sourceNoCitation.some((v) => v.code === 'MISSING_SOURCE_CITATION'),
    'provenance="source" iken citation eksikliği reddedilmelidir.',
  );

  const sourceValid = validateDataValue('revenue', {
    value: 1500,
    provenance: 'source',
    citation: {
      url: 'https://data.tuik.gov.tr/example',
      accessed: '2026-12-15',
    },
  });
  assert(
    sourceValid.length === 0,
    'Geçerli source + citation veri değeri kabul edilmelidir.',
  );

  const userValid = validateDataValue('current', {
    value: 156,
    provenance: 'user',
  });
  assert(
    userValid.length === 0,
    'Geçerli user provenance veri değeri kabul edilmelidir.',
  );

  // 4. Taşma (current > target) testi — clamp_mode yasak, bar_percent her zaman %100'de kesilir
  const overflowDerived = computeProgressDerived(156, 120);
  assert(
    overflowDerived.percent === 130 &&
      overflowDerived.bar_percent === 100 &&
      overflowDerived.overflow === true &&
      overflowDerived.overflow_amount === 36 &&
      overflowDerived.overflow_percent === 30,
    `Taşma hesabı beklenenden farklı: ${JSON.stringify(overflowDerived)}`,
  );

  const normalDerived = computeProgressDerived(75, 100);
  assert(
    normalDerived.percent === 75 &&
      normalDerived.bar_percent === 75 &&
      normalDerived.overflow === false,
    `Normal ilerleme hesabı beklenenden farklı: ${JSON.stringify(normalDerived)}`,
  );

  const forbiddenClampViolations = validateSectionDecision({
    section_id: 'sec_1',
    intent: 'test',
    d: 'SELECT',
    component: 'ProgressTrackCard',
    reason: 'test',
    slots: {
      title: 'Hedef',
      current: { value: 150, provenance: 'user' },
      target: { value: 100, provenance: 'user' },
      clamp_mode: 'clip',
    },
    derived: computeProgressDerived(150, 100),
  });
  assert(
    forbiddenClampViolations.some((v) => v.code === 'FORBIDDEN_CLAMP_MODE'),
    'clamp_mode içeren karar reddedilmelidir.',
  );

  // 5. NO_FIT + missing doğrulaması (CatalogGapNotice bileşen değildir)
  const validNoFit = validateSectionDecision({
    section_id: 'sec_gap',
    intent: 'Etkileşimli harita seçici',
    d: 'NO_FIT',
    missing: ['InteractiveMap'],
    reason: 'Katalogda harita bileşeni yok.',
  });
  assert(
    validNoFit.length === 0,
    'Geçerli NO_FIT + missing kararı kabul edilmelidir.',
  );

  const emptyMissingNoFit = validateSectionDecision({
    section_id: 'sec_gap_bad',
    intent: 'Etkileşimli harita seçici',
    d: 'NO_FIT',
    missing: [],
    reason: 'Eksik liste boş.',
  });
  assert(
    emptyMissingNoFit.some((v) => v.code === 'NO_FIT_EMPTY_MISSING'),
    'missing boş olan NO_FIT kararı reddedilmelidir.',
  );

  // 6. 30 Türkçe intent veri seti doğrulaması
  const datasetResult = validateEvalDataset();
  assert(
    datasetResult.ok,
    `Değerlendirme veri seti geçersiz:\n- ${datasetResult.errors.join('\n- ')}`,
  );

  // 7. Orch adımları ve varsayılan Gemini Neon adaptör doğrulaması
  const orchConfig = createDefaultOrchConfig();
  const decisionAdapter = createDefaultDecisionAdapter();
  const repairAdapter = createDefaultRepairAdapter();
  assert(
    orchConfig.default_model === DEFAULT_GEMINI_NEON_MODEL &&
      decisionAdapter.model === DEFAULT_GEMINI_NEON_MODEL &&
      repairAdapter.model === DEFAULT_GEMINI_NEON_MODEL,
    'Orch karar ve onarım adaptörleri varsayılan olarak Gemini Neon kullanmalıdır.',
  );
  assert(
    ORCH_STEP_ORDER.length === 7,
    `Beklenen 7 orch adımı bulunmalıdır (bulunan: ${ORCH_STEP_ORDER.length}).`,
  );

  console.log('=== UX Ustası Katalog & Veri Seti Doğrulaması: BAŞARILI ===');
  console.log(
    `- Base Component sayısı: ${catalogResult.component_count}/${expectedCount}`,
  );
  console.log(
    `- Özet metin uzunluğu: ${promptSummary.length} karakter (v${CATALOG_SUMMARY.version})`,
  );
  console.log(
    `- Eval veri seti: ${datasetResult.stats.total} intent (${datasetResult.stats.single_count} single, ${datasetResult.stats.page_count} page; ${datasetResult.stats.no_fit_count} NO_FIT + ${datasetResult.stats.partial_no_fit_count} PARTIAL_NO_FIT; ${datasetResult.stats.covered_components.length}/${expectedCount} bileşen kapsandı)`,
  );
  console.log(
    `- Taşma kuralı (156/120): percent=${overflowDerived.percent}, bar_percent=${overflowDerived.bar_percent}, overflow=${overflowDerived.overflow}`,
  );
  console.log(
    `- Varsayılan orch modeli: ${orchConfig.default_model} (decision=${decisionAdapter.model}, repair=${repairAdapter.model})`,
  );
}

main();
