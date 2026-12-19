import { env } from './env.js';
import { current, persist, type Tokens } from './session.js';

const BUNGIE = 'https://www.bungie.net';
const EXPIRY_BUFFER_MS = 60_000;

export class BungieError extends Error {}

// Each visitor's tokens live in their own session (server/session.ts), never in the browser.
function saveTokens(next: Tokens | null): void {
  current().tokens = next;
  persist();
}

export function authorizeUrl(state: string): string {
  const url = new URL('/en/OAuth/Authorize', BUNGIE);
  url.searchParams.set('client_id', env.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  return url.toString();
}

async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${BUNGIE}/platform/app/oauth/token/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(`${env.clientId}:${env.clientSecret}`).toString('base64'),
      'X-API-Key': env.bungieApiKey,
      Origin: env.appUrl,
    },
    body: new URLSearchParams(params),
  });
  const body = (await res.json().catch(() => null)) as Record<string, any> | null;

  if (!res.ok || !body?.access_token) {
    const detail = body?.error_description ?? body?.error ?? 'no details given';
    throw new BungieError(`Bungie refused the sign-in token request (HTTP ${res.status}): ${detail}`);
  }
  if (!body.refresh_token) {
    throw new BungieError(
      'Bungie did not return a refresh token. Check the app\'s OAuth Client Type is "Confidential" at bungie.net/en/Application.',
    );
  }

  const now = Date.now();
  return {
    accessToken: body.access_token,
    accessExpiresAt: now + Number(body.expires_in) * 1000,
    refreshToken: body.refresh_token,
    refreshExpiresAt: now + Number(body.refresh_expires_in) * 1000,
    bungieMembershipId: String(body.membership_id),
  };
}

export async function exchangeCode(code: string): Promise<void> {
  saveTokens(await tokenRequest({ grant_type: 'authorization_code', code }));
}

export function isSignedIn(): boolean {
  const t = current().tokens;
  return !!t && t.refreshExpiresAt > Date.now();
}

async function accessToken(): Promise<string> {
  const s = current();
  if (!s.tokens) throw new BungieError('Not signed in.');
  if (s.tokens.accessExpiresAt - EXPIRY_BUFFER_MS > Date.now()) return s.tokens.accessToken;
  if (s.tokens.refreshExpiresAt - EXPIRY_BUFFER_MS <= Date.now()) {
    saveTokens(null);
    throw new BungieError('Your Bungie sign-in has expired. Sign in again.');
  }
  // One refresh at a time per visitor; other requests wait for it.
  s.refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: s.tokens.refreshToken })
    .then((t) => saveTokens(t))
    .finally(() => (s.refreshing = undefined));
  await s.refreshing;
  if (!s.tokens) throw new BungieError('Not signed in.');
  return s.tokens.accessToken;
}

export class BungieActionError extends BungieError {
  constructor(message: string, public errorStatus: string, public throttleSeconds = 0) {
    super(message);
  }
}

/** POST to a Bungie Platform action endpoint (move, equip, insert plug). */
export async function bungiePost<T>(pathname: string, payload: unknown): Promise<T> {
  const res = await fetch(`${BUNGIE}/Platform${pathname}`, {
    method: 'POST',
    headers: {
      'X-API-Key': env.bungieApiKey,
      Origin: env.appUrl,
      Authorization: `Bearer ${await accessToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as
    | { Response: T; ErrorCode: number; ErrorStatus: string; Message: string; ThrottleSeconds?: number }
    | null;
  if (!body) throw new BungieActionError(`Bungie API returned HTTP ${res.status} with no readable data.`, 'NoData');
  if (body.ErrorCode !== 1) {
    let hint = '';
    if (body.ErrorStatus === 'AccessNotPermittedByApplicationScope')
      hint = ' Your sign-in does not include the move/equip permission: sign out and sign in again.';
    throw new BungieActionError(`${body.Message}${hint}`, body.ErrorStatus, body.ThrottleSeconds ?? 0);
  }
  return body.Response;
}

/** GET a Bungie Platform endpoint. Throws with Bungie's own error text on failure. */
export async function bungieGet<T>(pathname: string): Promise<T> {
  const res = await fetch(`${BUNGIE}/Platform${pathname}`, {
    headers: {
      'X-API-Key': env.bungieApiKey,
      Origin: env.appUrl,
      Authorization: `Bearer ${await accessToken()}`,
    },
  });

  const body = (await res.json().catch(() => null)) as
    | { Response: T; ErrorCode: number; ErrorStatus: string; Message: string }
    | null;

  if (!body) {
    throw new BungieError(`Bungie API returned HTTP ${res.status} with no readable data. It may be down for maintenance.`);
  }
  if (body.ErrorCode !== 1) {
    throw new BungieError(`Bungie API error ${body.ErrorStatus}: ${body.Message}`);
  }
  return body.Response;
}
