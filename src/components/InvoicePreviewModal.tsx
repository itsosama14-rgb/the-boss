import React, { useState } from 'react';
import { Copy, ExternalLink, Printer, Share2, X } from 'lucide-react';
import type { AppLang, Customer, Organization, Sale } from '../types/manager';
import { DEFAULT_INVOICE_CONFIG } from '../services/firestoreService';
import { formatMoney } from '../utils/i18n';
import { UTILITY_ICON_COLORS } from '../utils/iconColors';
import { sanitizeExternalReceiptUrl } from '../utils/urlValidation';
import { BarcodeSvg } from './BarcodeToolsModal';
import { MotionButton, MotionModal } from './MotionPrimitives';

interface InvoicePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Sale;
  org: Organization;
  customer?: Customer;
  lang: AppLang;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  isOpen,
  onClose,
  sale,
  org,
  customer,
  lang,
}) => {
  const [copied, setCopied] = useState(false);

  const cfg = org.invoiceConfig ?? DEFAULT_INVOICE_CONFIG;

  const buildShareText = () => {
    const lines = [
      `${cfg.headerTitle || org.name}`,
      `فاتورة رقم: ${sale.invoiceNumber}`,
      `التاريخ: ${sale.soldAt.slice(0, 16).replace('T', ' ')}`,
      sale.customerName ? `العميل: ${sale.customerName}` : '',
      '--- الأصناف ---',
      ...sale.items.map(
        (i) => `${i.productName} × ${i.quantity} = ${formatMoney(i.lineTotal, sale.currency, lang)}`,
      ),
      `الإجمالي: ${formatMoney(sale.totalAmount, sale.currency, lang)}`,
      `المدفوع: ${formatMoney(sale.paidAmount, sale.currency, lang)}`,
      sale.debtAmount > 0 ? `المتبقي (ذمة): ${formatMoney(sale.debtAmount, sale.currency, lang)}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleShare = async () => {
    const text = buildShareText();
    if (navigator.share) {
      try {
        await navigator.share({ title: `فاتورة ${sale.invoiceNumber}`, text });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyText();
  };

  return (
    <MotionModal
      isOpen={isOpen}
      onClose={onClose}
      backdropClassName="bg-black/65 backdrop-blur-[2px]"
      ariaLabel={`معاينة وطباعة الفاتورة (${sale.invoiceNumber})`}
    >
      <div className="glass-panel rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between no-print">
          <div className="flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${UTILITY_ICON_COLORS.print.glassTint} ${UTILITY_ICON_COLORS.print.iconText} flex items-center justify-center`}>
              <Printer className="w-4 h-4 relative z-10" />
            </span>
            <h3 className="text-base font-bold">معاينة وطباعة الفاتورة ({sale.invoiceNumber})</h3>
          </div>
          <div className="flex items-center gap-2">
            <MotionButton
              type="button"
              onClick={handleCopyText}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'تم النسخ' : 'نسخ النص'}
            </MotionButton>
            <MotionButton
              type="button"
              onClick={handleShare}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 text-xs flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              مشاركة
            </MotionButton>
            <MotionButton
              type="button"
              onClick={() => window.print()}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:opacity-95 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              طباعة / PDF
            </MotionButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Paper */}
        <div
          className={`bg-white text-slate-900 mx-auto rounded-xl border border-slate-200 p-5 space-y-4 ${
            cfg.paperSize === '80mm' ? 'max-w-[340px] text-xs' : 'w-full text-sm'
          }`}
        >
          <div className="text-center border-b border-dashed border-slate-300 pb-3 space-y-1">
            <h4 className="text-lg font-extrabold">{cfg.headerTitle || org.name}</h4>
            {cfg.headerSubtitle && <p className="text-xs text-slate-500">{cfg.headerSubtitle}</p>}
            {cfg.showTaxNumber && cfg.taxNumber && (
              <p className="text-[11px] font-mono-tabular">الرقم الضريبي: {cfg.taxNumber}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div>
              <span className="text-slate-500">رقم الفاتورة: </span>
              <strong className="font-mono-tabular">{sale.invoiceNumber}</strong>
            </div>
            <div className="text-left">
              <span className="text-slate-500">التاريخ: </span>
              <span className="font-mono-tabular">{sale.soldAt.slice(0, 16).replace('T', ' ')}</span>
            </div>
            {cfg.showCashierName && (
              <div>
                <span className="text-slate-500">الكاشير: </span>
                <span>{sale.employeeName}</span>
              </div>
            )}
            {sale.customerName && (
              <div className="text-left">
                <span className="text-slate-500">العميل: </span>
                <span>{sale.customerName}</span>
              </div>
            )}
          </div>

          <table className="w-full text-[11px] border-t border-b border-slate-300">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-1.5 text-right">الصنف</th>
                <th className="py-1.5 text-center">الكمية</th>
                <th className="py-1.5 text-left">السعر</th>
                <th className="py-1.5 text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="py-1.5 font-medium">{item.productName}</td>
                  <td className="py-1.5 text-center tabular-nums">{item.quantity}</td>
                  <td className="py-1.5 text-left tabular-nums">{item.unitPrice.toFixed(2)}</td>
                  <td className="py-1.5 text-left tabular-nums font-semibold">{item.lineTotal.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">المجموع الفرعي:</span>
              <span className="tabular-nums">{formatMoney(sale.subtotal, sale.currency, lang)}</span>
            </div>
            {sale.discountTotal > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>الخصم:</span>
                <span className="tabular-nums">-{formatMoney(sale.discountTotal, sale.currency, lang)}</span>
              </div>
            )}
            {sale.taxTotal > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">الضريبة:</span>
                <span className="tabular-nums">{formatMoney(sale.taxTotal, sale.currency, lang)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-extrabold border-t border-slate-300 pt-1.5">
              <span>الإجمالي النهائي:</span>
              <span className="tabular-nums">{formatMoney(sale.totalAmount, sale.currency, lang)}</span>
            </div>
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>المدفوع:</span>
              <span className="tabular-nums">{formatMoney(sale.paidAmount, sale.currency, lang)}</span>
            </div>
            {sale.debtAmount > 0 && (
              <div className="flex justify-between text-[11px] text-red-600 font-bold">
                <span>المتبقي على الفاتورة (ذمة):</span>
                <span className="tabular-nums">{formatMoney(sale.debtAmount, sale.currency, lang)}</span>
              </div>
            )}
            {cfg.showCustomerDebt && customer && customer.debtBalance > 0 && (
              <div className="flex justify-between text-[11px] text-amber-700 font-semibold">
                <span>إجمالي رصيد العميل الحالي:</span>
                <span className="tabular-nums">{formatMoney(customer.debtBalance, org.baseCurrency, lang)}</span>
              </div>
            )}
          </div>

          {sale.payments.length > 0 && (
            <div className="border-t border-dashed border-slate-300 pt-2 text-[11px] space-y-1">
              <p className="font-semibold text-slate-600">تفاصيل الدفع:</p>
              {sale.payments.map((p, idx) => {
                const safeUrl = sanitizeExternalReceiptUrl(p.receiptUrl);
                return (
                  <div key={idx} className="space-y-0.5">
                    <div className="flex justify-between">
                      <span>
                        {p.methodName}
                        {p.providerName ? ` (${p.providerName})` : ''}
                        {p.pendingVerification ? ' — بانتظار التأكيد' : ''}
                      </span>
                      <span className="tabular-nums">{formatMoney(p.amount, sale.currency, lang)}</span>
                    </div>
                    {(p.transferReference || safeUrl) && (
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>{p.transferReference ? `مرجع: ${p.transferReference}` : ''}</span>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#0F6B5B] font-semibold underline no-print"
                          >
                            <ExternalLink className="w-3 h-3" />
                            عرض الوصل
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {cfg.showBarcode && (
            <div className="flex justify-center pt-1">
              <BarcodeSvg code={sale.invoiceNumber} format="CODE128" height={32} width={1.3} />
            </div>
          )}

          {cfg.footerNote && (
            <p className="text-center text-[11px] text-slate-500 border-t border-dashed border-slate-300 pt-2">
              {cfg.footerNote}
            </p>
          )}
        </div>
      </div>
    </MotionModal>
  );
};
