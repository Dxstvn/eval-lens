"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Cpu,
  Eye,
  FlaskConical,
  Moon,
  Scale,
  Server,
  Sparkles,
  Sun,
} from "lucide-react";
import { TraceProvider, useTrace } from "@/lib/traced-fetch";
import { NetworkTraceDrawer } from "@/components/network-trace-drawer";
import { SonarProbeLab } from "@/components/tabs/sonar-probe-lab";
import { Dinov2GroundingLab } from "@/components/tabs/dinov2-grounding-lab";
import { AgenticEvalsLab } from "@/components/tabs/agentic-evals-lab";
import { SystemsApiLab } from "@/components/tabs/systems-api-lab";
import type {
  AgenticBenchmarkRow,
  AuditAnnotation,
  EvalExperiment,
  EvalPair,
  RepresentationRun,
  StressTestRun,
} from "@/lib/types";

type TabId = "sonar" | "dinov2" | "agentic" | "systems";

const TABS: Array<{
  id: TabId;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string }>;
  pill: string;
}> = [
  {
    id: "sonar",
    label: "Embedding Shortcut Lab",
    short: "Shortcut Lab",
    icon: FlaskConical,
    pill: "75 pairs",
  },
  {
    id: "dinov2",
    label: "DINOv2 Grounding & Collapse",
    short: "DINOv2 Lab",
    icon: Eye,
    pill: "+11 pts",
  },
  {
    id: "agentic",
    label: "Agentic Safety & Retrieval",
    short: "Agentic Evals",
    icon: Scale,
    pill: "124 eps",
  },
  {
    id: "systems",
    label: "Live API, DB & HTTPS",
    short: "API & DB",
    icon: Server,
    pill: "PG 17",
  },
];

interface ShellProps {
  experiments: EvalExperiment[];
  pairs: EvalPair[];
  representationRuns: RepresentationRun[];
  agenticBenchmarks: AgenticBenchmarkRow[];
  annotations: AuditAnnotation[];
  savedRuns: StressTestRun[];
  initialDbLatencyMs: number;
}

function EvalLensInner({
  pairs,
  representationRuns,
  agenticBenchmarks,
  annotations,
  savedRuns,
  initialDbLatencyMs,
}: ShellProps) {
  const [activeTab, setActiveTab] = useState<TabId>("sonar");
  const [dark, setDark] = useState<boolean>(true);
  const { traces, setDrawerOpen } = useTrace();

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add("dark");
    else root.classList.remove("dark");
  }, [dark]);

  const latestTrace = traces[0];

  return (
    <div className="relative min-h-screen bg-dot-grid transition-colors duration-200">
      {/* Subtle ambient top radial aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_75%_60%_at_50%_-15%,rgba(99,102,241,0.18),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_60%_at_50%_-15%,rgba(99,102,241,0.24),transparent_70%)]"
      />

      {/* Sticky Glass Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-slate-800/80 dark:bg-[#07090f]/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-md shadow-indigo-600/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  EvalLens
                </span>
                <span className="hidden text-slate-300 dark:text-slate-700 sm:inline">
                  ·
                </span>
                <span className="hidden truncate text-xs font-medium text-slate-600 dark:text-slate-300 sm:inline">
                  Dustin Jasmin
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                ML Eval &amp; Representation Diagnostics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Live API & DB Trace Pill */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-slate-100/80 px-3 py-1.5 font-mono text-[11px] font-medium text-slate-700 transition hover:border-indigo-500/50 hover:bg-indigo-500/10 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              <Activity className="h-3.5 w-3.5 text-indigo-500" />
              <span className="hidden sm:inline">API Trace</span>
              <span className="rounded bg-slate-200/90 px-1.5 py-0.5 text-[10px] font-bold dark:bg-slate-800">
                {latestTrace
                  ? `${latestTrace.status} · ${latestTrace.durationMs}ms`
                  : `PG · ${initialDbLatencyMs}ms`}
              </span>
              {traces.length > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">
                  {traces.length}
                </span>
              )}
            </button>

            {/* Dark / Light Theme Toggle */}
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle dark or light theme"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 transition hover:border-indigo-500/50 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-indigo-400"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        {/* Compact Hero + Quick-Jump Bento Overview */}
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                <Cpu className="h-3.5 w-3.5" />
                Live Full-Stack Eval Workbench · Next.js 15 + Zod REST + Supabase PG 17
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                Interactive ML Evaluation &amp; Failure-Mode Diagnostics
              </h1>
              <p className="mt-1.5 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
                Inspecting shortcut illusions, representation collapse, cross-modal grounding, and asymmetric-risk decision routing — powered end-to-end by live parameterized PostgreSQL queries and inspectable HTTPS APIs.
              </p>
            </div>
          </div>

          {/* 4-Card Clickable Bento Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                tab: "sonar" as TabId,
                kicker: "Shortcut Mirage Exposed",
                metric: "0.947 → 0.316",
                sub: "SONAR role-swap collapse under fair probe",
                accent: "from-rose-500/15 to-amber-500/10 border-rose-500/25",
              },
              {
                tab: "dinov2" as TabId,
                kicker: "Zero-Image DINOv2 Lead",
                metric: "0.536 vs 0.426",
                sub: "CKNNA@10 (+11 pts vs FLOP-matched LLM)",
                accent: "from-indigo-500/15 to-sky-500/10 border-indigo-500/25",
              },
              {
                tab: "agentic" as TabId,
                kicker: "Safety Routing & Retrieval",
                metric: "100% / 36 of 36",
                sub: "Expected-utility routing + hybrid retrieval",
                accent: "from-emerald-500/15 to-teal-500/10 border-emerald-500/25",
              },
              {
                tab: "systems" as TabId,
                kicker: "Production Stack Health",
                metric: `PG 17 · ${initialDbLatencyMs}ms`,
                sub: "6 RLS tables · Zod REST · OpenAPI 3.1",
                accent: "from-violet-500/15 to-indigo-500/10 border-violet-500/25",
              },
            ].map((card) => {
              const isCurrent = activeTab === card.tab;
              return (
                <button
                  key={card.tab}
                  type="button"
                  onClick={() => setActiveTab(card.tab)}
                  className={`group rounded-2xl border bg-gradient-to-br p-3.5 text-left transition ${
                    card.accent
                  } ${
                    isCurrent
                      ? "ring-2 ring-indigo-500/60"
                      : "opacity-85 hover:opacity-100"
                  }`}
                >
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {card.kicker}
                  </div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white sm:text-lg">
                    {card.metric}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {card.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Animated 4-Tab Navigation Dock */}
        <nav
          aria-label="Diagnostic Labs"
          className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white/85 p-1.5 shadow-sm backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0d111a]/90"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:flex-none sm:px-4 ${
                  active
                    ? "text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="active-lab-tab"
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-indigo-600 shadow-md shadow-indigo-600/25"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                <span className="relative z-10 hidden md:inline">{t.label}</span>
                <span className="relative z-10 md:hidden">{t.short}</span>
                <span
                  className={`relative z-10 hidden rounded-full px-1.5 py-0.5 font-mono text-[10px] sm:inline ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {t.pill}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Lab Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {activeTab === "sonar" && (
              <SonarProbeLab
                initialPairs={pairs}
                initialAnnotations={annotations}
                initialSavedRuns={savedRuns}
              />
            )}
            {activeTab === "dinov2" && (
              <Dinov2GroundingLab runs={representationRuns} />
            )}
            {activeTab === "agentic" && (
              <AgenticEvalsLab benchmarks={agenticBenchmarks} />
            )}
            {activeTab === "systems" && <SystemsApiLab />}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="relative z-10 mt-10 border-t border-slate-200/80 py-5 text-center text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span>
            EvalLens · Built by <strong className="text-slate-800 dark:text-slate-200">Dustin Jasmin</strong>
          </span>
          <span className="font-mono text-[11px]">
            Next.js 15 · TypeScript · Tailwind · Framer Motion · Recharts · Supabase PG 17 · Vercel HTTPS
          </span>
        </div>
      </footer>

      <NetworkTraceDrawer />
    </div>
  );
}

export function EvalLensShell(props: ShellProps) {
  return (
    <TraceProvider>
      <EvalLensInner {...props} />
    </TraceProvider>
  );
}
