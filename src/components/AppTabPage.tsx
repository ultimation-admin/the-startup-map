import HomeClient from "@/components/HomeClient";
import { fetchListings } from "@/lib/db";

export async function AppTabPage({
  tab,
}: {
  tab: "home" | "explore" | "search" | "trending" | "map" | "activity" | "profile";
}) {
  const initialListingsResult =
    tab === "home" || tab === "explore" || tab === "map" || tab === "search"
      ? await fetchListings({ limit: 50 }).catch(() => ({ listings: [], hasMore: false, nextCursor: null }))
      : { listings: [] };

  return (
    <HomeClient
      initialTab={tab}
      initialListings={initialListingsResult.listings}
    />
  );
}
