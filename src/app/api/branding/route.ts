export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getPublicBranding } from "@/lib/server/dal/settings";
import { createApiHandler } from "@/lib/apiHandler";

export const GET = createApiHandler({
  rateLimiter: "PUBLIC_READ_LIMITER",
  rateLimitScope: "branding",
  handler: async () => {
    const branding = await getPublicBranding();
    return NextResponse.json(branding, {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
        Pragma: "no-cache",
      },
    });
  },
});
