export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createPresignedUploadUrl, type MediaFolder } from "@/lib/r2";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

const UPLOAD_FOLDERS = new Set<MediaFolder>(["avatars", "posts", "spotlights", "logos", "decks"]);
const UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/x-icon", "image/vnd.microsoft.icon", "image/svg+xml", "video/mp4", "video/webm", "audio/mpeg", "application/pdf"]);

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "upload-presign", userId);
    if (rateLimitResponse) return rateLimitResponse;

    const parsedBody = await readJsonBody(req, 16 * 1024);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body as Record<string, unknown>;
    const { fileName, contentType, fileSize, folder } = body;

    if (typeof fileName !== "string" || !fileName.trim() || fileName.length > 255 ||
        typeof contentType !== "string" || !UPLOAD_TYPES.has(contentType) ||
        typeof fileSize !== "number" || !Number.isSafeInteger(fileSize) || fileSize <= 0 ||
        (folder !== undefined && (typeof folder !== "string" || !UPLOAD_FOLDERS.has(folder as MediaFolder)))) {
      return NextResponse.json({ error: "Invalid upload details." }, { status: 400 });
    }

    const result = await createPresignedUploadUrl({
      fileName,
      contentType,
      fileSize,
      folder: folder as MediaFolder | undefined,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("POST /api/upload/presign error:", error);
    const status = error instanceof SyntaxError ? 400 : 500;
    return NextResponse.json({ error: status === 400 ? "Invalid JSON body." : "Failed to generate presigned upload URL" }, { status });
  }
}
