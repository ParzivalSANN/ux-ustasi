/**
 * Bahçe adı filtresi: açık küfür engellenir ("blocked"), hakaret içerebilecek adlar moderasyon kuyruğuna düşer
 * ("suspicious"). Liste bilerek kısa; yönetim panelinden genişletilecek bir liste için yer burası.
 * ponytail: kelime listesi + basit normalleştirme; bağlamı anlamaz, son karar moderatörde.
 */

/** Tek başına kelime olarak eşleşenler (kısa kökler; başka kelimelerin içinde aranmaz: "ışık", "eksik" geçer). */
const BLOCKED_WORDS = ['amk', 'aq', 'sik', 'got', 'pic', 'ibne'];
/** Kelimenin başında ya da boşluklar atılmış metnin içinde aranan kökler (ayırarak yazmayı da yakalar). */
const BLOCKED_STEMS = ['orospu', 'yarrak', 'pezevenk', 'kahpe', 'serefsiz', 'siktir', 'amina', 'amcik', 'gavat', 'kaltak'];
/** Hakaret olabilir: engellenmez, moderatöre gider. */
const SUSPICIOUS_WORDS = ['salak', 'aptal', 'gerizekali', 'mal', 'dangalak', 'ahmak', 'andaval', 'beyinsiz', 'hayvan'];

const MAP: Record<string, string> = { ı: 'i', ş: 's', ç: 'c', ğ: 'g', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

/** Küçük harf, Türkçe karakter ve "leet" eşlemesi, tekrar eden harfleri teke indirme. */
export function normalizeName(name: string): string {
  return [...name.toLocaleLowerCase('tr')]
    .map((ch) => MAP[ch] ?? ch)
    .join('')
    .replace(/(.)\1+/g, '$1');
}

// Listeler de aynı normalleştirmeden geçer ("yarrak" → "yarak"), ki tekrar indirgeme eşleşmeyi bozmasın
const BLOCKED_W = BLOCKED_WORDS.map(normalizeName);
const BLOCKED_S = BLOCKED_STEMS.map(normalizeName);
const SUSPICIOUS_W = SUSPICIOUS_WORDS.map(normalizeName);

export type NameScreen = { level: 'ok' } | { level: 'suspicious' | 'blocked'; match: string };

export function screenName(name: string): NameScreen {
  const norm = normalizeName(name);
  let tokens = norm.split(/[^a-z]+/).filter(Boolean);
  const joined = tokens.join('');
  // "s i k" gibi harf harf yazım: tek kelime say
  if (tokens.length > 1 && tokens.every((tk) => tk.length === 1)) tokens = [joined];

  for (const tk of tokens) {
    const w = BLOCKED_W.find((b) => tk === b);
    if (w) return { level: 'blocked', match: w };
    const s = BLOCKED_S.find((b) => tk.startsWith(b));
    if (s) return { level: 'blocked', match: s };
  }
  const hidden = BLOCKED_S.find((b) => joined.includes(b));
  if (hidden) return { level: 'blocked', match: hidden };
  const mild = tokens.find((tk) => SUSPICIOUS_W.includes(tk));
  if (mild) return { level: 'suspicious', match: mild };
  return { level: 'ok' };
}
