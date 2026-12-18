"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Trash2,
  X,
} from "lucide-react";
import { useTrace } from "@/lib/traced-fetch";
import { copyTextSafely } from "@/lib/utils";
import type { NetworkTraceEntry } from "@/lib/types";

function buildCurlCommand(entry: NetworkTraceEntry): string {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://eval-lens-two.vercel.app";
  const url = `${origin}${entry.path}`;
  if (entry.method === "GET") {
    return `curl -i "${url}"`;
  }
  if (entry.method === "DELETE") {
    return `curl -i -X DELETE "${url}"`;
  }
  const body = JSON.stringify(entry.requestBody ?? {});
  return `curl -i -X ${entry.method} "${url}" \\\n  -H "Content-Type: application/json" \\\n  -d '${body}'`;
}

export function NetworkTraceDrawer() {
  const { traces, drawerOpen, setDrawerOpen, clearTraces } = useTrace();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<{
    id: string;
    ok: boolean;
  } | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const focusTimer = setTimeout(() => closeBtnRef.current?.focus(), 40);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimeout(focusTimer);
    };
  }, [drawerOpen, setDrawerOpen]);

  const maxDuration = Math.max(
    60,
    ...traces.map((t) => t.durationMs)
  );

  const handleCopy = async (entry: NetworkTraceEntry) => {
    const ok = await copyTextSafely(buildCurlCommand(entry));
    setCopyState({ id: entry.id, ok });
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopyState((prev) => (prev?.id === entry.id ? null : prev));
    }, 1800);
  };

  return (
    <AnimatePresence>
      {drawerOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="trace-drawer-title"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-xl flex-col border-l border-[var(--line-strong)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--verified-line)] bg-[var(--verified-soft)] text-[var(--verified)]">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2
                    id="trace-drawer-title"
                    className="font-architect text-sm font-bold tracking-[-0.01em] text-[var(--ink)]"
                  >
                    HTTPS &amp; PostgreSQL Request Waterfall
                  </h2>
                  <p className="font-mono text-[11px] text-[var(--ink-3)]">
                    Live Server-Timing headers, payloads &amp; copyable cURL · ESC to close
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {traces.length > 0 && (
                  <button
                    type="button"
                    onClick={clearTraces}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--ink-2)] transition hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close trace inspector"
                  className="rounded-lg p-1.5 text-[var(--ink-2)] transition hover:bg-[var(--well)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="slim-scroll flex-1 space-y-2.5 overflow-y-auto p-4">
              {traces.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--line-strong)] p-8 text-center">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    No client-side API calls captured yet
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
                    Move the cutoff slider, switch classifiers, filter sentence
                    pairs, save a review note, or run an endpoint in Section 04
                    to inspect live HTTPS &amp; SQL requests.
                  </p>
                </div>
              ) : (
                traces.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  const statusStyle =
                    entry.status >= 200 && entry.status < 300
                      ? {
                          color: "var(--verified)",
                          backgroundColor: "var(--verified-soft)",
                          borderColor: "var(--verified-line)",
                        }
                      : entry.status >= 400 && entry.status < 500
                      ? {
                          color: "var(--amber)",
                          backgroundColor: "var(--amber-soft)",
                          borderColor: "var(--amber-line)",
                        }
                      : {
                          color: "var(--signal)",
                          backgroundColor: "var(--signal-soft)",
                          borderColor: "var(--signal-line)",
                        };
                  const methodColor =
                    entry.method === "GET"
                      ? "var(--telemetry)"
                      : entry.method === "POST"
                      ? "var(--amber)"
                      : "var(--signal)";

                  const barPct = Math.max(
                    6,
                    Math.min(100, (entry.durationMs / maxDuration) * 100)
                  );

                  return (
                    <div
                      key={entry.id}
                      className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : entry.id)
                        }
                        className="w-full px-3.5 py-3 text-left transition hover:bg-[var(--well)]/45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                            )}
                            <span
                              className="font-mono text-[11px] font-bold"
                              style={{ color: methodColor }}
                            >
                              {entry.method}
                            </span>
                            <span className="truncate font-mono text-xs text-[var(--ink)]">
                              {entry.path}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[11px] tabular-nums text-[var(--ink-2)]">
                              {entry.durationMs}ms
                            </span>
                            <span
                              className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                              style={statusStyle}
                            >
                              {entry.status}
                            </span>
                          </div>
                        </div>

                        {/* Micro latency waterfall bar */}
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--well)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor:
                                entry.status < 300
                                  ? "var(--verified)"
                                  : "var(--amber)",
                            }}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="space-y-3 border-t border-[var(--line)] px-3.5 py-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5 font-mono text-[10.5px] text-[var(--ink-2)]">
                              {entry.serverTiming && (
                                <div>
                                  <span className="text-[var(--ink-3)]">
                                    Server-Timing:
                                  </span>{" "}
                                  <span className="text-[var(--verified)]">
                                    {entry.serverTiming}
                                  </span>
                                </div>
                              )}
                              {entry.requestId && (
                                <div>
                                  <span className="text-[var(--ink-3)]">
                                    X-Request-Id:
                                  </span>{" "}
                                  {entry.requestId}
                                </div>
                              )}
                              {entry.cacheControl && (
                                <div>
                                  <span className="text-[var(--ink-3)]">
                                    Cache-Control:
                                  </span>{" "}
                                  {entry.cacheControl}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(entry)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[var(--ink)] transition hover:border-[var(--line-strong)]"
                            >
                              {copyState?.id === entry.id ? (
                                copyState.ok ? (
                                  <>
                                    <Check className="h-3 w-3 text-[var(--verified)]" />
                                    Copied cURL
                                  </>
                                ) : (
                                  <>
                                    <AlertTriangle className="h-3 w-3 text-[var(--signal)]" />
                                    Copy failed
                                  </>
                                )
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy cURL
                                </>
                              )}
                            </button>
                          </div>

                          {entry.requestBody !== undefined && (
                            <div>
                              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                                Request Body
                              </div>
                              <pre
                                className="slim-scroll max-h-32 overflow-auto rounded-lg p-2.5 font-mono text-[11px] text-[#9fd3ff]"
                                style={{ backgroundColor: "var(--terminal-bg)" }}
                              >
                                {JSON.stringify(entry.requestBody, null, 2)}
                              </pre>
                            </div>
                          )}

                          <div>
                            <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-3)]">
                              JSON Response Preview
                            </div>
                            <pre
                              className="slim-scroll max-h-56 overflow-auto rounded-lg p-2.5 font-mono text-[11px] text-[#d7f5ea]"
                              style={{ backgroundColor: "var(--terminal-bg)" }}
                            >
                              {JSON.stringify(entry.responsePreview, null, 2).slice(
                                0,
                                2400
                              )}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
