/** Sahiplik belgesi: tarayıcıda 2D canvas'a çizilir ve PNG olarak indirilir (sunucuya bir şey gitmez). */
import { t } from '@/lib/patili/i18n';

export interface CertificateData {
  name: string;
  address: string;
  code: string;
  packageName: string;
  orgName: string;
  amount: number;
  date: Date;
  /** "2× Mama kabı (1 kg mama)" biçiminde satırlar */
  components: string[];
}

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Belgedeki etiket/değer satırları (çizimden ayrı: test edilebilir). */
export function certificateLines(d: CertificateData): { label: string; value: string }[] {
  const c = t.certificate;
  return [
    { label: c.address, value: d.address },
    { label: c.code, value: `#${d.code}` },
    { label: c.package, value: d.packageName },
    { label: c.org, value: d.orgName },
    { label: c.amount, value: t.common.currency(d.amount) },
    { label: c.date, value: dateFmt.format(d.date) },
    { label: c.components, value: d.components.length ? d.components.join(', ') : c.none },
  ];
}

/** Uzun metni genişliğe göre satırlara böler. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export async function renderCertificatePng(d: CertificateData, snapshot: CanvasImageSource | null, fonts: { display: string; body: string }): Promise<Blob> {
  const W = 1200;
  const H = 850;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');

  ctx.fillStyle = '#fffaf3';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#FF7A1A';
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = '#e6d9c6';
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, W - 88, H - 88);

  ctx.fillStyle = '#a14a0b';
  ctx.font = `600 26px ${fonts.display}`;
  ctx.fillText(`🐾 ${t.certificate.brand}`, 80, 110);
  ctx.fillStyle = '#2b2118';
  ctx.font = `700 58px ${fonts.display}`;
  ctx.fillText(t.certificate.title, 80, 180);
  ctx.font = `700 40px ${fonts.display}`;
  ctx.fillText(d.name, 80, 245);
  ctx.fillStyle = '#5b4a3a';
  ctx.font = `20px ${fonts.body}`;
  wrap(ctx, t.certificate.line(d.name), 620).forEach((l, i) => ctx.fillText(l, 80, 285 + i * 28));

  let y = 370;
  for (const { label, value } of certificateLines(d)) {
    ctx.fillStyle = '#5b4a3a';
    ctx.font = `700 16px ${fonts.body}`;
    ctx.fillText(label.toLocaleUpperCase('tr'), 80, y);
    ctx.fillStyle = '#2b2118';
    ctx.font = `600 22px ${fonts.body}`;
    const lines = wrap(ctx, value, 620).slice(0, 3);
    lines.forEach((l, i) => ctx.fillText(l, 80, y + 28 + i * 28));
    y += 36 + lines.length * 28;
  }

  // Sağda bahçenin 3D görüntüsü
  const box = { x: 740, y: 150, w: 380, h: 380 };
  ctx.fillStyle = '#dff0e0';
  ctx.fillRect(box.x, box.y, box.w, box.h);
  if (snapshot) {
    const sw = (snapshot as HTMLCanvasElement).width || box.w;
    const sh = (snapshot as HTMLCanvasElement).height || box.h;
    const scale = Math.max(box.w / sw, box.h / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.drawImage(snapshot, box.x + (box.w - dw) / 2, box.y + (box.h - dh) / 2, dw, dh);
    ctx.restore();
  }
  ctx.strokeStyle = '#e6d9c6';
  ctx.lineWidth = 2;
  ctx.strokeRect(box.x, box.y, box.w, box.h);

  ctx.fillStyle = '#a14a0b';
  ctx.font = `700 16px ${fonts.body}`;
  ctx.fillText(t.certificate.sample, 740, H - 80);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'));
}
