import { describe, expect, test } from "vitest";
import { open, seal, sessionKey } from "./crypto";

const key = sessionKey("ab".repeat(32))!;

describe("LINE session encryption", () => {
  test("a key is exactly 32 bytes written as hex", () => {
    expect(key).toHaveLength(32);
    for (const bad of [undefined, "", "ab".repeat(31), "zz".repeat(32), "ab".repeat(33)]) expect(sessionKey(bad)).toBeNull();
  });

  test("a sealed value opens again and does not show the text", () => {
    const sealed = seal(key, "token", "secret-ข้อความ");
    expect(sealed).not.toContain("secret");
    expect(open(key, "token", sealed)).toBe("secret-ข้อความ");
  });

  test("the same text seals differently each time", () => {
    expect(seal(key, "token", "x")).not.toBe(seal(key, "token", "x"));
  });

  test("another key, another name or an altered value does not open", () => {
    const sealed = seal(key, "token", "secret");
    expect(() => open(sessionKey("cd".repeat(32))!, "token", sealed)).toThrow();
    expect(() => open(key, "other", sealed)).toThrow();
    const bytes = Buffer.from(sealed, "base64");
    bytes[bytes.length - 1] ^= 1;
    expect(() => open(key, "token", bytes.toString("base64"))).toThrow();
  });
});
