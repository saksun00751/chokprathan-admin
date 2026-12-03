import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { iconName, isIconName } from "@/domain/game-icon";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/i18n/server", () => ({ errorsT: async () => ({ upload: { empty: "empty", tooBig: "tooBig", type: "type", tooSmall: "tooSmall", notSquare: "notSquare" } }) }));
const { gameIconDir, readGameIcon, saveGameIcon } = await import("./game-icons");
const { GET } = await import("@/app/api/v1/game-icons/[name]/route");

const KEY = "k".repeat(32);
const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 4, background: "#123456" } }).png().toBuffer();
let root = "";

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "icons-"));
  process.env.UPLOAD_DIR = root;
  process.env.MEMBER_API_KEY = KEY;
});
afterAll(async () => {
  delete process.env.UPLOAD_DIR;
  delete process.env.MEMBER_API_KEY;
  await rm(root, { recursive: true, force: true });
});

describe("icon names", () => {
  test("carry the provider id and fit the column", () => {
    expect(iconName("CQ9_LIVECASINO", "0a1b2c3d")).toBe("icon-cq9-livecasino-0a1b2c3d.webp");
    const long = iconName("A".repeat(40), "0a1b2c3d");
    expect([isIconName(long), long.length <= 40]).toEqual([true, true]);
    expect(isIconName(iconName("1UP_SPIN", "ffffffff"))).toBe(true);
  });
  test.each(["../icon-a-0a1b2c3d.webp", "icon-../../x-0a1b2c3d.webp", "icon-a-0a1b2c3d.png", "game-0a1b2c3d.webp"])("refuses %s", (n) => expect(isIconName(n)).toBe(false));
});

describe("the icon folder", () => {
  test("saves a picture a pixel off square, no larger than 256, and reads it back", async () => {
    const saved = await saveGameIcon(await png(512, 514), "PGSOFT");
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.name).toMatch(/^icon-pgsoft-[0-9a-f]{8}\.webp$/);
    expect(Math.max(saved.width, saved.height)).toBe(256);
    expect(gameIconDir()).toBe(path.join(root, "game-icons"));
    expect(await readdir(gameIconDir())).toEqual([saved.name]);
    expect((await readGameIcon(saved.name))?.length).toBe(saved.size);

    const url = `http://x/api/v1/game-icons/${saved.name}`;
    const call = (name: string, authorization?: string) =>
      GET(new Request(url, { headers: authorization ? { authorization } : {} }), { params: Promise.resolve({ name }) });
    const ok = await call(saved.name, `Bearer ${KEY}`);
    expect([ok.status, ok.headers.get("content-type")]).toEqual([200, "image/webp"]);
    expect((await call(saved.name)).status).toBe(401);
    expect((await call("icon-none-0a1b2c3d.webp", `Bearer ${KEY}`)).status).toBe(404);
  });
  test("refuses small pictures and non-pictures", async () => {
    expect(await saveGameIcon(await png(32, 32), "A")).toEqual({ ok: false, error: "tooSmall" });
    expect(await saveGameIcon(new TextEncoder().encode("<svg/>"), "A")).toEqual({ ok: false, error: "type" });
  });
  test("reads nothing outside the folder", async () => {
    await writeFile(path.join(root, "secret.webp"), "no");
    expect(await readGameIcon("../secret.webp")).toBeNull();
  });
});
