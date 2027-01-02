/**
 * Moves an open app onto a new version. A release replaces the files of the
 * one before it, so a page that stays open on the old one can't load the
 * parts it hasn't used yet, such as the picture reader.
 */

const RELOADED_AT = "budgetwise-reloaded-at";
const JUST_OPENED_MS = 8000;

/** True when reloading would throw away something being typed or checked. */
const isBusy = () =>
  !!document.querySelector("[role=dialog]") ||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");

export function keepUpToDate(): void {
  const { serviceWorker } = navigator;
  const openedAt = Date.now();
  let isOld = false;

  // A part is missing, so this page is from an older version. Once only: if
  // it's still missing after a reload, something else is wrong.
  window.addEventListener("vite:preloadError", () => {
    isOld = true;
    try {
      const last = Number(sessionStorage.getItem(RELOADED_AT));
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    } catch {
      return;
    }
    if (!isBusy()) window.location.reload();
  });

  if (!serviceWorker) return;

  // Nothing to replace on the very first visit.
  if (serviceWorker.controller) {
    serviceWorker.addEventListener("controllerchange", () => {
      isOld = true;
      const justOpened = Date.now() - openedAt < JUST_OPENED_MS;
      if ((justOpened || document.hidden) && !isBusy())
        window.location.reload();
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (isOld) {
      if (!isBusy()) window.location.reload();
      return;
    }
    // An app kept open for days only hears of a new version when it asks.
    if (!document.hidden) {
      serviceWorker
        .getRegistration()
        .then((r) => r?.update())
        .catch(() => {});
    }
  });
}
