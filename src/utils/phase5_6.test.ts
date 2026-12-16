import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSyncQueueItem,
  detectOfflineSaleConflict,
  enqueueUniqueSyncItem,
} from './offlineSyncLogic';
import { runAuthorizedGlobalSearch, runOfflineAiFallback } from './globalSearchLogic';
import type { Sale, StockLevel } from '../types/manager';

test('Phase 5 Offline Sync: prevents duplicate queue entries and detects multi-device stock conflicts', () => {
  const item = createSyncQueueItem({
    id: 'sq1',
    idempotencyKey: 'idem-offline-1',
    orgId: 'o1',
    deviceId: 'dev1',
    operationType: 'sale',
    payload: {},
  });
  let queue = enqueueUniqueSyncItem([], item);
  queue = enqueueUniqueSyncItem(queue, item); // duplicate attempt
  assert.equal(queue.length, 1);

  const offlineSale: Sale = {
    id: 'sale-off-1',
    orgId: 'o1',
    createdBy: 'e1',
    invoiceNumber: 'OFF-101',
    idempotencyKey: 'idem-offline-1',
    storeId: 's1',
    branchId: 'b1',
    warehouseId: 'w1',
    deviceId: 'dev1',
    employeeId: 'e1',
    employeeName: 'كاشير 1',
    pricingMode: 'retail',
    currency: 'ILS',
    exchangeRate: 1,
    baseCurrency: 'ILS',
    subtotal: 50,
    discountTotal: 0,
    taxTotal: 0,
    totalAmount: 50,
    totalBase: 50,
    cogsBase: 25,
    paidAmount: 50,
    debtAmount: 0,
    payments: [],
    items: [
      {
        productId: 'p1',
        productName: 'قميص',
        sku: 'S1',
        quantity: 3,
        unitPrice: 50,
        unitCost: 25,
        discountAmount: 0,
        taxAmount: 0,
        lineTotal: 150,
      },
    ],
    status: 'completed',
    syncStatus: 'pending_sync',
    soldAt: new Date().toISOString(),
  };

  // Duplicate already on server
  const dup = detectOfflineSaleConflict({
    offlineSale,
    serverIdempotencyKeys: new Set(['idem-offline-1']),
    serverStockLevels: new Map(),
    allowNegativeStock: false,
  });
  assert.equal(dup.status, 'duplicate_already_synced');

  // Another device sold the remaining stock while offline
  const conflict = detectOfflineSaleConflict({
    offlineSale,
    serverIdempotencyKeys: new Set(),
    serverStockLevels: new Map<string, StockLevel>([
      [
        'w1__p1',
        {
          id: 'w1__p1',
          orgId: 'o1',
          createdBy: 'u1',
          storeId: 's1',
          branchId: 'b1',
          warehouseId: 'w1',
          productId: 'p1',
          quantity: 1, // only 1 left, offline sale deducted 3
          reservedQuantity: 0,
        },
      ],
    ]),
    allowNegativeStock: false,
  });
  assert.equal(conflict.status, 'stock_conflict');
});

test('Phase 6 Global Search & Offline AI: enforces RBAC restrictions and normalizes Arabic queries', () => {
  const cashier = {
    roleKey: 'cashier',
    permissions: ['pos.sell' as const, 'sales.view' as const],
    isActive: true,
  };

  // Cashier cannot ask AI for net profit
  const blockedProfit = runOfflineAiFallback({
    question: 'كم أرباح هذا الشهر؟',
    member: cashier,
    baseCurrency: 'ILS',
    todaySales: 500,
    monthlySales: 4000,
    monthlyNetProfit: 1200,
    customerReceivables: 300,
    weeklyExpenses: 200,
    products: [],
    stockLevels: [],
    sales: [],
    customers: [],
    suppliers: [],
  });
  assert.match(blockedProfit.answerAr, /محصورة/);

  // Owner can open suppliers and search normalized Arabic
  const owner = { roleKey: 'owner', permissions: [], isActive: true };
  const navReply = runOfflineAiFallback({
    question: 'افتح صفحة الموردين',
    member: owner,
    baseCurrency: 'ILS',
    todaySales: 500,
    monthlySales: 4000,
    monthlyNetProfit: 1200,
    customerReceivables: 300,
    weeklyExpenses: 200,
    products: [],
    stockLevels: [],
    sales: [],
    customers: [],
    suppliers: [],
  });
  assert.equal(navReply.navigateTo, 'suppliers');

  const searchRes = runAuthorizedGlobalSearch({
    queryText: 'احمد',
    member: owner,
    products: [],
    sales: [],
    customers: [
      {
        id: 'c1',
        orgId: 'o1',
        createdBy: 'u1',
        name: 'أحمد محمد',
        phone: '0599',
        address: '',
        notes: '',
        debtBalance: 50,
        creditLimit: 500,
        loyaltyPoints: 0,
        totalPurchases: 200,
      },
    ],
    suppliers: [],
    employees: [],
    stores: [],
    branches: [],
    baseCurrency: 'ILS',
  });
  assert.equal(searchRes.length, 1);
  assert.equal(searchRes[0].items[0].title, 'أحمد محمد');
});

import {
  getGoogleOAuthRedirectUrl,
  isAuthChallengeInProgress,
  normalizeSixDigitOtp,
  setAuthChallengeInProgress,
  SUPABASE_REST_URL,
  SUPABASE_URL,
  translateSupabaseErrorAr,
} from '../lib/supabase';
import { generateEmploymentCode } from '../services/supabaseService';
import { verifyTransferPaymentRecord } from './accountingLogic';
import { buildAtomicSaleBundle } from './posLogic';
import { isValidSixDigitEmploymentCode, sanitizeExternalReceiptUrl } from './urlValidation';
import type { FinancialAccount, PaymentRecord, Product } from '../types/manager';

test('Supabase Migration & 6-Digit Employment Code helpers', () => {
  assert.equal(SUPABASE_URL, 'https://vlwgmbkadivchriafsca.supabase.co');
  assert.equal(SUPABASE_REST_URL, 'https://vlwgmbkadivchriafsca.supabase.co/rest/v1/');
  assert.match(translateSupabaseErrorAr(new Error('Invalid login credentials')), /كلمة المرور غير صحيحة/);
  assert.match(translateSupabaseErrorAr(new Error('Token has expired')), /انتهت صلاحية رمز التحقق/);
  const code = generateEmploymentCode();
  assert.match(code, /^\d{6}$/);
  assert.equal(isValidSixDigitEmploymentCode(code), true);
  assert.equal(isValidSixDigitEmploymentCode('12345'), false);
  assert.equal(isValidSixDigitEmploymentCode('EMP-1234'), false);
  assert.equal(normalizeSixDigitOtp(' 12-34 5678 '), '123456');
  assert.equal(normalizeSixDigitOtp('abc98'), '98');
  assert.equal(isAuthChallengeInProgress(), false);
  setAuthChallengeInProgress(true);
  assert.equal(isAuthChallengeInProgress(), true);
  setAuthChallengeInProgress(false);
  assert.equal(isAuthChallengeInProgress(), false);
  assert.equal(getGoogleOAuthRedirectUrl(), 'http://localhost:3000/auth/callback');
  assert.match(translateSupabaseErrorAr(new Error('access_denied')), /تم إلغاء عملية تسجيل الدخول عبر Google/);
  assert.match(translateSupabaseErrorAr(new Error('Unsupported provider: provider is not enabled')), /غير مفعّل/);
});

test('Transfer Receipt URL Sanitization & Bank/Wallet Reconciliation', () => {
  assert.equal(sanitizeExternalReceiptUrl('https://bank.example/receipt/8891'), 'https://bank.example/receipt/8891');
  assert.equal(sanitizeExternalReceiptUrl('http://wallet.local/tx/1'), 'http://wallet.local/tx/1');
  assert.equal(sanitizeExternalReceiptUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalReceiptUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeExternalReceiptUrl('not-a-url'), null);

  const bankAccount: FinancialAccount = {
    id: 'acc_bank_main',
    orgId: 'o1',
    createdBy: 'u1',
    name: 'حساب البنك',
    type: 'bank',
    currency: 'ILS',
    balance: 1000,
  };

  const pendingPayment: PaymentRecord = {
    id: 'pay_1',
    orgId: 'o1',
    createdBy: 'u1',
    direction: 'customer_receipt',
    partyId: 'c1',
    partyName: 'عميل 1',
    storeId: 's1',
    branchId: 'b1',
    accountId: 'acc_bank_main',
    methodType: 'bank_transfer',
    methodName: 'تحويل بنكي',
    currency: 'ILS',
    exchangeRate: 1,
    baseCurrency: 'ILS',
    amount: 250,
    amountBase: 250,
    employeeId: 'u1',
    employeeName: 'أحمد',
    notes: 'حوالة اختبار',
    paidAt: new Date().toISOString(),
    receiptUrl: 'https://bank.example/r/250',
    transferReference: 'TX-250',
    providerName: 'بنك فلسطين',
    transferStatus: 'pending_verification',
    accountCredited: false,
  };

  const confirmedRes = verifyTransferPaymentRecord({
    payment: pendingPayment,
    decision: 'confirmed',
    account: bankAccount,
    actorName: 'المدير',
  });
  assert.equal(confirmedRes.updatedPayment.transferStatus, 'confirmed');
  assert.equal(confirmedRes.updatedPayment.accountCredited, true);
  assert.equal(confirmedRes.updatedAccount?.balance, 1250);

  // Idempotent second confirmation must not double-credit account
  const reconfirmed = verifyTransferPaymentRecord({
    payment: confirmedRes.updatedPayment,
    decision: 'confirmed',
    account: confirmedRes.updatedAccount,
    actorName: 'المدير',
  });
  assert.equal(reconfirmed.updatedAccount?.balance, 1250);

  // Rejection reverses credited balance cleanly
  const rejected = verifyTransferPaymentRecord({
    payment: confirmedRes.updatedPayment,
    decision: 'rejected',
    account: confirmedRes.updatedAccount,
    actorName: 'المدير',
  });
  assert.equal(rejected.updatedPayment.transferStatus, 'rejected');
  assert.equal(rejected.updatedPayment.accountCredited, false);
  assert.equal(rejected.updatedAccount?.balance, 1000);
});

test('POS Pending Bank Transfer Split defers bank account credit until confirmed', () => {
  const prod: Product = {
    id: 'p_scan',
    orgId: 'o1',
    createdBy: 'u1',
    storeId: 's1',
    name: 'قهوة مختصة',
    description: 'قهوة محمصة',
    sku: 'COF-1',
    barcode: '6291041500213',
    barcodeType: 'EAN13',
    categoryId: 'cat1',
    brand: 'M',
    hasVariants: false,
    purchaseCost: 20,
    retailPrice: 45,
    wholesalePrice: 38,
    taxRate: 0,
    supplierId: 'sup1',
    minStock: 2,
    unit: 'كيس',
    isActive: true,
  };

  const bankAcc: FinancialAccount = {
    id: 'acc_bank_main',
    orgId: 'o1',
    createdBy: 'u1',
    name: 'بنك المحفظة',
    type: 'bank',
    currency: 'ILS',
    balance: 500,
  };

  const bundle = buildAtomicSaleBundle({
    saleId: 'sale_tr_1',
    invoiceNumber: 'INV-881',
    idempotencyKey: 'idem-tr-1',
    existingIdempotencyKeys: new Set(),
    orgId: 'o1',
    storeId: 's1',
    branchId: 'b1',
    warehouseId: 'w1',
    deviceId: 'd1',
    employeeId: 'u1',
    employeeName: 'كاشير',
    maxDiscountPercent: 20,
    allowNegativeStock: true,
    pricingMode: 'retail',
    currency: 'ILS',
    exchangeRateToBase: 1,
    baseCurrency: 'ILS',
    cart: [{ product: prod, quantity: 2 }],
    invoiceDiscountPercent: 0,
    payments: [
      {
        methodId: 'pm_bank',
        methodType: 'bank_transfer',
        methodName: 'تحويل بنكي / محفظة',
        amount: 90,
        receiptUrl: 'https://pay.example/rec/90',
        transferReference: 'REF-90',
        providerName: 'Jawwal Pay',
        pendingVerification: true,
      },
    ],
    bankAccount: bankAcc,
    stockLevelsMap: new Map(),
  });

  assert.equal(bundle.paymentRecords.length, 1);
  assert.equal(bundle.paymentRecords[0].transferStatus, 'pending_verification');
  assert.equal(bundle.paymentRecords[0].accountCredited, false);
  assert.equal(bundle.paymentRecords[0].receiptUrl, 'https://pay.example/rec/90');
  assert.equal(bundle.updatedAccounts.length, 0);
});

