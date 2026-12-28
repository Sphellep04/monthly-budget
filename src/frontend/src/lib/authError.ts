import { isConnectionError } from "./network";

/** An unreachable server's own wording reads like a wrong password. */
export function authErrorMessage(
  error: { name?: string; message: string } | null,
  online: boolean = navigator.onLine,
): string | null {
  if (!error) return null;
  const unreachable =
    error.name === "AuthRetryableFetchError" ||
    isConnectionError(error.message);
  if (!unreachable) return error.message;
  return online
    ? "Can't reach the BudgetWise database. It may be paused: check the project in Supabase, then try again."
    : "You're offline. Connect to the internet and try again.";
}
