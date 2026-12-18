"use client";

import React, { useRef, useState, useCallback, useEffect } from "react";
import { motion, useSpring, useTransform, type SpringOptions } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Adapted from 21st.dev @ibelick/spotlight (Motion Primitives)
 * with dual obsidian-dark & crisp-light theme support.
 */
export function Spotlight({
  className,
  size = 240,
  springOptions = { bounce: 0, stiffness: 260, damping: 32 },
}: {
  className?: string;
  size?: number;
  springOptions?: SpringOptions;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [parentElement, setParentElement] = useState<HTMLElement | null>(null);

  const mouseX = useSpring(0, springOptions);
  const mouseY = useSpring(0, springOptions);

  const spotlightLeft = useTransform(mouseX, (x) => `${x - size / 2}px`);
  const spotlightTop = useTransform(mouseY, (y) => `${y - size / 2}px`);

  useEffect(() => {
    if (containerRef.current?.parentElement) {
      setParentElement(containerRef.current.parentElement);
    }
  }, []);

  const handleMouseMove = useCallback(
    (event: MouseEvent) => {
      if (!parentElement) return;
      const { left, top } = parentElement.getBoundingClientRect();
      mouseX.set(event.clientX - left);
      mouseY.set(event.clientY - top);
    },
    [mouseX, mouseY, parentElement]
  );

  useEffect(() => {
    if (!parentElement) return;
    const onEnter = () => setIsHovered(true);
    const onLeave = () => setIsHovered(false);

    parentElement.addEventListener("mousemove", handleMouseMove, { passive: true });
    parentElement.addEventListener("mouseenter", onEnter);
    parentElement.addEventListener("mouseleave", onLeave);
    return () => {
      parentElement.removeEventListener("mousemove", handleMouseMove);
      parentElement.removeEventListener("mouseenter", onEnter);
      parentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [parentElement, handleMouseMove]);

  return (
    <motion.div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute rounded-full blur-2xl transition-opacity duration-300",
        "bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.18),rgba(56,189,248,0.08)_45%,transparent_75%)]",
        "dark:bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.24),rgba(56,189,248,0.10)_45%,transparent_75%)]",
        isHovered ? "opacity-100" : "opacity-0",
        className
      )}
      style={{
        width: size,
        height: size,
        left: spotlightLeft,
        top: spotlightTop,
      }}
    />
  );
}

export function SpotlightCard({
  children,
  className,
  spotlightClassName,
  size = 260,
}: {
  children: React.ReactNode;
  className?: string;
  spotlightClassName?: string;
  size?: number;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border transition-colors duration-200",
        "border-slate-200/90 bg-white/90 shadow-sm shadow-slate-900/[0.03] backdrop-blur-md",
        "dark:border-slate-800/90 dark:bg-[#0d111a]/90 dark:shadow-black/30",
        "hover:border-indigo-500/35 dark:hover:border-indigo-400/35",
        className
      )}
    >
      <Spotlight size={size} className={spotlightClassName} />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
