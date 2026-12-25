import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { computeProgressDerived } from '@/orch/validators';
import { critiqueSection, critiqueSections } from '@/rules/critic';
import type { SectionDecision } from '@/types/contracts';

describe('Deterministic Critic (src/rules/critic.ts)', () => {
  it('enforces SLOT_BUDGET_LIMIT on copy max_chars and data max_items without mutating data', () => {
    const oversizedItems = Array.from({ length: 10 }, (_, idx) => ({
      title: `Özellik ${idx + 1}`,
      description: 'Açıklama',
    }));
    const originalDataSnapshot = JSON.stringify(oversizedItems);

    const decision: SectionDecision = {
      section_id: 'sec_1',
      intent: 'Özellik listesi',
      d: 'SELECT',
      component: 'FeatureGrid',
      reason: 'Özellik kartları uygun',
      slots: {
        section_title: 'A'.repeat(120), // max_length=72 aşılıyor
        items: {
          value: oversizedItems,
          provenance: 'user',
        },
      },
    };

    const report = critiqueSection(decision);
    assert.equal(report.passed, false);

    const copyBudgetIssue = report.issues.find(
      (i) => i.code === 'SLOT_BUDGET_LIMIT' && i.slot === 'section_title',
    );
    assert.ok(copyBudgetIssue, 'section_title karakter sınırı ihlali yakalanmalı');
    assert.equal(copyBudgetIssue.repairable, true);
    assert.equal(copyBudgetIssue.slot_kind, 'copy');

    const dataBudgetIssue = report.issues.find(
      (i) => i.code === 'SLOT_BUDGET_LIMIT' && i.slot === 'items',
    );
    assert.ok(dataBudgetIssue, 'items öğe sınırı ihlali yakalanmalı');
    assert.equal(dataBudgetIssue.repairable, false);
    assert.equal(dataBudgetIssue.slot_kind, 'data');

    assert.ok(
      report.unresolved.some(
        (u) => u.code === 'SLOT_BUDGET_LIMIT' && u.slot === 'items',
      ),
      'data bütçe sorunu unresolved listesinde raporlanmalı',
    );
    assert.equal(
      JSON.stringify(
        (decision.slots.items as { value: unknown }).value,
      ),
      originalDataSnapshot,
      'critic data slotunu asla değiştirmemeli',
    );
  });

  it('detects NO_CONSECUTIVE_DUPLICATE across adjacent sections', () => {
    const sections: SectionDecision[] = [
      {
        section_id: 'sec_1',
        intent: 'Açılış 1',
        d: 'SELECT',
        component: 'HeroSection',
        reason: 'Hero',
        slots: {
          headline: 'Net Çalışma Akışı',
          subheadline: 'Ekip hedeflerinizi düzenli biçimde takip edin.',
          primary_cta_label: 'Başla',
        },
      },
      {
        section_id: 'sec_2',
        intent: 'Açılış 2',
        d: 'SELECT',
        component: 'HeroSection',
        reason: 'Hero tekrar',
        slots: {
          headline: 'İkinci Açılış Başlığı',
          subheadline: 'Aynı bileşen ardışık kullanıldı.',
          primary_cta_label: 'İncele',
        },
      },
    ];

    const report = critiqueSections(sections);
    assert.equal(report.warning_count, 1);
    assert.ok(
      report.issues.some((i) => i.code === 'NO_CONSECUTIVE_DUPLICATE'),
      'Ardışık aynı component_id uyarısı üretilmeli',
    );
  });

  it('enforces NO_FIT_PLACEHOLDER_MARKED for malformed NO_FIT and CatalogGapNotice component misuse', () => {
    const malformedNoFit: SectionDecision = {
      section_id: 'sec_gap',
      intent: 'Harita seçici',
      d: 'NO_FIT',
      missing: [],
      reason: '',
    };

    const report1 = critiqueSection(malformedNoFit);
    assert.ok(
      report1.issues.some((i) => i.code === 'NO_FIT_PLACEHOLDER_MARKED'),
    );

    const catalogGapAsComponent = {
      section_id: 'sec_gap2',
      intent: 'Harita seçici',
      d: 'SELECT',
      component: 'CatalogGapNotice',
      reason: 'Yanlış kullanım',
      slots: {},
    } as unknown as SectionDecision;

    const report2 = critiqueSection(catalogGapAsComponent);
    assert.ok(
      report2.issues.some((i) => i.code === 'NO_FIT_PLACEHOLDER_MARKED'),
    );

    const validNoFit: SectionDecision = {
      section_id: 'sec_gap3',
      intent: 'Harita seçici',
      d: 'NO_FIT',
      missing: ['InteractiveMap'],
      reason: 'Katalogda harita bileşeni yok.',
    };
    const report3 = critiqueSection(validNoFit);
    assert.equal(report3.passed, true);
    assert.equal(report3.issues.length, 0);
  });

  it('enforces arithmetic rules: DERIVED_PERCENT_MATCH, NON_NEGATIVE_METRICS, and OVERFLOW_DISPLAY_RULE', () => {
    // 1. Geçerli taşma (156/120 -> percent=130, bar_percent=100, overflow=true)
    const validOverflow: SectionDecision = {
      section_id: 'sec_ok',
      intent: 'Hedef aşımı',
      d: 'SELECT',
      component: 'ProgressTrackCard',
      reason: 'İlerleme kartı',
      slots: {
        title: 'Satış Hedefi',
        overflow_badge_label: 'Hedef Aşıldı',
        current: { value: 156, provenance: 'user' },
        target: { value: 120, provenance: 'user' },
      },
      derived: computeProgressDerived(156, 120),
    };
    const validReport = critiqueSection(validOverflow);
    assert.equal(validReport.passed, true);
    assert.equal(validOverflow.derived?.bar_percent, 100);
    assert.equal(validOverflow.derived?.percent, 130);
    assert.equal(validOverflow.derived?.overflow, true);

    // 2. Hatalı derived, clamp_mode ve boş overflow_badge_label
    const brokenOverflow: SectionDecision = {
      section_id: 'sec_bad',
      intent: 'Hedef aşımı',
      d: 'SELECT',
      component: 'ProgressTrackCard',
      reason: 'İlerleme kartı',
      slots: {
        title: 'Satış Hedefi',
        overflow_badge_label: '',
        clamp_mode: 'clip',
        current: { value: 156, provenance: 'user' },
        target: { value: 120, provenance: 'user' },
      },
      derived: {
        percent: 120,
        bar_percent: 130,
        overflow: false,
        overflow_amount: 0,
        overflow_percent: 0,
      },
    };
    const brokenReport = critiqueSection(brokenOverflow);
    assert.ok(
      brokenReport.issues.some((i) => i.code === 'DERIVED_PERCENT_MATCH'),
    );
    assert.ok(
      brokenReport.issues.some((i) => i.code === 'OVERFLOW_DISPLAY_RULE'),
    );

    // 3. Negatif metrik kontrolü
    const negativeMetric: SectionDecision = {
      section_id: 'sec_neg',
      intent: 'KPI kartları',
      d: 'SELECT',
      component: 'MetricTileGrid',
      reason: 'Metrikler',
      slots: {
        section_title: 'Göstergeler',
        metrics: {
          value: [
            { label: 'Aktif Kullanıcı', value: -15 },
          ],
          provenance: 'user',
        },
      },
    };
    const negReport = critiqueSection(negativeMetric);
    assert.ok(
      negReport.issues.some((i) => i.code === 'NON_NEGATIVE_METRICS'),
    );
    assert.ok(
      negReport.unresolved.some((u) => u.code === 'NON_NEGATIVE_METRICS'),
    );
  });

  it('enforces lexical NO_SYSTEM_META_TERMS on copy slots', () => {
    const decision: SectionDecision = {
      section_id: 'sec_lex',
      intent: 'Açılış',
      d: 'SELECT',
      component: 'HeroSection',
      reason: 'Hero',
      slots: {
        headline: 'Gemini Neon ile provenance kontrollü sayfa',
        subheadline: 'TODO: buraya gerçek metin gelecek.',
        primary_cta_label: 'Başla',
      },
    };

    const report = critiqueSection(decision);
    const lexIssues = report.issues.filter(
      (i) => i.code === 'NO_SYSTEM_META_TERMS',
    );
    assert.equal(lexIssues.length, 2);
    assert.ok(lexIssues.every((i) => i.repairable && i.slot_kind === 'copy'));
  });

  it('enforces provenance rules: MISSING_PROVENANCE, MISSING_SOURCE_CITATION, PROVENANCE_NOT_ALLOWED', () => {
    const badProvenanceDecision: SectionDecision = {
      section_id: 'sec_prov',
      intent: 'İlerleme',
      d: 'SELECT',
      component: 'ProgressTrackCard',
      reason: 'İlerleme',
      slots: {
        title: 'Bütçe Takibi',
        current: {
          value: 80,
          provenance: 'source',
        } as unknown as { value: number; provenance: 'user' },
        target: {
          value: 100,
          provenance: 'sample',
        },
      },
    };

    const report = critiqueSection(badProvenanceDecision, {
      allowed_provenances: ['user', 'source'],
    });

    assert.ok(
      report.issues.some(
        (i) => i.code === 'MISSING_SOURCE_CITATION' && i.slot === 'current',
      ),
    );
    assert.ok(
      report.issues.some(
        (i) => i.code === 'PROVENANCE_NOT_ALLOWED' && i.slot === 'target',
      ),
    );
    assert.equal(report.unresolved.length >= 2, true);

    const missingDataDecision: SectionDecision = {
      section_id: 'sec_missing',
      intent: 'Metrikler',
      d: 'SELECT',
      component: 'MetricTileGrid',
      reason: 'KPI',
      slots: {
        section_title: 'Özet',
      },
    };
    const missingReport = critiqueSection(missingDataDecision);
    assert.ok(
      missingReport.issues.some(
        (i) => i.code === 'MISSING_PROVENANCE' && i.slot === 'metrics',
      ),
    );
    assert.ok(
      missingReport.unresolved.some(
        (u) => u.code === 'MISSING_PROVENANCE' && u.slot === 'metrics',
      ),
    );
  });
});

describe('Hedef sayfa bağlamı kuralları (dil + gerçek buton metinleri)', () => {
  const hero = (slots: Record<string, string>): SectionDecision => ({
    section_id: 'sec_ctx',
    intent: 'Açılış',
    d: 'SELECT',
    component: 'HeroSection',
    reason: 'Hero',
    slots,
  });

  it('flags Turkish copy on a non-Turkish page and invented CTA labels', () => {
    const report = critiqueSection(
      hero({
        headline: 'Hacker News',
        subheadline: 'Teknoloji dünyasından en son haberler ve tartışmalar.',
        primary_cta_label: 'Watch Now',
      }),
      { content_lang: 'en', source_cta_labels: ['new', 'past', 'Submit', 'Ask'] },
    );
    const codes = report.issues.map((i) => `${i.code}:${i.slot}`);
    assert.ok(codes.includes('COPY_LANGUAGE_MISMATCH:subheadline'));
    assert.ok(codes.includes('CTA_NOT_IN_SOURCE:primary_cta_label'));
    assert.equal(codes.includes('COPY_LANGUAGE_MISMATCH:headline'), false);
  });

  it('accepts CTA labels that exist on the page and Turkish copy on Turkish pages', () => {
    const report = critiqueSection(
      hero({
        headline: 'Samsun Döner Rehberi',
        subheadline: 'Şehrin en iyi dönercileri bir arada.',
        primary_cta_label: 'İletişim',
      }),
      { content_lang: 'tr', source_cta_labels: ['Ana Sayfa', 'İletişim'] },
    );
    const codes = report.issues.map((i) => i.code);
    assert.equal(codes.includes('COPY_LANGUAGE_MISMATCH'), false);
    assert.equal(codes.includes('CTA_NOT_IN_SOURCE'), false);
  });
});

describe('Türkçe sayfada İngilizce copy', () => {
  it('flags English copy on a Turkish page', () => {
    const report = critiqueSection(
      {
        section_id: 'sec_tr',
        intent: 'Açılış',
        d: 'SELECT',
        component: 'HeroSection',
        reason: 'Hero',
        slots: { eyebrow: 'ESSENTIAL INFORMATION', headline: 'Samsun Rehberi', subheadline: 'Şehrin bütün tesisleri burada.', primary_cta_label: 'İletişim' },
      },
      { content_lang: 'tr' },
    );
    const codes = report.issues.map((i) => `${i.code}:${i.slot}`);
    assert.ok(codes.includes('COPY_LANGUAGE_MISMATCH:eyebrow'));
    assert.equal(codes.includes('COPY_LANGUAGE_MISMATCH:headline'), false);
  });
});
