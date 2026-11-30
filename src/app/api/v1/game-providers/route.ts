import { connection } from "next/server";
import { memberApiAccess, providerPayload } from "@/server/member-api";
import { listGameProducts } from "@/server/services/game-products";

/**
 * The game providers, for the member site's server (never a browser): names, switches and logos.
 * The proxy leaves /api/ alone, so the shared key (MEMBER_API_KEY) is checked here.
 */
export async function GET(request: Request) {
  await connection();
  const reply = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const access = memberApiAccess(process.env.MEMBER_API_KEY, request.headers.get("authorization"));
  if (access === "off") return reply(404, { error: "not_found" });
  if (access === "denied") return reply(401, { error: "unauthorized" });
  try {
    const listed = await listGameProducts();
    return listed ? reply(200, { providers: providerPayload(listed.rows) }) : reply(503, { error: "unavailable" });
  } catch (error) {
    console.error("[member-api] game providers failed:", error instanceof Error ? error.message : error);
    return reply(503, { error: "unavailable" });
  }
}
