/**
 * Boş tuval için Türkçe düzenleme komutları. Yerleşim/renk komutları modele gitmez
 * (kota harcamaz, her seferinde aynı sonucu verir); tanınmayan istek "add" olur ve modele gider.
 */

export const CANVAS_COLORS: Record<string, string> = {
  kırmızı: '#fee2e2',
  mavi: '#dbeafe',
  yeşil: '#dcfce7',
  sarı: '#fef9c3',
  mor: '#ede9fe',
  turuncu: '#ffedd5',
  pembe: '#fce7f3',
  gri: '#f3f4f6',
  lacivert: '#c7d2fe',
  beyaz: '#ffffff',
};

/** Düzenleme komutlarında aboutWeather: cümle hava durumu kartını hedef alıyor ("hava durumunu en başa al"). */
type Edit<T> = T & { aboutWeather?: true };

export type CanvasCommand =
  | { type: 'weather'; city: string; toTop: boolean }
  | Edit<{ type: 'move'; to: 'top' | 'bottom' | 'up' | 'down' }>
  | Edit<{ type: 'side' }>
  | Edit<{ type: 'stack' }>
  | Edit<{ type: 'color'; color?: string }>
  | Edit<{ type: 'remove' }>
  | Edit<{ type: 'swap' }>
  | { type: 'add'; text: string };

const WEATHER_FILLER = new Set([
  'hava', 'durumu', 'durum', 'havadurumu', 'ekle', 'ekler', 'misin', 'istiyorum', 'koy',
  'için', 'en', 'başa', 'üste', 'sona', 'alta', 'bir', 'de', 'da', 'altına', 'üstüne',
  'şehri', 'şehir', 'göster', 'olsun', 'bölümü', 'kartı',
]);

function findColor(t: string): string | undefined {
  // "maviye", "kırmızı yap", "yeşil olsun" gibi ekli halleri de yakalar
  const name = Object.keys(CANVAS_COLORS).find((c) => t.includes(c));
  return name ? CANVAS_COLORS[name] : undefined;
}

export function parseCanvasCommand(raw: string): CanvasCommand {
  const t = raw.toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  const toTop = /en (başa|üste|yukarı)/.test(t);

  const mentionsWeather = /hava ?durum/.test(t);
  const isEdit =
    /(^| )(al|taşı|sil|kaldır)( |$)|yan ?yana|alt ?alta|ayır|renk|rengi|arka ?plan/.test(t) ||
    SWAP.test(t) ||
    (Boolean(findColor(t)) && /(yap|olsun|boya|çevir)/.test(t));
  const edit = parseEdit(t, toTop);
  if (edit && (isEdit || !mentionsWeather)) {
    return mentionsWeather ? { ...edit, aboutWeather: true } : edit;
  }

  if (mentionsWeather) {
    const city = raw
      .replace(/['’][\p{L}]*/gu, '') // İstanbul'un -> İstanbul
      .split(/[^\p{L}]+/u)
      .filter((w) => w && !WEATHER_FILLER.has(w.toLocaleLowerCase('tr')))[0];
    const name = city
      ? city.charAt(0).toLocaleUpperCase('tr') + city.slice(1).toLocaleLowerCase('tr')
      : 'Samsun';
    return { type: 'weather', city: name, toTop };
  }
  return { type: 'add', text: raw.trim() };
}

type EditCommand = Exclude<CanvasCommand, { type: 'weather' | 'add' }>;

// "daha uygun yap", "başka bileşen", "component'ini değiştir" -> aynı içerik için farklı bileşen
const SWAP = /daha uygun|uygun (bir|başka)|başka (bir )?(component|bileşen)|(bileşen|component)\S* (değiştir|seç)|farklı (bir )?(göster|bileşen|component)/;

function parseEdit(t: string, toTop: boolean): EditCommand | null {
  if (SWAP.test(t)) return { type: 'swap' };
  if (/\b(sil|kaldır)/.test(t)) return { type: 'remove' };
  if (/yan ?yana/.test(t)) return { type: 'side' };
  if (/alt ?alta|ayır/.test(t)) return { type: 'stack' };
  if (toTop) return { type: 'move', to: 'top' };
  if (/en (sona|alta|aşağı)/.test(t)) return { type: 'move', to: 'bottom' };
  if (/yukarı (al|taşı|çık)/.test(t)) return { type: 'move', to: 'up' };
  if (/aşağı (al|taşı|in)/.test(t)) return { type: 'move', to: 'down' };
  if (/renk|rengi|arka ?plan/.test(t) || (findColor(t) && /(yap|olsun|boya|çevir)/.test(t))) {
    return { type: 'color', color: findColor(t) };
  }
  return null;
}
