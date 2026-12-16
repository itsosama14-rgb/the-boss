import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createClient, type User } from '@supabase/supabase-js';
import { hashEmployeePin, verifyEmployeePin } from './src/utils/pinAuth.ts';
import supabaseConfig from './supabase-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const DEFAULT_SUPABASE_URL =
  typeof supabaseConfig?.url === 'string' && /^https?:\/\//i.test(supabaseConfig.url)
    ? supabaseConfig.url
    : 'https://vlwgmbkadivchriafsca.supabase.co';

function resolveValidHttpUrl(raw: string | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function resolveValidKey(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (
      trimmed &&
      trimmed !== 'MY_SUPABASE_ANON_KEY' &&
      trimmed !== 'MY_SUPABASE_SERVICE_ROLE_KEY' &&
      trimmed.length > 20
    ) {
      return trimmed;
    }
  }
  return '';
}

const SUPABASE_URL = resolveValidHttpUrl(
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  DEFAULT_SUPABASE_URL,
);
const SUPABASE_ANON_KEY = resolveValidKey(
  process.env.SUPABASE_ANON_KEY,
  process.env.VITE_SUPABASE_ANON_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseConfig?.publishableKey,
);

const supabaseServerClient = (() => {
  if (!SUPABASE_ANON_KEY) return null;
  try {
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    console.warn('Supabase server client skipped:', err instanceof Error ? err.message : err);
    return null;
  }
})();

interface AuthRequest extends Request {
  user?: User | { id: string; employeeSession: true };
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  const employeeSessionToken = req.headers['x-employee-session'];

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'غير مصرح: رمز الجلسة فارغ.' });
      return;
    }
    if (!supabaseServerClient) {
      res.status(503).json({ error: 'إعدادات Supabase غير مكتملة على الخادم.' });
      return;
    }
    try {
      const { data, error } = await supabaseServerClient.auth.getUser(token);
      if (error || !data.user) {
        res.status(401).json({ error: 'انتهت صلاحية الجلسة أو الرمز غير صالح.' });
        return;
      }
      req.user = data.user;
      next();
      return;
    } catch (error) {
      console.error('Supabase token verification error:', error);
      res.status(401).json({ error: 'انتهت صلاحية الجلسة أو الرمز غير صالح.' });
      return;
    }
  }

  if (typeof employeeSessionToken === 'string' && employeeSessionToken.trim() && supabaseServerClient) {
    try {
      const { data, error } = await supabaseServerClient.rpc('get_employee_workspace_bundle', {
        p_session_token: employeeSessionToken.trim(),
      });
      if (!error && data) {
        req.user = { id: 'employee_session', employeeSession: true };
        next();
        return;
      }
    } catch {
      // Fall through to 401
    }
  }

  res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' });
};

// In-memory sliding-window rate limiter per IP + employee key for PIN verification
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests = 15, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'manager-platform', backend: 'supabase' });
  });

  // Server-side salted PIN hashing
  app.post('/api/pin/hash', requireAuth, (req: AuthRequest, res: Response) => {
    const { pin } = req.body as { pin?: string };
    if (!pin || typeof pin !== 'string') {
      res.status(400).json({ error: 'يرجى إدخال رمز PIN صحيح.' });
      return;
    }
    try {
      const result = hashEmployeePin(pin);
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'رمز PIN غير صالح.',
      });
    }
  });

  // Server-side salted PIN verification with rate limiting & lockout calculation
  app.post('/api/pin/verify', requireAuth, (req: AuthRequest, res: Response) => {
    const ip = req.ip || 'unknown';
    const { employeeId, pin, pinHash, pinSalt, failedAttempts, lockedUntil, isActive } =
      req.body as {
        employeeId?: string;
        pin?: string;
        pinHash?: string;
        pinSalt?: string;
        failedAttempts?: number;
        lockedUntil?: string | null;
        isActive?: boolean;
      };

    if (!checkRateLimit(`${ip}:${employeeId ?? 'pin'}`, 15, 60_000)) {
      res.status(429).json({
        ok: false,
        errorAr: 'تم تجاوز عدد محاولات التحقق المسموحة مؤقتاً. يرجى الانتظار دقيقة.',
      });
      return;
    }

    if (!pin || !pinHash || !pinSalt) {
      res.status(400).json({ ok: false, errorAr: 'بيانات التحقق من رمز PIN غير مكتملة.' });
      return;
    }

    const verification = verifyEmployeePin({
      pin,
      pinHash,
      pinSalt,
      failedAttempts: Number(failedAttempts) || 0,
      lockedUntil: lockedUntil ?? null,
      isActive: Boolean(isActive),
    });

    res.status(verification.statusCode).json(verification);
  });

  // Dispatch 6-digit employee approval code email to the Store Owner's personal email (when email service + service role are configured)
  app.post('/api/employee-auth/notify-owner', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    const { requestId, orgId } = req.body as { requestId?: string; orgId?: string };
    if (!requestId || !orgId || !/^[a-zA-Z0-9_-]{4,120}$/.test(requestId) || !/^[a-zA-Z0-9_-]{4,120}$/.test(orgId)) {
      res.status(400).json({ ok: false, error: 'معرف الطلب أو المنشأة غير صالح.' });
      return;
    }
    if (!checkRateLimit(`emp-notify:${ip}:${orgId}`, 10, 60_000)) {
      res.status(429).json({ ok: false, error: 'تم إرسال إشعارات كثيرة مؤقتاً. يرجى الانتظار دقيقة.' });
      return;
    }

    const serviceKey = resolveValidKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
    const resendKey = resolveValidKey(process.env.RESEND_API_KEY);
    const mailFrom = process.env.MAIL_FROM || 'MANAGER <noreply@manager.app>';

    if (!serviceKey || !resendKey) {
      res.json({
        ok: true,
        channel: 'in_app_realtime',
        emailSent: false,
      });
      return;
    }

    try {
      const adminClient = createClient(SUPABASE_URL, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const [{ data: reqRow }, { data: orgRow }] = await Promise.all([
        adminClient
          .from('employee_access_requests')
          .select('id, employee_name, employee_email, employment_code, access_code_6, status')
          .eq('id', requestId)
          .eq('org_id', orgId)
          .maybeSingle(),
        adminClient
          .from('organizations')
          .select('id, name, created_by, settings')
          .eq('id', orgId)
          .maybeSingle(),
      ]);

      if (!reqRow || reqRow.status !== 'pending' || !orgRow) {
        res.status(404).json({ ok: false, error: 'طلب المصادقة غير موجود أو منتهي الصلاحية.' });
        return;
      }

      const orgSettings = (orgRow.settings && typeof orgRow.settings === 'object' ? orgRow.settings : {}) as Record<string, unknown>;
      let targetEmail = String(orgSettings.ownerEmail || '').trim();
      if (!targetEmail && orgRow.created_by) {
        const { data: userLookup } = await adminClient.auth.admin.getUserById(String(orgRow.created_by));
        targetEmail = String(userLookup?.user?.email || '').trim();
      }

      if (!targetEmail) {
        res.json({ ok: true, channel: 'in_app_realtime', emailSent: false });
        return;
      }

      const mailResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: mailFrom,
          to: [targetEmail],
          subject: `رمز موافقة دخول موظف إلى ${orgRow.name} (${reqRow.access_code_6})`,
          html: `<div dir="rtl" style="font-family:sans-serif;padding:20px;line-height:1.7">
            <h2>طلب دخول موظف إلى متجر ${orgRow.name}</h2>
            <p>الموظف: <strong>${reqRow.employee_name}</strong> (${reqRow.employee_email})</p>
            <p>كود التوظيف: <strong>${reqRow.employment_code}</strong></p>
            <p>رمز الموافقة المكون من 6 أرقام لتسليم الموظف:</p>
            <div style="font-size:28px;font-weight:bold;letter-spacing:6px;padding:12px 18px;background:#0F3D36;color:#7FE0C7;display:inline-block;border-radius:12px">${reqRow.access_code_6}</div>
            <p style="font-size:12px;color:#666;margin-top:16px">صالح لمدة 15 دقيقة. بعد إتمام أول دخول سيُحفظ كود التوظيف الأول للدخول المباشر لاحقاً.</p>
          </div>`,
        }),
      });

      res.json({
        ok: true,
        channel: mailResp.ok ? 'email_and_realtime' : 'in_app_realtime',
        emailSent: mailResp.ok,
      });
    } catch {
      res.json({ ok: true, channel: 'in_app_realtime', emailSent: false });
    }
  });

  // Manager AI Assistant endpoint powered by @google/genai (gemini-4-hydrogen)
  app.post('/api/ai/query', requireAuth, async (req: AuthRequest, res: Response) => {
    const { question, authorizedContext, history } = req.body as {
      question?: string;
      authorizedContext?: Record<string, unknown>;
      history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    };

    if (!question || !question.trim()) {
      res.status(400).json({ error: 'يرجى كتابة سؤالك أولاً.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'خدمة الذكاء الاصطناعي السحابية غير مهيأة حالياً؛ تم تحويلك للبحث المحلي الذكي.',
        fallbackRecommended: true,
      });
      return;
    }

    try {
      const systemInstruction = `أنت "Manager AI"، المساعد الذكي الرسمي لمنصة MANAGER لإدارة الأعمال.
القواعد الصارمة:
1. أجب دائماً باللغة العربية الواضحة والمهنية.
2. اعتمد حصرياً على البيانات المصرح بها للمستخدم المرفقة في السياق التالي. لا تختلق أي أرقام مالية أو فواتير غير موجودة في السياق.
3. إذا طلب المستخدم معلومة غير موجودة في صلاحياته أو غير متوفرة في السياق، اعتذر بوضوح واشرح السبب.
4. إذا طلب المستخدم فتح صفحة معينة (مثل الموردين، نقطة البيع، المخزون، المبيعات، التقارير، العملاء، المحاسبة، المصروفات، الإعدادات)، حدد معرف القسم في الحقل navigateTo.
5. لا تدّعِ تنفيذ حذف أو تعديل مالي تلقائياً؛ اقترح الإجراء فقط واطلب تأكيد المستخدم.

معرفات الأقسام المتاحة للتنقل:
dashboard, stores, products, inventory, sales, pos, purchases, customers, suppliers, accounting, expenses, employees, devices, reports, notifications, settings

السياق المصرح به من قاعدة البيانات الحقيقية:
${JSON.stringify(authorizedContext ?? {})}`;

      const conversationHistory = (history ?? [])
        .slice(-6)
        .map((h) => `${h.role === 'user' ? 'المستخدم' : 'المساعد'}: ${h.text}`)
        .join('\n');

      const fullPrompt = conversationHistory
        ? `${conversationHistory}\nالمستخدم: ${question.trim()}`
        : question.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: fullPrompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answerAr: {
                type: Type.STRING,
                description: 'الإجابة الدقيقة باللغة العربية بناءً على البيانات الحقيقية فقط.',
              },
              navigateTo: {
                type: Type.STRING,
                description: 'معرف القسم لفتحه إن طلب المستخدم الانتقال إليه، أو نص فارغ.',
              },
              suggestedSection: {
                type: Type.STRING,
                description: 'معرف قسم مقترح ذو صلة، أو نص فارغ.',
              },
              suggestedLabelAr: {
                type: Type.STRING,
                description: 'تسمية زر الإجراء المقترح بالعربية.',
              },
            },
            required: ['answerAr'],
          },
        },
      });

      const raw = (response.text ?? '{}').trim();
      const parsed = JSON.parse(raw) as {
        answerAr?: string;
        navigateTo?: string;
        suggestedSection?: string;
        suggestedLabelAr?: string;
      };

      res.json({
        answerAr: parsed.answerAr || 'تمت معالجة الطلب.',
        navigateTo: parsed.navigateTo || undefined,
        suggestedActions:
          parsed.suggestedSection && parsed.suggestedLabelAr
            ? [{ section: parsed.suggestedSection, labelAr: parsed.suggestedLabelAr }]
            : undefined,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'خطأ غير متوقع في المساعد الذكي';
      res.status(502).json({
        error: `تعذر الاتصال بخدمة Manager AI: ${msg}`,
        fallbackRecommended: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MANAGER server running on http://localhost:${PORT}`);
  });
}

startServer();
