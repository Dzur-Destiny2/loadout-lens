/** Every journey in content/journeys/, built into the page. `npm run check` refuses any that isn't confirmed. */
import type { Journey } from './journey-format.js';

declare global {
  interface ImportMeta {
    /** Vite reads this at build time. */
    glob<T>(pattern: string, options: { eager: true; import: 'default' }): Record<string, T>;
  }
}

const files = import.meta.glob<Journey>('../content/journeys/*.json', { eager: true, import: 'default' });

/** Journeys that open others come first, then by title. */
export const JOURNEYS: Journey[] = Object.values(files).sort((a, b) => Number(!!a.after) - Number(!!b.after) || a.title.localeCompare(b.title));
