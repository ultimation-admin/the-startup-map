export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { createListing, fetchUserListings, upsertUserProfile } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { maskPhoneNumber } from "@/lib/security";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { getEdgeCachedResponse, storeEdgeCachedResponse } from "@/lib/edgeResponseCache";
import { ForbiddenDataAccessError, listDirectoryData } from "@/lib/server/dal/directory";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const ownerId = searchParams.get("owner_id") || searchParams.get("ownerId") || searchParams.get("user_id") || searchParams.get("userId") || undefined;
    const city = searchParams.get("city") || undefined;
    const type = searchParams.get("type") || undefined;
    const sector = searchParams.get("sector") || undefined;
    const stage = searchParams.get("stage") || undefined;
    const role = searchParams.get("role") || undefined;
    const vcStage = searchParams.get("vc_stage") || undefined;
    const vcType = searchParams.get("vc_type") || undefined;
    const query = searchParams.get("q") || undefined;
    const cursor = searchParams.get("cursor") || undefined;
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "250", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(500, Math.max(1, requestedLimit)) : 250;

    const { userId } = await auth();

    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "listings", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;

    const isPublicRequest = !ownerId && !userId;
    if (isPublicRequest) {
      const cachedResponse = await getEdgeCachedResponse(req, "public-listings-v1");
      if (cachedResponse) return cachedResponse;
    }

    const isAdmin = userId ? await isAuthorizedAdmin(req) : false;
    const listingPage = await listDirectoryData({
      actorId: userId,
      ownerId,
      filters: { city, type, sector, stage, role, vcStage, vcType, query, cursor, limit },
    });
    const listings = listingPage.listings;

    const sanitizedListings = listings.map((l) => {
      const isOwner = Boolean(userId && userId === l.owner_id);
      if (isOwner || isAdmin || !l.phone_number) {
        return l;
      }
      return {
        ...l,
        phone_number: maskPhoneNumber(l.phone_number),
      };
    });

    const response = NextResponse.json(
      {
        listings: sanitizedListings,
        has_more: listingPage.hasMore,
        next_cursor: listingPage.nextCursor,
      },
      {
        headers: {
      "Cache-Control": ownerId || userId || isAdmin
        ? "private, no-store"
        : "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
    if (isPublicRequest) {
      await storeEdgeCachedResponse(req, "public-listings-v1", response, 60);
    }
    return response;

  } catch (error) {
    if (error instanceof ForbiddenDataAccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error("GET /api/listings error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "listing-create", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsedBody = await readJsonBody(req, 32 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { name, type, city, sector, website, description, stage, logo_url, tweet_url, phone_number, latitude, longitude } = body;
    if (
      typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100 ||
      typeof type !== "string" || !["startup", "vc", "person"].includes(type) ||
      typeof city !== "string" || !city.trim() || city.trim().length > 120 ||
      typeof sector !== "string" || !sector.trim() || sector.trim().length > 100
    ) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const optionalTextFields = [website, description, stage, logo_url, tweet_url, phone_number];
    if (optionalTextFields.some((value) => value !== undefined && value !== null && typeof value !== "string")) {
      return NextResponse.json({ error: "Invalid listing fields." }, { status: 400 });
    }
    if ((description as string | undefined)?.length && (description as string).length > 4000) {
      return NextResponse.json({ error: "Description must be 4,000 characters or fewer." }, { status: 400 });
    }
    if ((phone_number as string | undefined)?.length && (phone_number as string).length > 40) {
      return NextResponse.json({ error: "Phone number is too long." }, { status: 400 });
    }
    for (const [field, value] of [["Website", website], ["Link", tweet_url]] as const) {
      if (typeof value === "string" && value.trim()) {
        try {
          const parsed = new URL(value.trim());
          if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
        } catch {
          return NextResponse.json({ error: `${field} must be a valid HTTP or HTTPS URL.` }, { status: 400 });
        }
      }
    }
    if ((latitude !== undefined && (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
        (longitude !== undefined && (typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180))) {
      return NextResponse.json({ error: "Coordinates are invalid." }, { status: 400 });
    }

    const userEmail = user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress || "";
    if (!userEmail) return NextResponse.json({ error: "Your account needs a verified email address." }, { status: 400 });
    await upsertUserProfile({
      id: user.id,
      email: userEmail,
      full_name: `${user.firstName || ""} ${user.lastName || ""}`.trim() || undefined,
      avatar_url: user.imageUrl || undefined,
    });

    // Enforce 1 Email = 1 Profile rule: Check if user already has an active profile
    const existingListings = await fetchUserListings(user.id);
    if (existingListings && existingListings.length > 0) {
      return NextResponse.json(
        { error: "A profile already exists for this email account.", listing: existingListings[0] },
        { status: 400 }
      );
    }

    const listing = await createListing(
      {
        name: name as string,
        type: type as "startup" | "vc" | "person",
        city: city as string,
        sector: sector as string,
        website: website as string | undefined,
        description: description as string | undefined,
        stage: stage as string | undefined,
        logo_url: logo_url as string | undefined,
        tweet_url: tweet_url as string | undefined,
        phone_number: phone_number as string | undefined,
        latitude: latitude as number | undefined,
        longitude: longitude as number | undefined,
      },
      user.id
    );

    return NextResponse.json({ listing }, { status: 201 });
  } catch (error) {
    console.error("POST /api/listings error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
