"use client";

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Compass,
  MessageSquare,
  Plus,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Listing } from "@/lib/db";
import { asyncResourceReducer, idleResource } from "@/lib/stateMachines/asyncResource";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Post = {
  id: string;
  content: string;
  user_name: string;
  community_name: string;
  created_at: string;
};

export type ExploreCategory = "All" | "Startups" | "People" | "Posts";

export interface SearchPageProps {
  listings: Listing[];
  onSelectListing: (listing: Listing) => void;
  selectedListingId?: string | null;
  query?: string;
  onQueryChange?: (q: string) => void;
  selectedCategory?: ExploreCategory;
  onCategoryChange?: (category: ExploreCategory) => void;
  viewMode?: "explore" | "search" | "map";
  onAddListingClick?: () => void;
  onResultCountChange?: (count: number | null) => void;
}

export function SearchPage({
  listings,
  onSelectListing,
  selectedListingId,
  query: externalQuery,
  onQueryChange,
  selectedCategory: externalCategory,
  onCategoryChange,
  viewMode = "explore",
  onAddListingClick,
  onResultCountChange,
}: SearchPageProps) {
  const [internalQuery, setInternalQuery] = useState("");
  const [internalCategory, setInternalCategory] =
    useState<ExploreCategory>("All");
  const [postsRequest, dispatchPostsRequest] = useReducer(
    asyncResourceReducer<Post[]>,
    undefined,
    idleResource<Post[]>
  );
  const postsRequestId = useRef(0);
  const posts = useMemo(() => postsRequest.data || [], [postsRequest.data]);
  const loading =
    postsRequest.status === "idle" || postsRequest.status === "loading";
  const error = postsRequest.status === "error" ? postsRequest.error : "";

  const query = externalQuery !== undefined ? externalQuery : internalQuery;
  const setQuery = onQueryChange || setInternalQuery;

  const category =
    externalCategory !== undefined ? externalCategory : internalCategory;
  const setCategory = onCategoryChange || setInternalCategory;

  useEffect(() => {
    const initialQuery = new URLSearchParams(window.location.search).get("q");
    if (initialQuery) {
      setQuery(initialQuery);
    }
  }, [setQuery]);

  const loadPosts = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++postsRequestId.current;
    dispatchPostsRequest({ type: "start", requestId });
    try {
      const response = await fetch("/api/posts?limit=50", {
        signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Search is temporarily unavailable.");
      const data = await response.json();
      if (!signal?.aborted) {
        dispatchPostsRequest({
          type: "success",
          requestId,
          data: Array.isArray(data.posts) ? data.posts : [],
        });
      }
    } catch (reason) {
      if (
        signal?.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      dispatchPostsRequest({
        type: "failure",
        requestId,
        error:
          reason instanceof Error
            ? reason.message
            : "Search is temporarily unavailable.",
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadPosts(controller.signal);
    return () => controller.abort();
  }, [loadPosts]);

  const q = query.trim().toLowerCase();

  const results = useMemo(() => {
    if (externalQuery !== undefined || externalCategory !== undefined) {
      return listings;
    }
    return listings.filter((item) => {
      const text = [
        item.name,
        item.city,
        item.sector,
        item.stage,
        item.description,
      ]
        .join(" ")
        .toLowerCase();
      const matchesType =
        category === "All" ||
        category === "Posts" ||
        (category === "Startups"
          ? item.type === "startup"
          : item.type === "person");
      return matchesType && (!q || text.includes(q));
    });
  }, [listings, category, q, externalQuery, externalCategory]);

  const postResults = useMemo(() => {
    return posts.filter(
      (post) =>
        !q ||
        [post.content, post.user_name, post.community_name]
          .join(" ")
          .toLowerCase()
          .includes(q)
    );
  }, [posts, q]);

  const visibleListings = category === "Posts" ? [] : results;
  const visiblePosts =
    category === "Startups" || category === "People" ? [] : postResults;
  const resultCount =
    category === "Posts"
      ? postResults.length
      : category === "All"
      ? results.length + postResults.length
      : results.length;

  useEffect(() => {
    onResultCountChange?.(loading ? null : resultCount);
  }, [loading, onResultCountChange, resultCount]);

  return (
    <section className="tab-page search-page explore-page flex flex-col gap-4 p-4">
      <header className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight">
            {viewMode === "search" ? "Search" : "Explore"}
          </h1>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" aria-live="polite">
              {loading
                ? "Loading…"
                : `${resultCount} ${resultCount === 1 ? "result" : "results"}`}
            </Badge>
            {onAddListingClick ? (
              <Button type="button" size="sm" onClick={onAddListingClick}>
                <Plus data-icon="inline-start" />
                Add
              </Button>
            ) : null}
          </div>
        </div>
        <p className="text-muted-foreground text-sm">
          Meet founders, find startups, and follow conversations across India.
        </p>
      </header>

      <div className="bg-background sticky top-0 z-10 flex flex-col gap-2.5 pt-1 pb-2">
        <InputGroup className="bg-muted/50">
          <InputGroupAddon align="inline-start">
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search people, startups, and posts"
            placeholder="Search people, startups, posts…"
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setQuery("")}
                aria-label="Clear search"
              >
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <Tabs
          value={category}
          onValueChange={(value) => setCategory(value as ExploreCategory)}
        >
          <TabsList variant="line" className="border-border w-full justify-start border-b">
            {(["All", "Startups", "People", "Posts"] as ExploreCategory[]).map(
              (item) => (
                <TabsTrigger key={item} value={item}>
                  {item}
                </TabsTrigger>
              )
            )}
          </TabsList>
        </Tabs>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadPosts()}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-2">
        {visibleListings.map((item) => {
          const isSelected = selectedListingId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectListing(item)}
              className="w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card
                className={cn(
                  "hover:bg-muted/40 py-3 transition-colors",
                  isSelected && "border-primary bg-primary/5"
                )}
              >
                <CardContent className="flex items-center gap-3 px-3.5">
                  <Avatar className="size-10 rounded-lg">
                    {item.logo_url ? (
                      <AvatarImage src={item.logo_url} alt="" />
                    ) : null}
                    <AvatarFallback className="rounded-lg font-semibold">
                      {item.initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">
                        {item.name}
                      </span>
                      {item.review_state === "verified" ? (
                        <BadgeCheck
                          className="text-primary size-4 shrink-0"
                          aria-label="Verified"
                        />
                      ) : null}
                    </div>
                    <p className="text-muted-foreground truncate text-xs">
                      {item.type === "person"
                        ? "Person"
                        : item.type === "vc"
                        ? "Investor"
                        : "Startup"}{" "}
                      · {item.city} · {item.sector}
                    </p>
                  </div>

                  <ArrowRight
                    className="text-muted-foreground size-4 shrink-0"
                    aria-hidden="true"
                  />
                </CardContent>
              </Card>
            </button>
          );
        })}

        {category !== "Startups" &&
          category !== "People" &&
          (loading ? (
            <div className="flex flex-col gap-2 py-2" role="status" aria-label="Loading discussions">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : error ? null : (
            visiblePosts.map((post) => (
              <Link
                key={post.id}
                href={`/#post-${post.id}`}
                className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="hover:bg-muted/40 py-3 transition-colors">
                  <CardContent className="flex items-start gap-3 px-3.5">
                    <Avatar className="size-9 rounded-lg">
                      <AvatarFallback className="bg-primary/10 text-primary rounded-lg">
                        <MessageSquare className="size-4" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold">
                        {post.user_name} · /{post.community_name}
                      </span>
                      <p className="text-muted-foreground line-clamp-2 text-xs">
                        {post.content}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))
          ))}

        {!error &&
        !visibleListings.length &&
        !visiblePosts.length &&
        !loading ? (
          <Empty className="border-border bg-card rounded-xl border p-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Compass />
              </EmptyMedia>
              <EmptyTitle>
                {q ? "No results found" : "Explore the Startup Map"}
              </EmptyTitle>
              <EmptyDescription>
                {q
                  ? "Try another name, sector, city, or keyword."
                  : "Search for profiles and conversations above."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </div>
    </section>
  );
}
