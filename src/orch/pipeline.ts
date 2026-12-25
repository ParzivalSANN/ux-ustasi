import { createDefaultOrchConfig } from '@/orch/config';
import {
  createOrchContext,
  createTraceEvent,
  runOrchSection,
} from '@/orch/steps';
import { critiqueSections } from '@/rules/critic';
import type {
  CriticOptions,
  CriticReport,
  DataProvenance,
  DecisionAdapter,
  OrchConfig,
  OrchMode,
  PagePlan,
  PageStatus,
  PlanMode,
  RepairAdapter,
  SectionDecision,
  TraceEvent,
} from '@/types/contracts';

export interface SectionPlanInput {
  section_id?: string;
  intent: string;
  data?: Record<string, unknown>;
}

export interface GeneratePageInput {
  intent: string;
  mode?: PlanMode;
  orch_mode?: OrchMode;
  sections?: SectionPlanInput[];
  data?: Record<string, unknown>;
  allowed_provenances?: readonly DataProvenance[];
  /** Hedef sayfa bağlamı: dil ve gerçek buton metinleri (critic'e aktarılır). */
  page_context?: { lang?: string; cta_labels?: string[] };
  on_trace?: (event: TraceEvent) => void;
}

export interface GeneratePageDeps {
  config?: Partial<OrchConfig>;
  decision_adapter?: DecisionAdapter;
  repair_adapter?: RepairAdapter;
}

export interface GeneratePageResult {
  page: PagePlan;
  criticReport: CriticReport;
  trace: TraceEvent[];
}

/**
 * Bölümlerden deterministik olarak page_status hesaplar:
 * - Tüm bölümler SELECT ise 'COMPLETE'
 * - Hem SELECT hem NO_FIT varsa 'PARTIAL_NO_FIT'
 * - Tüm bölümler NO_FIT (veya bölüm yoksa) 'NO_FIT'
 */
export function computePageStatus(
  sections: readonly SectionDecision[],
): PageStatus {
  if (sections.length === 0) {
    return 'NO_FIT';
  }
  const noFitCount = sections.filter((s) => s.d === 'NO_FIT').length;
  if (noFitCount === 0) {
    return 'COMPLETE';
  }
  if (noFitCount === sections.length) {
    return 'NO_FIT';
  }
  return 'PARTIAL_NO_FIT';
}

function buildSectionInputs(input: GeneratePageInput): Array<{
  section_id: string;
  intent: string;
  data?: Record<string, unknown>;
}> {
  if (Array.isArray(input.sections) && input.sections.length > 0) {
    return input.sections.map((sec, idx) => ({
      section_id: sec.section_id?.trim() || `sec_${idx + 1}`,
      intent: sec.intent.trim(),
      data: sec.data ?? input.data,
    }));
  }

  return [
    {
      section_id: 'sec_1',
      intent: input.intent.trim(),
      data: input.data,
    },
  ];
}

export async function generatePagePlan(
  input: GeneratePageInput,
  deps: GeneratePageDeps = {},
): Promise<GeneratePageResult> {
  const mode: PlanMode = input.mode ?? 'single';
  const config = createDefaultOrchConfig({
    ...deps.config,
    mode: input.orch_mode ?? deps.config?.mode,
    allowed_provenances:
      input.allowed_provenances ?? deps.config?.allowed_provenances,
  });

  const plan_id = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const sectionInputs = buildSectionInputs(input);
  const allTrace: TraceEvent[] = [];
  const decisions: SectionDecision[] = [];

  const criticOptions: CriticOptions = {
    orch_mode: config.mode,
    allowed_provenances: config.allowed_provenances,
    content_lang: input.page_context?.lang,
    source_cta_labels: input.page_context?.cta_labels,
  };

  const emitTrace = (event: TraceEvent): void => {
    allTrace.push(event);
    input.on_trace?.(event);
  };

  for (const secInput of sectionInputs) {
    const context = createOrchContext({
      plan_id,
      section_id: secInput.section_id,
      intent: secInput.intent,
      mode,
      config,
      user_data: secInput.data,
      critic_options: criticOptions,
      on_trace: emitTrace,
      decision_adapter: deps.decision_adapter,
      repair_adapter: deps.repair_adapter,
    });

    await runOrchSection(context);

    if (context.decision) {
      decisions.push(context.decision);
    } else {
      decisions.push({
        section_id: secInput.section_id,
        intent: secInput.intent,
        d: 'NO_FIT',
        missing: ['unresolved_section'],
        reason: 'Bölüm kararı oluşturulamadı.',
      });
    }
  }

  // Sayfa düzeyinde deterministik critic denetimi (ardışık aynı bileşen dahil)
  const criticReport = critiqueSections(decisions, criticOptions);

  const pageLevelDuplicates = criticReport.issues.filter(
    (issue) => issue.code === 'NO_CONSECUTIVE_DUPLICATE',
  );
  for (const dup of pageLevelDuplicates) {
    emitTrace(
      createTraceEvent({
        type: 'violation',
        step: 'check',
        section_id: dup.section_id,
        component: dup.component,
        message: dup.message,
        payload: {
          code: dup.code,
          category: dup.category,
          severity: dup.severity,
        },
      }),
    );
  }

  const page_status = computePageStatus(decisions);
  const gap_count = decisions.filter((d) => d.d === 'NO_FIT').length;
  const has_catalog_gaps = gap_count > 0;

  emitTrace(
    createTraceEvent({
      type: 'check',
      step: 'check',
      message: `Sayfa denetimi tamamlandı (page_status=${page_status}, errors=${criticReport.error_count}, warnings=${criticReport.warning_count}).`,
      payload: {
        page_status,
        gap_count,
        error_count: criticReport.error_count,
        warning_count: criticReport.warning_count,
        unresolved_count: criticReport.unresolved.length,
      },
    }),
  );

  const page: PagePlan = {
    plan_id,
    intent: input.intent.trim(),
    mode,
    orch_mode: config.mode,
    model: deps.decision_adapter?.model ?? config.default_model,
    page_status,
    sections: decisions,
    has_catalog_gaps,
    gap_count,
    unresolved: criticReport.unresolved,
    trace: allTrace,
    created_at: new Date().toISOString(),
  };

  return {
    page,
    criticReport,
    trace: allTrace,
  };
}
