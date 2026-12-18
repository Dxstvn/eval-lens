"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Command,
  Eye,
  FlaskConical,
  Moon,
  Scale,
  Search,
  Server,
  Stethoscope,
  Sun,
  Terminal,
} from "lucide-react";

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  dark,
  onToggleTheme,
  onOpenTrace,
  onScrollTo,
  onSelectProbeMode,
  onTriggerClinicalSlice,
  onTriggerApiPreset,
}: {
  open: boolean;
  onClose: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenTrace: () => void;
  onScrollTo: (sectionId: string) => void;
  onSelectProbeMode: (mode: "raw_cosine" | "linear_shortcut" | "ortho_k32") => void;
  onTriggerClinicalSlice: () => void;
  onTriggerApiPreset: (presetId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(
    () => [
      {
        id: "nav-00",
        group: "Chapters",
        label: "Prologue — Evaluation Monograph Overview",
        hint: "00",
        icon: Command,
        onSelect: () => onScrollTo("prologue"),
      },
      {
        id: "nav-01",
        group: "Chapters",
        label: "Chapter 01 — The 0.947 Mirage (SONAR 75-Pair Lab)",
        hint: "01",
        icon: FlaskConical,
        onSelect: () => onScrollTo("chapter-01"),
      },
      {
        id: "nav-02",
        group: "Chapters",
        label: "Chapter 02 — Silent Collapse & DINOv2 Grounding",
        hint: "02",
        icon: Eye,
        onSelect: () => onScrollTo("chapter-02"),
      },
      {
        id: "nav-03",
        group: "Chapters",
        label: "Chapter 03 — Asymmetric Risk & Zero-Overlap Retrieval",
        hint: "03",
        icon: Scale,
        onSelect: () => onScrollTo("chapter-03"),
      },
      {
        id: "nav-04",
        group: "Chapters",
        label: "Chapter 04 — Live PostgreSQL 17 & HTTPS Command Center",
        hint: "04",
        icon: Server,
        onSelect: () => onScrollTo("chapter-04"),
      },
      {
        id: "act-clinical",
        group: "Diagnostic Actions",
        label: "Filter 75-Pair SQL Ledger → Clinical / Medicine Slice (5)",
        hint: "GET /api/pairs",
        icon: Stethoscope,
        onSelect: () => {
          onTriggerClinicalSlice();
          onScrollTo("chapter-01");
        },
      },
      {
        id: "act-probe-mirage",
        group: "Diagnostic Actions",
        label: "Activate Linear Mirage Probe (0.947 AUC · 99.4% FP)",
        hint: "POST /api/probes/simulate",
        icon: FlaskConical,
        onSelect: () => {
          onSelectProbeMode("linear_shortcut");
          onScrollTo("chapter-01");
        },
      },
      {
        id: "act-probe-fair",
        group: "Diagnostic Actions",
        label: "Activate Fair Sign-Constrained Probe (k=32 · 0.612 AUC)",
        hint: "POST /api/probes/simulate",
        icon: FlaskConical,
        onSelect: () => {
          onSelectProbeMode("ortho_k32");
          onScrollTo("chapter-01");
        },
      },
      {
        id: "act-health",
        group: "Live HTTPS API",
        label: "Execute Live DB & TLS Health Check",
        hint: "GET /api/health",
        icon: Terminal,
        onSelect: () => {
          onTriggerApiPreset("health");
          onScrollTo("chapter-04");
        },
      },
      {
        id: "act-zod",
        group: "Live HTTPS API",
        label: "Execute Zod 400 Validation Proof",
        hint: "POST /api/annotations",
        icon: Terminal,
        onSelect: () => {
          onTriggerApiPreset("zod-fail");
          onScrollTo("chapter-04");
        },
      },
      {
        id: "sys-trace",
        group: "Workspace",
        label: "Open Live HTTPS & PostgreSQL Trace Waterfall",
        hint: "Drawer",
        icon: Activity,
        onSelect: onOpenTrace,
      },
      {
        id: "sys-theme",
        group: "Workspace",
        label: dark ? "Switch to Archival Paper (Light Mode)" : "Switch to Obsidian Lab (Dark Mode)",
        hint: "Theme",
        icon: dark ? Sun : Moon,
        onSelect: onToggleTheme,
      },
    ],
    [
      dark,
      onOpenTrace,
      onScrollTo,
      onSelectProbeMode,
      onToggleTheme,
      onTriggerApiPreset,
      onTriggerClinicalSlice,
    ]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) =>
          filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[activeIdx]) {
        e.preventDefault();
        filtered[activeIdx].onSelect();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIdx, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3.5">
              <Search className="h-4 w-4 text-[var(--ink-3)]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to chapter, switch probe, run API call, toggle theme…"
                className="flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
              />
              <kbd className="rounded border border-[var(--line)] bg-[var(--well)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-3)]">
                ESC
              </kbd>
            </div>

            <div className="slim-scroll max-h-[360px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="py-10 text-center font-mono text-xs text-[var(--ink-3)]">
                  No matching commands.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${
                        active ? "bg-[var(--well)]" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-[var(--ink-2)]" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--ink)]">
                            {item.label}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--ink-3)]">
                            {item.group}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-[var(--ink-3)]">
                        <span>{item.hint}</span>
                        {active && <ArrowRight className="h-3 w-3 text-[var(--ink)]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--line)] bg-[var(--well)]/45 px-4 py-2 font-mono text-[10px] text-[var(--ink-3)]">
              <span>↑↓ Navigate · ↵ Execute</span>
              <span className="font-architect uppercase tracking-[0.14em]">EvalLens Command Center</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
