import { NextRequest, NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { createPostReply, deletePostReply, fetchUserProfile, notifyPostOwner } from "@/lib/db";
import { d1Query, d1QueryFirst } from "@/lib/d1";
import { getPublicMediaUrl } from "@/lib/r2";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rateLimitResponse = await rateLimitRequest(req, "PUBLIC_READ_LIMITER", "post-replies");
    if (rateLimitResponse) return rateLimitResponse;

    const { id } = await params;
    const { userId } = await auth();
    if (!id || id.length > 128) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    const post = await d1QueryFirst<{ id: string }>("SELECT id FROM community_posts WHERE id = ? LIMIT 1", [id]);
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    const requestedLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") || "50", 10);
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 50;
    const rawCursor = req.nextUrl.searchParams.get("cursor");
    const separator = rawCursor?.indexOf("|") ?? -1;
    const cursorDate = separator > 0 ? rawCursor!.slice(0, separator) : "";
    const cursorId = separator > 0 ? rawCursor!.slice(separator + 1).slice(0, 100) : "";
    const hasCursor = Boolean(cursorDate && cursorId && Number.isFinite(Date.parse(cursorDate)));
    const rows = hasCursor
      ? await d1Query<Record<string, unknown>>(
          `SELECT id, post_id, user_id, user_name, user_avatar, user_initials, content, created_at, parent_reply_id, reply_to_user,
            (SELECT COUNT(*) FROM post_likes likes WHERE likes.target_type = 'reply' AND likes.target_id = post_replies.id) AS upvotes_count,
            EXISTS (SELECT 1 FROM post_likes liked WHERE liked.target_type = 'reply' AND liked.target_id = post_replies.id AND liked.user_id = ?) AS viewer_liked
          FROM post_replies WHERE post_id = ? AND (created_at > ? OR (created_at = ? AND id > ?)) ORDER BY created_at ASC, id ASC LIMIT ?`,
          [userId || "", id, cursorDate, cursorDate, cursorId, pageSize + 1]
        )
      : await d1Query<Record<string, unknown>>(
          `SELECT id, post_id, user_id, user_name, user_avatar, user_initials, content, created_at, parent_reply_id, reply_to_user,
            (SELECT COUNT(*) FROM post_likes likes WHERE likes.target_type = 'reply' AND likes.target_id = post_replies.id) AS upvotes_count,
            EXISTS (SELECT 1 FROM post_likes liked WHERE liked.target_type = 'reply' AND liked.target_id = post_replies.id AND liked.user_id = ?) AS viewer_liked
          FROM post_replies WHERE post_id = ? ORDER BY created_at ASC, id ASC LIMIT ?`,
          [userId || "", id, pageSize + 1]
        );
    const replies = rows.slice(0, pageSize).map((row) => ({
      id: String(row.id),
      post_id: String(row.post_id),
      user_id: String(row.user_id),
      user_name: String(row.user_name),
      user_avatar: row.user_avatar ? (getPublicMediaUrl(String(row.user_avatar)) || undefined) : undefined,
      user_initials: String(row.user_initials || ""),
      content: String(row.content),
      created_at: String(row.created_at),
      parent_reply_id: row.parent_reply_id ? String(row.parent_reply_id) : undefined,
      reply_to_user: row.reply_to_user ? String(row.reply_to_user) : undefined,
      upvotes_count: Number(row.upvotes_count || 0),
      viewer_liked: row.viewer_liked === true || Number(row.viewer_liked) === 1,
    }));
    const last = replies[replies.length - 1];
    return NextResponse.json({
      replies,
      has_more: rows.length > pageSize,
      next_cursor: rows.length > pageSize && last ? `${last.created_at}|${last.id}` : null,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "reply-create", user.id);
    if (rateLimitResponse) return rateLimitResponse;
    if (!id || id.length > 128) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    const post = await d1QueryFirst<{ id: string }>("SELECT id FROM community_posts WHERE id = ? LIMIT 1", [id]);
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { content, parent_reply_id } = body || {};

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    if (!trimmedContent || trimmedContent.length > 4000) {
      return NextResponse.json({ error: "Reply content must be between 1 and 4,000 characters." }, { status: 400 });
    }

    const profile = await fetchUserProfile(user.id);
    if (!isAccountProfileReady(profile)) {
      return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED", message: "Complete your account profile before replying." }, { status: 403 });
    }
    const displayName = profile.full_name?.trim() || profile.username;
    const userName = `${profile.profile_type === "person" ? "p" : "s"}/${profile.username}`;
    const userInitials = displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "U";
    const userAvatar = profile.avatar_url || undefined;

    const cleanParentReplyId =
      typeof parent_reply_id === "string" && parent_reply_id.trim() !== "" && parent_reply_id.trim() !== "null" && parent_reply_id.trim() !== "undefined"
        ? String(parent_reply_id).trim()
        : undefined;
    if (cleanParentReplyId && cleanParentReplyId.length > 128) {
      return NextResponse.json({ error: "Reply target is invalid." }, { status: 400 });
    }

    let replyToUser: string | undefined;
    if (cleanParentReplyId) {
      const parentReply = await d1QueryFirst<{ id: string; post_id: string; user_name: string }>(
        "SELECT id, post_id, user_name FROM post_replies WHERE id = ? LIMIT 1",
        [cleanParentReplyId]
      );
      if (!parentReply || parentReply.post_id !== id) {
        return NextResponse.json({ error: "The reply target is no longer available." }, { status: 400 });
      }
      replyToUser = parentReply.user_name;
    }

    const reply = await createPostReply({
      post_id: id,
      user_id: user.id,
      user_name: userName,
      user_avatar: userAvatar,
      user_initials: userInitials,
      content: trimmedContent,
      parent_reply_id: cleanParentReplyId,
      reply_to_user: replyToUser,
    });

    try {
      await notifyPostOwner(id, user.id, userName, userAvatar, "reply");
    } catch (notificationError) {
      console.error("POST /api/posts/[id]/replies notification failed:", notificationError);
    }
    return NextResponse.json({ reply }, { status: 201 });
  } catch (error) {
    console.error("POST /api/posts/[id]/replies error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: postId } = await params;
    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "reply-delete", user.id);
    if (rateLimitResponse) return rateLimitResponse;

    const { searchParams } = new URL(req.url);
    const replyId = searchParams.get("replyId");
    if (!replyId) {
      return NextResponse.json({ error: "replyId is required" }, { status: 400 });
    }

    const reply = await d1QueryFirst<{ post_id: string }>(
      "SELECT post_id FROM post_replies WHERE id = ? LIMIT 1",
      [replyId]
    );
    if (!reply || reply.post_id !== postId) {
      return NextResponse.json({ error: "Reply not found" }, { status: 404 });
    }

    const success = await deletePostReply(replyId, user.id);
    if (!success) {
      return NextResponse.json({ error: "Could not delete reply or unauthorized" }, { status: 403 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/posts/[id]/replies error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
