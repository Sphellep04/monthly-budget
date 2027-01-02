import type { ReceiptItem } from "../types";
import { DEFAULT_MERCHANT_RULES, mentions } from "./autoCategorize";
import { extractDate } from "./transactionParser";

/** Makes sense of the text on a receipt: what was bought, and for how much. */

/** Undoes the misreadings that matter for prices. */
const clean = (line: string) =>
  line
    .trim()
    // "R1 499.00" is often read as "RI 499.00" or "Rl 499.00".
    .replace(/\b(R|N\s?\$)\s?[Il|](?=\s?\d{3}[.,])/g, "$11")
    .replace(/\bN\s?S(?=\s?\d)/g, "N$");

// The price ends the line, maybe followed by a VAT letter or a star.
const PRICE =
  /(-)?\s?(?:N\s?\$|R)?\s?(-)?(?<![x×\d])(\d{1,3}(?:[, ]\d{3})+|\d+)[.,]\s?(\d{2})(-)?\s*[A-Za-z*#»%]{0,2}$/;
const QUANTITY = /\b\d+(?:[.,]\d+)?\s*(?:kg)?\s*[x@]\s*(?:N\s?\$|R)?\s*\d/i;
const TOTAL =
  /\b(?:sub\s?-?total|total|amount due|balance due|to pay|amount payable)\b/i;
/** A total with its name half covered, or how the card was charged. */
const AFTER_ITEMS =
  /^\W*tot|\b(?:payment|purchase|stand alone|auth|aid)\b|va[t7]?\)/i;
const SUBTOTAL = /\bsub\s?-?total\b/i;
const NOT_AN_ITEM =
  /\b(?:vat|tax|cash|card|change|tender(?:ed)?|visa|mastercard|debit|credit|rounding|points|balance|saved|you save|items?\s*:?\s*\d|slip|invoice|till|tel)\b/i;
const DISCOUNT = /\b(?:discount|promo(?:tion)?|less|saving|special)\b/i;

/** "COLGATE TOOTHPASTE 100ML" reads better as "Colgate Toothpaste 100ml". */
function tidyName(raw: string): string {
  const name = raw
    .replace(/^\W+/, "")
    // Stock codes in front, and a quantity of one behind.
    .replace(/^(?:\d{5,}\s+)+/, "")
    .replace(/\s+[x×¥%w]\s?[1Ilt]$/i, "")
    .replace(/\bN\s?\$\s*$/, "")
    .replace(/[\s.:_*-]+$/, "")
    // "100ML" is often read as "10OML".
    .replace(/(?<=\d)o(?=o?(?:ml|g|kg|l)\b|\d)/gi, "0")
    .replace(/\s+/g, " ")
    .trim();
  // Mostly capitals still counts, as one letter is easily misread.
  const small = name.replace(/[^a-z]/g, "").length;
  return small <= letters(name) * 0.15
    ? name.toLowerCase().replace(/(^|[\s/(-])([a-z])/g, (m) => m.toUpperCase())
    : name;
}

const letters = (text: string) => text.replace(/[^a-z]/gi, "").length;

export function extractReceiptItems(text: string): ReceiptItem[] {
  const items: ReceiptItem[] = [];
  let pending = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (!line) continue;
    if (TOTAL.test(line) || AFTER_ITEMS.test(line)) {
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
    if (!/[a-z]{3}/i.test(name) || cents === 0) continue;
    const isMinus = isDiscount || !!(price[1] || price[2] || price[5]);
    items.push({ name, cents: isMinus ? -cents : cents });
  }
  return items;
}

export const sumItems = (items: ReceiptItem[]) =>
  items.reduce((sum, i) => sum + i.cents, 0);

/** Prices with cents, so barcodes and phone numbers are never taken for one. */
const PRICES = /(?<![\d.,x×])(\d{1,3}(?:[, ]\d{3})+|\d+)[.,] ?(\d{2})(?!\d)/g;
const pricesIn = (line: string) =>
  Array.from(line.matchAll(PRICES), (m) =>
    Number(m[1].replace(/\D/g, "") + m[2]),
  ).filter((cents) => cents > 0);

const IS_TOTAL =
  /\b(?:total|amount due|balance due|to pay|amount payable)\b|va[t7]?\)/i;
const IS_CARD_PAYMENT =
  /\b(?:payment|purchase|alone|visa|mastercard|debit card)\b/i;
const NOT_THE_TOTAL =
  /\b(?:sub\s?-?total|sav(?:ed|ings?)|discount|items?|units|change|cash|tender(?:ed)?)\b/i;

/** What the bank's machine prints. It lists nothing that was bought. */
const isCardSlip = (text: string) =>
  /customer copy|approved|auth code/i.test(text);

/** How often each figure is printed as the total, or as paid by card. */
function totalVotes(texts: string[]): Map<number, number> {
  const votes = new Map<number, number>();
  const vote = (cents: number | undefined, weight: number) => {
    if (cents) votes.set(cents, (votes.get(cents) ?? 0) + weight);
  };
  for (const text of texts) {
    const lines = text.split(/\r?\n/).map(clean);
    for (const [i, line] of lines.entries()) {
      if (NOT_THE_TOTAL.test(line)) continue;
      const isTotal =
        IS_TOTAL.test(line) &&
        // "VAT total 16.30" isn't what was paid; "Total (incl VAT)" is.
        !(/\b(?:vat|tax)\b/i.test(line) && !/inc|\)/i.test(line));
      if (!isTotal && !IS_CARD_PAYMENT.test(line)) continue;
      if (isCardSlip(text)) {
        // The till slip often shows behind it, so only the bank's own N$
        // figure counts. A thumb can cover the cents of the total.
        const own = line.match(
          /N\$\s?(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:[.,]\s?(\d{2}))?(?!\d)/,
        );
        const whole = own?.[1].replace(/\D/g, "") ?? "";
        if (own?.[2] || (isTotal && whole.length > 1))
          vote(Number(whole + (own?.[2] ?? "00")), isTotal ? 1.1 : 1);
        continue;
      }
      // The VAT can be printed on the same line, in front of the total.
      const cents =
        pricesIn(line).pop() ??
        // The figure can be on the line under its name.
        (isTotal ? pricesIn(lines[i + 1] ?? "").pop() : undefined);
      vote(cents, isTotal ? 1.1 : 1);
    }
  }
  return votes;
}

/** A shop the app knows by name, or the name on a bank's card slip. */
function findShop(texts: string[]): string | null {
  const text = texts.join("\n").toLowerCase();
  const top = texts
    .map((t) => t.split(/\r?\n/).slice(0, 8).join("\n"))
    .join("\n")
    .toLowerCase();
  const known = Object.keys(DEFAULT_MERCHANT_RULES).find(
    (shop) =>
      shop !== "total" &&
      // Short names, like Spar or Model, could also be part of an item.
      mentions(shop.length > 5 ? text : top, shop),
  );
  if (known) return tidyName(known.toUpperCase());
  const slip = texts.join("\n").match(/^\W*S \d{3,5} ([A-Z][A-Z &'-]{3,})/m);
  return slip ? tidyName(slip[1]) : null;
}

export interface ReceiptReading {
  totalCents: number | null;
  items: ReceiptItem[];
  /** Which of the texts the items came from. */
  from: number;
  /** True when the items add up to a total that's printed on the receipt. */
  addsUp: boolean;
  date: string | null;
  shop: string | null;
}

/**
 * Combines several readings of one purchase: the same photo read in different
 * ways, or a till slip and its card slip. A total that the items add up to is
 * trusted most, then the figure that was read most often.
 */
export function readReceiptText(
  texts: string[],
  today: string,
): ReceiptReading {
  const votes = totalVotes(texts);
  const lists = texts.map((t) => (isCardSlip(t) ? [] : extractReceiptItems(t)));
  const dates = texts
    .map((t) => extractDate(t.replace(/\s+/g, " ")))
    .filter((d): d is string => !!d && d <= today);
  const shared = { date: dates[0] ?? null, shop: findShop(texts) };

  const ranked = [...votes].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let best: { items: ReceiptItem[]; from: number; total: number } | null = null;
  for (const [from, list] of lists.entries()) {
    // Lines under the last item can look like more of them, so the list is
    // also right when only its first part adds up.
    for (let n = list.length; n > 0; n--) {
      const items = list.slice(0, n);
      const total = sumItems(items);
      // One item is a weak match, so it has to be the likeliest total too.
      if (!votes.has(total) || (n === 1 && total !== ranked[0][0])) continue;
      if (!best || items.length > best.items.length)
        best = { items, from, total };
      break;
    }
  }
  if (best) {
    return {
      ...shared,
      totalCents: best.total,
      items: best.items,
      from: best.from,
      addsUp: true,
    };
  }

  // A discount line is small and often creased. If the items are over by an
  // amount that's printed on the slip, that was the discount.
  const printed = new Set(
    texts.filter((t) => !isCardSlip(t)).flatMap((t) => pricesIn(clean(t))),
  );
  const [likeliest] = ranked;
  for (const [from, items] of lists.entries()) {
    if (!likeliest || likeliest[1] < 2) break;
    const over = sumItems(items) - likeliest[0];
    if (items.length < 2 || over <= 0 || over > likeliest[0] * 0.3) continue;
    if (!printed.has(over) || items.some((i) => i.cents === over)) continue;
    return {
      ...shared,
      totalCents: likeliest[0],
      items: [...items, { name: "Discount", cents: -over }],
      from,
      addsUp: true,
    };
  }

  const loose = texts
    .filter((t) => !isCardSlip(t))
    .flatMap((t) => t.split(/\r?\n/).map(clean))
    .filter((l) => !NOT_THE_TOTAL.test(l))
    .flatMap(pricesIn);
  const totalCents =
    ranked[0]?.[0] ?? (loose.length > 0 ? Math.max(...loose) : null);
  const gap = (items: ReceiptItem[]) =>
    Math.abs(sumItems(items) - (totalCents ?? 0));
  const from = lists.reduce(
    (pick, list, i) =>
      list.length > 0 && (pick < 0 || gap(list) < gap(lists[pick])) ? i : pick,
    -1,
  );
  return {
    ...shared,
    totalCents,
    items: from < 0 ? [] : lists[from],
    from: Math.max(from, 0),
    addsUp: false,
  };
}

/** Tells a receipt or card slip from a bank message. */
export const looksLikeReceipt = (texts: string[]) =>
  /\b(?:vat|till|cashier|customer copy|invoice|slip|sub\s?-?total|change|receipt)\b/i.test(
    texts.join("\n"),
  );
