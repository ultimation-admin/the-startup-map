import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { d1QueryFirst } from "@/lib/d1";
import { fetchUserProfile, notifyPostOwner, togglePostRepost } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(_req, "USER_WRITE_LIMITER", "post-repost", user.id);
    if (rateLimitResponse) return rateLimitResponse;
    const profile = await fetchUserProfile(user.id);
    if (!isAccountProfileReady(profile)) {
      return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED" }, { status: 403 });
    }

    const post = await d1QueryFirst<{ id: string }>(
      "SELECT id FROM community_posts WHERE id = ?",
      [id]
    );
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    let desiredReposted: boolean | undefined;
    if (_req.headers.get("content-type")?.includes("application/json")) {
      const parsedBody = await readJsonBody(_req, 2 * 1024);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body as { reposted?: unknown };
      if (body.reposted !== undefined && typeof body.reposted !== "boolean") {
        return NextResponse.json({ error: "Invalid repost state." }, { status: 400 });
      }
      if (typeof body.reposted === "boolean") desiredReposted = body.reposted;
    }
    const wasReposted = await d1QueryFirst<{ post_id: string }>(
      "SELECT post_id FROM post_reposts WHERE post_id = ? AND user_id = ?",
      [id, user.id]
    );
    const result = await togglePostRepost(id, user.id, desiredReposted);
    if (result.reposted && !wasReposted) {
      const actorName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.primaryEmailAddress?.emailAddress || "A community member";
      try {
        await notifyPostOwner(id, user.id, actorName, user.imageUrl, "repost");
      } catch (notificationError) {
        console.error("POST /api/posts/[id]/repost notification failed:", notificationError);
      }
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/posts/[id]/repost error:", error);
    return NextResponse.json({ error: "Unable to update repost" }, { status: 500 });
  }
}
