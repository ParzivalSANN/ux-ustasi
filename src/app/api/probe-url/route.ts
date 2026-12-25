import { rateLimit } from '@/lib/rate-limit';
import {
  detectBotOrAccessBlock,
  evaluateEmbedHeaders,
  extractPageSnapshotFromHtml,
  normalizeAndValidateTargetUrl,
  readBoundedText,
  type UrlProbeResult,
} from '@/lib/url-probe';

const MAX_HTML_BYTES = 262_144; // 256 KB üst sınır
const PROBE_TIMEOUT_MS = 15000;

export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, 20, 8192);
  if (limited) return limited;
  let body: { url?: unknown };
  try {
    body = (await request.json()) as { url?: unknown };
  } catch {
    return Response.json(
      { error: { code: 'INVALID_JSON', message: 'Geçersiz JSON gövdesi.' } },
      { status: 400 },
    );
  }

  const rawUrl = typeof body.url === 'string' ? body.url : '';
  const validation = normalizeAndValidateTargetUrl(rawUrl);
  if (!validation.ok || !validation.normalizedUrl || !validation.host) {
    return Response.json(
      {
        error: {
          code: 'INVALID_URL',
          message: validation.error ?? 'Geçersiz URL.',
        },
      },
      { status: 400 },
    );
  }

  const targetUrl = validation.normalizedUrl;
  const host = validation.host;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'UX-Ustasi-Page-Inspector/1.0 (+https://ux-ustasi.local)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
      },
    });

    // Yönlendirme (redirect) sonrası nihai adresin de güvenli herkese açık host olduğunu doğrula (SSRF koruması)
    const finalUrl = response.url || targetUrl;
    const finalValidation = normalizeAndValidateTargetUrl(finalUrl);
    if (!finalValidation.ok) {
      const blockedRedirect: UrlProbeResult = {
        url: targetUrl,
        host,
        embeddable: false,
        sourceKind: 'access-blocked',
        blockedByBotOrAccess: true,
        reason:
          'Hedef adres yerel veya kısıtlı bir ağ adresine yönlendirdiği için güvenlik gereği engellendi.',
      };
      return Response.json(blockedRedirect, { status: 200 });
    }

    const embedCheck = evaluateEmbedHeaders({
      xFrameOptions: response.headers.get('x-frame-options'),
      contentSecurityPolicy: response.headers.get('content-security-policy'),
    });

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    const isHtml =
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      contentType === '';

    let rawHtml = '';
    if (isHtml) {
      try {
        rawHtml = await readBoundedText(response, MAX_HTML_BYTES);
      } catch {
        rawHtml = '';
      }
    }

    const botCheck = detectBotOrAccessBlock(response.status, rawHtml);
    if (botCheck.blocked) {
      const blockedResult: UrlProbeResult = {
        url: targetUrl,
        finalUrl,
        host: finalValidation.host ?? host,
        embeddable: false,
        sourceKind: 'access-blocked',
        blockedByBotOrAccess: true,
        reason: botCheck.reason,
        status: response.status,
      };
      return Response.json(blockedResult, { status: 200 });
    }

    const extracted =
      isHtml && rawHtml.trim().length > 0
        ? extractPageSnapshotFromHtml(rawHtml, finalUrl)
        : undefined;

    const embeddable = embedCheck.embeddable && response.ok;
    const sourceKind = embeddable
      ? 'live-iframe'
      : extracted
        ? 'fetched-html'
        : 'access-blocked';

    const reason = !response.ok
      ? `Hedef sunucu HTTP ${response.status} döndürdü.${extracted ? ' Dönen sayfa içeriği aşağıda özetlendi.' : ' İçerik okunamadı.'}`
      : !embedCheck.embeddable
        ? `${embedCheck.reason ?? 'Hedef site iframe yerleşimini engelliyor.'}${extracted ? ' Sayfa içeriği sunucu üzerinden güvenle çekilip ayrıştırıldı.' : ''}`
        : undefined;

    const result: UrlProbeResult = {
      url: targetUrl,
      finalUrl,
      host: finalValidation.host ?? host,
      embeddable,
      sourceKind,
      blockedByBotOrAccess: false,
      reason,
      title: extracted?.title,
      status: response.status,
      extracted,
    };

    return Response.json(result, { status: 200 });
  } catch (error) {
    const isAbort =
      error instanceof Error &&
      (error.name === 'AbortError' || error.message.includes('abort'));
    const fallbackResult: UrlProbeResult = {
      url: targetUrl,
      host,
      embeddable: false,
      sourceKind: 'access-blocked',
      blockedByBotOrAccess: true,
      reason: isAbort
        ? 'Hedef site zaman aşımı (15 sn) nedeniyle yanıt vermedi; içerik çekilemedi.'
        : 'Hedef adrese ağ veya erişim engeli nedeniyle ulaşılamadı; içerik çekilemedi.',
    };
    return Response.json(fallbackResult, { status: 200 });
  } finally {
    clearTimeout(timeout);
  }
}
