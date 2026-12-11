/** Sliding window. Cin7 Core allows 60 calls a minute. */
export function createCin7Throttle(options?: {
  limit?: number;
  windowMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}) {
  const limit = options?.limit ?? 60;
  const windowMs = options?.windowMs ?? 60_000;
  const now = options?.now ?? (() => Date.now());
  const sleep = options?.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const stamps: number[] = [];
  let chain: Promise<void> = Promise.resolve();

  async function take(maxWaitMs?: number) {
    const run = chain.then(async () => {
      for (;;) {
        const time = now();
        while (stamps.length > 0 && time - stamps[0] >= windowMs) stamps.shift();
        if (stamps.length < limit) {
          stamps.push(time);
          return;
        }
        const wait = stamps[0] + windowMs - time + 5;
        if (maxWaitMs != null && wait > maxWaitMs) {
          throw new Error("Cin7 rate limit. Try again in a minute.");
        }
        await sleep(wait);
      }
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    await run;
  }

  return { take };
}
