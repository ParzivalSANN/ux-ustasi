import { BASE_COMPONENT_CATALOG, COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import { isBaseComponentId } from '@/orch/validators';
import type {
  BaseComponentId,
  CriticReport,
  PagePlan,
  SectionDecision,
  TraceEvent,
  TraceEventType,
} from '@/types/contracts';

export type StageSectionPhase =
  | 'selected'
  | 'filled'
  | 'violation'
  | 'repaired'
  | 'fallback'
  | 'verified'
  | 'no_fit';

export interface StageSectionItem {
  section_id: string;
  component?: BaseComponentId;
  componentLabel?: string;
  phase: StageSectionPhase;
  statusText: string;
  violationMessage?: string;
  violationSlot?: string;
  repairedSlot?: string;
  beforeValue?: string;
  afterValue?: string;
  repairNote?: string;
  missing?: string[];
  decision?: SectionDecision;
}

/**
 * Tek doğruluk kaynağı (single source of truth): üst durum mesajı ve alt özet çubuğu
 * her zaman aynı sayıları ve tutarlı Türkçeyi kullanır.
 */
export interface ConsistentAuditSummary {
  checkedRuleCount: number;
  repairedFieldCount: number;
  openIssueCount: number;
  noFitCount: number;
  violationCount: number;
  /** Sayfada slop, kural ihlali veya katalog boşluğu yoksa true: sayfaya müdahale edilmez. */
  isCleanNoIntervention: boolean;
  statusBadgeLabel: string;
  statusBadgeVariant: 'solid' | 'dashed' | 'warning' | 'neutral';
  summarySentence: string;
}

export type ComponentTrialState =
  | 'evaluating'
  | 'testing'
  | 'accepted'
  | 'kept_original'
  | 'rejected'
  | 'not_applicable';

export interface ComponentCompatibilityRow {
  id: BaseComponentId;
  name: string;
  compatible: boolean;
  placed: boolean;
  candidate: boolean;
  trialState: ComponentTrialState;
  trialScore?: number;
  reasonLabel: string;
}

export interface ComponentCompatibilityMatrix {
  compatible: ComponentCompatibilityRow[];
  incompatible: ComponentCompatibilityRow[];
  missingCapabilities: string[];
}

export interface StageSnapshot {
  shortlistedComponents: BaseComponentId[];
  candidateScores: Partial<Record<BaseComponentId, number>>;
  placedComponents: BaseComponentId[];
  sections: StageSectionItem[];
  activeStepLabel: string;
  activeStepType?: TraceEventType;
  hasLiveViolation: boolean;
  auditSummary: ConsistentAuditSummary;
}

/** Deterministik critic modülündeki sabit kural sayısı (yapısal:3 + aritmetik:3 + sözlüksel:1 + köken:3) */
export const CRITIC_RULES_PER_SECTION = 10;

const SLOT_LABELS_TR: Record<string, string> = {
  title: 'Başlık/etiket',
  subtitle: 'Alt başlık',
  headline: 'Ana başlık',
  subheadline: 'Alt açıklama',
  description: 'Açıklama',
  section_title: 'Bölüm başlığı',
  section_description: 'Bölüm açıklaması',
  primary_cta_label: 'Ana düğme metni',
  primary_action_label: 'Ana eylem metni',
  overflow_badge_label: 'Taşma etiketi',
  current: 'Gerçekleşen',
  target: 'Hedef',
  metrics: 'Metrikler',
  items: 'Liste öğeleri',
  rows: 'Tablo satırları',
  columns: 'Tablo sütunları',
  brand_name: 'Marka adı',
  left_label: 'Sol sütun başlığı',
  right_label: 'Sağ sütun başlığı',
  billing_note: 'Fiyatlandırma notu',
  heading: 'Şerit başlığı',
  message: 'Duyuru mesajı',
  action_label: 'Eylem düğmesi',
  tiers: 'Fiyatlandırma paketleri',
  logos: 'Güven listesi',
  links: 'Bağlantılar',
};

export function formatSlotLabelTr(slotName?: string): string | undefined {
  if (!slotName) return undefined;
  return SLOT_LABELS_TR[slotName] ?? slotName;
}

export function getComponentDisplayName(id: BaseComponentId): string {
  return COMPONENT_CONTRACT_MAP[id]?.name ?? id;
}

function summarizeStepPlainTr(event: TraceEvent): string {
  const compLabel = event.component
    ? getComponentDisplayName(event.component)
    : undefined;
  const payload = event.payload as Record<string, unknown> | undefined;
  const slotName =
    typeof payload?.slot === 'string'
      ? payload.slot
      : typeof payload?.target_slot === 'string'
        ? payload.target_slot
        : undefined;
  const slotLabel = formatSlotLabelTr(slotName);

  switch (event.type) {
    case 'shortlist':
      return 'Site analiz bulgularına göre katalogdaki aday bileşenler değerlendiriliyor.';
    case 'select':
      return compLabel
        ? `"${compLabel}" deneme için seçildi ve sayfa üzerinde test edilmeye alındı.`
        : 'İstek için uygun bileşen değerlendirildi.';
    case 'fill':
      return compLabel
        ? `"${compLabel}" gerçek verilerle doldurulup mevcut alanla karşılaştırılıyor.`
        : 'Bileşen alanları ve veriler bağlandı.';
    case 'check':
      return event.message.includes('ihlal')
        ? 'Denetleyici yerleşimi kontrol etti ve düzeltme gereken alan buldu.'
        : 'Denetleyici doğruladı: yeni yerleşim kuralları karşılıyor ve sayfaya yerleştirildi.';
    case 'violation':
      return slotLabel
        ? `${slotLabel} alanında kural ihlali tespit edildi; onarım başlatılıyor.`
        : 'Yerleşimde kural ihlali tespit edildi; onarım başlatılıyor.';
    case 'repair':
      return slotLabel
        ? `${slotLabel} alanı kart üzerinde onarıldı.`
        : 'İhlal tespit edilen alan kart üzerinde onarıldı.';
    case 'fallback':
      return slotLabel
        ? `${slotLabel} alanı güvenli sözleşme metnine çekildi; veriler korundu.`
        : 'Zorunlu metin güvenli sözleşme metnine çekildi; veriler korundu.';
    case 'no_fit':
      return `Bu istek katalogdaki ${BASE_COMPONENT_CATALOG.length} bileşenle karşılanamıyor; eksik bölüm kesik çizgiyle işaretlendi.`;
  }
}

export function deriveConsistentAuditSummary(params: {
  visibleEvents: readonly TraceEvent[];
  sections: readonly StageSectionItem[];
  page: PagePlan | null;
  criticReport: CriticReport | null;
  isPlaybackComplete: boolean;
  errorMessage?: string | null;
  hasExternalSlop?: boolean;
}): ConsistentAuditSummary {
  const {
    visibleEvents,
    sections,
    page,
    criticReport,
    isPlaybackComplete,
    errorMessage,
    hasExternalSlop = false,
  } = params;

  const hasCheckRun = visibleEvents.some((e) => e.type === 'check');
  const sectionCount =
    isPlaybackComplete && page
      ? page.sections.length
      : Math.max(sections.length, hasCheckRun ? 1 : 0);
  const checkedRuleCount = hasCheckRun
    ? sectionCount * CRITIC_RULES_PER_SECTION
    : 0;

  // Onarılan benzersiz alanları say (repair / fallback olaylarından)
  const repairedFields = new Set<string>();
  for (const ev of visibleEvents) {
    const payload = ev.payload as Record<string, unknown> | undefined;
    if (ev.type === 'repair') {
      const slot =
        typeof payload?.target_slot === 'string'
          ? payload.target_slot
          : 'copy';
      repairedFields.add(`${ev.section_id ?? 'sec'}:${slot}`);
    } else if (ev.type === 'fallback') {
      const reverted = Array.isArray(payload?.reverted_slots)
        ? payload.reverted_slots
        : ['copy'];
      for (const s of reverted) {
        repairedFields.add(`${ev.section_id ?? 'sec'}:${String(s)}`);
      }
    }
  }
  const repairedFieldCount = repairedFields.size;
  const violationCount = visibleEvents.filter(
    (ev) => ev.type === 'violation',
  ).length;

  const noFitCount =
    isPlaybackComplete && page
      ? page.gap_count
      : sections.filter((s) => s.phase === 'no_fit').length;

  // Açık sorun sayısı: oynatma tamamlandıysa nihai criticReport, değilse sahnedeki aktif ihlal sayısı
  const openIssueCount =
    isPlaybackComplete && criticReport
      ? Math.max(criticReport.error_count, criticReport.unresolved.length)
      : sections.filter((s) => s.phase === 'violation').length;

  if (errorMessage) {
    return {
      checkedRuleCount,
      repairedFieldCount,
      openIssueCount,
      noFitCount,
      violationCount,
      isCleanNoIntervention: false,
      statusBadgeLabel: 'Model Yanıt Vermedi',
      statusBadgeVariant: 'warning',
      summarySentence:
        'Model geçici olarak yanıt veremediği için yerleştirme durdu; tekrar deneyebilir veya hazır örneği oynatabilirsiniz.',
    };
  }

  if (checkedRuleCount === 0 && visibleEvents.length === 0) {
    return {
      checkedRuleCount: 0,
      repairedFieldCount: 0,
      openIssueCount: 0,
      noFitCount: 0,
      violationCount: 0,
      isCleanNoIntervention: false,
      statusBadgeLabel: 'Bekleniyor',
      statusBadgeVariant: 'neutral',
      summarySentence:
        'Henüz denetim çalıştırılmadı. Bir senaryo seçin veya "Sayfayı Kur" ile başlatın.',
    };
  }

  // Slop / kural ihlali / katalog boşluğu yoksa sayfaya müdahale edilmez.
  // 1. adımda kesin site slop'u tespit edildiyse doğrulanan yeni bileşen daha iyi olduğu için yerleştirilir.
  const isCleanNoIntervention =
    !hasExternalSlop &&
    hasCheckRun &&
    violationCount === 0 &&
    repairedFieldCount === 0 &&
    openIssueCount === 0 &&
    noFitCount === 0;

  if (isCleanNoIntervention) {
    return {
      checkedRuleCount,
      repairedFieldCount: 0,
      openIssueCount: 0,
      noFitCount: 0,
      violationCount: 0,
      isCleanNoIntervention: true,
      statusBadgeLabel: 'Sayfa Temiz · Müdahale Yok',
      statusBadgeVariant: 'solid',
      summarySentence:
        'Sayfa temiz — slop/ihlal tespit edilmedi, sayfaya müdahale edilmedi.',
    };
  }

  let statusBadgeLabel: string;
  let statusBadgeVariant: 'solid' | 'dashed' | 'warning' | 'neutral';

  if (openIssueCount > 0) {
    statusBadgeLabel = `${openIssueCount} Açık Sorun`;
    statusBadgeVariant = 'warning';
  } else if (noFitCount > 0) {
    statusBadgeLabel =
      sections.length === noFitCount ? 'Katalog Dışı' : 'Kısmi Eksik Bölüm';
    statusBadgeVariant = 'dashed';
  } else if (hasCheckRun) {
    statusBadgeLabel =
      repairedFieldCount > 0 ? 'Onarıldı ve Doğrulandı' : 'Doğrulandı';
    statusBadgeVariant = 'solid';
  } else {
    statusBadgeLabel = 'Yerleştiriliyor';
    statusBadgeVariant = 'neutral';
  }

  const parts: string[] = [];
  if (checkedRuleCount > 0) {
    parts.push(`${checkedRuleCount} kural kontrol edildi`);
  } else {
    parts.push('Yerleştirme adımı işleniyor');
  }

  if (repairedFieldCount > 0) {
    parts.push(`${repairedFieldCount} alan onarıldı`);
  } else if (checkedRuleCount > 0 && hasExternalSlop) {
    parts.push('daha iyi bileşen doğrulandı ve yerleştirildi');
  } else if (checkedRuleCount > 0) {
    parts.push('onarım gerekmedi');
  }

  if (openIssueCount > 0) {
    parts.push(`${openIssueCount} açık sorun bildirildi`);
  } else if (checkedRuleCount > 0) {
    parts.push('açık hata kalmadı');
  }

  if (noFitCount > 0) {
    parts.push(`${noFitCount} eksik bölüm işaretlendi`);
  }

  return {
    checkedRuleCount,
    repairedFieldCount,
    openIssueCount,
    noFitCount,
    violationCount,
    isCleanNoIntervention: false,
    statusBadgeLabel,
    statusBadgeVariant,
    summarySentence: `${parts.join(', ')}.`,
  };
}

/**
 * 11 katalog bileşenini ve varsa NO_FIT eksik yeteneklerini
 * yeşil (uygun/eşleşen) ve kırmızı (uygun değil / katalog dışı) olarak ayırır.
 */
export function deriveComponentCompatibility(
  snapshot: StageSnapshot,
): ComponentCompatibilityMatrix {
  const placedSet = new Set(snapshot.placedComponents);
  const candidateSet = new Set(snapshot.shortlistedComponents);
  const hasPlacedAny = placedSet.size > 0;
  const isCleanKept = snapshot.auditSummary.isCleanNoIntervention;
  const phaseByComponent = new Map<BaseComponentId, StageSectionPhase>();
  for (const sec of snapshot.sections) {
    if (sec.component) {
      phaseByComponent.set(sec.component, sec.phase);
    }
  }

  const compatible: ComponentCompatibilityRow[] = [];
  const incompatible: ComponentCompatibilityRow[] = [];

  for (const contract of BASE_COMPONENT_CATALOG) {
    const placed = placedSet.has(contract.id);
    const candidate = candidateSet.has(contract.id);
    const isMatch = placed || candidate;
    const compPhase = phaseByComponent.get(contract.id);

    let trialState: ComponentTrialState = 'not_applicable';
    let reasonLabel = 'Uygun Değil';

    if (placed) {
      if (isCleanKept) {
        trialState = 'kept_original';
        reasonLabel = 'Özgün Korundu';
      } else if (
        compPhase === 'repaired' ||
        compPhase === 'fallback' ||
        compPhase === 'verified'
      ) {
        trialState = 'accepted';
        reasonLabel = 'Daha İyi · Yerleştirildi';
      } else if (compPhase === 'violation') {
        trialState = 'testing';
        reasonLabel = 'İhlal · Düzeltiliyor';
      } else {
        trialState = 'testing';
        reasonLabel = 'Deneniyor · Testte';
      }
    } else if (candidate) {
      if (hasPlacedAny) {
        trialState = 'rejected';
        reasonLabel = 'Elendi (Aday)';
      } else {
        trialState = 'evaluating';
        reasonLabel = 'Deneniyor';
      }
    }

    const row: ComponentCompatibilityRow = {
      id: contract.id,
      name: contract.name,
      compatible: isMatch,
      placed,
      candidate,
      trialState,
      trialScore: snapshot.candidateScores[contract.id],
      reasonLabel,
    };

    if (isMatch) {
      compatible.push(row);
    } else {
      incompatible.push(row);
    }
  }

  const missingSet = new Set<string>();
  for (const sec of snapshot.sections) {
    if (sec.phase === 'no_fit' && Array.isArray(sec.missing)) {
      for (const cap of sec.missing) {
        missingSet.add(cap);
      }
    }
  }

  return {
    compatible,
    incompatible,
    missingCapabilities: Array.from(missingSet),
  };
}

/**
 * Görünür izleme olaylarından canlı yerleştirme ve onarım sahnesinin anlık durumunu türetir.
 */
export function deriveStageSnapshot(
  visibleEvents: readonly TraceEvent[],
  page: PagePlan | null,
  criticReport: CriticReport | null = null,
  isPlaybackComplete = false,
  errorMessage: string | null = null,
  hasExternalSlop = false,
): StageSnapshot {
  const shortlistedSet = new Set<BaseComponentId>();
  const candidateScores: Partial<Record<BaseComponentId, number>> = {};
  const sectionOrder: string[] = [];
  const sectionMap = new Map<string, StageSectionItem>();

  const finalDecisionMap = new Map<string, SectionDecision>();
  if (page) {
    for (const sec of page.sections) {
      finalDecisionMap.set(sec.section_id, sec);
    }
  }

  const ensureSection = (sectionId: string): StageSectionItem => {
    let existing = sectionMap.get(sectionId);
    if (!existing) {
      existing = {
        section_id: sectionId,
        phase: 'selected',
        statusText: 'Bölüm hazırlanıyor.',
      };
      sectionMap.set(sectionId, existing);
      sectionOrder.push(sectionId);
    }
    return existing;
  };

  for (const event of visibleEvents) {
    const payload = event.payload as Record<string, unknown> | undefined;
    const sectionId = event.section_id;

    if (event.type === 'shortlist' && Array.isArray(payload?.candidates)) {
      for (const candidate of payload.candidates) {
        if (typeof candidate === 'string' && isBaseComponentId(candidate)) {
          shortlistedSet.add(candidate);
        }
      }
      if (Array.isArray(payload.scored_candidates)) {
        for (const item of payload.scored_candidates) {
          if (
            item &&
            typeof item === 'object' &&
            typeof (item as { component?: unknown }).component === 'string' &&
            isBaseComponentId((item as { component: string }).component) &&
            typeof (item as { score?: unknown }).score === 'number'
          ) {
            const compId = (item as { component: BaseComponentId }).component;
            const scoreVal = (item as { score: number }).score;
            candidateScores[compId] = Math.max(
              candidateScores[compId] ?? 0,
              scoreVal,
            );
          }
        }
      }
      continue;
    }

    if (!sectionId) {
      if (
        event.type === 'check' &&
        (event.message.includes('errors=0') || event.message.includes('geçti'))
      ) {
        for (const sec of sectionMap.values()) {
          if (sec.phase !== 'no_fit' && sec.phase !== 'violation') {
            sec.phase =
              sec.repairNote !== undefined
                ? sec.phase === 'fallback'
                  ? 'fallback'
                  : 'repaired'
                : 'verified';
            sec.statusText = sec.repairNote ?? 'Denetimden hatasız geçti.';
          }
        }
      }
      continue;
    }

    if (event.type === 'select') {
      if (payload?.d === 'NO_FIT') {
        const sec = ensureSection(sectionId);
        sec.phase = 'no_fit';
        sec.missing = Array.isArray(payload.missing)
          ? payload.missing.map(String)
          : [];
        sec.statusText = 'Katalogda karşılığı bulunamadı.';
        sec.decision = finalDecisionMap.get(sectionId);
      } else if (event.component && isBaseComponentId(event.component)) {
        const sec = ensureSection(sectionId);
        sec.component = event.component;
        sec.componentLabel = getComponentDisplayName(event.component);
        sec.phase = 'selected';
        sec.statusText = 'Raftan seçilip sayfaya yerleştirildi.';
        sec.decision = finalDecisionMap.get(sectionId);
      }
      continue;
    }

    if (event.type === 'fill') {
      const sec = ensureSection(sectionId);
      if (event.component && isBaseComponentId(event.component)) {
        sec.component = event.component;
        sec.componentLabel = getComponentDisplayName(event.component);
      }
      sec.phase = 'filled';
      sec.statusText = 'İçerik ve sağlanan veriler alana yerleştirildi.';
      sec.decision = finalDecisionMap.get(sectionId);
      continue;
    }

    if (event.type === 'violation') {
      const sec = ensureSection(sectionId);
      if (event.component && isBaseComponentId(event.component)) {
        sec.component = event.component;
        sec.componentLabel = getComponentDisplayName(event.component);
      }
      const slotName =
        typeof payload?.slot === 'string' ? payload.slot : undefined;
      const prevVal =
        typeof payload?.previous_value === 'string'
          ? payload.previous_value
          : typeof payload?.before === 'string'
            ? payload.before
            : undefined;
      sec.phase = 'violation';
      sec.violationSlot = slotName;
      sec.violationMessage = event.message;
      if (prevVal !== undefined) {
        sec.beforeValue = prevVal;
      }
      sec.statusText = slotName
        ? `${formatSlotLabelTr(slotName)} alanında kural ihlali işaretlendi.`
        : 'Kural ihlali işaretlendi.';
      sec.decision = finalDecisionMap.get(sectionId);
      continue;
    }

    if (event.type === 'repair') {
      const sec = ensureSection(sectionId);
      const slotName =
        typeof payload?.target_slot === 'string'
          ? payload.target_slot
          : sec.violationSlot;
      const finalDecision = finalDecisionMap.get(sectionId);
      const beforeVal =
        typeof payload?.previous_value === 'string'
          ? payload.previous_value
          : typeof payload?.before === 'string'
            ? payload.before
            : sec.beforeValue;
      const decisionSlotVal =
        slotName &&
        finalDecision &&
        finalDecision.d === 'SELECT' &&
        typeof finalDecision.slots[slotName] === 'string'
          ? (finalDecision.slots[slotName] as string)
          : undefined;
      const afterVal =
        typeof payload?.new_value === 'string'
          ? payload.new_value
          : typeof payload?.after === 'string'
            ? payload.after
            : decisionSlotVal;

      const friendlySlot = formatSlotLabelTr(slotName) ?? 'Alan';
      sec.phase = 'repaired';
      sec.repairedSlot = slotName;
      sec.beforeValue = beforeVal;
      sec.afterValue = afterVal;
      sec.repairNote =
        beforeVal && afterVal
          ? `Önce: "${beforeVal}" → Yeni: "${afterVal}"`
          : afterVal
            ? `${friendlySlot} güncellendi: Yeni: "${afterVal}"`
            : `${friendlySlot} onarıldı.`;
      sec.statusText = sec.repairNote;
      sec.violationMessage = undefined;
      sec.decision = finalDecision;
      continue;
    }

    if (event.type === 'fallback') {
      const sec = ensureSection(sectionId);
      const revertedSlots = Array.isArray(payload?.reverted_slots)
        ? payload.reverted_slots.map(String)
        : [];
      const firstReverted = revertedSlots[0] ?? sec.violationSlot;
      const finalDecision = finalDecisionMap.get(sectionId);
      const beforeVal =
        typeof payload?.previous_value === 'string'
          ? payload.previous_value
          : sec.beforeValue;
      const decisionSlotVal =
        firstReverted &&
        finalDecision &&
        finalDecision.d === 'SELECT' &&
        typeof finalDecision.slots[firstReverted] === 'string'
          ? (finalDecision.slots[firstReverted] as string)
          : undefined;
      const afterVal =
        typeof payload?.new_value === 'string'
          ? payload.new_value
          : decisionSlotVal;

      const friendlySlot = formatSlotLabelTr(firstReverted) ?? 'Alan';
      sec.phase = 'fallback';
      sec.repairedSlot = firstReverted;
      sec.beforeValue = beforeVal;
      sec.afterValue = afterVal;
      sec.repairNote =
        beforeVal && afterVal
          ? `Önce: "${beforeVal}" → Yeni: "${afterVal}"`
          : afterVal
            ? `${friendlySlot} güvenli varsayılana çekildi: Yeni: "${afterVal}"`
            : `${friendlySlot} güvenli sözleşme metnine çekildi; veriler korundu.`;
      sec.statusText = sec.repairNote;
      sec.violationMessage = undefined;
      sec.decision = finalDecision;
      continue;
    }

    if (event.type === 'no_fit') {
      const sec = ensureSection(sectionId);
      sec.phase = 'no_fit';
      sec.component = undefined;
      sec.componentLabel = undefined;
      sec.missing = Array.isArray(payload?.missing)
        ? payload.missing.map(String)
        : sec.missing ?? [];
      sec.statusText = 'Eksik yetenek kesik çizgi ile işaretlendi.';
      sec.decision = finalDecisionMap.get(sectionId) ?? {
        section_id: sectionId,
        intent: page?.intent ?? '',
        d: 'NO_FIT',
        missing: sec.missing,
        reason: event.message,
      };
      continue;
    }

    if (event.type === 'check') {
      const sec = sectionMap.get(sectionId);
      if (sec && sec.phase !== 'no_fit' && sec.phase !== 'violation') {
        if (event.message.includes('geçti')) {
          sec.phase =
            sec.repairNote !== undefined
              ? sec.phase === 'fallback'
                ? 'fallback'
                : 'repaired'
              : 'verified';
          sec.statusText = sec.repairNote ?? 'Denetimden hatasız geçti.';
        }
      }
    }
  }

  const sections = sectionOrder.map((id) => sectionMap.get(id)!);
  const placedComponents = Array.from(
    new Set(
      sections
        .map((s) => s.component)
        .filter((c): c is BaseComponentId => c !== undefined),
    ),
  );

  const auditSummary = deriveConsistentAuditSummary({
    visibleEvents,
    sections,
    page,
    criticReport,
    isPlaybackComplete,
    errorMessage,
    hasExternalSlop,
  });

  const lastEvent = visibleEvents[visibleEvents.length - 1];
  const activeStepLabel = errorMessage
    ? 'Model geçici olarak yanıt veremediği için yerleştirme durduruldu.'
    : auditSummary.isCleanNoIntervention
      ? 'Sayfa temiz — slop/ihlal tespit edilmedi, sayfaya müdahale edilmedi.'
      : lastEvent
        ? summarizeStepPlainTr(lastEvent)
        : 'Başlamak için 1. adımdan bir örnek seçin veya "Sayfayı Kur" düğmesine basın.';

  return {
    shortlistedComponents: Array.from(shortlistedSet),
    candidateScores,
    placedComponents,
    sections,
    activeStepLabel,
    activeStepType: lastEvent?.type,
    hasLiveViolation: sections.some((s) => s.phase === 'violation'),
    auditSummary,
  };
}
