import { buildApiResponse } from "@/lib/api-utils";

const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "EvalLens Diagnostics API",
    version: "1.0.0",
    description:
      "HTTPS REST API powering interactive ML evaluation diagnostics, sign-constrained probe simulations, cross-modal representation telemetry, and PostgreSQL-persisted rubric annotations.",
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
        summary: "Fetch verified evaluation experiments, DINOv2 representation runs, and agentic safety benchmarks",
        responses: { "200": { description: "Structured experiment telemetry" } },
      },
    },
    "/api/pairs": {
      get: {
        summary: "Query & filter 75 minimal contradiction vs. paraphrase pairs backed by PostgreSQL indexes",
        parameters: [
          { name: "category", in: "query", schema: { type: "string", enum: ["all", "negation", "numeric", "entity_swap", "temporal_causal", "paraphrase"] } },
          { name: "domain", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["cosine_desc", "cosine_asc", "id_asc", "ortho_asc"] } },
        ],
        responses: { "200": { description: "Filtered pairs with annotation counts" } },
      },
    },
    "/api/probes/simulate": {
      get: {
        summary: "List recent persisted probe stress-test runs",
        responses: { "200": { description: "Recent stress_test_runs rows" } },
      },
      post: {
        summary: "Run live Zod-validated probe simulation (ROC curve, AUC, confusion matrix, identical-sentence shortcut stress test) with optional Postgres persistence",
        responses: {
          "200": { description: "Simulation metrics & ROC points" },
          "201": { description: "Simulation metrics persisted to stress_test_runs" },
          "400": { description: "Zod validation error with field issues" },
          "429": { description: "Sliding-window write rate limit exceeded" },
        },
      },
    },
    "/api/annotations": {
      get: {
        summary: "List persisted reviewer rubric annotations (optionally filtered by pair_id)",
        responses: { "200": { description: "Annotation records" } },
      },
      post: {
        summary: "Create a Zod-validated reviewer annotation persisted to PostgreSQL",
        responses: {
          "201": { description: "Created annotation" },
          "400": { description: "Zod validation error" },
          "429": { description: "Rate limit exceeded" },
        },
      },
    },
    "/api/annotations/{id}": {
      delete: {
        summary: "Delete a guest-created annotation by UUID (seeded reference notes are RLS-protected)",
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
