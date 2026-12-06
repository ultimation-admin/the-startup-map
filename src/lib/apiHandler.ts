import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { rateLimitRequest } from "@/lib/requestRateLimit";
import { readJsonBody } from "@/lib/requestBody";

export type RateLimiterType = "PUBLIC_READ_LIMITER" | "MEDIA_READ_LIMITER" | "USER_WRITE_LIMITER";

export interface ApiHandlerContext<TBody = unknown, TParams = Record<string, string | string[]>> {
  req: NextRequest;
  userId: string | null;
  body: TBody;
  params: TParams;
}

export interface ApiHandlerConfig<TBody = unknown> {
  requireAuth?: boolean;
  requireAdmin?: boolean;
  rateLimiter?: RateLimiterType;
  rateLimitScope?: string;
  maxBodySize?: number;
  handler: (ctx: ApiHandlerContext<TBody>) => Promise<NextResponse | Response>;
}

/**
 * Standardized, production-grade API endpoint wrapper.
 * Enforces authentication, authorization, rate limiting, and structured error handling.
 */
export function createApiHandler<TBody = unknown>(config: ApiHandlerConfig<TBody>) {
  return async (
    req: NextRequest,
    context: { params: Promise<Record<string, string | string[]>> }
  ): Promise<NextResponse | Response> => {
    try {
      // 1. Resolve Auth
      const { userId } = await auth();
      if (config.requireAuth && !userId) {
        return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
      }

      // 2. Resolve Admin Permission
      if (config.requireAdmin) {
        const isAdmin = await isAuthorizedAdmin(req);
        if (!isAdmin) {
          return NextResponse.json({ success: false, error: "Unauthorized admin access." }, { status: 403 });
        }
      }

      // 3. Resolve Rate Limiting
      if (config.rateLimiter) {
        const scope = config.rateLimitScope || req.nextUrl.pathname;
        const rateLimitRes = await rateLimitRequest(req, config.rateLimiter, scope, userId || undefined);
        if (rateLimitRes) return rateLimitRes;
      }

      // 4. Resolve Body for Mutating Requests
      let body: TBody = undefined as unknown as TBody;
      const method = req.method.toUpperCase();
      if (["POST", "PUT", "PATCH"].includes(method)) {
        const contentType = req.headers.get("content-type") || "";
        if (contentType.toLowerCase().includes("application/json")) {
          const parsed = await readJsonBody(req, config.maxBodySize || 32 * 1024);
          if (!parsed.ok) return parsed.response;
          body = parsed.body as TBody;
        }
      }

      // 5. Resolve Route Params
      let params: Record<string, string | string[]> = {};
      if (context?.params) {
        params = (await context.params) || {};
      }

      // 6. Execute Handler
      return await config.handler({ req, userId, body, params });
    } catch (error: any) {
      console.error(`[API ERROR] ${req.method} ${req.nextUrl.pathname}:`, error?.message || error);
      const status = error?.status || error?.statusCode || 500;
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "An unexpected error occurred.",
        },
        { status }
      );
    }
  };
}
