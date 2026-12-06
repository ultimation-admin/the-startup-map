"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  ChevronDown,
  Flag,
  Heart,
  ImagePlus,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Repeat2,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Community, CommunityPost, Listing } from "@/lib/db";
import { ECOSYSTEM_COMMUNITIES } from "@/lib/db";
import { rankCommunityFeed } from "@/lib/feedAlgorithm";
import type { FeedTabMode } from "@/lib/feedAlgorithm";
import { uploadFileToR2 } from "@/lib/uploadClient";
import {
  asyncResourceReducer,
  idleResource,
} from "@/lib/stateMachines/asyncResource";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { CommunityFeedSkeleton } from "./Skeletons";
import { EmptyFeedState } from "./EmptyFeedState";
import { RedditThreadReplies } from "./RedditThreadReplies";

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return Array.from(
    new globalThis.Map(items.map((item) => [item.id, item])).values()
  );
}

function formatTimeAgo(dateString?: string): string {
  if (!dateString) return "";
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(diffMs) || diffMs < 0) return "";
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSecs < 60) return `${Math.max(1, diffSecs)}s`;
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    return `${diffDays}d`;
  } catch {
    return "";
  }
}

interface CommunityFeedProps {
  userId: string;
  userName?: string;
  userAvatar?: string;
  isSignedIn: boolean;
  userInterests?: string[];
  userJoinedCommunities?: string[];
  onRequireAuth: () => void;
  onOpenAddListing?: () => void;
  onSelectAuthorHandle?: (handle: string) => void;
  initialFeedTab?: FeedTabMode;
  showFeedModeSelector?: boolean;
}

export function CommunityFeed({
  userId,
  userName = "",
  userAvatar,
  isSignedIn,
  userInterests,
  userJoinedCommunities,
  onRequireAuth,
  onOpenAddListing,
  onSelectAuthorHandle,
  initialFeedTab = "for-you",
  showFeedModeSelector = true,
}: CommunityFeedProps) {
  const [postsResource, dispatchPosts] = useReducer(
    asyncResourceReducer<CommunityPost[]>,
    undefined,
    idleResource<CommunityPost[]>
  );
  const postsRequestId = useRef(0);
  const postsDataRef = useRef<CommunityPost[] | null>(null);
  postsDataRef.current = postsResource.data;
  const posts = useMemo(() => postsResource.data ?? [], [postsResource.data]);
  const loadingPosts =
    postsResource.status === "idle" || postsResource.status === "loading";
  const feedError =
    postsResource.status === "error" ? postsResource.error : null;

  const setPosts = (
    next: CommunityPost[] | ((current: CommunityPost[]) => CommunityPost[])
  ) => {
    dispatchPosts({
      type: "update",
      update: (current) =>
        typeof next === "function" ? next(current ?? []) : next,
    });
  };

  const [communities, setCommunities] = useState<Community[]>(
    ECOSYSTEM_COMMUNITIES
  );
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>("all");
  const [joinedCommunities, setJoinedCommunities] = useState<string[]>([]);
  const [showNoProfileModal, setShowNoProfileModal] = useState(false);
  const [showCreateBox, setShowCreateBox] = useState(false);
  const [userProfileListing, setUserProfileListing] = useState<Listing | null>(
    null
  );
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null
  );

  useEffect(() => {
    const openComposer = () => {
      if (!isSignedIn) {
        onRequireAuth();
        return;
      }
      setShowCreateBox(true);
      window.setTimeout(
        () =>
          document
            .querySelector<HTMLTextAreaElement>(".create-post-composer textarea")
            ?.focus(),
        0
      );
    };
    window.addEventListener("startupmap:compose", openComposer);
    try {
      if (window.sessionStorage.getItem("startupmap:compose-pending") === "1") {
        window.sessionStorage.removeItem("startupmap:compose-pending");
        openComposer();
      }
    } catch {
      // Non-blocking fallback
    }
    return () => window.removeEventListener("startupmap:compose", openComposer);
  }, [isSignedIn, onRequireAuth]);

  const [actionError, setActionError] = useState<string | null>(null);

  const [newPostText, setNewPostText] = useState("");
  const [newPostCommunity, setNewPostCommunity] = useState(
    ECOSYSTEM_COMMUNITIES[0]?.id || "startups"
  );
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const imagePreviewUrlRef = useRef<string | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  const [activeReplyPostId, setActiveReplyPostId] = useState<string | null>(
    null
  );
  const [loadedRepliesPostIds, setLoadedRepliesPostIds] = useState<Set<string>>(
    () => new Set()
  );
  const [replyPageCursors, setReplyPageCursors] = useState<
    Record<string, string | null>
  >({});
  const [replyHasMore, setReplyHasMore] = useState<Record<string, boolean>>({});
  const [loadingReplyPostIds, setLoadingReplyPostIds] = useState<Set<string>>(
    () => new Set()
  );
  const [replyLoadErrors, setReplyLoadErrors] = useState<
    Record<string, string>
  >({});
  const replyRequestsRef = useRef(new Set<string>());

  const [feedTab, setFeedTab] = useState<FeedTabMode>(initialFeedTab);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  const handleToggleRepost = async (post: CommunityPost) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }

    setActionError(null);
    try {
      const desiredReposted = !post.reposted_by.includes(userId);
      const res = await fetch("/api/posts/" + post.id + "/repost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reposted: desiredReposted }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data.error === "PROFILE_SETUP_REQUIRED") {
          setShowNoProfileModal(true);
        }
        throw new Error(data.error || "Couldn't update repost.");
      }
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? {
                ...item,
                reposts_count: data.reposts_count,
                reposted_by: data.reposted
                  ? [...item.reposted_by, userId]
                  : item.reposted_by.filter((id) => id !== userId),
              }
            : item
        )
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Couldn't update repost. Try again."
      );
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const permalink = new URL(window.location.href);
    permalink.hash = "post-" + post.id;

    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: post.user_name,
          text: post.content,
          url: permalink.toString(),
        });
        return;
      }
      await navigator.clipboard.writeText(permalink.toString());
      toast.success("Post link copied");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setActionError("Couldn't share this post. Please try again.");
    }
  };

  const loadCommunities = async () => {
    try {
      const res = await fetch("/api/communities");
      if (res.ok) {
        const data = await res.json();
        const list: Community[] = Array.isArray(data)
          ? data
          : data.communities || [];
        if (list.length > 0) {
          setCommunities(list);
          setNewPostCommunity(list[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load communities:", err);
    }
  };

  useEffect(() => {
    void loadCommunities();
  }, []);

  useEffect(() => {
    if (isSignedIn && userId) {
      setUserProfileListing(null);
      const controller = new AbortController();
      fetch(`/api/listings?owner_id=${encodeURIComponent(userId)}`, {
        signal: controller.signal,
      })
        .then((res) => {
          if (!res.ok) throw new Error("Profile could not be loaded.");
          return res.json();
        })
        .then((data) => {
          const listings: Listing[] = Array.isArray(data)
            ? data
            : data.listings || [];
          if (listings.length > 0) {
            setUserProfileListing(listings[0]);
          }
        })
        .catch((err) => {
          if (!(err instanceof DOMException && err.name === "AbortError")) {
            console.error("Failed to load profile listing for composer:", err);
          }
        });
      return () => controller.abort();
    }
  }, [isSignedIn, userId]);

  useEffect(
    () => () => {
      if (imagePreviewUrlRef.current) {
        URL.revokeObjectURL(imagePreviewUrlRef.current);
      }
    },
    []
  );

  const loadFeed = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++postsRequestId.current;
      dispatchPosts({ type: "start", requestId });
      try {
        const params = new URLSearchParams({
          limit: initialFeedTab === "trending" ? "50" : "20",
        });
        if (selectedCommunityId !== "all") {
          params.set("community_id", selectedCommunityId);
        }
        const url = `/api/posts?${params.toString()}`;
        const res = await fetch(url, { signal });
        if (!res.ok) throw new Error("Feed could not be loaded.");
        const data = await res.json();
        const active: CommunityPost[] = Array.isArray(data)
          ? data
          : data.posts || [];
        if (signal?.aborted) return;
        const current = postsDataRef.current ?? [];
        const nextPosts = (() => {
          const currentById = new Map(current.map((post) => [post.id, post]));
          return uniqueById(
            active.map((post: CommunityPost) => ({
              ...post,
              replies: currentById.get(post.id)?.replies || [],
            }))
          );
        })();
        dispatchPosts({ type: "success", requestId, data: nextPosts });
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        console.error(err);
        dispatchPosts({
          type: "failure",
          requestId,
          error: "We couldn't load the feed.",
        });
      }
    },
    [initialFeedTab, selectedCommunityId]
  );

  useEffect(() => {
    if (loadingPosts || posts.length === 0 || typeof window === "undefined") {
      return;
    }
    const focusPostFromHash = () => {
      const hash = window.location.hash;
      const postId = hash.startsWith("#post-")
        ? decodeURIComponent(hash.slice(6))
        : "";
      if (!postId) return;
      const el = document.getElementById("post-" + postId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("is-highlighted");
      window.setTimeout(() => el.classList.remove("is-highlighted"), 2600);
    };
    focusPostFromHash();
    window.addEventListener("hashchange", focusPostFromHash);
    return () => window.removeEventListener("hashchange", focusPostFromHash);
  }, [loadingPosts, posts]);

  useEffect(() => {
    const controller = new AbortController();
    void loadFeed(controller.signal);
    let lastRefresh = Date.now();
    const refreshWhenActive = () => {
      if (document.hidden || Date.now() - lastRefresh < 30000) return;
      lastRefresh = Date.now();
      void loadFeed(controller.signal);
    };
    window.addEventListener("focus", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);

    return () => {
      window.removeEventListener("focus", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
      controller.abort();
    };
  }, [loadFeed]);

  const loadPostReplies = async (postId: string, cursor?: string | null) => {
    if (replyRequestsRef.current.has(postId)) return;
    replyRequestsRef.current.add(postId);
    setLoadingReplyPostIds((current) => new Set(current).add(postId));
    setReplyLoadErrors((current) => ({ ...current, [postId]: "" }));
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(
        `/api/posts/${encodeURIComponent(postId)}/replies?${params.toString()}`
      );
      if (!response.ok) throw new Error("Replies could not be loaded.");
      const data = await response.json();
      const incomingReplies = Array.isArray(data.replies) ? data.replies : [];
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                replies: uniqueById(
                  cursor
                    ? [...(post.replies || []), ...incomingReplies]
                    : incomingReplies
                ),
              }
            : post
        )
      );
      setReplyLoadErrors((current) => ({ ...current, [postId]: "" }));
      setLoadedRepliesPostIds((current) => new Set(current).add(postId));
      setReplyPageCursors((current) => ({
        ...current,
        [postId]: data.next_cursor || null,
      }));
      setReplyHasMore((current) => ({
        ...current,
        [postId]: Boolean(data.has_more),
      }));
    } catch (error) {
      console.error("Failed to load post replies:", error);
      setReplyLoadErrors((current) => ({
        ...current,
        [postId]: "Replies could not be loaded. Try again.",
      }));
    } finally {
      replyRequestsRef.current.delete(postId);
      setLoadingReplyPostIds((current) => {
        const next = new Set(current);
        next.delete(postId);
        return next;
      });
    }
  };

  const handleToggleReplySection = (postId: string, isOpen: boolean) => {
    if (isOpen) {
      setActiveReplyPostId(null);
      return;
    }
    setActiveReplyPostId(postId);
    if (!loadedRepliesPostIds.has(postId)) void loadPostReplies(postId);
  };

  const toggleJoinCommunity = async (communityId: string) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    const updated = joinedCommunities.includes(communityId)
      ? joinedCommunities.filter((id) => id !== communityId)
      : [...joinedCommunities, communityId];

    setJoinedCommunities(updated);
    try {
      if (typeof window !== "undefined" && userId) {
        localStorage.setItem(
          `startupmap_communities_${userId}`,
          JSON.stringify(updated)
        );
      }
      const response = await fetch("/api/communities/memberships", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ community_ids: updated }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 403 && data.error === "PROFILE_SETUP_REQUIRED") {
          setShowNoProfileModal(true);
        }
        throw new Error(data.error || "Your communities could not be saved.");
      }
    } catch (error) {
      console.error("Failed to save community memberships:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "Your communities could not be saved."
      );
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      ![
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
        "image/gif",
      ].includes(file.type.toLowerCase())
    ) {
      setActionError("Choose a JPEG, PNG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setActionError("Choose an image smaller than 10 MB.");
      e.target.value = "";
      return;
    }

    setActionError(null);
    if (imagePreviewUrlRef.current) {
      URL.revokeObjectURL(imagePreviewUrlRef.current);
    }
    setSelectedImageFile(file);
    const previewUrl = URL.createObjectURL(file);
    imagePreviewUrlRef.current = previewUrl;
    setImagePreviewUrl(previewUrl);
  };

  const handleRemoveImage = () => {
    if (imagePreviewUrlRef.current) {
      URL.revokeObjectURL(imagePreviewUrlRef.current);
    }
    imagePreviewUrlRef.current = null;
    setSelectedImageFile(null);
    setImagePreviewUrl("");
    if (imageFileInputRef.current) imageFileInputRef.current.value = "";
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isSignedIn) {
      onRequireAuth();
      return;
    }

    if (!newPostText.trim()) {
      setActionError("Write something before posting.");
      return;
    }

    setActionError(null);
    setIsUploadingImage(true);
    let finalR2ImageUrl = "";

    if (selectedImageFile) {
      try {
        const uploadResult = await uploadFileToR2(selectedImageFile, "posts");
        finalR2ImageUrl = uploadResult.url || "";
      } catch (err) {
        console.warn("R2 upload error during post submission:", err);
        setActionError(
          err instanceof Error
            ? err.message
            : "Image upload failed. Please try again."
        );
        setIsUploadingImage(false);
        return;
      }
    } else if (imagePreviewUrl && !imagePreviewUrl.startsWith("data:")) {
      finalR2ImageUrl = imagePreviewUrl;
    }

    const targetCommunity =
      communities.find((c) => c.id === newPostCommunity) ||
      ECOSYSTEM_COMMUNITIES.find((c) => c.id === newPostCommunity);

    const newPostData = {
      community_id: newPostCommunity,
      community_name: targetCommunity ? targetCommunity.name : "General",
      user_id: userId,
      user_name: userName,
      user_avatar: userAvatar,
      user_initials: userName.substring(0, 2).toUpperCase(),
      user_role: "Ecosystem Builder",
      content: newPostText.trim(),
      image_url: finalR2ImageUrl || undefined,
    };

    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newPostData),
      });
      if (res.ok) {
        const data = await res.json();
        setPosts((current) => uniqueById([data.post || data, ...current]));
        setNewPostText("");
        setSelectedImageFile(null);
        handleRemoveImage();
        setShowCreateBox(false);
        toast.success("Post published");
      } else {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 403 || errData.error === "NO_PROFILE_CREATED") {
          setShowNoProfileModal(true);
        } else {
          setActionError(
            errData.message || errData.error || "Failed to create post."
          );
        }
      }
    } catch (err) {
      console.error(err);
      setActionError(
        err instanceof Error ? err.message : "Failed to create post."
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }

    const previous = posts;
    const updated = posts.map((post) => {
      if (post.id !== postId) return post;
      const liked = post.liked_by.includes(userId);
      const likedBy = liked
        ? post.liked_by.filter((id) => id !== userId)
        : [...post.liked_by, userId];
      return {
        ...post,
        liked_by: likedBy,
        likes_count: Math.max(0, post.likes_count + (liked ? -1 : 1)),
      };
    });
    setPosts(updated);

    try {
      const desiredLiked = !previous
        .find((post) => post.id === postId)
        ?.liked_by.includes(userId);
      const res = await fetch("/api/posts/" + postId + "/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liked: desiredLiked }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data.error === "PROFILE_SETUP_REQUIRED") {
          setShowNoProfileModal(true);
        }
        throw new Error(data.error || "Couldn't update like.");
      }
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, likes_count: data.result.likes_count }
            : post
        )
      );
    } catch (err) {
      setPosts(previous);
      setActionError(
        err instanceof Error ? err.message : "Couldn't update like. Try again."
      );
    }
  };

  const handleAddReply = async (
    postId: string,
    content: string,
    parentReplyId?: string,
    replyToUser?: string
  ): Promise<boolean> => {
    if (!isSignedIn) {
      onRequireAuth();
      return false;
    }

    if (!content.trim()) return false;

    const newReplyData = {
      post_id: postId,
      user_id: userId,
      user_name: userName,
      user_avatar: userAvatar,
      user_initials: userName.substring(0, 2).toUpperCase(),
      content: content.trim(),
      parent_reply_id: parentReplyId,
      reply_to_user: replyToUser,
    };

    try {
      const res = await fetch(`/api/posts/${postId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newReplyData),
      });
      if (res.ok) {
        const data = await res.json();
        const createdReply = data.reply || data;
        setPosts((current) =>
          current.map((p) => {
            if (p.id === postId) {
              const currentReplies = p.replies || [];
              const nextReplies = uniqueById([...currentReplies, createdReply]);
              return {
                ...p,
                replies: nextReplies,
                replies_count: Math.max(
                  (p.replies_count || 0) + 1,
                  nextReplies.length
                ),
              };
            }
            return p;
          })
        );
        return true;
      } else {
        const errData = await res.json().catch(() => ({}));
        if (
          res.status === 403 &&
          (errData.error === "NO_PROFILE_CREATED" ||
            errData.error === "PROFILE_SETUP_REQUIRED")
        ) {
          setShowNoProfileModal(true);
        } else {
          setActionError(
            errData.message || errData.error || "Failed to add reply."
          );
        }
        return false;
      }
    } catch (err) {
      console.error(err);
      setActionError(
        err instanceof Error ? err.message : "Failed to add reply."
      );
      return false;
    }
  };

  const handleDeleteReply = async (
    postId: string,
    replyId: string
  ): Promise<boolean> => {
    if (!isSignedIn) {
      onRequireAuth();
      return false;
    }
    try {
      const res = await fetch(
        `/api/posts/${postId}/replies?replyId=${encodeURIComponent(replyId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id === postId) {
              const current = p.replies || [];
              const removedIds = new Set([replyId]);
              const childrenByParent = new Map<string, string[]>();
              for (const reply of current) {
                if (!reply.parent_reply_id) continue;
                const children =
                  childrenByParent.get(reply.parent_reply_id) || [];
                children.push(reply.id);
                childrenByParent.set(reply.parent_reply_id, children);
              }
              const pending = [replyId];
              while (pending.length) {
                const parentId = pending.pop()!;
                for (const childId of childrenByParent.get(parentId) || []) {
                  if (removedIds.has(childId)) continue;
                  removedIds.add(childId);
                  pending.push(childId);
                }
              }
              const filtered = current.filter(
                (reply) => !removedIds.has(reply.id)
              );
              return {
                ...p,
                replies: filtered,
                replies_count: Math.max(
                  0,
                  (p.replies_count || current.length) - removedIds.size
                ),
              };
            }
            return p;
          })
        );
        return true;
      } else {
        const errData = await res.json().catch(() => ({}));
        setActionError(
          errData.message || errData.error || "Failed to delete reply."
        );
        return false;
      }
    } catch (err) {
      console.error("Failed to delete reply:", err);
      setActionError(
        err instanceof Error ? err.message : "Failed to delete reply."
      );
      return false;
    }
  };

  const executeDeletePost = async (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setConfirmDeletePostId(null);

    try {
      const res = await fetch(`/api/posts/${postId}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error || "Failed to delete post.");
        void loadFeed();
      } else {
        toast.success("Post deleted");
      }
    } catch (err) {
      console.error("Error deleting post:", err);
      setActionError("Failed to delete post. Please try again.");
      void loadFeed();
    }
  };

  const userInterestsKey = JSON.stringify(userInterests ?? null);
  const userJoinedCommunitiesKey = JSON.stringify(
    userJoinedCommunities ?? null
  );

  useEffect(() => {
    if (typeof window !== "undefined" && userId) {
      setJoinedCommunities([]);
      const propInterests = JSON.parse(userInterestsKey) as string[] | null;
      const propJoinedCommunities = JSON.parse(
        userJoinedCommunitiesKey
      ) as string[] | null;
      if (propInterests && propInterests.length > 0) {
        setSelectedInterests(propInterests);
      } else {
        const savedInterests = localStorage.getItem(
          `startupmap_interests_${userId}`
        );
        if (savedInterests) {
          try {
            const parsed = JSON.parse(savedInterests);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setSelectedInterests(parsed);
            }
          } catch {}
        }
      }

      if (Array.isArray(propJoinedCommunities)) {
        setJoinedCommunities(propJoinedCommunities);
      } else {
        const savedCommunities = localStorage.getItem(
          `startupmap_communities_${userId}`
        );
        if (savedCommunities) {
          try {
            const parsed = JSON.parse(savedCommunities);
            if (Array.isArray(parsed)) setJoinedCommunities(parsed);
          } catch {}
        }
      }
    } else {
      setJoinedCommunities([]);
      setSelectedInterests([]);
    }
  }, [userId, userInterestsKey, userJoinedCommunitiesKey]);

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/communities/memberships", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) return;
        const data = await response.json();
        let communityIds: string[] = Array.isArray(data.community_ids)
          ? data.community_ids
          : [];
        if (communityIds.length === 0) {
          let savedIds: string[] = [];
          try {
            const saved = JSON.parse(
              localStorage.getItem(`startupmap_communities_${userId}`) || "[]"
            );
            if (Array.isArray(saved)) {
              savedIds = saved
                .filter((id): id is string => typeof id === "string")
                .slice(0, 50);
            }
          } catch {}
          if (savedIds.length) {
            const syncResponse = await fetch("/api/communities/memberships", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ community_ids: savedIds }),
              signal: controller.signal,
            });
            if (syncResponse.ok) {
              const synced = await syncResponse.json();
              communityIds = Array.isArray(synced.community_ids)
                ? synced.community_ids
                : savedIds;
            } else {
              communityIds = savedIds;
            }
          }
        }
        if (controller.signal.aborted) return;
        setJoinedCommunities(communityIds);
        try {
          localStorage.setItem(
            `startupmap_communities_${userId}`,
            JSON.stringify(communityIds)
          );
        } catch {}
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          console.error("Failed to load community memberships:", error);
        }
      }
    })();
    return () => controller.abort();
  }, [isSignedIn, userId]);

  const filteredPosts = useMemo(() => {
    let sourcePosts = [...posts];

    if (selectedCommunityId !== "all") {
      sourcePosts = sourcePosts.filter(
        (p) => p.community_id === selectedCommunityId
      );
    }

    return rankCommunityFeed(sourcePosts, feedTab, {
      userId,
      userCity: userProfileListing?.city,
      userSector: userProfileListing?.sector,
      joinedCommunities,
      selectedInterests,
    });
  }, [
    feedTab,
    joinedCommunities,
    posts,
    selectedCommunityId,
    selectedInterests,
    userId,
    userProfileListing?.city,
    userProfileListing?.sector,
  ]);

  const availableCommunities =
    communities.length > 0 ? communities : ECOSYSTEM_COMMUNITIES;
  const joinedList = availableCommunities.filter((c) =>
    joinedCommunities.includes(c.id)
  );
  const unjoinedList = availableCommunities.filter(
    (c) => !joinedCommunities.includes(c.id)
  );

  return (
    <div className="community-feed-wrapper mx-auto flex w-full max-w-2xl flex-col gap-3 px-3 pb-10 sm:px-4">
      {initialFeedTab === "trending" ? (
        <header className="flex flex-col gap-1 pt-4">
          <p className="text-primary text-xs font-semibold tracking-wider uppercase">
            What the community is talking about
          </p>
          <h1 className="text-2xl font-bold">Trending</h1>
          <p className="text-muted-foreground text-sm">
            Popular conversations across the startup community.
          </p>
        </header>
      ) : null}

      <div className="bg-background/95 sticky top-0 z-20 flex items-center justify-between gap-2 border-b py-2.5 backdrop-blur">
        {showFeedModeSelector ? (
          <div className="flex items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={
                    feedTab === "for-you" || feedTab === "latest"
                      ? "secondary"
                      : "ghost"
                  }
                  size="sm"
                  className={cn(
                    "rounded-full",
                    (feedTab === "for-you" || feedTab === "latest") &&
                      "text-primary"
                  )}
                >
                  <span>{feedTab === "latest" ? "Latest" : "For You"}</span>
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Feed order</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={feedTab === "latest" ? "latest" : "for-you"}
                  onValueChange={(value) => {
                    setSelectedCommunityId("all");
                    setFeedTab(value as FeedTabMode);
                  }}
                >
                  <DropdownMenuRadioItem value="for-you">
                    For You
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="latest">
                    Latest
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={feedTab === "joined" ? "secondary" : "ghost"}
                  size="sm"
                  className={cn(
                    "rounded-full",
                    feedTab === "joined" && "text-primary"
                  )}
                >
                  <span>Joined</span>
                  {joinedCommunities.length > 0 ? (
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      {joinedCommunities.length}
                    </Badge>
                  ) : null}
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuItem
                  onSelect={() => {
                    setSelectedCommunityId("all");
                    setFeedTab("joined");
                  }}
                >
                  All joined communities
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {joinedList.length > 0 ? (
                  <>
                    <DropdownMenuLabel>Joined</DropdownMenuLabel>
                    {joinedList.map((c) => {
                      const formattedName = c.name.startsWith("/")
                        ? c.name
                        : `/${c.name}`;
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 px-2 py-1"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="flex-1 justify-start font-medium"
                            onClick={() => {
                              setSelectedCommunityId(c.id);
                              setFeedTab("joined");
                            }}
                          >
                            {formattedName}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="xs"
                            onClick={() => void toggleJoinCommunity(c.id)}
                          >
                            Joined
                          </Button>
                        </div>
                      );
                    })}
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                {unjoinedList.length > 0 ? (
                  <>
                    <DropdownMenuLabel>Explore communities</DropdownMenuLabel>
                    {unjoinedList.map((c) => {
                      const formattedName = c.name.startsWith("/")
                        ? c.name
                        : `/${c.name}`;
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 px-2 py-1"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="flex-1 justify-start font-medium"
                            onClick={() => {
                              setSelectedCommunityId(c.id);
                              setFeedTab("joined");
                            }}
                          >
                            {formattedName}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => void toggleJoinCommunity(c.id)}
                          >
                            + Join
                          </Button>
                        </div>
                      );
                    })}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>

            {selectedCommunityId !== "all" ? (
              <Badge variant="outline" className="gap-1">
                /{selectedCommunityId}
                <button
                  type="button"
                  onClick={() => setSelectedCommunityId("all")}
                  aria-label="Clear community filter"
                  className="hover:text-foreground ml-0.5"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            ) : null}
          </div>
        ) : (
          <div />
        )}

        <Button
          type="button"
          size="sm"
          onClick={() => {
            if (!isSignedIn) {
              onRequireAuth();
            } else {
              setShowCreateBox((open) => !open);
            }
          }}
        >
          <Plus data-icon="inline-start" />
          Post
        </Button>
      </div>

      {actionError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>{actionError}</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setActionError(null)}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {showCreateBox ? (
        <Card className="create-post-composer py-4">
          <CardContent className="px-4">
            <form onSubmit={handleCreatePost} className="flex gap-3">
              <Avatar className="size-10 shrink-0">
                {userProfileListing?.logo_url ? (
                  <AvatarImage
                    src={userProfileListing.logo_url}
                    alt={userProfileListing.name}
                  />
                ) : userAvatar ? (
                  <AvatarImage src={userAvatar} alt={userName} />
                ) : null}
                <AvatarFallback className="bg-foreground text-background text-xs font-bold">
                  {userProfileListing?.initials ||
                    (userName || "FO").substring(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground font-medium">
                    Posting to
                  </span>
                  <Select
                    value={newPostCommunity}
                    onValueChange={setNewPostCommunity}
                    disabled={isUploadingImage}
                  >
                    <SelectTrigger size="sm" className="h-7 rounded-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {communities.length > 0 ? (
                          communities.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name.startsWith("/") ? c.name : `/${c.name}`}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem value="startups">/startups</SelectItem>
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <Textarea
                  required
                  autoFocus
                  rows={3}
                  maxLength={500}
                  disabled={isUploadingImage}
                  aria-label="Write your post"
                  placeholder="What's happening in your startup journey?"
                  value={newPostText}
                  onChange={(e) => setNewPostText(e.target.value)}
                />

                {imagePreviewUrl ? (
                  <div className="border-border relative w-fit overflow-hidden rounded-xl border">
                    <img
                      src={imagePreviewUrl}
                      alt="Attachment"
                      className="max-h-64 w-auto object-cover"
                    />
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="secondary"
                      className="absolute top-2 right-2 rounded-full"
                      disabled={isUploadingImage}
                      onClick={handleRemoveImage}
                      aria-label="Remove attached photo"
                    >
                      <X />
                    </Button>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isUploadingImage}
                      onClick={() => imageFileInputRef.current?.click()}
                    >
                      <ImagePlus data-icon="inline-start" />
                      {imagePreviewUrl ? "Change photo" : "Photo"}
                    </Button>
                    <input
                      ref={imageFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={isUploadingImage}
                      onChange={handleImageSelect}
                      className="hidden"
                      aria-label="Attach photo"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">
                      {500 - newPostText.length}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isUploadingImage}
                      onClick={() => {
                        setNewPostText("");
                        handleRemoveImage();
                        setShowCreateBox(false);
                      }}
                    >
                      Discard
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isUploadingImage || !newPostText.trim()}
                    >
                      {isUploadingImage ? (
                        <Spinner data-icon="inline-start" />
                      ) : null}
                      {isUploadingImage ? "Posting..." : "Post"}
                    </Button>
                  </div>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="community-post-list">
        {loadingPosts ? (
          <CommunityFeedSkeleton count={3} />
        ) : feedError ? (
          <EmptyFeedState
            title="Feed unavailable"
            description={feedError}
            actionLabel="Retry"
            onAction={() => void loadFeed()}
          />
        ) : filteredPosts.length === 0 ? (
          <EmptyFeedState
            title={
              selectedCommunityId !== "all"
                ? `No posts in /${selectedCommunityId}`
                : feedTab === "joined"
                ? "No posts from your joined communities"
                : "No posts in this feed yet"
            }
            description={
              selectedCommunityId !== "all"
                ? `Be the first to share news, announcements, or thoughts in /${selectedCommunityId}.`
                : feedTab === "joined" && joinedCommunities.length === 0
                ? "You haven't joined any communities yet. Join communities or start posting to build your feed."
                : "Be the first to share a post, ask a question, or introduce your startup with the community."
            }
            actionLabel="Create a post"
            onAction={() => {
              if (!isSignedIn) {
                onRequireAuth();
              } else {
                setShowCreateBox(true);
              }
            }}
            secondaryActionLabel={
              selectedCommunityId !== "all" || feedTab !== "for-you"
                ? "View For You Feed"
                : undefined
            }
            onSecondaryAction={
              selectedCommunityId !== "all" || feedTab !== "for-you"
                ? () => {
                    setSelectedCommunityId("all");
                    setFeedTab("for-you");
                  }
                : undefined
            }
          />
        ) : (
          filteredPosts.map((post) => {
            const isLiked = post.liked_by.includes(userId);
            const isReplying = activeReplyPostId === post.id;
            const isReposted = post.reposted_by.includes(userId);

            const authorHandle =
              post.user_name.startsWith("p/") || post.user_name.startsWith("s/")
                ? post.user_name
                : post.user_name
                    .toLowerCase()
                    .replace(/[^a-z0-9_]+/g, "_")
                    .replace(/(^_|-$)/g, "");
            const categoryName = post.community_name.startsWith("/")
              ? post.community_name.slice(1)
              : post.community_name;

            const timeAgoText = formatTimeAgo(post.created_at);
            const repliesCount = Math.max(
              post.replies_count || 0,
              post.replies?.length || 0
            );

            return (
              <Card
                id={"post-" + post.id}
                key={post.id}
                className="threads-post-card"
              >
                <CardContent className="threads-post-content">
                  <div className="post-card-top-row">
                    <div className="post-avatar-col">
                      <Avatar className="post-avatar-wrapper">
                        {post.user_avatar ? (
                          <AvatarImage
                            src={post.user_avatar}
                            alt={post.user_name}
                            className="post-avatar-img"
                          />
                        ) : null}
                        <AvatarFallback className="post-avatar-initials">
                          {post.user_initials}
                        </AvatarFallback>
                      </Avatar>
                      {isReplying ? (
                        <div
                          className="bg-border mt-2 w-px flex-1"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>

                    <div className="post-main-col">
                      <div className="post-header-block">
                        <div className="post-header-line1">
                          <Button
                            type="button"
                            variant="link"
                            size="xs"
                            className="author-handle-btn"
                            onClick={() => onSelectAuthorHandle?.(authorHandle)}
                          >
                            {authorHandle}
                          </Button>
                          <span className="post-header-chevron" aria-hidden="true">›</span>
                          <Badge variant="secondary" className="post-category-tag">
                            {categoryName}
                          </Badge>
                          {timeAgoText ? (
                            <span className="post-timestamp-inline">
                              {timeAgoText}
                            </span>
                          ) : null}
                        </div>

                        {userId && post.user_id === userId ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="post-delete-btn"
                            title="Delete post"
                            aria-label="Delete post"
                            onClick={() => setConfirmDeletePostId(post.id)}
                          >
                            <Trash2 />
                          </Button>
                        ) : (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                className="post-more-btn"
                                title="Options"
                                aria-label="Post options"
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => {
                                  if (!isSignedIn) {
                                    onRequireAuth();
                                  } else {
                                    toast.success(
                                      "Thank you for reporting. Our team will review this post."
                                    );
                                  }
                                }}
                              >
                                <Flag />
                                Report post
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>

                      <p className="post-text-body">
                        {post.content}
                      </p>

                      {post.image_url ? (
                        <div className="post-media-container">
                          <img
                            src={post.image_url}
                            alt="Attachment"
                            loading="lazy"
                            decoding="async"
                            className="post-media-image"
                          />
                        </div>
                      ) : null}

                      <div className="post-actions-bar">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => void handleToggleLike(post.id)}
                          title={isLiked ? "Unlike post" : "Like post"}
                          aria-label={isLiked ? "Unlike post" : "Like post"}
                          aria-pressed={isLiked}
                          className={cn(
                            "post-action-btn like-action",
                            isLiked && "text-primary"
                          )}
                        >
                          <Heart className={cn("action-icon", isLiked && "fill-primary")} />
                          {post.likes_count > 0 ? (
                            <span className="action-count">{post.likes_count}</span>
                          ) : null}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            handleToggleReplySection(post.id, isReplying)
                          }
                          title={isReplying ? "Hide replies" : "View replies"}
                          aria-label={
                            isReplying
                              ? "Hide replies"
                              : `View replies${repliesCount ? `, ${repliesCount}` : ""}`
                          }
                          aria-expanded={isReplying}
                          aria-controls={`post-replies-${post.id}`}
                          className={cn(
                            "post-action-btn comment-action",
                            isReplying && "text-foreground bg-accent"
                          )}
                        >
                          <MessageSquare className="action-icon" />
                          {repliesCount > 0 ? (
                            <span className="action-count">{repliesCount}</span>
                          ) : null}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => void handleToggleRepost(post)}
                          title={isReposted ? "Undo repost" : "Repost"}
                          aria-label={isReposted ? "Undo repost" : "Repost"}
                          aria-pressed={isReposted}
                          className={cn(
                            "post-action-btn repost-action",
                            isReposted && "text-primary"
                          )}
                        >
                          <Repeat2 className="action-icon" />
                          {post.reposts_count > 0 ? (
                            <span className="action-count">
                              {post.reposts_count}
                            </span>
                          ) : null}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="post-action-btn share-action"
                          onClick={() => void handleSharePost(post)}
                          title="Share post"
                          aria-label="Share post"
                        >
                          <Send className="action-icon" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {isReplying ? (
                    <div
                      id={`post-replies-${post.id}`}
                      className="post-replies-wrap"
                    >
                      <RedditThreadReplies
                        post={post}
                        isSignedIn={isSignedIn}
                        userId={userId}
                        userName={userName}
                        userAvatar={userAvatar}
                        userProfileListing={userProfileListing}
                        onRequireAuth={onRequireAuth}
                        onSelectAuthorHandle={onSelectAuthorHandle}
                        onAddReply={handleAddReply}
                        onDeleteReply={handleDeleteReply}
                        isLoadingReplies={loadingReplyPostIds.has(post.id)}
                        replyLoadError={replyLoadErrors[post.id]}
                        onRetryLoadReplies={() =>
                          void loadPostReplies(
                            post.id,
                            replyPageCursors[post.id]
                          )
                        }
                        hasMoreReplies={Boolean(replyHasMore[post.id])}
                        onLoadMoreReplies={() =>
                          void loadPostReplies(
                            post.id,
                            replyPageCursors[post.id]
                          )
                        }
                      />
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      <Dialog open={showNoProfileModal} onOpenChange={setShowNoProfileModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Map Profile Required</DialogTitle>
            <DialogDescription>
              To post, reply, or interact in the community, you need to create
              your official map profile (either as{" "}
              <span className="font-semibold">p/YourName</span> or{" "}
              <span className="font-semibold">s/StartupName</span>) pinned on
              the map.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowNoProfileModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                setShowNoProfileModal(false);
                onOpenAddListing?.();
              }}
            >
              <Plus data-icon="inline-start" />
              Create Map Profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(confirmDeletePostId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeletePostId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete post?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this post? This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (confirmDeletePostId) {
                  void executeDeletePost(confirmDeletePostId);
                }
              }}
            >
              Delete post
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
