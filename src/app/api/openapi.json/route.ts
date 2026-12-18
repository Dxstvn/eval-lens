import { buildApiResponse } from "@/lib/api-utils";

const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "EvalLens Diagnostics API",
    version: "1.0.0",
    description:
      "HTTPS REST API powering interactive AI evaluation diagnostics, shortcut-checked classifier simulations, vision-alignment benchmark runs, and PostgreSQL-persisted review notes.",
  },
  paths: {
    "/api/health": {
      get: {
        summary: "Live PostgreSQL connectivity, table counts, latency & TLS health check",
        responses: { "200": { description: "Healthy service & DB telemetry" } },
      },
    },
    "/api/experiments": {
      get: {
        summary: "Fetch verified evaluation studies, vision-alignment model runs, and agent/search benchmarks",
        responses: { "200": { description: "Structured experiment data" } },
      },
    },
    "/api/pairs": {
      get: {
        summary: "Query & filter 75 contradiction vs. same-meaning sentence pairs backed by PostgreSQL indexes",
        parameters: [
          { name: "category", in: "query", schema: { type: "string", enum: ["all", "negation", "numeric", "entity_swap", "temporal_causal", "paraphrase"] } },
          { name: "domain", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["cosine_desc", "cosine_asc", "id_asc", "ortho_asc"] } },
        ],
        responses: { "200": { description: "Filtered pairs with review note counts" } },
      },
    },
    "/api/probes/simulate": {
      get: {
        summary: "List recent saved classifier stress-test runs",
        responses: { "200": { description: "Recent stress_test_runs rows" } },
      },
      post: {
        summary: "Run live Zod-validated classifier simulation (detection curve, ranking score, confusion counts, identical-sentence sanity check) with optional Postgres persistence",
        responses: {
          "200": { description: "Simulation metrics & detection curve points" },
          "201": { description: "Simulation metrics saved to stress_test_runs" },
          "400": { description: "Zod validation error with field issues" },
          "429": { description: "Sliding-window write rate limit exceeded" },
        },
      },
    },
    "/api/annotations": {
      get: {
        summary: "List saved reviewer notes (optionally filtered by pair_id)",
        responses: { "200": { description: "Reviewer note records" } },
      },
      post: {
        summary: "Create a Zod-validated reviewer note saved to PostgreSQL",
        responses: {
          "201": { description: "Created note" },
          "400": { description: "Zod validation error" },
          "429": { description: "Rate limit exceeded" },
        },
      },
    },
    "/api/annotations/{id}": {
      delete: {
        summary: "Delete a guest-created review note by UUID (seeded reference notes are RLS-protected)",
        responses: {
          "200": { description: "Deleted" },
          "400": { description: "Invalid UUID" },
          "404": { description: "Not found or protected seeded record" },
        },
      },
    },
  },
};

export async function GET() {
  return buildApiResponse(OPENAPI_SPEC, {
    cacheControl: "public, s-maxage=300, stale-while-revalidate=600",
  });
}
