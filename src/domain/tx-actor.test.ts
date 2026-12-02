import { expect, test } from "vitest";
import { txActor } from "./tx-actor";

test("a staff movement names the staff member", () => {
  expect(txActor("adjust", 3, "somchai")).toEqual({ by: "staff", name: "somchai" });
  expect(txActor("deposit", 3, "somchai")).toEqual({ by: "staff", name: "somchai" });
});

test("a staff id with no matching record is still staff, never the member or the system", () => {
  expect(txActor("adjust", 99, null)).toEqual({ by: "staff", name: "#99" });
});

test("without staff, the member's own actions are the member's", () => {
  for (const type of ["bet", "withdraw", "cashback_claim", "aff_transfer", "voucher", "game"]) expect(txActor(type, null, null)).toEqual({ by: "member" });
});

test("everything else without staff is the system", () => {
  for (const type of ["win", "refund", "deposit", "cashback_earn", "aff_earn", "debt_repay"]) expect(txActor(type, null, null)).toEqual({ by: "system" });
});
