import { useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Delays a delete by `delayMs`, showing a toast with an Undo action. The item
 * should be hidden from the list immediately via `isPending(id)` so the delete
 * feels instant, while the actual mutation only fires if the user doesn't undo.
 * Leaving the app deletes it straight away, as the timer might never finish.
 */
export function useUndoableDelete<TId extends string | bigint>(
  onCommit: (id: TId) => void,
  delayMs = 5000,
) {
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  /** Stops the countdown for an item, keyed by its id. */
  const cancels = useRef(new Map<string, () => void>());

  function finish(key: string) {
    cancels.current.get(key)?.();
    cancels.current.delete(key);
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  function requestDelete(id: TId, label: string) {
    const key = id.toString();
    setPendingIds((prev) => new Set(prev).add(key));

    const toastId = toast(`${label} deleted`, {
      action: { label: "Undo", onClick: () => finish(key) },
      duration: delayMs,
    });
    const commit = () => {
      finish(key);
      onCommit(id);
    };
    const onHidden = () => {
      if (document.visibilityState !== "hidden") return;
      toast.dismiss(toastId);
      commit();
    };
    const timer = setTimeout(commit, delayMs);
    document.addEventListener("visibilitychange", onHidden);
    cancels.current.set(key, () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHidden);
    });
  }

  function isPending(id: TId): boolean {
    return pendingIds.has(id.toString());
  }

  return { requestDelete, isPending };
}
