import { getServerSupabase } from "@/lib/supabase";
import { EvalLensShell } from "@/components/eval-lens-shell";
import type {
  AgenticBenchmarkRow,
  AuditAnnotation,
  EvalExperiment,
  EvalPair,
  RepresentationRun,
  StressTestRun,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const t0 = performance.now();
  const supabase = getServerSupabase();

  const [expRes, pairsRes, repRes, agenticRes, annRes, runsRes] =
    await Promise.all([
      supabase.from("eval_experiments").select("*").order("id"),
      supabase
        .from("eval_pairs")
        .select("*")
        .order("cosine_similarity", { ascending: false }),
      supabase
        .from("representation_runs")
        .select("*")
        .order("stage_order", { ascending: true }),
      supabase
        .from("agentic_benchmarks")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("audit_annotations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("stress_test_runs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

  const initialDbLatencyMs = Math.max(
    1,
    Math.round(performance.now() - t0)
  );

  const annotations = (annRes.data ?? []) as AuditAnnotation[];
  const annCounts = new Map<string, number>();
  for (const a of annotations) {
    annCounts.set(a.pair_id, (annCounts.get(a.pair_id) ?? 0) + 1);
  }

  const pairs = ((pairsRes.data ?? []) as EvalPair[]).map((p) => ({
    ...p,
    annotation_count: annCounts.get(p.id) ?? 0,
  }));

  return (
    <EvalLensShell
      experiments={(expRes.data ?? []) as EvalExperiment[]}
      pairs={pairs}
      representationRuns={(repRes.data ?? []) as RepresentationRun[]}
      agenticBenchmarks={(agenticRes.data ?? []) as AgenticBenchmarkRow[]}
      annotations={annotations}
      savedRuns={(runsRes.data ?? []) as StressTestRun[]}
      initialDbLatencyMs={initialDbLatencyMs}
    />
  );
}
