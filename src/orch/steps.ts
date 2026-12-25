import { BASE_COMPONENT_CATALOG, COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import { formatCatalogSummaryForPrompt } from '@/catalog/summary';
import {
  createDefaultDecisionAdapter,
  createDefaultRepairAdapter,
} from '@/orch/adapters/gemini-neon';
import { createDefaultOrchConfig } from '@/orch/config';
import { computeProgressDerived, isBaseComponentId } from '@/orch/validators';
import {
  applyRequiredCopyFallback,
  critiqueSection,
  getRepairableCopyIssues,
} from '@/rules/critic';
import type {
  CriticOptions,
  DecisionAdapter,
  OrchConfig,
  OrchStepContext,
  OrchStepDefinition,
  OrchStepName,
  OrchStepOutcome,
  PlanMode,
  RepairAdapter,
  SectionDecision,
  ShortlistCandidate,
  SlotValueMap,
  TraceEvent,
  TraceEventType,
} from '@/types/contracts';

let traceCounter = 0;

export function createTraceEvent<TPayload = Record<string, unknown>>(params: {
  type: TraceEventType;
  step: OrchStepName;
  message: string;
  section_id?: string;
  component?: TraceEvent['component'];
  model?: string;
  duration_ms?: number;
  payload?: TPayload;
}): TraceEvent<TPayload> {
  traceCounter += 1;
  return {
    id: `tr_${traceCounter}`,
    type: params.type,
    step: params.step,
    timestamp: new Date().toISOString(),
    section_id: params.section_id,
    component: params.component,
    model: params.model,
    duration_ms: params.duration_ms,
    message: params.message,
    payload: params.payload,
  };
}

function recordTrace<
  TPayload extends Record<string, unknown> = Record<string, unknown>,
>(
  context: OrchStepContext,
  params: Parameters<typeof createTraceEvent<TPayload>>[0],
): TraceEvent<TPayload> {
  const event = createTraceEvent(params);
  context.trace.push(event);
  context.on_trace?.(event);
  return event;
}

function tokenizeTurkish(text: string): string[] {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

export function buildShortlistCandidates(
  intent: string,
  limit = 4,
): ShortlistCandidate[] {
  const intentTokens = new Set(tokenizeTurkish(intent));
  const scored: ShortlistCandidate[] = [];
  // Site analizi bulguya uygun bileşenleri adıyla önerdiyse onlar öne geçer
  const hinted = new Set(
    (intent.match(/bileşen adayları:\s*([A-Za-z, ]+)/)?.[1] ?? '')
      .split(',')
      .map((s) => s.trim()),
  );

  for (const contract of BASE_COMPONENT_CATALOG) {
    const matchedIntents: string[] = [];
    let score = hinted.has(contract.id) ? 100 : 0;
    if (score > 0) matchedIntents.push('site analizi önerisi');

    for (const supported of contract.supported_intents) {
      const tokens = tokenizeTurkish(supported);
      const overlap = tokens.filter((t) => intentTokens.has(t)).length;
      if (overlap > 0) {
        score += overlap;
        matchedIntents.push(supported);
      }
    }

    if (score > 0) {
      scored.push({
        component: contract.id,
        score,
        matched_intents: matchedIntents,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

function toNoFitInvalidComponent(
  sectionId: string,
  intent: string,
  attemptedComponent: string,
): Extract<SectionDecision, { d: 'NO_FIT' }> {
  const missingLabel = attemptedComponent.trim() || 'unknown_component';
  return {
    section_id: sectionId,
    intent,
    d: 'NO_FIT',
    missing: [missingLabel],
    reason: `Katalog dışı bileşen ("${missingLabel}") düzeltme denemesinde de geçerli bir Base Component ile eşleşmedi.`,
  };
}

const shortlistStep: OrchStepDefinition = {
  name: 'shortlist',
  description: 'Katalogdan intent ile en ilişkili aday bileşenleri daraltır.',
  uses_model_adapter: false,
  emits: ['shortlist'],
  async run(context): Promise<OrchStepOutcome> {
    const shortlist = buildShortlistCandidates(context.intent);
    context.shortlist = shortlist;
    recordTrace(context, {
      type: 'shortlist',
      step: 'shortlist',
      section_id: context.section_id,
      message: `${shortlist.length} aday bileşen belirlendi.`,
      payload: {
        candidates: shortlist.map((c) => c.component),
        scored_candidates: shortlist.map((c) => ({
          component: c.component,
          score: c.score,
          matched_intents: c.matched_intents.slice(0, 2),
        })),
      },
    });

    return {
      step: 'shortlist',
      next_step: 'select',
      context,
    };
  },
};

const selectStep: OrchStepDefinition = {
  name: 'select',
  description:
    'Varsayılan Gemini Neon karar adaptörü ile SELECT veya NO_FIT kararı verir; geçersiz component_id gelirse katalogla doğrular, en fazla 1 kez düzeltme ister, yine geçersizse NO_FIT işaretler.',
  uses_model_adapter: true,
  emits: ['select', 'violation', 'repair', 'no_fit'],
  async run(context): Promise<OrchStepOutcome> {
    const catalogSummaryText = formatCatalogSummaryForPrompt();
    const startedAt = Date.now();
    const result = await context.decision_adapter.decide({
      section_id: context.section_id,
      intent: context.intent,
      mode: context.mode,
      catalog_summary_text: catalogSummaryText,
      shortlist: context.shortlist,
      user_data: context.user_data,
    });

    let decision = result.decision;
    const duration_ms = Date.now() - startedAt;

    if (decision.d === 'NO_FIT') {
      context.decision = decision;
      recordTrace(context, {
        type: 'select',
        step: 'select',
        section_id: context.section_id,
        model: result.model,
        duration_ms,
        message: 'Karar adaptörü NO_FIT döndürdü.',
        payload: { d: 'NO_FIT', missing: decision.missing },
      });
      return {
        step: 'select',
        next_step: 'no_fit',
        context,
      };
    }

    // Katalog doğrulaması: geçersiz component_id ise en fazla 1 kez düzeltme iste
    if (!isBaseComponentId(decision.component)) {
      const invalidId = String(decision.component);
      recordTrace(context, {
        type: 'violation',
        step: 'select',
        section_id: context.section_id,
        model: result.model,
        message: `Geçersiz component_id ("${invalidId}") tespit edildi; en fazla 1 düzeltme denemesi başlatılıyor.`,
        payload: { code: 'UNKNOWN_COMPONENT', invalid_component: invalidId },
      });

      const maxRetries = context.config.max_invalid_component_retries ?? 1;
      if (context.invalid_component_retries < maxRetries) {
        context.invalid_component_retries += 1;
        const repairStart = Date.now();
        const repaired = await context.repair_adapter.repair({
          section_id: context.section_id,
          intent: context.intent,
          previous_decision: decision,
          violations: [
            {
              code: 'UNKNOWN_COMPONENT',
              category: 'contract',
              severity: 'error',
              section_id: context.section_id,
              message: `"${invalidId}" ${BASE_COMPONENT_CATALOG.length} Base Component kataloğunda yer almıyor. Geçerli bir BaseComponentId seçin veya NO_FIT + missing döndürün.`,
            },
          ],
          catalog_summary_text: catalogSummaryText,
          attempt: context.invalid_component_retries,
          target_scope: 'invalid_component',
        });

        recordTrace(context, {
          type: 'repair',
          step: 'select',
          section_id: context.section_id,
          component:
            repaired.decision.d === 'SELECT' &&
            isBaseComponentId(repaired.decision.component)
              ? repaired.decision.component
              : undefined,
          model: repaired.model,
          duration_ms: Date.now() - repairStart,
          message: 'Geçersiz component_id için düzeltme denemesi tamamlandı.',
          payload: {
            attempt: context.invalid_component_retries,
            target_scope: 'invalid_component',
            resulting_decision: repaired.decision.d,
          },
        });

        decision = repaired.decision;
      }

      if (decision.d === 'NO_FIT') {
        context.decision = decision;
        return {
          step: 'select',
          next_step: 'no_fit',
          context,
        };
      }

      if (!isBaseComponentId(decision.component)) {
        const stillInvalidId = String(decision.component);
        recordTrace(context, {
          type: 'violation',
          step: 'select',
          section_id: context.section_id,
          message: `Düzeltme sonrası component_id ("${stillInvalidId}") hâlâ geçersiz; bölüm NO_FIT olarak işaretlendi.`,
          payload: {
            code: 'UNKNOWN_COMPONENT',
            invalid_component: stillInvalidId,
          },
        });
        context.decision = toNoFitInvalidComponent(
          context.section_id,
          context.intent,
          stillInvalidId || invalidId,
        );
        return {
          step: 'select',
          next_step: 'no_fit',
          context,
        };
      }
    }

    context.decision = decision;
    recordTrace(context, {
      type: 'select',
      step: 'select',
      section_id: context.section_id,
      component: decision.component,
      model: result.model,
      duration_ms,
      message: `${decision.component} bileşeni seçildi.`,
    });

    return {
      step: 'select',
      next_step: 'fill',
      context,
    };
  },
};

const fillStep: OrchStepDefinition = {
  name: 'fill',
  description:
    'Copy/config varsayılanlarını uygular, data slotlarını yalnızca sağlanan bağlamdan değiştirilmeden bağlar (asla uydurma değer eklemez) ve ProgressDerived alanlarını hesaplar.',
  uses_model_adapter: false,
  emits: ['fill'],
  async run(context): Promise<OrchStepOutcome> {
    const decision = context.decision;
    if (
      !decision ||
      decision.d !== 'SELECT' ||
      !isBaseComponentId(decision.component)
    ) {
      return {
        step: 'fill',
        next_step: 'check',
        context,
      };
    }

    const contract = COMPONENT_CONTRACT_MAP[decision.component];
    const incomingSlots = (decision.slots ?? {}) as Record<string, unknown>;
    const nextSlots: Record<string, unknown> = {};

    // Yasaklı clamp_mode modelden geldiyse critic yakalasın diye koru (fill kendi eklemez)
    if ('clamp_mode' in incomingSlots) {
      nextSlots.clamp_mode = incomingSlots.clamp_mode;
    }

    for (const slot of contract.slots) {
      if (slot.kind === 'copy') {
        const providedCopy = incomingSlots[slot.name];
        nextSlots[slot.name] =
          providedCopy !== undefined ? providedCopy : slot.default;
      } else if (slot.kind === 'config') {
        const providedConfig = incomingSlots[slot.name];
        if (providedConfig !== undefined) {
          nextSlots[slot.name] = providedConfig;
        } else if (slot.default !== undefined) {
          nextSlots[slot.name] = slot.default;
        }
      } else if (slot.kind === 'data') {
        // KURAL 1: data slotları YALNIZCA sağlanan bağlamdan (context.user_data) gelir;
        // modelin uydurduğu data slotları kabul edilmez ve asla varsayılan değer eklenmez.
        if (
          context.user_data &&
          Object.prototype.hasOwnProperty.call(context.user_data, slot.name) &&
          context.user_data[slot.name] !== undefined
        ) {
          nextSlots[slot.name] = context.user_data[slot.name];
        }
      }
    }

    decision.slots = nextSlots as SlotValueMap;

    if (decision.component === 'ProgressTrackCard') {
      const currentRaw = nextSlots.current as Record<string, unknown> | undefined;
      const targetRaw = nextSlots.target as Record<string, unknown> | undefined;
      const currentVal =
        currentRaw && typeof currentRaw === 'object'
          ? currentRaw.value
          : undefined;
      const targetVal =
        targetRaw && typeof targetRaw === 'object' ? targetRaw.value : undefined;

      if (
        typeof currentVal === 'number' &&
        typeof targetVal === 'number' &&
        Number.isFinite(currentVal) &&
        Number.isFinite(targetVal) &&
        currentVal >= 0 &&
        targetVal > 0
      ) {
        decision.derived = computeProgressDerived(currentVal, targetVal);
      }
    }

    recordTrace(context, {
      type: 'fill',
      step: 'fill',
      section_id: context.section_id,
      component: decision.component,
      message:
        'Copy/config varsayılanları, bağlam data slotları ve türetilmiş alanlar uygulandı.',
      payload: {
        filled_slots: Object.keys(nextSlots),
        derived: decision.derived,
      },
    });

    return {
      step: 'fill',
      next_step: 'check',
      context,
    };
  },
};

const checkStep: OrchStepDefinition = {
  name: 'check',
  description:
    'Deterministik critic ile yapısal, aritmetik, sözlüksel ve provenance kurallarını denetler.',
  uses_model_adapter: false,
  emits: ['check', 'violation'],
  async run(context): Promise<OrchStepOutcome> {
    if (!context.decision) {
      return {
        step: 'check',
        next_step: 'fallback',
        context,
      };
    }

    const criticOptions: CriticOptions = {
      orch_mode: context.config.mode,
      allowed_provenances: context.config.allowed_provenances,
      ...context.critic_options,
    };

    const report = critiqueSection(context.decision, criticOptions);
    context.violations = report.issues;
    context.unresolved = report.unresolved;

    recordTrace(context, {
      type: 'check',
      step: 'check',
      section_id: context.section_id,
      component:
        context.decision.d === 'SELECT'
          ? context.decision.component
          : undefined,
      message:
        report.issues.length === 0
          ? 'Critic doğrulaması başarıyla geçti.'
          : `${report.issues.length} critic ihlali tespit edildi.`,
      payload: {
        error_count: report.error_count,
        warning_count: report.warning_count,
        unresolved_count: report.unresolved.length,
      },
    });

    for (const issue of report.issues) {
      recordTrace(context, {
        type: 'violation',
        step: 'check',
        section_id: context.section_id,
        component: issue.component,
        message: issue.message,
        payload: {
          code: issue.code,
          category: issue.category,
          severity: issue.severity,
          slot: issue.slot,
          slot_kind: issue.slot_kind,
          repairable: issue.repairable,
        },
      });
    }

    if (context.decision.d === 'NO_FIT') {
      return {
        step: 'check',
        next_step: 'no_fit',
        context,
      };
    }

    const repairableCopyIssues = getRepairableCopyIssues(report);
    if (repairableCopyIssues.length === 0) {
      // Data/provenance sorunları unresolved listesinde kalır; data slotlarına dokunulmaz.
      return {
        step: 'check',
        next_step: 'done',
        context,
      };
    }

    const maxCopyRepairs = Math.min(2, context.config.max_repair_attempts);
    if (context.repair_attempts < maxCopyRepairs) {
      return {
        step: 'check',
        next_step: 'repair',
        context,
      };
    }

    return {
      step: 'check',
      next_step: 'fallback',
      context,
    };
  },
};

const repairStep: OrchStepDefinition = {
  name: 'repair',
  description:
    'Varsayılan Gemini Neon onarım adaptörü ile en fazla 2 tur boyunca yalnızca ihlal eden copy slotlarını onarır; data slotlarına asla dokunmaz.',
  uses_model_adapter: true,
  emits: ['repair'],
  async run(context): Promise<OrchStepOutcome> {
    const decision = context.decision;
    if (
      !decision ||
      decision.d !== 'SELECT' ||
      !isBaseComponentId(decision.component)
    ) {
      return {
        step: 'repair',
        next_step: 'fallback',
        context,
      };
    }

    context.repair_attempts += 1;
    const contract = COMPONENT_CONTRACT_MAP[decision.component];
    const copySlotNames = new Set(
      contract.slots.filter((s) => s.kind === 'copy').map((s) => s.name),
    );

    // Yalnızca ihlal eden copy slotlarını grupla
    const violationsBySlot = new Map<string, typeof context.violations>();
    for (const violation of context.violations) {
      if (
        violation.repairable &&
        violation.slot_kind === 'copy' &&
        violation.slot &&
        copySlotNames.has(violation.slot)
      ) {
        const list = violationsBySlot.get(violation.slot) ?? [];
        list.push(violation);
        violationsBySlot.set(violation.slot, list);
      }
    }

    const catalogSummaryText = formatCatalogSummaryForPrompt();

    for (const [slotName, slotViolations] of violationsBySlot.entries()) {
      const startedAt = Date.now();
      const repaired = await context.repair_adapter.repair({
        section_id: context.section_id,
        intent: context.intent,
        previous_decision: decision,
        violations: slotViolations,
        catalog_summary_text: catalogSummaryText,
        attempt: context.repair_attempts,
        target_scope: 'copy_slot',
        target_slot: slotName,
      });

      const candidateCopy =
        repaired.repaired_copy_value ??
        (repaired.decision.d === 'SELECT' &&
        typeof repaired.decision.slots[slotName] === 'string'
          ? (repaired.decision.slots[slotName] as string)
          : undefined);

      if (typeof candidateCopy === 'string') {
        decision.slots[slotName] = candidateCopy;
      }

      recordTrace(context, {
        type: 'repair',
        step: 'repair',
        section_id: context.section_id,
        component: decision.component,
        model: repaired.model,
        duration_ms: Date.now() - startedAt,
        message: `Hedefli copy onarım turu #${context.repair_attempts} ("${slotName}") tamamlandı.`,
        payload: {
          attempt: context.repair_attempts,
          target_slot: slotName,
          target_scope: 'copy_slot',
        },
      });
    }

    return {
      step: 'repair',
      next_step: 'check',
      context,
    };
  },
};

const fallbackStep: OrchStepDefinition = {
  name: 'fallback',
  description:
    '2 onarım turu sonunda hâlâ geçemeyen required copy slotlarını sözleşmedeki default metne çeker (asla boş stringe düşürmez) ve data slotlarına dokunmaz.',
  uses_model_adapter: false,
  emits: ['fallback', 'check'],
  async run(context): Promise<OrchStepOutcome> {
    const decision = context.decision;

    if (!decision) {
      context.decision = {
        section_id: context.section_id,
        intent: context.intent,
        d: 'NO_FIT',
        missing: ['unresolved_decision'],
        reason: 'Karar üretilemedi; güvenli NO_FIT geri dönüşü uygulandı.',
      };
      recordTrace(context, {
        type: 'fallback',
        step: 'fallback',
        section_id: context.section_id,
        message: 'Eksik karar için NO_FIT geri dönüşü uygulandı.',
      });
      return {
        step: 'fallback',
        next_step: 'no_fit',
        context,
      };
    }

    if (decision.d === 'SELECT' && isBaseComponentId(decision.component)) {
      const criticOptions: CriticOptions = {
        orch_mode: context.config.mode,
        allowed_provenances: context.config.allowed_provenances,
        ...context.critic_options,
      };

      const preReport = critiqueSection(decision, criticOptions);
      const { reverted_slots } = applyRequiredCopyFallback(
        decision,
        preReport.issues,
      );

      recordTrace(context, {
        type: 'fallback',
        step: 'fallback',
        section_id: context.section_id,
        component: decision.component,
        message:
          reverted_slots.length > 0
            ? `2 onarım turu sonunda geçemeyen copy slotları sözleşme varsayılanına çekildi: ${reverted_slots.join(', ')}.`
            : 'Copy fallback tamamlandı.',
        payload: {
          reverted_slots,
          data_slots_untouched: true,
        },
      });

      // Fallback sonrası nihai critic doğrulaması
      const postReport = critiqueSection(decision, criticOptions);
      context.violations = postReport.issues;
      context.unresolved = postReport.unresolved;

      recordTrace(context, {
        type: 'check',
        step: 'fallback',
        section_id: context.section_id,
        component: decision.component,
        message:
          postReport.issues.length === 0
            ? 'Fallback sonrası critic doğrulaması geçti.'
            : `Fallback sonrası ${postReport.unresolved.length} çözümlenmemiş kayıt kaldı.`,
        payload: {
          error_count: postReport.error_count,
          warning_count: postReport.warning_count,
          unresolved_count: postReport.unresolved.length,
        },
      });

      return {
        step: 'fallback',
        next_step: 'done',
        context,
      };
    }

    // Geçersiz bileşen kalmışsa güvenli NO_FIT'e dön
    context.decision = toNoFitInvalidComponent(
      context.section_id,
      context.intent,
      decision.d === 'SELECT' ? String(decision.component) : 'unknown_component',
    );
    recordTrace(context, {
      type: 'fallback',
      step: 'fallback',
      section_id: context.section_id,
      message: 'Geçersiz bileşen için güvenli NO_FIT geri dönüşü uygulandı.',
      payload: { missing: context.decision.missing },
    });

    return {
      step: 'fallback',
      next_step: 'no_fit',
      context,
    };
  },
};

const noFitStep: OrchStepDefinition = {
  name: 'no_fit',
  description:
    'Katalog boşluğu kararını (d: "NO_FIT", missing) kesinleştirir ve izleme kaydını kapatır.',
  uses_model_adapter: false,
  emits: ['no_fit'],
  async run(context): Promise<OrchStepOutcome> {
    if (!context.decision || context.decision.d !== 'NO_FIT') {
      context.decision = {
        section_id: context.section_id,
        intent: context.intent,
        d: 'NO_FIT',
        missing: ['unspecified_capability'],
        reason: 'Katalogda uygun bileşen bulunamadı.',
      };
    } else if (
      !Array.isArray(context.decision.missing) ||
      context.decision.missing.length === 0
    ) {
      context.decision.missing = ['unspecified_capability'];
    }

    recordTrace(context, {
      type: 'no_fit',
      step: 'no_fit',
      section_id: context.section_id,
      message: 'NO_FIT katalog boşluğu kararı kesinleştirildi.',
      payload: { missing: context.decision.missing },
    });

    return {
      step: 'no_fit',
      next_step: 'done',
      context,
    };
  },
};

export const ORCH_STEP_REGISTRY: Readonly<
  Record<OrchStepName, OrchStepDefinition>
> = {
  shortlist: shortlistStep,
  select: selectStep,
  fill: fillStep,
  check: checkStep,
  repair: repairStep,
  fallback: fallbackStep,
  no_fit: noFitStep,
};

export const ORCH_STEP_ORDER: readonly OrchStepName[] = [
  'shortlist',
  'select',
  'fill',
  'check',
  'repair',
  'fallback',
  'no_fit',
];

export interface CreateOrchContextParams {
  plan_id: string;
  section_id: string;
  intent: string;
  mode: PlanMode;
  config?: Partial<OrchConfig>;
  user_data?: Record<string, unknown>;
  critic_options?: CriticOptions;
  on_trace?: (event: TraceEvent) => void;
  decision_adapter?: DecisionAdapter;
  repair_adapter?: RepairAdapter;
}

export function createOrchContext(
  params: CreateOrchContextParams,
): OrchStepContext {
  const config = createDefaultOrchConfig(params.config);
  return {
    plan_id: params.plan_id,
    section_id: params.section_id,
    intent: params.intent,
    mode: params.mode,
    config,
    shortlist: [],
    violations: [],
    unresolved: [],
    repair_attempts: 0,
    invalid_component_retries: 0,
    trace: [],
    user_data: params.user_data,
    critic_options: params.critic_options,
    on_trace: params.on_trace,
    decision_adapter:
      params.decision_adapter ?? createDefaultDecisionAdapter(config.adapter),
    repair_adapter:
      params.repair_adapter ?? createDefaultRepairAdapter(config.adapter),
  };
}

export async function runOrchSection(
  context: OrchStepContext,
  maxTransitions = 24,
): Promise<OrchStepContext> {
  let currentStep: OrchStepName | 'done' = 'shortlist';
  let transitions = 0;

  while (currentStep !== 'done') {
    transitions += 1;
    if (transitions > maxTransitions) {
      throw new Error(
        `Orch adım döngüsü üst sınırı (${maxTransitions}) aşıldı.`,
      );
    }

    const stepDef: OrchStepDefinition = ORCH_STEP_REGISTRY[currentStep];
    const outcome: OrchStepOutcome = await stepDef.run(context);
    currentStep = outcome.next_step;
  }

  return context;
}
