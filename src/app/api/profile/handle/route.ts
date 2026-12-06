import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { isProfileUsernameAvailable } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";

const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rateLimitResponse = await rateLimitRequest(request, "PUBLIC_READ_LIMITER", "profile-handle", userId);
  if (rateLimitResponse) return rateLimitResponse;

  const username = (request.nextUrl.searchParams.get("username") || "").trim().toLowerCase();
  if (!HANDLE_PATTERN.test(username)) {
    return NextResponse.json({ valid: false, available: false });
  }
  try {
    return NextResponse.json({ valid: true, available: await isProfileUsernameAvailable(username, userId) });
  } catch (error) {
    console.error("GET /api/profile/handle error:", error);
    return NextResponse.json({ error: "Could not check username availability." }, { status: 500 });
  }
}
