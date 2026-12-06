import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { d1QueryFirst } from "@/lib/d1";
import { fetchUserProfile, togglePostReplyLike } from "@/lib/db";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { isAccountProfileReady } from "@/lib/profileReadiness";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; replyId: string }> }
) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const rateLimitResponse = await rateLimitRequest(_req, "USER_WRITE_LIMITER", "reply-like", user.id);
    if (rateLimitResponse) return rateLimitResponse;
    const profile = await fetchUserProfile(user.id);
    if (!isAccountProfileReady(profile)) {
      return NextResponse.json({ error: "PROFILE_SETUP_REQUIRED" }, { status: 403 });
    }

    const { id: postId, replyId } = await params;
    const reply = await d1QueryFirst<{ post_id: string }>(
      "SELECT post_id FROM post_replies WHERE id = ? LIMIT 1",
      [replyId]
    );
    if (!reply || reply.post_id !== postId) {
      return NextResponse.json({ error: "Reply not found." }, { status: 404 });
    }

    const result = await togglePostReplyLike(replyId, user.id);
    if (!result) return NextResponse.json({ error: "Reply not found." }, { status: 404 });
    return NextResponse.json({ result });
  } catch (error) {
    console.error("POST /api/posts/[id]/replies/[replyId]/like error:", error);
    return NextResponse.json({ error: "Unable to update reply like." }, { status: 500 });
  }
}
