import { env, ROOT } from './env.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import express from 'express';
import { authorizeUrl, exchangeCode, isSignedIn } from './bungie.js';
import { endSession, ensureSession, current, rateLimit, sessionMiddleware } from './session.js';
import { clearAccountCache, getAccount } from './destiny.js';
import { fetchBuild, parseShareId, type Build } from './dim.js';
import { getInventory, clearInventoryCache } from './profile.js';
import { compare } from './compare.js';
import { checkup } from './checkup.js';
import { getManifest, STAT_KEYS } from './manifest.js';
import type { Targets } from './optimizer.js';
import { buildPlan, executePlan, getPlan } from './apply.js';
import { insightFor, startClarity } from './clarity.js';
import { howtoLook } from './howto.js';
import { lanAddresses, lanMode } from './lan.js';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const withError = (text: string) => '/?error=' + encodeURIComponent(text);

const app = express();
app.disable('x-powered-by');
// On a host, HTTPS ends at the host's proxy; trust it for the visitor's address (rate limits).
if (env.production) app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  if (env.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.use(sessionMiddleware);
app.use('/auth', rateLimit(20));
app.use('/api', rateLimit(90));

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// The OAuth "state" lives in the visitor's own session, so a callback they did not start is rejected.
app.get('/auth/login', (_req, res) => {
  const s = ensureSession();
  const state = randomBytes(16).toString('hex');
  s.oauthState = { value: state, expires: Date.now() + 10 * 60_000 };
  res.redirect(authorizeUrl(state));
});

app.get('/auth/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query as Record<string, string | undefined>;
  if (error) return res.redirect(withError(`Bungie sign-in failed: ${error_description || error}`));

  const s = current();
  const expected = s.oauthState;
  s.oauthState = undefined;
  if (!s.id || !state || !expected || expected.expires < Date.now() || !sameText(state, expected.value)) {
    return res.redirect(withError('That sign-in link expired or was not started here. Try again.'));
  }
  if (!code) return res.redirect(withError('Bungie did not send a sign-in code. Try again.'));

  try {
    await exchangeCode(code);
    clearAccountCache();
    res.redirect('/');
  } catch (e) {
    res.redirect(withError(message(e)));
  }
});

app.post('/auth/logout', sameOrigin, (_req, res) => {
  endSession();
  res.json({ ok: true });
});

/** Public settings for the page (where the "Suggest an idea" button goes). */
app.get('/api/config', (_req, res) => {
  res.json({ suggestUrl: process.env.SUGGEST_URL?.trim() || null });
});

/**
 * Sample gear for the "How do I…?" clips, so they play for anyone, signed in or not.
 * Real names, icons and energy costs from Bungie's item data, plus Clarity's Community Insights.
 */
const HOWTO_SAMPLES = {
  armor: 3070357340, grenadeMod: 1435557120, minorGrenadeMod: 4021790309, weaponsMod: 4183296050, minorWeaponsMod: 1703647492,
  firepower: 2485657760, kickstart: 4182064480,
};
app.get('/api/howto', async (_req, res) => {
  try {
    const manifest = await getManifest();
    const pick = (h: number) => {
      const d = manifest.items[h];
      return { name: d?.name ?? '', icon: d?.icon ?? '', energy: d?.energyCost ?? 0, effect: d?.effect, insight: insightFor(h) };
    };
    res.json({ ...Object.fromEntries(Object.entries(HOWTO_SAMPLES).map(([k, h]) => [k, pick(h)])), look: howtoLook(manifest) });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

app.get('/api/account', async (_req, res) => {
  if (!isSignedIn()) return res.json({ signedIn: false });
  try {
    res.json({ signedIn: true, ...(await getAccount()) });
  } catch (e) {
    res.status(502).json({ signedIn: true, error: message(e) });
  }
});

// Shared builds are public data, so one cache serves everyone. Kept small.
const builds = new Map<string, Build>();
function rememberBuild(id: string, build: Build): void {
  builds.delete(id);
  builds.set(id, build);
  if (builds.size > 200) builds.delete(builds.keys().next().value!);
}

/** Accept targets from the page only if they are well-formed. */
function cleanTargets(raw: any): Targets | undefined {
  if (!raw || !Array.isArray(raw.order) || typeof raw.target !== 'object') return undefined;
  const order = raw.order.filter((k: unknown) => STAT_KEYS.includes(k as any));
  const target = Object.fromEntries(
    STAT_KEYS.map((k) => [k, Math.max(0, Math.min(200, Math.round(Number(raw.target[k]) || 0)))]),
  ) as Targets['target'];
  return { order, target };
}

app.post('/api/compare', express.json(), async (req, res) => {
  if (!isSignedIn()) return res.status(401).json({ error: 'Not signed in.' });
  const link = String(req.body?.link ?? '');
  try {
    const { inv, manifest } = await getInventory(!!req.body?.refresh);
    const id = parseShareId(link) ?? '';
    let build = builds.get(id);
    if (!build) {
      build = await fetchBuild(link, manifest);
      rememberBuild(id, build);
    }
    res.json(compare(build, inv, manifest, cleanTargets(req.body?.targets)));
  } catch (e) {
    res.status(502).json({ error: message(e) });
  }
});

/** Check my setup: what a character has equipped now, how it fits together, and suggestions. */
app.get('/api/checkup', async (req, res) => {
  if (!isSignedIn()) return res.status(401).json({ error: 'Not signed in.' });
  try {
    const { inv, manifest } = await getInventory(req.query.refresh === '1');
    const character = typeof req.query.character === 'string' ? req.query.character : undefined;
    res.json(checkup(inv, manifest, character));
  } catch (e) {
    res.status(502).json({ error: message(e) });
  }
});

/** Port of the local app. Hosts set their own. */
const localPort = env.port || Number(new URL(env.appUrl).port || 443);
/** Addresses this app's own page is served from: one, or with `npm run lan` also this PC's network address. */
const ownOrigins = new Set([env.appUrl, ...(lanMode ? lanAddresses().map((ip) => `https://${ip}:${localPort}`) : [])]);

/** Changes to your account may only come from this app's own page. */
function sameOrigin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!ownOrigins.has(req.get('origin') ?? '')) return res.status(403).json({ error: 'Request did not come from Loadout Lens.' });
  next();
}

app.post('/api/plan', sameOrigin, express.json(), async (req, res) => {
  if (!isSignedIn()) return res.status(401).json({ error: 'Not signed in.' });
  try {
    // Always plan from fresh data so the preview matches what is in the game right now.
    const { inv, manifest } = await getInventory(true);
    const id = parseShareId(String(req.body?.link ?? '')) ?? '';
    const build = builds.get(id) ?? (await fetchBuild(String(req.body?.link ?? ''), manifest));
    rememberBuild(id, build);
    const c = compare(build, inv, manifest, cleanTargets(req.body?.targets));
    res.json(buildPlan(c, inv, manifest, build, Number(req.body?.resultIndex) || 0));
  } catch (e) {
    res.status(502).json({ error: message(e) });
  }
});

app.post('/api/apply', sameOrigin, express.json(), async (req, res) => {
  if (!isSignedIn()) return res.status(401).json({ error: 'Not signed in.' });
  const plan = getPlan(String(req.body?.planId ?? ''));
  if (!plan) return res.status(410).json({ error: 'That preview has expired. Make a new preview.' });
  const stepIds = new Set<string>((Array.isArray(req.body?.stepIds) ? req.body.stepIds : []).map(String));

  // Stream one JSON line per finished step so the page can show progress.
  res.setHeader('Content-Type', 'application/x-ndjson');
  try {
    await executePlan(plan, stepIds, (r) => res.write(JSON.stringify(r) + '\n'));
  } catch (e) {
    res.write(JSON.stringify({ id: 'fatal', ok: false, message: message(e) }) + '\n');
  } finally {
    clearInventoryCache();
    res.end();
  }
});

void startClarity();

/** The built page (npm run build). */
function serveBuiltPage(maxAge: string | number) {
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist, { index: false, maxAge }));
  app.get(/^(?!\/(api|auth)\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

if (env.production) {
  // Hosted: plain HTTP; the host adds HTTPS in front.
  serveBuiltPage('1h');
  const port = env.port || 8080;
  http.createServer(app).listen(port, '0.0.0.0', () => console.log(`\n  Loadout Lens is running on port ${port} for ${env.appUrl}\n`));
} else if (lanMode) {
  // Local, and open to other devices on the same network. Only the built page is served: see lan.ts.
  const { loadOrCreateCert } = await import('./cert.js');
  const { key, cert } = await loadOrCreateCert();
  serveBuiltPage(0);
  const ips = lanAddresses();
  for (const host of ['localhost', ...ips]) https.createServer({ key, cert }, app).listen(localPort, host);
  console.log(`\n  Loadout Lens is running at ${env.appUrl}`);
  console.log(ips.length ? ips.map((ip) => `  On your other devices: https://${ip}:${localPort}`).join('\n') : '  No network address found on this PC, so other devices cannot reach it.');
  console.log('  Bungie always sends you back to "localhost" after signing in. On another device, change "localhost" in the\n  address bar to the address above, and press Enter. Press Ctrl+C here to stop.\n');
} else {
  // Local: HTTPS with a self-signed certificate (Bungie requires HTTPS) and Vite's live reloading.
  const { loadOrCreateCert } = await import('./cert.js');
  const { createServer: createViteServer } = await import('vite');
  const { key, cert } = await loadOrCreateCert();
  const server = https.createServer({ key, cert }, app);
  const vite = await createViteServer({ root: ROOT, appType: 'spa', server: { middlewareMode: true, hmr: { server } } });
  app.use(vite.middlewares);
  server.listen(localPort, 'localhost', () => console.log(`\n  Loadout Lens is running at ${env.appUrl}\n`));
}
