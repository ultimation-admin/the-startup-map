import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import {
  completeUserProfileSetup,
  fetchUserProfile,
  isProfileUsernameAvailable,
} from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

function accountIdentity(user: NonNullable<Awaited<ReturnType<typeof currentUser>>>) {
  const email = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || "";
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return { email, fullName, avatarUrl: user.imageUrl || undefined };
}

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const rateLimitResponse = await rateLimitRequest(request, "PUBLIC_READ_LIMITER", "profile-setup", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const identity = accountIdentity(user);
    if (!identity.email) return NextResponse.json({ error: "An email address is required." }, { status: 400 });

    const profile = await fetchUserProfile(userId);
    return NextResponse.json({
      complete: isAccountProfileReady(profile),
      profile: {
        id: userId,
        full_name: profile?.full_name || identity.fullName,
        username: profile?.username || "",
        profile_type: profile?.profile_type || "person",
        avatar_url: profile?.avatar_url || identity.avatarUrl || "",
        headline: profile?.headline || "",
        bio: profile?.bio || "",
        website: profile?.website || "",
      },
    });
  } catch (error) {
    console.error("GET /api/profile/setup error:", error);
    return NextResponse.json({ error: "Could not load your profile setup." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let requestedUsername = "";
  let accountId = "";
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    accountId = userId;
    const rateLimitResponse = await rateLimitRequest(request, "USER_WRITE_LIMITER", "profile-setup", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const identity = accountIdentity(user);
    if (!identity.email) return NextResponse.json({ error: "An email address is required." }, { status: 400 });

    const parsedBody = await readJsonBody(request, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    requestedUsername = username;
    const profileType = body.profile_type;
    if (fullName.length < 1 || fullName.length > 80) {
      return NextResponse.json({ error: "Name must be between 1 and 80 characters." }, { status: 400 });
    }
    if (!HANDLE_PATTERN.test(username)) {
      return NextResponse.json({ error: "Use 3–30 letters, numbers, underscores, or hyphens for your username." }, { status: 400 });
    }
    if (profileType !== "person" && profileType !== "startup") {
      return NextResponse.json({ error: "Choose a person or startup profile." }, { status: 400 });
    }

    const headline = typeof body.headline === "string" ? body.headline.trim() : "";
    const bio = typeof body.bio === "string" ? body.bio.trim() : "";
    const website = typeof body.website === "string" ? body.website.trim() : "";
    if (headline.length > 120 || bio.length > 500) {
      return NextResponse.json({ error: "Headline or bio is too long." }, { status: 400 });
    }
    if (website) {
      try {
        const parsed = new URL(website);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error();
      } catch {
        return NextResponse.json({ error: "Enter a valid website URL, including https://." }, { status: 400 });
      }
    }

    if (!(await isProfileUsernameAvailable(username, userId))) {
      return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    }

    const profile = await completeUserProfileSetup({
      id: userId,
      email: identity.email,
      full_name: fullName,
      username,
      profile_type: profileType,
      avatar_url: identity.avatarUrl,
      headline: headline || undefined,
      bio: bio || undefined,
      website: website || undefined,
    });
    return NextResponse.json({ success: true, profile }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|constraint/i.test(message)) {
      const handleAvailable = requestedUsername
        ? await isProfileUsernameAvailable(requestedUsername, accountId || undefined)
        : true;
      return NextResponse.json(
        { error: handleAvailable ? "This email is already linked to another account." : "That username is already taken." },
        { status: 409 }
      );
    }
    console.error("POST /api/profile/setup error:", error);
    return NextResponse.json({ error: "Could not save your profile. Please try again." }, { status: 500 });
  }
}
