"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertOctagon, CheckCircle2, Cpu, Eye, Layers, Move3d } from "lucide-react";
import { getGsap, prefersReducedMotion } from "@/lib/gsap-setup";
import { Manifold3DCanvas } from "@/components/manifold-3d-canvas";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { RepresentationRun } from "@/lib/types";

type AlignmentMetric = "cknna_10" | "linear_cka" | "mknn_10" | "i2t_r5_k500";
type CompareModelKey = "jepa_v6_8l_fixed" | "ntp_6l_baseline" | "jepa_v5_8l_collapsed";

const METRIC_META: Record<
  AlignmentMetric,
  { label: string; short: string; desc: string; max: number }
> = {
  cknna_10: {
    label: "Neighbor Match",
    short: "Neighbor Match",
    desc: "Checks whether captions near each other in text space match photos near each other in the DINOv2 image model (500 held-out photo-caption pairs).",
    max: 0.6,
  },
  linear_cka: {
    label: "Global Shape",
    short: "Global Shape",
    desc: "Measures how closely the text model's overall map of all 500 scenes matches the image model's layout.",
    max: 0.5,
  },
  mknn_10: {
    label: "Top-10 Overlap",
    short: "Top-10 Overlap",
    desc: "Direct share of overlapping items between a photo's 10 closest image neighbors and its caption's 10 closest text neighbors.",
    max: 0.3,
  },
  i2t_r5_k500: {
    label: "Photo→Text Top-5",
    short: "Photo→Text Top-5",
    desc: "Given a photo, how often a tiny linear bridge trained on 500 pairs ranks the exact caption inside its top 5 results.",
    max: 0.42,
  },
};

const AUTOPSY_STAGES = [
  {
    id: 0,
    tag: "Stage 01 · Early 6-Layer",
    short: "6L Prototype",
    title: "Initial 6-Layer Model (Same Compute Budget)",
    erank: 19.9,
    cknna: 0.3233,
    corr: -0.18,
    alpha: 0.65,
    status: "warn" as const,
    detail:
      "My first compact JEPA-style text encoder (predicting sentence meaning instead of next words, 0 images) picked up broad themes, but its outputs were cramped (only 19.9% of available space used) and local visual matching was modest (0.323).",
  },
  {
    id: 1,
    tag: "Stage 02 · Hidden Collapse",
    short: "8-Layer Collapse",
    title: "Scaling Up (6 → 8 Layers) Silently Broke Alignment",
    erank: 9.16,
    cknna: 0.042,
    corr: -0.408,
    alpha: 2.45,
    status: "fail" as const,
    detail:
      "Training error (loss) fell smoothly, so dashboards looked healthy. Inspecting the saved model uncovered two hidden bugs: 99.5% of output variation collapsed onto a single straight line (9.2% space used), while an over-aggressive scaling bug pushed pieces of the same sentence apart (−0.408 correlation).",
  },
  {
    id: 2,
    tag: "Stage 03 · Bug Fixed",
    short: "8-Layer Fixed",
    title: "Healthy Spread Restored → +11 Pts Over Causal LLM",
    erank: 70.9,
    cknna: 0.536,
    corr: 0.086,
    alpha: 0.095,
    status: "pass" as const,
    detail:
      "Fixing the scaling bug and adding a lightweight sentence-level training check (still no next-word training and 0 images) lifted usable output space from 9.2% → 70.9%, made the bigger 8-layer model beat the 6-layer one, and outperformed a compute-matched Causal LLM on every vision test (0.536 vs 0.426).",
  },
];

const round3 = (n: number) => Number(n.toFixed(3));
const round2 = (n: number) => Number(n.toFixed(2));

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
    label: "Compact JEPA-Style Text Encoder — 8 Layers (Fixed, 0 Images)",
    short: "JEPA 8-Layer",
    cknna: 0.536,
    mknn: 0.2204,
    tone: "var(--verified)",
    matchedIndices: [0, 1, 2, 3, 5, 6, 8],
    caption:
      "7 of 10 visual concepts stay grouped together in text space — even though this model never saw a single image.",
  },
  ntp_6l_baseline: {
    label: "Compute-Matched Causal LLM — 6 Layers (37.65 PetaFLOPs)",
    short: "Causal LLM",
    cknna: 0.426,
    mknn: 0.16,
    tone: "var(--amber)",
    matchedIndices: [0, 2, 3, 6, 9],
    caption:
      "Next-word prediction tends to cluster words that appear in similar phrasing, drifting away from 5 visual concepts.",
  },
  jepa_v5_8l_collapsed: {
    label: "8-Layer Collapsed Model (Before Fix · 9.2% Space Used)",
    short: "Collapsed",
    cknna: 0.042,
    mknn: 0.0626,
    tone: "var(--signal)",
    matchedIndices: [3],
    caption:
      "Once outputs flatten onto a single line, almost all concept grouping breaks down — only 1 of 10 links survives.",
  },
};

function shortRunName(id: string) {
  return id
    .replace("jepa_v5_8l_collapsed", "JEPA 8-Layer (Before Fix — Collapsed)")
    .replace("jepa_v5_6l", "JEPA 6-Layer (Early Prototype)")
    .replace("ntp_6l_baseline", "Causal LLM 6-Layer (Next-Word Baseline)")
    .replace("jepa_v6_6l_fixed", "JEPA 6-Layer (Fixed · Same Compute)")
    .replace("jepa_v6_8l_fixed", "JEPA 8-Layer (Fixed · 0 Images)")
    .replace("control_tfidf", "Keyword Baseline (TF-IDF)");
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
  const [autoBlooming, setAutoBlooming] = useState<boolean>(false);
  const [compareModel, setCompareModel] =
    useState<CompareModelKey>("jepa_v6_8l_fixed");
  const [hoveredNeighbor, setHoveredNeighbor] = useState<number | null>(null);
  const [metric, setMetric] = useState<AlignmentMetric>("cknna_10");
  const [projType, setProjType] = useState<"ridge" | "procrustes">("ridge");
  const [activeK, setActiveK] = useState<string>("k=500");

  const sectionRef = useRef<HTMLElement>(null);
  const userTookControlRef = useRef<boolean>(false);
  const bloomTweenRef = useRef<gsap.core.Tween | null>(null);

  const stopAutoBloom = () => {
    userTookControlRef.current = true;
    if (bloomTweenRef.current) {
      bloomTweenRef.current.kill();
      bloomTweenRef.current = null;
    }
    setAutoBlooming(false);
  };

  // GSAP ScrollTrigger Choreography: parallax numeral + scroll-triggered Collapse → Bloom reveal
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || prefersReducedMotion()) return;
    const { gsap, ScrollTrigger } = getGsap();

    const ctx = gsap.context(() => {
      gsap.to(".ch2-watermark", {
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
        ".ch2-reveal",
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.68,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".ch2-header",
            start: "top 86%",
            once: true,
          },
        }
      );

      // Keynote Collapse -> Bloom one-shot animated progression when entering the observatory
      const proxy = { spread: 0 };
      ScrollTrigger.create({
        trigger: ".ch2-manifold-stage",
        start: "top 74%",
        once: true,
        onEnter: () => {
          if (userTookControlRef.current) return;
          setAutoBlooming(true);
          bloomTweenRef.current = gsap.fromTo(
            proxy,
            { spread: 0 },
            {
              spread: 1,
              duration: 1.9,
              ease: "power2.inOut",
              onUpdate: () => {
                if (userTookControlRef.current) return;
                setScrubOverride(round2(proxy.spread));
              },
              onComplete: () => {
                bloomTweenRef.current = null;
                if (userTookControlRef.current) return;
                setAutoBlooming(false);
                setScrubOverride(null);
                setStageIdx(2);
              },
            }
          );
        },
      });
    }, el);

    return () => {
      if (bloomTweenRef.current) {
        bloomTweenRef.current.kill();
        bloomTweenRef.current = null;
      }
      ctx.revert();
    };
  }, []);

  const stage = AUTOPSY_STAGES[stageIdx];
  const baseSpread = stageIdx === 1 ? 0.0 : stageIdx === 0 ? 0.38 : 1.0;
  const spreadFactor = scrubOverride !== null ? scrubOverride : baseSpread;
  const isCustomScrub = scrubOverride !== null;
  const isManualScrub = isCustomScrub && !autoBlooming;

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

  const activeHeadline = autoBlooming
    ? "Animating: 1-Line Collapse → Healthy Full Spread"
    : isManualScrub
    ? visualRegime === "fail"
      ? "Collapsed to a Single Line (Manual Scrub)"
      : visualRegime === "warn"
      ? "Cramped Dimensions (Manual Scrub)"
      : "Healthy, Evenly Spread Outputs (Manual Scrub)"
    : stage.title;

  const activeDetail = isManualScrub
    ? visualRegime === "fail"
      ? "Below 18% space used, almost all model outputs flatten onto one straight line while parts of the same sentence get pushed apart — breaking visual matching. Click any stage above to snap back to real measured models."
      : visualRegime === "warn"
      ? "Between 18% and 42% space used, broad topics survive, but most dimensions drop off quickly — limiting fine-grained matching. Click any stage above to snap to exact measured models."
      : "Above 42% space used, the model spreads information evenly across many independent dimensions, letting larger models consistently beat smaller ones. Click any stage above to snap to exact measured models."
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
          label: "JEPA 8-Layer Fixed",
          color: "var(--verified)",
          dashed: false,
          points: getSeries("jepa_v6_8l_fixed"),
        },
        {
          id: "jepa_v6_6l_fixed",
          label: "JEPA 6-Layer Fixed",
          color: "var(--telemetry)",
          dashed: false,
          points: getSeries("jepa_v6_6l_fixed"),
        },
        {
          id: "ntp_6l_baseline",
          label: "Causal LLM 6-Layer",
          color: "var(--amber)",
          dashed: true,
          points: getSeries("ntp_6l_baseline"),
        },
        {
          id: "jepa_v5_8l_collapsed",
          label: "8-Layer Collapsed",
          color: "var(--signal)",
          dashed: false,
          points: getSeries("jepa_v5_8l_collapsed"),
        },
      ],
    };
  }, [runs, projType]);

  const alignData = MODEL_ALIGNMENT_MATCHES[compareModel];

  // Exact 1-to-1 bijective target mapping for CKNNA@10 chords (no dangling or double-stacked nodes)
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
      ref={sectionRef}
      id="chapter-02"
      className="relative scroll-mt-20 overflow-hidden border-t border-[var(--line)]"
    >
      {/* Chapter 02 Monumental Header */}
      <div className="relative mx-auto max-w-[1380px] px-5 pb-12 pt-20 sm:px-8 sm:pb-16 sm:pt-28">
        <div
          aria-hidden="true"
          className="ch2-watermark chapter-watermark pointer-events-none absolute -right-4 top-8 text-[9rem] opacity-35 sm:right-6 sm:text-[13rem] lg:text-[17rem]"
        >
          02
        </div>

        <div className="ch2-header relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="ch2-reveal lg:col-span-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
              <span className="font-semibold text-[var(--verified)]">
                02 / HIDDEN MODEL COLLAPSE
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>0 IMAGES SEEN</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>EQUAL COMPUTE (37.65 PETAFLOPS)</span>
            </div>
            <h2 className="mt-4 font-editorial text-[2.95rem] font-normal leading-[0.98] tracking-[-0.028em] text-[var(--ink)] sm:text-[4.25rem] lg:text-[5.15rem]">
              Training error fell. Outputs{" "}
              <em className="italic text-[var(--verified)]">bloomed</em> only
              after debugging.
            </h2>
          </div>
          <p className="ch2-reveal text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px] lg:col-span-4 lg:pb-2">
            I tested whether text-only models learn the same visual
            relationships as an image model (
            <code className="font-mono text-xs">DINOv2</code>) across 500
            photo-caption pairs — without ever seeing a picture. My compact
            JEPA-style text encoder (predicting sentence meaning instead of next
            words, 0 images) beat a compute-matched Causal LLM (standard
            next-word predictor) by{" "}
            <strong className="font-semibold text-[var(--ink)]">
              +11.0 points (0.536 vs 0.426)
            </strong>{" "}
            once I caught and fixed a hidden collapse bug.
          </p>
        </div>

        {/* Research Context Strip */}
        <div className="ch2-reveal relative z-10 mt-9 border-l-2 border-[var(--verified)] pl-5">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--verified)]">
            Why I Ran This Study
          </div>
          <p className="mt-1.5 max-w-4xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px]">
            After Chapter 01 showed that off-the-shelf embeddings leaned heavily
            on surface word overlap, I trained my own{" "}
            <strong className="font-medium text-[var(--ink)]">
              compact JEPA-style text encoders
            </strong>{" "}
            from scratch (predicting sentence meaning instead of next words,
            with 0 images) and pitted them against a standard next-word Causal
            LLM given the{" "}
            <strong className="font-medium text-[var(--ink)]">
              exact same compute budget (37.65 PetaFLOPs)
            </strong>
            . To measure whether pure text training learns genuine conceptual
            structure rather than phrasing shortcuts, I used an outside
            yardstick:{" "}
            <strong className="font-medium text-[var(--ink)]">DINOv2</strong>, a
            vision model looking at 500 real MS-COCO photo-caption pairs. When
            scaling from 6 to 8 layers, standard training-loss graphs looked
            completely healthy while the model quietly collapsed onto a single
            line — step through the three saved checkpoints below to see how it
            broke and how fixing it unlocked clean scaling.
          </p>
        </div>

        {/* Open-Air 3-Stage Checkpoint Selector (Zero bordered grid cells!) */}
        <div className="relative z-10 mt-12 grid grid-cols-1 gap-8 border-t border-[var(--line)] pt-8 md:grid-cols-3">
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
                  stopAutoBloom();
                  setStageIdx(s.id);
                  setScrubOverride(null);
                }}
                className={`group relative pb-3 pt-1 text-left transition ${
                  active ? "opacity-100" : "opacity-65 hover:opacity-100"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em]">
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
                <div className="mt-2 font-architect text-sm font-bold text-[var(--ink)]">
                  {s.title}
                </div>
                <div className="mt-3 flex items-baseline gap-5 font-mono text-xs tabular-nums">
                  <span className="text-[var(--ink-2)]">
                    Space{" "}
                    <strong className="text-sm" style={{ color: tone }}>
                      {s.erank.toFixed(1)}%
                    </strong>
                  </span>
                  <span className="text-[var(--ink-3)]">
                    Vision Match{" "}
                    <strong className="text-sm text-[var(--ink)]">
                      {s.cknna.toFixed(3)}
                    </strong>
                  </span>
                </div>
                <div className="mt-4 h-[2px] w-full bg-[var(--line)]">
                  {active && (
                    <motion.div
                      layoutId="autopsy-stage-filament"
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="h-full w-full"
                      style={{ backgroundColor: tone }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* STAGE 2A: FULL-BLEED OPEN-AIR 3D ORBITABLE MANIFOLD & SPECTRAL OSCILLOSCOPE */}
      <div
        className="ch2-manifold-stage relative border-y border-[var(--line)] py-14 sm:py-20"
        style={{
          backgroundColor: "var(--bg-band)",
          backgroundImage:
            "radial-gradient(50% 60% at 24% 48%, var(--glow-verified), transparent 72%)",
        }}
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* LEFT 5 COLS: Interactive 3D Orbitable Manifold Canvas */}
            <div className="lg:col-span-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em]">
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-3)]">
                  <Move3d className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                  3D Output Space · Drag to Rotate
                </span>
                <span className="font-semibold" style={{ color: stageAccent }}>
                  {effectiveErank < 18
                    ? "COLLAPSED TO 1 LINE"
                    : effectiveErank < 42
                    ? "CRAMPED CONE"
                    : "HEALTHY FULL SPREAD"}
                </span>
              </div>

              <div className="relative mx-auto mt-2 aspect-[5/4] w-full max-w-[460px]">
                <Manifold3DCanvas
                  spreadFactor={spreadFactor}
                  visualRegime={visualRegime}
                />
              </div>

              {/* Continuous Spread Scrubber (borderless calibrated track) */}
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
                  <span className="uppercase tracking-[0.16em] text-[var(--ink-3)]">
                    Output Spread Scrubber
                  </span>
                  <span
                    className="tabular-nums font-semibold"
                    style={{ color: stageAccent }}
                  >
                    Space Used {effectiveErank.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={round2(spreadFactor)}
                  aria-label="Scrub output spread from 1-line collapse to healthy full spread"
                  onChange={(e) => {
                    stopAutoBloom();
                    setScrubOverride(parseFloat(e.target.value));
                  }}
                  className="precision-slider w-full"
                />
                <div className="mt-1.5 flex justify-between font-mono text-[9.5px] text-[var(--ink-3)]">
                  <span>9.2% (Flat Line)</span>
                  <span>19.9% (Cramped)</span>
                  <span>70.9% (Healthy Spread)</span>
                </div>
              </div>

              {/* Giant Monumental Live KPI Trio (Zero box walls) */}
              <div className="mt-7 grid grid-cols-3 gap-4 border-t border-[var(--line)] pt-5">
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Space Used
                  </div>
                  <NumberTicker
                    value={effectiveErank}
                    decimals={1}
                    suffix="%"
                    className="mt-1 block font-editorial text-3xl leading-none text-[var(--ink)] sm:text-[2.2rem]"
                  />
                  <div className="mt-1 font-mono text-[9.5px] text-[var(--ink-3)]">
                    higher = richer
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Vision Match
                  </div>
                  <NumberTicker
                    value={effectiveCknna}
                    decimals={3}
                    className="mt-1 block font-editorial text-3xl leading-none text-[var(--ink)] sm:text-[2.2rem]"
                  />
                  <div className="mt-1 font-mono text-[9.5px] text-[var(--ink-3)]">
                    0–1 scale
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Sentence Sync
                  </div>
                  <NumberTicker
                    value={effectiveCorr}
                    decimals={3}
                    signed
                    className="mt-1 block font-editorial text-3xl leading-none text-[var(--ink)] sm:text-[2.2rem]"
                  />
                  <div className="mt-1 font-mono text-[9.5px] text-[var(--ink-3)]">
                    negative = broken
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT 7 COLS: 28-Dimension Strength Chart + Debugging Note */}
            <div className="flex flex-col justify-between lg:col-span-7 lg:border-l lg:border-[var(--line)] lg:pl-12">
              <div>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] tracking-[0.14em] text-[var(--ink-3)]">
                    <span>
                      OUTPUT STRENGTH ACROSS TOP 28 DIMENSIONS (D1 → D28)
                    </span>
                    <span
                      className="shrink-0 whitespace-nowrap font-semibold tabular-nums"
                      style={{ color: stageAccent }}
                    >
                      {autoBlooming
                        ? "COLLAPSE → FIXED"
                        : `${effectiveErank.toFixed(1)}% Space Used`}
                    </span>
                  </div>
                  <h3 className="mt-2 font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-2xl">
                    {activeHeadline}
                  </h3>
                </div>

                {/* Open-Air Vector Spectrum Oscilloscope */}
                <div className="mt-6 border-y border-[var(--line)] py-5">
                  <svg
                    viewBox="0 0 560 190"
                    className="h-auto w-full overflow-visible"
                    role="img"
                    aria-label="Bar chart showing how evenly model outputs spread across the top 28 dimensions"
                  >
                    {[0, 0.5, 1.0].map((v) => {
                      const y = 156 - v * 138;
                      return (
                        <g key={v}>
                          <line
                            x1={26}
                            y1={y}
                            x2={550}
                            y2={y}
                            stroke="var(--line)"
                            strokeDasharray={v === 0 ? undefined : "2 5"}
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
                          const y = 156 - b.healthy * 138;
                          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(" ")}
                      fill="none"
                      stroke="var(--ink-3)"
                      strokeWidth={1.3}
                      strokeDasharray="4 4"
                      opacity={0.75}
                    />

                    {/* Active stage singular-value bars (native SVG attrs + smooth CSS transition — zero double-y transform offset) */}
                    {spectrumBars.map((b, i) => {
                      const x = round2(30 + i * 18.4);
                      const barH = round2(Math.max(2, b.active * 138));
                      const y = round2(156 - barH);
                      return (
                        <g key={b.rank}>
                          <rect
                            x={x}
                            y={y}
                            width={11.5}
                            height={barH}
                            rx={3}
                            fill={stageAccent}
                            fillOpacity={i === 0 ? 0.96 : 0.74}
                            style={{
                              transition: isCustomScrub
                                ? "fill 140ms ease"
                                : "y 240ms cubic-bezier(0.22, 1, 0.36, 1), height 240ms cubic-bezier(0.22, 1, 0.36, 1), fill 220ms ease",
                            }}
                          />
                          {(b.rank === 1 ||
                            b.rank === 7 ||
                            b.rank === 14 ||
                            b.rank === 21 ||
                            b.rank === 28) && (
                            <text
                              x={round2(x + 5.75)}
                              y={175}
                              textAnchor="middle"
                              fill="var(--ink-3)"
                              className="font-mono text-[9.5px]"
                            >
                              D{b.rank}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--ink-3)]">
                    <span>Dashed line: healthy target spread (70.9%)</span>
                    <span className="text-[var(--ink-2)]">
                      {visualRegime === "fail"
                        ? "99.5% of output variation collapsed into Dimension 1"
                        : visualRegime === "warn"
                        ? "Dimensions drop off too quickly for fine-grained matching"
                        : "Even spread across dimensions lets larger models scale cleanly"}
                    </span>
                  </div>
                </div>
              </div>

              <div
                className="mt-6 border-l-2 py-1 pl-4 text-sm leading-relaxed text-[var(--ink-2)]"
                style={{ borderColor: stageAccent }}
              >
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-[var(--ink)]">
                  What Happened —{" "}
                </span>
                {activeDetail}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* STAGE 2B + 2C: OPEN-AIR CROSS-MODAL ALIGNMENT HARP + BENCHMARK SHOOTOUT */}
      <div className="mx-auto max-w-[1380px] px-5 py-16 sm:px-8 sm:py-24">
        {/* Stage 2B: Cross-Modal Vision <-> Text Alignment Harp */}
        <div>
          <div className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
                <Eye className="h-3.5 w-3.5 text-[var(--verified)]" />
                <span>HOW IT&apos;S MEASURED · VISUAL NEIGHBOR OVERLAP</span>
              </div>
              <h3 className="mt-2 font-architect text-2xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                Do Vision &amp; Text Models Group the Same Concepts?
              </h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--ink-2)]">
                When a vision model looks at photos, similar scenes sit near
                each other. This score checks whether a text-only model puts
                their captions near each other too — without ever seeing an
                image. Switch models to see how many connections hold.
              </p>
            </div>

            <div className="inline-flex shrink-0 flex-wrap self-start rounded-2xl border border-[var(--line-strong)] bg-[var(--well)]/60 p-1 sm:rounded-full lg:self-end">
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
                    className={`rounded-full px-3.5 py-1.5 font-mono text-[11px] font-semibold transition ${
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

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Bipartite Cross-Modal Chord SVG (open directly on canvas) */}
            <div className="border-y border-[var(--line)] py-4 lg:col-span-8">
              <svg
                viewBox="0 0 680 302"
                className="h-auto w-full select-none"
                role="img"
                aria-label="Diagram comparing nearest photo concepts in DINOv2 against nearest text captions"
              >
                <text
                  x={18}
                  y={18}
                  fill="var(--ink-3)"
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em]"
                >
                  Vision Model (DINOv2) Nearest Photos
                </text>
                <text
                  x={662}
                  y={18}
                  textAnchor="end"
                  fill={alignData.tone}
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em]"
                >
                  {alignData.short} Nearest Text Captions
                </text>

                {/* Exact 1-to-1 Bijective Cross-Modal Chords */}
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
                          ? 0.85
                          : 0.34,
                      }}
                      transition={{ duration: 0.35 }}
                      fill="none"
                      stroke={matched ? alignData.tone : "var(--ink-3)"}
                      strokeWidth={isHover ? 2.9 : matched ? 2.0 : 1.15}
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
                          rx={10}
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
                          x={28}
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
                          rx={10}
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
                          x={478}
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

            {/* Open Readout Summary */}
            <div className="space-y-5 lg:col-span-4 lg:pl-4">
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                Selected Text Encoder
              </div>
              <div className="font-sans text-lg font-semibold tracking-[-0.015em] text-[var(--ink)]">
                {alignData.label}
              </div>
              <p className="text-sm leading-relaxed text-[var(--ink-2)]">
                {alignData.caption}
              </p>

              <div className="grid grid-cols-2 gap-6 border-y border-[var(--line)] py-5">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Neighbor Match
                  </div>
                  <div
                    className="mt-1 font-editorial text-4xl leading-none tabular-nums"
                    style={{ color: alignData.tone }}
                  >
                    {alignData.cknna.toFixed(3)}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    Top-10 Overlap
                  </div>
                  <div className="mt-1 font-editorial text-4xl leading-none tabular-nums text-[var(--ink)]">
                    {alignData.mknn.toFixed(3)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-3)]">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--telemetry)]" />
                <span>
                  Hover or click any concept on the left to trace its match.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Stage 2C: Open-Air FLOP-Matched Shootout + Few-Shot Scaling */}
        <div className="mt-20 border-t border-[var(--line)] pt-14">
          <p className="mb-10 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
            <strong className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[var(--ink)]">
              Verifying Beyond One Metric —{" "}
            </strong>
            To confirm the collapse fix wasn&apos;t a single-score fluke, I
            checked all 6 saved models across four independent alignment metrics
            and measured how well each model bridges to photos with only 10 to
            500 paired examples.
          </p>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-12">
          {/* LEFT 7 COLS: Multi-Metric PostgreSQL Benchmark Shootout */}
          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
                  LIVE POSTGRES DATA · 6 MODEL RUNS
                </div>
                <h3 className="mt-1.5 font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                  Head-to-Head Vision Alignment (Same Compute)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
                  {METRIC_META[metric].desc}
                </p>
              </div>
              <div className="flex flex-wrap gap-1 rounded-2xl border border-[var(--line-strong)] bg-[var(--well)]/60 p-1 sm:rounded-full">
                {(Object.keys(METRIC_META) as AlignmentMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMetric(m)}
                    className={`rounded-full px-3 py-1 font-mono text-[10.5px] font-semibold transition ${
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

            <div className="mt-8 space-y-5">
              {sortedRuns.map((run) => {
                const val = Number(run[metric] ?? 0);
                const pct = Math.min(100, (val / METRIC_META[metric].max) * 100);
                const barColor = barColorForFamily(run.model_family);
                return (
                  <div key={run.id} className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: barColor }}
                        />
                        <span className="font-medium text-[var(--ink)]">
                          {shortRunName(run.id)}
                        </span>
                        {run.erank_pct !== null && (
                          <span className="font-mono text-[10px] text-[var(--ink-3)]">
                            {Number(run.erank_pct).toFixed(1)}% spread
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[var(--ink)]">
                        {val.toFixed(4)}
                      </span>
                    </div>
                    <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--well)]">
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

          {/* RIGHT 5 COLS: Few-Shot Cross-Modal Retrieval Curves */}
          <div className="flex flex-col justify-between lg:col-span-5 lg:border-l lg:border-[var(--line)] lg:pl-12">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                    SMALL-SAMPLE MATCHING · 10 TO 500 PAIRS
                  </div>
                  <h3 className="mt-1.5 font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                    Photo → Caption Search (Top-5 Hit Rate)
                  </h3>
                </div>
                <div className="inline-flex rounded-full border border-[var(--line-strong)] bg-[var(--well)]/60 p-0.5">
                  {(["ridge", "procrustes"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setProjType(p)}
                      className={`rounded-full px-3 py-1 font-mono text-[10px] font-semibold transition ${
                        projType === p
                          ? "bg-[var(--ink)] text-[var(--bg)]"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {p === "ridge" ? "Linear Fit" : "Rotation Only"}
                    </button>
                  ))}
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                Train a tiny bridge on 10–500 photo-caption pairs (via a simple{" "}
                <strong className="font-medium text-[var(--ink)]">Linear Fit</strong> or a
                strict{" "}
                <strong className="font-medium text-[var(--ink)]">Rotation Only</strong>),
                then check how often the right caption lands in the top 5 out of 500.
              </p>

              <svg
                viewBox="0 0 380 215"
                className="mt-4 h-auto w-full overflow-visible"
                role="img"
                aria-label="Photo to caption Top-5 hit rate chart across 10 to 500 training pairs"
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
                        strokeDasharray={v === 0 ? undefined : "2 5"}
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

                {fewShotSeries.ks.map((k, idx) => {
                  const x = 58 + idx * 96;
                  const isSelectedK = activeK === k;
                  return (
                    <g
                      key={k}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect ${k.replace("k=", "")} training pairs`}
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
                        {k.replace("k=", "")} pairs
                      </text>
                    </g>
                  );
                })}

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
                            r={activeK === pt.k ? 5 : 3.4}
                            fill={line.color}
                            stroke="var(--bg)"
                            strokeWidth={1.6}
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

            {/* Selected pair-count breakdown (open hairline block) */}
            <div className="mt-5 border-t border-[var(--line)] pt-4">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                <span>
                  Results at {activeK.replace("k=", "")} pairs (
                  {projType === "ridge" ? "Linear Fit" : "Rotation Only"})
                </span>
                <span>Top-5 Hit · Median Pos / 500</span>
              </div>
              <div className="mt-3 space-y-2 font-mono text-[11px]">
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
                          (#{pt?.medRank})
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
      </div>
    </section>
  );
}
