import { describe, expect, it } from "vitest";
import {
  extractReceiptItems,
  looksLikeReceipt,
  readReceiptText,
  sumItems,
} from "./receiptText";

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

const read = (...texts: string[]) => readReceiptText(texts, "2027-01-02");
const total = (...texts: string[]) => read(...texts).totalCents;

describe("the total", () => {
  it("reads N$1,000 and more, however it's written", () => {
    expect(total("TOTAL N$1500.00")).toBe(150000);
    expect(total("TOTAL 1 500.00")).toBe(150000);
    expect(total("TOTAL 1,234.56")).toBe(123456);
    expect(total("Sale total (includes R65.22 VAT) RI 500.00")).toBe(150000);
  });
  it("uses the total, not the cash handed over or what was saved", () => {
    expect(
      total(
        "MILK 24.99\nBREAD 15.00\nSUBTOTAL 39.99\nTOTAL 39.99\nCASH 200.00\nCHANGE 160.01",
      ),
    ).toBe(3999);
    expect(total("Total Saved: R99.90\nSale total R50.00")).toBe(5000);
    expect(total("Total\n89,50\nCash 100,00")).toBe(8950);
  });
  it("ignores barcodes and phone numbers", () => {
    expect(total("Tel 061 234 567\n6001234567890\nBREAD 15.99")).toBe(1599);
    expect(total("6001234567890")).toBeNull();
  });
  it("reads a card slip with the cents covered, and lists no items", () => {
    expect(
      read(
        "S 1234 DEMO MALL\n02-01-2027 12:20\nCustomer Copy\nApproved\nAID: 0001 R99.00\nTotal: NS 1250",
      ),
    ).toMatchObject({
      totalCents: 125000,
      items: [],
      date: "2027-01-02",
      shop: "Demo Mall",
    });
  });
});

describe("a receipt with stock codes above each name", () => {
  const slip = (figure: string) =>
    `CLICKS\nSKU Line Colour Size Total\n11110501 111105 32 NAVY.\nDEMO SCENT EDP x1 R39.95x\n11118401 111184 32 100ML\nDEMO PERFUME x1 R1 210.00\n2024 01 DEMO SCENT -R9.95\nTot? 79.95\nSale total (includes R161.74 VAT) ${figure}\nPayment Stand Alone SP ${figure}\nChange R0.00`;

  it("reads names, prices and the discount", () => {
    const reading = read(slip("R1 240.00"));
    expect(reading).toMatchObject({
      totalCents: 124000,
      addsUp: true,
      shop: "Clicks",
    });
    expect(reading.items).toEqual([
      { name: "Demo Scent Edp", cents: 3995 },
      { name: "Demo Perfume", cents: 121000 },
      { name: "2024 01 Demo Scent", cents: -995 },
    ]);
  });
  it("trusts the total the items add up to over a misread one", () => {
    const reading = read(slip("R1 940.00"), "Total : N$ 1240.00");
    expect(reading).toMatchObject({
      totalCents: 124000,
      addsUp: true,
      from: 0,
    });
  });
});

it("tells a receipt from a bank message", () => {
  expect(looksLikeReceipt(["Your cashier was"])).toBe(true);
  expect(looksLikeReceipt(["FNB: N$150.00 paid from cheque at SHOP"])).toBe(
    false,
  );
});

it("works out a discount that couldn't be read", () => {
  const slip = `SHOES BLACK x1 R100.00
SOCKS ¥1 R50.00
PROMO SHOES -R1O
Total 10.00
(incl. 18.26 VAT) R140.00
Stand Alone R140.00`;
  const reading = readReceiptText([slip], "2027-01-02");
  expect(reading.totalCents).toBe(14000);
  expect(reading.addsUp).toBe(true);
  expect(reading.items).toEqual([
    { name: "Shoes Black", cents: 10000 },
    { name: "Socks", cents: 5000 },
    { name: "Discount", cents: -1000 },
  ]);
});

it("takes no items from a card slip with a till slip behind it", () => {
  const slip = `CUSTOMER COPY
APPROVED
Rrn: 0024 39.95
Purchase N$ 140.00
Total: N$ 140`;
  const reading = readReceiptText([slip], "2027-01-02");
  expect(reading.totalCents).toBe(14000);
  expect(reading.items).toEqual([]);
});
