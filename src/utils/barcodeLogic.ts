import type { BarcodeRecord, Product, ProductVariant } from '../types/manager';

export function computeEan13CheckDigit(twelveDigits: string): string {
  if (!/^\d{12}$/.test(twelveDigits)) {
    throw new Error('يجب أن يتكون رمز EAN-13 الأساسي من 12 رقماً قبل خانة التحقق.');
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return computeEan13CheckDigit(code.slice(0, 12)) === code[12];
}

export function isValidUpcA(code: string): boolean {
  if (!/^\d{12}$/.test(code)) return false;
  let oddSum = 0;
  let evenSum = 0;
  for (let i = 0; i < 11; i++) {
    const d = Number(code[i]);
    if (i % 2 === 0) oddSum += d;
    else evenSum += d;
  }
  const total = oddSum * 3 + evenSum;
  const check = (10 - (total % 10)) % 10;
  return check === Number(code[11]);
}

export function generateInternalEan13(seedNumber?: number): string {
  const num = seedNumber ?? Math.floor(100000000 + Math.random() * 899999999);
  const body = `200${String(num).padStart(9, '0').slice(0, 9)}`;
  return `${body}${computeEan13CheckDigit(body)}`;
}

export function detectBarcodeFormat(code: string): 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL' {
  const clean = code.trim();
  if (isValidEan13(clean)) return clean.startsWith('200') ? 'INTERNAL' : 'EAN13';
  if (isValidUpcA(clean)) return 'UPC';
  return 'CODE128';
}

export interface BarcodeMatchResult {
  found: boolean;
  product?: Product;
  variant?: ProductVariant;
}

export function findProductOrVariantByBarcode(params: {
  barcode: string;
  products: Product[];
  variants: ProductVariant[];
  barcodes?: BarcodeRecord[];
}): BarcodeMatchResult {
  const clean = params.barcode.trim();
  if (!clean) return { found: false };

  const variantMatch = params.variants.find((v) => v.barcode === clean && v.isActive);
  if (variantMatch) {
    const parent = params.products.find((p) => p.id === variantMatch.productId);
    if (parent && parent.isActive) {
      return { found: true, product: parent, variant: variantMatch };
    }
  }

  const productMatch = params.products.find((p) => p.barcode === clean && p.isActive);
  if (productMatch) {
    return { found: true, product: productMatch };
  }

  if (params.barcodes) {
    const rec = params.barcodes.find((b) => b.code === clean);
    if (rec) {
      const product = params.products.find((p) => p.id === rec.productId && p.isActive);
      const variant = rec.variantId
        ? params.variants.find((v) => v.id === rec.variantId && v.isActive)
        : undefined;
      if (product) {
        return { found: true, product, variant };
      }
    }
  }

  return { found: false };
}
