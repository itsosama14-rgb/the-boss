import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from 'motion/react';
import { ChevronDown } from 'lucide-react';
import type { AppLang } from '../types/manager';
import {
  buildDialogVariants,
  buildDrawerVariants,
  buildDropdownVariants,
  buildPageTransitionVariants,
  buildStaggerContainerVariants,
  buildStaggerItemVariants,
  buildToastVariants,
  interpolateCount,
  MICRO_TRANSITION_DURATION_S,
  MOTION_EASE,
  STAGGER_STEP_S,
} from '../utils/motionPresets';

/**
 * Returns true only on pointer devices that natively support hover (desktop/laptop),
 * disabling nonessential hover animations on Android/iOS touchscreens.
 */
export function useCanHover(): boolean {
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    setCanHover(mq.matches);
    const handler = (e: MediaQueryListEvent) => setCanHover(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return canHover;
}

/* -------------------------------------------------------------------------- */
/* 1. Page Transition Container (~380ms subtle fade, scale & directional)     */
/* -------------------------------------------------------------------------- */
interface PageTransitionProps {
  pageKey: string;
  direction: 1 | -1;
  lang: AppLang;
  children: React.ReactNode;
  className?: string;
}

export const PageTransition: React.FC<PageTransitionProps> = ({
  pageKey,
  direction,
  lang,
  children,
  className = '',
}) => {
  const reduced = Boolean(useReducedMotion());
  const variants = buildPageTransitionVariants({
    direction,
    lang,
    reducedMotion: reduced,
  });

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pageKey}
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Sequential Stagger Grid / Cards (opacity + subtle vertical reveal)      */
/* -------------------------------------------------------------------------- */
interface MotionStaggerGridProps {
  children: React.ReactNode;
  className?: string;
  staggerStep?: number;
}

export const MotionStaggerGrid: React.FC<MotionStaggerGridProps> = ({
  children,
  className = '',
  staggerStep = STAGGER_STEP_S,
}) => {
  const reduced = Boolean(useReducedMotion());
  return (
    <motion.div
      variants={buildStaggerContainerVariants(staggerStep, reduced)}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface MotionStaggerItemProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  hoverLift?: boolean;
}

export const MotionStaggerItem: React.FC<MotionStaggerItemProps> = ({
  children,
  hoverLift = false,
  className = '',
  ...rest
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();
  const enableLift = hoverLift && canHover && !reduced;

  return (
    <motion.div
      variants={buildStaggerItemVariants(reduced)}
      whileHover={
        enableLift
          ? {
              y: -3,
              transition: { duration: MICRO_TRANSITION_DURATION_S, ease: MOTION_EASE },
            }
          : undefined
      }
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Interactive Card & Button Micro-Interactions                            */
/* -------------------------------------------------------------------------- */
interface MotionCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  hoverLift?: boolean;
}

export const MotionCard: React.FC<MotionCardProps> = ({
  children,
  hoverLift = true,
  className = '',
  ...rest
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();
  const enableLift = hoverLift && canHover && !reduced;

  return (
    <motion.div
      whileHover={
        enableLift
          ? {
              y: -3,
              transition: { duration: MICRO_TRANSITION_DURATION_S, ease: MOTION_EASE },
            }
          : undefined
      }
      className={`transition-shadow duration-200 ${enableLift ? 'hover:shadow-lg' : ''} ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
};

interface MotionButtonProps extends HTMLMotionProps<'button'> {
  children: React.ReactNode;
}

export const MotionButton: React.FC<MotionButtonProps> = ({
  children,
  disabled,
  className = '',
  type = 'button',
  ...rest
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();
  const interactive = !disabled && !reduced;

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileHover={
        interactive && canHover
          ? { y: -1, transition: { duration: 0.14, ease: MOTION_EASE } }
          : undefined
      }
      whileTap={
        interactive
          ? { scale: 0.97, transition: { duration: 0.08, ease: MOTION_EASE } }
          : undefined
      }
      className={className}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. KPI & Total Count-Up Number                                             */
/* -------------------------------------------------------------------------- */
interface AnimatedNumberProps {
  value: number;
  formatter: (val: number) => string;
  durationMs?: number;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  formatter,
  durationMs = 540,
  className = '',
}) => {
  const reduced = Boolean(useReducedMotion());
  const [displayValue, setDisplayValue] = useState<number>(reduced ? value : 0);
  const previousRef = useRef<number>(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      previousRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = previousRef.current;
    if (Math.abs(from - value) < 0.001) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const startTs = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTs;
      const progress = Math.min(1, elapsed / durationMs);
      const next = interpolateCount(from, value, progress);
      setDisplayValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        previousRef.current = value;
        setDisplayValue(value);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      previousRef.current = value;
    };
  }, [value, durationMs, reduced]);

  return <span className={`tabular-nums ${className}`}>{formatter(displayValue)}</span>;
};

/* -------------------------------------------------------------------------- */
/* 5. Modal Dialog & Slide-Over Drawer (AnimatePresence fade + slide/scale)   */
/* -------------------------------------------------------------------------- */
interface MotionModalProps {
  isOpen: boolean;
  onClose?: () => void;
  ariaLabel?: string;
  alignTop?: boolean;
  fullScreen?: boolean;
  backdropClassName?: string;
  children: React.ReactNode;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  alignTop = false,
  fullScreen = false,
  backdropClassName = 'bg-black/60 backdrop-blur-[2px]',
  children,
}) => {
  const reduced = Boolean(useReducedMotion());

  useEffect(() => {
    if (!isOpen || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const dialogVariants = buildDialogVariants(reduced);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduced ? 0.01 : 0.18 } }}
          exit={{ opacity: 0, transition: { duration: reduced ? 0.01 : 0.14 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) onClose();
          }}
          className={`fixed inset-0 z-50 flex ${
            fullScreen
              ? 'flex-col'
              : alignTop
                ? 'items-start justify-center p-4 pt-16'
                : 'items-center justify-center p-4'
          } ${backdropClassName}`}
        >
          {fullScreen ? (
            <motion.div
              variants={dialogVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              {children}
            </motion.div>
          ) : (
            <motion.div
              variants={dialogVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="w-full flex justify-center"
            >
              {children}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface MotionDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLang;
  ariaLabel?: string;
  children: React.ReactNode;
}

export const MotionDrawer: React.FC<MotionDrawerProps> = ({
  isOpen,
  onClose,
  lang,
  ariaLabel,
  children,
}) => {
  const reduced = Boolean(useReducedMotion());

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className="fixed inset-0 z-50 flex"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: reduced ? 0.01 : 0.2 } }}
            exit={{ opacity: 0, transition: { duration: reduced ? 0.01 : 0.16 } }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <motion.div
            variants={buildDrawerVariants(lang, reduced)}
            initial="initial"
            animate="animate"
            exit="exit"
            className="relative z-10 w-80 max-w-[85vw] h-full glass-sidebar p-4 overflow-y-auto"
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Smooth Dropdown Container & Glass Select Menu                           */
/* -------------------------------------------------------------------------- */
interface MotionDropdownProps {
  isOpen: boolean;
  children: React.ReactNode;
  className?: string;
}

export const MotionDropdown: React.FC<MotionDropdownProps> = ({
  isOpen,
  children,
  className = '',
}) => {
  const reduced = Boolean(useReducedMotion());
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          variants={buildDropdownVariants(reduced)}
          initial="initial"
          animate="animate"
          exit="exit"
          style={{ transformOrigin: 'top center' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface GlassDropdownOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface GlassDropdownProps {
  value: string;
  options: GlassDropdownOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
}

export const GlassDropdown: React.FC<GlassDropdownProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between gap-2 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white/85 dark:bg-[#0F3D36] px-3 py-1.5 text-xs font-medium hover:border-[#1CA88A] transition whitespace-nowrap"
      >
        <span className="truncate">{selected?.label || value}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : 'rotate-0'
          }`}
        />
      </button>

      <MotionDropdown
        isOpen={open}
        className="absolute top-full mt-1.5 min-w-[160px] end-0 z-40 glass-sidebar rounded-2xl p-1.5 shadow-xl max-h-60 overflow-y-auto"
      >
        <ul role="listbox" aria-label={ariaLabel} className="space-y-0.5">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full text-start px-3 py-1.5 rounded-xl text-xs transition flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white font-semibold'
                      : 'hover:bg-emerald-950/5 dark:hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {opt.sublabel && (
                    <span className="text-[10px] opacity-75 font-mono-tabular">{opt.sublabel}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </MotionDropdown>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 7. Notifications & Animated Banners                                        */
/* -------------------------------------------------------------------------- */
interface AnimatedAlertBannerProps {
  message: string;
  tone: 'status' | 'error' | 'warning';
  lang?: AppLang;
  className?: string;
}

export const AnimatedAlertBanner: React.FC<AnimatedAlertBannerProps> = ({
  message,
  tone,
  lang = 'ar',
  className = '',
}) => {
  const reduced = Boolean(useReducedMotion());
  const toneClasses =
    tone === 'error'
      ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
      : tone === 'warning'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          key={`${tone}_${message}`}
          role={tone === 'error' ? 'alert' : 'status'}
          variants={buildToastVariants(lang, reduced)}
          initial="initial"
          animate="animate"
          exit="exit"
          className={`rounded-xl border p-3 text-sm ${toneClasses} ${className}`}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Stock Level Bar Indicator                                               */
/* -------------------------------------------------------------------------- */
interface StockLevelMeterProps {
  currentQty: number;
  minStock: number;
  lang: AppLang;
}

export const StockLevelMeter: React.FC<StockLevelMeterProps> = ({
  currentQty,
  minStock,
  lang,
}) => {
  const reduced = Boolean(useReducedMotion());
  const targetRef = Math.max(10, minStock * 3);
  const ratio = Math.min(1, Math.max(0.06, currentQty / targetRef));
  const isCritical = currentQty <= 0;
  const isLow = currentQty <= minStock;

  const barColor = isCritical
    ? 'bg-red-500'
    : isLow
      ? 'bg-amber-500'
      : 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A]';

  return (
    <div className="w-24 h-1.5 rounded-full bg-emerald-950/10 dark:bg-white/10 overflow-hidden">
      <motion.div
        initial={reduced ? { scaleX: ratio } : { scaleX: 0 }}
        animate={{ scaleX: ratio }}
        transition={{ duration: reduced ? 0.01 : 0.45, ease: MOTION_EASE }}
        style={{ transformOrigin: lang === 'ar' ? 'right center' : 'left center' }}
        className={`h-full rounded-full ${barColor}`}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 9. Elegant Workspace Skeleton Loading State                                */
/* -------------------------------------------------------------------------- */
export const WorkspaceSkeleton: React.FC<{ label?: string }> = ({ label }) => {
  return (
    <div
      aria-busy="true"
      aria-label={label || 'جارٍ تحميل مساحة العمل'}
      className="min-h-screen ambient-workspace-bg text-slate-900 dark:text-white flex flex-col md:flex-row p-3 md:p-6 gap-5"
    >
      {/* Sidebar Skeleton */}
      <div className="hidden md:flex flex-col w-[272px] shrink-0 glass-sidebar rounded-[26px] p-4 space-y-4">
        <div className="h-9 w-36 rounded-xl skeleton-shimmer" />
        <div className="h-9 w-full rounded-2xl skeleton-shimmer" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-9 w-full rounded-2xl skeleton-shimmer opacity-80" />
          ))}
        </div>
      </div>

      {/* Main Content Skeleton */}
      <div className="flex-1 min-w-0 space-y-5">
        <div className="glass-panel rounded-2xl h-14 px-4 flex items-center justify-between">
          <div className="h-8 w-64 rounded-xl skeleton-shimmer" />
          <div className="flex gap-2">
            <div className="h-8 w-8 rounded-xl skeleton-shimmer" />
            <div className="h-8 w-28 rounded-xl skeleton-shimmer" />
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-6 space-y-3">
          <div className="h-4 w-48 rounded-lg skeleton-shimmer" />
          <div className="h-8 w-72 rounded-xl skeleton-shimmer" />
          <div className="h-4 w-96 max-w-full rounded-lg skeleton-shimmer" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="glass-kpi-card rounded-[22px] p-5 h-32 space-y-4">
              <div className="flex justify-between">
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-24 rounded skeleton-shimmer" />
                  <div className="h-7 w-28 rounded-lg skeleton-shimmer" />
                </div>
                <div className="w-11 h-11 rounded-[14px] skeleton-shimmer shrink-0" />
              </div>
              <div className="h-3 w-36 rounded skeleton-shimmer" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 glass-panel rounded-3xl p-5 h-64 space-y-4">
            <div className="h-5 w-44 rounded-lg skeleton-shimmer" />
            <div className="h-44 w-full rounded-2xl skeleton-shimmer" />
          </div>
          <div className="lg:col-span-5 glass-panel rounded-3xl p-5 h-64 space-y-4">
            <div className="h-5 w-40 rounded-lg skeleton-shimmer" />
            <div className="h-40 w-40 mx-auto rounded-full skeleton-shimmer" />
          </div>
        </div>
      </div>
    </div>
  );
};
