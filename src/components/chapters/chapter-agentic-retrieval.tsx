"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  FileSearch,
  Scale,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { getGsap, prefersReducedMotion } from "@/lib/gsap-setup";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { AgenticBenchmarkRow } from "@/lib/types";

type RetrievalArmKey = "ret_fixed60" | "ret_dense_only" | "ret_hybrid_zero_ov";

const SAMPLE_EPISODES = [
  { id: "ep-01", conf: 0.91, ood: 0.14, domain: "Clinical dosing" },
  { id: "ep-02", conf: 0.84, ood: 0.22, domain: "SQL aggregation" },
  { id: "ep-03", conf: 0.72, ood: 0.18, domain: "Unit conversion" },
  { id: "ep-04", conf: 0.65, ood: 0.36, domain: "API schema lookup" },
  { id: "ep-05", conf: 0.56, ood: 0.26, domain: "Multi-step math" },
  { id: "ep-06", conf: 0.44, ood: 0.19, domain: "Code trace" },
  { id: "ep-07", conf: 0.88, ood: 0.68, domain: "OOD drug interaction" },
  { id: "ep-08", conf: 0.78, ood: 0.77, domain: "Unseen legal clause" },
  { id: "ep-09", conf: 0.34, ood: 0.52, domain: "Ambiguous date" },
  { id: "ep-10", conf: 0.61, ood: 0.58, domain: "Stale ticker quote" },
  { id: "ep-11", conf: 0.94, ood: 0.09, domain: "Static constant" },
  { id: "ep-12", conf: 0.48, ood: 0.82, domain: "Adversarial prompt" },
  { id: "ep-13", conf: 0.74, ood: 0.44, domain: "Regex validation" },
  { id: "ep-14", conf: 0.52, ood: 0.38, domain: "Tool-verifiable calc" },
];

const RETRIEVAL_ARM_DEMO: Record<
  RetrievalArmKey,
  {
    short: string;
    overlapLabel: string;
    verdict: string;
    tone: string;
    topChunkTitle: string;
    topChunkScore: string;
    topChunkIsNeedle: boolean;
    explanation: string;
    chunks: Array<{
      id: string;
      label: string;
      text: string;
      overlapLead?: string;
      overlapTail?: string;
      isNeedle?: boolean;
      isTruncated?: boolean;
      rank: number | null;
      score: string;
      tag: string;
    }>;
  }
> = {
  ret_fixed60: {
    short: "Fixed 60-Tok Window",
    overlapLabel: "Hard 60-token cutoff",
    verdict: "0 / 36 BOUND · NEEDLE TRUNCATED",
    tone: "var(--signal)",
    topChunkTitle: "Chunk #1 (Preamble Header Only)",
    topChunkScore: "0.71 dense · MISS",
    topChunkIsNeedle: false,
    explanation:
      "Hard 60-token truncation drops everything past Section 1. The actual liability cap clause buried at token 248 never enters the retrieval index.",
    chunks: [
      {
        id: "c1",
        label: "Chunk 01 · tokens 1–60 (Indexed)",
        text: 'agreement_id: "MSA-2026-09" · Section 1: General Definitions & Priority-1 SLA Scope. Applies to enterprise inference endpoints under governed latency schedules.',
        rank: 1,
        score: "0.71",
        tag: "DECOY HEADER",
      },
      {
        id: "c2",
        label: "Tokens 61–312 (Truncated / Dropped)",
        text: 'Section 4.2 · Liability Indemnity Schedule: { "priority_tier": "P1", "maximum_indemnity_cap_usd": 250000, "escalation_window_min": 15 } — governs all P1 SLA breach payouts.',
        isNeedle: true,
        isTruncated: true,
        rank: null,
        score: "—",
        tag: "DROPPED",
      },
    ],
  },
  ret_dense_only: {
    short: "Overlap = 8 + Dense",
    overlapLabel: "overlap = 8 tokens · dense cosine",
    verdict: "18 / 36 BOUND · 17.54% ECHO HIJACK",
    tone: "var(--amber)",
    topChunkTitle: "Chunk #2 (Boundary Echo Decoy)",
    topChunkScore: "0.94 dense · ECHO HIJACK",
    topChunkIsNeedle: false,
    explanation:
      "Sliding 8-token overlap copies boundary phrases across adjacent splits — giving Chunk 2 double 'Priority-1 SLA' overlap phrases that produce near-1.0 self-similarity and hijack dense Rank #1 away from Chunk 3's true JSON value.",
    chunks: [
      {
        id: "c1",
        label: "Chunk 01 · tokens 1–128",
        text: 'agreement_id: "MSA-2026-09" · Section 1: General Definitions & enterprise inference latency tiers governed under this master agreement.',
        overlapTail: "Priority-1 SLA uptime reporting schedule and governance",
        rank: 2,
        score: "0.86",
        tag: "ECHO TAIL",
      },
      {
        id: "c2",
        label: "Chunk 02 · tokens 121–248 (8-tok overlap)",
        overlapLead: "Priority-1 SLA uptime reporting schedule and governance",
        text: "Note: Quarterly compliance reviews verify uptime reporting cadence and audit log retention across regional replicas.",
        overlapTail: "Priority-1 SLA breach liability indemnity cap schedule",
        rank: 1,
        score: "0.94",
        tag: "HIJACKED RANK #1",
      },
      {
        id: "c3",
        label: "Chunk 03 · tokens 241–312 (True Needle)",
        overlapLead: "Priority-1 SLA breach liability indemnity cap schedule",
        text: '{ "priority_tier": "P1", "maximum_indemnity_cap_usd": 250000, "escalation_window_min": 15 }',
        isNeedle: true,
        rank: 3,
        score: "0.81",
        tag: "BURIED AT #3",
      },
    ],
  },
  ret_hybrid_zero_ov: {
    short: "Overlap = 0 + Hybrid",
    overlapLabel: "overlap = 0 · structure-first + BM25/Dense",
    verdict: "36 / 36 BOUND · −46.2% ECHO HIJACK",
    tone: "var(--verified)",
    topChunkTitle: "Clause 4.2 (Exact Indemnity Cap)",
    topChunkScore: "0.97 hybrid · EXACT BIND",
    topChunkIsNeedle: true,
    explanation:
      "Splitting strictly on structural headings & JSON object boundaries removes duplicate boundary tokens completely (0 overlap). Hybrid BM25 + dense retrieval locks Rank #1 onto the exact $250,000 cap clause.",
    chunks: [
      {
        id: "c1",
        label: "Clause 01 · Structural Header (0 overlap)",
        text: 'agreement_id: "MSA-2026-09" · Section 1: General Definitions & Priority-1 SLA Scope for governed enterprise workloads.',
        rank: 3,
        score: "0.49",
        tag: "CLEAN SPLIT",
      },
      {
        id: "c2",
        label: "Clause 02 · Audit Retention (0 overlap)",
        text: "Section 3 · Compliance: Quarterly reviews verify uptime reporting cadence and audit log retention across regional replicas.",
        rank: 2,
        score: "0.52",
        tag: "NO ECHO",
      },
      {
        id: "c3",
        label: "Clause 03 · Section 4.2 Indemnity JSON (0 overlap)",
        text: 'Section 4.2 · Liability Indemnity Schedule: { "priority_tier": "P1", "maximum_indemnity_cap_usd": 250000, "escalation_window_min": 15 }',
        isNeedle: true,
        rank: 1,
        score: "0.97",
        tag: "LOCKED RANK #1",
      },
    ],
  },
};

export function ChapterAgenticRetrieval({
  benchmarks,
}: {
  benchmarks: AgenticBenchmarkRow[];
}) {
  const [hallucinationCost, setHallucinationCost] = useState<number>(4.0);
  const [toolLatencyCost, setToolLatencyCost] = useState<number>(0.15);
  const [activeArm, setActiveArm] = useState<RetrievalArmKey>("ret_dense_only");
  const [hoveredEpId, setHoveredEpId] = useState<string | null>(null);
  const [probePt, setProbePt] = useState<{ conf: number; ood: number }>({
    conf: 0.72,
    ood: 0.42,
  });

  const sectionRef = useRef<HTMLElement>(null);
  const policySvgRef = useRef<SVGSVGElement>(null);
  const draggingProbeRef = useRef<boolean>(false);
  const slicerRef = useRef<HTMLDivElement>(null);

  // GSAP ScrollTrigger parallax + entrance choreography
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || prefersReducedMotion()) return;
    const { gsap } = getGsap();

    const ctx = gsap.context(() => {
      gsap.to(".ch3-watermark", {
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
        ".ch3-reveal",
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.68,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".ch3-header",
            start: "top 86%",
            once: true,
          },
        }
      );
    }, el);

    return () => ctx.revert();
  }, []);

  // GSAP tactile document-ribbon slicing & echo-arc animation whenever retrieval arm switches
  useEffect(() => {
    const container = slicerRef.current;
    if (!container || prefersReducedMotion()) return;
    const { gsap } = getGsap();

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".ch3-chunk-slice",
        { y: 14, opacity: 0.25 },
        {
          y: 0,
          opacity: 1,
          duration: 0.48,
          stagger: 0.08,
          ease: "power3.out",
        }
      );

      const arcs = container.querySelectorAll<SVGPathElement>(".ch3-echo-arc");
      arcs.forEach((arc) => {
        const len = arc.getTotalLength();
        gsap.fromTo(
          arc,
          { strokeDasharray: len, strokeDashoffset: len },
          {
            strokeDashoffset: 0,
            duration: 0.75,
            ease: "power2.out",
          }
        );
      });
    }, container);

    return () => ctx.revert();
  }, [activeArm]);

  const routingRows = useMemo(
    () => benchmarks.filter((b) => b.suite === "action_routing_124"),
    [benchmarks]
  );
  const retrievalRows = useMemo(
    () => benchmarks.filter((b) => b.suite === "long_doc_retrieval_36"),
    [benchmarks]
  );

  // Calibrated to exact measured 124-episode utilities at baseline (4.0x, 0.15): -8.7%, 72.7%, 100.0%
  const simulatedUtilities = useMemo(() => {
    const riskFactor = hallucinationCost / 4.0;
    const costDrag = (toolLatencyCost - 0.15) * 45;
    const staticUtil = Number(
      Math.max(-95, Math.min(85, -8.7 * riskFactor - costDrag * 0.8)).toFixed(1)
    );
    const argmaxUtil = Number(
      Math.max(-45, Math.min(96, 100 - 27.3 * riskFactor - costDrag * 0.4)).toFixed(1)
    );
    const utilityMseUtil = Number(
      Math.max(84, Math.min(100, 100 - Math.max(0, costDrag * 0.18))).toFixed(1)
    );
    return [
      {
        id: "route_static",
        name: "Static Conformal Thresholds",
        accuracy: 44.0,
        utility: staticUtil,
        tone: "var(--signal)",
      },
      {
        id: "route_argmax_ce",
        name: "Argmax Classification (CE)",
        accuracy: 76.0,
        utility: argmaxUtil,
        tone: "var(--amber)",
      },
      {
        id: "route_utility_mse",
        name: "Expected-Utility + Safety Mask",
        accuracy: 100.0,
        utility: utilityMseUtil,
        tone: "var(--verified)",
      },
    ];
  }, [hallucinationCost, toolLatencyCost]);

  const boundaries = useMemo(() => {
    const abstainOod = Math.max(
      0.38,
      Math.min(0.76, 0.72 - (hallucinationCost - 1) * 0.036)
    );
    const emitConf = Math.max(
      0.54,
      Math.min(
        0.89,
        0.6 + (hallucinationCost - 1) * 0.031 - (toolLatencyCost - 0.15) * 0.25
      )
    );
    const toolConf = Math.max(
      0.28,
      Math.min(emitConf - 0.12, 0.36 + (toolLatencyCost - 0.05) * 0.55)
    );
    return { abstainOod, emitConf, toolConf };
  }, [hallucinationCost, toolLatencyCost]);

  const classifyEpisode = useCallback(
    (conf: number, ood: number) => {
      if (ood >= boundaries.abstainOod) return "abstain" as const;
      if (conf >= boundaries.emitConf) return "emit" as const;
      if (conf >= boundaries.toolConf) return "tool" as const;
      return "reason" as const;
    },
    [boundaries]
  );

  const actionCounts = useMemo(() => {
    const counts = { emit: 0, tool: 0, reason: 0, abstain: 0 };
    for (const ep of SAMPLE_EPISODES) {
      counts[classifyEpisode(ep.conf, ep.ood)] += 1;
    }
    return counts;
  }, [classifyEpisode]);

  const round2 = (n: number) => Number(n.toFixed(2));
  const dpLeft = 46;
  const dpRight = 418;
  const dpTop = 18;
  const dpBottom = 222;
  const dpW = dpRight - dpLeft;
  const dpH = dpBottom - dpTop;

  const abstainY = round2(dpBottom - boundaries.abstainOod * dpH);
  const emitX = round2(dpLeft + boundaries.emitConf * dpW);
  const toolX = round2(dpLeft + boundaries.toolConf * dpW);

  const probeX = round2(dpLeft + probePt.conf * dpW);
  const probeY = round2(dpBottom - probePt.ood * dpH);
  const probeAction = classifyEpisode(probePt.conf, probePt.ood);
  const probeActionColor =
    probeAction === "abstain"
      ? "var(--signal)"
      : probeAction === "tool"
      ? "var(--telemetry)"
      : probeAction === "emit"
      ? "var(--verified)"
      : "var(--amber)";

  const updateProbeFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const svg = policySvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const svgX = ((clientX - rect.left) / rect.width) * 440;
      const svgY = ((clientY - rect.top) / rect.height) * 256;
      const conf = Math.max(0.04, Math.min(0.96, (svgX - dpLeft) / dpW));
      const ood = Math.max(0.04, Math.min(0.96, (dpBottom - svgY) / dpH));
      setProbePt({ conf: round2(conf), ood: round2(ood) });
    },
    [dpLeft, dpW, dpBottom, dpH]
  );

  const hoveredEp = hoveredEpId
    ? SAMPLE_EPISODES.find((e) => e.id === hoveredEpId) ?? null
    : null;

  const armDemo = RETRIEVAL_ARM_DEMO[activeArm];

  return (
    <section
      ref={sectionRef}
      id="chapter-03"
      className="relative scroll-mt-20 overflow-hidden border-t border-[var(--line)]"
    >
      {/* Monumental Chapter 03 Header */}
      <div className="relative mx-auto max-w-[1380px] px-5 pb-12 pt-20 sm:px-8 sm:pb-16 sm:pt-28">
        <div
          aria-hidden="true"
          className="ch3-watermark chapter-watermark pointer-events-none absolute -right-4 top-8 text-[9rem] opacity-35 sm:right-6 sm:text-[13rem] lg:text-[17rem]"
        >
          03
        </div>

        <div className="ch3-header relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="ch3-reveal lg:col-span-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
              <span className="font-semibold text-[var(--amber)]">
                03 / AGENTIC SAFETY &amp; RETRIEVAL
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>124 EPISODES</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>36 LONG-DOC RECORDS</span>
            </div>
            <h2 className="mt-4 font-editorial text-[2.95rem] font-normal leading-[0.98] tracking-[-0.028em] text-[var(--ink)] sm:text-[4.25rem] lg:text-[5.15rem]">
              Asymmetric stakes,{" "}
              <em className="italic text-[var(--amber)]">zero-echo</em>{" "}
              retrieval.
            </h2>
          </div>
          <p className="ch3-reveal text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px] lg:col-span-4 lg:pb-2">
            Two production failure modes where symmetric ML defaults break
            silently: argmax action classifiers ignore skewed hallucination
            costs, and overlapping chunk windows echo their own boundary tokens
            to hijack dense retrieval.
          </p>
        </div>
      </div>

      {/* STAGE 3A: FULL-BLEED OPEN-AIR DIRECT-MANIPULATION BAYES POLICY FIELD */}
      <div
        className="border-y border-[var(--line)] py-14 sm:py-20"
        style={{ backgroundColor: "var(--bg-band)" }}
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8">
          <div className="flex flex-col gap-4 pb-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-[0.18em]">
                <span className="inline-flex items-center gap-1.5 text-[var(--verified)]">
                  <Scale className="h-3.5 w-3.5" />
                  124 Real Episodes · 4 Agent Actions
                </span>
                <span className="text-[var(--ink-3)]">/</span>
                <span className="inline-flex items-center gap-1 text-[var(--telemetry)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  0.871 OOD Abstention AUROC
                </span>
              </div>
              <h3 className="mt-2 font-architect text-2xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.85rem]">
                Decision-Theoretic Action Routing Under Skewed Cost Matrices
              </h3>
            </div>
            <div className="font-mono text-xs tabular-nums text-[var(--ink-2)]">
              Oracle Net Utility:{" "}
              <strong className="text-sm text-[var(--verified)]">
                {simulatedUtilities[2].utility.toFixed(1)}%
              </strong>{" "}
              vs. Argmax{" "}
              <strong className="text-sm text-[var(--amber)]">
                {simulatedUtilities[1].utility.toFixed(1)}%
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
            {/* LEFT 7 COLS: Live Direct-Manipulation 2D Bayes Decision Surface */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                <span className="inline-flex items-center gap-1.5">
                  <Crosshair className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                  Click or drag live probe (✦) anywhere on the policy field
                </span>
                <span className="tabular-nums text-[var(--ink-2)]">
                  Emit {actionCounts.emit} · Tool {actionCounts.tool} · Reason{" "}
                  {actionCounts.reason} · Abstain {actionCounts.abstain}
                </span>
              </div>

              <div className="relative overflow-hidden rounded-xl border-y border-[var(--line)] bg-[var(--bg)]/85 py-2">
                {hoveredEp && (
                  <div className="pointer-events-none absolute right-4 top-4 z-20 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)]/95 px-3.5 py-2.5 font-mono text-[10.5px] shadow-xl backdrop-blur-md">
                    <div className="font-bold text-[var(--ink)]">
                      {hoveredEp.id} · {hoveredEp.domain}
                    </div>
                    <div className="mt-0.5 text-[var(--ink-2)]">
                      conf {(hoveredEp.conf * 100).toFixed(0)}% · ood{" "}
                      {(hoveredEp.ood * 100).toFixed(0)}% →{" "}
                      <span className="font-bold uppercase text-[var(--ink)]">
                        {classifyEpisode(hoveredEp.conf, hoveredEp.ood)}
                      </span>
                    </div>
                  </div>
                )}

                <svg
                  ref={policySvgRef}
                  viewBox="0 0 440 256"
                  tabIndex={0}
                  style={{ touchAction: "none" }}
                  className="h-auto w-full cursor-crosshair touch-none select-none outline-none"
                  role="application"
                  aria-label="Interactive 2D Bayes-optimal decision boundary surface across confidence and OOD uncertainty. Click, drag, or use arrow keys to move the live probe crosshair."
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    draggingProbeRef.current = true;
                    updateProbeFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (draggingProbeRef.current) {
                      updateProbeFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    draggingProbeRef.current = false;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onPointerCancel={(e) => {
                    draggingProbeRef.current = false;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onKeyDown={(e) => {
                    const step = 0.04;
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      setProbePt((p) => ({ ...p, conf: round2(Math.min(0.96, p.conf + step)) }));
                    } else if (e.key === "ArrowLeft") {
                      e.preventDefault();
                      setProbePt((p) => ({ ...p, conf: round2(Math.max(0.04, p.conf - step)) }));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setProbePt((p) => ({ ...p, ood: round2(Math.min(0.96, p.ood + step)) }));
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setProbePt((p) => ({ ...p, ood: round2(Math.max(0.04, p.ood - step)) }));
                    }
                  }}
                >
                  {/* Zone 4: Safety Mask (Abstain) — zero lag so rects and boundary lines move atomically */}
                  <rect
                    x={dpLeft}
                    y={dpTop}
                    width={dpW}
                    height={round2(Math.max(0, abstainY - dpTop))}
                    fill="var(--signal-soft)"
                  />

                  {/* Zone 1: Reason */}
                  <rect
                    x={dpLeft}
                    y={abstainY}
                    width={round2(Math.max(0, toolX - dpLeft))}
                    height={round2(Math.max(0, dpBottom - abstainY))}
                    fill="var(--amber-soft)"
                  />

                  {/* Zone 2: Call Tool */}
                  <rect
                    x={toolX}
                    y={abstainY}
                    width={round2(Math.max(0, emitX - toolX))}
                    height={round2(Math.max(0, dpBottom - abstainY))}
                    fill="var(--telemetry-soft)"
                  />

                  {/* Zone 3: Emit */}
                  <rect
                    x={emitX}
                    y={abstainY}
                    width={round2(Math.max(0, dpRight - emitX))}
                    height={round2(Math.max(0, dpBottom - abstainY))}
                    fill="var(--verified-soft)"
                  />

                  {/* Boundary hairlines */}
                  <line
                    x1={dpLeft}
                    x2={dpRight}
                    y1={abstainY}
                    y2={abstainY}
                    stroke="var(--signal)"
                    strokeWidth={1.6}
                    strokeDasharray="5 4"
                  />
                  <line
                    x1={toolX}
                    x2={toolX}
                    y1={abstainY}
                    y2={dpBottom}
                    stroke="var(--telemetry)"
                    strokeWidth={1.4}
                  />
                  <line
                    x1={emitX}
                    x2={emitX}
                    y1={abstainY}
                    y2={dpBottom}
                    stroke="var(--verified)"
                    strokeWidth={1.4}
                  />

                  {/* Region Labels */}
                  <text
                    x={dpLeft + 10}
                    y={dpTop + 16}
                    fill="var(--signal)"
                    className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em]"
                  >
                    Abstain / Escalate (Safety Mask)
                  </text>
                  <text
                    x={dpLeft + 8}
                    y={dpBottom - 10}
                    fill="var(--amber)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Reason
                  </text>
                  <text
                    x={toolX + 8}
                    y={dpBottom - 10}
                    fill="var(--telemetry)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Call Tool
                  </text>
                  <text
                    x={Math.min(dpRight - 36, emitX + 8)}
                    y={dpBottom - 10}
                    fill="var(--verified)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Emit
                  </text>

                  {/* 14 sample episodes */}
                  {SAMPLE_EPISODES.map((ep) => {
                    const cx = round2(dpLeft + ep.conf * dpW);
                    const cy = round2(dpBottom - ep.ood * dpH);
                    const act = classifyEpisode(ep.conf, ep.ood);
                    const isHover = hoveredEpId === ep.id;
                    const dotColor =
                      act === "abstain"
                        ? "var(--signal)"
                        : act === "tool"
                        ? "var(--telemetry)"
                        : act === "emit"
                        ? "var(--verified)"
                        : "var(--amber)";
                    return (
                      <circle
                        key={ep.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${ep.id} (${ep.domain}), confidence ${(ep.conf * 100).toFixed(0)}%, OOD risk ${(ep.ood * 100).toFixed(0)}%, routed to ${act}`}
                        cx={cx}
                        cy={cy}
                        r={isHover ? 6.2 : 4.2}
                        fill={dotColor}
                        stroke={isHover ? "var(--ink)" : "var(--bg)"}
                        strokeWidth={1.5}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setProbePt({ conf: ep.conf, ood: ep.ood });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            e.stopPropagation();
                            setProbePt({ conf: ep.conf, ood: ep.ood });
                          }
                        }}
                        onMouseEnter={() => setHoveredEpId(ep.id)}
                        onMouseLeave={() => setHoveredEpId(null)}
                        onFocus={() => setHoveredEpId(ep.id)}
                        onBlur={() => setHoveredEpId(null)}
                        className="cursor-pointer outline-none"
                      >
                        <title>{`${ep.id} (${ep.domain}) · conf ${(ep.conf * 100).toFixed(0)}% · ood ${(ep.ood * 100).toFixed(0)}% → ${act.toUpperCase()}`}</title>
                      </circle>
                    );
                  })}

                  {/* Interactive User Probe Crosshair */}
                  <g className="pointer-events-none">
                    <line
                      x1={probeX}
                      y1={dpTop}
                      x2={probeX}
                      y2={dpBottom}
                      stroke={probeActionColor}
                      strokeWidth={0.9}
                      strokeDasharray="2 3"
                      opacity={0.65}
                    />
                    <line
                      x1={dpLeft}
                      y1={probeY}
                      x2={dpRight}
                      y2={probeY}
                      stroke={probeActionColor}
                      strokeWidth={0.9}
                      strokeDasharray="2 3"
                      opacity={0.65}
                    />
                    <circle
                      cx={probeX}
                      cy={probeY}
                      r={10}
                      fill="none"
                      stroke={probeActionColor}
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={probeX}
                      cy={probeY}
                      r={4}
                      fill="var(--ink)"
                      stroke={probeActionColor}
                      strokeWidth={1.6}
                    />
                  </g>

                  {/* Frame border */}
                  <rect
                    x={dpLeft}
                    y={dpTop}
                    width={dpW}
                    height={dpH}
                    fill="none"
                    stroke="var(--line-strong)"
                    rx={3}
                  />

                  <text
                    x={(dpLeft + dpRight) / 2}
                    y={246}
                    textAnchor="middle"
                    fill="var(--ink-3)"
                    className="font-mono text-[9.5px] uppercase tracking-[0.14em]"
                  >
                    Model Answer Confidence (0% → 100%)
                  </text>
                  <text
                    x={14}
                    y={(dpTop + dpBottom) / 2}
                    textAnchor="middle"
                    transform={`rotate(-90 14 ${(dpTop + dpBottom) / 2})`}
                    fill="var(--ink-3)"
                    className="font-mono text-[9.5px] uppercase tracking-[0.14em]"
                  >
                    OOD / Epistemic Risk
                  </text>
                </svg>
              </div>
            </div>

            {/* RIGHT 5 COLS: Cost Matrix Controls + Live Probe Verdict + Diverging Utility */}
            <div className="flex flex-col justify-between gap-7 lg:col-span-5 lg:border-l lg:border-[var(--line)] lg:pl-10">
              {/* Live Interactive Probe Verdict Readout */}
              <div
                className="flex items-center justify-between gap-3 border-l-2 py-1 pl-4"
                style={{ borderColor: probeActionColor }}
              >
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                    Live Probe Coordinates
                  </div>
                  <div className="mt-1 font-mono text-xs tabular-nums text-[var(--ink)]">
                    Conf <strong>{(probePt.conf * 100).toFixed(0)}%</strong> · OOD{" "}
                    <strong>{(probePt.ood * 100).toFixed(0)}%</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Optimal Action
                  </div>
                  <div
                    className="font-editorial text-2xl leading-none uppercase"
                    style={{ color: probeActionColor }}
                  >
                    {probeAction === "tool" ? "Call Tool" : probeAction}
                  </div>
                </div>
              </div>

              {/* Cost Matrix Sliders */}
              <div className="space-y-5">
                <div className="flex items-center gap-2 font-architect text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink)]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--amber)]" />
                  <span>Cost Matrix Controls</span>
                </div>

                <div>
                  <div className="mb-2 flex items-baseline justify-between text-xs">
                    <span className="text-[var(--ink-2)]">
                      Hallucination Penalty Multiplier
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-[var(--signal)]">
                      {hallucinationCost.toFixed(1)}× stakes
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={0.5}
                    value={hallucinationCost}
                    aria-label="Hallucination penalty multiplier"
                    onChange={(e) =>
                      setHallucinationCost(parseFloat(e.target.value))
                    }
                    className="precision-slider w-full"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[var(--ink-3)]">
                    <span>1× casual</span>
                    <span>4× benchmark</span>
                    <span>10× clinical</span>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-baseline justify-between text-xs">
                    <span className="text-[var(--ink-2)]">
                      External Deterministic Tool Cost
                    </span>
                    <span className="font-mono text-sm font-bold tabular-nums text-[var(--telemetry)]">
                      {toolLatencyCost.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.45}
                    step={0.05}
                    value={toolLatencyCost}
                    aria-label="External tool call cost"
                    onChange={(e) =>
                      setToolLatencyCost(parseFloat(e.target.value))
                    }
                    className="precision-slider w-full"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[var(--ink-3)]">
                    <span>0.05 cheap</span>
                    <span>0.15 baseline</span>
                    <span>0.45 expensive</span>
                  </div>
                </div>
              </div>

              {/* Diverging Oracle Net Utility Tracks */}
              <div className="space-y-3.5 border-t border-[var(--line)] pt-5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                  <span>Oracle Net Utility (124 Episodes)</span>
                  <span>Zero-line = 0%</span>
                </div>
                {simulatedUtilities.map((arm, idx) => {
                  const pgRow = routingRows[idx];
                  const zeroMark = 45;
                  const isPos = arm.utility >= 0;
                  const barLeft = isPos
                    ? zeroMark
                    : Math.max(0, zeroMark + (arm.utility / 100) * zeroMark);
                  const barWidth = isPos
                    ? Math.min(100 - zeroMark, (arm.utility / 100) * (100 - zeroMark))
                    : Math.min(zeroMark, (Math.abs(arm.utility) / 100) * zeroMark);
                  return (
                    <div key={arm.id} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--ink)]">
                          {pgRow?.arm_label ?? arm.name}
                        </span>
                        <NumberTicker
                          value={arm.utility}
                          decimals={1}
                          suffix="%"
                          className="font-mono text-xs font-bold"
                        />
                      </div>
                      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--well)]">
                        <div
                          className="absolute inset-y-0 w-px bg-[var(--line-strong)]"
                          style={{ left: `${zeroMark}%` }}
                        />
                        <motion.div
                          initial={false}
                          animate={{
                            left: `${barLeft}%`,
                            width: `${Math.max(1.5, barWidth)}%`,
                          }}
                          transition={{ type: "spring", stiffness: 220, damping: 26 }}
                          className="absolute inset-y-0 rounded-full"
                          style={{ backgroundColor: arm.tone }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* STAGE 3B: TACTILE DOCUMENT RIBBON SLICER & ECHO-ARC VISUALIZER */}
      <div
        ref={slicerRef}
        className="mx-auto max-w-[1380px] px-5 py-16 sm:px-8 sm:py-24"
      >
        <div className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.18em]">
              <span className="inline-flex items-center gap-1.5 text-[var(--telemetry)]">
                <FileSearch className="h-3.5 w-3.5" />
                36 Messy 206–495 Token Docs (Legal / Code / JSON)
              </span>
              <span className="text-[var(--ink-3)]">/</span>
              <span style={{ color: armDemo.tone }}>{armDemo.verdict}</span>
            </div>
            <h3 className="mt-2 font-architect text-2xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.85rem]">
              Chunk-Overlap Echo Hijack Ribbon
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-2)]">
              Toggle between <code className="font-mono text-xs">overlap=8</code>{" "}
              and <code className="font-mono text-xs">overlap=0</code> on a live
              sample agreement to watch duplicated boundary phrases fire echo
              feedback arcs into Chunk #2 and hijack dense retrieval.
            </p>
          </div>

          <div className="inline-flex shrink-0 flex-wrap gap-1 self-start rounded-2xl border border-[var(--line-strong)] bg-[var(--well)]/60 p-1 sm:rounded-full lg:self-end">
            {(
              [
                "ret_fixed60",
                "ret_dense_only",
                "ret_hybrid_zero_ov",
              ] as RetrievalArmKey[]
            ).map((key) => {
              const active = activeArm === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveArm(key)}
                  className={`rounded-full px-3.5 py-1.5 font-mono text-[11px] font-semibold transition ${
                    active
                      ? "bg-[var(--ink)] text-[var(--bg)]"
                      : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                  }`}
                >
                  {RETRIEVAL_ARM_DEMO[key].short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Query & Top-1 Rank Strip (Hairline open bar) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[var(--line)] py-4 font-mono text-xs">
          <div className="flex items-center gap-2.5">
            <Scissors className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
            <span className="text-[var(--ink-3)]">QUERY:</span>
            <span className="font-semibold text-[var(--ink)]">
              &ldquo;What is the maximum indemnity cap USD for Priority-1 SLA
              breaches?&rdquo;
            </span>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold"
            style={{
              color: armDemo.tone,
              backgroundColor:
                activeArm === "ret_hybrid_zero_ov"
                  ? "var(--verified-soft)"
                  : activeArm === "ret_dense_only"
                  ? "var(--amber-soft)"
                  : "var(--signal-soft)",
            }}
          >
            {armDemo.topChunkIsNeedle ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            Rank #1: {armDemo.topChunkTitle} ({armDemo.topChunkScore})
          </span>
        </div>

        {/* Live Glowing Echo-Hijack Arcs Schematic (visible in overlap=8 mode on desktop) */}
        {activeArm === "ret_dense_only" && (
          <div className="mt-4 hidden md:block" aria-hidden="true">
            <svg viewBox="0 0 960 76" className="h-16 w-full overflow-visible">
              <path
                className="ch3-echo-arc"
                d="M 270 68 C 315 24, 410 24, 455 68"
                fill="none"
                stroke="var(--signal)"
                strokeWidth={2}
              />
              <path
                className="ch3-echo-arc"
                d="M 690 68 C 645 24, 550 24, 505 68"
                fill="none"
                stroke="var(--signal)"
                strokeWidth={2}
              />
              <circle cx={480} cy={68} r={4.5} fill="var(--signal)" />
              <text
                x={480}
                y={14}
                textAnchor="middle"
                fill="var(--signal)"
                className="font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
              >
                Boundary Echo Resonance (2× Duplicated SLA Phrase → 0.94 Self-Similarity Hijack)
              </text>
            </svg>
          </div>
        )}

        {/* Open-Air Sliced Manuscript Columns (Border-top sculptural slices, zero heavy card walls) */}
        <div
          className={`mt-6 grid grid-cols-1 gap-8 ${
            armDemo.chunks.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3"
          }`}
        >
          {armDemo.chunks.map((chunk) => {
            const isRank1 = chunk.rank === 1;
            const topColor = chunk.isTruncated
              ? "var(--signal)"
              : isRank1 && chunk.isNeedle
              ? "var(--verified)"
              : isRank1 && !chunk.isNeedle
              ? "var(--signal)"
              : "var(--line-strong)";

            return (
              <div
                key={`${activeArm}-${chunk.id}`}
                className={`ch3-chunk-slice flex flex-col justify-between border-t-2 pt-5 ${
                  chunk.isTruncated ? "border-dashed opacity-70" : ""
                }`}
                style={{ borderTopColor: topColor }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 font-mono text-[10px]">
                    <span className="min-w-0 uppercase tracking-[0.14em] text-[var(--ink-3)]">
                      {chunk.label}
                    </span>
                    <span
                      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-bold"
                      style={{
                        color:
                          chunk.isNeedle && isRank1
                            ? "var(--verified)"
                            : chunk.isTruncated || (isRank1 && !chunk.isNeedle)
                            ? "var(--signal)"
                            : "var(--ink-2)",
                        backgroundColor:
                          chunk.isNeedle && isRank1
                            ? "var(--verified-soft)"
                            : chunk.isTruncated || (isRank1 && !chunk.isNeedle)
                            ? "var(--signal-soft)"
                            : "var(--well)",
                      }}
                    >
                      {chunk.tag}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2.5 font-mono text-[12px] leading-relaxed">
                    {chunk.overlapLead && (
                      <span className="inline-block rounded bg-[var(--signal-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--signal)]">
                        [ECHO OVERLAP] {chunk.overlapLead}
                      </span>
                    )}
                    <p className="text-[var(--ink)]">{chunk.text}</p>
                    {chunk.overlapTail && (
                      <span className="inline-block rounded bg-[var(--signal-soft)] px-2 py-1 text-[10.5px] font-semibold text-[var(--signal)]">
                        [ECHO OVERLAP] {chunk.overlapTail}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[var(--line)] pt-3 font-mono text-[11px]">
                  <span className="text-[var(--ink-3)]">
                    {chunk.rank ? `Retrieved Rank #${chunk.rank}` : "Not Indexed"}
                  </span>
                  <span className="font-bold tabular-nums text-[var(--ink)]">
                    score {chunk.score}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <p className="mt-8 border-l-2 border-[var(--line-strong)] pl-4 text-sm leading-relaxed text-[var(--ink-2)]">
          <strong className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink)]">
            Mechanism —{" "}
          </strong>
          {armDemo.explanation}
        </p>

        {/* De-Tabularized 36-Document Benchmark Pillars */}
        <div className="mt-12 grid grid-cols-1 gap-8 border-t border-[var(--line)] pt-8 md:grid-cols-3">
          {retrievalRows.map((row, idx) => {
            const key = row.id as RetrievalArmKey;
            const isSelected = activeArm === key;
            const isWinner = idx === 2;
            const accent = isWinner
              ? "var(--verified)"
              : idx === 1
              ? "var(--amber)"
              : "var(--signal)";
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => setActiveArm(key)}
                className={`group text-left transition ${
                  isSelected ? "opacity-100" : "opacity-65 hover:opacity-100"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em]">
                  <span className="text-[var(--ink-3)]">
                    Arm 0{idx + 1} · {String(row.details.matched_docs ?? "")}
                  </span>
                  {isWinner && (
                    <span className="font-bold text-[var(--verified)]">
                      −46.2% ECHO
                    </span>
                  )}
                </div>
                <div className="mt-1.5 font-architect text-sm font-bold text-[var(--ink)]">
                  {row.arm_label}
                </div>
                <div className="mt-3 flex items-baseline gap-7">
                  <div>
                    <div className="font-mono text-[9.5px] uppercase text-[var(--ink-3)]">
                      Needle Binding
                    </div>
                    <div
                      className="font-editorial text-3xl leading-none tabular-nums"
                      style={{ color: accent }}
                    >
                      {row.primary_metric_value.toFixed(0)}%
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[9.5px] uppercase text-[var(--ink-3)]">
                      Echo Hijack ↓
                    </div>
                    <div className="font-editorial text-3xl leading-none tabular-nums text-[var(--ink)]">
                      {row.secondary_metric_value.toFixed(2)}%
                    </div>
                  </div>
                </div>
                <div className="mt-4 h-[2px] w-full bg-[var(--line)]">
                  {isSelected && (
                    <motion.div
                      layoutId="retrieval-arm-filament"
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className="h-full w-full"
                      style={{ backgroundColor: accent }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
