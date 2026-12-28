/**
 * One colour and one picture per category, so a category looks the same on
 * Home, in its own page and in every chart.
 *
 * The first seven were picked and ordered so neighbours in a chart stay apart
 * for colour-blind readers too; charts still always name each colour in text.
 */
export const CATEGORY_COLORS: Record<string, string> = {
  Groceries: "#12A15F",
  Entertainment: "#7C4DEB",
  Utilities: "#0FA3B5",
  "Dining Out": "#E8562F",
  Housing: "#2F6FDE",
  Transportation: "#D99A00",
  Shopping: "#D6409F",
  Health: "#C42B45",
  Travel: "#0B6672",
  Education: "#8F5A24",
  Cash: "#6F8A1E",
  "Sent to people": "#B0578D",
  "Bank fees": "#3F4A8A",
  Other: "#5F7285",
};

export const BUDGET_COLORS = Object.values(CATEGORY_COLORS);

const FALLBACK_COLOR = CATEGORY_COLORS.Other;

/** The category's own colour, or the next free one if that's already in use. */
export function suggestColor(category: string, taken: string[] = []): string {
  const used = new Set(taken.map((c) => c.toUpperCase()));
  const own = CATEGORY_COLORS[category] ?? FALLBACK_COLOR;
  if (!used.has(own.toUpperCase())) return own;
  return BUDGET_COLORS.find((c) => !used.has(c.toUpperCase())) ?? own;
}

export type ArtName =
  | "bag"
  | "books"
  | "box3"
  | "bulb"
  | "cal"
  | "car"
  | "case"
  | "coins"
  | "dish"
  | "fun"
  | "glass"
  | "heart"
  | "house"
  | "idea"
  | "note"
  | "phone"
  | "receipt"
  | "shop"
  | "target"
  | "wallet";

const CATEGORY_ART: Record<string, ArtName> = {
  Groceries: "bag",
  Entertainment: "fun",
  Utilities: "bulb",
  "Dining Out": "dish",
  Housing: "house",
  Transportation: "car",
  Shopping: "shop",
  Health: "heart",
  Travel: "case",
  Education: "books",
  Cash: "coins",
  "Sent to people": "wallet",
  "Bank fees": "receipt",
};

/** Whole words only, so "Carpet" isn't a car and "Current" isn't rent. */
const NAME_ART: [RegExp, ArtName][] = [
  [/\b(phone|cell|data|airtime|internet|wi-?fi|mtc|telecom)\b/i, "phone"],
  [/\b(water|electricity|power|lights|municipality)\b/i, "bulb"],
  [/\b(rent|bond|mortgage|house|home)\b/i, "house"],
  [/\b(taxi|fuel|petrol|car|transport)\b/i, "car"],
  [/\b(savings?|investments?)\b/i, "coins"],
];

/** The budget's own name wins: "Phone and data" is a phone, not a light bulb. */
export function artFor(name = "", category = ""): ArtName {
  return (
    NAME_ART.find(([pattern]) => pattern.test(name))?.[1] ??
    CATEGORY_ART[category] ??
    "box3"
  );
}
