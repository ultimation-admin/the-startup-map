import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { fetchUserProfile, upsertUserProfile, updateUserProfile } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import type { UserProfile } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "profile", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const { searchParams } = new URL(req.url);
    const user_id = searchParams.get("user_id");

    if (!user_id) {
      return NextResponse.json({ error: "user_id is required" }, { status: 400 });
    }

    const profile = await fetchUserProfile(user_id);
    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const isSelf = Boolean(userId && userId === user_id);
    const isAdmin = userId ? await isAuthorizedAdmin(req) : false;

    const sanitizedProfile = (isSelf || isAdmin)
      ? profile
      : {
          id: profile.id,
          username: profile.username,
          profile_type: profile.profile_type,
          full_name: profile.full_name,
          avatar_url: profile.avatar_url,
          headline: profile.headline,
          bio: profile.bio,
          website: profile.website,
          twitter_url: profile.twitter_url,
          linkedin_url: profile.linkedin_url,
          created_at: profile.created_at,
        };

    return NextResponse.json({ profile: sanitizedProfile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("GET /api/profile error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}


export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "profile-sync", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userEmail = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || "";
    if (!userEmail) return NextResponse.json({ error: "An email address is required." }, { status: 400 });
    const profile = await upsertUserProfile({
      id: user.id,
      email: userEmail,
      full_name: [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || undefined,
      avatar_url: user.imageUrl || undefined,
    });

    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    console.error("POST /api/profile error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "profile-update", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 32 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid profile changes." }, { status: 400 });
    }
    const allowedLimits: Record<string, number> = {
      full_name: 80, avatar_url: 2048, phone_number: 40, headline: 120,
      bio: 500, website: 2048, twitter_url: 2048, linkedin_url: 2048,
    };
    const updates: Record<string, string | null> = {};
    for (const [field, maxLength] of Object.entries(allowedLimits)) {
      if (!(field in body)) continue;
      const value = (body as Record<string, unknown>)[field];
      if (field === "full_name" && (typeof value !== "string" || !value.trim())) {
        return NextResponse.json({ error: "Name cannot be empty." }, { status: 400 });
      }
      if (value !== null && (typeof value !== "string" || value.length > maxLength)) {
        return NextResponse.json({ error: `Invalid ${field} value.` }, { status: 400 });
      }
      updates[field] = typeof value === "string" ? value.trim() : null;
    }
    for (const field of ["website", "twitter_url", "linkedin_url"] as const) {
      const value = updates[field];
      if (value) {
        try {
          const parsed = new URL(value);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
        } catch {
          return NextResponse.json({ error: `${field} must use http or https.` }, { status: 400 });
        }
      }
    }

    const profile = await updateUserProfile(userId, updates as Partial<UserProfile>);

    return NextResponse.json({ profile }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("PATCH /api/profile error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
