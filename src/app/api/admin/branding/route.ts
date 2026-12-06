export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { fetchBrandingSettings, upsertBrandingSettings } from "@/lib/db";
import { normalizeR2MediaKey } from "@/lib/r2";
import { createApiHandler } from "@/lib/apiHandler";

const validateBrandingUrl = (value: unknown): boolean => {
  if (value === null || value === "") return true;
  if (typeof value !== "string" || value.length > 2048) return false;
  const trimmed = value.trim();
  // Allow valid local static asset paths
  if (trimmed.startsWith("/") && !trimmed.startsWith("/api/media")) {
    return /^\/[a-zA-Z0-9_\-\.\/]+$/.test(trimmed) && !trimmed.includes("..");
  }
  // Allow internal media URLs
  if (trimmed.startsWith("/api/media")) {
    try {
      const parsed = new URL(trimmed, "https://internal.invalid");
      const keyParam = parsed.searchParams.get("key");
      if (keyParam) return Boolean(normalizeR2MediaKey(keyParam));
      const pathKey = parsed.pathname.replace(/^\/api\/media\/?/, "");
      return Boolean(normalizeR2MediaKey(pathKey));
    } catch {
      return false;
    }
  }
  // Allow full external HTTP/HTTPS URLs
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

export const GET = createApiHandler({
  requireAdmin: true,
  handler: async () => {
    const branding = await fetchBrandingSettings();
    return NextResponse.json(branding);
  },
});

export const POST = createApiHandler<Record<string, unknown>>({
  requireAdmin: true,
  rateLimiter: "USER_WRITE_LIMITER",
  rateLimitScope: "admin-branding",
  maxBodySize: 16 * 1024,
  handler: async ({ body }) => {
    const { logo_url, favicon_url } = body || {};

    if (!validateBrandingUrl(logo_url) || !validateBrandingUrl(favicon_url)) {
      return NextResponse.json(
        { success: false, error: "Branding URLs must be valid HTTP(S), local asset paths, or R2 media URLs." },
        { status: 400 }
      );
    }

    const updated = await upsertBrandingSettings({
      logo_url: logo_url as string | null | undefined,
      favicon_url: favicon_url as string | null | undefined,
    });

    return NextResponse.json({
      success: true,
      branding: updated,
    });
  },
});
