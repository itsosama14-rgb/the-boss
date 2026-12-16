import type { Transition, Variants } from 'motion/react';
import type { AppLang, NavSectionId } from '../types/manager';

// Exponential deceleration curve: snappy start, zero sluggish tail
export const MOTION_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const MOTION_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.65,
};

export const PAGE_TRANSITION_DURATION_S = 0.35;
export const PAGE_REVISIT_DURATION_S = 0.18;
export const PAGE_EXIT_DURATION_S = 0.08;
export const MODAL_TRANSITION_DURATION_S = 0.2;
export const MICRO_TRANSITION_DURATION_S = 0.14;
export const STAGGER_STEP_S = 0.032;
export const MAX_STAGGER_DELAY_S = 0.18;

export const SECTION_ORDER: readonly NavSectionId[] = [
  'dashboard',
  'pos',
  'sales',
  'customers',
  'products',
  'inventory',
  'purchases',
  'suppliers',
  'stores',
  'accounting',
  'expenses',
  'reports',
  'employees',
  'devices',
  'notifications',
  'settings',
] as const;

/**
 * Determines relative navigation direction (+1 forward, -1 backward)
 * across sections so directional page reveals feel spatially grounded.
 */
export function getNavigationDirection(from: NavSectionId, to: NavSectionId): 1 | -1 {
  if (from === to) return 1;
  const fromIdx = SECTION_ORDER.indexOf(from);
  const toIdx = SECTION_ORDER.indexOf(to);
  if (fromIdx === -1 || toIdx === -1) return 1;
  return toIdx > fromIdx ? 1 : -1;
}

/**
 * Computes GPU-friendly page transition variants honoring RTL/LTR direction,
 * first-visit vs revisit speed, and reduced-motion accessibility preferences.
 * Notice: avoids scaling huge page wrappers so GPU rasterization stays feather-light.
 */
export function buildPageTransitionVariants(params: {
  direction: 1 | -1;
  lang: AppLang;
  reducedMotion?: boolean;
  isFirstVisit?: boolean;
}): Variants {
  const { direction, lang, reducedMotion = false, isFirstVisit = true } = params;
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }

  const rtlSign = lang === 'ar' ? -1 : 1;
  const offsetPx = (isFirstVisit ? 10 : 6) * direction * rtlSign;
  const duration = isFirstVisit ? PAGE_TRANSITION_DURATION_S : PAGE_REVISIT_DURATION_S;

  return {
    initial: {
      opacity: 0,
      x: offsetPx,
      y: isFirstVisit ? 8 : 3,
    },
    animate: {
      opacity: 1,
      x: 0,
      y: 0,
      transition: {
        duration,
        ease: MOTION_EASE,
      },
    },
    exit: {
      opacity: 0,
      transition: {
        duration: PAGE_EXIT_DURATION_S,
        ease: MOTION_EASE,
      },
    },
  };
}

/**
 * Sequential stagger container & item pop-in variants for first-visit section reveals.
 */
export function buildStaggerContainerVariants(
  staggerStep = STAGGER_STEP_S,
  reducedMotion = false,
): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 1 },
      visible: { opacity: 1 },
    };
  }
  return {
    hidden: { opacity: 1 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: staggerStep,
        delayChildren: 0.015,
      },
    },
  };
}

export function buildStaggerItemVariants(reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      hidden: { opacity: 1, y: 0, scale: 1 },
      visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.01 } },
    };
  }
  return {
    hidden: { opacity: 0, y: 12, scale: 0.965 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: 0.28,
        ease: MOTION_EASE,
      },
    },
  };
}

export function buildDialogVariants(reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.96, y: 8 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        duration: MODAL_TRANSITION_DURATION_S,
        ease: MOTION_EASE,
      },
    },
    exit: {
      opacity: 0,
      scale: 0.97,
      y: 4,
      transition: {
        duration: 0.14,
        ease: MOTION_EASE,
      },
    },
  };
}

export function buildDrawerVariants(lang: AppLang, reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }
  // Drawer opens from the start side: right in RTL ('100%'), left in LTR ('-100%')
  const hiddenX = lang === 'ar' ? '100%' : '-100%';
  return {
    initial: { x: hiddenX, opacity: 0.9 },
    animate: {
      x: 0,
      opacity: 1,
      transition: {
        duration: 0.24,
        ease: MOTION_EASE,
      },
    },
    exit: {
      x: hiddenX,
      opacity: 0.8,
      transition: {
        duration: 0.18,
        ease: MOTION_EASE,
      },
    },
  };
}

export function buildDropdownVariants(reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.97, y: -4 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        duration: 0.16,
        ease: MOTION_EASE,
      },
    },
    exit: {
      opacity: 0,
      scale: 0.98,
      y: -3,
      transition: {
        duration: 0.1,
        ease: MOTION_EASE,
      },
    },
  };
}

export function buildToastVariants(lang: AppLang, reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }
  return {
    initial: { opacity: 0, y: -8, x: lang === 'ar' ? -8 : 8, scale: 0.97 },
    animate: {
      opacity: 1,
      y: 0,
      x: 0,
      scale: 1,
      transition: { duration: 0.2, ease: MOTION_EASE },
    },
    exit: {
      opacity: 0,
      y: -6,
      scale: 0.97,
      transition: { duration: 0.14, ease: MOTION_EASE },
    },
  };
}

/**
 * Ease-out cubic interpolation helper used by AnimatedNumber KPI counters.
 */
export function interpolateCount(from: number, to: number, progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  const eased = 1 - Math.pow(1 - clamped, 3);
  return from + (to - from) * eased;
}

/**
 * Subtle tactile horizontal shake keyframes for invalid codes / form errors.
 */
export function buildErrorShakeAnimation(reducedMotion = false) {
  if (reducedMotion) {
    return { x: 0, transition: { duration: 0.01 } };
  }
  return {
    x: [0, -7, 7, -5, 5, -2, 0],
    transition: { duration: 0.34, ease: MOTION_EASE },
  };
}

/**
 * Smooth spring confirmation scale & opacity reveal for verified OTP/actions.
 */
export function buildSuccessConfirmVariants(reducedMotion = false): Variants {
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.86, y: 6 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        type: 'spring',
        stiffness: 420,
        damping: 26,
        mass: 0.7,
      },
    },
  };
}

