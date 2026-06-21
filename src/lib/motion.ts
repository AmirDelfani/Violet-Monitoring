/** Shared Framer Motion variants & transitions for a cohesive feel. */

import type { Variants, Transition } from "motion/react";

/** Smooth, slightly overshooting ease used across entrances. */
export const EASE_OUT: Transition["ease"] = [0.22, 1, 0.36, 1];

export const spring: Transition = { type: "spring", stiffness: 120, damping: 20 };
export const springSoft: Transition = { type: "spring", stiffness: 90, damping: 22 };
export const springSnappy: Transition = { type: "spring", stiffness: 400, damping: 30 };

/** Container that staggers its children on mount. */
export const staggerContainer: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

/** Child that rises + fades in; pairs with staggerContainer. */
export const riseItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE_OUT } },
};

/** Hover lift for interactive cards. */
export const hoverLift = {
  whileHover: { y: -3, transition: { duration: 0.2, ease: EASE_OUT } },
} as const;
