import type { Transition, Variants } from 'motion/react';
import type { AppLang, NavSectionId } from '../types/manager';

export const MOTION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const MOTION_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.75,
};

export const PAGE_TRANSITION_DURATION_S = 0.38; // Within 350-450ms spec
export const PAGE_EXIT_DURATION_S = 0.16;
export const MODAL_TRANSITION_DURATION_S = 0.24;
export const MICRO_TRANSITION_DURATION_S = 0.16;
export const STAGGER_STEP_S = 0.045;
export const MAX_STAGGER_DELAY_S = 0.28;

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
 * Computes GPU-friendly page transition variants honoring RTL/LTR direction
 * and reduced-motion accessibility preferences.
 */
export function buildPageTransitionVariants(params: {
  direction: 1 | -1;
  lang: AppLang;
  reducedMotion?: boolean;
}): Variants {
  const { direction, lang, reducedMotion = false } = params;
  if (reducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.01 } },
      exit: { opacity: 0, transition: { duration: 0.01 } },
    };
  }

  // In RTL (Arabic), forward progress glides gently from start (right) to end (left) or subtle depth
  const rtlSign = lang === 'ar' ? -1 : 1;
  const offsetPx = 18 * direction * rtlSign;

  return {
    initial: {
      opacity: 0,
      scale: 0.986,
      x: offsetPx,
      y: 6,
    },
    animate: {
      opacity: 1,
      scale: 1,
      x: 0,
      y: 0,
      transition: {
        duration: PAGE_TRANSITION_DURATION_S,
        ease: MOTION_EASE,
      },
    },
    exit: {
      opacity: 0,
      scale: 0.992,
      x: -offsetPx * 0.55,
      y: -4,
      transition: {
        duration: PAGE_EXIT_DURATION_S,
        ease: MOTION_EASE,
      },
    },
  };
}

/**
 * Sequential stagger container & item variants for dashboard cards & lists.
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
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: staggerStep,
        delayChildren: 0.03,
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
    hidden: { opacity: 0, y: 12, scale: 0.985 },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: 0.34,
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
    initial: { opacity: 0, scale: 0.95, y: 12 },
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
      y: 8,
      transition: {
        duration: 0.16,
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
    initial: { x: hiddenX, opacity: 0.8 },
    animate: {
      x: 0,
      opacity: 1,
      transition: {
        duration: 0.28,
        ease: MOTION_EASE,
      },
    },
    exit: {
      x: hiddenX,
      opacity: 0.6,
      transition: {
        duration: 0.2,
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
    initial: { opacity: 0, scale: 0.97, y: -6 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: {
        duration: 0.18,
        ease: MOTION_EASE,
      },
    },
    exit: {
      opacity: 0,
      scale: 0.97,
      y: -4,
      transition: {
        duration: 0.12,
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
    initial: { opacity: 0, y: -10, x: lang === 'ar' ? -10 : 10, scale: 0.97 },
    animate: {
      opacity: 1,
      y: 0,
      x: 0,
      scale: 1,
      transition: { duration: 0.24, ease: MOTION_EASE },
    },
    exit: {
      opacity: 0,
      y: -8,
      scale: 0.97,
      transition: { duration: 0.16, ease: MOTION_EASE },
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
