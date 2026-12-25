import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  GeminiNeonDecisionAdapter,
  GeminiNeonRepairAdapter,
  GeminiNeonUpstreamError,
} from '@/orch';
import {
  handleGenerateRequest,
  MAX_REQUEST_BODY_BYTES,
} from '@/orch/generate-handler';

function createMockAdapters(
  responseJson: string,
  repairResponseJson = '{"slot":"headline","value":"Temiz Başlık"}',
) {
  const decision_adapter = new GeminiNeonDecisionAdapter(
    { api_key: 'test-key' },
    async () => ({ text: responseJson }),
  );
  const repair_adapter = new GeminiNeonRepairAdapter(
    { api_key: 'test-key' },
    async () => ({ text: repairResponseJson }),
  );
  return { decision_adapter, repair_adapter };
}

describe('POST /api/generate handler (src/orch/generate-handler.ts)', () => {
  it('validates request JSON, fields, and payload size limits', async () => {
    // 1. Geçersiz JSON
    const badJsonRes = await handleGenerateRequest(
      new Request('http://localhost/api/generate', {
        method: 'POST',
        body: '{not-valid-json',
      }),
    );
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = (await badJsonRes.json()) as {
      error: { code: string };
    };
    assert.equal(badJsonBody.error.code, 'INVALID_JSON');

    // 2. Boş intent
    const emptyIntentRes = await handleGenerateRequest(
      new Request('http://localhost/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: '   ' }),
      }),
    );
    assert.equal(emptyIntentRes.status, 400);

    // 3. Aşırı büyük gövde (> 64KB)
    const oversizedBody = JSON.stringify({
      intent: 'x'.repeat(MAX_REQUEST_BODY_BYTES + 100),
    });
    const oversizedRes = await handleGenerateRequest(
      new Request('http://localhost/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: oversizedBody,
      }),
    );
    assert.equal(oversizedRes.status, 413);
    const oversizedJson = (await oversizedRes.json()) as {
      error: { code: string };
    };
    assert.equal(oversizedJson.error.code, 'PAYLOAD_TOO_LARGE');
  });

  it('returns 503 when Gemini Neon API key is missing and never leaks upstream raw errors', async () => {
    const prevKey = process.env.GEMINI_NEON_API_KEY;
    delete process.env.GEMINI_NEON_API_KEY;

    try {
      const noConfigRes = await handleGenerateRequest(
        new Request('http://localhost/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ intent: 'Ürün açılış ekranı', mode: 'single' }),
        }),
      );
      assert.equal(noConfigRes.status, 503);
      const noConfigJson = (await noConfigRes.json()) as {
        error: { code: string; message: string };
      };
      assert.equal(noConfigJson.error.code, 'MODEL_NOT_CONFIGURED');
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_NEON_API_KEY = prevKey;
      }
    }

    // Sağlayıcı ham hatası sızdırılmamalı
    const secretUpstreamMessage =
      'RAW_PROVIDER_BODY: internal_quota_bucket=secret-prod-9981';
    const failingDecision = new GeminiNeonDecisionAdapter(
      { api_key: 'test-key' },
      async () => {
        throw new GeminiNeonUpstreamError(secretUpstreamMessage, 500);
      },
    );
    const dummyRepair = new GeminiNeonRepairAdapter(
      { api_key: 'test-key' },
      async () => ({ text: '{}' }),
    );

    const upstreamRes = await handleGenerateRequest(
      new Request('http://localhost/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: 'Ürün açılış ekranı', mode: 'single' }),
      }),
      {
        decision_adapter: failingDecision,
        repair_adapter: dummyRepair,
      },
    );

    assert.equal(upstreamRes.status, 502);
    const upstreamText = await upstreamRes.text();
    assert.equal(
      upstreamText.includes('RAW_PROVIDER_BODY'),
      false,
      'Sağlayıcı ham hata gövdesi istemciye sızdırılmamalı',
    );
    const upstreamJson = JSON.parse(upstreamText) as {
      error: { code: string };
    };
    assert.equal(upstreamJson.error.code, 'UPSTREAM_MODEL_ERROR');
  });

  it('returns page, criticReport, and trace JSON for standard POST /api/generate', async () => {
    const adapters = createMockAdapters(
      JSON.stringify({
        d: 'SELECT',
        component: 'HeroSection',
        reason: 'Açılış vitrini',
        slots: {
          headline: 'Ölçülebilir Arayüz Akışları',
          subheadline: 'Bileşen kararlarını sözleşmeye uygun biçimde yönetin.',
          primary_cta_label: 'Hemen Başla',
        },
      }),
    );

    const res = await handleGenerateRequest(
      new Request('http://localhost/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'SaaS ürün açılış ekranı oluştur',
          mode: 'single',
        }),
      }),
      adapters,
    );

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /application\/json/);

    const payload = (await res.json()) as {
      page: { page_status: string; sections: Array<{ d: string }> };
      criticReport: { passed: boolean; error_count: number };
      trace: Array<{ type: string }>;
    };

    assert.equal(payload.page.page_status, 'COMPLETE');
    assert.equal(payload.page.sections.length, 1);
    assert.equal(payload.criticReport.passed, true);
    assert.equal(payload.criticReport.error_count, 0);
    assert.ok(payload.trace.length >= 4);
  });

  it('streams trace events as NDJSON when ?stream=1 is set', async () => {
    const adapters = createMockAdapters(
      JSON.stringify({
        d: 'SELECT',
        component: 'ProgressTrackCard',
        reason: 'Hedef takibi',
        slots: {
          title: 'Aylık Satış Hedefi',
          overflow_badge_label: 'Hedef Aşıldı',
        },
      }),
    );

    const res = await handleGenerateRequest(
      new Request('http://localhost/api/generate?stream=1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          intent: 'Hedef aşımı olan satış ilerleme kartı',
          mode: 'single',
          data: {
            current: { value: 140, provenance: 'user' },
            target: { value: 100, provenance: 'user' },
          },
        }),
      }),
      adapters,
    );

    assert.equal(res.status, 200);
    assert.match(
      res.headers.get('content-type') ?? '',
      /application\/x-ndjson/,
    );

    const rawNdjson = await res.text();
    const lines = rawNdjson
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { event: string; data: unknown });

    const traceLines = lines.filter((l) => l.event === 'trace');
    const resultLines = lines.filter((l) => l.event === 'result');

    assert.ok(traceLines.length >= 4, 'NDJSON akışı trace olayları içermeli');
    assert.equal(resultLines.length, 1, 'NDJSON akışı nihai result satırı içermeli');

    const finalData = resultLines[0]!.data as {
      page: {
        page_status: string;
        sections: Array<{
          d: string;
          derived?: { percent: number; bar_percent: number; overflow: boolean };
        }>;
      };
      criticReport: { passed: boolean };
      trace: unknown[];
    };

    assert.equal(finalData.page.page_status, 'COMPLETE');
    assert.equal(finalData.criticReport.passed, true);
    assert.deepEqual(finalData.page.sections[0]?.derived, {
      percent: 140,
      bar_percent: 100,
      overflow: true,
      overflow_amount: 40,
      overflow_percent: 40,
    });
  });
});
