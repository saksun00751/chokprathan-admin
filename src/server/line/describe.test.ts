import { describe, expect, test } from "vitest";
import { describeFailure, describeLibraryLog } from "./describe";

class LibraryError extends Error {
  constructor(
    public type: string,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = type;
  }
}

describe("a LINE failure written to the server log", () => {
  test("names the error, its message and LINE's code", () => {
    const text = describeFailure(new LibraryError("RequestError", "Request internal failed, getProfile", { code: "AUTHENTICATION_FAILED", reason: "not allowed" }));
    expect(text).toContain("RequestError: Request internal failed, getProfile");
    expect(text).toContain("code=AUTHENTICATION_FAILED");
    expect(text).toContain("reason=not allowed");
  });

  test("says where it happened", () => {
    expect(describeFailure(new Error("x"))).toMatch(/\n\s+at .*describe\.test\.ts:\d+/);
  });

  test("never shows tokens, ids, links or long codes", () => {
    const secrets = ["eyJhbGciOiJIUzI1NiJ9.eyJqdGkiOiJhYmMifQ.c2lnbmF0dXJl", "u0123456789abcdef0123456789abcdef", "https://line.me/R/au/q/SQ0123?secret=abc", "AbC+/dEf0123456789ghIJklMNopQR=="];
    const text = describeFailure(new LibraryError("X", `bad ${secrets.join(" ")}`, { reason: secrets[0], token: secrets[1] }));
    for (const s of secrets) expect(text).not.toContain(s);
    expect(text).not.toContain("secret=abc");
  });

  test("shows only the code and reason from the error's data", () => {
    expect(describeFailure(new LibraryError("X", "m", { pincode: "123456", authToken: "short" }))).not.toMatch(/123456|short/);
  });

  test("copes with a thrown value that is not an error", () => {
    expect(describeFailure("boom")).toBe("boom");
    expect(describeFailure(undefined)).toBe("undefined");
  });
});

describe("what the library says about receiving", () => {
  test.each(["LegyPusherError", "[PUSH] parse error: bad", "CONN died on PingId=3", "noop failed", "can't use PUSH for OpenChat:1"])("passes on %s", (type) => {
    expect(describeLibraryLog(type, {})).toContain(type.slice(0, 8));
  });

  test("adds the error behind it", () => {
    expect(describeLibraryLog("LegyPusherError", { error: new Error("socket closed") })).toContain("socket closed");
  });

  test("keeps quiet about ordinary traffic, which can carry messages and tokens", () => {
    for (const type of ["request", "response", "readThrift", "writeThrift", "sync_result", "_OnPushResponse"]) {
      expect(describeLibraryLog(type, { headers: { "x-line-access": "t" } })).toBeNull();
    }
  });

  test("masks anything long in the line itself", () => {
    expect(describeLibraryLog(`[PUSH] parse error: ${"a".repeat(40)}`, {})).not.toContain("a".repeat(24));
  });
});
