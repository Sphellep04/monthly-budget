import { describe, expect, it } from "vitest";
import { toLocalISODate } from "./localDate";

describe("toLocalISODate", () => {
  it("uses the device's calendar day, whatever its time zone", () => {
    expect(toLocalISODate(new Date(2026, 11, 1, 0, 0))).toBe("2026-12-01");
    expect(toLocalISODate(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });
});
