import { BASE_COMPONENT_CATALOG, COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import {
  BASE_COMPONENT_IDS,
  type BaseComponentId,
  type ComponentContract,
  type DataProvenance,
  type DataValue,
  type OrchViolation,
  type ProgressDerived,
  type SectionDecision,
} from '@/types/contracts';

const VALID_PROVENANCES: readonly DataProvenance[] = [
  'user',
  'sample',
  'source',
];

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

export function isBaseComponentId(value: string): value is BaseComponentId {
  return (BASE_COMPONENT_IDS as readonly string[]).includes(value);
}

/**
 * ProgressTrackCard için tek geçerli taşma hesaplama kuralı.
 * clamp_mode seçeneği yoktur:
 * - bar_percent her zaman [0, 100] aralığında kesilir.
 * - percent gerçek oranı (current > target ise > 100) korur.
 * - overflow, overflow_amount ve overflow_percent ayrı türetilmiş alanlarda tutulur.
 */
export function computeProgressDerived(
  current: number,
  target: number,
): ProgressDerived {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) {
    return {
      percent: 0,
      bar_percent: 0,
      overflow: false,
      overflow_amount: 0,
      overflow_percent: 0,
    };
  }

  const rawPercent = (current / target) * 100;
  const percent = Number(rawPercent.toFixed(2));
  const bar_percent = Number(Math.min(100, Math.max(0, percent)).toFixed(2));
  const overflow = current > target;
  const overflow_amount = overflow
    ? Number((current - target).toFixed(2))
    : 0;
  const overflow_percent = overflow
    ? Number(Math.max(0, percent - 100).toFixed(2))
    : 0;

  return {
    percent,
    bar_percent,
    overflow,
    overflow_amount,
    overflow_percent,
  };
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isDataValue(candidate: unknown): candidate is DataValue<unknown> {
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const record = candidate as Record<string, unknown>;
  return (
    'value' in record &&
    record.value !== undefined &&
    typeof record.provenance === 'string' &&
    (VALID_PROVENANCES as readonly string[]).includes(record.provenance)
  );
}

export function validateDataValue(
  slotName: string,
  candidate: unknown,
  sectionId?: string,
): OrchViolation[] {
  const violations: OrchViolation[] = [];

  if (!isDataValue(candidate)) {
    violations.push({
      code: 'MISSING_PROVENANCE',
      section_id: sectionId,
      slot: slotName,
      message: `"${slotName}" veri slotu geçerli DataValue { value, provenance } yapısı taşımalıdır.`,
    });
    return violations;
  }

  if (candidate.provenance === 'source') {
    const citation = candidate.citation;
    if (!citation || typeof citation !== 'object') {
      violations.push({
        code: 'MISSING_SOURCE_CITATION',
        section_id: sectionId,
        slot: slotName,
        message: `"${slotName}" slotu provenance="source" olduğunda citation: { url, accessed } zorunludur.`,
      });
      return violations;
    }

    if (
      typeof citation.url !== 'string' ||
      !isValidHttpUrl(citation.url) ||
      typeof citation.accessed !== 'string' ||
      !ISO_DATE_PREFIX_REGEX.test(citation.accessed)
    ) {
      violations.push({
        code: 'INVALID_CITATION_FORMAT',
        section_id: sectionId,
        slot: slotName,
        message: `"${slotName}" slotundaki citation.url geçerli http(s) URL ve citation.accessed ISO-8601 tarih (YYYY-MM-DD...) olmalıdır.`,
      });
    }
  }

  return violations;
}

export function validateSectionDecision(
  decision: SectionDecision,
): OrchViolation[] {
  const violations: OrchViolation[] = [];

  if (decision.d === 'NO_FIT') {
    if (!Array.isArray(decision.missing) || decision.missing.length === 0) {
      violations.push({
        code: 'NO_FIT_EMPTY_MISSING',
        section_id: decision.section_id,
        message: 'd: "NO_FIT" kararında missing alanı en az bir eksik yetenek içermelidir.',
      });
    }
    return violations;
  }

  if (!isBaseComponentId(decision.component)) {
    violations.push({
      code: 'UNKNOWN_COMPONENT',
      section_id: decision.section_id,
      message: `"${String(decision.component)}" geçerli ${BASE_COMPONENT_IDS.length} Base Component kataloğunda yer almıyor.`,
    });
    return violations;
  }

  const slotRecord = decision.slots as Record<string, unknown>;
  if ('clamp_mode' in slotRecord) {
    violations.push({
      code: 'FORBIDDEN_CLAMP_MODE',
      section_id: decision.section_id,
      slot: 'clamp_mode',
      message: 'clamp_mode seçeneği yasaktır; progress bar görsel olarak her zaman %100 sınırında kesilir.',
    });
  }

  const contract = COMPONENT_CONTRACT_MAP[decision.component];

  for (const slot of contract.slots) {
    const provided = slotRecord[slot.name];

    if (slot.required && provided === undefined) {
      violations.push({
        code: 'MISSING_REQUIRED_SLOT',
        section_id: decision.section_id,
        slot: slot.name,
        message: `"${contract.id}" bileşeni için zorunlu "${slot.name}" slotu eksik.`,
      });
      continue;
    }

    if (slot.kind === 'data' && provided !== undefined) {
      violations.push(
        ...validateDataValue(slot.name, provided, decision.section_id),
      );
    }
  }

  if (decision.component === 'ProgressTrackCard' && decision.derived) {
    const { bar_percent, percent, overflow } = decision.derived;
    if (bar_percent < 0 || bar_percent > 100) {
      violations.push({
        code: 'INVALID_BAR_PERCENT',
        section_id: decision.section_id,
        slot: 'bar_percent',
        message: `bar_percent 0..100 aralığında olmalıdır (gelen: ${bar_percent}).`,
      });
    }
    if (percent > 100 && (!overflow || bar_percent !== 100)) {
      violations.push({
        code: 'INVALID_BAR_PERCENT',
        section_id: decision.section_id,
        slot: 'bar_percent',
        message: 'percent > 100 iken overflow=true ve bar_percent=100 olmalıdır.',
      });
    }
  }

  return violations;
}

export interface CatalogValidationResult {
  ok: boolean;
  component_count: number;
  errors: string[];
}

export function validateCatalogContracts(
  contracts: readonly ComponentContract[] = BASE_COMPONENT_CATALOG,
): CatalogValidationResult {
  const errors: string[] = [];

  if (contracts.length !== BASE_COMPONENT_IDS.length) {
    errors.push(
      `Katalog tam ${BASE_COMPONENT_IDS.length} bileşen içermelidir (bulunan: ${contracts.length}).`,
    );
  }

  const seenIds = new Set<string>();
  for (const contract of contracts) {
    if ((contract.id as string) === 'CatalogGapNotice') {
      errors.push('CatalogGapNotice katalogda bir UI bileşeni olarak bulunamaz.');
    }

    if (seenIds.has(contract.id)) {
      errors.push(`Yinelenen bileşen kimliği: ${contract.id}`);
    }
    seenIds.add(contract.id);

    if (!isBaseComponentId(contract.id)) {
      errors.push(`Tanımsız bileşen kimliği: ${contract.id}`);
    }

    if (contract.supported_intents.length === 0) {
      errors.push(`${contract.id}: supported_intents boş olamaz.`);
    }

    if (contract.not_suitable_for.length === 0) {
      errors.push(`${contract.id}: not_suitable_for boş olamaz.`);
    }

    if (contract.slots.length === 0) {
      errors.push(`${contract.id}: slots boş olamaz.`);
    }

    const slotNames = new Set<string>();
    for (const slot of contract.slots) {
      if (slot.name.toLowerCase().includes('clamp_mode')) {
        errors.push(`${contract.id}: yasaklı slot adı tespit edildi (${slot.name}).`);
      }

      if (slotNames.has(slot.name)) {
        errors.push(`${contract.id}: yinelenen slot adı (${slot.name}).`);
      }
      slotNames.add(slot.name);

      if (slot.kind === 'data') {
        const rawSlot = slot as unknown as Record<string, unknown>;
        if ('default' in rawSlot && rawSlot.default !== undefined) {
          errors.push(
            `${contract.id}.${slot.name}: veri (data) slotunda varsayılan değer yasaktır.`,
          );
        }
        if (slot.requires_provenance !== true) {
          errors.push(
            `${contract.id}.${slot.name}: veri (data) slotunda requires_provenance=true zorunludur.`,
          );
        }
      }

      if (slot.kind === 'copy') {
        if (typeof slot.default !== 'string' || slot.default.trim().length === 0) {
          errors.push(
            `${contract.id}.${slot.name}: copy slotu boş olmayan varsayılan metin içermelidir.`,
          );
        }
      }
    }

    if (contract.id === 'ProgressTrackCard') {
      const requiredDerived = ['percent', 'bar_percent', 'overflow'] as const;
      for (const field of requiredDerived) {
        if (!contract.derived_fields?.includes(field)) {
          errors.push(
            `ProgressTrackCard derived_fields içinde "${field}" alanı zorunludur.`,
          );
        }
      }
    }

    const a11y = contract.accessibility;
    if (
      !a11y.landmark_or_role.trim() ||
      !a11y.heading_hierarchy.trim() ||
      a11y.keyboard_support.length === 0 ||
      a11y.aria_requirements.length === 0
    ) {
      errors.push(`${contract.id}: accessibility alanları eksiksiz doldurulmalıdır.`);
    }
  }

  for (const expectedId of BASE_COMPONENT_IDS) {
    if (!seenIds.has(expectedId)) {
      errors.push(`Eksik Base Component: ${expectedId}`);
    }
  }

  return {
    ok: errors.length === 0,
    component_count: contracts.length,
    errors,
  };
}
