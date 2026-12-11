import React, { useState } from 'react';
import { KeyRound, Shield, ShieldAlert, UserCheck, UserPlus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { logAuditEvent, makeId, saveOrgDoc } from '../services/firestoreService';
import type {
  AuditLogRecord,
  Branch,
  EmployeeProfile,
  Organization,
  PermissionKey,
  RoleDefinition,
  Store,
} from '../types/manager';
import { ALL_PERMISSIONS, BUILT_IN_ROLES } from '../utils/rbac';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import { GlassyPinVerification } from './GlassyPinModal';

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

  // Add Employee form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleKey, setRoleKey] = useState('cashier');
  const [pin, setPin] = useState('');
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(10);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [customPerms, setCustomPerms] = useState<PermissionKey[]>(BUILT_IN_ROLES.cashier.permissions);

  // Custom Role form
  const [roleNameAr, setRoleNameAr] = useState('');
  const [rolePerms, setRolePerms] = useState<PermissionKey[]>(['pos.sell', 'sales.view']);

  const handleRoleSelectChange = (nextKey: string) => {
    setRoleKey(nextKey);
    const builtIn = BUILT_IN_ROLES[nextKey as keyof typeof BUILT_IN_ROLES];
    const custom = roles.find((r) => r.key === nextKey);
    if (custom) setCustomPerms(custom.permissions);
    else if (builtIn) setCustomPerms(builtIn.permissions);
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!name.trim()) {
      setErrorMsg('يرجى إدخال اسم الموظف.');
      return;
    }
    setSaving(true);
    try {
      let pinHash: string | undefined;
      let pinSalt: string | undefined;
      if (pin.trim()) {
        const res = await authFetch('/api/pin/hash', {
          method: 'POST',
          body: JSON.stringify({ pin: pin.trim() }),
        });
        const data = (await res.json()) as { hash?: string; salt?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'تعذر تشفير رمز PIN.');
        pinHash = data.hash;
        pinSalt = data.salt;
      }

      const emp: EmployeeProfile = {
        id: makeId('emp'),
        orgId: org.id,
        createdBy: uid,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        roleKey,
        permissions: customPerms,
        storeIds: selectedStoreIds,
        branchIds: selectedBranchIds,
        ...(pinHash && pinSalt ? { pinHash, pinSalt } : {}),
        failedPinAttempts: 0,
        lockedUntil: null,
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
        details: `تمت إضافة ${emp.name} بدور ${roleKey}.`,
      });
      setName('');
      setEmail('');
      setPhone('');
      setPin('');
      setStatusMsg(`تمت إضافة الموظف (${emp.name}) وتشفير بياناته بنجاح.`);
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
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition ${
                tab === t.id
                  ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white shadow-sm'
                  : 'text-slate-700 dark:text-[#B8D6CD] hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-500">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {statusMsg}
        </div>
      )}

      {tab === 'employees' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddEmployee} className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-3 h-fit">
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
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="البريد الإلكتروني"
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="الهاتف"
                className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
              />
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

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition"
            >
              {saving ? 'جارٍ الحفظ والتشفير...' : 'حفظ الموظف'}
            </button>
          </form>

          <div className="lg:col-span-7 glass-panel rounded-2xl p-5 overflow-x-auto">
            {employees.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-[#B8D6CD] py-8 text-center">
                لا يوجد موظفون مضافون حالياً. يمكنك إضافة كاشير أو محاسب من النموذج.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                    <th className="py-2 text-right">الموظف</th>
                    <th className="py-2 text-right">الدور</th>
                    <th className="py-2 text-right">الصلاحيات</th>
                    <th className="py-2 text-right">PIN</th>
                    <th className="py-2 text-left">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => (
                    <tr key={emp.id} className="border-b border-slate-100 dark:border-white/5">
                      <td className="py-3 font-semibold">{emp.name}</td>
                      <td className="py-3 text-xs">
                        {roles.find((r) => r.key === emp.roleKey)?.nameAr ||
                          BUILT_IN_ROLES[emp.roleKey as keyof typeof BUILT_IN_ROLES]?.nameAr ||
                          emp.roleKey}
                      </td>
                      <td className="py-3 text-xs tabular-nums">{emp.permissions.length} صلاحية</td>
                      <td className="py-3 text-xs">{emp.pinHash ? 'مشفر (Salt+Scrypt)' : 'غير معين'}</td>
                      <td className="py-3 text-left">
                        <button
                          type="button"
                          onClick={() => handleToggleEmployeeActive(emp)}
                          className={`text-xs font-medium ${
                            emp.isActive ? 'text-red-500' : 'text-emerald-500'
                          }`}
                        >
                          {emp.isActive ? 'تعطيل فوري' : 'إعادة تفعيل'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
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
    </div>
  );
};
