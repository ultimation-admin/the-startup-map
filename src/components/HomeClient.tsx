"use client";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap } from "maplibre-gl";
import { ArrowRight, BadgeCheck, RotateCcw, X } from "lucide-react";
import type { Listing } from "@/lib/db";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const Map = dynamic(
  () => import("@/components/ui/map").then((mod) => mod.Map),
  { ssr: false }
);
const MapMarker = dynamic(
  () => import("@/components/ui/map").then((mod) => mod.MapMarker),
  { ssr: false }
);
const MarkerContent = dynamic(
  () => import("@/components/ui/map").then((mod) => mod.MarkerContent),
  { ssr: false }
);
import type { ExploreCategory } from "@/components/SearchPage";

const AddListingForm = dynamic(() => import("@/components/AddListingForm").then((mod) => mod.AddListingForm));
const UserProfilePanel = dynamic(() => import("@/components/UserProfilePanel").then((mod) => mod.UserProfilePanel));
const DedicatedProfileStudio = dynamic(() => import("@/components/DedicatedProfileStudio").then((mod) => mod.DedicatedProfileStudio));
const CommunityFeed = dynamic(() => import("@/components/CommunityFeed").then((mod) => mod.CommunityFeed));
const SearchPage = dynamic(() => import("@/components/SearchPage").then((mod) => mod.SearchPage));
const ActivityPage = dynamic(() => import("@/components/ActivityPage").then((mod) => mod.ActivityPage));
const JobPostingsModal = dynamic(() => import("@/components/JobPostingsModal").then((mod) => mod.JobPostingsModal));
const FeedOnboardingModal = dynamic(() => import("@/components/FeedOnboardingModal").then((mod) => mod.FeedOnboardingModal));
const SignInHeaderIllustration = dynamic(() => import("@/components/AuthIllustrations").then((mod) => mod.SignInHeaderIllustration));
const SignUpHeaderIllustration = dynamic(() => import("@/components/AuthIllustrations").then((mod) => mod.SignUpHeaderIllustration));

import { SearchIcon, MapPinIcon } from "@/components/Icons";
import {
  CityDropdownSelector,
  CITIES,
  CITY_COORDS,
  CITY_BOUNDS,
} from "@/components/CityDropdown";

import {
  SignIn,
  SignUp,
  useUser,
} from "@clerk/nextjs";

import {
  FilterDropdown,
  TYPE_OPTIONS,
  STARTUP_STAGE_OPTIONS,
  STARTUP_SECTOR_OPTIONS,
  PEOPLE_ROLE_OPTIONS,
  PEOPLE_SECTOR_OPTIONS,
  VC_STAGE_OPTIONS,
  VC_TYPE_OPTIONS,
} from "@/components/FilterDropdowns";

async function fetchListingPages(
  filters: URLSearchParams,
  signal?: AbortSignal,
  onPage?: (items: Listing[]) => void
): Promise<Listing[]> {
  const allListings: Listing[] = [];
  const seenListingIds = new Set<string>();
  let cursor: string | null = null;
  let pagesFetched = 0;

  do {
    if (signal?.aborted) throw new DOMException("Request was cancelled.", "AbortError");
    const params = new URLSearchParams(filters);
    params.set("limit", "250");
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(`/api/listings?${params.toString()}`, {
      signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Listings could not be loaded.");
    const data = await response.json();
    if (signal?.aborted) throw new DOMException("Request was cancelled.", "AbortError");
    const page: Listing[] = Array.isArray(data) ? data : (data.listings || []);
    const uniquePage = page.filter((listing) => {
      if (seenListingIds.has(listing.id)) return false;
      seenListingIds.add(listing.id);
      return true;
    });
    allListings.push(...uniquePage);
    onPage?.(uniquePage);
    cursor = data.next_cursor || null;
    pagesFetched += 1;
  } while (cursor && pagesFetched < 100);

  return allListings;
}

function mergeListingsById(current: Listing[], incoming: Listing[]): Listing[] {
  const listingsById = new globalThis.Map(current.map((listing) => [listing.id, listing]));
  for (const listing of incoming) listingsById.set(listing.id, listing);
  return Array.from(listingsById.values());
}

const clerkInlineAppearance = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full shadow-none border-0 p-0 bg-transparent",
    card: "w-full shadow-none border-0 p-0 bg-transparent flex flex-col",
    header: "hidden",
    headerTitle: "hidden",
    headerSubtitle: "hidden",
    main: "flex flex-col gap-0 p-0 m-0",
    form: "order-1 flex flex-col p-0 m-0",
    formFieldRow: "mb-1.5",
    formField: "mb-1.5",
    formFieldLabelRow: "block mb-0.5",
    formFieldLabel: "text-[11.5px] font-semibold text-[#757575] normal-case block mb-0.5",
    formFieldInput:
      "rounded-[10px] border border-transparent bg-[#E3E3E3] focus:bg-white focus:border-[#000000] focus:ring-2 focus:ring-[#000000]/25 text-[13px] px-3 text-black font-medium transition-colors duration-150 placeholder:text-[#757575] h-[38px]",
    formButtonPrimary:
    "bg-[#084eee] hover:bg-[#063fc6] text-white font-semibold rounded-[10px] h-[38px] text-[13px] normal-case shadow-none transition-colors mt-1",
    dividerRow: "order-2 my-2",
    dividerLine: "bg-[#E3E3E3]",
    dividerText: "text-[11px] font-medium text-[#757575] lowercase px-2 bg-white",
    socialButtons: "order-3 flex flex-col gap-1.5 m-0",
    socialButtonsRoot: "order-3 m-0",
    socialButtonsBlockButton:
      "rounded-[8px] border border-[#E3E3E3] bg-white hover:bg-[#E3E3E3] text-black text-[13px] font-semibold h-[38px] px-4 transition-colors duration-150 shadow-none",
    socialButtonsBlockButtonText: "font-semibold text-[13px] text-black",
    footer: "hidden",
    footerAction: "hidden",
    identityPreview: "rounded-[10px] border border-[#E3E3E3] bg-[#E3E3E3] p-2 text-xs",
  },
};

function ClerkUserSubscriber({
  onAuthChange,
}: {
  onAuthChange: (auth: { user: any; isSignedIn: boolean; isLoaded: boolean }) => void;
}) {
  const { user, isSignedIn, isLoaded } = useUser();
  const prevRef = useRef<{ userId: string; isSignedIn: boolean; isLoaded: boolean }>({
    userId: "",
    isSignedIn: false,
    isLoaded: false,
  });

  useEffect(() => {
    const currentUserId = user?.id || "";
    const currentIsSignedIn = !!isSignedIn;
    const currentIsLoaded = !!isLoaded;

    if (
      currentUserId !== prevRef.current.userId ||
      currentIsSignedIn !== prevRef.current.isSignedIn ||
      currentIsLoaded !== prevRef.current.isLoaded
    ) {
      prevRef.current = { userId: currentUserId, isSignedIn: currentIsSignedIn, isLoaded: currentIsLoaded };
      onAuthChange({ user: user || null, isSignedIn: currentIsSignedIn, isLoaded: currentIsLoaded });
    }
  }, [user, isSignedIn, isLoaded, onAuthChange]);

  return null;
}

interface HomeClientProps {
  initialTab?: "home" | "explore" | "search" | "trending" | "map" | "activity" | "profile";
  initialListings?: Listing[];
}

export default function HomeClient({ initialTab = "home", initialListings }: HomeClientProps) {
  const router = useRouter();
  const tab = initialTab;
  const isExploreTab = tab === "explore" || tab === "map" || tab === "search";
  const isMapTab = isExploreTab;
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  const [authData, setAuthData] = useState<{ user: any; isSignedIn: boolean; isLoaded: boolean }>({
    user: null,
    isSignedIn: false,
    isLoaded: false,
  });
  const { user: clerkUser, isSignedIn, isLoaded: isClerkLoaded } = authData;

  const handleAuthChange = useCallback((auth: { user: any; isSignedIn: boolean; isLoaded: boolean }) => {
    setAuthData(auth);
  }, []);
  const [listings, setListings] = useState<Listing[]>(() => initialListings || []);
  const initialListingsRequest = useRef<Promise<Listing[]> | null>(null);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [query, setQuery] = useState("");

  // Primary Type selection
  const [selectedType, setSelectedType] = useState("All Types");
  const [searchCategory, setSearchCategory] = useState<ExploreCategory>("All");
  const [exploreResultCount, setExploreResultCount] = useState<number | null>(null);

  // Secondary Type-Specific filter selections
  const [selectedStage, setSelectedStage] = useState("All Stages");
  const [selectedSector, setSelectedSector] = useState("All Sectors");
  const [selectedRole, setSelectedRole] = useState("All Roles");
  const [selectedVcStage, setSelectedVcStage] = useState("All Investment Stages");
  const [selectedVcType, setSelectedVcType] = useState("All Fund Types");
  const [selectedCity, setSelectedCity] = useState("All Cities");

  const handleTypeSelect = (type: string) => {
    setSelectedType(type);
    setSelectedStage("All Stages");
    setSelectedSector("All Sectors");
    setSelectedRole("All Roles");
    setSelectedVcStage("All Investment Stages");
    setSelectedVcType("All Fund Types");
  };
  const [mobileTab, setMobileTab] = useState<"feed" | "map">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const pathParts = window.location.pathname.split("/").filter(Boolean);
      if (params.get("q") || params.get("view") === "add-listing" || (pathParts.length === 2 && (pathParts[0] === "p" || pathParts[0] === "s"))) {
        return "feed";
      }
    }
    return isExploreTab ? "map" : "feed";
  });
  const [pickedCoords, setPickedCoords] = useState<[number, number] | null>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [mapError, setMapError] = useState(false);
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [profileLookupError, setProfileLookupError] = useState(false);

  useEffect(() => {
    if (!isMounted || map) return;
    const timer = window.setTimeout(() => setMapError(true), 12000);
    return () => window.clearTimeout(timer);
  }, [isMounted, map, mapRetryKey]);


  const [loading, setLoading] = useState(() => !(initialListings && initialListings.length > 0));
  type LeftView = "explore" | "add-listing" | "sign-in" | "sign-up" | "profile" | "studio" | "feed";
  const [leftView, setLeftView] = useState<LeftView>(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const v = urlParams.get("view");
      if (v === "sign-in" || v === "sign-up") return v as LeftView;
      const pathname = window.location.pathname.replace(/^\/|\/$/g, "");
      if (pathname === "sign-in" || pathname === "sign-up") return pathname as LeftView;
    }
    return "explore";
  });

  const [activeProfileForStudio, setActiveProfileForStudio] = useState<Listing | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [showFeedOnboarding, setShowFeedOnboarding] = useState(false);
  const [userInterests, setUserInterests] = useState<string[]>([]);
  const [userJoinedCommunities, setUserJoinedCommunities] = useState<string[]>([]);

  const hasActiveFilters = useMemo(() => {
    return (
      selectedCity !== "All Cities" ||
      selectedType !== "All Types" ||
      selectedStage !== "All Stages" ||
      selectedSector !== "All Sectors" ||
      selectedRole !== "All Roles" ||
      selectedVcStage !== "All Investment Stages" ||
      selectedVcType !== "All Fund Types" ||
      query !== ""
    );
  }, [selectedCity, selectedType, selectedStage, selectedSector, selectedRole, selectedVcStage, selectedVcType, query]);

  const handleResetFilters = () => {
    setSelectedCity("All Cities");
    setSelectedType("All Types");
    setSelectedStage("All Stages");
    setSelectedSector("All Sectors");
    setSelectedRole("All Roles");
    setSelectedVcStage("All Investment Stages");
    setSelectedVcType("All Fund Types");
    setQuery("");
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("city")) setSelectedCity(params.get("city")!.slice(0, 120));
    if (params.has("type")) setSelectedType(params.get("type")!.slice(0, 40));
    if (params.has("stage")) setSelectedStage(params.get("stage")!.slice(0, 100));
    if (params.has("sector")) setSelectedSector(params.get("sector")!.slice(0, 100));
    if (params.has("role")) setSelectedRole(params.get("role")!.slice(0, 100));
    if (params.has("vc_stage")) setSelectedVcStage(params.get("vc_stage")!.slice(0, 100));
    if (params.has("vc_type")) setSelectedVcType(params.get("vc_type")!.slice(0, 100));
  }, []);

  // 3-State touch-draggable bottom sheet ("collapsed" | "default" | "max")
  const [mobileDrawerState, setMobileDrawerState] = useState<"collapsed" | "default" | "max">("default");
  const [dragOffsetY, setDragOffsetY] = useState<number | null>(null);

  useEffect(() => {
    if (map && mobileTab === "map") {
      const timer = setTimeout(() => {
        map.resize();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [mobileTab, map]);

  useEffect(() => {
    if (map) {
      const timer = setTimeout(() => {
        map.resize();
      }, 330);
      return () => clearTimeout(timer);
    }
  }, [mobileDrawerState, map]);

  const touchStartRef = useRef<{ startY: number; startTime: number; initialState: "collapsed" | "default" | "max" } | null>(null);
  const touchLastRef = useRef<{ lastY: number; lastTime: number; velocityY: number }>({ lastY: 0, lastTime: 0, velocityY: 0 });
  const rafIdRef = useRef<number | null>(null);

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    const isHandle = !!targetEl.closest(".mobile-drawer-handle-bar");

    // Prevent sheet drag initiation if scrolling content inside controls-scroll unless touch starts on handle bar or scrollTop is 0
    if (!isHandle) {
      const scrollEl = targetEl.closest(".controls-scroll") as HTMLElement;
      if (scrollEl && scrollEl.scrollTop > 0) {
        return;
      }
    }

    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const now = Date.now();
    touchStartRef.current = { startY: clientY, startTime: now, initialState: mobileDrawerState };
    touchLastRef.current = { lastY: clientY, lastTime: now, velocityY: 0 };
    setDragOffsetY(0);
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    if (!touchStartRef.current) return;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const deltaY = clientY - touchStartRef.current.startY;

    const targetEl = e.target as HTMLElement;
    const isHandle = !!targetEl.closest(".mobile-drawer-handle-bar");
    if (!isHandle && deltaY < 0 && mobileDrawerState === "max") {
      // User is scrolling content upwards in max state, let native scroll handle it
      return;
    }

    const now = Date.now();
    const dt = Math.max(1, now - touchLastRef.current.lastTime);
    const dy = clientY - touchLastRef.current.lastY;
    const velocityY = dy / dt; // px / ms

    touchLastRef.current = { lastY: clientY, lastTime: now, velocityY };

    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = requestAnimationFrame(() => {
      setDragOffsetY(deltaY);
    });
  };

  const handleDrawerTouchEnd = () => {
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    if (!touchStartRef.current || dragOffsetY === null) {
      touchStartRef.current = null;
      setDragOffsetY(null);
      return;
    }

    const deltaY = dragOffsetY;
    const { initialState } = touchStartRef.current;
    const { velocityY } = touchLastRef.current;

    if (Math.abs(deltaY) < 8) {
      if (initialState === "collapsed") setMobileDrawerState("default");
      else if (initialState === "default") setMobileDrawerState("max");
      else setMobileDrawerState("default");
    } else if (velocityY < -0.2 || deltaY < -30) {
      if (initialState === "collapsed") setMobileDrawerState("default");
      else if (initialState === "default") setMobileDrawerState("max");
      else setMobileDrawerState("max");
    } else if (velocityY > 0.2 || deltaY > 30) {
      if (initialState === "max") setMobileDrawerState("default");
      else if (initialState === "default") setMobileDrawerState("collapsed");
      else setMobileDrawerState("collapsed");
    }

    touchStartRef.current = null;
    setDragOffsetY(null);
  };

  // Automatically sync Clerk user profile with D1 database upon sign-in/up and check feed onboarding status
  useEffect(() => {
    if (isSignedIn && clerkUser) {
      const onboardedKey = `startupmap_feed_onboarded_${clerkUser.id}`;
      const hasOnboarded = typeof window !== "undefined" ? localStorage.getItem(onboardedKey) : "true";

      if (typeof window !== "undefined") {
        const savedInt = localStorage.getItem(`startupmap_interests_${clerkUser.id}`);
        if (savedInt) {
          try { setUserInterests(JSON.parse(savedInt)); } catch {}
        }
        const savedCom = localStorage.getItem(`startupmap_communities_${clerkUser.id}`);
        if (savedCom) {
          try { setUserJoinedCommunities(JSON.parse(savedCom)); } catch {}
        }
      }

      fetch(`/api/listings?owner_id=${encodeURIComponent(clerkUser.id)}`)
        .then((res) => res.json())
        .then((data) => {
          const listings = Array.isArray(data) ? data : (data.listings || []);
          const isApproved = listings.some((l: any) => l.review_state === "verified");
          const dismissedAt = Number(localStorage.getItem(`startupmap_feed_onboarding_dismissed_${clerkUser.id}`) || 0);
          const recentlyDismissed = dismissedAt > 0 && Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000;
          if (isApproved && !hasOnboarded && !recentlyDismissed) {
            setShowFeedOnboarding(true);
          }
        })
        .catch(() => {});

      fetch("/api/profile/sync", { method: "POST" })
        .then((res) => res.json())
        .then((data) => {
          if (data && data.profileComplete === false) {
            if (window.location.pathname !== "/profile/setup") {
              window.location.assign("/profile/setup");
            }
          } else if (leftView === "sign-in" || leftView === "sign-up") {
            setLeftView("explore");
          }
        })
        .catch((err) => {
          console.error("Failed to sync Clerk user profile:", err);
          if (leftView === "sign-in" || leftView === "sign-up") {
            setLeftView("explore");
          }
        });
    } else if (isSignedIn && (leftView === "sign-in" || leftView === "sign-up")) {
      setLeftView("explore");
    }
  }, [isSignedIn, clerkUser, leftView]);

  // Parse filters from URL search params on client mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const searchParams = new URLSearchParams(window.location.search);
      const city = searchParams.get("city");
      const type = searchParams.get("type");
      const stage = searchParams.get("stage");
      const sector = searchParams.get("sector");
      const role = searchParams.get("role");
      const vcStage = searchParams.get("vc_stage");
      const vcType = searchParams.get("vc_type");
      const q = searchParams.get("q");
      const viewParam = searchParams.get("view");

      if (viewParam && ["sign-in", "sign-up", "add-listing"].includes(viewParam)) {
        setLeftView(viewParam as LeftView);
      }
      if (city) setSelectedCity(city);
      if (type) setSelectedType(type);
      if (stage) setSelectedStage(stage);
      if (sector) setSelectedSector(sector);
      if (role) setSelectedRole(role);
      if (vcStage) setSelectedVcStage(vcStage);
      if (vcType) setSelectedVcType(vcType);
      if (q) {
        setQuery(q);
        setIsSearchOpen(true);
      }
    }
  }, []);

  // Sync active filters to URL search parameters without triggering a full page reload
  const isFilterMounted = useRef(false);
  useEffect(() => {
    if (!isFilterMounted.current) {
      isFilterMounted.current = true;
      return;
    }
    if (typeof window === "undefined") return;

    const url = new URL(window.location.href);
    const searchParams = url.searchParams;

    if (selectedCity && selectedCity !== "All Cities") searchParams.set("city", selectedCity);
    else searchParams.delete("city");

    if (selectedType && selectedType !== "All Types") searchParams.set("type", selectedType);
    else searchParams.delete("type");

    if (selectedStage && selectedStage !== "All Stages") searchParams.set("stage", selectedStage);
    else searchParams.delete("stage");

    if (selectedSector && selectedSector !== "All Sectors") searchParams.set("sector", selectedSector);
    else searchParams.delete("sector");

    if (selectedRole && selectedRole !== "All Roles") searchParams.set("role", selectedRole);
    else searchParams.delete("role");

    if (selectedVcStage && selectedVcStage !== "All Investment Stages") searchParams.set("vc_stage", selectedVcStage);
    else searchParams.delete("vc_stage");

    if (selectedVcType && selectedVcType !== "All Fund Types") searchParams.set("vc_type", selectedVcType);
    else searchParams.delete("vc_type");

    if (query && query.trim() !== "") searchParams.set("q", query);
    else searchParams.delete("q");

    const newSearch = searchParams.toString();
    const newPath = url.pathname + (newSearch ? `?${newSearch}` : "");
    window.history.replaceState(window.history.state, "", newPath);
  }, [selectedCity, selectedType, selectedStage, selectedSector, selectedRole, selectedVcStage, selectedVcType, query]);

  const loadListings = async () => {
    try {
      const loadedListings = await fetchListingPages(new URLSearchParams());
      setListings(loadedListings);
    } catch (err) {
      console.error("Failed to load listings:", err);
    }
  };
  const selectedCardRef = useRef<HTMLDivElement>(null);

  // Modals state
  const [jobsListing, setJobsListing] = useState<Listing | null>(null);

  const isProgrammaticFlyRef = useRef(false);
  const selectedCityRef = useRef(selectedCity);
  useEffect(() => {
    selectedCityRef.current = selectedCity;
  }, [selectedCity]);

  const flyToCity = (city: string, mapObj: MapLibreMap | null) => {
    if (!mapObj) return;
    isProgrammaticFlyRef.current = true;

    if (city === "All Cities") {
      mapObj.flyTo({
        center: [78.96, 22.0],
        zoom: 4.3,
        pitch: 0,
        bearing: 0,
        speed: 0.9,
        curve: 1.42,
        duration: 1200,
        essential: true,
      });
    } else {
      const bounds = CITY_BOUNDS[city];
      if (bounds) {
        mapObj.fitBounds(bounds, {
          padding: 12,
          maxZoom: 13.7,
          pitch: 60,
          bearing: -10,
          speed: 0.9,
          curve: 1.42,
          duration: 1200,
          essential: true,
        });
      } else {
        const coords = CITY_COORDS[city];
        if (coords) {
          mapObj.flyTo({
            center: coords,
            zoom: 13.2,
            pitch: 60,
            bearing: -10,
            speed: 0.9,
            curve: 1.42,
            duration: 1200,
            essential: true,
          });
        }
      }
    }
  };

  useEffect(() => {
    if (!map) return;

    const handleMapMove = () => {
      if (isProgrammaticFlyRef.current) {
        isProgrammaticFlyRef.current = false;
        return;
      }
      const city = selectedCityRef.current;
      if (city === "All Cities") return;

      const bounds = CITY_BOUNDS[city];
      if (!bounds) return;

      const center = map.getCenter();
      const currentZoom = map.getZoom();
      const [[swLng, swLat], [neLng, neLat]] = bounds;

      const isOutsideCity =
        center.lng < swLng || center.lng > neLng || center.lat < swLat || center.lat > neLat;
      const isZoomedOut = currentZoom < 9.2;

      if (isOutsideCity || isZoomedOut) {
        setSelectedCity("All Cities");
      }
    };

    map.on("moveend", handleMapMove);

    // Initial camera positioning if reload specifies a city in URL
    const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const cityParam = searchParams.get("city") || selectedCity;
    const pathParts = typeof window !== "undefined" ? window.location.pathname.split("/").filter(Boolean) : [];
    const isProfileRoute = pathParts.length === 2 && (pathParts[0] === "p" || pathParts[0] === "s");

    if (cityParam && cityParam !== "All Cities" && !isProfileRoute) {
      flyToCity(cityParam, map);
    }

    return () => {
      map.off("moveend", handleMapMove);
    };
  }, [map]);

  // Configure Map Labels:
  // 1. "All Cities" view: ONLY display the 6 cities in our selector.
  // 2. Zoomed city view: City name in H2 sizing (20px), ONLY Tier-1 key startup hub area names in fixed H4 sizing (11px).
  useEffect(() => {
    if (!map) return;

    const ALLOWED_ALL_CITIES = [
      "Bengaluru", "Bangalore",
      "Delhi", "New Delhi", "Delhi NCR",
      "Mumbai", "Bombay",
      "Hyderabad",
      "Pune",
      "Chennai", "Madras"
    ];

    const IMPORTANT_AREAS = [
      // ===== BENGALURU =====
      "Koramangala", "Indiranagar", "Whitefield", "HSR Layout", "Electronic City",
      "Jayanagar", "JP Nagar", "Marathahalli", "Bellandur", "MG Road", "Hebbal",
      "Yelahanka", "Rajajinagar", "Malleshwaram", "Banashankari", "Sarjapur",
      "Sarjapur Road", "BTM Layout", "Domlur", "Kalyan Nagar", "Richmond Town",
      "Vasanth Nagar", "Sadashivnagar", "Frazer Town", "Ulsoor", "Cunningham Road",
      "Commercial Street", "Lavelle Road", "Residency Road", "Old Airport Road",
      "CV Raman Nagar", "Kammanahalli", "Banaswadi", "HRBR Layout", "Kaggadasapura",
      "Doddanekundi", "Hoodi", "KR Puram", "Kadubeesanahalli", "Brookefield",
      "Varthur", "Bannerghatta Road", "Arekere", "Hulimavu", "Gottigere",
      "Kumaraswamy Layout", "Padmanabhanagar", "Uttarahalli", "Kengeri", "Nagarbhavi",
      "Vijayanagar", "Basaveshwaranagar", "Yeshwanthpur", "Peenya", "Mathikere",
      "RMV 2nd Stage", "Sanjay Nagar", "RT Nagar", "Sahakar Nagar", "Thanisandra",
      "Hennur", "Horamavu", "Ramamurthy Nagar", "Electronic City Phase 1", "Electronic City Phase 2",

      // ===== DELHI NCR =====
      "Gurgaon", "Gurugram", "Cyber City", "DLF Cyber City", "DLF Phase 1", "DLF Phase 2",
      "DLF Phase 3", "DLF Phase 4", "DLF Phase 5", "Golf Course Road", "Golf Course Extension",
      "Sohna Road", "MG Road Gurgaon", "Udyog Vihar", "Noida", "Greater Noida", "Noida Sector 62",
      "Noida Sector 18", "Noida Sector 63", "Noida Sector 125", "Noida Sector 132", "Noida Sector 142",
      "Connaught Place", "South Delhi", "Hauz Khas", "Okhla", "Faridabad", "Ghaziabad",
      "Dwarka", "Saket", "Nehru Place", "Cyber Hub", "Vasant Kunj", "Aerocity", "Vasant Vihar",
      "Greater Kailash", "GK 1", "GK 2", "Defence Colony", "Lajpat Nagar", "Karol Bagh",
      "Pitampura", "Rohini", "Janakpuri", "Rajouri Garden", "Netaji Subhash Place", "NSP",
      "Laxmi Nagar", "Preet Vihar", "Mayur Vihar", "Indirapuram", "Vaishali", "Crossings Republik",

      // ===== MUMBAI =====
      "Bandra", "Bandra East", "Bandra West", "BKC", "Bandra Kurla Complex", "Powai",
      "Lower Parel", "Andheri", "Andheri East", "Andheri West", "Worli", "Juhu",
      "Nariman Point", "Thane", "Navi Mumbai", "Malad", "Goregaon", "Vashi", "Prabhadevi",
      "Mahalaxmi", "Dadar", "Matunga", "Sion", "Kurla", "Ghatkopar", "Vikhroli",
      "Kanjurmarg", "Bhandup", "Mulund", "Thane West", "Thane East", "Belapur", "CBD Belapur",
      "Kharghar", "Nerul", "Airoli", "Ghansoli", "Juhu Scheme", "Santacruz", "Vile Parle",
      "Borivali", "Kandivali", "Chembur", "Trombay", "Colaba", "Fort", "Marine Lines", "Churchgate",

      // ===== HYDERABAD =====
      "HITEC City", "Hitech City", "Gachibowli", "Madhapur", "Jubilee Hills", "Banjara Hills",
      "Kondapur", "Kukatpally", "Begumpet", "Secunderabad", "Financial District", "Nanakramguda",
      "Raidurg", "Manikonda", "Khajaguda", "Puppalguda", "Hafeezpet", "Miyapur", "KPHB",
      "Ameerpet", "SR Nagar", "Panjagutta", "Somajiguda", "Himayatnagar", "Abids", "Koti",
      "LB Nagar", "Dilsukhnagar", "Uppal", "Nacharam", "Tarnaka", "Malkajgiri", "Kompally",

      // ===== PUNE =====
      "Baner", "Hinjewadi", "Hinjawadi", "Viman Nagar", "Kharadi", "Kothrud", "Aundh",
      "Hadapsar", "Wakad", "Pimple Saudagar", "Magarpatta", "Balewadi", "Pashan", "Bavdhan",
      "Kalyani Nagar", "Koregaon Park", "Camp", "JM Road", "FC Road", "Shivajinagar",
      "Deccan", "Swargate", "Katraj", "Bibwewadi", "Wanowrie", "Nibm", "Kondhwa",
      "Undri", "Pimpri", "Chinchwad", "Tathawade", "Ravet", "Pimple Nilakh", "Bhosari",

      // ===== CHENNAI =====
      "OMR", "Guindy", "Velachery", "T. Nagar", "T Nagar", "Adyar", "Nungambakkam",
      "Taramani", "Perungudi", "Anna Nagar", "Sholinganallur", "Egmore", "Mylapore",
      "Alwarpet", "Besant Nagar", "Kotturpuram", "Royapettah", "Mount Road", "Porur",
      "Vadapalani", "Kodambakkam", "Koyambedu", "Ambattur", "Chromepet", "Tambaram",
      "Navalur", "Siruseri", "Karapakkam", "Thoraipakkam", "Pallavaram"
    ];

    const configureMapLabels = () => {
      try {
        const style = map.getStyle();
        if (!style || !style.layers) return;

        const bounds = selectedCity !== "All Cities" ? CITY_BOUNDS[selectedCity] : null;

        let cityPolygonGeoJSON: any = null;
        if (bounds) {
          const [[swLng, swLat], [neLng, neLat]] = bounds;
          cityPolygonGeoJSON = {
            type: "Polygon",
            coordinates: [[
              [swLng, swLat],
              [neLng, swLat],
              [neLng, neLat],
              [swLng, neLat],
              [swLng, swLat],
            ]],
          };
        }

        style.layers.forEach((layer) => {
          if (layer.type === "symbol") {
            const id = layer.id.toLowerCase();

            // 1. MAIN CITY LABEL LAYER (matches place_city, place_city_large, place_city_medium, place_city_small, place_capital)
            const isMainCityLayer =
              id.includes("city") ||
              id.includes("capital") ||
              id.includes("metropolis");

            // 2. ROAD / HIGHWAY / EXPRESSWAY LABEL LAYER
            const isRoadLayer =
              id.includes("road") ||
              id.includes("highway") ||
              id.includes("transportation") ||
              id.includes("street") ||
              id.includes("way");

            // 3. AREA / SUBURB / LOCALITY / TOWN LAYER
            const isAreaLayer =
              id.includes("suburb") ||
              id.includes("neighbourhood") ||
              id.includes("locality") ||
              id.includes("town") ||
              id.includes("village") ||
              id.includes("district") ||
              id.includes("place");

            if (selectedCity === "All Cities") {
              if (isMainCityLayer) {
                // In All Cities view: display the 6 selector cities cleanly in subtle 13px size
                map.setLayoutProperty(layer.id, "visibility", "visible");
                try {
                  map.setLayoutProperty(layer.id, "text-size", 13);
                  map.setLayoutProperty(layer.id, "text-allow-overlap", true);
                  map.setFilter(layer.id, [
                    "match",
                    ["get", "name"],
                    ALLOWED_ALL_CITIES,
                    true,
                    false,
                  ]);
                } catch (e) {
                  map.setFilter(layer.id, null);
                }
              } else if (isRoadLayer) {
                // Keep major highways/expressways visible for context
                map.setLayoutProperty(layer.id, "visibility", "visible");
                map.setFilter(layer.id, null);
              } else {
                // Hide minor area/suburb labels in national view
                map.setLayoutProperty(layer.id, "visibility", "none");
              }
            } else {
              // Zoomed into a specific city:
              if (isMainCityLayer) {
                // Main City Name displayed in H2 sizing (22px bold) - ONLY selector cities
                map.setLayoutProperty(layer.id, "visibility", "visible");
                try {
                  map.setLayoutProperty(layer.id, "text-size", ["interpolate", ["linear"], ["zoom"], 0, 22, 24, 22]);
                  map.setFilter(layer.id, [
                    "match",
                    ["get", "name"],
                    ALLOWED_ALL_CITIES,
                    true,
                    false,
                  ]);
                } catch (e) {
                  map.setFilter(layer.id, null);
                }
              } else if (isRoadLayer) {
                // Road & expressway names preserved for navigation
                map.setLayoutProperty(layer.id, "visibility", "visible");
                map.setFilter(layer.id, null);
              } else if (isAreaLayer) {
                // Tier-1 & Tier-2 Area Names in fixed H4 sizing (11.5px)
                map.setLayoutProperty(layer.id, "visibility", "visible");
                try {
                  map.setLayoutProperty(layer.id, "text-size", ["interpolate", ["linear"], ["zoom"], 0, 11.5, 24, 11.5]);
                  map.setFilter(layer.id, [
                    "all",
                    ["match", ["get", "name"], IMPORTANT_AREAS, true, false],
                    cityPolygonGeoJSON ? ["within", cityPolygonGeoJSON] : true
                  ]);
                } catch (e) {
                  try {
                    map.setFilter(layer.id, [
                      "match",
                      ["get", "name"],
                      IMPORTANT_AREAS,
                      true,
                      false,
                    ]);
                  } catch (e2) {
                    map.setFilter(layer.id, null);
                  }
                }
              } else {
                // Hide all other minor cluttering POI/hamlet layers
                map.setLayoutProperty(layer.id, "visibility", "none");
              }
            }
          }
        });
      } catch (err) {
        console.warn("Could not configure map labels:", err);
      }
    };

    if (map.isStyleLoaded()) {
      configureMapLabels();
    } else {
      map.once("style.load", configureMapLabels);
    }
  }, [map, selectedCity]);

  const handleCitySelect = (city: string) => {
    setSelectedCity(city);
    flyToCity(city, map);
  };

  // Fetch listings on mount and check URL slug deep-link
  useEffect(() => {
    async function initData() {
      const initialUrlParams = new URLSearchParams(window.location.search);
      const pathParts = window.location.pathname.split("/").filter(Boolean);
      const authView = initialUrlParams.get("view");
      if (authView === "sign-in" || authView === "sign-up") {
        setLeftView(authView);
      } else if (pathParts.length === 1 && (pathParts[0] === "sign-in" || pathParts[0] === "sign-up")) {
        setLeftView(pathParts[0]);
      }
      if (!isExploreTab) {
        setLoading(false);
        return;
      }
      try {
        // Load the directory once; all map/search filters operate on this local
        // result set. Refetching the full paginated directory on every keystroke
        // made search feel slow and caused repeated large responses.
        const initialFilters = new URLSearchParams();
        if (!initialListingsRequest.current) {
          initialListingsRequest.current = fetchListingPages(initialFilters);
        }
        const listingsData = await initialListingsRequest.current;
        setListings((current) => mergeListingsById(current, listingsData));
        if (listingsData) {

          // Check browser pathname or URL query params for profile slug
          if (typeof window !== "undefined") {
            const urlParams = new URLSearchParams(window.location.search);
            const personQuery = urlParams.get("p");
            const startupQuery = urlParams.get("s");
            const listingIdQuery = urlParams.get("listing");

            let targetType = "";
            let targetSlug = "";

            if (personQuery) {
              targetType = "person";
              targetSlug = personQuery;
            } else if (startupQuery) {
              targetType = "startup";
              targetSlug = startupQuery;
            } else if (pathParts.length === 2 && (pathParts[0] === "p" || pathParts[0] === "s")) {
              targetType = pathParts[0] === "p" ? "person" : "startup";
              targetSlug = pathParts[1];
            }

            if (targetSlug) {
              setProfileLookupError(false);
              const matching = listingsData.find(
                (l) => l.slug === targetSlug && (targetType ? l.type === targetType : true)
              );
              if (matching) {
                setSelected(matching);
                setActiveProfileForStudio(matching);
                setLeftView("studio");
                if (map) {
                  map.flyTo({
                    center: [matching.longitude, matching.latitude],
                    zoom: 13.5,
                    pitch: 60,
                    bearing: -10,
                  });
                }
              } else {
                // Fetch from backend API
                try {
                  const slugRes = await fetch(`/api/listings/slug?type=${targetType || "startup"}&slug=${targetSlug}`);
                  if (slugRes.ok) {
                    const slugData = await slugRes.json();
                    if (slugData.listing) {
                      setSelected(slugData.listing);
                      setActiveProfileForStudio(slugData.listing);
                      setLeftView("studio");
                      if (map) {
                        map.flyTo({
                          center: [slugData.listing.longitude, slugData.listing.latitude],
                          zoom: 13.5,
                          pitch: 60,
                          bearing: -10,
                        });
                      }
                    } else {
                      setProfileLookupError(true);
                    }
                  } else {
                    setProfileLookupError(true);
                  }
                } catch (e) {
                  setProfileLookupError(true);
                }
              }
            } else if (listingIdQuery) {
              const highlighted = listingsData.find((l) => l.id === listingIdQuery);
              if (highlighted) {
                setSelected(highlighted);
                setMobileTab("map");
                if (map) {
                  map.flyTo({
                    center: [highlighted.longitude, highlighted.latitude],
                    zoom: 13.5,
                    pitch: 60,
                    bearing: -10,
                    duration: 700,
                  });
                }
              } else if (listingsData.length > 0) {
                setSelected(listingsData[0]);
              }
            } else if (listingsData.length > 0) {
              setSelected(listingsData[0]);
            }
          }
        }
      } catch (err) {
        console.error("Failed to initialize map data:", err);
      } finally {
        setLoading(false);
      }
    }
    initData();
  }, [isExploreTab, map]);

  // ===== CENTRALIZED NAVIGATION HELPER =====
  // Single source of truth for URL + state transitions.
  // All navigation goes through here — no scattered pushState calls.
  const baseRoutePath = tab === "home" ? "/" : isExploreTab ? "/explore" : `/${tab}`;

  const navigateTo = (view: LeftView, profile?: Listing | null) => {
    const rawSearch = typeof window !== "undefined" ? window.location.search : "";
    const cleanParams = new URLSearchParams(rawSearch);
    cleanParams.delete("view");
    const cleanSearch = cleanParams.toString() ? `?${cleanParams.toString()}` : "";

    if (view === "add-listing") {
      if (!isExploreTab) {
        router.push("/explore?view=add-listing");
        return;
      }
      if (!isSignedIn) {
        navigateTo("sign-in");
        return;
      }
      setMobileTab("feed");
      setMobileDrawerState("collapsed");
      setLeftView("add-listing");
      return;
    } else if (view === "studio" || view === "profile" || view === "sign-in" || view === "sign-up" || view === "feed") {
      setMobileDrawerState("default");
    }
    if (view === "studio" && profile) {
      setActiveProfileForStudio(profile);
      setSelected(profile);
      setLeftView("studio");
      setMobileTab("feed");
      if (typeof window !== "undefined") {
        const prefix = profile.type === "person" ? "p" : "s";
        window.history.pushState({ view: "studio", slug: `${prefix}/${profile.slug}` }, "", `/${prefix}/${profile.slug}${cleanSearch}`);
      }
      map?.flyTo({
        center: [profile.longitude, profile.latitude],
        zoom: 13.5,
        pitch: 60,
        bearing: -10,
      });
    } else if (view === "sign-in" || view === "sign-up") {
      setActiveProfileForStudio(null);
      setLeftView(view);
      if (typeof window !== "undefined") {
        window.history.pushState({ view }, "", `/${view}${cleanSearch}`);
      }
    } else if (view === "explore" || view === "feed") {
      setActiveProfileForStudio(null);
      setLeftView(view);
      if (typeof window !== "undefined" && (window.location.pathname !== baseRoutePath || rawSearch.includes("view="))) {
        window.history.pushState({ view }, "", `${baseRoutePath}${cleanSearch}`);
      }
    } else {
      setLeftView(view);
    }
  };

  // ===== BROWSER BACK/FORWARD SUPPORT =====
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      const path = window.location.pathname;
      const parts = path.split("/").filter(Boolean);
      const searchParams = new URLSearchParams(window.location.search);

      // Restore filter states from search params on popstate
      setSelectedCity(searchParams.get("city") || "All Cities");
      setSelectedType(searchParams.get("type") || "All Types");
      setSelectedStage(searchParams.get("stage") || "All Stages");
      setSelectedSector(searchParams.get("sector") || "All Sectors");
      setSelectedRole(searchParams.get("role") || "All Roles");
      setSelectedVcStage(searchParams.get("vc_stage") || "All Investment Stages");
      setSelectedVcType(searchParams.get("vc_type") || "All Fund Types");
      setQuery(searchParams.get("q") || "");

      if (parts.length === 2 && (parts[0] === "p" || parts[0] === "s")) {
        const type = parts[0] === "p" ? "person" : "startup";
        const slug = parts[1];
        const match = listings.find((l) => l.type === type && l.slug === slug);
        if (match) {
          setActiveProfileForStudio(match);
          setSelected(match);
          setLeftView("studio");
          setMobileDrawerState("default");
          map?.flyTo({
            center: [match.longitude, match.latitude],
            zoom: 13.5,
            pitch: 60,
            bearing: -10,
          });
        }
      } else if (parts.length === 1 && (parts[0] === "sign-in" || parts[0] === "sign-up")) {
        setActiveProfileForStudio(null);
        setLeftView(parts[0] as LeftView);
        setMobileDrawerState("default");
      } else {
        setActiveProfileForStudio(null);
        setLeftView("explore");
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [listings, map]);

  // Map pin click = highlight only, no URL change.
  // URL only changes when user opens the full profile studio.
  const handleSelectListing = (item: Listing) => {
    setSelected(item);
    setMobileDrawerState("default");
    if (selectedCardRef.current) {
      selectedCardRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleOpenProfileByHandle = async (handle: string) => {
    const typePrefix = handle.startsWith("p/") ? "person" : "startup";
    const rawName = handle.substring(2);
    const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    const matching = listings.find((l) => l.type === typePrefix && (l.slug === slug || l.name.toLowerCase() === rawName.toLowerCase()));
    if (matching) {
      navigateTo("studio", matching);
    } else {
      try {
        const res = await fetch(`/api/listings/slug?type=${typePrefix}&slug=${slug}`);
        if (res.ok) {
          const data = await res.json();
          if (data.listing) {
            navigateTo("studio", data.listing);
          }
        }
      } catch (e) {}
    }
  };

  const handleAddListingSuccess = (newListing: Listing) => {
    setListings((prev) => [newListing, ...prev.filter((l) => l.id !== newListing.id)]);
    setSelected(newListing);
    // Center map on the newly added listing
    if (map) {
      map.flyTo({
        center: [newListing.longitude, newListing.latitude],
        zoom: 13.5,
        pitch: 60,
        duration: 1000,
      });
    }
    navigateTo("studio", newListing);
  };

  const filtered = useMemo(() => {
    return listings.filter((item) => {
      // Primary Type filter
      const matchesType =
        selectedType === "All Types" ||
        (selectedType === "Startups" && item.type === "startup") ||
        (selectedType === "People" && item.type === "person") ||
        (selectedType === "VCs" && item.type === "vc");

      // Secondary Stage filter (for Startups)
      const matchesStage =
        selectedStage === "All Stages" ||
        (item.stage && item.stage.toLowerCase() === selectedStage.toLowerCase());

      // Secondary Sector filter (for Startups & People)
      const matchesSector =
        selectedSector === "All Sectors" ||
        item.sector.toLowerCase() === selectedSector.toLowerCase() ||
        (selectedSector === "Others" &&
          !["ai", "saas", "d2c", "e-commerce", "fintech", "edtech", "healthtech", "ev/mobility", "gaming", "logistics", "entertainment", "manufacturing"].includes(item.sector.toLowerCase()));

      // Secondary Role filter (for People)
      const matchesRole =
        selectedRole === "All Roles" ||
        (item.description && item.description.toLowerCase().includes(selectedRole.toLowerCase())) ||
        (item.sector && item.sector.toLowerCase().includes(selectedRole.toLowerCase()));

      // Secondary VC Type filter
      const matchesVcType =
        selectedVcType === "All Fund Types" ||
        (item.sector && item.sector.toLowerCase().includes(selectedVcType.toLowerCase())) ||
        (item.description && item.description.toLowerCase().includes(selectedVcType.toLowerCase()));

      // Secondary VC Stage filter
      const matchesVcStage =
        selectedVcStage === "All Investment Stages" ||
        (item.stage && item.stage.toLowerCase().includes(selectedVcStage.toLowerCase()));

      // City filter
      const matchesCity =
        selectedCity === "All Cities" ||
        item.city.toLowerCase() === selectedCity.toLowerCase() ||
        (selectedCity === "Delhi NCR" &&
          (item.city.toLowerCase().includes("delhi") ||
            item.city.toLowerCase().includes("ncr") ||
            item.city.toLowerCase().includes("gurugram") ||
            item.city.toLowerCase().includes("noida")));

      // Search query
      const matchesQuery = `${item.name} ${item.city} ${item.sector} ${item.stage || ""} ${item.description || ""}`
        .toLowerCase()
        .includes(query.toLowerCase());

      return (
        matchesType &&
        matchesStage &&
        matchesSector &&
        matchesRole &&
        matchesVcType &&
        matchesVcStage &&
        matchesCity &&
        matchesQuery
      );
    });
  }, [listings, selectedType, selectedStage, selectedSector, selectedRole, selectedVcType, selectedVcStage, selectedCity, query]);

  return (
    <main className={`canvas tab-${tab} ${isMapTab ? "tab-map tab-explore" : ""} drawer-${mobileDrawerState}${isExploreTab && leftView === "studio" ? " map-detail-open" : ""}`}>
      {isMounted && <ClerkUserSubscriber onAuthChange={handleAuthChange} />}
      {isExploreTab && leftView !== "studio" && leftView !== "add-listing" && (
        <Tabs
          value={mobileTab}
          onValueChange={(value) => setMobileTab(value as "map" | "feed")}
          className="explore-mobile-bar mobile-only px-3 py-1.5"
        >
          <TabsList className="grid w-full grid-cols-2" aria-label="Explore view">
            <TabsTrigger value="map">Map</TabsTrigger>
            <TabsTrigger value="feed">
              {exploreResultCount === null
                ? "Results"
                : `Results (${exploreResultCount})`}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}
      {/* CONTROLS SIDEBAR / FEED CONTENT */}
      <aside className={`controls ${mobileTab === "feed" ? "mobile-visible" : "mobile-hidden"}`}>
          <div className="controls-scroll" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            {profileLookupError && (
              <div className="p-4">
                <Alert variant="destructive">
                  <AlertTitle>Profile not found</AlertTitle>
                  <AlertDescription className="flex flex-col gap-3">
                    <p>This profile link may be invalid or the profile may have been removed.</p>
                    <Button
                      type="button"
                      size="sm"
                      className="w-fit"
                      onClick={() => {
                        setProfileLookupError(false);
                        navigateTo("explore");
                      }}
                    >
                      Back to map
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            )}
            {isExploreTab && leftView !== "studio" && leftView !== "add-listing" && (
              <SearchPage
                listings={filtered}
                selectedListingId={selected?.id || null}
                query={query}
                onQueryChange={setQuery}
                selectedCategory={searchCategory}
                onCategoryChange={(cat) => {
                  setSearchCategory(cat);
                  if (cat === "Startups") handleTypeSelect("Startups");
                  else if (cat === "People") handleTypeSelect("People");
                  else handleTypeSelect("All Types");
                }}
                viewMode="explore"
                onSelectListing={(item) => {
                  navigateTo("studio", item);
                }}
                onAddListingClick={() => navigateTo("add-listing")}
                onResultCountChange={setExploreResultCount}
              />
            )}
            {tab === "activity" && <ActivityPage userId={clerkUser?.id || ""} isSignedIn={!!isSignedIn} onRequireAuth={() => navigateTo("sign-in")} />}

            {tab === "home" && (leftView === "explore" || leftView === "feed" || leftView === "sign-in" || leftView === "sign-up") && (
              <CommunityFeed
                userId={clerkUser?.id || ""}
                userName={clerkUser?.firstName ? `${clerkUser.firstName} ${clerkUser.lastName || ""}`.trim() : ""}
                userAvatar={clerkUser?.imageUrl}
                isSignedIn={isSignedIn || false}
                userInterests={userInterests}
                userJoinedCommunities={userJoinedCommunities}
                onRequireAuth={() => navigateTo("sign-in")}
                onOpenAddListing={() => navigateTo("add-listing")}
                onSelectAuthorHandle={(handle) => handleOpenProfileByHandle(handle)}
              />
            )}
            {tab === "trending" && (
              <CommunityFeed
                userId={clerkUser?.id || ""}
                userName={clerkUser?.firstName ? `${clerkUser.firstName} ${clerkUser.lastName || ""}`.trim() : ""}
                userAvatar={clerkUser?.imageUrl}
                isSignedIn={Boolean(isSignedIn)}
                userInterests={userInterests}
                userJoinedCommunities={userJoinedCommunities}
                onRequireAuth={() => navigateTo("sign-in")}
                onOpenAddListing={() => navigateTo("add-listing")}
                onSelectAuthorHandle={(handle) => handleOpenProfileByHandle(handle)}
                initialFeedTab="trending"
                showFeedModeSelector={false}
              />
            )}
            {leftView === "studio" && activeProfileForStudio && (
              <DedicatedProfileStudio
                profile={activeProfileForStudio}
                canManageProfile={Boolean(clerkUser?.id && clerkUser.id === activeProfileForStudio.owner_id)}
                onClose={() => navigateTo("explore")}
                onSelectListingOnMap={(item) => {
                  setSelected(item);
                  setMobileTab("map");
                  navigateTo("explore");
                  map?.flyTo({
                    center: [item.longitude, item.latitude],
                    zoom: 12.5,
                    duration: 700,
                  });
                }}
                onProfileUpdated={loadListings}
                onOpenJobs={(listing) => setJobsListing(listing)}
              />
            )}

            {(tab === "profile" || leftView === "profile") && (
              <UserProfilePanel
                userId={clerkUser?.id || ""}
                isSignedIn={Boolean(isSignedIn)}
                isAuthLoaded={isClerkLoaded}
                onRequireAuth={() => navigateTo("sign-in")}
                userEmail={clerkUser?.primaryEmailAddress?.emailAddress || ""}
                userInitials={
                  clerkUser?.firstName
                    ? clerkUser.firstName.substring(0, 2).toUpperCase()
                    : clerkUser?.primaryEmailAddress?.emailAddress?.substring(0, 2).toUpperCase() || "US"
                }
                onClose={() => router.push("/")}
                onAddListingClick={() => navigateTo("add-listing")}
                onOpenJobs={(listing) => setJobsListing(listing)}
                onSelectListingOnMap={(item) => {
                  router.push(`/explore?listing=${encodeURIComponent(item.id)}`);
                }}
              />
            )}

            {leftView === "add-listing" && (
              <AddListingForm
                pickedCoords={pickedCoords}
                setPickedCoords={setPickedCoords}
                onCancel={() => {
                  setPickedCoords(null);
                  navigateTo("explore");
                }}
                onSuccess={(newListing) => {
                  handleAddListingSuccess(newListing);
                  setPickedCoords(null);
                }}
              />
            )}
          </div>
        </aside>

      {/* RIGHT: Map fills the panel */}
      {isExploreTab && <div className={`map-panel ${mobileTab === "map" ? "mobile-visible" : "mobile-hidden"}`}>
        {/* MOBILE FLOATING PIN PREVIEW CARD */}
        {selected && (
          <Card className="mobile-map-selected-card mobile-only gap-2 py-3">
            <CardContent className="relative flex flex-col gap-2.5 px-3.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="absolute top-0 right-2 rounded-full"
                onClick={() => setSelected(null)}
                aria-label="Close preview"
              >
                <X />
              </Button>
              <button
                type="button"
                className="flex items-center gap-3 pr-7 text-left"
                onClick={() => {
                  setMobileTab("feed");
                  navigateTo("studio", selected);
                }}
              >
                <Avatar className="size-10 rounded-lg">
                  {selected.logo_url ? (
                    <AvatarImage src={selected.logo_url} alt={selected.name} />
                  ) : null}
                  <AvatarFallback
                    className="rounded-lg font-semibold text-white"
                    style={{ backgroundColor: selected.color || "#000000" }}
                  >
                    {selected.initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <h4 className="truncate text-sm font-semibold">{selected.name}</h4>
                    {selected.review_state === "verified" ? (
                      <BadgeCheck className="text-primary size-4 shrink-0" aria-label="Verified" />
                    ) : null}
                    <Badge variant="secondary" className="text-[10px] capitalize">
                      {selected.type}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground line-clamp-1 text-xs">
                    {selected.description || `${selected.city || "India"} · ${selected.sector || selected.stage || ""}`}
                  </p>
                </div>
              </button>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setMobileTab("feed");
                    navigateTo("studio", selected);
                  }}
                >
                  View Profile
                  <ArrowRight data-icon="inline-end" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
        {/* MOBILE MAP PIN PICKER FLOATING INSTRUCTION BANNER */}
        {leftView === "add-listing" && (
          <div className="mobile-map-pick-banner">
            <span>{pickedCoords ? "Pin location set" : "Tap anywhere on map to position pin"}</span>
            <button
              type="button"
              className="confirm-pin-btn"
              onClick={() => {
                setMobileTab("feed");
                setMobileDrawerState("default");
              }}
            >
              {pickedCoords ? "Confirm location" : "Open form"}
            </button>
          </div>
        )}

        {/* TOP LEFT SECTION BAR */}
        <div className="map-top-left-controls">
          {/* 1. CIRCULAR SEARCH BUTTON */}
          <div className={`circular-search-container ${isSearchOpen || query ? "expanded" : ""}`}>
            <button
              type="button"
              className="circle-search-btn"
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              title="Search Map"
            >
              <SearchIcon size={14} />
            </button>
            {(isSearchOpen || query) && (
              <input
                type="text"
                className="circular-search-input"
                placeholder="Search..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
            )}
            {query && (
              <button
                type="button"
                className="clear-search-btn"
                onClick={() => {
                  setQuery("");
                  setIsSearchOpen(false);
                }}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          {/* 2. City Selector */}
          <CityDropdownSelector
            selectedCity={selectedCity}
            onSelectCity={handleCitySelect}
          />

          {/* 3. Type Selector */}
          <FilterDropdown
            label="Type"
            options={TYPE_OPTIONS}
            selected={selectedType}
            onSelect={handleTypeSelect}
          />

          {/* DESKTOP SECONDARY FILTERS INLINE (DESKTOP ONLY) */}
          <div className="desktop-secondary-filters desktop-only">
            {selectedType === "Startups" && (
              <>
                <FilterDropdown
                  label="Stage"
                  options={STARTUP_STAGE_OPTIONS}
                  selected={selectedStage}
                  onSelect={setSelectedStage}
                />
                <FilterDropdown
                  label="Sector"
                  options={STARTUP_SECTOR_OPTIONS}
                  selected={selectedSector}
                  onSelect={setSelectedSector}
                />
              </>
            )}

            {selectedType === "People" && (
              <>
                <FilterDropdown
                  label="Role"
                  options={PEOPLE_ROLE_OPTIONS}
                  selected={selectedRole}
                  onSelect={setSelectedRole}
                />
                <FilterDropdown
                  label="Sector"
                  options={PEOPLE_SECTOR_OPTIONS}
                  selected={selectedSector}
                  onSelect={setSelectedSector}
                />
              </>
            )}

            {selectedType === "VCs" && (
              <>
                <FilterDropdown
                  label="Fund Type"
                  options={VC_TYPE_OPTIONS}
                  selected={selectedVcType}
                  onSelect={setSelectedVcType}
                />
                <FilterDropdown
                  label="Stage"
                  options={VC_STAGE_OPTIONS}
                  selected={selectedVcStage}
                  onSelect={setSelectedVcStage}
                />
              </>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                className="reset-filters-chip"
                onClick={handleResetFilters}
                title="Reset active filters"
              >
                <span>Reset</span>
                <span className="reset-x-icon">✕</span>
              </button>
            )}
          </div>
        </div>

        {/* TOP LEFT SECONDARY MAP FILTERS (MOBILE ONLY FLOATING ON TOP LEFT CORNER OF MAP CANVAS) */}
        <div className="map-top-left-secondary-controls mobile-only">
          {selectedType === "Startups" && (
            <>
              <FilterDropdown
                label="Stage"
                options={STARTUP_STAGE_OPTIONS}
                selected={selectedStage}
                onSelect={setSelectedStage}
              />
              <FilterDropdown
                label="Sector"
                options={STARTUP_SECTOR_OPTIONS}
                selected={selectedSector}
                onSelect={setSelectedSector}
              />
            </>
          )}

          {selectedType === "People" && (
            <>
              <FilterDropdown
                label="Role"
                options={PEOPLE_ROLE_OPTIONS}
                selected={selectedRole}
                onSelect={setSelectedRole}
              />
              <FilterDropdown
                label="Sector"
                options={PEOPLE_SECTOR_OPTIONS}
                selected={selectedSector}
                onSelect={setSelectedSector}
              />
            </>
          )}

          {selectedType === "VCs" && (
            <>
              <FilterDropdown
                label="Fund Type"
                options={VC_TYPE_OPTIONS}
                selected={selectedVcType}
                onSelect={setSelectedVcType}
              />
              <FilterDropdown
                label="Stage"
                options={VC_STAGE_OPTIONS}
                selected={selectedVcStage}
                onSelect={setSelectedVcStage}
              />
            </>
          )}

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="rounded-full"
              onClick={handleResetFilters}
              title="Reset active filters"
            >
              <RotateCcw data-icon="inline-start" />
              Reset
            </Button>
          )}
        </div>

        {isMounted ? (
          <Map
            key={mapRetryKey}
            center={[78.96, 22.0]}
            zoom={4.3}
            minZoom={3.5}
            maxPitch={60}
            maxBounds={[
              [67.0, 7.0],
              [97.0, 36.0],
            ]}
            className="map-fill"
            onLoad={(loadedMap) => { setMap(loadedMap); setMapError(false); }}
            onError={() => setMapError(true)}
            theme="light"
            onClick={(e: { lngLat: { lng: number; lat: number } }) => {
              if (leftView === "add-listing") {
                setPickedCoords([e.lngLat.lng, e.lngLat.lat]);
              }
            }}
          >
            {/* Live Picked Location Marker during Listing Creation */}
            {leftView === "add-listing" && pickedCoords && (
              <MapMarker
                longitude={pickedCoords[0]}
                latitude={pickedCoords[1]}
                draggable
                onDragEnd={(lngLat) => setPickedCoords([lngLat.lng, lngLat.lat])}
              >
                <MarkerContent>
                  <div className="location-pin-marker">
                    <MapPinIcon size={14} /> Drop Pin
                  </div>
                </MarkerContent>
              </MapMarker>
            )}

            {filtered.map((item: Listing) => (
              <MapMarker
                key={item.id}
                longitude={item.longitude}
                latitude={item.latitude}
              >
                <MarkerContent>
                  <button
                    className="startup-marker"
                    style={{ background: item.color }}
                    onClick={() => {
                      handleSelectListing(item);
                      map?.flyTo({
                        center: [item.longitude, item.latitude],
                        zoom: 13.5,
                        pitch: 60,
                        bearing: -10,
                        duration: 700,
                      });
                    }}
                  >
                    {item.logo_url ? (
                      <img
                        src={item.logo_url}
                        alt={item.name}
                        style={{
                          width: "100%",
                          height: "100%",
                          borderRadius: "50%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      item.initials
                    )}
                  </button>
                </MarkerContent>
              </MapMarker>
            ))}
          </Map>
        ) : (
          <div className="map-fill bg-[#E3E3E3] flex items-center justify-center text-[#757575] font-sans text-xs font-semibold">
            Loading Map...
          </div>
        )}
        {isMounted && !map && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <Card role={mapError ? "alert" : "status"} className="pointer-events-auto p-5 text-center">
              <CardContent className="flex flex-col items-center gap-3 p-0">
                {!mapError ? <Spinner /> : null}
                <p className="text-sm font-semibold">{mapError ? "The map could not load." : "Loading map…"}</p>
                {mapError && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setMapError(false);
                      setMap(null);
                      setMapRetryKey((key) => key + 1);
                    }}
                  >
                    Retry map
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        )}
        <p className="map-status">
          <i /> <b>{filtered.length}</b> listings
        </p>
      </div>}

      {/* Modals */}
      {jobsListing && (
        <JobPostingsModal
          isOpen={true}
          onClose={() => setJobsListing(null)}
          listing={jobsListing}
          currentUser={
            clerkUser
              ? {
                  id: clerkUser.id,
                  email: clerkUser.primaryEmailAddress?.emailAddress || "",
                  initials:
                    clerkUser.firstName?.substring(0, 1) ||
                    clerkUser.primaryEmailAddress?.emailAddress?.substring(0, 1) ||
                    "U",
                }
              : null
          }
        />
      )}

      {/* Twitter/X Style Feed Onboarding Modal */}
      <FeedOnboardingModal
        isOpen={showFeedOnboarding}
        userId={clerkUser?.id || ""}
        onDismiss={() => {
          if (clerkUser?.id) localStorage.setItem(`startupmap_feed_onboarding_dismissed_${clerkUser.id}`, String(Date.now()));
          setShowFeedOnboarding(false);
        }}
        onComplete={(interests, communities) => {
          if (clerkUser?.id) localStorage.removeItem(`startupmap_feed_onboarding_dismissed_${clerkUser.id}`);
          setUserInterests(interests);
          setUserJoinedCommunities(communities);
          void fetch("/api/communities/memberships", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ community_ids: communities }),
          }).then((response) => {
            if (!response.ok) console.error("Could not save selected communities.");
          }).catch((error) => console.error("Could not save selected communities:", error));
          setShowFeedOnboarding(false);
          setLeftView("feed");
        }}
      />

      {/* Centered Auth Overlay Modal */}
      <Dialog
        open={leftView === "sign-in" || leftView === "sign-up"}
        onOpenChange={(open) => {
          if (!open) navigateTo("explore");
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="items-center gap-2 text-center">
            <Tabs
              value={leftView === "sign-up" ? "sign-up" : "sign-in"}
              onValueChange={(value) => navigateTo(value as "sign-in" | "sign-up")}
              className="w-full pr-6"
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="sign-in">Sign In</TabsTrigger>
                <TabsTrigger value="sign-up">Create account</TabsTrigger>
              </TabsList>
            </Tabs>
            {leftView === "sign-in" ? (
              <SignInHeaderIllustration className="mt-1" />
            ) : (
              <SignUpHeaderIllustration className="mt-1" />
            )}
            <DialogTitle>
              {leftView === "sign-in" ? "Welcome back" : "Join The Startup Map"}
            </DialogTitle>
            <DialogDescription>
              {leftView === "sign-in"
                ? "Enter your email to continue"
                : "Create your account in seconds"}
            </DialogDescription>
          </DialogHeader>

          <div className="auth-modal-content flex min-h-[300px] flex-col justify-center">
            {!isMounted || !isClerkLoaded ? (
              <div className="flex flex-col items-center justify-center gap-3 py-12" aria-live="polite">
                <Spinner />
                <span className="text-muted-foreground text-xs font-medium">
                  Securing session...
                </span>
              </div>
            ) : leftView === "sign-in" ? (
              <SignIn
                routing="hash"
                signUpUrl="/sign-up"
                forceRedirectUrl="/"
                fallbackRedirectUrl="/"
                appearance={clerkInlineAppearance}
              />
            ) : (
              <SignUp
                routing="hash"
                signInUrl="/sign-in"
                forceRedirectUrl="/profile/setup"
                fallbackRedirectUrl="/profile/setup"
                appearance={clerkInlineAppearance}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}



