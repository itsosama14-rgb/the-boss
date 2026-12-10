import React, { useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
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
            body: JSON.stringify({ question: clean, context: contextPayload }),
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
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="فتح المساعد الذكي Manager AI"
        className="fixed bottom-16 md:bottom-6 left-4 md:left-6 z-40 px-4 py-3 rounded-2xl glass-sidebar border border-[#5B8DEF]/40 shadow-xl flex items-center gap-2 text-sm font-bold hover:scale-[1.03] transition"
      >
        <Sparkles className="w-4 h-4 text-[#5B8DEF]" />
        <span>Manager AI</span>
      </button>

      {open && (
        <div className="fixed bottom-32 md:bottom-24 left-4 md:left-6 z-50 w-[340px] max-w-[92vw] glass-panel rounded-2xl shadow-2xl border border-[#5B8DEF]/30 flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#101B35] text-white flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Bot className="w-4 h-4 text-[#5B8DEF]" />
              المساعد الذكي Manager AI
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق" className="p-1 hover:bg-white/10 rounded-lg">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 h-72 overflow-y-auto space-y-2.5 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#5B8DEF] text-white mr-6'
                    : 'bg-slate-200/70 dark:bg-[#172544] ml-4'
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
                        className="px-2.5 py-1 rounded-lg bg-[#5B8DEF] text-white text-[11px] font-semibold"
                      >
                        {act.labelAr}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && <p className="text-slate-400">جارٍ التحليل من سجلاتك الفعلية...</p>}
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
              className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#101B35]/60 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={loading}
              aria-label="إرسال"
              className="p-2 rounded-xl bg-[#5B8DEF] text-white"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
