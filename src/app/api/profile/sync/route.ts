import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { upsertUserProfile } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "profile-sync", userId);
    if (rateLimitResponse) return rateLimitResponse;

    let email = "";
    let fullName = `User_${userId.slice(-4)}`;
    let avatarUrl: string | undefined = undefined;

    try {
      const user = await currentUser();
      if (user) {
        email = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || "";
        fullName = `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username || fullName;
        avatarUrl = user.imageUrl || undefined;
      }
    } catch (e) {
      console.warn("currentUser() failed, proceeding with auth userId:", e);
    }

    if (!email) {
      return NextResponse.json({ error: "An email address is required." }, { status: 400 });
    }

    // 1. Sync User Profile in D1
    const profile = await upsertUserProfile({
      id: userId,
      email,
      full_name: fullName,
      avatar_url: avatarUrl,
    });

    return NextResponse.json({
      success: true,
      profile,
      profileComplete: isAccountProfileReady(profile),
    });
  } catch (error: unknown) {
    console.error("POST /api/profile/sync error:", error);
    return NextResponse.json({ error: "Failed to sync user profile" }, { status: 500 });
  }
}
