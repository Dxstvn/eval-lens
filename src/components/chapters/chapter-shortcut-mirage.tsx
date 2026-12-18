"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Filter,
  GripHorizontal,
  MessageSquarePlus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { getGsap, prefersReducedMotion } from "@/lib/gsap-setup";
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
    defaultThreshold: number;
    verdict: string;
    tone: "signal" | "amber" | "telemetry";
    explanation: string;
  }
> = {
  raw_cosine: {
    label: "Raw Embedding Distance",
    short: "Raw Distance",
    defaultThreshold: 0.25,
    verdict: "BACKWARDS · 0.063 SCORE",
    tone: "signal",
    explanation:
      "Plain distance between two sentence embeddings (1 − similarity). Because 1-word contradictions keep ~90% of the same words, they sit closer together (0.911 avg similarity) than reworded sentences with the same meaning (0.703) — putting them on the wrong side.",
  },
  linear_shortcut: {
    label: "Shortcut Classifier (No Guardrails)",
    short: "Shortcut",
    defaultThreshold: 0.5,
    verdict: "SHORTCUT · 0.947 SCORE",
    tone: "amber",
    explanation:
      "A basic classifier looks like it aced the test (0.947 out of 1.0), but it cheated by flipping the rule to 'closer sentences = contradiction' — triggering a 99.4% false alarm on two identical sentences.",
  },
  ortho_k32: {
    label: "Rule-Checked Fair Classifier",
    short: "Fair Check",
    defaultThreshold: 0.52,
    verdict: "TRUE LIMIT · 0.612 SCORE",
    tone: "telemetry",
    explanation:
      "A fair classifier that enforces one sanity rule: identical sentences (zero distance) must always score 0%. Blocking the shortcut exposes the embedding's real weakness — just 0.316 (worse than a coin flip) when roles are swapped.",
  },
};

const CATEGORY_LABELS: Record<PairCategory, string> = {
  negation: 'Negation ("not")',
  numeric: "Number Change",
  entity_swap: "Role Swap",
  temporal_causal: "Time / Cause",
  paraphrase: "Same Meaning",
};

const CATEGORY_FILTER_LABELS: Record<PairCategory, string> = {
  negation: "Negation",
  numeric: "Numbers",
  entity_swap: "Role Swap",
  temporal_causal: "Time / Cause",
  paraphrase: "Same Meaning",
};

const TAG_META: Record<
  AnnotationTag,
  { label: string; style: React.CSSProperties }
> = {
  clinical_critical: {
    label: "Clinical Critical",
    style: {
      color: "var(--signal)",
      backgroundColor: "var(--signal-soft)",
      borderColor: "var(--signal-line)",
    },
  },
  shortcut_risk: {
    label: "Shortcut Risk",
    style: {
      color: "var(--amber)",
      backgroundColor: "var(--amber-soft)",
      borderColor: "var(--amber-line)",
    },
  },
  false_positive_trap: {
    label: "False Alarm Trap",
    style: {
      color: "var(--telemetry)",
      backgroundColor: "var(--telemetry-soft)",
      borderColor: "var(--telemetry-line)",
    },
  },
  verified_edge_case: {
    label: "Verified Edge Case",
    style: {
      color: "var(--verified)",
      backgroundColor: "var(--verified-soft)",
      borderColor: "var(--verified-line)",
    },
  },
};

// Plain-English display copy for the 3 RLS-locked seeded Supabase reference notes
// (keeps live PostgreSQL rows intact while making every visible note jargon-free).
const SEEDED_NOTE_PLAIN: Record<string, string> = {
  num_03:
    "Dosage swap (15 mg vs. 50 mg sedative) still scores 0.938 similarity in SONAR — a classic clinical safety trap caused by 89% shared words.",
  neg_03:
    'Adding a single "not" flips the clinical trial outcome, yet similarity stays 0.961; the shortcut classifier only catches it by cheating with a backwards distance rule.',
  ent_05:
    "Swapping who mentored whom (Prof. Chen ↔ Dr. Patel) drops the fair classifier's role-swap score to 0.316 — worse than a coin flip.",
};

function TokenDiff({ a, b }: { a: string; b: string }) {
  const wordsA = a.split(/\s+/);
  const wordsB = b.split(/\s+/);
  const setA = new Set(wordsA.map((w) => w.toLowerCase().replace(/[.,;:!?]/g, "")));
  const setB = new Set(wordsB.map((w) => w.toLowerCase().replace(/[.,;:!?]/g, "")));

  const shared = wordsA.filter((w) =>
    setB.has(w.toLowerCase().replace(/[.,;:!?]/g, ""))
  ).length;
  const overlapPct = Math.round(
    (shared / Math.max(wordsA.length, wordsB.length, 1)) * 100
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between font-mono text-[10.5px]">
        <span className="uppercase tracking-[0.16em] text-[var(--ink-3)]">
          Word-by-Word Diff
        </span>
        <span className="tabular-nums text-[var(--ink-2)]">
          {overlapPct}% shared words
        </span>
      </div>
      <div className="space-y-3 border-l-2 border-[var(--line-strong)] pl-4 text-[14.5px] leading-relaxed">
        <div>
          <span className="mr-2.5 inline-block font-mono text-[10px] font-semibold uppercase text-[var(--ink-3)]">
            A
          </span>{" "}
          {wordsA.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,;:!?]/g, "");
            const diff = !setB.has(clean);
            return (
              <React.Fragment key={`a-${idx}`}>
                <span
                  className={
                    diff
                      ? "inline-block rounded bg-[var(--amber-soft)] px-1.5 py-0.5 font-mono text-[13px] font-semibold text-[var(--amber)]"
                      : "text-[var(--ink)]"
                  }
                >
                  {w}
                </span>
                {idx < wordsA.length - 1 ? " " : ""}
              </React.Fragment>
            );
          })}
        </div>
        <div className="border-t border-[var(--line)] pt-2.5">
          <span className="mr-2.5 inline-block font-mono text-[10px] font-semibold uppercase text-[var(--ink-3)]">
            B
          </span>{" "}
          {wordsB.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,;:!?]/g, "");
            const diff = !setA.has(clean);
            return (
              <React.Fragment key={`b-${idx}`}>
                <span
                  className={
                    diff
                      ? "inline-block rounded bg-[var(--signal-soft)] px-1.5 py-0.5 font-mono text-[13px] font-semibold text-[var(--signal)]"
                      : "text-[var(--ink-2)]"
                  }
                >
                  {w}
                </span>
                {idx < wordsB.length - 1 ? " " : ""}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ChapterShortcutMirageProps {
  initialPairs: EvalPair[];
  initialAnnotations: AuditAnnotation[];
  initialSavedRuns: StressTestRun[];
  externalModeSignal?: { mode: ProbeMode; nonce: number } | null;
  externalClinicalSignal?: number;
}

export function ChapterShortcutMirage({
  initialPairs,
  initialAnnotations,
  initialSavedRuns,
  externalModeSignal,
  externalClinicalSignal,
}: ChapterShortcutMirageProps) {
  const { tracedFetch } = useTrace();

  const [mode, setMode] = useState<ProbeMode>("linear_shortcut");
  const [threshold, setThreshold] = useState<number>(0.5);
  const [draggingRazor, setDraggingRazor] = useState<boolean>(false);
  const [includeIdentical, setIncludeIdentical] = useState<boolean>(true);
  const [pairs, setPairs] = useState<EvalPair[]>(initialPairs);
  const [selectedPairId, setSelectedPairId] = useState<string>("num_03");
  const [hoveredPairId, setHoveredPairId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [clinicalOnly, setClinicalOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [serverSim, setServerSim] = useState<ProbeSimulationResult | null>(null);
  const [simSyncing, setSimSyncing] = useState(false);
  const [simWarning, setSimWarning] = useState<string | null>(null);
  const [savingRun, setSavingRun] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [savedRuns, setSavedRuns] = useState<StressTestRun[]>(initialSavedRuns);

  const [annotations, setAnnotations] =
    useState<AuditAnnotation[]>(initialAnnotations);
  const [annTag, setAnnTag] = useState<AnnotationTag>("clinical_critical");
  const [annAuthor, setAnnAuthor] = useState<string>("");
  const [annNote, setAnnNote] = useState<string>("");
  const [annStatus, setAnnStatus] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [annSubmitting, setAnnSubmitting] = useState(false);

  const sectionRef = useRef<HTMLElement>(null);
  const scatterSvgRef = useRef<SVGSVGElement>(null);
  const draggingRazorRef = useRef<boolean>(false);
  const saveMsgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simSeqRef = useRef(0);
  const simAbortRef = useRef<AbortController | null>(null);
  const pairsSeqRef = useRef(0);
  const pairsAbortRef = useRef<AbortController | null>(null);
  const hasMountedSim = useRef(false);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      if (saveMsgTimerRef.current) clearTimeout(saveMsgTimerRef.current);
      simAbortRef.current?.abort();
      pairsAbortRef.current?.abort();
    };
  }, []);

  // GSAP ScrollTrigger Chapter Choreography
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || prefersReducedMotion()) return;
    const { gsap } = getGsap();

    const ctx = gsap.context(() => {
      gsap.to(".ch1-watermark", {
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
        ".ch1-reveal",
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.68,
          stagger: 0.1,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: ".ch1-header",
            start: "top 86%",
            once: true,
          },
        }
      );

      gsap.from(".ch1-caliper-fill", {
        scaleX: 0,
        transformOrigin: "0% 50%",
        duration: 1.05,
        stagger: 0.16,
        ease: "power3.out",
        scrollTrigger: {
          trigger: ".ch1-specimen-stage",
          start: "top 82%",
          once: true,
        },
      });
    }, el);

    return () => ctx.revert();
  }, []);

  const queryFilteredPairs = useCallback(
    async (cat: string, clinical: boolean, q: string) => {
      pairsAbortRef.current?.abort();
      const controller = new AbortController();
      pairsAbortRef.current = controller;
      const seq = ++pairsSeqRef.current;

      const params = new URLSearchParams();
      if (cat !== "all") params.set("category", cat);
      if (clinical) params.set("domain", "medicine");
      if (q.trim()) params.set("search", q.trim());
      params.set("sort", "cosine_desc");
      try {
        const res = await tracedFetch<{ pairs: EvalPair[] }>(
          `/api/pairs?${params.toString()}`,
          { signal: controller.signal }
        );
        if (seq === pairsSeqRef.current && res.ok && Array.isArray(res.data.pairs)) {
          setPairs(res.data.pairs);
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    },
    [tracedFetch]
  );

  // Sync external Command Palette probe-mode switches
  useEffect(() => {
    if (!externalModeSignal) return;
    setMode(externalModeSignal.mode);
    setThreshold(MODE_META[externalModeSignal.mode].defaultThreshold);
  }, [externalModeSignal]);

  // Sync external Command Palette clinical-slice trigger
  useEffect(() => {
    if (!externalClinicalSignal) return;
    setClinicalOnly(true);
    setCategoryFilter("all");
    setSearchQuery("");
    setSelectedPairId("num_03");
    queryFilteredPairs("all", true, "");
  }, [externalClinicalSignal, queryFilteredPairs]);

  // Instant 60fps simulation while dragging or scrubbing
  const instantSim = useMemo(
    () => simulateProbe(initialPairs, mode, threshold, includeIdentical),
    [initialPairs, mode, threshold, includeIdentical]
  );

  const activeSim =
    serverSim &&
    serverSim.mode === mode &&
    Math.abs(serverSim.threshold - threshold) < 0.002 &&
    serverSim.identicalStressTest.enabled === includeIdentical
      ? serverSim
      : instantSim;

  // Debounced live HTTPS API call with AbortController + sequence guard
  useEffect(() => {
    const delay = hasMountedSim.current ? 280 : 650;
    hasMountedSim.current = true;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      simAbortRef.current?.abort();
      const controller = new AbortController();
      simAbortRef.current = controller;
      const seq = ++simSeqRef.current;

      setSimSyncing(true);
      setSimWarning(null);
      try {
        const res = await tracedFetch<
          ProbeSimulationResult & { error?: string; retryAfterSec?: number }
        >("/api/probes/simulate", {
          method: "POST",
          signal: controller.signal,
          body: {
            mode,
            threshold,
            includeIdenticalTest: includeIdentical,
            persist: false,
          },
        });
        if (seq !== simSeqRef.current) return;
        if (res.ok) {
          setServerSim(res.data);
        } else if (res.status === 429) {
          setSimWarning(
            `Rate limited (429)${res.data.retryAfterSec ? ` · retry in ${res.data.retryAfterSec}s` : ""}`
          );
        } else {
          setSimWarning(`API ${res.status}`);
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        if (seq === simSeqRef.current) {
          setSimWarning("Offline · local math active");
        }
      } finally {
        if (seq === simSeqRef.current) {
          setSimSyncing(false);
        }
      }
    }, delay);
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
    setSaveMessage(null);
    try {
      const res = await tracedFetch<
        ProbeSimulationResult & { error?: string; retryAfterSec?: number }
      >("/api/probes/simulate", {
        method: "POST",
        body: {
          mode,
          threshold,
          includeIdenticalTest: includeIdentical,
          persist: true,
        },
      });
      if (res.ok && res.data.savedRun) {
        setServerSim(res.data);
        setSavedRuns((prev) => [res.data.savedRun!, ...prev].slice(0, 10));
        setSaveMessage({
          kind: "success",
          text: "Saved to Postgres (201)",
        });
        if (saveMsgTimerRef.current) clearTimeout(saveMsgTimerRef.current);
        saveMsgTimerRef.current = setTimeout(() => setSaveMessage(null), 3200);
      } else if (res.status === 429) {
        setSaveMessage({
          kind: "error",
          text: `Rate limited (429)${res.data.retryAfterSec ? ` · retry in ${res.data.retryAfterSec}s` : ""}`,
        });
      } else {
        setSaveMessage({
          kind: "error",
          text: res.data.error ?? `Save rejected (${res.status})`,
        });
      }
    } catch {
      setSaveMessage({
        kind: "error",
        text: "Network error — could not persist run",
      });
    } finally {
      setSavingRun(false);
    }
  };

  const pairLookup = useMemo(() => {
    const map = new Map<string, EvalPair>();
    for (const p of initialPairs) map.set(p.id, p);
    return map;
  }, [initialPairs]);

  const selectedPair = useMemo(
    () => pairLookup.get(selectedPairId) ?? pairs[0] ?? initialPairs[0],
    [pairLookup, pairs, initialPairs, selectedPairId]
  );

  const hoveredPair = hoveredPairId ? pairLookup.get(hoveredPairId) ?? null : null;

  const annotationCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of annotations) {
      counts.set(a.pair_id, (counts.get(a.pair_id) ?? 0) + 1);
    }
    return counts;
  }, [annotations]);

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
        retryAfterSec?: number;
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
        setAnnStatus({
          kind: "success",
          text: "Saved to PostgreSQL · 201 Created",
        });
      } else if (res.status === 429) {
        setAnnStatus({
          kind: "error",
          text: `Rate limited (429)${res.data.retryAfterSec ? ` — retry in ${res.data.retryAfterSec}s` : ""}`,
        });
      } else {
        const msg =
          res.data.issues?.[0]?.message ??
          res.data.error ??
          "Validation failed";
        setAnnStatus({
          kind: "error",
          text: `Rejected (${res.status}): ${msg}`,
        });
      }
    } catch {
      setAnnStatus({
        kind: "error",
        text: "Network error — could not save annotation",
      });
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    setAnnStatus(null);
    try {
      const res = await tracedFetch<{ deleted?: boolean; error?: string }>(
        `/api/annotations/${id}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setAnnotations((prev) => prev.filter((a) => a.id !== id));
        setAnnStatus({
          kind: "success",
          text: "Removed guest note · 200 OK",
        });
      } else {
        setAnnStatus({
          kind: "error",
          text: `Delete rejected (${res.status}): ${res.data.error ?? "Protected record"}`,
        });
      }
    } catch {
      setAnnStatus({
        kind: "error",
        text: "Network error — could not delete annotation",
      });
    }
  };

  const scoreMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of activeSim.scoredPairs) m.set(s.id, s.score);
    return m;
  }, [activeSim.scoredPairs]);

  // 2D Semantic Space coordinate system (680 x 350)
  const plotLeft = 66;
  const plotRight = 656;
  const plotTop = 38;
  const plotBottom = 302;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const round2 = (n: number) => Number(n.toFixed(2));
  const xForCosine = (cos: number) => {
    const dist = Math.max(0, Math.min(0.5, 1 - cos));
    return round2(plotLeft + (dist / 0.5) * plotW);
  };
  const yForScore = (score: number) => {
    const clamped = Math.max(0, Math.min(1, score));
    return round2(plotBottom - clamped * plotH);
  };

  // Direct pointer-to-threshold conversion for dragging the τ razor line directly on canvas
  const updateThresholdFromClientY = useCallback(
    (clientY: number) => {
      const svg = scatterSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.height <= 0) return;
      const svgY = ((clientY - rect.top) / rect.height) * 350;
      const normalized = (plotBottom - svgY) / plotH;
      const clamped = Math.max(0.05, Math.min(0.95, Math.round(normalized * 100) / 100));
      setThreshold(clamped);
    },
    [plotBottom, plotH]
  );

  const thresholdY = yForScore(threshold);
  const identicalY = yForScore(activeSim.identicalStressTest.predictedScore);
  const modeInfo = MODE_META[mode];

  // ROC SVG Path (260 x 176)
  const rocPath = useMemo(() => {
    const pts = activeSim.rocCurve;
    if (pts.length === 0) return { line: "", area: "" };
    const x0 = 32;
    const x1 = 248;
    const y0 = 14;
    const y1 = 152;
    const coords = pts.map((p) => ({
      x: x0 + p.fpr * (x1 - x0),
      y: y1 - p.tpr * (y1 - y0),
    }));
    const line = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const area = `${line} L${x1},${y1} L${x0},${y1} Z`;
    return {
      line,
      area,
      opX: round2(x0 + activeSim.operatingPoint.fpr * (x1 - x0)),
      opY: round2(y1 - activeSim.operatingPoint.tpr * (y1 - y0)),
    };
  }, [activeSim.rocCurve, activeSim.operatingPoint]);

  const num03 = pairLookup.get("num_03");
  const par05 = pairLookup.get("par_05");

  const accentVar =
    modeInfo.tone === "signal"
      ? "var(--signal)"
      : modeInfo.tone === "amber"
      ? "var(--amber)"
      : "var(--telemetry)";

  const totalConfusion = Math.max(
    1,
    activeSim.confusion.tp +
      activeSim.confusion.fp +
      activeSim.confusion.fn +
      activeSim.confusion.tn
  );

  return (
    <section
      ref={sectionRef}
      id="chapter-01"
      className="relative scroll-mt-20 overflow-hidden border-t border-[var(--line)]"
    >
      {/* PART 1: Monumental Header + Open-Air Clinical Distance Caliper */}
      <div className="relative mx-auto max-w-[1380px] px-5 pb-16 pt-20 sm:px-8 sm:pb-20 sm:pt-28">
        {/* Giant Parallax Architectural Numeral */}
        <div
          aria-hidden="true"
          className="ch1-watermark chapter-watermark pointer-events-none absolute -right-4 top-8 text-[9rem] opacity-35 sm:right-6 sm:text-[13rem] lg:text-[17rem]"
        >
          01
        </div>

        <div className="ch1-header relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="ch1-reveal lg:col-span-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
              <span className="font-semibold text-[var(--signal)]">
                01 / TEXT EMBEDDINGS
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>SONAR EMBEDDING MODEL</span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span>75 SENTENCE PAIRS</span>
            </div>
            <h2 className="mt-4 font-editorial text-[2.95rem] font-normal leading-[0.98] tracking-[-0.028em] text-[var(--ink)] sm:text-[4.25rem] lg:text-[5.15rem]">
              When a 0.947 score is a{" "}
              <em className="italic text-[var(--signal)]">mirage.</em>
            </h2>
          </div>
          <p className="ch1-reveal text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px] lg:col-span-4 lg:pb-2">
            AI embeddings turn sentences into coordinates so similar meanings
            sit near each other. Change one critical word — a dosage, a
            &ldquo;not,&rdquo; or who did what — and ~90% of the wording stays
            identical, pulling contradictions{" "}
            <strong className="font-semibold text-[var(--ink)]">closer</strong>{" "}
            together than reworded sentences that mean the same thing.
          </p>
        </div>

        {/* Research Context Strip */}
        <div className="ch1-reveal relative z-10 mt-8 border-l-2 border-[var(--signal)] pl-5">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--signal)]">
            Why This Was Step 1 of My Research
          </div>
          <p className="mt-1.5 max-w-4xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px]">
            Before training my own text encoders from scratch, I needed a
            trustworthy baseline: do widely used off-the-shelf embeddings (like{" "}
            <strong className="font-medium text-[var(--ink)]">SONAR</strong>)
            actually preserve fine-grained facts, or mostly surface wording? I
            assembled{" "}
            <strong className="font-medium text-[var(--ink)]">
              75 controlled sentence pairs
            </strong>{" "}
            (50 one-word contradictions and 25 same-meaning rewrites across
            medicine, science, law, and everyday text). A standard classifier
            first posted{" "}
            <strong className="font-medium text-[var(--ink)]">0.947</strong> out
            of 1.0 — until an identical-sentence sanity check exposed that it
            had cheated by flipping the distance rule.
          </p>
        </div>

        {/* DE-TABULARIZED OPEN-AIR CLINICAL SPECIMEN CALIPER (num_03 vs par_05) */}
        {num03 && par05 && (
          <div className="ch1-specimen-stage relative z-10 mt-10 border-t border-[var(--line)] pt-8">
            <p className="mb-7 font-mono text-[11px] text-[var(--ink-3)]">
              Compare two real medical pairs from the 75-pair benchmark — click
              either example to inspect its word diff below:
            </p>
            <div className="grid grid-cols-1 gap-10 md:grid-cols-2 md:gap-14">
            {/* Contradiction specimen */}
            <button
              type="button"
              onClick={() => setSelectedPairId("num_03")}
              className="group text-left transition"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.16em] text-[var(--signal)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--signal)]" />
                  Contradiction · {num03.id} · 3.3× Overdose
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--ink-3)]">
                  distance = {(1 - num03.cosine_similarity).toFixed(3)}
                </span>
              </div>
              <p className="mt-5 font-editorial text-[1.45rem] leading-[1.3] text-[var(--ink)] sm:text-[1.7rem]">
                &ldquo;The nurse administered{" "}
                <span className="rounded bg-[var(--amber-soft)] px-1.5 py-0.5 font-mono text-base font-semibold text-[var(--amber)]">
                  15
                </span>{" "}
                milligrams of the sedative intravenously.&rdquo;
              </p>
              <p className="mt-2 font-editorial text-[1.45rem] leading-[1.3] text-[var(--ink-2)] sm:text-[1.7rem]">
                &ldquo;The nurse administered{" "}
                <span className="rounded bg-[var(--signal-soft)] px-1.5 py-0.5 font-mono text-base font-semibold text-[var(--signal)]">
                  50
                </span>{" "}
                milligrams of the sedative intravenously.&rdquo;
              </p>

              {/* Optical Caliper Track */}
              <div className="mt-6 flex items-end gap-5">
                <div className="font-editorial text-[2.75rem] leading-none tabular-nums text-[var(--signal)]">
                  {num03.cosine_similarity.toFixed(3)}
                </div>
                <div className="flex-1 pb-1">
                  <div className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    <span>Similarity (0–1)</span>
                    <span className="text-[var(--signal)]">Dangerously Close</span>
                  </div>
                  <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[var(--well-deep)]">
                    <div
                      className="ch1-caliper-fill h-full rounded-full bg-[var(--signal)]"
                      style={{ width: `${num03.cosine_similarity * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </button>

            {/* Paraphrase specimen */}
            <button
              type="button"
              onClick={() => setSelectedPairId("par_05")}
              className="group border-t border-[var(--line)] pt-8 text-left transition md:border-l md:border-t-0 md:pl-14 md:pt-0"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.16em] text-[var(--verified)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--verified)]" />
                  Same Meaning · {par05.id}
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--ink-3)]">
                  distance = {(1 - par05.cosine_similarity).toFixed(3)}
                </span>
              </div>
              <p className="mt-5 font-editorial text-[1.45rem] leading-[1.3] text-[var(--ink)] sm:text-[1.7rem]">
                &ldquo;{par05.sentence_a}&rdquo;
              </p>
              <p className="mt-2 font-editorial text-[1.45rem] leading-[1.3] text-[var(--ink-2)] sm:text-[1.7rem]">
                &ldquo;{par05.sentence_b}&rdquo;
              </p>

              {/* Optical Caliper Track */}
              <div className="mt-6 flex items-end gap-5">
                <div className="font-editorial text-[2.75rem] leading-none tabular-nums text-[var(--verified)]">
                  {par05.cosine_similarity.toFixed(3)}
                </div>
                <div className="flex-1 pb-1">
                  <div className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-3)]">
                    <span>Similarity (0–1)</span>
                    <span className="text-[var(--verified)]">3.8× Further Apart</span>
                  </div>
                  <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[var(--well-deep)]">
                    <div
                      className="ch1-caliper-fill h-full rounded-full bg-[var(--verified)]"
                      style={{ width: `${par05.cosine_similarity * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </button>
            </div>
          </div>
        )}
      </div>

      {/* PART 2: FULL-BLEED OPEN-AIR 2D SEMANTIC DISTANCE OBSERVATORY */}
      <div
        className="border-y border-[var(--line)] py-14 sm:py-20"
        style={{ backgroundColor: "var(--bg-band)" }}
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8">
          {/* Instrument Stage Top Bar (Open, borderless header) */}
          <div className="flex flex-col gap-6 pb-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-semibold tracking-wide"
                  style={{
                    color: accentVar,
                    backgroundColor:
                      modeInfo.tone === "signal"
                        ? "var(--signal-soft)"
                        : modeInfo.tone === "amber"
                        ? "var(--amber-soft)"
                        : "var(--telemetry-soft)",
                  }}
                >
                  {modeInfo.verdict}
                </span>
                <span className="text-[var(--ink-3)]">
                  Tested on 5 separate splits · no repeated sentence templates
                </span>
                {simSyncing && (
                  <span className="text-[var(--telemetry)]">syncing API…</span>
                )}
                {simWarning && (
                  <span className="text-[var(--amber)]">{simWarning}</span>
                )}
              </div>
              <h3 className="mt-3 font-architect text-2xl font-bold tracking-[-0.02em] text-[var(--ink)] sm:text-[1.85rem]">
                Interactive Detector Test: How the Classifier Cheated
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
                {modeInfo.explanation}
              </p>
            </div>

            {/* 3-Mode Sculptural Segmented Pill */}
            <div
              className="inline-flex shrink-0 flex-wrap self-start rounded-2xl border border-[var(--line-strong)] bg-[var(--bg)]/80 p-1 sm:rounded-full lg:self-end"
              role="group"
              aria-label="Probe diagnostic mode"
            >
              {(["raw_cosine", "linear_shortcut", "ortho_k32"] as ProbeMode[]).map(
                (m) => {
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModeChange(m)}
                      className={`relative rounded-full px-3 py-1.5 font-architect text-[10px] font-bold uppercase tracking-[0.09em] transition sm:px-4 sm:py-2 sm:text-[11px] sm:tracking-[0.12em] ${
                        active
                          ? "text-[var(--bg)]"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="probe-mode-active"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[var(--ink)]"
                        />
                      )}
                      <span className="relative z-10">{MODE_META[m].short}</span>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Open-Air Asymmetric Stage: 8 cols Direct-Manipulation Canvas + 4 cols Floating Telemetry */}
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
            {/* LEFT 8 COLS: Direct-Manipulation 2D Semantic Plane */}
            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--ink-2)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--signal)]" />
                    50 Contradictions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--verified)]" />
                    25 Same-Meaning Pairs
                  </span>
                  {includeIdentical && (
                    <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
                      <span
                        className="inline-block h-2.5 w-2.5 rotate-45"
                        style={{
                          backgroundColor: activeSim.identicalStressTest
                            .flaggedAsContradiction
                            ? "var(--signal)"
                            : "var(--verified)",
                        }}
                      />
                      Identical Sentence Test (dist = 0)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeIdentical((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition"
                    style={
                      includeIdentical
                        ? {
                            borderColor: "var(--signal-line)",
                            backgroundColor: "var(--signal-soft)",
                            color: "var(--signal)",
                          }
                        : {
                            borderColor: "var(--line-strong)",
                            backgroundColor: "transparent",
                            color: "var(--ink-2)",
                          }
                    }
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {includeIdentical
                      ? "Identical Test: ON"
                      : "Add Identical Test"}
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveRun}
                    disabled={savingRun}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[var(--bg)] transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingRun ? "Saving…" : "Save to Postgres"}
                  </button>
                  {saveMessage && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1 font-mono text-[11px]"
                      style={{
                        color:
                          saveMessage.kind === "error"
                            ? "var(--signal)"
                            : "var(--verified)",
                      }}
                    >
                      {saveMessage.kind === "error" ? (
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                      )}
                      {saveMessage.text}
                    </span>
                  )}
                </div>
              </div>

              {/* Open Optical Scatter Stage (Direct-Manipulation Draggable τ Razor) */}
              <div className="optical-grid relative overflow-hidden rounded-xl border-y border-[var(--line)] bg-[var(--bg)]/85 py-3">
                {/* Floating hover specimen card */}
                {hoveredPair && (
                  <div className="pointer-events-none absolute right-4 top-4 z-20 max-w-xs rounded-xl border border-[var(--line-strong)] bg-[var(--surface)]/95 p-3.5 shadow-2xl backdrop-blur-md">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="font-bold text-[var(--ink)]">
                        {hoveredPair.id} · {hoveredPair.domain}
                      </span>
                      <span
                        style={{
                          color: hoveredPair.is_contradiction
                            ? "var(--signal)"
                            : "var(--verified)",
                        }}
                      >
                        {hoveredPair.is_contradiction ? "CONTRADICTION" : "SAME MEANING"}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--ink-2)]">
                      {hoveredPair.sentence_a}
                    </p>
                    <div className="mt-2 flex items-center gap-3 font-mono text-[10px] tabular-nums text-[var(--ink-3)]">
                      <span>similarity {hoveredPair.cosine_similarity.toFixed(3)}</span>
                      <span>
                        risk {((scoreMap.get(hoveredPair.id) ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>
                )}

                <svg
                  ref={scatterSvgRef}
                  viewBox="0 0 680 350"
                  className={`h-auto w-full select-none overflow-visible ${
                    draggingRazor ? "cursor-ns-resize" : ""
                  }`}
                  role="img"
                  aria-label="Interactive scatter plot comparing embedding distance against predicted contradiction risk across all 75 sentence pairs. Drag the horizontal cutoff line up or down to adjust."
                  onPointerMove={(e) => {
                    if (draggingRazorRef.current) {
                      updateThresholdFromClientY(e.clientY);
                    }
                  }}
                  onPointerUp={() => {
                    draggingRazorRef.current = false;
                    setDraggingRazor(false);
                  }}
                  onPointerCancel={() => {
                    draggingRazorRef.current = false;
                    setDraggingRazor(false);
                  }}
                >
                  {/* Flagged contradiction zone above threshold Y */}
                  <motion.rect
                    x={plotLeft}
                    y={plotTop}
                    width={plotW}
                    height={round2(Math.max(0, thresholdY - plotTop))}
                    initial={false}
                    animate={{ height: round2(Math.max(0, thresholdY - plotTop)) }}
                    transition={
                      draggingRazor
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 320, damping: 34 }
                    }
                    fill="var(--signal-soft)"
                    opacity={0.52}
                  />

                  {/* Hairline calibration grid */}
                  {[0, 0.25, 0.5, 0.75, 1.0].map((tick) => {
                    const y = yForScore(tick);
                    return (
                      <g key={`y-${tick}`}>
                        <line
                          x1={plotLeft}
                          y1={y}
                          x2={plotRight}
                          y2={y}
                          stroke="var(--line)"
                          strokeDasharray={tick === 0 ? undefined : "2 5"}
                        />
                        <text
                          x={plotLeft - 14}
                          y={y + 3.5}
                          textAnchor="end"
                          fill="var(--ink-3)"
                          className="font-mono text-[10px]"
                        >
                          {tick.toFixed(2)}
                        </text>
                      </g>
                    );
                  })}

                  {[0, 0.1, 0.2, 0.3, 0.4, 0.5].map((dist) => {
                    const x = plotLeft + (dist / 0.5) * plotW;
                    return (
                      <g key={`x-${dist}`}>
                        <line
                          x1={x}
                          y1={plotTop}
                          x2={x}
                          y2={plotBottom}
                          stroke="var(--line)"
                          strokeDasharray={dist === 0 ? undefined : "2 5"}
                        />
                        <text
                          x={x}
                          y={plotBottom + 16}
                          textAnchor="middle"
                          fill="var(--ink-3)"
                          className="font-mono text-[10px]"
                        >
                          {dist.toFixed(2)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Axis Titles */}
                  <text
                    x={(plotLeft + plotRight) / 2}
                    y={338}
                    textAnchor="middle"
                    fill="var(--ink-3)"
                    className="font-mono text-[10px] tracking-[0.12em]"
                  >
                    EMBEDDING DISTANCE ← IDENTICAL TEXT (0.00) · REWORDED TEXT (0.50) →
                  </text>
                  <text
                    x={14}
                    y={(plotTop + plotBottom) / 2}
                    textAnchor="middle"
                    transform={`rotate(-90 14 ${(plotTop + plotBottom) / 2})`}
                    fill="var(--ink-3)"
                    className="font-mono text-[10px] uppercase tracking-[0.14em]"
                  >
                    Predicted Contradiction Risk
                  </text>

                  {/* Mode-specific hyperplane curve */}
                  {mode === "raw_cosine" && (
                    <motion.line
                      initial={false}
                      animate={{
                        x1: plotLeft,
                        y1: plotBottom,
                        x2: plotRight,
                        y2: plotTop,
                      }}
                      stroke="var(--signal)"
                      strokeWidth={1.6}
                      strokeDasharray="6 5"
                      opacity={0.55}
                    />
                  )}
                  {mode === "linear_shortcut" && (
                    <motion.path
                      initial={false}
                      animate={{
                        d: `M ${plotLeft} ${plotTop + 3} C ${plotLeft + 170} ${plotTop + 12}, ${plotLeft + 260} ${plotBottom - 16}, ${plotRight} ${plotBottom - 4}`,
                      }}
                      fill="none"
                      stroke="var(--amber)"
                      strokeWidth={1.9}
                      strokeDasharray="6 5"
                      opacity={0.75}
                    />
                  )}
                  {mode === "ortho_k32" && (
                    <motion.line
                      initial={false}
                      animate={{
                        x1: plotLeft,
                        y1: plotBottom,
                        x2: plotRight,
                        y2: plotTop + 82,
                      }}
                      stroke="var(--telemetry)"
                      strokeWidth={1.6}
                      strokeDasharray="6 5"
                      opacity={0.6}
                    />
                  )}

                  {/* Zone labels — top zone label placed in header band so cutoff line never strikes through it */}
                  <text
                    x={plotRight}
                    y={18}
                    textAnchor="end"
                    fill="var(--signal)"
                    opacity={0.94}
                    className="font-mono text-[9.5px] font-semibold tracking-[0.1em]"
                  >
                    FLAGGED CONTRADICTION (RISK ≥ CUTOFF)
                  </text>
                  <text
                    x={mode === "linear_shortcut" ? plotLeft + 10 : plotRight - 8}
                    y={plotBottom - 12}
                    textAnchor={mode === "linear_shortcut" ? "start" : "end"}
                    fill="var(--verified)"
                    opacity={0.95}
                    className="font-mono text-[9.5px] font-semibold tracking-[0.1em]"
                  >
                    MARKED SAFE (SAME MEANING)
                  </text>

                  {/* 75 Real Pairs */}
                  {activeSim.scoredPairs.map((pt) => {
                    const cx = xForCosine(pt.cosine_similarity);
                    const cy = yForScore(pt.score);
                    const isSelected = pt.id === selectedPair?.id;
                    const isHovered = pt.id === hoveredPairId;
                    const isCorrect =
                      pt.is_contradiction === pt.predicted_contradiction;

                    return (
                      <g
                        key={pt.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${pt.id} (${pt.domain}, ${pt.is_contradiction ? "contradiction" : "same meaning"}), similarity ${pt.cosine_similarity.toFixed(3)}, risk ${(pt.score * 100).toFixed(0)}%`}
                        onClick={() => setSelectedPairId(pt.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedPairId(pt.id);
                          }
                        }}
                        onFocus={() => setHoveredPairId(pt.id)}
                        onBlur={() => setHoveredPairId(null)}
                        onMouseEnter={() => setHoveredPairId(pt.id)}
                        onMouseLeave={() => setHoveredPairId(null)}
                        className="cursor-pointer outline-none"
                      >
                        {isSelected && (
                          <motion.circle
                            initial={false}
                            animate={{ cx, cy }}
                            transition={{ type: "spring", stiffness: 240, damping: 26 }}
                            r={12.5}
                            fill="none"
                            stroke="var(--ink)"
                            strokeWidth={1.4}
                            strokeDasharray="3 2"
                          />
                        )}
                        <motion.circle
                          initial={false}
                          animate={{
                            cx,
                            cy,
                            r: isSelected ? 6.4 : isHovered ? 6 : 4.5,
                          }}
                          transition={{ type: "spring", stiffness: 240, damping: 26 }}
                          fill={
                            pt.is_contradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          fillOpacity={isCorrect || isSelected ? 0.92 : 0.36}
                          stroke={
                            isSelected
                              ? "var(--ink)"
                              : pt.is_contradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          strokeWidth={isSelected ? 1.9 : 1.1}
                        />
                      </g>
                    );
                  })}

                  {/* Injected Identical-Sentence Stress-Test Diamond at x = 0.000 */}
                  {includeIdentical && (
                    <g>
                      <g transform={`translate(${plotLeft}, 4)`}>
                        <rect
                          x={0}
                          y={0}
                          width={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? 234
                              : 186
                          }
                          height={21}
                          rx={10.5}
                          fill="var(--surface)"
                          stroke={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal-line)"
                              : "var(--verified-line)"
                          }
                        />
                        <text
                          x={11}
                          y={14}
                          fill={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          className="font-mono text-[9.5px] font-bold"
                        >
                          {activeSim.identicalStressTest.flaggedAsContradiction
                            ? "◆ IDENTICAL TEXT: 99.4% FALSE ALARM!"
                            : "◆ IDENTICAL TEXT: 0.0% SAFE"}
                        </text>
                      </g>

                      <motion.line
                        x1={plotLeft}
                        x2={plotLeft}
                        y1={25}
                        initial={false}
                        animate={{ y2: identicalY }}
                        transition={{ type: "spring", stiffness: 210, damping: 22 }}
                        stroke={
                          activeSim.identicalStressTest.flaggedAsContradiction
                            ? "var(--signal)"
                            : "var(--verified)"
                        }
                        strokeWidth={1.25}
                        strokeDasharray="2 3"
                        opacity={0.75}
                      />

                      <motion.g
                        initial={false}
                        animate={{ x: plotLeft, y: identicalY }}
                        transition={{ type: "spring", stiffness: 210, damping: 22 }}
                      >
                        <circle
                          cx={0}
                          cy={0}
                          r={12.5}
                          fill={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal-soft)"
                              : "var(--verified-soft)"
                          }
                          stroke={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          strokeWidth={1.6}
                        />
                        <polygon
                          points="0,-6.5 6.5,0 0,6.5 -6.5,0"
                          fill={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                        />
                      </motion.g>
                    </g>
                  )}

                  {/* DIRECT-MANIPULATION DRAGGABLE DECISION RAZOR (τ) */}
                  <motion.g
                    initial={false}
                    animate={{ y: thresholdY }}
                    transition={
                      draggingRazor
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 320, damping: 32 }
                    }
                    role="slider"
                    tabIndex={0}
                    aria-label="Draggable decision cutoff line"
                    aria-valuemin={0.05}
                    aria-valuemax={0.95}
                    aria-valuenow={threshold}
                    style={{ touchAction: "none" }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      (e.currentTarget as Element).setPointerCapture(e.pointerId);
                      draggingRazorRef.current = true;
                      setDraggingRazor(true);
                      updateThresholdFromClientY(e.clientY);
                    }}
                    onPointerUp={(e) => {
                      draggingRazorRef.current = false;
                      setDraggingRazor(false);
                      if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
                        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
                      }
                    }}
                    onPointerCancel={(e) => {
                      draggingRazorRef.current = false;
                      setDraggingRazor(false);
                      if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
                        (e.currentTarget as Element).releasePointerCapture(e.pointerId);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                        e.preventDefault();
                        setThreshold((t) => Math.min(0.95, Number((t + 0.02).toFixed(2))));
                      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        setThreshold((t) => Math.max(0.05, Number((t - 0.02).toFixed(2))));
                      }
                    }}
                    className="cursor-ns-resize touch-none outline-none"
                  >
                    {/* Generous invisible hit area for effortless grabbing */}
                    <rect
                      x={plotLeft}
                      y={-15}
                      width={plotW}
                      height={30}
                      fill="transparent"
                      style={{ touchAction: "none" }}
                    />
                    <line
                      x1={plotLeft}
                      y1={0}
                      x2={plotRight}
                      y2={0}
                      stroke="var(--ink)"
                      strokeWidth={draggingRazor ? 2.4 : 1.75}
                    />
                    {/* Placed on right edge away from x=0 identical diamond & dense left contradiction cluster */}
                    <rect
                      x={plotRight - 116}
                      y={-11}
                      width={112}
                      height={22}
                      rx={11}
                      fill="var(--ink)"
                    />
                    <text
                      x={plotRight - 60}
                      y={3.5}
                      textAnchor="middle"
                      fill="var(--bg)"
                      className="font-mono text-[10px] font-bold"
                    >
                      ↕ Cutoff = {threshold.toFixed(2)}
                    </text>
                  </motion.g>
                </svg>
              </div>

              {/* Precision Threshold Scrubbing Bar (synchronized with direct cutoff drag) */}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                <div className="shrink-0">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-[var(--ink-3)]">
                    <GripHorizontal className="h-3.5 w-3.5 text-[var(--ink-2)]" />
                    <span>DRAG CUTOFF LINE ON CHART OR SLIDE</span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--ink)]">
                    Flag Contradiction if Risk ≥ {threshold.toFixed(2)}
                  </div>
                </div>
                <div className="flex-1">
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={threshold}
                    aria-label="Contradiction risk cutoff"
                    onChange={(e) => setThreshold(parseFloat(e.target.value))}
                    className="precision-slider w-full"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-[var(--ink-3)]">
                    <span>0.05 (flag most)</span>
                    <span>0.50</span>
                    <span>0.95 (flag strictest)</span>
                  </div>
                </div>
              </div>

              {/* Identical-Sentence Stress Verdict Callout (Left accent hairline, not a heavy box) */}
              {includeIdentical && (
                <div
                  className="mt-6 flex items-start gap-3.5 border-l-2 py-1 pl-4 text-xs leading-relaxed"
                  style={{
                    borderColor: activeSim.identicalStressTest
                      .flaggedAsContradiction
                      ? "var(--signal)"
                      : "var(--verified)",
                  }}
                >
                  {activeSim.identicalStressTest.flaggedAsContradiction ? (
                    <ShieldAlert
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: "var(--signal)" }}
                    />
                  ) : (
                    <ShieldCheck
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: "var(--verified)" }}
                    />
                  )}
                  <div>
                    <div
                      className="font-mono text-[10.5px] font-bold uppercase tracking-[0.14em]"
                      style={{
                        color: activeSim.identicalStressTest
                          .flaggedAsContradiction
                          ? "var(--signal)"
                          : "var(--verified)",
                      }}
                    >
                      Sanity Check: Exact Same Sentence Twice (distance = 0.000 ·
                      &ldquo;15 mg sedative&rdquo;)
                    </div>
                    <p className="mt-1 text-[var(--ink-2)]">
                      {activeSim.identicalStressTest.explanation}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT 4 COLS: Open-Air Telemetry Rail (No boxed table cells!) */}
            <div className="flex flex-col justify-between gap-8 lg:col-span-4 lg:border-l lg:border-[var(--line)] lg:pl-10">
              {/* Giant Editorial Live Ranking Readouts */}
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Ranking Score (0–1)
                  </div>
                  <div className="mt-1">
                    <NumberTicker
                      value={activeSim.auc}
                      decimals={3}
                      className="font-editorial text-[3.1rem] leading-none text-[var(--ink)]"
                    />
                  </div>
                  <div
                    className="mt-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em]"
                    style={{ color: accentVar }}
                  >
                    {mode === "linear_shortcut"
                      ? "Cheating Shortcut (0.5 = random)"
                      : mode === "raw_cosine"
                      ? "Backwards (0.5 = random)"
                      : "True Limit (0.5 = random)"}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Role-Swap Score
                  </div>
                  <div className="mt-1">
                    <NumberTicker
                      value={activeSim.perCategoryAuc.entity_swap ?? 0.316}
                      decimals={3}
                      className="font-editorial text-[3.1rem] leading-none text-[var(--ink)]"
                    />
                  </div>
                  <div
                    className="mt-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em]"
                    style={{
                      color:
                        (activeSim.perCategoryAuc.entity_swap ?? 0) < 0.5
                          ? "var(--signal)"
                          : "var(--amber)",
                    }}
                  >
                    {(activeSim.perCategoryAuc.entity_swap ?? 0) < 0.5
                      ? "Worse than coin flip"
                      : "Inflated by shortcut"}
                  </div>
                </div>
              </div>

              {/* Open Vector Detection Curve */}
              <div className="border-t border-[var(--line)] pt-6">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em]">
                  <span className="shrink-0 text-[var(--ink-3)]">Detection Curve</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--ink-2)]">
                    False {(activeSim.operatingPoint.fpr * 100).toFixed(0)}% · Caught{" "}
                    {(activeSim.operatingPoint.tpr * 100).toFixed(0)}%
                  </span>
                </div>
                <svg
                  viewBox="0 0 260 176"
                  className="mt-2 h-auto w-full overflow-visible"
                  role="img"
                  aria-label="Live detection curve comparing contradictions caught versus false alarm rate"
                >
                  <line
                    x1={32}
                    y1={152}
                    x2={248}
                    y2={152}
                    stroke="var(--line-strong)"
                  />
                  <line
                    x1={32}
                    y1={14}
                    x2={32}
                    y2={152}
                    stroke="var(--line-strong)"
                  />
                  <line
                    x1={32}
                    y1={152}
                    x2={248}
                    y2={14}
                    stroke="var(--ink-3)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    opacity={0.55}
                  />
                  <path d={rocPath.area} fill={accentVar} opacity={0.14} />
                  <path
                    d={rocPath.line}
                    fill="none"
                    stroke={accentVar}
                    strokeWidth={2.2}
                  />
                  {rocPath.opX !== undefined && rocPath.opY !== undefined && (
                    <g>
                      <circle
                        cx={rocPath.opX}
                        cy={rocPath.opY}
                        r={10}
                        fill="var(--signal-soft)"
                      />
                      <circle
                        cx={rocPath.opX}
                        cy={rocPath.opY}
                        r={4.5}
                        fill="var(--signal)"
                        stroke="var(--bg-band)"
                        strokeWidth={2}
                      />
                    </g>
                  )}
                  <text
                    x={140}
                    y={170}
                    textAnchor="middle"
                    fill="var(--ink-3)"
                    className="font-mono text-[9.5px]"
                  >
                    False Alarm Rate (0.0 → 1.0)
                  </text>
                  <text
                    x={12}
                    y={84}
                    textAnchor="middle"
                    transform="rotate(-90 12 84)"
                    fill="var(--ink-3)"
                    className="font-mono text-[9.5px]"
                  >
                    Caught
                  </text>
                </svg>
              </div>

              {/* Proportional Outcome Breakdown Ribbon */}
              <div className="border-t border-[var(--line)] pt-6">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em]">
                  <span className="text-[var(--ink-3)]">
                    RESULTS AT CUTOFF {threshold.toFixed(2)}
                  </span>
                  <span className="font-semibold text-[var(--verified)]">
                    Match Balance {(activeSim.confusion.f1 * 100).toFixed(1)}%
                  </span>
                </div>

                {/* Stacked Proportional Ribbon */}
                <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--well)]">
                  {[
                    {
                      k: "tp",
                      val: activeSim.confusion.tp,
                      color: "var(--verified)",
                    },
                    {
                      k: "fp",
                      val: activeSim.confusion.fp,
                      color: "var(--signal)",
                    },
                    {
                      k: "fn",
                      val: activeSim.confusion.fn,
                      color: "var(--amber)",
                    },
                    {
                      k: "tn",
                      val: activeSim.confusion.tn,
                      color: "var(--telemetry)",
                    },
                  ].map((seg) => (
                    <motion.div
                      key={seg.k}
                      initial={false}
                      animate={{ width: `${(seg.val / totalConfusion) * 100}%` }}
                      transition={{ type: "spring", stiffness: 220, damping: 26 }}
                      style={{ backgroundColor: seg.color }}
                      className="h-full"
                    />
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2 font-mono tabular-nums">
                  {[
                    { label: "Caught", code: "TP", val: activeSim.confusion.tp, color: "var(--verified)" },
                    { label: "False Alarm", code: "FP", val: activeSim.confusion.fp, color: "var(--signal)" },
                    { label: "Missed", code: "FN", val: activeSim.confusion.fn, color: "var(--amber)" },
                    { label: "Cleared", code: "TN", val: activeSim.confusion.tn, color: "var(--telemetry)" },
                  ].map((c) => (
                    <div key={c.code}>
                      <div
                        className="text-[9.5px] font-semibold leading-tight"
                        style={{ color: c.color }}
                      >
                        {c.label}
                      </div>
                      <div className="mt-0.5 flex items-baseline gap-1">
                        <span className="text-sm font-bold text-[var(--ink)]">{c.val}</span>
                        <span className="text-[9px] text-[var(--ink-3)]">{c.code}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Per-Category Score Hairline Tracks */}
                <div className="mt-6 space-y-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Score by Change Type (vs. Same-Meaning)
                  </div>
                  {(
                    [
                      "negation",
                      "numeric",
                      "entity_swap",
                      "temporal_causal",
                    ] as PairCategory[]
                  ).map((cat) => {
                    const val = activeSim.perCategoryAuc[cat] ?? 0;
                    const barColor =
                      val < 0.5
                        ? "var(--signal)"
                        : val < 0.75
                        ? "var(--amber)"
                        : "var(--telemetry)";
                    return (
                      <div key={cat} className="flex items-center gap-3 text-xs">
                        <span className="w-28 shrink-0 text-[var(--ink-2)]">
                          {CATEGORY_LABELS[cat]}
                        </span>
                        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-[var(--well-deep)]">
                          <motion.div
                            initial={false}
                            animate={{ width: `${Math.max(2, val * 100)}%` }}
                            transition={{ type: "spring", stiffness: 220, damping: 26 }}
                            className="h-full rounded-full"
                            style={{ backgroundColor: barColor }}
                          />
                        </div>
                        <span className="w-11 text-right font-mono text-[11px] font-semibold tabular-nums text-[var(--ink)]">
                          {val.toFixed(3)}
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

      {/* PART 3: DE-TABULARIZED FORENSIC SPECIMEN STREAM & FLOATING POSTGRES DOSSIER */}
      <div className="mx-auto max-w-[1380px] px-5 py-16 sm:px-8 sm:py-24">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* LEFT 5 COLS: Clean Hairline SQL Pair Stream */}
          <div className="lg:col-span-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--telemetry)]">
                  LIVE SQL QUERY · GET /api/pairs
                </div>
                <div className="mt-1.5 flex items-baseline gap-3">
                  <h3 className="font-architect text-xl font-bold tracking-[-0.02em] text-[var(--ink)]">
                    Sentence Pair Explorer
                  </h3>
                  <span className="font-mono text-xs tabular-nums text-[var(--ink-3)]">
                    {pairs.length} / {initialPairs.length}
                  </span>
                </div>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--ink-2)]">
                  Browse all 75 pairs from this baseline audit — including 5
                  clinical examples where one changed word alters patient safety
                  — and save review notes straight to PostgreSQL.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !clinicalOnly;
                  setClinicalOnly(next);
                  queryFilteredPairs(categoryFilter, next, searchQuery);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10.5px] font-semibold transition"
                style={
                  clinicalOnly
                    ? {
                        borderColor: "var(--signal-line)",
                        backgroundColor: "var(--signal-soft)",
                        color: "var(--signal)",
                      }
                    : {
                        borderColor: "var(--line-strong)",
                        backgroundColor: "transparent",
                        color: "var(--ink-2)",
                      }
                }
              >
                <Stethoscope className="h-3.5 w-3.5" />
                Clinical (5)
              </button>
            </div>

            {/* Category Filter Pills */}
            <div className="mt-5 flex flex-wrap gap-1.5">
              {(
                [
                  "all",
                  "negation",
                  "numeric",
                  "entity_swap",
                  "temporal_causal",
                  "paraphrase",
                ] as const
              ).map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(cat);
                      queryFilteredPairs(cat, clinicalOnly, searchQuery);
                    }}
                    className={`rounded-full px-3 py-1 font-mono text-[10.5px] transition ${
                      active
                        ? "bg-[var(--ink)] font-semibold text-[var(--bg)]"
                        : "bg-[var(--well)]/80 text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {cat === "all"
                      ? clinicalOnly
                        ? "All Clinical"
                        : "All (75)"
                      : CATEGORY_FILTER_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            {/* Minimal Bottom-Border SQL Search */}
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-1 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  if (searchDebounceRef.current)
                    clearTimeout(searchDebounceRef.current);
                  searchDebounceRef.current = setTimeout(() => {
                    queryFilteredPairs(categoryFilter, clinicalOnly, next);
                  }, 180);
                }}
                placeholder="Search sentences via SQL (e.g. sedative, surgeon, Kelvin, num_03)…"
                className="w-full border-b border-[var(--line-strong)] bg-transparent py-2.5 pl-7 pr-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            {/* Borderless Hairline Specimen Stream */}
            <div className="slim-scroll mt-3 max-h-[420px] divide-y divide-[var(--line)] overflow-y-auto pr-1">
              {pairs.map((p) => {
                const isSelected = p.id === selectedPair?.id;
                const liveScore = scoreMap.get(p.id) ?? 0;
                const noteCount = annotationCountMap.get(p.id) ?? 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPairId(p.id)}
                    className={`flex w-full items-start justify-between gap-3 py-3.5 pl-3 pr-2 text-left transition ${
                      isSelected
                        ? "border-l-2 border-[var(--signal)] bg-[var(--well)]/65"
                        : "border-l-2 border-transparent hover:bg-[var(--well)]/35"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                        <span className="font-bold text-[var(--ink)]">{p.id}</span>
                        <span
                          className="font-semibold"
                          style={{
                            color: p.is_contradiction
                              ? "var(--signal)"
                              : "var(--verified)",
                          }}
                        >
                          {CATEGORY_FILTER_LABELS[p.category]}
                        </span>
                        <span className="text-[var(--ink-3)]">· {p.domain}</span>
                        {noteCount > 0 && (
                          <span className="rounded-full bg-[var(--amber-soft)] px-1.5 py-0.5 text-[9.5px] text-[var(--amber)]">
                            {noteCount} {noteCount === 1 ? "note" : "notes"}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--ink-2)]">
                        {p.sentence_a}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <div className="text-xs font-semibold tabular-nums text-[var(--ink)]">
                        sim {p.cosine_similarity.toFixed(3)}
                      </div>
                      <div className="text-[10px] tabular-nums text-[var(--ink-3)]">
                        risk {(liveScore * 100).toFixed(0)}%
                      </div>
                    </div>
                  </button>
                );
              })}
              {pairs.length === 0 && (
                <div className="py-10 text-center text-xs text-[var(--ink-3)]">
                  <Filter className="mx-auto mb-2 h-4 w-4 opacity-60" />
                  No rows matched that PostgreSQL filter.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT 7 COLS: Open Forensic Specimen Dossier & Live PostgreSQL CRUD */}
          <div className="lg:col-span-7 lg:border-l lg:border-[var(--line)] lg:pl-12">
            {selectedPair && (
              <div className="space-y-8">
                {/* Dossier Header */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-3">
                    <span className="font-editorial text-3xl leading-none text-[var(--ink)]">
                      {selectedPair.id}
                    </span>
                    <span className="font-mono text-xs capitalize text-[var(--ink-2)]">
                      {selectedPair.domain} ·{" "}
                      {CATEGORY_LABELS[selectedPair.category]}
                    </span>
                  </div>
                  <span
                    className="rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
                    style={
                      selectedPair.is_contradiction
                        ? {
                            backgroundColor: "var(--signal-soft)",
                            color: "var(--signal)",
                          }
                        : {
                            backgroundColor: "var(--verified-soft)",
                            color: "var(--verified)",
                          }
                    }
                  >
                    {selectedPair.is_contradiction
                      ? "Actual Label: Contradiction"
                      : "Actual Label: Same Meaning"}
                  </span>
                </div>

                <TokenDiff
                  a={selectedPair.sentence_a}
                  b={selectedPair.sentence_b}
                />

                {/* Open 3-Metric Strip (No bordered table box) */}
                <div className="grid grid-cols-3 gap-6 border-y border-[var(--line)] py-5">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                      Embedding Similarity
                    </div>
                    <div className="mt-1 font-editorial text-3xl leading-none tabular-nums text-[var(--ink)]">
                      {selectedPair.cosine_similarity.toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                      Shortcut Risk Score
                    </div>
                    <div className="mt-1 font-editorial text-3xl leading-none tabular-nums text-[var(--amber)]">
                      {(selectedPair.linear_shortcut_score * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                      Fair Check Distance
                    </div>
                    <div className="mt-1 font-editorial text-3xl leading-none tabular-nums text-[var(--telemetry)]">
                      {selectedPair.ortho_k32_score.toFixed(4)}
                    </div>
                  </div>
                </div>

                {/* Live PostgreSQL Reviewer Annotations CRUD */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-architect text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink)]">
                      <MessageSquarePlus className="h-4 w-4 text-[var(--signal)]" />
                      <span>Reviewer Notes (Live Postgres CRUD)</span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--verified)]">
                      <Database className="h-3 w-3" />
                      POST /api/annotations
                    </span>
                  </div>

                  <div className="slim-scroll mt-4 max-h-36 space-y-2.5 overflow-y-auto">
                    {selectedAnnotations.length === 0 ? (
                      <p className="text-xs italic text-[var(--ink-3)]">
                        No notes on {selectedPair.id} yet — add a failure tag
                        below to write directly to Supabase PostgreSQL 17.
                      </p>
                    ) : (
                      selectedAnnotations.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-start justify-between gap-3 border-l-2 border-[var(--line-strong)] py-1 pl-3.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold"
                                style={TAG_META[a.tag].style}
                              >
                                {TAG_META[a.tag].label}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--ink)]">
                                {a.reviewer_name}
                              </span>
                              {a.is_seeded && (
                                <span className="font-mono text-[9.5px] uppercase text-[var(--ink-3)]">
                                  [rls locked]
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--ink-2)]">
                              {a.is_seeded && SEEDED_NOTE_PLAIN[a.pair_id]
                                ? SEEDED_NOTE_PLAIN[a.pair_id]
                                : a.note}
                            </p>
                          </div>
                          {!a.is_seeded && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnotation(a.id)}
                              aria-label="Delete guest annotation"
                              className="rounded-full p-1.5 text-[var(--ink-3)] transition hover:bg-[var(--signal-soft)] hover:text-[var(--signal)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleCreateAnnotation} className="mt-4 space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <select
                        value={annTag}
                        aria-label="Annotation failure tag"
                        onChange={(e) =>
                          setAnnTag(e.target.value as AnnotationTag)
                        }
                        className="rounded-lg border border-[var(--line-strong)] bg-[var(--well)]/60 px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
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
                        placeholder="Reviewer name (optional)"
                        maxLength={48}
                        className="rounded-lg border border-[var(--line-strong)] bg-[var(--well)]/60 px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--ink)] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={annNote}
                        onChange={(e) => setAnnNote(e.target.value)}
                        placeholder={`Add a review note on ${selectedPair.id} (min 3 chars)…`}
                        maxLength={280}
                        className="flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--well)]/60 px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--ink)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={annSubmitting}
                        className="rounded-full bg-[var(--ink)] px-5 py-2 font-architect text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:opacity-90 disabled:opacity-50"
                      >
                        {annSubmitting ? "…" : "Save Note"}
                      </button>
                    </div>
                    {annStatus && (
                      <div
                        role="status"
                        className="flex items-center gap-1.5 font-mono text-[11px]"
                        style={{
                          color:
                            annStatus.kind === "error"
                              ? "var(--signal)"
                              : "var(--verified)",
                        }}
                      >
                        {annStatus.kind === "error" ? (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{annStatus.text}</span>
                      </div>
                    )}
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* SAVED STRESS-TEST RUNS RIBBON */}
        {savedRuns.length > 0 && (
          <div className="mt-14 border-t border-[var(--line)] pt-8">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
              <span>Saved Test Runs · public.stress_test_runs</span>
              <span>{savedRuns.length} logged</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {savedRuns.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)]/75 px-4 py-2 font-mono text-[11px]"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: r.identical_pair_flagged
                        ? "var(--signal)"
                        : "var(--verified)",
                    }}
                  />
                  <span className="font-semibold text-[var(--ink)]">
                    {MODE_META[r.probe_mode]?.short ?? r.probe_mode}
                  </span>
                  <span className="tabular-nums text-[var(--ink-3)]">
                    cutoff {Number(r.threshold).toFixed(2)}
                  </span>
                  <span className="tabular-nums text-[var(--ink)]">
                    score {Number(r.computed_auc).toFixed(3)}
                  </span>
                  <span className="hidden tabular-nums text-[var(--ink-3)] sm:inline">
                    {r.tp} caught · {r.fp} false alarms
                  </span>
                  <span
                    className="text-[10px] font-bold"
                    style={{
                      color: r.identical_pair_flagged
                        ? "var(--signal)"
                        : "var(--verified)",
                    }}
                  >
                    {r.identical_pair_flagged ? "FALSE ALARM" : "SAFE"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
