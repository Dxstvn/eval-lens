import { NextResponse } from "next/server";
import { ZodError } from "zod";
import crypto from "crypto";

// Lightweight per-instance sliding-window rate limiter for public write endpoints
const rateBuckets = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_WRITES_PER_MIN = 30;

export function checkWriteRateLimit(clientKey: string): {
  allowed: boolean;
  remaining: number;
  resetSec: number;
} {
  const now = Date.now();
  const prev = rateBuckets.get(clientKey) ?? [];
  const recent = prev.filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_WRITES_PER_MIN) {
    const oldest = recent[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      resetSec: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)),
    };
  }
  recent.push(now);
  rateBuckets.set(clientKey, recent);
  return {
    allowed: true,
    remaining: MAX_WRITES_PER_MIN - recent.length,
    resetSec: 60,
  };
}

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") ?? "local";
}

export function buildApiResponse<T>(
  payload: T,
  options: {
    status?: number;
    dbMs?: number;
    computeMs?: number;
    cacheControl?: string;
    extraHeaders?: Record<string, string>;
  } = {}
): NextResponse {
  const requestId = crypto.randomUUID();
  const status = options.status ?? 200;
  const timings: string[] = [];
  if (typeof options.dbMs === "number") {
    timings.push(`db;dur=${options.dbMs.toFixed(1)}`);
  }
  if (typeof options.computeMs === "number") {
    timings.push(`compute;dur=${options.computeMs.toFixed(1)}`);
  }

  const bodyStr = JSON.stringify(payload);
  const etag = `W/"${crypto.createHash("sha1").update(bodyStr).digest("hex").slice(0, 14)}"`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "X-Request-Id": requestId,
    "X-API-Version": "1.0.0",
    "Cache-Control": options.cacheControl ?? "no-store",
    ETag: etag,
    ...(timings.length > 0 ? { "Server-Timing": timings.join(", ") } : {}),
    ...(options.extraHeaders ?? {}),
  };

  return new NextResponse(bodyStr, { status, headers });
}

export function buildErrorResponse(
  err: unknown,
  fallbackMessage = "Internal server error"
): NextResponse {
  const requestId = crypto.randomUUID();
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        code: "VALIDATION_ERROR",
        requestId,
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      {
        status: 400,
        headers: {
          "X-Request-Id": requestId,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const msg = err instanceof Error ? err.message : fallbackMessage;
  return NextResponse.json(
    {
      error: msg,
      code: "INTERNAL_ERROR",
      requestId,
    },
    {
      status: 500,
      headers: {
        "X-Request-Id": requestId,
        "Cache-Control": "no-store",
      },
    }
  );
}
