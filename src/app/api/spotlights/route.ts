export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { fetchActiveSpotlights, createSpotlight, fetchListingById, fetchUserProfile, getSectorColor } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { calculateSpotlightExpiry } from "@/lib/spotlights";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { normalizeR2MediaKey } from "@/lib/r2";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "spotlights", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const spotlights = await fetchActiveSpotlights();
    return NextResponse.json(
      { spotlights },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("GET /api/spotlights error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "spotlight-create", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { listing_id, name, tagline, media_url, media_type, color, city } = body;
    const website_url = body.website_url;

    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanTagline = typeof tagline === "string" ? tagline.trim() : "";
    const validMediaType = media_type === "image" || media_type === "video";
    const validCity = typeof city === "string" && city.trim().length > 0 && city.trim().length <= 120;
    if ((!listing_id && !cleanName) || cleanName.length > 100 || !cleanTagline || cleanTagline.length > 160 ||
      (!listing_id && !validCity) || (color !== undefined && (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) ||
      (media_url !== undefined && media_url !== null && (typeof media_url !== "string" || media_url.length > 2048)) ||
      (media_type !== undefined && media_type !== null && !validMediaType)) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const cleanMediaUrl = typeof media_url === "string" ? media_url.trim() : "";
    if (cleanMediaUrl) {
      let validRemoteUrl = false;
      try {
        const parsedMedia = new URL(cleanMediaUrl);
        validRemoteUrl = parsedMedia.protocol === "https:" || parsedMedia.protocol === "http:";
      } catch {
        validRemoteUrl = false;
      }
      let validInternalMediaUrl = false;
      if (cleanMediaUrl.startsWith("/api/media?")) {
        try {
          const key = new URL(cleanMediaUrl, "https://internal.invalid").searchParams.get("key") || "";
          validInternalMediaUrl = Boolean(normalizeR2MediaKey(key));
        } catch {
          validInternalMediaUrl = false;
        }
      }
      if (!validRemoteUrl && !validInternalMediaUrl) {
        return NextResponse.json({ error: "Media must use a valid http or https URL." }, { status: 400 });
      }
    }

    let cleanNameToStore = cleanName;
    let cleanType: "startup" | "people" | "vc" = "startup";
    let cleanLogo: string | undefined;
    let cleanCity = typeof city === "string" ? city.trim() : "";
    let cleanWebsite = typeof website_url === "string" ? website_url.trim() : "";
    let cleanColor = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : "#000000";
    if (listing_id) {
      if (typeof listing_id !== "string" || listing_id.length > 128) {
        return NextResponse.json({ error: "Invalid listing." }, { status: 400 });
      }
      const listing = await fetchListingById(listing_id);
      if (!listing) {
        return NextResponse.json({ error: "Listing not found" }, { status: 404 });
      }
      const isOwner = listing.owner_id === userId;
      const isAdmin = await isAuthorizedAdmin(req);
      if (!isOwner && !isAdmin) {
        return NextResponse.json({ error: "Forbidden: Not listing owner or admin" }, { status: 403 });
      }
      if (!isAdmin && listing.review_state !== "verified") {
        return NextResponse.json({ error: "The listing must be verified before it can be featured." }, { status: 409 });
      }
      cleanNameToStore = listing.name;
      cleanType = listing.type === "person" ? "people" : listing.type;
      cleanLogo = listing.logo_url;
      cleanCity = listing.city;
      cleanWebsite = listing.website || "";
      cleanColor = getSectorColor(listing.sector);
    } else {
      const profile = await fetchUserProfile(userId);
      if (!isAccountProfileReady(profile)) {
        return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED" }, { status: 403 });
      }
      cleanNameToStore = profile.full_name?.trim() || profile.username || cleanName;
      cleanType = profile.profile_type === "person" ? "people" : "startup";
      cleanLogo = profile.avatar_url;
      cleanWebsite = profile.website || "";
    }

    if (cleanWebsite) {
      try {
        const parsedWebsite = new URL(cleanWebsite);
        if (parsedWebsite.protocol !== "https:" && parsedWebsite.protocol !== "http:") throw new Error();
      } catch {
        cleanWebsite = "";
      }
    }
    const cleanInitials = cleanNameToStore.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U";

    const spotlight = await createSpotlight({
      listing_id: typeof listing_id === "string" ? listing_id : undefined,
      user_id: userId,
      name: cleanNameToStore,
      tagline: cleanTagline,
      type: cleanType,
      logo_url: cleanLogo,
      media_url: cleanMediaUrl || undefined,
      media_type: media_type === "video" ? "video" : "image",
      color: cleanColor,
      initials: cleanInitials,
      city: cleanCity,
      website_url: cleanWebsite,
      expires_at: calculateSpotlightExpiry().toISOString(),
    });

    return NextResponse.json({ spotlight }, { status: 201 });
  } catch (error) {
    console.error("POST /api/spotlights error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
