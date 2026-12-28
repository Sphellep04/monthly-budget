import { expect, describe as group, it } from "vitest";
import {
  StatementError,
  type TextPiece,
  describe,
  parseFnbStatement,
  statementFacts,
} from "./bankStatement";

// Made-up transactions, laid out where FNB Namibia puts its columns.
type Row = [string, string, string, string, string, string?];

function page(rows: Row[], head: TextPiece[] = []): TextPiece[] {
  const at = (text: string, edge: number, y: number): TextPiece => ({
    text,
    x: edge - 20,
    y,
    width: 20,
  });
  const table: TextPiece[] = [
    { text: "Date", x: 16, y: 450, width: 16 },
    { text: "Amount", x: 437, y: 449, width: 28 },
    { text: "Balance", x: 499, y: 449, width: 28 },
  ];
  rows.forEach(([date, text, reference, amount, balance, charge], i) => {
    const y = 430 - i * 10;
    table.push({ text: date, x: 12, y, width: 21 });
    if (text) table.push({ text, x: 38, y, width: 80 });
    if (reference) table.push({ text: reference, x: 309, y, width: 60 });
    table.push(at(amount, amount.endsWith("Cr") ? 480 : 473, y));
    table.push(at(balance, balance.endsWith("Cr") ? 544 : 536, y));
    if (charge) table.push(at(charge, 581, y));
  });
  return [...head, ...table];
}

const head = (opening: string, closing: string, period: string) => [
  { text: "www.fnbnamibia.com.na", x: 409, y: 693, width: 84 },
  { text: `Statement Period : ${period}`, x: 382, y: 560, width: 199 },
  { text: "Opening Balance", x: 20, y: 526, width: 59 },
  { text: opening, x: 180, y: 526, width: 40 },
  { text: "Closing Balance", x: 20, y: 517, width: 56 },
  { text: closing, x: 180, y: 517, width: 40 },
];

const sample = () =>
  parseFnbStatement([
    page(
      [
        [
          "03 Mar",
          "Pos Purchase Shoprite 1234 Katut",
          "1111*2222 02 Mar",
          "150.00",
          "850.00Cr",
        ],
        ["03 Mar", "", "", "19.50", "830.50Cr"],
        ["05 Mar", "Atm Cash 0123", "1111*2222", "900.00", "69.50", "15.00"],
      ],
      head("1,000.00 Cr", "9,880.50 Cr", "28 February 2026 to 31 March 2026"),
    ),
    page([
      ["25 Mar", "Fnb Ob Pmt Salaries March", "", "10,000.00Cr", "9,930.50Cr"],
      [
        "26 Mar",
        "Pay 2 Cell Debit P2c 264811234567",
        "Me",
        "50.00",
        "9,880.50Cr",
        "5.10",
      ],
    ]),
  ]);

group("parseFnbStatement", () => {
  it("reads every line across pages and checks the total", () => {
    const s = sample();
    expect(s.lines).toHaveLength(5);
    expect(s.addsUp).toBe(true);
    expect([s.start, s.end]).toEqual(["2026-02-28", "2026-03-31"]);
    expect(s.lines[0]).toMatchObject({
      posted: "2026-03-03",
      date: "2026-03-02",
      label: "Shoprite Katut",
      amountCents: 15000n,
      direction: "out",
    });
    expect(s.lines[3]).toMatchObject({
      label: "Salary",
      direction: "in",
      amountCents: 1000000n,
    });
  });

  it("calls a line without a name a bank fee", () => {
    expect(sample().lines[1]).toMatchObject({ kind: "fee", label: "Bank fee" });
  });

  it("reads a balance without Cr as overdrawn", () => {
    expect(sample().lines[2].balanceCents).toBe(-6950n);
    expect(statementFacts(sample())).toMatchObject({
      lowest: { cents: -6950n, date: "2026-03-05" },
      chargesCents: 2010n,
      cardIsFree: true,
    });
  });

  it("notices when a line is missing", () => {
    const s = parseFnbStatement([
      page(
        [["03 Mar", "Pos Purchase X", "", "10.00", "90.00Cr"]],
        head("100.00 Cr", "80.00 Cr", "28 February 2026 to 31 March 2026"),
      ),
    ]);
    expect(s.addsUp).toBe(false);
  });

  it("puts December and January in the right years", () => {
    const s = parseFnbStatement([
      page(
        [
          ["31 Dec", "Pos Purchase X", "1*2 30 Dec", "10.00", "90.00Cr"],
          ["02 Jan", "Pos Purchase X", "1*2 31 Dec", "10.00", "80.00Cr"],
        ],
        head("100.00 Cr", "80.00 Cr", "30 December 2026 to 30 January 2027"),
      ),
    ]);
    // The second stays in January so each month matches the statement.
    expect(s.lines.map((l) => l.date)).toEqual(["2026-12-30", "2027-01-02"]);
  });

  it("explains files it can't read", () => {
    expect(() => parseFnbStatement([[]])).toThrow(/scan/);
    expect(() =>
      parseFnbStatement([[{ text: "Other bank", x: 0, y: 0, width: 1 }]]),
    ).toThrow(StatementError);
  });
});

group("describe", () => {
  it.each([
    ["Pos Purchase 59.00 Yango", "out", "Yango", "purchase"],
    ["Pos Purchase Somestore020707", "out", "Somestore", "purchase"],
    ["Card Cashback Cashb Spar", "out", "Cashback at Spar", "cash"],
    [
      "Send Money Dr Send 264811234567",
      "out",
      "Send Money to 081 123 4567",
      "person",
    ],
    [
      "Airtime Topup Airtime 264811234567",
      "out",
      "Airtime 081 123 4567",
      "airtime",
    ],
    ["Fnb App Transfer To Savings", "out", "Transfer To Savings", "transfer"],
    ["Transaction Duty", "out", "Transaction Duty", "fee"],
    ["Pay 2 Cell Credit A Friend", "in", "From A Friend", "income"],
    ["Credit Int Paid From", "in", "Interest", "income"],
  ] as const)("%s", (raw, direction, label, kind) => {
    expect(describe(raw, direction)).toEqual({ label, kind });
  });
});
