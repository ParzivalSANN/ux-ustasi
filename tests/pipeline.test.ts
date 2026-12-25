import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import {
  createOrchContext,
  GeminiNeonDecisionAdapter,
  GeminiNeonRepairAdapter,
  generatePagePlan,
} from '@/orch';
import type {
  DecisionAdapter,
  DecisionAdapterResult,
  RepairAdapter,
  SectionDecision,
} from '@/types/contracts';

describe('Orch Pipeline & Repair/Fallback (src/orch/steps.ts & pipeline.ts)', () => {
  it('uses GeminiNeonDecisionAdapter and GeminiNeonRepairAdapter by default', () => {
    const ctx = createOrchContext({
      plan_id: 'plan_default',
      section_id: 'sec_1',
      intent: 'Açılış ekranı',
      mode: 'single',
    });

    assert.ok(ctx.decision_adapter instanceof GeminiNeonDecisionAdapter);
    assert.ok(ctx.repair_adapter instanceof GeminiNeonRepairAdapter);
  });

  it('retries invalid component_id at most once, then marks NO_FIT and recomputes page_status', async () => {
    let repairCallCount = 0;

    const decisionAdapter: DecisionAdapter = {
      name: 'mock-decision',
      model: 'gemini-neon',
      async decide(req): Promise<DecisionAdapterResult> {
        if (req.section_id === 'sec_1') {
          return {
            model: 'gemini-neon',
            decision: {
              section_id: req.section_id,
              intent: req.intent,
              d: 'SELECT',
              component: 'HeroSection',
              reason: 'Açılış alanı',
              slots: {
                headline: 'Hızlı Başlangıç',
                subheadline: 'Ekibiniz için sade ürün arayüzü.',
                primary_cta_label: 'Başla',
              },
            },
          };
        }
        return {
          model: 'gemini-neon',
          decision: {
            section_id: req.section_id,
            intent: req.intent,
            d: 'SELECT',
            component: 'InteractiveMapWidget' as unknown as 'HeroSection',
            reason: 'Harita seçildi',
            slots: {},
          },
        };
      },
    };

    const repairAdapter: RepairAdapter = {
      name: 'mock-repair',
      model: 'gemini-neon',
      async repair(req) {
        repairCallCount += 1;
        assert.equal(req.target_scope, 'invalid_component');
        // Düzeltme denemesi yine katalog dışı bileşen döndürüyor
        return {
          model: 'gemini-neon',
          repaired: true,
          decision: {
            section_id: req.section_id,
            intent: req.intent,
            d: 'SELECT',
            component: 'GeoLocationPicker' as unknown as 'HeroSection',
            reason: 'Hâlâ geçersiz',
            slots: {},
          },
        };
      },
    };

    const result = await generatePagePlan(
      {
        intent: 'Açılış ve etkileşimli harita sayfası',
        mode: 'page',
        sections: [
          { section_id: 'sec_1', intent: 'Ürün açılış vitrini' },
          { section_id: 'sec_2', intent: 'Şube harita seçicisi' },
        ],
      },
      {
        decision_adapter: decisionAdapter,
        repair_adapter: repairAdapter,
      },
    );

    assert.equal(
      repairCallCount,
      1,
      'Geçersiz component_id için en fazla 1 düzeltme istenmeli',
    );
    assert.equal(result.page.page_status, 'PARTIAL_NO_FIT');
    assert.equal(result.page.has_catalog_gaps, true);
    assert.equal(result.page.gap_count, 1);

    const sec2 = result.page.sections[1]!;
    assert.equal(sec2.d, 'NO_FIT');
    if (sec2.d === 'NO_FIT') {
      assert.deepEqual(sec2.missing, ['GeoLocationPicker']);
    }

    assert.ok(result.trace.some((e) => e.type === 'no_fit'));
  });

  it('runs at most 2 targeted copy repair rounds, falls back required copy to contract default, and never touches data slots', async () => {
    const targetedSlots: string[] = [];
    const providedCurrent = { value: 156, provenance: 'user' as const };
    const providedTarget = { value: 120, provenance: 'user' as const };

    const decisionAdapter: DecisionAdapter = {
      name: 'mock-decision',
      model: 'gemini-neon',
      async decide(req): Promise<DecisionAdapterResult> {
        return {
          model: 'gemini-neon',
          decision: {
            section_id: req.section_id,
            intent: req.intent,
            d: 'SELECT',
            component: 'ProgressTrackCard',
            reason: 'İlerleme takibi',
            slots: {
              // Sistem terimi sızdıran zorunlu copy slotu
              title: 'bar_percent provenance takip kartı',
              subtitle: 'Çeyreklik gerçekleşme özeti',
              overflow_badge_label: 'Hedef Aşıldı',
              // Model data slotunu uydurmaya çalışsa da fill aşamasında yoksayılıp bağlamdan alınmalı
              current: { value: 99999, provenance: 'sample' },
            },
          },
        };
      },
    };

    const repairAdapter: RepairAdapter = {
      name: 'mock-repair',
      model: 'gemini-neon',
      async repair(req) {
        assert.equal(req.target_scope, 'copy_slot');
        if (req.target_slot) {
          targetedSlots.push(req.target_slot);
        }
        // 2 tur boyunca hâlâ geçersiz boş/meta metin döndürüyor -> fallback tetiklenmeli
        return {
          model: 'gemini-neon',
          repaired: true,
          repaired_copy_value: req.attempt === 1 ? 'TODO hala bozuk' : '   ',
          decision: req.previous_decision,
        };
      },
    };

    const result = await generatePagePlan(
      {
        intent: 'Satış hedefi aşım ilerleme kartı',
        mode: 'single',
        data: {
          current: providedCurrent,
          target: providedTarget,
        },
      },
      {
        decision_adapter: decisionAdapter,
        repair_adapter: repairAdapter,
      },
    );

    assert.deepEqual(
      targetedSlots,
      ['title', 'title'],
      'Yalnızca ihlal eden title copy slotu için en fazla 2 onarım turu çalışmalı',
    );

    const sec1 = result.page.sections[0]!;
    assert.equal(sec1.d, 'SELECT');
    if (sec1.d === 'SELECT') {
      const titleDefault = COMPONENT_CONTRACT_MAP.ProgressTrackCard.slots.find(
        (s) => s.name === 'title' && s.kind === 'copy',
      );
      assert.equal(
        sec1.slots.title,
        titleDefault && titleDefault.kind === 'copy' ? titleDefault.default : '',
        '2 tur sonunda geçemeyen zorunlu copy slotu sözleşme default metnine çekilmeli (asla boş string değil)',
      );
      // Bağlamdan gelen data slotları değiştirilmeden korunmuş olmalı
      assert.deepEqual(sec1.slots.current, providedCurrent);
      assert.deepEqual(sec1.slots.target, providedTarget);
      // Taşma kuralı doğrulaması
      assert.deepEqual(sec1.derived, {
        percent: 130,
        bar_percent: 100,
        overflow: true,
        overflow_amount: 36,
        overflow_percent: 30,
      });
    }

    assert.equal(result.criticReport.passed, true);
    const traceTypes = new Set(result.trace.map((e) => e.type));
    for (const expectedType of [
      'shortlist',
      'select',
      'fill',
      'check',
      'violation',
      'repair',
      'fallback',
    ] as const) {
      assert.ok(
        traceTypes.has(expectedType),
        `trace dizisi "${expectedType}" olayını içermeli`,
      );
    }
  });

  it('never fabricates missing data slots and reports them in unresolved', async () => {
    const decisionAdapter: DecisionAdapter = {
      name: 'mock-decision',
      model: 'gemini-neon',
      async decide(req): Promise<DecisionAdapterResult> {
        return {
          model: 'gemini-neon',
          decision: {
            section_id: req.section_id,
            intent: req.intent,
            d: 'SELECT',
            component: 'MetricTileGrid',
            reason: 'KPI kartları',
            slots: {
              section_title: 'Performans Özeti',
              // Model uydurma data eklemeye çalışıyor -> fill reddetmeli
              metrics: {
                value: [{ label: 'Uydurma Gelir', value: 1000000 }],
                provenance: 'sample',
              },
            },
          },
        };
      },
    };

    let repairCalled = false;
    const repairAdapter: RepairAdapter = {
      name: 'mock-repair',
      model: 'gemini-neon',
      async repair(req) {
        repairCalled = true;
        return {
          model: 'gemini-neon',
          repaired: false,
          decision: req.previous_decision,
        };
      },
    };

    const result = await generatePagePlan(
      {
        intent: 'KPI performans özeti',
        mode: 'single',
        // data bağlamı verilmedi
      },
      {
        decision_adapter: decisionAdapter,
        repair_adapter: repairAdapter,
      },
    );

    const sec1 = result.page.sections[0]!;
    assert.equal(sec1.d, 'SELECT');
    if (sec1.d === 'SELECT') {
      assert.equal(
        sec1.slots.metrics,
        undefined,
        'Bağlamda verilmeyen data slotuna modelin uydurduğu değer eklenmemeli',
      );
    }
    assert.equal(
      repairCalled,
      false,
      'Data eksikliği için copy onarım adaptörü çağrılmamalı',
    );
    assert.ok(
      result.criticReport.unresolved.some(
        (u) => u.code === 'MISSING_PROVENANCE' && u.slot === 'metrics',
      ),
      'Eksik data slotu unresolved listesinde raporlanmalı',
    );
  });
});
