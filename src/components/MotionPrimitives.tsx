import React, { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from 'motion/react';
import type { AppLang, NavSectionId } from '../types/manager';
import {
  buildDialogVariants,
  buildDrawerVariants,
  buildDropdownVariants,
  buildErrorShakeAnimation,
  buildPageTransitionVariants,
  buildStaggerContainerVariants,
  buildStaggerItemVariants,
  buildToastVariants,
  getNavigationDirection,
  interpolateCount,
  MICRO_TRANSITION_DURATION_S,
  MOTION_EASE,
  STAGGER_STEP_S,
} from '../utils/motionPresets';

const HOVER_MEDIA_QUERY = '(hover: hover) and (pointer: fine)';

function subscribeCanHover(onStoreChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(HOVER_MEDIA_QUERY);
  if (mq.addEventListener) {
    mq.addEventListener('change', onStoreChange);
    return () => mq.removeEventListener('change', onStoreChange);
  }
  mq.addListener(onStoreChange);
  return () => mq.removeListener(onStoreChange);
}

function getCanHoverSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(HOVER_MEDIA_QUERY).matches;
}

function getCanHoverServerSnapshot() {
  return false;
}

/**
 * Detects fine-pointer hover support synchronously via useSyncExternalStore
 * so mounting cards/buttons never triggers extra post-mount re-renders.
 */
export function useCanHover(): boolean {
  return useSyncExternalStore(
    subscribeCanHover,
    getCanHoverSnapshot,
    getCanHoverServerSnapshot,
  );
}

interface SectionMotionContextValue {
  isFirstVisit: boolean;
}

const SectionMotionContext = createContext<SectionMotionContextValue>({
  isFirstVisit: true,
});

export function useSectionMotion(): SectionMotionContextValue {
  return useContext(SectionMotionContext);
}

interface PageTransitionProps {
  pageKey: NavSectionId;
  prevPageKey: NavSectionId;
  lang: AppLang;
  isFirstVisit?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const PageTransition: React.FC<PageTransitionProps> = ({
  pageKey,
  prevPageKey,
  lang,
  isFirstVisit = true,
  className = '',
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const direction = getNavigationDirection(prevPageKey, pageKey);
  const variants = buildPageTransitionVariants({
    direction,
    lang,
    reducedMotion: reduced,
    isFirstVisit,
  });

  // Render incoming page immediately without exit-blocking mode="wait"
  return (
    <SectionMotionContext.Provider value={{ isFirstVisit }}>
      <motion.div
        key={pageKey}
        variants={variants}
        initial="initial"
        animate="animate"
        className={className}
      >
        {children}
      </motion.div>
    </SectionMotionContext.Provider>
  );
};

interface MotionStaggerGridProps {
  className?: string;
  staggerStep?: number;
  forceAnimate?: boolean;
  children: React.ReactNode;
}

export const MotionStaggerGrid: React.FC<MotionStaggerGridProps> = ({
  className = '',
  staggerStep = STAGGER_STEP_S,
  forceAnimate = false,
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const { isFirstVisit } = useSectionMotion();
  const shouldAnimate = !reduced && (isFirstVisit || forceAnimate);
  const variants = buildStaggerContainerVariants(staggerStep, !shouldAnimate);

  if (!shouldAnimate) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={variants}
      initial="hidden"
      animate="visible"
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface MotionStaggerItemProps {
  className?: string;
  hoverLift?: boolean;
  forceAnimate?: boolean;
  children: React.ReactNode;
}

export const MotionStaggerItem: React.FC<MotionStaggerItemProps> = ({
  className = '',
  hoverLift = false,
  forceAnimate = false,
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();
  const { isFirstVisit } = useSectionMotion();
  const shouldAnimate = !reduced && (isFirstVisit || forceAnimate);
  const variants = buildStaggerItemVariants(!shouldAnimate);

  if (!shouldAnimate) {
    if (hoverLift && canHover && !reduced) {
      return (
        <motion.div
          whileHover={{ y: -2, transition: { duration: 0.16, ease: MOTION_EASE } }}
          className={className}
        >
          {children}
        </motion.div>
      );
    }
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={variants}
      whileHover={
        hoverLift && canHover
          ? { y: -2, transition: { duration: 0.16, ease: MOTION_EASE } }
          : undefined
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface MotionCardProps extends HTMLMotionProps<'div'> {
  hoverLift?: boolean;
  children: React.ReactNode;
}

export const MotionCard: React.FC<MotionCardProps> = ({
  hoverLift = true,
  className = '',
  children,
  ...rest
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();

  return (
    <motion.div
      whileHover={
        hoverLift && canHover && !reduced
          ? { y: -2, transition: { duration: 0.16, ease: MOTION_EASE } }
          : undefined
      }
      className={className}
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
  className = '',
  disabled,
  children,
  ...rest
}) => {
  const reduced = Boolean(useReducedMotion());
  const canHover = useCanHover();

  return (
    <motion.button
      disabled={disabled}
      whileHover={
        !disabled && canHover && !reduced
          ? { y: -1, transition: { duration: MICRO_TRANSITION_DURATION_S, ease: MOTION_EASE } }
          : undefined
      }
      whileTap={
        !disabled && !reduced
          ? { scale: 0.975, transition: { duration: 0.08, ease: MOTION_EASE } }
          : undefined
      }
      className={className}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

interface AnimatedNumberProps {
  value: number;
  formatter: (n: number) => string;
  durationMs?: number;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  formatter,
  durationMs = 420,
  className = '',
}) => {
  const reduced = Boolean(useReducedMotion());
  const { isFirstVisit } = useSectionMotion();
  const initialFrom = !reduced && isFirstVisit ? 0 : value;
  const [displayValue, setDisplayValue] = useState<number>(initialFrom);
  const prevValueRef = useRef<number>(initialFrom);

  useEffect(() => {
    if (reduced) {
      prevValueRef.current = value;
      setDisplayValue(value);
      return;
    }

    const from = prevValueRef.current;
    if (Math.abs(value - from) < 0.0001) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      const next = interpolateCount(from, value, progress);
      setDisplayValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevValueRef.current = value;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevValueRef.current = value;
    };
  }, [value, durationMs, reduced]);

  return <span className={className}>{formatter(reduced ? value : displayValue)}</span>;
};

interface MotionModalProps {
  isOpen: boolean;
  onClose?: () => void;
  ariaLabel?: string;
  zIndexClass?: string;
  backdropClassName?: string;
  alignTop?: boolean;
  fullScreen?: boolean;
  children: React.ReactNode;
}

export const MotionModal: React.FC<MotionModalProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  zIndexClass = 'z-50',
  backdropClassName = 'bg-slate-950/60',
  alignTop = false,
  fullScreen = false,
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const variants = buildDialogVariants(reduced);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduced ? 0.01 : 0.16 } }}
          exit={{ opacity: 0, transition: { duration: reduced ? 0.01 : 0.12 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) onClose();
          }}
          className={`fixed inset-0 ${zIndexClass} ${backdropClassName} ${
            fullScreen
              ? 'flex flex-col overflow-hidden'
              : `flex ${alignTop ? 'items-start pt-16 sm:pt-20' : 'items-center'} justify-center p-4 overflow-y-auto`
          }`}
        >
          <motion.div
            variants={variants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className={
              fullScreen
                ? 'w-full h-full flex flex-col'
                : 'w-full flex items-center justify-center'
            }
          >
            {children}
          </motion.div>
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
  ariaLabel = 'القائمة الجانبية',
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const drawerVariants = buildDrawerVariants(lang, reduced);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: reduced ? 0.01 : 0.16 } }}
            exit={{ opacity: 0, transition: { duration: reduced ? 0.01 : 0.14 } }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60"
          />
          <motion.div
            variants={drawerVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="relative z-10 h-full"
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

interface MotionDropdownProps {
  isOpen: boolean;
  className?: string;
  children: React.ReactNode;
}

export const MotionDropdown: React.FC<MotionDropdownProps> = ({
  isOpen,
  className = '',
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const variants = buildDropdownVariants(reduced);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          variants={variants}
          initial="initial"
          animate="animate"
          exit="exit"
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface AnimatedAlertBannerProps {
  message: string;
  tone: 'error' | 'status' | 'warning';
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
  const variants = buildToastVariants(lang, reduced);

  const toneClasses =
    tone === 'error'
      ? 'border-red-500/40 bg-red-500/12 text-red-600 dark:text-red-300'
      : tone === 'warning'
        ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
        : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 shadow-[0_6px_20px_-8px_rgba(28,168,138,0.4)]';

  const errorAnimate =
    tone === 'error' && !reduced
      ? {
          opacity: 1,
          y: 0,
          scale: 1,
          ...buildErrorShakeAnimation(reduced),
        }
      : 'animate';

  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          key={`${tone}:${message}`}
          role={tone === 'error' ? 'alert' : 'status'}
          variants={variants}
          initial="initial"
          animate={errorAnimate}
          exit="exit"
          className={`rounded-xl border p-3 text-sm ${toneClasses} ${className}`}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface MotionProgressBarProps {
  percent: number;
  barClassName?: string;
  trackClassName?: string;
}

export const MotionProgressBar: React.FC<MotionProgressBarProps> = ({
  percent,
  barClassName = 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A]',
  trackClassName = 'h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden',
}) => {
  const reduced = Boolean(useReducedMotion());
  const { isFirstVisit } = useSectionMotion();
  const clamped = Math.min(100, Math.max(0, percent));

  return (
    <div className={trackClassName}>
      <motion.div
        className={`h-full rounded-full ${barClassName}`}
        initial={reduced || !isFirstVisit ? { width: `${clamped}%` } : { width: '0%' }}
        animate={{ width: `${clamped}%` }}
        transition={reduced ? { duration: 0.01 } : { duration: 0.45, ease: MOTION_EASE }}
      />
    </div>
  );
};

interface StockLevelMeterProps {
  currentQty: number;
  minStock: number;
  lang?: AppLang;
}

export const StockLevelMeter: React.FC<StockLevelMeterProps> = ({
  currentQty,
  minStock,
  lang = 'ar',
}) => {
  const targetMax = Math.max(minStock * 3, currentQty, 10);
  const pct = Math.min(100, Math.max(4, (currentQty / targetMax) * 100));
  const isOut = currentQty <= 0;
  const isLow = currentQty > 0 && currentQty <= minStock;

  return (
    <div className="space-y-1 min-w-[84px]">
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            isOut ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-[#1CA88A]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {(isOut || isLow) && (
        <span
          className={`inline-block text-[10px] font-semibold ${
            isOut ? 'text-red-500' : 'text-amber-500'
          }`}
        >
          {isOut
            ? lang === 'ar'
              ? 'نفد المخزون'
              : 'Out of stock'
            : lang === 'ar'
              ? 'مخزون منخفض'
              : 'Low stock'}
        </span>
      )}
    </div>
  );
};

export interface GlassDropdownOption {
  value: string;
  label: string;
}

interface GlassDropdownProps {
  ariaLabel: string;
  value: string;
  options: GlassDropdownOption[];
  onChange: (next: string) => void;
  className?: string;
}

export const GlassDropdown: React.FC<GlassDropdownProps> = ({
  ariaLabel,
  value,
  options,
  onChange,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const reduced = Boolean(useReducedMotion());
  const variants = buildDropdownVariants(reduced);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeLabel = options.find((o) => o.value === value)?.label ?? value;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 bg-white dark:bg-[#0F3D36] px-3 py-1.5 text-xs font-medium flex items-center gap-2 hover:border-[#1CA88A] transition-colors whitespace-nowrap"
      >
        <span>{activeLabel}</span>
        <span className={`text-[10px] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label={ariaLabel}
            variants={variants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="absolute z-40 mt-1.5 min-w-full rounded-xl glass-sidebar p-1 shadow-xl max-h-60 overflow-y-auto"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <li key={opt.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full text-start px-3 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-[#1CA88A]/20 text-[#0F6B5B] dark:text-[#7FE0C7] font-semibold'
                        : 'hover:bg-emerald-900/5 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
};

export const SectionSkeleton: React.FC<{ cards?: number }> = ({ cards = 4 }) => (
  <div className="space-y-5" aria-busy="true">
    <div className="h-9 w-64 rounded-xl skeleton-shimmer" />
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: cards }).map((_, idx) => (
        <div
          key={idx}
          className="glass-panel rounded-2xl p-5 h-28 skeleton-shimmer"
        />
      ))}
    </div>
    <div className="glass-panel rounded-2xl h-64 skeleton-shimmer" />
  </div>
);

export const WorkspaceSkeleton: React.FC<{ label?: string }> = ({
  label = 'جارٍ تهيئة منصة MANAGER...',
}) => (
  <div className="min-h-screen ambient-workspace-bg flex items-center justify-center p-6">
    <div className="w-full max-w-4xl space-y-6">
      <div className="glass-panel rounded-2xl p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl skeleton-shimmer" />
          <div className="space-y-2">
            <div className="h-4 w-44 rounded-lg skeleton-shimmer" />
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">{label}</p>
          </div>
        </div>
        <div className="h-8 w-24 rounded-xl skeleton-shimmer" />
      </div>
      <SectionSkeleton cards={4} />
    </div>
  </div>
);
