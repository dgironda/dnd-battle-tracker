import { setInterval as every } from 'node:timers';
import { Worker } from 'node:worker_threads';
import { afterEach, expect } from 'vitest';

/* A test that spins forever is stopped after a minute, and says where it was (hangWatch.mjs). */
const beats = new Int32Array(new SharedArrayBuffer(4));
every(() => Atomics.add(beats, 0, 1), 1000).unref();
new Worker(`${import.meta.dirname}/hangWatch.mjs`, {
  workerData: { beats, file: expect.getState().testPath, limitS: Number(process.env.HANG_LIMIT_S ?? 60) },
}).unref();

/* Only the jsdom tests (the ones with a `@vitest-environment jsdom` docblock)
   render anything. Loading Testing Library into the plain node tests too cost
   every one of them its import time for nothing. */
const inDom = typeof document !== 'undefined';
if (inDom) {
  await import('@testing-library/jest-dom/vitest');
  const { cleanup, configure } = await import('@testing-library/react');
  /* A busy PC (a deploy builds and tests at once) can take longer than the
     usual second to draw. It costs a passing test nothing. */
  configure({ asyncUtilTimeout: 5_000 });
  afterEach(() => cleanup());
}

/* jsdom does not implement matchMedia, and the app assumes it does — App.tsx
   reads orientation from it, and the stat panels ask it whether the layout is
   the tap-driven one. Without this any component that asks throws on mount.

   Reports "no match", so components take their non-media default: in the stat
   panels' case, the hovering desktop behaviour. A test that needs the other
   branch can overwrite this. */
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}
