import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CANVAS_COLORS, parseCanvasCommand } from '@/lib/canvas-commands';

describe('Boş tuval komutları', () => {
  it('parses weather with city and default city', () => {
    assert.deepEqual(parseCanvasCommand('hava durumu ekle'), { type: 'weather', city: 'Samsun', toTop: false });
    assert.deepEqual(parseCanvasCommand("İstanbul'un hava durumunu en başa ekle"), {
      type: 'weather',
      city: 'İstanbul',
      toTop: true,
    });
  });

  it('parses layout, color and remove commands', () => {
    assert.deepEqual(parseCanvasCommand('en başa al'), { type: 'move', to: 'top' });
    assert.deepEqual(parseCanvasCommand('en alta taşı'), { type: 'move', to: 'bottom' });
    assert.deepEqual(parseCanvasCommand('yan yana koy'), { type: 'side' });
    assert.deepEqual(parseCanvasCommand('alt alta koy'), { type: 'stack' });
    assert.deepEqual(parseCanvasCommand('renk değiştir'), { type: 'color', color: undefined });
    assert.deepEqual(parseCanvasCommand('rengini maviye çevir'), { type: 'color', color: CANVAS_COLORS.mavi });
    assert.deepEqual(parseCanvasCommand('bunu sil'), { type: 'remove' });
    assert.deepEqual(parseCanvasCommand('hava durumunun componentini daha uygun yap'), { type: 'swap', aboutWeather: true });
    assert.deepEqual(parseCanvasCommand('başka bir bileşen dene'), { type: 'swap' });
    // Hava durumundan bahseden düzenleme cümlesi yeni kart eklemez, var olanı hedefler
    assert.deepEqual(parseCanvasCommand('hava durumunu en başa al'), { type: 'move', to: 'top', aboutWeather: true });
    assert.deepEqual(parseCanvasCommand('Samsun için hava durumu ekle'), { type: 'weather', city: 'Samsun', toTop: false });
  });

  it('sends anything else to the model as a new section', () => {
    assert.deepEqual(parseCanvasCommand('sık sorulan sorular bölümü'), {
      type: 'add',
      text: 'sık sorulan sorular bölümü',
    });
  });
});
