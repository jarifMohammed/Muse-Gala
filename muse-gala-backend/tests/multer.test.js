import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeFilename,
  isAllowedMimeType,
  MAX_FILE_SIZE_BYTES
} from '../src/core/middlewares/multer.js';

describe('multer upload hardening', () => {
  it('strips directory traversal and special characters from original filenames', () => {
    const name = buildSafeFilename('file/../evil', '../../etc/cron.d/shell.png');
    assert.equal(name.includes('..'), false);
    assert.equal(name.includes('/'), false);
    assert.match(name, /^fileevil-[0-9a-f-]{36}\.png$/);
  });

  it('drops unsafe or malformed extensions', () => {
    const name = buildSafeFilename('doc', 'payload.php;rm-rf');
    assert.match(name, /^doc-[0-9a-f-]{36}$/);
  });

  it('allows only expected image, PDF, and video MIME types and caps file size', () => {
    assert.equal(isAllowedMimeType('image/webp'), true);
    assert.equal(isAllowedMimeType('application/pdf'), true);
    assert.equal(isAllowedMimeType('text/html'), false);
    assert.equal(isAllowedMimeType('application/x-sh'), false);
    assert.equal(MAX_FILE_SIZE_BYTES, 10 * 1024 * 1024);
  });
});
