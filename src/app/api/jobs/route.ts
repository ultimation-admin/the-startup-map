export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { fetchJobs, createJob, fetchListingById } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "jobs", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const { searchParams } = new URL(req.url);
    const listing_id = searchParams.get("listing_id");

    if (!listing_id) {
      return NextResponse.json({ error: "listing_id is required" }, { status: 400 });
    }

    const listing = await fetchListingById(listing_id);
    if (!listing) return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    const isOwner = Boolean(userId && userId === listing.owner_id);
    const isAdmin = userId ? await isAuthorizedAdmin(req) : false;
    if (!isOwner && !isAdmin && listing.review_state !== "verified") {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    }

    const jobs = await fetchJobs(listing_id);
    return NextResponse.json({ jobs });
  } catch (error) {
    console.error("GET /api/jobs error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "job-create", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { listing_id, title, location, employment_type, application_url } = body;

    const cleanTitle = typeof title === "string" ? title.trim() : "";
    const cleanLocation = typeof location === "string" ? location.trim() : "";
    const cleanEmploymentType = typeof employment_type === "string" ? employment_type.trim() : "";
    const cleanApplicationUrl = typeof application_url === "string" ? application_url.trim() : "";
    if (typeof listing_id !== "string" || !listing_id || !cleanTitle || cleanTitle.length > 120 ||
        !cleanLocation || cleanLocation.length > 120 ||
        !["Full-time", "Part-time", "Contract", "Internship"].includes(cleanEmploymentType) ||
        !cleanApplicationUrl || cleanApplicationUrl.length > 2048) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    try {
      const parsedUrl = new URL(cleanApplicationUrl);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") throw new Error();
    } catch {
      return NextResponse.json({ error: "Application URL must use http or https." }, { status: 400 });
    }

    const listing = await fetchListingById(listing_id);
    if (!listing) {
      return NextResponse.json({ error: "Listing not found" }, { status: 404 });
    }

    const isOwner = listing.owner_id === user.id;
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: Not listing owner or admin" }, { status: 403 });
    }

    const job = await createJob({
      listing_id,
      title: cleanTitle,
      location: cleanLocation,
      employment_type: cleanEmploymentType,
      application_url: cleanApplicationUrl,
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    console.error("POST /api/jobs error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
