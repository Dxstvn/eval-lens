"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Filter,
  MessageSquarePlus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
} from "lucide-react";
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
    label: "Raw Cosine Distance",
    short: "Raw Cosine",
    defaultThreshold: 0.25,
    verdict: "INVERTED · 0.063 AUC",
    tone: "signal",
    explanation:
      "Zero-parameter cosine distance (1 − cos). Minimal 1-word contradictions share ~90% of surface tokens, placing them closer (0.911 mean cos) than true paraphrases (0.703).",
  },
  linear_shortcut: {
    label: "Unconstrained Linear Probe",
    short: "Linear Mirage",
    defaultThreshold: 0.5,
    verdict: "SHORTCUT · 0.947 AUC",
    tone: "amber",
    explanation:
      "Logistic regression on |eₐ − eᵦ| appears to solve the task (0.947 AUC) solely by inverting its weights ('smaller distance = contradiction') — flagging identical sentences at 99.4%.",
  },
  ortho_k32: {
    label: "Sign-Constrained Probe (k=32)",
    short: "Fair Probe",
    defaultThreshold: 0.52,
    verdict: "FAIR CEILING · 0.612 AUC",
    tone: "telemetry",
    explanation:
      "Orthonormal subspace projection ||P(eₐ − eᵦ)||₂ enforces positive slope: zero distance strictly scores 0.0%. Blocks the shortcut and exposes 0.316 entity/role-swap blindness.",
  },
};

const CATEGORY_LABELS: Record<PairCategory, string> = {
  negation: "Negation",
  numeric: "Numeric Swap",
  entity_swap: "Entity / Role Swap",
  temporal_causal: "Temporal / Causal",
  paraphrase: "Paraphrase",
};

const CATEGORY_FILTER_LABELS: Record<PairCategory, string> = {
  negation: "Negation",
  numeric: "Numeric",
  entity_swap: "Role Swap",
  temporal_causal: "Temporal",
  paraphrase: "Paraphrase",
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
    label: "False Positive Trap",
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
    <div className="space-y-2.5">
      <div className="flex items-center justify-between font-mono text-[11px]">
        <span className="uppercase tracking-[0.14em] text-[var(--ink-3)]">
          Token-Level Surface Diff
        </span>
        <span className="rounded border border-[var(--line)] bg-[var(--well)] px-2 py-0.5 tabular-nums text-[var(--ink-2)]">
          {overlapPct}% lexical overlap
        </span>
      </div>
      <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--well)]/60 text-[13px] leading-relaxed">
        <div className="px-3.5 py-2.5">
          <span className="mr-2.5 inline-block w-4 font-mono text-[10px] font-bold text-[var(--ink-3)]">
            A
          </span>
          {wordsA.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,;:!?]/g, "");
            const diff = !setB.has(clean);
            return (
              <span
                key={`a-${idx}`}
                className={
                  diff
                    ? "mr-1 inline-block rounded bg-[var(--amber-soft)] px-1 py-0.5 font-semibold text-[var(--amber)]"
                    : "mr-1 text-[var(--ink)]"
                }
              >
                {w}
              </span>
            );
          })}
        </div>
        <div className="px-3.5 py-2.5">
          <span className="mr-2.5 inline-block w-4 font-mono text-[10px] font-bold text-[var(--ink-3)]">
            B
          </span>
          {wordsB.map((w, idx) => {
            const clean = w.toLowerCase().replace(/[.,;:!?]/g, "");
            const diff = !setA.has(clean);
            return (
              <span
                key={`b-${idx}`}
                className={
                  diff
                    ? "mr-1 inline-block rounded bg-[var(--signal-soft)] px-1 py-0.5 font-semibold text-[var(--signal)]"
                    : "mr-1 text-[var(--ink)]"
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
      simAbortRef.current?.abort();
      pairsAbortRef.current?.abort();
    };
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

  // Instant 60fps simulation while scrubbing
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

  // Debounced live HTTPS API call on interactive state change with AbortController + sequence guard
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
          text: "Persisted to Postgres (201)",
        });
        setTimeout(() => setSaveMessage(null), 3200);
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
    () =>
      pairLookup.get(selectedPairId) ??
      pairs[0] ??
      initialPairs[0],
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

  // 2D Semantic Space coordinate system (680 x 342) with clear left axis margin & top callout lane
  const plotLeft = 66;
  const plotRight = 652;
  const plotTop = 36;
  const plotBottom = 296;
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

  // Real clinical specimen opener pairs
  const num03 = pairLookup.get("num_03");
  const par05 = pairLookup.get("par_05");

  const accentVar =
    modeInfo.tone === "signal"
      ? "var(--signal)"
      : modeInfo.tone === "amber"
      ? "var(--amber)"
      : "var(--telemetry)";

  return (
    <section
      id="chapter-01"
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
              <span className="text-[var(--signal)]">01 / EMBEDDING GEOMETRY</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>SONAR-200 FROZEN 1024-D</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>75 EXACT PAIRS</span>
            </div>
            <h2 className="mt-4 text-4xl font-bold tracking-[-0.035em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.04]">
              When 0.947 AUC is a{" "}
              <span className="font-editorial font-normal italic text-[var(--signal)]">
                mirage.
              </span>
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-2)] lg:col-span-4 lg:pb-1">
            Minimal contradictions change one decisive token — a negation, dosage,
            or role — while keeping 90% of the sentence identical. In frozen
            sentence embeddings, contradictions cluster{" "}
            <strong className="font-semibold text-[var(--ink)]">closer</strong>{" "}
            than true paraphrases (Cohen&apos;s <em>d</em> = −2.31).
          </p>
        </motion.div>

        {/* Typographic Clinical Specimen Opener (num_03 vs par_05) */}
        {num03 && par05 && (
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.5, delay: 0.06 }}
            className="mt-12 grid grid-cols-1 divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] md:grid-cols-2 md:divide-x md:divide-y-0"
          >
            {/* Contradiction specimen */}
            <button
              type="button"
              onClick={() => setSelectedPairId("num_03")}
              className="group p-6 text-left transition hover:bg-[var(--well)]/40 sm:p-7"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.14em] text-[var(--signal)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--signal)]" />
                  Contradiction · {num03.id} (3.3× Overdose)
                </span>
                <span className="tabular-nums text-[var(--ink-3)]">
                  dist = {(1 - num03.cosine_similarity).toFixed(3)}
                </span>
              </div>
              <p className="mt-4 text-[15px] leading-relaxed text-[var(--ink)]">
                &ldquo;The nurse administered{" "}
                <span className="rounded bg-[var(--amber-soft)] px-1.5 py-0.5 font-mono text-sm font-semibold text-[var(--amber)]">
                  15
                </span>{" "}
                milligrams of the sedative intravenously.&rdquo;
              </p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--ink-2)]">
                &ldquo;The nurse administered{" "}
                <span className="rounded bg-[var(--signal-soft)] px-1.5 py-0.5 font-mono text-sm font-semibold text-[var(--signal)]">
                  50
                </span>{" "}
                milligrams of the sedative intravenously.&rdquo;
              </p>
              <div className="mt-5 flex items-center gap-4">
                <div className="font-mono text-2xl font-bold tabular-nums text-[var(--signal)]">
                  {num03.cosine_similarity.toFixed(3)}
                </div>
                <div className="flex-1">
                  <div className="flex justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                    <span>SONAR Cosine Similarity</span>
                    <span>Dangerously Close</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--well-deep)]">
                    <div
                      className="h-full rounded-full bg-[var(--signal)]"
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
              className="group p-6 text-left transition hover:bg-[var(--well)]/40 sm:p-7"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.14em] text-[var(--verified)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--verified)]" />
                  True Paraphrase · {par05.id} (Identical Meaning)
                </span>
                <span className="tabular-nums text-[var(--ink-3)]">
                  dist = {(1 - par05.cosine_similarity).toFixed(3)}
                </span>
              </div>
              <p className="mt-4 text-[15px] leading-relaxed text-[var(--ink)]">
                &ldquo;{par05.sentence_a}&rdquo;
              </p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--ink-2)]">
                &ldquo;{par05.sentence_b}&rdquo;
              </p>
              <div className="mt-5 flex items-center gap-4">
                <div className="font-mono text-2xl font-bold tabular-nums text-[var(--verified)]">
                  {par05.cosine_similarity.toFixed(3)}
                </div>
                <div className="flex-1">
                  <div className="flex justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                    <span>SONAR Cosine Similarity</span>
                    <span>3.8× Further Apart</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--well-deep)]">
                    <div
                      className="h-full rounded-full bg-[var(--verified)]"
                      style={{ width: `${par05.cosine_similarity * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </button>
          </motion.div>
        )}

        {/* HERO INTERACTIVE STAGE: 2D Semantic Space & Hyperplane Inversion Explorer */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {/* Instrument Control Header */}
          <div className="flex flex-col gap-5 border-b border-[var(--line)] p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
                <span
                  className="rounded px-2 py-0.5 font-semibold tracking-wide"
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
                  5-fold StratifiedGroupKFold · 0 template leakage
                </span>
                {simSyncing && (
                  <span className="text-[var(--telemetry)]">syncing API…</span>
                )}
                {simWarning && (
                  <span className="text-[var(--amber)]">{simWarning}</span>
                )}
              </div>
              <h3 className="mt-2.5 text-xl font-semibold tracking-[-0.02em] text-[var(--ink)] sm:text-2xl">
                2D Semantic Distance Plane &amp; Hyperplane Inversion Explorer
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
                {modeInfo.explanation}
              </p>
            </div>

            {/* 3-Mode Precision Segmented Switch */}
            <div className="inline-flex shrink-0 self-start rounded-xl border border-[var(--line)] bg-[var(--well)] p-1 lg:self-center">
              {(["raw_cosine", "linear_shortcut", "ortho_k32"] as ProbeMode[]).map(
                (m) => {
                  const active = mode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModeChange(m)}
                      className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? "text-[var(--bg)]"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="probe-mode-active"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-[var(--ink)]"
                        />
                      )}
                      <span className="relative z-10">{MODE_META[m].short}</span>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* Stage Grid: Left 8 cols = 2D Semantic Space | Right 4 cols = ROC + Confusion + Breakdown */}
          <div className="grid grid-cols-1 divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* LEFT 8 COLS: Interactive 2D Semantic Space */}
            <div className="p-5 sm:p-7 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--ink-2)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--signal)]" />
                    50 Contradictions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--verified)]" />
                    25 Paraphrases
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
                      Identical Text (dist = 0)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIncludeIdentical((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition"
                    style={
                      includeIdentical
                        ? {
                            borderColor: "var(--signal-line)",
                            backgroundColor: "var(--signal-soft)",
                            color: "var(--signal)",
                          }
                        : {
                            borderColor: "var(--line)",
                            backgroundColor: "transparent",
                            color: "var(--ink-2)",
                          }
                    }
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {includeIdentical
                      ? "Identical Pair Active"
                      : "Inject Identical Pair"}
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveRun}
                    disabled={savingRun}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink)] px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--bg)] transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingRun ? "Saving…" : "Save to PG 17"}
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

              {/* 2D Interactive SVG Scatter Stage */}
              <div className="optical-grid relative mt-4 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)]/70 p-2 sm:p-3">
                {/* Floating hover readout */}
                {hoveredPair && (
                  <div className="pointer-events-none absolute right-4 top-4 z-20 max-w-xs rounded-xl border border-[var(--line-strong)] bg-[var(--surface)]/95 p-3 shadow-xl backdrop-blur-md">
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
                        {hoveredPair.is_contradiction ? "CONTRADICTION" : "PARAPHRASE"}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[var(--ink-2)]">
                      {hoveredPair.sentence_a}
                    </p>
                    <div className="mt-2 flex items-center gap-3 font-mono text-[10px] tabular-nums text-[var(--ink-3)]">
                      <span>cos {hoveredPair.cosine_similarity.toFixed(3)}</span>
                      <span>
                        score {(scoreMap.get(hoveredPair.id) ?? 0).toFixed(3)}
                      </span>
                    </div>
                  </div>
                )}

                <svg
                  viewBox="0 0 680 342"
                  className="h-auto w-full select-none overflow-visible"
                  role="img"
                  aria-label="2D semantic distance vs probe score scatter plot of all 75 sentence pairs"
                >
                  {/* Flagged contradiction zone above threshold Y */}
                  <motion.rect
                    x={plotLeft}
                    y={plotTop}
                    width={plotW}
                    animate={{ height: round2(Math.max(0, thresholdY - plotTop)) }}
                    transition={{ type: "spring", stiffness: 280, damping: 32 }}
                    fill="var(--signal-soft)"
                    opacity={0.55}
                  />

                  {/* Subtle horizontal & vertical grid lines */}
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
                          strokeDasharray={tick === 0 ? undefined : "2 4"}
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
                          strokeDasharray={dist === 0 ? undefined : "2 4"}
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
                    y={332}
                    textAnchor="middle"
                    fill="var(--ink-3)"
                    className="font-mono text-[10px] tracking-[0.12em]"
                  >
                    SURFACE COSINE DISTANCE (1 − cos)  ← IDENTICAL (0.00) · LEXICAL REWRITE (0.50) →
                  </text>
                  <text
                    x={14}
                    y={(plotTop + plotBottom) / 2}
                    textAnchor="middle"
                    transform={`rotate(-90 14 ${(plotTop + plotBottom) / 2})`}
                    fill="var(--ink-3)"
                    className="font-mono text-[10px] uppercase tracking-[0.14em]"
                  >
                    Probe Contradiction Score
                  </text>

                  {/* Mode-specific hyperplane / slope intuition line */}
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
                      strokeWidth={1.5}
                      strokeDasharray="6 5"
                      opacity={0.5}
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
                      strokeWidth={1.8}
                      strokeDasharray="6 5"
                      opacity={0.7}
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
                      strokeWidth={1.5}
                      strokeDasharray="6 5"
                      opacity={0.55}
                    />
                  )}

                  {/* Zone labels — positioned cleanly clear of data clusters */}
                  <text
                    x={plotRight - 8}
                    y={plotTop + 16}
                    textAnchor="end"
                    fill="var(--signal)"
                    opacity={0.9}
                    className="font-mono text-[9.5px] font-semibold tracking-[0.1em]"
                  >
                    PREDICTED CONTRADICTION (SCORE ≥ τ)
                  </text>
                  <text
                    x={mode === "linear_shortcut" ? plotLeft + 10 : plotRight - 8}
                    y={plotBottom - 12}
                    textAnchor={mode === "linear_shortcut" ? "start" : "end"}
                    fill="var(--verified)"
                    opacity={0.95}
                    className="font-mono text-[9.5px] font-semibold tracking-[0.1em]"
                  >
                    PREDICTED SAFE / PARAPHRASE
                  </text>

                  {/* 75 Real Pairs plotted with spring physics */}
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
                        aria-label={`${pt.id} (${pt.domain}, ${pt.is_contradiction ? "contradiction" : "paraphrase"}), cosine ${pt.cosine_similarity.toFixed(3)}, score ${pt.score.toFixed(3)}`}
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
                            r={12}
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
                            r: isSelected ? 6.2 : isHovered ? 5.8 : 4.4,
                          }}
                          transition={{ type: "spring", stiffness: 240, damping: 26 }}
                          fill={
                            pt.is_contradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          fillOpacity={isCorrect || isSelected ? 0.92 : 0.38}
                          stroke={
                            isSelected
                              ? "var(--ink)"
                              : pt.is_contradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          strokeWidth={isSelected ? 1.8 : 1.1}
                        />
                      </g>
                    );
                  })}

                  {/* Injected Identical-Sentence Stress-Test Diamond at x = 0.000 */}
                  {includeIdentical && (
                    <g>
                      {/* Clean top-lane callout banner so top-left contradiction dots remain 100% unobstructed */}
                      <g transform={`translate(${plotLeft}, 4)`}>
                        <rect
                          x={0}
                          y={0}
                          width={184}
                          height={20}
                          rx={5}
                          fill="var(--surface)"
                          stroke={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal-line)"
                              : "var(--verified-line)"
                          }
                        />
                        <text
                          x={9}
                          y={13.5}
                          fill={
                            activeSim.identicalStressTest.flaggedAsContradiction
                              ? "var(--signal)"
                              : "var(--verified)"
                          }
                          className="font-mono text-[9.5px] font-bold"
                        >
                          {activeSim.identicalStressTest.flaggedAsContradiction
                            ? "◆ IDENTICAL TEXT: 99.4% FP!"
                            : "◆ IDENTICAL TEXT: 0.0% SAFE"}
                        </text>
                      </g>

                      {/* Dashed leader stem from top banner to live diamond at x=0 */}
                      <motion.line
                        x1={plotLeft}
                        x2={plotLeft}
                        y1={24}
                        initial={false}
                        animate={{ y2: identicalY }}
                        transition={{ type: "spring", stiffness: 210, damping: 22 }}
                        stroke={
                          activeSim.identicalStressTest.flaggedAsContradiction
                            ? "var(--signal)"
                            : "var(--verified)"
                        }
                        strokeWidth={1.2}
                        strokeDasharray="2 3"
                        opacity={0.7}
                      />

                      <motion.g
                        initial={false}
                        animate={{ x: plotLeft, y: identicalY }}
                        transition={{ type: "spring", stiffness: 210, damping: 22 }}
                      >
                        <circle
                          cx={0}
                          cy={0}
                          r={12}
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

                  {/* Horizontal Decision Boundary Razor Line (τ) */}
                  <motion.g
                    initial={false}
                    animate={{ y: thresholdY }}
                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
                  >
                    <line
                      x1={plotLeft}
                      y1={0}
                      x2={plotRight}
                      y2={0}
                      stroke="var(--ink)"
                      strokeWidth={1.8}
                    />
                    <rect
                      x={plotLeft + 4}
                      y={-10}
                      width={62}
                      height={20}
                      rx={5}
                      fill="var(--ink)"
                    />
                    <text
                      x={plotLeft + 35}
                      y={3.5}
                      textAnchor="middle"
                      fill="var(--bg)"
                      className="font-mono text-[10px] font-bold"
                    >
                      τ = {threshold.toFixed(2)}
                    </text>
                  </motion.g>
                </svg>
              </div>

              {/* Precision Decision Threshold Scrubber */}
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--well)]/60 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-5">
                <div className="shrink-0">
                  <div className="font-mono text-[10px] tracking-[0.14em] text-[var(--ink-3)]">
                    DECISION THRESHOLD (<span className="normal-case">τ</span>)
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
                    Predict Contradiction if Score ≥ {threshold.toFixed(2)}
                  </div>
                </div>
                <div className="flex-1">
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={threshold}
                    aria-label="Decision threshold tau"
                    onChange={(e) => setThreshold(parseFloat(e.target.value))}
                    className="precision-slider w-full"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[var(--ink-3)]">
                    <span>0.05 (permissive)</span>
                    <span>0.50</span>
                    <span>0.95 (strict)</span>
                  </div>
                </div>
              </div>

              {/* Identical-Sentence Stress Verdict Banner */}
              {includeIdentical && (
                <div
                  className="mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs leading-relaxed"
                  style={
                    activeSim.identicalStressTest.flaggedAsContradiction
                      ? {
                          borderColor: "var(--signal-line)",
                          backgroundColor: "var(--signal-soft)",
                          color: "var(--ink)",
                        }
                      : {
                          borderColor: "var(--verified-line)",
                          backgroundColor: "var(--verified-soft)",
                          color: "var(--ink)",
                        }
                  }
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
                      className="font-mono text-[11px] font-bold uppercase tracking-wider"
                      style={{
                        color: activeSim.identicalStressTest.flaggedAsContradiction
                          ? "var(--signal)"
                          : "var(--verified)",
                      }}
                    >
                      Identical-Sentence Stress Test (dist = 0.000 · &ldquo;15 mg sedative&rdquo; vs. exact copy)
                    </div>
                    <p className="mt-1 text-[var(--ink-2)]">
                      {activeSim.identicalStressTest.explanation}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT 4 COLS: Live Telemetry, Custom ROC SVG, Confusion Matrix, Category AUC */}
            <div className="flex flex-col justify-between divide-y divide-[var(--line)] lg:col-span-4">
              {/* Headline Live Metrics */}
              <div className="grid grid-cols-2 divide-x divide-[var(--line)]">
                <div className="p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Overall ROC-AUC
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <NumberTicker
                      value={activeSim.auc}
                      decimals={3}
                      className="font-mono text-3xl font-bold"
                    />
                  </div>
                  <div
                    className="mt-1 font-mono text-[10px] font-semibold uppercase"
                    style={{ color: accentVar }}
                  >
                    {mode === "linear_shortcut"
                      ? "Shortcut Mirage"
                      : mode === "raw_cosine"
                      ? "Inverted Geometry"
                      : "True Semantic Ceiling"}
                  </div>
                </div>
                <div className="p-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Role-Swap AUC
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <NumberTicker
                      value={activeSim.perCategoryAuc.entity_swap ?? 0.316}
                      decimals={3}
                      className="font-mono text-3xl font-bold"
                    />
                  </div>
                  <div
                    className="mt-1 font-mono text-[10px] font-semibold uppercase"
                    style={{
                      color:
                        (activeSim.perCategoryAuc.entity_swap ?? 0) < 0.5
                          ? "var(--signal)"
                          : "var(--amber)",
                    }}
                  >
                    {(activeSim.perCategoryAuc.entity_swap ?? 0) < 0.5
                      ? "Worse than coin flip"
                      : "Shortcut-inflated"}
                  </div>
                </div>
              </div>

              {/* Custom Vector ROC Curve */}
              <div className="p-5">
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em]">
                  <span className="text-[var(--ink-3)]">Live ROC Curve</span>
                  <span className="tabular-nums text-[var(--ink-2)]">
                    FPR {(activeSim.operatingPoint.fpr * 100).toFixed(0)}% · TPR{" "}
                    {(activeSim.operatingPoint.tpr * 100).toFixed(0)}%
                  </span>
                </div>
                <svg
                  viewBox="0 0 260 176"
                  className="mt-2 h-auto w-full overflow-visible"
                  role="img"
                  aria-label="Live ROC curve and threshold operating point"
                >
                  <rect
                    x={32}
                    y={14}
                    width={216}
                    height={138}
                    fill="var(--well)"
                    opacity={0.45}
                    rx={6}
                  />
                  {/* Diagonal chance line */}
                  <line
                    x1={32}
                    y1={152}
                    x2={248}
                    y2={14}
                    stroke="var(--ink-3)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    opacity={0.6}
                  />
                  {/* ROC filled area */}
                  <path
                    d={rocPath.area}
                    fill={accentVar}
                    opacity={0.14}
                  />
                  {/* ROC curve */}
                  <path
                    d={rocPath.line}
                    fill="none"
                    stroke={accentVar}
                    strokeWidth={2.2}
                  />
                  {/* Operating point */}
                  {rocPath.opX !== undefined && rocPath.opY !== undefined && (
                    <g>
                      <circle
                        cx={rocPath.opX}
                        cy={rocPath.opY}
                        r={9}
                        fill="var(--signal-soft)"
                      />
                      <circle
                        cx={rocPath.opX}
                        cy={rocPath.opY}
                        r={4.5}
                        fill="var(--signal)"
                        stroke="var(--surface)"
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
                    False Positive Rate (0.0 → 1.0)
                  </text>
                  <text
                    x={12}
                    y={84}
                    textAnchor="middle"
                    transform="rotate(-90 12 84)"
                    fill="var(--ink-3)"
                    className="font-mono text-[9.5px]"
                  >
                    TPR
                  </text>
                </svg>
              </div>

              {/* Confusion Matrix + Live F1 */}
              <div className="p-5">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em]">
                  <span className="text-[var(--ink-3)]">
                    CONFUSION @ <span className="normal-case">τ</span> = {threshold.toFixed(2)}
                  </span>
                  <span className="font-semibold text-[var(--verified)]">
                    F1 {(activeSim.confusion.f1 * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-4 gap-2 text-center font-mono">
                  {[
                    {
                      label: "TP",
                      val: activeSim.confusion.tp,
                      color: "var(--verified)",
                    },
                    {
                      label: "FP",
                      val: activeSim.confusion.fp,
                      color: "var(--signal)",
                    },
                    {
                      label: "FN",
                      val: activeSim.confusion.fn,
                      color: "var(--amber)",
                    },
                    {
                      label: "TN",
                      val: activeSim.confusion.tn,
                      color: "var(--telemetry)",
                    },
                  ].map((cell) => (
                    <div
                      key={cell.label}
                      className="rounded-lg border border-[var(--line)] bg-[var(--well)]/50 py-2"
                    >
                      <div
                        className="text-[10px] font-semibold"
                        style={{ color: cell.color }}
                      >
                        {cell.label}
                      </div>
                      <div className="mt-0.5 text-base font-bold tabular-nums text-[var(--ink)]">
                        {cell.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Per-Category AUC Breakdown */}
                <div className="mt-4 space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-3)]">
                    Per-Category AUC vs. Paraphrases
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
                      <div key={cat} className="flex items-center gap-2.5 text-xs">
                        <span className="w-28 shrink-0 text-[var(--ink-2)]">
                          {CATEGORY_LABELS[cat]}
                        </span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--well-deep)]">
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

        {/* WOVEN EVIDENCE LEDGER: Live PostgreSQL 75-Pair Explorer + Specimen Inspector & CRUD Annotations */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="grid grid-cols-1 divide-y divide-[var(--line)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* LEFT 6 COLS: Indexed SQL Filterable Pair List */}
            <div className="p-5 sm:p-7 lg:col-span-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--telemetry)]">
                    LIVE SQL QUERY · GET /api/pairs
                  </div>
                  <div className="mt-1 flex items-baseline gap-2.5">
                    <h3 className="text-lg font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      Diagnostic Pair Ledger
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-[var(--ink-3)]">
                      {pairs.length} / {initialPairs.length} rows
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !clinicalOnly;
                    setClinicalOnly(next);
                    queryFilteredPairs(categoryFilter, next, searchQuery);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] font-semibold transition"
                  style={
                    clinicalOnly
                      ? {
                          borderColor: "var(--signal-line)",
                          backgroundColor: "var(--signal-soft)",
                          color: "var(--signal)",
                        }
                      : {
                          borderColor: "var(--line)",
                          backgroundColor: "transparent",
                          color: "var(--ink-2)",
                        }
                  }
                >
                  <Stethoscope className="h-3.5 w-3.5" />
                  Clinical / Medicine (5)
                </button>
              </div>

              {/* Category Filter Row */}
              <div className="mt-4 flex flex-wrap gap-1.5">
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
                      className={`rounded-lg px-2.5 py-1 font-mono text-[10.5px] transition ${
                        active
                          ? "bg-[var(--ink)] font-semibold text-[var(--bg)]"
                          : "bg-[var(--well)] text-[var(--ink-2)] hover:text-[var(--ink)]"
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

              {/* SQL Search Input */}
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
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
                  placeholder="SQL ilike search (e.g. sedative, surgeon, Kelvin, num_03)…"
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--well)]/60 py-2.5 pl-9 pr-3 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--line-strong)] focus:outline-none"
                />
              </div>

              {/* Scrollable Specimen Rows */}
              <div className="slim-scroll mt-4 max-h-[380px] divide-y divide-[var(--line)] overflow-y-auto rounded-xl border border-[var(--line)]">
                {pairs.map((p) => {
                  const isSelected = p.id === selectedPair?.id;
                  const liveScore = scoreMap.get(p.id) ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPairId(p.id)}
                      className={`flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left transition ${
                        isSelected
                          ? "bg-[var(--well)]"
                          : "hover:bg-[var(--well)]/45"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                          <span className="font-bold text-[var(--ink)]">
                            {p.id}
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 font-semibold"
                            style={
                              p.is_contradiction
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
                            {p.category}
                          </span>
                          <span className="text-[var(--ink-3)]">{p.domain}</span>
                          {(() => {
                            const noteCount = annotationCountMap.get(p.id) ?? 0;
                            if (noteCount <= 0) return null;
                            return (
                              <span className="rounded bg-[var(--amber-soft)] px-1.5 py-0.5 text-[var(--amber)]">
                                {noteCount} {noteCount === 1 ? "note" : "notes"}
                              </span>
                            );
                          })()}
                        </div>
                        <p className="mt-1 truncate text-xs text-[var(--ink-2)]">
                          {p.sentence_a}
                        </p>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <div className="text-xs font-semibold tabular-nums text-[var(--ink)]">
                          cos {p.cosine_similarity.toFixed(3)}
                        </div>
                        <div className="text-[10px] tabular-nums text-[var(--ink-3)]">
                          score {liveScore.toFixed(2)}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {pairs.length === 0 && (
                  <div className="p-8 text-center text-xs text-[var(--ink-3)]">
                    <Filter className="mx-auto mb-2 h-4 w-4 opacity-60" />
                    No rows matched that PostgreSQL filter.
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT 6 COLS: Deep Specimen Inspector + Live PostgreSQL Reviewer Annotations */}
            <div className="flex flex-col justify-between gap-6 p-5 sm:p-7 lg:col-span-6">
              {selectedPair && (
                <>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-lg bg-[var(--ink)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--bg)]">
                          {selectedPair.id}
                        </span>
                        <span className="font-mono text-xs capitalize text-[var(--ink-2)]">
                          {selectedPair.domain} ·{" "}
                          {CATEGORY_LABELS[selectedPair.category]}
                        </span>
                      </div>
                      <span
                        className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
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
                          ? "Ground Truth: Contradiction"
                          : "Ground Truth: Paraphrase"}
                      </span>
                    </div>

                    <TokenDiff
                      a={selectedPair.sentence_a}
                      b={selectedPair.sentence_b}
                    />

                    {/* 3-Metric Hairline Strip */}
                    <div className="grid grid-cols-3 divide-x divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--well)]/40 font-mono">
                      <div className="p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                          SONAR Cosine
                        </div>
                        <div className="mt-1 text-base font-bold tabular-nums text-[var(--ink)]">
                          {selectedPair.cosine_similarity.toFixed(4)}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                          Linear Mirage
                        </div>
                        <div className="mt-1 text-base font-bold tabular-nums text-[var(--amber)]">
                          {(selectedPair.linear_shortcut_score * 100).toFixed(1)}%
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                          Fair Dist (<span className="normal-case">k=32</span>)
                        </div>
                        <div className="mt-1 text-base font-bold tabular-nums text-[var(--telemetry)]">
                          {selectedPair.ortho_k32_score.toFixed(4)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live PostgreSQL Reviewer Annotations */}
                  <div className="border-t border-[var(--line)] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                        <MessageSquarePlus className="h-4 w-4 text-[var(--signal)]" />
                        <span>Reviewer Rubric Notes (PostgreSQL CRUD)</span>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--verified)]">
                        <Database className="h-3 w-3" />
                        POST /api/annotations
                      </span>
                    </div>

                    <div className="slim-scroll mt-3 max-h-32 space-y-2 overflow-y-auto">
                      {selectedAnnotations.length === 0 ? (
                        <p className="text-xs italic text-[var(--ink-3)]">
                          No notes on {selectedPair.id} yet — add a failure tag
                          below to write directly to Supabase PostgreSQL 17.
                        </p>
                      ) : (
                        selectedAnnotations.map((a) => (
                          <div
                            key={a.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--well)]/50 p-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                                  style={TAG_META[a.tag].style}
                                >
                                  {TAG_META[a.tag].label}
                                </span>
                                <span className="text-[11px] font-medium text-[var(--ink)]">
                                  {a.reviewer_name}
                                </span>
                                {a.is_seeded && (
                                  <span className="font-mono text-[9px] uppercase text-[var(--ink-3)]">
                                    [rls locked]
                                  </span>
                                )}
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-2)]">
                                {a.note}
                              </p>
                            </div>
                            {!a.is_seeded && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAnnotation(a.id)}
                                aria-label="Delete guest annotation"
                                className="rounded p-1 text-[var(--ink-3)] transition hover:bg-[var(--signal-soft)] hover:text-[var(--signal)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    <form onSubmit={handleCreateAnnotation} className="mt-3 space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          value={annTag}
                          aria-label="Annotation failure tag"
                          onChange={(e) =>
                            setAnnTag(e.target.value as AnnotationTag)
                          }
                          className="rounded-xl border border-[var(--line)] bg-[var(--well)]/70 px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--line-strong)] focus:outline-none"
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
                          className="rounded-xl border border-[var(--line)] bg-[var(--well)]/70 px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--line-strong)] focus:outline-none"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={annNote}
                          onChange={(e) => setAnnNote(e.target.value)}
                          placeholder={`Flag a failure mode on ${selectedPair.id} (min 3 chars)…`}
                          maxLength={280}
                          className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--well)]/70 px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--line-strong)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={annSubmitting}
                          className="rounded-xl bg-[var(--ink)] px-4 py-2 font-mono text-xs font-semibold text-[var(--bg)] transition hover:opacity-90 disabled:opacity-50"
                        >
                          {annSubmitting ? "…" : "Persist"}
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
                </>
              )}
            </div>
          </div>

          {/* Compact Persisted Stress-Test Audit Strip */}
          {savedRuns.length > 0 && (
            <div className="border-t border-[var(--line)] bg-[var(--well)]/35 px-5 py-4 sm:px-7">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                <span>Persisted Runs · public.stress_test_runs</span>
                <span>{savedRuns.length} logged</span>
              </div>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left font-mono text-[11px]">
                  <thead className="border-b border-[var(--line)] text-[10px] uppercase text-[var(--ink-3)]">
                    <tr>
                      <th className="py-1.5 pr-4">Mode</th>
                      <th className="py-1.5 pr-4 normal-case">τ</th>
                      <th className="py-1.5 pr-4">AUC</th>
                      <th className="py-1.5 pr-4">TP / FP / TN / FN</th>
                      <th className="py-1.5">Identical Pair</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {savedRuns.slice(0, 4).map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-4 font-semibold text-[var(--ink)]">
                          {r.probe_mode}
                        </td>
                        <td className="py-2 pr-4 tabular-nums text-[var(--ink-2)]">
                          {Number(r.threshold).toFixed(2)}
                        </td>
                        <td className="py-2 pr-4 tabular-nums text-[var(--ink)]">
                          {Number(r.computed_auc).toFixed(3)}
                        </td>
                        <td className="py-2 pr-4 tabular-nums text-[var(--ink-3)]">
                          {r.tp} / {r.fp} / {r.tn} / {r.fn}
                        </td>
                        <td className="py-2">
                          {r.identical_pair_flagged ? (
                            <span className="font-semibold text-[var(--signal)]">
                              FALSE POS
                            </span>
                          ) : (
                            <span className="font-semibold text-[var(--verified)]">
                              SAFE
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
