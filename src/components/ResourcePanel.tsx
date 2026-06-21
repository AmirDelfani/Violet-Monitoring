"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";

interface Props {
  title: string;
  icon?: ReactNode;
  headerRight?: ReactNode;
  children: ReactNode;
  className?: string;
  delay?: number;
}

export function ResourcePanel({ title, icon, headerRight, children, className, delay = 0 }: Props) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: EASE_OUT }}
      whileHover={{ y: -3 }}
      className={cn(
        "panel group p-4 transition-colors hover:border-border-strong sm:p-5",
        className,
      )}
    >
      <header className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {icon && (
            <span className="grid size-7 place-items-center rounded-lg bg-accent/10 text-accent transition-colors group-hover:bg-accent/20">
              {icon}
            </span>
          )}
          <h3 className="text-sm font-medium text-content">{title}</h3>
        </div>
        {headerRight}
      </header>
      {children}
    </motion.section>
  );
}
