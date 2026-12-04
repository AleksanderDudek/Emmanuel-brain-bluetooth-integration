/**
 * Where writing to the author goes, and whether the supporters' Discord is open (DESIGN.md §21).  Both come from the
 * build (the repository's Actions variables RELAY_URL and DISCORD_SUPPORTERS, relay/README.md): until the relay is
 * deployed the app shows no form at all, rather than a button that cannot deliver.
 *
 * In debug mode (`?debug`) `relay=<url>` and `discord=1|0` override them, for the smoke test and local work.
 */
declare const __BUILD__: string;

/** The build's short commit (CI) or its date: told to the author with a bug report, if the sender agrees. */
export const BUILD: string = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

const debugParams = (): URLSearchParams | null => {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search);
  return q.has('debug') ? q : null;
};

const env = (): Record<string, string | undefined> => (import.meta.env ?? {}) as Record<string, string | undefined>;

/** The relay's POST address, '' when there is none. */
export function relayUrl(): string {
  return debugParams()?.get('relay') ?? env().VITE_RELAY_URL ?? '';
}

/** The supporters' Discord is set up (its invite waits in the coffee jars' thank-you messages). */
export function supportersDiscord(): boolean {
  const d = debugParams()?.get('discord');
  if (d != null) return d === '1';
  return env().VITE_DISCORD_SUPPORTERS === '1';
}
