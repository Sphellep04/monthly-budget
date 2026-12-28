import { describe, expect, it } from "vitest";
import { parseTransactionText } from "./transactionParser";

describe("parseTransactionText", () => {
  it("extracts an N$-prefixed amount, a slash date, and a merchant after 'at'", () => {
    const result = parseTransactionText(
      "FNB: Your acc was debited with N$150.00 at SHOPRITE WINDHOEK on 03/09/2026. Avail bal N$2,450.32",
    );
    expect(result.amountCents).toBe(15000n);
    expect(result.date).toBe("2026-09-03");
    expect(result.merchant).toBe("SHOPRITE WINDHOEK");
  });

  it("extracts a Rand-prefixed amount", () => {
    const result = parseTransactionText(
      "Purchase of R85.50 at ENGEN on 03-09-2026",
    );
    expect(result.amountCents).toBe(8550n);
  });

  it("handles a thousands-separated amount", () => {
    const result = parseTransactionText(
      "Debit of N$1,234.56 at TAKEALOT on 03/09/2026",
    );
    expect(result.amountCents).toBe(123456n);
  });

  it("falls back to an amount near a transaction verb when there's no currency symbol", () => {
    const result = parseTransactionText(
      "Amt: 320.00 debited from your account",
    );
    expect(result.amountCents).toBe(32000n);
  });

  it("recognises a withdrawal amount without a currency symbol", () => {
    const result = parseTransactionText("Withdrawal of 500.00 at ATM");
    expect(result.amountCents).toBe(50000n);
  });

  it("recognises a POS amount without a currency symbol", () => {
    const result = parseTransactionText("POS purchase 99.90 approved");
    expect(result.amountCents).toBe(9990n);
  });

  it("extracts a worded date", () => {
    const result = parseTransactionText(
      "Purchase of N$45.00 at SPAR on 03 Sep 2026",
    );
    expect(result.date).toBe("2026-09-03");
  });

  it("returns nulls for text with nothing recognizable", () => {
    const result = parseTransactionText("hello there, how are you?");
    expect(result.amountCents).toBeNull();
    expect(result.date).toBeNull();
    expect(result.merchant).toBeNull();
  });

  it.each([
    ["Purchase N$1500.00 at SHOPRITE", 150000n],
    ["N$12500.50 paid", 1250050n],
    ["N$1,500.00 at PEP", 150000n],
    ["N$1 500.00 at PEP", 150000n],
    ["N$1500,00 at PEP", 150000n],
    ["Purchase of NAD 45.5 at SPAR", 4550n],
    ["FNB: N$2300 paid", 230000n],
    ["N$80 123456 ref", 8000n],
  ])("reads the full amount in %j", (text, cents) => {
    expect(parseTransactionText(text).amountCents).toBe(cents);
  });

  it("doesn't take the r of another word for rand", () => {
    expect(
      parseTransactionText("Transfer 4432 N$80.00 to savings").amountCents,
    ).toBe(8000n);
  });

  it("skips the available balance", () => {
    expect(
      parseTransactionText("Avail bal: N$5000.00. Purchase N$80.00 at PEP")
        .amountCents,
    ).toBe(8000n);
  });
});
