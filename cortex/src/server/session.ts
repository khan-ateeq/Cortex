// Email + password sessions: scrypt password hashes and an HMAC-signed, httpOnly cookie.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'cortex_session';
const DAYS = 7;

type G = typeof globalThis & { __cortexSecretWarned?: boolean };
function secret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const g = globalThis as G;
  if (!g.__cortexSecretWarned) {
    g.__cortexSecretWarned = true;
    console.warn('[cortex] AUTH_SECRET is not set: using a deterministic demo fallback secret. Set AUTH_SECRET in production.');
  }
  // Deterministic across serverless instances (e.g. Vercel lambdas) so a login cookie
  // issued by /api/auth/login remains valid in /api/clients/[id]/research even without AUTH_SECRET.
  const seed = process.env.VERCEL_PROJECT_ID || process.env.VERCEL_URL || process.env.DATABASE_URL || 'cortex-demo-fallback-v1';
  return createHash('sha256').update(`cortex-session:${seed}`).digest('hex');
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pw, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(pw: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const [kind, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = scryptSync(pw, salt, a.length);
  return a.length === b.length && timingSafeEqual(a, b);
}

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (body: string) => createHmac('sha256', secret()).update(body).digest('base64url');

export function makeToken(uid: string, now = Date.now()): string {
  const body = b64(JSON.stringify({ uid, exp: now + DAYS * 86_400_000 }));
  return `${body}.${sign(body)}`;
}

export function readToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expect = sign(body);
  if (expect.length !== mac.length || !timingSafeEqual(Buffer.from(expect), Buffer.from(mac))) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { uid: string; exp: number };
    return exp > now ? uid : null;
  } catch {
    return null;
  }
}

export async function sessionUid(): Promise<string | null> {
  return readToken((await cookies()).get(COOKIE)?.value);
}

export async function startSession(uid: string) {
  (await cookies()).set(COOKIE, makeToken(uid), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86_400 });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}
