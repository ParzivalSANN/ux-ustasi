/**
 * Bahçe yerleşimi ve adresleme (saf fonksiyonlar). İstemci (hayalet önizleme) ve servis aynı doğrulamayı kullanır.
 */
import { BLOCK, GRID_COLS, GRID_ROWS } from '@/lib/patili/config';

export interface Rect {
  x: number; // sol üst arsa sütunu
  y: number; // sol üst arsa satırı
  w: number;
  h: number;
}

export type PlacementProblem = 'OUT_OF_BOUNDS' | 'CROSSES_ROAD' | 'OCCUPIED' | 'LOCKED';
export type PlacementCheck = { ok: true } | { ok: false; problem: PlacementProblem; ownerId?: string };

export const plotId = (x: number, y: number) => y * GRID_COLS + x;

/** Dikdörtgendeki arsa id'leri, satır satır (sol üstten). */
export function rectPlotIds(r: Rect): number[] {
  const ids: number[] = [];
  for (let dy = 0; dy < r.h; dy += 1) for (let dx = 0; dx < r.w; dx += 1) ids.push(plotId(r.x + dx, r.y + dy));
  return ids;
}

/** Yerleşim kuralı: harita içinde, tek bir mahallede (yolu geçmeden), tüm arsalar boş. */
export function validatePlacement(owners: readonly { ownerId: string | null; locked?: boolean }[], r: Rect): PlacementCheck {
  if (r.x < 0 || r.y < 0 || r.x + r.w > GRID_COLS || r.y + r.h > GRID_ROWS) return { ok: false, problem: 'OUT_OF_BOUNDS' };
  const sameBlock = (a: number, b: number) => Math.floor(a / BLOCK) === Math.floor(b / BLOCK);
  if (!sameBlock(r.x, r.x + r.w - 1) || !sameBlock(r.y, r.y + r.h - 1)) return { ok: false, problem: 'CROSSES_ROAD' };
  for (const id of rectPlotIds(r)) {
    const ownerId = owners[id]?.ownerId ?? null;
    if (ownerId !== null) return { ok: false, problem: 'OCCUPIED', ownerId };
    if (owners[id]?.locked) return { ok: false, problem: 'LOCKED' };
  }
  return { ok: true };
}

/** İmleç altındaki arsayı paketin ortasına alan sol üst köşe (hayalet önizleme için). */
export function anchorAround(px: number, py: number, w: number, h: number): { x: number; y: number } {
  return { x: px - Math.floor((w - 1) / 2), y: py - Math.floor((h - 1) / 2) };
}

/** Rastgele uygun bir köşe; yoksa null. */
export function findFreeAnchor(owners: readonly { ownerId: string | null; locked?: boolean }[], w: number, h: number, rand: () => number = Math.random): { x: number; y: number } | null {
  for (let i = 0; i < 400; i += 1) {
    const x = Math.floor(rand() * (GRID_COLS - w + 1));
    const y = Math.floor(rand() * (GRID_ROWS - h + 1));
    if (validatePlacement(owners, { x, y, w, h }).ok) return { x, y };
  }
  for (let y = 0; y + h <= GRID_ROWS; y += 1) {
    for (let x = 0; x + w <= GRID_COLS; x += 1) if (validatePlacement(owners, { x, y, w, h }).ok) return { x, y };
  }
  return null;
}

// ------------------------------------------------------------------ Parçalı yükleme

/** Harita verisi CHUNK x CHUNK arsalık parçalarla yüklenir (görünür bölge + kenar payı). */
export const CHUNK = 20;
export const chunkCount = () => ({ cols: Math.ceil(GRID_COLS / CHUNK), rows: Math.ceil(GRID_ROWS / CHUNK) });
export const chunkRect = (cx: number, cy: number): Rect => ({
  x: cx * CHUNK,
  y: cy * CHUNK,
  w: Math.min(CHUNK, GRID_COLS - cx * CHUNK),
  h: Math.min(CHUNK, GRID_ROWS - cy * CHUNK),
});
export const rectsOverlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Bir arsa dikdörtgeniyle kesişen parça anahtarları ("cx,cy"). */
export function chunksFor(r: Rect): string[] {
  const { cols, rows } = chunkCount();
  const keys: string[] = [];
  const x0 = Math.max(0, Math.floor(r.x / CHUNK));
  const y0 = Math.max(0, Math.floor(r.y / CHUNK));
  const x1 = Math.min(cols - 1, Math.floor((r.x + r.w - 1) / CHUNK));
  const y1 = Math.min(rows - 1, Math.floor((r.y + r.h - 1) / CHUNK));
  for (let cy = y0; cy <= y1; cy += 1) for (let cx = x0; cx <= x1; cx += 1) keys.push(`${cx},${cy}`);
  return keys;
}

// ------------------------------------------------------------------ Adres

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Mahalle harfi = mahalle satırı (A..), sayısı = mahalle sütunu (1..); sıra ve arsa mahalle içinde 1..10. */
export function addressParts(r: Rect) {
  return {
    letter: LETTERS[Math.floor(r.y / BLOCK)]!,
    number: Math.floor(r.x / BLOCK) + 1,
    row1: (r.y % BLOCK) + 1,
    row2: (r.y % BLOCK) + r.h,
    col1: (r.x % BLOCK) + 1,
    col2: (r.x % BLOCK) + r.w,
  };
}

const range = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);

/** "Mahalle C-4 · Sıra 7 · Arsa 3–4" */
export function formatAddress(r: Rect): string {
  const p = addressParts(r);
  return `Mahalle ${p.letter}-${p.number} · Sıra ${range(p.row1, p.row2)} · Arsa ${range(p.col1, p.col2)}`;
}

/** Paylaşım kodu (URL hash): "C4-7-3" = mahalle C-4, sıra 7, arsa 3 (bahçenin sol üst arsası). */
export function addressCode(r: Rect): string {
  const p = addressParts(r);
  return `${p.letter}${p.number}-${p.row1}-${p.col1}`;
}

/** "#C4-7-3" -> arsa koordinatı; geçersizse null. */
export function parseAddressCode(code: string): { x: number; y: number } | null {
  const m = /^#?([A-Za-z])(\d{1,2})-(\d{1,2})-(\d{1,2})$/.exec(code.trim());
  if (!m) return null;
  const blockRow = LETTERS.indexOf(m[1]!.toUpperCase());
  const blockCol = Number(m[2]) - 1;
  const row = Number(m[3]) - 1;
  const col = Number(m[4]) - 1;
  if (blockRow < 0 || blockCol < 0 || row < 0 || col < 0 || row >= BLOCK || col >= BLOCK) return null;
  const x = blockCol * BLOCK + col;
  const y = blockRow * BLOCK + row;
  if (x >= GRID_COLS || y >= GRID_ROWS) return null;
  return { x, y };
}
