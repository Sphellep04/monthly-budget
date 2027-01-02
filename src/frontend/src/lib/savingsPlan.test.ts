import { describe, expect, it } from "vitest";
import {
  type SavingsPlan,
  activePlan,
  looksLikeSavings,
  planStatus,
  saveDates,
} from "./savingsPlan";

const plan = (over: Partial<SavingsPlan> = {}): SavingsPlan => ({
  id: "p",
  owner: "me",
  name: "Savings",
  targetCents: 1_200_000n,
  savedCents: 0n,
  color: "#000",
  createdAt: 0n,
  savePercent: 10,
  startDate: "2027-01-26",
  targetDate: "2027-12-31",
  ...over,
});
const salary = (date: string, rand = 10_000, source = "Salary") => ({
  date,
  source,
  amountCents: BigInt(rand * 100),
});

describe("saveDates", () => {
  it("gives the same day every month up to the target date", () => {
    const dates = saveDates("2027-01-26", "2027-12-31");
    expect(dates).toHaveLength(12);
    expect(dates[11]).toBe("2027-12-26");
  });
  it("uses the last day of a short month, and crosses a year", () => {
    expect(saveDates("2026-12-31", "2027-03-31")).toEqual([
      "2026-12-31",
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ]);
  });
});

describe("planStatus", () => {
  it("has nothing to move before the first day", () => {
    const s = planStatus(plan(), [salary("2026-12-25")], "2027-01-25");
    expect(s).toMatchObject({
      amountCents: 100_000,
      behindCents: 0,
      nextDate: "2027-01-26",
      saves: 12,
      forecastCents: 1_200_000,
    });
  });

  it("asks for that month's share on the day, until it's moved", () => {
    const pay = [salary("2026-12-25"), salary("2027-01-25", 12_345)];
    expect(planStatus(plan(), pay, "2027-01-26").behindCents).toBe(124_000);
    const moved = plan({ savedCents: 124_000n });
    expect(planStatus(moved, pay, "2027-01-27")).toMatchObject({
      behindCents: 0,
      nextDate: "2027-02-26",
    });
  });

  it("spreads a missed month over the paydays left", () => {
    const s = planStatus(
      plan({ savedCents: 100_000n }),
      [salary("2027-01-25")],
      "2027-03-26",
    );
    expect(s.behindCents).toBe(200_000);
    // N$11 000 left, over today and nine more.
    expect(s.neededCents).toBe(110_000);
    expect(s.neededPercent).toBe(11);
  });

  it("ignores other income, and a salary that hasn't arrived", () => {
    const pay = [
      salary("2026-12-25"),
      salary("2027-01-03", 50_000, "From a friend"),
      salary("2027-01-25", 99_000),
    ];
    expect(planStatus(plan(), pay, "2027-01-10").salaryCents).toBe(1_000_000);
  });

  it("splits evenly when there's no salary yet", () => {
    const s = planStatus(plan(), [], "2027-01-10");
    expect(s).toMatchObject({ amountCents: 100_000, neededPercent: null });
  });

  it("never expects more than the target", () => {
    const s = planStatus(
      plan({ savePercent: 50, savedCents: 1_200_000n }),
      [salary("2027-01-25")],
      "2027-12-27",
    );
    expect(s).toMatchObject({ behindCents: 0, nextDate: null });
  });
});

it("only a goal with a share and dates is a plan", () => {
  expect(activePlan([plan({ savePercent: undefined })])).toBeNull();
  expect(activePlan([plan({ completedAt: 1n })])).toBeNull();
  expect(activePlan([plan()])?.id).toBe("p");
});

it("knows a transfer to savings by its wording", () => {
  expect(looksLikeSavings("Transfer To Savings Pocket")).toBe(true);
  expect(looksLikeSavings("Transfer To E-Call")).toBe(true);
  expect(looksLikeSavings("Transfer To Ecall Account")).toBe(true);
  expect(looksLikeSavings("Transfer To Cheque")).toBe(false);
});
