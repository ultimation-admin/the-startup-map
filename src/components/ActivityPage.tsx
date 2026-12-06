"use client";

import React, { useCallback, useEffect, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Heart, MessageSquare, Repeat2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  asyncResourceReducer,
  idleResource,
  operationReducer,
} from "@/lib/stateMachines/asyncResource";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ActivityItem = {
  id: string;
  actor_name: string;
  actor_avatar?: string | null;
  type: "like" | "reply" | "repost";
  post_id: string;
  post_preview?: string | null;
  created_at: string;
  is_read: number;
};

type ActivityFilter = "All" | "Unread" | "Likes" | "Replies";
const activityFilters: ActivityFilter[] = ["All", "Unread", "Likes", "Replies"];

function NotificationTypeBadge({ type }: { type: ActivityItem["type"] }) {
  if (type === "like") {
    return (
      <span
        className="activity-type-badge is-like inline-flex size-5 items-center justify-center rounded-full bg-rose-500 text-white"
        aria-hidden="true"
      >
        <Heart className="size-3 fill-current" />
      </span>
    );
  }
  if (type === "reply") {
    return (
      <span
        className="activity-type-badge is-reply inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
        aria-hidden="true"
      >
        <MessageSquare className="size-3 fill-current" />
      </span>
    );
  }
  return (
    <span
      className="activity-type-badge is-repost inline-flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white"
      aria-hidden="true"
    >
      <Repeat2 className="size-3" />
    </span>
  );
}

export function ActivityPage({
  userId,
  isSignedIn,
  onRequireAuth,
}: {
  userId: string;
  isSignedIn: boolean;
  onRequireAuth: () => void;
}) {
  const [activityRequest, dispatchActivityRequest] = useReducer(
    asyncResourceReducer<ActivityItem[]>,
    undefined,
    idleResource<ActivityItem[]>
  );
  const requestId = useRef(0);
  const items = activityRequest.data || [];
  const loading =
    activityRequest.status === "idle" || activityRequest.status === "loading";
  const loadError =
    activityRequest.status === "error" ? activityRequest.error : "";
  const [readOperation, dispatchReadOperation] = useReducer(operationReducer, {
    status: "idle",
  });
  const [filter, setFilter] = useState<ActivityFilter>("All");
  const markingAllRead = readOperation.status === "pending";
  const actionError =
    readOperation.status === "error" ? readOperation.message : "";

  const loadActivity = useCallback(
    async (signal?: AbortSignal) => {
      if (!isSignedIn) {
        dispatchActivityRequest({ type: "reset" });
        dispatchReadOperation({ type: "reset" });
        return;
      }
      const activeRequestId = ++requestId.current;
      dispatchActivityRequest({ type: "start", requestId: activeRequestId });
      try {
        const response = await fetch("/api/notifications", {
          signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Couldn’t load activity. Try again.");
        const data = await response.json();
        if (!signal?.aborted) {
          dispatchActivityRequest({
            type: "success",
            requestId: activeRequestId,
            data: Array.isArray(data.notifications) ? data.notifications : [],
          });
        }
      } catch (reason) {
        if (
          signal?.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        dispatchActivityRequest({
          type: "failure",
          requestId: activeRequestId,
          error:
            reason instanceof Error
              ? reason.message
              : "Couldn’t load activity. Try again.",
        });
      }
    },
    [isSignedIn]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadActivity(controller.signal);
    return () => controller.abort();
  }, [loadActivity, userId]);

  const markAllRead = async () => {
    if (markingAllRead) return;
    dispatchReadOperation({ type: "start" });
    try {
      const response = await fetch("/api/notifications", { method: "PATCH" });
      if (!response.ok) throw new Error("Couldn’t update activity. Try again.");
      dispatchActivityRequest({
        type: "update",
        data: items.map((item) => ({ ...item, is_read: 1 })),
      });
      dispatchReadOperation({ type: "success" });
      toast.success("All notifications marked as read");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("startupmap:notifications-updated"));
      }
    } catch (reason) {
      dispatchReadOperation({
        type: "failure",
        message:
          reason instanceof Error
            ? reason.message
            : "Couldn’t update activity. Try again.",
      });
    }
  };

  const visibleItems = items.filter((item) => {
    if (filter === "Unread") return !item.is_read;
    if (filter === "Likes") return item.type === "like";
    if (filter === "Replies") return item.type === "reply";
    return true;
  });

  return (
    <section
      className="tab-page activity-page mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6"
      aria-labelledby="activity-title"
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-primary text-xs font-semibold tracking-wider uppercase">
            Your network
          </p>
          <h1 id="activity-title" className="text-2xl font-bold tracking-tight">
            Activity
          </h1>
          <p className="text-muted-foreground text-sm">
            Post likes, replies, and reposts.
          </p>
        </div>
        {isSignedIn && items.some((item) => !item.is_read) ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={markingAllRead}
            onClick={() => void markAllRead()}
          >
            {markingAllRead ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <CheckCheck data-icon="inline-start" />
            )}
            {markingAllRead ? "Marking read…" : "Mark all read"}
          </Button>
        ) : null}
      </header>

      {!isSignedIn ? (
        <Empty className="border-border bg-card rounded-xl border p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bell />
            </EmptyMedia>
            <EmptyTitle>Sign in to see your activity</EmptyTitle>
            <EmptyDescription>
              Post likes, replies, and reposts will show up here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" onClick={onRequireAuth}>
              Sign in
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Tabs
          value={filter}
          onValueChange={(value) => setFilter(value as ActivityFilter)}
          className="flex flex-col gap-4"
        >
          <TabsList variant="line" className="border-border w-full justify-start border-b">
            {activityFilters.map((item) => (
              <TabsTrigger key={item} value={item}>
                {item}
              </TabsTrigger>
            ))}
          </TabsList>

          {loadError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadActivity()}
                >
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {actionError ? (
            <Alert variant="destructive">
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}

          <TabsContent value={filter} className="flex flex-col gap-2.5 outline-none">
            {loading ? (
              <div className="flex flex-col gap-2.5" role="status" aria-label="Loading activity">
                {Array.from({ length: 4 }, (_, index) => (
                  <Card key={index} className="py-3.5">
                    <CardContent className="flex items-center gap-3 px-4">
                      <Skeleton className="size-10 rounded-full" />
                      <div className="flex flex-1 flex-col gap-1.5">
                        <Skeleton className="h-3.5 w-2/3" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : loadError ? null : visibleItems.length ? (
              <div className="flex flex-col gap-2.5">
                {visibleItems.map((item) => (
                  <Link
                    key={item.id}
                    href={`/#post-${encodeURIComponent(item.post_id)}`}
                    className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`${item.actor_name} ${
                      item.type === "like"
                        ? "liked"
                        : item.type === "reply"
                        ? "replied to"
                        : "reposted"
                    } your post`}
                  >
                    <Card
                      className={cn(
                        "hover:bg-muted/40 py-3.5 transition-colors",
                        !item.is_read && "border-primary/30 bg-primary/5"
                      )}
                    >
                      <CardContent className="flex items-start gap-3 px-4">
                        <div className="relative shrink-0" aria-hidden="true">
                          <Avatar className="size-10">
                            {item.actor_avatar ? (
                              <AvatarImage src={item.actor_avatar} alt="" />
                            ) : null}
                            <AvatarFallback className="bg-muted font-semibold">
                              {item.actor_name.slice(0, 1).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="absolute -right-1 -bottom-1">
                            <NotificationTypeBadge type={item.type} />
                          </div>
                        </div>

                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <p className="text-sm leading-snug">
                            <span className="font-semibold">{item.actor_name}</span>{" "}
                            <span className="text-muted-foreground">
                              {item.type === "like"
                                ? "liked your post"
                                : item.type === "reply"
                                ? "replied to your post"
                                : "reposted your post"}
                            </span>
                          </p>
                          <p className="text-muted-foreground truncate text-xs">
                            {item.post_preview || "View the conversation"}
                          </p>
                          <time
                            className="text-muted-foreground/80 mt-0.5 text-[11px]"
                            dateTime={item.created_at}
                          >
                            {new Date(item.created_at).toLocaleString()}
                          </time>
                        </div>

                        {!item.is_read ? (
                          <span
                            className="bg-primary mt-1.5 size-2 shrink-0 rounded-full"
                            aria-label="Unread"
                          />
                        ) : null}
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty className="border-border bg-card rounded-xl border p-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Bell />
                  </EmptyMedia>
                  <EmptyTitle>
                    {filter === "Unread"
                      ? "You’re all caught up"
                      : `No ${filter === "All" ? "activity" : filter.toLowerCase()} yet`}
                  </EmptyTitle>
                  <EmptyDescription>
                    {filter === "Unread"
                      ? "New post likes, replies, and reposts will appear here."
                      : "When someone likes, replies to, or reposts one of your posts, you’ll see it here."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
