# PD.md — The Startup Map Product Document

> **Mandatory Reading for Any AI Agent or Engineer**
> This document defines the core product essence, navigation contract, data model, architectural invariants, and design rules of **The Startup Map**. Do not modify navigation, routing, identity gates, or core surfaces without reading this file and [`DESIGN.md`](./DESIGN.md).

---

## 1. Product Essence ("The Coreness")

**The Startup Map** is India's startup ecosystem network combining **two tightly coupled pillars**:
1. **A live founder & builder social stream (`Home`)** — where members share updates, ask questions, discuss topics inside ecosystem communities (`/startups`, `/genai`, `/saas`, `/founders`, `/vc-deals`, `/engineering`, `/d2c`, `/hiring`), reply in nested threads, like, and repost.
2. **A geographic ecosystem directory (`Explore`)** — an interactive MapLibre GL map of India paired with searchable listings of **Startups**, **People**, and **VCs/Investors** (plus community post search), complete with city/stage/sector/role filters, profile studios, and job boards.

Everything in the product revolves around connecting **who is building** (`Profile`), **where they are & who else is nearby** (`Explore`), **what they are talking about right now** (`Home`), and **who is engaging with them** (`Activity`).

---

## 2. Canonical Navigation Contract (4 Primary Tabs — Non-Negotiable)

The application shell (`src/components/PrimaryAppShell.tsx`) MUST have **exactly 4 primary navigation tabs** on both desktop (left icon rail) and mobile (4-column floating bottom dock + floating `+` compose button):

| Order | Label | Route | Icon | Core Purpose |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Home** | `/` | Home icon | Community Feed (`CommunityFeed`: `For You`, `Joined`, `Trending`), post composer, likes, reposts, threaded replies. |
| 2 | **Explore** | `/explore` | **Compass icon** | Unified **Map + Listings** experience (`Map` + `SearchPage`), filters, pin-drop listing creation, and listing profile studio. |
| 3 | **Activity** | `/activity` | **Bell icon** (with unread dot) | Real-time notifications for **post likes, replies, and reposts** (`ActivityPage`), with `All` / `Unread` / `Likes` / `Replies` filters and deep links to `/#post-<id>`. |
| 4 | **Profile** | `/profile` | **User's Profile Image** (circular avatar / initials fallback) | Profile page and management (`UserProfilePanel` + `DedicatedProfileStudio`): account identity, avatar upload, bio/links editing, public handle link, map listing management, jobs, and sign out. |

### Navigation & Shell Rules
- **Never split Explore back into separate `Map` and `Search` tabs.** Map and Listings belong together inside **Explore** (`/explore`).
- **Legacy Routes (`/map`, `/search`)**: Server-redirect to `/explore` preserving query parameters (e.g., `?q=`, `?city=`, `?type=`) so old links and bookmarks never 404.
- **Right Rail (Desktop)**: Shown on standard shell routes (`/`, `/activity`, `/profile`); hidden on `/explore` (`shell-map shell-explore`) so the Listings card + Map canvas get full viewport width. Right rail search and topic chips route to `/explore?q=...`.
- **Mobile Explore (`< 768px`)**: Must always expose the top `Map | Listings (N)` segmented switcher (`.explore-mobile-bar`) so mobile users can freely toggle between the interactive map and searchable listings without either being permanently hidden.
- **Profile Tab Icon**: Must render the signed-in user's actual profile photo (`customAvatarUrl || user.imageUrl`) inside `.primary-nav-avatar`, updating live on `startupmap:profile-updated`, with an active orange ring when viewing `/profile`, `/profile/*`, `/p/*`, or `/s/*`.
- **Activity Tab Icon**: Must render a Bell icon with `.primary-nav-unread-dot` when `unread_count > 0`, syncing live via `startupmap:notifications-updated`.

---

## 3. Core User Flows & Features

### A. Home (`/`) — Community Feed
- **Feed Modes** (`src/lib/feedAlgorithm.ts`, `docs/feed_algorithm_adr.md`):
  - **For You**: Exponential recency decay (6h half-life) + interest/community/sector/city affinity + logarithmic quality score + serendipity boost.
  - **Joined**: Subscribed communities feed with chronological + recent-reply bumping.
  - **Trending**: Gravity decay velocity ranking: `(Likes*3.5 + Replies*5.5 + Views*0.2 + MediaBonus + AuthorBonus) / (HoursOld + 2)^1.5`.
- **Interactions**:
  - Create posts (text up to 4,000 chars + optional image uploaded to R2) inside a chosen community.
  - 24h ephemeral community posts (`expires_at`), nested threaded replies (`RedditThreadReplies`), post likes, reply likes, reposts, share/permalink (`/#post-<id>`).
  - Onboarding modal (`FeedOnboardingModal`) for newly verified listing owners to pick interests and joined communities.
- **Deep Linking**: Navigating to `/#post-<post_id>` (e.g. from Activity or shared links) scrolls smoothly to the post and highlights it.

### B. Explore (`/explore`) — Map & Listings
- **Unified Workspace**:
  - **Desktop**: 2-pane layout inside `PrimaryAppShell` — Left card (`SearchPage` listings & post search, or `DedicatedProfileStudio`, or `AddListingForm`) + Right card (interactive `MapLibre GL` map).
  - **Mobile**: Top `Map | Listings` switcher toggles between the full-bleed interactive map (with floating pin preview card) and the listings directory.
- **Filtering** (`HomeClient.tsx` + `FilterDropdowns.tsx` + `CityDropdown.tsx`):
  - Text query (`q`), category tabs (`All`, `Startups`, `People`, `Posts`), `City` (India-wide or Bengaluru, Delhi NCR, Mumbai, Hyderabad, Pune, Chennai), `Type` (`All Types`, `Startups`, `People`, `VCs`), and type-specific secondary filters (`Stage`, `Sector`, `Role`, `Fund Type`, `Investment Stage`).
  - Filters sync bidirectionally with URL search params (`replaceState` / `popstate`).
- **Adding a Map Listing (`AddListingForm`)**:
  - Triggered via `+ Add` on Explore, `+ Add map listing` on Profile, or `onOpenAddListing` on Home (which routes to `/explore?view=add-listing` so the Map is mounted for coordinate pin-dropping).
  - New listings start in `review_state = 'pending'` until approved by an admin in `/tony-stark-2501`.

### C. Activity (`/activity`) — Notifications
- **Tracked Events** (`schema.sql` `notifications` table, `notifyPostOwner` in `src/lib/db.ts`):
  - `like`: Fired when another user likes one of your posts (`POST /api/posts/[id]/like`).
  - `reply`: Fired when another user replies to one of your posts (`POST /api/posts/[id]/replies`).
  - `repost`: Fired when another user reposts one of your posts (`POST /api/posts/[id]/repost`).
- **UI Capabilities** (`ActivityPage.tsx` + `/api/notifications`):
  - Filter tabs: `All`, `Unread`, `Likes`, `Replies` with keyboard tab navigation.
  - Per-type avatar badge (heart / reply bubble / repost icon), actor name, post preview, timestamp, unread dot.
  - `Mark all read` (`PATCH /api/notifications`) updates DB and dispatches `startupmap:notifications-updated` to clear the Bell badge.
  - Clicking any notification navigates via `<Link href="/#post-<post_id>">` straight to that post on Home.

### D. Profile (`/profile`) & Public Handles (`/p/[slug]`, `/s/[slug]`)
- **Two-Layer Identity Model (Critical to Understand)**:
  1. **Account Profile (`profiles` table)**:
     - Every signed-in Clerk user is synced to `profiles` (`POST /api/profile/sync`).
     - Before posting, replying, liking, or reposting, the user must complete `/profile/setup` (`username`, `profile_type` `'person' | 'startup'`, `full_name`, optional `headline`, `bio`, `website`).
     - Readiness is enforced uniformly via `isAccountProfileReady()` (`src/lib/profileReadiness.ts`).
     - Publicly served at `/p/[username]` or `/s/[username]` (`PublicAccountProfile.tsx`).
     - Managed on `/profile` (`UserProfilePanel.tsx`): edit display name, headline, bio, website, X/Twitter, LinkedIn, upload profile photo (`PATCH /api/profile` + R2), add map listings, and sign out (`SignOutButton`).
  2. **Map Listing Profiles (`listings` table)**:
     - Geographic map entities (`startup`, `vc`, `person`) owned by a `profiles.id`. A single user can own 0, 1, or multiple map listings (e.g., their founder profile + their startup).
     - Managed via `DedicatedProfileStudio.tsx` both inside `/profile` (with a `MAP LISTINGS` switcher when >1) and inside `/explore` when inspecting `/p/[slug]` or `/s/[slug]` for a listing.
     - Supports editing listing details & logo, viewing on map (`/explore?listing=<id>`), managing job postings (`JobPostingsModal`, `/api/jobs`), editing/deleting posts, and viewing replies.

---

## 4. Technical Architecture & Stack

- **Framework**: Next.js 16 (App Router, `next@^16.3.3`) + React 19 + TypeScript 5.
  - **Important**: Always consult `node_modules/next/dist/docs/` before writing Next.js code (per [`AGENTS.md`](./AGENTS.md)).
- **Hosting & Storage**: Cloudflare Workers via `@opennextjs/cloudflare` (`wrangler.toml`, `open-next.config.ts`).
  - **Database**: Cloudflare D1 SQLite (`src/lib/d1.ts`, `schema.sql`, `migrations/`).
  - **Media Storage**: Cloudflare R2 (`src/lib/r2.ts`, `/api/upload`, `/api/upload/presign`, `/api/media/[...key]`).
- **Authentication & Analytics**:
  - **Clerk** (`@clerk/nextjs`) via `ClerkProvider` in `src/app/layout.tsx` and `clerkMiddleware` in `src/middleware.ts`.
  - **PostHog** (`posthog-js`) via `PostHogProvider.tsx`.
- **Maps**: `maplibre-gl` wrapped in `src/components/ui/map.tsx`.
- **State Management** (`docs/architecture/adr-state-boundaries.md`):
  - Modular monolith — no global client store library.
  - Async reads use `asyncResourceReducer` (`idle | loading | success | error`) with monotonic `requestId` guards (`src/lib/stateMachines/asyncResource.ts`).
  - Mutations use `operationReducer` (`idle | pending | success | error`).

---

## 5. Route & API Map

### App Routes (`src/app/`)
- `/` — Home (Community Feed)
- `/explore` — Explore (Map + Listings)
- `/map`, `/search` — Server redirects to `/explore` (preserving query string)
- `/activity` — Activity (Notifications)
- `/profile` — Profile Page & Management
- `/profile/setup` — Required 1-step account handle/type onboarding (protected)
- `/p/[slug]`, `/s/[slug]` — Public account profile (`PublicAccountProfile`) or map listing studio (`AppTabPage tab="explore"`)
- `/trending` — Standalone trending feed view (mapped to Home active tab)
- `/sign-in/[[...sign-in]]`, `/sign-up/[[...sign-up]]`, `/sso-callback` — Auth flows
- `/privacy-policy`, `/terms-of-service` — Legal pages (editable from admin)
- `/tony-stark-2501` — Protected Admin Console (moderation, users, posts, communities, branding, legal)

### API Endpoints (`src/app/api/`)
- **Listings & Map**: `GET/POST /api/listings`, `GET/PATCH/DELETE /api/listings/[id]`, `GET /api/listings/slug`, `GET /api/geocode`, `GET/POST/DELETE /api/jobs`, `GET/POST /api/spotlights`
- **Feed & Social**: `GET/POST /api/posts`, `PATCH/DELETE /api/posts/[id]`, `GET /api/posts/profile`, `POST /api/posts/[id]/like`, `POST /api/posts/[id]/repost`, `GET/POST/DELETE /api/posts/[id]/replies`, `POST /api/posts/[id]/replies/[replyId]/like`, `GET /api/communities`, `GET/PUT /api/communities/memberships`
- **Notifications**: `GET/PATCH /api/notifications`
- **Profile**: `GET/POST/PATCH /api/profile`, `POST /api/profile/sync`, `GET/POST /api/profile/setup`, `GET /api/profile/handle`
- **Media & Settings**: `POST /api/upload`, `POST /api/upload/presign`, `GET /api/media`, `GET /api/media/[...key]`, `GET /api/branding`, `GET /api/legal`
- **Admin**: `/api/admin/{auth,branding,legal,listings,posts,users}` (guarded by `isAuthorizedAdmin`)

---

## 6. Security, Data & Design Invariants ("Do Not Break")

1. **Middleware Auth Gate (`src/middleware.ts`)**: All mutating API requests (`POST`, `PUT`, `PATCH`, `DELETE`) and non-public routes require an authenticated Clerk session.
2. **Profile Readiness Gate (`src/lib/profileReadiness.ts`)**: Social write endpoints (`/api/posts`, `/like`, `/repost`, `/replies`) must enforce `isAccountProfileReady(profile)` -> `403 PROFILE_SETUP_REQUIRED`.
3. **Directory Visibility**: Only `review_state = 'verified'` listings may appear publicly on Explore/Map (`fetchListings` / `listDirectoryData`); owners see their own non-verified listings via `owner_id`. Phone numbers are masked via `maskPhoneNumber()` for non-owners/non-admins.
4. **Edge Caching**: Unauthenticated `GET /api/listings` and `GET /api/posts` use `edgeResponseCache.ts`; authenticated or `owner_id` requests must return `Cache-Control: private, no-store`.
5. **Visual Design System (`DESIGN.md` & `src/app/globals.css`)**:
   - White surfaces (`#ffffff`), hairline borders (`1px solid rgba(0, 0, 0, 0.08)`), `#000000` primary ink, `#757575` secondary ink, `#084eee` primary blue (`#063fc6` hover, `#edf2ff` deemphasized surface).
   - **No drop shadows** (`box-shadow: none !important`), rounded controls (`14px` / `10px`), tabular numbers on counts.
6. **Build & Verification Commands**:
   - Typecheck: `npx tsc --noEmit`
   - Lint: `npm run lint`
   - Production build: `npm run build` (`next build --webpack`)
   - Cloudflare Pages/Workers build: `npm run pages:build`
