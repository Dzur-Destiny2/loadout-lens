import { networkInterfaces } from 'node:os';
import { env } from './env.js';

/**
 * `npm run lan`: also open the local app to other devices on your own network, at this PC's address
 * (https://192.168.x.x:5173). It serves only the built page, never Vite's live-reload server, because that
 * one can hand out any file in the project folder. Never on a host.
 */
export const lanMode = !env.production && process.argv.includes('--lan');

const HOME_NETWORK = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
/** Adapters made by Hyper-V, WSL, VirtualBox and VMware: no other device can reach those. */
const VIRTUAL = /vEthernet|WSL|VirtualBox|VMware|docker/i;

/** This PC's addresses on its own network. */
export function lanAddresses(): string[] {
  return Object.entries(networkInterfaces())
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && HOME_NETWORK.test(a.address))
    .map((a) => a.address);
}
