"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MotionConfig, motion, useScroll, useSpring } from "framer-motion";
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  Command,
  Moon,
  Sun,
} from "lucide-react";
import { TraceProvider, useTrace } from "@/lib/traced-fetch";
import { NetworkTraceDrawer } from "@/components/network-trace-drawer";
import { CommandPalette } from "@/components/command-palette";
import { ChapterShortcutMirage } from "@/components/chapters/chapter-shortcut-mirage";
import { ChapterGroundingCollapse } from "@/components/chapters/chapter-grounding-collapse";
import { ChapterAgenticRetrieval } from "@/components/chapters/chapter-agentic-retrieval";
import { ChapterSystemsStack } from "@/components/chapters/chapter-systems-stack";
import type {
  AgenticBenchmarkRow,
  AuditAnnotation,
  EvalExperiment,
  EvalPair,
  ProbeMode,
  RepresentationRun,
  StressTestRun,
} from "@/lib/types";

const CHAPTERS = [
  { id: "prologue", num: "00", label: "Overview" },
  { id: "chapter-01", num: "01", label: "Shortcut Mirage" },
  { id: "chapter-02", num: "02", label: "Grounding & Collapse" },
  { id: "chapter-03", num: "03", label: "Risk & Retrieval" },
  { id: "chapter-04", num: "04", label: "Live Stack" },
] as const;

interface ShellProps {
  experiments: EvalExperiment[];
  pairs: EvalPair[];
  representationRuns: RepresentationRun[];
  agenticBenchmarks: AgenticBenchmarkRow[];
  annotations: AuditAnnotation[];
  savedRuns: StressTestRun[];
  initialDbLatencyMs: number;
}

function OpticalApertureMark() {
  return (
    <svg
      viewBox="0 0 28 28"
      className="h-7 w-7 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="14"
        cy="14"
        r="12"
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth="1.25"
      />
      <circle
        cx="14"
        cy="14"
        r="6.5"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.25"
      />
      <line
        x1="14"
        y1="2"
        x2="14"
        y2="6"
        stroke="var(--ink-3)"
        strokeWidth="1.1"
      />
      <line
        x1="14"
        y1="22"
        x2="14"
        y2="26"
        stroke="var(--ink-3)"
        strokeWidth="1.1"
      />
      <line
        x1="2"
        y1="14"
        x2="6"
        y2="14"
        stroke="var(--ink-3)"
        strokeWidth="1.1"
      />
      <line
        x1="22"
        y1="14"
        x2="26"
        y2="14"
        stroke="var(--ink-3)"
        strokeWidth="1.1"
      />
      <circle cx="14" cy="14" r="2.2" fill="var(--signal)" />
    </svg>
  );
}

function EvalLensInner({
  pairs,
  representationRuns,
  agenticBenchmarks,
  annotations,
  savedRuns,
  initialDbLatencyMs,
}: ShellProps) {
  const { traces, setDrawerOpen } = useTrace();
  const [dark, setDark] = useState<boolean>(true);
  const [activeSection, setActiveSection] = useState<string>("prologue");
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);

  // Cross-chapter command-palette signals
  const [probeSignal, setProbeSignal] = useState<{
    mode: ProbeMode;
    nonce: number;
  } | null>(null);
  const [clinicalSignal, setClinicalSignal] = useState<number>(0);
  const [apiPresetSignal, setApiPresetSignal] = useState<{
    presetId: string;
    nonce: number;
  } | null>(null);

  // Continuous hairline reading progress
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 30,
    restDelta: 0.001,
  });

  // Hydrate theme from DOM class set by inline script
  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setDark(isDark);
  }, []);

  const toggleTheme = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      const root = document.documentElement;
      if (next) root.classList.add("dark");
      else root.classList.remove("dark");
      try {
        localStorage.setItem("evallens-theme", next ? "dark" : "light");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawerOpen(false);
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setDrawerOpen]);

  // Scroll-spy via IntersectionObserver for quiet active chapter highlight
  useEffect(() => {
    const ids = CHAPTERS.map((c) => c.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-22% 0px -58% 0px", threshold: [0.05, 0.2, 0.5] }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollTo = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const latestTrace = traces[0];

  const heroSpecs = [
    {
      chapter: "chapter-01",
      index: "01 / SHORTCUT MIRAGE",
      metric: "0.947 → 0.316",
      caption: "SONAR role-swap collapse once negative-weight cheat is blocked",
      tone: "var(--signal)",
    },
    {
      chapter: "chapter-02",
      index: "02 / ZERO-IMAGE GROUNDING",
      metric: "0.536 vs 0.426",
      caption: "Compact JEPA-style encoder vs. FLOP-matched Causal LLM (CKNNA@10)",
      tone: "var(--verified)",
    },
    {
      chapter: "chapter-02",
      index: "02 / COLLAPSE AUTOPSY",
      metric: "9.2% → 70.9%",
      caption: "Backbone effective rank restored after curing 99.5%-var 1D spike",
      tone: "var(--telemetry)",
    },
    {
      chapter: "chapter-03",
      index: "03 / SAFETY & RETRIEVAL",
      metric: "100% / 36 of 36",
      caption: "Expected-utility action routing & zero-overlap hybrid binding",
      tone: "var(--amber)",
    },
  ];

  return (
    <div className="relative min-h-screen bg-[var(--bg)] text-[var(--ink)] transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--ink)] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-[var(--bg)]"
      >
        Skip to diagnostic chapters
      </a>

      {/* Minimal Floating Top Instrument Bar */}
      <header
        className="sticky top-0 z-30 border-b border-[var(--line)] backdrop-blur-xl transition-colors duration-200"
        style={{ backgroundColor: "var(--nav-bg)" }}
      >
        <div className="mx-auto flex h-14 max-w-[1320px] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-8">
          {/* Identity */}
          <button
            type="button"
            onClick={() => scrollTo("prologue")}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <OpticalApertureMark />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-[-0.02em] text-[var(--ink)]">
                  EvalLens
                </span>
                <span className="hidden text-[var(--ink-3)] sm:inline">/</span>
                <span className="hidden truncate text-xs font-medium text-[var(--ink-2)] sm:inline">
                  Dustin Jasmin
                </span>
              </div>
              <div className="hidden font-mono text-[10px] text-[var(--ink-3)] md:block">
                ML Eval &amp; Representation Diagnostics
              </div>
            </div>
          </button>

          {/* Whisper-Quiet Scroll-Spy Chapter Rail (Desktop) */}
          <nav
            aria-label="Monograph Chapters"
            className="hidden items-center gap-1 lg:flex"
          >
            {CHAPTERS.map((ch) => {
              const active = activeSection === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => scrollTo(ch.id)}
                  className={`relative rounded-lg px-3 py-1.5 font-mono text-[11px] transition ${
                    active
                      ? "font-semibold text-[var(--ink)]"
                      : "text-[var(--ink-3)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span className="mr-1 opacity-60">{ch.num}</span>
                  <span>{ch.label}</span>
                  {active && (
                    <motion.span
                      layoutId="active-chapter-underline"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-x-3 -bottom-[11px] h-[2px] bg-[var(--signal)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action Cluster */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Cmd+K Command Trigger */}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setPaletteOpen(true);
              }}
              aria-label="Open command palette"
              className="hidden items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink-2)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] sm:inline-flex"
            >
              <Command className="h-3 w-3" />
              <span>K</span>
            </button>

            {/* Live API & PG Telemetry Trigger */}
            <button
              type="button"
              onClick={() => {
                setPaletteOpen(false);
                setDrawerOpen(true);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 font-mono text-[10px] text-[var(--ink-2)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] sm:gap-2 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
            >
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[var(--verified)]" />
              <Activity className="hidden h-3.5 w-3.5 shrink-0 text-[var(--verified)] sm:block" />
              <span className="tabular-nums font-medium text-[var(--ink)]">
                {latestTrace
                  ? `${latestTrace.status} · ${latestTrace.durationMs}ms`
                  : `PG 17 · ${initialDbLatencyMs}ms`}
              </span>
              {traces.length > 0 && (
                <span className="rounded bg-[var(--well)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink)]">
                  {traces.length}
                </span>
              )}
            </button>

            {/* Dark / Light Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Continuous Hairline Reading Progress Bar */}
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: "0% 50%" }}
          className="h-[1.5px] w-full bg-[var(--signal)]"
        />
      </header>

      {/* PROLOGUE: Architectural Keynote Hero */}
      <section
        id="prologue"
        className="relative overflow-hidden pb-16 pt-16 sm:pb-24 sm:pt-24 lg:pt-28"
      >
        {/* Subtle Optical Coordinate Reticle Artwork (Background Right) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-140px] top-[-60px] h-[560px] w-[560px] opacity-25 sm:right-[-60px] sm:opacity-55 lg:right-[2%]"
        >
          <svg viewBox="0 0 560 560" className="h-full w-full">
            <defs>
              <radialGradient id="apertureGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--signal)" stopOpacity="0.16" />
                <stop offset="55%" stopColor="var(--telemetry)" stopOpacity="0.05" />
                <stop offset="100%" stopColor="var(--bg)" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="280" cy="280" r="250" fill="url(#apertureGlow)" />
            {[72, 132, 192, 248].map((r) => (
              <circle
                key={r}
                cx="280"
                cy="280"
                r={r}
                fill="none"
                stroke="var(--line)"
                strokeDasharray={r === 132 ? "3 5" : undefined}
              />
            ))}
            <line x1="280" y1="20" x2="280" y2="540" stroke="var(--line)" />
            <line x1="20" y1="280" x2="540" y2="280" stroke="var(--line)" />
            {/* Calibrated vector coordinates hinting at representation geometry */}
            <circle cx="348" cy="214" r="4" fill="var(--signal)" />
            <circle cx="362" cy="224" r="3.5" fill="var(--signal)" opacity="0.7" />
            <circle cx="338" cy="230" r="3" fill="var(--signal)" opacity="0.55" />
            <circle cx="176" cy="342" r="4" fill="var(--verified)" />
            <circle cx="212" cy="368" r="3.5" fill="var(--verified)" opacity="0.75" />
            <circle cx="154" cy="296" r="3" fill="var(--telemetry)" opacity="0.7" />
            <line
              x1="154"
              y1="368"
              x2="404"
              y2="192"
              stroke="var(--signal)"
              strokeWidth="1.2"
              strokeDasharray="4 6"
              opacity="0.5"
            />
          </svg>
        </div>

        <div className="relative z-10 mx-auto max-w-[1320px] px-5 sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-4xl"
          >
            {/* Eyebrow Metadata */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
              <span className="inline-flex items-center gap-2 text-[var(--verified)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--verified)]" />
                LIVE DIAGNOSTIC MONOGRAPH
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>75 REAL PAIRS</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>37.65 PF PARITY</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span>SUPABASE POSTGRESQL 17</span>
            </div>

            {/* Monumental Keynote Headline */}
            <h1 className="mt-6 text-[2.75rem] font-extrabold leading-[1.01] tracking-[-0.042em] text-[var(--ink)] sm:text-[4.25rem] lg:text-[5.25rem]">
              Metrics lie{" "}
              <span className="font-editorial font-normal italic tracking-[-0.015em] text-[var(--signal)]">
                quietly.
              </span>
              <br />
              Inspect the geometry.
            </h1>

            {/* Concise Narrative Thesis */}
            <p className="mt-7 max-w-2xl text-base leading-relaxed text-[var(--ink-2)] sm:text-lg">
              A live full-stack evaluation lab dissecting four real ML failure
              modes — embedding shortcut mirages, silent representation collapse,
              asymmetric-risk decision routing, and chunk-overlap echo traps —
              wired end-to-end to parameterized PostgreSQL 17 queries and
              inspectable HTTPS REST endpoints.
            </p>

            {/* Primary CTA Row */}
            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => scrollTo("chapter-01")}
                className="inline-flex items-center gap-2.5 rounded-full bg-[var(--ink)] px-6 py-3 text-sm font-semibold text-[var(--bg)] transition hover:opacity-90"
              >
                <span>Begin the Diagnostic</span>
                <ArrowDown className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-5 py-3 font-mono text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--well)]"
              >
                <Command className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                <span>Quick Jump &amp; API Actions</span>
              </button>

              <span className="font-mono text-[11px] text-[var(--ink-3)] sm:ml-2">
                SSR hydrated via{" "}
                <code className="text-[var(--ink-2)]">Promise.all</code> ·{" "}
                <span className="tabular-nums text-[var(--verified)]">
                  {initialDbLatencyMs}ms
                </span>
              </span>
            </div>
          </motion.div>

          {/* Architectural Spec Strip (Hairline-divided ledger, Apple spec-bar rhythm) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="mt-16 grid grid-cols-1 divide-y divide-[var(--line)] border-y border-[var(--line)] sm:grid-cols-2 sm:divide-y-0 lg:mt-20 lg:grid-cols-4 lg:divide-x"
          >
            {heroSpecs.map((spec, idx) => (
              <button
                key={spec.index}
                type="button"
                onClick={() => scrollTo(spec.chapter)}
                className={`group flex flex-col justify-between py-6 text-left transition hover:bg-[var(--well)]/35 sm:px-5 lg:py-7 ${
                  idx === 0 ? "sm:pl-0 lg:pl-0" : ""
                } ${idx === 1 || idx === 3 ? "sm:border-l sm:border-[var(--line)] lg:border-l" : ""} ${
                  idx >= 2 ? "sm:border-t sm:border-[var(--line)] lg:border-t-0" : ""
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-3)]">
                  <span>{spec.index}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </div>
                <div
                  className="mt-3 font-mono text-2xl font-bold tracking-[-0.02em] tabular-nums sm:text-[1.65rem]"
                  style={{ color: spec.tone }}
                >
                  {spec.metric}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                  {spec.caption}
                </p>
              </button>
            ))}
          </motion.div>
        </div>
      </section>

      {/* UNIFIED SCROLL-CHOREOGRAPHED CHAPTERS */}
      <main id="main-content">
        <ChapterShortcutMirage
          initialPairs={pairs}
          initialAnnotations={annotations}
          initialSavedRuns={savedRuns}
          externalModeSignal={probeSignal}
          externalClinicalSignal={clinicalSignal}
        />

        <ChapterGroundingCollapse runs={representationRuns} />

        <ChapterAgenticRetrieval benchmarks={agenticBenchmarks} />

        <ChapterSystemsStack
          initialDbLatencyMs={initialDbLatencyMs}
          externalPresetSignal={apiPresetSignal}
        />
      </main>

      {/* Editorial Colophon Footer */}
      <footer className="border-t border-[var(--line)] py-12">
        <div className="mx-auto flex max-w-[1320px] flex-col justify-between gap-6 px-5 sm:px-8 md:flex-row md:items-center">
          <div className="flex items-center gap-3">
            <OpticalApertureMark />
            <div>
              <div className="text-sm font-semibold text-[var(--ink)]">
                EvalLens · Built by Dustin Jasmin
              </div>
              <div className="font-mono text-[11px] text-[var(--ink-3)]">
                ML Evaluation &amp; Full-Stack Diagnostics Monograph
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--ink-3)]">
            <span>Next.js 15 · React 19 · Tailwind v4 · Supabase PG 17</span>
            <span>·</span>
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition hover:text-[var(--ink)]"
            >
              /api/openapi.json
            </a>
            <span>·</span>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="text-[var(--ink-2)] underline decoration-[var(--line-strong)] underline-offset-4 transition hover:text-[var(--ink)]"
            >
              Trace Waterfall
            </button>
          </div>
        </div>
      </footer>

      {/* Global Overlays */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        dark={dark}
        onToggleTheme={toggleTheme}
        onOpenTrace={() => setDrawerOpen(true)}
        onScrollTo={scrollTo}
        onSelectProbeMode={(mode) =>
          setProbeSignal({ mode, nonce: Date.now() })
        }
        onTriggerClinicalSlice={() => setClinicalSignal((n) => n + 1)}
        onTriggerApiPreset={(presetId) =>
          setApiPresetSignal({ presetId, nonce: Date.now() })
        }
      />

      <NetworkTraceDrawer />
    </div>
  );
}

export function EvalLensShell(props: ShellProps) {
  return (
    <MotionConfig reducedMotion="user">
      <TraceProvider>
        <EvalLensInner {...props} />
      </TraceProvider>
    </MotionConfig>
  );
}
