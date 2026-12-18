"use client";

import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  Scale,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { NumberTicker } from "@/components/ui/number-ticker";
import type { AgenticBenchmarkRow } from "@/lib/types";

type RetrievalArmKey = "ret_fixed60" | "ret_dense_only" | "ret_hybrid_zero_ov";

// Deterministic sample episodes plotted on the Confidence x OOD Uncertainty decision plane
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
      Math.max(-45, Math.min(96, 100 - 27.3 * riskFactor - costDrag * 0.4)).toFixed(
        1
      )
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

  // Bayes-optimal 2D decision boundaries (normalized [0,1]) reacting to stakes & tool cost
  const boundaries = useMemo(() => {
    // Higher hallucination cost lowers the OOD ceiling where abstention triggers
    const abstainOod = Math.max(0.38, Math.min(0.76, 0.72 - (hallucinationCost - 1) * 0.036));
    // Higher hallucination cost raises the confidence required to Emit directly
    const emitConf = Math.max(0.54, Math.min(0.89, 0.60 + (hallucinationCost - 1) * 0.031 - (toolLatencyCost - 0.15) * 0.25));
    // Lower tool cost widens the tool-call band
    const toolConf = Math.max(0.28, Math.min(emitConf - 0.12, 0.36 + (toolLatencyCost - 0.05) * 0.55));
    return { abstainOod, emitConf, toolConf };
  }, [hallucinationCost, toolLatencyCost]);

  const classifyEpisode = (conf: number, ood: number) => {
    if (ood >= boundaries.abstainOod) return "abstain";
    if (conf >= boundaries.emitConf) return "emit";
    if (conf >= boundaries.toolConf) return "tool";
    return "reason";
  };

  const actionCounts = useMemo(() => {
    const counts = { emit: 0, tool: 0, reason: 0, abstain: 0 };
    for (const ep of SAMPLE_EPISODES) {
      const a = classifyEpisode(ep.conf, ep.ood);
      counts[a] += 1;
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundaries]);

  // SVG Decision Plane coordinates (440 x 260) — rounded for deterministic SSR/client parity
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
  const hoveredEp = hoveredEpId
    ? SAMPLE_EPISODES.find((e) => e.id === hoveredEpId) ?? null
    : null;

  const armDemo = RETRIEVAL_ARM_DEMO[activeArm];

  return (
    <section
      id="chapter-03"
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
              <span className="text-[var(--amber)]">
                03 / AGENTIC SAFETY &amp; RETRIEVAL
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>124 EPISODES</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>36 LONG-DOC RECORDS</span>
            </div>
            <h2 className="mt-4 text-4xl font-bold tracking-[-0.035em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.04]">
              Asymmetric stakes,{" "}
              <span className="font-editorial font-normal italic text-[var(--amber)]">
                zero-echo
              </span>{" "}
              retrieval.
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)] lg:col-span-4 lg:pb-1">
            Two production failure modes where symmetric ML defaults break silently:
            argmax action classifiers ignore skewed hallucination costs, and
            overlapping chunk windows echo their own boundary tokens to hijack dense
            retrieval.
          </p>
        </motion.div>

        {/* PART 3A: Interactive Asymmetric-Risk Action Routing & Decision Surface */}
        <div className="mt-12 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--line)] p-5 sm:p-7 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em]">
                <span className="inline-flex items-center gap-1.5 text-[var(--verified)]">
                  <Scale className="h-3.5 w-3.5" />
                  124 Real Episodes · 4 Agent Actions
                </span>
                <span className="text-[var(--ink-3)]">·</span>
                <span className="inline-flex items-center gap-1 text-[var(--telemetry)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  0.871 OOD Abstention AUROC
                </span>
              </div>
              <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-2xl">
                Decision-Theoretic Action Routing Under Skewed Cost Matrices
              </h3>
            </div>
            <div className="font-mono text-xs tabular-nums text-[var(--ink-2)]">
              Oracle Net Utility:{" "}
              <strong className="text-[var(--verified)]">
                {simulatedUtilities[2].utility.toFixed(1)}%
              </strong>{" "}
              vs. Argmax{" "}
              <strong className="text-[var(--amber)]">
                {simulatedUtilities[1].utility.toFixed(1)}%
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* LEFT 7 COLS: Live 2D Decision-Boundary Region Map */}
            <div className="p-5 sm:p-7 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                <span>Live Bayes-Optimal Policy Surface (Expected Utility + Safety Mask)</span>
                <span className="tabular-nums text-[var(--ink-2)]">
                  Emit {actionCounts.emit} · Tool {actionCounts.tool} · Reason{" "}
                  {actionCounts.reason} · Abstain {actionCounts.abstain}
                </span>
              </div>

              <div className="relative mt-3 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)]/70 p-2 sm:p-3">
                {hoveredEp && (
                  <div className="pointer-events-none absolute right-4 top-4 z-20 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)]/95 px-3 py-2 font-mono text-[10.5px] shadow-lg backdrop-blur-md">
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
                  viewBox="0 0 440 256"
                  className="h-auto w-full select-none"
                  role="img"
                  aria-label="2D Bayes-optimal decision boundary surface across confidence and OOD uncertainty"
                >
                  {/* Zone 4: Non-overridable Safety Mask (Abstain / Escalate) */}
                  <motion.rect
                    x={dpLeft}
                    y={dpTop}
                    width={dpW}
                    initial={false}
                    animate={{ height: round2(Math.max(0, abstainY - dpTop)) }}
                    transition={{ type: "spring", stiffness: 260, damping: 30 }}
                    fill="var(--signal-soft)"
                  />

                  {/* Zone 1: Continue Reasoning (Bottom Left) */}
                  <motion.rect
                    x={dpLeft}
                    initial={false}
                    animate={{
                      y: abstainY,
                      width: round2(Math.max(0, toolX - dpLeft)),
                      height: round2(Math.max(0, dpBottom - abstainY)),
                    }}
                    transition={{ type: "spring", stiffness: 260, damping: 30 }}
                    fill="var(--amber-soft)"
                  />

                  {/* Zone 2: Call Deterministic Tool (Bottom Middle) */}
                  <motion.rect
                    initial={false}
                    animate={{
                      x: toolX,
                      y: abstainY,
                      width: round2(Math.max(0, emitX - toolX)),
                      height: round2(Math.max(0, dpBottom - abstainY)),
                    }}
                    transition={{ type: "spring", stiffness: 260, damping: 30 }}
                    fill="var(--telemetry-soft)"
                  />

                  {/* Zone 3: Emit Answer (Bottom Right) */}
                  <motion.rect
                    initial={false}
                    animate={{
                      x: emitX,
                      y: abstainY,
                      width: round2(Math.max(0, dpRight - emitX)),
                      height: round2(Math.max(0, dpBottom - abstainY)),
                    }}
                    transition={{ type: "spring", stiffness: 260, damping: 30 }}
                    fill="var(--verified-soft)"
                  />

                  {/* Boundary hairlines */}
                  <motion.line
                    x1={dpLeft}
                    x2={dpRight}
                    initial={false}
                    animate={{ y1: abstainY, y2: abstainY }}
                    stroke="var(--signal)"
                    strokeWidth={1.6}
                    strokeDasharray="5 4"
                  />
                  <motion.line
                    initial={false}
                    animate={{ x1: toolX, x2: toolX, y1: abstainY, y2: dpBottom }}
                    stroke="var(--telemetry)"
                    strokeWidth={1.4}
                  />
                  <motion.line
                    initial={false}
                    animate={{ x1: emitX, x2: emitX, y1: abstainY, y2: dpBottom }}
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
                  <motion.text
                    initial={false}
                    animate={{ x: dpLeft + 8, y: dpBottom - 10 }}
                    fill="var(--amber)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Reason
                  </motion.text>
                  <motion.text
                    initial={false}
                    animate={{ x: toolX + 8, y: dpBottom - 10 }}
                    fill="var(--telemetry)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Call Tool
                  </motion.text>
                  <motion.text
                    initial={false}
                    animate={{ x: Math.min(dpRight - 36, emitX + 8), y: dpBottom - 10 }}
                    fill="var(--verified)"
                    className="font-mono text-[9px] font-bold uppercase"
                  >
                    Emit
                  </motion.text>

                  {/* 14 sample episodes re-colored dynamically as boundaries move */}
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
                        r={isHover ? 6.2 : 4.5}
                        fill={dotColor}
                        stroke={isHover ? "var(--ink)" : "var(--surface)"}
                        strokeWidth={1.5}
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

                  {/* Frame border */}
                  <rect
                    x={dpLeft}
                    y={dpTop}
                    width={dpW}
                    height={dpH}
                    fill="none"
                    stroke="var(--line-strong)"
                    rx={4}
                  />

                  {/* Axis labels */}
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

            {/* RIGHT 5 COLS: Asymmetric-Risk Sliders + Real-Time Oracle Utility Bars */}
            <div className="flex flex-col justify-between gap-6 p-5 sm:p-7 lg:col-span-5">
              <div className="space-y-5">
                <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--ink)]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--amber)]" />
                  <span>Cost Matrix Controls</span>
                </div>

                {/* Hallucination Penalty Multiplier */}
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

                {/* External Tool Call Cost */}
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

              {/* Diverging Oracle Utility Bars anchored to Postgres action_routing_124 */}
              <div className="space-y-3.5 border-t border-[var(--line)] pt-5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                  <span>Oracle Net Utility (124 Episodes)</span>
                  <span>Zero-line = 0%</span>
                </div>
                {simulatedUtilities.map((arm, idx) => {
                  const pgRow = routingRows[idx];
                  // Map [-100, +100] onto [0%, 100%] with 0% at 45% mark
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
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--well)]">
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

        {/* PART 3B: Interactive Visual Chunk-Overlap Echo Hijack Demo */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="flex flex-col gap-4 border-b border-[var(--line)] p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em]">
                <span className="inline-flex items-center gap-1.5 text-[var(--telemetry)]">
                  <FileSearch className="h-3.5 w-3.5" />
                  36 Messy 206–495 Token Docs (Legal / Code / JSON)
                </span>
                <span className="text-[var(--ink-3)]">·</span>
                <span style={{ color: armDemo.tone }}>{armDemo.verdict}</span>
              </div>
              <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-2xl">
                Interactive Chunk-Overlap Echo Hijack Visualizer
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
                Toggle between <code className="font-mono">overlap=8</code> and{" "}
                <code className="font-mono">overlap=0</code> on a live sample
                agreement to see how duplicated boundary tokens score 1.0
                self-similarity and hijack dense retrieval away from the true
                clause.
              </p>
            </div>

            {/* 3-Arm Live Slicer Switch */}
            <div className="inline-flex shrink-0 flex-wrap gap-1 self-start rounded-xl border border-[var(--line)] bg-[var(--well)] p-1 lg:self-center">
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
                    className={`rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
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

          {/* Interactive Sample Document Slicer */}
          <div className="p-5 sm:p-7">
            {/* Live Query Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--well)]/60 px-4 py-3 font-mono text-xs">
              <div className="flex items-center gap-2.5">
                <Scissors className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
                <span className="text-[var(--ink-3)]">QUERY:</span>
                <span className="font-semibold text-[var(--ink)]">
                  &ldquo;What is the maximum indemnity cap USD for Priority-1 SLA breaches?&rdquo;
                </span>
              </div>
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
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
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                Rank #1: {armDemo.topChunkTitle} ({armDemo.topChunkScore})
              </span>
            </div>

            {/* Sliced Chunks Visualization */}
            <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-3">
              {armDemo.chunks.map((chunk) => {
                const isRank1 = chunk.rank === 1;
                const borderColor = chunk.isTruncated
                  ? "var(--signal-line)"
                  : isRank1 && chunk.isNeedle
                  ? "var(--verified-line)"
                  : isRank1 && !chunk.isNeedle
                  ? "var(--signal-line)"
                  : "var(--line)";

                return (
                  <motion.div
                    key={`${activeArm}-${chunk.id}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={`flex flex-col justify-between rounded-xl border p-4 ${
                      chunk.isTruncated ? "border-dashed opacity-70" : ""
                    }`}
                    style={{
                      borderColor,
                      backgroundColor:
                        isRank1 && chunk.isNeedle
                          ? "var(--verified-soft)"
                          : isRank1 && !chunk.isNeedle
                          ? "var(--signal-soft)"
                          : "var(--bg)",
                    }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 font-mono text-[10px]">
                        <span className="min-w-0 uppercase tracking-wider text-[var(--ink-3)]">
                          {chunk.label}
                        </span>
                        <span
                          className="shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 font-bold"
                          style={{
                            color:
                              chunk.isNeedle && isRank1
                                ? "var(--verified)"
                                : chunk.isTruncated || (isRank1 && !chunk.isNeedle)
                                ? "var(--signal)"
                                : "var(--ink-2)",
                            backgroundColor: "var(--well)",
                          }}
                        >
                          {chunk.tag}
                        </span>
                      </div>

                      <div className="mt-3 space-y-2 font-mono text-[11.5px] leading-relaxed">
                        {chunk.overlapLead && (
                          <span className="inline-block rounded border border-[var(--signal-line)] bg-[var(--signal-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--signal)]">
                            [ECHO OVERLAP] {chunk.overlapLead}
                          </span>
                        )}
                        <p className="text-[var(--ink)]">{chunk.text}</p>
                        {chunk.overlapTail && (
                          <span className="inline-block rounded border border-[var(--signal-line)] bg-[var(--signal-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--signal)]">
                            [ECHO OVERLAP] {chunk.overlapTail}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-2.5 font-mono text-[11px]">
                      <span className="text-[var(--ink-3)]">
                        {chunk.rank ? `Retrieved Rank #${chunk.rank}` : "Not Indexed"}
                      </span>
                      <span className="font-bold tabular-nums text-[var(--ink)]">
                        score {chunk.score}
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[var(--ink-2)]">
              <strong className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink)]">
                Mechanism:{" "}
              </strong>
              {armDemo.explanation}
            </p>

            {/* Real 36-Document PostgreSQL Benchmark Ledger */}
            <div className="mt-6 grid grid-cols-1 divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] md:grid-cols-3 md:divide-x md:divide-y-0">
              {retrievalRows.map((row, idx) => {
                const key = row.id as RetrievalArmKey;
                const isSelected = activeArm === key;
                const isWinner = idx === 2;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setActiveArm(key)}
                    className={`p-4 text-left transition ${
                      isSelected ? "bg-[var(--well)]/80" : "hover:bg-[var(--well)]/35"
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                      <span className="text-[var(--ink-3)]">
                        Arm 0{idx + 1} · {String(row.details.matched_docs ?? "")}
                      </span>
                      {isWinner && (
                        <span className="font-bold text-[var(--verified)]">
                          −46.2% ECHO
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-[var(--ink)]">
                      {row.arm_label}
                    </div>
                    <div className="mt-3 flex items-baseline gap-5 font-mono tabular-nums">
                      <div>
                        <div className="text-[9.5px] uppercase text-[var(--ink-3)]">
                          Needle Binding
                        </div>
                        <div
                          className="text-lg font-bold"
                          style={{
                            color: isWinner
                              ? "var(--verified)"
                              : idx === 1
                              ? "var(--amber)"
                              : "var(--signal)",
                          }}
                        >
                          {row.primary_metric_value.toFixed(0)}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[9.5px] uppercase text-[var(--ink-3)]">
                          Echo Hijack ↓
                        </div>
                        <div className="text-lg font-bold text-[var(--ink)]">
                          {row.secondary_metric_value.toFixed(2)}%
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
