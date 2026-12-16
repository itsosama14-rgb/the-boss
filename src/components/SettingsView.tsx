import React, { useState } from 'react';
import {
  Download,
  Eye,
  Plus,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  commitAtomicBatchWrites,
  makeId,
  saveOrgDoc,
  updateOrganizationSettings,
  updateUserPreferences,
} from '../services/firestoreService';
import type {
  AppLang,
  BusinessType,
  NavSectionId,
  Organization,
  PaymentMethodConfig,
  ThemeMode,
  UserProfile,
} from '../types/manager';
import { BUSINESS_TYPES, CURRENCY_CATALOG } from '../utils/i18n';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface SettingsViewProps {
  org: Organization;
  userProfile: UserProfile;
  uid: string;
  lang: AppLang;
  theme: ThemeMode;
  paymentMethods: PaymentMethodConfig[];
  fullBundleForBackup: Record<string, unknown>;
  canManageSettings: boolean;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLang: (l: AppLang) => void;
  onOpenLivePreview: () => void;
  onNavigate: (sec: NavSectionId) => void;
  onReload: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  org,
  userProfile,
  uid,
  lang,
  theme,
  paymentMethods,
  fullBundleForBackup,
  canManageSettings,
  onChangeTheme,
  onChangeLang,
  onOpenLivePreview,
  onNavigate,
  onReload,
}) => {
  const [orgName, setOrgName] = useState(org.name);
  const [businessType, setBusinessType] = useState<BusinessType>(org.businessType);
  const [baseCurrency, setBaseCurrency] = useState(org.baseCurrency);
  const [taxRate, setTaxRate] = useState(org.taxRate);
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [mfaPref, setMfaPref] = useState(Boolean(userProfile.mfaEnabled));
  const [customPmName, setCustomPmName] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await updateUserPreferences(uid, {
        displayName: displayName.trim() || userProfile.displayName,
        mfaEnabled: mfaPref,
      });
      if (canManageSettings) {
        await updateOrganizationSettings(org.id, {
          name: orgName.trim() || org.name,
          businessType,
          baseCurrency,
          taxRate: Math.max(0, Number(taxRate) || 0),
        });
      }
      setStatusMsg('تم حفظ الإعدادات بنجاح.');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaymentMethod = async (pm: PaymentMethodConfig) => {
    await saveOrgDoc(org.id, 'payment_methods', { ...pm, isActive: !pm.isActive }, false);
    await onReload();
  };

  const handleAddCustomPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPmName.trim()) return;
    const pm: PaymentMethodConfig = {
      id: makeId('pm'),
      orgId: org.id,
      createdBy: uid,
      nameAr: customPmName.trim(),
      nameEn: customPmName.trim(),
      type: 'custom',
      isActive: true,
    };
    await saveOrgDoc(org.id, 'payment_methods', pm, true);
    setCustomPmName('');
    setStatusMsg(`تمت إضافة طريقة الدفع (${pm.nameAr}).`);
    await onReload();
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      orgId: org.id,
      data: fullBundleForBackup,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MANAGER_backup_${org.name}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const parsed = JSON.parse(await file.text()) as {
        data?: Record<string, Array<Record<string, unknown>>>;
      };
      if (!parsed.data) throw new Error('ملف النسخة الاحتياطية غير صالح.');
      const ops: Array<{ subcollection: string; id: string; data: Record<string, unknown>; isNew: boolean }> = [];
      const allowedCollections = ['categories', 'products', 'customers', 'suppliers', 'stores', 'branches', 'warehouses'];
      for (const col of allowedCollections) {
        const rows = parsed.data[col];
        if (!Array.isArray(rows)) continue;
        for (const r of rows.slice(0, 80)) {
          if (typeof r.id === 'string') {
            ops.push({ subcollection: col, id: r.id, data: { ...r, orgId: org.id, createdBy: uid }, isNew: false });
          }
        }
      }
      if (ops.length > 0) {
        await commitAtomicBatchWrites(org.id, ops.slice(0, 450));
        setStatusMsg(`تمت استعادة ${ops.length} سجل من النسخة الاحتياطية بنجاح.`);
        await onReload();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر قراءة ملف النسخ الاحتياطي.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.settings.glassTint} ${SECTION_ICON_COLORS.settings.iconText} flex items-center justify-center shrink-0`}>
            <Settings className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">الإعدادات الشاملة والتخصيص</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              إعدادات الحساب، المنشأة، الضرائب، طرق الدفع، التصميم المباشر، الأمان، والنسخ الاحتياطي
            </p>
          </div>
        </div>

        <MotionButton
          type="button"
          onClick={onOpenLivePreview}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-2 shadow-sm hover:opacity-95 transition-opacity"
        >
          <Eye className="w-4 h-4" />
          فتح نافذة المعاينة المباشرة وتعديل التصميم
        </MotionButton>
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account & Organization & Tax */}
        <MotionStaggerItem className="lg:col-span-6">
          <form onSubmit={handleSaveGeneral} className="glass-panel rounded-2xl p-5 space-y-4 h-full">
          <h2 className="text-base font-bold">إعدادات الحساب والمنشأة والضرائب</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">اسم المستخدم</label>
              <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">اسم المنشأة</label>
              <input type="text" value={orgName} disabled={!canManageSettings} onChange={(e) => setOrgName(e.target.value)} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">نوع النشاط التجاري</label>
              <select value={businessType} disabled={!canManageSettings} onChange={(e) => setBusinessType(e.target.value as BusinessType)} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
                {BUSINESS_TYPES.map((bt) => <option key={bt.key} value={bt.key}>{bt.ar}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">العملة الأساسية</label>
              <select value={baseCurrency} disabled={!canManageSettings} onChange={(e) => setBaseCurrency(e.target.value)} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm">
                {CURRENCY_CATALOG.map((c) => <option key={c.code} value={c.code}>{c.code} - {c.nameAr}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">نسبة الضريبة الافتراضية (%)</label>
              <input type="number" step="0.1" disabled={!canManageSettings} value={taxRate} onChange={(e) => setTaxRate(Number(e.target.value))} className="w-full rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-slate-600 dark:text-[#B8D6CD] mb-1">اللغة والمظهر</label>
              <div className="flex gap-2">
                <select value={lang} onChange={(e) => onChangeLang(e.target.value as AppLang)} className="flex-1 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white dark:bg-[#0B1D17] px-2 py-2 text-xs">
                  <option value="ar">العربية (RTL)</option>
                  <option value="en">English (LTR)</option>
                </select>
                <select value={theme} onChange={(e) => onChangeTheme(e.target.value as ThemeMode)} className="flex-1 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white dark:bg-[#0B1D17] px-2 py-2 text-xs">
                  <option value="dark">داكن</option>
                  <option value="light">فاتح</option>
                  <option value="system">تلقائي</option>
                </select>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={mfaPref} onChange={(e) => setMfaPref(e.target.checked)} className="accent-[#1CA88A]" />
            <ShieldCheck className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
            <span>تفعيل تفضيل التحقق الإضافي والأمان الصارم للجلسة</span>
          </label>

          <MotionButton type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity">
            {saving ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
          </MotionButton>
          </form>
        </MotionStaggerItem>

        {/* Payment Methods & Quick Links */}
        <div className="lg:col-span-6 space-y-6">
          <MotionStaggerItem className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold">طرق الدفع المفعلة</h2>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD]">
              ملاحظة: طرق الدفع المحلية (بنك فلسطين، جوال باي، بال باي) تعمل حالياً كطرق تسجيل مرجعية في الفواتير دون ربط بوابة بنكية حية لعدم توفر مفاتيح API رسمية.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {paymentMethods.map((pm) => (
                <label key={pm.id} className="flex items-center justify-between p-2.5 rounded-xl border border-[#0F6B5B]/15 dark:border-[#7FE0C7]/12 text-xs cursor-pointer">
                  <span>{pm.nameAr}</span>
                  <input type="checkbox" checked={pm.isActive} onChange={() => handleTogglePaymentMethod(pm)} className="accent-[#1CA88A]" />
                </label>
              ))}
            </div>
            {canManageSettings && (
              <form onSubmit={handleAddCustomPayment} className="flex gap-2 pt-2">
                <input type="text" value={customPmName} onChange={(e) => setCustomPmName(e.target.value)} placeholder="إضافة طريقة دفع مخصصة (مثال: محفظة محلية)" className="flex-1 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs" />
                <button type="submit" className="px-3 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1 shadow-sm hover:opacity-95 transition">
                  <Plus className="w-3.5 h-3.5" />
                  إضافة
                </button>
              </form>
            )}
          </MotionStaggerItem>

          {/* Backup, Restore & Quick Shortcuts */}
          <MotionStaggerItem className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold">النسخ الاحتياطي والاستعادة والاختصارات</h2>
            <div className="flex flex-wrap gap-2">
              <MotionButton type="button" onClick={handleExportBackup} className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity">
                <Download className="w-4 h-4" />
                تصدير نسخة احتياطية (JSON)
              </MotionButton>
              {canManageSettings && (
                <label className="px-4 py-2 rounded-xl border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer hover:bg-[#0F6B5B]/10 dark:hover:bg-[#1CA88A]/10 transition">
                  <Upload className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
                  استعادة من JSON
                  <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
                </label>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#0F6B5B]/15 dark:border-[#7FE0C7]/12 text-xs">
              <button type="button" onClick={() => onNavigate('stores')} className="px-3 py-1.5 rounded-lg border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 hover:bg-[#0F6B5B]/10 dark:hover:bg-[#1CA88A]/10 transition">إعدادات المتاجر والفروع</button>
              <button type="button" onClick={() => onNavigate('accounting')} className="px-3 py-1.5 rounded-lg border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 hover:bg-[#0F6B5B]/10 dark:hover:bg-[#1CA88A]/10 transition">إعدادات العملات</button>
              <button type="button" onClick={() => onNavigate('employees')} className="px-3 py-1.5 rounded-lg border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 hover:bg-[#0F6B5B]/10 dark:hover:bg-[#1CA88A]/10 transition">الموظفون وسجل التدقيق</button>
              <button type="button" onClick={() => onNavigate('devices')} className="px-3 py-1.5 rounded-lg border border-[#0F6B5B]/20 dark:border-[#7FE0C7]/15 hover:bg-[#0F6B5B]/10 dark:hover:bg-[#1CA88A]/10 transition">إعدادات الأجهزة</button>
            </div>
          </MotionStaggerItem>
        </div>
      </MotionStaggerGrid>
    </div>
  );
};
