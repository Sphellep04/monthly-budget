import { describe, expect, it } from "vitest";
import { extractReceiptItems, sumItems } from "./receiptItems";

describe("extractReceiptItems", () => {
  it("lists what was bought and stops at the total", () => {
    const items = extractReceiptItems(
      "DEMO PHARMACY\nTel 061 234 567\n6001234567890 TOOTHPASTE 10OML 34.99 A\nShampoo N$89,95\nSUBTOTAL 124.94\nVAT 15% 16.30\nTOTAL 124.94\nCASH 200.00\nCHANGE 75.06",
    );
    expect(items).toEqual([
      { name: "Toothpaste 100ml", cents: 3499 },
      { name: "Shampoo", cents: 8995 },
    ]);
    expect(sumItems(items)).toBe(12494);
  });

  it("joins a quantity line to the name above it", () => {
    expect(extractReceiptItems("BREAD WHITE\n2 x 15.99 31.98")).toEqual([
      { name: "Bread White", cents: 3198 },
    ]);
    expect(extractReceiptItems("BANANAS 0.845 kg @ 24.99 21.12")).toEqual([
      { name: "Bananas", cents: 2112 },
    ]);
  });

  it("takes discounts off", () => {
    expect(
      extractReceiptItems(
        "MILK 2L 39.99\nSUBTOTAL 39.99\nLOYALTY DISCOUNT 5.00-\nTOTAL 34.99",
      )[1],
    ).toEqual({ name: "Loyalty Discount", cents: -500 });
  });

  it("finds nothing in text without prices", () => {
    expect(extractReceiptItems("Thank you\n6001234567890")).toEqual([]);
  });
});
