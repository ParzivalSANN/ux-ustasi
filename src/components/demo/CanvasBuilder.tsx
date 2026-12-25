'use client';

import * as React from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';

import { NoFitPlate } from '@/components/catalog/NoFitPlate';
import { SectionRenderer } from '@/components/catalog/SectionRenderer';
import { ClaudeBuddy } from '@/components/demo/ClaudeBuddy';
import { Button } from '@/components/ui/button';
import { COMPONENT_CONTRACT_MAP } from '@/catalog/components';
import { CANVAS_COLORS, parseCanvasCommand } from '@/lib/canvas-commands';
import type { SectionDecision } from '@/types/contracts';

type Block =
  | { id: string; kind: 'section'; decision: SectionDecision; color?: string }
  | { id: string; kind: 'weather'; city: string; variant: number; color?: string };

// Hava durumu için aynı veriyi farklı gösteren bileşenler ("daha uygun yap" sırayla değiştirir)
const WEATHER_VARIANTS = ['Hava Durumu Kartı', 'Kompakt Hava Şeridi', '3 Günlük Tahmin'] as const;

/** Tuval satırlardan oluşur; bir satırda birden fazla blok = yan yana. */
type Rows = Block[][];

interface CanvasStep {
  request: string;
  outcome: string;
  ok: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const COLOR_CYCLE = Object.values(CANVAS_COLORS).filter((c) => c !== '#ffffff');

function labelOf(block: Block): string {
  if (block.kind === 'weather') return `${WEATHER_VARIANTS[block.variant]} · ${block.city}`;
  const d = block.decision;
  return d.d === 'SELECT' ? COMPONENT_CONTRACT_MAP[d.component]?.name ?? d.component : 'Katalogda yok';
}

function locate(rows: Rows, id: string): [number, number] | null {
  for (let r = 0; r < rows.length; r += 1) {
    const c = rows[r]!.findIndex((b) => b.id === id);
    if (c >= 0) return [r, c];
  }
  return null;
}

/** Bloğu bulunduğu yerden çıkarır; boşalan satır silinir. */
function takeOut(rows: Rows, id: string): { rows: Rows; block: Block | null } {
  let block: Block | null = null;
  const next = rows
    .map((row) =>
      row.filter((b) => {
        if (b.id === id) block = b;
        return b.id !== id;
      }),
    )
    .filter((row) => row.length > 0);
  return { rows: next, block };
}

// --- Sunum örneği: hero daha önce gerçek modelden alındı, geri kalan adımlar komut (model çağrısı yok)
const EXAMPLE_HERO: SectionDecision = {
  section_id: 'example_hero',
  intent: 'En üste küçük bir kahve dükkanı için karşılama bölümü',
  d: 'SELECT',
  component: 'HeroSection',
  reason: 'Karşılama bölümü',
  slots: {
    eyebrow: 'Şehrin Kalbinde Taze Bir Mola',
    headline: 'Gerçek Kahve Deneyimiyle Tanışın',
    subheadline:
      'Özenle seçilmiş çekirdekler ve usta ellerden çıkan taze aromalarla gününüze keyif katıyoruz.',
    primary_cta_label: 'Menüyü İncele',
    secondary_cta_label: 'Bize Ulaşın',
    alignment: 'center',
  },
};
const EXAMPLE_COMMANDS = [
  'Samsun için hava durumu ekle',
  'hava durumunu en başa al',
  'yan yana koy',
  'rengini maviye çevir',
  'hava durumunun bileşenini daha uygun yap',
  'hava durumunun bileşenini daha uygun yap',
];

export function CanvasBuilder({
  onExit,
  reducedMotion,
}: {
  onExit: () => void;
  reducedMotion: boolean;
}) {
  const [rows, setRows] = React.useState<Rows>([]);
  const [selectedId, setSelectedIdState] = React.useState<string | null>(null);
  // Komutlar ardışık çalıştığında (örnek oynatma) güncel seçimi okumak için ref
  const selectedRef = React.useRef<string | null>(null);
  const setSelectedId = (id: string | null) => {
    selectedRef.current = id;
    setSelectedIdState(id);
  };
  const [history, setHistory] = React.useState<CanvasStep[]>([]);
  const [request, setRequest] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [reply, setReply] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [carrying, setCarrying] = React.useState<string | null>(null);
  const rowsRef = React.useRef(rows);
  rowsRef.current = rows;

  const blockCount = rows.reduce((n, r) => n + r.length, 0);

  const carry = async (label: string) => {
    if (reducedMotion) return;
    setCarrying(label);
    await sleep(1300);
    setCarrying(null);
  };

  const place = (block: Block, toTop: boolean) => {
    rowsRef.current = toTop ? [[block], ...rowsRef.current] : [...rowsRef.current, [block]];
    setRows(rowsRef.current);
    setSelectedId(block.id);
  };

  /** Komutun hedefi: cümle hava durumunu anıyorsa o kart, yoksa seçili blok, yoksa son blok. */
  const resolveTarget = (aboutWeather?: true): string | null => {
    const all = rowsRef.current.flat();
    if (aboutWeather) {
      const w = [...all].reverse().find((b) => b.kind === 'weather');
      if (w) return w.id;
    }
    const sel = selectedRef.current;
    if (sel && all.some((b) => b.id === sel)) return sel;
    return all.at(-1)?.id ?? null;
  };

  /** Tek bir isteği uygular; düzenleme komutları yerelde, yeni bölüm istekleri modelde. */
  const run = async (text: string): Promise<{ outcome: string; ok: boolean }> => {
    const cmd = parseCanvasCommand(text);

    if (cmd.type === 'weather') {
      const block: Block = { id: `w_${Date.now()}`, kind: 'weather', city: cmd.city, variant: 0 };
      await carry(labelOf(block));
      place(block, cmd.toTop);
      setReply(`${cmd.city} hava durumunu ${cmd.toTop ? 'en başa' : 'en alta'} ekledim.`);
      return { outcome: 'Hava Durumu', ok: true };
    }

    if (cmd.type === 'add') {
      const current =
        rowsRef.current.length > 0
          ? `Sayfada şu an sırasıyla şu bölümler var: ${rowsRef.current.flat().map(labelOf).join(', ')}.`
          : 'Sayfa şu an tamamen boş.';
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          intent: `Boş bir web sayfasını adım adım kuruyoruz. Sayfanın sonuna kullanıcının istediği yeni bölümü ekle: "${cmd.text}". ${current} Son bölümle aynı bileşeni tekrar kullanma. Metinleri Türkçe yaz; veri uydurma.`,
          mode: 'single',
          orch_mode: 'strict',
          page_context: { lang: 'tr' },
        }),
      });
      const body = (await res.json()) as {
        page?: { sections: SectionDecision[] };
        error?: { message?: string };
      };
      if (!res.ok || !body.page) throw new Error(body.error?.message ?? 'Model yanıt vermedi.');
      const decision = body.page.sections[0];
      if (!decision) throw new Error('Model bölüm döndürmedi.');
      const block: Block = {
        id: `s_${Date.now()}`,
        kind: 'section',
        // Kartlarda modele giden iç talimat değil, kullanıcının kendi cümlesi görünsün
        decision: { ...decision, intent: cmd.text },
      };
      const label = labelOf(block);
      await carry(label);
      place(block, /en (başa|üste)/.test(cmd.text.toLocaleLowerCase('tr')) && rowsRef.current.length > 0);
      setReply(decision.d === 'SELECT' ? `${label} ekledim.` : 'Katalogda buna uygun bileşen yok; uydurmak yerine boşluğu işaretledim.');
      return { outcome: label, ok: decision.d === 'SELECT' };
    }

    const target = resolveTarget(cmd.aboutWeather);
    if (!target) {
      setReply('Tuval boş; önce bir bölüm ekle.');
      return { outcome: 'Boş tuval', ok: false };
    }
    const all = rowsRef.current.flat();
    const name = labelOf(all.find((b) => b.id === target)!);

    if (cmd.type === 'swap') {
      const current = all.find((b) => b.id === target)!;
      let replacement: Block;
      if (current.kind === 'weather') {
        replacement = { ...current, variant: (current.variant + 1) % WEATHER_VARIANTS.length };
      } else if (current.decision.d === 'SELECT') {
        // Model aynı amaç için farklı bir katalog bileşeni seçer
        const was = current.decision.component;
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            intent: `Kullanıcı bu bölümün bileşenini beğenmedi ve daha uygun bir bileşen istiyor. Bölümün amacı: "${current.decision.intent}". Şu an ${was} kullanılıyor; bu amaca daha uygun BAŞKA bir katalog bileşeni seç (${was} seçme). Metinleri Türkçe yaz; veri uydurma.`,
            mode: 'single',
            orch_mode: 'strict',
            page_context: { lang: 'tr' },
          }),
        });
        const body = (await res.json()) as { page?: { sections: SectionDecision[] }; error?: { message?: string } };
        const next = body.page?.sections[0];
        if (!res.ok || !next) throw new Error(body.error?.message ?? 'Model yanıt vermedi.');
        if (next.d !== 'SELECT' || next.component === was) {
          setReply(`${name} için katalogda daha uygun bir bileşen bulamadım; olduğu gibi bıraktım.`);
          return { outcome: 'Değişmedi', ok: false };
        }
        replacement = { ...current, decision: { ...next, intent: current.decision.intent } };
      } else {
        setReply('Bu alan için katalogda bileşen yok; değiştirecek bir şey bulamadım.');
        return { outcome: 'Değişmedi', ok: false };
      }
      // Claude yeni bileşeni taşır, eskisinin yerine koyar
      replacement = { ...replacement, id: `${current.kind[0]}_${Date.now()}` };
      await carry(labelOf(replacement));
      rowsRef.current = rowsRef.current.map((row) => row.map((b) => (b.id === target ? replacement : b)));
      setRows(rowsRef.current);
      setSelectedId(replacement.id);
      setReply(`${name} yerine daha uygun olan "${labelOf(replacement).split(' · ')[0]}" bileşenini koydum.`);
      return { outcome: 'Bileşen değişti', ok: true };
    }

    const apply = (prev: Rows): Rows => {
      const pos = locate(prev, target);
      if (!pos) return prev;
      const [r] = pos;
      switch (cmd.type) {
        case 'remove':
          return takeOut(prev, target).rows;
        case 'move': {
          const { rows: rest, block } = takeOut(prev, target);
          if (!block) return prev;
          const at =
            cmd.to === 'top' ? 0 : cmd.to === 'bottom' ? rest.length : cmd.to === 'up' ? Math.max(0, r - 1) : Math.min(rest.length, r + 1);
          return [...rest.slice(0, at), [block], ...rest.slice(at)];
        }
        case 'side': {
          // Kendi satırı dışında komşu satırla birleş: önce üstteki, en üstteyse alttaki (en fazla 3 yan yana)
          if (prev[r]!.length > 1) return prev;
          const neighbor = r > 0 ? r - 1 : r + 1;
          if (!prev[neighbor] || prev[neighbor]!.length >= 3) return prev;
          const block = prev[r]![0]!;
          const merged = neighbor < r ? [...prev[neighbor]!, block] : [block, ...prev[neighbor]!];
          return prev
            .map((row, i) => (i === neighbor ? merged : row))
            .filter((_, i) => i !== r);
        }
        case 'stack':
          return prev.flatMap((row, i) => (i === r ? row.map((b) => [b]) : [row]));
        case 'color': {
          const current = all.find((b) => b.id === target)?.color;
          const nextColor =
            cmd.color ?? COLOR_CYCLE[(COLOR_CYCLE.indexOf(current ?? '') + 1) % COLOR_CYCLE.length];
          return prev.map((row) => row.map((b) => (b.id === target ? { ...b, color: nextColor } : b)));
        }
      }
    };
    rowsRef.current = apply(rowsRef.current);
    setRows(rowsRef.current);

    const verb =
      cmd.type === 'remove'
        ? 'kaldırdım'
        : cmd.type === 'side'
          ? 'yanındaki bölümle yan yana koydum'
          : cmd.type === 'stack'
            ? 'alt alta ayırdım'
            : cmd.type === 'color'
              ? 'rengini değiştirdim'
              : cmd.to === 'top'
                ? 'en başa aldım'
                : cmd.to === 'bottom'
                  ? 'en sona aldım'
                  : cmd.to === 'up'
                    ? 'bir yukarı aldım'
                    : 'bir aşağı aldım';
    setReply(`${name}: ${verb}.`);
    if (cmd.type !== 'remove') setSelectedId(target);
    return { outcome: 'Düzenleme', ok: true };
  };

  const submit = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { outcome, ok } = await run(t);
      setHistory((prev) => [...prev, { request: t, outcome, ok }]);
      setRequest('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bilinmeyen hata.');
    } finally {
      setBusy(false);
    }
  };

  const playExample = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setRows([]);
    rowsRef.current = [];
    setHistory([]);
    setSelectedId(null);
    try {
      setRequest(EXAMPLE_HERO.intent);
      await sleep(reducedMotion ? 0 : 800);
      const hero: Block = { id: `s_${Date.now()}`, kind: 'section', decision: EXAMPLE_HERO };
      await carry(labelOf(hero));
      place(hero, false);
      setReply('Hero Bölümü ekledim.');
      setHistory([{ request: EXAMPLE_HERO.intent, outcome: 'Hero Bölümü', ok: true }]);
      for (const text of EXAMPLE_COMMANDS) {
        setRequest(text);
        await sleep(reducedMotion ? 0 : 1100);
        const { outcome, ok } = await run(text);
        setHistory((prev) => [...prev, { request: text, outcome, ok }]);
        await sleep(reducedMotion ? 0 : 500);
      }
      setRequest('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bilinmeyen hata.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-canvas-builder="true"
      className="relative grid grid-cols-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,1fr)] gap-5 items-start"
    >
      {/* Taşıma animasyonu: sağ panelden tuvale */}
      <AnimatePresence>
        {carrying ? (
          <motion.div
            key={carrying + history.length}
            aria-hidden="true"
            className="pointer-events-none absolute right-[18%] top-24 z-40"
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.6 }}
            animate={{ x: [0, -260, -520], y: [0, -90, 60], opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.2 } }}
            transition={{ duration: 1.2, ease: 'easeInOut', opacity: { duration: 0.15 } }}
          >
            <ClaudeBuddy walking carrying={carrying} facing={-1} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Beyaz tuval */}
      <section aria-label="Tuval" className="drafting-sheet min-h-[560px] p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-lg font-bold">Tuval</h2>
          <span className="text-xs text-[#6f655c]">
            {blockCount} bölüm{blockCount > 0 ? ' · düzenlemek için bir bölüme tıkla' : ''}
          </span>
        </div>

        {blockCount === 0 ? (
          <div className="flex min-h-[460px] items-center justify-center rounded-2xl border-2 border-dashed border-[#efe4d6] text-center">
            <p className="m-0 max-w-xs text-sm text-[#6f655c]">
              Bembeyaz bir sayfa. Sağdan ne istediğini yaz, Claude katalogdan uygun bileşeni seçip
              buraya taşısın.
            </p>
          </div>
        ) : (
          <LayoutGroup>
            <div className="space-y-4">
              {rows.map((row) => (
                <motion.div
                  key={row.map((b) => b.id).join('+')}
                  layout={!reducedMotion}
                  className={`grid gap-4 ${row.length === 2 ? 'md:grid-cols-2' : row.length >= 3 ? 'md:grid-cols-3' : 'grid-cols-1'}`}
                >
                  {row.map((block) => (
                    <motion.div
                      key={block.id}
                      layoutId={reducedMotion ? undefined : block.id}
                      layout={!reducedMotion}
                      initial={reducedMotion ? false : { opacity: 0, y: -24, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1, backgroundColor: block.color ?? 'rgba(255,255,255,0)' }}
                      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                      onClick={() => setSelectedId(block.id)}
                      data-canvas-block={block.kind}
                      className={`relative min-w-0 cursor-pointer rounded-3xl ${block.color ? 'p-5' : 'p-2'} ${
                        selectedId === block.id ? 'ring-2 ring-[#d97757] ring-offset-2' : ''
                      }`}
                    >
                      {block.kind === 'weather' ? (
                        <WeatherCard city={block.city} variant={block.variant} />
                      ) : block.decision.d === 'SELECT' ? (
                        <SectionRenderer decision={block.decision} />
                      ) : (
                        <NoFitPlate decision={block.decision} />
                      )}
                    </motion.div>
                  ))}
                </motion.div>
              ))}
            </div>
          </LayoutGroup>
        )}
      </section>

      {/* İstek paneli */}
      <section className="drafting-sheet p-5 space-y-4 xl:sticky xl:top-20">
        <div className="flex items-start gap-3">
          <ClaudeBuddy size={40} walking={busy} />
          <div className="min-w-0 space-y-1">
            <h2 className="m-0 text-lg font-bold">Ne yapalım?</h2>
            <AnimatePresence mode="wait" initial={false}>
              {reply ? (
                <motion.p
                  key={reply}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  role="status"
                  className="m-0 rounded-2xl rounded-tl-sm bg-[#fff8ef] px-3 py-1.5 text-sm text-[#1f1a17]"
                >
                  {reply}
                </motion.p>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(request);
          }}
          className="space-y-2"
        >
          <label htmlFor="canvas-request" className="sr-only">
            İstek
          </label>
          <textarea
            id="canvas-request"
            rows={3}
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit(request);
              }
            }}
            placeholder={'örn. kafe için karşılama bölümü\nörn. hava durumu ekle · daha uygun yap · en başa al · yan yana koy'}
            className="w-full resize-y rounded-2xl border border-[#e5d7c4] bg-[#fff8ef] px-4 py-3 text-[15px] leading-relaxed placeholder:text-[#a89c90] focus:border-[#d97757]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" variant="primary" disabled={busy || !request.trim()}>
              {busy ? 'Claude çalışıyor…' : 'Gönder'}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void playExample()}>
              Örneği göster
            </Button>
            <Button type="button" variant="subtle" onClick={onExit}>
              ← Siteye dön
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap gap-1.5" aria-label="Hazır komutlar">
          {['hava durumu ekle', 'daha uygun yap', 'en başa al', 'yan yana koy', 'renk değiştir', 'sil'].map((c) => (
            <button
              key={c}
              type="button"
              disabled={busy}
              onClick={() => void submit(c)}
              className="rounded-full border border-[#efe4d6] bg-white px-3 py-1 text-xs font-semibold text-[#6f655c] hover:border-[#d97757] hover:text-[#1f1a17] disabled:opacity-50"
            >
              {c}
            </button>
          ))}
        </div>

        {error ? (
          <p role="alert" className="m-0 rounded-2xl bg-[#fff1f2] px-3.5 py-2.5 text-sm text-[#be123c]">
            {error}
          </p>
        ) : null}

        {history.length > 0 ? (
          <ol className="m-0 list-none space-y-1.5 p-0">
            {history.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    h.ok ? 'bg-[#ecfdf5] text-[#065f46]' : 'bg-[#fff1f2] text-[#be123c]'
                  }`}
                >
                  {h.outcome}
                </span>
                <span className="text-[#6f655c]">{h.request}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    </div>
  );
}

// --- Hava durumu kartı: gerçek veri Open-Meteo'dan (anahtarsız); alınamazsa değer uydurulmaz
const WEATHER_TEXT: [number, string, string][] = [
  [0, 'Açık', '☀️'],
  [3, 'Parçalı bulutlu', '⛅'],
  [48, 'Sisli', '🌫️'],
  [57, 'Çisenti', '🌦️'],
  [67, 'Yağmurlu', '🌧️'],
  [77, 'Karlı', '❄️'],
  [82, 'Sağanak', '🌧️'],
  [99, 'Gök gürültülü', '⛈️'],
];

function describeWeather(code: number): [string, string] {
  const hit = WEATHER_TEXT.find(([max]) => code <= max) ?? WEATHER_TEXT.at(-1)!;
  return [hit[1], hit[2]];
}

type WeatherData = {
  name: string;
  temp: number;
  wind: number;
  code: number;
  days: { date: string; max: number; min: number; code: number }[];
};

function WeatherCard({ city, variant }: { city: string; variant: number }) {
  const [state, setState] = React.useState<
    { status: 'loading' } | { status: 'error'; message: string } | ({ status: 'ok' } & WeatherData)
  >({ status: 'loading' });

  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const geo = (await (
          await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=tr`)
        ).json()) as { results?: { name: string; latitude: number; longitude: number }[] };
        const place = geo.results?.[0];
        if (!place) throw new Error(`"${city}" bulunamadı.`);
        const fc = (await (
          await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=3&timezone=auto`,
          )
        ).json()) as {
          current?: { temperature_2m: number; weather_code: number; wind_speed_10m: number };
          daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[] };
        };
        if (!fc.current) throw new Error('Hava durumu alınamadı.');
        const d = fc.daily;
        if (alive)
          setState({
            status: 'ok',
            name: place.name,
            temp: fc.current.temperature_2m,
            wind: fc.current.wind_speed_10m,
            code: fc.current.weather_code,
            days: d
              ? d.time.map((date, i) => ({ date, max: d.temperature_2m_max[i]!, min: d.temperature_2m_min[i]!, code: d.weather_code[i]! }))
              : [],
          });
      } catch (e) {
        if (alive) setState({ status: 'error', message: e instanceof Error ? e.message : 'Hava durumu alınamadı.' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [city]);

  if (state.status !== 'ok') {
    return (
      <div className="rounded-2xl border border-[#efe4d6] bg-white/80 p-5" data-weather-card="true">
        <p className={`m-0 text-sm ${state.status === 'error' ? 'text-[#be123c]' : 'text-[#6f655c]'}`}>
          {state.status === 'error' ? `${state.message} Değer uydurulmadı.` : `${city} için güncel veri alınıyor…`}
        </p>
      </div>
    );
  }

  const [desc, icon] = describeWeather(state.code);
  const source = <div className="text-[11px] text-[#a89c90]">Kaynak: Open-Meteo, anlık veri</div>;

  // 1: Kompakt Hava Şeridi — sayfa içinde az yer kaplayan tek satır
  if (variant === 1) {
    return (
      <div data-weather-card="strip" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-full border border-[#efe4d6] bg-white/80 px-5 py-2.5">
        <span className="text-2xl" aria-hidden="true">{icon}</span>
        <span className="font-bold">{state.name}</span>
        <span className="text-xl font-extrabold tabular-nums">{Math.round(state.temp)}°C</span>
        <span className="text-sm text-[#6f655c]">{desc} · Rüzgar {Math.round(state.wind)} km/s</span>
        <span className="ml-auto">{source}</span>
      </div>
    );
  }

  // 2: 3 Günlük Tahmin — bugün + önümüzdeki günler
  if (variant === 2) {
    return (
      <div data-weather-card="forecast" className="rounded-2xl border border-[#efe4d6] bg-white/80 p-5 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-lg font-bold">{state.name} · 3 günlük tahmin</div>
          <div className="text-sm text-[#6f655c]">Şu an {Math.round(state.temp)}°C, {desc.toLocaleLowerCase('tr')}</div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {state.days.map((day) => {
            const [dDesc, dIcon] = describeWeather(day.code);
            return (
              <div key={day.date} className="rounded-xl bg-[#fff8ef] p-3 text-center">
                <div className="text-xs font-semibold text-[#6f655c]">
                  {new Date(day.date).toLocaleDateString('tr-TR', { weekday: 'long' })}
                </div>
                <div className="text-3xl" aria-hidden="true">{dIcon}</div>
                <div className="font-bold tabular-nums">{Math.round(day.max)}° / {Math.round(day.min)}°</div>
                <div className="text-[11px] text-[#6f655c]">{dDesc}</div>
              </div>
            );
          })}
        </div>
        {source}
      </div>
    );
  }

  // 0: Hava Durumu Kartı
  return (
    <div className="rounded-2xl border border-[#efe4d6] bg-white/80 p-5" data-weather-card="card">
      <div className="text-xs font-bold uppercase tracking-wide text-[#6f655c]">Hava durumu</div>
      <div className="mt-2 flex items-center gap-4">
        <span className="text-5xl" aria-hidden="true">{icon}</span>
        <div>
          <div className="text-lg font-bold">{state.name}</div>
          <div className="text-3xl font-extrabold tabular-nums">{Math.round(state.temp)}°C</div>
          <div className="text-sm text-[#6f655c]">{desc} · Rüzgar {Math.round(state.wind)} km/s</div>
          <div className="mt-1">{source}</div>
        </div>
      </div>
    </div>
  );
}
