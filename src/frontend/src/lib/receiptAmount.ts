/** "1 500.00", "1,500.00", "1500.00" or "149,99" - always with cents. */
const PRICE = /(?<![\d.,])(\d{1,3}(?:[, ]\d{3})+|\d+)[.,](\d{2})(?![\d])/g;

function pricesIn(line: string): number[] {
  return Array.from(line.matchAll(PRICE), (m) =>
    Number(`${m[1].replace(/[, ]/g, "")}.${m[2]}`),
  ).filter((n) => n > 0);
}

/**
 * Best guess at a receipt's total from OCR text, as "149.99", or null. The
 * "Total" line wins, because cash tendered is often the largest number on a
 * receipt. Only numbers with cents count, so barcodes, phone and till numbers
 * are never mistaken for a price.
 */
export function extractReceiptTotal(text: string): string | null {
  const lines = text.split(/\r?\n/);
  const isTotal = (line: string) =>
    /\b(?:total|amount due|balance due)\b/i.test(line) &&
    !/\b(?:sub|vat|tax|sav(?:ed|ings?)|discount|items?)\b/i.test(line);
  const isPayment = (line: string) =>
    /\b(?:cash|tender(?:ed)?|change|paid)\b/i.test(line);

  const totals = lines.flatMap((line, i) => {
    if (!isTotal(line)) return [];
    const same = pricesIn(line);
    // OCR often puts the figure on the line below its label.
    return same.length > 0 ? same : pricesIn(lines[i + 1] ?? "");
  });
  const candidates =
    totals.length > 0
      ? totals
      : lines.filter((l) => !isPayment(l)).flatMap(pricesIn);
  return candidates.length > 0 ? Math.max(...candidates).toFixed(2) : null;
}
