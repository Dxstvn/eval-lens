import { getServerSupabase } from "@/lib/supabase";
import { buildApiResponse, buildErrorResponse } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export async function GET() {
  const t0 = performance.now();
  try {
    const supabase = getServerSupabase();
    const [pairsRes, runsRes, annRes, stressRes] = await Promise.all([
      supabase.from("eval_pairs").select("id", { count: "exact", head: true }),
      supabase
        .from("representation_runs")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("audit_annotations")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("stress_test_runs")
        .select("id", { count: "exact", head: true }),
    ]);

    const firstErr =
      pairsRes.error || runsRes.error || annRes.error || stressRes.error;
    if (firstErr) {
      throw new Error(firstErr.message);
    }

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      {
        status: "healthy",
        service: "eval-lens-api",
        database: {
          engine: "PostgreSQL 17 (Supabase)",
          rlsEnabled: true,
          latencyMs: Number(dbMs.toFixed(1)),
          counts: {
            evalPairs: pairsRes.count ?? 0,
            representationRuns: runsRes.count ?? 0,
            auditAnnotations: annRes.count ?? 0,
            stressTestRuns: stressRes.count ?? 0,
          },
        },
        transport: {
          protocol: "HTTPS / TLS 1.3",
          securityHeaders: [
            "Strict-Transport-Security",
            "X-Content-Type-Options",
            "X-Frame-Options",
            "Referrer-Policy",
          ],
          region: process.env.VERCEL_REGION ?? "local-dev",
        },
        timestamp: new Date().toISOString(),
      },
      { dbMs, cacheControl: "no-store" }
    );
  } catch (err) {
    return buildErrorResponse(err, "Database health check failed");
  }
}
