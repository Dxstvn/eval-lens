import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase";
import {
  buildApiResponse,
  buildErrorResponse,
  checkWriteRateLimit,
  getClientIp,
} from "@/lib/api-utils";
import { simulateProbe } from "@/lib/probe-math";
import type { EvalPair } from "@/lib/types";

const simulateSchema = z.object({
  mode: z.enum(["raw_cosine", "linear_shortcut", "ortho_k32"]),
  threshold: z.number().min(0).max(1),
  categories: z
    .array(
      z.enum([
        "negation",
        "numeric",
        "entity_swap",
        "temporal_causal",
        "paraphrase",
      ])
    )
    .optional(),
  includeIdenticalTest: z.boolean().optional().default(false),
  persist: z.boolean().optional().default(false),
});

export async function GET() {
  const t0 = performance.now();
  try {
    const supabase = getServerSupabase();
    const { data, error } = await supabase
      .from("stress_test_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(12);
    if (error) throw new Error(error.message);
    const dbMs = performance.now() - t0;
    return buildApiResponse(
      { runs: data ?? [] },
      { dbMs, cacheControl: "no-store" }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to load saved stress test runs");
  }
}

export async function POST(request: Request) {
  const t0 = performance.now();
  try {
    const body = await request.json();
    const parsed = simulateSchema.parse(body);

    const supabase = getServerSupabase();
    let q = supabase.from("eval_pairs").select("*");
    if (parsed.categories && parsed.categories.length > 0) {
      q = q.in("category", parsed.categories);
    }

    const { data: rawPairs, error } = await q;
    if (error) throw new Error(error.message);
    const dbFetchMs = performance.now() - t0;

    const tCompute = performance.now();
    const result = simulateProbe(
      (rawPairs ?? []) as EvalPair[],
      parsed.mode,
      parsed.threshold,
      parsed.includeIdenticalTest
    );
    const computeMs = performance.now() - tCompute;

    let dbWriteMs = 0;
    if (parsed.persist) {
      const rl = checkWriteRateLimit(`sim:${getClientIp(request)}`);
      if (!rl.allowed) {
        return buildApiResponse(
          {
            error: "Rate limit exceeded for persisted runs. Try again shortly.",
            code: "RATE_LIMITED",
            retryAfterSec: rl.resetSec,
          },
          {
            status: 429,
            extraHeaders: { "Retry-After": String(rl.resetSec) },
          }
        );
      }

      const tw = performance.now();
      const { data: saved, error: insertErr } = await supabase
        .from("stress_test_runs")
        .insert({
          probe_mode: parsed.mode,
          threshold: parsed.threshold,
          include_identical_pair: parsed.includeIdenticalTest,
          tp: result.confusion.tp,
          fp: result.confusion.fp,
          tn: result.confusion.tn,
          fn: result.confusion.fn,
          computed_auc: result.auc,
          identical_pair_flagged: result.identicalStressTest.flaggedAsContradiction,
        })
        .select("*")
        .single();
      if (insertErr) throw new Error(insertErr.message);
      dbWriteMs = performance.now() - tw;
      result.savedRun = saved;
    }

    return buildApiResponse(result, {
      status: parsed.persist ? 201 : 200,
      dbMs: dbFetchMs + dbWriteMs,
      computeMs,
      cacheControl: "no-store",
    });
  } catch (err) {
    return buildErrorResponse(err, "Probe simulation failed");
  }
}
