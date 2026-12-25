/**
 * Hedef URL doğrulama, iframe gömülebilirlik (X-Frame-Options / CSP frame-ancestors)
 * denetimi ve iframe engelli sayfalarda güvenli sunucu taraflı HTML ayrıştırma yardımcıları.
 */

export interface UrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  host?: string;
  error?: string;
}

export interface ExtractedPageSection {
  tag: string;
  heading: string;
  excerpt: string;
}

export interface ExtractedPageLink {
  text: string;
  href: string;
}

export type SlopFindingSeverity = 'definite' | 'advisory';

export type SlopFindingCategory =
  | 'slop_copy'
  | 'hierarchy'
  | 'accessibility'
  | 'readability'
  | 'structure';

export interface SiteSlopFinding {
  id: string;
  severity: SlopFindingSeverity;
  category: SlopFindingCategory;
  area: string;
  title: string;
  evidence: string;
  recommendation: string;
  /** Bu bulguyu düzeltebilecek katalog bileşenleri (yalnızca kesin bulgularda). */
  fix_components?: string[];
}

export interface SiteAnalysisMetrics {
  h1Count: number;
  headingCount: number;
  sectionCount: number;
  wordCount: number;
  imageCount: number;
  missingAltCount: number;
  linkCount: number;
  hasMetaDescription: boolean;
}

export interface ExtractedPageSnapshot {
  title: string;
  description?: string;
  sections: ExtractedPageSection[];
  links: ExtractedPageLink[];
  wordCount: number;
  uxSignals: string[];
  findings?: SiteSlopFinding[];
  metrics?: SiteAnalysisMetrics;
  hasDefiniteSlop?: boolean;
  /** <html lang> değeri (örn. en, tr). */
  lang?: string;
  /** Sayfadaki tüm bağlantı/düğme metinleri: üretilen butonlar bunlardan biri olmalı. */
  ctaTexts?: string[];
  extractedAt: string;
}

export type ProbeSourceKind = 'live-iframe' | 'fetched-html' | 'access-blocked';

export interface UrlProbeResult {
  url: string;
  finalUrl?: string;
  host: string;
  embeddable: boolean;
  sourceKind?: ProbeSourceKind;
  blockedByBotOrAccess?: boolean;
  reason?: string;
  title?: string;
  status?: number;
  extracted?: ExtractedPageSnapshot;
}

const PRIVATE_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^0\.0\.0\.0$/,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
];

const BOT_OR_ACCESS_BLOCK_PATTERNS: readonly RegExp[] = [
  /cf-browser-verification/i,
  /checking your browser before accessing/i,
  /just a moment\.\.\./i,
  /verify you are human/i,
  /attention required!\s*\|\s*cloudflare/i,
  /g-recaptcha|h-captcha|cf-turnstile/i,
  /enable javascript and cookies to continue/i,
  /access denied/i,
  /bot detection|are you a robot/i,
];

const META_SLOP_PATTERN =
  /\b(lorem ipsum|todo|tbd|placeholder|coming soon|insert text here|sample text)\b/i;

const VAGUE_LINK_PATTERN =
  /^(click here|read more|learn more|more|here|buraya tıkla|tıklayın|devamı|detay)$/i;

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(clean));
}

export function normalizeAndValidateTargetUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Lütfen geçerli bir web adresi (https://...) girin.',
    };
  }
  if (trimmed.length > 2048) {
    return { ok: false, error: 'Adres en fazla 2048 karakter olabilir.' };
  }

  // Protokol belirtilmemişse https:// ekle; tehlikeli protokolleri reddet
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Geçersiz URL formatı. Örnek: https://ornek-site.com',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Yalnızca http:// veya https:// adresleri açılabilir.',
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return {
      ok: false,
      error: 'Geçerli bir alan adı girin (ör. https://ornek.com).',
    };
  }

  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Yerel ağ veya iç sunucu adresleri güvenlik gereği açılamaz.',
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    host: parsed.hostname,
  };
}

/**
 * HTTP yanıt başlıklarına göre bir sayfanın iframe içinde gömülüp gömülemeyeceğini değerlendirir.
 */
export function evaluateEmbedHeaders(headers: {
  xFrameOptions?: string | null;
  contentSecurityPolicy?: string | null;
}): { embeddable: boolean; reason?: string } {
  const xfo = headers.xFrameOptions?.trim();
  if (xfo) {
    const upper = xfo.toUpperCase();
    if (upper.includes('DENY') || upper.includes('SAMEORIGIN')) {
      return {
        embeddable: false,
        reason: `Hedef site X-Frame-Options (${xfo}) başlığı ile iframe yerleşimini engelliyor.`,
      };
    }
  }

  const csp = headers.contentSecurityPolicy?.trim();
  if (csp) {
    const directives = csp
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean);
    const frameAncestors = directives.find((d) =>
      d.toLowerCase().startsWith('frame-ancestors'),
    );
    if (frameAncestors) {
      const lower = frameAncestors.toLowerCase();
      const allowsAll =
        /\s\*(?:\s|$)/.test(lower) ||
        lower.includes('https:') ||
        lower.includes('http:');
      if (
        lower.includes("'none'") ||
        lower.includes("'self'") ||
        !allowsAll
      ) {
        return {
          embeddable: false,
          reason: `Hedef site CSP (${frameAncestors}) kuralı ile iframe yerleşimini engelliyor.`,
        };
      }
    }
  }

  return { embeddable: true };
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

function stripTagsToText(htmlFragment: string): string {
  // Tırnak içindeki > (ör. Tailwind [&>svg] sınıfları) etiketi erken bitirmesin
  const withoutTags = htmlFragment.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

export function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return undefined;
  const cleaned = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, 120) : undefined;
}

function extractMetaDescription(html: string): string | undefined {
  const patterns = [
    /<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i,
    /<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i,
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i,
    /<meta[^>]+content=["']([\s\S]*?)["'][^>]+property=["']og:description["'][^>]*>/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const text = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim();
      if (text) return text.slice(0, 260);
    }
  }
  return undefined;
}

/**
 * HTTP durum kodu veya HTML gövdesinde bot/CAPTCHA/erişim engeli olup olmadığını algılar.
 */
export function detectBotOrAccessBlock(
  status: number,
  html: string,
): { blocked: boolean; reason?: string } {
  if (status === 401 || status === 403) {
    return {
      blocked: true,
      reason: `Hedef site erişimi reddetti (HTTP ${status}); bot koruması veya yetki kısıtlaması nedeniyle içerik çekilemedi.`,
    };
  }
  if (status === 429) {
    return {
      blocked: true,
      reason:
        'Hedef site hız sınırı (HTTP 429) uyguluyor; içerik otomatik çekilemedi.',
    };
  }

  const snippet = html.slice(0, 24000);
  const matchedPattern = BOT_OR_ACCESS_BLOCK_PATTERNS.find((rx) =>
    rx.test(snippet),
  );
  if (matchedPattern && (status >= 400 || stripTagsToText(snippet).length < 900)) {
    return {
      blocked: true,
      reason:
        'Hedef site bot koruması veya insan doğrulama (CAPTCHA) ekranı döndürdü; içerik otomatik olarak çekilmedi.',
    };
  }

  return { blocked: false };
}

/**
 * Çekilen HTML belgesinden güvenli şekilde başlık, meta açıklama, bölüm özetleri,
 * bağlantılar ve gözlemlenen temel UX/içerik sinyallerini çıkarır.
 */
export function extractPageSnapshotFromHtml(
  rawHtml: string,
  baseUrl: string,
  nowDate: string = new Date().toISOString().slice(0, 10),
): ExtractedPageSnapshot {
  const titleFromHead = extractHtmlTitle(rawHtml);
  const description = extractMetaDescription(rawHtml);

  // Yürütülebilir / görsel gürültü bloklarını temizle
  const cleanedHtml = rawHtml
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, ' ')
    // 256 KB sınırında kesilen belgede kapanmamış script/style bloğu kalırsa sonuna kadar at
    .replace(/<(script|style)\b[\s\S]*$/i, ' ');

  const bodyMatch = cleanedHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch?.[1] ?? cleanedHtml;

  // Görünür metin kelime sayısı
  const plainBody = stripTagsToText(bodyHtml);
  const wordCount = plainBody
    ? plainBody.split(/\s+/).filter((w) => w.length > 1).length
    : 0;

  // Başlıkları ve ardından gelen metin özetlerini sırayla topla
  const sections: ExtractedPageSection[] = [];
  const tokenRegex = /<(h1|h2|h3|p)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let currentSection: ExtractedPageSection | null = null;
  let h1Count = 0;
  let headingCount = 0;
  let wallOfTextCount = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(bodyHtml)) !== null) {
    const tag = match[1]!.toLowerCase();
    const text = stripTagsToText(match[2] ?? '');
    if (!text) continue;

    if (tag === 'h1') {
      h1Count += 1;
    }

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      headingCount += 1;
      if (sections.length < 6) {
        currentSection = {
          tag: tag.toUpperCase(),
          heading: text.slice(0, 120),
          excerpt: '',
        };
        sections.push(currentSection);
      } else {
        currentSection = null;
      }
    } else if (tag === 'p' && text.length >= 20) {
      if (text.length > 380) {
        wallOfTextCount += 1;
      }
      if (currentSection && !currentSection.excerpt) {
        currentSection.excerpt = text.slice(0, 220);
      } else if (!currentSection && sections.length < 4) {
        sections.push({
          tag: 'P',
          heading: `Bölüm ${sections.length + 1}`,
          excerpt: text.slice(0, 220),
        });
      }
    }
  }

  // Bağlantıları çıkar (yalnızca güvenli http/https)
  const links: ExtractedPageLink[] = [];
  const seenHrefs = new Set<string>();
  const linkRegex = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  let vagueLinkCount = 0;

  while ((linkMatch = linkRegex.exec(bodyHtml)) !== null) {
    const rawHref = (linkMatch[1] ?? '').trim();
    const linkText = stripTagsToText(linkMatch[2] ?? '').slice(0, 72);
    if (!rawHref || !linkText) continue;

    if (VAGUE_LINK_PATTERN.test(linkText)) {
      vagueLinkCount += 1;
    }

    if (links.length >= 10) continue;

    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        continue;
      }
      const hrefStr = resolved.toString();
      if (seenHrefs.has(hrefStr)) continue;
      seenHrefs.add(hrefStr);
      links.push({ text: linkText, href: hrefStr });
    } catch {
      // Geçersiz göreli bağlantıyı atla
    }
  }

  const ctaSet = new Set<string>();
  const ctaRegex = /<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let ctaMatch: RegExpExecArray | null;
  while ((ctaMatch = ctaRegex.exec(bodyHtml)) !== null && ctaSet.size < 60) {
    const t = stripTagsToText(ctaMatch[2] ?? '').slice(0, 60);
    if (t.length >= 2) ctaSet.add(t);
  }
  const ctaTexts = [...ctaSet];
  const declaredLang = rawHtml.match(/<html\b[^>]*\blang=["']([a-zA-Z-]{2,10})["']/i)?.[1]?.toLowerCase();
  // Sayfalar lang etiketini sık yanlış verir (ör. Türkçe WordPress sitesi lang=en-us): metindeki Türkçe harfler esas alınır
  // ponytail: yalnızca Türkçe için metin tabanlı tespit; diğer diller etikete güvenir
  const turkishCharCount = (plainBody.match(/[ğĞışŞİ]/g) ?? []).length;
  const lang = turkishCharCount >= 5 ? 'tr' : declaredLang;

  // Gözlemlenen detaylı UX / slop bulguları (uydurma yok, doğrudan HTML kanıtından)
  const uxSignals: string[] = [];
  const findings: SiteSlopFinding[] = [];
  const resolvedTitle =
    titleFromHead ??
    sections.find((s) => s.tag === 'H1')?.heading ??
    new URL(baseUrl).hostname;

  const slopMatch = plainBody.match(META_SLOP_PATTERN);
  if (slopMatch) {
    const msg =
      'Sayfa metninde taslak/yer tutucu ifadesi (Lorem ipsum / TODO / placeholder) saptandı.';
    uxSignals.push(msg);
    findings.push({
      id: 'slop_placeholder_text',
      severity: 'definite',
      fix_components: ['FeatureGrid', 'HeroSection'],
      category: 'slop_copy',
      area: 'Ana Metin İçeriği',
      title: 'Taslak / yer tutucu (slop) metin tespit edildi',
      evidence: `HTML gövdesinde "${slopMatch[0]}" ifadesi geçti.`,
      recommendation:
        'Yer tutucu ifadeler kaldırılıp gerçek ve doğrulanmış sayfa metniyle değiştirilmeli.',
    });
  }

  if (h1Count === 0) {
    const msg = 'Sayfada ana H1 başlığı tespit edilmedi.';
    uxSignals.push(msg);
    findings.push({
      id: 'slop_missing_h1',
      severity: 'advisory',
      category: 'hierarchy',
      area: 'Başlık Hiyerarşisi',
      title: 'Ana H1 başlığı eksik',
      evidence: 'Sayfa gövdesinde <h1> etiketi bulunamadı.',
      recommendation:
        'Kullanıcının sayfa amacını ilk bakışta anlayacağı tek bir net H1 Hero başlığı eklenmeli.',
    });
  } else if (h1Count > 1) {
    const msg = `Sayfada birden fazla H1 başlığı bulunuyor (${h1Count} adet); başlık hiyerarşisi gözden geçirilmeli.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_multiple_h1',
      severity: 'advisory',
      category: 'hierarchy',
      area: 'Başlık Hiyerarşisi',
      title: `Birden fazla H1 başlığı kullanılmış (${h1Count} adet)`,
      evidence: `HTML içinde ${h1Count} ayrı <h1> öğesi tespit edildi.`,
      recommendation:
        'Tek bir ana H1 korunup alt bölümler H2/H3 hiyerarşisine alınmalı.',
    });
  }

  if (resolvedTitle.length > 75) {
    const msg = `Sayfa başlığı uzun (${resolvedTitle.length} karakter); dar ekranlarda kırpılma riski var.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_title_overflow',
      severity: 'advisory',
      category: 'readability',
      area: 'Sayfa Başlığı',
      title: `Sayfa başlığı okunabilirlik sınırını aşıyor (${resolvedTitle.length} karakter)`,
      evidence: `"${resolvedTitle.slice(0, 80)}..."`,
      recommendation:
        'Başlık 60-70 karakter bandında sadeleştirilip ana değer önerisi öne çıkarılmalı.',
    });
  }

  // Alt özelliği hiç olmayan img sayımı; alt="" dekoratif görsel için doğru WCAG işaretlemesidir
  const imgTags = bodyHtml.match(/<img\b[^>]*>/gi) ?? [];
  const missingAltCount = imgTags.filter((tag) => !/\balt\s*=/i.test(tag)).length;
  if (missingAltCount > 0) {
    const msg = `${missingAltCount} görselde açıklayıcı alt metin (alt) eksik veya boş.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_missing_alt',
      severity: 'advisory',
      category: 'accessibility',
      area: 'Görsel Erişilebilirlik',
      title: `${missingAltCount} görselde açıklayıcı alt metin eksik`,
      evidence: `Taranan ${imgTags.length} <img> etiketinden ${missingAltCount} tanesinde alt özelliği hiç yok (alt="" dekoratif sayılır).`,
      recommendation:
        'Erişilebilirlik (WCAG AA) için her bilgilendirici görsele anlamlı alt metni eklenmeli.',
    });
  }

  if (vagueLinkCount >= 2) {
    const msg = `${vagueLinkCount} bağlantıda belirsiz eylem etiketi ("click here / learn more / tıkla") tespit edildi.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_vague_cta',
      severity: 'definite',
      fix_components: ['PrimaryActionBlock'],
      category: 'slop_copy',
      area: 'Eylem Bağlantıları (CTA)',
      title: `Belirsiz eylem metinleri (${vagueLinkCount} adet)`,
      evidence:
        'Bağlamdan kopuk jenerik bağlantı/düğme etiketleri saptandı.',
      recommendation:
        'Her eylem düğmesi sonucunu açıkça söyleyen net bir eylem metniyle güncellenmeli.',
    });
  }

  if (wallOfTextCount >= 2) {
    const msg = `${wallOfTextCount} bölümde aşırı uzun kesintisiz metin bloğu (380+ karakter) tespit edildi.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_wall_of_text',
      severity: 'definite',
      fix_components: ['FeatureGrid', 'StepGuideSection', 'FaqAccordion'],
      category: 'readability',
      area: 'Okunabilirlik ve Tarama',
      title: `Aşırı uzun metin duvarları (${wallOfTextCount} paragraf)`,
      evidence: `${wallOfTextCount} paragraf 380 karakteri aşarak hızlı taramayı zorlaştırıyor.`,
      recommendation:
        'Uzun metinler taranabilir özellik kartlarına veya adım rehberine bölünmeli.',
    });
  }

  if (!description) {
    const msg = 'Meta açıklama (description) etiketi bulunmuyor.';
    uxSignals.push(msg);
    findings.push({
      id: 'advisory_missing_meta_desc',
      severity: 'advisory',
      category: 'structure',
      area: 'Sayfa Özeti (Meta)',
      title: 'Meta açıklama (description) tanımlı değil',
      evidence: '<meta name="description"> etiketi tespit edilmedi.',
      recommendation:
        'Sayfa özetini anlatan 120-155 karakterlik meta açıklama eklenebilir.',
    });
  }

  if (wordCount < 25 && sections.length === 0) {
    const msg =
      'Sunucu HTML yanıtında çok az görünür metin var; sayfa ağırlıklı olarak istemci tarafında (JavaScript) oluşturuluyor olabilir.';
    uxSignals.push(msg);
    findings.push({
      id: 'advisory_thin_ssr_html',
      severity: 'advisory',
      category: 'structure',
      area: 'HTML İçerik Yoğunluğu',
      title: 'Sunucu HTML gövdesinde görünür metin çok sınırlı',
      evidence: `HTML yanıtında ${wordCount} kelime ve ${sections.length} bölüm başlığı okundu.`,
      recommendation:
        'Kritik başlık ve değer önerisi metinleri ilk yüklemede (SSR/HTML) erişilebilir olmalı.',
    });
  }

  // Başlıklar var ama altları boş: sayfa vaat ettiği içeriği vermiyor
  // ponytail: sabit 150 kelime eşiği; görsel ağırlıklı açılış sayfalarında yanlış pozitif verebilir
  // Başlık ile bir sonraki başlık arasındaki tüm metin sayılır (kapanmayan <p>/<dd> içeren eski HTML dahil)
  const headingSpans = [...bodyHtml.matchAll(/<(h[1-3])\b[^>]*>[\s\S]*?<\/\1>/gi)];
  const emptyHeadings = headingSpans.filter((m, i) => {
    const start = m.index! + m[0].length;
    const end = headingSpans[i + 1]?.index ?? bodyHtml.length;
    const words = stripTagsToText(bodyHtml.slice(start, end)).split(/\s+/).filter((w) => w.length > 1);
    return words.length < 5;
  }).length;
  if (emptyHeadings > 0 && wordCount < 150) {
    const msg = `Sayfada yalnızca ${wordCount} kelime var; başlıklar içerikle desteklenmiyor.`;
    uxSignals.push(msg);
    findings.push({
      id: 'slop_thin_content',
      severity: 'definite',
      fix_components: ['FeatureGrid', 'StepGuideSection', 'FaqAccordion'],
      category: 'structure',
      area: 'Ana İçerik',
      title: `Sayfa neredeyse boş (${wordCount} kelime)`,
      evidence: `${sections.length} başlıktan ${emptyHeadings} tanesinin altında hiç metin yok; toplam ${wordCount} görünür kelime.`,
      recommendation:
        'Başlığın vaat ettiği içerik (liste, açıklama, kartlar) sayfaya eklenmeli.',
    });
  }

  const metrics: SiteAnalysisMetrics = {
    h1Count,
    headingCount,
    sectionCount: sections.length,
    wordCount,
    imageCount: imgTags.length,
    missingAltCount,
    linkCount: links.length,
    hasMetaDescription: Boolean(description),
  };

  const hasDefiniteSlop = findings.some((f) => f.severity === 'definite');

  return {
    title: resolvedTitle,
    description,
    sections,
    links,
    wordCount,
    uxSignals,
    findings,
    metrics,
    hasDefiniteSlop,
    lang,
    ctaTexts,
    extractedAt: nowDate,
  };
}

/**
 * Çekilen URL özeti için /api/generate'e gönderilecek temiz, kaynak atıflı (provenance='source')
 * denetim isteği ve bağlam verisini üretir.
 */
export interface AuditPageContext {
  /** Sayfanın dili; üretilen metinler bu dilde olmalı. */
  lang?: string;
  /** Sayfada gerçekten bulunan bağlantı/düğme metinleri; üretilen butonlar bunlardan seçilmeli. */
  cta_labels?: string[];
}

export function buildAuditPayloadFromProbe(probe: UrlProbeResult): {
  intent: string;
  contextJson: string;
  pageContext: AuditPageContext;
} {
  const title = probe.extracted?.title ?? probe.title ?? probe.host;
  const accessed =
    probe.extracted?.extractedAt ?? new Date().toISOString().slice(0, 10);
  const url = probe.finalUrl ?? probe.url;
  const sections = probe.extracted?.sections ?? [];
  const lang = probe.extracted?.lang;
  const ctaLabels = probe.extracted?.ctaTexts ?? [];

  const sectionSummary =
    sections.length > 0
      ? sections
          .slice(0, 4)
          .map((s) => s.heading)
          .join(', ')
      : title;

  // Yalnızca bileşenle düzeltilebilen kesin bulgular müdahale nedenidir; gözlemler (alt, meta, H1) koda aittir.
  const definite = (probe.extracted?.findings ?? []).filter(
    (f) => f.severity === 'definite',
  );
  const fixComponents = [
    ...new Set(definite.flatMap((f) => f.fix_components ?? [])),
  ];

  const langLine = lang
    ? `Tüm metinleri sayfanın dilinde (${lang}) yaz; çeviri yapma.`
    : 'Tüm metinleri sayfadaki mevcut metinlerin dilinde yaz; çeviri yapma.';
  const ctaLine =
    ctaLabels.length > 0
      ? `Buton/eylem metni gerekiyorsa yalnızca sayfada zaten bulunan şu metinlerden birini kullan: ${ctaLabels.slice(0, 12).map((t) => `"${t}"`).join(', ')}.`
      : 'Sayfada bağlantı metni bulunmadığı için buton metni uydurma; eylem alanlarını boş bırak.';

  const intent =
    definite.length > 0
      ? [
          `${title} (${probe.host}) sayfasının ziyaretçisine gösterilecek içerik bölümünü iyileştir.`,
          `Mevcut bölümler: ${sectionSummary}.`,
          `Düzeltilecek sorunlar: ${definite
            .slice(0, 3)
            .map((f) => `${f.title} (${f.evidence})`)
            .join(' | ')}.`,
          fixComponents.length > 0
            ? `Bu sorunlara uygun bileşen adayları: ${fixComponents.join(', ')}. Sorunla ilgisi olmayan bir bileşen (ör. sayfada zaten başlık varken HeroSection) seçme.`
            : '',
          'Sayfanın kendi konusuna uygun, ziyaretçiye yönelik bir bölüm kur; denetim raporu, SEO/UX metrik kartı veya sayfa hakkında analiz bölümü ÜRETME.',
          'Yalnızca verilen kaynak verisini kullan; eksik içerik için uydurma değer yazma.',
          langLine,
          ctaLine,
        ]
          .filter(Boolean)
          .join(' ')
      : `${title} (${probe.host}) sayfasında bileşenle düzeltilecek kesin bir slop yok; sayfaya dokunma. Bölümler: ${sectionSummary}.`;

  const featureItems =
    sections.length > 0
      ? sections.slice(0, 4).map((sec) => ({
          title: sec.heading.slice(0, 64),
          // Başlığın altında metin yoksa açıklama uydurulmaz, boş bırakılır
          ...(sec.excerpt ? { description: sec.excerpt.slice(0, 160) } : {}),
        }))
      : [
          {
            title: title.slice(0, 64),
            ...(probe.extracted?.description
              ? { description: probe.extracted.description.slice(0, 160) }
              : {}),
          },
        ];

  const contextObj = {
    items: {
      value: featureItems,
      provenance: 'source',
      citation: {
        url,
        accessed,
      },
    },
  };

  return {
    intent,
    contextJson: JSON.stringify(contextObj, null, 2),
    pageContext: { lang, cta_labels: ctaLabels },
  };
}

/** Yanıt gövdesini en fazla maxBytes kadar okur (büyük sayfalarda belleği korur). */
export async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  let output = '';

  try {
    while (received < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - received;
      if (value.byteLength > remaining) {
        output += decoder.decode(value.subarray(0, remaining), {
          stream: false,
        });
        received += remaining;
        break;
      }

      output += decoder.decode(value, { stream: true });
      received += value.byteLength;
    }
    output += decoder.decode();
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Akış zaten kapalıysa sessizce geç
    }
  }

  return output;
}
