"use client";

import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/gsap-setup";

interface SpherePt {
  id: number;
  x: number;
  y: number;
  z: number;
  axisProj: number;
}

const COUNT = 92;
const M_AXIS_RAW = { x: 0.78, y: -0.52, z: 0.34 };
const M_AXIS_NORM = Math.hypot(M_AXIS_RAW.x, M_AXIS_RAW.y, M_AXIS_RAW.z);
const M_AXIS_U = {
  x: M_AXIS_RAW.x / M_AXIS_NORM,
  y: M_AXIS_RAW.y / M_AXIS_NORM,
  z: M_AXIS_RAW.z / M_AXIS_NORM,
};

const SPHERE_PTS: SpherePt[] = Array.from({ length: COUNT }, (_, i) => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (i / (COUNT - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * i;
  const x = Math.cos(theta) * r;
  const z = Math.sin(theta) * r;
  const axisProj = x * M_AXIS_U.x + y * M_AXIS_U.y + z * M_AXIS_U.z;
  return { id: i, x, y, z, axisProj };
});

const SHELL_EDGES: Array<[number, number]> = [];
for (let i = 0; i < COUNT; i += 2) {
  let best = -1;
  let bestD = 999;
  for (let j = 0; j < COUNT; j++) {
    if (i === j) continue;
    const d =
      (SPHERE_PTS[i].x - SPHERE_PTS[j].x) ** 2 +
      (SPHERE_PTS[i].y - SPHERE_PTS[j].y) ** 2 +
      (SPHERE_PTS[i].z - SPHERE_PTS[j].z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = j;
    }
  }
  if (best >= 0) SHELL_EDGES.push([i, best]);
}

function getThemeColors() {
  const s = getComputedStyle(document.documentElement);
  const read = (k: string, fb: string) => s.getPropertyValue(k).trim() || fb;
  const isDark = document.documentElement.classList.contains("dark");
  return {
    isDark,
    signal: read("--signal", "#ff5e3a"),
    amber: read("--amber", "#f5b138"),
    verified: read("--verified", "#29d6a3"),
    telemetry: read("--telemetry", "#5ca9ff"),
    ink: read("--ink", "#f4f2ec"),
  };
}

export function Manifold3DCanvas({
  spreadFactor,
  visualRegime,
  className = "",
}: {
  spreadFactor: number;
  visualRegime: "fail" | "warn" | "pass";
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spreadTargetRef = useRef(spreadFactor);
  const regimeRef = useRef(visualRegime);
  const redrawRef = useRef<(() => void) | null>(null);
  const orbitRef = useRef({
    dragging: false,
    lastX: 0,
    lastY: 0,
    rotY: 0.45,
    rotX: 0.28,
    velY: 0.004,
  });

  useEffect(() => {
    spreadTargetRef.current = spreadFactor;
    redrawRef.current?.();
  }, [spreadFactor]);

  useEffect(() => {
    regimeRef.current = visualRegime;
    redrawRef.current?.();
  }, [visualRegime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    let colors = getThemeColors();
    let currentSpread = spreadTargetRef.current;

    let width = 420;
    let height = 340;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let inView = true;
    let rafId = 0;

    const drawFrame = () => {
      const orb = orbitRef.current;
      if (!orb.dragging && !reduced) {
        orb.rotY += orb.velY;
        orb.velY += (0.0038 - orb.velY) * 0.04;
      }

      currentSpread += (spreadTargetRef.current - currentSpread) * (reduced ? 1 : 0.14);
      const s = currentSpread;
      const regime = regimeRef.current;
      const accent =
        regime === "fail"
          ? colors.signal
          : regime === "warn"
          ? colors.amber
          : colors.verified;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const radius = Math.min(width, height) * 0.38;

      // Ambient manifold glow
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.06, cx, cy, radius * 1.25);
      glow.addColorStop(0, colors.isDark ? `${accent}28` : `${accent}1e`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Calibration outer reticle & meridian ring
      ctx.save();
      ctx.strokeStyle = colors.isDark
        ? "rgba(244,242,236,0.09)"
        : "rgba(17,17,14,0.1)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.05, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * 1.02, radius * 0.34, -0.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const cosY = Math.cos(orb.rotY);
      const sinY = Math.sin(orb.rotY);
      const cosX = Math.cos(orb.rotX);
      const sinX = Math.sin(orb.rotX);

      const project = (x0: number, y0: number, z0: number) => {
        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;
        const sc = 3.2 / (3.2 - z2 * 0.85);
        return { px: cx + x1 * radius * sc, py: cy + y2 * radius * sc, pz: z2, sc };
      };

      // Principal singular axis σ1 (strictly collinear with collapsed points)
      const a0 = project(-1.12 * M_AXIS_U.x, -1.12 * M_AXIS_U.y, -1.12 * M_AXIS_U.z);
      const a1 = project(1.12 * M_AXIS_U.x, 1.12 * M_AXIS_U.y, 1.12 * M_AXIS_U.z);
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = regime === "fail" ? 2.4 : 1.1;
      ctx.globalAlpha = regime === "fail" ? 0.82 : 0.32;
      if (regime !== "fail") ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(a0.px, a0.py);
      ctx.lineTo(a1.px, a1.py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.92;
      ctx.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
      const labelX = Math.max(14, Math.min(width - 46, a1.px + 6));
      const labelY = Math.max(18, Math.min(height - 12, a1.py - 4));
      ctx.fillText("Axis 1", labelX, labelY);
      ctx.restore();

      // Interpolate each vector between 1D collapse spike and isotropic sphere
      const pts = SPHERE_PTS.map((pt) => {
        const t = pt.axisProj * 1.06;
        const colX = t * M_AXIS_U.x;
        const colY = t * M_AXIS_U.y;
        const colZ = t * M_AXIS_U.z;

        const ix = colX + (pt.x - colX) * s;
        const iy = colY + (pt.y - colY) * s;
        const iz = colZ + (pt.z - colZ) * s;
        return { ...project(ix, iy, iz), id: pt.id };
      });

      // Geodesic neighborhood web blooms in as effective rank grows
      if (s > 0.14) {
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 0.9;
        for (let i = 0; i < SHELL_EDGES.length; i++) {
          const [u, v] = SHELL_EDGES[i];
          const pu = pts[u];
          const pv = pts[v];
          const depth = (pu.pz + pv.pz) * 0.5;
          ctx.globalAlpha = Math.max(0.03, ((depth + 1.2) / 2.2) * s * 0.32);
          ctx.beginPath();
          ctx.moveTo(pu.px, pu.py);
          ctx.lineTo(pv.px, pv.py);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw depth-sorted points
      const sorted = [...pts].sort((a, b) => a.pz - b.pz);
      for (let i = 0; i < sorted.length; i++) {
        const pt = sorted[i];
        const depthNorm = Math.max(0, Math.min(1, (pt.pz + 1.1) / 2.2));
        const r = (2.1 + depthNorm * 2.5) * pt.sc;
        ctx.globalAlpha = 0.3 + depthNorm * 0.7;
        ctx.fillStyle = pt.id % 7 === 0 && s > 0.5 ? colors.telemetry : accent;
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      drawFrame();
      if (!reduced && inView) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const requestRedraw = () => {
      if (reduced) {
        drawFrame();
      } else if (inView && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    redrawRef.current = requestRedraw;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(240, rect.width);
      height = Math.max(240, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      drawFrame();
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry?.isIntersecting ?? true;
        if (inView && !reduced && !rafId) {
          rafId = window.requestAnimationFrame(tick);
        } else if (!inView && rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    const mo = new MutationObserver(() => {
      colors = getThemeColors();
      drawFrame();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    if (!reduced) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      redrawRef.current = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Interactive 3D visualization of model output spread. Drag to rotate and compare 1-line collapse versus healthy spread."
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        orbitRef.current.dragging = true;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
      }}
      onPointerMove={(e) => {
        if (!orbitRef.current.dragging) return;
        const dx = e.clientX - orbitRef.current.lastX;
        const dy = e.clientY - orbitRef.current.lastY;
        orbitRef.current.rotY += dx * 0.01;
        orbitRef.current.rotX = Math.max(
          -1.05,
          Math.min(1.05, orbitRef.current.rotX + dy * 0.01)
        );
        orbitRef.current.velY = dx * 0.004;
        orbitRef.current.lastX = e.clientX;
        orbitRef.current.lastY = e.clientY;
        redrawRef.current?.();
      }}
      onPointerUp={(e) => {
        orbitRef.current.dragging = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={(e) => {
        orbitRef.current.dragging = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      className={`h-full w-full cursor-grab touch-pan-y active:cursor-grabbing ${className}`}
    />
  );
}
