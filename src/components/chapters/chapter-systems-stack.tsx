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
import {
  getGsap,
  prefersReducedMotion,
  usePrefersReducedMotion,
} from "@/lib/gsap-setup";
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
    label: "Filter Medical Sentence Pairs (SQL Index)",
    method: "GET",
    path: "/api/pairs?domain=medicine&sort=cosine_desc",
    expectedBadge: "200 OK",
  },
  {
    id: "simulate",
    label: "Run Identical-Sentence Sanity Check",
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
  short: string;
  rowsLabel: string;
  rls: string;
  index: string;
  fk?: string;
  columns: string[];
  purpose: string;
  x: number;
  y: number;
  tone: string;
}

const SCHEMA_TABLES: SchemaTableSpec[] = [
  {
    id: "eval_experiments",
    name: "eval_experiments",
    short: "eval_experiments",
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
    purpose:
      "Registry of the 4 research studies, equal-compute budgets, and summary verdicts.",
    x: 24,
    y: 34,
    tone: "var(--telemetry)",
  },
  {
    id: "eval_pairs",
    name: "eval_pairs",
    short: "eval_pairs",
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
    purpose:
      "75 real sentence pairs (50 one-word contradictions + 25 same-meaning rewrites, 5 medical).",
    x: 234,
    y: 22,
    tone: "var(--signal)",
  },
  {
    id: "audit_annotations",
    name: "audit_annotations",
    short: "audit_annotations",
    rowsLabel: "3+ rows",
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
    purpose:
      "Live reviewer tags & notes saved via Zod-validated POST/DELETE APIs.",
    x: 234,
    y: 112,
    tone: "var(--verified)",
  },
  {
    id: "representation_runs",
    name: "representation_runs",
    short: "representation_runs",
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
    purpose:
      "6 vision-alignment model runs, output-spread collapse tracking, and small-sample search curves.",
    x: 24,
    y: 132,
    tone: "var(--verified)",
  },
  {
    id: "agentic_benchmarks",
    name: "agentic_benchmarks",
    short: "agentic_benchmarks",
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
    purpose:
      "124-scenario agent routing results & 36-document chunking/search comparisons.",
    x: 24,
    y: 214,
    tone: "var(--amber)",
  },
  {
    id: "stress_test_runs",
    name: "stress_test_runs",
    short: "stress_test_runs",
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
    purpose:
      "Saved classifier cutoff simulations triggered from Section 01.",
    x: 234,
    y: 204,
    tone: "var(--telemetry)",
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
  const prefersReduced = usePrefersReducedMotion();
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

  const sectionRef = useRef<HTMLElement>(null);
  const pulsePacketRef = useRef<SVGCircleElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presetSeqRef = useRef(0);
  const presetAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      presetAbortRef.current?.abort();
    };
  }, []);

  // GSAP ScrollTrigger choreography for Chapter 04
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || prefersReducedMotion()) return;
    const { gsap } = getGsap();

    const ctx = gsap.context(() => {
      gsap.to(".ch4-watermark", {
        yPercent: -18,
        ease: "none",
        scrollTrigger: {
          trigger: el,
          start: "top bottom",
          end: "bottom top",
          scrub: true,
        },
      });

      gsap.fromTo(
        ".ch4-reveal",
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.68,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".ch4-header",
            start: "top 86%",
            once: true,
          },
        }
      );
    }, el);

    return () => ctx.revert();
  }, []);

  // Fire a crisp kinetic GSAP light-packet burst across the optical conduit on every real API call
  useEffect(() => {
    if (!lastPulseAt || !pulsePacketRef.current || prefersReducedMotion()) return;
    const { gsap } = getGsap();
    gsap.fromTo(
      pulsePacketRef.current,
      { attr: { cx: 0 }, opacity: 1 },
      { attr: { cx: 800 }, opacity: 0, duration: 0.95, ease: "power2.out" }
    );
  }, [lastPulseAt]);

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
            data: {
              error: "Network request failed. Check connectivity and retry.",
            },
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
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyStatus("idle"), 1800);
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

  const fmtRows = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
  const getDynamicCount = (t: SchemaTableSpec) => {
    if (t.id === "eval_pairs" && health)
      return fmtRows(health.database.counts.evalPairs);
    if (t.id === "representation_runs" && health)
      return fmtRows(health.database.counts.representationRuns);
    if (t.id === "audit_annotations" && health)
      return fmtRows(health.database.counts.auditAnnotations);
    if (t.id === "stress_test_runs" && health)
      return fmtRows(health.database.counts.stressTestRuns);
    return t.rowsLabel;
  };

  return (
    <section
      ref={sectionRef}
      id="chapter-04"
      className="relative scroll-mt-20 overflow-hidden border-t border-[var(--line)]"
    >
      {/* Monumental Header + Open-Air Optical Telemetry Conduit */}
      <div className="relative mx-auto max-w-[1380px] px-5 pb-14 pt-20 sm:px-8 sm:pb-16 sm:pt-28">
        <div
          aria-hidden="true"
          className="ch4-watermark chapter-watermark pointer-events-none absolute -right-4 top-8 text-[9rem] opacity-35 sm:right-6 sm:text-[13rem] lg:text-[17rem]"
        >
          04
        </div>

        <div className="ch4-header relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="ch4-reveal lg:col-span-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
              <span className="font-semibold text-[var(--telemetry)]">
                04 / LIVE FULL-STACK SYSTEMS
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>SUPABASE POSTGRESQL 17</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>0 SECURITY ADVISOR LINTS</span>
            </div>
            <h2 className="mt-4 font-editorial text-[2.95rem] font-normal leading-[0.98] tracking-[-0.028em] text-[var(--ink)] sm:text-[4.25rem] lg:text-[5.15rem]">
              Built to hold under{" "}
              <em className="italic text-[var(--telemetry)]">inspection.</em>
            </h2>
          </div>
          <p className="ch4-reveal text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px] lg:col-span-4 lg:pb-2">
            Nothing here is mocked JSON. Every filter, test run, and reviewer
            note queries live RLS-protected PostgreSQL 17 tables through
            Zod-validated HTTPS endpoints with inspectable{" "}
            <code className="font-mono text-xs">Server-Timing</code> headers.
          </p>
        </div>

        {/* Research Context Strip */}
        <div className="ch4-reveal relative z-10 mt-8 border-l-2 border-[var(--telemetry)] pl-5">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">
            Why I Built This as a Live App
          </div>
          <p className="mt-1.5 max-w-4xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px]">
            Most evaluation write-ups stop at frozen screenshots where readers
            can&apos;t inspect the raw records or try breaking the thresholds
            themselves. I wired every dataset from{" "}
            <strong className="font-medium text-[var(--ink)]">
              Sections 01–03
            </strong>{" "}
            into live{" "}
            <strong className="font-medium text-[var(--ink)]">
              Supabase PostgreSQL 17
            </strong>{" "}
            tables so you can fire any production route below, trigger a real
            400 validation error, or click any table in the schema graph.
          </p>
        </div>

        {/* STAGE 4A: Open-Air Optical Request Conduit (Zero boxed cards) */}
        <div className="relative z-10 mt-14 border-t border-[var(--line)] pt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[var(--ink-2)]">
              <ShieldCheck className="h-4 w-4 text-[var(--verified)]" />
              <span>Live End-to-End Request Conduit</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[var(--verified)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--verified)]" />
                TLS 1.3 + Row-Level Security
              </span>
              <span className="hidden text-[var(--ink-3)] sm:inline">/</span>
              <span className="hidden text-[var(--ink-3)] sm:inline">
                {health?.transport.region ?? "vercel-edge"}
              </span>
            </div>
          </div>

          {/* Horizontal Optical Pulse Rail */}
          <div className="relative mt-6">
            <svg
              aria-hidden="true"
              className="pointer-events-none mb-2 hidden h-5 w-full md:block"
              preserveAspectRatio="none"
              viewBox="0 0 800 20"
            >
              <line
                x1={0}
                y1={10}
                x2={800}
                y2={10}
                stroke="var(--line-strong)"
                strokeWidth={1.25}
                strokeDasharray="4 6"
              />
              {prefersReduced ? (
                <>
                  <circle cx={200} cy={10} r={3} fill="var(--telemetry)" opacity={0.75} />
                  <circle cx={600} cy={10} r={3} fill="var(--verified)" opacity={0.75} />
                </>
              ) : (
                <>
                  <motion.circle
                    cy={10}
                    r={3}
                    fill="var(--telemetry)"
                    initial={{ cx: 0, opacity: 0 }}
                    animate={{ cx: [0, 800], opacity: [0, 0.9, 0.9, 0] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: "linear" }}
                  />
                  <motion.circle
                    cy={10}
                    r={3}
                    fill="var(--verified)"
                    initial={{ cx: 800, opacity: 0 }}
                    animate={{ cx: [800, 0], opacity: [0, 0.9, 0.9, 0] }}
                    transition={{
                      duration: 2.8,
                      delay: 1.4,
                      repeat: Infinity,
                      ease: "linear",
                    }}
                  />
                </>
              )}
              {/* Live GSAP burst packet triggered on every real API response */}
              <circle
                ref={pulsePacketRef}
                cx={0}
                cy={10}
                r={5}
                fill="var(--signal)"
                opacity={0}
              />
            </svg>

            <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-4">
              {pipelineNodes.map((n) => {
                const Icon = n.icon;
                return (
                  <div
                    key={n.id}
                    className="border-t border-[var(--line)] pt-4 md:border-t-0 md:pt-0"
                  >
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="text-[var(--ink-3)]">HOP {n.step}</span>
                      <Icon className="h-4 w-4" style={{ color: n.tone }} />
                    </div>
                    <div className="mt-2 font-architect text-sm font-bold text-[var(--ink)]">
                      {n.title}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[var(--ink-3)]">
                      {n.sub}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* STAGE 4B: FULL-BLEED OPEN-AIR HTTPS COMMAND CONSOLE & SPATIAL SVG SCHEMA GRAPH */}
      <div
        className="border-t border-[var(--line)] py-14 sm:py-20"
        style={{ backgroundColor: "var(--bg-band)" }}
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            {/* LEFT 7 COLS: Live HTTPS REST Command Console */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
                <div>
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--telemetry)]">
                    <Terminal className="h-3.5 w-3.5" />
                    <span>LIVE HTTPS REST COMMAND CONSOLE</span>
                  </div>
                  <h3 className="mt-1.5 font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-2xl">
                    Execute Production Route Handlers
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/api/openapi.json"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] px-3.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-2)] transition hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  >
                    OpenAPI 3.1
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="rounded-full bg-[var(--ink)] px-4 py-1.5 font-mono text-[11px] font-semibold text-[var(--bg)] transition hover:opacity-90"
                  >
                    Trace Waterfall
                  </button>
                </div>
              </div>

              {/* Clean Hairline Endpoint Preset Stream */}
              <div className="grid grid-cols-1 gap-x-6 gap-y-2 border-y border-[var(--line)] py-4 sm:grid-cols-2">
                {SYSTEM_PRESETS.map((p) => {
                  const selected = activePresetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => runPreset(p)}
                      disabled={running}
                      className={`group flex items-center justify-between gap-3 border-l-2 px-3 py-2.5 text-left transition ${
                        selected
                          ? "border-[var(--telemetry)] bg-[var(--well)]/70"
                          : "border-transparent hover:border-[var(--line-strong)] hover:bg-[var(--well)]/35"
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
                      <Play className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)] transition group-hover:text-[var(--ink)]" />
                    </button>
                  );
                })}
              </div>

              {/* Obsidian Live Response Terminal */}
              <div
                className="mt-6 overflow-hidden rounded-xl border border-[var(--line-strong)] shadow-2xl"
                style={{
                  backgroundColor: "var(--terminal-bg)",
                  color: "var(--terminal-ink)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 font-mono text-[11px]">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className="rounded-full px-2.5 py-0.5 font-bold"
                      style={
                        !lastResult
                          ? {
                              backgroundColor: "rgba(255,255,255,0.1)",
                              color: "#a1a1aa",
                            }
                          : lastResult.status >= 200 && lastResult.status < 300
                          ? {
                              backgroundColor: "rgba(41,214,163,0.18)",
                              color: "#29d6a3",
                            }
                          : lastResult.status === 0 || lastResult.status >= 500
                          ? {
                              backgroundColor: "rgba(255,94,58,0.22)",
                              color: "#ff5e3a",
                            }
                          : {
                              backgroundColor: "rgba(245,177,56,0.22)",
                              color: "#f5b138",
                            }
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
                      <span className="tabular-nums text-white/65">
                        {lastResult.durationMs}ms
                      </span>
                    )}
                    {lastResult?.serverTiming && (
                      <span className="text-[#29d6a3]">
                        {lastResult.serverTiming}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCurl}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-0.5 text-[10px] text-white/85 transition hover:bg-white/10"
                  >
                    {copyStatus === "ok" ? (
                      <>
                        <Check className="h-3 w-3 text-[#29d6a3]" />
                        Copied cURL
                      </>
                    ) : copyStatus === "fail" ? (
                      <>
                        <AlertTriangle className="h-3 w-3 text-[#ff5e3a]" />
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

            {/* RIGHT 5 COLS: SPATIAL INTERACTIVE SVG RELATIONAL ERD GRAPH */}
            <div className="flex flex-col justify-between lg:col-span-5 lg:border-l lg:border-[var(--line)] lg:pl-10">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--amber)]">
                      SPATIAL RELATIONAL GRAPH · 6 TABLES
                    </div>
                    <h3 className="mt-1.5 font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                      PostgreSQL 17 &amp; RLS Posture
                    </h3>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--verified-line)] bg-[var(--verified-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--verified)]">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />0 Lints
                  </span>
                </div>

                {/* Spatial SVG Node-Link ERD Diagram (Replaces 2x3 uniform grid!) */}
                <div className="optical-grid mt-5 overflow-hidden rounded-xl border-y border-[var(--line)] bg-[var(--bg)]/80 p-2">
                  <svg
                    viewBox="0 0 436 276"
                    className="h-auto w-full select-none"
                    role="img"
                    aria-label="Interactive PostgreSQL 17 relational schema graph with 6 tables and foreign key links"
                  >
                    {/* Curved Foreign-Key Vectors */}
                    {/* eval_experiments -> eval_pairs */}
                    <path
                      d="M 192 60 C 214 60, 212 48, 234 48"
                      fill="none"
                      stroke={
                        selectedTableId === "eval_experiments" ||
                        selectedTableId === "eval_pairs"
                          ? "var(--telemetry)"
                          : "var(--line-strong)"
                      }
                      strokeWidth={
                        selectedTableId === "eval_experiments" ||
                        selectedTableId === "eval_pairs"
                          ? 2
                          : 1.25
                      }
                    />
                    <text
                      x={213}
                      y={42}
                      textAnchor="middle"
                      fill="var(--telemetry)"
                      className="font-mono text-[8.5px] font-bold"
                    >
                      1:N
                    </text>

                    {/* eval_pairs -> audit_annotations */}
                    <path
                      d="M 318 76 C 318 94, 318 94, 318 112"
                      fill="none"
                      stroke={
                        selectedTableId === "eval_pairs" ||
                        selectedTableId === "audit_annotations"
                          ? "var(--verified)"
                          : "var(--line-strong)"
                      }
                      strokeWidth={
                        selectedTableId === "eval_pairs" ||
                        selectedTableId === "audit_annotations"
                          ? 2
                          : 1.25
                      }
                    />
                    <text
                      x={334}
                      y={97}
                      fill="var(--verified)"
                      className="font-mono text-[8.5px] font-bold"
                    >
                      1:N FK
                    </text>

                    {/* Conceptual experiment lineage lines to auxiliary benchmark tables */}
                    <path
                      d="M 108 88 L 108 132"
                      fill="none"
                      stroke="var(--line-strong)"
                      strokeWidth={1.1}
                      strokeDasharray="3 4"
                    />
                    <path
                      d="M 108 186 L 108 214"
                      fill="none"
                      stroke="var(--line-strong)"
                      strokeWidth={1.1}
                      strokeDasharray="3 4"
                    />
                    <path
                      d="M 318 166 L 318 204"
                      fill="none"
                      stroke="var(--line-strong)"
                      strokeWidth={1.1}
                      strokeDasharray="3 4"
                    />

                    {/* 6 Interactive Spatial Table Nodes */}
                    {SCHEMA_TABLES.map((t) => {
                      const active = t.id === selectedTableId;
                      return (
                        <g
                          key={t.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Inspect table public.${t.name}, ${getDynamicCount(t)}`}
                          onClick={() => setSelectedTableId(t.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedTableId(t.id);
                            }
                          }}
                          className="cursor-pointer outline-none"
                        >
                          <rect
                            x={t.x}
                            y={t.y}
                            width={168}
                            height={52}
                            rx={10}
                            fill={active ? "var(--well)" : "var(--surface)"}
                            stroke={active ? t.tone : "var(--line-strong)"}
                            strokeWidth={active ? 1.8 : 1}
                          />
                          <circle cx={t.x + 14} cy={t.y + 19} r={3.5} fill={t.tone} />
                          <text
                            x={t.x + 24}
                            y={t.y + 22}
                            fill="var(--ink)"
                            className="font-mono text-[10.5px] font-bold"
                          >
                            {t.short}
                          </text>
                          <text
                            x={t.x + 24}
                            y={t.y + 39}
                            fill="var(--ink-3)"
                            className="font-mono text-[9.5px]"
                          >
                            {getDynamicCount(t)}
                          </text>
                          {t.fk && (
                            <text
                              x={t.x + 156}
                              y={t.y + 39}
                              textAnchor="end"
                              fill="var(--telemetry)"
                              className="font-mono text-[9px] font-bold"
                            >
                              FK
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Selected Table Dossier (Borderless left-hairline block) */}
                <div
                  className="mt-5 border-l-2 pl-4"
                  style={{ borderColor: selectedTable.tone }}
                >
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
                  <div className="mt-1 font-mono text-[10.5px] text-[var(--ink-3)]">
                    Index: {selectedTable.index}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {selectedTable.columns.map((col) => (
                      <span
                        key={col}
                        className="rounded-full border border-[var(--line)] bg-[var(--bg)]/80 px-2.5 py-0.5 font-mono text-[10px] text-[var(--ink-2)]"
                      >
                        {col}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-[var(--line)] pt-4 font-mono text-[10.5px] leading-relaxed text-[var(--ink-3)]">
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
      </div>
    </section>
  );
}
