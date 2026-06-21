"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DEFAULT_RANGE, type TimeRange } from "./metrics";

interface RangeState {
  range: TimeRange;
  setRange: (r: TimeRange) => void;
}

const RangeContext = createContext<RangeState | null>(null);

export function RangeProvider({ children }: { children: ReactNode }) {
  const [range, setRange] = useState<TimeRange>(DEFAULT_RANGE);
  return <RangeContext.Provider value={{ range, setRange }}>{children}</RangeContext.Provider>;
}

export function useRange(): RangeState {
  const ctx = useContext(RangeContext);
  if (!ctx) throw new Error("useRange must be used within RangeProvider");
  return ctx;
}
