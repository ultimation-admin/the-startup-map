"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import {
  Camera,
  ExternalLink,
  LogOut,
  Pencil,
  Plus,
  User,
} from "lucide-react";
import { toast } from "sonner";
import type { Listing } from "@/lib/db";
import { getPublicMediaUrl } from "@/lib/r2";
import { uploadFileToR2 } from "@/lib/uploadClient";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DedicatedProfileStudio } from "./DedicatedProfileStudio";
import { ProfileStudioSkeleton } from "./Skeletons";

interface UserProfilePanelProps {
  userId: string;
  isSignedIn: boolean;
  isAuthLoaded: boolean;
  onRequireAuth: () => void;
  userEmail?: string;
  userInitials?: string;
  onClose: () => void;
  onAddListingClick: () => void;
  onSelectListingOnMap?: (listing: Listing) => void;
  onOpenJobs?: (listing: Listing) => void;
}

type AccountProfileState = {
  id: string;
  full_name: string;
  username: string;
  profile_type: "person" | "startup";
  avatar_url?: string;
  headline?: string;
  bio?: string;
  website?: string;
  twitter_url?: string;
  linkedin_url?: string;
};

export function UserProfilePanel({
  userId,
  isSignedIn,
  isAuthLoaded,
  onRequireAuth,
  userEmail = "",
  userInitials = "US",
  onClose,
  onAddListingClick,
  onSelectListingOnMap,
  onOpenJobs,
}: UserProfilePanelProps) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(isSignedIn);
  const [error, setError] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    null
  );
  const [accountProfile, setAccountProfile] =
    useState<AccountProfileState | null>(null);

  const [isEditingAccount, setIsEditingAccount] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountHeadline, setAccountHeadline] = useState("");
  const [accountBio, setAccountBio] = useState("");
  const [accountWebsite, setAccountWebsite] = useState("");
  const [accountTwitter, setAccountTwitter] = useState("");
  const [accountLinkedin, setAccountLinkedin] = useState("");
  const [savingAccount, setSavingAccount] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const syncAccountForm = (profile: AccountProfileState | null) => {
    setAccountName(profile?.full_name || "");
    setAccountHeadline(profile?.headline || "");
    setAccountBio(profile?.bio || "");
    setAccountWebsite(profile?.website || "");
    setAccountTwitter(profile?.twitter_url || "");
    setAccountLinkedin(profile?.linkedin_url || "");
  };

  const loadListings = useCallback(
    async (showLoading = false, signal?: AbortSignal) => {
      if (!isSignedIn) {
        setListings([]);
        setAccountProfile(null);
        setLoading(false);
        return;
      }
      if (showLoading) setLoading(true);
      setError(null);
      try {
        const [listingsRes, setupRes, fullProfileRes] = await Promise.all([
          fetch(`/api/listings?owner_id=${encodeURIComponent(userId)}`, {
            signal,
            cache: "no-store",
          }),
          fetch("/api/profile/setup", { signal, cache: "no-store" }),
          fetch(`/api/profile?user_id=${encodeURIComponent(userId)}`, {
            signal,
            cache: "no-store",
          }),
        ]);

        if (!listingsRes.ok) {
          throw new Error("We couldn’t load your profile. Please try again.");
        }
        const data = await listingsRes.json();
        const responseListings: Listing[] = Array.isArray(data)
          ? data
          : data.listings || [];
        const userListings = Array.from(
          new Map(responseListings.map((listing) => [listing.id, listing])).values()
        );
        setListings(userListings);
        setSelectedProfileId((current) =>
          userListings.some((listing) => listing.id === current)
            ? current
            : userListings[0]?.id ?? null
        );

        if (setupRes.ok) {
          const accountData = await setupRes.json();
          const extraProfile = fullProfileRes.ok
            ? (await fullProfileRes.json())?.profile
            : null;
          if (
            accountData.complete &&
            accountData.profile?.id &&
            accountData.profile?.username
          ) {
            const merged: AccountProfileState = {
              id: accountData.profile.id,
              full_name:
                extraProfile?.full_name || accountData.profile.full_name || "",
              username: accountData.profile.username,
              profile_type:
                accountData.profile.profile_type === "startup"
                  ? "startup"
                  : "person",
              avatar_url:
                extraProfile?.avatar_url ||
                accountData.profile.avatar_url ||
                undefined,
              headline:
                extraProfile?.headline ?? accountData.profile.headline ?? "",
              bio: extraProfile?.bio ?? accountData.profile.bio ?? "",
              website:
                extraProfile?.website ?? accountData.profile.website ?? "",
              twitter_url: extraProfile?.twitter_url ?? "",
              linkedin_url: extraProfile?.linkedin_url ?? "",
            };
            setAccountProfile(merged);
            syncAccountForm(merged);
          } else {
            setAccountProfile(null);
            syncAccountForm(null);
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to load user profile:", err);
        setError(
          err instanceof Error
            ? err.message
            : "We couldn’t load your profile. Please try again."
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [isSignedIn, userId]
  );

  useEffect(() => {
    setListings([]);
    setAccountProfile(null);
    setSelectedProfileId(null);
    setError(null);
    setIsEditingAccount(false);
    setAccountFeedback(null);
    if (!isSignedIn) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadListings(true, controller.signal);
    return () => controller.abort();
  }, [isSignedIn, userId, loadListings]);

  const handleAccountAvatarUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setAccountFeedback({
        type: "error",
        text: "Please choose an image file.",
      });
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAccountFeedback({
        type: "error",
        text: "Image size must be 5MB or less.",
      });
      e.target.value = "";
      return;
    }

    setUploadingAvatar(true);
    setAccountFeedback(null);
    try {
      const uploadResult = await uploadFileToR2(file, "logos");
      if (!uploadResult.url) throw new Error("Image upload failed.");
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar_url: uploadResult.url }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not update profile photo.");
      }
      setAccountProfile((prev) =>
        prev ? { ...prev, avatar_url: uploadResult.url } : prev
      );
      setAccountFeedback({
        type: "success",
        text: "Profile photo updated.",
      });
      toast.success("Profile photo updated");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("startupmap:profile-updated"));
      }
    } catch (err) {
      setAccountFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not update profile photo.",
      });
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleSaveAccountProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName.trim()) {
      setAccountFeedback({ type: "error", text: "Name cannot be empty." });
      return;
    }
    setSavingAccount(true);
    setAccountFeedback(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: accountName.trim(),
          headline: accountHeadline.trim() || null,
          bio: accountBio.trim() || null,
          website: accountWebsite.trim() || null,
          twitter_url: accountTwitter.trim() || null,
          linkedin_url: accountLinkedin.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not update account profile.");
      }
      setAccountProfile((prev) =>
        prev
          ? {
              ...prev,
              full_name: data.profile?.full_name ?? accountName.trim(),
              headline:
                data.profile?.headline ?? (accountHeadline.trim() || undefined),
              bio: data.profile?.bio ?? (accountBio.trim() || undefined),
              website:
                data.profile?.website ?? (accountWebsite.trim() || undefined),
              twitter_url:
                data.profile?.twitter_url ?? (accountTwitter.trim() || undefined),
              linkedin_url:
                data.profile?.linkedin_url ??
                (accountLinkedin.trim() || undefined),
            }
          : prev
      );
      setIsEditingAccount(false);
      setAccountFeedback({
        type: "success",
        text: "Account profile updated.",
      });
      toast.success("Account profile saved");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("startupmap:profile-updated"));
      }
    } catch (err) {
      setAccountFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not update account profile.",
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const activeProfile =
    listings.find((listing) => listing.id === selectedProfileId) ||
    listings[0] ||
    null;

  if (!isAuthLoaded) return <ProfileStudioSkeleton />;

  if (!isSignedIn) {
    return (
      <main className="mx-auto flex w-full max-w-2xl px-4 py-8">
        <Empty className="border-border bg-card w-full rounded-xl border p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <User />
            </EmptyMedia>
            <Badge variant="outline">Your profile</Badge>
            <EmptyTitle>Your profile starts here</EmptyTitle>
            <EmptyDescription>
              Sign in to manage your account, share updates, and add your
              startup or personal profile to the map.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" onClick={onRequireAuth}>
              Sign in to continue
            </Button>
            <p className="text-muted-foreground text-xs">
              Your public profile can be shared with a link.
            </p>
          </EmptyContent>
        </Empty>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-6">
        <ProfileStudioSkeleton />
      </div>
    );
  }

  const resolvedAccountAvatar = accountProfile?.avatar_url
    ? getPublicMediaUrl(accountProfile.avatar_url) || accountProfile.avatar_url
    : null;
  const publicHandleHref = accountProfile
    ? `/${accountProfile.profile_type === "person" ? "p" : "s"}/${
        accountProfile.username
      }`
    : "/profile/setup";

  return (
    <div className="profile-panel-stack profile-management-page mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-6">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadListings(true)}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {accountProfile ? (
        <Card aria-label="Your account profile">
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative">
                <Avatar className="size-16">
                  {resolvedAccountAvatar ? (
                    <AvatarImage
                      src={resolvedAccountAvatar}
                      alt={accountProfile.full_name || accountProfile.username}
                    />
                  ) : null}
                  <AvatarFallback className="bg-primary text-primary-foreground text-lg font-bold">
                    {(
                      accountProfile.full_name ||
                      accountProfile.username ||
                      userInitials
                    )
                      .slice(0, 2)
                      .toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  className="border-border absolute -right-1 -bottom-1 rounded-full border"
                  disabled={uploadingAvatar}
                  aria-label="Upload profile photo"
                  title="Change profile photo"
                  onClick={() => avatarInputRef.current?.click()}
                >
                  {uploadingAvatar ? <Spinner /> : <Camera />}
                </Button>
                <input
                  ref={avatarInputRef}
                  id="account-avatar-upload"
                  type="file"
                  accept="image/*"
                  aria-label="Upload profile photo"
                  className="hidden"
                  disabled={uploadingAvatar}
                  onChange={handleAccountAvatarUpload}
                />
              </div>

              <div className="flex min-w-0 flex-col gap-0.5">
                <Badge variant="outline" className="w-fit text-[10px]">
                  {accountProfile.profile_type === "person"
                    ? "Person profile"
                    : "Startup profile"}
                </Badge>
                <CardTitle className="truncate text-lg">
                  {accountProfile.full_name || accountProfile.username}
                </CardTitle>
                <CardDescription className="truncate font-mono text-xs">
                  /{accountProfile.profile_type === "person" ? "p" : "s"}/
                  {accountProfile.username}
                </CardDescription>
                {userEmail ? (
                  <p className="text-muted-foreground truncate text-xs">
                    {userEmail}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href={publicHandleHref}>
                  View profile
                  <ExternalLink data-icon="inline-end" />
                </Link>
              </Button>
              <Button
                type="button"
                variant={isEditingAccount ? "secondary" : "outline"}
                size="sm"
                onClick={() => {
                  if (isEditingAccount) {
                    syncAccountForm(accountProfile);
                    setIsEditingAccount(false);
                  } else {
                    setIsEditingAccount(true);
                  }
                }}
              >
                <Pencil data-icon="inline-start" />
                {isEditingAccount ? "Cancel" : "Edit profile"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onAddListingClick}
              >
                <Plus data-icon="inline-start" />
                Add map listing
              </Button>
              <SignOutButton redirectUrl="/">
                <Button type="button" variant="ghost" size="sm">
                  <LogOut data-icon="inline-start" />
                  Sign out
                </Button>
              </SignOutButton>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {accountFeedback ? (
              <Alert
                variant={
                  accountFeedback.type === "error" ? "destructive" : "default"
                }
              >
                <AlertDescription>{accountFeedback.text}</AlertDescription>
              </Alert>
            ) : null}

            {isEditingAccount ? (
              <form
                onSubmit={handleSaveAccountProfile}
                className="flex flex-col gap-4"
              >
                <FieldGroup className="gap-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="acc-full-name">
                        Display name
                      </FieldLabel>
                      <Input
                        id="acc-full-name"
                        type="text"
                        required
                        maxLength={80}
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="acc-headline">Headline</FieldLabel>
                      <Input
                        id="acc-headline"
                        type="text"
                        maxLength={120}
                        value={accountHeadline}
                        onChange={(e) => setAccountHeadline(e.target.value)}
                        placeholder="Founder, engineer, investor…"
                      />
                    </Field>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="acc-bio">About</FieldLabel>
                    <Textarea
                      id="acc-bio"
                      rows={3}
                      maxLength={500}
                      value={accountBio}
                      onChange={(e) => setAccountBio(e.target.value)}
                      placeholder="Tell the ecosystem what you're building"
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="acc-website">Website</FieldLabel>
                      <Input
                        id="acc-website"
                        type="url"
                        value={accountWebsite}
                        onChange={(e) => setAccountWebsite(e.target.value)}
                        placeholder="https://example.com"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="acc-twitter">X / Twitter</FieldLabel>
                      <Input
                        id="acc-twitter"
                        type="url"
                        value={accountTwitter}
                        onChange={(e) => setAccountTwitter(e.target.value)}
                        placeholder="https://x.com/handle"
                      />
                    </Field>
                  </div>

                  <Field>
                    <FieldLabel htmlFor="acc-linkedin">LinkedIn</FieldLabel>
                    <Input
                      id="acc-linkedin"
                      type="url"
                      value={accountLinkedin}
                      onChange={(e) => setAccountLinkedin(e.target.value)}
                      placeholder="https://linkedin.com/in/handle"
                    />
                  </Field>
                </FieldGroup>

                <div className="flex justify-end">
                  <Button type="submit" disabled={savingAccount}>
                    {savingAccount ? (
                      <Spinner data-icon="inline-start" />
                    ) : null}
                    {savingAccount ? "Saving…" : "Save profile"}
                  </Button>
                </div>
              </form>
            ) : accountProfile.headline ||
              accountProfile.bio ||
              accountProfile.website ||
              accountProfile.twitter_url ||
              accountProfile.linkedin_url ? (
              <div className="flex flex-col gap-2">
                {accountProfile.headline ? (
                  <p className="text-sm font-medium">
                    {accountProfile.headline}
                  </p>
                ) : null}
                {accountProfile.bio ? (
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {accountProfile.bio}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {accountProfile.website ? (
                    <Button variant="outline" size="xs" asChild>
                      <a
                        href={accountProfile.website}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {accountProfile.website
                          .replace(/^https?:\/\//, "")
                          .replace(/\/$/, "")}
                        <ExternalLink data-icon="inline-end" />
                      </a>
                    </Button>
                  ) : null}
                  {accountProfile.twitter_url ? (
                    <Button variant="outline" size="xs" asChild>
                      <a
                        href={accountProfile.twitter_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        X / Twitter
                        <ExternalLink data-icon="inline-end" />
                      </a>
                    </Button>
                  ) : null}
                  {accountProfile.linkedin_url ? (
                    <Button variant="outline" size="xs" asChild>
                      <a
                        href={accountProfile.linkedin_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        LinkedIn
                        <ExternalLink data-icon="inline-end" />
                      </a>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card aria-labelledby="profile-setup-title">
          <CardHeader className="items-center text-center">
            <Avatar className="size-14">
              <AvatarFallback className="bg-primary text-primary-foreground font-bold">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <Badge variant="outline">Complete your identity</Badge>
            <CardTitle id="profile-setup-title" className="text-xl">
              Finish setting up your profile
            </CardTitle>
            <CardDescription>
              Claim your handle to post in communities and manage your ecosystem
              presence.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button asChild>
                <Link href="/profile/setup">Complete profile setup</Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onAddListingClick}
              >
                <Plus data-icon="inline-start" />
                Add map listing
              </Button>
              <SignOutButton redirectUrl="/">
                <Button type="button" variant="ghost">
                  <LogOut data-icon="inline-start" />
                  Sign out
                </Button>
              </SignOutButton>
            </div>
            {userEmail ? (
              <p className="text-muted-foreground text-xs">
                Signed in as {userEmail}
              </p>
            ) : null}
          </CardContent>
        </Card>
      )}

      {activeProfile ? (
        <section
          className="flex flex-col gap-3"
          aria-label="Your map listings"
        >
          {listings.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                Map listings
              </span>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={activeProfile.id}
                onValueChange={(value) => {
                  if (value) setSelectedProfileId(value);
                }}
                spacing={1}
                aria-label="Switch map listing"
              >
                {listings.map((listing) => (
                  <ToggleGroupItem key={listing.id} value={listing.id}>
                    {listing.type === "person"
                      ? `p/${listing.name}`
                      : `s/${listing.name}`}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          ) : null}

          <DedicatedProfileStudio
            key={activeProfile.id}
            profile={activeProfile}
            canManageProfile={activeProfile.owner_id === userId}
            hideBackButton
            onClose={onClose}
            onSelectListingOnMap={onSelectListingOnMap}
            onProfileUpdated={() => loadListings(false)}
            onOpenJobs={onOpenJobs}
          />
        </section>
      ) : null}
    </div>
  );
}
