import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase";
import {
  buildApiResponse,
  buildErrorResponse,
  checkWriteRateLimit,
  getClientIp,
} from "@/lib/api-utils";

const createAnnotationSchema = z.object({
  pair_id: z
    .string()
    .trim()
    .regex(/^(neg|num|ent|tmp|par)_\d{2}$/, "Invalid pair_id format (e.g. num_03)"),
  tag: z.enum([
    "shortcut_risk",
    "clinical_critical",
    "verified_edge_case",
    "false_positive_trap",
  ]),
  reviewer_name: z
    .string()
    .trim()
    .min(1, "Reviewer name is required")
    .max(48, "Reviewer name must be <= 48 chars")
    .default("Guest Reviewer"),
  note: z
    .string()
    .trim()
    .min(3, "Note must be at least 3 characters")
    .max(280, "Note must be <= 280 characters"),
});

export async function GET(request: Request) {
  const t0 = performance.now();
  try {
    const { searchParams } = new URL(request.url);
    const pairId = searchParams.get("pair_id");

    const supabase = getServerSupabase();
    let q = supabase
      .from("audit_annotations")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (pairId) {
      q = q.eq("pair_id", pairId);
    }

    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      { count: data?.length ?? 0, annotations: data ?? [] },
      { dbMs, cacheControl: "no-store" }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to fetch annotations");
  }
}

export async function POST(request: Request) {
  const t0 = performance.now();
  try {
    const rl = checkWriteRateLimit(`ann:${getClientIp(request)}`);
    if (!rl.allowed) {
      return buildApiResponse(
        {
          error: "Too many annotation requests. Please retry shortly.",
          code: "RATE_LIMITED",
          retryAfterSec: rl.resetSec,
        },
        {
          status: 429,
          extraHeaders: { "Retry-After": String(rl.resetSec) },
        }
      );
    }

    const body = await request.json();
    const parsed = createAnnotationSchema.parse(body);

    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("audit_annotations")
      .insert({
        pair_id: parsed.pair_id,
        tag: parsed.tag,
        reviewer_name: parsed.reviewer_name,
        note: parsed.note,
        is_seeded: false,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      { annotation: data },
      { status: 201, dbMs, cacheControl: "no-store" }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to create annotation");
  }
}
