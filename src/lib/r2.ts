/**
 * Cloudflare R2 Storage & Presigned Upload Utility
 *
 * Uses native Cloudflare Workers R2 binding (`env.BUCKET`) when running inside
 * OpenNext / Workers for zero-SDK server reads, writes, and deletes, and a pure
 * Web Crypto AWS SigV4 implementation for presigned browser PUT URLs and
 * standalone Node HTTP fallback (avoiding `@aws-sdk/client-s3` filesystem reads
 * that fail in workerd).
 */

const VALID_FOLDERS = new Set<MediaFolder>([
  "avatars",
  "posts",
  "spotlights",
  "logos",
  "decks",
]);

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

export type MediaFolder = "avatars" | "posts" | "spotlights" | "logos" | "decks";

export interface PresignedUploadResult {
  uploadUrl: string;
  fileKey: string;
  publicUrl: string;
}

export interface PresignUploadInput {
  fileName: string;
  contentType: string;
  fileSize: number;
  folder?: MediaFolder;
}

export interface R2GetObjectResult {
  Body: {
    transformToWebStream: () => ReadableStream<Uint8Array>;
  } | null;
  ContentType?: string;
  ContentLength?: number;
  ETag?: string;
  LastModified?: Date;
  ContentRange?: string;
  $metadata: {
    httpStatusCode?: number;
  };
}

interface R2HttpMetadata {
  contentType?: string;
  cacheControl?: string;
  contentDisposition?: string;
}

interface R2ObjectBodyLike {
  body: ReadableStream<Uint8Array>;
  size: number;
  etag?: string;
  httpEtag?: string;
  uploaded?: Date;
  httpMetadata?: R2HttpMetadata;
  range?: { offset: number; length: number };
}

interface R2BucketLike {
  put: (
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream<Uint8Array> | Blob | string,
    options?: { httpMetadata?: R2HttpMetadata }
  ) => Promise<unknown>;
  get: (
    key: string,
    options?: { range?: { offset?: number; length?: number; suffix?: number } }
  ) => Promise<R2ObjectBodyLike | null>;
  delete: (key: string) => Promise<void>;
}

interface CloudflareEnvLike {
  BUCKET?: R2BucketLike;
  CLOUDFLARE_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  NEXT_PUBLIC_R2_PUBLIC_DOMAIN?: string;
}

async function getCloudflareRuntimeContext(): Promise<{ env?: CloudflareEnvLike } | null> {
  try {
    const moduleName = "@opennextjs/cloudflare";
    const runtimeModule = await import(/* webpackIgnore: true */ moduleName);
    return (await runtimeModule.getCloudflareContext({ async: true })) as {
      env?: CloudflareEnvLike;
    };
  } catch {
    return null;
  }
}

async function getRuntimeConfig(): Promise<{
  bucket: R2BucketLike | null;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicDomain: string;
}> {
  const context = await getCloudflareRuntimeContext();
  const env = context?.env;

  const accountId = (
    env?.CLOUDFLARE_ACCOUNT_ID ||
    process.env.CLOUDFLARE_ACCOUNT_ID ||
    ""
  ).trim();
  const accessKeyId = (
    env?.R2_ACCESS_KEY_ID ||
    process.env.R2_ACCESS_KEY_ID ||
    ""
  ).trim();
  const secretAccessKey = (
    env?.R2_SECRET_ACCESS_KEY ||
    process.env.R2_SECRET_ACCESS_KEY ||
    ""
  ).trim();
  const bucketName = (
    env?.R2_BUCKET_NAME ||
    process.env.R2_BUCKET_NAME ||
    "the-startup-map-media"
  ).trim();
  const publicDomain = (
    env?.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ||
    process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ||
    ""
  ).trim();

  return {
    bucket: env?.BUCKET ?? null,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicDomain,
  };
}

export const R2_PUBLIC_DOMAIN = process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ?? "";

function getMaxBytes(contentType: string): number {
  if (contentType.startsWith("video/")) return MAX_VIDEO_BYTES;
  if (contentType === "application/pdf") return MAX_PDF_BYTES;
  return MAX_IMAGE_BYTES;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeS3Path(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeRfc3986(segment))
    .join("/");
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(view)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return toHex(digest);
}

async function hmacSha256(
  keyData: Uint8Array | ArrayBuffer | string,
  message: string
): Promise<ArrayBuffer> {
  const rawKey =
    typeof keyData === "string"
      ? new TextEncoder().encode(keyData)
      : keyData instanceof Uint8Array
      ? keyData
      : new Uint8Array(keyData);
  const keyCopy = new Uint8Array(rawKey.byteLength);
  keyCopy.set(rawKey);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyCopy,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(message)
  );
}

async function getSigV4SigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function formatAmzDates(date = new Date()): {
  amzDate: string;
  dateStamp: string;
} {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

async function signS3PresignedUrl({
  method,
  host,
  canonicalUri,
  accessKeyId,
  secretAccessKey,
  expiresInSeconds,
}: {
  method: "PUT" | "GET" | "DELETE";
  host: string;
  canonicalUri: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresInSeconds: number;
}): Promise<string> {
  const region = "auto";
  const service = "s3";
  const { amzDate, dateStamp } = formatAmzDates();
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresInSeconds)],
    ["X-Amz-SignedHeaders", "host"],
  ];

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .sort()
    .join("&");

  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = await getSigV4SigningKey(
    secretAccessKey,
    dateStamp,
    region,
    service
  );
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function signedS3Fetch({
  method,
  host,
  canonicalUri,
  accessKeyId,
  secretAccessKey,
  headers = {},
  body,
}: {
  method: "GET" | "PUT" | "DELETE";
  host: string;
  canonicalUri: string;
  accessKeyId: string;
  secretAccessKey: string;
  headers?: Record<string, string>;
  body?: Uint8Array;
}): Promise<Response> {
  const region = "auto";
  const service = "s3";
  const { amzDate, dateStamp } = formatAmzDates();
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const payloadHash = body ? await sha256Hex(body) : await sha256Hex("");

  const lowerHeaders: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== "") {
      lowerHeaders[k.toLowerCase()] = v.trim();
    }
  }

  const sortedHeaderNames = Object.keys(lowerHeaders).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((k) => `${k}:${lowerHeaders[k]}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = await getSigV4SigningKey(
    secretAccessKey,
    dateStamp,
    region,
    service
  );
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const requestHeaders = new Headers();
  for (const k of sortedHeaderNames) {
    if (k !== "host") requestHeaders.set(k, lowerHeaders[k]);
  }
  requestHeaders.set("authorization", authorization);

  let requestBody: ArrayBuffer | undefined;
  if (body) {
    requestBody = new ArrayBuffer(body.byteLength);
    new Uint8Array(requestBody).set(body);
  }

  return fetch(`https://${host}${canonicalUri}`, {
    method,
    headers: requestHeaders,
    body: requestBody,
  });
}

function parseByteRange(
  rangeHeader?: string | null
): { offset: number; length?: number } | undefined {
  if (!rangeHeader) return undefined;
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return undefined;
  const start = Number(match[1]);
  if (!Number.isSafeInteger(start) || start < 0) return undefined;
  if (!match[2]) return { offset: start };
  const end = Number(match[2]);
  if (!Number.isSafeInteger(end) || end < start) return undefined;
  return { offset: start, length: end - start + 1 };
}

/** Accept only keys created under application-managed media prefixes. */
export function normalizeR2MediaKey(
  candidate: string | null | undefined
): string | null {
  if (
    !candidate ||
    candidate.length > 1024 ||
    candidate.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return null;
  }
  let key = candidate;
  try {
    key = decodeURIComponent(candidate);
  } catch {
    return null;
  }
  if (
    !key ||
    key.length > 1024 ||
    key.includes("\\") ||
    /[\u0000-\u001f\u007f%?#]/.test(key)
  ) {
    return null;
  }
  const parts = key.replace(/^\/+/, "").split("/");
  if (parts.length < 2 || !VALID_FOLDERS.has(parts[0] as MediaFolder)) {
    return null;
  }
  if (
    parts.some(
      (part) => !part || part === "." || part === ".." || part.startsWith(".")
    )
  ) {
    return null;
  }
  return parts.join("/");
}

/**
 * Generate a presigned PUT URL for direct browser-to-R2 upload.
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

  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    throw new Error(`Unsupported file type: ${contentType}`);
  }

  const maxBytes = getMaxBytes(contentType);
  if (fileSize > maxBytes) {
    throw new Error(
      `File too large: ${(fileSize / (1024 * 1024)).toFixed(1)}MB exceeds ${(
        maxBytes /
        (1024 * 1024)
      ).toFixed(0)}MB limit`
    );
  }

  const config = await getRuntimeConfig();
  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      "R2 credentials not configured. Set CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY."
    );
  }

  const extension = MIME_TO_EXTENSION[contentType] || "bin";
  const uniqueId = crypto.randomUUID();
  const fileKey = `${targetFolder}/${uniqueId}.${extension}`;

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(config.bucketName)}/${encodeS3Path(fileKey)}`;

  const uploadUrl = await signS3PresignedUrl({
    method: "PUT",
    host,
    canonicalUri,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    expiresInSeconds: 600,
  });

  const publicUrl = formatR2PublicUrl(fileKey, config.publicDomain);
  return { uploadUrl, fileKey, publicUrl };
}

export function formatR2PublicUrl(
  fileKey: string,
  overrideDomain?: string
): string {
  if (!fileKey) return "";
  const cleanKey = fileKey.replace(/^\/+/, "");
  const domain = (
    overrideDomain ||
    process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ||
    R2_PUBLIC_DOMAIN ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (
    domain &&
    domain.startsWith("http") &&
    !domain.includes("media.thestartupmap.com")
  ) {
    return `${domain}/${cleanKey}`;
  }

  return `/api/media?key=${encodeURIComponent(cleanKey)}`;
}

export function getPublicMediaUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return trimmed;
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("/api/media")) {
    return trimmed;
  }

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

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  return formatR2PublicUrl(trimmed);
}

export function extractR2KeyFromUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return null;
  }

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
      const configuredDomain = (
        process.env.NEXT_PUBLIC_R2_PUBLIC_DOMAIN ||
        R2_PUBLIC_DOMAIN ||
        ""
      )
        .trim()
        .replace(/\/+$/, "");
      if (!configuredDomain) return null;
      const expectedUrl = new URL(
        configuredDomain.startsWith("http")
          ? configuredDomain
          : `https://${configuredDomain}`
      );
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
 * Uses native Cloudflare Worker R2 binding when present, falling back to
 * Web Crypto SigV4 signed S3 PUT in standalone Node environments.
 */
export async function uploadR2Buffer({
  buffer,
  contentType,
  folder = "posts",
}: {
  buffer: Buffer | Uint8Array;
  fileName: string;
  contentType: string;
  folder?: MediaFolder;
}): Promise<{ fileKey: string; publicUrl: string }> {
  if (!VALID_FOLDERS.has(folder as MediaFolder)) {
    throw new Error("Invalid upload folder.");
  }
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    throw new Error(`Unsupported file type: ${contentType}`);
  }
  if (buffer.byteLength <= 0 || buffer.byteLength > getMaxBytes(contentType)) {
    throw new Error("Invalid file size.");
  }

  const extension = MIME_TO_EXTENSION[contentType] || "bin";
  const uniqueId = crypto.randomUUID();
  const fileKey = `${folder}/${uniqueId}.${extension}`;

  const config = await getRuntimeConfig();
  const httpMetadata: R2HttpMetadata = {
    contentType,
    cacheControl: "public, max-age=31536000, immutable",
    ...(contentType === "application/pdf"
      ? { contentDisposition: 'attachment; filename="download.pdf"' }
      : {}),
  };

  if (config.bucket) {
    const payload = new Uint8Array(buffer.byteLength);
    payload.set(buffer);
    await config.bucket.put(fileKey, payload, { httpMetadata });
    return {
      fileKey,
      publicUrl: formatR2PublicUrl(fileKey, config.publicDomain),
    };
  }

  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      "R2 binding and credentials are unavailable. Configure BUCKET or R2 API credentials."
    );
  }

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(config.bucketName)}/${encodeS3Path(fileKey)}`;
  const bodyBytes =
    buffer instanceof Uint8Array
      ? buffer
      : new Uint8Array(buffer);

  const response = await signedS3Fetch({
    method: "PUT",
    host,
    canonicalUri,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=31536000, immutable",
      ...(contentType === "application/pdf"
        ? { "content-disposition": 'attachment; filename="download.pdf"' }
        : {}),
    },
    body: bodyBytes,
  });

  if (!response.ok) {
    throw new Error(`R2 upload failed with status ${response.status}.`);
  }

  return {
    fileKey,
    publicUrl: formatR2PublicUrl(fileKey, config.publicDomain),
  };
}

/**
 * Get an object from R2 by its key.
 */
export async function getR2Object(
  fileKey: string,
  range?: string | null
): Promise<R2GetObjectResult> {
  const config = await getRuntimeConfig();

  if (config.bucket) {
    const parsedRange = parseByteRange(range);
    const obj = await config.bucket.get(
      fileKey,
      parsedRange ? { range: parsedRange } : undefined
    );
    if (!obj) {
      throw new Error(`R2 object not found: ${fileKey}`);
    }
    const isPartial = Boolean(parsedRange && obj.range);
    const contentLength =
      isPartial && obj.range ? obj.range.length : obj.size;
    const contentRange =
      isPartial && obj.range
        ? `bytes ${obj.range.offset}-${
            obj.range.offset + obj.range.length - 1
          }/${obj.size}`
        : undefined;

    return {
      Body: {
        transformToWebStream: () => obj.body,
      },
      ContentType: obj.httpMetadata?.contentType,
      ContentLength: contentLength,
      ETag: obj.httpEtag || obj.etag,
      LastModified: obj.uploaded,
      ContentRange: contentRange,
      $metadata: { httpStatusCode: isPartial ? 206 : 200 },
    };
  }

  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      "R2 binding and credentials are unavailable. Configure BUCKET or R2 API credentials."
    );
  }

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(config.bucketName)}/${encodeS3Path(fileKey)}`;
  const response = await signedS3Fetch({
    method: "GET",
    host,
    canonicalUri,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    headers: range ? { range } : {},
  });

  if (!response.ok && response.status !== 206) {
    throw new Error(`R2 object fetch failed with status ${response.status}.`);
  }

  const contentLengthHeader = response.headers.get("content-length");
  const lastModifiedHeader = response.headers.get("last-modified");

  return {
    Body: response.body
      ? { transformToWebStream: () => response.body! }
      : null,
    ContentType: response.headers.get("content-type") || undefined,
    ContentLength: contentLengthHeader ? Number(contentLengthHeader) : undefined,
    ETag: response.headers.get("etag") || undefined,
    LastModified: lastModifiedHeader ? new Date(lastModifiedHeader) : undefined,
    ContentRange: response.headers.get("content-range") || undefined,
    $metadata: { httpStatusCode: response.status },
  };
}

/**
 * Delete an object from R2 by its key.
 */
export async function deleteR2Object(fileKey: string): Promise<void> {
  const config = await getRuntimeConfig();

  if (config.bucket) {
    await config.bucket.delete(fileKey);
    return;
  }

  if (!config.accountId || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error(
      "R2 binding and credentials are unavailable. Configure BUCKET or R2 API credentials."
    );
  }

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(config.bucketName)}/${encodeS3Path(fileKey)}`;
  const response = await signedS3Fetch({
    method: "DELETE",
    host,
    canonicalUri,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
  });

  if (!response.ok && response.status !== 204 && response.status !== 404) {
    throw new Error(`R2 delete failed with status ${response.status}.`);
  }
}
