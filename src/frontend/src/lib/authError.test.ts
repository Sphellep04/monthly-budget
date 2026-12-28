import { expect, it } from "vitest";
import { authErrorMessage } from "./authError";

it("explains an unreachable server instead of 'Load failed'", () => {
  for (const message of ["Load failed", "Failed to fetch"]) {
    expect(authErrorMessage({ message }, true)).toMatch(/may be paused/);
    expect(authErrorMessage({ message }, false)).toMatch(/offline/);
  }
});

it("leaves other messages alone", () => {
  expect(authErrorMessage({ message: "Invalid login credentials" }, true)).toBe(
    "Invalid login credentials",
  );
  expect(authErrorMessage(null, true)).toBeNull();
});
