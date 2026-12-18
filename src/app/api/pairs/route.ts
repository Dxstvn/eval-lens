import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase";
import { buildApiResponse, buildErrorResponse } from "@/lib/api-utils";

const querySchema = z.object({
  category: z
    .enum([
      "all",
      "negation",
      "numeric",
      "entity_swap",
      "temporal_causal",
      "paraphrase",
    ])
    .optional()
    .default("all"),
  domain: z.string().trim().max(40).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z
    .enum(["cosine_desc", "cosine_asc", "id_asc", "ortho_asc"])
    .optional()
    .default("cosine_desc"),
});

export async function GET(request: Request) {
  const t0 = performance.now();
  try {
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.parse({
      category: searchParams.get("category") ?? undefined,
      domain: searchParams.get("domain") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
    });

    const supabase = getServerSupabase();
    let q = supabase.from("eval_pairs").select("*");

    if (parsed.category !== "all") {
      q = q.eq("category", parsed.category);
    }
    if (parsed.domain && parsed.domain !== "all") {
      q = q.eq("domain", parsed.domain);
    }
    if (parsed.search) {
      const safe = parsed.search.replace(/[%_]/g, "");
      q = q.or(`sentence_a.ilike.%${safe}%,sentence_b.ilike.%${safe}%,id.ilike.%${safe}%`);
    }

    if (parsed.sort === "cosine_desc") {
      q = q.order("cosine_similarity", { ascending: false });
    } else if (parsed.sort === "cosine_asc") {
      q = q.order("cosine_similarity", { ascending: true });
    } else if (parsed.sort === "ortho_asc") {
      q = q.order("ortho_k32_score", { ascending: true });
    } else {
      q = q.order("id", { ascending: true });
    }

    const [pairsRes, annRes] = await Promise.all([
      q,
      supabase.from("audit_annotations").select("pair_id"),
    ]);

    if (pairsRes.error) throw new Error(pairsRes.error.message);
    if (annRes.error) throw new Error(annRes.error.message);

    const annCounts = new Map<string, number>();
    for (const row of annRes.data ?? []) {
      annCounts.set(row.pair_id, (annCounts.get(row.pair_id) ?? 0) + 1);
    }

    const pairs = (pairsRes.data ?? []).map((p) => ({
      ...p,
      annotation_count: annCounts.get(p.id) ?? 0,
    }));

    const dbMs = performance.now() - t0;
    return buildApiResponse(
      {
        count: pairs.length,
        filters: parsed,
        pairs,
      },
      {
        dbMs,
        cacheControl: "no-store",
      }
    );
  } catch (err) {
    return buildErrorResponse(err, "Failed to query eval pairs");
  }
}
