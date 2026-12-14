import { useEffect, useState } from "react";

/** Seconds since epoch, ticking once a second. */
export function useNow(): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Loads `load` now and every `ms`, keeping the last good value. */
export function usePoll<T>(load: (() => Promise<T>) | null, ms: number, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!load) return setData(null);
    let alive = true;
    const run = () =>
      load().then(
        (value) => alive && (setData(value), setError(null)),
        (err: Error) => alive && setError(err),
      );
    void run();
    const timer = setInterval(run, ms);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

/** Next 23:59 UTC close, in unix seconds. */
export function nextClose(now: number): number {
  const day = now - (now % 86_400);
  const close = day + 86_400 - 60;
  return now < close ? close : close + 86_400;
}
