import { Link } from "@tanstack/react-router";
import { useUpcomingBills } from "../hooks/useBudget";
import { artFor } from "../lib/categoryStyle";
import { formatMoney } from "../types";
import { Art } from "./Art";

function whenText(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  const date = new Date();
  date.setDate(date.getDate() + days);
  return days < 7
    ? date.toLocaleDateString("en-GB", { weekday: "long" })
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

export function NextBillCard() {
  const { data: bills } = useUpcomingBills(14);
  const next =
    bills && [...bills].sort((a, b) => a.daysUntilDue - b.daysUntilDue)[0];
  if (!next) return null;

  return (
    <Link
      to="/bills"
      className="relative flex items-center overflow-hidden rounded-3xl bg-[#E4EDFC] dark:bg-[#1B2A45] min-h-32 p-5 pr-40 transition hover:brightness-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span>
        <span className="block text-sm text-[#3C4B66] dark:text-[#C3D2EE]">
          {next.daysUntilDue < 0
            ? "Not marked as paid yet"
            : `Next bill, ${whenText(next.daysUntilDue)}`}
        </span>
        <span className="block font-display text-xl font-bold text-foreground tracking-tight mt-0.5">
          {next.name}
        </span>
        <span className="block text-lg font-semibold text-foreground tabular-nums">
          {formatMoney(next.amountCents)}
        </span>
      </span>
      <Art
        name={artFor(`${next.name} ${next.budgetName}`)}
        className="absolute right-3 top-1/2 -translate-y-1/2 w-32 h-32"
      />
    </Link>
  );
}
