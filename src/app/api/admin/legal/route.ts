import { NextResponse } from "next/server";
import { fetchLegalDocument, upsertLegalDocument } from "@/lib/db";
import { createApiHandler } from "@/lib/apiHandler";

export const GET = createApiHandler({
  requireAdmin: true,
  handler: async () => {
    const privacyPolicy = await fetchLegalDocument("privacy_policy");
    const termsOfService = await fetchLegalDocument("terms_of_service");

    return NextResponse.json({
      privacy_policy: privacyPolicy,
      terms_of_service: termsOfService,
    });
  },
});

export const POST = createApiHandler<Record<string, unknown>>({
  requireAdmin: true,
  rateLimiter: "USER_WRITE_LIMITER",
  rateLimitScope: "admin-legal",
  maxBodySize: 512 * 1024,
  handler: async ({ body }) => {
    const { doc, content } = body || {};

    if (doc !== "privacy_policy" && doc !== "terms_of_service") {
      return NextResponse.json({ success: false, error: "Invalid doc parameter" }, { status: 400 });
    }

    if (typeof content !== "string" || content.length > 100000) {
      return NextResponse.json(
        { success: false, error: "Content must be a string of 100,000 characters or fewer." },
        { status: 400 }
      );
    }

    await upsertLegalDocument(doc, content);
    return NextResponse.json({ success: true, doc });
  },
});
