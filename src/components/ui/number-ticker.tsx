"use client";

import React, { useEffect, useState } from "react";
import { useSpring } from "framer-motion";
import { usePrefersReducedMotion } from "@/lib/gsap-setup";

export function NumberTicker({
  value,
  decimals = 3,
  suffix = "",
  prefix = "",
  signed = false,
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  signed?: boolean;
  className?: string;
}) {
  const prefersReduced = usePrefersReducedMotion();
  const spring = useSpring(value, { stiffness: 260, damping: 28, mass: 0.55 });
  const [rendered, setRendered] = useState<number>(value);

  useEffect(() => {
    const unsub = spring.on("change", (latest) => {
      setRendered(latest);
    });
    return () => unsub();
  }, [spring]);

  useEffect(() => {
    if (prefersReduced) {
      spring.jump(value);
      setRendered(value);
    } else {
      spring.set(value);
    }
  }, [spring, value, prefersReduced]);

  const raw = prefersReduced ? value : rendered;
  const zeroEps = 0.5 * Math.pow(10, -decimals);
  const normalized = Math.abs(raw) < zeroEps ? 0 : raw;
  const signPrefix = signed && normalized > 0 ? "+" : "";

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {signPrefix}
      {normalized.toFixed(decimals)}
      {suffix}
    </span>
  );
}
