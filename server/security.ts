import crypto from 'crypto';
import path from 'path';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MP-${y}${m}${d}-${rand}`;
}

/**
 * Resolves a filename strictly inside baseDir, preventing directory traversal.
 */
export function resolveConfinedPath(baseDir: string, filename: string): string | null {
  const safeBase = path.resolve(baseDir);
  if (!filename || filename.includes('\0') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(safeBase, filename);
  if (!resolved.startsWith(safeBase + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Blocks direct HTTP access (especially via Vite dev middleware) to private storage,
 * SQLite database files, server source code, env files, and repository metadata.
 */
export function isBlockedPrivatePath(rawPath: string): boolean {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return true;
  }
  const normalized = decoded.replace(/\\+/g, '/').toLowerCase();
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  // Allow API routes (which enforce their own auth/validation)
  if (segments[0] === 'api') return false;

  // Block path traversal segments
  if (segments.some((s) => s === '..' || s.includes('\0'))) return true;

  const blockedTopLevel = new Set([
    'data',
    'storage',
    'server',
    'server.ts',
    'server.js',
    'package.json',
    'package-lock.json',
    'bun.lock',
    'bun.lockb',
    'tsconfig.json',
    'vite.config.ts',
    'metadata.json',
    'walkthrough.md',
  ]);
  if (blockedTopLevel.has(segments[0])) return true;

  if (segments.some((s) => s.startsWith('.env') || s.startsWith('.git'))) return true;

  if (
    normalized.endsWith('.db') ||
    normalized.endsWith('.db-wal') ||
    normalized.endsWith('.db-shm') ||
    normalized.endsWith('.sqlite') ||
    normalized.endsWith('.sqlite3')
  ) {
    return true;
  }

  return false;
}

/**
 * Validates image magic bytes strictly for JPEG, PNG (8-byte header), and WebP.
 * Also rejects HTML/SVG polyglot markers in leading bytes.
 */
export function detectSafeImageType(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;

  const headLower = buffer.subarray(0, Math.min(buffer.length, 512)).toString('latin1').toLowerCase();
  if (
    headLower.includes('<script') ||
    headLower.includes('<svg') ||
    headLower.includes('<!doctype html') ||
    headLower.includes('<html')
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // PNG: full 8-byte signature 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }

  return null;
}

/**
 * Validates customer-uploaded bank transfer receipts (JPEG, PNG, WebP, or safe PDF).
 * Rejects executable/script/HTML/SVG payloads and PDFs containing active JS/Launch actions.
 */
export function detectSafeReceiptType(buffer: Buffer): { ext: string; mime: string } | null {
  const image = detectSafeImageType(buffer);
  if (image) return image;

  if (buffer.length >= 12 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    const sample = buffer.subarray(0, Math.min(buffer.length, 256 * 1024)).toString('latin1');
    if (/\/(?:JavaScript|JS|Launch|OpenAction|AA|SubmitForm)\b/i.test(sample)) {
      return null;
    }
    return { ext: '.pdf', mime: 'application/pdf' };
  }

  return null;
}

/**
 * In-memory sliding-window rate limiter for auth and public lookup/upload routes.
 */
export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const hits = new Map<string, number[]>();

  return (key: string): { allowed: boolean; retryAfterSeconds: number } => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      hits.set(key, recent);
      return { allowed: false, retryAfterSeconds };
    }

    recent.push(now);
    hits.set(key, recent);

    // Occasional sweep to prevent unbounded map growth
    if (hits.size > 2000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }

    return { allowed: true, retryAfterSeconds: 0 };
  };
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function sanitizeSlug(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `book-${crypto.randomBytes(3).toString('hex')}`;
}
