import React, { useState } from 'react';
import {
  Check,
  Eye,
  Monitor,
  Palette,
  Receipt,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import {
  DEFAULT_DESIGN_CONFIG,
  DEFAULT_INVOICE_CONFIG,
  updateOrganizationSettings,
} from '../services/firestoreService';
import type {
  AppLang,
  DesignConfig,
  InvoiceConfig,
  Organization,
  ThemeMode,
} from '../types/manager';
import { MotionButton, MotionModal } from './MotionPrimitives';

interface LivePreviewWindowProps {
  isOpen: boolean;
  onClose: () => void;
  org: Organization;
  theme: ThemeMode;
  lang: AppLang;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLang: (l: AppLang) => void;
  onPreviewDesignChange: (cfg: DesignConfig) => void;
  onReload: () => Promise<void>;
}

type InspectTarget = 'header' | 'sidebar' | 'cards' | 'invoice';

export const LivePreviewWindow: React.FC<LivePreviewWindowProps> = ({
  isOpen,
  onClose,
  org,
  theme,
  lang,
  onChangeTheme,
  onChangeLang,
  onPreviewDesignChange,
  onReload,
}) => {
  const [design, setDesign] = useState<DesignConfig>(org.designConfig ?? DEFAULT_DESIGN_CONFIG);
  const [invoice, setInvoice] = useState<InvoiceConfig>(org.invoiceConfig ?? DEFAULT_INVOICE_CONFIG);
  const [inspectorTab, setInspectorTab] = useState<'design' | 'invoice'>('design');
  const [selectedElement, setSelectedElement] = useState<InspectTarget>('header');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const patchDesign = (partial: Partial<DesignConfig>) => {
    const next = { ...design, ...partial };
    setDesign(next);
    onPreviewDesignChange(next);
  };

  const patchInvoice = (partial: Partial<InvoiceConfig>) => {
    setInvoice((prev) => ({ ...prev, ...partial }));
  };

  const handleReset = () => {
    setDesign(DEFAULT_DESIGN_CONFIG);
    setInvoice({ ...DEFAULT_INVOICE_CONFIG, headerTitle: org.name });
    onPreviewDesignChange(DEFAULT_DESIGN_CONFIG);
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedOk(false);
    try {
      await updateOrganizationSettings(org.id, {
        designConfig: design,
        invoiceConfig: invoice,
      });
      await onReload();
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const frameWidthClass =
    viewport === 'mobile'
      ? 'max-w-[390px]'
      : viewport === 'tablet'
        ? 'max-w-[768px]'
        : 'w-full';

  return (
    <MotionModal
      isOpen={isOpen}
      onClose={onClose}
      fullScreen
      backdropClassName="bg-[#06120E]/92 backdrop-blur-md text-slate-100"
      ariaLabel="نافذة المعاينة المباشرة والتعديل الفوري"
    >
      {/* Top Studio Toolbar */}
      <header className="px-4 py-3 border-b border-[#7FE0C7]/15 flex flex-wrap items-center justify-between gap-3 bg-[#0B1D17]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl ios-glass-icon-active flex items-center justify-center shrink-0">
            <Eye className="w-5 h-5 text-white relative z-10" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold">
              نافذة المعاينة المباشرة والتعديل الفوري على التصميم والعناصر
            </h2>
            <p className="text-[11px] text-[#B8D6CD]">
              انقر على أي عنصر في المعاينة أو استخدم أدوات التخصيص الفورية لمعاينة التغيير مباشرة وحفظه
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Viewport Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-[#7FE0C7]/15">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              title="حاسوب"
              className={`p-1.5 rounded-lg text-xs flex items-center gap-1 ${
                viewport === 'desktop' ? 'bg-[#1CA88A] text-white' : 'text-[#B8D6CD]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              سطح المكتب
            </button>
            <button
              type="button"
              onClick={() => setViewport('tablet')}
              title="لوحي"
              className={`p-1.5 rounded-lg text-xs flex items-center gap-1 ${
                viewport === 'tablet' ? 'bg-[#1CA88A] text-white' : 'text-[#B8D6CD]'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
              تابلت
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              title="هاتف أندرويد"
              className={`p-1.5 rounded-lg text-xs flex items-center gap-1 ${
                viewport === 'mobile' ? 'bg-[#1CA88A] text-white' : 'text-[#B8D6CD]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              جوال
            </button>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="px-3 py-1.5 rounded-xl border border-[#7FE0C7]/20 text-xs flex items-center gap-1.5 hover:bg-white/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            إعادة ضبط
          </button>

          <MotionButton
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1.5 hover:brightness-110"
          >
            {savedOk ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'جارٍ الحفظ...' : savedOk ? 'تم الحفظ' : 'حفظ التعديلات'}
          </MotionButton>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المعاينة"
            className="p-2 rounded-xl border border-[#7FE0C7]/20 hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Split Workspace: Live Interactive Canvas + Instant Element Editor */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
        {/* Inspector Panel */}
        <aside className="lg:col-span-4 border-l border-[#7FE0C7]/15 bg-[#0F3D36] p-4 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B1D17]">
            <button
              type="button"
              onClick={() => setInspectorTab('design')}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                inspectorTab === 'design' ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white' : 'text-[#B8D6CD]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              التصميم والعناصر
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab('invoice');
                setSelectedElement('invoice');
              }}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${
                inspectorTab === 'invoice' ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white' : 'text-[#B8D6CD]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              قالب الفاتورة
            </button>
          </div>

          <div className="p-3 rounded-xl bg-[#0B1D17]/65 border border-[#7FE0C7]/15 text-xs">
            العنصر المحدد في المعاينة:{' '}
            <strong className="text-[#7FE0C7]">
              {selectedElement === 'header'
                ? 'الترويسة والشريط العلوي'
                : selectedElement === 'sidebar'
                  ? 'القائمة الجانبية AppGlassy'
                  : selectedElement === 'cards'
                    ? 'البطاقات والسطوح الزجاجية'
                    : 'نموذج الفاتورة المطبوعة'}
            </strong>
          </div>

          {inspectorTab === 'design' ? (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block text-[#B8D6CD] mb-1">العنوان المخصص للترويسة</label>
                <input
                  type="text"
                  value={design.customHeaderTitle}
                  onChange={(e) => patchDesign({ customHeaderTitle: e.target.value })}
                  className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#B8D6CD] mb-1">اللون الأساسي (Primary)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={design.primaryColor}
                      onChange={(e) => patchDesign({ primaryColor: e.target.value })}
                      className="h-9 w-12 rounded cursor-pointer bg-transparent"
                    />
                    <span className="font-mono-tabular">{design.primaryColor}</span>
                  </div>
                </div>
                <div>
                  <label className="block text-[#B8D6CD] mb-1">لون التمييز والأزرار (Accent)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={design.accentColor}
                      onChange={(e) => patchDesign({ accentColor: e.target.value })}
                      className="h-9 w-12 rounded cursor-pointer bg-transparent"
                    />
                    <span className="font-mono-tabular">{design.accentColor}</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#B8D6CD]">ضبابية الزجاج (Glass Blur)</span>
                  <span className="font-mono-tabular">{design.glassBlurPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={32}
                  value={design.glassBlurPx}
                  onChange={(e) => patchDesign({ glassBlurPx: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#B8D6CD]">شفافية السطوح (Surface Opacity)</span>
                  <span className="font-mono-tabular">{design.surfaceOpacity}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={design.surfaceOpacity}
                  onChange={(e) => patchDesign({ surfaceOpacity: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[#B8D6CD]">استدارة الحواف (Corner Radius)</span>
                  <span className="font-mono-tabular">{design.cornerRadiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={28}
                  value={design.cornerRadiusPx}
                  onChange={(e) => patchDesign({ cornerRadiusPx: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#B8D6CD] mb-1">نمط القائمة الجانبية</label>
                  <select
                    value={design.sidebarStyle}
                    onChange={(e) => patchDesign({ sidebarStyle: e.target.value as 'floating' | 'docked' })}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2"
                  >
                    <option value="floating">عائمة (AppGlassy)</option>
                    <option value="docked">مثبتة (Docked)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#B8D6CD] mb-1">كثافة العناصر</label>
                  <select
                    value={design.density}
                    onChange={(e) => patchDesign({ density: e.target.value as 'comfortable' | 'compact' })}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2"
                  >
                    <option value="comfortable">مريحة</option>
                    <option value="compact">مضغوطة</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#B8D6CD] mb-1">المظهر العام</label>
                  <select
                    value={theme}
                    onChange={(e) => onChangeTheme(e.target.value as ThemeMode)}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2"
                  >
                    <option value="dark">داكن (Dark)</option>
                    <option value="light">فاتح (Light)</option>
                    <option value="system">تلقائي</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#B8D6CD] mb-1">الاتجاه واللغة</label>
                  <select
                    value={lang}
                    onChange={(e) => onChangeLang(e.target.value as AppLang)}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2"
                  >
                    <option value="ar">العربية (RTL)</option>
                    <option value="en">English (LTR)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={design.showStoreBanner}
                  onChange={(e) => patchDesign({ showStoreBanner: e.target.checked })}
                />
                <span>إظهار شريط تعريف المنشأة العلوي</span>
              </label>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#B8D6CD] mb-1">عنوان الفاتورة الرئيسي</label>
                <input
                  type="text"
                  value={invoice.headerTitle}
                  onChange={(e) => patchInvoice({ headerTitle: e.target.value })}
                  className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#B8D6CD] mb-1">العنوان الفرعي / الترحيب</label>
                <input
                  type="text"
                  value={invoice.headerSubtitle}
                  onChange={(e) => patchInvoice({ headerSubtitle: e.target.value })}
                  className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[#B8D6CD] mb-1">ملاحظة أسفل الفاتورة</label>
                <textarea
                  rows={2}
                  value={invoice.footerNote}
                  onChange={(e) => patchInvoice({ footerNote: e.target.value })}
                  className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#B8D6CD] mb-1">حجم الورق</label>
                  <select
                    value={invoice.paperSize}
                    onChange={(e) => patchInvoice({ paperSize: e.target.value as '80mm' | 'A4' })}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2"
                  >
                    <option value="80mm">حراري 80mm</option>
                    <option value="A4">ورق قياسي A4</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#B8D6CD] mb-1">الرقم الضريبي</label>
                  <input
                    type="text"
                    value={invoice.taxNumber}
                    onChange={(e) => patchInvoice({ taxNumber: e.target.value })}
                    className="w-full rounded-xl border border-[#7FE0C7]/20 bg-[#0B1D17] px-2.5 py-2 font-mono-tabular"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invoice.showTaxNumber}
                  onChange={(e) => patchInvoice({ showTaxNumber: e.target.checked })}
                />
                <span>إظهار الرقم الضريبي</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invoice.showBarcode}
                  onChange={(e) => patchInvoice({ showBarcode: e.target.checked })}
                />
                <span>إظهار باركود الفاتورة</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invoice.showCashierName}
                  onChange={(e) => patchInvoice({ showCashierName: e.target.checked })}
                />
                <span>إظهار اسم الكاشير</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invoice.showCustomerDebt}
                  onChange={(e) => patchInvoice({ showCustomerDebt: e.target.checked })}
                />
                <span>إظهار رصيد دين العميل</span>
              </label>
            </div>
          )}
        </aside>

        {/* Live Interactive Canvas */}
        <main className="lg:col-span-8 p-6 overflow-auto bg-[#071510] flex justify-center items-start">
          <div
            className={`${frameWidthClass} transition-all duration-200 border border-[#7FE0C7]/20 overflow-hidden shadow-2xl`}
            style={{
              backgroundColor: theme === 'light' ? '#F3FAF7' : design.primaryColor,
              color: theme === 'light' ? '#0B1D17' : '#FFFFFF',
              borderRadius: `${design.cornerRadiusPx}px`,
            }}
          >
            {/* Interactive Simulated Workspace */}
            <div className={`flex ${viewport === 'mobile' ? 'flex-col' : 'flex-row'} min-h-[540px]`}>
              {/* Simulated AppGlassy Sidebar */}
              {viewport !== 'mobile' && (
                <div
                  onClick={() => {
                    setSelectedElement('sidebar');
                    setInspectorTab('design');
                  }}
                  className={`w-52 shrink-0 p-3 space-y-2 cursor-pointer border border-transparent hover:border-[#1CA88A] transition ${
                    design.sidebarStyle === 'floating' ? 'm-3' : 'border-l border-[#7FE0C7]/15'
                  }`}
                  style={{
                    backgroundColor:
                      theme === 'light'
                        ? `rgba(255,255,255,${design.surfaceOpacity / 100})`
                        : `rgba(15,61,54,${design.surfaceOpacity / 100})`,
                    backdropFilter: `blur(${design.glassBlurPx}px)`,
                    borderRadius: design.sidebarStyle === 'floating' ? `${design.cornerRadiusPx}px` : '0px',
                  }}
                >
                  <div className="font-extrabold text-sm tracking-wide px-2 py-1">
                    {design.customHeaderTitle || 'MANAGER'}
                  </div>
                  {['الرئيسية', 'المنتجات', 'نقطة البيع', 'المبيعات', 'المحاسبة', 'التقارير'].map((lbl, idx) => (
                    <div
                      key={lbl}
                      className="px-3 py-2 text-xs font-medium transition"
                      style={{
                        borderRadius: `${Math.max(6, design.cornerRadiusPx - 4)}px`,
                        backgroundColor: idx === 0 ? design.accentColor : 'transparent',
                        color: idx === 0 ? '#ffffff' : 'inherit',
                      }}
                    >
                      {lbl}
                    </div>
                  ))}
                </div>
              )}

              {/* Main Simulated Stage */}
              <div className={`flex-1 space-y-4 ${design.density === 'compact' ? 'p-3' : 'p-5'}`}>
                {/* Clickable Header */}
                {design.showStoreBanner && (
                  <div
                    onClick={() => {
                      setSelectedElement('header');
                      setInspectorTab('design');
                    }}
                    className="p-4 cursor-pointer border border-[#7FE0C7]/15 hover:border-[#1CA88A] transition flex items-center justify-between"
                    style={{
                      backgroundColor:
                        theme === 'light'
                          ? `rgba(255,255,255,${design.surfaceOpacity / 100})`
                          : `rgba(15,61,54,${design.surfaceOpacity / 100})`,
                      backdropFilter: `blur(${design.glassBlurPx}px)`,
                      borderRadius: `${design.cornerRadiusPx}px`,
                    }}
                  >
                    <div>
                      <h3 className="text-base font-bold">{design.customHeaderTitle} — {org.name}</h3>
                      <p className="text-[11px] opacity-75">معاينة تفاعلية حية لواجهة العمل المعتمدة</p>
                    </div>
                    <span
                      className="px-3 py-1.5 text-xs font-semibold text-white"
                      style={{
                        backgroundColor: design.accentColor,
                        borderRadius: `${Math.max(8, design.cornerRadiusPx - 4)}px`,
                      }}
                    >
                      نقطة البيع
                    </span>
                  </div>
                )}

                {/* Clickable Metric Cards */}
                <div
                  onClick={() => {
                    setSelectedElement('cards');
                    setInspectorTab('design');
                  }}
                  className={`grid ${viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-3'} gap-3 cursor-pointer`}
                >
                  {[
                    { label: 'مبيعات اليوم', val: `0.00 ${org.baseCurrency}` },
                    { label: 'صافي الربح', val: `0.00 ${org.baseCurrency}` },
                    { label: 'قيمة المخزون', val: `0.00 ${org.baseCurrency}` },
                  ].map((c) => (
                    <div
                      key={c.label}
                      className="p-3.5 border border-[#7FE0C7]/15 hover:border-[#1CA88A] transition"
                      style={{
                        backgroundColor:
                          theme === 'light'
                            ? `rgba(255,255,255,${design.surfaceOpacity / 100})`
                            : `rgba(15,61,54,${design.surfaceOpacity / 100})`,
                        backdropFilter: `blur(${design.glassBlurPx}px)`,
                        borderRadius: `${design.cornerRadiusPx}px`,
                      }}
                    >
                      <p className="text-[11px] opacity-70">{c.label}</p>
                      <p className="text-sm font-bold tabular-nums mt-1">{c.val}</p>
                    </div>
                  ))}
                </div>

                {/* Clickable Live Invoice Preview */}
                <div
                  onClick={() => {
                    setSelectedElement('invoice');
                    setInspectorTab('invoice');
                  }}
                  className="cursor-pointer bg-white text-slate-900 p-4 border-2 border-transparent hover:border-[#1CA88A] transition mx-auto"
                  style={{
                    maxWidth: invoice.paperSize === '80mm' ? '320px' : '100%',
                    borderRadius: `${Math.min(14, design.cornerRadiusPx)}px`,
                  }}
                >
                  <div className="text-center border-b border-dashed border-slate-300 pb-2 mb-2">
                    <p className="font-extrabold text-sm">{invoice.headerTitle || org.name}</p>
                    {invoice.headerSubtitle && <p className="text-[11px] text-slate-500">{invoice.headerSubtitle}</p>}
                    {invoice.showTaxNumber && (
                      <p className="text-[10px] font-mono-tabular">الرقم الضريبي: {invoice.taxNumber || '000000000'}</p>
                    )}
                  </div>
                  <div className="text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span>نموذج صنف تجريبي × 1</span>
                      <span className="tabular-nums font-semibold">100.00 {org.baseCurrency}</span>
                    </div>
                    {invoice.showCashierName && <p className="text-slate-500">الكاشير: أحمد</p>}
                    {invoice.showCustomerDebt && <p className="text-amber-700">رصيد العميل: 0.00</p>}
                    {invoice.showBarcode && (
                      <div className="text-center font-mono-tabular text-[10px] py-1 border-t border-dashed border-slate-300 mt-1">
                        |||| ||| || ||||| |||| INV-1001
                      </div>
                    )}
                    {invoice.footerNote && <p className="text-center text-[10px] text-slate-500">{invoice.footerNote}</p>}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </MotionModal>
  );
};
