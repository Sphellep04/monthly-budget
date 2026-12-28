import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useUpcomingBills } from "./useBudget";

const NOTIFICATIONS_KEY = "budgetwise-notifications-enabled";

export function getNotificationsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(NOTIFICATIONS_KEY) === "true";
}

export function setNotificationsEnabled(enabled: boolean) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(NOTIFICATIONS_KEY, String(enabled));
}

export function getNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "denied";
  }
  if (Notification.permission !== "default") {
    return Notification.permission;
  }
  return Notification.requestPermission();
}

/**
 * Phones only allow notifications through the service worker: calling
 * `new Notification()` there throws. Falls back to a message in the app.
 */
async function showReminder(title: string, body: string): Promise<void> {
  try {
    if (getNotificationPermission() === "granted") {
      const options = { body, icon: "/BudgetWise-Logo.png" };
      const worker = await navigator.serviceWorker?.getRegistration();
      if (worker) await worker.showNotification(title, options);
      else new Notification(title, options);
      return;
    }
  } catch {
    // Fall through to the in-app message.
  }
  toast.warning(title, { description: body, duration: 8000 });
}

/** Checks for unpaid bills due within 3 days and surfaces one reminder per app load. */
export function useBillReminders() {
  const { data: bills = [] } = useUpcomingBills(3);
  const notifiedRef = useRef(false);

  useEffect(() => {
    if (notifiedRef.current) return;
    if (!getNotificationsEnabled()) return;
    if (bills.length === 0) return;
    notifiedRef.current = true;

    const overdue = bills.filter((b) => b.daysUntilDue < 0).length;
    const dueSoon = bills.length - overdue;
    const title = overdue > 0 ? "You have overdue bills" : "Bills due soon";
    const parts: string[] = [];
    if (overdue > 0) parts.push(`${overdue} overdue`);
    if (dueSoon > 0) parts.push(`${dueSoon} due within 3 days`);
    const body = parts.join(", ");

    showReminder(title, body);
  }, [bills]);
}
