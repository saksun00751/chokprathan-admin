import { expect, test } from "vitest";
import { cleanAdjustInput, signedAdjust } from "./member-adjust";

test("the add/deduct switch decides the sign", () => {
  expect(signedAdjust("credit", "add", "500")).toBe(500);
  expect(signedAdjust("credit", "deduct", "500")).toBe(-500);
  expect(signedAdjust("points", "deduct", "10")).toBe(-10);
});

test("credit takes satang, points are whole numbers", () => {
  expect(signedAdjust("credit", "add", "12.50")).toBe(12.5);
  expect(signedAdjust("points", "add", "1.5")).toBeNull();
});

test("nothing, zero, and unreadable amounts cannot be saved", () => {
  for (const text of ["", "0", "0.00", ".", "1.2.3", "-5", "1.234"]) expect(signedAdjust("credit", "add", text)).toBeNull();
});

test("typing keeps digits only, plus a decimal point for credit", () => {
  expect(cleanAdjustInput("credit", "-1,000.5a")).toBe("1000.5");
  expect(cleanAdjustInput("points", "-1,000.5")).toBe("10005");
});
