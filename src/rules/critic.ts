import { COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import { computeProgressDerived, isBaseComponentId } from '@/orch/validators';
import { BASE_COMPONENT_IDS } from '@/types/contracts';
import type {
  CopySlotSpec,
  CriticIssue,
  CriticOptions,
  CriticReport,
  DataProvenance,
  SectionDecision,
  SectionSelectDecision,
  UnresolvedIssue,
} from '@/types/contracts';

const ALL_PROVENANCES: readonly DataProvenance[] = [
  'user',
  'sample',
  'source',
];

const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

/**
 * Kullanıcıya dönük copy metinlerinde bulunmaması gereken iç sistem/orkestrasyon terimleri.
 */
export const SYSTEM_META_TERMS: readonly string[] = [
  'provenance',
  'bar_percent',
  'clamp_mode',
  'CatalogGapNotice',
  'NO_FIT',
  'SectionDecision',
  'PagePlan',
  'TraceEvent',
  'ComponentContract',
  'SlotSpec',
  'DataValue',
  'ProgressDerived',
  'GeminiNeon',
  'Gemini Neon',
  'orch_mode',
  'criticReport',
  'component_id',
  'slot_budget',
  'system prompt',
  'katalog özeti',
  'JSON şeması',
  'bir dil modeli olarak',
  'yapay zeka modeli olarak',
  'lorem ipsum',
  'TODO',
  'TBD',
  '{{',
  '}}',
];

const CTA_SLOT_PATTERN = /(cta|action)_label$/;
// Yalnızca Türkçede bulunan harfler; tr dışı sayfada görülürse metin çevrilmiş demektir
const TURKISH_ONLY_CHARS = /[ğĞışŞİ]/;
// ponytail: Türkçe sayfada İngilizce copy'yi yaygın İngilizce kelimelerle yakalar; kısa marka adları geçer
const ENGLISH_STOPWORDS = /\b(the|and|of|for|with|your|our|to|information|essential|featured|learn|more|get|started|discover|explore)\b/i;

function normalizeLabel(text: string): string {
  return text.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function matchesSourceLabel(value: string, labels: readonly string[]): boolean {
  const v = normalizeLabel(value);
  return labels.some((label) => {
    const n = normalizeLabel(label);
    return n.length > 0 && (n === v || n.includes(v) || v.includes(n));
  });
}

/** Üretilen etikete kelime örtüşmesi en yüksek gerçek sayfa etiketi (yoksa undefined). */
function closestSourceLabel(value: string, labels: readonly string[]): string | undefined {
  const words = new Set(normalizeLabel(value).split(' '));
  let best: string | undefined;
  let bestScore = 0;
  for (const label of labels) {
    const score = normalizeLabel(label).split(' ').filter((w) => words.has(w)).length;
    if (score > bestScore) {
      best = label;
      bestScore = score;
    }
  }
  return best;
}

function escapeRegex(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findSystemMetaTerms(
  text: string,
  extraTerms: readonly string[] = [],
): string[] {
  const matched: string[] = [];
  const terms =
    extraTerms.length > 0
      ? [...SYSTEM_META_TERMS, ...extraTerms]
      : SYSTEM_META_TERMS;

  for (const term of terms) {
    const trimmed = term.trim();
    if (!trimmed) continue;

    const isSymbolic = /^[^a-zA-Z0-9\p{L}]+$/u.test(trimmed);
    const pattern = isSymbolic
      ? new RegExp(escapeRegex(trimmed), 'iu')
      : new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(trimmed)}(?![\\p{L}\\p{N}_])`, 'iu');

    if (pattern.test(text)) {
      matched.push(trimmed);
    }
  }

  return matched;
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function extractNumericDataValue(raw: unknown): number | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const record = raw as Record<string, unknown>;
  return typeof record.value === 'number' ? record.value : undefined;
}

function checkNoFitSection(
  decision: Extract<SectionDecision, { d: 'NO_FIT' }>,
  issues: CriticIssue[],
  unresolved: UnresolvedIssue[],
): void {
  const raw = decision as unknown as Record<string, unknown>;
  const validMissing =
    Array.isArray(decision.missing) &&
    decision.missing.length > 0 &&
    decision.missing.every(
      (item) => typeof item === 'string' && item.trim().length > 0,
    );
  const validReason =
    typeof decision.reason === 'string' && decision.reason.trim().length > 0;
  const hasForbiddenComponent =
    raw.component !== undefined && raw.component !== null;
  const hasUnexpectedSlots =
    raw.slots !== undefined &&
    typeof raw.slots === 'object' &&
    raw.slots !== null &&
    Object.keys(raw.slots as Record<string, unknown>).length > 0;

  if (
    !validMissing ||
    !validReason ||
    hasForbiddenComponent ||
    hasUnexpectedSlots
  ) {
    const message =
      'NO_FIT bölümü geçerli missing listesi ve reason ile işaretlenmeli, UI bileşeni veya slot taşımamalıdır.';
    issues.push({
      code: 'NO_FIT_PLACEHOLDER_MARKED',
      category: 'structural',
      severity: 'error',
      section_id: decision.section_id,
      repairable: false,
      message,
      details: {
        valid_missing: validMissing,
        valid_reason: validReason,
        has_forbidden_component: hasForbiddenComponent,
        has_unexpected_slots: hasUnexpectedSlots,
      },
    });
    unresolved.push({
      code: 'NO_FIT_PLACEHOLDER_MARKED',
      section_id: decision.section_id,
      message,
      reason: 'catalog_gap',
    });
  }
}

function checkSelectSection(
  decision: SectionSelectDecision,
  options: CriticOptions,
  issues: CriticIssue[],
  unresolved: UnresolvedIssue[],
): void {
  const allowedProvenances = options.allowed_provenances ?? ALL_PROVENANCES;

  if ((decision.component as string) === 'CatalogGapNotice') {
    const message =
      'CatalogGapNotice bir UI bileşeni değildir; boşluklar d: "NO_FIT" ve missing ile işaretlenmelidir.';
    issues.push({
      code: 'NO_FIT_PLACEHOLDER_MARKED',
      category: 'structural',
      severity: 'error',
      section_id: decision.section_id,
      repairable: false,
      message,
    });
    unresolved.push({
      code: 'NO_FIT_PLACEHOLDER_MARKED',
      section_id: decision.section_id,
      message,
      reason: 'catalog_gap',
    });
    return;
  }

  if (!isBaseComponentId(decision.component)) {
    const message = `"${String(decision.component)}" geçerli ${BASE_COMPONENT_IDS.length} Base Component kataloğunda yer almıyor.`;
    issues.push({
      code: 'UNKNOWN_COMPONENT',
      category: 'contract',
      severity: 'error',
      section_id: decision.section_id,
      repairable: false,
      message,
    });
    unresolved.push({
      code: 'UNKNOWN_COMPONENT',
      section_id: decision.section_id,
      message,
      reason: 'catalog_gap',
    });
    return;
  }

  const contract = COMPONENT_CONTRACT_MAP[decision.component];
  const slotMap = (decision.slots ?? {}) as Record<string, unknown>;

  if ('clamp_mode' in slotMap) {
    const message =
      'clamp_mode seçeneği yasaktır; progress bar görsel olarak her zaman %100 ile sınırlıdır.';
    issues.push({
      code: 'OVERFLOW_DISPLAY_RULE',
      category: 'arithmetic',
      severity: 'error',
      section_id: decision.section_id,
      component: decision.component,
      slot: 'clamp_mode',
      repairable: false,
      message,
    });
    unresolved.push({
      code: 'OVERFLOW_DISPLAY_RULE',
      section_id: decision.section_id,
      component: decision.component,
      slot: 'clamp_mode',
      message,
      reason: 'data_issue',
    });
  }

  for (const slot of contract.slots) {
    const rawValue = slotMap[slot.name];

    if (slot.kind === 'copy') {
      const maxChars = slot.max_chars ?? slot.max_length;
      if (rawValue === undefined || rawValue === null) {
        if (slot.required) {
          issues.push({
            code: 'SLOT_BUDGET_LIMIT',
            category: 'structural',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            slot_kind: 'copy',
            repairable: true,
            message: `Zorunlu copy slotu "${slot.name}" boş bırakılamaz.`,
          });
        }
        continue;
      }

      if (typeof rawValue !== 'string') {
        issues.push({
          code: 'SLOT_BUDGET_LIMIT',
          category: 'structural',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `Copy slotu "${slot.name}" metin (string) olmalıdır.`,
        });
        continue;
      }

      const trimmed = rawValue.trim();
      if (slot.required && trimmed.length === 0) {
        issues.push({
          code: 'SLOT_BUDGET_LIMIT',
          category: 'structural',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `Zorunlu copy slotu "${slot.name}" boş string olamaz.`,
        });
      }

      if (maxChars !== undefined && rawValue.length > maxChars) {
        issues.push({
          code: 'SLOT_BUDGET_LIMIT',
          category: 'structural',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `"${slot.name}" slotu ${maxChars} karakter sınırını aşıyor (${rawValue.length} karakter).`,
          details: { actual_chars: rawValue.length, max_chars: maxChars },
        });
      }

      const leakedTerms = findSystemMetaTerms(rawValue, options.extra_meta_terms);
      if (leakedTerms.length > 0) {
        issues.push({
          code: 'NO_SYSTEM_META_TERMS',
          category: 'lexical',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `"${slot.name}" metninde iç sistem/terim sızıntısı tespit edildi: ${leakedTerms.join(', ')}.`,
          details: { matched_terms: leakedTerms },
        });
      }

      const lang = options.content_lang;
      const wrongLanguage = lang
        ? lang.startsWith('tr')
          ? ENGLISH_STOPWORDS.test(rawValue) && !TURKISH_ONLY_CHARS.test(rawValue)
          : TURKISH_ONLY_CHARS.test(rawValue)
        : false;
      if (wrongLanguage) {
        issues.push({
          code: 'COPY_LANGUAGE_MISMATCH',
          category: 'lexical',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `"${slot.name}" metni sayfanın dilinde (${lang}) değil. Metni ${lang} dilinde yeniden yaz.`,
          details: { expected_lang: lang },
        });
      }

      const sourceLabels = options.source_cta_labels;
      if (
        sourceLabels &&
        CTA_SLOT_PATTERN.test(slot.name) &&
        rawValue.trim().length > 0 &&
        !matchesSourceLabel(rawValue, sourceLabels)
      ) {
        issues.push({
          code: 'CTA_NOT_IN_SOURCE',
          category: 'lexical',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'copy',
          repairable: true,
          message: `"${slot.name}" düğmesi ("${rawValue}") sayfada bulunmuyor, uydurulmuş. Sayfadaki şu metinlerden birini kullan: ${sourceLabels.slice(0, 10).map((l) => `"${l}"`).join(', ')}.`,
          details: { suggested_value: closestSourceLabel(rawValue, sourceLabels) },
        });
      }
      continue;
    }

    if (slot.kind === 'data') {
      if (rawValue === undefined || rawValue === null) {
        if (slot.required) {
          const message = `Zorunlu data slotu "${slot.name}" sağlanmadı; uydurma değer eklenmez.`;
          issues.push({
            code: 'MISSING_PROVENANCE',
            category: 'provenance',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            slot_kind: 'data',
            repairable: false,
            message,
          });
          unresolved.push({
            code: 'MISSING_PROVENANCE',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            message,
            reason: 'data_issue',
          });
        }
        continue;
      }

      if (typeof rawValue !== 'object') {
        const message = `"${slot.name}" veri slotu DataValue { value, provenance } nesnesi olmalıdır.`;
        issues.push({
          code: 'MISSING_PROVENANCE',
          category: 'provenance',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'data',
          repairable: false,
          message,
        });
        unresolved.push({
          code: 'MISSING_PROVENANCE',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          message,
          reason: 'provenance_issue',
        });
        continue;
      }

      const record = rawValue as Record<string, unknown>;
      const hasValue = 'value' in record && record.value !== undefined && record.value !== null;
      const prov = record.provenance;

      if (!hasValue || typeof prov !== 'string' || prov.trim().length === 0) {
        const message = `"${slot.name}" veri slotunda value veya provenance eksik.`;
        issues.push({
          code: 'MISSING_PROVENANCE',
          category: 'provenance',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'data',
          repairable: false,
          message,
        });
        unresolved.push({
          code: 'MISSING_PROVENANCE',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          message,
          reason: 'provenance_issue',
        });
        continue;
      }

      const isKnownProv = (ALL_PROVENANCES as readonly string[]).includes(prov);
      const isPolicyAllowed =
        isKnownProv &&
        (allowedProvenances as readonly string[]).includes(prov);

      if (!isPolicyAllowed) {
        const message = `"${slot.name}" slotundaki provenance ("${prov}") bu çalışma politikasında izinli değil.`;
        issues.push({
          code: 'PROVENANCE_NOT_ALLOWED',
          category: 'provenance',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          slot_kind: 'data',
          repairable: false,
          message,
          details: { provenance: prov, allowed: allowedProvenances },
        });
        unresolved.push({
          code: 'PROVENANCE_NOT_ALLOWED',
          section_id: decision.section_id,
          component: decision.component,
          slot: slot.name,
          message,
          reason: 'provenance_issue',
        });
      }

      if (prov === 'source') {
        const citation = record.citation as Record<string, unknown> | undefined;
        const validCitation =
          citation !== undefined &&
          citation !== null &&
          typeof citation === 'object' &&
          typeof citation.url === 'string' &&
          isValidHttpUrl(citation.url) &&
          typeof citation.accessed === 'string' &&
          ISO_DATE_PREFIX_REGEX.test(citation.accessed);

        if (!validCitation) {
          const message = `"${slot.name}" slotunda provenance="source" için geçerli citation: { url, accessed } zorunludur.`;
          issues.push({
            code: 'MISSING_SOURCE_CITATION',
            category: 'provenance',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            slot_kind: 'data',
            repairable: false,
            message,
          });
          unresolved.push({
            code: 'MISSING_SOURCE_CITATION',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            message,
            reason: 'citation_issue',
          });
        }
      }

      // Data dizi öğe bütçesi kontrolü (veri değiştirilmez, unresolved'a raporlanır)
      if (Array.isArray(record.value)) {
        const itemCount = record.value.length;
        if (slot.max_items !== undefined && itemCount > slot.max_items) {
          const message = `"${slot.name}" veri slotu en fazla ${slot.max_items} öğe alabilir (gelen: ${itemCount}).`;
          issues.push({
            code: 'SLOT_BUDGET_LIMIT',
            category: 'structural',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            slot_kind: 'data',
            repairable: false,
            message,
            details: { actual_items: itemCount, max_items: slot.max_items },
          });
          unresolved.push({
            code: 'SLOT_BUDGET_LIMIT',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            message,
            reason: 'data_issue',
          });
        }

        if (slot.min_items !== undefined && itemCount < slot.min_items) {
          const message = `"${slot.name}" veri slotu en az ${slot.min_items} öğe içermelidir (gelen: ${itemCount}).`;
          issues.push({
            code: 'SLOT_BUDGET_LIMIT',
            category: 'structural',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            slot_kind: 'data',
            repairable: false,
            message,
            details: { actual_items: itemCount, min_items: slot.min_items },
          });
          unresolved.push({
            code: 'SLOT_BUDGET_LIMIT',
            section_id: decision.section_id,
            component: decision.component,
            slot: slot.name,
            message,
            reason: 'data_issue',
          });
        }
      }
    }
  }

  // Aritmetik kurallar: ProgressTrackCard
  if (decision.component === 'ProgressTrackCard') {
    const current = extractNumericDataValue(slotMap.current);
    const target = extractNumericDataValue(slotMap.target);

    if (current !== undefined && (!Number.isFinite(current) || current < 0)) {
      const message = `ProgressTrackCard "current" metriği negatif veya geçersiz olamaz (gelen: ${current}).`;
      issues.push({
        code: 'NON_NEGATIVE_METRICS',
        category: 'arithmetic',
        severity: 'error',
        section_id: decision.section_id,
        component: decision.component,
        slot: 'current',
        slot_kind: 'data',
        repairable: false,
        message,
      });
      unresolved.push({
        code: 'NON_NEGATIVE_METRICS',
        section_id: decision.section_id,
        component: decision.component,
        slot: 'current',
        message,
        reason: 'data_issue',
      });
    }

    if (target !== undefined && (!Number.isFinite(target) || target <= 0)) {
      const message = `ProgressTrackCard "target" metriği sıfırdan büyük olmalıdır (gelen: ${target}).`;
      issues.push({
        code: 'NON_NEGATIVE_METRICS',
        category: 'arithmetic',
        severity: 'error',
        section_id: decision.section_id,
        component: decision.component,
        slot: 'target',
        slot_kind: 'data',
        repairable: false,
        message,
      });
      unresolved.push({
        code: 'NON_NEGATIVE_METRICS',
        section_id: decision.section_id,
        component: decision.component,
        slot: 'target',
        message,
        reason: 'data_issue',
      });
    }

    if (
      current !== undefined &&
      target !== undefined &&
      Number.isFinite(current) &&
      Number.isFinite(target) &&
      current >= 0 &&
      target > 0
    ) {
      const expected = computeProgressDerived(current, target);
      const actual = decision.derived;

      if (
        !actual ||
        actual.percent !== expected.percent ||
        actual.bar_percent !== expected.bar_percent ||
        actual.overflow !== expected.overflow ||
        actual.overflow_amount !== expected.overflow_amount ||
        actual.overflow_percent !== expected.overflow_percent
      ) {
        issues.push({
          code: 'DERIVED_PERCENT_MATCH',
          category: 'arithmetic',
          severity: 'error',
          section_id: decision.section_id,
          component: decision.component,
          slot: 'derived',
          repairable: false,
          message: `ProgressTrackCard türetilmiş değerleri beklenen hesapla eşleşmiyor (beklenen percent=${expected.percent}, bar_percent=${expected.bar_percent}, overflow=${expected.overflow}).`,
          details: { expected, actual },
        });
      }

      if (actual) {
        if (actual.bar_percent < 0 || actual.bar_percent > 100) {
          issues.push({
            code: 'OVERFLOW_DISPLAY_RULE',
            category: 'arithmetic',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: 'bar_percent',
            repairable: false,
            message: `bar_percent her zaman 0..100 arasında olmalıdır (gelen: ${actual.bar_percent}).`,
          });
        }

        if (current > target) {
          if (!actual.overflow || actual.bar_percent !== 100 || actual.percent <= 100) {
            issues.push({
              code: 'OVERFLOW_DISPLAY_RULE',
              category: 'arithmetic',
              severity: 'error',
              section_id: decision.section_id,
              component: decision.component,
              slot: 'derived',
              repairable: false,
              message:
                'Taşma (current > target) durumunda bar_percent=100, overflow=true ve percent > 100 korunmalıdır.',
            });
          }

          const badgeLabel = slotMap.overflow_badge_label;
          if (typeof badgeLabel !== 'string' || badgeLabel.trim().length === 0) {
            issues.push({
              code: 'OVERFLOW_DISPLAY_RULE',
              category: 'arithmetic',
              severity: 'error',
              section_id: decision.section_id,
              component: decision.component,
              slot: 'overflow_badge_label',
              slot_kind: 'copy',
              repairable: true,
              message:
                'Taşma durumunda overflow_badge_label metni boş bırakılamaz.',
            });
          }
        } else if (actual.overflow) {
          issues.push({
            code: 'OVERFLOW_DISPLAY_RULE',
            category: 'arithmetic',
            severity: 'error',
            section_id: decision.section_id,
            component: decision.component,
            slot: 'derived',
            repairable: false,
            message: 'current <= target iken overflow true olamaz.',
          });
        }
      }
    }
  }

  // Aritmetik kurallar: MetricTileGrid negatif olmayan metrik kontrolü
  if (decision.component === 'MetricTileGrid') {
    const metricsRaw = slotMap.metrics;
    if (typeof metricsRaw === 'object' && metricsRaw !== null) {
      const valueList = (metricsRaw as Record<string, unknown>).value;
      if (Array.isArray(valueList)) {
        for (let idx = 0; idx < valueList.length; idx += 1) {
          const item = valueList[idx];
          if (typeof item === 'object' && item !== null) {
            const metricVal = (item as Record<string, unknown>).value;
            if (
              typeof metricVal === 'number' &&
              (!Number.isFinite(metricVal) || metricVal < 0)
            ) {
              const message = `MetricTileGrid metrics[${idx}].value negatif veya geçersiz olamaz (gelen: ${metricVal}).`;
              issues.push({
                code: 'NON_NEGATIVE_METRICS',
                category: 'arithmetic',
                severity: 'error',
                section_id: decision.section_id,
                component: decision.component,
                slot: 'metrics',
                slot_kind: 'data',
                repairable: false,
                message,
                details: { index: idx, value: metricVal },
              });
              unresolved.push({
                code: 'NON_NEGATIVE_METRICS',
                section_id: decision.section_id,
                component: decision.component,
                slot: 'metrics',
                message,
                reason: 'data_issue',
              });
            }
          }
        }
      }
    }
  }
}

/**
 * Tek bir SectionDecision üzerinde deterministik denetleyiciyi çalıştırır.
 * Veri (data) slotlarına asla dokunmaz.
 */
export function critiqueSection(
  decision: SectionDecision,
  options: CriticOptions = {},
): CriticReport {
  return critiqueSections([decision], options);
}

/**
 * Birden fazla SectionDecision (tam sayfa veya tekil bölüm) üzerinde
 * yapısal, aritmetik, sözlüksel ve provenance kurallarını deterministik olarak denetler.
 * Veri (data) slotlarına asla dokunmaz.
 */
export function critiqueSections(
  sections: readonly SectionDecision[],
  options: CriticOptions = {},
): CriticReport {
  const issues: CriticIssue[] = [];
  const unresolved: UnresolvedIssue[] = [];

  for (let i = 0; i < sections.length; i += 1) {
    const current = sections[i]!;

    if (current.d === 'NO_FIT') {
      checkNoFitSection(current, issues, unresolved);
    } else {
      checkSelectSection(current, options, issues, unresolved);
    }

    if (i > 0) {
      const prev = sections[i - 1]!;
      if (
        prev.d === 'SELECT' &&
        current.d === 'SELECT' &&
        prev.component === current.component
      ) {
        const message = `Ardışık iki bölümde aynı bileşen (${current.component}) tekrar kullanıldı.`;
        issues.push({
          code: 'NO_CONSECUTIVE_DUPLICATE',
          category: 'structural',
          severity: 'warning',
          section_id: current.section_id,
          component: current.component,
          repairable: false,
          message,
          details: {
            previous_section_id: prev.section_id,
            component: current.component,
          },
        });
        unresolved.push({
          code: 'NO_CONSECUTIVE_DUPLICATE',
          section_id: current.section_id,
          component: current.component,
          message,
          reason: 'structural_warning',
        });
      }
    }
  }

  const error_count = issues.filter((issue) => issue.severity === 'error').length;
  const warning_count = issues.filter(
    (issue) => issue.severity === 'warning',
  ).length;

  return {
    passed: error_count === 0,
    error_count,
    warning_count,
    issues,
    unresolved,
    checked_sections: sections.length,
    checked_at: new Date().toISOString(),
  };
}

/**
 * Yalnızca onarılabilir copy slot ihlallerini döndürür.
 * Data slotlarına ilişkin ihlaller kesinlikle onarım kapsamına alınmaz.
 */
export function getRepairableCopyIssues(report: CriticReport): CriticIssue[] {
  return report.issues.filter(
    (issue) =>
      issue.repairable &&
      issue.slot_kind === 'copy' &&
      typeof issue.slot === 'string',
  );
}

/**
 * 2 onarım turu sonunda hâlâ geçemeyen required: true copy slotlarını
 * sözleşmedeki default metne çeker (asla boş stringe düşürmez).
 * Data slotlarına kesinlikle dokunmaz.
 */
export function applyRequiredCopyFallback(
  decision: SectionSelectDecision,
  issues: readonly CriticIssue[],
): {
  reverted_slots: string[];
} {
  if (!isBaseComponentId(decision.component)) {
    return { reverted_slots: [] };
  }

  const contract = COMPONENT_CONTRACT_MAP[decision.component];
  const failingCopySlotNames = new Set(
    issues
      .filter((i) => i.slot_kind === 'copy' && typeof i.slot === 'string')
      .map((i) => i.slot!),
  );
  const suggestedValues = new Map<string, string>();
  for (const i of issues) {
    const v = (i.details as Record<string, unknown> | undefined)?.suggested_value;
    if (typeof i.slot === 'string' && typeof v === 'string') suggestedValues.set(i.slot, v);
  }

  const reverted_slots: string[] = [];

  for (const slot of contract.slots) {
    if (slot.kind !== 'copy') continue;

    const copySlot: CopySlotSpec = slot;
    const currentValue = decision.slots[copySlot.name];
    const isEmpty =
      typeof currentValue !== 'string' || currentValue.trim().length === 0;
    const isFailing = failingCopySlotNames.has(copySlot.name);

    const suggested = suggestedValues.get(copySlot.name);
    if (suggested && isFailing) {
      decision.slots[copySlot.name] = suggested;
      reverted_slots.push(copySlot.name);
    } else if (copySlot.required && (isFailing || isEmpty)) {
      decision.slots[copySlot.name] = copySlot.default;
      reverted_slots.push(copySlot.name);
    } else if (!copySlot.required && isFailing) {
      // İsteğe bağlı copy slotu da sistem terimi veya karakter sınırı ihlalindeyse
      // güvenli sözleşme varsayılanına çekilir; data slotlarına hiç dokunulmaz.
      decision.slots[copySlot.name] = copySlot.default;
      reverted_slots.push(copySlot.name);
    }
  }

  return { reverted_slots };
}
