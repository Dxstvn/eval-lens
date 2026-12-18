"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Play,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { AnimatedBeamArchitecture } from "@/components/ui/animated-beam";
import { useTrace } from "@/lib/traced-fetch";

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

const PRESET_REQUESTS: Array<{
  id: string;
  label: string;
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  badge: string;
}> = [
  {
    id: "health",
    label: "Live DB + TLS Health Check",
    method: "GET",
    path: "/api/health",
    badge: "200 OK",
  },
  {
    id: "clinical",
    label: "Query Medicine Slice (SQL Index)",
    method: "GET",
    path: "/api/pairs?domain=medicine&sort=cosine_desc",
    badge: "200 OK",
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
    badge: "200 OK",
  },
  {
    id: "zod-fail",
    label: "Test Zod Rejection (Invalid Input)",
    method: "POST",
    path: "/api/annotations",
    body: {
      pair_id: "INVALID_ID",
      tag: "clinical_critical",
      note: "x",
    },
    badge: "400 Zod Error",
  },
  {
    id: "openapi",
    label: "Inspect OpenAPI 3.1 Contract",
    method: "GET",
    path: "/api/openapi.json",
    badge: "200 OpenAPI",
  },
];

const SCHEMA_TABLES = [
  {
    name: "eval_experiments",
    rls: "SELECT only (anon)",
    purpose: "Experiment metadata, FLOP parity & kill-gate verdicts",
  },
  {
    name: "eval_pairs",
    rls: "SELECT only + (category, domain) index",
    purpose: "75 exact SONAR diagnostic pairs + OOF probe scores",
  },
  {
    name: "representation_runs",
    rls: "SELECT only",
    purpose: "DINOv2 x MS-COCO alignment & few-shot retrieval JSONB",
  },
  {
    name: "agentic_benchmarks",
    rls: "SELECT only + (suite, display_order) index",
    purpose: "124-episode routing & 36-doc hybrid retrieval arms",
  },
  {
    name: "audit_annotations",
    rls: "Scoped INSERT/DELETE (seeded rows locked)",
    purpose: "Live reviewer rubric tags & notes persisted via REST",
  },
  {
    name: "stress_test_runs",
    rls: "Bounded INSERT + created_at DESC index",
    purpose: "Saved threshold/confusion-matrix simulation runs",
  },
];

export function SystemsApiLab() {
  const { tracedFetch, setDrawerOpen } = useTrace();
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [activePreset, setActivePreset] = useState<string>("health");
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<{
    status: number;
    durationMs: number;
    serverTiming: string | null;
    requestId: string | null;
    data: unknown;
  } | null>(null);

  const runPreset = async (preset: (typeof PRESET_REQUESTS)[number]) => {
    setActivePreset(preset.id);
    setRunning(true);
    try {
      const res = await tracedFetch(preset.path, {
        method: preset.method,
        body: preset.body,
      });
      setLastResult({
        status: res.status,
        durationMs: res.trace.durationMs,
        serverTiming: res.trace.serverTiming,
        requestId: res.trace.requestId,
        data: res.data,
      });
      if (preset.id === "health" && res.ok) {
        setHealth(res.data as HealthPayload);
      }
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    runPreset(PRESET_REQUESTS[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <AnimatedBeamArchitecture
        dbLatencyMs={health?.database.latencyMs ?? null}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Interactive HTTPS REST Playground */}
        <SpotlightCard className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-indigo-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live HTTPS REST API Playground
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Execute real Next.js Route Handlers against Supabase PostgreSQL 17 with live Server-Timing &amp; Zod validation
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="/api/openapi.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                OpenAPI 3.1
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-500"
              >
                Open Trace Drawer
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PRESET_REQUESTS.map((p) => {
              const selected = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => runPreset(p)}
                  disabled={running}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                    selected
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-slate-200 bg-white/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          p.method === "GET" ? "text-sky-500" : "text-indigo-500"
                        }`}
                      >
                        {p.method}
                      </span>
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {p.label}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {p.path}
                    </div>
                  </div>
                  <Play className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                </button>
              );
            })}
          </div>

          {/* Response Viewer */}
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-[#070b14]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2 font-mono text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    !lastResult
                      ? "bg-slate-800 text-slate-400"
                      : lastResult.status < 300
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-amber-500/20 text-amber-400"
                  }`}
                >
                  {running ? "RUNNING..." : lastResult ? `HTTP ${lastResult.status}` : "IDLE"}
                </span>
                {lastResult && (
                  <span className="text-slate-400">{lastResult.durationMs}ms</span>
                )}
                {lastResult?.serverTiming && (
                  <span className="text-emerald-400">
                    {lastResult.serverTiming}
                  </span>
                )}
              </div>
              {lastResult?.requestId && (
                <span className="truncate text-[10px] text-slate-500">
                  req: {lastResult.requestId.slice(0, 18)}…
                </span>
              )}
            </div>
            <pre className="max-h-72 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
              {lastResult
                ? JSON.stringify(lastResult.data, null, 2)
                : "Click any endpoint above to execute a live HTTPS call."}
            </pre>
          </div>
        </SpotlightCard>

        {/* PostgreSQL 17 Schema + Security Posture */}
        <SpotlightCard className="flex flex-col justify-between gap-4 p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  PostgreSQL 17 Schema &amp; RLS Posture
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3 w-3" />0 Advisor Lints
              </span>
            </div>

            <div className="mt-3 space-y-2">
              {SCHEMA_TABLES.map((t) => (
                <div
                  key={t.name}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      public.{t.name}
                    </code>
                    <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                      {t.rls}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {t.purpose}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <span>HTTPS &amp; Production Hardening</span>
            </div>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
              <li>
                • <code className="font-mono">Strict-Transport-Security</code> (HSTS preload),{" "}
                <code className="font-mono">X-Frame-Options: DENY</code>,{" "}
                <code className="font-mono">nosniff</code>
              </li>
              <li>
                • Parameterized Supabase queries + Zod runtime schema validation + 30 req/min write rate limiting
              </li>
              <li>
                • Server-side <code className="font-mono">Promise.all</code> SSR hydration (zero client waterfalls) +{" "}
                <code className="font-mono">Server-Timing</code> &amp; weak <code className="font-mono">ETag</code>
              </li>
            </ul>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
