import { describe, expect, it } from "vitest";
import { fetchAllPages } from "./fetchAllPages";

function table(total: number, serverLimit: number, withCount: boolean) {
  const all = Array.from({ length: total }, (_, i) => i);
  let requests = 0;
  return {
    page: async (from: number, to: number) => {
      requests++;
      return {
        data: all.slice(from, Math.min(to + 1, from + serverLimit)),
        error: null,
        ...(withCount ? { count: total } : {}),
      };
    },
    requests: () => requests,
  };
}

describe("fetchAllPages", () => {
  it("reads past the 1,000 row limit, in order and without repeats", async () => {
    const t = table(2500, 1000, true);
    const rows = await fetchAllPages<number>(t.page);
    expect(rows).toEqual(Array.from({ length: 2500 }, (_, i) => i));
    expect(t.requests()).toBe(3);
  });

  it("copes with a lower server limit and with no count", async () => {
    expect(await fetchAllPages(table(1200, 500, true).page)).toHaveLength(1200);
    expect(await fetchAllPages(table(1200, 500, false).page)).toHaveLength(
      1200,
    );
  });

  it("throws rather than returning part of the data", async () => {
    await expect(
      fetchAllPages(async (from) =>
        from === 0
          ? { data: [1], error: null, count: 2 }
          : { data: null, error: { message: "timeout" } },
      ),
    ).rejects.toThrow("timeout");
  });
});
