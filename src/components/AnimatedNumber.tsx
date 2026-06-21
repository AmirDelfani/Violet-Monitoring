"use client";

import { useEffect } from "react";
import { useMotionValue, useSpring, useTransform, motion } from "motion/react";

interface Props {
  value: number;
  digits?: number;
  className?: string;
}

/** Smoothly tweens to `value` on change. */
export function AnimatedNumber({ value, digits = 1, className }: Props) {
  const mv = useMotionValue(value);
  const spring = useSpring(mv, { stiffness: 120, damping: 22, mass: 0.6 });
  const text = useTransform(spring, (v) => v.toFixed(digits));

  useEffect(() => {
    mv.set(value);
  }, [value, mv]);

  return <motion.span className={className}>{text}</motion.span>;
}
