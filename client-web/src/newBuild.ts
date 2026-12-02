// Whether the server has a newer page than the one running. The glasses can keep a page open for
// days (Resume, and phone sessions that reconnect by themselves), so after an update it went on
// with the old one: a new button "wasn't there" (2026-12-02). The bundle's name carries its hash,
// so comparing names is enough.

const WAIT_MS = 2000;

/** The page's own script in an index.html ("/assets/index-CdBsj-OB.js"), or null. */
export function bundleOf(html: string): string | null {
  return /<script[^>]*\ssrc="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1] ?? null;
}

/** True only when the server surely serves another build; any doubt (offline, an error, slow) is no. */
export async function newerBuildWaits(): Promise<boolean> {
  const running = document.querySelector('script[src*="/assets/"]')?.getAttribute('src');
  if (!running) return false;
  try {
    const response = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
    const served = response.ok ? bundleOf(await response.text()) : null;
    return served !== null && served !== running;
  } catch {
    return false;
  }
}
