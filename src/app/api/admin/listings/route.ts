import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { upsertUserProfile } from "@/lib/db";
import { d1Batch, d1Query, d1QueryFirst } from "@/lib/d1";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }
    const { userId } = await auth();
    const readLimited = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "admin-listings", userId || undefined);
    if (readLimited) return readLimited;

    const params = req.nextUrl.searchParams;
    const status = params.get("status") || "all";
    const query = (params.get("q") || "").trim().slice(0, 100).toLowerCase();
    const cursor = params.get("cursor");
    const separator = cursor?.indexOf("|") ?? -1;
    const cursorDate = separator > 0 ? cursor!.slice(0, separator) : "";
    const cursorId = separator > 0 ? cursor!.slice(separator + 1).slice(0, 100) : "";
    const conditions: string[] = [];
    const queryParams: unknown[] = [];
    if (["draft", "pending", "verified", "rejected"].includes(status)) {
      conditions.push("review_state = ?");
      queryParams.push(status);
    }
    if (query) {
      conditions.push("(LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(sector) LIKE ?)");
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      queryParams.push(pattern, pattern, pattern);
    }
    if (cursorDate && cursorId && Number.isFinite(Date.parse(cursorDate))) {
      conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
      queryParams.push(cursorDate, cursorDate, cursorId);
    }
    queryParams.push(51);
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const [rows, countRows] = await Promise.all([
      d1Query<Record<string, unknown>>(
        `SELECT id, owner_id, type, name, slug, city, sector, review_state, created_at FROM listings ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
        queryParams
      ),
      cursorDate || query
        ? Promise.resolve([])
        : d1Query<Record<string, number>>(
            "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN review_state = 'pending' THEN 1 ELSE 0 END), 0) AS pending, COALESCE(SUM(CASE WHEN review_state = 'verified' THEN 1 ELSE 0 END), 0) AS verified, COALESCE(SUM(CASE WHEN review_state = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected FROM listings"
          ),
    ]);
    const listings = rows.slice(0, 50);
    const last = listings[listings.length - 1];
    return NextResponse.json({
      listings,
      counts: countRows[0] || null,
      has_more: rows.length > 50,
      next_cursor: rows.length > 50 && last ? `${String(last.created_at)}|${String(last.id)}` : null,
    });
  } catch (error) {
    console.error("GET /api/admin/listings error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }

    const { userId } = await auth();
    const user = await currentUser();
    if (!userId || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "listing-moderation", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { id, state, reason } = body;

    if (typeof id !== "string" || id.length > 128 ||
        typeof state !== "string" || !["pending", "verified", "rejected", "draft"].includes(state) ||
        (reason !== undefined && (typeof reason !== "string" || reason.length > 500))) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const listing = await d1QueryFirst<{ review_state: string }>(
      "SELECT review_state FROM listings WHERE id = ?",
      [id]
    );
    if (!listing) return NextResponse.json({ error: "Listing not found" }, { status: 404 });

    const email = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || "";
    if (!email) return NextResponse.json({ error: "Admin account email is unavailable." }, { status: 400 });
    await upsertUserProfile({
      id: userId,
      email,
      full_name: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || undefined,
      avatar_url: user.imageUrl || undefined,
    });

    await d1Batch([
      {
        sql: "UPDATE listings SET review_state = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
        params: [state, id],
      },
      {
        sql: `INSERT INTO moderation_logs (id, listing_id, moderator_id, previous_state, new_state, reason)
              VALUES (?, ?, ?, ?, ?, ?)`,
        params: [crypto.randomUUID(), id, userId, listing.review_state, state, typeof reason === "string" && reason.trim() ? reason.trim() : `Status changed to ${state}`],
      },
    ]);

    return NextResponse.json({ success: true, previous_state: listing.review_state, state });
  } catch (error) {
    console.error("PATCH /api/admin/listings error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
