import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { UserProfile } from "@/lib/db";
import { getPublicMediaUrl } from "@/lib/r2";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { Separator } from "@/components/ui/separator";

export default function PublicAccountProfile({
  profile,
}: {
  profile: UserProfile;
}) {
  const name =
    profile.full_name?.trim() || profile.username || "Startup Map member";
  const prefix = profile.profile_type === "person" ? "p" : "s";
  const avatarUrl = profile.avatar_url
    ? getPublicMediaUrl(profile.avatar_url) || profile.avatar_url
    : null;

  return (
    <main className="public-account-page mx-auto flex w-full max-w-xl flex-col px-4 py-8">
      <Card>
        <CardHeader className="items-center gap-3 text-center">
          <Avatar className="size-20">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt={name} /> : null}
            <AvatarFallback className="bg-primary text-primary-foreground text-xl font-bold">
              {name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <Badge variant="outline">
            {profile.profile_type === "person"
              ? "Member profile"
              : "Startup profile"}
          </Badge>
          <div className="flex flex-col gap-1">
            <CardTitle className="text-2xl">{name}</CardTitle>
            <CardDescription className="font-mono text-xs">
              /{prefix}/{profile.username}
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col items-center gap-3 text-center">
          {profile.headline ? (
            <p className="text-sm font-medium">{profile.headline}</p>
          ) : null}
          {profile.bio ? (
            <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
              {profile.bio}
            </p>
          ) : null}
          {profile.website ? (
            <Button variant="outline" size="sm" asChild>
              <a href={profile.website} target="_blank" rel="noreferrer">
                {profile.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                <ExternalLink data-icon="inline-end" />
              </a>
            </Button>
          ) : null}
        </CardContent>

        <Separator />

        <CardFooter className="justify-between gap-3 pt-4 text-xs">
          <span className="text-muted-foreground">On The Startup Map</span>
          <Button size="sm" asChild>
            <Link href="/sign-up">Create your profile</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
