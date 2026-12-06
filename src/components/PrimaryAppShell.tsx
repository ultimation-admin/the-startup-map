"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import {
  ArrowRight,
  Plus,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getFaviconMimeType, getPublicMediaUrl } from "@/lib/r2";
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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const tabs = [
  { href: "/", label: "Home", icon: "home" as const },
  { href: "/explore", label: "Explore", icon: "compass" as const },
  { href: "/activity", label: "Activity", icon: "bell" as const },
  { href: "/profile", label: "Profile", icon: "profile" as const },
];

const DISCOVER_TOPICS = [
  ["AI & deep tech", "AI"],
  ["SaaS", "SaaS"],
  ["Fintech", "Fintech"],
  ["Climate", "Climate tech"],
  ["Consumer", "D2C"],
] as const;

function FilledNavIcon({ name }: { name: "home" | "compass" | "bell" | "profile" }) {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {name === "home" ? (
        <path d="M12 2.8 2.6 10.5a1 1 0 0 0 1.3 1.5l.8-.7v8.1A1.6 1.6 0 0 0 6.3 21h4v-6.2h3.4V21h4a1.6 1.6 0 0 0 1.6-1.6v-8.1l.8.7a1 1 0 0 0 1.3-1.5L12 2.8Z" />
      ) : null}
      {name === "compass" ? (
        <>
          <path d="M12 1.75a10.25 10.25 0 1 0 0 20.5 10.25 10.25 0 0 0 0-20.5Z" />
          <path d="m15.9 8.1-2.7 5.1-5.1 2.7 2.7-5.1 5.1-2.7Z" fill="white" />
          <circle cx="12" cy="12" r="1.15" fill="white" />
        </>
      ) : null}
      {name === "bell" ? (
        <path d="M18.2 9.7a6.2 6.2 0 0 0-12.4 0c0 7-2.1 7.4-2.1 8.8 0 .6.5 1 1.1 1h14.4c.6 0 1.1-.4 1.1-1 0-1.4-2.1-1.8-2.1-8.8ZM12 22a2.6 2.6 0 0 0 2.5-1.8h-5A2.6 2.6 0 0 0 12 22Z" />
      ) : null}
      {name === "profile" ? (
        <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.6 0-8.2 2.4-8.2 5.3 0 1 .8 1.7 1.8 1.7h12.8c1 0 1.8-.7 1.8-1.7 0-2.9-3.6-5.3-8.2-5.3Z" />
      ) : null}
    </svg>
  );
}

export function PrimaryAppShell({
  children,
  logoUrl,
}: {
  children: React.ReactNode;
  logoUrl?: string | null;
}) {
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [activeLogoUrl, setActiveLogoUrl] = useState(logoUrl || "/logo.svg");
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, isSignedIn, isLoaded } = useUser();

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    setActiveLogoUrl(logoUrl || "/logo.svg");
    setLogoLoadFailed(false);
  }, [logoUrl]);

  useEffect(() => {
    const applyBrandingUpdate = (data: {
      logo_url?: string | null;
      favicon_url?: string | null;
    }) => {
      setActiveLogoUrl(getPublicMediaUrl(data.logo_url) || "/logo.svg");
      setLogoLoadFailed(false);

      const faviconUrl = getPublicMediaUrl(data.favicon_url) || "/icon.svg";
      const mimeType = getFaviconMimeType(faviconUrl);
      const iconLinks = Array.from(
        document.head.querySelectorAll<HTMLLinkElement>(
          'link[rel~="icon"], link[rel="shortcut icon"]'
        )
      );
      if (iconLinks.length === 0) {
        const icon = document.createElement("link");
        icon.rel = "icon";
        document.head.appendChild(icon);
        iconLinks.push(icon);
      }
      iconLinks.forEach((icon) => {
        icon.href = faviconUrl;
        icon.type = mimeType;
      });

      const appleIcon = document.head.querySelector<HTMLLinkElement>(
        'link[rel="apple-touch-icon"]'
      );
      if (appleIcon && mimeType === "image/png") {
        appleIcon.href = faviconUrl;
      } else if (appleIcon) {
        appleIcon.href = "/icon.png";
      }
    };

    const handleBrandingEvent = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail) applyBrandingUpdate(detail);
    };

    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel("startupmap_branding_channel");
      channel.onmessage = (event) => {
        if (event.data?.type === "BRANDING_UPDATED") {
          applyBrandingUpdate(event.data);
        }
      };
    }
    window.addEventListener("startupmap_branding_updated", handleBrandingEvent);
    return () => {
      channel?.close();
      window.removeEventListener("startupmap_branding_updated", handleBrandingEvent);
    };
  }, []);

  const refreshUnreadNotifications = useCallback(async () => {
    if (!isSignedIn) {
      setUnreadCount(0);
      return;
    }
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      setUnreadCount(
        typeof data.unread_count === "number" ? data.unread_count : 0
      );
    } catch {
      // Non-blocking badge refresh
    }
  }, [isSignedIn]);

  const refreshProfileAvatar = useCallback(async () => {
    if (!isSignedIn) {
      setCustomAvatarUrl(null);
      return;
    }
    try {
      const response = await fetch("/api/profile/setup", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = await response.json();
      const rawUrl = data?.profile?.avatar_url;
      const resolved = rawUrl
        ? getPublicMediaUrl(String(rawUrl)) || String(rawUrl)
        : null;
      setCustomAvatarUrl(resolved);
      setAvatarLoadFailed(false);
    } catch {
      // Fall back to Clerk avatar
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isMounted || !isLoaded || !isSignedIn) {
      setUnreadCount(0);
      setCustomAvatarUrl(null);
      return;
    }
    void refreshUnreadNotifications();
    void refreshProfileAvatar();

    const handleNotificationsUpdated = () =>
      void refreshUnreadNotifications();
    const handleProfileUpdated = () => void refreshProfileAvatar();
    window.addEventListener(
      "startupmap:notifications-updated",
      handleNotificationsUpdated
    );
    window.addEventListener("startupmap:profile-updated", handleProfileUpdated);
    return () => {
      window.removeEventListener(
        "startupmap:notifications-updated",
        handleNotificationsUpdated
      );
      window.removeEventListener(
        "startupmap:profile-updated",
        handleProfileUpdated
      );
    };
  }, [
    isMounted,
    isLoaded,
    isSignedIn,
    pathname,
    refreshUnreadNotifications,
    refreshProfileAvatar,
  ]);

  const isApp =
    tabs.some((tab) => tab.href === pathname) ||
    pathname === "/map" ||
    pathname === "/search" ||
    pathname === "/trending" ||
    pathname.startsWith("/profile/") ||
    pathname.startsWith("/p/") ||
    pathname.startsWith("/s/");
  if (!isApp) return <>{children}</>;

  const active = (href: string) => {
    if (href === "/") return pathname === "/" || pathname === "/trending";
    if (href === "/explore")
      return (
        pathname === "/explore" ||
        pathname === "/map" ||
        pathname === "/search"
      );
    if (href === "/profile")
      return (
        pathname === "/profile" ||
        pathname.startsWith("/profile/") ||
        pathname.startsWith("/p/") ||
        pathname.startsWith("/s/")
      );
    return pathname === href || pathname.startsWith(href + "/");
  };

  const isExploreOrMap =
    pathname === "/explore" ||
    pathname === "/map" ||
    pathname === "/search";

  const openPostComposer = () => {
    if (pathname === "/") {
      window.dispatchEvent(new Event("startupmap:compose"));
      return;
    }

    try {
      window.sessionStorage.setItem("startupmap:compose-pending", "1");
    } catch {
      // Continue to the feed even when session storage is unavailable.
    }
    router.push("/");
  };

  const resolvedProfileAvatar =
    isMounted && isLoaded && isSignedIn
      ? customAvatarUrl || user?.imageUrl || null
      : null;
  const userInitials =
    isMounted && isLoaded && isSignedIn
      ? (
          user?.firstName?.slice(0, 1) ||
          user?.primaryEmailAddress?.emailAddress?.slice(0, 1) ||
          "U"
        ).toUpperCase()
      : "";

  const renderTabIcon = (
    tab: (typeof tabs)[number],
    isActive: boolean
  ) => {
    if (tab.icon === "profile") {
      if (isMounted && isLoaded && isSignedIn) {
        return (
          <Avatar
            size="sm"
            className={cn(
              "primary-nav-avatar size-7",
              isActive && "is-active ring-primary ring-2 ring-offset-2"
            )}
          >
            {resolvedProfileAvatar && !avatarLoadFailed ? (
              <AvatarImage
                src={resolvedProfileAvatar}
                alt="Your profile"
                onError={() => setAvatarLoadFailed(true)}
              />
            ) : null}
            <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
              {userInitials || "U"}
            </AvatarFallback>
          </Avatar>
        );
      }
      return <FilledNavIcon name="profile" />;
    }

    if (tab.icon === "bell") {
      return (
        <span className="primary-nav-icon-wrap relative inline-flex items-center justify-center">
          <FilledNavIcon name="bell" />
          {unreadCount > 0 ? (
            <span
              className="primary-nav-unread-dot"
              aria-label={`${unreadCount} unread notifications`}
            />
          ) : null}
        </span>
      );
    }

    if (tab.icon === "compass") {
      return <FilledNavIcon name="compass" />;
    }

    return <FilledNavIcon name="home" />;
  };

  const renderNavLink = (tab: (typeof tabs)[number], mobile = false) => {
    const isActive = active(tab.href);
    const labelWithBadge =
      tab.icon === "bell" && unreadCount > 0
        ? `${tab.label} (${unreadCount} unread)`
        : tab.label;

    const anchor = (
      <Link
        key={tab.href}
        href={tab.href}
        className={cn(
          mobile ? "primary-mobile-link" : "primary-sidebar-link",
          isActive && "active"
        )}
        aria-label={labelWithBadge}
        aria-current={isActive ? "page" : undefined}
      >
        {renderTabIcon(tab, isActive)}
      </Link>
    );

    if (mobile) return anchor;

    return (
      <Tooltip key={tab.href}>
        <TooltipTrigger asChild>{anchor}</TooltipTrigger>
        <TooltipContent side="right">{labelWithBadge}</TooltipContent>
      </Tooltip>
    );
  };

  const sidebarLogo =
    activeLogoUrl && activeLogoUrl !== "/logo.svg" && !logoLoadFailed
      ? activeLogoUrl
      : "/brand-mark.svg";
  const mobileLogo = activeLogoUrl && !logoLoadFailed ? activeLogoUrl : "/logo.svg";

  return (
    <div
      className={`primary-app-shell ${
        isExploreOrMap ? "shell-map shell-explore" : "shell-standard"
      }`}
    >
      <aside className="primary-sidebar" aria-label="Primary navigation">
        <Link
          href="/"
          className="primary-brand"
          aria-label="The Startup Map home"
          title="The Startup Map"
        >
          {!logoLoadFailed ? (
            <img
              className="primary-brand-logo"
              src={sidebarLogo}
              alt="The Startup Map"
              onError={() => setLogoLoadFailed(true)}
            />
          ) : (
            <span
              className="primary-brand-mark"
              aria-hidden="true"
              title="The Startup Map"
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
              >
                <path d="M4 6.5 12 3l8 3.5v11L12 21l-8-3.5v-11Z" />
                <path d="m4 6.5 8 3.5 8-3.5M12 10v11" />
              </svg>
            </span>
          )}
        </Link>
        <nav className="primary-sidebar-nav" aria-label="Main sections">
          {tabs.map((tab) => renderNavLink(tab))}
        </nav>
      </aside>

      <div className="primary-app-main">
        <Link
          href="/"
          className="primary-mobile-brand"
          aria-label="The Startup Map home"
          title="The Startup Map"
        >
          {!logoLoadFailed ? (
            <img
              src={mobileLogo}
              alt="The Startup Map"
              className="primary-mobile-brand-logo"
              onError={() => setLogoLoadFailed(true)}
            />
          ) : (
            <div className="flex items-center gap-2">
              <span className="primary-brand-mark" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.2"
                >
                  <path d="M4 6.5 12 3l8 3.5v11L12 21l-8-3.5v-11Z" />
                  <path d="m4 6.5 8 3.5 8-3.5M12 10v11" />
                </svg>
              </span>
              <strong className="text-sm font-bold text-black">
                The Startup Map
              </strong>
            </div>
          )}
        </Link>

        <div className="primary-main-content">{children}</div>

        {!isExploreOrMap ? (
          <aside
            className="primary-right-rail flex flex-col gap-4"
            aria-label="Discover the community"
          >
            <form action="/explore" className="w-full">
              <InputGroup className="bg-muted/50 rounded-full">
                <InputGroupAddon align="inline-start">
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  name="q"
                  aria-label="Search startups, people, and posts"
                  placeholder="Search startups, people, posts"
                />
              </InputGroup>
            </form>

            <Card className="py-4">
              <CardHeader className="gap-1 px-4 pb-2">
                <span className="text-primary text-[11px] font-bold tracking-wider uppercase">
                  Discover
                </span>
                <CardTitle className="text-base">Find your corner</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  Meet founders, follow new ideas, and see what’s growing across
                  India.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5 px-4">
                {DISCOVER_TOPICS.map(([label, query]) => (
                  <Badge key={label} variant="secondary" asChild>
                    <Link href={`/explore?q=${encodeURIComponent(query)}`}>
                      #{label.replaceAll(" ", "")}
                    </Link>
                  </Badge>
                ))}
              </CardContent>
            </Card>

            <Card className="bg-primary text-primary-foreground border-0 py-4">
              <CardHeader className="gap-1 px-4 pb-2">
                <span className="text-primary-foreground/80 text-[11px] font-bold tracking-wider uppercase">
                  Around you
                </span>
                <CardTitle className="text-primary-foreground text-base">
                  Out in the ecosystem?
                </CardTitle>
                <CardDescription className="text-primary-foreground/85 text-xs">
                  Find startups and people near you.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4">
                <Button variant="secondary" size="sm" asChild>
                  <Link href="/explore">
                    Explore the map
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <footer className="rail-footer flex flex-col gap-2 pt-1">
              <Separator />
              <nav
                className="rail-legal-links flex flex-wrap items-center gap-1.5"
                aria-label="Legal"
              >
                <Link href="/terms-of-service" className="rail-legal-link">
                  Terms of Service
                </Link>
                <span className="rail-legal-separator" aria-hidden="true">
                  ·
                </span>
                <Link href="/privacy-policy" className="rail-legal-link">
                  Privacy Policy
                </Link>
              </nav>
              <div className="rail-copyright">
                <span>Made for people building what’s next.</span>
                <span>© {new Date().getFullYear()} The Startup Map</span>
              </div>
            </footer>
          </aside>
        ) : null}
      </div>

      <nav className="primary-mobile-nav" aria-label="Primary navigation">
        {tabs.map((tab) => renderNavLink(tab, true))}
      </nav>

      <Button
        size="icon"
        className="primary-mobile-create rounded-full"
        type="button"
        aria-label="Create a post"
        title="Create a post"
        onClick={openPostComposer}
      >
        <Plus />
      </Button>
    </div>
  );
}
