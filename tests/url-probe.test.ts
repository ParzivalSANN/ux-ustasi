import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildAuditPayloadFromProbe,
  detectBotOrAccessBlock,
  evaluateEmbedHeaders,
  extractHtmlTitle,
  extractPageSnapshotFromHtml,
  normalizeAndValidateTargetUrl,
} from '@/lib/url-probe';

describe('URL Validation & Iframe Embed Probe (src/lib/url-probe.ts)', () => {
  it('normalizes valid public URLs and rejects unsafe schemes or private hosts', () => {
    const valid = normalizeAndValidateTargetUrl('example.com/demo');
    assert.equal(valid.ok, true);
    assert.equal(valid.normalizedUrl, 'https://example.com/demo');
    assert.equal(valid.host, 'example.com');

    assert.equal(normalizeAndValidateTargetUrl('').ok, false);
    assert.equal(normalizeAndValidateTargetUrl('javascript:alert(1)').ok, false);
    assert.equal(normalizeAndValidateTargetUrl('http://localhost:3000').ok, false);
    assert.equal(normalizeAndValidateTargetUrl('http://127.0.0.1/admin').ok, false);
    assert.equal(normalizeAndValidateTargetUrl('http://192.168.1.10').ok, false);
    assert.equal(normalizeAndValidateTargetUrl('http://169.254.169.254/latest').ok, false);
  });

  it('detects X-Frame-Options and CSP frame-ancestors blocking reliably', () => {
    const deny = evaluateEmbedHeaders({ xFrameOptions: 'DENY' });
    assert.equal(deny.embeddable, false);
    assert.match(deny.reason ?? '', /X-Frame-Options/);

    const sameOrigin = evaluateEmbedHeaders({ xFrameOptions: 'sameorigin' });
    assert.equal(sameOrigin.embeddable, false);

    const cspNone = evaluateEmbedHeaders({
      contentSecurityPolicy: "default-src 'self'; frame-ancestors 'none'",
    });
    assert.equal(cspNone.embeddable, false);
    assert.match(cspNone.reason ?? '', /frame-ancestors/);

    const allowed = evaluateEmbedHeaders({
      xFrameOptions: null,
      contentSecurityPolicy: "default-src 'self'",
    });
    assert.equal(allowed.embeddable, true);
  });

  it('extracts HTML page title cleanly', () => {
    assert.equal(
      extractHtmlTitle('<html><head><title>  Örnek   Sayfa </title></head></html>'),
      'Örnek Sayfa',
    );
    assert.equal(extractHtmlTitle('<html><body>No title</body></html>'), undefined);
  });

  it('extracts structured sections, safe links, and UX signals from HTML while stripping scripts', () => {
    const html = `
      <html>
        <head>
          <title>MiniRota &amp; Güvenli Yolculuk</title>
          <meta name="description" content="Aileler için güvenli rota ve durak rehberi." />
          <script>window.__secret = "TODO";</script>
        </head>
        <body>
          <h1>Çocuğunuzun Güvenli Rotası</h1>
          <p>Okul servisi ve yürüyüş güzergahlarını tek ekrandan canlı takip edin.</p>
          <h2>Canlı Durak Bildirimleri</h2>
          <p>Duraklara varış saatleri velilere anlık bildirim olarak iletilir.</p>
          <img src="/hero.png" />
          <a href="/rotalar">Rotaları Gör</a>
          <a href="javascript:alert(1)">Kötü Bağlantı</a>
        </body>
      </html>
    `;

    const snapshot = extractPageSnapshotFromHtml(
      html,
      'https://minirota.example.com/',
      '2026-12-15',
    );

    assert.equal(snapshot.title, 'MiniRota & Güvenli Yolculuk');
    assert.equal(
      snapshot.description,
      'Aileler için güvenli rota ve durak rehberi.',
    );
    assert.equal(snapshot.sections.length, 2);
    assert.equal(snapshot.sections[0]?.heading, 'Çocuğunuzun Güvenli Rotası');
    assert.equal(snapshot.links.length, 1);
    assert.equal(
      snapshot.links[0]?.href,
      'https://minirota.example.com/rotalar',
    );
    assert.ok(
      snapshot.uxSignals.some((s) => s.includes('alt metin')),
      'Eksik alt metin sinyali tespit edilmeli',
    );

    // buildAuditPayloadFromProbe geçerli source + citation üretmeli
    const audit = buildAuditPayloadFromProbe({
      url: 'https://minirota.example.com/',
      host: 'minirota.example.com',
      embeddable: false,
      sourceKind: 'fetched-html',
      title: snapshot.title,
      extracted: snapshot,
    });
    const parsed = JSON.parse(audit.contextJson) as {
      items: { provenance: string; citation: { url: string; accessed: string } };
    };
    assert.equal(parsed.items.provenance, 'source');
    assert.equal(parsed.items.citation.url, 'https://minirota.example.com/');
    assert.equal(parsed.items.citation.accessed, '2026-12-15');
  });

  it('detects bot protection, CAPTCHA challenges, and HTTP 403/429 access blocks', () => {
    assert.equal(detectBotOrAccessBlock(403, '<html>Forbidden</html>').blocked, true);
    assert.equal(detectBotOrAccessBlock(429, '<html>Too Many Requests</html>').blocked, true);
    assert.equal(
      detectBotOrAccessBlock(
        200,
        '<html><title>Just a moment...</title><div>Verify you are human</div></html>',
      ).blocked,
      true,
    );
    assert.equal(
      detectBotOrAccessBlock(
        200,
        '<html><head><title>Normal Site</title></head><body><h1>Merhaba</h1><p>Gerçek içerik burada yer alıyor.</p></body></html>',
      ).blocked,
      false,
    );
  });

  it('produces detailed structured slop findings and metrics for sloppy vs clean HTML pages', () => {
    const sloppyHtml = `
      <html>
        <head><title>Slop Demo</title></head>
        <body>
          <h2>Başlıksız Sayfa</h2>
          <p>Lorem ipsum dolor sit amet, burada geçici bir placeholder metin yer alıyor.</p>
          <img src="/a.png" />
          <img src="/b.png" alt="" />
          <a href="/1">Click here</a>
          <a href="/2">Learn more</a>
        </body>
      </html>
    `;
    const sloppySnap = extractPageSnapshotFromHtml(
      sloppyHtml,
      'https://slop.example.com/',
      '2026-12-17',
    );
    assert.equal(sloppySnap.hasDefiniteSlop, true);
    assert.ok((sloppySnap.findings?.length ?? 0) >= 3);
    assert.equal(sloppySnap.metrics?.h1Count, 0);
    // alt="" dekoratif görsel için doğru işaretlemedir; yalnızca alt özelliği hiç olmayan sayılır
    assert.equal(sloppySnap.metrics?.missingAltCount, 1);

    // Yalnızca dekoratif alt="" görselleri ve H1 eksikliği olan sayfa kesin slop sayılmaz
    const decorativeSnap = extractPageSnapshotFromHtml(
      '<html lang="en"><body><h2>Services</h2><p>Find government services and information quickly.</p><img src="/x.svg" alt=""><a href="/s">Search services</a></body></html>',
      'https://deco.example.com/',
      '2026-12-17',
    );
    assert.equal(decorativeSnap.metrics?.missingAltCount, 0);
    assert.equal(decorativeSnap.hasDefiniteSlop, false);
    assert.equal(decorativeSnap.lang, 'en');
    assert.ok(decorativeSnap.ctaTexts?.includes('Search services'));

    const cleanHtml = `
      <html>
        <head>
          <title>Temiz Site</title>
          <meta name="description" content="Açık ve düzenli ürün tanıtım sayfası." />
        </head>
        <body>
          <h1>Güvenli Rota Takibi</h1>
          <p>Okul servislerini veliler için sade bir ekranda canlı olarak izleyin.</p>
          <img src="/hero.png" alt="Okul servisi rota haritası" />
          <a href="/rotalar">Rotaları İncele</a>
        </body>
      </html>
    `;
    const cleanSnap = extractPageSnapshotFromHtml(
      cleanHtml,
      'https://clean.example.com/',
      '2026-12-17',
    );
    assert.equal(cleanSnap.hasDefiniteSlop, false);
    assert.equal(cleanSnap.metrics?.h1Count, 1);
    assert.equal(cleanSnap.metrics?.missingAltCount, 0);
  });

  it('flags pages whose headings promise content that is not there', () => {
    const thinHtml = `
      <html><head><title>Samsun’da En İyi Döner</title><meta name="description" content="x" /></head>
      <body>
        <h1>Samsun’da En İyi Döner Nerede Yenir?</h1>
        <p>Sıra (En İyi En Üstte) aşağıda listelenmiştir.</p>
        <h2>Sayaç itb. 5/11/2025</h2>
      </body></html>`;
    const snap = extractPageSnapshotFromHtml(thinHtml, 'https://thin.example.com/', '2026-12-17');
    assert.equal(snap.hasDefiniteSlop, true);
    assert.ok(snap.findings?.some((f) => f.id === 'slop_thin_content'));
  });
});

describe('Analiz sağlamlığı', () => {
  it('does not read Tailwind class names with > as visible text', () => {
    const snap = extractPageSnapshotFromHtml(
      '<html lang="tr"><body><h1>Her Adımda Samsun</h1><p>Şehrin her noktasında kesintisiz hizmet sunuyoruz.</p><input class="[&>svg]:w-4 placeholder:text-white" placeholder="|"></body></html>',
      'https://tw.example.com/',
      '2026-12-17',
    );
    assert.equal(snap.findings?.some((f) => f.id === 'slop_placeholder_text'), false);
  });

  it('counts bare text after headings in old unclosed HTML (no false thin-content)', () => {
    const words = Array.from({ length: 60 }, (_, i) => `kelime${i}`).join(' ');
    const snap = extractPageSnapshotFromHtml(
      `<HTML><BODY><H1>World Wide Web</H1>${words}<P>${words}<DL><DT><A HREF="x">Help</A><DD> on the browser</DL></BODY></HTML>`,
      'http://old.example.com/',
      '2026-12-17',
    );
    assert.equal(snap.findings?.some((f) => f.id === 'slop_thin_content'), false);
  });
});

describe('Kesin slop yoksa model çağrılmaz', () => {
  it('builds a local recording that the stage reads as clean / untouched', async () => {
    const { buildNoInterventionRecording } = await import('@/lib/site-analysis');
    const { deriveStageSnapshot } = await import('@/player/stage');
    const rec = buildNoInterventionRecording({
      siteName: 'GOV.UK',
      advisoryCount: 0,
    } as Parameters<typeof buildNoInterventionRecording>[0]);
    const snap = deriveStageSnapshot(rec.trace, rec.page, rec.criticReport, true, null, false);
    assert.equal(snap.auditSummary.isCleanNoIntervention, true);
    assert.equal(rec.page.sections.length, 0);
  });
});

describe('Kesilmiş HTML', () => {
  it('ignores an unclosed trailing <script> left by the 256 KB read limit', () => {
    const snap = extractPageSnapshotFromHtml(
      '<html lang="tr"><body><h1>Belediye</h1><p>Şehrin her noktasında kesintisiz hizmet sunuyoruz burada.</p><script>self.__next_f.push(["placeholder TODO lorem ipsum',
      'https://trunc.example.com/',
      '2026-12-17',
    );
    assert.equal(snap.findings?.some((f) => f.id === 'slop_placeholder_text'), false);
  });
});
