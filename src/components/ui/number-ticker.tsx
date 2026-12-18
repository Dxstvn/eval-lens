"use client";

import React, { useEffect, useState } from "react";
import { useSpring } from "framer-motion";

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
  const spring = useSpring(value, { stiffness: 180, damping: 24, mass: 0.6 });
  const [rendered, setRendered] = useState<number>(value);

  useEffect(() => {
    const unsub = spring.on("change", (latest) => {
      setRendered(latest);
    });
    return () => unsub();
  }, [spring]);

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {rendered.toFixed(decimals)}
      {suffix}
    </span>
  );
}
