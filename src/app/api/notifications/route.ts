import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { fetchUserNotifications, markUserNotificationsRead } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";

export async function GET(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const limited = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "notifications", user.id);
    if (limited) return limited;
    const notifications = await fetchUserNotifications(user.id);
    return NextResponse.json({ notifications, unread_count: notifications.filter((item) => !item.is_read).length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json({ error: "Unable to load activity" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const limited = await rateLimitRequest(req, "USER_WRITE_LIMITER", "notifications-read", user.id);
    if (limited) return limited;
    await markUserNotificationsRead(user.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json({ error: "Unable to update activity" }, { status: 500 });
  }
}
