import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { fetchListingBySlug } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { maskPhoneNumber } from "@/lib/security";
import { rateLimitRequest } from "@/lib/requestRateLimit";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "listing-by-slug", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "startup";
    const slug = searchParams.get("slug");

    if (!slug || slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) ||
        !["startup", "person", "p", "s", "vc"].includes(type)) {
      return NextResponse.json({ error: "Valid profile type and slug parameters are required" }, { status: 400 });
    }

    const listing = await fetchListingBySlug(type, slug);
    if (!listing) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const isAdmin = userId ? await isAuthorizedAdmin(req) : false;
    const isOwner = Boolean(userId && userId === listing.owner_id);
    if (!isOwner && !isAdmin && listing.review_state !== "verified") {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const sanitizedListing = (isOwner || isAdmin || !listing.phone_number)
      ? listing
      : { ...listing, phone_number: maskPhoneNumber(listing.phone_number) };

    return NextResponse.json({ listing: sanitizedListing });

  } catch (error) {
    console.error("GET /api/listings/slug error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
