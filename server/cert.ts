import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import selfsigned from 'selfsigned';
import { ROOT } from './env.js';

const CERT_DIR = path.join(ROOT, '.cert');
const KEY_PATH = path.join(CERT_DIR, 'localhost-key.pem');
const CERT_PATH = path.join(CERT_DIR, 'localhost-cert.pem');

/** Bungie requires an https redirect URL, so the local server needs a certificate.
 *  A self-signed one is made on first run; the browser warns once, then remembers. */
export async function loadOrCreateCert(): Promise<{ key: string; cert: string }> {
  try {
    return { key: await readFile(KEY_PATH, 'utf8'), cert: await readFile(CERT_PATH, 'utf8') };
  } catch {
    // Not made yet.
  }

  const pems = await Promise.resolve(
    selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
      days: 825,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [
        { name: 'basicConstraints', cA: false },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
        { name: 'extKeyUsage', serverAuth: true },
        {
          name: 'subjectAltName',
          altNames: [
            { type: 2, value: 'localhost' },
            { type: 7, ip: '127.0.0.1' },
          ],
        },
      ],
    }),
  );

  await mkdir(CERT_DIR, { recursive: true });
  await writeFile(KEY_PATH, pems.private, { mode: 0o600 });
  await writeFile(CERT_PATH, pems.cert);
  return { key: pems.private, cert: pems.cert };
}
