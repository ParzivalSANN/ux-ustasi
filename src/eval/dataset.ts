import rawDataset from '@/eval/intents-dataset.json';
import { isBaseComponentId } from '@/orch/validators';
import {
  BASE_COMPONENT_IDS,
  type BaseComponentId,
  type PlanMode,
} from '@/types/contracts';

export type ExpectedDecisionKind = 'SELECT' | 'NO_FIT' | 'PARTIAL_NO_FIT';

export interface EvalIntentItem {
  id: string;
  mode: PlanMode;
  intent: string;
  expected_decision: ExpectedDecisionKind;
  expected_components: BaseComponentId[];
  expected_missing?: string[];
  notes?: string;
  tags: string[];
}

export interface EvalDataset {
  version: string;
  locale: string;
  description: string;
  items: EvalIntentItem[];
}

export interface EvalDatasetStats {
  total: number;
  single_count: number;
  page_count: number;
  select_count: number;
  no_fit_count: number;
  partial_no_fit_count: number;
  covered_components: BaseComponentId[];
}

export interface EvalDatasetValidationResult {
  ok: boolean;
  stats: EvalDatasetStats;
  errors: string[];
}

export const INTENTS_DATASET: EvalDataset = rawDataset as EvalDataset;

export function getAllIntents(): readonly EvalIntentItem[] {
  return INTENTS_DATASET.items;
}

export function getSingleIntents(): EvalIntentItem[] {
  return INTENTS_DATASET.items.filter((item) => item.mode === 'single');
}

export function getPageIntents(): EvalIntentItem[] {
  return INTENTS_DATASET.items.filter((item) => item.mode === 'page');
}

export function getNoFitIntents(): EvalIntentItem[] {
  return INTENTS_DATASET.items.filter(
    (item) =>
      item.expected_decision === 'NO_FIT' ||
      item.expected_decision === 'PARTIAL_NO_FIT',
  );
}

export function getDatasetStats(
  dataset: EvalDataset = INTENTS_DATASET,
): EvalDatasetStats {
  const covered = new Set<BaseComponentId>();
  let single_count = 0;
  let page_count = 0;
  let select_count = 0;
  let no_fit_count = 0;
  let partial_no_fit_count = 0;

  for (const item of dataset.items) {
    if (item.mode === 'single') single_count += 1;
    if (item.mode === 'page') page_count += 1;

    if (item.expected_decision === 'SELECT') select_count += 1;
    if (item.expected_decision === 'NO_FIT') no_fit_count += 1;
    if (item.expected_decision === 'PARTIAL_NO_FIT') partial_no_fit_count += 1;

    for (const comp of item.expected_components) {
      if (isBaseComponentId(comp)) {
        covered.add(comp);
      }
    }
  }

  return {
    total: dataset.items.length,
    single_count,
    page_count,
    select_count,
    no_fit_count,
    partial_no_fit_count,
    covered_components: Array.from(covered),
  };
}

export function validateEvalDataset(
  dataset: EvalDataset = INTENTS_DATASET,
): EvalDatasetValidationResult {
  const errors: string[] = [];
  const stats = getDatasetStats(dataset);

  if (stats.total < 30) {
    errors.push(
      `Veri seti en az 30 intent içermelidir (bulunan: ${stats.total}).`,
    );
  }
  if (stats.single_count < 20) {
    errors.push(
      `Veri seti en az 20 'single' intent içermelidir (bulunan: ${stats.single_count}).`,
    );
  }
  if (stats.page_count < 10) {
    errors.push(
      `Veri seti en az 10 'page' intent içermelidir (bulunan: ${stats.page_count}).`,
    );
  }
  if (stats.no_fit_count + stats.partial_no_fit_count === 0) {
    errors.push('Veri setinde kasıtlı NO_FIT vakaları bulunmalıdır.');
  }
  if (stats.covered_components.length !== BASE_COMPONENT_IDS.length) {
    errors.push(
      `Veri seti ${BASE_COMPONENT_IDS.length} Base Component'in tamamını kapsamalıdır (kapsanan: ${stats.covered_components.length}).`,
    );
  }

  const seenIds = new Set<string>();
  for (const item of dataset.items) {
    if (seenIds.has(item.id)) {
      errors.push(`Yinelenen intent kimliği: ${item.id}`);
    }
    seenIds.add(item.id);

    if (!item.intent.trim()) {
      errors.push(`${item.id}: intent metni boş olamaz.`);
    }

    for (const comp of item.expected_components) {
      if (!isBaseComponentId(comp)) {
        errors.push(`${item.id}: tanımsız beklenen bileşen (${String(comp)}).`);
      }
    }

    if (
      item.expected_decision === 'NO_FIT' ||
      item.expected_decision === 'PARTIAL_NO_FIT'
    ) {
      if (!item.expected_missing || item.expected_missing.length === 0) {
        errors.push(
          `${item.id}: ${item.expected_decision} vakasında expected_missing boş olamaz.`,
        );
      }
    }

    if (
      item.expected_decision === 'NO_FIT' &&
      item.expected_components.length > 0
    ) {
      errors.push(
        `${item.id}: tam NO_FIT vakasında expected_components boş olmalıdır.`,
      );
    }

    if (
      item.expected_decision === 'SELECT' &&
      item.expected_components.length === 0
    ) {
      errors.push(
        `${item.id}: SELECT vakasında en az bir expected_components tanımlanmalıdır.`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    stats,
    errors,
  };
}
