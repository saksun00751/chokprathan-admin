import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectImageType } from "@/domain/banner";
import { iconName, isIconName } from "@/domain/game-icon";
import { errorsT } from "@/i18n/server";
import { compressImage } from "@/server/images";

/**
 * Provider icons are files in the project folder (`uploads/game-icons`, or under UPLOAD_DIR), not in
 * the database: back them up with the server. The member site fetches them through this app's API.
 */
export const gameIconDir = () => path.join(process.env.UPLOAD_DIR?.trim() || path.join(/*turbopackIgnore: true*/ process.cwd(), "uploads"), "game-icons");

const MAX_BYTES = 2 * 1024 * 1024;

export async function saveGameIcon(
  bytes: Uint8Array,
  productId: string,
): Promise<{ ok: true; name: string; width: number; height: number; size: number } | { ok: false; error: string }> {
  const e = (await errorsT()).upload;
  if (bytes.length === 0) return { ok: false, error: e.empty };
  if (bytes.length > MAX_BYTES) return { ok: false, error: e.tooBig };
  if (!detectImageType(bytes)) return { ok: false, error: e.type };
  const image = await compressImage(bytes, "gameIcon");
  if (!image.ok) return { ok: false, error: { corrupt: e.type, tooSmall: e.tooSmall, notSquare: e.notSquare }[image.reason] };
  const name = iconName(productId, randomBytes(4).toString("hex"));
  const dir = gameIconDir();
  await mkdir(dir, { recursive: true });
  // Renamed into place, so no reader sees half a file.
  const part = path.join(dir, `${name}.part`);
  await writeFile(part, image.bytes);
  await rename(part, path.join(dir, name));
  return { ok: true, name, width: image.width, height: image.height, size: image.bytes.length };
}

/** null for a name of any other shape, or a file that is not there. */
export async function readGameIcon(name: string): Promise<Buffer | null> {
  if (!isIconName(name)) return null;
  try {
    return await readFile(path.join(gameIconDir(), name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
