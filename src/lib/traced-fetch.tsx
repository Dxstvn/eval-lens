"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import type { NetworkTraceEntry } from "./types";

interface TraceContextValue {
  traces: NetworkTraceEntry[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  clearTraces: () => void;
  lastPulseAt: number;
  tracedFetch: <T = unknown>(
    path: string,
    init?: {
      method?: "GET" | "POST" | "DELETE";
      body?: unknown;
      signal?: AbortSignal;
    }
  ) => Promise<{ ok: boolean; status: number; data: T; trace: NetworkTraceEntry }>;
}

const TraceContext = createContext<TraceContextValue | null>(null);

export function TraceProvider({ children }: { children: React.ReactNode }) {
  const [traces, setTraces] = useState<NetworkTraceEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastPulseAt, setLastPulseAt] = useState<number>(0);

  const clearTraces = useCallback(() => setTraces([]), []);

  const tracedFetch = useCallback(
    async <T = unknown,>(
      path: string,
      init?: {
        method?: "GET" | "POST" | "DELETE";
        body?: unknown;
        signal?: AbortSignal;
      }
    ) => {
      const method = init?.method ?? "GET";
      const t0 = performance.now();
      const res = await fetch(path, {
        method,
        signal: init?.signal,
        headers:
          init?.body !== undefined
            ? { "Content-Type": "application/json" }
            : undefined,
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      const durationMs = Number((performance.now() - t0).toFixed(1));
      const rawText = await res.text();
      let data: T;
      try {
        data = (rawText ? JSON.parse(rawText) : {}) as T;
      } catch {
        data = {
          error: rawText.slice(0, 240) || `HTTP ${res.status}`,
        } as T;
      }

      const trace: NetworkTraceEntry = {
        id:
          res.headers.get("x-request-id") ??
          `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        method,
        path,
        status: res.status,
        durationMs,
        serverTiming: res.headers.get("server-timing"),
        requestId: res.headers.get("x-request-id"),
        cacheControl: res.headers.get("cache-control"),
        requestBody: init?.body,
        responsePreview: data,
        timestamp: new Date().toISOString(),
      };

      setTraces((prev) => [trace, ...prev].slice(0, 40));
      setLastPulseAt(Date.now());
      return { ok: res.ok, status: res.status, data, trace };
    },
    []
  );

  return (
    <TraceContext.Provider
      value={{
        traces,
        drawerOpen,
        setDrawerOpen,
        clearTraces,
        lastPulseAt,
        tracedFetch,
      }}
    >
      {children}
    </TraceContext.Provider>
  );
}

export function useTrace() {
  const ctx = useContext(TraceContext);
  if (!ctx) {
    throw new Error("useTrace must be used within TraceProvider");
  }
  return ctx;
}
