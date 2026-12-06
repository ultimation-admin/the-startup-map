/**
 * Cloudflare R2 – Presigned Upload Utility
 *
 * Generates presigned PUT URLs so the browser can upload files directly to R2
 * without routing binary data through the Next.js server.
 *
 * Requires: @aws-sdk/client-s3, @aws-sdk/s3-request-presigner
 */

import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const R2_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID ?? "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY ?? "";
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME ?? "the-startup-map-media";

/** Public CDN domain for serving uploaded media (e.g. "https://media.thestartupmap.com") */
export const R2_PUBLIC_DOMAIN = process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ?? "";

// ---------------------------------------------------------------------------
// S3-compatible client for R2
// ---------------------------------------------------------------------------

let _client: S3Client | null = null;

function getR2Client(): S3Client {
  if (_client) return _client;

  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error(
      "R2 credentials not configured. Set CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, " +
        "and R2_SECRET_ACCESS_KEY in .env.local"
    );
  }

  _client = new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
  });

  return _client;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type MediaFolder = "avatars" | "posts" | "spotlights" | "logos" | "decks";

export interface PresignedUploadResult {
  /** Presigned PUT URL – the browser uploads the file binary here */
  uploadUrl: string;
  /** R2 object key (e.g. "posts/a1b2c3.webp") */
  fileKey: string;
  /** Public CDN URL to access the file after upload */
  publicUrl: string;
}

export interface PresignUploadInput {
  fileName: string;
  contentType: string;
  fileSize: number;
  folder?: MediaFolder;
}

// ---------------------------------------------------------------------------
// Allowed MIME types & size limits
// ---------------------------------------------------------------------------

const ALLOWED_MIME_TYPES = new Set([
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
]);

const VALID_FOLDERS = new Set<MediaFolder>(["avatars", "posts", "spotlights", "logos", "decks"]);

/** Accept only keys created under application-managed media prefixes. */
export function normalizeR2MediaKey(candidate: string | null | undefined): string | null {
  if (!candidate || candidate.length > 1024 || candidate.includes("\\") || /[\u0000-\u001f\u007f]/.test(candidate)) return null;
  let key = candidate;
  try {
    key = decodeURIComponent(candidate);
  } catch {
    return null;
  }
  if (!key || key.length > 1024 || key.includes("\\") || /[\u0000-\u001f\u007f%?#]/.test(key)) return null;
  const parts = key.replace(/^\/+/, "").split("/");
  if (parts.length < 2 || !VALID_FOLDERS.has(parts[0] as MediaFolder)) return null;
  if (parts.some((part) => !part || part === "." || part === ".." || part.startsWith("."))) return null;
  return parts.join("/");
}

const MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "application/pdf": "pdf",
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB

function getMaxBytes(contentType: string): number {
  if (contentType.startsWith("video/")) return MAX_VIDEO_BYTES;
  if (contentType === "application/pdf") return MAX_PDF_BYTES;
  return MAX_IMAGE_BYTES;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Generate a presigned PUT URL for direct browser-to-R2 upload.
 *
 * Flow:
 *   1. Server calls this function → returns { uploadUrl, fileKey, publicUrl }
 *   2. Browser `PUT`s the file binary to `uploadUrl`
 *   3. File is accessible at `publicUrl` via R2 public bucket / custom domain
 */
export async function createPresignedUploadUrl({
  fileName,
  contentType,
  fileSize,
  folder = "posts",
}: PresignUploadInput): Promise<PresignedUploadResult> {
  if (typeof fileName !== "string" || !fileName.trim() || fileName.length > 255) {
    throw new Error("Invalid file name.");
  }
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0) {
    throw new Error("Invalid file size.");
  }
  if (folder !== undefined && !VALID_FOLDERS.has(folder)) {
    throw new Error("Invalid upload folder.");
  }
  const targetFolder = folder || "posts";

  // Validate MIME type
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    throw new Error(`Unsupported file type: ${contentType}`);
  }

  // Validate file size
  const maxBytes = getMaxBytes(contentType);
  if (fileSize > maxBytes) {
    throw new Error(
      `File too large: ${(fileSize / (1024 * 1024)).toFixed(1)}MB exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)}MB limit`
    );
  }

  // Build unique object key (extension derived securely from MIME type)
  const extension = MIME_TO_EXTENSION[contentType] || "bin";
  const uniqueId = crypto.randomUUID();
  const fileKey = `${targetFolder}/${uniqueId}.${extension}`;

  // Generate presigned URL (valid for 10 minutes)
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: fileKey,
    ContentType: contentType,
    ContentLength: fileSize,
    CacheControl: "public, max-age=31536000, immutable",
    ContentDisposition: contentType === "application/pdf"
      ? 'attachment; filename="download.pdf"'
      : undefined,
  });

  const uploadUrl = await getSignedUrl(getR2Client(), command, { expiresIn: 600 });
  const publicUrl = formatR2PublicUrl(fileKey);

  return { uploadUrl, fileKey, publicUrl };
}

export function formatR2PublicUrl(fileKey: string): string {
  if (!fileKey) return "";
  const cleanKey = fileKey.replace(/^\/+/, "");
  const domain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || R2_PUBLIC_DOMAIN || "")
    .trim()
    .replace(/\/+$/, "");

  // If a valid custom domain is provided and it is NOT the unresolvable placeholder domain
  if (domain && domain.startsWith("http") && !domain.includes("media.thestartupmap.com")) {
    return `${domain}/${cleanKey}`;
  }

  // Reliable media proxy route backed by Cloudflare R2 S3 credentials
  return `/api/media?key=${encodeURIComponent(cleanKey)}`;
}

export function getPublicMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  // 1. Data URLs or Blob preview URLs from file selection
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }

  // 2. Local static assets (e.g. "/logo.svg", "/icon.svg", "/brand-mark.svg", "/favicon.ico")
  if (trimmed.startsWith("/") && !trimmed.startsWith("/api/media")) {
    return trimmed;
  }

  // 3. /api/media route with key parameter or path -> format through formatR2PublicUrl
  if (trimmed.startsWith("/api/media")) {
    try {
      const parsedUrl = new URL(trimmed, "http://localhost");
      const keyParam = parsedUrl.searchParams.get("key");
      if (keyParam) {
        return formatR2PublicUrl(keyParam);
      }
      const pathKey = parsedUrl.pathname.replace(/^\/api\/media\/?/, "");
      if (pathKey) {
        return formatR2PublicUrl(pathKey);
      }
    } catch {
      // Fallback
    }
    return trimmed;
  }

  // 4. URL containing media.thestartupmap.com (unresolvable domain in existing DB rows)
  if (trimmed.includes("media.thestartupmap.com")) {
    try {
      const parsedUrl = new URL(trimmed);
      const extractedKey = parsedUrl.pathname.replace(/^\/+/, "");
      if (extractedKey) {
        return formatR2PublicUrl(extractedKey);
      }
    } catch {
      const match = trimmed.match(/media\.thestartupmap\.com\/(.+)$/);
      if (match && match[1]) {
        return formatR2PublicUrl(match[1]);
      }
    }
  }

  // 5. External full HTTP/HTTPS URLs (e.g. Unsplash, Clerk, GitHub, external CDNs)
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  // 6. Otherwise treat as an R2 object key (e.g. "logos/abc.png", "posts/xyz.webp")
  return formatR2PublicUrl(trimmed);
}

export function extractR2KeyFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return null;

  if (trimmed.startsWith("/api/media?") || trimmed.startsWith("/api/media/")) {
    try {
      const parsedUrl = new URL(trimmed, "http://localhost");
      const keyParam = parsedUrl.searchParams.get("key");
      if (keyParam) {
        return normalizeR2MediaKey(keyParam);
      }
      const pathKey = parsedUrl.pathname.replace(/^\/api\/media\/?/, "");
      return normalizeR2MediaKey(pathKey);
    } catch {}
  }

  if (trimmed.includes("media.thestartupmap.com")) {
    try {
      const parsedUrl = new URL(trimmed);
      return normalizeR2MediaKey(parsedUrl.pathname.replace(/^\/+/, ""));
    } catch {}
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsedUrl = new URL(trimmed);
      const configuredDomain = (process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN || R2_PUBLIC_DOMAIN || "")
        .trim()
        .replace(/\/+$/, "");
      if (!configuredDomain) return null;
      const expectedUrl = new URL(configuredDomain.startsWith("http") ? configuredDomain : `https://${configuredDomain}`);
      if (parsedUrl.origin !== expectedUrl.origin) return null;
      return normalizeR2MediaKey(parsedUrl.pathname.replace(/^\/+/, ""));
    } catch {}
  }

  return normalizeR2MediaKey(trimmed);
}

export function getFaviconMimeType(url: string | null | undefined): string {
  if (!url) return "image/x-icon";
  let pathname = url.split("?")[0];
  try {
    const parsed = new URL(url, "https://internal.invalid");
    const key = parsed.searchParams.get("key");
    pathname = key || parsed.pathname;
  } catch {
    // Keep the raw path when the configured URL is not parseable.
  }
  const clean = pathname.toLowerCase();
  if (clean.endsWith(".webp")) return "image/webp";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".svg")) return "image/svg+xml";
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) return "image/jpeg";
  if (clean.endsWith(".gif")) return "image/gif";
  return "image/x-icon";
}

/**
 * Upload a binary buffer directly to Cloudflare R2 server-side.
 */
export async function uploadR2Buffer({
  buffer,
  fileName,
  contentType,
  folder = "posts",
}: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  folder?: MediaFolder;
}): Promise<{ fileKey: string; publicUrl: string }> {
  if (!VALID_FOLDERS.has(folder as MediaFolder)) throw new Error("Invalid upload folder.");
  if (!ALLOWED_MIME_TYPES.has(contentType)) throw new Error(`Unsupported file type: ${contentType}`);
  if (buffer.byteLength <= 0 || buffer.byteLength > getMaxBytes(contentType)) {
    throw new Error("Invalid file size.");
  }
  const targetFolder = folder;
  const extension = MIME_TO_EXTENSION[contentType] || "bin";
  const uniqueId = crypto.randomUUID();
  const fileKey = `${targetFolder}/${uniqueId}.${extension}`;

  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: fileKey,
    Body: buffer,
    ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
    ContentDisposition: contentType === "application/pdf"
      ? 'attachment; filename="download.pdf"'
      : undefined,
  });

  await getR2Client().send(command);

  const publicUrl = formatR2PublicUrl(fileKey);

  return { fileKey, publicUrl };
}

/**
 * Get an object from R2 by its key.
 */
export async function getR2Object(fileKey: string, range?: string | null) {
  const command = new GetObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: fileKey,
    Range: range || undefined,
  });
  return await getR2Client().send(command);
}

/**
 * Delete an object from R2 by its key.
 */
export async function deleteR2Object(fileKey: string): Promise<void> {
  const command = new DeleteObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: fileKey,
  });

  await getR2Client().send(command);
}
