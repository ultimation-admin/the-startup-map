export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { fetchCommunityPosts, fetchCommunities } from "@/lib/db";
import { rankCommunityFeed, FeedTabMode } from "@/lib/feedAlgorithm";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { normalizeR2MediaKey } from "@/lib/r2";
import { getEdgeCachedResponse, storeEdgeCachedResponse } from "@/lib/edgeResponseCache";
import { ProfileSetupRequiredError, publishCommunityPost, fetchRankedCommunityFeed } from "@/lib/server/dal/community";
import { readJsonBody } from "@/lib/requestBody";

export async function GET(req: NextRequest) {
  try {
    const { userId } = await auth();
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "posts", userId || undefined);
    if (rateLimitResponse) return rateLimitResponse;
    const isPublicRequest = !userId;
    if (isPublicRequest) {
      const cachedResponse = await getEdgeCachedResponse(req, "public-posts-v1");
      if (cachedResponse) return cachedResponse;
    }

    const { searchParams } = new URL(req.url);
    const communityId = searchParams.get("community_id") || searchParams.get("communityId") || undefined;
    const cursor = searchParams.get("cursor") || undefined;
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    // Keep public feed requests bounded even when callers provide a negative or
    // unusually large limit (SQLite treats negative LIMIT values as unlimited).
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(50, Math.max(1, requestedLimit))
      : 20;
    const rawTab = searchParams.get("tab");
    const allowedTabs: FeedTabMode[] = ["for-you", "latest", "joined", "trending"];
    if (rawTab && !allowedTabs.includes(rawTab as FeedTabMode)) {
      return NextResponse.json({ error: "Invalid feed tab." }, { status: 400 });
    }
    const tab = rawTab as FeedTabMode | null;
    const userCity = searchParams.get("city")?.slice(0, 120) || undefined;
    const userSector = searchParams.get("sector")?.slice(0, 100) || undefined;
    const joined = (searchParams.get("joined") || "").split(",").filter(Boolean).slice(0, 50).map((value) => value.slice(0, 80));
    const interests = (searchParams.get("interests") || "").split(",").filter(Boolean).slice(0, 50).map((value) => value.slice(0, 80));
    const posts = await fetchRankedCommunityFeed({
      communityId,
      cursor,
      limit,
      viewerId: userId || undefined,
      tab,
      userCity,
      userSector,
      joinedCommunities: joined,
      selectedInterests: interests,
    });

    const response = NextResponse.json(
      { posts },
      {
        headers: {
          "Cache-Control": isPublicRequest
            ? "public, max-age=0, s-maxage=10, stale-while-revalidate=30"
            : "private, no-store",
        },
      }
    );
    if (isPublicRequest) {
      await storeEdgeCachedResponse(req, "public-posts-v1", response, 10);
    }
    return response;
  } catch (error) {
    console.error("GET /api/posts error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "create-post", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const communityId = typeof body.community_id === "string" ? body.community_id.trim() : "";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const imageUrl = typeof body.image_url === "string" ? body.image_url.trim() : "";
    if (!communityId || !content) return NextResponse.json({ error: "Choose a community and write a post." }, { status: 400 });
    if (content.length > 4000 || imageUrl.length > 2000) {
      return NextResponse.json({ error: "The post is too long." }, { status: 400 });
    }
    if (imageUrl && imageUrl.startsWith("/api/media?key=")) {
      const key = new URL(imageUrl, req.url).searchParams.get("key") || "";
      if (!normalizeR2MediaKey(key)) {
        return NextResponse.json({ error: "The post image URL is invalid." }, { status: 400 });
      }
    } else if (imageUrl) {
      try {
        const parsed = new URL(imageUrl);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error();
      } catch {
        return NextResponse.json({ error: "The post image URL is invalid." }, { status: 400 });
      }
    }

    const community = (await fetchCommunities()).find((item) => item.id === communityId);
    if (!community) return NextResponse.json({ error: "That community does not exist." }, { status: 404 });
    const post = await publishCommunityPost({
      userId,
      communityId: community.id,
      communityName: community.name,
      content,
      imageUrl: imageUrl || undefined,
    });

    return NextResponse.json({ post }, { status: 201 });
  } catch (error) {
    if (error instanceof ProfileSetupRequiredError) {
      return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED", message: error.message }, { status: 403 });
    }
    if (error instanceof Error && error.message === "Community not found.") {
      return NextResponse.json({ error: "That community does not exist." }, { status: 404 });
    }
    console.error("POST /api/posts error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
