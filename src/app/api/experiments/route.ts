import { getServerSupabase } from "@/lib/supabase";
import { buildApiResponse, buildErrorResponse } from "@/lib/api-utils";

export async function GET() {
  const t0 = performance.now();
  try {
    const supabase = getServerSupabase();
    const [expRes, repRes, agenticRes] = await Promise.all([
      supabase.from("eval_experiments").select("*").order("id"),
      supabase
        .from("representation_runs")
        .select("*")
        .order("stage_order", { ascending: true }),
      supabase
        .from("agentic_benchmarks")
        .select("*")
        .order("display_order", { ascending: true }),
    ]);

    const firstErr = expRes.error || repRes.error || agenticRes.error;
    if (firstErr) throw new Error(firstErr.message);

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      {
        experiments: expRes.data ?? [],
        representationRuns: repRes.data ?? [],
        agenticBenchmarks: agenticRes.data ?? [],
      },
      {
        dbMs,
        cacheControl: "public, s-maxage=60, stale-while-revalidate=300",
      }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to load experiments");
  }
}
