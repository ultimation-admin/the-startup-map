import { NextRequest, NextResponse } from "next/server";
import { d1Query, d1Execute } from "@/lib/d1";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { auth } from "@clerk/nextjs/server";

export async function GET(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }
    const { userId } = await auth();
    const limited = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "admin-users", userId || undefined);
    if (limited) return limited;

    const cursor = req.nextUrl.searchParams.get("cursor");
    const separator = cursor?.indexOf("|") ?? -1;
    const cursorDate = separator > 0 ? cursor!.slice(0, separator) : "";
    const cursorId = separator > 0 ? cursor!.slice(separator + 1).slice(0, 100) : "";
    const rows = cursorDate && cursorId && Number.isFinite(Date.parse(cursorDate))
      ? await d1Query("SELECT id, full_name, email, role, created_at FROM profiles WHERE (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?", [cursorDate, cursorDate, cursorId, 51])
      : await d1Query("SELECT id, full_name, email, role, created_at FROM profiles ORDER BY created_at DESC, id DESC LIMIT ?", [51]);
    const users = rows.slice(0, 50);
    const last = users[users.length - 1] as Record<string, unknown> | undefined;
    return NextResponse.json({
      users,
      has_more: rows.length > 50,
      next_cursor: rows.length > 50 && last ? `${String(last.created_at)}|${String(last.id)}` : null,
    });
  } catch (error) {
    console.error("GET /api/admin/users error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "admin-user-role", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { id, role } = body;
    if (typeof id !== "string" || !id || id.length > 128 ||
        typeof role !== "string" || !["user", "moderator", "admin"].includes(role)) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    const result = await d1Execute("UPDATE profiles SET role = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?", [role, id]);
    if (!result.changes) return NextResponse.json({ error: "User not found" }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/admin/users error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
