import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type {
  Branch,
  Customer,
  EmployeeProfile,
  NavSectionId,
  Organization,
  OrganizationMember,
  Product,
  Sale,
  Store,
  Supplier,
} from '../types/manager';
import { runAuthorizedGlobalSearch } from '../utils/globalSearchLogic';
import { UTILITY_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE } from '../utils/motionPresets';
import { MotionModal } from './MotionPrimitives';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  org: Organization;
  member: OrganizationMember;
  products: Product[];
  sales: Sale[];
  customers: Customer[];
  suppliers: Supplier[];
  employees: EmployeeProfile[];
  stores: Store[];
  branches: Branch[];
  onNavigate: (sec: NavSectionId) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  org,
  member,
  products,
  sales,
  customers,
  suppliers,
  employees,
  stores,
  branches,
  onNavigate,
}) => {
  const [queryText, setQueryText] = useState('');
  const reduced = Boolean(useReducedMotion());

  const groups = useMemo(
    () =>
      runAuthorizedGlobalSearch({
        queryText,
        member,
        products,
        sales,
        customers,
        suppliers,
        employees,
        stores,
        branches,
        baseCurrency: org.baseCurrency,
      }),
    [queryText, member, products, sales, customers, suppliers, employees, stores, branches, org.baseCurrency],
  );

  return (
    <MotionModal
      isOpen={isOpen}
      onClose={onClose}
      alignTop
      ariaLabel="البحث الشامل"
    >
      <div className="glass-panel rounded-2xl max-w-2xl w-full p-5 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-emerald-900/12 dark:border-[#7FE0C7]/15 pb-3">
          <div className={`w-8 h-8 rounded-xl ios-glass-icon ${UTILITY_ICON_COLORS.search.glassTint} ${UTILITY_ICON_COLORS.search.iconText} flex items-center justify-center shrink-0`}>
            <Search className="w-4 h-4 relative z-10" />
          </div>
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="ابحث في كل النظام (منتجات، فواتير، عملاء، موردين، موظفين، فروع)..."
            className="flex-1 bg-transparent outline-none text-sm"
          />
          <button type="button" onClick={onClose} aria-label="إغلاق البحث" className="p-1.5 rounded-lg hover:bg-emerald-900/10 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto space-y-4">
          {!queryText.trim() ? (
            <p className="text-xs text-slate-500 dark:text-[#B8D6CD] text-center py-6">
              اكتب اسماً أو رمز SKU أو باركود أو رقم فاتورة للبحث الفوري ضمن صلاحياتك.
            </p>
          ) : groups.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#B8D6CD] text-center py-6">لا توجد نتائج مطابقة.</p>
          ) : (
            groups.map((g, gIdx) => (
              <div key={g.groupKey} className="space-y-1.5">
                <p className="text-xs font-bold text-[#0F6B5B] dark:text-[#7FE0C7]">{g.groupLabelAr}</p>
                {g.items.map((item, idx) => (
                  <motion.button
                    key={item.id}
                    type="button"
                    initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: reduced ? 0.01 : 0.18,
                      delay: reduced ? 0 : Math.min(0.24, (gIdx * 3 + idx) * 0.025),
                      ease: MOTION_EASE,
                    }}
                    whileTap={reduced ? undefined : { scale: 0.99 }}
                    onClick={() => {
                      onNavigate(g.section);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl border border-emerald-900/12 dark:border-[#7FE0C7]/15 hover:border-[#1CA88A] text-right transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs text-slate-500 dark:text-[#B8D6CD]">{item.subtitle}</p>
                    </div>
                    <ArrowLeft className="w-4 h-4 text-slate-400" />
                  </motion.button>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </MotionModal>
  );
};
