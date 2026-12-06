import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { d1Execute, d1QueryFirst } from "@/lib/d1";
import { deleteCommunityPost } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "post-update", user.id);
    if (rateLimitResponse) return rateLimitResponse;

    const { id } = await params;
    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const content = body && typeof body.content === "string" ? body.content.trim() : "";

    if (!content || content.length > 4000) {
      return NextResponse.json({ error: "Post content must be between 1 and 4,000 characters." }, { status: 400 });
    }

    const post = await d1QueryFirst<{ user_id: string }>(
      "SELECT user_id FROM community_posts WHERE id = ?",
      [id]
    );

    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const isOwner = post.user_id === user.id;
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: Not the post owner or admin" }, { status: 403 });
    }

    await d1Execute("UPDATE community_posts SET content = ? WHERE id = ?", [content, id]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/posts/[id] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "post-delete", user.id);
    if (rateLimitResponse) return rateLimitResponse;

    const { id } = await params;

    const post = await d1QueryFirst<{ user_id: string }>(
      "SELECT user_id FROM community_posts WHERE id = ?",
      [id]
    );

    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const isOwner = post.user_id === user.id;
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden: Not the post owner or admin" }, { status: 403 });
    }

    await deleteCommunityPost(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/posts/[id] error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
