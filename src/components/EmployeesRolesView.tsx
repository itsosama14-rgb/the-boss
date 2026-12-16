import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Copy, KeyRound, RefreshCw, Shield, ShieldAlert, UserCheck, UserPlus, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  checkEmploymentCodeAvailable,
  generateEmploymentCode,
  generateUniqueEmploymentCodeFromDb,
  listEmployeeAccessRequests,
  logAuditEvent,
  makeId,
  revokeEmployeeAccessRequest,
  revokeEmployeeDirectLogin,
  saveOrgDoc,
} from '../services/supabaseService';
import { hashPinSafe } from '../utils/pinClient';
import { isValidSixDigitEmploymentCode } from '../utils/urlValidation';
import type {
  AuditLogRecord,
  Branch,
  EmployeeAccessRequest,
  EmployeeProfile,
  Organization,
  PermissionKey,
  RoleDefinition,
  Store,
} from '../types/manager';
import { ALL_PERMISSIONS, BUILT_IN_ROLES } from '../utils/rbac';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { MOTION_EASE, MOTION_SPRING } from '../utils/motionPresets';
import { GlassyPinVerification } from './GlassyPinModal';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionStaggerGrid,
  MotionStaggerItem,
} from './MotionPrimitives';

interface EmployeesRolesViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  employees: EmployeeProfile[];
  roles: RoleDefinition[];
  stores: Store[];
  branches: Branch[];
  auditLogs: AuditLogRecord[];
  activeCashier: EmployeeProfile | null;
  onSwitchCashierSession: (emp: EmployeeProfile | null) => void;
  onReload: () => Promise<void>;
}

export const EmployeesRolesView: React.FC<EmployeesRolesViewProps> = ({
  org,
  uid,
  actorName,
  employees,
  roles,
  stores,
  branches,
  auditLogs,
  activeCashier,
  onSwitchCashierSession,
  onReload,
}) => {
  const [tab, setTab] = useState<'employees' | 'roles' | 'pin_login' | 'audit'>('employees');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const reduced = Boolean(useReducedMotion());

  // Add Employee form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [employmentCode, setEmploymentCode] = useState('');
  const [codeCheckState, setCodeCheckState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [roleKey, setRoleKey] = useState('cashier');
  const [pin, setPin] = useState('');
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(10);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [customPerms, setCustomPerms] = useState<PermissionKey[]>(BUILT_IN_ROLES.cashier.permissions);

  // Live Owner-Approved Employee Login Code Requests
  const [accessRequests, setAccessRequests] = useState<EmployeeAccessRequest[]>([]);
  const [copiedId, setCopiedId] = useState('');

  const isEmailReady = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  useEffect(() => {
    const clean = employmentCode.trim();
    if (!clean || !isValidSixDigitEmploymentCode(clean)) {
      setCodeCheckState('idle');
      return;
    }
    const localDup = employees.some((e) => (e.employmentCode || '').trim() === clean);
    if (localDup) {
      setCodeCheckState('taken');
      return;
    }
    let cancelled = false;
    setCodeCheckState('checking');
    const timer = window.setTimeout(() => {
      void checkEmploymentCodeAvailable(clean).then((ok) => {
        if (!cancelled) {
          setCodeCheckState(ok ? 'available' : 'taken');
        }
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [employmentCode, employees]);

  // Custom Role form
  const [roleNameAr, setRoleNameAr] = useState('');
  const [rolePerms, setRolePerms] = useState<PermissionKey[]>(['pos.sell', 'sales.view']);

  const refreshRequests = useCallback(async () => {
    const reqs = await listEmployeeAccessRequests(org.id);
    setAccessRequests(reqs);
  }, [org.id]);

  useEffect(() => {
    void refreshRequests();
    if (!supabase) return;
    const client = supabase;
    const channel = client
      .channel(`emp-access-reqs-${org.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'employee_access_requests', filter: `org_id=eq.${org.id}` },
        () => {
          void refreshRequests();
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [org.id, refreshRequests]);

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  };

  const handleRoleSelectChange = (nextKey: string) => {
    setRoleKey(nextKey);
    const builtIn = BUILT_IN_ROLES[nextKey as keyof typeof BUILT_IN_ROLES];
    const custom = roles.find((r) => r.key === nextKey);
    if (custom) setCustomPerms(custom.permissions);
    else if (builtIn) setCustomPerms(builtIn.permissions);
  };

  const handleGenerateUniqueCode = async () => {
    setErrorMsg('');
    if (!isEmailReady) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني الصحيح للموظف أولاً قبل إنشاء كود التوظيف.');
      return;
    }
    setCodeCheckState('checking');
    let nextCode = await generateUniqueEmploymentCodeFromDb(employees.length);
    while (employees.some((e) => (e.employmentCode || '').trim() === nextCode)) {
      nextCode = generateEmploymentCode(employees.length + Math.floor(Math.random() * 50));
    }
    setEmploymentCode(nextCode);
    setCodeCheckState('available');
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!name.trim()) {
      setErrorMsg('يرجى إدخال اسم الموظف.');
      return;
    }
    if (!isEmailReady) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني الخاص بالموظف أولاً لربطه بكود التوظيف المكون من 6 أرقام.');
      return;
    }
    setSaving(true);
    try {
      let pinHash: string | undefined;
      let pinSalt: string | undefined;
      if (pin.trim()) {
        const hashed = await hashPinSafe(pin.trim());
        pinHash = hashed.hash;
        pinSalt = hashed.salt;
      }

      let finalEmpCode = employmentCode.trim();
      if (!finalEmpCode) {
        finalEmpCode = await generateUniqueEmploymentCodeFromDb(employees.length);
      }
      if (!isValidSixDigitEmploymentCode(finalEmpCode)) {
        setErrorMsg('كود التوظيف يجب أن يتكون من 6 أرقام فقط (مثال: 482910).');
        setSaving(false);
        return;
      }

      const localCollision = employees.some((item) => (item.employmentCode || '').trim() === finalEmpCode);
      const dbAvailable = localCollision ? false : await checkEmploymentCodeAvailable(finalEmpCode);
      if (!dbAvailable) {
        setErrorMsg('كود التوظيف هذا مستخدم في حساب آخر. اضغط على توليد كود فريد لاختيار رقم غير مستخدم.');
        setCodeCheckState('taken');
        setSaving(false);
        return;
      }

      const emp: EmployeeProfile = {
        id: makeId('emp'),
        orgId: org.id,
        createdBy: uid,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        employmentCode: finalEmpCode,
        roleKey,
        permissions: customPerms,
        storeIds: selectedStoreIds,
        branchIds: selectedBranchIds,
        ...(pinHash && pinSalt ? { pinHash, pinSalt } : {}),
        failedPinAttempts: 0,
        lockedUntil: null,
        firstLoginVerified: false,
        isActive: true,
        maxDiscountPercent,
      };
      await saveOrgDoc(org.id, 'employees', emp, true);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: 'إضافة موظف',
        entityType: 'employee',
        entityId: emp.id,
        details: `تمت إضافة ${emp.name} (${emp.email}) بكود التوظيف الفريد ${finalEmpCode} بدور ${roleKey}.`,
      });
      setName('');
      setEmail('');
      setPhone('');
      setPin('');
      setEmploymentCode('');
      setCodeCheckState('idle');
      setStatusMsg(`تمت إضافة الموظف (${emp.name}) بكود التوظيف الفريد ${finalEmpCode} بنجاح.`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الموظف.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEmployeeActive = async (emp: EmployeeProfile) => {
    await saveOrgDoc(org.id, 'employees', { ...emp, isActive: !emp.isActive }, false);
    await logAuditEvent({
      orgId: org.id,
      actorUid: uid,
      actorName,
      action: emp.isActive ? 'تعطيل موظف فوراً' : 'تفعيل موظف',
      entityType: 'employee',
      entityId: emp.id,
      details: `${emp.name}`,
    });
    await onReload();
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!roleNameAr.trim()) {
      setErrorMsg('يرجى إدخال اسم الدور المخصص.');
      return;
    }
    setSaving(true);
    try {
      const key = `custom_${Date.now()}`;
      const newRole: RoleDefinition = {
        id: makeId('role'),
        orgId: org.id,
        createdBy: uid,
        key,
        nameAr: roleNameAr.trim(),
        nameEn: roleNameAr.trim(),
        permissions: rolePerms,
        isSystem: false,
      };
      await saveOrgDoc(org.id, 'roles', newRole, true);
      setRoleNameAr('');
      setStatusMsg(`تم إنشاء الدور المخصص (${newRole.nameAr}).`);
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء الدور.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
            <Shield className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">الموظفون والصلاحيات والأمان</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              إدارة المحاسبين والكاشير والأدوار المخصصة وتشفير رموز PIN وسجل التدقيق
            </p>
          </div>
        </div>
        {activeCashier && (
          <div className="flex items-center gap-2 text-xs">
            <span>الجلسة النشطة الآن: <strong>{activeCashier.name}</strong></span>
            <button
              type="button"
              onClick={() => onSwitchCashierSession(null)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 hover:border-[#1CA88A]/50 transition"
            >
              العودة لجلسة المالك
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0F3D36]/80 w-fit">
        {(
          [
            { id: 'employees', label: `الموظفون (${employees.length})`, icon: UserCheck },
            { id: 'roles', label: `الأدوار المخصصة (${roles.length})`, icon: Shield },
            { id: 'pin_login', label: 'دخول الكاشير بـ PIN', icon: KeyRound },
            { id: 'audit', label: `سجل التدقيق (${auditLogs.length})`, icon: ShieldAlert },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                active
                  ? 'text-white'
                  : 'text-slate-700 dark:text-[#B8D6CD] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="employees-tab-pill"
                  transition={reduced ? { duration: 0.01 } : MOTION_SPRING}
                  className="absolute inset-0 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] shadow-sm pointer-events-none"
                />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" />
      <AnimatedAlertBanner message={statusMsg} tone="status" />

      <motion.div
        key={tab}
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={reduced ? { opacity: 1, transition: { duration: 0.01 } } : { opacity: 1, y: 0, transition: { duration: 0.18, ease: MOTION_EASE } }}
      >
      {tab === 'employees' && (
        <MotionStaggerGrid className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <MotionStaggerItem className="lg:col-span-5 h-fit">
            <form onSubmit={handleAddEmployee} className="glass-panel rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
              إضافة موظف / محاسب / كاشير
            </h2>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="الاسم الكامل"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="1. البريد الإلكتروني للموظف (إلزامي أولاً)"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="الهاتف (اختياري)"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-xl border border-[#1CA88A]/25 bg-[#1CA88A]/5 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#0F6B5B] dark:text-[#7FE0C7]">
                    2. كود التوظيف الفريد (6 أرقام بعد إدخال البريد)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleGenerateUniqueCode()}
                    disabled={!isEmailReady}
                    className="px-2.5 py-1 rounded-lg bg-[#0F6B5B] text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45 hover:brightness-110 transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    توليد كود 6 أرقام فريد
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={6}
                    disabled={!isEmailReady}
                    value={employmentCode}
                    onChange={(e) => setEmploymentCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={isEmailReady ? 'مثال: 482910 (6 أرقام)' : 'أدخل البريد الإلكتروني أولاً...'}
                    className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white/85 dark:bg-[#0B1D17]/80 px-3 py-2 text-xs font-mono-tabular tracking-widest disabled:opacity-50"
                  />
                  {codeCheckState === 'available' && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300 whitespace-nowrap">
                      ✓ كود متاح وفريد
                    </span>
                  )}
                  {codeCheckState === 'taken' && (
                    <span className="text-[11px] font-semibold text-red-500 whitespace-nowrap">
                      مستخدم مسبقاً!
                    </span>
                  )}
                  {codeCheckState === 'checking' && (
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">جارٍ التحقق...</span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <select
                value={roleKey}
                onChange={(e) => handleRoleSelectChange(e.target.value)}
                className="col-span-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-2 text-xs"
              >
                {roles.length > 0
                  ? roles.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.nameAr}
                      </option>
                    ))
                  : Object.entries(BUILT_IN_ROLES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.nameAr}
                      </option>
                    ))}
              </select>
              <input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN (4-8 أرقام)"
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                max={100}
                value={maxDiscountPercent}
                onChange={(e) => setMaxDiscountPercent(Number(e.target.value))}
                placeholder="أقصى خصم %"
                title="أقصى نسبة خصم مسموحة %"
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-2.5 py-2 text-xs tabular-nums"
              />
            </div>

            {/* Store/Branch assignment */}
            <div className="space-y-1">
              <p className="text-xs font-medium">تحديد المتاجر والفروع المصرح بها (اتركه فارغاً للكل)</p>
              <div className="flex flex-wrap gap-1.5">
                {stores.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setSelectedStoreIds((prev) =>
                        prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      selectedStoreIds.includes(s.id)
                        ? 'border-[#1CA88A] bg-[#1CA88A]/15'
                        : 'border-slate-300 dark:border-white/15'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
                {branches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() =>
                      setSelectedBranchIds((prev) =>
                        prev.includes(b.id) ? prev.filter((x) => x !== b.id) : [...prev, b.id],
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs border ${
                      selectedBranchIds.includes(b.id)
                        ? 'border-emerald-500 bg-emerald-500/15'
                        : 'border-slate-300 dark:border-white/15'
                    }`}
                  >
                    فرع: {b.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Granular Permissions */}
            <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-white/10 rounded-xl p-2.5 space-y-1.5">
              {ALL_PERMISSIONS.map((perm) => {
                const checked = customPerms.includes(perm.key);
                return (
                  <label key={perm.key} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCustomPerms((prev) =>
                          prev.includes(perm.key)
                            ? prev.filter((x) => x !== perm.key)
                            : [...prev, perm.key],
                        )
                      }
                    />
                    <span>{perm.ar}</span>
                  </label>
                );
              })}
            </div>

            <MotionButton
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition-opacity"
            >
              {saving ? 'جارٍ الحفظ والتشفير...' : 'حفظ الموظف'}
            </MotionButton>
            </form>
          </MotionStaggerItem>

          <MotionStaggerItem className="lg:col-span-7 space-y-5">
            {/* Live Employee Access Code Requests Sent to Store Owner */}
            <div className="glass-panel rounded-2xl p-5 space-y-3 border border-purple-500/25">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className={`w-8 h-8 rounded-xl ios-glass-icon ${SECTION_ICON_COLORS.employees.glassTint} ${SECTION_ICON_COLORS.employees.iconText} flex items-center justify-center shrink-0`}>
                    <KeyRound className="w-4 h-4 relative z-10" />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold">أكواد دخول الموظفين الواصلة إليك (6 أرقام)</h2>
                    <p className="text-[11px] text-slate-500 dark:text-[#B8D6CD]">
                      عند تسجيل دخول موظف بالبريد وكود التوظيف يظهر كود الموافقة هنا فوراً لتسليمه للموظف
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshRequests()}
                  className="px-2.5 py-1 rounded-xl border border-emerald-900/15 dark:border-[#7FE0C7]/20 text-[11px] font-semibold hover:bg-white/40 dark:hover:bg-white/10"
                >
                  تحديث
                </button>
              </div>

              {accessRequests.filter((r) => r.status === 'pending').length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#B8D6CD] py-2">
                  لا توجد طلبات دخول معلقة حالياً من الموظفين.
                </p>
              ) : (
                <div className="space-y-2">
                  {accessRequests
                    .filter((r) => r.status === 'pending')
                    .map((req) => (
                      <div
                        key={req.id}
                        className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold">
                            {req.employeeName}{' '}
                            <span className="font-mono-tabular text-[#0F6B5B] dark:text-[#7FE0C7]">
                              ({req.employmentCode})
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-[#B8D6CD]">{req.employeeEmail}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-3 py-1 rounded-lg bg-[#0F3D36] text-[#7FE0C7] font-mono-tabular text-sm font-extrabold tracking-widest">
                            {req.accessCode6}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(`req_${req.id}`, req.accessCode6)}
                            className="w-8 h-8 rounded-lg ios-glass-icon flex items-center justify-center"
                            title="نسخ كود الدخول"
                          >
                            {copiedId === `req_${req.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500 relative z-10" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 relative z-10" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await revokeEmployeeAccessRequest(org.id, req.id);
                              await refreshRequests();
                            }}
                            className="w-8 h-8 rounded-lg ios-glass-icon text-red-500 flex items-center justify-center"
                            title="رفض وإلغاء الكود"
                          >
                            <XCircle className="w-3.5 h-3.5 relative z-10" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
              {employees.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-[#B8D6CD] py-8 text-center">
                  لا يوجد موظفون مضافون حالياً. يمكنك إضافة كاشير أو محاسب من النموذج.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                      <th className="py-2 text-right">الموظف</th>
                      <th className="py-2 text-right">كود التوظيف</th>
                      <th className="py-2 text-right">الدور</th>
                      <th className="py-2 text-right">الصلاحيات</th>
                      <th className="py-2 text-right">PIN</th>
                      <th className="py-2 text-left">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employees.map((emp) => (
                      <tr key={emp.id} className="border-b border-slate-100 dark:border-white/5">
                        <td className="py-3">
                          <p className="font-semibold">{emp.name}</p>
                          {emp.email && <p className="text-[11px] text-slate-500 dark:text-[#B8D6CD]">{emp.email}</p>}
                        </td>
                        <td className="py-3">
                          {emp.employmentCode ? (
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() => void handleCopyText(`emp_${emp.id}`, emp.employmentCode!)}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-500/10 text-[#0F6B5B] dark:text-[#7FE0C7] font-mono-tabular text-xs font-bold"
                                title="نسخ كود التوظيف"
                              >
                                <span>{emp.employmentCode}</span>
                                {copiedId === `emp_${emp.id}` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              </button>
                              <p className="text-[10px] text-slate-500 dark:text-[#B8D6CD]">
                                {emp.firstLoginVerified ? '✓ الدخول المباشر بالكود الأول مفعّل' : 'بانتظار موافقة أول دخول'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 text-xs">
                          {roles.find((r) => r.key === emp.roleKey)?.nameAr ||
                            BUILT_IN_ROLES[emp.roleKey as keyof typeof BUILT_IN_ROLES]?.nameAr ||
                            emp.roleKey}
                        </td>
                        <td className="py-3 text-xs tabular-nums">{emp.permissions.length} صلاحية</td>
                        <td className="py-3 text-xs">{emp.pinHash ? 'مشفر' : 'غير معين'}</td>
                        <td className="py-3 text-left space-y-1">
                          <button
                            type="button"
                            onClick={() => handleToggleEmployeeActive(emp)}
                            className={`block text-xs font-medium ${
                              emp.isActive ? 'text-red-500' : 'text-emerald-500'
                            }`}
                          >
                            {emp.isActive ? 'تعطيل فوري' : 'إعادة تفعيل'}
                          </button>
                          {emp.firstLoginVerified && (
                            <button
                              type="button"
                              onClick={async () => {
                                await revokeEmployeeDirectLogin(org.id, emp);
                                setStatusMsg(`تمت إعادة طلب موافقة الدخول القادم للموظف ${emp.name}.`);
                                await onReload();
                              }}
                              className="block text-[10px] text-amber-600 dark:text-amber-300 hover:underline"
                            >
                              إلغاء الدخول المباشر
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </MotionStaggerItem>
        </MotionStaggerGrid>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateCustomRole} className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-3 h-fit">
            <h2 className="text-base font-bold">إنشاء دور مخصص جديد</h2>
            <input
              type="text"
              value={roleNameAr}
              onChange={(e) => setRoleNameAr(e.target.value)}
              placeholder="اسم الدور (مثال: مراقب مبيعات مسائي)"
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-white/10 rounded-xl p-2.5 space-y-1.5">
              {ALL_PERMISSIONS.map((perm) => (
                <label key={perm.key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rolePerms.includes(perm.key)}
                    onChange={() =>
                      setRolePerms((prev) =>
                        prev.includes(perm.key)
                          ? prev.filter((x) => x !== perm.key)
                          : [...prev, perm.key],
                      )
                    }
                  />
                  <span>{perm.ar}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold shadow-sm hover:opacity-95 transition"
            >
              حفظ الدور المخصص
            </button>
          </form>

          <div className="lg:col-span-7 glass-panel rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 h-fit">
            {roles.map((r) => (
              <div key={r.id} className="p-4 rounded-xl border border-slate-200 dark:border-white/10 space-y-1">
                <p className="font-semibold text-sm">{r.nameAr}</p>
                <p className="text-xs text-slate-500 dark:text-[#B8D6CD] tabular-nums">
                  {r.permissions.length} صلاحية · {r.isSystem ? 'دور أساسي' : 'دور مخصص'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'pin_login' && (
        <div className="py-2">
          <GlassyPinVerification
            orgId={org.id}
            actorUid={uid}
            actorName={actorName}
            employees={employees}
            activeCashier={activeCashier}
            inline
            onSuccess={(emp) => {
              onSwitchCashierSession(emp);
              setStatusMsg(`تم تفعيل جلسة الموظف (${emp.name}) بنجاح.`);
            }}
            onReload={onReload}
          />
        </div>
      )}

      {tab === 'audit' && (
        <div className="glass-panel rounded-2xl p-5 overflow-x-auto">
          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-[#B8D6CD] py-8 text-center">
              لا توجد أحداث تدقيق مسجلة بعد.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#B8D6CD]">
                  <th className="py-2 text-right">الوقت</th>
                  <th className="py-2 text-right">المستخدم</th>
                  <th className="py-2 text-right">الإجراء</th>
                  <th className="py-2 text-right">التفاصيل</th>
                </tr>
              </thead>
              <tbody>
                {[...auditLogs]
                  .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
                  .slice(0, 50)
                  .map((log) => (
                    <tr key={log.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-2.5 font-mono-tabular">
                        {log.timestampIso.replace('T', ' ').slice(0, 16)}
                      </td>
                      <td className="py-2.5 font-medium">{log.actorName}</td>
                      <td className="py-2.5">{log.action}</td>
                      <td className="py-2.5 text-slate-500 dark:text-[#B8D6CD]">{log.details}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      </motion.div>
    </div>
  );
};
