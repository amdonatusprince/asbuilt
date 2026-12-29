/** Picks up requests that a restart cut off, even when nobody has the app open. */
export async function register() {
  // On Vercel the server sleeps between visits, so a timer can't be relied on. See app/recover.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const { recover } = await import("@/lib/server/requests");
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await recover();
    } catch (error) {
      console.error("Recovery failed", error instanceof Error ? error.name : "unknown");
    } finally {
      busy = false;
    }
  }, 30_000).unref();
}
