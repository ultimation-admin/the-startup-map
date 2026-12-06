import "server-only";
import { isAccountProfileReady } from "@/lib/profileReadiness";
import {
  createCommunityPost,
  fetchCommunityPosts,
  fetchUserProfile,
  deleteCommunityPost,
  type CommunityPost,
} from "@/lib/db";
import { rankCommunityFeed, type FeedTabMode } from "@/lib/feedAlgorithm";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { d1QueryFirst } from "@/lib/d1";

export class ProfileSetupRequiredError extends Error {
  constructor() {
    super("Complete your account profile before posting.");
    this.name = "ProfileSetupRequiredError";
  }
}

export class ForbiddenPostActionError extends Error {
  constructor(message = "You are not authorized to perform this action.") {
    super(message);
    this.name = "ForbiddenPostActionError";
  }
}

export async function fetchRankedCommunityFeed(input: {
  communityId?: string;
  cursor?: string;
  limit?: number;
  viewerId?: string;
  tab?: FeedTabMode | null;
  userCity?: string;
  userSector?: string;
  joinedCommunities?: string[];
  selectedInterests?: string[];
}): Promise<CommunityPost[]> {
  const posts = await fetchCommunityPosts({
    communityId: input.communityId,
    cursor: input.cursor,
    limit: input.limit,
    viewerId: input.viewerId,
    orderBy: input.tab === "trending" ? "trending" : "latest",
  });

  if (input.tab) {
    return rankCommunityFeed(posts, input.tab, {
      userId: input.viewerId,
      userCity: input.userCity,
      userSector: input.userSector,
      joinedCommunities: input.joinedCommunities || [],
      selectedInterests: input.selectedInterests || [],
    });
  }

  return posts;
}

export async function publishCommunityPost(input: {
  userId: string;
  communityId: string;
  communityName: string;
  content: string;
  imageUrl?: string;
}): Promise<CommunityPost> {
  const profile = await fetchUserProfile(input.userId);
  if (!isAccountProfileReady(profile)) {
    throw new ProfileSetupRequiredError();
  }

  const name = profile.full_name?.trim() || profile.username || "Anonymous";
  return createCommunityPost({
    user_id: input.userId,
    user_name: `${profile.profile_type === "person" ? "p" : "s"}/${profile.username || "member"}`,
    user_avatar: profile.avatar_url,
    user_initials: name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "SM",
    community_id: input.communityId,
    community_name: input.communityName,
    content: input.content,
    image_url: input.imageUrl,
  });
}

export async function removeCommunityPost(input: {
  postId: string;
  actorId: string;
}): Promise<boolean> {
  const isAdmin = await isAuthorizedAdmin();
  if (!isAdmin) {
    // If not admin, verify ownership
    const post = await d1QueryFirst<{ user_id: string }>(
      "SELECT user_id FROM community_posts WHERE id = ?",
      [input.postId]
    );
    if (!post || post.user_id !== input.actorId) {
      throw new ForbiddenPostActionError("Post not found or you lack permission to delete it.");
    }
  }

  const deleted = await deleteCommunityPost(input.postId);
  if (!deleted) {
    throw new ForbiddenPostActionError("Post not found or you lack permission to delete it.");
  }
  return true;
}
