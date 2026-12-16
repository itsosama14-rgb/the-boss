-- مقترح Migration آمن وإضافي (Additive & Idempotent) — لم يتم تنفيذه تلقائياً
-- الغرض: إضافة عمود business_type مباشرة إلى جدول public.organizations إذا رغبت
-- بالاستعلام أو الفلترة المباشرة عليه في SQL/التقارير (مع بقاء التطبيق متوافقاً بدونه عبر settings).
--
-- الأثر المتوقع:
-- 1. آمن تماماً على البيانات الحالية والمستخدمين وسياسات RLS (لا يحذف ولا يعيد إنشاء أي جدول).
-- 2. يضيف العمود فقط إذا لم يكن موجوداً مع قيمة افتراضية 'general' للسجلات السابقة.
-- 3. ينقل قيمة businessType المخزنة مسبقاً داخل settings JSONB إلى العمود الجديد دون فقدان أي بيانات.

begin;

alter table public.organizations
  add column if not exists business_type text not null default 'general';

update public.organizations
set business_type = settings->>'businessType'
where settings ? 'businessType'
  and nullif(trim(settings->>'businessType'), '') is not null
  and business_type = 'general';

commit;
