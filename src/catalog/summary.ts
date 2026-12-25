import { BASE_COMPONENT_CATALOG } from '@/catalog/components';
import type { BaseComponentId, ComponentCategory } from '@/types/contracts';

export interface CompressedSlotSummary {
  n: string;
  k: 'copy' | 'data' | 'config';
  req: boolean;
}

export interface CatalogSummaryEntry {
  id: BaseComponentId;
  cat: ComponentCategory;
  use_for: readonly string[];
  avoid: readonly string[];
  slots: readonly CompressedSlotSummary[];
  derived?: readonly string[];
}

export interface CatalogSummary {
  version: string;
  component_count: number;
  rules: readonly string[];
  components: readonly CatalogSummaryEntry[];
}

export const CATALOG_DECISION_RULES = [
  `Katalog tam ${BASE_COMPONENT_CATALOG.length} Base Component içerir; dışarıdan bileşen uydurma.`,
  'Uygun bileşen yoksa karar şemasında d: "NO_FIT" ve eksik yetenekleri listeleyen missing: string[] döndür (CatalogGapNotice bir UI bileşeni değildir).',
  'kind: "data" slotlarında asla varsayılan veya uydurma değer üretme; her veri alanı provenance ("user" | "sample" | "source") taşımalı, provenance === "source" ise citation: { url, accessed } zorunludur.',
  'ProgressTrackCard için clamp_mode yoktur: bar_percent her zaman 0..100 arasında kesilir, gerçek percent ve overflow ayrı türetilmiş alanda korunur.',
] as const;

export function buildCatalogSummary(): CatalogSummary {
  return {
    version: '1.1.0',
    component_count: BASE_COMPONENT_CATALOG.length,
    rules: CATALOG_DECISION_RULES,
    components: BASE_COMPONENT_CATALOG.map((contract) => ({
      id: contract.id,
      cat: contract.category,
      use_for: contract.supported_intents,
      avoid: contract.not_suitable_for,
      slots: contract.slots.map((slot) => ({
        n: slot.name,
        k: slot.kind,
        req: slot.required,
      })),
      ...(contract.derived_fields
        ? { derived: contract.derived_fields }
        : {}),
    })),
  };
}

export const CATALOG_SUMMARY: CatalogSummary = buildCatalogSummary();

/**
 * Gemini Neon karar/onarım istemine eklenecek sıkıştırılmış düz metin katalog özeti.
 */
export function formatCatalogSummaryForPrompt(
  summary: CatalogSummary = CATALOG_SUMMARY,
): string {
  const ruleLines = summary.rules.map((rule, idx) => `${idx + 1}. ${rule}`);
  const componentLines = summary.components.map((entry) => {
    const slotList = entry.slots
      .map((slot) => `${slot.n}:${slot.k}${slot.req ? '*' : ''}`)
      .join(', ');
    const derivedNote = entry.derived
      ? ` | derived:[${entry.derived.join(',')}]`
      : '';
    return [
      `- ${entry.id} (${entry.cat})`,
      `  use: ${entry.use_for.join('; ')}`,
      `  avoid: ${entry.avoid.join('; ')}`,
      `  slots: ${slotList}${derivedNote}`,
    ].join('\n');
  });

  return [
    `# UX Ustası Katalog Özeti (v${summary.version}, ${summary.component_count} bileşen)`,
    '## Kurallar',
    ...ruleLines,
    '## Bileşenler (* zorunlu slot)',
    ...componentLines,
  ].join('\n');
}
