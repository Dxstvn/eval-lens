"use client";

import React, { useEffect, useState } from "react";
import { useSpring } from "framer-motion";
import { usePrefersReducedMotion } from "@/lib/gsap-setup";

export function NumberTicker({
  value,
  decimals = 3,
  suffix = "",
  prefix = "",
  className = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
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

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {(prefersReduced ? value : rendered).toFixed(decimals)}
      {suffix}
    </span>
  );
}
