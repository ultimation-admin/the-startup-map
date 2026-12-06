import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { fetchUserProfile, notifyPostOwner, togglePostLike } from "@/lib/db";
import { d1QueryFirst } from "@/lib/d1";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "post-like", user.id);
    if (rateLimitResponse) return rateLimitResponse;
    const profile = await fetchUserProfile(user.id);
    if (!isAccountProfileReady(profile)) {
      return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED" }, { status: 403 });
    }
    if (!id || id.length > 128) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    const post = await d1QueryFirst<{ id: string }>("SELECT id FROM community_posts WHERE id = ?", [id]);
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    let desiredLiked: boolean | undefined;
    if (req.headers.get("content-type")?.includes("application/json")) {
      const parsedBody = await readJsonBody(req, 2 * 1024);
      if (!parsedBody.ok) return parsedBody.response;
      const body = parsedBody.body as { liked?: unknown };
      if (body.liked !== undefined && typeof body.liked !== "boolean") {
        return NextResponse.json({ error: "Invalid like state." }, { status: 400 });
      }
      if (typeof body.liked === "boolean") desiredLiked = body.liked;
    }
    const wasLiked = await d1QueryFirst<{ id: string }>(
      "SELECT id FROM post_likes WHERE user_id = ? AND target_type = 'post' AND target_id = ?",
      [user.id, id]
    );
    const result = await togglePostLike(id, user.id, desiredLiked);
    if (result.liked && !wasLiked) {
      const actorName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.primaryEmailAddress?.emailAddress || "A community member";
      try {
        await notifyPostOwner(id, user.id, actorName, user.imageUrl, "like");
      } catch (notificationError) {
        console.error("POST /api/posts/[id]/like notification failed:", notificationError);
      }
    }

    return NextResponse.json({ result });
  } catch (error) {
    console.error("POST /api/posts/[id]/like error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
