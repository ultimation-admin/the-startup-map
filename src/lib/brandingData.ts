import { cache } from "react";
import { fetchBrandingSettings } from "@/lib/db";

// Deduplicate the same D1 lookup across metadata, layout, and page rendering
// within one server request without keeping admin branding stale between users.
export const getBrandingSettings = cache(fetchBrandingSettings);
