import React, { useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { authFetch } from '../lib/supabase';
import { buildDialogVariants, MOTION_EASE } from '../utils/motionPresets';
import type {
  Customer,
  ExpenseRecord,
  NavSectionId,
  Organization,
  OrganizationMember,
  Product,
  Purchase,
  ReturnRecord,
  Sale,
  StockLevel,
  Supplier,
} from '../types/manager';
import { computeExecutiveDashboard } from '../utils/dashboardMetrics';
import { type AiAssistantReply, runOfflineAiFallback } from '../utils/globalSearchLogic';
import { canAccessSection } from '../utils/rbac';

interface ManagerAiWidgetProps {
  org: Organization;
  member: OrganizationMember;
  isOnline: boolean;
  products: Product[];
  stockLevels: StockLevel[];
  sales: Sale[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  purchases: Purchase[];
  customers: Customer[];
  suppliers: Supplier[];
  onNavigate: (sec: NavSectionId) => void;
}

export const ManagerAiWidget: React.FC<ManagerAiWidgetProps> = ({
  org,
  member,
  isOnline,
  products,
  stockLevels,
  sales,
  returns,
  expenses,
  customers,
  suppliers,
  onNavigate,
}) => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const reduced = Boolean(useReducedMotion());
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai'; text: string; nav?: NavSectionId; actions?: Array<{ labelAr: string; section: NavSectionId }> }>>([
    {
      role: 'ai',
      text: 'مرحباً! أنا المساعد الذكي لـ MANAGER. اسألني عن مبيعات اليوم، صافي الأرباح، المخزون الناقص، أو اطلب فتح أي قسم.',
    },
  ]);

  const askAssistant = async (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setQuestion('');
    setLoading(true);

    try {
      const dash = computeExecutiveDashboard({
        stores: [],
        branches: [],
        products,
        variants: [],
        stockLevels,
        sales,
        returns,
        expenses,
        customers,
        suppliers,
        cashSessions: [],
        notifications: [],
        syncQueue: [],
        filter: { preset: 'month' },
      });

      const weekDash = computeExecutiveDashboard({
        stores: [],
        branches: [],
        products,
        variants: [],
        stockLevels,
        sales,
        returns,
        expenses,
        customers,
        suppliers,
        cashSessions: [],
        notifications: [],
        syncQueue: [],
        filter: { preset: 'week' },
      });

      const localFallback = () =>
        runOfflineAiFallback({
          question: clean,
          member,
          baseCurrency: org.baseCurrency,
          todaySales: dash.todaySales,
          monthlySales: dash.monthlySales,
          monthlyNetProfit: dash.netProfit,
          customerReceivables: dash.customerReceivables,
          weeklyExpenses: weekDash.totalExpenses,
          products,
          stockLevels,
          sales,
          customers,
          suppliers,
        });

      let reply: AiAssistantReply;
      if (isOnline) {
        try {
          const allowedSections = (
            [
              'dashboard',
              'stores',
              'products',
              'inventory',
              'sales',
              'pos',
              'purchases',
              'customers',
              'suppliers',
              'accounting',
              'expenses',
              'employees',
              'devices',
              'reports',
              'notifications',
              'settings',
            ] as NavSectionId[]
          ).filter((s) => canAccessSection(member, s));

          const contextPayload: Record<string, unknown> = {
            orgName: org.name,
            baseCurrency: org.baseCurrency,
            allowedSections,
          };
          if (canAccessSection(member, 'dashboard') || canAccessSection(member, 'sales')) {
            contextPayload.todaySales = dash.todaySales;
            contextPayload.monthlySales = dash.monthlySales;
          }
          if (canAccessSection(member, 'accounting')) {
            contextPayload.monthlyNetProfit = dash.netProfit;
            contextPayload.grossProfit = dash.grossProfit;
          }
          if (canAccessSection(member, 'customers')) {
            contextPayload.customerReceivables = dash.customerReceivables;
          }
          if (canAccessSection(member, 'inventory')) {
            contextPayload.lowStockProducts = dash.lowStockAlerts;
          }

          const res = await authFetch('/api/ai/query', {
            method: 'POST',
            body: JSON.stringify({ question: clean, authorizedContext: contextPayload }),
          });
          if (res.ok) {
            reply = (await res.json()) as AiAssistantReply;
          } else {
            reply = localFallback();
          }
        } catch {
          reply = localFallback();
        }
      } else {
        reply = localFallback();
      }

      if (reply.navigateTo && canAccessSection(member, reply.navigateTo)) {
        onNavigate(reply.navigateTo);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: reply.answerAr,
          nav: reply.navigateTo,
          actions: reply.suggestedActions,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="no-print">
      {/* Permanent Glass Floating Button */}
      <motion.button
        type="button"
        whileHover={reduced ? undefined : { scale: 1.03 }}
        whileTap={reduced ? undefined : { scale: 0.96 }}
        onClick={() => setOpen((v) => !v)}
        aria-label="فتح المساعد الذكي Manager AI"
        className="fixed bottom-16 md:bottom-6 left-4 md:left-6 z-40 pl-4 pr-2 py-2 rounded-2xl glass-sidebar border border-emerald-500/40 shadow-[0_10px_28px_-6px_rgba(16,185,129,0.45)] flex items-center gap-2.5 text-sm font-bold transition-shadow"
      >
        <span className="w-8 h-8 rounded-[10px] ios-glass-icon-active bg-gradient-to-br from-emerald-400 via-[#1CA88A] to-[#0F6B5B] flex items-center justify-center text-white shrink-0">
          <Sparkles className="w-4 h-4 relative z-10" />
        </span>
        <span>Manager AI</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            variants={buildDialogVariants(reduced)}
            initial="initial"
            animate="animate"
            exit="exit"
            style={{ transformOrigin: 'bottom left' }}
            className="fixed bottom-32 md:bottom-24 left-4 md:left-6 z-50 w-[340px] max-w-[92vw] glass-panel rounded-2xl shadow-2xl border border-emerald-500/35 flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 bg-gradient-to-l from-[#0B1D17] to-[#0F3D36] text-white flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2 text-sm font-bold">
                <span className="w-7 h-7 rounded-[9px] ios-glass-icon !bg-emerald-400/20 !border-emerald-300/40 flex items-center justify-center text-emerald-300">
                  <Bot className="w-4 h-4 relative z-10" />
                </span>
                المساعد الذكي Manager AI
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" className="p-1 hover:bg-white/10 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 h-72 overflow-y-auto space-y-2.5 text-xs">
              {messages.map((m, idx) => (
                <motion.div
                  key={idx}
                  initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduced ? 0.01 : 0.2, ease: MOTION_EASE }}
                  className={`p-2.5 rounded-xl leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white mr-6 shadow-sm'
                      : 'bg-[#CFF5EA]/50 dark:bg-[#0F3D36]/80 ml-4'
                  }`}
                >
                  <p>{m.text}</p>
                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {m.actions.map((act, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (canAccessSection(member, act.section)) {
                              onNavigate(act.section);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0F6B5B] hover:bg-[#1CA88A] text-white text-[11px] font-semibold transition"
                        >
                          {act.labelAr}
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              ))}
              {loading && <p className="text-slate-500 dark:text-[#B8D6CD]">جارٍ التحليل من سجلاتك الفعلية...</p>}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askAssistant(question);
              }}
              className="p-2.5 border-t border-slate-200 dark:border-white/10 flex gap-1.5"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="مثال: كم مبيعات اليوم؟ / افتح نقطة البيع..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white/85 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs focus:outline-none focus:border-[#1CA88A]"
              />
              <motion.button
                type="submit"
                whileTap={reduced ? undefined : { scale: 0.92 }}
                disabled={loading}
                aria-label="إرسال"
                className="p-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white shadow-sm hover:opacity-95 transition"
              >
                <Send className="w-4 h-4" />
              </motion.button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
