import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import {
  createRateLimiter,
  detectSafeImageType,
  detectSafeReceiptType,
  hashPassword,
  isBlockedPrivatePath,
  isValidEmail,
  resolveConfinedPath,
  verifyPasswordHash,
} from './security';

test('isBlockedPrivatePath blocks private storage, DB files, server source, and dotfiles', () => {
  assert.equal(isBlockedPrivatePath('/data/matepage.db'), true);
  assert.equal(isBlockedPrivatePath('/data/matepage.db-wal'), true);
  assert.equal(isBlockedPrivatePath('/storage/private_books/book.pdf'), true);
  assert.equal(isBlockedPrivatePath('/storage/private_receipts/r.png'), true);
  assert.equal(isBlockedPrivatePath('/storage/private_books/%2e%2e/data/matepage.db'), true);
  assert.equal(isBlockedPrivatePath('/server.ts'), true);
  assert.equal(isBlockedPrivatePath('/server/db.ts'), true);
  assert.equal(isBlockedPrivatePath('/package.json'), true);
  assert.equal(isBlockedPrivatePath('/.env'), true);
  assert.equal(isBlockedPrivatePath('/.env.example'), true);
  assert.equal(isBlockedPrivatePath('/.git/config'), true);
  assert.equal(isBlockedPrivatePath('/walkthrough.md'), true);
  assert.equal(isBlockedPrivatePath('/foo\\..\\bar.sqlite'), true);

  // Public SPA & API paths remain allowed
  assert.equal(isBlockedPrivatePath('/'), false);
  assert.equal(isBlockedPrivatePath('/admin'), false);
  assert.equal(isBlockedPrivatePath('/api/storefront'), false);
  assert.equal(isBlockedPrivatePath('/api/downloads/abc123'), false);
  assert.equal(isBlockedPrivatePath('/src/App.tsx'), false);
});

test('resolveConfinedPath confines filenames strictly inside baseDir', () => {
  const base = path.resolve('/tmp/matepage-test-base');
  assert.equal(resolveConfinedPath(base, 'book-1.pdf'), path.join(base, 'book-1.pdf'));
  assert.equal(resolveConfinedPath(base, '../secret.db'), null);
  assert.equal(resolveConfinedPath(base, 'sub/file.pdf'), null);
  assert.equal(resolveConfinedPath(base, 'sub\\file.pdf'), null);
  assert.equal(resolveConfinedPath(base, 'bad\0file.pdf'), null);
  assert.equal(resolveConfinedPath(base, ''), null);
});

test('detectSafeImageType validates JPEG/PNG/WebP magic bytes and rejects polyglots', () => {
  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const validWebp = Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP'),
    Buffer.from('VP8 '),
  ]);
  const truncatedPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);
  const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
  const jpgHtmlPolyglot = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from('<html><script>alert(1)</script></html>'),
  ]);

  assert.deepEqual(detectSafeImageType(validPng), { ext: '.png', mime: 'image/png' });
  assert.deepEqual(detectSafeImageType(validJpg), { ext: '.jpg', mime: 'image/jpeg' });
  assert.deepEqual(detectSafeImageType(validWebp), { ext: '.webp', mime: 'image/webp' });
  assert.equal(detectSafeImageType(truncatedPng), null);
  assert.equal(detectSafeImageType(svgPayload), null);
  assert.equal(detectSafeImageType(jpgHtmlPolyglot), null);
});

test('detectSafeReceiptType allows clean PDFs and blocks active JS/Launch PDFs', () => {
  const cleanPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
  const jsPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj');
  const launchPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /AA << /O << /S /Launch >> >> >>\nendobj');

  assert.deepEqual(detectSafeReceiptType(cleanPdf), { ext: '.pdf', mime: 'application/pdf' });
  assert.equal(detectSafeReceiptType(jsPdf), null);
  assert.equal(detectSafeReceiptType(launchPdf), null);
  assert.equal(detectSafeReceiptType(Buffer.from('<!doctype html><script>alert(1)</script>')), null);
});

test('hashPassword and verifyPasswordHash verify scrypt hashes correctly', () => {
  const hash = hashPassword('StrongPass!2026');
  assert.equal(verifyPasswordHash('StrongPass!2026', hash), true);
  assert.equal(verifyPasswordHash('WrongPass!2026', hash), false);
  assert.equal(verifyPasswordHash('StrongPass!2026', 'invalidformat'), false);
});

test('createRateLimiter enforces sliding window limits', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 3 });
  assert.equal(limiter('ip1').allowed, true);
  assert.equal(limiter('ip1').allowed, true);
  assert.equal(limiter('ip1').allowed, true);
  const blocked = limiter('ip1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(limiter('ip2').allowed, true);
});

test('isValidEmail validates basic email structure', () => {
  assert.equal(isValidEmail('buyer@matepage.com'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidEmail('a@b'), false);
});
