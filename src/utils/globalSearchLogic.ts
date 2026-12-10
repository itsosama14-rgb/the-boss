import type {
  Branch,
  Customer,
  EmployeeProfile,
  NavSectionId,
  OrganizationMember,
  Product,
  Sale,
  StockLevel,
  Store,
  Supplier,
} from '../types/manager';
import { arabicMatch, formatMoney, normalizeArabicText } from './i18n';
import { canAccessSection } from './rbac';

export interface SearchResultGroup {
  groupKey: string;
  groupLabelAr: string;
  section: NavSectionId;
  items: Array<{ id: string; title: string; subtitle: string; recordId?: string }>;
}

export function runAuthorizedGlobalSearch(params: {
  queryText: string;
  member: Pick<OrganizationMember, 'roleKey' | 'permissions' | 'isActive'>;
  products: Product[];
  sales: Sale[];
  customers: Customer[];
  suppliers: Supplier[];
  employees: EmployeeProfile[];
  stores: Store[];
  branches: Branch[];
  baseCurrency: string;
}): SearchResultGroup[] {
  const q = params.queryText.trim();
  if (!q) return [];

  const groups: SearchResultGroup[] = [];

  if (canAccessSection(params.member, 'products')) {
    const matched = params.products
      .filter((p) => arabicMatch(p.name, q) || arabicMatch(p.sku, q) || arabicMatch(p.barcode, q))
      .slice(0, 6)
      .map((p) => ({
        id: p.id,
        title: p.name,
        subtitle: `${p.sku} · ${formatMoney(p.retailPrice, params.baseCurrency)}`,
        recordId: p.id,
      }));
    if (matched.length > 0) {
      groups.push({ groupKey: 'products', groupLabelAr: 'المنتجات', section: 'products', items: matched });
    }
  }

  if (canAccessSection(params.member, 'sales')) {
    const matched = params.sales
      .filter(
        (s) =>
          arabicMatch(s.invoiceNumber, q) ||
          arabicMatch(s.customerName ?? '', q) ||
          arabicMatch(s.employeeName, q),
      )
      .slice(0, 6)
      .map((s) => ({
        id: s.id,
        title: `فاتورة ${s.invoiceNumber}`,
        subtitle: `${s.customerName || 'عميل نقدي'} · ${formatMoney(s.totalAmount, s.currency)}`,
        recordId: s.id,
      }));
    if (matched.length > 0) {
      groups.push({ groupKey: 'sales', groupLabelAr: 'الفواتير والمبيعات', section: 'sales', items: matched });
    }
  }

  if (canAccessSection(params.member, 'customers')) {
    const matched = params.customers
      .filter((c) => arabicMatch(c.name, q) || arabicMatch(c.phone, q))
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        title: c.name,
        subtitle: `${c.phone} · دين: ${formatMoney(c.debtBalance, params.baseCurrency)}`,
        recordId: c.id,
      }));
    if (matched.length > 0) {
      groups.push({ groupKey: 'customers', groupLabelAr: 'العملاء', section: 'customers', items: matched });
    }
  }

  if (canAccessSection(params.member, 'suppliers')) {
    const matched = params.suppliers
      .filter((s) => arabicMatch(s.name, q) || arabicMatch(s.phone, q))
      .slice(0, 6)
      .map((s) => ({
        id: s.id,
        title: s.name,
        subtitle: `${s.phone} · مستحق: ${formatMoney(s.balance, params.baseCurrency)}`,
        recordId: s.id,
      }));
    if (matched.length > 0) {
      groups.push({ groupKey: 'suppliers', groupLabelAr: 'الموردون', section: 'suppliers', items: matched });
    }
  }

  if (canAccessSection(params.member, 'employees')) {
    const matched = params.employees
      .filter((e) => arabicMatch(e.name, q) || arabicMatch(e.phone, q))
      .slice(0, 6)
      .map((e) => ({
        id: e.id,
        title: e.name,
        subtitle: e.roleKey,
        recordId: e.id,
      }));
    if (matched.length > 0) {
      groups.push({ groupKey: 'employees', groupLabelAr: 'الموظفون', section: 'employees', items: matched });
    }
  }

  if (canAccessSection(params.member, 'stores')) {
    const matched = [
      ...params.stores
        .filter((s) => arabicMatch(s.name, q) || arabicMatch(s.code, q))
        .map((s) => ({ id: s.id, title: s.name, subtitle: `متجر · ${s.baseCurrency}`, recordId: s.id })),
      ...params.branches
        .filter((b) => arabicMatch(b.name, q) || arabicMatch(b.code, q))
        .map((b) => ({ id: b.id, title: b.name, subtitle: `فرع · ${b.address || b.code}`, recordId: b.id })),
    ].slice(0, 6);
    if (matched.length > 0) {
      groups.push({ groupKey: 'stores', groupLabelAr: 'المتاجر والفروع', section: 'stores', items: matched });
    }
  }

  return groups;
}

export interface AiAssistantReply {
  answerAr: string;
  navigateTo?: NavSectionId;
  suggestedActions?: Array<{ labelAr: string; section: NavSectionId }>;
}

const ROUTE_KEYWORDS: Array<{ keywords: string[]; section: NavSectionId; labelAr: string }> = [
  { keywords: ['الرئيسية', 'لوحة التحكم'], section: 'dashboard', labelAr: 'الرئيسية' },
  { keywords: ['المتاجر', 'الفروع', 'المستودعات'], section: 'stores', labelAr: 'المتاجر والفروع' },
  { keywords: ['المنتجات', 'الاصناف', 'الباركود'], section: 'products', labelAr: 'المنتجات' },
  { keywords: ['المخزون', 'الجرد'], section: 'inventory', labelAr: 'المخزون' },
  { keywords: ['نقطة البيع', 'الكاشير', 'بيع'], section: 'pos', labelAr: 'نقطة البيع' },
  { keywords: ['المبيعات', 'الفواتير'], section: 'sales', labelAr: 'المبيعات' },
  { keywords: ['المشتريات'], section: 'purchases', labelAr: 'المشتريات' },
  { keywords: ['العملاء', 'الزبائن'], section: 'customers', labelAr: 'العملاء' },
  { keywords: ['الموردين', 'الموردون'], section: 'suppliers', labelAr: 'الموردون' },
  { keywords: ['المحاسبة', 'المالية'], section: 'accounting', labelAr: 'المحاسبة' },
  { keywords: ['المصروفات'], section: 'expenses', labelAr: 'المصروفات' },
  { keywords: ['الموظفين', 'الصلاحيات'], section: 'employees', labelAr: 'الموظفون والصلاحيات' },
  { keywords: ['الأجهزة', 'الاجهزة'], section: 'devices', labelAr: 'الأجهزة' },
  { keywords: ['التقارير'], section: 'reports', labelAr: 'التقارير' },
  { keywords: ['الاشعارات', 'التنبيهات'], section: 'notifications', labelAr: 'الإشعارات' },
  { keywords: ['الاعدادات'], section: 'settings', labelAr: 'الإعدادات' },
];

export function runOfflineAiFallback(params: {
  question: string;
  member: Pick<OrganizationMember, 'roleKey' | 'permissions' | 'isActive'>;
  baseCurrency: string;
  todaySales: number;
  monthlySales: number;
  monthlyNetProfit: number;
  customerReceivables: number;
  weeklyExpenses: number;
  products: Product[];
  stockLevels: StockLevel[];
  sales: Sale[];
  customers: Customer[];
  suppliers: Supplier[];
}): AiAssistantReply {
  const q = normalizeArabicText(params.question);

  // Navigation requests
  if (q.includes('افتح') || q.includes('انتقل') || q.includes('اذهب')) {
    for (const r of ROUTE_KEYWORDS) {
      if (r.keywords.some((kw) => q.includes(normalizeArabicText(kw)))) {
        if (!canAccessSection(params.member, r.section)) {
          return {
            answerAr: `عذراً، صلاحيات حسابك الحالية لا تسمح بالوصول إلى قسم "${r.labelAr}".`,
          };
        }
        return {
          answerAr: `تم فتح قسم ${r.labelAr}.`,
          navigateTo: r.section,
        };
      }
    }
  }

  if (q.includes('مبيعات اليوم')) {
    if (!canAccessSection(params.member, 'sales') && !canAccessSection(params.member, 'dashboard')) {
      return { answerAr: 'ليست لديك صلاحية الاطلاع على ملخص المبيعات.' };
    }
    return {
      answerAr: `إجمالي مبيعات اليوم المسجلة في قاعدة البيانات: ${formatMoney(params.todaySales, params.baseCurrency)}.`,
      suggestedActions: [{ labelAr: 'عرض الفواتير', section: 'sales' }],
    };
  }

  if (q.includes('ارباح') || q.includes('ربح')) {
    if (!canAccessSection(params.member, 'accounting')) {
      return { answerAr: 'عذراً، بيانات الأرباح والتقارير المحاسبية محصورة بالمدير والمحاسبين المصرح لهم.' };
    }
    return {
      answerAr: `صافي الربح لهذا الشهر (بعد خصم تكلفة البضاعة والمصروفات): ${formatMoney(params.monthlyNetProfit, params.baseCurrency)} من إجمالي مبيعات شهرية ${formatMoney(params.monthlySales, params.baseCurrency)}.`,
      suggestedActions: [{ labelAr: 'فتح المحاسبة', section: 'accounting' }],
    };
  }

  if (q.includes('ناقص') || q.includes('منخفض') || q.includes('نفذ')) {
    if (!canAccessSection(params.member, 'inventory')) {
      return { answerAr: 'ليست لديك صلاحية عرض تقارير المخزون.' };
    }
    const qtyByProd = new Map<string, number>();
    for (const l of params.stockLevels) {
      qtyByProd.set(l.productId, (qtyByProd.get(l.productId) ?? 0) + l.quantity);
    }
    const low = params.products.filter((p) => p.isActive && (qtyByProd.get(p.id) ?? 0) <= p.minStock);
    if (low.length === 0) {
      return { answerAr: 'لا توجد منتجات دون الحد الأدنى للمخزون حالياً.' };
    }
    const list = low.slice(0, 5).map((p) => `${p.name} (متاح: ${qtyByProd.get(p.id) ?? 0})`).join('، ');
    return {
      answerAr: `يوجد ${low.length} منتج وصل أو قل عن الحد الأدنى: ${list}.`,
      suggestedActions: [{ labelAr: 'فتح المخزون', section: 'inventory' }],
    };
  }

  if (q.includes('ديون العملاء') || q.includes('ذمم')) {
    if (!canAccessSection(params.member, 'customers')) {
      return { answerAr: 'ليست لديك صلاحية عرض ديون العملاء.' };
    }
    return {
      answerAr: `إجمالي ديون العملاء المستحقة حالياً: ${formatMoney(params.customerReceivables, params.baseCurrency)}.`,
      suggestedActions: [{ labelAr: 'إدارة العملاء', section: 'customers' }],
    };
  }

  if (q.includes('مصروف')) {
    if (!canAccessSection(params.member, 'expenses')) {
      return { answerAr: 'ليست لديك صلاحية الاطلاع على المصروفات.' };
    }
    return {
      answerAr: `إجمالي المصروفات المسجلة لهذا الأسبوع: ${formatMoney(params.weeklyExpenses, params.baseCurrency)}.`,
      suggestedActions: [{ labelAr: 'فتح المصروفات', section: 'expenses' }],
    };
  }

  if (q.includes('فاتورة') || q.includes('احمد') || q.includes('عميل')) {
    const clean = q.replace(/اين|فاتورة|ابحث|عن/g, '').trim();
    const foundSale = params.sales.find(
      (s) =>
        arabicMatch(s.invoiceNumber, clean) ||
        arabicMatch(s.customerName ?? '', clean),
    );
    if (foundSale && canAccessSection(params.member, 'sales')) {
      return {
        answerAr: `تم العثور على الفاتورة ${foundSale.invoiceNumber} للعميل (${foundSale.customerName || 'نقدي'}) بقيمة ${formatMoney(foundSale.totalAmount, foundSale.currency)}.`,
        suggestedActions: [{ labelAr: 'فتح المبيعات', section: 'sales' }],
      };
    }
  }

  return {
    answerAr: 'لم أجد تطابقاً مباشراً في البحث المحلي غير المتصل. يمكنك استخدام البحث الشامل أو طرح سؤال محدد عن المبيعات، الأرباح، المخزون الناقص، أو ديون العملاء.',
  };
}
