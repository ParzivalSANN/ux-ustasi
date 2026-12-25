import { rateLimit } from '@/lib/rate-limit';
import {
  normalizeAndValidateTargetUrl,
  readBoundedText,
} from '@/lib/url-probe';

// "Sonra" görünümü için sitenin ham HTML'i: iframe srcdoc içinde, script'ler kapalı gösterilir
const MAX_HTML_BYTES = 2_000_000;
const TIMEOUT_MS = 15000;

export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, 20, 8192);
  if (limited) return limited;
  let body: { url?: unknown };
  try {
    body = (await request.json()) as { url?: unknown };
  } catch {
    return Response.json({ error: 'Geçersiz JSON gövdesi.' }, { status: 400 });
  }

  const validation = normalizeAndValidateTargetUrl(
    typeof body.url === 'string' ? body.url : '',
  );
  if (!validation.ok || !validation.normalizedUrl) {
    return Response.json({ error: validation.error ?? 'Geçersiz URL.' }, { status: 400 });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(validation.normalizedUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'UX-Ustasi-Page-Inspector/1.0 (+https://ux-ustasi.local)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
      },
    });

    // Yönlendirme sonrası adres de herkese açık olmalı (SSRF koruması, probe ile aynı kural)
    const finalUrl = response.url || validation.normalizedUrl;
    if (!normalizeAndValidateTargetUrl(finalUrl).ok) {
      return Response.json({ error: 'Hedef kısıtlı bir adrese yönlendirdi.' }, { status: 403 });
    }
    if (!response.ok) {
      return Response.json({ error: `Site HTTP ${response.status} döndürdü.` }, { status: 502 });
    }

    const html = await readBoundedText(response, MAX_HTML_BYTES);
    return Response.json({ html, finalUrl });
  } catch {
    return Response.json({ error: 'Site zamanında yanıt vermedi.' }, { status: 504 });
  } finally {
    clearTimeout(timeout);
  }
}
