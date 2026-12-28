import { expect, it } from "vitest";
import { isConnectionError } from "./network";

it.each([
  ["TypeError: Load failed", true],
  ["TypeError: Failed to fetch", true],
  ["NetworkError when attempting to fetch resource.", true],
  ["The network connection was lost.", true],
  ["violates foreign key constraint", false],
])("%s", (message, expected) => {
  expect(isConnectionError(message)).toBe(expected);
});
