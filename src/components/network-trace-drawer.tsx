"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Trash2,
  X,
} from "lucide-react";
import { useTrace } from "@/lib/traced-fetch";
import type { NetworkTraceEntry } from "@/lib/types";

function buildCurlCommand(entry: NetworkTraceEntry): string {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://eval-lens.vercel.app";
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
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (entry: NetworkTraceEntry) => {
    navigator.clipboard.writeText(buildCurlCommand(entry));
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId(null), 1600);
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
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            className="fixed right-0 top-0 z-50 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0b0f18]"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-500">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Live HTTPS &amp; PostgreSQL Trace Inspector
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Real-time API requests, Server-Timing headers &amp; copyable cURL
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {traces.length > 0 && (
                  <button
                    type="button"
                    onClick={clearTraces}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close trace inspector"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {traces.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No client-side API calls captured yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Drag the threshold slider, filter pairs, save an annotation, or ping an endpoint in the Systems tab to inspect live HTTPS &amp; DB traces.
                  </p>
                </div>
              ) : (
                traces.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  const statusTone =
                    entry.status >= 200 && entry.status < 300
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                      : entry.status >= 400 && entry.status < 500
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30";
                  const methodTone =
                    entry.method === "GET"
                      ? "text-sky-600 dark:text-sky-400"
                      : entry.method === "POST"
                      ? "text-indigo-600 dark:text-indigo-400"
                      : "text-rose-600 dark:text-rose-400";

                  return (
                    <div
                      key={entry.id}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : entry.id)
                        }
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-slate-100/80 dark:hover:bg-slate-800/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <span
                            className={`font-mono text-xs font-bold ${methodTone}`}
                          >
                            {entry.method}
                          </span>
                          <span className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                            {entry.path}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            {entry.durationMs}ms
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${statusTone}`}
                          >
                            {entry.status}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="space-y-2.5 border-t border-slate-200 px-3.5 py-3 text-xs dark:border-slate-800">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {entry.serverTiming && (
                                <div>
                                  <span className="text-slate-400">Server-Timing:</span>{" "}
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    {entry.serverTiming}
                                  </span>
                                </div>
                              )}
                              {entry.requestId && (
                                <div>
                                  <span className="text-slate-400">X-Request-Id:</span>{" "}
                                  {entry.requestId}
                                </div>
                              )}
                              {entry.cacheControl && (
                                <div>
                                  <span className="text-slate-400">Cache-Control:</span>{" "}
                                  {entry.cacheControl}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy(entry)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              {copiedId === entry.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-500" />
                                  Copied cURL
                                </>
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
                              <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                                Request Body
                              </div>
                              <pre className="max-h-32 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-sky-300">
                                {JSON.stringify(entry.requestBody, null, 2)}
                              </pre>
                            </div>
                          )}

                          <div>
                            <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                              JSON Response Preview
                            </div>
                            <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-2.5 font-mono text-[11px] text-emerald-300">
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
