import type { BaseComponentId, ComponentContract } from '@/types/contracts';

/**
 * UX Ustası — 16 Base Component Kataloğu
 *
 * Kurallar:
 * - Katalogda tanımlı 16 Base Component yer alır (BASE_COMPONENT_IDS ile birebir eşleşir).
 * - CatalogGapNotice bu katalogda yer almaz; karar şemasında d: 'NO_FIT' + missing ile temsil edilir.
 * - kind === 'data' olan hiçbir slotta default/uydurma değer bulunmaz.
 * - ProgressTrackCard içinde clamp_mode yoktur; görsel bar her zaman %100'de kesilir.
 */
export const BASE_COMPONENT_CATALOG: readonly ComponentContract[] = [
  {
    id: 'HeroSection',
    name: 'Hero Bölümü',
    category: 'hero',
    summary:
      'Sayfa veya ürün açılışında temel değer önerisini, açıklayıcı alt metni ve ana eylem çağrısını sunan üst vitrin bölümü.',
    supported_intents: [
      'ürün veya hizmet açılış ekranı',
      'sayfa üstü değer önerisi ve ana başlık',
      'kampanya veya duyuru giriş bloğu',
      'birincil ve ikincil aksiyonlu karşılama alanı',
    ],
    not_suitable_for: [
      'çok satırlı veri tablosu veya raporlama',
      'etkileşimli harita veya konum seçici',
      'video düzenleyici veya canlı yayın oynatıcı',
      'adım adım form sihirbazı',
    ],
    slots: [
      {
        name: 'eyebrow',
        kind: 'copy',
        required: false,
        default: 'Ürün Özeti',
        max_length: 48,
        description: 'Başlık üzerindeki kısa bağlam etiketi.',
      },
      {
        name: 'headline',
        kind: 'copy',
        required: true,
        default: 'Çalışma akışınızı net ve ölçülebilir hale getirin',
        max_length: 90,
        description: 'Sayfanın ana başlığı (H1).',
      },
      {
        name: 'subheadline',
        kind: 'copy',
        required: true,
        default:
          'Ekibinizin hedeflerini, verilerini ve önceliklerini tek bir düzenli arayüzde toplayın.',
        max_length: 200,
        description: 'Değer önerisini açan kısa destekleyici açıklama.',
      },
      {
        name: 'primary_cta_label',
        kind: 'copy',
        required: true,
        default: 'Hemen Başla',
        max_length: 32,
        description: 'Birincil aksiyon düğmesi metni.',
      },
      {
        name: 'secondary_cta_label',
        kind: 'copy',
        required: false,
        default: 'Detayları İncele',
        max_length: 32,
        description: 'İkincil aksiyon bağlantısı metni.',
      },
      {
        name: 'alignment',
        kind: 'config',
        required: false,
        allowed_values: ['left', 'center'],
        default: 'left',
        description: 'Başlık ve aksiyon bloğunun yatay hizalaması.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region (aria-labelledby ile H1 başlığa bağlı)',
      heading_hierarchy: 'Sayfada tekil <h1> barındırır.',
      keyboard_support: [
        'Tab ile birincil ve ikincil aksiyonlara sırayla odaklanılır',
        'Enter/Space ile aksiyonlar tetiklenir',
      ],
      aria_requirements: [
        'Bölüm kapsayıcısı aria-labelledby üzerinden ana başlığı referanslar',
        'Dekoratif görseller aria-hidden="true" olarak işaretlenir',
      ],
      screen_reader_notes:
        'Önce ana başlık, ardından alt açıklama ve birincil aksiyon okunacak DOM sırası korunmalıdır.',
      motion_and_contrast:
        'Başlık ve düğmelerde en az WCAG AA (4.5:1) kontrast; prefers-reduced-motion etkinse giriş animasyonu kapatılır.',
    },
  },
  {
    id: 'FeatureGrid',
    name: 'Özellik Izgarası',
    category: 'content',
    summary:
      'Bir ürünün veya hizmetin temel özelliklerini, faydalarını veya yeteneklerini çok sütunlu kart düzeninde özetler.',
    supported_intents: [
      'ürün özellik listesi ve fayda kartları',
      'hizmet kapsamı veya modül tanıtımı',
      'yetenek karşılaştırması olmadan çoklu özellik vitrini',
      'platform avantajlarını düzenli kartlarla sunma',
    ],
    not_suitable_for: [
      'sıralı ve bağımlı süreç adımları (StepGuideSection kullanılmalı)',
      'sayısal KPI panosu (MetricTileGrid kullanılmalı)',
      'filtrelenebilir veya sıralanabilir kayıt tablosu',
      'sürükle-bırak Kanban panosu',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Temel Özellikler',
        max_length: 72,
        description: 'Izgara bölümü başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'Günlük kullanım için tasarlanmış temel araçlar ve yetenekler.',
        max_length: 180,
        description: 'Özellik grubunu tanıtan kısa özet.',
      },
      {
        name: 'items',
        kind: 'data',
        required: true,
        value_shape: 'feature_items',
        requires_provenance: true,
        min_items: 1,
        max_items: 8,
        description:
          'Her biri başlık ve açıklama içeren özellik kayıtları (provenance zorunlu).',
      },
      {
        name: 'columns',
        kind: 'config',
        required: false,
        allowed_values: [2, 3, 4],
        default: 3,
        description: 'Masaüstü görünümde sütun sayısı.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + ul/li semantik liste yapısı',
      heading_hierarchy: 'Bölüm başlığı <h2>, kart başlıkları <h3> olarak konumlanır.',
      keyboard_support: [
        'Etkileşimli kart bağlantısı varsa standart Tab sırasını izler',
      ],
      aria_requirements: [
        'Kart listesi ul/li olarak işaretlenir; dekoratif ikonlar aria-hidden="true" taşır',
      ],
      screen_reader_notes:
        'Kart adedi liste öğesi olarak duyurulur; ikon metni başlığı tekrarlamamalıdır.',
      motion_and_contrast:
        'Kart yüzeyleri ile metin arasında en az 4.5:1 kontrast; hover efekti hareket azaltma tercihine uyar.',
    },
  },
  {
    id: 'ProgressTrackCard',
    name: 'İlerleme Takip Kartı',
    category: 'progress',
    summary:
      'Mevcut değerin hedef değere göre ilerlemesini gösteren kart. Görsel çubuk her zaman %100 sınırında kesilir; gerçek oran ve taşma bilgisi ayrı türetilmiş alanlarda korunur.',
    supported_intents: [
      'hedef ve gerçekleşen ilerleme takibi',
      'bütçe, kota veya satış hedefi doluluk göstergesi',
      'hedef aşımı (current > target) olan ilerleme kartı',
      'kurs, görev veya onboarding tamamlanma yüzdesi',
    ],
    not_suitable_for: [
      'zaman serisi veya çok eksenli grafik çizimi',
      'çok sayıda bağımsız KPI metriği listeleme (MetricTileGrid kullanılmalı)',
      'çok aşamalı metin rehberi (StepGuideSection kullanılmalı)',
      'canlı borsa mum grafiği veya finansal indikatör',
    ],
    slots: [
      {
        name: 'title',
        kind: 'copy',
        required: true,
        default: 'Hedef İlerlemesi',
        max_length: 64,
        description: 'İlerleme kartının başlığı.',
      },
      {
        name: 'subtitle',
        kind: 'copy',
        required: false,
        default: 'Mevcut döneme ait gerçekleşen ve hedef karşılaştırması.',
        max_length: 140,
        description: 'Hedef kapsamını açıklayan kısa alt metin.',
      },
      {
        name: 'unit_label',
        kind: 'copy',
        required: false,
        default: 'birim',
        max_length: 24,
        description: 'Sayısal değerlerin yanında gösterilecek birim etiketi.',
      },
      {
        name: 'overflow_badge_label',
        kind: 'copy',
        required: false,
        default: 'Hedef Aşıldı',
        max_length: 32,
        description: 'overflow === true durumunda gösterilecek durum etiketi.',
      },
      {
        name: 'current',
        kind: 'data',
        required: true,
        value_shape: 'number',
        requires_provenance: true,
        description: 'Gerçekleşen mevcut sayısal değer (varsayılan değer yasaktır).',
      },
      {
        name: 'target',
        kind: 'data',
        required: true,
        value_shape: 'number',
        requires_provenance: true,
        description: 'Hedeflenen sayısal değer (varsayılan değer yasaktır).',
      },
    ],
    derived_fields: [
      'percent',
      'bar_percent',
      'overflow',
      'overflow_amount',
      'overflow_percent',
    ],
    accessibility: {
      landmark_or_role: 'article + role="progressbar"',
      heading_hierarchy: 'Kart başlığı bağlama göre <h2> veya <h3> olur.',
      keyboard_support: [
        ' Salt okunur gösterge olduğu için gereksiz tabindex eklenmez',
      ],
      aria_requirements: [
        'role="progressbar" üzerinde aria-valuemin="0", aria-valuemax="100", aria-valuenow={bar_percent}',
        'aria-valuetext gerçek yüzdeyi ve varsa hedef aşımını açıkça ifade eder (ör. "%125 — hedef %25 aşıldı")',
      ],
      screen_reader_notes:
        'Görsel çubuk %100 kesilse bile ekran okuyucu gerçek percent değerini ve overflow durumunu aria-valuetext ile duyar.',
      motion_and_contrast:
        'Dolgu çubuğu ile kanal arasında en az 3:1 grafik kontrastı; taşma durumu yalnızca renkle değil metin etiketiyle de belirtilir.',
    },
  },
  {
    id: 'MetricTileGrid',
    name: 'Metrik Karo Izgarası',
    category: 'metrics',
    summary:
      'Birden fazla temel performans göstergesini (KPI) etiket, sayısal değer, değişim ve kaynak izlenebilirliğiyle kompakt karolarda sunar.',
    supported_intents: [
      'KPI özet kartları ve yönetici göstergeleri',
      'çoklu istatistik veya performans metrikleri görünümü',
      'dönemsel gelir, kullanıcı veya dönüşüm özeti',
      'kaynaklı araştırma veya ölçüm rakamlarını yan yana sergileme',
    ],
    not_suitable_for: [
      'tek bir hedefin doluluk çubuğuyla takibi (ProgressTrackCard kullanılmalı)',
      'ayrıntılı çok sütunlu satır kayıtları (DataTableSummary kullanılmalı)',
      'etkileşimli grafik, ısı haritası veya analitik çizim aracı',
      'gerçek zamanlı finansal emir defteri',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Öne Çıkan Göstergeler',
        max_length: 72,
        description: 'Metrik bloğunun başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'Güncel ölçüm ve performans özetleri.',
        max_length: 160,
        description: 'Metrik dönemini veya bağlamını anlatan alt açıklama.',
      },
      {
        name: 'metrics',
        kind: 'data',
        required: true,
        value_shape: 'metric_list',
        requires_provenance: true,
        min_items: 1,
        max_items: 8,
        description:
          'Etiket, değer, opsiyonel değişim ve provenance taşıyan metrik dizisi.',
      },
      {
        name: 'columns',
        kind: 'config',
        required: false,
        allowed_values: [2, 3, 4],
        default: 4,
        description: 'Masaüstü karo sütun sayısı.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + dl/dt/dd veya semantik liste karoları',
      heading_hierarchy: 'Bölüm başlığı <h2>, metrik etiketleri net metin kontrastıyla sunulur.',
      keyboard_support: [
        'Salt okunur karolarda gereksiz odak tuzağı oluşturulmaz',
      ],
      aria_requirements: [
        'Pozitif/negatif değişim göstergeleri yalnızca ok veya renk yerine metin açıklaması içerir',
        'Kaynaklı verilerde citation bağlantısı erişilebilir bağlantı adı taşır',
      ],
      screen_reader_notes:
        'Her karo için metrik etiketi, sayısal değer ve birim anlamlı tek bir okuma akışında sunulmalıdır.',
      motion_and_contrast:
        'Sayısal değerlerde tabular-nums kullanımı ve en az 4.5:1 kontrast zorunludur.',
    },
  },
  {
    id: 'SegmentedViewContainer',
    name: 'Sekmeli Görünüm Kapsayıcısı',
    category: 'navigation',
    summary:
      'İlişkili içerik görünümlerini tek bağlam içinde sekmeler veya segment anahtarları ile değiştirmeye olanak tanır.',
    supported_intents: [
      'sekmeli görünüm veya kategori bazlı içerik geçişi',
      'aylık/yıllık veya rol bazlı görünüm anahtarlama',
      'tek alanda birden çok panel arasında geçiş',
      'farklı kullanım senaryolarını sekmeler altında organize etme',
    ],
    not_suitable_for: [
      'uzun soru-cevap listeleri (FaqAccordion kullanılmalı)',
      'sıralı zorunlu kurulum adımları (StepGuideSection kullanılmalı)',
      'tam sayfa çok seviyeli navigasyon menüsü',
      'tarih aralığı seçici veya takvim planlayıcı',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Görünüm Seçenekleri',
        max_length: 72,
        description: 'Sekme grubunun başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'İlgili görünümü seçerek içeriği anında değiştirin.',
        max_length: 160,
        description: 'Sekmeli alanın kullanımını özetleyen kısa metin.',
      },
      {
        name: 'views',
        kind: 'data',
        required: true,
        value_shape: 'segment_views',
        requires_provenance: true,
        min_items: 2,
        max_items: 6,
        description:
          'Her segmentin id, etiket ve panel içeriğini barındıran veri listesi.',
      },
      {
        name: 'variant',
        kind: 'config',
        required: false,
        allowed_values: ['segmented', 'underline'],
        default: 'segmented',
        description: 'Sekme çubuğunun görsel stili.',
      },
    ],
    accessibility: {
      landmark_or_role: 'tablist / tab / tabpanel (WAI-ARIA Tabs Pattern)',
      heading_hierarchy: 'Kapsayıcı başlığı <h2>, aktif panel başlıkları <h3> olarak düzenlenir.',
      keyboard_support: [
        'Sol/Sağ ok tuşları sekmeler arasında gezinir',
        'Home/End ilk ve son sekmeye gider',
        'Tab tuşu aktif sekmeden aktif tabpanel içine geçer',
      ],
      aria_requirements: [
        'Her tab düğmesinde aria-selected ve aria-controls tanımlıdır',
        'Her tabpanel üzerinde aria-labelledby ilgili tab id değerine bağlanır',
      ],
      screen_reader_notes:
        'Etkin olmayan paneller hidden ile gizlenir; sekme sayısı ve aktif sekme durumu duyurulur.',
      motion_and_contrast:
        'Aktif sekme göstergesi odak halkası (focus-visible) ile net ayrışır; geçiş animasyonu reduced-motion ayarında kapatılır.',
    },
  },
  {
    id: 'StepGuideSection',
    name: 'Adım Rehberi Bölümü',
    category: 'guidance',
    summary:
      'Bir sürecin, kurulumun veya iş akışının sıralı adımlarını numaralandırılmış ve kolay takip edilebilir biçimde açıklar.',
    supported_intents: [
      'nasıl çalışır akışı ve sıralı süreç anlatımı',
      'kurulum, başlangıç veya onboarding adımları',
      'başvuru veya teslimat aşamalarını sırayla gösterme',
      'adım adım rehber bölümü',
    ],
    not_suitable_for: [
      'sırasız özellik vitrini (FeatureGrid kullanılmalı)',
      'çok adımlı doğrulamalı etkileşimli form veya ödeme akışı',
      'soru-cevap açılır listesi (FaqAccordion kullanılmalı)',
      'proje Gantt şeması veya zaman çizelgesi editörü',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Nasıl Çalışır?',
        max_length: 72,
        description: 'Adım rehberi bölümünün başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'Süreci birkaç net adımda tamamlayın.',
        max_length: 180,
        description: 'Adımlara giriş niteliğinde kısa açıklama.',
      },
      {
        name: 'steps',
        kind: 'data',
        required: true,
        value_shape: 'step_items',
        requires_provenance: true,
        min_items: 2,
        max_items: 8,
        description:
          'Sıra numarası, başlık ve açıklama içeren adım listesi (provenance zorunlu).',
      },
      {
        name: 'orientation',
        kind: 'config',
        required: false,
        allowed_values: ['vertical', 'horizontal'],
        default: 'vertical',
        description: 'Adımların yerleşim ekseni.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + sıralı liste (<ol><li>)',
      heading_hierarchy: 'Bölüm başlığı <h2>, her adım başlığı <h3> olarak verilir.',
      keyboard_support: [
        'Statik rehber adımları doğal okuma sırasını takip eder; varsa bağlantılar Tab ile ulaşılır',
      ],
      aria_requirements: [
        'Sıra ilişkisi yalnızca görsel numaralarla değil <ol> semantiğiyle kurulur',
      ],
      screen_reader_notes:
        'Adım sırası liste indeksiyle tutarlı olmalı; görsel rozet numarası çift okunmamalıdır.',
      motion_and_contrast:
        'Adım numarası rozetleri ve bağlayıcı çizgiler en az 3:1 kontrast sağlar.',
    },
  },
  {
    id: 'FaqAccordion',
    name: 'Sık Sorulan Sorular Akordeonu',
    category: 'support',
    summary:
      'Kullanıcıların yaygın sorularını açılır-kapanır başlıklar altında düzenli ve taranabilir biçimde yanıtlar.',
    supported_intents: [
      'sık sorulan sorular (SSS / FAQ) bölümü',
      'fiyatlandırma, güvenlik veya iade sorularını yanıtlama',
      'açılır kapanır yardım ve bilgi maddeleri',
      'destek öncesi temel soru yanıt listesi',
    ],
    not_suitable_for: [
      'canlı destek sohbet penceresi veya yapay zeka chatbot',
      'sıralı kurulum rehberi (StepGuideSection kullanılmalı)',
      'veri tablosu veya teknik kayıt listesi',
      'destek bileti oluşturma formu',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Sık Sorulan Sorular',
        max_length: 72,
        description: 'SSS bölümünün başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'Merak edilen temel konulara hızlı yanıtlar.',
        max_length: 180,
        description: 'SSS listesinin kısa tanıtım metni.',
      },
      {
        name: 'items',
        kind: 'data',
        required: true,
        value_shape: 'faq_items',
        requires_provenance: true,
        min_items: 1,
        max_items: 12,
        description: 'Soru ve yanıt çiftlerinden oluşan veri listesi.',
      },
      {
        name: 'allow_multiple_open',
        kind: 'config',
        required: false,
        allowed_values: [true, false],
        default: false,
        description: 'Aynı anda birden fazla sorunun açık kalıp kalamayacağı.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + WAI-ARIA Accordion (button inside heading)',
      heading_hierarchy: 'Bölüm başlığı <h2>, her soru tetikleyicisi <h3><button> yapısında.',
      keyboard_support: [
        'Enter veya Space aktif soruyu açar/kapatır',
        'Tab ile soru başlıkları arasında gezinilir',
      ],
      aria_requirements: [
        'Tetikleyici button üzerinde aria-expanded ve aria-controls bulunur',
        'Yanıt paneli role="region" ve aria-labelledby taşır',
      ],
      screen_reader_notes:
        'Kapalı paneller gizlenir; açma/kapama ikonu aria-hidden="true" olarak işaretlenir.',
      motion_and_contrast:
        'Odak göstergesi belirgin olmalı; açılma geçişi prefers-reduced-motion tercihinde anlık gerçekleşir.',
    },
  },
  {
    id: 'TestimonialQuoteCard',
    name: 'Müşteri Alıntı Kartı',
    category: 'social_proof',
    summary:
      'Gerçek kullanıcı, müşteri veya paydaş görüşünü alıntı, kişi bilgisi ve rol bağlamıyla güven artırıcı kart olarak sunar.',
    supported_intents: [
      'müşteri yorumu ve kullanıcı referansı',
      'sosyal kanıt alıntı kartı',
      'vaka çalışması öne çıkan değerlendirme alıntısı',
      'ekip veya lider görüşü paylaşımı',
    ],
    not_suitable_for: [
      'kullanıcıların yeni yorum yazabildiği değerlendirme formu',
      'yıldız puanı filtreli e-ticaret yorum sistemi',
      'sosyal medya canlı akışı',
      'sayısal KPI kartları (MetricTileGrid kullanılmalı)',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: false,
        default: 'Kullanıcı Görüşü',
        max_length: 64,
        description: 'Alıntı kartı üst başlığı.',
      },
      {
        name: 'context_note',
        kind: 'copy',
        required: false,
        default: 'Doğrulanmış kullanıcı değerlendirmesi',
        max_length: 100,
        description: 'Alıntının bağlamını açıklayan kısa not.',
      },
      {
        name: 'quote',
        kind: 'data',
        required: true,
        value_shape: 'string',
        requires_provenance: true,
        description: 'Alıntı metni (uydurma varsayılan içerik eklenemez).',
      },
      {
        name: 'author',
        kind: 'data',
        required: true,
        value_shape: 'quote_meta',
        requires_provenance: true,
        description: 'Alıntı sahibinin adı, rolü ve kurum bilgisi.',
      },
    ],
    accessibility: {
      landmark_or_role: 'figure + blockquote + figcaption',
      heading_hierarchy: 'Opsiyonel bölüm başlığı <h2>, alıntı gövdesi <blockquote> içinde yer alır.',
      keyboard_support: [
        'Salt okunur içerik; varsa kaynak bağlantısı standart odak sırasındadır',
      ],
      aria_requirements: [
        'Alıntı <blockquote>, yazar ve rol bilgisi <figcaption> / <cite> ile ilişkilendirilir',
      ],
      screen_reader_notes:
        'Dekoratif tırnak işaretleri aria-hidden="true" olmalı; alıntı ve kaynak kişi net ayrılmalıdır.',
      motion_and_contrast:
        'Alıntı metni ve yazar alt bilgisi en az 4.5:1 kontrast oranını karşılar.',
    },
  },
  {
    id: 'PrimaryActionBlock',
    name: 'Birincil Eylem Bloğu',
    category: 'conversion',
    summary:
      'Kullanıcıyı tek ve net bir sonraki adıma (demo talebi, kayıt, indirme veya iletişim yönlendirmesi) davet eden odaklı çağrı bloğu.',
    supported_intents: [
      'sayfa sonu veya ara dönüşüm çağrısı (CTA bandı)',
      'ücretsiz deneme veya demo yönlendirme bloğu',
      'belge indirme veya tek adımlı aksiyon daveti',
      'kullanıcıyı ana eyleme odaklayan karar bloğu',
    ],
    not_suitable_for: [
      'çok alanlı kayıt/ödeme formu veya kredi kartı tahsilatı',
      'sayfanın ilk açılış vitrini (HeroSection kullanılmalı)',
      'ayrıntılı özellik listesi (FeatureGrid kullanılmalı)',
      'dosya yükleyici veya sürükle-bırak editör',
    ],
    slots: [
      {
        name: 'headline',
        kind: 'copy',
        required: true,
        default: 'Bir Sonraki Adıma Hazır mısınız?',
        max_length: 80,
        description: 'Aksiyon bloğunun ana çağrı başlığı.',
      },
      {
        name: 'description',
        kind: 'copy',
        required: true,
        default:
          'İhtiyacınıza uygun akışı birkaç dakika içinde değerlendirip uygulamaya geçin.',
        max_length: 180,
        description: 'Kullanıcının eylemden ne kazanacağını açıklayan kısa metin.',
      },
      {
        name: 'primary_action_label',
        kind: 'copy',
        required: true,
        default: 'Şimdi Başla',
        max_length: 32,
        description: 'Ana eylem düğmesi metni.',
      },
      {
        name: 'secondary_action_label',
        kind: 'copy',
        required: false,
        default: 'Daha Fazla Bilgi',
        max_length: 32,
        description: 'Opsiyonel ikincil bağlantı metni.',
      },
      {
        name: 'emphasis',
        kind: 'config',
        required: false,
        allowed_values: ['subtle', 'strong'],
        default: 'strong',
        description: 'Bloğun görsel vurgu düzeyi.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region (aria-labelledby ile başlığa bağlı)',
      heading_hierarchy: 'Bölüm başlığı <h2> olarak kullanılır.',
      keyboard_support: [
        'Tab ile aksiyon düğmelerine ulaşılır; Enter/Space tetikler',
      ],
      aria_requirements: [
        'Düğme ve bağlantılar belirgin, bağlamdan bağımsız anlaşılır etiketler taşır',
      ],
      screen_reader_notes:
        'Aksiyon metni yalnızca "Tıklayın" gibi belirsiz ifadeler yerine sonucu belirtmelidir.',
      motion_and_contrast:
        'Düğme hedefleri en az 44x44px dokunma alanına ve >= 4.5:1 metin kontrastına sahip olmalıdır.',
    },
  },
  {
    id: 'DataTableSummary',
    name: 'Özet Veri Tablosu',
    category: 'data',
    summary:
      'Yapılandırılmış kayıtları, karşılaştırmalı satırları ve sayısal özetleri kaynak izlenebilirliğiyle okunabilir tablo halinde sunar.',
    supported_intents: [
      'yapılandırılmış veri listesi ve özet tablo',
      'plan, ürün veya dönem satırlarının tablo halinde karşılaştırılması',
      'sipariş, işlem veya rapor kayıtlarının özet görünümü',
      'kaynaklı sayısal tabloların düzenli sunumu',
    ],
    not_suitable_for: [
      'elektronik tablo düzenleyici (Excel benzeri hücre içi düzenleme)',
      'grafik, pasta diyagram veya harita görselleştirme',
      'tek hedef doluluk çubuğu (ProgressTrackCard kullanılmalı)',
      'canlı akışlı yüksek frekanslı log terminali',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Özet Tablo',
        max_length: 72,
        description: 'Tablo bölüm başlığı.',
      },
      {
        name: 'caption',
        kind: 'copy',
        required: false,
        default: 'Kayıtların özet karşılaştırması.',
        max_length: 140,
        description: 'Tablo kapsamını açıklayan erişilebilir tablo başlığı (caption).',
      },
      {
        name: 'empty_state_copy',
        kind: 'copy',
        required: false,
        default: 'Gösterilecek kayıt bulunmuyor.',
        max_length: 100,
        description: 'Satır verisi boş geldiğinde gösterilecek mesaj.',
      },
      {
        name: 'columns',
        kind: 'data',
        required: true,
        value_shape: 'table_columns',
        requires_provenance: true,
        min_items: 1,
        max_items: 10,
        description: 'Tablo sütun tanımları (provenance zorunlu).',
      },
      {
        name: 'rows',
        kind: 'data',
        required: true,
        value_shape: 'table_rows',
        requires_provenance: true,
        min_items: 0,
        max_items: 50,
        description: 'Tablo satır verileri (varsayılan/uydurma satır yasaktır).',
      },
      {
        name: 'density',
        kind: 'config',
        required: false,
        allowed_values: ['comfortable', 'compact'],
        default: 'comfortable',
        description: 'Hücre dikey yoğunluk ayarı.',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + <table> (<caption>, <thead>, <tbody>, th scope)',
      heading_hierarchy: 'Bölüm başlığı <h2>, tablo açıklaması <caption> ile verilir.',
      keyboard_support: [
        'Yatay taşma varsa kaydırılabilir kapsayıcı klavyeyle odaklanabilir (tabIndex={0})',
      ],
      aria_requirements: [
        'Sütun başlıklarında scope="col", satır başlıklarında scope="row" kullanılır',
        'Yatay kaydırma kapsayıcısı role="region" ve aria-label taşır',
      ],
      screen_reader_notes:
        'Sayısal hücreler birim bilgisiyle tutarlı olmalı; boş hücreler anlamlı metinle ifade edilmelidir.',
      motion_and_contrast:
        'Satır ayırıcıları net görünmeli; sayısal sütunlarda sağa hizalama ve tabular-nums tercih edilir.',
    },
  },
  {
    id: 'FooterInfoBar',
    name: 'Alt Bilgi Çubuğu',
    category: 'footer',
    summary:
      'Sayfa sonunda kurumsal bilgi, telif metni, yasal bağlantılar ve kısa iletişim referanslarını düzenli biçimde sunar.',
    supported_intents: [
      'sayfa alt bilgisi (footer) ve telif satırı',
      'gizlilik, kullanım koşulları ve temel bağlantılar çubuğu',
      'kurumsal özet ve iletişim bağlantıları alt bandı',
    ],
    not_suitable_for: [
      'ana sayfa açılış alanı (HeroSection kullanılmalı)',
      'bülten abonelik formu veya iletişim mesaj formu',
      'canlı sohbet veya destek penceresi',
      'karmaşık mega-menü uygulama gezinme çubuğu',
    ],
    slots: [
      {
        name: 'brand_name',
        kind: 'copy',
        required: true,
        default: 'UX Ustası',
        max_length: 48,
        description: 'Alt bilgide yer alan marka veya ürün adı.',
      },
      {
        name: 'tagline',
        kind: 'copy',
        required: false,
        default: 'Net, ölçülebilir ve erişilebilir arayüz akışları.',
        max_length: 120,
        description: 'Marka altında yer alan kısa açıklayıcı cümle.',
      },
      {
        name: 'copyright_text',
        kind: 'copy',
        required: true,
        default: 'Tüm hakları saklıdır.',
        max_length: 80,
        description: 'Telif ve yasal hak metni.',
      },
      {
        name: 'links',
        kind: 'data',
        required: false,
        value_shape: 'link_list',
        requires_provenance: true,
        min_items: 0,
        max_items: 12,
        description: 'Yasal veya bilgi bağlantıları listesi (provenance zorunlu).',
      },
    ],
    accessibility: {
      landmark_or_role: 'contentinfo (<footer>)',
      heading_hierarchy: 'Footer başlıkları varsa <h2> düzeyini aşmadan semantik sırada kalır.',
      keyboard_support: [
        'Tüm alt bilgi bağlantıları Tab ile erişilebilir ve görünür odak halkası taşır',
      ],
      aria_requirements: [
        'Bağlantı grubu <nav aria-label="Alt bilgi bağlantıları"> içinde yer alır',
      ],
      screen_reader_notes:
        'Sayfada tekil contentinfo landmark olarak kullanılır; harici bağlantılar açıkça belirtilir.',
      motion_and_contrast:
        'Alt bilgi metinleri ve bağlantılar düşük vurgulu olsa bile en az 4.5:1 kontrastı korur.',
    },
  },
  {
    id: 'NavigationHeaderBar',
    name: 'Üst Gezinme Çubuğu',
    category: 'navigation',
    summary:
      'Marka adı, 3–6 arası sade gezinme bağlantısı ve tek bir belirgin birincil eylem düğmesini barındıran karmaşasız üst gezinti çubuğu.',
    supported_intents: [
      'site üst gezinme menüsü ve navbar sadeleştirme',
      'marka başlığı, ana bağlantılar ve tekil aksiyon düğmesi',
      'üst menü hiyerarşisini düzenleme ve kalabalık linkleri azaltma',
      'header navigasyon çubuğu oluşturma',
    ],
    not_suitable_for: [
      'çok katmanlı karmaşık mega-menü uygulama arayüzü',
      'sayfa altı telif ve yasal bağlantılar (FooterInfoBar kullanılmalı)',
      'içerik içi sekme geçişi (SegmentedViewContainer kullanılmalı)',
    ],
    slots: [
      {
        name: 'brand_name',
        kind: 'copy',
        required: true,
        default: 'Ürün Adı',
        max_length: 48,
        description: 'Üst çubuğun solundaki marka veya ürün adı.',
      },
      {
        name: 'primary_cta_label',
        kind: 'copy',
        required: true,
        default: 'Hemen Başla',
        max_length: 28,
        description: 'Üst çubuktaki birincil aksiyon düğmesi metni.',
      },
      {
        name: 'secondary_cta_label',
        kind: 'copy',
        required: false,
        default: 'Giriş Yap',
        max_length: 24,
        description: 'İsteğe bağlı ikincil bağlantı metni.',
      },
      {
        name: 'links',
        kind: 'data',
        required: true,
        value_shape: 'link_list',
        requires_provenance: true,
        min_items: 1,
        max_items: 6,
        description: 'Doğrulanmış üst gezinme bağlantıları listesi (provenance zorunlu).',
      },
      {
        name: 'sticky',
        kind: 'config',
        required: false,
        allowed_values: [true, false],
        default: false,
        description: 'Üst çubuğun kaydırmada sabitlenip sabitlenmeyeceği.',
      },
    ],
    accessibility: {
      landmark_or_role: 'banner (<header>) + navigation (<nav>)',
      heading_hierarchy: 'Logo/marka metni H1 yerine bağlantı/span olarak sunulur; H1 HeroSection için korunur.',
      keyboard_support: [
        'Tab ile marka, gezinme bağlantıları ve CTA düğmeleri sırayla odaklanır',
        'Tüm bağlantılar en az 44px dokunma/tıklama alanı sağlar',
      ],
      aria_requirements: [
        'Gezinme alanı aria-label="Ana gezinme" etiketi taşır',
      ],
      screen_reader_notes:
        'Bağlantı sayısı en fazla 6 ile sınırlandırılarak ekran okuyucu gezintisi sade tutulur.',
      motion_and_contrast:
        'Üst çubuk bağlantıları ve CTA düğmesi en az 4.5:1 WCAG AA kontrast sağlar.',
    },
  },
  {
    id: 'ComparisonMatrix',
    name: 'Karşılaştırma Matrisi',
    category: 'comparison',
    summary:
      'Eski/yeni süreçleri, iki seçeneği veya standart farklarını satır bazlı net kanıtlarla yan yana kıyaslayan yapısal karşılaştırma tablosu.',
    supported_intents: [
      'önce ve sonra veya eski sistem ile yeni çözüm karşılaştırması',
      'iki ürün, yöntem veya plan arasındaki farkları yan yana gösterme',
      'uzun pazarlama metinleri yerine somut özellik kıyaslama matrisi',
      'alternatiflerin artılarını ve farklarını tablo halinde sunma',
    ],
    not_suitable_for: [
      'çok sütunlu ham kayıt listesi (DataTableSummary kullanılmalı)',
      'fiyatlandırma plan kartları (PricingTierGrid kullanılmalı)',
      'tekil sayısal KPI karoları (MetricTileGrid kullanılmalı)',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Seçenek Karşılaştırması',
        max_length: 80,
        description: 'Karşılaştırma bölümünün ana başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'Temel ölçütlere göre doğrudan yan yana fark özeti.',
        max_length: 180,
        description: 'Karşılaştırmayı çerçeveleyen kısa açıklama.',
      },
      {
        name: 'left_label',
        kind: 'copy',
        required: true,
        default: 'Mevcut Yaklaşım',
        max_length: 40,
        description: 'Sol karşılaştırma sütunu başlığı.',
      },
      {
        name: 'right_label',
        kind: 'copy',
        required: true,
        default: 'Önerilen Yaklaşım',
        max_length: 40,
        description: 'Sağ karşılaştırma sütunu başlığı.',
      },
      {
        name: 'rows',
        kind: 'data',
        required: true,
        value_shape: 'comparison_rows',
        requires_provenance: true,
        min_items: 2,
        max_items: 10,
        description: 'Kriter, sol değer ve sağ değer içeren karşılaştırma satırları (provenance zorunlu).',
      },
    ],
    accessibility: {
      landmark_or_role: 'region + semantik <table>',
      heading_hierarchy: 'Bölüm <h2> başlığı, sütun başlıkları <th scope="col"> ve ölçüt adları <th scope="row"> kullanır.',
      keyboard_support: [
        'Dar ekranlarda yatay kaydırma alanı klavyeyle odaklanabilir (tabIndex=0)',
      ],
      aria_requirements: [
        'Tablo <caption> veya aria-labelledby ile bölüm başlığına bağlanır',
      ],
      screen_reader_notes:
        'Her hücre ölçüt ve sütun başlığıyla birlikte okunarak iki yaklaşımın farkı net aktarılır.',
      motion_and_contrast:
        'Vurgulanan sütun yalnızca renk yerine etiket ve çerçeveyle ayırt edilir; kontrast >= 4.5:1.',
    },
  },
  {
    id: 'PricingTierGrid',
    name: 'Fiyatlandırma Plan Izgarası',
    category: 'pricing',
    summary:
      'Şeffaf paket adlarını, doğrulanmış fiyat bilgisini ve kapsam maddelerini yan yana kartlarla sunan fiyatlandırma bölümü.',
    supported_intents: [
      'ürün veya abonelik fiyatlandırma paketleri ve plan kartları',
      'aylık veya yıllık ücretlendirme katmanlarını şeffaf sunma',
      'ücretsiz, standart ve kurumsal paket kapsamlarını listeleme',
      'fiyat tablosu ve abonelik seçenekleri bölümü',
    ],
    not_suitable_for: [
      'canlı sepet ve ödeme formu (NO_FIT: CheckoutPaymentFlow)',
      'özel dinamik fiyat hesaplama aracısı (NO_FIT: PricingCalculator)',
      'fiyat içermeyen genel özellik tanıtımı (FeatureGrid kullanılmalı)',
    ],
    slots: [
      {
        name: 'section_title',
        kind: 'copy',
        required: true,
        default: 'Şeffaf Planlar',
        max_length: 72,
        description: 'Fiyatlandırma bölümünün başlığı.',
      },
      {
        name: 'section_description',
        kind: 'copy',
        required: false,
        default: 'İhtiyacınıza uygun paketi gizli ücret olmadan karşılaştırın.',
        max_length: 180,
        description: 'Paket kapsamını özetleyen kısa alt açıklama.',
      },
      {
        name: 'billing_note',
        kind: 'copy',
        required: false,
        default: 'Tüm fiyatlar belirtilen dönem üzerinden şeffaf şekilde sunulur.',
        max_length: 120,
        description: 'Fiyatlandırma altında gösterilen kısa dönem veya KDV notu.',
      },
      {
        name: 'tiers',
        kind: 'data',
        required: true,
        value_shape: 'pricing_tiers',
        requires_provenance: true,
        min_items: 1,
        max_items: 4,
        description: 'Plan adı, fiyat, dönem, özellik listesi ve eylem etiketi içeren paketler (provenance zorunlu; fiyat asla uydurulmaz).',
      },
    ],
    accessibility: {
      landmark_or_role: 'region (aria-labelledby ile bölüm başlığına bağlı)',
      heading_hierarchy: 'Bölüm <h2>, her plan kartı <h3> başlık düzeyini kullanır.',
      keyboard_support: [
        'Her paketin seçim düğmesi Tab ve Enter/Space ile erişilebilir',
      ],
      aria_requirements: [
        'Önerilen paket yalnızca renk yerine metin rozeti ile belirtilir',
      ],
      screen_reader_notes:
        'Plan adı, fiyat, dönem ve kapsam listesi mantıksal okuma sırasıyla sunulur.',
      motion_and_contrast:
        'Fiyat rakamları tabular-nums ile hizalanır; tüm kart metinleri WCAG AA kontrastını sağlar.',
    },
  },
  {
    id: 'LogoTrustStrip',
    name: 'Güven ve İş Ortağı Şeridi',
    category: 'social_proof',
    summary:
      'Doğrulanmış müşteri markalarını, iş ortaklarını veya güvenlik/uyumluluk sertifikalarını sade ve gürültüsüz tek şeritte sunar.',
    supported_intents: [
      'müşteri logoları, referans kurumlar veya iş ortakları şeridi',
      'güvenlik ve uyumluluk sertifikaları (ISO, SOC2, KVKK) vitrini',
      'sosyal kanıt ve kurumsal güven bandı oluşturma',
    ],
    not_suitable_for: [
      'uzun müşteri alıntısı (TestimonialQuoteCard kullanılmalı)',
      'sayısal büyüme metrikleri (MetricTileGrid kullanılmalı)',
    ],
    slots: [
      {
        name: 'heading',
        kind: 'copy',
        required: true,
        default: 'Güvenen Ekipler ve Standartlar',
        max_length: 72,
        description: 'Şerit üzerindeki kısa güven bağlamı başlığı.',
      },
      {
        name: 'logos',
        kind: 'data',
        required: true,
        value_shape: 'trust_logos',
        requires_provenance: true,
        min_items: 2,
        max_items: 8,
        description: 'Doğrulanmış kurum/sertifika adları ve varsa kısa notları (provenance zorunlu; sahte marka eklenmez).',
      },
    ],
    accessibility: {
      landmark_or_role: 'region (aria-labelledby ile şerit başlığına bağlı)',
      heading_hierarchy: 'Şerit başlığı <h2> veya açıklayıcı etiket kullanır; öğeler <ul> listesinde yer alır.',
      keyboard_support: [
        'Statik güven şeridi gereksiz odak tuzağı veya kayan yazı animasyonu oluşturmaz',
      ],
      aria_requirements: [
        'Kurum listesi semantik <ul>/<li> yapısıyla sunulur',
      ],
      screen_reader_notes:
        'Kayan marquee yerine sabit düzenli liste kullanılarak ekran okuyucu ve hareket hassasiyeti korunur.',
      motion_and_contrast:
        'Sürekli kayan animasyon kullanılmaz; tüm marka/sertifika metinleri >= 4.5:1 kontrast taşır.',
    },
  },
  {
    id: 'StatusAlertBanner',
    name: 'Durum ve Duyuru Bandı',
    category: 'feedback',
    summary:
      'Önemli sistem durumu, duyuru, bakım bildirimi veya doğrulama bilgisini sade ve erişilebilir tek satırlı bantta iletir.',
    supported_intents: [
      'önemli duyuru, sistem durumu veya bakım bildirim bandı',
      'kullanıcıyı bilgilendiren uyarı veya onay şeridi',
      'rahatsız edici pop-up yerine sayfa içi erişilebilir bilgi bandı',
    ],
    not_suitable_for: [
      'sayfa açılış vitrini (HeroSection kullanılmalı)',
      'tam kapsamlı dönüşüm bloğu (PrimaryActionBlock kullanılmalı)',
      'çok maddeli SSS alanı (FaqAccordion kullanılmalı)',
    ],
    slots: [
      {
        name: 'title',
        kind: 'copy',
        required: true,
        default: 'Sistem Durumu Bilgisi',
        max_length: 64,
        description: 'Duyuru veya durum bandının kısa başlığı.',
      },
      {
        name: 'message',
        kind: 'copy',
        required: true,
        default: 'Güncel hizmet durumu ve önemli bildirimler burada paylaşılır.',
        max_length: 200,
        description: 'Kullanıcıya iletilen net bilgi veya uyarı mesajı.',
      },
      {
        name: 'action_label',
        kind: 'copy',
        required: false,
        default: 'Detayları Gör',
        max_length: 28,
        description: 'İsteğe bağlı yönlendirme düğmesi metni.',
      },
      {
        name: 'tone',
        kind: 'config',
        required: false,
        allowed_values: ['info', 'success', 'warning'],
        default: 'info',
        description: 'Bandın görsel ve anlamsal tonu.',
      },
    ],
    accessibility: {
      landmark_or_role: 'status (tone="info"|"success") veya alert (tone="warning")',
      heading_hierarchy: 'Başlık metni vurgu etiketi ile sunulur; ana H1 hiyerarşisini bozmaz.',
      keyboard_support: [
        'İsteğe bağlı aksiyon düğmesi Tab ve Enter/Space ile tetiklenir',
      ],
      aria_requirements: [
        'Uyarı tonu role="alert", bilgi/başarı tonu role="status" taşır',
      ],
      screen_reader_notes:
        'Durum yalnızca renk yerine açık metin etiketi (Bilgi / Onay / Uyarı) ile iletilir.',
      motion_and_contrast:
        'Yanıp sönen (pulse) animasyon yasaktır; tüm tonlarda WCAG AA (>= 4.5:1) kontrast sağlanır.',
    },
  },
] as const;

export const COMPONENT_CONTRACT_MAP: Readonly<
  Record<BaseComponentId, ComponentContract>
> = Object.fromEntries(
  BASE_COMPONENT_CATALOG.map((contract) => [contract.id, contract]),
) as Record<BaseComponentId, ComponentContract>;

export function getComponentContract(id: BaseComponentId): ComponentContract {
  return COMPONENT_CONTRACT_MAP[id];
}
