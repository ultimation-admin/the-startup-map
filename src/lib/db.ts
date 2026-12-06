/**
 * Database Layer — Cloudflare D1
 *
 * Drop-in replacement for the former supabase.ts module.
 * Exports the same interfaces and function signatures so that
 * components can swap `@/lib/supabase` → `@/lib/db` with minimal changes.
 */

import { d1Query, d1QueryFirst, d1Execute, d1Batch } from "./d1";
import { geocodeIndia } from "./integrations";
import { getPublicMediaUrl } from "./r2";

// =========================================================================
// Types (unchanged from supabase.ts)
// =========================================================================

export type ListingType = "startup" | "vc" | "person";
export type ReviewState = "draft" | "pending" | "verified" | "rejected";

export interface Listing {
  id: string;
  owner_id: string;
  type: ListingType;
  name: string;
  slug: string;
  city: string;
  latitude: number;
  longitude: number;
  sector: string;
  stage?: string;
  description?: string;
  website?: string;
  logo_url?: string;
  tweet_url?: string;
  phone_number?: string;
  review_state: ReviewState;
  color?: string;
  initials?: string;
}

export interface JobPosting {
  id: string;
  listing_id: string;
  title: string;
  location: string;
  employment_type: string;
  application_url: string;
  is_active: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username?: string;
  profile_type?: "person" | "startup";
  profile_setup_completed_at?: string;
  full_name?: string;
  avatar_url?: string;
  phone_number?: string;
  headline?: string;
  bio?: string;
  role: "user" | "moderator" | "admin";
  website?: string;
  twitter_url?: string;
  linkedin_url?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CommunityPost {
  id: string;
  community_id: string;
  community_name: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  user_initials: string;
  user_role?: string;
  content: string;
  image_url?: string;
  likes_count: number;
  reposts_count: number;
  reposted_by: string[];
  views_count: number;
  replies_count: number;
  liked_by: string[];
  replies: PostReply[];
  created_at: string;
  expires_at: string;
}

export interface PostReply {
  id: string;
  post_id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  user_initials: string;
  content: string;
  created_at: string;
  parent_reply_id?: string;
  reply_to_user?: string;
  upvotes_count?: number;
  viewer_liked?: boolean;
}

export interface Community {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  members_count: number;
}

// =========================================================================
// Constants
// =========================================================================

export function getSectorColor(sector: string): string {
  const colors: Record<string, string> = {
    Climate: "#e9775c",
    Fintech: "#518bac",
    Health: "#d4a341",
    Investor: "#719d5b",
    Consumer: "#9b8bbb",
    SaaS: "#d5874f",
  };
  return colors[sector] || "#78a747";
}

const CITY_COORDINATES: Record<string, [number, number]> = {
  bengaluru: [77.59, 12.97],
  mumbai: [72.88, 19.08],
  delhi: [77.21, 28.61],
  "delhi ncr": [77.21, 28.61],
  "new delhi": [77.21, 28.61],
  gurugram: [77.02, 28.45],
  noida: [77.39, 28.53],
  chennai: [80.27, 13.08],
  pune: [73.86, 18.52],
  hyderabad: [78.48, 17.38],
};

export const ECOSYSTEM_COMMUNITIES: Community[] = [
  { id: "startups", name: "/startups", slug: "startups", description: "General startup ecosystem discussions", members_count: 0 },
  { id: "genai", name: "/genai", slug: "genai", description: "Building & scaling AI products", members_count: 0 },
  { id: "saas", name: "/saas", slug: "saas", description: "SaaS metrics, pricing & GTM strategies", members_count: 0 },
  { id: "founders", name: "/founders", slug: "founders", description: "Founder-only peer support & stories", members_count: 0 },
  { id: "vc-deals", name: "/vc-deals", slug: "vc-deals", description: "Pitch decks, term sheets & angel investing", members_count: 0 },
  { id: "engineering", name: "/engineering", slug: "engineering", description: "Full-stack code, infra & system design", members_count: 0 },
  { id: "d2c", name: "/d2c", slug: "d2c", description: "Supply chain, branding & D2C growth", members_count: 0 },
  { id: "hiring", name: "/hiring", slug: "hiring", description: "Early stage startup hiring & job posts", members_count: 0 },
];

// =========================================================================
// Helper: map a D1 row to a Listing with computed fields
// =========================================================================

function rowToListing(row: Record<string, unknown>): Listing {
  const name = String(row.name ?? "");
  return {
    id: String(row.id),
    owner_id: String(row.owner_id),
    type: String(row.type) as ListingType,
    name,
    slug: String(row.slug),
    city: String(row.city),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    sector: String(row.sector || "General"),
    stage: row.stage ? String(row.stage) : undefined,
    description: row.description ? String(row.description) : undefined,
    website: row.website ? String(row.website) : undefined,
    logo_url: row.logo_url ? (getPublicMediaUrl(String(row.logo_url)) || undefined) : undefined,
    tweet_url: row.tweet_url ? String(row.tweet_url) : undefined,
    phone_number: row.phone_number ? String(row.phone_number) : undefined,
    review_state: (String(row.review_state) || "pending") as ReviewState,
    color: getSectorColor(String(row.sector || "General")),
    initials: name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase(),
  };
}

// =========================================================================
// Listings CRUD
// =========================================================================

export interface ListingSearchFilters {
  city?: string;
  type?: string;
  sector?: string;
  stage?: string;
  role?: string;
  vcStage?: string;
  vcType?: string;
  query?: string;
  cursor?: string;
  limit?: number;
}

export async function fetchListings(filters: ListingSearchFilters = {}): Promise<{
  listings: Listing[];
  hasMore: boolean;
  nextCursor: string | null;
}> {
  try {
    const conditions = ["review_state = 'verified'"];
    const params: unknown[] = [];
    const addContains = (expression: string, value?: string) => {
      const clean = value?.trim().slice(0, 100).toLowerCase();
      if (!clean) return;
      conditions.push(`LOWER(${expression}) LIKE ? ESCAPE '\\'`);
      params.push(`%${clean.replace(/[\\%_]/g, "\\$&")}%`);
    };

    const type = filters.type?.toLowerCase();
    const typeMap: Record<string, string> = {
      startups: "startup",
      startup: "startup",
      people: "person",
      person: "person",
      vcs: "vc",
      vc: "vc",
    };
    if (type && type !== "all types" && typeMap[type]) {
      conditions.push("LOWER(type) = ?");
      params.push(typeMap[type]);
    }

    const city = filters.city?.trim().slice(0, 100).toLowerCase();
    if (city && city !== "all cities") {
      if (city === "delhi ncr") {
        conditions.push("(LOWER(city) LIKE ? OR LOWER(city) LIKE ? OR LOWER(city) LIKE ? OR LOWER(city) LIKE ?)");
        params.push("%delhi%", "%ncr%", "%gurugram%", "%noida%");
      } else {
        conditions.push("LOWER(city) = ?");
        params.push(city);
      }
    }

    const sector = filters.sector?.trim().slice(0, 100).toLowerCase();
    if (sector && sector !== "all sectors") {
      if (sector === "others") {
        conditions.push("LOWER(COALESCE(sector, '')) NOT IN (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
        params.push("ai", "saas", "d2c", "e-commerce", "fintech", "edtech", "healthtech", "ev/mobility", "gaming", "logistics", "entertainment", "manufacturing");
      } else {
        conditions.push("LOWER(COALESCE(sector, '')) = ?");
        params.push(sector);
      }
    }

    if (filters.stage?.trim()) {
      conditions.push("LOWER(COALESCE(stage, '')) = ?");
      params.push(filters.stage.trim().slice(0, 100).toLowerCase());
    }
    addContains("COALESCE(description, '') || ' ' || COALESCE(sector, '')", filters.role);
    addContains("COALESCE(stage, '')", filters.vcStage);
    addContains("COALESCE(sector, '') || ' ' || COALESCE(description, '')", filters.vcType);

    const query = filters.query?.trim().slice(0, 100).toLowerCase();
    if (query) {
      conditions.push("(LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(sector) LIKE ? OR LOWER(COALESCE(stage, '')) LIKE ? OR LOWER(COALESCE(description, '')) LIKE ?)");
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const cursor = filters.cursor || "";
    const separator = cursor.indexOf("|");
    const cursorDate = separator > 0 ? cursor.slice(0, separator) : "";
    const cursorId = separator > 0 ? cursor.slice(separator + 1).slice(0, 100) : "";
    if (cursorDate && cursorId && Number.isFinite(Date.parse(cursorDate))) {
      conditions.push("(created_at < ? OR (created_at = ? AND id < ?))");
      params.push(cursorDate, cursorDate, cursorId);
    }
    const pageSize = Number.isFinite(filters.limit)
      ? Math.min(500, Math.max(1, Math.trunc(Number(filters.limit))))
      : 250;
    params.push(pageSize + 1);

    const rows = await d1Query(
      `SELECT * FROM listings WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ?`,
      params
    );
    const page = rows.slice(0, pageSize);
    const last = page[page.length - 1];
    return {
      listings: page.map(rowToListing),
      hasMore: rows.length > pageSize,
      nextCursor: rows.length > pageSize && last
        ? `${String(last.created_at)}|${String(last.id)}`
        : null,
    };
  } catch (err) {
    console.error("fetchListings D1 query failed:", err);
    throw err;
  }
}

export async function fetchUserListings(userId: string): Promise<Listing[]> {
  try {
    const rows = await d1Query(
      "SELECT * FROM listings WHERE owner_id = ? ORDER BY created_at DESC",
      [userId]
    );
    return rows.map(rowToListing);
  } catch (err) {
    console.error("fetchUserListings D1 query failed:", err);
    throw err;
  }
}

export async function fetchListingById(id: string): Promise<Listing | null> {
  try {
    const row = await d1QueryFirst("SELECT * FROM listings WHERE id = ? LIMIT 1", [id]);
    return row ? rowToListing(row) : null;
  } catch (err) {
    console.error(`fetchListingById '${id}' D1 query failed:`, err);
    throw err;
  }
}

export async function fetchListingBySlug(type: string, slug: string): Promise<Listing | null> {
  try {
    const normalizedType = type === 'p' || type === 'person' ? 'person' : 'startup';
    const row = await d1QueryFirst(
      "SELECT * FROM listings WHERE slug = ? AND (type = ? OR type = ?) LIMIT 1",
      [slug, normalizedType, type]
    );
    return row ? rowToListing(row) : null;
  } catch (err) {
    console.error(`fetchListingBySlug '${slug}' D1 query failed:`, err);
    throw err;
  }
}

export async function createListing(
  listingData: {
    name: string;
    type: ListingType;
    city: string;
    sector: string;
    website?: string;
    description?: string;
    stage?: string;
    logo_url?: string;
    tweet_url?: string;
    phone_number?: string;
    latitude?: number;
    longitude?: number;
  },
  ownerId: string
): Promise<Listing> {
  const slug = listingData.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const id = crypto.randomUUID();

  // Geocode city
  let lat = listingData.latitude ?? 22.59;
  let lng = listingData.longitude ?? 78.96;

  if (!listingData.latitude || !listingData.longitude) {
    try {
      const cleanedCity = listingData.city.toLowerCase().trim();
      if (CITY_COORDINATES[cleanedCity]) {
        [lng, lat] = CITY_COORDINATES[cleanedCity];
      } else {
        const geo = await geocodeIndia(listingData.city);
        if (geo) {
          lat = geo.latitude;
          lng = geo.longitude;
        }
      }
    } catch (err) {
      console.warn("Geocoding failed, using center of India default:", err);
    }
  }

  await d1Execute(
    `INSERT INTO listings (id, owner_id, type, name, slug, city, latitude, longitude, sector, stage, description, website, logo_url, tweet_url, phone_number, review_state)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      id,
      ownerId,
      listingData.type,
      listingData.name,
      slug,
      listingData.city,
      lat,
      lng,
      listingData.sector,
      listingData.stage || null,
      listingData.description || null,
      listingData.website || null,
      listingData.logo_url || null,
      listingData.tweet_url || null,
      listingData.phone_number || null,
    ]
  );

  return {
    id,
    owner_id: ownerId,
    type: listingData.type,
    name: listingData.name,
    slug,
    city: listingData.city,
    latitude: lat,
    longitude: lng,
    sector: listingData.sector,
    stage: listingData.stage,
    description: listingData.description,
    website: listingData.website,
    logo_url: listingData.logo_url,
    tweet_url: listingData.tweet_url,
    phone_number: listingData.phone_number,
    review_state: "pending",
    color: getSectorColor(listingData.sector),
    initials: listingData.name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase(),
  };
}

export async function updateListingDetails(
  id: string,
  updates: Partial<Listing>,
  options: { requireReview?: boolean } = {}
): Promise<void> {
  const allowed = [
    "name", "city", "sector", "stage", "description", "website",
    "logo_url", "tweet_url", "phone_number", "latitude", "longitude",
  ];

  const setClauses: string[] = [];
  const values: unknown[] = [];

  for (const key of allowed) {
    if (key in updates) {
      setClauses.push(`${key} = ?`);
      values.push((updates as Record<string, unknown>)[key] ?? null);
    }
  }

  if (setClauses.length === 0) return;

  if (options.requireReview) setClauses.push("review_state = 'pending'");
  setClauses.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
  values.push(id);

  await d1Execute(
    `UPDATE listings SET ${setClauses.join(", ")} WHERE id = ?`,
    values
  );

}

export async function deleteListingAdmin(id: string): Promise<void> {
  await d1Execute("DELETE FROM listings WHERE id = ?", [id]);
}

// =========================================================================
// Job Postings
// =========================================================================

export async function fetchJobs(listingId: string): Promise<JobPosting[]> {
  const rows = await d1Query<Record<string, unknown>>(
    "SELECT * FROM job_postings WHERE listing_id = ? AND is_active = 1 ORDER BY created_at DESC",
    [listingId]
  );

  return rows.map((row) => ({
    id: String(row.id),
    listing_id: String(row.listing_id),
    title: String(row.title),
    location: String(row.location),
    employment_type: String(row.employment_type),
    application_url: String(row.application_url),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
  }));
}

export async function createJob(jobData: {
  listing_id: string;
  title: string;
  location: string;
  employment_type: string;
  application_url: string;
}): Promise<JobPosting> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();

  await d1Execute(
    `INSERT INTO job_postings (id, listing_id, title, location, employment_type, application_url, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
    [id, jobData.listing_id, jobData.title, jobData.location, jobData.employment_type, jobData.application_url]
  );

  return {
    id,
    listing_id: jobData.listing_id,
    title: jobData.title,
    location: jobData.location,
    employment_type: jobData.employment_type,
    application_url: jobData.application_url,
    is_active: true,
    created_at,
  };
}

// =========================================================================
// User Profiles
// =========================================================================

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  const row = await d1QueryFirst<Record<string, unknown>>(
    "SELECT * FROM profiles WHERE id = ?",
    [userId]
  );

  if (!row) return null;

  return {
    id: String(row.id),
    email: String(row.email),
    username: row.username ? String(row.username) : undefined,
    profile_type: row.profile_type === "person" || row.profile_type === "startup" ? row.profile_type : undefined,
    profile_setup_completed_at: row.profile_setup_completed_at ? String(row.profile_setup_completed_at) : undefined,
    full_name: row.full_name ? String(row.full_name) : undefined,
    avatar_url: row.avatar_url ? String(row.avatar_url) : undefined,
    phone_number: row.phone_number ? String(row.phone_number) : undefined,
    headline: row.headline ? String(row.headline) : undefined,
    bio: row.bio ? String(row.bio) : undefined,
    role: (String(row.role) || "user") as "user" | "moderator" | "admin",
    website: row.website ? String(row.website) : undefined,
    twitter_url: row.twitter_url ? String(row.twitter_url) : undefined,
    linkedin_url: row.linkedin_url ? String(row.linkedin_url) : undefined,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function fetchPublicUserProfileByHandle(
  profileType: "person" | "startup",
  username: string
): Promise<UserProfile | null> {
  const row = await d1QueryFirst<Record<string, unknown>>(
    `SELECT id, email, username, profile_type, profile_setup_completed_at,
            full_name, avatar_url, headline, bio, website, twitter_url,
            linkedin_url, role, created_at, updated_at
     FROM profiles
     WHERE profile_type = ? AND username = ? COLLATE NOCASE
       AND profile_setup_completed_at IS NOT NULL
     LIMIT 1`,
    [profileType, username]
  );
  if (!row) return null;
  return {
    id: String(row.id),
    email: "",
    username: String(row.username),
    profile_type: profileType,
    profile_setup_completed_at: String(row.profile_setup_completed_at),
    full_name: String(row.full_name || ""),
    avatar_url: row.avatar_url ? String(row.avatar_url) : undefined,
    headline: row.headline ? String(row.headline) : undefined,
    bio: row.bio ? String(row.bio) : undefined,
    website: row.website ? String(row.website) : undefined,
    twitter_url: row.twitter_url ? String(row.twitter_url) : undefined,
    linkedin_url: row.linkedin_url ? String(row.linkedin_url) : undefined,
    role: (String(row.role) || "user") as UserProfile["role"],
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function isProfileUsernameAvailable(
  username: string,
  excludeUserId?: string
): Promise<boolean> {
  const row = await d1QueryFirst<{ id: string }>(
    `SELECT id FROM profiles
     WHERE username = ? COLLATE NOCASE AND id <> ?
     LIMIT 1`,
    [username, excludeUserId || ""]
  );
  return !row;
}

export async function upsertUserProfile(profile: {
  id: string;
  email: string;
  full_name?: string;
  avatar_url?: string;
}): Promise<UserProfile> {
  await d1Execute(
    `INSERT INTO profiles (id, email, full_name, avatar_url)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       email = excluded.email,
       full_name = CASE
         WHEN trim(profiles.full_name) = '' THEN excluded.full_name
         ELSE profiles.full_name
       END,
       avatar_url = COALESCE(excluded.avatar_url, profiles.avatar_url),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    [profile.id, profile.email, profile.full_name || "", profile.avatar_url || null]
  );

  return (await fetchUserProfile(profile.id))!;
}

export async function completeUserProfileSetup(input: {
  id: string;
  email: string;
  full_name: string;
  username: string;
  profile_type: "person" | "startup";
  avatar_url?: string;
  headline?: string;
  bio?: string;
  website?: string;
}): Promise<UserProfile> {
  const now = new Date().toISOString();
  await d1Execute(
    `INSERT INTO profiles (
       id, email, full_name, username, profile_type, profile_setup_completed_at,
       avatar_url, headline, bio, website
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       email = excluded.email,
       full_name = excluded.full_name,
       username = excluded.username,
       profile_type = excluded.profile_type,
       profile_setup_completed_at = COALESCE(profiles.profile_setup_completed_at, excluded.profile_setup_completed_at),
       avatar_url = COALESCE(excluded.avatar_url, profiles.avatar_url),
       headline = COALESCE(excluded.headline, profiles.headline),
       bio = COALESCE(excluded.bio, profiles.bio),
       website = COALESCE(excluded.website, profiles.website),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    [
      input.id,
      input.email,
      input.full_name,
      input.username,
      input.profile_type,
      now,
      input.avatar_url || null,
      input.headline || null,
      input.bio || null,
      input.website || null,
    ]
  );
  const profile = await fetchUserProfile(input.id);
  if (!profile) throw new Error("Profile setup could not be saved.");
  return profile;
}

export async function updateUserProfile(
  userId: string,
  updates: Partial<UserProfile>
): Promise<UserProfile | null> {
  const allowed = [
    "full_name", "avatar_url", "phone_number", "headline", "bio",
    "website", "twitter_url", "linkedin_url",
  ];

  const setClauses: string[] = [];
  const values: unknown[] = [];

  for (const key of allowed) {
    if (key in updates) {
      setClauses.push(`${key} = ?`);
      values.push((updates as Record<string, unknown>)[key] ?? null);
    }
  }

  if (setClauses.length === 0) return fetchUserProfile(userId);

  setClauses.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
  values.push(userId);

  await d1Execute(
    `UPDATE profiles SET ${setClauses.join(", ")} WHERE id = ?`,
    values
  );

  return fetchUserProfile(userId);
}

export async function isAdminUser(userId: string): Promise<boolean> {
  if (!userId) return false;

  const user = await fetchUserProfile(userId);
  if (!user) return false;
  return user.role === "admin";
}

// =========================================================================
// Community Posts
// =========================================================================

export async function purgeExpiredCommunityPosts(batchLimit = 20): Promise<number> {
  try {
    const nowIso = new Date().toISOString();
    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const expiredPosts = await d1Query<{ id: string }>(
      "SELECT id FROM community_posts WHERE created_at <= ? OR expires_at <= ? ORDER BY created_at ASC LIMIT ?",
      [cutoff24h, nowIso, batchLimit]
    );

    if (expiredPosts.length > 0) {
      await Promise.all(expiredPosts.map(({ id }) => deleteCommunityPost(id)));
    }
    return expiredPosts.length;
  } catch (err) {
    console.warn("purgeExpiredCommunityPosts error:", err);
    return 0;
  }
}

export async function fetchCommunityPosts(filters?: {
  communityId?: string;
  userId?: string;
  viewerId?: string;
  cursor?: string;
  limit?: number;
  orderBy?: "latest" | "trending";
}): Promise<CommunityPost[]> {
  try {
    const nowIso = new Date().toISOString();
    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const requestedLimit = Number.isFinite(filters?.limit) ? Number(filters?.limit) : 20;
    const limit = Math.min(50, Math.max(1, Math.trunc(requestedLimit)));
    const conditions: string[] = ["created_at > ?", "expires_at > ?"];
    const params: unknown[] = [cutoff24h, nowIso];

    if (filters?.communityId) {
      conditions.push("community_id = ?");
      params.push(filters.communityId);
    }

    if (filters?.userId) {
      conditions.push("user_id = ?");
      params.push(filters.userId);
    }

    if (filters?.cursor) {
      conditions.push("created_at < ?");
      params.push(filters.cursor);
    }

    params.push(limit);

    const orderClause = filters?.orderBy === "trending"
      ? "ORDER BY ((likes_count * 3.5 + replies_count * 5.5 + views_count * 0.2 + 1.0) / ((julianday('now') - julianday(created_at)) * 24.0 + 2.0)) DESC, created_at DESC"
      : "ORDER BY created_at DESC";

    const rows = await d1Query<Record<string, unknown>>(
      `SELECT * FROM community_posts WHERE ${conditions.join(" AND ")} ${orderClause} LIMIT ?`,
      params
    );

    if (rows.length === 0) return [];

    const postIds = rows.map((r) => String(r.id));
    const placeholders = postIds.map(() => "?").join(",");

    const [repostCounts, likedRows, repostedRows] = await Promise.all([
      d1Query<Record<string, unknown>>(
        `SELECT post_id, COUNT(*) AS count FROM post_reposts WHERE post_id IN (${placeholders}) GROUP BY post_id`,
        postIds
      ),
      filters?.viewerId
        ? d1Query<Record<string, unknown>>(
            `SELECT target_id FROM post_likes WHERE target_type = 'post' AND user_id = ? AND target_id IN (${placeholders})`,
            [filters.viewerId, ...postIds]
          )
        : Promise.resolve([]),
      filters?.viewerId
        ? d1Query<Record<string, unknown>>(
            `SELECT post_id FROM post_reposts WHERE user_id = ? AND post_id IN (${placeholders})`,
            [filters.viewerId, ...postIds]
          )
        : Promise.resolve([]),
    ]);
    const repostCountsByPostId = new Map(repostCounts.map((item) => [String(item.post_id), Number(item.count || 0)]));
    const likedPostIds = new Set(likedRows.map((item) => String(item.target_id)));
    const repostedPostIds = new Set(repostedRows.map((item) => String(item.post_id)));

    return rows.map((row) => {
      const postId = String(row.id);
      return {
        id: postId,
        community_id: String(row.community_id),
        community_name: String(row.community_name),
        user_id: String(row.user_id),
        user_name: String(row.user_name),
        user_avatar: row.user_avatar ? (getPublicMediaUrl(String(row.user_avatar)) || undefined) : undefined,
        user_initials: String(row.user_initials),
        user_role: row.user_role ? String(row.user_role) : undefined,
        content: String(row.content),
        image_url: row.image_url ? (getPublicMediaUrl(String(row.image_url)) || undefined) : undefined,
        likes_count: Number(row.likes_count),
        reposts_count: repostCountsByPostId.get(postId) || 0,
        reposted_by: repostedPostIds.has(postId) && filters?.viewerId ? [filters.viewerId] : [],
        views_count: Number(row.views_count),
        replies_count: Number(row.replies_count || 0),
        liked_by: likedPostIds.has(postId) && filters?.viewerId ? [filters.viewerId] : [],
        replies: [],
        created_at: String(row.created_at),
        expires_at: String(row.expires_at),
      };
    });
  } catch (err) {
    console.error("fetchCommunityPosts D1 query failed:", err);
    throw err;
  }
}

export async function createCommunityPost(post: {
  community_id: string;
  community_name: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  user_initials: string;
  user_role?: string;
  content: string;
  image_url?: string;
}): Promise<CommunityPost> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();
  const expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const result = await d1Execute(
    `INSERT INTO community_posts (id, community_id, community_name, user_id, user_name, user_avatar, user_initials, user_role, content, image_url, created_at, expires_at)
     SELECT ?, c.id, c.name, ?, ?, ?, ?, ?, ?, ?, ?, ?
     FROM communities c WHERE c.id = ?`,
    [
      id, post.user_id,
      post.user_name, post.user_avatar || null, post.user_initials,
      post.user_role || null, post.content, post.image_url || null,
      created_at, expires_at, post.community_id,
    ]
  );
  if (!result.changes) throw new Error("Community not found.");

  return {
    id,
    community_id: post.community_id,
    community_name: post.community_name,
    user_id: post.user_id,
    user_name: post.user_name,
    user_avatar: post.user_avatar,
    user_initials: post.user_initials,
    user_role: post.user_role,
    content: post.content,
    image_url: post.image_url,
    likes_count: 0,
    reposts_count: 0,
    reposted_by: [],
    views_count: 0,
    replies_count: 0,
    liked_by: [],
    replies: [],
    created_at,
    expires_at,
  };
}

export async function deleteCommunityPost(postId: string): Promise<boolean> {
  try {
    const post = await d1QueryFirst<{ id: string; image_url?: string }>(
      "SELECT id, image_url FROM community_posts WHERE id = ?",
      [postId]
    );

    if (!post) {
      return false;
    }

    await d1Batch([
      {
        sql: `DELETE FROM post_likes
              WHERE (target_type = 'post' AND target_id = ?)
                 OR (target_type = 'reply' AND target_id IN (SELECT id FROM post_replies WHERE post_id = ?))`,
        params: [postId, postId],
      },
      { sql: "DELETE FROM post_replies WHERE post_id = ?", params: [postId] },
      { sql: "DELETE FROM community_posts WHERE id = ?", params: [postId] },
    ]);

    return true;
  } catch (error) {
    console.error("deleteCommunityPost error:", error);
    throw error;
  }
}

export async function togglePostLike(
  postId: string,
  userId: string,
  desiredLiked?: boolean
): Promise<{ liked: boolean; likes_count: number }> {
  const existing = await d1QueryFirst<{ id: string }>(
    "SELECT id FROM post_likes WHERE user_id = ? AND target_type = 'post' AND target_id = ?",
    [userId, postId]
  );
  const shouldLike = desiredLiked ?? !existing;
  if (shouldLike) {
    const likeId = crypto.randomUUID();
    await d1Batch([
      {
        sql: `INSERT OR IGNORE INTO post_likes (id, user_id, target_type, target_id)
              SELECT ?, ?, 'post', ? WHERE EXISTS (SELECT 1 FROM community_posts WHERE id = ?)`,
        params: [likeId, userId, postId, postId],
      },
      {
        sql: `UPDATE community_posts
              SET likes_count = (SELECT COUNT(*) FROM post_likes WHERE target_type = 'post' AND target_id = ?)
              WHERE id = ?`,
        params: [postId, postId],
      },
    ]);

  } else {
    await d1Batch([
      {
        sql: "DELETE FROM post_likes WHERE user_id = ? AND target_type = 'post' AND target_id = ?",
        params: [userId, postId],
      },
      {
        sql: `UPDATE community_posts
              SET likes_count = (SELECT COUNT(*) FROM post_likes WHERE target_type = 'post' AND target_id = ?)
              WHERE id = ?`,
        params: [postId, postId],
      },
    ]);
  }

  const [post, liked] = await Promise.all([
    d1QueryFirst<{ likes_count: number }>("SELECT likes_count FROM community_posts WHERE id = ?", [postId]),
    d1QueryFirst<{ id: string }>("SELECT id FROM post_likes WHERE user_id = ? AND target_type = 'post' AND target_id = ?", [userId, postId]),
  ]);
  return { liked: Boolean(liked), likes_count: Number(post?.likes_count ?? 0) };
}

export async function togglePostReplyLike(
  replyId: string,
  userId: string
): Promise<{ liked: boolean; likes_count: number } | null> {
  const reply = await d1QueryFirst<{ id: string }>("SELECT id FROM post_replies WHERE id = ? LIMIT 1", [replyId]);
  if (!reply) return null;

  const existing = await d1QueryFirst<{ id: string }>(
    "SELECT id FROM post_likes WHERE user_id = ? AND target_type = 'reply' AND target_id = ?",
    [userId, replyId]
  );

  if (existing) {
    await d1Execute("DELETE FROM post_likes WHERE user_id = ? AND target_type = 'reply' AND target_id = ?", [userId, replyId]);
  } else {
    await d1Execute(
      "INSERT OR IGNORE INTO post_likes (id, user_id, target_type, target_id) VALUES (?, ?, 'reply', ?)",
      [crypto.randomUUID(), userId, replyId]
    );
  }

  const [count, liked] = await Promise.all([
    d1QueryFirst<{ count: number }>("SELECT COUNT(*) AS count FROM post_likes WHERE target_type = 'reply' AND target_id = ?", [replyId]),
    d1QueryFirst<{ id: string }>("SELECT id FROM post_likes WHERE user_id = ? AND target_type = 'reply' AND target_id = ?", [userId, replyId]),
  ]);
  return { liked: Boolean(liked), likes_count: Number(count?.count || 0) };
}


export type UserNotificationType = "like" | "reply" | "repost";
export interface UserNotification {
  id: string;
  actor_name: string;
  actor_avatar: string | null;
  type: UserNotificationType;
  post_id: string;
  post_preview: string | null;
  created_at: string;
  is_read: number;
}

export async function notifyPostOwner(
  postId: string,
  actorId: string,
  actorName: string,
  actorAvatar: string | undefined,
  type: UserNotificationType
): Promise<void> {
  const post = await d1QueryFirst<{ user_id: string; content: string }>(
    "SELECT user_id, content FROM community_posts WHERE id = ?",
    [postId]
  );
  if (!post || post.user_id === actorId) return;
  await d1Execute(
    "INSERT INTO notifications (id, user_id, actor_user_id, actor_name, actor_avatar, type, post_id, post_preview) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [crypto.randomUUID(), post.user_id, actorId, actorName, actorAvatar ?? null, type, postId, post.content.slice(0, 220)]
  );
}

export async function fetchUserNotifications(userId: string): Promise<UserNotification[]> {
  const rows = await d1Query<Record<string, unknown>>(
    "SELECT id, actor_name, actor_avatar, type, post_id, post_preview, created_at, is_read FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60",
    [userId]
  );
  return rows.map((row) => ({
    id: String(row.id),
    actor_name: String(row.actor_name || "Community member"),
    actor_avatar: row.actor_avatar ? String(row.actor_avatar) : null,
    type: String(row.type) as UserNotificationType,
    post_id: String(row.post_id),
    post_preview: row.post_preview ? String(row.post_preview) : null,
    created_at: String(row.created_at),
    is_read: Number(row.is_read || 0),
  }));
}

export async function markUserNotificationsRead(userId: string): Promise<void> {
  await d1Execute("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0", [userId]);
}

export async function togglePostRepost(
  postId: string,
  userId: string,
  desiredReposted?: boolean
): Promise<{ reposted: boolean; reposts_count: number }> {
  const existing = await d1QueryFirst<{ post_id: string }>(
    "SELECT post_id FROM post_reposts WHERE post_id = ? AND user_id = ?",
    [postId, userId]
  );

  const shouldRepost = desiredReposted ?? !existing;
  if (!shouldRepost) {
    await d1Execute("DELETE FROM post_reposts WHERE post_id = ? AND user_id = ?", [postId, userId]);
  } else {
    await d1Execute("INSERT OR IGNORE INTO post_reposts (post_id, user_id) VALUES (?, ?)", [postId, userId]);
  }

  const [count, reposted] = await Promise.all([
    d1QueryFirst<{ count: number }>("SELECT COUNT(*) as count FROM post_reposts WHERE post_id = ?", [postId]),
    d1QueryFirst<{ post_id: string }>("SELECT post_id FROM post_reposts WHERE post_id = ? AND user_id = ?", [postId, userId]),
  ]);
  return { reposted: Boolean(reposted), reposts_count: Number(count?.count ?? 0) };
}

export async function createPostReply(reply: {
  post_id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  user_initials: string;
  content: string;
  parent_reply_id?: string;
  reply_to_user?: string;
}): Promise<PostReply> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();

  await d1Batch([
    {
      sql: `INSERT INTO post_replies (id, post_id, user_id, user_name, user_avatar, user_initials, content, created_at, parent_reply_id, reply_to_user)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [id, reply.post_id, reply.user_id, reply.user_name, reply.user_avatar || null, reply.user_initials, reply.content, created_at, reply.parent_reply_id || null, reply.reply_to_user || null],
    },
    {
      sql: "UPDATE community_posts SET replies_count = replies_count + 1 WHERE id = ?",
      params: [reply.post_id],
    },
  ]);

  return {
    id,
    post_id: reply.post_id,
    user_id: reply.user_id,
    user_name: reply.user_name,
    user_avatar: reply.user_avatar,
    user_initials: reply.user_initials,
    content: reply.content,
    created_at,
    parent_reply_id: reply.parent_reply_id,
    reply_to_user: reply.reply_to_user,
  };
}

export async function deletePostReply(replyId: string, userId: string): Promise<boolean> {
  try {
    const existing = await d1QueryFirst<{ post_id: string; user_id: string }>(
      "SELECT post_id, user_id FROM post_replies WHERE id = ?",
      [replyId]
    );
    if (!existing || existing.user_id !== userId) {
      return false;
    }
    const descendants = await d1Query<{ id: string }>(
      `WITH RECURSIVE reply_tree(id) AS (
        SELECT id FROM post_replies WHERE id = ?
        UNION
        SELECT replies.id FROM post_replies replies JOIN reply_tree parent ON replies.parent_reply_id = parent.id
      ) SELECT id FROM reply_tree`,
      [replyId]
    );
    if (descendants.length === 0) return false;
    await d1Batch([
      {
        sql: `WITH RECURSIVE reply_tree(id) AS (
          SELECT id FROM post_replies WHERE id = ?
          UNION
          SELECT replies.id FROM post_replies replies JOIN reply_tree parent ON replies.parent_reply_id = parent.id
        ) DELETE FROM post_likes WHERE target_type = 'reply' AND target_id IN (SELECT id FROM reply_tree)`,
        params: [replyId],
      },
      {
        sql: `WITH RECURSIVE reply_tree(id) AS (
          SELECT id FROM post_replies WHERE id = ?
          UNION
          SELECT replies.id FROM post_replies replies JOIN reply_tree parent ON replies.parent_reply_id = parent.id
        ) DELETE FROM post_replies WHERE id IN (SELECT id FROM reply_tree)`,
        params: [replyId],
      },
      {
        sql: "UPDATE community_posts SET replies_count = MAX(0, replies_count - ?) WHERE id = ?",
        params: [descendants.length, existing.post_id],
      },
    ]);
    return true;
  } catch (err) {
    console.error("deletePostReply error:", err);
    throw err;
  }
}

export async function incrementPostViews(postId: string): Promise<void> {
  await d1Execute(
    "UPDATE community_posts SET views_count = views_count + 1 WHERE id = ?",
    [postId]
  );
}

// =========================================================================
// Spotlights
// =========================================================================

export async function fetchActiveSpotlights(): Promise<Record<string, unknown>[]> {
  try {
    return await d1Query(
      "SELECT * FROM spotlights WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ORDER BY created_at DESC LIMIT 8"
    );
  } catch (err) {
    console.error("fetchActiveSpotlights D1 query failed:", err);
    throw err;
  }
}

export async function createSpotlight(data: {
  listing_id?: string;
  user_id: string;
  name: string;
  tagline: string;
  type: "startup" | "people" | "vc";
  logo_url?: string;
  media_url?: string;
  media_type?: "image" | "video";
  color: string;
  initials: string;
  city: string;
  website_url?: string;
  expires_at: string;
}): Promise<Record<string, unknown>> {
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();

  await d1Execute(
    `INSERT INTO spotlights (id, listing_id, user_id, name, tagline, type, logo_url, media_url, media_type, color, initials, city, website_url, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, data.listing_id || null, data.user_id, data.name, data.tagline,
      data.type, data.logo_url || null, data.media_url || null,
      data.media_type || "image", data.color, data.initials, data.city,
      data.website_url || null, created_at, data.expires_at,
    ]
  );

  return { id, ...data, created_at };
}

// =========================================================================
// Community Memberships
// =========================================================================

export async function fetchUserMemberships(userId: string): Promise<string[]> {
  try {
    const rows = await d1Query<Record<string, unknown>>(
      "SELECT community_id FROM community_memberships WHERE user_id = ?",
      [userId]
    );
    return rows.map((r) => String(r.community_id));
  } catch (err) {
    console.error("fetchUserMemberships D1 query failed:", err);
    throw err;
  }
}

export async function setUserMemberships(userId: string, communityIds: string[]): Promise<string[]> {
  const normalizedIds = [...new Set(communityIds)];
  if (normalizedIds.length > 50 || normalizedIds.some((id) => !id || id.length > 80)) {
    throw new Error("Invalid community selection.");
  }
  if (normalizedIds.length) {
    const placeholders = normalizedIds.map(() => "?").join(",");
    const existing = await d1Query<{ id: string }>(
      `SELECT id FROM communities WHERE id IN (${placeholders})`,
      normalizedIds
    );
    if (existing.length !== normalizedIds.length) throw new Error("One or more communities do not exist.");
  }
  const statements: Array<{ sql: string; params?: unknown[] }> = [
    { sql: "DELETE FROM community_memberships WHERE user_id = ?", params: [userId] },
    ...normalizedIds.map((communityId) => ({
      sql: `INSERT INTO community_memberships (id, user_id, community_id)
            SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM communities WHERE id = ?)`,
      params: [crypto.randomUUID(), userId, communityId, communityId],
    })),
    {
      sql: `UPDATE communities SET members_count = (
              SELECT COUNT(*) FROM community_memberships WHERE community_id = communities.id
            )`,
    },
  ];
  await d1Batch(statements);
  return normalizedIds;
}

export async function joinCommunity(userId: string, communityId: string): Promise<void> {
  const current = await fetchUserMemberships(userId);
  if (!current.includes(communityId)) await setUserMemberships(userId, [...current, communityId]);
}

export async function leaveCommunity(userId: string, communityId: string): Promise<void> {
  const current = await fetchUserMemberships(userId);
  if (current.includes(communityId)) await setUserMemberships(userId, current.filter((id) => id !== communityId));
}

// =========================================================================
// Moderation Logs
// =========================================================================

export async function createModerationLog(log: {
  listing_id: string;
  moderator_id: string;
  previous_state: string;
  new_state: string;
  reason?: string;
}): Promise<void> {
  const id = crypto.randomUUID();
  await d1Execute(
    `INSERT INTO moderation_logs (id, listing_id, moderator_id, previous_state, new_state, reason)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, log.listing_id, log.moderator_id, log.previous_state, log.new_state, log.reason || null]
  );
}

// =========================================================================
// Communities DB Functions
// =========================================================================

export async function fetchCommunities(): Promise<Community[]> {
  const rows = await d1Query<Record<string, unknown>>(
    "SELECT * FROM communities ORDER BY name ASC"
  );
  if (rows.length === 0) return ECOSYSTEM_COMMUNITIES;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    slug: String(r.slug || r.id),
    description: r.description ? String(r.description) : "",
    members_count: Number(r.members_count || 0),
  }));
}

export async function createCommunity(name: string, description?: string): Promise<Community> {
  const rawSlug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const slug = rawSlug || `community-${Date.now()}`;
  const id = slug;
  const communityName = name.toLowerCase();

  await d1Execute(
    "INSERT INTO communities (id, name, slug, description, members_count) VALUES (?, ?, ?, ?, 0) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description",
    [id, communityName, slug, description || ""]
  );

  return { id, name: communityName, slug, description: description || "", members_count: 0 };
}

export async function deleteCommunity(id: string): Promise<void> {
  // Remove the community and related rows atomically to close the race where a
  // post could be inserted after cleanup but before the community was deleted.
  await d1Batch([
    {
      sql: `DELETE FROM post_likes
            WHERE (target_type = 'post' AND target_id IN (SELECT id FROM community_posts WHERE community_id = ?))
               OR (target_type = 'reply' AND target_id IN (
                 SELECT id FROM post_replies WHERE post_id IN (SELECT id FROM community_posts WHERE community_id = ?)
               ))`,
      params: [id, id],
    },
    { sql: "DELETE FROM post_replies WHERE post_id IN (SELECT id FROM community_posts WHERE community_id = ?)", params: [id] },
    { sql: "DELETE FROM community_memberships WHERE community_id = ?", params: [id] },
    { sql: "DELETE FROM community_posts WHERE community_id = ?", params: [id] },
    { sql: "DELETE FROM communities WHERE id = ?", params: [id] },
    {
      sql: `UPDATE communities SET members_count = (
              SELECT COUNT(*) FROM community_memberships WHERE community_id = communities.id
            )`,
    },
  ]);
}

// =========================================================================
// Legal Documents / Site Settings
// =========================================================================

import { DEFAULT_PRIVACY_POLICY, DEFAULT_TERMS_OF_SERVICE } from "./legalContent";

export async function fetchLegalDocument(key: "privacy_policy" | "terms_of_service"): Promise<string> {
  const row = await d1QueryFirst<Record<string, unknown>>(
    "SELECT content FROM site_settings WHERE key = ?",
    [key]
  );
  if (row && typeof row.content === "string" && row.content.trim()) {
    return row.content;
  }
  return key === "privacy_policy" ? DEFAULT_PRIVACY_POLICY : DEFAULT_TERMS_OF_SERVICE;
}

export async function upsertLegalDocument(key: "privacy_policy" | "terms_of_service", content: string): Promise<void> {
  await d1Execute(
    `INSERT INTO site_settings (key, content, updated_at)
     VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
    [key, content]
  );
}

export interface BrandingSettings {
  logo_url: string | null;
  favicon_url: string | null;
}

export const DEFAULT_BRAND_LOGO = "/logo.svg";
export const DEFAULT_BRAND_FAVICON = "/icon.svg";

export async function fetchBrandingSettings(): Promise<BrandingSettings> {
  try {
    const [logoRow, faviconRow] = await Promise.all([
      d1QueryFirst<Record<string, unknown>>("SELECT content FROM site_settings WHERE key = 'logo_url'"),
      d1QueryFirst<Record<string, unknown>>("SELECT content FROM site_settings WHERE key = 'favicon_url'"),
    ]);
    const rawLogo = typeof logoRow?.content === "string" ? logoRow.content.trim() : "";
    const rawFavicon = typeof faviconRow?.content === "string" ? faviconRow.content.trim() : "";
    const logo_url = rawLogo ? (getPublicMediaUrl(rawLogo) || DEFAULT_BRAND_LOGO) : DEFAULT_BRAND_LOGO;
    const favicon_url = rawFavicon ? (getPublicMediaUrl(rawFavicon) || DEFAULT_BRAND_FAVICON) : DEFAULT_BRAND_FAVICON;
    return { logo_url, favicon_url };
  } catch (err) {
    // When D1 binding is unavailable (e.g. during build-time static page pre-rendering), return default branding
    return { logo_url: DEFAULT_BRAND_LOGO, favicon_url: DEFAULT_BRAND_FAVICON };
  }
}

export async function upsertBrandingSettings(settings: {
  logo_url?: string | null;
  favicon_url?: string | null;
}): Promise<BrandingSettings> {
  if (settings.logo_url !== undefined) {
    await d1Execute(
      `INSERT INTO site_settings (key, content, updated_at)
       VALUES ('logo_url', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
      [settings.logo_url || ""]
    );
  }

  if (settings.favicon_url !== undefined) {
    await d1Execute(
      `INSERT INTO site_settings (key, content, updated_at)
       VALUES ('favicon_url', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(key) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
      [settings.favicon_url || ""]
    );
  }

  return fetchBrandingSettings();
}
