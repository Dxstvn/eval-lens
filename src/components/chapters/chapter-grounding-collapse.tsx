"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertOctagon, CheckCircle2, Cpu, Eye, Layers } from "lucide-react";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { RepresentationRun } from "@/lib/types";

type AlignmentMetric = "cknna_10" | "linear_cka" | "mknn_10" | "i2t_r5_k500";
type CompareModelKey = "jepa_v6_8l_fixed" | "ntp_6l_baseline" | "jepa_v5_8l_collapsed";

const METRIC_META: Record<
  AlignmentMetric,
  { label: string; short: string; desc: string; max: number }
> = {
  cknna_10: {
    label: "CKNNA@10 (Primary)",
    short: "CKNNA@10",
    desc: "Centered Kernel Nearest-Neighbor Alignment against frozen DINOv2-base on 500 held-out MS-COCO pairs.",
    max: 0.6,
  },
  linear_cka: {
    label: "Linear CKA",
    short: "Linear CKA",
    desc: "Global representational geometry alignment between text-only encoders and frozen vision CLS features.",
    max: 0.5,
  },
  mknn_10: {
    label: "Mutual k-NN@10",
    short: "mKNN@10",
    desc: "Direct overlap ratio between top-10 DINOv2 image neighbors and top-10 text-encoder caption neighbors.",
    max: 0.3,
  },
  i2t_r5_k500: {
    label: "Image→Text R@5 (k=500)",
    short: "I2T R@5",
    desc: "Linear ridge projection trained on 500 paired samples mapping frozen DINOv2 embeddings into text space.",
    max: 0.42,
  },
};

const AUTOPSY_STAGES = [
  {
    id: 0,
    tag: "Stage 01 · Initial 6L",
    short: "6L Prototype",
    title: "Early 6-Layer Prototype (37.65 PF)",
    erank: 19.9,
    cknna: 0.3233,
    corr: -0.18,
    alpha: 0.65,
    status: "warn" as const,
    detail:
      "First 0%-NTP compact JEPA-style text encoder showed clear global CKA (0.259), but weak local neighborhood geometry (0.323 CKNNA@10) and compressed effective rank (19.9%).",
  },
  {
    id: 1,
    tag: "Stage 02 · Silent Collapse",
    short: "8L Collapse",
    title: "Scaling 6L → 8L Cut Alignment in Half",
    erank: 9.16,
    cknna: 0.042,
    corr: -0.408,
    alpha: 2.45,
    status: "fail" as const,
    detail:
      "Training loss decreased smoothly, yet offline checkpoint autopsy caught two silent bugs: an unregularized global projection collapsed 99.5% of variance onto a single 1D spike (9.16% eRank), while aggressive local whitening pushed chunks of the same sentence to anti-correlate (−0.408).",
  },
  {
    id: 2,
    tag: "Stage 03 · Fixed Scaling",
    short: "8L Cured",
    title: "Full-Rank Bloom → +11 Pts Over FLOP-Matched LLM",
    erank: 70.9,
    cknna: 0.536,
    corr: 0.086,
    alpha: 0.095,
    status: "pass" as const,
    detail:
      "Fixing global regularization and adding a lightweight global predictive objective (still 0% NTP, 0 images seen) lifted backbone eRank from 9.2% → 70.9%, restored monotonic scaling (8L > 6L), and beat a strictly FLOP-matched Causal LLM across every DINOv2 metric (0.536 vs 0.426).",
  },
];

const round3 = (n: number) => Number(n.toFixed(3));
const round2 = (n: number) => Number(n.toFixed(2));

// Deterministic 56-point 3D Fibonacci sphere projected onto 2D (rounded for exact SSR/client parity)
const SPHERE_POINTS = Array.from({ length: 56 }, (_, i) => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (i / 55) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * i;
  const x = round3(Math.cos(theta) * r);
  const z = round3(Math.sin(theta) * r);
  const yr = round3(y);
  // Slightly tilted basis vector for 1D collapse axis
  const axisProj = round3(x * 0.78 - yr * 0.52 + z * 0.34);
  return { id: i, x, y: yr, z, axisProj };
});

// Concrete MS-COCO visual neighborhood concepts for intuitive CKNNA@10 visualization
const NEIGHBOR_CONCEPTS = [
  "Dog on wet sand",
  "Ocean shoreline wave",
  "Frisbee mid-air catch",
  "Golden retriever coat",
  "Wooden coastal pier",
  "Sunlit beach horizon",
  "Running canine stride",
  "Surfer carrying board",
  "Water splash droplets",
  "Park grass & leash",
];

// Realistic lexical-only drift neighbors when local cross-modal geometry fails
const DRIFT_CONCEPTS = [
  "Sandcastle toy catalog",
  "Tidal chart schedule",
  "Plastic disc specs",
  "Pet food ingredient",
  "Lumber deck pricing",
  "Hotel travel brochure",
  "Marathon race splits",
  "Board shop invoice",
  "Car wash rinse cycle",
  "Lawn care handbook",
];

// Matched neighborhood indices proportional to actual measured CKNNA@10 & mKNN@10 separation
const MODEL_ALIGNMENT_MATCHES: Record<
  CompareModelKey,
  {
    label: string;
    short: string;
    cknna: number;
    mknn: number;
    tone: string;
    matchedIndices: number[];
    caption: string;
  }
> = {
  jepa_v6_8l_fixed: {
    label: "Compact JEPA-Style 8L (Fixed, 0 Images)",
    short: "JEPA 8L Fixed",
    cknna: 0.536,
    mknn: 0.2204,
    tone: "var(--verified)",
    matchedIndices: [0, 1, 2, 3, 5, 6, 8],
    caption:
      "7 of 10 visual neighbors preserve local kernel proximity without ever seeing a pixel.",
  },
  ntp_6l_baseline: {
    label: "FLOP-Matched Causal LLM 6L (37.65 PF)",
    short: "Causal LLM 6L",
    cknna: 0.426,
    mknn: 0.16,
    tone: "var(--amber)",
    matchedIndices: [0, 2, 3, 6, 9],
    caption:
      "Next-token prediction clusters lexical co-occurrence, drifting from 5 visual neighbors.",
  },
  jepa_v5_8l_collapsed: {
    label: "8L Collapsed Checkpoint (9.16% eRank)",
    short: "8L Collapsed",
    cknna: 0.042,
    mknn: 0.0626,
    tone: "var(--signal)",
    matchedIndices: [3],
    caption:
      "1D rank collapse destroys neighborhood topology — almost all cross-modal chords snap.",
  },
};

function shortRunName(id: string) {
  return id
    .replace("jepa_v5_8l_collapsed", "8L Collapsed (Bug)")
    .replace("jepa_v5_6l", "JEPA 6L Initial")
    .replace("ntp_6l_baseline", "Causal LLM 6L (NTP)")
    .replace("jepa_v6_6l_fixed", "JEPA 6L Fixed (37.65 PF)")
    .replace("jepa_v6_8l_fixed", "JEPA 8L Fixed (0% NTP)")
    .replace("control_tfidf", "TF-IDF BoW Control");
}

function barColorForFamily(family: string) {
  if (family === "jepa_v6") return "var(--verified)";
  if (family === "jepa_v5_collapsed") return "var(--signal)";
  if (family === "causal_ntp") return "var(--amber)";
  if (family === "lexical_control") return "var(--telemetry)";
  return "var(--ink-3)";
}

export function ChapterGroundingCollapse({
  runs,
}: {
  runs: RepresentationRun[];
}) {
  const [stageIdx, setStageIdx] = useState<number>(2);
  const [scrubOverride, setScrubOverride] = useState<number | null>(null);
  const [compareModel, setCompareModel] =
    useState<CompareModelKey>("jepa_v6_8l_fixed");
  const [hoveredNeighbor, setHoveredNeighbor] = useState<number | null>(null);
  const [metric, setMetric] = useState<AlignmentMetric>("cknna_10");
  const [projType, setProjType] = useState<"ridge" | "procrustes">("ridge");
  const [activeK, setActiveK] = useState<string>("k=500");

  const stage = AUTOPSY_STAGES[stageIdx];
  const baseSpread = stageIdx === 1 ? 0.0 : stageIdx === 0 ? 0.38 : 1.0;
  const spreadFactor = scrubOverride !== null ? scrubOverride : baseSpread;
  const isCustomScrub = scrubOverride !== null;

  // Piecewise interpolation anchored strictly to the 3 real checkpoints:
  // s=0.00 (8L Collapsed: 9.16% eRank, 0.042 CKNNA, -0.408 corr, alpha 2.45)
  // s=0.38 (6L Initial:   19.9% eRank, 0.3233 CKNNA, -0.180 corr, alpha 0.65)
  // s=1.00 (8L Cured:     70.9% eRank, 0.536 CKNNA, +0.086 corr, alpha 0.095)
  const interp3 = (s: number, v0: number, vMid: number, v1: number) => {
    const mid = 0.38;
    if (s <= mid) {
      const t = s / mid;
      return v0 + (vMid - v0) * t;
    }
    const t = (s - mid) / (1 - mid);
    return vMid + (v1 - vMid) * t;
  };

  const effectiveAlpha = isCustomScrub
    ? round3(
        spreadFactor <= 0.38
          ? 2.45 * Math.pow(0.65 / 2.45, spreadFactor / 0.38)
          : 0.65 * Math.pow(0.095 / 0.65, (spreadFactor - 0.38) / 0.62)
      )
    : stage.alpha;
  const effectiveErank = isCustomScrub
    ? round2(interp3(spreadFactor, 9.16, 19.9, 70.9))
    : stage.erank;
  const effectiveCknna = isCustomScrub
    ? round3(interp3(spreadFactor, 0.042, 0.3233, 0.536))
    : stage.cknna;
  const effectiveCorr = isCustomScrub
    ? round3(interp3(spreadFactor, -0.408, -0.18, 0.086))
    : stage.corr;

  const visualRegime: "fail" | "warn" | "pass" =
    effectiveErank < 18 ? "fail" : effectiveErank < 42 ? "warn" : "pass";

  const activeHeadline = isCustomScrub
    ? visualRegime === "fail"
      ? "1D Variance Collapse Regime (Interpolated Scrub)"
      : visualRegime === "warn"
      ? "Anisotropic Cone Regime (Interpolated Scrub)"
      : "Full-Rank Isotropic Manifold (Interpolated Scrub)"
    : stage.title;

  const activeDetail = isCustomScrub
    ? visualRegime === "fail"
      ? "At low effective rank (<18%), variance collapses onto σ₁ while neighboring chunks anti-correlate, severing local DINOv2 neighborhood alignment. Click any Stage above to snap to exact measured checkpoints."
      : visualRegime === "warn"
      ? "Intermediate effective rank (18%–42%) preserves coarse global CKA structure, but rapid singular-value decay still compresses local k-NN fidelity. Click any Stage above to snap to measured checkpoints."
      : "Healthy full-rank entropy (>42% eRank) restores isotropic geometry across dimensions, unlocking monotonic 6L → 8L cross-modal scaling. Click any Stage above to snap to measured checkpoints."
    : stage.detail;

  const spectrumBars = useMemo(() => {
    return Array.from({ length: 28 }, (_, idx) => {
      const rank = idx + 1;
      const active = round3(Math.exp(-effectiveAlpha * (rank - 1)));
      const healthy = round3(Math.exp(-0.095 * (rank - 1)));
      return { rank, active, healthy };
    });
  }, [effectiveAlpha]);

  const sortedRuns = useMemo(() => {
    return [...runs].sort((a, b) => Number(b[metric] ?? 0) - Number(a[metric] ?? 0));
  }, [runs, metric]);

  const fewShotSeries = useMemo(() => {
    const ks = ["k=10", "k=50", "k=100", "k=500"];
    const byId = new Map(runs.map((r) => [r.id, r]));
    const getSeries = (id: string) =>
      ks.map((k) => {
        const pt = byId.get(id)?.fewshot_curve?.[k];
        return {
          k,
          r5: pt
            ? Number(
                ((projType === "ridge" ? pt.i2t_r5 : pt.procrustes_r5) * 100).toFixed(1)
              )
            : 0,
          medRank: pt ? pt.med_rank : 0,
        };
      });

    return {
      ks,
      lines: [
        {
          id: "jepa_v6_8l_fixed",
          label: "JEPA 8L Fixed",
          color: "var(--verified)",
          dashed: false,
          points: getSeries("jepa_v6_8l_fixed"),
        },
        {
          id: "jepa_v6_6l_fixed",
          label: "JEPA 6L Fixed",
          color: "var(--telemetry)",
          dashed: false,
          points: getSeries("jepa_v6_6l_fixed"),
        },
        {
          id: "ntp_6l_baseline",
          label: "Causal LLM 6L (NTP)",
          color: "var(--amber)",
          dashed: true,
          points: getSeries("ntp_6l_baseline"),
        },
        {
          id: "jepa_v5_8l_collapsed",
          label: "8L Collapsed",
          color: "var(--signal)",
          dashed: false,
          points: getSeries("jepa_v5_8l_collapsed"),
        },
      ],
    };
  }, [runs, projType]);

  const alignData = MODEL_ALIGNMENT_MATCHES[compareModel];

  // Build exact 1-to-1 bijective target mapping for CKNNA@10 chords:
  // matched i -> i; unmatched indices undergo a cyclic derangement strictly among unmatched slots
  // so every right node receives exactly one chord (zero dangling or double-stacked nodes).
  const chordMapping = useMemo(() => {
    const matchedSet = new Set(alignData.matchedIndices);
    const unmatched = NEIGHBOR_CONCEPTS.map((_, i) => i).filter(
      (i) => !matchedSet.has(i)
    );
    const targetByLeft = new Map<number, number>();
    const leftByRight = new Map<number, number>();
    for (let i = 0; i < NEIGHBOR_CONCEPTS.length; i++) {
      if (matchedSet.has(i)) {
        targetByLeft.set(i, i);
        leftByRight.set(i, i);
      }
    }
    unmatched.forEach((leftIdx, pos) => {
      const targetIdx =
        unmatched.length > 1
          ? unmatched[(pos + 1) % unmatched.length]
          : leftIdx;
      targetByLeft.set(leftIdx, targetIdx);
      leftByRight.set(targetIdx, leftIdx);
    });
    return { matchedSet, targetByLeft, leftByRight };
  }, [alignData]);

  const stageAccent =
    visualRegime === "fail"
      ? "var(--signal)"
      : visualRegime === "warn"
      ? "var(--amber)"
      : "var(--verified)";

  return (
    <section
      id="chapter-02"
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
              <span className="text-[var(--verified)]">
                02 / CROSS-MODAL GROUNDING
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>0 IMAGES SEEN</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>EXACT 37.65 PF PARITY (0.007% DIFF)</span>
            </div>
            <h2 className="mt-4 text-4xl font-bold tracking-[-0.035em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.04]">
              Loss went down. The manifold{" "}
              <span className="font-editorial font-normal italic text-[var(--verified)]">
                bloomed
              </span>{" "}
              only after autopsy.
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)] lg:col-span-4 lg:pb-1">
            Evaluated against frozen <code className="font-mono text-xs">facebook/dinov2-base</code> on 500 held-out MS-COCO pairs. A compact JEPA-style text encoder (0% NTP, 0 images) beat a strictly FLOP-matched Causal LLM by{" "}
            <strong className="font-semibold text-[var(--ink)]">+11.0 CKNNA@10 points</strong> — once we caught and cured a silent 9.2% eRank collapse.
          </p>
        </motion.div>

        {/* HERO INTERACTIVE STAGE 2A: Collapse-to-Bloom Manifold & Singular-Value Scrubber */}
        <div className="mt-12 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {/* 3-Stage Stepper Header */}
          <div className="grid grid-cols-1 divide-y divide-[var(--line)] border-b border-[var(--line)] md:grid-cols-3 md:divide-x md:divide-y-0">
            {AUTOPSY_STAGES.map((s) => {
              const active = !isCustomScrub && stageIdx === s.id;
              const tone =
                s.status === "fail"
                  ? "var(--signal)"
                  : s.status === "warn"
                  ? "var(--amber)"
                  : "var(--verified)";
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStageIdx(s.id);
                    setScrubOverride(null);
                  }}
                  className={`relative p-5 text-left transition sm:p-6 ${
                    active ? "bg-[var(--well)]/75" : "hover:bg-[var(--well)]/35"
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="autopsy-stage-bar"
                      className="absolute inset-x-0 top-0 h-[2.5px]"
                      style={{ backgroundColor: tone }}
                    />
                  )}
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                    <span style={{ color: active ? tone : "var(--ink-3)" }}>
                      {s.tag}
                    </span>
                    {s.status === "fail" ? (
                      <AlertOctagon className="h-4 w-4" style={{ color: tone }} />
                    ) : s.status === "pass" ? (
                      <CheckCircle2 className="h-4 w-4" style={{ color: tone }} />
                    ) : (
                      <Layers className="h-4 w-4" style={{ color: tone }} />
                    )}
                  </div>
                  <div className="mt-2 text-sm font-semibold text-[var(--ink)]">
                    {s.title}
                  </div>
                  <div className="mt-3 flex items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="text-[var(--ink-2)]">
                      eRank <strong style={{ color: tone }}>{s.erank.toFixed(1)}%</strong>
                    </span>
                    <span className="text-[var(--ink-3)]">
                      CKNNA <strong className="text-[var(--ink)]">{s.cknna.toFixed(3)}</strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Manifold Point Cloud + Singular Value Spectrum + Autopsy Telemetry */}
          <div className="grid grid-cols-1 divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* LEFT 5 COLS: Animated 3D-Projected Semantic Manifold Cloud */}
            <div className="p-5 sm:p-7 lg:col-span-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                <span className="text-[var(--ink-3)]">
                  Representation Geometry (56 Concept Vectors)
                </span>
                <span style={{ color: stageAccent }}>
                  {effectiveErank < 18
                    ? "1D SPIKE COLLAPSE"
                    : effectiveErank < 42
                    ? "ANISOTROPIC CONE"
                    : "ISOTROPIC BLOOM"}
                </span>
              </div>

              <div className="optical-grid relative mt-3 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)]/70">
                <svg
                  viewBox="0 0 320 260"
                  className="h-auto w-full select-none"
                  role="img"
                  aria-label="3D-projected semantic manifold collapsing into a 1D line or blooming into full rank"
                >
                  {/* Reference concentric calibration rings */}
                  <circle
                    cx={160}
                    cy={130}
                    r={94}
                    fill="none"
                    stroke="var(--line)"
                    strokeDasharray="3 4"
                  />
                  <ellipse
                    cx={160}
                    cy={130}
                    rx={94}
                    ry={34}
                    fill="none"
                    stroke="var(--line)"
                    opacity={0.7}
                  />
                  {/* Principal axis line σ1 */}
                  <line
                    x1={66}
                    y1={194}
                    x2={254}
                    y2={66}
                    stroke={stageAccent}
                    strokeWidth={visualRegime === "fail" ? 2 : 1}
                    strokeDasharray={visualRegime === "fail" ? undefined : "4 4"}
                    opacity={visualRegime === "fail" ? 0.78 : 0.32}
                  />
                  <text
                    x={258}
                    y={64}
                    fill={stageAccent}
                    className="font-mono text-[9.5px] font-bold"
                  >
                    σ₁
                  </text>

                  {/* Animated 56 semantic points collapsing onto σ1 or blooming into sphere */}
                  {SPHERE_POINTS.map((pt) => {
                    // Collapsed coordinates lie tightly along the principal diagonal
                    const colX = 160 + pt.axisProj * 92;
                    const colY = 130 - pt.axisProj * 62;
                    // Full-rank spherical coordinates
                    const fullX = 160 + pt.x * 84 + pt.z * 20;
                    const fullY = 130 + pt.y * 78 - pt.z * 16;

                    const cx = round2(colX + (fullX - colX) * spreadFactor);
                    const cy = round2(colY + (fullY - colY) * spreadFactor);
                    const depthOpacity = round3(0.35 + ((pt.z + 1) / 2) * 0.65);
                    const r = round2(2.6 + ((pt.z + 1) / 2) * 2.4);

                    return (
                      <motion.circle
                        key={pt.id}
                        initial={false}
                        animate={{ cx, cy, r }}
                        transition={{
                          type: "spring",
                          stiffness: 150,
                          damping: 20,
                          mass: 0.8,
                        }}
                        fill={stageAccent}
                        fillOpacity={depthOpacity}
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Continuous Collapse ↔ Bloom Scrubber */}
              <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--well)]/45 px-3.5 py-2.5">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[10px]">
                  <span className="uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Manifold Entropy Scrubber
                  </span>
                  <span className="tabular-nums font-semibold" style={{ color: stageAccent }}>
                    eRank {effectiveErank.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={round2(spreadFactor)}
                  aria-label="Scrub manifold collapse to full-rank bloom"
                  onChange={(e) => setScrubOverride(parseFloat(e.target.value))}
                  className="precision-slider w-full"
                />
                <div className="mt-1 flex justify-between font-mono text-[9.5px] text-[var(--ink-3)]">
                  <span>9.2% (1D Spike)</span>
                  <span>70.9% (Full-Rank Bloom)</span>
                </div>
              </div>

              {/* 3 compact KPI readouts */}
              <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--well)]/45 font-mono">
                <div className="p-3">
                  <div className="text-[9.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    eRank
                  </div>
                  <NumberTicker
                    value={effectiveErank}
                    decimals={1}
                    suffix="%"
                    className="mt-1 block text-lg font-bold"
                  />
                </div>
                <div className="p-3">
                  <div className="text-[9.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    CKNNA@10
                  </div>
                  <NumberTicker
                    value={effectiveCknna}
                    decimals={3}
                    className="mt-1 block text-lg font-bold"
                  />
                </div>
                <div className="p-3">
                  <div className="text-[9.5px] uppercase tracking-wider text-[var(--ink-3)]">
                    Chunk Corr
                  </div>
                  <NumberTicker
                    value={effectiveCorr}
                    decimals={3}
                    prefix={effectiveCorr > 0 ? "+" : ""}
                    className="mt-1 block text-lg font-bold"
                  />
                </div>
              </div>
            </div>

            {/* RIGHT 7 COLS: 28-Dimension Singular-Value Spectrum + Autopsy Diagnosis */}
            <div className="flex flex-col justify-between p-5 sm:p-7 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] tracking-[0.14em] text-[var(--ink-3)]">
                      NORMALIZED SINGULAR-VALUE SPECTRUM (<span className="normal-case">σ₁ → σ₂₈</span>)
                    </div>
                    <h3 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {activeHeadline}
                    </h3>
                  </div>
                  <span
                    className="rounded-lg px-2.5 py-1 font-mono text-xs font-bold tabular-nums"
                    style={{
                      color: stageAccent,
                      backgroundColor:
                        effectiveErank < 18
                          ? "var(--signal-soft)"
                          : effectiveErank < 42
                          ? "var(--amber-soft)"
                          : "var(--verified-soft)",
                    }}
                  >
                    eRank {effectiveErank.toFixed(1)}%
                  </span>
                </div>

                {/* Custom SVG Animated Spectrum Bars + Healthy Envelope */}
                <div className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--bg)]/65 p-4">
                  <svg
                    viewBox="0 0 560 185"
                    className="h-auto w-full overflow-visible"
                    role="img"
                    aria-label="Singular value spectrum across top 28 representation dimensions"
                  >
                    {[0, 0.5, 1.0].map((v) => {
                      const y = 152 - v * 134;
                      return (
                        <g key={v}>
                          <line
                            x1={26}
                            y1={y}
                            x2={550}
                            y2={y}
                            stroke="var(--line)"
                            strokeDasharray={v === 0 ? undefined : "2 4"}
                          />
                          <text
                            x={20}
                            y={y + 3}
                            textAnchor="end"
                            fill="var(--ink-3)"
                            className="font-mono text-[9.5px]"
                          >
                            {v.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Healthy Target 70.9% eRank dashed envelope */}
                    <path
                      d={spectrumBars
                        .map((b, i) => {
                          const x = 36 + i * 18.4;
                          const y = 152 - b.healthy * 134;
                          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(" ")}
                      fill="none"
                      stroke="var(--ink-3)"
                      strokeWidth={1.3}
                      strokeDasharray="4 4"
                      opacity={0.7}
                    />

                    {/* Active stage singular-value bars */}
                    {spectrumBars.map((b, i) => {
                      const x = round2(30 + i * 18.4);
                      const barH = round2(Math.max(2, b.active * 134));
                      const y = round2(152 - barH);
                      return (
                        <g key={b.rank}>
                          <motion.rect
                            initial={false}
                            animate={{ y, height: barH }}
                            transition={{
                              type: "spring",
                              stiffness: 200,
                              damping: 24,
                            }}
                            x={x}
                            width={11.5}
                            rx={3}
                            fill={stageAccent}
                            fillOpacity={i === 0 ? 0.95 : 0.72}
                          />
                          {(b.rank === 1 ||
                            b.rank === 7 ||
                            b.rank === 14 ||
                            b.rank === 21 ||
                            b.rank === 28) && (
                            <text
                              x={round2(x + 5.75)}
                              y={170}
                              textAnchor="middle"
                              fill="var(--ink-3)"
                              className="font-mono text-[9.5px]"
                            >
                              σ{b.rank}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--ink-3)]">
                    <span>Dashed line: Cured 70.9% eRank target entropy</span>
                    <span>
                      {visualRegime === "fail"
                        ? "99.5% of representation variance collapsed into σ₁"
                        : visualRegime === "warn"
                        ? "Rapid spectral decay limits local k-NN fidelity"
                        : "Flat spectral tail unlocks monotonic 6L → 8L scaling"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--well)]/50 p-4 text-xs leading-relaxed text-[var(--ink-2)]">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink)]">
                  Autopsy Note ·{" "}
                </span>
                {activeDetail}
              </div>
            </div>
          </div>
        </div>

        {/* HERO INTERACTIVE STAGE 2B: Visual CKNNA@10 Neighborhood Alignment Diagram */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="flex flex-col gap-4 border-b border-[var(--line)] p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                <Eye className="h-3.5 w-3.5 text-[var(--verified)]" />
                <span>GEOMETRIC INTUITION · WHAT CKNNA@10 MEASURES</span>
              </div>
              <h3 className="mt-1.5 text-xl font-semibold tracking-[-0.02em] text-[var(--ink)]">
                Cross-Modal Neighborhood Alignment (DINOv2 Vision ↔ Text Space)
              </h3>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--ink-2)]">
                CKNNA@10 tests whether two sentences that sit near each other in a text-only encoder also correspond to images that sit near each other in frozen DINOv2. Toggle the encoder to watch alignment chords lock or snap.
              </p>
            </div>

            <div className="inline-flex shrink-0 self-start rounded-xl border border-[var(--line)] bg-[var(--well)] p-1 lg:self-center">
              {(
                [
                  "jepa_v6_8l_fixed",
                  "ntp_6l_baseline",
                  "jepa_v5_8l_collapsed",
                ] as CompareModelKey[]
              ).map((k) => {
                const active = compareModel === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCompareModel(k)}
                    className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                      active
                        ? "bg-[var(--ink)] text-[var(--bg)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {MODEL_ALIGNMENT_MATCHES[k].short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-6 p-5 sm:p-7 lg:grid-cols-12">
            {/* Bipartite Cross-Modal Chord SVG */}
            <div className="lg:col-span-8">
              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/65 p-3 sm:p-4">
                <svg
                  viewBox="0 0 680 300"
                  className="h-auto w-full select-none"
                  role="img"
                  aria-label="Cross-modal nearest-neighbor chord diagram between DINOv2 vision and text encoder"
                >
                  {/* Column headers */}
                  <text
                    x={20}
                    y={18}
                    fill="var(--ink-3)"
                    className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em]"
                  >
                    Frozen DINOv2-base Top-10 Vision Neighbors
                  </text>
                  <text
                    x={660}
                    y={18}
                    textAnchor="end"
                    fill={alignData.tone}
                    className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em]"
                  >
                    {alignData.short} Caption Neighbors
                  </text>

                  {/* 1-to-1 Bijective Cross-Modal Chords */}
                  {NEIGHBOR_CONCEPTS.map((concept, idx) => {
                    const yLeft = 40 + idx * 25.5;
                    const matched = chordMapping.matchedSet.has(idx);
                    const targetIdx = chordMapping.targetByLeft.get(idx) ?? idx;
                    const yRight = 40 + targetIdx * 25.5;
                    const isHover = hoveredNeighbor === idx;
                    const anyHovered = hoveredNeighbor !== null;

                    return (
                      <motion.path
                        key={`chord-${concept}`}
                        initial={false}
                        animate={{
                          d: `M 218 ${yLeft} C 330 ${yLeft}, 350 ${yRight}, 462 ${yRight}`,
                          opacity: isHover
                            ? 1
                            : anyHovered
                            ? 0.14
                            : matched
                            ? 0.82
                            : 0.34,
                        }}
                        transition={{ duration: 0.35 }}
                        fill="none"
                        stroke={matched ? alignData.tone : "var(--ink-3)"}
                        strokeWidth={isHover ? 2.8 : matched ? 1.9 : 1.15}
                        strokeDasharray={matched ? undefined : "4 4"}
                      />
                    );
                  })}

                  {/* Left Vision Nodes & Right Text Nodes */}
                  {NEIGHBOR_CONCEPTS.map((concept, idx) => {
                    const y = 40 + idx * 25.5;
                    const leftMatched = chordMapping.matchedSet.has(idx);
                    const isLeftHover = hoveredNeighbor === idx;
                    const hoveredTargetIdx =
                      hoveredNeighbor !== null
                        ? chordMapping.targetByLeft.get(hoveredNeighbor)
                        : null;
                    const isRightTargetHover = hoveredTargetIdx === idx;
                    const rightMatched = chordMapping.matchedSet.has(idx);
                    const rightSourceLeft = chordMapping.leftByRight.get(idx) ?? idx;

                    return (
                      <g key={`nodes-${concept}`}>
                        {/* Left vision node (interactive hover & keyboard focus) */}
                        <g
                          role="button"
                          tabIndex={0}
                          aria-label={`Vision neighbor ${idx + 1}: ${concept} — ${leftMatched ? "matched" : "drifted"}`}
                          onMouseEnter={() => setHoveredNeighbor(idx)}
                          onMouseLeave={() => setHoveredNeighbor(null)}
                          onFocus={() => setHoveredNeighbor(idx)}
                          onBlur={() => setHoveredNeighbor(null)}
                          onClick={() =>
                            setHoveredNeighbor((prev) => (prev === idx ? null : idx))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setHoveredNeighbor((prev) =>
                                prev === idx ? null : idx
                              );
                            }
                          }}
                          className="cursor-pointer outline-none"
                        >
                          <rect
                            x={16}
                            y={y - 10}
                            width={198}
                            height={20}
                            rx={5}
                            fill={isLeftHover ? "var(--well-deep)" : "var(--well)"}
                            stroke={
                              isLeftHover
                                ? "var(--ink)"
                                : leftMatched
                                ? alignData.tone
                                : "var(--line)"
                            }
                            strokeOpacity={isLeftHover ? 1 : leftMatched ? 0.55 : 1}
                          />
                          <text
                            x={26}
                            y={y + 3.5}
                            fill="var(--ink)"
                            className="font-mono text-[10px]"
                          >
                            v{idx + 1} · {concept}
                          </text>
                          <circle
                            cx={218}
                            cy={y}
                            r={isLeftHover ? 4.5 : 3.5}
                            fill={leftMatched ? alignData.tone : "var(--ink-3)"}
                          />
                        </g>

                        {/* Right text node (interactive hover links back to its source vision node) */}
                        <g
                          onMouseEnter={() => setHoveredNeighbor(rightSourceLeft)}
                          onMouseLeave={() => setHoveredNeighbor(null)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={466}
                            y={y - 10}
                            width={198}
                            height={20}
                            rx={5}
                            fill={
                              isRightTargetHover ? "var(--well-deep)" : "var(--well)"
                            }
                            stroke={
                              isRightTargetHover
                                ? "var(--ink)"
                                : rightMatched
                                ? alignData.tone
                                : "var(--line)"
                            }
                            strokeOpacity={
                              isRightTargetHover ? 1 : rightMatched ? 0.55 : 1
                            }
                          />
                          <text
                            x={476}
                            y={y + 3.5}
                            fill={
                              rightMatched || isRightTargetHover
                                ? "var(--ink)"
                                : "var(--ink-3)"
                            }
                            className="font-mono text-[10px]"
                          >
                            {rightMatched
                              ? `t${idx + 1} · ${concept}`
                              : `t${idx + 1} · ${DRIFT_CONCEPTS[idx]}`}
                          </text>
                          <circle
                            cx={462}
                            cy={y}
                            r={isRightTargetHover ? 4.5 : 3.5}
                            fill={rightMatched ? alignData.tone : "var(--ink-3)"}
                          />
                        </g>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Right readout summary */}
            <div className="space-y-4 lg:col-span-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                Selected Text Encoder
              </div>
              <div className="text-base font-semibold text-[var(--ink)]">
                {alignData.label}
              </div>
              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                {alignData.caption}
              </p>

              <div className="grid grid-cols-2 divide-x divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--well)]/50 font-mono">
                <div className="p-3.5">
                  <div className="text-[10px] uppercase text-[var(--ink-3)]">
                    CKNNA@10
                  </div>
                  <div
                    className="mt-1 text-2xl font-bold tabular-nums"
                    style={{ color: alignData.tone }}
                  >
                    {alignData.cknna.toFixed(3)}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[10px] uppercase text-[var(--ink-3)]">
                    mKNN@10
                  </div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-[var(--ink)]">
                    {alignData.mknn.toFixed(3)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-3)]">
                <Cpu className="h-3.5 w-3.5 text-[var(--telemetry)]" />
                <span>
                  Hover any visual concept on the left to trace its cross-modal chord.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* TELEMETRY SHOOTOUT + FEW-SHOT SCALING (Real PostgreSQL representation_runs) */}
        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Multi-Metric PostgreSQL Benchmark Shootout */}
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                  POSTGRESQL TELEMETRY · 6 VERIFIED RUNS
                </div>
                <h3 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  FLOP-Matched DINOv2 Alignment Shootout
                </h3>
                <p className="mt-1 text-xs text-[var(--ink-2)]">
                  {METRIC_META[metric].desc}
                </p>
              </div>
              <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--line)] bg-[var(--well)] p-1">
                {(Object.keys(METRIC_META) as AlignmentMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                      metric === m
                        ? "bg-[var(--ink)] text-[var(--bg)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {METRIC_META[m].short}
                  </button>
                ))}
              </div>
            </div>

            {/* Architectural Horizontal Bars */}
            <div className="mt-6 space-y-4">
              {sortedRuns.map((run) => {
                const val = Number(run[metric] ?? 0);
                const pct = Math.min(100, (val / METRIC_META[metric].max) * 100);
                const barColor = barColorForFamily(run.model_family);
                return (
                  <div key={run.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: barColor }}
                        />
                        <span className="font-medium text-[var(--ink)]">
                          {shortRunName(run.id)}
                        </span>
                        {run.erank_pct !== null && (
                          <span className="font-mono text-[10px] text-[var(--ink-3)]">
                            eRank {Number(run.erank_pct).toFixed(1)}%
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--ink)]">
                        {val.toFixed(4)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--well)]">
                      <motion.div
                        initial={false}
                        animate={{ width: `${Math.max(2, pct)}%` }}
                        transition={{ type: "spring", stiffness: 210, damping: 26 }}
                        className="h-full rounded-full"
                        style={{ backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Few-Shot Cross-Modal Retrieval Curves (k = 10 -> 500) */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7 lg:col-span-5">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink-3)]">
                    FEW-SHOT SCALING · <span className="normal-case">k</span> = 10 → 500
                  </div>
                  <h3 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-[var(--ink)]">
                    Image → Text Retrieval (R@5)
                  </h3>
                </div>
                <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--well)] p-0.5">
                  {(["ridge", "procrustes"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProjType(p)}
                      className={`rounded-md px-2.5 py-1 font-mono text-[10px] font-semibold capitalize transition ${
                        projType === p
                          ? "bg-[var(--ink)] text-[var(--bg)]"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Vector Line Chart */}
              <svg
                viewBox="0 0 380 215"
                className="mt-4 h-auto w-full overflow-visible"
                role="img"
                aria-label="Few-shot cross-modal retrieval Image-to-Text Recall at 5 across k equals 10 to 500"
              >
                {[0, 10, 20, 30, 40].map((v) => {
                  const y = round2(178 - (v / 40) * 154);
                  return (
                    <g key={v}>
                      <line
                        x1={36}
                        y1={y}
                        x2={364}
                        y2={y}
                        stroke="var(--line)"
                        strokeDasharray={v === 0 ? undefined : "2 4"}
                      />
                      <text
                        x={28}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="var(--ink-3)"
                        className="font-mono text-[10px]"
                      >
                        {v}%
                      </text>
                    </g>
                  );
                })}

                {/* X-axis k ticks */}
                {fewShotSeries.ks.map((k, idx) => {
                  const x = 58 + idx * 96;
                  const isSelectedK = activeK === k;
                  return (
                    <g
                      key={k}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect few-shot slice ${k}`}
                      onClick={() => setActiveK(k)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveK(k);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {isSelectedK && (
                        <line
                          x1={x}
                          y1={20}
                          x2={x}
                          y2={178}
                          stroke="var(--line-strong)"
                          strokeDasharray="3 3"
                        />
                      )}
                      <text
                        x={x}
                        y={198}
                        textAnchor="middle"
                        fill={isSelectedK ? "var(--ink)" : "var(--ink-3)"}
                        className="font-mono text-[10.5px] font-semibold"
                      >
                        {k}
                      </text>
                    </g>
                  );
                })}

                {/* Lines */}
                {fewShotSeries.lines.map((line) => {
                  const d = line.points
                    .map((pt, i) => {
                      const x = 58 + i * 96;
                      const y = 178 - (Math.min(40, pt.r5) / 40) * 154;
                      return `${i === 0 ? "M" : "L"}${x},${y.toFixed(1)}`;
                    })
                    .join(" ");
                  return (
                    <g key={line.id}>
                      <path
                        d={d}
                        fill="none"
                        stroke={line.color}
                        strokeWidth={2.2}
                        strokeDasharray={line.dashed ? "5 4" : undefined}
                      />
                      {line.points.map((pt, i) => {
                        const x = 58 + i * 96;
                        const y = round2(178 - (Math.min(40, pt.r5) / 40) * 154);
                        return (
                          <circle
                            key={`${line.id}-${pt.k}`}
                            cx={x}
                            cy={y}
                            r={activeK === pt.k ? 4.8 : 3.2}
                            fill={line.color}
                            stroke="var(--surface)"
                            strokeWidth={1.5}
                            onClick={() => setActiveK(pt.k)}
                            className="cursor-pointer"
                          />
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Selected k slice breakdown with Median Rank */}
            <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--well)]/50 p-3.5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                <span>
                  Slice Readout @ <span className="normal-case">{activeK}</span> ({projType})
                </span>
                <span>R@5 · Med Rank</span>
              </div>
              <div className="mt-2 space-y-1.5 font-mono text-[11px]">
                {fewShotSeries.lines.map((line) => {
                  const pt = line.points.find((p) => p.k === activeK);
                  return (
                    <div
                      key={line.id}
                      className="flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 text-[var(--ink-2)]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: line.color }}
                        />
                        {line.label}
                      </span>
                      <span className="tabular-nums text-[var(--ink)]">
                        <strong>{pt?.r5.toFixed(1)}%</strong>{" "}
                        <span className="text-[var(--ink-3)]">
                          (rank {pt?.medRank})
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
