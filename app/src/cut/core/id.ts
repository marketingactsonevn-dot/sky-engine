/**
 * Ids for segments and jobs. Crypto-random where available, because a collision here would silently
 * merge two scenes into one row of the UI.
 */

const hasUuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function';
const hasRandomValues = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function';

let counter = 0;

export function newId(prefix = 'seg'): string {
  if (hasUuid) return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;

  if (hasRandomValues) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }

  counter += 1;
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}`;
}
