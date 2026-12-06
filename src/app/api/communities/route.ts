export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { fetchCommunities, createCommunity, deleteCommunity } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "communities", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const communities = await fetchCommunities();
    return NextResponse.json(
      { communities },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: unknown) {
    console.error("GET /api/communities error:", err);
    return NextResponse.json({ error: "Failed to fetch communities" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }
    const { userId } = await auth();
    if (userId) {
      const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "community-create", userId);
      if (rateLimitResponse) return rateLimitResponse;
    }

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";

    if (!name || name.length > 80 || description.length > 500) {
      return NextResponse.json({ error: "Community name is required and must be 80 characters or fewer; description must be 500 characters or fewer." }, { status: 400 });
    }

    const community = await createCommunity(name, description || undefined);
    return NextResponse.json({ success: true, community });
  } catch (err: unknown) {
    console.error("POST /api/communities error:", err);
    return NextResponse.json({ error: "Failed to create community" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    if (!(await isAuthorizedAdmin(req))) {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }
    const { userId } = await auth();
    if (userId) {
      const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "community-delete", userId);
      if (rateLimitResponse) return rateLimitResponse;
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Community ID is required" }, { status: 400 });
    }

    const exists = (await fetchCommunities()).some((community) => community.id === id);
    if (!exists) return NextResponse.json({ error: "Community not found" }, { status: 404 });

    await deleteCommunity(id);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("DELETE /api/communities error:", err);
    return NextResponse.json({ error: "Failed to delete community" }, { status: 500 });
  }
}
