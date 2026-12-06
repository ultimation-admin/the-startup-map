"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Rocket, User } from "lucide-react";
import {
  asyncResourceReducer,
  idleResource,
  operationReducer,
} from "@/lib/stateMachines/asyncResource";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type ProfileType = "person" | "startup";
type SetupProfile = {
  full_name: string;
  username: string;
  profile_type: ProfileType;
  headline: string;
  bio: string;
  website: string;
};

const emptyProfile: SetupProfile = {
  full_name: "",
  username: "",
  profile_type: "person",
  headline: "",
  bio: "",
  website: "",
};
const handlePattern = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export default function ProfileSetup() {
  const router = useRouter();
  const [profile, setProfile] = useState<SetupProfile>(emptyProfile);
  const [setupResource, dispatchSetupResource] = useReducer(
    asyncResourceReducer<SetupProfile>,
    undefined,
    idleResource<SetupProfile>
  );
  const setupRequestId = useRef(0);
  const loading =
    setupResource.status === "idle" || setupResource.status === "loading";
  const [saveOperation, dispatchSaveOperation] = useReducer(operationReducer, {
    status: "idle",
  });
  const saving = saveOperation.status === "pending";
  const [availability, setAvailability] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid" | "error"
  >("idle");
  const [error, setError] = useState("");
  const [showMore, setShowMore] = useState(false);
  const normalizedUsername = profile.username.trim().toLowerCase();
  const handleValid = handlePattern.test(normalizedUsername);
  const profileUrl = useMemo(
    () =>
      `/${profile.profile_type === "person" ? "p" : "s"}/${
        normalizedUsername || "username"
      }`,
    [profile.profile_type, normalizedUsername]
  );

  useEffect(() => {
    let active = true;
    const requestId = ++setupRequestId.current;
    dispatchSetupResource({ type: "start", requestId });
    fetch("/api/profile/setup", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Could not load profile setup.");
        }
        if (data.complete) {
          router.replace("/");
          return;
        }
        if (active) {
          const nextProfile = {
            ...emptyProfile,
            ...data.profile,
          } as SetupProfile;
          setProfile(nextProfile);
          dispatchSetupResource({
            type: "success",
            requestId,
            data: nextProfile,
          });
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const message =
          reason instanceof Error
            ? reason.message
            : "Could not load profile setup.";
        setError(message);
        dispatchSetupResource({
          type: "failure",
          requestId,
          error: message,
        });
      });
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    if (!normalizedUsername) {
      setAvailability("idle");
      return;
    }
    if (!handleValid) {
      setAvailability("invalid");
      return;
    }
    setAvailability("checking");
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/profile/handle?username=${encodeURIComponent(
            normalizedUsername
          )}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Could not check username.");
        }
        setAvailability(data.available ? "available" : "taken");
      } catch {
        if (!controller.signal.aborted) setAvailability("error");
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalizedUsername, handleValid]);

  function update<K extends keyof SetupProfile>(key: K, value: SetupProfile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function submit(includeDetails: boolean) {
    if (saving) return;
    setError("");
    if (!profile.full_name.trim()) {
      setError("Add your name to continue.");
      return;
    }
    if (!handleValid) {
      setError(
        "Choose a username with 3–30 letters, numbers, underscores, or hyphens."
      );
      return;
    }
    if (availability !== "available") {
      setError(
        availability === "taken"
          ? "That username is already taken."
          : "Wait for the username check to finish."
      );
      return;
    }
    dispatchSaveOperation({ type: "start" });
    try {
      const response = await fetch("/api/profile/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: profile.full_name,
          username: normalizedUsername,
          profile_type: profile.profile_type,
          ...(includeDetails
            ? {
                headline: profile.headline,
                bio: profile.bio,
                website: profile.website,
              }
            : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Could not save your profile.");
      }
      router.push("/");
    } catch (reason) {
      const message =
        reason instanceof Error
          ? reason.message
          : "Could not save your profile.";
      setError(message);
      dispatchSaveOperation({ type: "failure", message });
    }
  }

  if (loading) {
    return (
      <main className="profile-setup-page mx-auto flex min-h-[70vh] max-w-xl items-center justify-center p-4">
        <Card className="w-full p-6">
          <div className="flex flex-col gap-4">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-72" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main className="profile-setup-page mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-8">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" title="The Startup Map">
          <img
            src="/logo.svg"
            alt="The Startup Map"
            style={{ height: "28px", width: "auto" }}
          />
        </Link>
        <Badge variant="outline">Profile setup · 1 of 1</Badge>
      </header>

      <Card aria-labelledby="profile-setup-title">
        <CardHeader>
          <p className="text-primary text-xs font-semibold tracking-wider uppercase">
            Your public identity
          </p>
          <CardTitle id="profile-setup-title" className="text-2xl">
            Set up your profile
          </CardTitle>
          <CardDescription>
            Choose the name and link people will use to find you. You can add
            the rest later.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-5">
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel>Profile type</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={profile.profile_type}
                onValueChange={(value) => {
                  if (value === "person" || value === "startup") {
                    update("profile_type", value);
                  }
                }}
                className="grid w-full grid-cols-2 gap-2"
                spacing={2}
              >
                <ToggleGroupItem
                  value="person"
                  className="data-[state=on]:border-primary data-[state=on]:bg-primary/5 flex h-auto flex-col items-start gap-1 rounded-xl border p-3.5 text-left"
                >
                  <span className="flex items-center gap-1.5 font-semibold">
                    <User />
                    Person
                  </span>
                  <span className="text-muted-foreground text-xs font-normal">
                    A founder, builder, or investor
                  </span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="startup"
                  className="data-[state=on]:border-primary data-[state=on]:bg-primary/5 flex h-auto flex-col items-start gap-1 rounded-xl border p-3.5 text-left"
                >
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Rocket />
                    Startup
                  </span>
                  <span className="text-muted-foreground text-xs font-normal">
                    A company or early venture
                  </span>
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>

            <Field>
              <FieldLabel htmlFor="profile-full-name">Name</FieldLabel>
              <Input
                id="profile-full-name"
                autoComplete="name"
                maxLength={80}
                value={profile.full_name}
                onChange={(event) => update("full_name", event.target.value)}
                placeholder={
                  profile.profile_type === "person"
                    ? "Your name"
                    : "Startup name"
                }
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="profile-username">Username</FieldLabel>
              <InputGroup>
                <InputGroupAddon align="inline-start">
                  <InputGroupText>
                    {profile.profile_type === "person" ? "/p/" : "/s/"}
                  </InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id="profile-username"
                  autoComplete="username"
                  maxLength={30}
                  value={profile.username}
                  onChange={(event) =>
                    update(
                      "username",
                      event.target.value
                        .replace(/[^a-zA-Z0-9_-]/g, "")
                        .toLowerCase()
                    )
                  }
                  placeholder="yourname"
                  aria-describedby="profile-username-help"
                />
              </InputGroup>
              <FieldDescription id="profile-username-help" aria-live="polite">
                {availability === "checking" ? (
                  "Checking username…"
                ) : availability === "available" ? (
                  <span className="text-emerald-600 font-medium">
                    Available · {profileUrl}
                  </span>
                ) : availability === "taken" ? (
                  <span className="text-destructive font-medium">
                    That username is already taken.
                  </span>
                ) : availability === "invalid" ? (
                  "Use 3–30 letters, numbers, underscores, or hyphens."
                ) : availability === "error" ? (
                  "Could not check right now. Try again."
                ) : (
                  "Your public profile link"
                )}
              </FieldDescription>
            </Field>

            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-between"
                aria-expanded={showMore}
                onClick={() => setShowMore((current) => !current)}
              >
                <span>
                  {showMore
                    ? "Optional profile details"
                    : "Add profile details"}
                </span>
                {showMore ? (
                  <ChevronUp data-icon="inline-end" />
                ) : (
                  <ChevronDown data-icon="inline-end" />
                )}
              </Button>

              {showMore ? (
                <FieldGroup className="mt-3 gap-4 border-t pt-4">
                  <Field>
                    <FieldLabel htmlFor="profile-headline">
                      Headline{" "}
                      <span className="text-muted-foreground font-normal">
                        Optional
                      </span>
                    </FieldLabel>
                    <Input
                      id="profile-headline"
                      maxLength={120}
                      value={profile.headline}
                      onChange={(event) =>
                        update("headline", event.target.value)
                      }
                      placeholder="What are you working on?"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-bio">
                      About{" "}
                      <span className="text-muted-foreground font-normal">
                        Optional
                      </span>
                    </FieldLabel>
                    <Textarea
                      id="profile-bio"
                      maxLength={500}
                      value={profile.bio}
                      onChange={(event) => update("bio", event.target.value)}
                      placeholder="A short introduction"
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="profile-website">
                      Website{" "}
                      <span className="text-muted-foreground font-normal">
                        Optional
                      </span>
                    </FieldLabel>
                    <Input
                      id="profile-website"
                      type="url"
                      value={profile.website}
                      onChange={(event) => update("website", event.target.value)}
                      placeholder="https://example.com"
                    />
                  </Field>
                </FieldGroup>
              ) : null}
            </div>
          </FieldGroup>

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              className="flex-1"
              disabled={saving || availability === "checking"}
              onClick={() => submit(showMore)}
            >
              {saving ? <Spinner data-icon="inline-start" /> : null}
              {saving ? "Saving…" : "Create profile"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving || availability === "checking"}
              onClick={() => submit(false)}
            >
              Maybe later
            </Button>
          </div>
        </CardContent>

        <CardFooter className="text-muted-foreground justify-center text-xs">
          <span>
            By continuing, you agree to our{" "}
            <Link href="/terms-of-service" className="underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy-policy" className="underline">
              Privacy Policy
            </Link>
            .
          </span>
        </CardFooter>
      </Card>
    </main>
  );
}
