import { NextRequest, NextResponse } from "next/server";

type JsonBodyResult =
  | { ok: true; body: unknown }
  | { ok: false; response: NextResponse };

type BoundedBytesResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; response: NextResponse };

/** Read a non-JSON request body with an explicit byte ceiling. */
export async function readBoundedRequestBytes(
  request: NextRequest,
  maxBytes: number
): Promise<BoundedBytesResult> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const declaredLength = Number(lengthHeader);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return { ok: false, response: NextResponse.json({ error: "Invalid request body." }, { status: 400 }) };
    }
    if (declaredLength > maxBytes) {
      return { ok: false, response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }) };
    }
  }

  if (!request.body) {
    return { ok: false, response: NextResponse.json({ error: "A request body is required." }, { status: 400 }) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }) };
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Unable to read request body." }, { status: 400 }) };
  } finally {
    reader.releaseLock();
  }
}

/** Read JSON with an explicit byte ceiling to bound route memory usage. */
export async function readJsonBody(
  request: NextRequest,
  maxBytes = 64 * 1024
): Promise<JsonBodyResult> {
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader) {
    const declaredLength = Number(lengthHeader);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 0) {
      return { ok: false, response: NextResponse.json({ error: "Invalid request body." }, { status: 400 }) };
    }
    if (declaredLength > maxBytes) {
      return { ok: false, response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }) };
    }
  }

  if (!request.body) {
    return { ok: false, response: NextResponse.json({ error: "A JSON body is required." }, { status: 400 }) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, response: NextResponse.json({ error: "Request body is too large." }, { status: 413 }) };
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const body = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false, response: NextResponse.json({ error: "A JSON object is required." }, { status: 400 }) };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, response: NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }) };
  } finally {
    reader.releaseLock();
  }
}
