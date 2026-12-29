/** One telling of the story. Starting over aborts it, and everything it was waiting for stops with it. */
export class Stopped extends Error { override name = 'Stopped'; }

export interface Run {
  readonly signal: AbortSignal;
  /** Waits, unless somebody is in a hurry. */
  wait(ms: number): Promise<void>;
  /** Fails when the run was stopped while the work was being done. */
  after<T>(work: Promise<T>): Promise<T>;
  /** Calls `step` once a frame with a number from 0 to 1. Ends at once for people in a hurry. */
  animate(ms: number, step: (t: number) => void): Promise<void>;
  /** A tap anywhere means "go on". */
  hurry(): void;
}

export function startRun(signal: AbortSignal): Run {
  const waiting = new Set<() => void>();
  const check = (): void => { if (signal.aborted) throw new Stopped(); };
  const after = async <T>(work: Promise<T>): Promise<T> => {
    let stop = (): void => undefined;
    const stopped = new Promise<never>((_, fail) => { stop = () => fail(new Stopped()); });
    check();
    signal.addEventListener('abort', stop);
    try { return await Promise.race([work, stopped]); } finally { signal.removeEventListener('abort', stop); }
  };
  return {
    signal, after,
    wait: (ms) => after(new Promise((done) => {
      const end = (): void => { clearTimeout(timer); waiting.delete(end); done(); };
      const timer = setTimeout(end, ms);
      waiting.add(end);
    })),
    animate: (ms, step) => after(new Promise((done) => {
      let last = false;
      const end = (): void => { last = true; };
      const start = performance.now();
      waiting.add(end);
      const frame = (now: number): void => {
        if (signal.aborted) return;
        const t = last || ms <= 0 ? 1 : Math.min(1, Math.max(0, now - start) / ms);
        step(t);
        if (t < 1) { requestAnimationFrame(frame); return; }
        waiting.delete(end);
        done();
      };
      frame(start);
    })),
    hurry() { for (const end of [...waiting]) end(); },
  };
}
