/**
 * Retry a lazy route-chunk import once (v7.24 SQA, 6 Dec).
 *
 * Every route in App.tsx is a React.lazy dynamic import. On a cold load
 * over a slow/flaky connection (dev tunnel, mobile data) the chunk fetch
 * can fail once — and React turns a failed lazy import into a render
 * error, so the error boundary shows "কিছু ভুল হয়েছে" until the user
 * reloads by hand. A single retry 500ms later recovers a transient
 * failure; a genuinely broken chunk still throws after the retry and
 * the boundary still shows. The retry is bounded (once) and cheap —
 * a successful first import is untouched.
 */
export function retryChunk<T>(factory: () => Promise<T>): Promise<T> {
  return factory().catch(
    () =>
      new Promise<T>((resolve, reject) => {
        window.setTimeout(() => {
          factory().then(resolve, reject);
        }, 500);
      })
  );
}
