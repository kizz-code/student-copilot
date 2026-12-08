'use client';

import { useEffect, useRef, useState } from 'react';

/** Typed inline custom properties for the motion utilities in globals.css (`--d`, `--dur`, `--stagger-from`). */
export function cssVars(vars: Record<string, string | number>) {
  return vars as React.CSSProperties;
}

/**
 * When a line growing with the expo-out curve over `dur` ms reaches `q` (0–1) of its
 * length, so a station can light up as the line passes it.
 */
export function reachDelay(q: number, dur: number, start = 0) {
  const k = Math.max(0, Math.min(1, q)) * 0.9;
  return Math.round(start + (-dur / 10) * Math.log2(1 - k));
}

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Rolls a number up to `target`, settling like a departures board. When the target
 * changes it rolls on from the value currently shown rather than from zero.
 */
export function useCountUp(target: number, { duration = 900, delay = 0 }: { duration?: number; delay?: number } = {}) {
  const [value, setValue] = useState(0);
  const shown = useRef(0);

  useEffect(() => {
    if (reducedMotion()) {
      shown.current = target;
      setValue(target);
      return;
    }
    const start = shown.current;
    let raf = 0;
    let t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
      const k = Math.min(1, (t - t0) / duration);
      const v = k === 1 ? target : start + (target - start) * (1 - Math.pow(2, -10 * k));
      shown.current = v;
      setValue(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    const timer = setTimeout(() => (raf = requestAnimationFrame(step)), delay);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, duration, delay]);

  return value;
}

/** A figure that counts up on arrival. Screen readers get the final value only. */
export function CountUp({
  value,
  decimals = 0,
  suffix,
  delay,
  duration,
  className,
}: {
  value: number;
  decimals?: number;
  suffix?: React.ReactNode;
  delay?: number;
  duration?: number;
  className?: string;
}) {
  const v = useCountUp(value, { delay, duration });
  return (
    <span className={className}>
      <span aria-hidden>
        {v.toFixed(decimals)}
        {suffix}
      </span>
      <span className="sr-only">
        {value.toFixed(decimals)}
        {typeof suffix === 'string' ? suffix : ''}
      </span>
    </span>
  );
}
