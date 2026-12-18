"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Filter,
  FlaskConical,
  MessageSquarePlus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import { useTrace } from "@/lib/traced-fetch";
import { simulateProbe } from "@/lib/probe-math";
import type {
  AnnotationTag,
  AuditAnnotation,
  EvalPair,
  PairCategory,
  ProbeMode,
  ProbeSimulationResult,
  StressTestRun,
} from "@/lib/types";

const MODE_META: Record<
  ProbeMode,
  {
    label: string;
    short: string;
    badge: string;
    badgeClass: string;
    defaultThreshold: number;
    summary: string;
  }
> = {
  raw_cosine: {
    label: "Raw Cosine Distance",
    short: "Raw Cosine",
    badge: "INVERTED · 0.063 AUC",
    badgeClass:
      "border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-400",
    defaultThreshold: 0.25,
    summary:
      "Zero-parameter cosine distance (1 - cos). Minimal contradictions share ~90% of words, so they sit CLOSER (0.91 cos) than true paraphrases (0.70 cos).",
  },
  linear_shortcut: {
    label: "Unconstrained Linear Probe",
    short: "Linear Mirage",
    badge: "SHORTCUT · 0.947 AUC",
    badgeClass:
      "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400",
    defaultThreshold: 0.5,
    summary:
      "Logistic regression on |e_a - e_b| looks great (0.947 AUC) ONLY by learning negative weights ('smaller distance = contradiction') — flagging identical sentences as 99.4% contradictions!",
  },
  ortho_k32: {
    label: "Sign-Constrained Distance Probe",
    short: "Fair Probe (k=32)",
    badge: "FAIR TEST · 0.612 AUC",
    badgeClass:
      "border-indigo-500/35 bg-indigo-500/12 text-indigo-600 dark:text-indigo-400",
    defaultThreshold: 0.52,
    summary:
      "Orthonormal subspace probe ||P(e_a - e_b)||_2 with strictly positive scale (larger distance MUST mean more contradictory). Blocks the negative-weight cheat and exposes 0.316 role-swap blindness.",
  },
};

const CATEGORY_LABELS: Record<PairCategory, string> = {
  negation: "Negation",
  numeric: "Numeric Swap",
  entity_swap: "Entity / Role Swap",
  temporal_causal: "Temporal / Causal",
  paraphrase: "True Paraphrase",
};

const TAG_META: Record<AnnotationTag, { label: string; color: string }> = {
  clinical_critical: {
    label: "Clinical Critical",
    color: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
  },
  shortcut_risk: {
    label: "Shortcut Risk",
    color: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  },
  false_positive_trap: {
    label: "False Positive Trap",
    color: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/30",
  },
  verified_edge_case: {
    label: "Verified Edge Case",
    color: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  },
};

function TokenDiff({ a, b }: { a: string; b: string }) {
  const wordsA = a.split(/\s+/);
  const wordsB = b.split(/\s+/);
  const setA = new Set(wordsA.map((w) => w.toLowerCase().replace(/[.,]/g, "")));
  const setB = new Set(wordsB.map((w) => w.toLowerCase().replace(/[.,]/g, "")));

  const shared = wordsA.filter((w) =>
    setB.has(w.toLowerCase().replace(/[.,]/g, ""))
  ).length;
  const overlapPct = Math.round(
    (shared / Math.max(wordsA.length, wordsB.length, 1)) * 100
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono uppercase tracking-wider text-slate-400">
          Token-Level Surface Diff
        </span>
        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {overlapPct}% word overlap
        </span>
      </div>
      <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-950/70">
        <div>
          <span className="mr-2 font-mono text-[10px] font-bold text-slate-400">A</span>
          {wordsA.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,]/g, "");
            const diff = !setB.has(clean);
            return (
              <span
                key={`a-${idx}`}
                className={
                  diff
                    ? "mr-1 inline-block rounded bg-amber-500/20 px-1 py-0.5 font-semibold text-amber-700 dark:text-amber-300"
                    : "mr-1 text-slate-700 dark:text-slate-300"
                }
              >
                {w}
              </span>
            );
          })}
        </div>
        <div className="border-t border-slate-200/70 pt-1.5 dark:border-slate-800/80">
          <span className="mr-2 font-mono text-[10px] font-bold text-slate-400">B</span>
          {wordsB.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,]/g, "");
            const diff = !setA.has(clean);
            return (
              <span
                key={`b-${idx}`}
                className={
                  diff
                    ? "mr-1 inline-block rounded bg-rose-500/20 px-1 py-0.5 font-semibold text-rose-700 dark:text-rose-300"
                    : "mr-1 text-slate-700 dark:text-slate-300"
                }
              >
                {w}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function SonarProbeLab({
  initialPairs,
  initialAnnotations,
  initialSavedRuns,
}: {
  initialPairs: EvalPair[];
  initialAnnotations: AuditAnnotation[];
  initialSavedRuns: StressTestRun[];
}) {
  const { tracedFetch } = useTrace();

  const [mode, setMode] = useState<ProbeMode>("linear_shortcut");
  const [threshold, setThreshold] = useState<number>(0.5);
  const [includeIdentical, setIncludeIdentical] = useState<boolean>(true);
  const [pairs, setPairs] = useState<EvalPair[]>(initialPairs);
  const [selectedPairId, setSelectedPairId] = useState<string>("num_03");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [clinicalOnly, setClinicalOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [serverSim, setServerSim] = useState<ProbeSimulationResult | null>(null);
  const [simSyncing, setSimSyncing] = useState(false);
  const [savingRun, setSavingRun] = useState(false);
  const [savedRuns, setSavedRuns] = useState<StressTestRun[]>(initialSavedRuns);

  const [annotations, setAnnotations] =
    useState<AuditAnnotation[]>(initialAnnotations);
  const [annTag, setAnnTag] = useState<AnnotationTag>("clinical_critical");
  const [annAuthor, setAnnAuthor] = useState<string>("");
  const [annNote, setAnnNote] = useState<string>("");
  const [annStatus, setAnnStatus] = useState<string | null>(null);
  const [annSubmitting, setAnnSubmitting] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Instant client-side preview so threshold scrubbing feels 60fps
  const instantSim = useMemo(
    () => simulateProbe(initialPairs, mode, threshold, includeIdentical),
    [initialPairs, mode, threshold, includeIdentical]
  );

  const activeSim = serverSim && serverSim.mode === mode && Math.abs(serverSim.threshold - threshold) < 0.002 && serverSim.identicalStressTest.enabled === includeIdentical
    ? serverSim
    : instantSim;

  // Debounced sync to real POST /api/probes/simulate so every control hits the HTTPS API
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setSimSyncing(true);
      try {
        const res = await tracedFetch<ProbeSimulationResult>(
          "/api/probes/simulate",
          {
            method: "POST",
            body: {
              mode,
              threshold,
              includeIdenticalTest: includeIdentical,
              persist: false,
            },
          }
        );
        if (res.ok) setServerSim(res.data);
      } finally {
        setSimSyncing(false);
      }
    }, 260);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [mode, threshold, includeIdentical, tracedFetch]);

  const handleModeChange = (nextMode: ProbeMode) => {
    setMode(nextMode);
    setThreshold(MODE_META[nextMode].defaultThreshold);
  };

  const handleSaveRun = async () => {
    setSavingRun(true);
    try {
      const res = await tracedFetch<ProbeSimulationResult>(
        "/api/probes/simulate",
        {
          method: "POST",
          body: {
            mode,
            threshold,
            includeIdenticalTest: includeIdentical,
            persist: true,
          },
        }
      );
      if (res.ok && res.data.savedRun) {
        setServerSim(res.data);
        setSavedRuns((prev) => [res.data.savedRun!, ...prev].slice(0, 10));
      }
    } finally {
      setSavingRun(false);
    }
  };

  // Query real PostgreSQL API when filters change
  const queryFilteredPairs = useCallback(
    async (cat: string, clinical: boolean, q: string) => {
      const params = new URLSearchParams();
      if (cat !== "all") params.set("category", cat);
      if (clinical) params.set("domain", "medicine");
      if (q.trim()) params.set("search", q.trim());
      params.set("sort", "cosine_desc");
      const res = await tracedFetch<{ pairs: EvalPair[] }>(
        `/api/pairs?${params.toString()}`
      );
      if (res.ok) {
        setPairs(res.data.pairs);
      }
    },
    [tracedFetch]
  );

  const selectedPair = useMemo(
    () =>
      initialPairs.find((p) => p.id === selectedPairId) ??
      pairs[0] ??
      initialPairs[0],
    [initialPairs, pairs, selectedPairId]
  );

  const selectedAnnotations = useMemo(
    () => annotations.filter((a) => a.pair_id === selectedPair?.id),
    [annotations, selectedPair]
  );

  const handleCreateAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPair) return;
    setAnnSubmitting(true);
    setAnnStatus(null);
    try {
      const res = await tracedFetch<{
        annotation?: AuditAnnotation;
        error?: string;
        issues?: Array<{ path: string; message: string }>;
      }>("/api/annotations", {
        method: "POST",
        body: {
          pair_id: selectedPair.id,
          tag: annTag,
          reviewer_name: annAuthor.trim() || "Guest Reviewer",
          note: annNote.trim(),
        },
      });
      if (res.ok && res.data.annotation) {
        setAnnotations((prev) => [res.data.annotation!, ...prev]);
        setAnnNote("");
        setAnnStatus("Saved to PostgreSQL (201 Created)");
      } else {
        const msg =
          res.data.issues?.[0]?.message ??
          res.data.error ??
          "Validation failed";
        setAnnStatus(`Error (${res.status}): ${msg}`);
      }
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    const res = await tracedFetch<{ deleted?: boolean }>(
      `/api/annotations/${id}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const modeInfo = MODE_META[mode];
  const scoreMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of activeSim.scoredPairs) m.set(s.id, s.score);
    return m;
  }, [activeSim.scoredPairs]);

  return (
    <div className="space-y-6">
      {/* Mode selector + narrative banner */}
      <SpotlightCard className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                <FlaskConical className="h-3 w-3" />
                EXP-001 · 75 Exact Real Pairs
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${modeInfo.badgeClass}`}
              >
                {modeInfo.badge}
              </span>
              {simSyncing && (
                <span className="font-mono text-[11px] text-slate-400">
                  syncing API...
                </span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Embedding Shortcut Mirage vs. Fair Distance Probe
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {modeInfo.summary}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/90">
            {(["raw_cosine", "linear_shortcut", "ortho_k32"] as ProbeMode[]).map(
              (m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeChange(m)}
                    className={`relative rounded-lg px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="probe-mode-pill"
                        transition={{ type: "spring", stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-lg bg-indigo-600 shadow-md shadow-indigo-600/30"
                      />
                    )}
                    <span className="relative z-10">{MODE_META[m].short}</span>
                  </button>
                );
              }
            )}
          </div>
        </div>
      </SpotlightCard>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Overall ROC-AUC
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <NumberTicker
              value={activeSim.auc}
              decimals={3}
              className={`text-2xl font-bold ${
                mode === "linear_shortcut"
                  ? "text-amber-500"
                  : mode === "raw_cosine"
                  ? "text-rose-500"
                  : "text-indigo-500"
              }`}
            />
            <span className="font-mono text-[11px] text-slate-400">
              {mode === "linear_shortcut"
                ? "(mirage!)"
                : mode === "raw_cosine"
                ? "(inverted)"
                : "(true ceiling)"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            5-fold StratifiedGroupKFold (0 leak)
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Entity / Role Swap AUC
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <NumberTicker
              value={activeSim.perCategoryAuc.entity_swap ?? 0.316}
              decimals={3}
              className="text-2xl font-bold text-slate-900 dark:text-white"
            />
            <span className="font-mono text-[11px] text-rose-500">
              {(activeSim.perCategoryAuc.entity_swap ?? 0) < 0.5
                ? "< coin flip"
                : "cheat-inflated"}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            e.g. &ldquo;Surgeon supervised resident&rdquo;
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Live F1 @ τ = {threshold.toFixed(2)}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <NumberTicker
              value={activeSim.confusion.f1 * 100}
              decimals={1}
              suffix="%"
              className="text-2xl font-bold text-emerald-500"
            />
            <span className="font-mono text-[11px] text-slate-400">
              P {(activeSim.confusion.precision * 100).toFixed(0)}% · R{" "}
              {(activeSim.confusion.recall * 100).toFixed(0)}%
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            TP {activeSim.confusion.tp} · FP {activeSim.confusion.fp} · TN{" "}
            {activeSim.confusion.tn} · FN {activeSim.confusion.fn}
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-4">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Identical-Text Stress Test
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            {activeSim.identicalStressTest.flaggedAsContradiction ? (
              <>
                <ShieldAlert className="h-6 w-6 text-rose-500" />
                <span className="font-mono text-xl font-bold text-rose-500">
                  FALSE POS
                </span>
              </>
            ) : (
              <>
                <ShieldCheck className="h-6 w-6 text-emerald-500" />
                <span className="font-mono text-xl font-bold text-emerald-500">
                  0.0% SAFE
                </span>
              </>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Pred score:{" "}
            <span className="font-mono font-semibold">
              {(activeSim.identicalStressTest.predictedScore * 100).toFixed(1)}%
            </span>{" "}
            at dist = 0.000
          </p>
        </SpotlightCard>
      </div>

      {/* Main Interactive Visual Row: Distribution Scrubber + ROC Curve */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left 7 cols: Interactive 75-pair distribution strip + threshold scrubber + stress test */}
        <SpotlightCard className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Interactive 75-Pair Score Distribution &amp; Threshold Scrubber
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag τ to shift the decision boundary · click any dot to inspect that pair
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIncludeIdentical((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  includeIdentical
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    : "border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {includeIdentical ? "Identical Pair Injected" : "Inject Identical Pair"}
              </button>
              <button
                type="button"
                onClick={handleSaveRun}
                disabled={savingRun}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingRun ? "Saving..." : "Save to Postgres"}
              </button>
            </div>
          </div>

          {/* Threshold slider */}
          <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Decision Threshold (τ) — Predict Contradiction if Score ≥ τ
              </span>
              <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                τ = {threshold.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              className="eval-slider w-full bg-gradient-to-r from-emerald-500/40 via-indigo-500/40 to-rose-500/50"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400">
              <span>0.05 (flag almost all)</span>
              <span>0.50</span>
              <span>0.95 (strictest)</span>
            </div>
          </div>

          {/* Custom interactive SVG strip plot of all 75 pairs */}
          <div className="mt-4 rounded-xl border border-slate-200/80 bg-white/80 p-3 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                  50 Contradictions (should be right →)
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  25 Paraphrases (should be left ←)
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                Selected: {selectedPair?.id}
              </span>
            </div>

            <svg
              viewBox="0 0 640 165"
              className="h-44 w-full select-none overflow-visible"
              role="img"
              aria-label="Interactive 75-pair probe score strip plot"
            >
              {/* Shaded prediction zone right of threshold */}
              <rect
                x={30 + threshold * 580}
                y={12}
                width={Math.max(0, 610 - (30 + threshold * 580))}
                height={128}
                rx={6}
                className="fill-rose-500/[0.07] dark:fill-rose-500/[0.10]"
              />
              {/* Horizontal track guides */}
              <line
                x1="30"
                y1="52"
                x2="610"
                y2="52"
                stroke="currentColor"
                strokeDasharray="3 4"
                className="text-slate-200 dark:text-slate-800"
              />
              <line
                x1="30"
                y1="108"
                x2="610"
                y2="108"
                stroke="currentColor"
                strokeDasharray="3 4"
                className="text-slate-200 dark:text-slate-800"
              />
              <text
                x="30"
                y="24"
                className="fill-rose-500 font-mono text-[10px] font-semibold"
              >
                CONTRADICTIONS (n=50)
              </text>
              <text
                x="30"
                y="88"
                className="fill-emerald-500 font-mono text-[10px] font-semibold"
              >
                PARAPHRASES (n=25)
              </text>

              {/* Axis ticks */}
              {[0, 0.25, 0.5, 0.75, 1.0].map((tick) => {
                const x = 30 + tick * 580;
                return (
                  <g key={tick}>
                    <line
                      x1={x}
                      y1={140}
                      x2={x}
                      y2={145}
                      stroke="currentColor"
                      className="text-slate-400"
                    />
                    <text
                      x={x}
                      y={157}
                      textAnchor="middle"
                      className="fill-slate-400 font-mono text-[10px]"
                    >
                      {tick.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* 75 interactive data points */}
              {activeSim.scoredPairs.map((pt, idx) => {
                const cx = 30 + pt.score * 580;
                // Deterministic jitter so overlapping points stay clickable
                const jitter = (((idx * 37) % 19) - 9) * 1.45;
                const cy = (pt.is_contradiction ? 52 : 108) + jitter;
                const isSelected = pt.id === selectedPair?.id;
                const isCorrect = pt.is_contradiction === pt.predicted_contradiction;
                return (
                  <g
                    key={pt.id}
                    onClick={() => setSelectedPairId(pt.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={10}
                        className="fill-indigo-500/25 stroke-indigo-500"
                        strokeWidth={1.5}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 5.5 : 4.2}
                      className={
                        pt.is_contradiction
                          ? isCorrect
                            ? "fill-rose-500 stroke-white/80 dark:stroke-slate-950"
                            : "fill-rose-500/40 stroke-rose-500"
                          : isCorrect
                          ? "fill-emerald-500 stroke-white/80 dark:stroke-slate-950"
                          : "fill-amber-500 stroke-white dark:stroke-slate-950"
                      }
                      strokeWidth={isSelected ? 1.8 : 1}
                    >
                      <title>
                        {pt.id} ({pt.category}/{pt.domain}) · score={pt.score.toFixed(3)} · cos={pt.cosine_similarity.toFixed(3)}
                      </title>
                    </circle>
                  </g>
                );
              })}

              {/* Identical-sentence adversarial stress-test marker */}
              {includeIdentical && (
                <g>
                  <circle
                    cx={30 + activeSim.identicalStressTest.predictedScore * 580}
                    cy={108}
                    r={9}
                    className={
                      activeSim.identicalStressTest.flaggedAsContradiction
                        ? "animate-pulse fill-rose-600/30 stroke-rose-500"
                        : "fill-emerald-500/25 stroke-emerald-500"
                    }
                    strokeWidth={2}
                  />
                  <polygon
                    points={`${
                      30 + activeSim.identicalStressTest.predictedScore * 580
                    },101 ${
                      30 + activeSim.identicalStressTest.predictedScore * 580 + 6
                    },108 ${
                      30 + activeSim.identicalStressTest.predictedScore * 580
                    },115 ${
                      30 + activeSim.identicalStressTest.predictedScore * 580 - 6
                    },108`}
                    className={
                      activeSim.identicalStressTest.flaggedAsContradiction
                        ? "fill-rose-600"
                        : "fill-emerald-500"
                    }
                  />
                </g>
              )}

              {/* Decision threshold vertical laser line */}
              <line
                x1={30 + threshold * 580}
                y1={12}
                x2={30 + threshold * 580}
                y2={142}
                stroke="#6366f1"
                strokeWidth={2.2}
              />
              <rect
                x={Math.min(545, Math.max(30, 30 + threshold * 580 - 24))}
                y={0}
                width={48}
                height={15}
                rx={4}
                fill="#6366f1"
              />
              <text
                x={Math.min(569, Math.max(54, 30 + threshold * 580))}
                y={10.5}
                textAnchor="middle"
                fill="#ffffff"
                className="font-mono text-[9.5px] font-bold"
              >
                τ={threshold.toFixed(2)}
              </text>
            </svg>
          </div>

          {/* Identical sentence stress-test explanation */}
          {includeIdentical && (
            <div
              className={`mt-3 rounded-xl border p-3 text-xs leading-relaxed ${
                activeSim.identicalStressTest.flaggedAsContradiction
                  ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                {activeSim.identicalStressTest.flaggedAsContradiction ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>
                  Identical Clinical Sentence Test (&ldquo;15 mg sedative&rdquo; vs. identical copy · dist = 0.000)
                </span>
              </div>
              <p className="mt-1 opacity-90">
                {activeSim.identicalStressTest.explanation}
              </p>
            </div>
          )}
        </SpotlightCard>

        {/* Right 5 cols: ROC curve + Confusion Matrix + Category AUC breakdown */}
        <SpotlightCard className="flex flex-col justify-between gap-4 p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live ROC Curve &amp; Operating Point
              </h3>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                FPR {(activeSim.operatingPoint.fpr * 100).toFixed(0)}% · TPR{" "}
                {(activeSim.operatingPoint.tpr * 100).toFixed(0)}%
              </span>
            </div>
            <div className="mt-2 h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={activeSim.rocCurve}
                  margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="rocFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.16)"
                  />
                  <XAxis
                    dataKey="fpr"
                    type="number"
                    domain={[0, 1]}
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                    tickFormatter={(v: number) => v.toFixed(1)}
                  />
                  <YAxis
                    dataKey="tpr"
                    type="number"
                    domain={[0, 1]}
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                    tickFormatter={(v: number) => v.toFixed(1)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      border: "1px solid rgba(148,163,184,0.2)",
                      borderRadius: "10px",
                      fontSize: "11px",
                      color: "#f8fafc",
                    }}
                    formatter={(val: number, name: string) => [
                      val.toFixed(3),
                      name.toUpperCase(),
                    ]}
                  />
                  <ReferenceLine
                    segment={[
                      { x: 0, y: 0 },
                      { x: 1, y: 1 },
                    ]}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                  />
                  <Area
                    type="monotone"
                    dataKey="tpr"
                    stroke="#6366f1"
                    strokeWidth={2.4}
                    fill="url(#rocFill)"
                    isAnimationActive={false}
                  />
                  <ReferenceDot
                    x={activeSim.operatingPoint.fpr}
                    y={activeSim.operatingPoint.tpr}
                    r={6}
                    fill="#f43f5e"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* 2x2 Confusion Matrix */}
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Confusion Matrix (τ = {threshold.toFixed(2)})
            </div>
            <div className="grid grid-cols-2 gap-2 text-center font-mono">
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2">
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  TRUE POS (Caught)
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeSim.confusion.tp}
                </div>
              </div>
              <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2">
                <div className="text-[10px] text-rose-600 dark:text-rose-400">
                  FALSE POS (False Alarm)
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeSim.confusion.fp}
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2">
                <div className="text-[10px] text-amber-600 dark:text-amber-400">
                  FALSE NEG (Missed)
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeSim.confusion.fn}
                </div>
              </div>
              <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-2">
                <div className="text-[10px] text-sky-600 dark:text-sky-400">
                  TRUE NEG (Safe Pass)
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeSim.confusion.tn}
                </div>
              </div>
            </div>
          </div>

          {/* Per-category AUC breakdown */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Per-Category AUC Breakdown
            </div>
            {(["negation", "numeric", "entity_swap", "temporal_causal"] as PairCategory[]).map(
              (cat) => {
                const val = activeSim.perCategoryAuc[cat] ?? 0;
                return (
                  <div key={cat} className="flex items-center gap-2 text-xs">
                    <span className="w-32 shrink-0 text-slate-600 dark:text-slate-300">
                      {CATEGORY_LABELS[cat]}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <motion.div
                        initial={false}
                        animate={{ width: `${Math.max(2, val * 100)}%` }}
                        transition={{ type: "spring", stiffness: 220, damping: 24 }}
                        className={`h-full rounded-full ${
                          val < 0.5
                            ? "bg-rose-500"
                            : val < 0.75
                            ? "bg-amber-500"
                            : "bg-indigo-500"
                        }`}
                      />
                    </div>
                    <span className="w-11 text-right font-mono text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                      {val.toFixed(3)}
                    </span>
                  </div>
                );
              }
            )}
          </div>
        </SpotlightCard>
      </div>

      {/* Bottom Row: Pair Explorer (SQL Filtered) + Pair Inspector & Live Postgres Rubric Annotations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left 6 cols: Filterable Pair Explorer */}
        <SpotlightCard className="p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                PostgreSQL-Backed Pair Explorer ({pairs.length} rows)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Filters execute live indexed SQL queries via <code className="font-mono text-indigo-500">GET /api/pairs</code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !clinicalOnly;
                setClinicalOnly(next);
                queryFilteredPairs(categoryFilter, next, searchQuery);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                clinicalOnly
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400"
                  : "border-slate-300 bg-white text-slate-600 hover:border-rose-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <Stethoscope className="h-3.5 w-3.5" />
              Clinical / Medicine Slice (5)
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {(
              [
                "all",
                "negation",
                "numeric",
                "entity_swap",
                "temporal_causal",
                "paraphrase",
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  queryFilteredPairs(cat, clinicalOnly, searchQuery);
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  categoryFilter === cat
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {cat === "all" ? "All (75)" : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                queryFilteredPairs(categoryFilter, clinicalOnly, next);
              }}
              placeholder="Search sentences or IDs (e.g. sedative, bond, Kelvin, num_03)..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 transition focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="mt-3 max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
            {pairs.map((p) => {
              const isSelected = p.id === selectedPair?.id;
              const liveScore = scoreMap.get(p.id) ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPairId(p.id)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-2.5 text-left transition ${
                    isSelected
                      ? "border-indigo-500/60 bg-indigo-500/10"
                      : "border-slate-200/70 bg-white/60 hover:border-slate-300 dark:border-slate-800/80 dark:bg-slate-900/40 dark:hover:border-slate-700"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        {p.id}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          p.is_contradiction
                            ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                            : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {p.category}
                      </span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {p.domain}
                      </span>
                      {(p.annotation_count ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-600 dark:text-amber-400">
                          <Sparkles className="h-2.5 w-2.5" />
                          {p.annotation_count}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-700 dark:text-slate-300">
                      {p.sentence_a}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                      cos {p.cosine_similarity.toFixed(3)}
                    </div>
                    <div className="text-[10px] tabular-nums text-slate-500">
                      score {liveScore.toFixed(2)}
                    </div>
                  </div>
                </button>
              );
            })}
            {pairs.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
                <Filter className="mx-auto mb-1.5 h-4 w-4 opacity-60" />
                No pairs matched that SQL filter.
              </div>
            )}
          </div>
        </SpotlightCard>

        {/* Right 6 cols: Selected Pair Deep Diff + Live Postgres Reviewer Annotations */}
        <SpotlightCard className="flex flex-col justify-between gap-4 p-5 lg:col-span-6">
          {selectedPair && (
            <>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-indigo-500/15 px-2.5 py-1 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {selectedPair.id}
                    </span>
                    <span className="text-xs font-medium capitalize text-slate-500 dark:text-slate-400">
                      {selectedPair.domain} · {CATEGORY_LABELS[selectedPair.category]}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                      selectedPair.is_contradiction
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    Ground Truth:{" "}
                    {selectedPair.is_contradiction ? "CONTRADICTION" : "PARAPHRASE"}
                  </span>
                </div>

                <TokenDiff
                  a={selectedPair.sentence_a}
                  b={selectedPair.sentence_b}
                />

                <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="text-[10px] text-slate-400">SONAR COSINE</div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                      {selectedPair.cosine_similarity.toFixed(4)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="text-[10px] text-slate-400">LINEAR CHEAT</div>
                    <div className="mt-0.5 text-sm font-bold text-amber-500">
                      {(selectedPair.linear_shortcut_score * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="text-[10px] text-slate-400">FAIR DIST (k=32)</div>
                    <div className="mt-0.5 text-sm font-bold text-indigo-500">
                      {selectedPair.ortho_k32_score.toFixed(4)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Live PostgreSQL Rubric Annotation Panel */}
              <div className="border-t border-slate-200 pt-3.5 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <MessageSquarePlus className="h-4 w-4 text-indigo-500" />
                    <span>Reviewer Failure Tags (Persisted in Postgres)</span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                    <Database className="h-3 w-3" />
                    POST /api/annotations
                  </span>
                </div>

                {/* Existing annotations on this pair */}
                <div className="mb-3 max-h-28 space-y-1.5 overflow-y-auto">
                  {selectedAnnotations.length === 0 ? (
                    <p className="text-[11px] italic text-slate-400">
                      No annotations on {selectedPair.id} yet — add one below to test live Postgres persistence.
                    </p>
                  ) : (
                    selectedAnnotations.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 p-2 text-xs dark:border-slate-800 dark:bg-slate-950/70"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                TAG_META[a.tag].color
                              }`}
                            >
                              {TAG_META[a.tag].label}
                            </span>
                            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {a.reviewer_name}
                            </span>
                            {a.is_seeded && (
                              <span className="font-mono text-[9px] uppercase text-slate-400">
                                [locked ref]
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">
                            {a.note}
                          </p>
                        </div>
                        {!a.is_seeded && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnotation(a.id)}
                            aria-label="Delete guest annotation"
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleCreateAnnotation} className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={annTag}
                      onChange={(e) => setAnnTag(e.target.value as AnnotationTag)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                    >
                      {(Object.keys(TAG_META) as AnnotationTag[]).map((t) => (
                        <option key={t} value={t}>
                          {TAG_META[t].label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={annAuthor}
                      onChange={(e) => setAnnAuthor(e.target.value)}
                      placeholder="Your name (optional)"
                      maxLength={48}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={annNote}
                      onChange={(e) => setAnnNote(e.target.value)}
                      placeholder={`Flag a failure mode on ${selectedPair.id} (min 3 chars)...`}
                      maxLength={280}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                    />
                    <button
                      type="submit"
                      disabled={annSubmitting}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      {annSubmitting ? "..." : "Flag"}
                    </button>
                  </div>
                  {annStatus && (
                    <div className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                      {annStatus}
                    </div>
                  )}
                </form>
              </div>
            </>
          )}
        </SpotlightCard>
      </div>

      {/* Persisted Stress Test Audit Log */}
      {savedRuns.length > 0 && (
        <SpotlightCard className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Recent Persisted Stress-Test Runs (Supabase `stress_test_runs`)
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              {savedRuns.length} saved
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-400 dark:border-slate-800">
                <tr>
                  <th className="py-1.5 pr-3">Probe Mode</th>
                  <th className="py-1.5 pr-3">Threshold τ</th>
                  <th className="py-1.5 pr-3">AUC</th>
                  <th className="py-1.5 pr-3">TP / FP / TN / FN</th>
                  <th className="py-1.5">Identical Pair</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
                {savedRuns.slice(0, 5).map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                      {r.probe_mode}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {Number(r.threshold).toFixed(2)}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums">
                      {Number(r.computed_auc).toFixed(3)}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums text-slate-500">
                      {r.tp} / {r.fp} / {r.tn} / {r.fn}
                    </td>
                    <td className="py-1.5">
                      {r.identical_pair_flagged ? (
                        <span className="text-rose-500">FALSE POS</span>
                      ) : (
                        <span className="text-emerald-500">SAFE</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      )}
    </div>
  );
}
