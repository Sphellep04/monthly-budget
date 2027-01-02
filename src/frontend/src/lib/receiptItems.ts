import type { ReceiptItem } from "../types";

/** What was bought, read from the text of a receipt. */

// The price ends the line, maybe followed by a VAT letter or a star.
const PRICE =
  /(-)?\s?(?:N\s?\$|R)?\s?(-)?(\d{1,3}(?:[, ]\d{3})+|\d+)[.,]\s?(\d{2})(-)?\s*[A-Z*#]{0,2}$/;
const QUANTITY = /\b\d+(?:[.,]\d+)?\s*(?:kg)?\s*[x@]\s*(?:N\s?\$|R)?\s*\d/i;
const TOTAL =
  /\b(?:sub\s?-?total|total|amount due|balance due|to pay|amount payable)\b/i;
const SUBTOTAL = /\bsub\s?-?total\b/i;
const NOT_AN_ITEM =
  /\b(?:vat|tax|cash|card|change|tender(?:ed)?|visa|mastercard|debit|credit|rounding|points|balance|saved|you save|items?\s*:?\s*\d|slip|invoice|till|tel)\b/i;
const DISCOUNT = /\b(?:discount|promo(?:tion)?|less|saving|special)\b/i;

/** "COLGATE TOOTHPASTE 100ML" reads better as "Colgate Toothpaste 100ml". */
function tidyName(raw: string): string {
  const name = raw
    .replace(/^\W+/, "")
    .replace(/^\d{5,}\s*/, "")
    .replace(/\bN\s?\$\s*$/, "")
    .replace(/[\s.:_*-]+$/, "")
    // "100ML" is often read as "10OML".
    .replace(/(?<=\d)o(?=o?(?:ml|g|kg|l)\b|\d)/gi, "0")
    .replace(/\s+/g, " ")
    .trim();
  return name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m) => m.toUpperCase())
    : name;
}

const letters = (text: string) => text.replace(/[^a-z]/gi, "").length;

export function extractReceiptItems(text: string): ReceiptItem[] {
  const items: ReceiptItem[] = [];
  let pending = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (TOTAL.test(line)) {
      // Discounts can come between the subtotal and the total.
      if (SUBTOTAL.test(line)) {
        pending = "";
        continue;
      }
      if (items.length > 0) break;
      continue;
    }
    const price = line.match(PRICE);
    if (!price || price.index == null) {
      pending = letters(line) >= 3 && !NOT_AN_ITEM.test(line) ? line : "";
      continue;
    }
    const before = line.slice(0, price.index);
    const isDiscount = DISCOUNT.test(before);
    if (!isDiscount && NOT_AN_ITEM.test(before)) {
      pending = "";
      continue;
    }
    // "2 x 24.99   49.98" belongs to the name on the line above it.
    const quantity = before.match(QUANTITY);
    const own = tidyName(quantity ? before.slice(0, quantity.index) : before);
    const name = letters(own) >= 2 ? own : tidyName(pending);
    pending = "";
    const cents = Number(price[3].replace(/\D/g, "") + price[4]);
    if (letters(name) < 2 || cents === 0) continue;
    const isMinus = isDiscount || !!(price[1] || price[2] || price[5]);
    items.push({ name, cents: isMinus ? -cents : cents });
  }
  return items;
}

export const sumItems = (items: ReceiptItem[]) =>
  items.reduce((sum, i) => sum + i.cents, 0);
