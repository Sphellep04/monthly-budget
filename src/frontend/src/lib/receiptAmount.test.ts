import { describe, expect, it } from "vitest";
import { extractReceiptTotal } from "./receiptAmount";

describe("extractReceiptTotal", () => {
  it("reads totals of N$1,000 and more", () => {
    expect(extractReceiptTotal("TOTAL N$1500.00")).toBe("1500.00");
    expect(extractReceiptTotal("TOTAL 1 500.00")).toBe("1500.00");
    expect(extractReceiptTotal("TOTAL 1,234.56")).toBe("1234.56");
  });

  it("uses the total, not the cash handed over", () => {
    expect(
      extractReceiptTotal(
        "MILK 24.99\nBREAK 15.00\nSUBTOTAL 39.99\nTOTAL 39.99\nCASH 200.00\nCHANGE 160.01",
      ),
    ).toBe("39.99");
  });

  it("reads a total printed on the next line", () => {
    expect(extractReceiptTotal("Total\n89,50\nCash 100,00")).toBe("89.50");
  });

  it("ignores barcodes and phone numbers", () => {
    expect(
      extractReceiptTotal("Tel 061 234 567\n6001234567890\nBREAD 15.99"),
    ).toBe("15.99");
    expect(extractReceiptTotal("6001234567890")).toBeNull();
  });
});
