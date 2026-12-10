import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { hashEmployeePin, verifyEmployeePin } from './src/utils/pinAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'غير مصرح: رمز الجلسة فارغ.' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    res.status(401).json({ error: 'انتهت صلاحية الجلسة أو الرمز غير صالح.' });
  }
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
    res.json({ ok: true, service: 'manager-platform' });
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
