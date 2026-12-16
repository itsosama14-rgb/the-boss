import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, CheckCircle2, Printer, ScanBarcode, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { playBarcodeSuccessFeedback } from '../utils/appPermissions';
import { formatMoney } from '../utils/i18n';
import { UTILITY_ICON_COLORS } from '../utils/iconColors';
import { MotionButton, MotionModal } from './MotionPrimitives';

interface BarcodeSvgProps {
  code: string;
  format?: 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL';
  height?: number;
  width?: number;
  showValue?: boolean;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  code,
  format = 'CODE128',
  height = 44,
  width = 1.6,
  showValue = true,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || !code.trim()) return;
    const jsFormat =
      format === 'EAN13' || format === 'INTERNAL'
        ? /^\d{13}$/.test(code)
          ? 'EAN13'
          : 'CODE128'
        : format === 'UPC'
          ? /^\d{12}$/.test(code)
            ? 'UPC'
            : 'CODE128'
          : 'CODE128';
    try {
      JsBarcode(el, code, {
        format: jsFormat,
        height,
        width,
        displayValue: showValue,
        fontSize: 12,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      try {
        JsBarcode(el, code, {
          format: 'CODE128',
          height,
          width,
          displayValue: showValue,
          fontSize: 12,
          margin: 4,
          background: '#ffffff',
          lineColor: '#000000',
        });
      } catch {
        // Ignore unrenderable input
      }
    }
  }, [code, format, height, width, showValue]);

  if (!code.trim()) return null;
  return <svg ref={svgRef} className="max-w-full bg-white rounded p-1" />;
};

interface BarcodeLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  productName: string;
  sku: string;
  barcode: string;
  format: 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL';
  price: number;
  currency: string;
  orgName: string;
}

export const BarcodeLabelModal: React.FC<BarcodeLabelModalProps> = ({
  isOpen,
  onClose,
  productName,
  sku,
  barcode,
  format,
  price,
  currency,
  orgName,
}) => {
  const [copies, setCopies] = useState(6);

  return (
    <MotionModal isOpen={isOpen} onClose={onClose} ariaLabel="طباعة ملصقات الباركود">
      <div className="glass-panel rounded-2xl max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between no-print">
          <h3 className="text-lg font-bold flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${UTILITY_ICON_COLORS.print.glassTint} ${UTILITY_ICON_COLORS.print.iconText} flex items-center justify-center`}>
              <Printer className="w-5 h-5 relative z-10" />
            </span>
            طباعة ملصقات الباركود
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <label htmlFor="label-copies" className="text-xs font-medium">
              عدد الملصقات:
            </label>
            <input
              id="label-copies"
              type="number"
              min={1}
              max={60}
              value={copies}
              onChange={(e) => setCopies(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
              className="w-20 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-2.5 py-1.5 text-sm tabular-nums"
            />
          </div>
          <MotionButton
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold flex items-center gap-2 shadow-sm hover:opacity-95 transition"
          >
            <Printer className="w-4 h-4" />
            طباعة الملصقات الآن
          </MotionButton>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-white text-black p-4 rounded-xl border border-slate-200">
          {Array.from({ length: copies }).map((_, idx) => (
            <div
              key={idx}
              className="border border-dashed border-slate-300 rounded-lg p-2.5 flex flex-col items-center text-center gap-1"
            >
              <span className="text-[10px] font-bold text-slate-600">{orgName}</span>
              <span className="text-xs font-bold line-clamp-1">{productName}</span>
              <BarcodeSvg code={barcode || sku} format={format} height={36} width={1.4} />
              <div className="flex items-center justify-between w-full text-[11px] font-bold px-1">
                <span className="font-mono-tabular">{sku}</span>
                <span className="tabular-nums">{formatMoney(price, currency)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </MotionModal>
  );
};

interface CameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handledRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [detectedCode, setDetectedCode] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    let closeTimer: number | null = null;
    let controls: { stop: () => void } | null = null;
    handledRef.current = false;
    setErrorMsg('');
    setDetectedCode('');

    const triggerCapture = (text: string) => {
      if (handledRef.current || cancelled) return;
      handledRef.current = true;
      controls?.stop();
      setDetectedCode(text);
      playBarcodeSuccessFeedback();
      closeTimer = window.setTimeout(() => {
        if (cancelled) return;
        onDetected(text);
        onClose();
      }, 360);
    };

    const startScanner = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('المتصفح أو البيئة الحالية لا تدعم الوصول إلى الكاميرا. يمكنك استخدام قارئ USB/Bluetooth أو الإدخال اليدوي.');
        return;
      }

      try {
        const reader = new BrowserMultiFormatReader();
        if (!videoRef.current) return;
        controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result, err) => {
          if (cancelled || handledRef.current) return;
          if (result) {
            const text = result.getText().trim();
            if (text) {
              triggerCapture(text);
            }
          } else if (err && err.name !== 'NotFoundException') {
            // Keep scanning silently on frame decode miss
          }
        });
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? `تعذر تشغيل الكاميرا: ${err.message}`
              : 'تعذر الوصول إلى الكاميرا. يرجى منح إذن الكاميرا أو استخدام الماسح الخارجي.',
          );
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (closeTimer) window.clearTimeout(closeTimer);
      controls?.stop();
    };
  }, [isOpen, onClose, onDetected]);

  return (
    <MotionModal
      isOpen={isOpen}
      onClose={onClose}
      backdropClassName="bg-black/65 backdrop-blur-[2px]"
      ariaLabel="مسح الباركود بالكاميرا"
    >
      <div className="glass-panel rounded-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-[11px] ios-glass-icon ${UTILITY_ICON_COLORS.barcode.glassTint} ${UTILITY_ICON_COLORS.barcode.iconText} flex items-center justify-center`}>
              <Camera className="w-4 h-4 relative z-10" />
            </span>
            مسح الباركود التلقائي بالكاميرا
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-white/10">
          <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />

          {/* Scanning reticle */}
          {!detectedCode && !errorMsg && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-56 h-28 rounded-xl border-2 border-[#7FE0C7]/75 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]" />
            </div>
          )}

          {/* Automatic Green Checkmark Feedback */}
          <AnimatePresence>
            {detectedCode && (
              <motion.div
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-emerald-950/80 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-white p-4 text-center"
              >
                <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-[0_0_32px_rgba(16,185,129,0.75)]">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <p className="text-sm font-bold text-emerald-300">✓ تم مسح الباركود تلقائياً</p>
                <p className="text-xs font-mono-tabular text-white/90">{detectedCode}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-500">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) {
              onDetected(manualCode.trim());
              setManualCode('');
              onClose();
            }
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <ScanBarcode className="w-4 h-4 absolute top-2.5 right-3 text-slate-400" />
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="أو امسح بماسح USB / أدخل الرمز يدوياً..."
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/85 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-xs font-mono-tabular"
            />
          </div>
          <MotionButton
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold"
          >
            تطبيق
          </MotionButton>
        </form>
      </div>
    </MotionModal>
  );
};
