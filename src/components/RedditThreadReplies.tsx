"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageSquare,
  Share2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { CommunityPost, PostReply, Listing } from "@/lib/db";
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
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_REPLIES: PostReply[] = [];

function formatReplyTimeAgo(dateString?: string): string {
  if (!dateString) return "1h";
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(diffMs) || diffMs < 0) return "1h";
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSecs < 60) return `${Math.max(1, diffSecs)}s`;
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    return `${diffDays}d`;
  } catch {
    return "1h";
  }
}

interface RedditThreadRepliesProps {
  post: CommunityPost;
  isSignedIn: boolean;
  userId: string;
  userName: string;
  userAvatar?: string;
  userProfileListing?: Listing | null;
  onRequireAuth: () => void;
  onSelectAuthorHandle?: (handle: string) => void;
  onAddReply: (
    postId: string,
    content: string,
    parentReplyId?: string,
    replyToUser?: string
  ) => Promise<boolean>;
  onDeleteReply?: (postId: string, replyId: string) => Promise<boolean>;
  isLoadingReplies?: boolean;
  replyLoadError?: string;
  onRetryLoadReplies?: () => void;
  hasMoreReplies?: boolean;
  onLoadMoreReplies?: () => void;
}

export function RedditThreadReplies({
  post,
  isSignedIn,
  userId,
  userName,
  userAvatar,
  userProfileListing,
  onRequireAuth,
  onSelectAuthorHandle,
  onAddReply,
  onDeleteReply,
  isLoadingReplies = false,
  replyLoadError,
  onRetryLoadReplies,
  hasMoreReplies = false,
  onLoadMoreReplies,
}: RedditThreadRepliesProps) {
  const [mainReplyText, setMainReplyText] = useState("");
  const [isSubmittingMain, setIsSubmittingMain] = useState(false);
  const [activeSubReplyId, setActiveSubReplyId] = useState<string | null>(null);
  const [subReplyText, setSubReplyText] = useState("");
  const [isSubmittingSub, setIsSubmittingSub] = useState(false);
  const [confirmDeleteReplyId, setConfirmDeleteReplyId] = useState<
    string | null
  >(null);
  const [deletingReply, setDeletingReply] = useState(false);

  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [replyUpvotes, setReplyUpvotes] = useState<
    Record<string, { count: number; upvoted: boolean }>
  >({});
  const [pendingReplyLikes, setPendingReplyLikes] = useState<Set<string>>(
    () => new Set()
  );
  const [replyActionError, setReplyActionError] = useState<string | null>(null);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleUpvote = async (reply: PostReply) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (pendingReplyLikes.has(reply.id)) return;
    const previous = replyUpvotes[reply.id] || {
      count: reply.upvotes_count ?? 0,
      upvoted: Boolean(reply.viewer_liked),
    };
    const optimistic = {
      count: Math.max(0, previous.count + (previous.upvoted ? -1 : 1)),
      upvoted: !previous.upvoted,
    };
    setReplyUpvotes((current) => ({ ...current, [reply.id]: optimistic }));
    setPendingReplyLikes((current) => new Set(current).add(reply.id));
    setReplyActionError(null);
    try {
      const response = await fetch(
        `/api/posts/${encodeURIComponent(post.id)}/replies/${encodeURIComponent(
          reply.id
        )}/like`,
        { method: "POST" }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Reply like could not be updated.");
      }
      setReplyUpvotes((current) => ({
        ...current,
        [reply.id]: {
          count: data.result.likes_count,
          upvoted: data.result.liked,
        },
      }));
    } catch (error) {
      setReplyUpvotes((current) => ({ ...current, [reply.id]: previous }));
      setReplyActionError(
        error instanceof Error
          ? error.message
          : "Reply like could not be updated."
      );
    } finally {
      setPendingReplyLikes((current) => {
        const next = new Set(current);
        next.delete(reply.id);
        return next;
      });
    }
  };

  const handleShareReply = async (text: string) => {
    const permalink = new URL(window.location.href);
    permalink.hash = `post-${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: post.user_name,
          text,
          url: permalink.toString(),
        });
      } else {
        await navigator.clipboard.writeText(permalink.toString());
        toast.success("Post link copied");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setReplyActionError("Could not share this reply.");
    }
  };

  const { effectiveReplies, primaryReplies, childrenByParent } = useMemo(() => {
    const uniqueReplies = Array.from(
      new Map(
        (post.replies ?? EMPTY_REPLIES).map((reply) => [reply.id, reply])
      ).values()
    );
    const replyIds = new Set(uniqueReplies.map((reply) => reply.id));
    const childrenByParent = new Map<string, PostReply[]>();
    const primaryReplies: PostReply[] = [];

    for (const reply of uniqueReplies) {
      const parentId = String(reply.parent_reply_id || "").trim();
      if (
        !parentId ||
        parentId === "null" ||
        parentId === "undefined" ||
        !replyIds.has(parentId) ||
        parentId === reply.id
      ) {
        primaryReplies.push(reply);
        continue;
      }
      const children = childrenByParent.get(parentId) || [];
      children.push(reply);
      childrenByParent.set(parentId, children);
    }

    const visited = new Set<string>();
    const visitFrom = (start: PostReply) => {
      const stack = [start.id];
      while (stack.length) {
        const currentId = stack.pop()!;
        if (visited.has(currentId)) continue;
        visited.add(currentId);
        for (const child of childrenByParent.get(currentId) || []) {
          stack.push(child.id);
        }
      }
    };
    primaryReplies.forEach(visitFrom);
    for (const reply of uniqueReplies) {
      if (!visited.has(reply.id)) {
        primaryReplies.push(reply);
        visitFrom(reply);
      }
    }
    return { effectiveReplies: uniqueReplies, primaryReplies, childrenByParent };
  }, [post.replies]);

  const activeUserHandle = userProfileListing
    ? userProfileListing.type === "person" ||
      userProfileListing.type?.toLowerCase().includes("person") ||
      userProfileListing.type?.toLowerCase().includes("people")
      ? `p/${
          userProfileListing.slug ||
          userProfileListing.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        }`
      : `s/${
          userProfileListing.slug ||
          userProfileListing.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        }`
    : userName.startsWith("p/") || userName.startsWith("s/")
    ? userName
    : `p/${
        userName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "founder"
      }`;

  const getDirectChildren = (parentId: string) =>
    childrenByParent.get(parentId) || [];

  const handleCreateTopLevelReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!mainReplyText.trim()) return;

    setIsSubmittingMain(true);
    try {
      const ok = await onAddReply(post.id, mainReplyText.trim());
      if (ok) {
        setMainReplyText("");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmittingMain(false);
    }
  };

  const handleCreateSubReply = async (parentReply: PostReply) => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!subReplyText.trim()) return;

    setIsSubmittingSub(true);
    try {
      const ok = await onAddReply(
        post.id,
        subReplyText.trim(),
        parentReply.id,
        parentReply.user_name
      );
      if (ok) {
        setActiveSubReplyId(null);
        setSubReplyText("");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmittingSub(false);
    }
  };

  const executeDeleteReply = async (replyId: string) => {
    if (!onDeleteReply) return;
    setDeletingReply(true);
    try {
      const ok = await onDeleteReply(post.id, replyId);
      if (ok) {
        setConfirmDeleteReplyId(null);
        toast.success("Reply deleted");
      }
    } finally {
      setDeletingReply(false);
    }
  };

  const renderSecondaryReply = (
    reply: PostReply,
    depth = 1,
    ancestors = new Set<string>()
  ) => {
    const isOP =
      reply.user_name.toLowerCase() === post.user_name.toLowerCase() ||
      reply.user_id === post.user_id;

    const isCollapsed = collapsedIds.includes(reply.id);
    const nextAncestors = new Set(ancestors).add(reply.id);
    const childReplies = getDirectChildren(reply.id).filter(
      (child) => !nextAncestors.has(child.id)
    );

    const upvoteInfo = replyUpvotes[reply.id] || {
      count: reply.upvotes_count ?? 0,
      upvoted: Boolean(reply.viewer_liked),
    };

    const formattedHandle = reply.user_name;
    const isAuthor = Boolean(isSignedIn && userId && reply.user_id === userId);

    return (
      <div
        key={reply.id}
        className={cn(
          "secondary-reply-node flex gap-2.5 pt-2.5",
          depth > 1 && "pl-2",
          isCollapsed && "collapsed"
        )}
      >
        <div className="flex flex-col items-center">
          <Avatar size="sm" className="size-7">
            {reply.user_avatar ? (
              <AvatarImage src={reply.user_avatar} alt={reply.user_name} />
            ) : null}
            <AvatarFallback
              className={cn(
                "text-[11px] font-semibold",
                isOP ? "bg-foreground text-background" : "bg-muted"
              )}
            >
              {reply.user_initials}
            </AvatarFallback>
          </Avatar>
          {childReplies.length > 0 ? (
            <div className="bg-border mt-1 w-px flex-1" aria-hidden="true" />
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Button
              type="button"
              variant="link"
              size="xs"
              className="text-foreground h-auto p-0 font-semibold"
              onClick={() => onSelectAuthorHandle?.(formattedHandle)}
            >
              {formattedHandle}
            </Button>

            {isOP ? (
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                Author
              </Badge>
            ) : null}

            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span className="text-muted-foreground">
              {formatReplyTimeAgo(reply.created_at)}
            </span>

            {childReplies.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground h-5 px-1.5 text-[11px]"
                onClick={() => toggleCollapse(reply.id)}
              >
                {isCollapsed ? (
                  <>
                    <ChevronDown />
                    Show {childReplies.length}
                  </>
                ) : (
                  <>
                    <ChevronUp />
                    Hide thread
                  </>
                )}
              </Button>
            ) : null}
          </div>

          {!isCollapsed ? (
            <>
              <div className="text-sm leading-relaxed break-words">
                {reply.reply_to_user ? (
                  <span className="text-primary mr-1 font-medium">
                    @{reply.reply_to_user}
                  </span>
                ) : null}
                {reply.content}
              </div>

              <div className="flex items-center gap-1 pt-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={pendingReplyLikes.has(reply.id)}
                  aria-pressed={upvoteInfo.upvoted}
                  onClick={() => void handleToggleUpvote(reply)}
                  title="Like"
                  aria-label="Like"
                  className={cn(
                    "text-muted-foreground hover:text-primary",
                    upvoteInfo.upvoted && "text-primary"
                  )}
                >
                  <Heart
                    className={cn(upvoteInfo.upvoted && "fill-primary")}
                  />
                  {upvoteInfo.count > 0 ? (
                    <span className="text-xs">{upvoteInfo.count}</span>
                  ) : null}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground"
                  onClick={() => {
                    if (!isSignedIn) {
                      onRequireAuth();
                      return;
                    }
                    setActiveSubReplyId(
                      activeSubReplyId === reply.id ? null : reply.id
                    );
                    setSubReplyText("");
                  }}
                  title="Reply"
                  aria-label="Reply"
                >
                  <MessageSquare />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-muted-foreground"
                  onClick={() => void handleShareReply(reply.content)}
                  title="Share"
                  aria-label="Share"
                >
                  <Share2 />
                </Button>

                {isAuthor && onDeleteReply ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => setConfirmDeleteReplyId(reply.id)}
                    title="Delete reply"
                    aria-label="Delete reply"
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>

              {activeSubReplyId === reply.id ? (
                <div className="border-border bg-muted/30 mt-2 flex flex-col gap-2 rounded-xl border p-3">
                  <div className="text-muted-foreground text-xs">
                    Replying to{" "}
                    <span className="text-foreground font-semibold">
                      {reply.user_name}
                    </span>{" "}
                    as{" "}
                    <span className="text-foreground font-semibold">
                      {activeUserHandle}
                    </span>
                  </div>
                  <Textarea
                    autoFocus
                    rows={2}
                    placeholder={`Reply to ${reply.user_name}... (Ctrl+Enter to post)`}
                    value={subReplyText}
                    onChange={(e) => setSubReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        void handleCreateSubReply(reply);
                      }
                    }}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setActiveSubReplyId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      disabled={isSubmittingSub || !subReplyText.trim()}
                      onClick={() => void handleCreateSubReply(reply)}
                    >
                      {isSubmittingSub ? <Spinner data-icon="inline-start" /> : null}
                      {isSubmittingSub ? "Replying..." : "Reply"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {childReplies.length > 0 ? (
                <div className="border-border ml-1 flex flex-col gap-1 border-l pl-3">
                  {childReplies.map((child) =>
                    renderSecondaryReply(child, depth + 1, nextAncestors)
                  )}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    );
  };

  const replyCount = Math.max(post.replies_count || 0, effectiveReplies.length);

  return (
    <div
      className="reddit-thread-container border-border mt-3 flex flex-col gap-3 border-t pt-3"
      aria-label="Post replies"
    >
      <div className="text-muted-foreground flex items-center justify-between text-xs font-medium">
        <span className="inline-flex items-center gap-1">
          <ArrowUpDown className="size-3.5" />
          Top
        </span>
        <span>
          {replyCount} {replyCount === 1 ? "reply" : "replies"}
        </span>
      </div>

      <form
        onSubmit={handleCreateTopLevelReply}
        className="flex items-center gap-2.5"
      >
        <Avatar size="sm" className="size-8 shrink-0">
          {userProfileListing?.logo_url ? (
            <AvatarImage
              src={userProfileListing.logo_url}
              alt={userProfileListing.name}
            />
          ) : userAvatar ? (
            <AvatarImage src={userAvatar} alt={userName} />
          ) : null}
          <AvatarFallback className="bg-foreground text-background text-xs font-semibold">
            {(userName || "FO").substring(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>

        <Input
          type="text"
          placeholder={
            isSignedIn
              ? `Reply to ${post.user_name}...`
              : "Sign in to join the discussion..."
          }
          value={mainReplyText}
          onChange={(e) => setMainReplyText(e.target.value)}
          onFocus={() => {
            if (!isSignedIn) {
              onRequireAuth();
            }
          }}
          className="flex-1 rounded-full"
        />

        {mainReplyText.trim() ? (
          <Button type="submit" size="sm" disabled={isSubmittingMain}>
            {isSubmittingMain ? <Spinner data-icon="inline-start" /> : null}
            {isSubmittingMain ? "..." : "Reply"}
          </Button>
        ) : null}
      </form>

      {replyActionError ? (
        <Alert variant="destructive">
          <AlertDescription>{replyActionError}</AlertDescription>
        </Alert>
      ) : null}

      {replyLoadError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{replyLoadError}</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isLoadingReplies}
              onClick={onRetryLoadReplies}
            >
              {isLoadingReplies ? "Loading…" : "Retry"}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-3">
        {isLoadingReplies && effectiveReplies.length === 0 ? (
          <p className="text-muted-foreground py-2 text-center text-xs">
            Loading replies…
          </p>
        ) : primaryReplies.length === 0 ? (
          <p className="text-muted-foreground py-2 text-center text-xs">
            No replies yet. Be the first to reply.
          </p>
        ) : (
          primaryReplies.map((priReply, index) => {
            const isOP =
              priReply.user_name.toLowerCase() ===
                post.user_name.toLowerCase() ||
              priReply.user_id === post.user_id;

            const isCollapsed = collapsedIds.includes(priReply.id);
            const secondaryReplies = getDirectChildren(priReply.id).filter(
              (child) => child.id !== priReply.id
            );

            const upvoteInfo = replyUpvotes[priReply.id] || {
              count: priReply.upvotes_count ?? 0,
              upvoted: Boolean(priReply.viewer_liked),
            };

            const formattedHandle = priReply.user_name;
            const isLastPrimary = index === primaryReplies.length - 1;
            const isAuthor = Boolean(
              isSignedIn && userId && priReply.user_id === userId
            );

            return (
              <div key={priReply.id} className="flex gap-2.5">
                <div className="flex flex-col items-center">
                  <Avatar size="sm" className="size-8 shrink-0">
                    {priReply.user_avatar ? (
                      <AvatarImage
                        src={priReply.user_avatar}
                        alt={priReply.user_name}
                      />
                    ) : null}
                    <AvatarFallback
                      className={cn(
                        "text-xs font-semibold",
                        isOP ? "bg-foreground text-background" : "bg-muted"
                      )}
                    >
                      {priReply.user_initials}
                    </AvatarFallback>
                  </Avatar>
                  {!isLastPrimary ||
                  (!isCollapsed && secondaryReplies.length > 0) ? (
                    <div
                      className="bg-border mt-1 w-px flex-1"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      className="text-foreground h-auto p-0 font-semibold"
                      onClick={() => onSelectAuthorHandle?.(formattedHandle)}
                    >
                      {formattedHandle}
                    </Button>

                    {isOP ? (
                      <Badge
                        variant="secondary"
                        className="h-4 px-1.5 text-[10px]"
                      >
                        Author
                      </Badge>
                    ) : null}

                    <span className="text-muted-foreground" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-muted-foreground">
                      {formatReplyTimeAgo(priReply.created_at)}
                    </span>

                    {secondaryReplies.length > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-muted-foreground h-5 px-1.5 text-[11px]"
                        onClick={() => toggleCollapse(priReply.id)}
                      >
                        {isCollapsed ? (
                          <>
                            <ChevronDown />
                            Show {secondaryReplies.length}
                          </>
                        ) : (
                          <>
                            <ChevronUp />
                            Hide thread
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>

                  {!isCollapsed ? (
                    <>
                      <p className="text-sm leading-relaxed break-words">
                        {priReply.content}
                      </p>

                      <div className="flex items-center gap-1 pt-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={pendingReplyLikes.has(priReply.id)}
                          aria-pressed={upvoteInfo.upvoted}
                          onClick={() => void handleToggleUpvote(priReply)}
                          title="Like"
                          aria-label="Like"
                          className={cn(
                            "text-muted-foreground hover:text-primary",
                            upvoteInfo.upvoted && "text-primary"
                          )}
                        >
                          <Heart
                            className={cn(
                              upvoteInfo.upvoted && "fill-primary"
                            )}
                          />
                          {upvoteInfo.count > 0 ? (
                            <span className="text-xs">{upvoteInfo.count}</span>
                          ) : null}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground"
                          onClick={() => {
                            if (!isSignedIn) {
                              onRequireAuth();
                              return;
                            }
                            setActiveSubReplyId(
                              activeSubReplyId === priReply.id
                                ? null
                                : priReply.id
                            );
                            setSubReplyText("");
                          }}
                          title="Reply"
                          aria-label="Reply"
                        >
                          <MessageSquare />
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground"
                          onClick={() => void handleShareReply(priReply.content)}
                          title="Share"
                          aria-label="Share"
                        >
                          <Share2 />
                        </Button>

                        {isAuthor && onDeleteReply ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => setConfirmDeleteReplyId(priReply.id)}
                            title="Delete reply"
                            aria-label="Delete reply"
                          >
                            <Trash2 />
                          </Button>
                        ) : null}
                      </div>

                      {activeSubReplyId === priReply.id ? (
                        <div className="border-border bg-muted/30 mt-2 flex flex-col gap-2 rounded-xl border p-3">
                          <div className="text-muted-foreground text-xs">
                            Replying to{" "}
                            <span className="text-foreground font-semibold">
                              {priReply.user_name}
                            </span>{" "}
                            as{" "}
                            <span className="text-foreground font-semibold">
                              {activeUserHandle}
                            </span>
                          </div>
                          <Textarea
                            autoFocus
                            rows={2}
                            placeholder={`Reply to ${priReply.user_name}... (Ctrl+Enter to post)`}
                            value={subReplyText}
                            onChange={(e) => setSubReplyText(e.target.value)}
                            onKeyDown={(e) => {
                              if (
                                (e.ctrlKey || e.metaKey) &&
                                e.key === "Enter"
                              ) {
                                e.preventDefault();
                                void handleCreateSubReply(priReply);
                              }
                            }}
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setActiveSubReplyId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              disabled={
                                isSubmittingSub || !subReplyText.trim()
                              }
                              onClick={() => void handleCreateSubReply(priReply)}
                            >
                              {isSubmittingSub ? (
                                <Spinner data-icon="inline-start" />
                              ) : null}
                              {isSubmittingSub ? "Replying..." : "Reply"}
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {secondaryReplies.length > 0 ? (
                        <div className="border-border ml-1 flex flex-col gap-1 border-l pl-3">
                          {secondaryReplies.map((secReply) =>
                            renderSecondaryReply(
                              secReply,
                              1,
                              new Set([priReply.id])
                            )
                          )}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
            );
          })
        )}

        {hasMoreReplies ? (
          <div className="flex justify-center pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoadingReplies}
              onClick={onLoadMoreReplies}
            >
              {isLoadingReplies ? <Spinner data-icon="inline-start" /> : null}
              {isLoadingReplies ? "Loading…" : "Load more replies"}
            </Button>
          </div>
        ) : null}
      </div>

      <AlertDialog
        open={Boolean(confirmDeleteReplyId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteReplyId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete reply?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your reply from this thread.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingReply}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletingReply}
              onClick={() => {
                if (confirmDeleteReplyId) {
                  void executeDeleteReply(confirmDeleteReplyId);
                }
              }}
            >
              {deletingReply ? "Deleting…" : "Delete reply"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
