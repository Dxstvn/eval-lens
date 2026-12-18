"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Globe,
  Lock,
  Play,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useTrace } from "@/lib/traced-fetch";
import { copyTextSafely } from "@/lib/utils";

interface HealthPayload {
  status: string;
  database: {
    engine: string;
    rlsEnabled: boolean;
    latencyMs: number;
    counts: {
      evalPairs: number;
      representationRuns: number;
      auditAnnotations: number;
      stressTestRuns: number;
    };
  };
  transport: {
    protocol: string;
    securityHeaders: string[];
    region: string;
  };
  timestamp: string;
}

export const SYSTEM_PRESETS: Array<{
  id: string;
  label: string;
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  expectedBadge: string;
}> = [
  {
    id: "health",
    label: "Live DB + TLS Health Check",
    method: "GET",
    path: "/api/health",
    expectedBadge: "200 OK",
  },
  {
    id: "clinical",
    label: "Query Medicine Slice (SQL Index)",
    method: "GET",
    path: "/api/pairs?domain=medicine&sort=cosine_desc",
    expectedBadge: "200 OK",
  },
  {
    id: "simulate",
    label: "Run Identical-Pair Probe Simulation",
    method: "POST",
    path: "/api/probes/simulate",
    body: {
      mode: "linear_shortcut",
      threshold: 0.5,
      includeIdenticalTest: true,
      persist: false,
    },
    expectedBadge: "200 OK",
  },
  {
    id: "zod-fail",
    label: "Test Zod Rejection (Invalid Payload)",
    method: "POST",
    path: "/api/annotations",
    body: {
      pair_id: "INVALID_ID",
      tag: "clinical_critical",
      note: "x",
    },
    expectedBadge: "400 Zod Error",
  },
  {
    id: "experiments",
    label: "Cached Experiments (ETag / CDN)",
    method: "GET",
    path: "/api/experiments",
    expectedBadge: "200 Cached",
  },
  {
    id: "openapi",
    label: "Fetch OpenAPI 3.1 Contract",
    method: "GET",
    path: "/api/openapi.json",
    expectedBadge: "200 Spec",
  },
];

interface SchemaTableSpec {
  id: string;
  name: string;
  rowsLabel: string;
  rls: string;
  index: string;
  fk?: string;
  columns: string[];
  purpose: string;
}

const SCHEMA_TABLES: SchemaTableSpec[] = [
  {
    id: "eval_experiments",
    name: "eval_experiments",
    rowsLabel: "4 rows",
    rls: "SELECT (anon)",
    index: "PK(id), UNIQUE(slug)",
    columns: [
      "id text PK",
      "slug text UNIQUE",
      "title text",
      "status text",
      "flop_budget_pf numeric",
      "metadata jsonb",
    ],
    purpose: "Master registry of benchmark studies, FLOP parity metadata & kill-gate verdicts.",
  },
  {
    id: "eval_pairs",
    name: "eval_pairs",
    rowsLabel: "75 rows",
    rls: "SELECT (anon)",
    index: "BTREE (category, domain)",
    fk: "experiment_id → eval_experiments.id",
    columns: [
      "id text PK",
      "experiment_id text FK",
      "category text",
      "domain text",
      "is_contradiction bool",
      "cosine_similarity float8",
      "linear_shortcut_score float8",
      "ortho_k32_score float8",
    ],
    purpose: "75 exact real SONAR pairs (50 minimal contradictions + 25 paraphrases, 5 clinical).",
  },
  {
    id: "audit_annotations",
    name: "audit_annotations",
    rowsLabel: "3+ rows (live CRUD)",
    rls: "INSERT + scoped DELETE (is_seeded = false)",
    index: "BTREE (pair_id, created_at DESC)",
    fk: "pair_id → eval_pairs.id",
    columns: [
      "id uuid PK",
      "pair_id text FK",
      "tag text CHECK",
      "reviewer_name text",
      "note text",
      "is_seeded bool",
    ],
    purpose: "Live reviewer rubric tags & notes persisted via Zod-validated POST/DELETE APIs.",
  },
  {
    id: "representation_runs",
    name: "representation_runs",
    rowsLabel: "6 rows",
    rls: "SELECT (anon)",
    index: "BTREE (stage_order ASC)",
    columns: [
      "id text PK",
      "model_family text",
      "compute_pf numeric",
      "erank_pct numeric",
      "cknna_10 float8",
      "fewshot_curve jsonb",
    ],
    purpose: "DINOv2 × MS-COCO alignment runs, eRank autopsy progression, and few-shot JSONB.",
  },
  {
    id: "agentic_benchmarks",
    name: "agentic_benchmarks",
    rowsLabel: "6 rows",
    rls: "SELECT (anon)",
    index: "BTREE (suite, display_order)",
    columns: [
      "id text PK",
      "suite text",
      "arm_label text",
      "primary_metric_value float8",
      "secondary_metric_value float8",
      "details jsonb",
    ],
    purpose: "124-episode asymmetric-risk routing & 36-document zero-overlap retrieval arms.",
  },
  {
    id: "stress_test_runs",
    name: "stress_test_runs",
    rowsLabel: "live ledger",
    rls: "Bounded INSERT + SELECT",
    index: "BTREE (created_at DESC)",
    columns: [
      "id uuid PK",
      "probe_mode text",
      "threshold float8",
      "tp / fp / tn / fn int",
      "computed_auc float8",
      "identical_pair_flagged bool",
    ],
    purpose: "Persisted probe threshold/confusion-matrix simulations triggered from Chapter 01.",
  },
];

function buildCurlForPreset(preset: (typeof SYSTEM_PRESETS)[number]) {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://eval-lens-two.vercel.app";
  const url = `${origin}${preset.path}`;
  if (preset.method === "GET") {
    return `curl -i "${url}"`;
  }
  return `curl -i -X ${preset.method} "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(preset.body ?? {})}'`;
}

export function ChapterSystemsStack({
  initialDbLatencyMs,
  externalPresetSignal,
}: {
  initialDbLatencyMs: number;
  externalPresetSignal?: { presetId: string; nonce: number } | null;
}) {
  const { tracedFetch, setDrawerOpen, lastPulseAt } = useTrace();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [activePresetId, setActivePresetId] = useState<string>("health");
  const [selectedTableId, setSelectedTableId] = useState<string>("eval_pairs");
  const [running, setRunning] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "ok" | "fail">("idle");
  const [lastResult, setLastResult] = useState<{
    status: number;
    durationMs: number;
    serverTiming: string | null;
    requestId: string | null;
    cacheControl: string | null;
    data: unknown;
  } | null>(null);
  const presetSeqRef = useRef(0);
  const presetAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      presetAbortRef.current?.abort();
    };
  }, []);

  const runPreset = useCallback(
    async (preset: (typeof SYSTEM_PRESETS)[number]) => {
      presetAbortRef.current?.abort();
      const controller = new AbortController();
      presetAbortRef.current = controller;
      const seq = ++presetSeqRef.current;

      setActivePresetId(preset.id);
      setRunning(true);
      try {
        const res = await tracedFetch(preset.path, {
          method: preset.method,
          body: preset.body,
          signal: controller.signal,
        });
        if (seq !== presetSeqRef.current) return;
        setLastResult({
          status: res.status,
          durationMs: res.trace.durationMs,
          serverTiming: res.trace.serverTiming,
          requestId: res.trace.requestId,
          cacheControl: res.trace.cacheControl,
          data: res.data,
        });
        if (preset.id === "health" && res.ok) {
          setHealth(res.data as HealthPayload);
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (seq === presetSeqRef.current) {
          setLastResult({
            status: 0,
            durationMs: 0,
            serverTiming: null,
            requestId: null,
            cacheControl: null,
            data: { error: "Network request failed. Check connectivity and retry." },
          });
        }
      } finally {
        if (seq === presetSeqRef.current) {
          setRunning(false);
        }
      }
    },
    [tracedFetch]
  );

  useEffect(() => {
    runPreset(SYSTEM_PRESETS[0]);
  }, [runPreset]);

  useEffect(() => {
    if (!externalPresetSignal) return;
    const preset = SYSTEM_PRESETS.find(
      (p) => p.id === externalPresetSignal.presetId
    );
    if (preset) runPreset(preset);
  }, [externalPresetSignal, runPreset]);

  const activePreset =
    SYSTEM_PRESETS.find((p) => p.id === activePresetId) ?? SYSTEM_PRESETS[0];
  const selectedTable =
    SCHEMA_TABLES.find((t) => t.id === selectedTableId) ?? SCHEMA_TABLES[1];

  const liveLatency = health?.database.latencyMs ?? initialDbLatencyMs;

  const handleCopyCurl = async () => {
    const ok = await copyTextSafely(buildCurlForPreset(activePreset));
    setCopyStatus(ok ? "ok" : "fail");
    setTimeout(() => setCopyStatus("idle"), 1800);
  };

  const pipelineNodes = [
    {
      id: "client",
      step: "01",
      title: "Next.js 15 RSC + React 19",
      sub: "Promise.all SSR · Zero waterfalls",
      icon: Globe,
      tone: "var(--telemetry)",
    },
    {
      id: "edge",
      step: "02",
      title: "HTTPS / TLS 1.3 Edge",
      sub: "HSTS Preload · DENY · ETag",
      icon: Lock,
      tone: "var(--verified)",
    },
    {
      id: "api",
      step: "03",
      title: "Zod REST Route Handlers",
      sub: "OpenAPI 3.1 · 30 req/min limit",
      icon: Server,
      tone: "var(--amber)",
    },
    {
      id: "db",
      step: "04",
      title: "Supabase PostgreSQL 17",
      sub: `6 RLS Tables · ${liveLatency.toFixed(0)}ms live`,
      icon: Database,
      tone: "var(--signal)",
    },
  ];

  return (
    <section
      id="chapter-04"
      className="scroll-mt-24 border-t border-[var(--line)] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        {/* Chapter Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end"
        >
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
              <span className="text-[var(--telemetry)]">
                04 / LIVE FULL-STACK SYSTEMS
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>SUPABASE POSTGRESQL 17</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>0 SECURITY ADVISOR LINTS</span>
            </div>
            <h2 className="mt-4 text-4xl font-bold tracking-[-0.035em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.04]">
              Built to hold under{" "}
              <span className="font-editorial font-normal italic text-[var(--telemetry)]">
                inspection.
              </span>
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)] lg:col-span-4 lg:pb-1">
            Nothing here is mocked JSON. Every filter, simulation, and rubric tag
            executes against live RLS-hardened PostgreSQL 17 tables through
            Zod-validated HTTPS endpoints with inspectable{" "}
            <code className="font-mono text-xs">Server-Timing</code> telemetry.
          </p>
        </motion.div>

        {/* Optical End-to-End Request Pipeline */}
        <div className="mt-12 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-2)]">
              <ShieldCheck className="h-4 w-4 text-[var(--verified)]" />
              <span>End-to-End Request Lifecycle</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--verified)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--verified)]" />
                TLS 1.3 + Row-Level Security
              </span>
              <span className="hidden text-[var(--ink-3)] sm:inline">·</span>
              <span className="hidden text-[var(--ink-3)] sm:inline">
                {health?.transport.region ?? "vercel-edge"}
              </span>
            </div>
          </div>

          <div className="relative mt-6 grid grid-cols-1 gap-4 md:grid-cols-4">
            {/* Optical pulse beam on desktop */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-1/2 hidden h-4 w-[calc(100%-5rem)] -translate-y-1/2 md:block"
              preserveAspectRatio="none"
              viewBox="0 0 800 16"
            >
              <line
                x1={0}
                y1={8}
                x2={800}
                y2={8}
                stroke="var(--line-strong)"
                strokeWidth={1.5}
                strokeDasharray="4 6"
              />
              <motion.circle
                key={`fwd-${lastPulseAt}`}
                cy={8}
                r={3.5}
                fill="var(--telemetry)"
                initial={{ cx: 0, opacity: 0 }}
                animate={{ cx: [0, 800], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
              />
              <motion.circle
                key={`rev-${lastPulseAt}`}
                cy={8}
                r={3.5}
                fill="var(--verified)"
                initial={{ cx: 800, opacity: 0 }}
                animate={{ cx: [800, 0], opacity: [0, 1, 1, 0] }}
                transition={{
                  duration: 2.2,
                  delay: 1.1,
                  repeat: Infinity,
                  ease: "linear",
                }}
              />
            </svg>

            {pipelineNodes.map((n) => {
              const Icon = n.icon;
              return (
                <div
                  key={n.id}
                  className="relative z-10 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 transition hover:border-[var(--line-strong)]"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-[var(--ink-3)]">HOP {n.step}</span>
                    <Icon className="h-4 w-4" style={{ color: n.tone }} />
                  </div>
                  <div className="mt-2.5 text-xs font-semibold text-[var(--ink)]">
                    {n.title}
                  </div>
                  <div className="mt-1 font-mono text-[10.5px] text-[var(--ink-3)]">
                    {n.sub}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Interactive Console + Postgres 17 Schema ERD */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* LEFT 7 COLS: Live HTTPS REST Command Console */}
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-5 sm:px-6">
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--telemetry)]">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>LIVE HTTPS REST COMMAND CONSOLE</span>
                </div>
                <h3 className="mt-1 text-base font-semibold text-[var(--ink)]">
                  Execute Production Route Handlers
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/api/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-2)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                >
                  OpenAPI 3.1
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="rounded-lg bg-[var(--ink)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--bg)] transition hover:opacity-90"
                >
                  Trace Waterfall
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {/* Endpoint preset selectors */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SYSTEM_PRESETS.map((p) => {
                  const selected = activePresetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => runPreset(p)}
                      disabled={running}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        selected
                          ? "border-[var(--line-strong)] bg-[var(--well)]"
                          : "border-[var(--line)] bg-[var(--bg)]/60 hover:border-[var(--line-strong)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-mono text-[10px] font-bold"
                            style={{
                              color:
                                p.method === "GET"
                                  ? "var(--telemetry)"
                                  : "var(--amber)",
                            }}
                          >
                            {p.method}
                          </span>
                          <span className="truncate text-xs font-semibold text-[var(--ink)]">
                            {p.label}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-[var(--ink-3)]">
                          {p.path}
                        </div>
                      </div>
                      <Play className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                    </button>
                  );
                })}
              </div>

              {/* Response Terminal */}
              <div
                className="mt-5 overflow-hidden rounded-xl border border-[var(--line-strong)]"
                style={{
                  backgroundColor: "var(--terminal-bg)",
                  color: "var(--terminal-ink)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 font-mono text-[11px]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="rounded px-2 py-0.5 font-bold"
                      style={
                        !lastResult
                          ? { backgroundColor: "rgba(255,255,255,0.1)", color: "#a1a1aa" }
                          : lastResult.status >= 200 && lastResult.status < 300
                          ? { backgroundColor: "rgba(36,207,157,0.18)", color: "#24cf9d" }
                          : lastResult.status === 0 || lastResult.status >= 500
                          ? { backgroundColor: "rgba(255,92,56,0.2)", color: "#ff5c38" }
                          : { backgroundColor: "rgba(242,170,48,0.2)", color: "#f2aa30" }
                      }
                    >
                      {running
                        ? "EXECUTING…"
                        : lastResult
                        ? lastResult.status === 0
                          ? "NETWORK ERR"
                          : `HTTP ${lastResult.status}`
                        : "IDLE"}
                    </span>
                    {lastResult && (
                      <span className="tabular-nums text-white/60">
                        {lastResult.durationMs}ms
                      </span>
                    )}
                    {lastResult?.serverTiming && (
                      <span className="text-[#24cf9d]">
                        {lastResult.serverTiming}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCurl}
                    className="inline-flex items-center gap-1.5 rounded border border-white/15 px-2 py-0.5 text-[10px] text-white/80 transition hover:bg-white/10"
                  >
                    {copyStatus === "ok" ? (
                      <>
                        <Check className="h-3 w-3 text-[#24cf9d]" />
                        Copied cURL
                      </>
                    ) : copyStatus === "fail" ? (
                      <>
                        <AlertTriangle className="h-3 w-3 text-[#ff5c38]" />
                        Copy failed
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy cURL
                      </>
                    )}
                  </button>
                </div>

                <pre className="slim-scroll max-h-80 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-[#d7f5ea]">
                  {lastResult
                    ? JSON.stringify(lastResult.data, null, 2)
                    : "Select an endpoint above to execute a live HTTPS call."}
                </pre>
              </div>
            </div>
          </div>

          {/* RIGHT 5 COLS: Interactive PostgreSQL 17 Schema ERD */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--amber)]">
                    RELATIONAL SCHEMA ERD · 6 TABLES
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-[var(--ink)]">
                    PostgreSQL 17 &amp; RLS Posture
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--verified-line)] bg-[var(--verified-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--verified)]">
                  <CheckCircle2 className="h-3 w-3" />0 Lints
                </span>
              </div>

              {/* Relational FK Lineage Micro-Diagram */}
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--well)]/45 px-3 py-2 font-mono text-[10px] text-[var(--ink-2)]">
                <span className="font-semibold text-[var(--ink)]">eval_experiments</span>
                <span className="text-[var(--telemetry)]">1:N →</span>
                <span className="font-semibold text-[var(--ink)]">eval_pairs</span>
                <span className="text-[var(--telemetry)]">1:N →</span>
                <span className="font-semibold text-[var(--ink)]">audit_annotations</span>
              </div>

              {/* Interactive 6-Table Relational Map */}
              <div className="mt-4 grid grid-cols-2 gap-2">
                {SCHEMA_TABLES.map((t) => {
                  const active = t.id === selectedTableId;
                  const dynamicCount =
                    t.id === "eval_pairs" && health
                      ? `${health.database.counts.evalPairs} rows`
                      : t.id === "representation_runs" && health
                      ? `${health.database.counts.representationRuns} rows`
                      : t.id === "audit_annotations" && health
                      ? `${health.database.counts.auditAnnotations} rows`
                      : t.id === "stress_test_runs" && health
                      ? `${health.database.counts.stressTestRuns} rows`
                      : t.rowsLabel;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTableId(t.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-[var(--line-strong)] bg-[var(--well)]"
                          : "border-[var(--line)] bg-[var(--bg)]/50 hover:border-[var(--line-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                        <span className="truncate font-bold text-[var(--ink)]">
                          {t.name}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[var(--ink-3)]">
                        <span>{dynamicCount}</span>
                        {t.fk && (
                          <span className="text-[var(--telemetry)]">FK</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Table Schema Inspector */}
              <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--well)]/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="font-bold text-[var(--ink)]">
                    public.{selectedTable.name}
                  </span>
                  <span className="text-[10px] text-[var(--verified)]">
                    RLS: {selectedTable.rls}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
                  {selectedTable.purpose}
                </p>
                {selectedTable.fk && (
                  <div className="mt-2 font-mono text-[10.5px] text-[var(--telemetry)]">
                    Relation: {selectedTable.fk}
                  </div>
                )}
                <div className="mt-2 font-mono text-[10.5px] text-[var(--ink-3)]">
                  Index: {selectedTable.index}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {selectedTable.columns.map((col) => (
                    <span
                      key={col}
                      className="rounded border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-2)]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Security Headers Footnote */}
            <div className="mt-5 border-t border-[var(--line)] pt-4 font-mono text-[10.5px] leading-relaxed text-[var(--ink-3)]">
              <span className="font-semibold text-[var(--ink)]">
                Edge Hardening:
              </span>{" "}
              HSTS preload (63M s) · X-Frame-Options DENY · nosniff ·
              parameterized Supabase SQL · Zod schema guards · sliding-window
              write rate limiting (429).
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
