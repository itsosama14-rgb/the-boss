import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import {
  createOrganizationFromWizard,
  generateEmploymentCode,
  generateUniqueEmploymentCodeFromDb,
} from '../services/supabaseService';
import { hashPinSafe } from '../utils/pinClient';
import type { BusinessType, PaymentMethodType } from '../types/manager';
import { BUSINESS_TYPES, CURRENCY_CATALOG, DEFAULT_PAYMENT_METHODS } from '../utils/i18n';
import { BUILT_IN_ROLES } from '../utils/rbac';
import { ManagerLogo } from './ManagerLogo';

interface SetupWizardProps {
  uid: string;
  email: string;
  displayName: string;
  deviceId: string;
  onCompleted: (orgId: string) => Promise<void>;
  onCancel?: () => void;
}

const STEPS = [
  'اسم المنشأة',
  'نوع النشاط التجاري',
  'المتجر الأول',
  'عملة المتجر',
  'الفروع',
  'المستودعات',
  'الموظفون',
  'الأدوار والصلاحيات',
  'طرق الدفع',
  'الإعداد النهائي',
];

export const SetupWizard: React.FC<SetupWizardProps> = ({
  uid,
  email,
  displayName,
  deviceId,
  onCompleted,
  onCancel,
}) => {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Step 1
  const [orgName, setOrgName] = useState('');
  // Step 2
  const [businessType, setBusinessType] = useState<BusinessType>('general');
  // Step 3
  const [firstStoreName, setFirstStoreName] = useState('');
  const [firstStorePhone, setFirstStorePhone] = useState('');
  const [firstStoreAddress, setFirstStoreAddress] = useState('');
  // Step 4
  const [baseCurrency, setBaseCurrency] = useState('ILS');
  const [taxRate, setTaxRate] = useState(16);
  // Step 5
  const [branches, setBranches] = useState<Array<{ name: string; address: string; phone: string }>>([
    { name: 'الفرع الرئيسي', address: '', phone: '' },
  ]);
  // Step 6
  const [warehouses, setWarehouses] = useState<Array<{ name: string; branchIndex: number }>>([
    { name: 'المستودع الرئيسي', branchIndex: 0 },
  ]);
  // Step 7
  const [employees, setEmployees] = useState<
    Array<{ name: string; email: string; phone: string; roleKey: string; pin: string }>
  >([]);
  // Step 9
  const [enabledPayments, setEnabledPayments] = useState<PaymentMethodType[]>([
    'cash',
    'card',
    'bank_transfer',
    'credit',
  ]);

  const validateCurrentStep = (): boolean => {
    setErrorMsg('');
    if (step === 0 && !orgName.trim()) {
      setErrorMsg('يرجى إدخال اسم المنشأة أو الشركة للمتابعة.');
      return false;
    }
    if (step === 2 && !firstStoreName.trim()) {
      setErrorMsg('يرجى إدخال اسم المتجر الأول.');
      return false;
    }
    if (step === 4 && branches.some((b) => !b.name.trim())) {
      setErrorMsg('يرجى تسمية جميع الفروع المضافة.');
      return false;
    }
    if (step === 5 && warehouses.some((w) => !w.name.trim())) {
      setErrorMsg('يرجى تسمية جميع المستودعات المضافة.');
      return false;
    }
    if (step === 6) {
      for (const emp of employees) {
        if (!emp.name.trim()) {
          setErrorMsg('يرجى إدخال اسم كل موظف مضاف أو حذف الصف الفارغ.');
          return false;
        }
        if (emp.pin.trim() && !/^\d{4,8}$/.test(emp.pin.trim())) {
          setErrorMsg(`رمز PIN للموظف (${emp.name}) يجب أن يكون من 4 إلى 8 أرقام.`);
          return false;
        }
      }
    }
    if (step === 8 && enabledPayments.length === 0) {
      setErrorMsg('يرجى تفعيل طريقة دفع واحدة على الأقل.');
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleFinish = async () => {
    if (!validateCurrentStep()) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      // Hash any employee PINs securely on the server before storing in Firestore
      const hashedEmployees: Array<{
        name: string;
        email: string;
        phone: string;
        employmentCode?: string;
        roleKey: string;
        pinHash?: string;
        pinSalt?: string;
      }> = [];

      for (let idx = 0; idx < employees.length; idx++) {
        const emp = employees[idx];
        let pinHash: string | undefined;
        let pinSalt: string | undefined;
        if (emp.pin.trim()) {
          const hashed = await hashPinSafe(emp.pin.trim());
          pinHash = hashed.hash;
          pinSalt = hashed.salt;
        }
        const uniqueCode = await generateUniqueEmploymentCodeFromDb(idx).catch(() =>
          generateEmploymentCode(idx),
        );
        hashedEmployees.push({
          name: emp.name.trim(),
          email: emp.email.trim(),
          phone: emp.phone.trim(),
          employmentCode: uniqueCode,
          roleKey: emp.roleKey,
          pinHash,
          pinSalt,
        });
      }

      const orgId = await createOrganizationFromWizard({
        uid,
        email,
        displayName,
        orgName,
        businessType,
        firstStoreName,
        firstStorePhone,
        firstStoreAddress,
        baseCurrency,
        taxRate,
        branches,
        warehouses,
        initialEmployees: hashedEmployees,
        enabledPaymentTypes: enabledPayments,
        deviceId,
      });
      await onCompleted(orgId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ إعدادات المنشأة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen ambient-workspace-bg bg-[#F3FAF7] dark:bg-[#0B1D17] text-[#0B1D17] dark:text-white p-4 md:p-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-4xl glass-panel rounded-2xl p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <ManagerLogo />
            <span className="text-xs text-slate-600 dark:text-[#B8D6CD]">
              معالج التأسيس الأولي (الخطوة {step + 1} من {STEPS.length})
            </span>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-xs text-slate-600 dark:text-[#B8D6CD] hover:underline"
            >
              إلغاء والعودة
            </button>
          )}
        </div>

        {/* Stepper progress */}
        <div className="grid grid-cols-5 md:grid-cols-10 gap-1.5">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => idx < step && setStep(idx)}
              className={`h-2 rounded-full transition-colors ${
                idx <= step
                  ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A]'
                  : 'bg-slate-200 dark:bg-white/10'
              }`}
              title={label}
              aria-label={label}
            />
          ))}
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold">
            {String(step + 1).padStart(2, '0')}. {STEPS[step]}
          </h1>
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Step Body */}
        <div className="min-h-[240px]">
          {step === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-[#B8D6CD]">
                أدخل اسم الشركة أو المؤسسة التجارية التي ستضم متاجرك وفروعك.
              </p>
              <label htmlFor="wiz-org-name" className="block text-xs font-medium">
                اسم المنشأة
              </label>
              <input
                id="wiz-org-name"
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="مثال: مجموعة النخبة التجارية"
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-4 py-3 text-sm"
              />
            </div>
          )}

          {step === 1 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {BUSINESS_TYPES.map((bt) => (
                <button
                  key={bt.key}
                  type="button"
                  onClick={() => setBusinessType(bt.key)}
                  className={`p-4 rounded-xl border text-right transition ${
                    businessType === bt.key
                      ? 'border-[#1CA88A] bg-[#1CA88A]/15 text-[#0B1D17] dark:text-white'
                      : 'border-slate-200 dark:border-white/10 hover:bg-slate-200/40 dark:hover:bg-white/5'
                  }`}
                >
                  <p className="text-sm font-semibold">{bt.ar}</p>
                  <p className="text-xs text-slate-500 dark:text-[#B8D6CD] mt-1">{bt.en}</p>
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label htmlFor="wiz-store-name" className="block text-xs font-medium">
                  اسم المتجر الأول
                </label>
                <input
                  id="wiz-store-name"
                  type="text"
                  value={firstStoreName}
                  onChange={(e) => setFirstStoreName(e.target.value)}
                  placeholder="مثال: المتجر الرئيسي - وسط المدينة"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-4 py-2.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wiz-store-phone" className="block text-xs font-medium">
                  رقم الهاتف
                </label>
                <input
                  id="wiz-store-phone"
                  type="text"
                  value={firstStorePhone}
                  onChange={(e) => setFirstStorePhone(e.target.value)}
                  placeholder="0599000000"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-4 py-2.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wiz-store-addr" className="block text-xs font-medium">
                  العنوان
                </label>
                <input
                  id="wiz-store-addr"
                  type="text"
                  value={firstStoreAddress}
                  onChange={(e) => setFirstStoreAddress(e.target.value)}
                  placeholder="المدينة - الشارع"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-4 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-1.5">
                <label htmlFor="wiz-curr" className="block text-xs font-medium">
                  العملة الأساسية للمتجر
                </label>
                <select
                  id="wiz-curr"
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-4 py-2.5 text-sm"
                >
                  {CURRENCY_CATALOG.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.nameAr} ({c.code} · {c.symbol})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wiz-tax" className="block text-xs font-medium">
                  نسبة الضريبة الافتراضية (%)
                </label>
                <input
                  id="wiz-tax"
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-4 py-2.5 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              {branches.map((b, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center">
                  <input
                    type="text"
                    value={b.name}
                    onChange={(e) => {
                      const next = [...branches];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setBranches(next);
                    }}
                    placeholder="اسم الفرع"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={b.address}
                    onChange={(e) => {
                      const next = [...branches];
                      next[idx] = { ...next[idx], address: e.target.value };
                      setBranches(next);
                    }}
                    placeholder="العنوان"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={b.phone}
                    onChange={(e) => {
                      const next = [...branches];
                      next[idx] = { ...next[idx], phone: e.target.value };
                      setBranches(next);
                    }}
                    placeholder="الهاتف"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <div className="flex justify-end">
                    {branches.length > 1 && (
                      <button
                        type="button"
                        aria-label={`حذف فرع ${b.name}`}
                        onClick={() => setBranches(branches.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setBranches([...branches, { name: '', address: '', phone: '' }])}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#1CA88A]/45 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium hover:bg-[#1CA88A]/10"
              >
                <Plus className="w-4 h-4" />
                إضافة فرع آخر
              </button>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              {warehouses.map((w, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center">
                  <input
                    type="text"
                    value={w.name}
                    onChange={(e) => {
                      const next = [...warehouses];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setWarehouses(next);
                    }}
                    placeholder="اسم المستودع"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <select
                    value={w.branchIndex}
                    onChange={(e) => {
                      const next = [...warehouses];
                      next[idx] = { ...next[idx], branchIndex: Number(e.target.value) };
                      setWarehouses(next);
                    }}
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
                  >
                    {branches.map((b, bi) => (
                      <option key={bi} value={bi}>
                        تابع لفرع: {b.name || `فرع ${bi + 1}`}
                      </option>
                    ))}
                  </select>
                  <div className="flex justify-end">
                    {warehouses.length > 1 && (
                      <button
                        type="button"
                        aria-label={`حذف مستودع ${w.name}`}
                        onClick={() => setWarehouses(warehouses.filter((_, i) => i !== idx))}
                        className="p-2 rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setWarehouses([...warehouses, { name: '', branchIndex: 0 }])}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#1CA88A]/45 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium hover:bg-[#1CA88A]/10"
              >
                <Plus className="w-4 h-4" />
                إضافة مستودع آخر
              </button>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-[#B8D6CD]">
                يمكنك إضافة الموظفين الآن (اختياري) أو إضافتهم لاحقاً من قسم الموظفين والصلاحيات. يتم تشفير رموز PIN على الخادم.
              </p>
              {employees.map((emp, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-5 gap-2 items-center">
                  <input
                    type="text"
                    value={emp.name}
                    onChange={(e) => {
                      const next = [...employees];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setEmployees(next);
                    }}
                    placeholder="الاسم"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    value={emp.email}
                    onChange={(e) => {
                      const next = [...employees];
                      next[idx] = { ...next[idx], email: e.target.value };
                      setEmployees(next);
                    }}
                    placeholder="البريد الإلكتروني (لإنشاء كود 6 أرقام)"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <select
                    value={emp.roleKey}
                    onChange={(e) => {
                      const next = [...employees];
                      next[idx] = { ...next[idx], roleKey: e.target.value };
                      setEmployees(next);
                    }}
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
                  >
                    <option value="cashier">كاشير</option>
                    <option value="accountant">محاسب</option>
                    <option value="inventory_manager">مدير مخزون</option>
                    <option value="branch_supervisor">مشرف فرع</option>
                    <option value="salesperson">بائع</option>
                  </select>
                  <input
                    type="password"
                    inputMode="numeric"
                    value={emp.pin}
                    onChange={(e) => {
                      const next = [...employees];
                      next[idx] = { ...next[idx], pin: e.target.value };
                      setEmployees(next);
                    }}
                    placeholder="PIN (4-8 أرقام)"
                    className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    aria-label={`حذف الموظف ${emp.name}`}
                    onClick={() => setEmployees(employees.filter((_, i) => i !== idx))}
                    className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEmployees([
                    ...employees,
                    { name: '', email: '', phone: '', roleKey: 'cashier', pin: '' },
                  ])
                }
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#1CA88A]/45 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium hover:bg-[#1CA88A]/10"
              >
                <Plus className="w-4 h-4" />
                إضافة موظف
              </button>
            </div>
          )}

          {step === 7 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(Object.keys(BUILT_IN_ROLES) as Array<keyof typeof BUILT_IN_ROLES>).map((rk) => (
                <div
                  key={rk}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 space-y-1"
                >
                  <p className="text-sm font-semibold">{BUILT_IN_ROLES[rk].nameAr}</p>
                  <p className="text-xs text-slate-500 dark:text-[#B8D6CD] tabular-nums">
                    عدد الصلاحيات المفعلة: {BUILT_IN_ROLES[rk].permissions.length} صلاحية (يمكن تخصيصها لاحقاً)
                  </p>
                </div>
              ))}
            </div>
          )}

          {step === 8 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DEFAULT_PAYMENT_METHODS.map((pm) => {
                const active = enabledPayments.includes(pm.type);
                return (
                  <button
                    key={pm.type}
                    type="button"
                    onClick={() =>
                      setEnabledPayments((prev) =>
                        prev.includes(pm.type)
                          ? prev.filter((t) => t !== pm.type)
                          : [...prev, pm.type],
                      )
                    }
                    className={`p-3.5 rounded-xl border text-right flex items-center justify-between transition ${
                      active
                        ? 'border-[#1CA88A] bg-[#1CA88A]/15'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{pm.nameAr}</p>
                      {pm.requiresIntegration && (
                        <p className="text-xs text-amber-600 dark:text-amber-300">
                          تسجيل يدوي / بانتظار ربط API رسمي
                        </p>
                      )}
                    </div>
                    {active && <Check className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />}
                  </button>
                );
              })}
            </div>
          )}

          {step === 9 && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border border-slate-200 dark:border-white/10">
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">اسم المنشأة</span>
                  <p className="font-semibold">{orgName}</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">نوع النشاط</span>
                  <p className="font-semibold">
                    {BUSINESS_TYPES.find((b) => b.key === businessType)?.ar}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">المتجر الأول</span>
                  <p className="font-semibold">
                    {firstStoreName} ({baseCurrency})
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">الفروع والمستودعات</span>
                  <p className="font-semibold tabular-nums">
                    {branches.length} فرع · {warehouses.length} مستودع
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">الموظفون المضافون</span>
                  <p className="font-semibold tabular-nums">{employees.length} موظف</p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-[#B8D6CD]">طرق الدفع</span>
                  <p className="font-semibold tabular-nums">{enabledPayments.length} طرق مفعلة</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-[#B8D6CD]">
                بالضغط على "إنشاء المنشأة وبدء العمل" سيتم حفظ كافة البيانات في قاعدة البيانات السحابية
                وتجهيز لوحة التحكم الخاصة بك بأرقام حقيقية تبدأ من الصفر.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            disabled={step === 0 || submitting}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-medium disabled:opacity-40 flex items-center gap-2"
          >
            <ArrowRight className="w-4 h-4" />
            السابق
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition flex items-center gap-2"
            >
              التالي
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleFinish}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-l from-[#0F3D36] via-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-md hover:opacity-95 transition flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              {submitting ? 'جارٍ تأسيس المنشأة...' : 'إنشاء المنشأة وبدء العمل'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
