import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { fetchUserMemberships, fetchUserProfile, setUserMemberships } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export const dynamic = "force-dynamic";

async function authenticatedProfile() {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const profile = await fetchUserProfile(userId);
  if (!isAccountProfileReady(profile)) {
    return { response: NextResponse.json({ error: "PROFILE_SETUP_REQUIRED" }, { status: 403 }) };
  }
  return { userId };
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await authenticatedProfile();
    if ("response" in authResult) return authResult.response;
    const limited = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "community-memberships", authResult.userId);
    if (limited) return limited;
    const communityIds = await fetchUserMemberships(authResult.userId);
    return NextResponse.json({ community_ids: communityIds }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/communities/memberships error:", error);
    return NextResponse.json({ error: "Could not load your communities." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await authenticatedProfile();
    if ("response" in authResult) return authResult.response;
    const limited = await rateLimitRequest(req, "USER_WRITE_LIMITER", "community-memberships", authResult.userId);
    if (limited) return limited;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as { community_ids?: unknown };
    if (!Array.isArray(body?.community_ids) || body.community_ids.length > 50 ||
        body.community_ids.some((id) => typeof id !== "string" || !id.trim() || id.length > 80)) {
      return NextResponse.json({ error: "Choose up to 50 valid communities." }, { status: 400 });
    }
    const communityIds = await setUserMemberships(authResult.userId, body.community_ids);
    return NextResponse.json({ community_ids: communityIds }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    if (error instanceof Error && error.message === "One or more communities do not exist.") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("PUT /api/communities/memberships error:", error);
    return NextResponse.json({ error: "Could not save your communities." }, { status: 500 });
  }
}
