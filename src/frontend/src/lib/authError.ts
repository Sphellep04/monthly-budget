/**
 * Browsers describe an unreachable server as "Load failed" (Safari), "Failed
 * to fetch" (Chrome) or "NetworkError ..." (Firefox), which reads like a wrong
 * password to anyone who isn't a developer.
 */
export function authErrorMessage(
  error: { name?: string; message: string } | null,
  online: boolean = navigator.onLine,
): string | null {
  if (!error) return null;
  const unreachable =
    error.name === "AuthRetryableFetchError" ||
    /load failed|failed to fetch|networkerror/i.test(error.message);
  if (!unreachable) return error.message;
  return online
    ? "Can't reach the BudgetWise database. It may be paused: check the project in Supabase, then try again."
    : "You're offline. Connect to the internet and try again.";
}
