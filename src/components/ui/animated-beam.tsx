"use client";

import React from "react";
import { motion } from "framer-motion";
import { Database, Globe, Lock, Server, ShieldCheck } from "lucide-react";

export function AnimatedBeamArchitecture({
  dbLatencyMs,
  activePulse = true,
}: {
  dbLatencyMs: number | null;
  activePulse?: boolean;
}) {
  const nodes = [
    {
      id: "client",
      title: "React 19 / Next.js UI",
      subtitle: "App Router · Recharts · Motion",
      icon: Globe,
      color: "from-sky-500/20 to-indigo-500/20 border-sky-500/40 text-sky-500 dark:text-sky-400",
    },
    {
      id: "edge",
      title: "HTTPS / TLS 1.3 Edge",
      subtitle: "HSTS · CSP · ETag · Request-ID",
      icon: Lock,
      color: "from-emerald-500/20 to-teal-500/20 border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
    },
    {
      id: "api",
      title: "Zod Route Handlers",
      subtitle: "Typed REST · Rate-Limited",
      icon: Server,
      color: "from-indigo-500/20 to-violet-500/20 border-indigo-500/40 text-indigo-600 dark:text-indigo-400",
    },
    {
      id: "db",
      title: "Supabase Postgres 17",
      subtitle: dbLatencyMs !== null ? `RLS · Indexed · ${dbLatencyMs.toFixed(1)}ms` : "RLS · 6 Tables · Indexed",
      icon: Database,
      color: "from-amber-500/20 to-orange-500/20 border-amber-500/40 text-amber-600 dark:text-amber-400",
    },
  ];

  return (
    <div className="relative rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-slate-950/60">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          <span>End-to-End Request Lifecycle (Live Telemetry)</span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          TLS 1.3 + Row-Level Security
        </span>
      </div>

      <div className="relative grid grid-cols-1 gap-3 md:grid-cols-4 md:gap-4">
        {/* Animated connector beam behind cards on desktop */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-1/2 hidden h-4 w-[calc(100%-4rem)] -translate-y-1/2 md:block"
          preserveAspectRatio="none"
          viewBox="0 0 800 16"
        >
          <line
            x1="0"
            y1="8"
            x2="800"
            y2="8"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 6"
            className="text-slate-300 dark:text-slate-700"
          />
          {activePulse && (
            <>
              <motion.circle
                cy="8"
                r="4"
                fill="#6366f1"
                initial={{ cx: 0, opacity: 0 }}
                animate={{ cx: [0, 800], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
              />
              <motion.circle
                cy="8"
                r="3.5"
                fill="#10b981"
                initial={{ cx: 800, opacity: 0 }}
                animate={{ cx: [800, 0], opacity: [0, 1, 1, 0] }}
                transition={{
                  duration: 2.6,
                  delay: 1.3,
                  repeat: Infinity,
                  ease: "linear",
                }}
              />
            </>
          )}
        </svg>

        {nodes.map((node) => {
          const Icon = node.icon;
          return (
            <motion.div
              key={node.id}
              whileHover={{ y: -2 }}
              className="relative z-10 flex items-center gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0d111a]"
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-gradient-to-br ${node.color}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {node.title}
                </div>
                <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {node.subtitle}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
