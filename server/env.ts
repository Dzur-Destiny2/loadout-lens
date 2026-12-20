import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Locally the settings live in .env. On a host they are set as environment variables instead.
const envPath = path.join(ROOT, '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

/**
 * Where the app saves its files: game data and the Clarity copy (.manifest/), sign-ins (.sessions.json)
 * and the local session key (.session-key). Default: the project folder, so local runs don't change.
 * On a host, point it at the persistent disk (Railway: DATA_DIR=/data). A relative path counts from the project folder.
 */
export const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR?.trim() || '.');
mkdirSync(DATA_DIR, { recursive: true });

const production = process.env.NODE_ENV === 'production';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing or blank. Set it in .env (local) or in the host's environment variables.`);
  return value;
}

export const env = {
  production,
  bungieApiKey: required('BUNGIE_API_KEY'),
  clientId: required('BUNGIE_CLIENT_ID'),
  clientSecret: required('BUNGIE_CLIENT_SECRET'),
  dimApiKey: process.env.DIM_API_KEY?.trim() ?? '',
  /** The address people open. Must match the Bungie app's redirect URL and origin. */
  appUrl: (production ? required('APP_URL') : process.env.APP_URL?.trim() || 'https://localhost:5173').replace(/\/$/, ''),
  /** Encrypts saved sign-ins. Required on a host; locally a random one is kept in .session-key. */
  sessionSecret: production ? required('SESSION_SECRET') : process.env.SESSION_SECRET?.trim() ?? '',
  /** Port to listen on. Hosts usually set PORT. */
  port: Number(process.env.PORT) || 0,
};
