import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit } from '../src/lib/rate-limit';

test('rateLimit: sınırı aşınca 429, büyük gövdede 413', () => {
  const req = () => new Request('http://x', { headers: { 'x-forwarded-for': '9.9.9.9' } });
  assert.equal(rateLimit(req(), 2, 100), null);
  assert.equal(rateLimit(req(), 2, 100), null);
  assert.equal(rateLimit(req(), 2, 100)?.status, 429);
  const big = new Request('http://x', { headers: { 'content-length': '101' } });
  assert.equal(rateLimit(big, 2, 100)?.status, 413);
});
