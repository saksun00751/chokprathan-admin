import { describe, expect, test } from "vitest";
import { launchAccess, parseLaunch } from "./launch-api";

const KEY = "L".repeat(32);
const env = { launchKey: KEY, readKey: "R".repeat(32), ips: "10.0.0.5, ::1", ambReady: true };
const auth = `Bearer ${KEY}`;

describe("launchAccess", () => {
  test("is off unless fully set up", () => {
    for (const bad of [{ launchKey: "short" }, { launchKey: undefined }, { readKey: KEY }, { ips: " , " }, { ips: undefined }, { ambReady: false }])
      expect(launchAccess({ ...env, ...bad }, auth, "10.0.0.5")).toBe("off");
  });
  test("lets in only a listed address with the key", () => {
    expect(launchAccess(env, auth, "10.0.0.5")).toBe("ok");
    expect(launchAccess(env, auth, "::ffff:10.0.0.5")).toBe("ok");
    expect(launchAccess(env, auth, "::1")).toBe("ok");
    expect(launchAccess(env, auth, "10.0.0.6")).toBe("forbidden");
    expect(launchAccess(env, auth, null)).toBe("forbidden");
    expect(launchAccess(env, `Bearer ${env.readKey}`, "10.0.0.5")).toBe("denied");
    expect(launchAccess(env, null, "10.0.0.5")).toBe("denied");
  });
});

describe("parseLaunch", () => {
  const good = { userId: 7, productId: "PGSOFT", gameCode: "g1", mobile: true, language: "lo" };
  test("reads a good request, ignoring anything extra such as a return URL", () => {
    expect(parseLaunch({ ...good, callbackUrl: "https://evil.test" })).toEqual(good);
  });
  test.each([
    [null],
    [{ ...good, userId: 0 }],
    [{ ...good, userId: "7" }],
    [{ ...good, productId: "a b" }],
    [{ ...good, gameCode: "" }],
    [{ ...good, gameCode: "x".repeat(121) }],
    [{ ...good, mobile: "yes" }],
    [{ ...good, language: "fr" }],
  ])("refuses %j", (body) => expect(parseLaunch(body)).toBeNull());
});
