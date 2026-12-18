"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  CheckCircle2,
  Cpu,
  Eye,
  Layers,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { RepresentationRun } from "@/lib/types";

type AlignmentMetric = "cknna_10" | "linear_cka" | "mknn_10" | "i2t_r5_k500";

const METRIC_INFO: Record<
  AlignmentMetric,
  { label: string; desc: string; domainMax: number }
> = {
  cknna_10: {
    label: "CKNNA@10 (Primary)",
    desc: "Centered Kernel Nearest-Neighbor Alignment vs. frozen DINOv2-base on 500 held-out MS-COCO pairs.",
    domainMax: 0.62,
  },
  linear_cka: {
    label: "Linear CKA",
    desc: "Global representational geometry similarity between text-only embeddings and frozen vision features.",
    domainMax: 0.52,
  },
  mknn_10: {
    label: "Mutual k-NN@10",
    desc: "Direct overlap between top-10 nearest image neighbors in DINOv2 and top-10 caption neighbors.",
    domainMax: 0.32,
  },
  i2t_r5_k500: {
    label: "Image→Text R@5 (k=500)",
    desc: "Zero-vision-training ridge probe mapping frozen DINOv2 image embeddings to text embeddings.",
    domainMax: 0.42,
  },
};

const AUTOPSY_STAGES = [
  {
    id: 0,
    tag: "Stage 1 · Initial 6L",
    title: "Early 6-Layer Prototype (37.65 PF)",
    erank: 19.9,
    cknna: 0.3233,
    corr: -0.18,
    status: "warn" as const,
    detail:
      "First 0%-NTP text encoder prototype showed promising global CKA (0.259) but weak local neighborhood structure (0.323 CKNNA@10) and low global effective rank (19.9%).",
  },
  {
    id: 1,
    tag: "Stage 2 · Silent Collapse",
    title: "Scaling 6L → 8L Cut Alignment in Half!",
    erank: 9.16,
    cknna: 0.042,
    corr: -0.408,
    status: "fail" as const,
    detail:
      "Offline checkpoint autopsy caught two silent bugs despite decreasing training loss: (1) an unregularized global layer developed a 99.5%-variance 1D spike (eRank crashed to 9.16%); (2) aggressive local chunk whitening forced parts of the same sentence to anti-correlate (-0.408).",
  },
  {
    id: 2,
    tag: "Stage 3 · Fixed Scaling",
    title: "Cured Collapse → Beat FLOP-Matched Causal LLM (+11 pts)",
    erank: 70.9,
    cknna: 0.536,
    corr: 0.086,
    status: "pass" as const,
    detail:
      "Fixing global regularization + adding a lightweight global predictive objective (still 0% NTP, 0 images seen!) lifted eRank from 9.2% → 70.9%, restored monotonic scaling (8L > 6L), and beat a strictly FLOP-matched causal LLM across every DINOv2 metric (0.536 vs. 0.426).",
  },
];

// Deterministic eigenvalue decay illustration calibrated to actual measured eRank ratios (9.16% vs 70.9%)
function buildSpectrumData(stageIndex: number) {
  const alpha = stageIndex === 1 ? 2.45 : stageIndex === 0 ? 0.65 : 0.095;
  const pts = [];
  for (let rank = 1; rank <= 32; rank++) {
    const collapsed = Math.exp(-2.45 * (rank - 1));
    const healthy = Math.exp(-0.095 * (rank - 1));
    const active = Math.exp(-alpha * (rank - 1));
    pts.push({
      dim: `σ${rank}`,
      active: Number(active.toFixed(4)),
      healthy: Number(healthy.toFixed(4)),
      collapsed: Number(collapsed.toFixed(4)),
    });
  }
  return pts;
}

export function Dinov2GroundingLab({ runs }: { runs: RepresentationRun[] }) {
  const [stageIdx, setStageIdx] = useState<number>(2);
  const [metric, setMetric] = useState<AlignmentMetric>("cknna_10");
  const [projType, setProjType] = useState<"ridge" | "procrustes">("ridge");

  const stage = AUTOPSY_STAGES[stageIdx];
  const spectrumData = useMemo(() => buildSpectrumData(stageIdx), [stageIdx]);

  const barData = useMemo(
    () =>
      runs.map((r) => ({
        id: r.id,
        shortLabel: r.id
          .replace("jepa_v5_8l_collapsed", "8L Collapsed")
          .replace("jepa_v5_6l", "6L Initial")
          .replace("ntp_6l_baseline", "Causal LLM 6L")
          .replace("jepa_v6_6l_fixed", "JEPA 6L Fixed")
          .replace("jepa_v6_8l_fixed", "JEPA 8L Fixed")
          .replace("control_tfidf", "TF-IDF BoW"),
        fullLabel: r.label,
        value: Number(r[metric] ?? 0),
        erank: Number(r.erank_pct ?? 0),
        family: r.model_family,
      })),
    [runs, metric]
  );

  const fewShotCurve = useMemo(() => {
    const ks = ["k=10", "k=50", "k=100", "k=500"];
    const byId = new Map(runs.map((r) => [r.id, r]));
    return ks.map((k) => {
      const getVal = (id: string) => {
        const pt = byId.get(id)?.fewshot_curve?.[k];
        if (!pt) return 0;
        return Number(
          ((projType === "ridge" ? pt.i2t_r5 : pt.procrustes_r5) * 100).toFixed(1)
        );
      };
      return {
        k,
        jepa8lFixed: getVal("jepa_v6_8l_fixed"),
        jepa6lFixed: getVal("jepa_v6_6l_fixed"),
        ntp6l: getVal("ntp_6l_baseline"),
        collapsed8l: getVal("jepa_v5_8l_collapsed"),
      };
    });
  }, [runs, projType]);

  return (
    <div className="space-y-6">
      {/* Header & FLOP-Parity Badge */}
      <SpotlightCard className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <Eye className="h-3 w-3" />
                0 Images Trained · Frozen DINOv2-base × MS-COCO
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                <Cpu className="h-3 w-3" />
                Exact 37.65 PF Fwd+Bwd Parity (0.007% diff)
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Cross-Modal Semantic Grounding &amp; Representation Collapse Autopsy
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Testing the Platonic Representation Hypothesis on 500 held-out MS-COCO image-caption pairs: step through how an offline checkpoint autopsy diagnosed a silent 9.2% eRank collapse and turned a scaling failure into an +11-point lead over a FLOP-matched causal LLM.
            </p>
          </div>
        </div>

        {/* Interactive 3-Stage Diagnostic Stepper */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {AUTOPSY_STAGES.map((s) => {
            const active = stageIdx === s.id;
            const ring =
              s.status === "fail"
                ? active
                  ? "border-rose-500 bg-rose-500/10"
                  : "border-slate-200 dark:border-slate-800 hover:border-rose-400/50"
                : s.status === "pass"
                ? active
                  ? "border-emerald-500 bg-emerald-500/10"
                  : "border-slate-200 dark:border-slate-800 hover:border-emerald-400/50"
                : active
                ? "border-amber-500 bg-amber-500/10"
                : "border-slate-200 dark:border-slate-800 hover:border-amber-400/50";
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStageIdx(s.id)}
                className={`rounded-xl border p-3.5 text-left transition ${ring}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {s.tag}
                  </span>
                  {s.status === "fail" ? (
                    <AlertOctagon className="h-4 w-4 text-rose-500" />
                  ) : s.status === "pass" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Layers className="h-4 w-4 text-amber-500" />
                  )}
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                  {s.title}
                </div>
                <div className="mt-2 flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    eRank <strong>{s.erank.toFixed(1)}%</strong>
                  </span>
                  <span className="text-indigo-600 dark:text-indigo-400">
                    CKNNA <strong>{s.cknna.toFixed(3)}</strong>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </SpotlightCard>

      {/* Autopsy Spotlight Row: Active Stage Metrics + Eigenvalue Spectrum */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SpotlightCard className="p-5 lg:col-span-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-500">
            Selected Autopsy Stage
          </div>
          <h3 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
            {stage.title}
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {stage.detail}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-[10px] text-slate-400">BACKBONE eRank</div>
              <NumberTicker
                value={stage.erank}
                decimals={1}
                suffix="%"
                className={`mt-1 block text-xl font-bold ${
                  stage.erank < 15
                    ? "text-rose-500"
                    : stage.erank < 40
                    ? "text-amber-500"
                    : "text-emerald-500"
                }`}
              />
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-[10px] text-slate-400">DINOv2 CKNNA@10</div>
              <NumberTicker
                value={stage.cknna}
                decimals={3}
                className="mt-1 block text-xl font-bold text-indigo-500"
              />
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="font-mono text-[10px] text-slate-400">CHUNK CORR</div>
              <NumberTicker
                value={stage.corr}
                decimals={3}
                prefix={stage.corr > 0 ? "+" : ""}
                className={`mt-1 block text-xl font-bold ${
                  stage.corr < -0.25 ? "text-rose-500" : "text-emerald-500"
                }`}
              />
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.06] p-3 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              Why eRank Telemetry Matters:
            </span>{" "}
            Raw training loss went down smoothly during Stage 2 while 90%+ of representation dimensions collapsed onto a single rotated axis. Logging <code className="font-mono">eRank</code> automatically on every run caught it before scaling GPU spend.
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Singular-Value Spectrum Visualizer (Collapse vs. Healthy Spread)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Top-32 normalized singular values — Stage 2 collapses into a 1D spike; Stage 3 restores flat entropy
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              eRank = {stage.erank.toFixed(1)}%
            </span>
          </div>

          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={spectrumData}
                margin={{ top: 10, right: 12, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="specActive" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={stage.status === "fail" ? "#f43f5e" : "#10b981"}
                      stopOpacity={0.45}
                    />
                    <stop
                      offset="95%"
                      stopColor={stage.status === "fail" ? "#f43f5e" : "#10b981"}
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.16)"
                />
                <XAxis
                  dataKey="dim"
                  interval={4}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                />
                <YAxis
                  domain={[0, 1]}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    color: "#f8fafc",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="healthy"
                  name="Healthy Target (70.9% eRank)"
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  fill="none"
                />
                <Area
                  type="monotone"
                  dataKey="active"
                  name={stage.tag}
                  stroke={stage.status === "fail" ? "#f43f5e" : "#10b981"}
                  strokeWidth={2.5}
                  fill="url(#specActive)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SpotlightCard>
      </div>

      {/* Bottom Comparison Charts: Multi-Metric Bar + Few-Shot Scaling Line */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <SpotlightCard className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                FLOP-Matched DINOv2 Alignment Shootout (PostgreSQL Telemetry)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {METRIC_INFO[metric].desc}
              </p>
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
              {(Object.keys(METRIC_INFO) as AlignmentMetric[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    metric === m
                      ? "bg-indigo-600 text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  {m === "cknna_10"
                    ? "CKNNA@10"
                    : m === "linear_cka"
                    ? "CKA"
                    : m === "mknn_10"
                    ? "mKNN@10"
                    : "R@5"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={barData}
                margin={{ top: 8, right: 12, left: -16, bottom: 16 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.16)"
                />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                  interval={0}
                  angle={-12}
                  textAnchor="end"
                />
                <YAxis
                  domain={[0, METRIC_INFO[metric].domainMax]}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    color: "#f8fafc",
                  }}
                  formatter={(v: number) => [v.toFixed(4), METRIC_INFO[metric].label]}
                />
                <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                  {barData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={
                        entry.family === "jepa_v6"
                          ? "#6366f1"
                          : entry.family === "jepa_v5_collapsed"
                          ? "#f43f5e"
                          : entry.family === "causal_ntp"
                          ? "#f59e0b"
                          : entry.family === "lexical_control"
                          ? "#10b981"
                          : "#64748b"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Few-Shot Cross-Modal Retrieval (Image→Text R@5)
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Linear alignment across k = 10 → 500 paired samples
              </p>
            </div>
            <div className="flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {(["ridge", "procrustes"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProjType(p)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition ${
                    projType === p
                      ? "bg-indigo-600 text-white"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={fewShotCurve}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.16)"
                />
                <XAxis dataKey="k" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                <YAxis
                  unit="%"
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid rgba(148,163,184,0.2)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    color: "#f8fafc",
                  }}
                  formatter={(v: number) => [`${v}%`, "i2t R@5"]}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Line
                  type="monotone"
                  dataKey="jepa6lFixed"
                  name="JEPA 6L Fixed"
                  stroke="#818cf8"
                  strokeWidth={2.4}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="jepa8lFixed"
                  name="JEPA 8L Fixed"
                  stroke="#10b981"
                  strokeWidth={2.6}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="ntp6l"
                  name="Causal LLM 6L (NTP)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="collapsed8l"
                  name="8L Collapsed"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
