import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeInput, sanitizeValue } from '../src/core/middlewares/sanitizeInput.js';

describe('sanitizeInput middleware', () => {
  it('strips script tags, inline event handlers, and javascript: URIs', () => {
    const dirty = {
      bio: 'Hello <script>alert(1)</script>world',
      link: 'javascript:alert(2)',
      tag: '<img src=x onerror="steal()">',
      nested: [{ note: 'ok <SCRIPT>bad()</SCRIPT>' }]
    };

    const clean = sanitizeValue(dirty);
    assert.equal(clean.bio, 'Hello world');
    assert.equal(clean.link, 'alert(2)');
    assert.equal(clean.tag, '<img src=x >');
    assert.equal(clean.nested[0].note, 'ok');
  });

  it('drops prototype-pollution keys from objects', () => {
    const payload = JSON.parse('{"name":"ok","__proto__":{"polluted":true},"constructor":"bad"}');
    const clean = sanitizeValue(payload);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, 'constructor'), false);
    assert.equal(({}).polluted, undefined);
    assert.equal(clean.name, 'ok');
  });

  it('leaves raw Buffer webhook bodies untouched', () => {
    const raw = Buffer.from('{"type":"ping"}');
    const req = { body: raw, query: { q: '<script>x</script>ok' }, params: {} };
    let nextCalled = false;

    sanitizeInput(req, {}, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.equal(req.body, raw);
    assert.equal(req.query.q, 'ok');
  });
});
