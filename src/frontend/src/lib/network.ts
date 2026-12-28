/**
 * True when a request never got an answer. Browsers word it differently:
 * "Load failed" (Safari), "Failed to fetch" (Chrome), "NetworkError when..."
 * (Firefox). Supabase passes the wording on, but not the error's type.
 */
export function isConnectionError(message: string): boolean {
  return /load failed|failed to fetch|fetch failed|networkerror|network connection was lost/i.test(
    message,
  );
}
