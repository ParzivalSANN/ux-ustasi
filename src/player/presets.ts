import { computePageStatus } from '@/orch/pipeline';
import { computeProgressDerived } from '@/orch/validators';
import { critiqueSections } from '@/rules/critic';
import type {
  CriticReport,
  OrchMode,
  PagePlan,
  PlanMode,
  SectionDecision,
  TraceEvent,
} from '@/types/contracts';

export interface DemoTargetPageBlock {
  label: string;
  heading: string;
  body: string;
  meta?: string;
}

export interface DemoTargetPageMeta {
  internalPath: string;
  brandName: string;
  pageTitle: string;
  categoryLabel: string;
  overview: string;
  elementsOnPage: readonly string[];
  pageBlocks: readonly DemoTargetPageBlock[];
  /** Başlangıçta sayfada slop/ihlal bulunmadığını belirten temiz sayfa örneği mi? */
  isCleanBaseline?: boolean;
}

export interface DemoPreset {
  id: string;
  label: string;
  summary: string;
  mode: PlanMode;
  orch_mode: OrchMode;
  intent: string;
  contextJson: string;
  targetPage: DemoTargetPageMeta;
  recording: {
    page: PagePlan;
    criticReport: CriticReport;
    trace: TraceEvent[];
  };
}

function makeRecording(params: {
  id: string;
  intent: string;
  mode: PlanMode;
  orch_mode: OrchMode;
  sections: SectionDecision[];
  trace: TraceEvent[];
}): DemoPreset['recording'] {
  const criticReport = critiqueSections(params.sections, {
    orch_mode: params.orch_mode,
  });
  const page_status = computePageStatus(params.sections);
  const gap_count = params.sections.filter((s) => s.d === 'NO_FIT').length;

  const page: PagePlan = {
    plan_id: `preset_${params.id}`,
    intent: params.intent,
    mode: params.mode,
    orch_mode: params.orch_mode,
    model: 'gemini-neon',
    page_status,
    sections: params.sections,
    has_catalog_gaps: gap_count > 0,
    gap_count,
    unresolved: criticReport.unresolved,
    trace: params.trace,
    created_at: '2026-12-15T12:00:00.000Z',
  };

  return {
    page,
    criticReport,
    trace: params.trace,
  };
}

const overflowSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent:
      'Çeyreklik 120 yeni müşteri hedefinde 156 müşteriye ulaşılan satış ekibi için hedef aşımını koruyan ilerleme takip kartı oluştur.',
    d: 'SELECT',
    component: 'ProgressTrackCard',
    reason:
      'Gerçekleşen/hedef karşılaştırması ve taşma bilgisi için ProgressTrackCard uygun.',
    slots: {
      title: 'Çeyreklik Yeni Müşteri Hedefi',
      subtitle: 'Q4 satış ekibi gerçekleşen ve hedef müşteri karşılaştırması.',
      unit_label: 'müşteri',
      overflow_badge_label: 'Hedef Aşıldı',
      current: { value: 156, provenance: 'user' },
      target: { value: 120, provenance: 'user' },
    },
    derived: computeProgressDerived(156, 120),
  },
];

const overflowTrace: TraceEvent[] = [
  {
    id: 'pre_ov_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-15T12:00:01.000Z',
    section_id: 'sec_1',
    message: '2 aday bileşen belirlendi.',
    payload: { candidates: ['ProgressTrackCard', 'MetricTileGrid'] },
  },
  {
    id: 'pre_ov_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:00:01.400Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    model: 'gemini-neon',
    message: 'ProgressTrackCard bileşeni seçildi.',
  },
  {
    id: 'pre_ov_3',
    type: 'fill',
    step: 'fill',
    timestamp: '2026-12-15T12:00:01.600Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    message:
      'Bağlamdan gelen current=156 ve target=120 değiştirilmeden bağlandı; percent=130, bar_percent=100, overflow=true hesaplandı.',
    payload: {
      derived: { percent: 130, bar_percent: 100, overflow: true },
    },
  },
  {
    id: 'pre_ov_4',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:00:01.800Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    message: '1 critic ihlali tespit edildi.',
  },
  {
    id: 'pre_ov_5',
    type: 'violation',
    step: 'check',
    timestamp: '2026-12-15T12:00:01.810Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    message:
      '"title" metninde iç sistem/terim sızıntısı tespit edildi: bar_percent.',
    payload: {
      code: 'NO_SYSTEM_META_TERMS',
      slot: 'title',
      slot_kind: 'copy',
      repairable: true,
      previous_value: 'bar_percent Çeyreklik Müşteri Hedefi',
    },
  },
  {
    id: 'pre_ov_6',
    type: 'repair',
    step: 'repair',
    timestamp: '2026-12-15T12:00:02.250Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    model: 'gemini-neon',
    message: 'Hedefli copy onarım turu #1 ("title") tamamlandı.',
    payload: {
      attempt: 1,
      target_slot: 'title',
      target_scope: 'copy_slot',
      previous_value: 'bar_percent Çeyreklik Müşteri Hedefi',
      new_value: 'Çeyreklik Yeni Müşteri Hedefi',
    },
  },
  {
    id: 'pre_ov_7',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:00:02.400Z',
    section_id: 'sec_1',
    component: 'ProgressTrackCard',
    message: 'Critic doğrulaması başarıyla geçti.',
  },
];

const sourceReportSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent:
      'Kaynak bağlantısı ve erişim tarihiyle sektör büyüme metriklerini karolarda göster.',
    d: 'SELECT',
    component: 'MetricTileGrid',
    reason: 'Kaynaklı çoklu sayısal göstergeler için MetricTileGrid seçildi.',
    slots: {
      section_title: 'E-Ticaret Büyüme Göstergeleri',
      section_description:
        'Resmi istatistik yayınından alınan doğrulanmış dönemsel metrikler.',
      metrics: {
        value: [
          { label: 'Yıllık İşlem Hacmi', value: 1850, unit: 'milyar TL' },
          { label: 'Sipariş Adedi', value: 5870000, unit: 'adet' },
          { label: 'Mobil Payı', value: 74, unit: '%' },
        ],
        provenance: 'source',
        citation: {
          url: 'https://eticaret.gov.tr/istatistikler',
          accessed: '2026-12-15',
        },
      },
      columns: 3,
    },
  },
  {
    section_id: 'sec_2',
    intent:
      'Atıfı eksik bir harici kaynak metriğinin unresolved olarak işaretlenmesini incele.',
    d: 'SELECT',
    component: 'ProgressTrackCard',
    reason: 'Kaynak atıf kontrolü gösterimi için ProgressTrackCard seçildi.',
    slots: {
      title: 'Karbon Azaltım Hedefi',
      subtitle: 'Atıf bilgisi eksik dış kaynak verisi (unresolved örneği).',
      unit_label: 'ton CO2',
      overflow_badge_label: 'Hedef Aşıldı',
      current: {
        value: 420,
        provenance: 'source',
      } as unknown as { value: number; provenance: 'user' },
      target: {
        value: 600,
        provenance: 'sample',
      },
    },
    derived: computeProgressDerived(420, 600),
  },
];

const sourceReportTrace: TraceEvent[] = [
  {
    id: 'pre_src_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-15T12:05:01.000Z',
    section_id: 'sec_1',
    message: '2 aday bileşen belirlendi.',
    payload: { candidates: ['MetricTileGrid', 'DataTableSummary'] },
  },
  {
    id: 'pre_src_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:05:01.400Z',
    section_id: 'sec_1',
    component: 'MetricTileGrid',
    model: 'gemini-neon',
    message: 'MetricTileGrid bileşeni seçildi.',
  },
  {
    id: 'pre_src_3',
    type: 'fill',
    step: 'fill',
    timestamp: '2026-12-15T12:05:01.600Z',
    section_id: 'sec_1',
    component: 'MetricTileGrid',
    message: 'source provenance ve citation verisi bağlamdan bağlandı.',
  },
  {
    id: 'pre_src_4',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:05:01.800Z',
    section_id: 'sec_1',
    component: 'MetricTileGrid',
    message: 'sec_1 critic doğrulaması başarıyla geçti.',
  },
  {
    id: 'pre_src_5',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:05:02.100Z',
    section_id: 'sec_2',
    component: 'ProgressTrackCard',
    model: 'gemini-neon',
    message: 'ProgressTrackCard bileşeni seçildi.',
  },
  {
    id: 'pre_src_6',
    type: 'violation',
    step: 'check',
    timestamp: '2026-12-15T12:05:02.400Z',
    section_id: 'sec_2',
    component: 'ProgressTrackCard',
    message:
      '"current" slotunda provenance="source" için geçerli citation: { url, accessed } zorunludur.',
    payload: {
      code: 'MISSING_SOURCE_CITATION',
      slot: 'current',
      slot_kind: 'data',
      repairable: false,
    },
  },
  {
    id: 'pre_src_7',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:05:02.600Z',
    message:
      'Data slotuna dokunulmadı; atıf eksikliği unresolved listesinde raporlandı.',
  },
];

const partialNoFitSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent: 'Restoran rezervasyon sayfası açılış alanı',
    d: 'SELECT',
    component: 'HeroSection',
    reason: 'Karşılama başlığı ve temel eylem için HeroSection uygun.',
    slots: {
      eyebrow: 'Rezervasyon',
      headline: 'Akşam yemeğiniz için yerinizi önceden ayırtın',
      subheadline:
        'Sezonluk menümüzü inceleyin, grup kurallarına göz atın ve uygun saatinizi planlayın.',
      primary_cta_label: 'Menüyü İncele',
      secondary_cta_label: 'Soruları Gör',
      alignment: 'left',
    },
  },
  {
    section_id: 'sec_2',
    intent: 'Etkileşimli salon masa planı seçicisi ve tarih-saat takvim modülü',
    d: 'NO_FIT',
    missing: ['InteractiveSeatMap', 'CalendarBookingPicker'],
    reason:
      'Katalogdaki 11 bileşen arasında etkileşimli masa planı veya takvim rezervasyon seçicisi bulunmuyor.',
  },
  {
    section_id: 'sec_3',
    intent: 'Rezervasyon iptal ve grup kuralları SSS bölümü',
    d: 'SELECT',
    component: 'FaqAccordion',
    reason: 'Soru-cevap kuralları için FaqAccordion uygun.',
    slots: {
      section_title: 'Rezervasyon Kuralları',
      section_description: 'Sık sorulan iptal ve oturma düzeni bilgileri.',
      items: {
        value: [
          {
            question: 'Rezervasyon iptali en geç ne zaman yapılabilir?',
            answer:
              'Rezervasyon saatinden 4 saat öncesine kadar ücretsiz iptal yapılabilir.',
          },
          {
            question: 'Kalabalık gruplar için ön bildirim gerekir mi?',
            answer:
              '8 kişi ve üzeri gruplar için en az 24 saat önceden teyit alınır.',
          },
        ],
        provenance: 'sample',
      },
      allow_multiple_open: false,
    },
  },
  {
    section_id: 'sec_4',
    intent: 'Sayfa sonu kurumsal alt bilgi çubuğu',
    d: 'SELECT',
    component: 'FooterInfoBar',
    reason: 'Alt bilgi ve telif satırı için FooterInfoBar uygun.',
    slots: {
      brand_name: 'Lokal Masa',
      tagline: 'İstanbul, Karaköy',
      copyright_text: '2026 Lokal Masa. Tüm hakları saklıdır.',
    },
  },
];

const partialNoFitTrace: TraceEvent[] = [
  {
    id: 'pre_nf_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-15T12:10:01.000Z',
    section_id: 'sec_1',
    message: 'HeroSection aday olarak belirlendi.',
  },
  {
    id: 'pre_nf_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:10:01.300Z',
    section_id: 'sec_1',
    component: 'HeroSection',
    model: 'gemini-neon',
    message: 'HeroSection bileşeni seçildi.',
  },
  {
    id: 'pre_nf_3',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:10:01.700Z',
    section_id: 'sec_2',
    model: 'gemini-neon',
    message: 'sec_2 için katalog dışı bileşen önerildi; 1 kez düzeltme istendi.',
  },
  {
    id: 'pre_nf_4',
    type: 'no_fit',
    step: 'no_fit',
    timestamp: '2026-12-15T12:10:02.100Z',
    section_id: 'sec_2',
    message: 'NO_FIT katalog boşluğu kararı kesinleştirildi.',
    payload: { missing: ['InteractiveSeatMap', 'CalendarBookingPicker'] },
  },
  {
    id: 'pre_nf_5',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:10:02.500Z',
    section_id: 'sec_3',
    component: 'FaqAccordion',
    model: 'gemini-neon',
    message: 'FaqAccordion bileşeni seçildi.',
  },
  {
    id: 'pre_nf_6',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:10:02.800Z',
    section_id: 'sec_4',
    component: 'FooterInfoBar',
    model: 'gemini-neon',
    message: 'FooterInfoBar bileşeni seçildi.',
  },
  {
    id: 'pre_nf_7',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:10:03.100Z',
    message:
      'Sayfa denetimi tamamlandı (page_status=PARTIAL_NO_FIT, errors=0, warnings=0).',
  },
];

const fallbackSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent: 'Sayfa sonu demo aksiyon bloğu (2 onarım turu sonrası fallback testi)',
    d: 'SELECT',
    component: 'PrimaryActionBlock',
    reason: 'Odaklı dönüşüm çağrısı için PrimaryActionBlock seçildi.',
    slots: {
      headline: 'Bir Sonraki Adıma Hazır mısınız?',
      description:
        'İhtiyacınıza uygun akışı birkaç dakika içinde değerlendirip uygulamaya geçin.',
      primary_action_label: 'Şimdi Başla',
      secondary_action_label: 'Daha Fazla Bilgi',
      emphasis: 'strong',
    },
  },
];

const fallbackTrace: TraceEvent[] = [
  {
    id: 'pre_fb_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-15T12:15:01.000Z',
    section_id: 'sec_1',
    message: 'PrimaryActionBlock aday olarak belirlendi.',
  },
  {
    id: 'pre_fb_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:15:01.300Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    model: 'gemini-neon',
    message: 'PrimaryActionBlock bileşeni seçildi.',
  },
  {
    id: 'pre_fb_3',
    type: 'violation',
    step: 'check',
    timestamp: '2026-12-15T12:15:01.600Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    message: '"headline" slotu 80 karakter sınırını aşıyor (108 karakter).',
    payload: {
      code: 'SLOT_BUDGET_LIMIT',
      slot: 'headline',
      slot_kind: 'copy',
      repairable: true,
      previous_value:
        'Hemen ücretsiz canlı ürün demosu talep ederek tüm ekiplerinizin dönüşüm süreçlerini bugünden itibaren hızlandırın',
    },
  },
  {
    id: 'pre_fb_4',
    type: 'repair',
    step: 'repair',
    timestamp: '2026-12-15T12:15:02.000Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    model: 'gemini-neon',
    message: 'Hedefli copy onarım turu #1 ("headline") tamamlandı.',
    payload: {
      attempt: 1,
      target_slot: 'headline',
      previous_value:
        'Hemen ücretsiz canlı ürün demosu talep ederek tüm ekiplerinizin dönüşüm süreçlerini bugünden itibaren hızlandırın',
      new_value: 'TODO: Canlı Ürün Demosu Başlığı',
    },
  },
  {
    id: 'pre_fb_5',
    type: 'violation',
    step: 'check',
    timestamp: '2026-12-15T12:15:02.300Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    message: '"headline" metninde iç sistem/terim sızıntısı tespit edildi: TODO.',
    payload: {
      code: 'NO_SYSTEM_META_TERMS',
      slot: 'headline',
      slot_kind: 'copy',
      repairable: true,
      previous_value: 'TODO: Canlı Ürün Demosu Başlığı',
    },
  },
  {
    id: 'pre_fb_6',
    type: 'repair',
    step: 'repair',
    timestamp: '2026-12-15T12:15:02.700Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    model: 'gemini-neon',
    message: 'Hedefli copy onarım turu #2 ("headline") tamamlandı.',
    payload: {
      attempt: 2,
      target_slot: 'headline',
      previous_value: 'TODO: Canlı Ürün Demosu Başlığı',
      new_value: 'TODO',
    },
  },
  {
    id: 'pre_fb_7',
    type: 'fallback',
    step: 'fallback',
    timestamp: '2026-12-15T12:15:03.000Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    message:
      '2 onarım turu sonunda geçemeyen copy slotları sözleşme varsayılanına çekildi: headline.',
    payload: {
      reverted_slots: ['headline'],
      data_slots_untouched: true,
      previous_value: 'TODO: Canlı Ürün Demosu Başlığı',
      new_value: 'Bir Sonraki Adıma Hazır mısınız?',
    },
  },
  {
    id: 'pre_fb_8',
    type: 'check',
    step: 'fallback',
    timestamp: '2026-12-15T12:15:03.200Z',
    section_id: 'sec_1',
    component: 'PrimaryActionBlock',
    message: 'Fallback sonrası critic doğrulaması geçti.',
  },
];

const miniRotaCleanSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent:
      'MiniRota hafta sonu gezi rehberi sayfasının başlık, öne çıkan rotalar ve sık sorulan sorular düzenini denetle.',
    d: 'SELECT',
    component: 'HeroSection',
    reason:
      'Sayfanın mevcut karşılama başlığı ve çağrı düzeni HeroSection sözleşmesine tamamen uyumlu.',
    slots: {
      eyebrow: 'MiniRota · Hafta Sonu Rehberi',
      headline: 'Şehre yakın sakin rotaları dakikalar içinde planla',
      subheadline:
        'Ulaşım süresi, yürüyüş zorluğu ve yerel durak notlarıyla doğrulanmış kısa rota kartları.',
      primary_cta_label: 'Rotaları İncele',
      secondary_cta_label: 'Bölge Seç',
      alignment: 'left',
    },
  },
  {
    section_id: 'sec_2',
    intent: 'MiniRota öne çıkan hafta sonu rotaları bilgi kartları',
    d: 'SELECT',
    component: 'FeatureGrid',
    reason: 'Kısa rota özetleri FeatureGrid yapısıyla birebir örtüşüyor.',
    slots: {
      section_title: 'Bu Haftanın Sakin Rotaları',
      section_description: 'Kullanıcı notlarıyla doğrulanmış üç yakın rota.',
      items: {
        value: [
          {
            title: 'Polonezköy Orman Parkuru',
            description: '45 dk ulaşım, 6 km düz yürüyüş yolu ve gölgeli dinlenme alanları.',
          },
          {
            title: 'Şile Deniz Feneri Hattı',
            description: '75 dk ulaşım, sahil yürüyüşü ve gün batımı seyir noktası.',
          },
          {
            title: 'Riva Kıyı Yolu',
            description: '55 dk ulaşım, aileye uygun kısa parkur ve yerel kahvaltı durakları.',
          },
        ],
        provenance: 'user',
      },
    },
  },
];

const miniRotaCleanTrace: TraceEvent[] = [
  {
    id: 'pre_mr_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-15T12:20:01.000Z',
    section_id: 'sec_1',
    message: '2 aday bileşen belirlendi.',
    payload: { candidates: ['HeroSection', 'FeatureGrid'] },
  },
  {
    id: 'pre_mr_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:20:01.300Z',
    section_id: 'sec_1',
    component: 'HeroSection',
    model: 'gemini-neon',
    message: 'HeroSection bileşeni mevcut sayfa yapısıyla eşleşti.',
  },
  {
    id: 'pre_mr_3',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-15T12:20:01.600Z',
    section_id: 'sec_2',
    component: 'FeatureGrid',
    model: 'gemini-neon',
    message: 'FeatureGrid bileşeni mevcut sayfa yapısıyla eşleşti.',
  },
  {
    id: 'pre_mr_4',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-15T12:20:01.900Z',
    message:
      'Sayfa denetimi tamamlandı (page_status=COMPLETE, errors=0, warnings=0). Slop veya kural ihlali bulunmadı; sayfaya müdahale edilmedi.',
  },
];

const saasPricingSections: SectionDecision[] = [
  {
    section_id: 'sec_1',
    intent:
      'Ürün sitesinin kalabalık üst menüsünü sadeleştir, şeffaf fiyatlandırma planlarını ve önce/sonra karşılaştırma matrisini oluştur.',
    d: 'SELECT',
    component: 'PricingTierGrid',
    reason:
      'Doğrulanmış paket fiyatları ve kapsam maddeleri için PricingTierGrid en net eşleşmedir.',
    slots: {
      section_title: 'Şeffaf Abonelik Planları',
      section_description:
        'Gizli ücret olmadan ekip büyüklüğüne uygun paketi seçin.',
      billing_note: 'Fiyatlar aylık faturalandırma üzerinden verilmiştir.',
      tiers: {
        value: [
          {
            name: 'Başlangıç',
            price: '₺490',
            period: 'ay',
            description: 'Küçük ekipler ve ilk denetimler için.',
            features: ['Aylık 20 sayfa analizi', '16 temel bileşen kataloğu'],
            cta_label: 'Başlangıç Seç',
          },
          {
            name: 'Ekip',
            price: '₺1.490',
            period: 'ay',
            description: 'Aktif ürün ve tasarım ekipleri için.',
            features: [
              'Sınırsız sayfa denetimi',
              'Canlı onarım ve tam site çıktısı',
              'Kaynak atfı doğrulama',
            ],
            cta_label: 'Ekip Planına Geç',
            recommended: true,
          },
        ],
        provenance: 'user',
      },
    },
  },
  {
    section_id: 'sec_2',
    intent: 'Eski manuel denetim ile UX Ustası akışını yan yana karşılaştır.',
    d: 'SELECT',
    component: 'ComparisonMatrix',
    reason:
      'İki yaklaşımın somut farklarını satır bazlı göstermek için ComparisonMatrix seçildi.',
    slots: {
      section_title: 'Manuel Kontrol vs UX Ustası',
      section_description: 'Slop tespiti ve bileşen doğrulama farkları.',
      left_label: 'Manuel Süreç',
      right_label: 'UX Ustası',
      rows: {
        value: [
          {
            criterion: 'Slop ve kural kontrolü',
            left: 'Gözden kaçabilen elle inceleme',
            right: '10 deterministik kural ile anlık kontrol',
          },
          {
            criterion: 'Veri güvenilirliği',
            left: 'Varsayılan/örnek sayılar karışabilir',
            right: 'Zorunlu provenance ve kaynak atfı',
          },
        ],
        provenance: 'user',
      },
    },
  },
];

const saasPricingTrace: TraceEvent[] = [
  {
    id: 'pre_sp_1',
    type: 'shortlist',
    step: 'shortlist',
    timestamp: '2026-12-17T13:45:01.000Z',
    section_id: 'sec_1',
    message: '3 aday bileşen belirlendi.',
    payload: {
      candidates: ['PricingTierGrid', 'ComparisonMatrix', 'DataTableSummary'],
      scored_candidates: [
        { component: 'PricingTierGrid', score: 6, matched_intents: ['fiyatlandırma plan kartları'] },
        { component: 'ComparisonMatrix', score: 5, matched_intents: ['önce ve sonra karşılaştırması'] },
        { component: 'DataTableSummary', score: 2, matched_intents: ['özet veri tablosu'] },
      ],
    },
  },
  {
    id: 'pre_sp_2',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-17T13:45:01.350Z',
    section_id: 'sec_1',
    component: 'PricingTierGrid',
    model: 'gemini-neon',
    message: 'PricingTierGrid bileşeni deneme için seçildi.',
  },
  {
    id: 'pre_sp_3',
    type: 'fill',
    step: 'fill',
    timestamp: '2026-12-17T13:45:01.600Z',
    section_id: 'sec_1',
    component: 'PricingTierGrid',
    message: 'Kullanıcı fiyatlandırma paketleri değiştirilmeden bağlandı.',
  },
  {
    id: 'pre_sp_4',
    type: 'violation',
    step: 'check',
    timestamp: '2026-12-17T13:45:01.800Z',
    section_id: 'sec_1',
    component: 'PricingTierGrid',
    message: '"section_title" metninde taslak ifadesi (TODO) tespit edildi.',
    payload: {
      code: 'NO_SYSTEM_META_TERMS',
      slot: 'section_title',
      slot_kind: 'copy',
      repairable: true,
      previous_value: 'TODO: Abonelik Planları',
    },
  },
  {
    id: 'pre_sp_5',
    type: 'repair',
    step: 'repair',
    timestamp: '2026-12-17T13:45:02.150Z',
    section_id: 'sec_1',
    component: 'PricingTierGrid',
    model: 'gemini-neon',
    message: 'Hedefli copy onarım turu #1 ("section_title") tamamlandı.',
    payload: {
      attempt: 1,
      target_slot: 'section_title',
      target_scope: 'copy_slot',
      previous_value: 'TODO: Abonelik Planları',
      new_value: 'Şeffaf Abonelik Planları',
    },
  },
  {
    id: 'pre_sp_6',
    type: 'select',
    step: 'select',
    timestamp: '2026-12-17T13:45:02.450Z',
    section_id: 'sec_2',
    component: 'ComparisonMatrix',
    model: 'gemini-neon',
    message: 'ComparisonMatrix bileşeni seçildi.',
  },
  {
    id: 'pre_sp_7',
    type: 'fill',
    step: 'fill',
    timestamp: '2026-12-17T13:45:02.700Z',
    section_id: 'sec_2',
    component: 'ComparisonMatrix',
    message: 'Karşılaştırma satırları kullanıcı verisiyle bağlandı.',
  },
  {
    id: 'pre_sp_8',
    type: 'check',
    step: 'check',
    timestamp: '2026-12-17T13:45:02.950Z',
    message: 'Sayfa denetimi tamamlandı (page_status=COMPLETE, errors=0, warnings=0).',
  },
];

export const DEMO_PRESETS: readonly DemoPreset[] = [
  {
    id: 'progress-overflow',
    label: 'Satış Hedefi İlerleme Kartı (Taşma ve Onarım)',
    summary:
      'Hedef aşımında çubuğun %100 sınırında kesilmesi, gerçek oranın korunması ve başlık metninin onarılması.',
    mode: 'single',
    orch_mode: 'strict',
    intent:
      'Çeyreklik 120 yeni müşteri hedefinde 156 müşteriye ulaşılan satış ekibi için hedef aşımını koruyan ilerleme takip kartı oluştur.',
    contextJson: JSON.stringify(
      {
        current: { value: 156, provenance: 'user' },
        target: { value: 120, provenance: 'user' },
      },
      null,
      2,
    ),
    targetPage: {
      internalPath: 'internal://satis-ekibi/q4-hedef-takip',
      brandName: 'Satış Operasyon Panosu',
      pageTitle: 'Q4 Satış Hedefi ve İlerleme Ekranı',
      categoryLabel: 'Metrik / İlerleme Sayfası',
      overview:
        'Satış operasyon ekibinin çeyreklik 120 müşteri hedefine karşılık 156 müşteriye ulaştığı dönem özeti. Başlıkta teknik terim sızıntısı bulunuyor; yalnızca sorunlu başlık alanı yerinde onarılır.',
      elementsOnPage: [
        'Gerçekleşen müşteri sayısı: 156 (kullanıcı verisi)',
        'Çeyreklik hedef: 120 (kullanıcı verisi)',
        'Taşma etiketi ve görsel %100 çubuk sınırı',
      ],
      pageBlocks: [
        {
          label: 'Hedef Özeti',
          heading: 'bar_percent Çeyreklik Müşteri Hedefi',
          body: 'Q4 satış ekibi 120 müşteri hedefini aşarak 156 yeni müşteriye ulaştı.',
          meta: '156 / 120 müşteri · %130',
        },
        {
          label: 'Dönem Notu',
          heading: 'Saha ve dijital kanal katkısı',
          body: 'Veriler kullanıcı tarafından sağlanan güncel CRM dışa aktarımından alınmıştır.',
          meta: 'Kullanıcı verisi',
        },
      ],
    },
    recording: makeRecording({
      id: 'progress_overflow',
      intent:
        'Çeyreklik 120 yeni müşteri hedefinde 156 müşteriye ulaşılan satış ekibi için hedef aşımını koruyan ilerleme takip kartı oluştur.',
      mode: 'single',
      orch_mode: 'strict',
      sections: overflowSections,
      trace: overflowTrace,
    }),
  },
  {
    id: 'source-citation',
    label: 'E-Ticaret Kaynaklı Rapor (Atıf Denetimi)',
    summary:
      'Geçerli dış kaynak atıfı ile atıfı eksik kaynak verisinin ayrı ayrı işaretlenmesi.',
    mode: 'page',
    orch_mode: 'strict',
    intent:
      'Resmi istatistik raporundan alınan e-ticaret büyüme metriklerini kaynak bağlantısı ve erişim tarihiyle göster.',
    contextJson: JSON.stringify(
      {
        metrics: {
          value: [
            { label: 'Yıllık İşlem Hacmi', value: 1850, unit: 'milyar TL' },
            { label: 'Sipariş Adedi', value: 5870000, unit: 'adet' },
            { label: 'Mobil Payı', value: 74, unit: '%' },
          ],
          provenance: 'source',
          citation: {
            url: 'https://eticaret.gov.tr/istatistikler',
            accessed: '2026-12-15',
          },
        },
      },
      null,
      2,
    ),
    targetPage: {
      internalPath: 'internal://raporlar/e-ticaret-metrikleri',
      brandName: 'Sektör Veri Bülteni',
      pageTitle: 'Resmi E-Ticaret Büyüme ve Sürdürülebilirlik Raporu',
      categoryLabel: 'Kaynaklı Rapor Ekranı',
      overview:
        'Dış kaynaktan alınan hacim, sipariş ve mobil pay metriklerinin atıf bağlantısıyla sunulması ve atıfı eksik kaynak verisinin ayrı işaretlenmesi.',
      elementsOnPage: [
        '3 adet kaynaklı (source + url + accessed) büyüme metriği',
        'Atıfı eksik harici kaynak verisi denetim kontrolü',
      ],
      pageBlocks: [
        {
          label: 'Büyüme Göstergeleri',
          heading: 'Yıllık hacim 1.850 milyar TL',
          body: '5.870.000 sipariş ve %74 mobil pay oranı resmi bülten bağlantısıyla sunuluyor.',
          meta: 'eticaret.gov.tr · 2026-12-15',
        },
        {
          label: 'Karbon Hedefi',
          heading: '420 / 600 ton CO2 azaltımı',
          body: 'Harici kaynak olarak işaretlenen bu satırda URL ve erişim tarihi eksik.',
          meta: 'Atıf kontrolü gerekli',
        },
      ],
    },
    recording: makeRecording({
      id: 'source_citation',
      intent:
        'Resmi istatistik raporundan alınan e-ticaret büyüme metriklerini kaynak bağlantısı ve erişim tarihiyle göster.',
      mode: 'page',
      orch_mode: 'strict',
      sections: sourceReportSections,
      trace: sourceReportTrace,
    }),
  },
  {
    id: 'partial-no-fit',
    label: 'Restoran Rezervasyon Sayfası (Katalog Dışı Bölüm)',
    summary:
      'Karşılama, SSS ve alt bilgi yerleşirken masa planı ve takvim seçicisinin eksik bölüm olarak işaretlenmesi.',
    mode: 'page',
    orch_mode: 'strict',
    intent:
      'Restoran rezervasyon sayfası oluştur: açılış hero alanı, etkileşimli salon masa planı seçicisi, tarih-saat takvim modülü, SSS bölümü ve alt bilgi çubuğu.',
    contextJson: JSON.stringify(
      {
        items: {
          value: [
            {
              question: 'Rezervasyon iptali en geç ne zaman yapılabilir?',
              answer:
                'Rezervasyon saatinden 4 saat öncesine kadar ücretsiz iptal yapılabilir.',
            },
          ],
          provenance: 'sample',
        },
      },
      null,
      2,
    ),
    targetPage: {
      internalPath: 'internal://lokal-masa/rezervasyon',
      brandName: 'Lokal Masa Karaköy',
      pageTitle: 'Lokal Masa: Rezervasyon, Masa Planı ve Kurallar',
      categoryLabel: 'Randevu / Harita İçeren Sayfa',
      overview:
        'Karşılama alanı, etkileşimli masa planı seçicisi, tarih-saat takvimi, SSS ve alt bilgi barındıran karma sayfa. Katalog dışı yetenekler uydurulmaz, eksik olarak işaretlenir.',
      elementsOnPage: [
        'Karşılama açılış bloğu (HeroSection)',
        'Etkileşimli masa planı ve takvim seçicisi (katalog dışı)',
        'İptal kuralları SSS ve kurumsal alt bilgi',
      ],
      pageBlocks: [
        {
          label: 'Karşılama',
          heading: 'Akşam yemeğiniz için yerinizi önceden ayırtın',
          body: 'Sezonluk menümüzü inceleyin ve uygun saatinizi planlayın.',
          meta: 'HeroSection uyumlu',
        },
        {
          label: 'Salon Planı ve Takvim',
          heading: 'Etkileşimli Masa Seçici + Tarih/Saat Modülü',
          body: 'Katalogdaki 11 bileşende bulunmayan özel etkileşim gereksinimi.',
          meta: 'Katalog dışı (NO_FIT)',
        },
      ],
    },
    recording: makeRecording({
      id: 'partial_no_fit',
      intent:
        'Restoran rezervasyon sayfası oluştur: açılış hero alanı, etkileşimli salon masa planı seçicisi, tarih-saat takvim modülü, SSS bölümü ve alt bilgi çubuğu.',
      mode: 'page',
      orch_mode: 'strict',
      sections: partialNoFitSections,
      trace: partialNoFitTrace,
    }),
  },
  {
    id: 'copy-fallback',
    label: 'Ürün Demo Çağrı Bandı (Otomatik Güvenli Dönüş)',
    summary:
      'İki onarım turunda düzelmeyen başlık metninin güvenli sözleşme metnine geri çekilmesi.',
    mode: 'single',
    orch_mode: 'strict',
    intent:
      'Sayfa sonunda ziyaretçileri canlı ürün demosu talep etmeye yönlendiren odaklı birincil eylem bloğu hazırla.',
    contextJson: '{}',
    targetPage: {
      internalPath: 'internal://urun-tanitim/demo-aksiyon',
      brandName: 'Ürün Tanıtım Sayfası',
      pageTitle: 'Ürün Tanıtım Sayfası: Demo ve Dönüşüm Bandı',
      categoryLabel: 'Ürün Tanıtım Sayfası',
      overview:
        'Ziyaretçileri canlı ürün demosu talep etmeye yönlendiren sayfa sonu eylem bloğu. 2 onarım turundan geçemeyen metin sözleşme varsayılanına güvenle geri çekilir.',
      elementsOnPage: [
        'Odaklı başlık ve açıklama (karakter bütçesi denetimli)',
        'Birincil demo aksiyonu ve ikincil bilgi bağlantısı',
      ],
      pageBlocks: [
        {
          label: 'Dönüşüm Bandı',
          heading:
            'Hemen ücretsiz canlı ürün demosu talep ederek tüm ekiplerinizin dönüşüm süreçlerini bugünden itibaren hızlandırın',
          body: 'Karakter bütçesini aşan başlık yerinde denetlenir ve güvenli metne çekilir.',
          meta: '80 karakter sınırı denetimi',
        },
      ],
    },
    recording: makeRecording({
      id: 'copy_fallback',
      intent:
        'Sayfa sonunda ziyaretçileri canlı ürün demosu talep etmeye yönlendiren odaklı birincil eylem bloğu hazırla.',
      mode: 'single',
      orch_mode: 'strict',
      sections: fallbackSections,
      trace: fallbackTrace,
    }),
  },
  {
    id: 'minirota-clean',
    label: 'MiniRota Gezi Sayfası (Temiz Sayfa — Slop Yok)',
    summary:
      'Gerçek bir kural ihlali veya slop bulunmadığında sayfaya dokunulmadan temiz denetim sonucunun gösterilmesi.',
    mode: 'page',
    orch_mode: 'strict',
    intent:
      'MiniRota hafta sonu gezi rehberi sayfasını denetle: başlık, öne çıkan sakin rotalar ve ulaşım notlarında kural ihlali veya slop yoksa sayfaya dokunma.',
    contextJson: JSON.stringify(
      {
        items: {
          value: [
            {
              title: 'Polonezköy Orman Parkuru',
              description: '45 dk ulaşım, 6 km düz yürüyüş yolu ve gölgeli dinlenme alanları.',
            },
            {
              title: 'Şile Deniz Feneri Hattı',
              description: '75 dk ulaşım, sahil yürüyüşü ve gün batımı seyir noktası.',
            },
            {
              title: 'Riva Kıyı Yolu',
              description: '55 dk ulaşım, aileye uygun kısa parkur ve yerel kahvaltı durakları.',
            },
          ],
          provenance: 'user',
        },
      },
      null,
      2,
    ),
    targetPage: {
      internalPath: 'https://minirota.local/hafta-sonu-rotalari',
      brandName: 'MiniRota',
      pageTitle: 'Şehre yakın sakin rotaları dakikalar içinde planla',
      categoryLabel: 'Temiz Sayfa Örneği (Slop Yok)',
      overview:
        'Ulaşım süresi, yürüyüş zorluğu ve yerel durak notlarıyla hazırlanmış sade hafta sonu rota sayfası. İçerik bütçesi, köken ve okunabilirlik kurallarına tamamen uygundur.',
      elementsOnPage: [
        'Sade karşılama başlığı ve tekil odak eylemi (HeroSection uyumlu)',
        'Doğrulanmış 3 yakın rota kartı (FeatureGrid uyumlu, kullanıcı verisi)',
        'Sıfır teknik terim sızıntısı ve sıfır görsel gürültü',
      ],
      pageBlocks: [
        {
          label: 'Polonezköy · 45 dk',
          heading: 'Polonezköy Orman Parkuru',
          body: '6 km düz yürüyüş yolu, gölgeli mola noktaları ve hafta sonu sabah servisi.',
          meta: 'Kolay parkur · Kullanıcı verisi',
        },
        {
          label: 'Şile · 75 dk',
          heading: 'Şile Deniz Feneri Hattı',
          body: 'Sahil hattı boyunca yürüyüş ve gün batımı seyir terası.',
          meta: 'Orta parkur · Kullanıcı verisi',
        },
        {
          label: 'Riva · 55 dk',
          heading: 'Riva Kıyı Yolu',
          body: 'Aileye uygun kısa rota ve yerel kahvaltı durakları.',
          meta: 'Kolay parkur · Kullanıcı verisi',
        },
      ],
      isCleanBaseline: true,
    },
    recording: makeRecording({
      id: 'minirota_clean',
      intent:
        'MiniRota hafta sonu gezi rehberi sayfasını denetle: başlık, öne çıkan sakin rotalar ve ulaşım notlarında kural ihlali veya slop yoksa sayfaya dokunma.',
      mode: 'page',
      orch_mode: 'strict',
      sections: miniRotaCleanSections,
      trace: miniRotaCleanTrace,
    }),
  },
  {
    id: 'saas-pricing-comparison',
    label: 'SaaS Fiyatlandırma ve Karşılaştırma (Yeni Bileşenler)',
    summary:
      'Yeni eklenen PricingTierGrid ve ComparisonMatrix bileşenlerinin aday puanlaması, canlı başlık onarımı ve tam site çıktısıyla gösterimi.',
    mode: 'page',
    orch_mode: 'strict',
    intent:
      'SaaS ürün sayfası için şeffaf fiyatlandırma planları ve manuel süreç ile UX Ustası arasındaki farkları gösteren karşılaştırma matrisi kur.',
    contextJson: JSON.stringify(
      {
        tiers: {
          value: [
            {
              name: 'Başlangıç',
              price: '₺490',
              period: 'ay',
              description: 'Küçük ekipler için.',
              features: ['Aylık 20 sayfa analizi', '16 temel bileşen kataloğu'],
              cta_label: 'Başlangıç Seç',
            },
            {
              name: 'Ekip',
              price: '₺1.490',
              period: 'ay',
              description: 'Aktif ürün ekipleri için.',
              features: [
                'Sınırsız sayfa denetimi',
                'Canlı onarım ve tam site çıktısı',
              ],
              cta_label: 'Ekip Planına Geç',
              recommended: true,
            },
          ],
          provenance: 'user',
        },
        rows: {
          value: [
            {
              criterion: 'Slop ve kural kontrolü',
              left: 'Elle inceleme',
              right: '10 deterministik kural ile anlık kontrol',
            },
            {
              criterion: 'Veri güvenilirliği',
              left: 'Varsayılan sayılar karışabilir',
              right: 'Zorunlu provenance ve kaynak atfı',
            },
          ],
          provenance: 'user',
        },
      },
      null,
      2,
    ),
    targetPage: {
      internalPath: 'internal://urun-sayfasi/fiyatlandirma-ve-karsilastirma',
      brandName: 'BulutAkış SaaS',
      pageTitle: 'Ekibiniz için şeffaf abonelik ve süreç karşılaştırması',
      categoryLabel: 'SaaS Ürün & Fiyatlandırma',
      overview:
        'Taslak başlık ve dağınık paket metinleri yerine doğrulanmış fiyatlandırma planları ve somut karşılaştırma matrisi kurulur.',
      elementsOnPage: [
        'Şeffaf abonelik paketleri (PricingTierGrid)',
        'Eski süreç / Yeni sistem fark matrisi (ComparisonMatrix)',
        'Doğrulanmış ekip güven notları ve kurumsal destek bilgisi',
      ],
      pageBlocks: [
        {
          label: 'Fiyatlandırma Bloğu',
          heading: 'TODO: Abonelik Planları',
          body: 'Taslak başlık ve karmaşık metin bloğu yerine doğrulanmış paket kartları yerleştirilecek.',
          meta: 'Kesin slop: TODO başlığı',
        },
        {
          label: 'Kurumsal Destek',
          heading: 'Türkçe teknik destek ve kurulum rehberi',
          body: 'Tüm ekip planlarında aynı gün kurulum desteği ve erişilebilirlik raporu dahildir.',
          meta: 'Özgün bölüm · Korunur',
        },
      ],
    },
    recording: makeRecording({
      id: 'saas_pricing_comparison',
      intent:
        'SaaS ürün sayfası için şeffaf fiyatlandırma planları ve manuel süreç ile UX Ustası arasındaki farkları gösteren karşılaştırma matrisi kur.',
      mode: 'page',
      orch_mode: 'strict',
      sections: saasPricingSections,
      trace: saasPricingTrace,
    }),
  },
];
