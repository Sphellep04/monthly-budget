/**
 * YYYY-MM-DD for the device's own calendar day. Date.toISOString() gives the
 * UTC day instead, which in Namibia (UTC+2) is still yesterday until 02:00
 * and turns "midnight on the 1st" into the last day of the previous month.
 */
export function toLocalISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
