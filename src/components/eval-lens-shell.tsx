"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  Command,
  Moon,
  Move3d,
  Sun,
} from "lucide-react";
import { getGsap, prefersReducedMotion } from "@/lib/gsap-setup";
import { TraceProvider, useTrace } from "@/lib/traced-fetch";
import {
  HeroOpticalCanvas,
  type HeroGeometryMode,
} from "@/components/hero-optical-canvas";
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
  { id: "chapter-01", num: "01", label: "Shortcuts" },
  { id: "chapter-02", num: "02", label: "Collapse" },
  { id: "chapter-03", num: "03", label: "Agents" },
  { id: "chapter-04", num: "04", label: "Stack" },
] as const;

const HERO_MODES: Array<{
  id: HeroGeometryMode;
  label: string;
  metric: string;
  tone: string;
  caption: string;
}> = [
  {
    id: "isotropic",
    label: "Healthy (70.9%)",
    metric: "70.9% space used",
    tone: "var(--verified)",
    caption: "Outputs use full 3D space · 0.536 vision match",
  },
  {
    id: "collapsed",
    label: "Collapsed (9.2%)",
    metric: "99.5% on 1 line",
    tone: "var(--signal)",
    caption: "Hidden collapse · training error fell while outputs flattened to 1 line",
  },
  {
    id: "mirage",
    label: "Shortcut (0.947)",
    metric: "99.4% false alarm",
    tone: "var(--amber)",
    caption: "Contradictions sit closer · classifier cheated by flipping the rule",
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

function OpticalApertureMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <circle
        cx="16"
        cy="16"
        r="13.5"
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth="1.15"
      />
      <circle
        cx="16"
        cy="16"
        r="7.5"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.15"
        strokeDasharray="3 2.5"
      />
      <line x1="16" y1="1.5" x2="16" y2="6.5" stroke="var(--ink-3)" strokeWidth="1.1" />
      <line x1="16" y1="25.5" x2="16" y2="30.5" stroke="var(--ink-3)" strokeWidth="1.1" />
      <line x1="1.5" y1="16" x2="6.5" y2="16" stroke="var(--ink-3)" strokeWidth="1.1" />
      <line x1="25.5" y1="16" x2="30.5" y2="16" stroke="var(--ink-3)" strokeWidth="1.1" />
      <circle cx="16" cy="16" r="2.4" fill="var(--signal)" />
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
  const [heroMode, setHeroMode] = useState<HeroGeometryMode>("isotropic");
  const [scrolled, setScrolled] = useState<boolean>(false);

  const shellRef = useRef<HTMLDivElement>(null);
  const apertureRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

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

  // Hydrate theme from DOM class set by inline script
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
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

  // Subtle floating masthead elevation on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // GSAP Hero Entrance Choreography, Scroll Progress, Aperture Rotation & Active Chapter Spy
  useEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    const { gsap, ScrollTrigger } = getGsap();
    const reduced = prefersReducedMotion();

    const ctx = gsap.context(() => {
      // Continuous hairline progress bar driven by GSAP ScrollTrigger
      if (progressBarRef.current) {
        gsap.set(progressBarRef.current, { scaleX: 0, transformOrigin: "0% 50%" });
        gsap.to(progressBarRef.current, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.15,
          },
        });
      }

      // Precision optical aperture rotation scrubbed by page scroll
      if (apertureRef.current && !reduced) {
        gsap.to(apertureRef.current, {
          rotation: 360,
          ease: "none",
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.4,
          },
        });
      }

      // Active chapter detection via ScrollTrigger
      CHAPTERS.forEach((ch) => {
        const el = document.getElementById(ch.id);
        if (!el) return;
        ScrollTrigger.create({
          trigger: el,
          start: "top 44%",
          end: "bottom 44%",
          onEnter: () => setActiveSection(ch.id),
          onEnterBack: () => setActiveSection(ch.id),
        });
      });

      // Choreographed Hero Entrance Timeline (explicit fromTo + clearProps so zero elements ever stick invisible)
      if (!reduced) {
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.fromTo(
          ".hero-eyebrow",
          { y: 14, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.55, clearProps: "transform,opacity" }
        )
          .fromTo(
            ".hero-line-inner",
            { yPercent: 105, opacity: 0 },
            {
              yPercent: 0,
              opacity: 1,
              duration: 0.8,
              stagger: 0.1,
              clearProps: "transform,opacity",
            },
            "-=0.35"
          )
          .fromTo(
            ".hero-sub-item",
            { y: 16, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.6,
              stagger: 0.08,
              clearProps: "transform,opacity",
            },
            "-=0.45"
          )
          .fromTo(
            ".hero-stage-canvas",
            { scale: 0.95, opacity: 0 },
            {
              scale: 1,
              opacity: 1,
              duration: 0.85,
              ease: "power2.out",
              clearProps: "transform,opacity",
            },
            "-=0.65"
          )
          .fromTo(
            ".hero-index-pillar",
            { y: 18, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.6,
              stagger: 0.08,
              clearProps: "transform,opacity",
            },
            "-=0.5"
          );

        // Gentle vertical parallax drift on the hero 3D stage as you leave Prologue
        gsap.to(".hero-stage-parallax", {
          yPercent: -10,
          ease: "none",
          scrollTrigger: {
            trigger: "#prologue",
            start: "top top",
            end: "bottom top",
            scrub: true,
          },
        });
      }
    }, root);

    return () => ctx.revert();
  }, []);

  const scrollTo = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const latestTrace = traces[0];
  const activeHeroModeMeta =
    HERO_MODES.find((m) => m.id === heroMode) ?? HERO_MODES[0];

  const heroPillars = [
    {
      chapter: "chapter-01",
      num: "01",
      kicker: "FAKE HIGH SCORE",
      metric: "0.947 → 0.316",
      caption:
        "Score plunged from 0.947 to 0.316 on role swaps once shortcuts were blocked",
      tone: "var(--signal)",
    },
    {
      chapter: "chapter-02",
      num: "02",
      kicker: "TEXT-TO-VISION",
      metric: "0.536 vs 0.426",
      caption:
        "Text-only meaning encoder (JEPA-style) beat a same-compute LLM on visual concepts",
      tone: "var(--verified)",
    },
    {
      chapter: "chapter-02",
      num: "02B",
      kicker: "HIDDEN COLLAPSE",
      metric: "9.2% → 70.9%",
      caption:
        "Usable output spread restored after fixing a hidden 1-line collapse bug",
      tone: "var(--telemetry)",
    },
    {
      chapter: "chapter-03",
      num: "03",
      kicker: "AGENTS & SEARCH",
      metric: "100% · 36/36",
      caption:
        "Cost-aware agent decisions & exact document search without chunk overlap",
      tone: "var(--amber)",
    },
  ];

  return (
    <div
      ref={shellRef}
      className="optical-grain relative min-h-screen bg-[var(--bg)] text-[var(--ink)] transition-colors duration-300"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[var(--ink)] focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-[var(--bg)]"
      >
        Skip to main content
      </a>

      {/* BESPOKE FLOATING EDITORIAL MASTHEAD */}
      <header className="sticky top-0 z-30 transition-all duration-300">
        <div
          className={`transition-all duration-300 ${
            scrolled
              ? "border-b border-[var(--line)] backdrop-blur-2xl"
              : "border-b border-transparent"
          }`}
          style={{
            backgroundColor: scrolled ? "var(--nav-bg)" : "transparent",
          }}
        >
          <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-2 px-4 sm:px-8">
            {/* Editorial Serif Wordmark + Scroll-Rotating Aperture */}
            <button
              type="button"
              onClick={() => scrollTo("prologue")}
              className="group flex min-w-0 items-center gap-3 text-left"
            >
              <div ref={apertureRef} className="shrink-0">
                <OpticalApertureMark className="h-7 w-7 transition-transform duration-300 group-hover:scale-105" />
              </div>
              <div className="flex min-w-0 items-baseline gap-2.5">
                <span className="font-editorial text-[1.55rem] leading-none tracking-[-0.02em] text-[var(--ink)] sm:text-[1.75rem]">
                  Eval<span className="italic text-[var(--signal)]">Lens</span>
                </span>
                <span
                  className="hidden h-3.5 w-px bg-[var(--line-strong)] sm:inline-block"
                  aria-hidden="true"
                />
                <span className="font-architect hidden truncate text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[var(--ink-2)] sm:inline">
                  Dustin Jasmin
                </span>
              </div>
            </button>

            {/* Floating Sculptural Chapter Rail (Desktop) */}
            <nav
              aria-label="Walkthrough Sections"
              className="hidden items-center gap-0.5 rounded-full border border-[var(--line)] px-1.5 py-1 backdrop-blur-xl lg:flex"
              style={{ backgroundColor: "var(--nav-pill)" }}
            >
              {CHAPTERS.map((ch) => {
                const active = activeSection === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => scrollTo(ch.id)}
                    className={`relative rounded-full px-3.5 py-1.5 transition ${
                      active
                        ? "text-[var(--bg)]"
                        : "text-[var(--ink-3)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="active-chapter-capsule"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[var(--ink)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      <span className="font-mono text-[10px] opacity-75">
                        {ch.num}
                      </span>
                      <span className="font-architect text-[10.5px] font-semibold uppercase tracking-[0.14em]">
                        {ch.label}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Right Precision Controls */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setPaletteOpen(true);
                }}
                aria-label="Open command palette"
                className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink-2)] backdrop-blur-md transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] sm:inline-flex"
                style={{ backgroundColor: "var(--nav-pill)" }}
              >
                <Command className="h-3 w-3" />
                <span>K</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaletteOpen(false);
                  setDrawerOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--line)] px-2.5 py-1.5 font-mono text-[10px] text-[var(--ink-2)] backdrop-blur-md transition hover:border-[var(--line-strong)] hover:text-[var(--ink)] sm:gap-2 sm:px-3 sm:text-[11px]"
                style={{ backgroundColor: "var(--nav-pill)" }}
              >
                <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[var(--verified)]" />
                <Activity className="hidden h-3.5 w-3.5 shrink-0 text-[var(--verified)] sm:block" />
                <span className="tabular-nums font-medium text-[var(--ink)]">
                  {latestTrace
                    ? `${latestTrace.status} · ${latestTrace.durationMs}ms`
                    : `PG 17 · ${initialDbLatencyMs}ms`}
                </span>
                {traces.length > 0 && (
                  <span className="rounded-full bg-[var(--well)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                    {traces.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink-2)] backdrop-blur-md transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                style={{ backgroundColor: "var(--nav-pill)" }}
              >
                {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* GSAP Scroll-Scrubbed Hairline Filament */}
        <div className="h-[1.5px] w-full bg-[var(--line)]/40">
          <div
            ref={progressBarRef}
            className="h-full w-full bg-[var(--signal)] will-change-transform"
          />
        </div>
      </header>

      {/* PROLOGUE: FULL-BLEED INTERACTIVE OPTICAL EXHIBITION HERO */}
      <section
        id="prologue"
        className="relative overflow-hidden pb-14 pt-6 sm:pb-20 sm:pt-10 lg:pb-22 lg:pt-10"
      >
        {/* Subtle atmospheric radial stage wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-24 h-[620px]"
          style={{
            background:
              "radial-gradient(62% 58% at 74% 38%, var(--glow-verified), transparent 72%), radial-gradient(45% 45% at 22% 18%, var(--glow-signal), transparent 70%)",
          }}
        />

        <div className="relative z-10 mx-auto max-w-[1380px] px-5 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-6">
            {/* LEFT 7 COLS: Monumental Editorial Typography */}
            <div className="lg:col-span-7">
              <div className="hero-eyebrow flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--ink-3)]">
                <span className="inline-flex items-center gap-2 text-[var(--verified)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--verified)]" />
                  INTERACTIVE AI AUDIT
                </span>
                <span className="hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span>75 SENTENCE PAIRS</span>
                <span className="hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span>EQUAL-COMPUTE TESTS</span>
                <span className="hidden sm:inline" aria-hidden="true">
                  /
                </span>
                <span>POSTGRESQL 17</span>
              </div>

              <h1 className="mt-7 font-editorial text-[3.35rem] font-normal leading-[0.94] tracking-[-0.03em] text-[var(--ink)] sm:text-[5rem] lg:text-[6.2rem] xl:text-[6.85rem]">
                <span className="block overflow-hidden pb-1">
                  <span className="hero-line-inner block">
                    Metrics lie{" "}
                    <em className="italic text-[var(--signal)]">quietly.</em>
                  </span>
                </span>
                <span className="block overflow-hidden pb-2">
                  <span className="hero-line-inner block">
                    Look under the hood.
                  </span>
                </span>
              </h1>

              <p className="hero-sub-item mt-7 max-w-xl text-base leading-relaxed text-[var(--ink-2)] sm:text-[1.08rem]">
                An interactive full-stack lab walking through four ways AI
                models fool standard tests — fake high accuracy scores, hidden
                model collapse, high-stakes agent mistakes, and document search
                bugs — powered live by PostgreSQL 17 and inspectable HTTPS REST
                APIs.
              </p>

              <div className="hero-sub-item mt-9 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => scrollTo("chapter-01")}
                  className="group inline-flex items-center gap-3 rounded-full bg-[var(--ink)] px-7 py-3.5 font-architect text-xs font-bold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:opacity-90"
                >
                  <span>Explore the 4 Findings</span>
                  <ArrowDown className="h-3.5 w-3.5 transition-transform group-hover:translate-y-0.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setPaletteOpen(true)}
                  className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] px-5 py-3.5 font-mono text-xs text-[var(--ink)] transition hover:bg-[var(--well)]/70"
                >
                  <Command className="h-3.5 w-3.5 text-[var(--ink-3)]" />
                  <span>Quick Jump</span>
                </button>

                <span className="font-mono text-[11px] text-[var(--ink-3)] sm:ml-1">
                  SSR <code className="text-[var(--ink-2)]">Promise.all</code> ·{" "}
                  <span className="tabular-nums text-[var(--verified)]">
                    {initialDbLatencyMs}ms
                  </span>
                </span>
              </div>
            </div>

            {/* RIGHT 5 COLS: Live Interactive 3D Semantic Manifold Observatory */}
            <div className="hero-stage-parallax hero-stage-canvas relative lg:col-span-5">
              {/* Clean non-overlapping telemetry header above canvas */}
              <div className="mx-auto flex max-w-[440px] items-center justify-between gap-3 px-1 pb-1 font-mono text-[10px] uppercase tracking-[0.14em]">
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-3)]">
                  <Move3d className="h-3.5 w-3.5 shrink-0 text-[var(--ink-2)]" />
                  <span>
                    Drag to rotate
                    <span className="hidden sm:inline"> · Hover to ripple</span>
                  </span>
                </span>
                <span
                  className="shrink-0 normal-case font-semibold tabular-nums tracking-[0.06em]"
                  style={{ color: activeHeroModeMeta.tone }}
                >
                  {activeHeroModeMeta.metric}
                </span>
              </div>

              <div className="relative mx-auto aspect-square w-full max-w-[440px]">
                <HeroOpticalCanvas mode={heroMode} />
              </div>

              {/* Tactile 3-State Physical Geometry Switcher */}
              <div className="mx-auto mt-2 flex max-w-[460px] flex-col items-center gap-2.5">
                <div
                  className="inline-flex flex-wrap justify-center gap-1 rounded-2xl border border-[var(--line)] p-1 backdrop-blur-md sm:rounded-full"
                  style={{ backgroundColor: "var(--nav-pill)" }}
                  role="group"
                  aria-label="Hero 3D geometry state"
                >
                  {HERO_MODES.map((m) => {
                    const active = heroMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setHeroMode(m.id)}
                        className={`relative rounded-full px-3.5 py-1.5 font-mono text-[10.5px] font-medium transition ${
                          active
                            ? "text-[var(--bg)]"
                            : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="hero-mode-pill"
                            transition={{
                              type: "spring",
                              stiffness: 380,
                              damping: 32,
                            }}
                            className="absolute inset-0 rounded-full bg-[var(--ink)]"
                          />
                        )}
                        <span className="relative z-10">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-center font-mono text-[11px] text-[var(--ink-3)]">
                  {activeHeroModeMeta.caption}
                </p>
              </div>
            </div>
          </div>

          {/* DE-TABULARIZED ARCHITECTURAL THESIS PILLARS (Zero box walls / zero table borders) */}
          <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-7 border-t border-[var(--line)] pt-7 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
            {heroPillars.map((pillar) => (
              <button
                key={pillar.num}
                type="button"
                onClick={() => scrollTo(pillar.chapter)}
                className="hero-index-pillar group flex flex-col justify-between text-left transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-architect text-[10.5px] font-bold uppercase tracking-[0.18em] text-[var(--ink-3)]">
                      {pillar.num} — {pillar.kicker}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-3)] opacity-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--ink)] group-hover:opacity-100" />
                  </div>
                  <div
                    className="mt-3 font-editorial text-[2.35rem] leading-none tracking-[-0.02em] tabular-nums sm:text-[2.6rem]"
                    style={{ color: pillar.tone }}
                  >
                    {pillar.metric}
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[var(--ink-2)] transition group-hover:text-[var(--ink)]">
                  {pillar.caption}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* UNIFIED SCROLL-CHOREOGRAPHED EXHIBITION CHAPTERS */}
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
      <footer className="border-t border-[var(--line)] py-14">
        <div className="mx-auto flex max-w-[1380px] flex-col justify-between gap-6 px-5 sm:px-8 md:flex-row md:items-center">
          <div className="flex items-center gap-3.5">
            <OpticalApertureMark className="h-7 w-7" />
            <div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-editorial text-xl leading-none text-[var(--ink)]">
                  Eval<span className="italic text-[var(--signal)]">Lens</span>
                </span>
                <span className="font-architect text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--ink-2)]">
                  Dustin Jasmin
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--ink-3)]">
                AI Evaluation &amp; Full-Stack Diagnostics Lab
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--ink-3)]">
            <span>Next.js 15 · React 19 · GSAP · Supabase PG 17</span>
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
