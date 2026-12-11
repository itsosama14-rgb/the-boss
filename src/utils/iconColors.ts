import type { NavSectionId } from '../types/manager';

export interface IconColorTheme {
  id: string;
  hex: string;
  /** Text color class for the icon stroke inside a tinted glass squircle */
  iconText: string;
  /** Tinted iOS liquid-glass background & border override for inactive squircle */
  glassTint: string;
  /** Vivid iOS liquid-glass gradient when the item/tab is active */
  activeGradient: string;
}

export const SECTION_ICON_COLORS: Record<NavSectionId, IconColorTheme> = {
  dashboard: {
    id: 'dashboard',
    hex: '#10B981',
    iconText: 'text-emerald-600 dark:text-emerald-300',
    glassTint: '!bg-emerald-500/14 dark:!bg-emerald-400/16 !border-emerald-500/30 dark:!border-emerald-400/35',
    activeGradient: 'from-emerald-400 via-[#1CA88A] to-[#0F6B5B]',
  },
  stores: {
    id: 'stores',
    hex: '#0D9488',
    iconText: 'text-teal-600 dark:text-teal-300',
    glassTint: '!bg-teal-500/14 dark:!bg-teal-400/16 !border-teal-500/30 dark:!border-teal-400/35',
    activeGradient: 'from-teal-400 via-teal-600 to-teal-800',
  },
  products: {
    id: 'products',
    hex: '#D97706',
    iconText: 'text-amber-600 dark:text-amber-300',
    glassTint: '!bg-amber-500/15 dark:!bg-amber-400/16 !border-amber-500/30 dark:!border-amber-400/35',
    activeGradient: 'from-amber-400 via-amber-500 to-amber-700',
  },
  inventory: {
    id: 'inventory',
    hex: '#7C3AED',
    iconText: 'text-violet-600 dark:text-violet-300',
    glassTint: '!bg-violet-500/14 dark:!bg-violet-400/16 !border-violet-500/30 dark:!border-violet-400/35',
    activeGradient: 'from-violet-400 via-violet-600 to-violet-800',
  },
  sales: {
    id: 'sales',
    hex: '#0284C7',
    iconText: 'text-sky-600 dark:text-sky-300',
    glassTint: '!bg-sky-500/14 dark:!bg-sky-400/16 !border-sky-500/30 dark:!border-sky-400/35',
    activeGradient: 'from-sky-400 via-sky-600 to-sky-800',
  },
  pos: {
    id: 'pos',
    hex: '#16A34A',
    iconText: 'text-green-600 dark:text-green-300',
    glassTint: '!bg-green-500/14 dark:!bg-green-400/16 !border-green-500/30 dark:!border-green-400/35',
    activeGradient: 'from-green-400 via-emerald-600 to-green-800',
  },
  purchases: {
    id: 'purchases',
    hex: '#2563EB',
    iconText: 'text-blue-600 dark:text-blue-300',
    glassTint: '!bg-blue-500/14 dark:!bg-blue-400/16 !border-blue-500/30 dark:!border-blue-400/35',
    activeGradient: 'from-blue-400 via-blue-600 to-blue-800',
  },
  customers: {
    id: 'customers',
    hex: '#E11D48',
    iconText: 'text-rose-600 dark:text-rose-300',
    glassTint: '!bg-rose-500/14 dark:!bg-rose-400/16 !border-rose-500/30 dark:!border-rose-400/35',
    activeGradient: 'from-rose-400 via-rose-600 to-rose-800',
  },
  suppliers: {
    id: 'suppliers',
    hex: '#0891B2',
    iconText: 'text-cyan-600 dark:text-cyan-300',
    glassTint: '!bg-cyan-500/14 dark:!bg-cyan-400/16 !border-cyan-500/30 dark:!border-cyan-400/35',
    activeGradient: 'from-cyan-400 via-cyan-600 to-cyan-800',
  },
  accounting: {
    id: 'accounting',
    hex: '#CA8A04',
    iconText: 'text-yellow-600 dark:text-yellow-300',
    glassTint: '!bg-yellow-500/15 dark:!bg-yellow-400/16 !border-yellow-500/30 dark:!border-yellow-400/35',
    activeGradient: 'from-yellow-400 via-amber-500 to-yellow-700',
  },
  expenses: {
    id: 'expenses',
    hex: '#EA580C',
    iconText: 'text-orange-600 dark:text-orange-300',
    glassTint: '!bg-orange-500/15 dark:!bg-orange-400/16 !border-orange-500/30 dark:!border-orange-400/35',
    activeGradient: 'from-orange-400 via-orange-600 to-orange-800',
  },
  employees: {
    id: 'employees',
    hex: '#9333EA',
    iconText: 'text-purple-600 dark:text-purple-300',
    glassTint: '!bg-purple-500/14 dark:!bg-purple-400/16 !border-purple-500/30 dark:!border-purple-400/35',
    activeGradient: 'from-purple-400 via-purple-600 to-purple-800',
  },
  devices: {
    id: 'devices',
    hex: '#65A30D',
    iconText: 'text-lime-600 dark:text-lime-300',
    glassTint: '!bg-lime-500/15 dark:!bg-lime-400/16 !border-lime-500/30 dark:!border-lime-400/35',
    activeGradient: 'from-lime-400 via-lime-600 to-lime-800',
  },
  reports: {
    id: 'reports',
    hex: '#C026D3',
    iconText: 'text-fuchsia-600 dark:text-fuchsia-300',
    glassTint: '!bg-fuchsia-500/14 dark:!bg-fuchsia-400/16 !border-fuchsia-500/30 dark:!border-fuchsia-400/35',
    activeGradient: 'from-fuchsia-400 via-fuchsia-600 to-fuchsia-800',
  },
  notifications: {
    id: 'notifications',
    hex: '#EF4444',
    iconText: 'text-red-600 dark:text-red-300',
    glassTint: '!bg-red-500/14 dark:!bg-red-400/16 !border-red-500/30 dark:!border-red-400/35',
    activeGradient: 'from-red-400 via-red-600 to-red-800',
  },
  settings: {
    id: 'settings',
    hex: '#475569',
    iconText: 'text-slate-600 dark:text-slate-300',
    glassTint: '!bg-slate-500/14 dark:!bg-slate-400/16 !border-slate-500/30 dark:!border-slate-400/35',
    activeGradient: 'from-slate-400 via-slate-600 to-slate-800',
  },
};

export const UTILITY_ICON_COLORS = {
  search: {
    hex: '#0284C7',
    iconText: 'text-sky-600 dark:text-sky-300',
    glassTint: '!bg-sky-500/14 dark:!bg-sky-400/16 !border-sky-500/30 dark:!border-sky-400/35',
  },
  pin: {
    hex: '#D97706',
    iconText: 'text-amber-600 dark:text-amber-300',
    glassTint: '!bg-amber-500/15 dark:!bg-amber-400/16 !border-amber-500/30 dark:!border-amber-400/35',
  },
  preview: {
    hex: '#C026D3',
    iconText: 'text-fuchsia-600 dark:text-fuchsia-300',
    glassTint: '!bg-fuchsia-500/14 dark:!bg-fuchsia-400/16 !border-fuchsia-500/30 dark:!border-fuchsia-400/35',
  },
  sync: {
    hex: '#0891B2',
    iconText: 'text-cyan-600 dark:text-cyan-300',
    glassTint: '!bg-cyan-500/14 dark:!bg-cyan-400/16 !border-cyan-500/30 dark:!border-cyan-400/35',
  },
  trophy: {
    hex: '#D97706',
    iconText: 'text-amber-600 dark:text-amber-300',
    glassTint: '!bg-amber-500/15 dark:!bg-amber-400/16 !border-amber-500/30 dark:!border-amber-400/35',
  },
  alert: {
    hex: '#EF4444',
    iconText: 'text-red-600 dark:text-red-300',
    glassTint: '!bg-red-500/14 dark:!bg-red-400/16 !border-red-500/30 dark:!border-red-400/35',
  },
  chart: {
    hex: '#0F6B5B',
    iconText: 'text-emerald-600 dark:text-emerald-300',
    glassTint: '!bg-emerald-500/14 dark:!bg-emerald-400/16 !border-emerald-500/30 dark:!border-emerald-400/35',
  },
  print: {
    hex: '#2563EB',
    iconText: 'text-blue-600 dark:text-blue-300',
    glassTint: '!bg-blue-500/14 dark:!bg-blue-400/16 !border-blue-500/30 dark:!border-blue-400/35',
  },
  barcode: {
    hex: '#9333EA',
    iconText: 'text-purple-600 dark:text-purple-300',
    glassTint: '!bg-purple-500/14 dark:!bg-purple-400/16 !border-purple-500/30 dark:!border-purple-400/35',
  },
  aiBot: {
    hex: '#10B981',
    iconText: 'text-emerald-600 dark:text-emerald-300',
    glassTint: '!bg-emerald-500/14 dark:!bg-emerald-400/16 !border-emerald-500/30 dark:!border-emerald-400/35',
  },
} as const;

export function getSectionIconClasses(section: NavSectionId, isActive = false): string {
  const theme = SECTION_ICON_COLORS[section];
  if (isActive) {
    return `ios-glass-icon-active bg-gradient-to-br ${theme.activeGradient} text-white`;
  }
  return `ios-glass-icon ${theme.glassTint} ${theme.iconText}`;
}
