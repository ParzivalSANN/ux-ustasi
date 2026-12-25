/**
 * "Sonra" görünümü: sitenin gerçek HTML'ine yerleştirilen bileşeni ekler.
 * Bileşen declarative Shadow DOM içinde durur; site stilleri ile UX Ustası stilleri karışmaz.
 * Bir uyum betiği bileşeni sitenin ölçeğine, içerik genişliğine, yazı tipine ve vurgu rengine uydurur.
 */

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// Bileşenin uygulama temasını (krem/turuncu, yuvarlak kartlar) sitenin temasıyla değiştirir.
// Değerler iframe içindeki uyum betiğinin host'a yazdığı CSS değişkenlerinden gelir.
const ADAPT_CSS = `
:host{display:block}
.ux-root{zoom:var(--ux-scale,1);font-family:var(--ux-font,system-ui,sans-serif);color:var(--ux-text,#1f1a17)}
.ux-root *{font-family:inherit!important}
.ux-root h1,.ux-root h2,.ux-root h3,.ux-root h4,.ux-root h5{font-family:var(--ux-head-font,inherit)!important;color:var(--ux-head,inherit)!important}
.ux-root [data-section-chrome]{display:none!important}
.ux-root .drafting-sheet{border:0!important;box-shadow:none!important;background:transparent!important;border-radius:0!important}
.ux-root [class*="bg-[#fff8ef]"],.ux-root [class*="bg-[#f7efe4]"],.ux-root [class*="bg-[#ffffff]"]{background:var(--ux-surface,#f5f5f5)!important}
.ux-root [class*="border-[#efe4d6]"],.ux-root [class*="border-[#e5d7c4]"]{border-color:rgba(0,0,0,.12)!important}
.ux-root [class*="text-[#b5532f]"],.ux-root [class*="text-[#d97757]"]{color:var(--ux-accent)!important}
.ux-root [class*="bg-[#b5532f]"],.ux-root [class*="bg-[#d97757]"]{background:var(--ux-accent)!important;border-color:var(--ux-accent)!important;color:#fff!important}
.ux-root [class*="rounded"]{border-radius:var(--ux-radius,4px)!important}
:host(:not([data-highlight])) [data-provenance]{display:none!important}
`;

// iframe içinde çalışır (srcdoc, sandbox="allow-scripts"): yalnızca sitenin kendi belgesini okur.
// Genişlik/hiza: bileşenden sonra gelen ilk tam ekran olmayan kapsayıcı = sitenin içerik sütunu;
// bazı temalar sarmalayıcıyı flex ile ortalayıp çocukları daralttığı için genişlik ve sol hiza açıkça verilir.
// ponytail: içerik sütunu ve vurgu rengi sezgisel bulunur; tuhaf temalarda varsayılanlara düşer
const ADAPT_SCRIPT = `<script>(function(){
function sat(c){var m=c&&c.match(/\\d+(\\.\\d+)?/g);if(!m||(m[3]!==undefined&&+m[3]<0.5))return null;var r=m[0]/255,g=m[1]/255,b=m[2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx<0.2||mn>0.92)return null;return mx===0?0:(mx-mn)/mx;}
function accent(){var els=document.querySelectorAll('header *,nav *,a,button,[class*="btn"],[class*="button"]');for(var i=0;i<els.length&&i<600;i++){var cs=getComputedStyle(els[i]);var s=sat(cs.backgroundColor);if(s!==null&&s>0.35)return cs.backgroundColor;s=sat(cs.borderTopColor);if(s!==null&&s>0.45&&parseFloat(cs.borderTopWidth)>=2)return cs.borderTopColor;}
var a=document.querySelector('a');return a?getComputedStyle(a).color:'#b5532f';}
function apply(){var host=document.querySelector('[data-ux-ustasi-inserted]');if(!host)return;
var root=parseFloat(getComputedStyle(document.documentElement).fontSize)||16;
host.style.setProperty('--ux-scale',String(16/root));
var cw=document.documentElement.clientWidth,t=null,sib=host.nextElementSibling;while(sib&&!t){var el=sib;for(var d=0;el&&d<8;d++){var r=el.getBoundingClientRect();if(r.width>480&&r.width<cw-40&&r.height>40){t=r;break;}el=el.firstElementChild;}sib=sib.nextElementSibling;}
if(t){var pr=host.parentElement.getBoundingClientRect();host.style.width=t.width+'px';host.style.maxWidth='none';host.style.padding='0';host.style.alignSelf='flex-start';host.style.marginLeft=(t.left-pr.left)+'px';host.style.marginRight='0';}
var body=getComputedStyle(document.body),h=document.querySelector('h1,h2,h3,.entry-title,.site-title');
host.style.setProperty('--ux-font',body.fontFamily);host.style.setProperty('--ux-text',body.color);
if(h){var hs=getComputedStyle(h);host.style.setProperty('--ux-head-font',hs.fontFamily);}
host.style.setProperty('--ux-accent',accent());
var img=Array.prototype.find.call(document.images,function(i){return i.getBoundingClientRect().width>200;});
host.style.setProperty('--ux-radius',img?getComputedStyle(img).borderRadius||'4px':'4px');}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();
addEventListener('load',apply);addEventListener('resize',apply);})();</script>`;

export function buildInjectedBlock(params: {
  markup: string;
  stylesheets: readonly string[];
  highlight: boolean;
}): string {
  const links = params.stylesheets
    .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}">`)
    .join('');
  const flag = params.highlight
    ? '<div style="display:inline-block;margin:0 0 10px;padding:4px 12px;border-radius:999px;background:#047857;color:#fff;font:600 12px system-ui">✦ UX Ustası ile eklenen bölüm</div>'
    : '';
  const frame = params.highlight
    ? 'outline:3px solid #047857;outline-offset:8px;'
    : '';
  return (
    `<div data-ux-ustasi-inserted="true"${params.highlight ? ' data-highlight="true"' : ''} style="margin:28px auto;max-width:1100px;padding:0 16px;">` +
    '<template shadowrootmode="open">' +
    links +
    `<style>${ADAPT_CSS}</style>` +
    flag +
    `<div class="ux-root" style="${frame}">${params.markup}</div>` +
    '</template></div>'
  );
}

/** Bloğu sitenin üst menüsünün (ilk </header>) altına, yoksa <main>/<body> başına ekler; uyum betiğini sona koyar. */
export function buildModifiedSiteDoc(html: string, baseUrl: string, block: string): string {
  const base = `<base href="${escapeAttr(baseUrl)}">`;
  let doc = /<head\b[^>]*>/i.test(html)
    ? html.replace(/<head\b[^>]*>/i, (m) => m + base)
    : base + html;

  let placed = false;
  for (const pattern of [/<\/header>/i, /<main\b[^>]*>/i, /<body\b[^>]*>/i]) {
    if (pattern.test(doc)) {
      doc = doc.replace(pattern, (m) => m + block);
      placed = true;
      break;
    }
  }
  if (!placed) doc = block + doc;

  return /<\/body>/i.test(doc)
    ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${ADAPT_SCRIPT}</body>`)
    : doc + ADAPT_SCRIPT;
}
