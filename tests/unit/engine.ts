import { readFileSync } from 'node:fs';
import { loadEngine } from '../../src/db/notebook.ts';

const address = new URL('../../node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm', import.meta.url);
export const engine = await loadEngine(new Uint8Array(readFileSync(address)));

export const bytes = (text: string): number => Buffer.byteLength(text);

/** The same numbers in every run, so that a failure can be repeated (mulberry32). */
export function randomFrom(seed: number): (limit: number) => number {
  return (limit) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * limit);
  };
}
