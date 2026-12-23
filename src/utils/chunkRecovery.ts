/**
 * Recovery from a deploy that happened while the tab was open.
 *
 * Every build names its JS and CSS chunks with a content hash. When a new build
 * goes out, the chunks the open tab still points at are deleted from the server.
 * The next navigation inside the app then asks for a chunk that no longer
 * exists, the import rejects, and the page stops rendering its elements until
 * the visitor reloads by hand. That is the fault this module removes.
 *
 * The recovery is a single automatic reload, guarded so it can never loop:
 * the attempt is remembered in sessionStorage, and a second failure inside the
 * window leaves the page alone and lets the error boundary explain it instead.
 */

const ATTEMPT_KEY = 'oz_chunk_recovery_at';
const WINDOW_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'unable to preload css',
  'chunkloaderror',
  'loading chunk',
];

export function isChunkLoadError(error: unknown): boolean {
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : String((error as { message?: string } | null)?.message || error || '');
  const lower = message.toLowerCase();
  return CHUNK_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Reloads the page once to pick up the current build.
 * Returns false when an attempt was already made recently, so the caller can
 * show a message instead of reloading a second time.
 */
export function recoverFromStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(ATTEMPT_KEY) || 0);
    if (last && Date.now() - last < WINDOW_MS) return false;
    sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()));
  } catch {
    // Without sessionStorage there is no way to guard a loop, so do not reload.
    return false;
  }

  // A hard reload, not a soft one: the HTML itself has to come back fresh.
  window.location.reload();
  return true;
}

/** Installs the global listeners. Call once, before the app renders. */
export function installChunkRecovery(): void {
  if (typeof window === 'undefined') return;

  // Vite's own signal for a failed dynamic-import preload.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    recoverFromStaleChunk();
  });

  // React.lazy surfaces the same failure as an unhandled rejection.
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      event.preventDefault();
      recoverFromStaleChunk();
    }
  });

  // A chunk that fails to execute (for example a stylesheet preload) arrives here.
  window.addEventListener('error', (event) => {
    const target = event.target as HTMLScriptElement | null;
    if (target && target.tagName === 'SCRIPT' && target.src && !target.dataset.ozLoaded) {
      // A script tag that never fired load is a missing chunk after a deploy.
      if (isChunkLoadError(event.message)) recoverFromStaleChunk();
    }
  }, true);
}
