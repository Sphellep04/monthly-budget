import { describe, expect, it } from "vitest";
import { MENU, menuItemFor } from "./navigation";

describe("menuItemFor", () => {
  it("finds the group a page is in", () => {
    expect(menuItemFor("/")?.label).toBe("Home");
    expect(menuItemFor("/templates")?.label).toBe("Budgets");
    expect(menuItemFor("/budgets/12")?.label).toBe("Budgets");
    expect(menuItemFor("/income")?.label).toBe("Bills and income");
    expect(menuItemFor("/nowhere")).toBeUndefined();
  });

  it("lists every page once", () => {
    const pages = MENU.flatMap((item) => item.pages.map((p) => p.href));
    expect(new Set(pages).size).toBe(pages.length);
    expect(pages).toHaveLength(15);
  });
});
