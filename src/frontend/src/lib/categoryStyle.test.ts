import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../types";
import { CATEGORY_COLORS, artFor, suggestColor } from "./categoryStyle";

describe("suggestColor", () => {
  it("has a different colour for every built-in category", () => {
    expect(new Set(CATEGORIES.map((c) => suggestColor(c))).size).toBe(
      CATEGORIES.length,
    );
  });

  it("moves on to a free colour when the category's own is taken", () => {
    const own = CATEGORY_COLORS.Utilities;
    const next = suggestColor("Utilities", [own.toLowerCase()]);
    expect(next).not.toBe(own);
  });
});

describe("artFor", () => {
  it("goes by the budget's name before its category", () => {
    expect(artFor("Phone and data", "Utilities")).toBe("phone");
    expect(artFor("Water", "Utilities")).toBe("bulb");
    expect(artFor("Flat rent", "Other")).toBe("house");
  });

  it("only matches whole words", () => {
    expect(artFor("Carpet", "Shopping")).toBe("shop");
    expect(artFor("Current", "Education")).toBe("books");
  });

  it("falls back to a plain box for custom categories", () => {
    expect(artFor("Braai fund", "Weekend")).toBe("box3");
  });
});
