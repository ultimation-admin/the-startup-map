"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  ArrowLeft,
  Briefcase,
  Camera,
  ExternalLink,
  MapPin,
  MessageSquare,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { Listing, CommunityPost, PostReply } from "@/lib/db";
import { uploadFileToR2 } from "@/lib/uploadClient";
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
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CommunityFeedSkeleton } from "./Skeletons";
import { EmptyFeedState } from "./EmptyFeedState";

interface DedicatedProfileStudioProps {
  profile: Listing;
  canManageProfile?: boolean;
  hideBackButton?: boolean;
  onClose: () => void;
  onSelectListingOnMap?: (listing: Listing) => void;
  onProfileUpdated?: () => void;
  onOpenJobs?: (listing: Listing) => void;
}

type StudioTab = "posts" | "replies";

function uniqueById<T extends { id: string }>(items: T[]): T[] {
  return Array.from(
    new globalThis.Map(items.map((item) => [item.id, item])).values()
  );
}

export function DedicatedProfileStudio({
  profile,
  canManageProfile = false,
  hideBackButton = false,
  onClose,
  onSelectListingOnMap,
  onProfileUpdated,
  onOpenJobs,
}: DedicatedProfileStudioProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>("posts");
  const [profileTabInitialized, setProfileTabInitialized] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [name, setName] = useState(profile.name);
  const [website, setWebsite] = useState(profile.website || "");
  const [phone, setPhone] = useState(profile.phone_number || "");
  const [description, setDescription] = useState(profile.description || "");
  const [tweetUrl, setTweetUrl] = useState(profile.tweet_url || "");
  const [logoUrl, setLogoUrl] = useState(profile.logo_url || "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [deletingProfile, setDeletingProfile] = useState(false);
  const [confirmDeleteProfileOpen, setConfirmDeleteProfileOpen] =
    useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null
  );
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [profilePosts, setProfilePosts] = useState<CommunityPost[]>([]);
  const [profileReplies, setProfileReplies] = useState<PostReply[]>([]);
  const [loadingContent, setLoadingContent] = useState(true);
  const [loadingMoreContent, setLoadingMoreContent] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [moreContentError, setMoreContentError] = useState<string | null>(null);
  const [hasLoadedProfileContent, setHasLoadedProfileContent] = useState(false);
  const [contentRetry, setContentRetry] = useState(0);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [hasMoreReplies, setHasMoreReplies] = useState(false);
  const [postsCursor, setPostsCursor] = useState<string | null>(null);
  const [repliesCursor, setRepliesCursor] = useState<string | null>(null);

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostText, setEditingPostText] = useState("");
  const [postActionError, setPostActionError] = useState<string | null>(null);
  const [postActionLoadingId, setPostActionLoadingId] = useState<string | null>(
    null
  );

  const handle = (
    profile.type === "person" ? `p/${profile.slug}` : `s/${profile.slug}`
  ).toLowerCase();

  const changeStudioTab = (tab: StudioTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === "posts") url.searchParams.delete("profileTab");
    else url.searchParams.set("profileTab", tab);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  };

  const cancelProfileEdit = () => {
    setName(profile.name);
    setWebsite(profile.website || "");
    setPhone(profile.phone_number || "");
    setDescription(profile.description || "");
    setTweetUrl(profile.tweet_url || "");
    setSelectedFile(null);
    if (logoFileInputRef.current) logoFileInputRef.current.value = "";
    setLogoUrl(profile.logo_url || "");
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setMessage(null);
    setIsEditingProfile(false);
  };

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("profileTab");
    if (tab === "replies") setActiveTab(tab);
    setProfileTabInitialized(true);
  }, []);

  const loadProfileContent = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingContent(true);
      setContentError(null);
      try {
        const queryParams = new URLSearchParams({
          owner_id: profile.owner_id || "",
        });
        const res = await fetch(
          `/api/posts/profile?${queryParams.toString()}`,
          { signal }
        );
        if (!res.ok) {
          throw new Error(
            "Profile activity could not be loaded. Please try again."
          );
        }
        const data = await res.json();
        if (signal?.aborted) return;
        setProfilePosts(uniqueById(data.posts || []));
        setProfileReplies(uniqueById(data.replies || []));
        setHasMorePosts(Boolean(data.has_more_posts));
        setHasMoreReplies(Boolean(data.has_more_replies));
        setPostsCursor(data.next_posts_cursor || null);
        setRepliesCursor(data.next_replies_cursor || null);
        setHasLoadedProfileContent(true);
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        console.error("Failed to load profile posts/replies:", err);
        setContentError(
          err instanceof Error
            ? err.message
            : "Profile activity could not be loaded."
        );
      } finally {
        if (!signal?.aborted) setLoadingContent(false);
      }
    },
    [profile.owner_id]
  );

  useEffect(() => {
    if (!profileTabInitialized || hasLoadedProfileContent) return;
    const controller = new AbortController();
    void loadProfileContent(controller.signal);
    return () => controller.abort();
  }, [
    activeTab,
    contentRetry,
    hasLoadedProfileContent,
    loadProfileContent,
    profileTabInitialized,
  ]);

  const loadMoreProfileContent = async (kind: "posts" | "replies") => {
    const cursor = kind === "posts" ? postsCursor : repliesCursor;
    if (!cursor || loadingMoreContent) return;

    setLoadingMoreContent(true);
    setMoreContentError(null);
    try {
      const params = new URLSearchParams({ owner_id: profile.owner_id || "" });
      params.set(kind === "posts" ? "posts_cursor" : "replies_cursor", cursor);
      const response = await fetch(`/api/posts/profile?${params.toString()}`);
      if (!response.ok) {
        throw new Error("More profile activity could not be loaded.");
      }
      const data = await response.json();
      if (kind === "posts") {
        setProfilePosts((current) =>
          uniqueById([...current, ...(data.posts || [])])
        );
        setHasMorePosts(Boolean(data.has_more_posts));
        setPostsCursor(data.next_posts_cursor || null);
      } else {
        setProfileReplies((current) =>
          uniqueById([...current, ...(data.replies || [])])
        );
        setHasMoreReplies(Boolean(data.has_more_replies));
        setRepliesCursor(data.next_replies_cursor || null);
      }
    } catch (error) {
      console.error("Failed to load more profile activity:", error);
      setMoreContentError(
        error instanceof Error
          ? error.message
          : "More activity could not be loaded."
      );
    } finally {
      setLoadingMoreContent(false);
    }
  };

  useEffect(() => {
    setName(profile.name);
    setWebsite(profile.website || "");
    setPhone(profile.phone_number || "");
    setDescription(profile.description || "");
    setTweetUrl(profile.tweet_url || "");
    setLogoUrl(profile.logo_url || "");
    setMessage(null);
  }, [
    profile.id,
    profile.name,
    profile.website,
    profile.phone_number,
    profile.description,
    profile.tweet_url,
    profile.logo_url,
  ]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith("image/")) {
        setMessage({ type: "error", text: "Choose an image file." });
        e.target.value = "";
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setMessage({ type: "error", text: "Image size exceeds 5MB." });
        e.target.value = "";
        return;
      }
      setSelectedFile(file);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const previewUrl = URL.createObjectURL(file);
      previewUrlRef.current = previewUrl;
      setLogoUrl(previewUrl);
    }
  };

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      let savedLogoUrl = logoUrl;
      if (selectedFile) {
        const uploadResult = await uploadFileToR2(selectedFile, "logos");
        if (!uploadResult.url) {
          throw new Error("Image upload did not return a usable URL.");
        }
        savedLogoUrl = uploadResult.url;
      }
      const res = await fetch(`/api/listings/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          website,
          phone_number: phone,
          description,
          tweet_url: tweetUrl,
          logo_url: savedLogoUrl,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to update profile.");
      }

      setLogoUrl(savedLogoUrl);
      setSelectedFile(null);
      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      setMessage({
        type: "success",
        text: "Profile details updated successfully.",
      });
      toast.success("Listing updated");
      setIsEditingProfile(false);
      onProfileUpdated?.();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update profile.",
      });
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteProfile = async () => {
    setDeletingProfile(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/listings/${profile.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error("The profile could not be deleted. Please try again.");
      }
      toast.success("Listing deleted");
      setConfirmDeleteProfileOpen(false);
      onProfileUpdated?.();
      onClose();
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "The profile could not be deleted.",
      });
    } finally {
      setDeletingProfile(false);
    }
  };

  const executeDeletePost = async (postId: string) => {
    setPostActionLoadingId(postId);
    setPostActionError(null);
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error("The post could not be deleted. Please try again.");
      }
      setProfilePosts((prev) => prev.filter((p) => p.id !== postId));
      setConfirmDeletePostId(null);
      toast.success("Post deleted");
    } catch (err) {
      setPostActionError(
        err instanceof Error ? err.message : "The post could not be deleted."
      );
    } finally {
      setPostActionLoadingId(null);
    }
  };

  const handleSaveEditPost = async (postId: string) => {
    if (!editingPostText.trim()) {
      setPostActionError("A post can’t be empty.");
      return;
    }
    setPostActionLoadingId(postId);
    setPostActionError(null);
    try {
      const res = await fetch(`/api/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editingPostText }),
      });

      if (!res.ok) {
        throw new Error("The post could not be saved. Please try again.");
      }
      setProfilePosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, content: editingPostText } : p
        )
      );
      setEditingPostId(null);
      toast.success("Post updated");
    } catch (err) {
      setPostActionError(
        err instanceof Error ? err.message : "The post could not be saved."
      );
    } finally {
      setPostActionLoadingId(null);
    }
  };

  return (
    <Card className="dedicated-profile-studio overflow-hidden py-0">
      <div className="bg-background/95 sticky top-0 z-20 flex items-center gap-3 border-b px-4 py-3 backdrop-blur">
        {!hideBackButton ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Back to Explore"
            className="rounded-full"
          >
            <ArrowLeft />
          </Button>
        ) : null}
        <h1 className="truncate text-base font-bold">{name}</h1>
      </div>

      <CardHeader className="flex flex-row items-start gap-4 px-5 pt-5 pb-4">
        <div className="relative shrink-0">
          <Avatar className="size-14">
            {logoUrl ? <AvatarImage src={logoUrl} alt={name} /> : null}
            <AvatarFallback className="bg-muted text-base font-bold">
              {profile.initials}
            </AvatarFallback>
          </Avatar>
          {canManageProfile ? (
            <>
              <Button
                type="button"
                size="icon-xs"
                variant="secondary"
                className="border-border absolute -right-1 -bottom-1 rounded-full border"
                title="Change profile image"
                aria-label="Upload profile image"
                onClick={() => logoFileInputRef.current?.click()}
              >
                <Camera />
              </Button>
              <input
                ref={logoFileInputRef}
                id="studio-logo-file"
                type="file"
                accept="image/*"
                aria-label="Upload profile image (5MB max)"
                className="hidden"
                onChange={handleFileUpload}
              />
            </>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-bold">{name}</h2>
                {profile.type === "startup" ? (
                  <Badge variant="outline" className="text-[10px]">
                    Startup
                  </Badge>
                ) : null}
              </div>
              <p className="text-muted-foreground font-mono text-xs">
                {handle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {profile.type === "startup" && onOpenJobs ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenJobs(profile)}
                >
                  <Briefcase data-icon="inline-start" />
                  Jobs
                </Button>
              ) : null}
              {onSelectListingOnMap ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSelectListingOnMap(profile)}
                >
                  <MapPin data-icon="inline-start" />
                  View on map
                </Button>
              ) : null}
              {canManageProfile ? (
                <Button
                  type="button"
                  variant={isEditingProfile ? "secondary" : "outline"}
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    isEditingProfile
                      ? cancelProfileEdit()
                      : setIsEditingProfile(true)
                  }
                >
                  <Pencil data-icon="inline-start" />
                  {isEditingProfile ? "Cancel" : "Edit profile"}
                </Button>
              ) : null}
            </div>
          </div>

          {description ? (
            <p className="text-sm leading-relaxed break-words">{description}</p>
          ) : null}

          <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {profile.city ? <span>{profile.city}, India</span> : null}
            {profile.sector ? <span>{profile.sector}</span> : null}
            {website ? (
              <a
                href={
                  website.startsWith("http") ? website : `https://${website}`
                }
                target="_blank"
                rel="noreferrer"
                className="text-foreground inline-flex items-center gap-1 font-medium hover:underline"
              >
                {website.replace(/^https?:\/\//, "")}
                <ExternalLink className="size-3" />
              </a>
            ) : null}
            {phone ? <span>{phone}</span> : null}
          </div>
        </div>
      </CardHeader>

      {isEditingProfile ? (
        <CardContent className="border-t p-5">
          <form onSubmit={handleSaveChanges} className="flex flex-col gap-4">
            {message ? (
              <Alert
                variant={message.type === "error" ? "destructive" : "default"}
              >
                <AlertDescription>{message.text}</AlertDescription>
              </Alert>
            ) : null}

            <FieldGroup className="gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="studio-name">
                    Full Name / Company
                  </FieldLabel>
                  <Input
                    id="studio-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="studio-phone">
                    Phone Number (Optional)
                  </FieldLabel>
                  <Input
                    id="studio-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  <FieldDescription>
                    This number is public on your profile.
                  </FieldDescription>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="studio-website">
                    Website / Portfolio URL
                  </FieldLabel>
                  <Input
                    id="studio-website"
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="studio-tweet">
                    X / Twitter URL (Optional)
                  </FieldLabel>
                  <Input
                    id="studio-tweet"
                    type="url"
                    value={tweetUrl}
                    onChange={(e) => setTweetUrl(e.target.value)}
                    placeholder="https://x.com/username"
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="studio-description">
                  Short Bio / Description
                </FieldLabel>
                <Textarea
                  id="studio-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  required
                />
              </Field>
            </FieldGroup>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {canManageProfile ? (
                <Button type="submit" disabled={saving}>
                  {saving ? <Spinner data-icon="inline-start" /> : null}
                  {saving ? "Saving..." : "Save Settings"}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                disabled={deletingProfile}
                onClick={() => setConfirmDeleteProfileOpen(true)}
              >
                <Trash2 data-icon="inline-start" />
                {deletingProfile ? "Deleting…" : "Delete Profile"}
              </Button>
            </div>
          </form>
        </CardContent>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(value) => changeStudioTab(value as StudioTab)}
        >
          <TabsList
            variant="line"
            className="border-border w-full justify-start rounded-none border-t border-b px-4"
          >
            <TabsTrigger value="posts">Posts</TabsTrigger>
            <TabsTrigger value="replies">Replies</TabsTrigger>
          </TabsList>

          <TabsContent value="posts" className="p-0 outline-none">
            {contentError ? (
              <div className="p-4">
                <Alert variant="destructive">
                  <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{contentError}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setContentRetry((attempt) => attempt + 1)}
                    >
                      Try again
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : postActionError ? (
              <div className="p-4">
                <Alert variant="destructive">
                  <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{postActionError}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPostActionError(null)}
                    >
                      Dismiss
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : null}

            {loadingContent ? (
              <div className="p-4">
                <CommunityFeedSkeleton count={2} />
              </div>
            ) : !contentError && profilePosts.length === 0 ? (
              <div className="p-4">
                <EmptyFeedState
                  title="No posts published yet"
                  description={`No posts have been published by ${name} yet.`}
                />
              </div>
            ) : (
              <div className="divide-border flex flex-col divide-y">
                {profilePosts.map((post) => (
                  <div key={post.id} className="flex gap-3 p-4">
                    <Avatar className="size-10 shrink-0">
                      {logoUrl ? (
                        <AvatarImage src={logoUrl} alt={name} />
                      ) : null}
                      <AvatarFallback className="font-semibold">
                        {profile.initials}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-sm font-semibold">
                            {handle.toLowerCase()}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          <span className="text-muted-foreground">
                            {new Date(post.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <Badge variant="secondary" className="text-[11px]">
                          {post.community_name}
                        </Badge>
                      </div>

                      {editingPostId === post.id ? (
                        <div className="flex flex-col gap-2 pt-1">
                          <Textarea
                            value={editingPostText}
                            onChange={(e) => setEditingPostText(e.target.value)}
                            rows={3}
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingPostId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={postActionLoadingId === post.id}
                              onClick={() => void handleSaveEditPost(post.id)}
                            >
                              {postActionLoadingId === post.id ? (
                                <Spinner data-icon="inline-start" />
                              ) : null}
                              {postActionLoadingId === post.id
                                ? "Saving…"
                                : "Save"}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm leading-relaxed break-words">
                            {post.content}
                          </p>

                          {post.image_url ? (
                            <div className="border-border mt-1 overflow-hidden rounded-xl border">
                              <img
                                src={post.image_url}
                                alt="Post attachment"
                                loading="lazy"
                                decoding="async"
                                className="max-h-80 w-full object-cover"
                              />
                            </div>
                          ) : null}

                          {canManageProfile ? (
                            <div className="flex items-center justify-end gap-1 pt-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                disabled={postActionLoadingId === post.id}
                                onClick={() => {
                                  setEditingPostId(post.id);
                                  setEditingPostText(post.content);
                                }}
                              >
                                <Pencil data-icon="inline-start" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                className="text-destructive hover:text-destructive"
                                disabled={postActionLoadingId === post.id}
                                onClick={() => setConfirmDeletePostId(post.id)}
                              >
                                <Trash2 data-icon="inline-start" />
                                {postActionLoadingId === post.id
                                  ? "Deleting…"
                                  : "Delete"}
                              </Button>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                ))}

                {hasMorePosts ? (
                  <div className="flex flex-col items-center gap-2 p-4">
                    {moreContentError ? (
                      <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-2">
                          <span>{moreContentError}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={loadingMoreContent}
                            onClick={() => void loadMoreProfileContent("posts")}
                          >
                            Try again
                          </Button>
                        </AlertDescription>
                      </Alert>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={loadingMoreContent}
                      onClick={() => void loadMoreProfileContent("posts")}
                    >
                      {loadingMoreContent ? (
                        <Spinner data-icon="inline-start" />
                      ) : null}
                      {loadingMoreContent ? "Loading…" : "Load more posts"}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </TabsContent>

          <TabsContent value="replies" className="p-0 outline-none">
            {contentError ? (
              <div className="p-4">
                <Alert variant="destructive">
                  <AlertDescription className="flex items-center justify-between gap-3">
                    <span>{contentError}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setContentRetry((attempt) => attempt + 1)}
                    >
                      Try again
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : loadingContent ? (
              <div className="p-4">
                <CommunityFeedSkeleton count={2} />
              </div>
            ) : profileReplies.length === 0 ? (
              <div className="p-4">
                <Empty className="border-border bg-card rounded-xl border p-8">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessageSquare />
                    </EmptyMedia>
                    <EmptyTitle>No replies yet</EmptyTitle>
                    <EmptyDescription>
                      No replies published yet by {name}.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </div>
            ) : (
              <div className="divide-border flex flex-col divide-y">
                {profileReplies.map((reply) => (
                  <div key={reply.id} className="flex gap-3 p-4">
                    <Avatar className="size-9 shrink-0">
                      {logoUrl ? (
                        <AvatarImage src={logoUrl} alt={name} />
                      ) : null}
                      <AvatarFallback className="text-xs font-semibold">
                        {profile.initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold">
                          {handle.toLowerCase()}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">
                          {new Date(reply.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed">{reply.content}</p>
                    </div>
                  </div>
                ))}

                {hasMoreReplies ? (
                  <div className="flex flex-col items-center gap-2 p-4">
                    {moreContentError ? (
                      <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-2">
                          <span>{moreContentError}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={loadingMoreContent}
                            onClick={() =>
                              void loadMoreProfileContent("replies")
                            }
                          >
                            Try again
                          </Button>
                        </AlertDescription>
                      </Alert>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={loadingMoreContent}
                      onClick={() => void loadMoreProfileContent("replies")}
                    >
                      {loadingMoreContent ? (
                        <Spinner data-icon="inline-start" />
                      ) : null}
                      {loadingMoreContent ? "Loading…" : "Load more replies"}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      <AlertDialog
        open={confirmDeleteProfileOpen}
        onOpenChange={setConfirmDeleteProfileOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {profile.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the listing from The Startup Map and
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingProfile}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletingProfile}
              onClick={() => void executeDeleteProfile()}
            >
              {deletingProfile ? "Deleting…" : "Delete listing"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
              This permanently deletes the post from the community feed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(postActionLoadingId)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={Boolean(postActionLoadingId)}
              onClick={() => {
                if (confirmDeletePostId) {
                  void executeDeletePost(confirmDeletePostId);
                }
              }}
            >
              {postActionLoadingId ? "Deleting…" : "Delete post"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
