import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computePercentile,
  predictEmbedding,
  predictKeyword,
  runBenchmark,
  scorePrediction,
} from '@/eval/benchmark';
import { INTENTS_DATASET } from '@/eval/dataset';
import type {
  DecisionAdapter,
  DecisionAdapterResult,
  RepairAdapter,
} from '@/types/contracts';

describe('30-Intent Evaluation Benchmark (src/eval/benchmark.ts)', () => {
  it('computes p50 and p95 percentiles accurately', () => {
    const sample = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    assert.equal(computePercentile(sample, 50), 50);
    assert.equal(computePercentile(sample, 95), 100);
    assert.equal(computePercentile([], 50), 0);
  });

  it('tracks invalid component IDs accurately in scorePrediction', () => {
    const item = INTENTS_DATASET.items[0]!;
    const badPred = scorePrediction(item, {
      predicted_decision: 'SELECT',
      predicted_components: ['NotACatalogComponent'],
      predicted_missing: [],
      latency_ms: 1.5,
    });

    assert.equal(badPred.exact_match, false);
    assert.equal(badPred.acceptable_set_match, false);
    assert.deepEqual(badPred.invalid_component_ids, ['NotACatalogComponent']);
  });

  it('executes keyword & embedding on all 30 intents and skips Gemini Neon honestly when API key is missing', async () => {
    const prevKey = process.env.GEMINI_NEON_API_KEY;
    delete process.env.GEMINI_NEON_API_KEY;

    try {
      const report = await runBenchmark(INTENTS_DATASET);
      assert.equal(report.total_intents, INTENTS_DATASET.items.length);
      assert.ok(report.total_intents >= 35);
      assert.ok(report.single_count >= 25);
      assert.equal(report.page_count, 10);
      assert.equal(report.methods.length, 3);

      const kw = report.methods.find((m) => m.method === 'keyword')!;
      const emb = report.methods.find((m) => m.method === 'embedding')!;
      const gem = report.methods.find((m) => m.method === 'gemini-neon-orch')!;

      assert.equal(kw.status, 'EXECUTED');
      assert.ok(kw.metrics);
      assert.equal(kw.predictions.length, INTENTS_DATASET.items.length);
      assert.equal(kw.metrics.invalid_id_rate, 0);

      assert.equal(emb.status, 'EXECUTED');
      assert.ok(emb.metrics);
      assert.equal(emb.predictions.length, INTENTS_DATASET.items.length);
      assert.equal(emb.metrics.invalid_id_rate, 0);

      assert.equal(gem.status, 'SKIPPED_NO_API_KEY');
      assert.equal(gem.metrics, null);
      assert.equal(gem.predictions.length, 0);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_NEON_API_KEY = prevKey;
      }
    }
  });

  it('runs gemini-neon-orch benchmark when adapters are supplied and measures invalid ID rate', async () => {
    const miniDataset = {
      ...INTENTS_DATASET,
      items: [INTENTS_DATASET.items[0]!, INTENTS_DATASET.items[15]!], // S01 (HeroSection), S16 (NO_FIT)
    };

    const mockDecision: DecisionAdapter = {
      name: 'mock-gemini-neon-decision',
      model: 'gemini-neon',
      async decide(req): Promise<DecisionAdapterResult> {
        if (req.intent.includes('harita')) {
          return {
            model: 'gemini-neon',
            decision: {
              section_id: req.section_id,
              intent: req.intent,
              d: 'NO_FIT',
              missing: ['InteractiveMap'],
              reason: 'Harita bileşeni katalogda yok.',
            },
          };
        }
        return {
          model: 'gemini-neon',
          decision: {
            section_id: req.section_id,
            intent: req.intent,
            d: 'SELECT',
            component: 'HeroSection',
            reason: 'Açılış alanı uygun.',
            slots: {
              headline: 'Muhasebe Akışınızı Yönetin',
              subheadline: 'Gelir ve gider takibini tek ekrandan izleyin.',
              primary_cta_label: 'Ücretsiz Dene',
            },
          },
        };
      },
    };

    const mockRepair: RepairAdapter = {
      name: 'mock-gemini-neon-repair',
      model: 'gemini-neon',
      async repair(req) {
        return {
          model: 'gemini-neon',
          repaired: false,
          decision: req.previous_decision,
        };
      },
    };

    const report = await runBenchmark(miniDataset, {
      decision_adapter: mockDecision,
      repair_adapter: mockRepair,
    });

    const gem = report.methods.find((m) => m.method === 'gemini-neon-orch')!;
    assert.equal(gem.status, 'EXECUTED');
    assert.ok(gem.metrics);
    assert.equal(gem.metrics.exact_match_rate, 1);
    assert.equal(gem.metrics.invalid_id_rate, 0);

    // Tekil tahmin fonksiyonlarının çalıştığını da doğrula
    assert.equal(predictKeyword(INTENTS_DATASET.items[0]!).intent_id, 'S01');
    assert.equal(predictEmbedding(INTENTS_DATASET.items[0]!).intent_id, 'S01');
  });
});
