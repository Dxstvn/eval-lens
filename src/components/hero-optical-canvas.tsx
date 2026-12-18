"use client";

import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/gsap-setup";

export type HeroGeometryMode = "isotropic" | "collapsed" | "mirage";

interface Vec3Point {
  id: number;
  sx: number;
  sy: number;
  sz: number;
  axisProj: number;
  group: "contradiction" | "paraphrase" | "anchor";
  mirageX: number;
  mirageY: number;
  mirageZ: number;
  size: number;
}

const POINT_COUNT = 138;

// Exact unit vector for principal singular axis σ1 (shared by both collapsed points & axis beam)
const AXIS_RAW = { x: 0.76, y: -0.54, z: 0.36 };
const AXIS_NORM = Math.hypot(AXIS_RAW.x, AXIS_RAW.y, AXIS_RAW.z);
const AXIS_U = {
  x: AXIS_RAW.x / AXIS_NORM,
  y: AXIS_RAW.y / AXIS_NORM,
  z: AXIS_RAW.z / AXIS_NORM,
};

// Exact 3D cluster separation normal & orthonormal plane basis (B1, B2) for Mirage mode
const MIRAGE_SEP_RAW = { x: 0.52, y: 0.24, z: 0.1 };
const MIRAGE_SEP_NORM = Math.hypot(MIRAGE_SEP_RAW.x, MIRAGE_SEP_RAW.y, MIRAGE_SEP_RAW.z);
const MIRAGE_N = {
  x: MIRAGE_SEP_RAW.x / MIRAGE_SEP_NORM,
  y: MIRAGE_SEP_RAW.y / MIRAGE_SEP_NORM,
  z: MIRAGE_SEP_RAW.z / MIRAGE_SEP_NORM,
};
const B1_RAW = { x: -MIRAGE_N.y, y: MIRAGE_N.x, z: 0 };
const B1_NORM = Math.hypot(B1_RAW.x, B1_RAW.y, B1_RAW.z);
const MIRAGE_B1 = { x: B1_RAW.x / B1_NORM, y: B1_RAW.y / B1_NORM, z: 0 };
const MIRAGE_B2 = {
  x: MIRAGE_N.y * MIRAGE_B1.z - MIRAGE_N.z * MIRAGE_B1.y,
  y: MIRAGE_N.z * MIRAGE_B1.x - MIRAGE_N.x * MIRAGE_B1.z,
  z: MIRAGE_N.x * MIRAGE_B1.y - MIRAGE_N.y * MIRAGE_B1.x,
};

const GEOMETRY_POINTS: Vec3Point[] = Array.from({ length: POINT_COUNT }, (_, i) => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (i / (POINT_COUNT - 1)) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * i;
  const sx = Math.cos(theta) * r;
  const sz = Math.sin(theta) * r;
  const sy = y;
  const axisProj = sx * AXIS_U.x + sy * AXIS_U.y + sz * AXIS_U.z;

  // Deterministic group assignment for Mirage mode:
  // Tight crimson contradictions centered at -0.52 * MIRAGE_N vs wider emerald paraphrases at +0.52 * MIRAGE_N
  const isContradiction = i % 3 !== 0;
  const localScale = isContradiction
    ? 0.1 + ((i * 19) % 15) * 0.013
    : 0.22 + ((i * 23) % 15) * 0.022;
  const offsetSign = isContradiction ? -0.52 : 0.56;
  const mirageX = MIRAGE_N.x * offsetSign + sx * localScale;
  const mirageY = MIRAGE_N.y * offsetSign + sy * localScale;
  const mirageZ = MIRAGE_N.z * offsetSign + sz * localScale;

  return {
    id: i,
    sx,
    sy,
    sz,
    axisProj,
    group: i % 11 === 0 ? "anchor" : isContradiction ? "contradiction" : "paraphrase",
    mirageX,
    mirageY,
    mirageZ,
    size: i % 11 === 0 ? 3.2 : 1.7 + (i % 4) * 0.45,
  };
});

// Precompute sparse k-NN edges on the Fibonacci sphere for luminous geodesic chords
const GEODESIC_EDGES: Array<[number, number]> = [];
for (let i = 0; i < POINT_COUNT; i += 2) {
  const a = GEOMETRY_POINTS[i];
  let best1 = -1;
  let bestD1 = 999;
  let best2 = -1;
  let bestD2 = 999;
  for (let j = 0; j < POINT_COUNT; j++) {
    if (i === j) continue;
    const b = GEOMETRY_POINTS[j];
    const d =
      (a.sx - b.sx) ** 2 + (a.sy - b.sy) ** 2 + (a.sz - b.sz) ** 2;
    if (d < bestD1) {
      bestD2 = bestD1;
      best2 = best1;
      bestD1 = d;
      best1 = j;
    } else if (d < bestD2) {
      bestD2 = d;
      best2 = j;
    }
  }
  if (best1 >= 0) GEODESIC_EDGES.push([i, best1]);
  if (best2 >= 0 && i % 4 === 0) GEODESIC_EDGES.push([i, best2]);
}

function readPalette() {
  const styles = getComputedStyle(document.documentElement);
  const get = (k: string, fallback: string) => styles.getPropertyValue(k).trim() || fallback;
  const isDark = document.documentElement.classList.contains("dark");
  return {
    isDark,
    signal: get("--signal", "#ff5e3a"),
    verified: get("--verified", "#29d6a3"),
    telemetry: get("--telemetry", "#5ca9ff"),
    amber: get("--amber", "#f5b138"),
    ink: get("--ink", "#f4f2ec"),
    line: get("--line", "rgba(244,242,236,0.1)"),
  };
}

export function HeroOpticalCanvas({
  mode,
  className = "",
}: {
  mode: HeroGeometryMode;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<HeroGeometryMode>(mode);
  const redrawRef = useRef<(() => void) | null>(null);
  const dragRef = useRef({
    active: false,
    lastX: 0,
    lastY: 0,
    rotY: 0.35,
    rotX: 0.24,
    velY: 0.0022,
    velX: 0,
  });
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    modeRef.current = mode;
    redrawRef.current?.();
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    let palette = readPalette();

    // Smoothly interpolated positions per particle
    const currX = new Float32Array(POINT_COUNT);
    const currY = new Float32Array(POINT_COUNT);
    const currZ = new Float32Array(POINT_COUNT);

    const targetFor = (p: Vec3Point, m: HeroGeometryMode) => {
      if (m === "collapsed") {
        // Strictly collinear with AXIS_U
        const t = p.axisProj * 1.08;
        return {
          x: t * AXIS_U.x,
          y: t * AXIS_U.y,
          z: t * AXIS_U.z,
        };
      }
      if (m === "mirage") {
        return { x: p.mirageX, y: p.mirageY, z: p.mirageZ };
      }
      return { x: p.sx, y: p.sy, z: p.sz };
    };

    for (let i = 0; i < POINT_COUNT; i++) {
      const t = targetFor(GEOMETRY_POINTS[i], modeRef.current);
      currX[i] = t.x;
      currY[i] = t.y;
      currZ[i] = t.z;
    }

    let width = 600;
    let height = 560;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let inView = true;
    let rafId = 0;
    let frame = 0;

    const renderFrame = () => {
      frame += 1;
      const m = modeRef.current;
      const d = dragRef.current;

      if (!d.active && !reduced) {
        d.rotY += d.velY;
        d.rotX += d.velX;
        d.velY += (0.0022 - d.velY) * 0.035;
        d.velX *= 0.94;
        d.rotX = Math.max(-0.9, Math.min(0.9, d.rotX));
      }

      const lerpRate = reduced ? 1 : 0.075;
      for (let i = 0; i < POINT_COUNT; i++) {
        const tgt = targetFor(GEOMETRY_POINTS[i], m);
        currX[i] += (tgt.x - currX[i]) * lerpRate;
        currY[i] += (tgt.y - currY[i]) * lerpRate;
        currZ[i] += (tgt.z - currZ[i]) * lerpRate;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const radius = Math.min(width, height) * 0.36;

      // Ambient optical halo
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 1.42);
      const glowColor =
        m === "collapsed"
          ? palette.signal
          : m === "mirage"
          ? palette.amber
          : palette.verified;
      halo.addColorStop(0, palette.isDark ? `${glowColor}26` : `${glowColor}1c`);
      halo.addColorStop(0.55, palette.isDark ? `${palette.telemetry}10` : `${palette.telemetry}0c`);
      halo.addColorStop(1, "transparent");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.42, 0, Math.PI * 2);
      ctx.fill();

      // Precision calibration reticles
      ctx.save();
      ctx.strokeStyle = palette.isDark
        ? "rgba(244,242,236,0.08)"
        : "rgba(17,17,14,0.09)";
      ctx.lineWidth = 1;

      [0.48, 0.86, 1.18].forEach((scale, idx) => {
        ctx.beginPath();
        if (idx === 1) ctx.setLineDash([3, 6]);
        else ctx.setLineDash([]);
        ctx.arc(cx, cy, radius * scale, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Subtle tilted equator ellipse
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * 1.02, radius * 0.31, -0.22, 0, Math.PI * 2);
      ctx.stroke();

      // Cardinal ticks
      const tickOuter = radius * 1.24;
      const tickInner = radius * 1.13;
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * tickInner, cy + Math.sin(ang) * tickInner);
        ctx.lineTo(cx + Math.cos(ang) * tickOuter, cy + Math.sin(ang) * tickOuter);
        ctx.stroke();
      }
      ctx.restore();

      const cosY = Math.cos(d.rotY);
      const sinY = Math.sin(d.rotY);
      const cosX = Math.cos(d.rotX);
      const sinX = Math.sin(d.rotX);

      const project3D = (x0: number, y0: number, z0: number) => {
        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;
        const sc = 3.15 / (3.15 - z2 * 0.85);
        return { x: cx + x1 * radius * sc, y: cy + y2 * radius * sc, z: z2, sc };
      };

      // Project all points into 2D screen space + apply gentle pointer refractive lens
      const projected = new Array<{
        px: number;
        py: number;
        pz: number;
        scale: number;
        idx: number;
      }>(POINT_COUNT);

      const ptr = pointerRef.current;

      for (let i = 0; i < POINT_COUNT; i++) {
        const pr = project3D(currX[i], currY[i], currZ[i]);
        let px = pr.x;
        let py = pr.y;

        // Interactive optical refractive lens near pointer
        if (ptr.active && !reduced) {
          const dx = px - ptr.x;
          const dy = py - ptr.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < 120) {
            const push = (1 - dist / 120) * 16;
            px += (dx / dist) * push;
            py += (dy / dist) * push;
          }
        }

        projected[i] = { px, py, pz: pr.z, scale: pr.sc, idx: i };
      }

      // Draw Mode-Specific Structural 3D Axis / Separating Hyperplane
      ctx.save();
      if (m === "collapsed") {
        // Principal singular axis σ1 beam — exact collinear match with collapsed points
        const a = project3D(-1.14 * AXIS_U.x, -1.14 * AXIS_U.y, -1.14 * AXIS_U.z);
        const b = project3D(1.14 * AXIS_U.x, 1.14 * AXIS_U.y, 1.14 * AXIS_U.z);
        ctx.strokeStyle = palette.signal;
        ctx.globalAlpha = 0.78;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else if (m === "mirage") {
        // True 3D separating hyperplane ring + diameter orthogonal to cluster separation normal
        ctx.strokeStyle = palette.amber;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.62;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        const segs = 48;
        const planeR = 1.02;
        for (let s = 0; s <= segs; s++) {
          const ang = (s / segs) * Math.PI * 2;
          const ca = Math.cos(ang) * planeR;
          const sa = Math.sin(ang) * planeR;
          const p = project3D(
            ca * MIRAGE_B1.x + sa * MIRAGE_B2.x,
            ca * MIRAGE_B1.y + sa * MIRAGE_B2.y,
            ca * MIRAGE_B1.z + sa * MIRAGE_B2.z
          );
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.globalAlpha = 0.24;
        ctx.setLineDash([]);
        const p1 = project3D(-planeR * MIRAGE_B1.x, -planeR * MIRAGE_B1.y, -planeR * MIRAGE_B1.z);
        const p2 = project3D(planeR * MIRAGE_B1.x, planeR * MIRAGE_B1.y, planeR * MIRAGE_B1.z);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
      ctx.restore();

      // Draw Geodesic Chords
      ctx.save();
      ctx.lineWidth = 0.9;
      for (let e = 0; e < GEODESIC_EDGES.length; e++) {
        const [ia, ib] = GEODESIC_EDGES[e];
        const pa = projected[ia];
        const pb = projected[ib];
        const depth = (pa.pz + pb.pz) * 0.5;
        const alphaBase = m === "collapsed" ? 0.14 : m === "mirage" ? 0.16 : 0.28;
        const alpha = Math.max(0.04, alphaBase * ((depth + 1.3) / 2.3));

        // Brighten filaments near interactive pointer
        let boost = 0;
        if (ptr.active && !reduced) {
          const midX = (pa.px + pb.px) * 0.5;
          const midY = (pa.py + pb.py) * 0.5;
          const dist = Math.hypot(midX - ptr.x, midY - ptr.y);
          if (dist < 130) boost = (1 - dist / 130) * 0.45;
        }

        ctx.strokeStyle =
          m === "collapsed"
            ? palette.signal
            : m === "mirage"
            ? GEOMETRY_POINTS[ia].group === "contradiction"
              ? palette.signal
              : palette.verified
            : ia % 4 === 0
            ? palette.telemetry
            : palette.verified;
        ctx.globalAlpha = Math.min(0.85, alpha + boost);
        ctx.beginPath();
        ctx.moveTo(pa.px, pa.py);
        ctx.lineTo(pb.px, pb.py);
        ctx.stroke();
      }
      ctx.restore();

      // Depth-sort points back to front
      const sorted = [...projected].sort((a, b) => a.pz - b.pz);
      for (let s = 0; s < sorted.length; s++) {
        const pt = sorted[s];
        const meta = GEOMETRY_POINTS[pt.idx];
        const depthNorm = Math.max(0, Math.min(1, (pt.pz + 1.1) / 2.2));
        const dotR = meta.size * pt.scale * (0.72 + depthNorm * 0.48);

        let fill = palette.verified;
        if (m === "collapsed") {
          fill = meta.group === "anchor" ? palette.amber : palette.signal;
        } else if (m === "mirage") {
          fill = meta.group === "contradiction" ? palette.signal : palette.verified;
        } else {
          fill =
            meta.group === "anchor"
              ? palette.signal
              : pt.idx % 3 === 0
              ? palette.telemetry
              : palette.verified;
        }

        ctx.globalAlpha = 0.28 + depthNorm * 0.72;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, dotR, 0, Math.PI * 2);
        ctx.fill();

        // Subtle luminous ring on anchor vectors
        if (meta.group === "anchor" && depthNorm > 0.55) {
          ctx.globalAlpha = 0.32 * depthNorm;
          ctx.strokeStyle = fill;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(
            pt.px,
            pt.py,
            dotR + 3.5 + (reduced ? 0 : Math.sin(frame * 0.05 + pt.idx) * 1.2),
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = () => {
      renderFrame();
      if (!reduced && inView) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const requestRedraw = () => {
      if (reduced) {
        renderFrame();
      } else if (inView && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    redrawRef.current = requestRedraw;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(280, rect.width);
      height = Math.max(280, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      renderFrame();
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
      palette = readPalette();
      renderFrame();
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
      aria-label="Interactive 3D semantic manifold visualization. Drag to orbit or hover to refract vectors."
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current.active = true;
        dragRef.current.lastX = e.clientX;
        dragRef.current.lastY = e.clientY;
      }}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        };
        if (dragRef.current.active) {
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current.rotY += dx * 0.0085;
          dragRef.current.rotX = Math.max(
            -0.95,
            Math.min(0.95, dragRef.current.rotX + dy * 0.0085)
          );
          dragRef.current.velY = dx * 0.003;
          dragRef.current.velX = dy * 0.003;
          dragRef.current.lastX = e.clientX;
          dragRef.current.lastY = e.clientY;
          redrawRef.current?.();
        }
      }}
      onPointerUp={(e) => {
        dragRef.current.active = false;
        if (e.pointerType !== "mouse") {
          pointerRef.current.active = false;
        }
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={(e) => {
        dragRef.current.active = false;
        pointerRef.current.active = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
        pointerRef.current.active = false;
      }}
      className={`h-full w-full cursor-grab touch-pan-y active:cursor-grabbing ${className}`}
    />
  );
}
