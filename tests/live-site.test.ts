import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildInjectedBlock, buildModifiedSiteDoc } from '@/lib/live-site';

describe('Canlı değişmiş site', () => {
  const block = buildInjectedBlock({ markup: '<section>YENİ</section>', stylesheets: ['http://localhost:3117/a.css'], highlight: true });

  it('inserts the block right after the site header and adds a base url', () => {
    const doc = buildModifiedSiteDoc(
      '<html><head><title>x</title></head><body><header>MENU</header><main>ICERIK</main></body></html>',
      'https://samsun.city/',
      block,
    );
    assert.ok(doc.includes('<head><base href="https://samsun.city/">'));
    assert.ok(doc.indexOf('YENİ') > doc.indexOf('MENU'));
    assert.ok(doc.indexOf('YENİ') < doc.indexOf('ICERIK'));
    assert.ok(doc.includes('shadowrootmode="open"'));
  });

  it('falls back to the start of body when there is no header or main', () => {
    const doc = buildModifiedSiteDoc('<html><head></head><body><p>A</p></body></html>', 'https://x.com/', block);
    assert.ok(doc.indexOf('YENİ') < doc.indexOf('<p>A</p>'));
  });
});
