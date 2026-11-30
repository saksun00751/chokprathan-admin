import { connection } from "next/server";
import { ambReady } from "@/server/amb";
import { LAUNCH_STATUS, launchAccess, parseLaunch } from "@/server/launch-api";
import { clientInfo } from "@/server/request";
import { launchForMember } from "@/server/services/game-launch";

/**
 * A game URL, for the member site's server only. The proxy leaves /api/ alone, so this route checks
 * the caller itself: a listed address (MEMBER_API_IPS) holding MEMBER_LAUNCH_KEY.
 */
export async function POST(request: Request) {
  await connection();
  const reply = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const { ip } = await clientInfo();
  const access = launchAccess(
    { launchKey: process.env.MEMBER_LAUNCH_KEY, readKey: process.env.MEMBER_API_KEY, ips: process.env.MEMBER_API_IPS, ambReady: ambReady() },
    request.headers.get("authorization"),
    ip,
  );
  if (access === "off") return reply(404, { error: "not_found" });
  if (access !== "ok") {
    console.warn(`[game-launch] refused (${access}) from ${ip ?? "unknown address"}`);
    return reply(access === "forbidden" ? 403 : 401, { error: access });
  }
  const text = await request.text();
  let parsed: unknown = null;
  try {
    parsed = text.length <= 2_048 ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  const wanted = parseLaunch(parsed);
  if (!wanted) return reply(400, { error: "invalid" });
  try {
    const r = await launchForMember(wanted);
    console.info(`[game-launch] user ${wanted.userId} ${wanted.productId}: ${r.ok ? "ok" : r.error}`);
    return r.ok ? reply(200, { url: r.url }) : reply(LAUNCH_STATUS[r.error], { error: r.error });
  } catch (error) {
    console.error("[game-launch] failed:", error instanceof Error ? error.message : error);
    return reply(502, { error: "failed" });
  }
}
