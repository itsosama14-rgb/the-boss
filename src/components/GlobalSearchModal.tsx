import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16">
      <div className="glass-panel rounded-2xl max-w-2xl w-full p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
          <Search className="w-5 h-5 text-[#5B8DEF]" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="ابحث في كل النظام (منتجات، فواتير، عملاء، موردين، موظفين، فروع)..."
            className="flex-1 bg-transparent outline-none text-sm"
          />
          <button type="button" onClick={onClose} aria-label="إغلاق البحث" className="p-1.5 rounded-lg hover:bg-slate-200/50 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto space-y-4">
          {!queryText.trim() ? (
            <p className="text-xs text-slate-500 text-center py-6">
              اكتب اسماً أو رمز SKU أو باركود أو رقم فاتورة للبحث الفوري ضمن صلاحياتك.
            </p>
          ) : groups.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">لا توجد نتائج مطابقة.</p>
          ) : (
            groups.map((g) => (
              <div key={g.groupKey} className="space-y-1.5">
                <p className="text-xs font-bold text-[#5B8DEF]">{g.groupLabelAr}</p>
                {g.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(g.section);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#5B8DEF] text-right transition"
                  >
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs text-slate-500">{item.subtitle}</p>
                    </div>
                    <ArrowLeft className="w-4 h-4 text-slate-400" />
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
