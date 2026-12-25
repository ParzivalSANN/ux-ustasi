// Basit istek sınırı: IP başına dakikada N istek.
// ponytail: bellek içi sayaç, her sunucusuz örnek kendi sayacını tutar; ciddi trafik olursa Upstash/KV ile paylaşılan sayaca geç.
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(request: Request, limit: number, maxBodyBytes: number): Response | null {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBodyBytes) {
    return Response.json({ error: 'İstek gövdesi çok büyük.' }, { status: 413 });
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (hits.size > 10_000) hits.clear();
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  entry.count += 1;
  if (entry.count > limit) {
    const retry = Math.ceil((entry.resetAt - now) / 1000);
    return Response.json(
      { error: 'Çok fazla istek. Lütfen biraz bekleyin.' },
      { status: 429, headers: { 'Retry-After': String(retry) } },
    );
  }
  return null;
}
