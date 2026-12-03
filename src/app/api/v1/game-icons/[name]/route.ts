import { connection } from "next/server";
import { readGameIcon } from "@/server/game-icons";
import { memberApiAccess } from "@/server/member-api";

const refuse = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** A provider icon file for the member site's server, with the same key as GET /api/v1/game-providers. */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  await connection();
  const access = memberApiAccess(process.env.MEMBER_API_KEY, request.headers.get("authorization"));
  if (access !== "ok") return refuse(access === "off" ? 404 : 401);
  const bytes = await readGameIcon((await params).name);
  if (!bytes) return refuse(404);
  return new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });
}
