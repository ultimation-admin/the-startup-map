export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { uploadR2Buffer, MediaFolder } from "@/lib/r2";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readBoundedRequestBytes } from "@/lib/requestBody";

const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/svg+xml",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "application/pdf",
];
const MAX_REQUEST_SIZE = 50 * 1024 * 1024 + 512 * 1024;
const ALLOWED_FOLDERS = new Set<MediaFolder>(["avatars", "posts", "spotlights", "logos", "decks"]);

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const rateLimitResponse = await rateLimitRequest(req, "USER_WRITE_LIMITER", "upload-buffer", userId);
    if (rateLimitResponse) return rateLimitResponse;

    if (!req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
      return NextResponse.json({ error: "Expected a multipart upload." }, { status: 400 });
    }

    const boundedBody = await readBoundedRequestBytes(req, MAX_REQUEST_SIZE);
    if (!boundedBody.ok) return boundedBody.response;
    const uploadHeaders = new Headers(req.headers);
    uploadHeaders.delete("content-length");
    uploadHeaders.delete("transfer-encoding");
    const requestBody = new ArrayBuffer(boundedBody.bytes.byteLength);
    new Uint8Array(requestBody).set(boundedBody.bytes);
    const boundedRequest = new Request(req.url, {
      method: "POST",
      headers: uploadHeaders,
      body: requestBody,
    });
    const formData = await boundedRequest.formData();
    const fileValue = formData.get("file");
    const folderValue = formData.get("folder");
    const file = fileValue instanceof File ? fileValue : null;
    const folder = typeof folderValue === "string" ? folderValue as MediaFolder : "posts";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!ALLOWED_FOLDERS.has(folder)) {
      return NextResponse.json({ error: "Invalid upload folder." }, { status: 400 });
    }

    const fileType = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(fileType)) {
      return NextResponse.json(
        { error: `Invalid file type: '${file.type}'. Allowed types: JPEG, PNG, WebP, GIF, SVG, MP4, WebM, MP3, and PDF.` },
        { status: 400 }
      );
    }

    const maxFileSize = fileType.startsWith("video/")
      ? 50 * 1024 * 1024
      : fileType === "application/pdf"
        ? 25 * 1024 * 1024
        : 10 * 1024 * 1024;
    if (file.size <= 0 || file.size > maxFileSize) {
      return NextResponse.json(
        { error: `File size exceeds the ${(maxFileSize / (1024 * 1024)).toFixed(0)}MB limit.` },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await uploadR2Buffer({
      buffer,
      fileName: file.name,
      contentType: fileType,
      folder,
    });

    console.log(`[R2 UPLOAD SUCCESS] Stored '${file.name}' in R2 bucket as '${result.fileKey}'`);

    return NextResponse.json({
      url: result.publicUrl,
      fileKey: result.fileKey,
    });
  } catch (error: any) {
    console.error("POST /api/upload error:", error);
    return NextResponse.json(
      { error: error instanceof SyntaxError ? "Invalid upload form." : "Failed to upload file to R2 storage" },
      { status: error instanceof SyntaxError ? 400 : 500 }
    );
  }
}
