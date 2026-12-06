import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { updateListingDetails, deleteListingAdmin, fetchListingById } from "@/lib/db";
import type { Listing } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "listing-update", user.id);
    if (rateLimitResponse) return rateLimitResponse;

    const listing = await fetchListingById(id);
    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    }

    const isOwner = listing.owner_id === user.id;
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: Not listing owner or admin" }, { status: 403 });
    }

    const parsedBody = await readJsonBody(req, 32 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid listing changes." }, { status: 400 });
    }
    const updates = body as Record<string, unknown>;
    const textLimits: Record<string, number> = {
      name: 100, city: 120, sector: 100, stage: 120, description: 4000,
      website: 2048, tweet_url: 2048, phone_number: 40, logo_url: 2048,
    };
    for (const [field, maxLength] of Object.entries(textLimits)) {
      if (field in updates && updates[field] !== null &&
          (typeof updates[field] !== "string" || (updates[field] as string).length > maxLength)) {
        return NextResponse.json({ error: `Invalid ${field} value.` }, { status: 400 });
      }
    }
    for (const field of ["name", "city", "sector"] as const) {
      if (field in updates && (typeof updates[field] !== "string" || !(updates[field] as string).trim())) {
        return NextResponse.json({ error: `${field} is required.` }, { status: 400 });
      }
    }
    for (const field of ["website", "tweet_url"] as const) {
      const value = updates[field];
      if (typeof value === "string" && value.trim()) {
        try {
          const parsed = new URL(value.trim());
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error();
        } catch {
          return NextResponse.json({ error: `${field} must use http or https.` }, { status: 400 });
        }
      }
    }
    if (("latitude" in updates && (typeof updates.latitude !== "number" || !Number.isFinite(updates.latitude) || updates.latitude < -90 || updates.latitude > 90)) ||
        ("longitude" in updates && (typeof updates.longitude !== "number" || !Number.isFinite(updates.longitude) || updates.longitude < -180 || updates.longitude > 180))) {
      return NextResponse.json({ error: "Coordinates are invalid." }, { status: 400 });
    }

    await updateListingDetails(id, updates as Partial<Listing>, { requireReview: isOwner && !isAdmin });
    const updated = await fetchListingById(id);
    return NextResponse.json({ listing: updated });
  } catch (error) {
    console.error("PATCH /api/listings/[id] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "listing-delete", user.id);
    if (rateLimitResponse) return rateLimitResponse;

    const listing = await fetchListingById(id);
    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    }

    const isOwner = listing.owner_id === user.id;
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: Not listing owner or admin" }, { status: 403 });
    }

    await deleteListingAdmin(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/listings/[id] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
