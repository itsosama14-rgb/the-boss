import type {
  AppLang,
  BusinessType,
  ExpenseCategoryKey,
  NavSectionId,
  PaymentMethodType,
  StockMovementType,
} from '../types/manager';

export const BUSINESS_TYPES: Array<{ key: BusinessType; ar: string; en: string }> = [
  { key: 'clothing', ar: 'متجر ملابس وأزياء', en: 'Clothing Store' },
  { key: 'supermarket', ar: 'سوبرماركت وبقالة', en: 'Supermarket & Grocery' },
  { key: 'pharmacy', ar: 'صيدلية ومستلزمات طبية', en: 'Pharmacy' },
  { key: 'electronics', ar: 'متجر إلكترونيات وهواتف', en: 'Electronics Store' },
  { key: 'restaurant', ar: 'مطعم ومقهى', en: 'Restaurant & Cafe' },
  { key: 'wholesale', ar: 'تجارة جملة وتوزيع', en: 'Wholesale Business' },
  { key: 'warehouse', ar: 'مستودع ومخازن مركزية', en: 'Warehouse' },
  { key: 'general', ar: 'متجر تجاري عام', en: 'General Retail Store' },
];

export const NAV_ITEMS: Array<{ id: NavSectionId; ar: string; en: string }> = [
  { id: 'dashboard', ar: 'الرئيسية', en: 'Dashboard' },
  { id: 'stores', ar: 'المتاجر والفروع', en: 'Stores & Branches' },
  { id: 'products', ar: 'المنتجات', en: 'Products' },
  { id: 'inventory', ar: 'المخزون', en: 'Inventory' },
  { id: 'sales', ar: 'المبيعات', en: 'Sales' },
  { id: 'pos', ar: 'نقطة البيع', en: 'POS' },
  { id: 'purchases', ar: 'المشتريات', en: 'Purchases' },
  { id: 'customers', ar: 'العملاء', en: 'Customers' },
  { id: 'suppliers', ar: 'الموردون', en: 'Suppliers' },
  { id: 'accounting', ar: 'المحاسبة', en: 'Accounting' },
  { id: 'expenses', ar: 'المصروفات', en: 'Expenses' },
  { id: 'employees', ar: 'الموظفون والصلاحيات', en: 'Employees & Roles' },
  { id: 'devices', ar: 'الأجهزة', en: 'Devices' },
  { id: 'reports', ar: 'التقارير', en: 'Reports' },
  { id: 'notifications', ar: 'الإشعارات', en: 'Notifications' },
  { id: 'settings', ar: 'الإعدادات', en: 'Settings' },
];

export const CURRENCY_CATALOG = [
  { code: 'ILS', nameAr: 'شيكل إسرائيلي جديد', symbol: '₪' },
  { code: 'USD', nameAr: 'دولار أمريكي', symbol: '$' },
  { code: 'JOD', nameAr: 'دينار أردني', symbol: 'د.أ' },
  { code: 'SAR', nameAr: 'ريال سعودي', symbol: 'ر.س' },
  { code: 'EUR', nameAr: 'يورو', symbol: '€' },
];

export const EXPENSE_CATEGORIES: Array<{ key: ExpenseCategoryKey; ar: string; en: string }> = [
  { key: 'rent', ar: 'إيجار', en: 'Rent' },
  { key: 'electricity', ar: 'كهرباء', en: 'Electricity' },
  { key: 'internet', ar: 'إنترنت واتصالات', en: 'Internet' },
  { key: 'salaries', ar: 'رواتب وأجور', en: 'Salaries' },
  { key: 'transportation', ar: 'نقل ومواصلات', en: 'Transportation' },
  { key: 'maintenance', ar: 'صيانة', en: 'Maintenance' },
  { key: 'supplies', ar: 'مستلزمات تشغيل', en: 'Supplies' },
  { key: 'other', ar: 'مصروفات أخرى', en: 'Other' },
];

export const DEFAULT_PAYMENT_METHODS: Array<{
  type: PaymentMethodType;
  nameAr: string;
  nameEn: string;
  requiresIntegration?: boolean;
}> = [
  { type: 'cash', nameAr: 'نقداً', nameEn: 'Cash' },
  { type: 'bank_transfer', nameAr: 'تحويل بنكي', nameEn: 'Bank Transfer' },
  { type: 'bank_of_palestine', nameAr: 'بنك فلسطين (مرجعي)', nameEn: 'Bank of Palestine', requiresIntegration: true },
  { type: 'jawwal_pay', nameAr: 'جوال باي (مرجعي)', nameEn: 'Jawwal Pay', requiresIntegration: true },
  { type: 'palpay', nameAr: 'بال باي (مرجعي)', nameEn: 'PalPay', requiresIntegration: true },
  { type: 'card', nameAr: 'بطاقة بنكية', nameEn: 'Card' },
  { type: 'credit', nameAr: 'آجل / ذمم', nameEn: 'Credit / Pay Later' },
];

export const MOVEMENT_LABELS: Record<StockMovementType, { ar: string; en: string }> = {
  purchase_receive: { ar: 'استلام مشتريات', en: 'Purchase Receiving' },
  sale: { ar: 'بيع نقطة بيع', en: 'POS Sale' },
  return: { ar: 'مرتجع', en: 'Return' },
  transfer_in: { ar: 'تحويل وارد', en: 'Transfer In' },
  transfer_out: { ar: 'تحويل صادر', en: 'Transfer Out' },
  damage: { ar: 'بضاعة تالفة', en: 'Damaged Goods' },
  loss: { ar: 'بضاعة مفقودة', en: 'Lost Goods' },
  manual_adjustment: { ar: 'تعديل يدوي', en: 'Manual Adjustment' },
  stock_count_correction: { ar: 'تسوية جرد', en: 'Stock Count Correction' },
};

export function getCurrencySymbol(code: string): string {
  return CURRENCY_CATALOG.find((c) => c.code === code)?.symbol || code;
}

export function formatMoney(amount: number, currency = 'ILS', lang: AppLang = 'ar'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'en-US' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${formatted} ${getCurrencySymbol(currency)}`;
}

export function normalizeArabicText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

export function arabicMatch(haystack: string, needle: string): boolean {
  if (!needle.trim()) return true;
  return normalizeArabicText(haystack).includes(normalizeArabicText(needle));
}
