import { NextResponse } from "next/server";
import { fetchLegalDocument } from "@/lib/db";
import { createApiHandler } from "@/lib/apiHandler";

export const GET = createApiHandler({
  rateLimiter: "PUBLIC_READ_LIMITER",
  rateLimitScope: "legal",
  handler: async ({ req }) => {
    const doc = req.nextUrl.searchParams.get("doc");

    if (doc !== "privacy_policy" && doc !== "terms_of_service") {
      return NextResponse.json(
        { success: false, error: "Invalid doc parameter. Must be 'privacy_policy' or 'terms_of_service'" },
        { status: 400 }
      );
    }

    const content = await fetchLegalDocument(doc);
    return NextResponse.json(
      { doc, content },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  },
});
