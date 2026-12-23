import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * One contract for every piece of store data a page shows.
 *
 * A section may be loading, ready, or failed. It is never simply absent
 * because a request failed: absence is reserved for data that really is empty.
 *
 * - every request has a deadline, so a hung call always ends
 * - a failed request is retried with a backoff, a request that ran out of time
 *   is not (the visitor gets the retry control now instead of waiting again)
 * - the last good answer is kept on the device and shown while the next one
 *   loads, so a flaky connection never blanks a section
 * - coming back to the app, or regaining signal, repairs a failed section
 *   without a reload
 */

export type SectionStatus = 'loading' | 'ready' | 'error';

export interface SectionState<T> {
  data: T | null;
  status: SectionStatus;
  error: string | null;
  retry: () => void;
}

export const SECTION_TIMEOUT_MS = 6000;

const CACHE_PREFIX = 'oz_section_cache_v1:';
const FRESH_FOR_MS = 5 * 60_000;

export class TimeoutError extends Error {
  isTimeout = true;
}

type CacheEntry<T> = { at: number; data: T };

function readCache<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.at !== 'number') return null;
    if (parsed.data === null || parsed.data === undefined) return null;
    if (Array.isArray(parsed.data) && parsed.data.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // storage unavailable: the in-memory copy still holds for this session
  }
}

export function withTimeout<T>(work: Promise<T>, ms = SECTION_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError('took too long')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const isTimeout = (err: unknown) =>
  Boolean((err as { isTimeout?: boolean } | null)?.isTimeout);

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

interface Options<T> {
  /** How long one attempt may take before it counts as a hang. */
  timeoutMs?: number;
  /** Extra attempts after the first, for fast failures only. */
  retries?: number;
  /** Where to start from when nothing is cached yet. */
  initial?: T | null;
  /** Turn off the device cache for data that must always be current. */
  cache?: boolean;
}

export function useSectionData<T>(
  key: string,
  load: () => Promise<T>,
  options: Options<T> = {}
): SectionState<T> {
  const { timeoutMs = SECTION_TIMEOUT_MS, retries = 2, initial = null, cache = true } = options;

  const [data, setData] = useState<T | null>(() => (cache ? readCache<T>(key)?.data ?? initial : initial));
  const [status, setStatus] = useState<SectionStatus>(() =>
    cache && readCache<T>(key) ? 'ready' : 'loading'
  );
  const [error, setError] = useState<string | null>(null);

  const loadRef = useRef(load);
  loadRef.current = load;
  const mounted = useRef(true);
  const runId = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (attempt = 0) => {
      const id = ++runId.current;
      if (attempt === 0) setStatus((prev) => (prev === 'ready' ? prev : 'loading'));
      setError(null);

      try {
        const result = await withTimeout(loadRef.current(), timeoutMs);
        if (!mounted.current || id !== runId.current) return;
        setData(result);
        setStatus('ready');
        if (cache) writeCache(key, result);
      } catch (err) {
        if (!mounted.current || id !== runId.current) return;

        if (!isTimeout(err) && attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
          if (!mounted.current || id !== runId.current) return;
          return run(attempt + 1);
        }

        const cached = cache ? readCache<T>(key) : null;
        if (cached) {
          // Keep showing the last good answer; the retry control is still there.
          setData(cached.data);
          setStatus('ready');
        } else {
          setStatus('error');
        }
        setError(messageOf(err, 'تعذر تحميل البيانات'));
      }
    },
    [cache, key, retries, timeoutMs]
  );

  useEffect(() => {
    void run(0);
    // `run` is stable for a given key; the loader is read through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Coming back to the app, or regaining signal, repairs a failed section.
  useEffect(() => {
    const refreshIfNeeded = () => {
      const cached = cache ? readCache<T>(key) : null;
      const stale = !cached || Date.now() - cached.at > FRESH_FOR_MS;
      if (status === 'ready' && !stale) return;
      void run(0);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshIfNeeded();
    };
    const onOnline = () => refreshIfNeeded();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [cache, key, run, status]);

  const retry = useCallback(() => {
    void run(0);
  }, [run]);

  return { data, status, error, retry };
}
