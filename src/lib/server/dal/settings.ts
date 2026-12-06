import "server-only";
import { fetchBrandingSettings, upsertBrandingSettings, type BrandingSettings } from "@/lib/db";
import { isAuthorizedAdmin } from "@/lib/adminAuth";

export class UnauthorizedSettingsAccessError extends Error {
  constructor(message = "Unauthorized settings access.") {
    super(message);
    this.name = "UnauthorizedSettingsAccessError";
  }
}

/**
 * Fetch cached branding settings for public/server display.
 */
export async function getPublicBranding(): Promise<BrandingSettings> {
  return fetchBrandingSettings();
}

/**
 * Save updated branding settings with strict admin verification.
 */
export async function updateBrandingSettings(input: {
  logoUrl?: string | null;
  faviconUrl?: string | null;
}): Promise<BrandingSettings> {
  const isAdmin = await isAuthorizedAdmin();
  if (!isAdmin) {
    throw new UnauthorizedSettingsAccessError("You must be an authorized admin to change branding settings.");
  }

  return upsertBrandingSettings({
    logo_url: input.logoUrl,
    favicon_url: input.faviconUrl,
  });
}
