import { describe, expect, it } from "vitest";
import { joinScreens, linesFromColumns } from "./screenshot";

const at = (text: string, top: number) => ({ text, top, bottom: top + 40 });
// A name, its date 60 below, and the amount in between on the right.
const screen = (rows: [string, string, string][]) =>
  linesFromColumns(
    [
      at("Previous 7 days", 0),
      ...rows.flatMap(([name, date], i) => [
        at(name, 200 + i * 220),
        at(date, 260 + i * 220),
      ]),
    ],
    rows.map(([, , amount], i) => at(amount, 228 + i * 220)),
    "2027-01-02",
  );

describe("screenshots of a transaction list", () => {
  it("reads the name, date, amount and direction", () => {
    const lines = screen([
      ["POS Purchase Demo Shop", "31 Dec 2026", "N$-1,245.50"],
      ["Salary Demo", "310ct 2026", "N$9 000.00"],
      ["Credit INT Paid To 99999999...", "30 Nov 2026", "N$-0.16"],
      ["Withholding Tax On Interest", "30 Nov 2026", "N$-0.01"],
    ]);
    expect(
      lines.map((l) => [l.label, l.date, l.direction, l.kind, l.amountCents]),
    ).toEqual([
      ["Demo Shop", "2026-12-31", "out", "purchase", 124550n],
      ["Salary", "2026-10-31", "in", "income", 900000n],
      ["Credit INT Paid To", "2026-11-30", "out", "transfer", 16n],
      ["Withholding Tax On Interest", "2026-11-30", "out", "fee", 1n],
    ]);
  });

  it("skips a row without a readable amount, or dated in the future", () => {
    expect(
      screen([
        ["Shop", "31 Dec 2026", "Sh"],
        ["Shop", "31 Dec 2028", "N$-5.00"],
      ]),
    ).toEqual([]);
  });

  it("joins two screens that overlap, in either order", () => {
    const a = screen([
      ["A", "31 Dec 2026", "N$-1.00"],
      ["B", "30 Dec 2026", "N$-2.00"],
    ]);
    const b = screen([
      ["B", "30 Dec 2026", "N$-2.00"],
      ["C", "29 Dec 2026", "N$-3.00"],
    ]);
    const labels = (s: typeof a) => s.map((l) => l.label).join("");
    expect(labels(joinScreens([a, b]))).toBe("ABC");
    expect(labels(joinScreens([b, a]))).toBe("ABC");
    expect(labels(joinScreens([a, a.slice(0, 1)]))).toBe("AB");
  });
});
