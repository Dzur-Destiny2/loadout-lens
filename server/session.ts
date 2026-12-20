import { AsyncLocalStorage } from 'node:async_hooks';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { env, DATA_DIR } from './env.js';

/**
 * One session per visitor, so everyone signs in with their own Bungie account.
 *
 * - The browser holds only a random id in an HttpOnly, Secure cookie.
 * - Bungie tokens stay on the server. Sessions that are signed in are saved to
 *   .sessions.json encrypted (AES-256-GCM) with SESSION_SECRET, so a restart does not sign
 *   everyone out. Without SESSION_SECRET (local use) a random key is kept in .session-key.
 * - Each request runs "inside" its visitor's session (AsyncLocalStorage), so code deep in the
 *   app can call current() instead of passing the session around.
 */

export interface Tokens {
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
  bungieMembershipId: string;
}

export interface Session {
  /** Empty until the visitor starts signing in: browsing alone creates nothing on the server. */
  id: string;
  tokens: Tokens | null;
  oauthState?: { value: string; expires: number };
  lastSeen: number;
  /** Per-visitor caches (account, inventory). Dropped when idle; never saved. */
  cache: Record<string, unknown>;
  /** A token refresh in flight, so two requests at once do not both refresh. */
  refreshing?: Promise<void>;
}

const COOKIE = 'll_session';
const MAX_AGE_S = 90 * 24 * 3600; // Bungie refresh tokens last about 90 days
const MAX_SESSIONS = 5000;
const FILE = path.join(DATA_DIR, '.sessions.json');
const KEY_FILE = path.join(DATA_DIR, '.session-key');

const sessions = new Map<string, Session>();
const store = new AsyncLocalStorage<{ session: Session; res: Response }>();

// ---------- Encryption key and saved sessions

function secretKey(): Buffer {
  let secret = env.sessionSecret;
  if (!secret) {
    if (!existsSync(KEY_FILE)) writeFileSync(KEY_FILE, randomBytes(32).toString('hex'), { mode: 0o600 });
    secret = readFileSync(KEY_FILE, 'utf8').trim();
  }
  return createHash('sha256').update(secret).digest();
}
const KEY = secretKey();

function load(): void {
  if (!existsSync(FILE)) return;
  try {
    const { iv, tag, data } = JSON.parse(readFileSync(FILE, 'utf8'));
    const d = createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    const saved = JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8')) as Pick<Session, 'id' | 'tokens' | 'lastSeen'>[];
    for (const s of saved) if (s.tokens && s.tokens.refreshExpiresAt > Date.now()) sessions.set(s.id, { ...s, cache: {} });
  } catch {
    // Wrong key or damaged file: start fresh (everyone signs in again).
    console.warn('  Saved sessions could not be read; starting with none.');
  }
}
load();

let saveTimer: NodeJS.Timeout | undefined;
/** Save signed-in sessions soon (several changes in a row are written once). */
export function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const list = [...sessions.values()].filter((s) => s.tokens).map(({ id, tokens, lastSeen }) => ({ id, tokens, lastSeen }));
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', KEY, iv);
    const data = Buffer.concat([c.update(JSON.stringify(list), 'utf8'), c.final()]);
    await writeFile(FILE, JSON.stringify({ iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }), { mode: 0o600 }).catch((e) =>
      console.warn('  Could not save sessions:', e instanceof Error ? e.message : e),
    );
  }, 1000);
}

// ---------- Cookie and request context

function readCookie(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
}

function setCookie(res: Response, value: string, maxAge: number): void {
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}

/** Express middleware: runs the rest of the request inside the visitor's session. */
export function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const id = readCookie(req);
  const found = id ? sessions.get(id) : undefined;
  const session: Session = found ?? { id: '', tokens: null, lastSeen: Date.now(), cache: {} };
  session.lastSeen = Date.now();
  store.run({ session, res }, next);
}

/** The current visitor's session. Only valid while handling a request. */
export function current(): Session {
  const ctx = store.getStore();
  if (!ctx) throw new Error('No visitor session for this request.');
  return ctx.session;
}

/** Give the visitor a real session (and cookie) if they do not have one yet. */
export function ensureSession(): Session {
  const ctx = store.getStore();
  if (!ctx) throw new Error('No visitor session for this request.');
  const s = ctx.session;
  if (!s.id) {
    if (sessions.size >= MAX_SESSIONS) sweep(true);
    s.id = randomBytes(32).toString('base64url');
    sessions.set(s.id, s);
    setCookie(ctx.res, s.id, MAX_AGE_S);
  }
  return s;
}

/** Sign out: forget the session on the server and clear the cookie. */
export function endSession(): void {
  const ctx = store.getStore();
  if (!ctx) return;
  if (ctx.session.id) sessions.delete(ctx.session.id);
  ctx.session.tokens = null;
  ctx.session.cache = {};
  setCookie(ctx.res, '', 0);
  persist();
}

// ---------- Housekeeping

const HOUR = 3600_000;
/** Drop finished sessions and idle caches. `hard` also drops the oldest when the server is full. */
function sweep(hard = false): void {
  const now = Date.now();
  let changed = false;
  for (const [id, s] of sessions) {
    const expired = s.tokens ? s.tokens.refreshExpiresAt < now : now - s.lastSeen > HOUR; // never finished signing in
    if (expired || now - s.lastSeen > MAX_AGE_S * 1000) {
      sessions.delete(id);
      changed = true;
    } else if (now - s.lastSeen > 30 * 60_000) s.cache = {};
  }
  if (hard && sessions.size >= MAX_SESSIONS) {
    const oldest = [...sessions.values()].sort((a, b) => a.lastSeen - b.lastSeen).slice(0, Math.ceil(MAX_SESSIONS / 10));
    for (const s of oldest) sessions.delete(s.id);
    changed = true;
  }
  if (changed) persist();
}
setInterval(sweep, 10 * 60_000).unref();

// ---------- Simple rate limit per address (protects Bungie's limits and this server)

const hits = new Map<string, { n: number; reset: number }>();
export function rateLimit(perMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
    else if (++h.n > perMinute) {
      res.setHeader('Retry-After', Math.ceil((h.reset - now) / 1000));
      return void res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    }
    next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, h] of hits) if (h.reset < now) hits.delete(k);
}, 60_000).unref();
