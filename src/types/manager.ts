export type ThemeMode = 'dark' | 'light' | 'system';
export type AppLang = 'ar' | 'en';

export type BusinessType =
  | 'clothing'
  | 'supermarket'
  | 'pharmacy'
  | 'electronics'
  | 'restaurant'
  | 'wholesale'
  | 'warehouse'
  | 'general';

export type PermissionKey =
  | 'dashboard.view'
  | 'stores.manage'
  | 'products.manage'
  | 'inventory.manage'
  | 'sales.view'
  | 'sales.manage'
  | 'pos.sell'
  | 'pos.discount'
  | 'pos.return'
  | 'pos.negative_stock'
  | 'purchases.manage'
  | 'customers.manage'
  | 'suppliers.manage'
  | 'accounting.view'
  | 'accounting.manage'
  | 'expenses.manage'
  | 'employees.view'
  | 'employees.manage'
  | 'devices.manage'
  | 'reports.view'
  | 'audit.view'
  | 'settings.manage'
  | 'currencies.manage';

export type BuiltInRoleKey =
  | 'owner'
  | 'accountant'
  | 'cashier'
  | 'inventory_manager'
  | 'warehouse_staff'
  | 'branch_supervisor'
  | 'salesperson'
  | 'purchasing_manager'
  | 'custom';

export type NavSectionId =
  | 'dashboard'
  | 'stores'
  | 'products'
  | 'inventory'
  | 'sales'
  | 'pos'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'accounting'
  | 'expenses'
  | 'employees'
  | 'devices'
  | 'reports'
  | 'notifications'
  | 'settings';

export interface DesignConfig {
  primaryColor: string;
  accentColor: string;
  surfaceOpacity: number;
  glassBlurPx: number;
  cornerRadiusPx: number;
  sidebarStyle: 'floating' | 'docked';
  density: 'comfortable' | 'compact';
  showStoreBanner: boolean;
  customHeaderTitle: string;
}

export interface InvoiceConfig {
  headerTitle: string;
  headerSubtitle: string;
  footerNote: string;
  showTaxNumber: boolean;
  taxNumber: string;
  showBarcode: boolean;
  showCashierName: boolean;
  showCustomerDebt: boolean;
  paperSize: '80mm' | 'A4';
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  preferredTheme: ThemeMode;
  preferredLang: AppLang;
  defaultOrgId?: string;
  mfaEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrgLink {
  orgId: string;
  orgName: string;
  roleKey: string;
  createdAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  businessType: BusinessType;
  ownerId: string;
  ownerEmail?: string;
  baseCurrency: string;
  taxRate: number;
  setupCompleted: boolean;
  invoiceConfig?: InvoiceConfig;
  designConfig?: DesignConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrganizationMember {
  uid: string;
  email: string;
  displayName: string;
  roleKey: string;
  permissions: PermissionKey[];
  storeIds: string[];
  branchIds: string[];
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrgChildBase {
  id: string;
  orgId: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Store extends OrgChildBase {
  name: string;
  code: string;
  baseCurrency: string;
  phone: string;
  address: string;
  isActive: boolean;
}

export interface Branch extends OrgChildBase {
  storeId: string;
  name: string;
  code: string;
  phone: string;
  address: string;
  isMain: boolean;
  isActive: boolean;
}

export interface Warehouse extends OrgChildBase {
  storeId: string;
  branchId: string;
  name: string;
  code: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface RoleDefinition extends OrgChildBase {
  key: string;
  nameAr: string;
  nameEn: string;
  permissions: PermissionKey[];
  isSystem: boolean;
}

export interface EmployeeProfile extends OrgChildBase {
  name: string;
  email: string;
  phone: string;
  employmentCode?: string;
  firstLoginVerified?: boolean;
  trustedDeviceIds?: string[];
  roleKey: string;
  permissions: PermissionKey[];
  storeIds: string[];
  branchIds: string[];
  pinHash?: string;
  pinSalt?: string;
  failedPinAttempts: number;
  lockedUntil?: string | null;
  isActive: boolean;
  maxDiscountPercent: number;
}

export interface EmployeeAccessRequest {
  id: string;
  orgId: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  employmentCode: string;
  accessCode6: string;
  status: 'pending' | 'approved' | 'used' | 'expired' | 'revoked';
  expiresAt: string;
  createdAt?: string;
}

export interface ScopedEmployeeSession {
  sessionToken: string;
  orgId: string;
  orgName: string;
  employee: EmployeeProfile;
  expiresAt: string;
}

export interface DeviceRecord extends OrgChildBase {
  name: string;
  deviceType: 'android_phone' | 'desktop' | 'pos_terminal' | 'warehouse_tablet';
  storeId: string;
  branchId: string;
  isActive: boolean;
  revokedAt?: string | null;
  lastSyncAt: string;
  connectionStatus: 'online' | 'offline';
  pendingOpsCount: number;
}

export interface Category extends OrgChildBase {
  name: string;
  parentId?: string;
  description?: string;
}

export interface Product extends OrgChildBase {
  storeId: string;
  name: string;
  description: string;
  sku: string;
  barcode: string;
  barcodeType: 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL';
  categoryId: string;
  brand: string;
  purchaseCost: number;
  retailPrice: number;
  wholesalePrice: number;
  taxRate: number;
  supplierId: string;
  minStock: number;
  unit: string;
  imageUrl?: string;
  isActive: boolean;
  hasVariants: boolean;
  expiryDate?: string;
}

export interface ProductVariant extends OrgChildBase {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  barcodeType: 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL';
  attributes: Record<string, string>;
  purchaseCost: number;
  retailPrice: number;
  wholesalePrice: number;
  minStock: number;
  isActive: boolean;
}

export interface BarcodeRecord extends OrgChildBase {
  code: string;
  format: 'EAN13' | 'UPC' | 'CODE128' | 'INTERNAL';
  productId: string;
  variantId?: string;
}

export interface StockLevel extends OrgChildBase {
  storeId: string;
  branchId: string;
  warehouseId: string;
  productId: string;
  variantId?: string;
  quantity: number;
  reservedQuantity: number;
}

export type StockMovementType =
  | 'purchase_receive'
  | 'sale'
  | 'return'
  | 'transfer_in'
  | 'transfer_out'
  | 'damage'
  | 'loss'
  | 'manual_adjustment'
  | 'stock_count_correction';

export interface StockMovement extends OrgChildBase {
  storeId: string;
  branchId: string;
  warehouseId: string;
  destinationWarehouseId?: string;
  productId: string;
  variantId?: string;
  productName: string;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  movementType: StockMovementType;
  employeeId: string;
  employeeName: string;
  referenceId?: string;
  reason: string;
  occurredAt: string;
}

export interface StockCountItem {
  productId: string;
  variantId?: string;
  productName: string;
  systemQty: number;
  countedQty: number;
  difference: number;
}

export interface StockCount extends OrgChildBase {
  storeId: string;
  branchId: string;
  warehouseId: string;
  status: 'draft' | 'completed';
  items: StockCountItem[];
  employeeId: string;
  employeeName: string;
  completedAt?: string;
}

export interface StockTransferItem {
  productId: string;
  variantId?: string;
  productName: string;
  quantity: number;
}

export interface StockTransfer extends OrgChildBase {
  fromStoreId: string;
  fromBranchId: string;
  fromWarehouseId: string;
  toStoreId: string;
  toBranchId: string;
  toWarehouseId: string;
  items: StockTransferItem[];
  status: 'pending' | 'completed' | 'cancelled';
  employeeId: string;
  employeeName: string;
  notes: string;
}

export interface Supplier extends OrgChildBase {
  name: string;
  contactName: string;
  phone: string;
  address: string;
  notes: string;
  balance: number; // positive = we owe supplier
}

export interface Customer extends OrgChildBase {
  name: string;
  phone: string;
  address: string;
  notes: string;
  debtBalance: number;
  creditLimit: number;
  loyaltyPoints: number;
  totalPurchases: number;
}

export interface PurchaseItem {
  productId: string;
  variantId?: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  lineTotal: number;
}

export interface Purchase extends OrgChildBase {
  invoiceNumber: string;
  storeId: string;
  branchId: string;
  warehouseId: string;
  supplierId: string;
  supplierName: string;
  status: 'ordered' | 'partial' | 'received' | 'returned';
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  subtotal: number;
  totalBase: number;
  paidAmount: number;
  remainingDebt: number;
  items: PurchaseItem[];
  notes: string;
  purchasedAt: string;
}

export interface SaleItem {
  productId: string;
  variantId?: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface SalePaymentSplit {
  methodId: string;
  methodName: string;
  methodType: PaymentMethodType;
  amount: number;
  receiptUrl?: string;
  transferReference?: string;
  providerName?: string;
  pendingVerification?: boolean;
}

export interface Sale extends OrgChildBase {
  invoiceNumber: string;
  idempotencyKey: string;
  storeId: string;
  branchId: string;
  warehouseId: string;
  deviceId: string;
  employeeId: string;
  employeeName: string;
  customerId?: string;
  customerName?: string;
  cashSessionId?: string;
  pricingMode: 'retail' | 'wholesale';
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  totalBase: number;
  cogsBase: number;
  paidAmount: number;
  debtAmount: number;
  payments: SalePaymentSplit[];
  items: SaleItem[];
  status: 'completed' | 'partial_return' | 'returned' | 'voided';
  syncStatus: 'synced' | 'pending_sync' | 'conflict';
  soldAt: string;
}

export interface ReturnRecord extends OrgChildBase {
  returnNumber: string;
  type: 'sale_return' | 'purchase_return';
  referenceId: string;
  referenceNumber: string;
  storeId: string;
  branchId: string;
  warehouseId: string;
  customerId?: string;
  supplierId?: string;
  employeeId: string;
  employeeName: string;
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  totalRefund: number;
  totalBase: number;
  refundMethod: 'cash' | 'debt_credit' | 'bank';
  reason: string;
  items: Array<{
    productId: string;
    variantId?: string;
    productName: string;
    quantity: number;
    unitAmount: number;
    unitCost: number;
    lineTotal: number;
  }>;
  returnedAt: string;
}

export type PaymentMethodType =
  | 'cash'
  | 'bank_transfer'
  | 'bank_of_palestine'
  | 'jawwal_pay'
  | 'palpay'
  | 'card'
  | 'credit'
  | 'custom';

export interface PaymentMethodConfig extends OrgChildBase {
  nameAr: string;
  nameEn: string;
  type: PaymentMethodType;
  accountId?: string;
  isActive: boolean;
  requiresIntegration?: boolean;
}

export interface PaymentRecord extends OrgChildBase {
  direction: 'customer_receipt' | 'supplier_payment' | 'sale_payment' | 'refund';
  partyId?: string;
  partyName?: string;
  referenceId?: string;
  storeId: string;
  branchId: string;
  accountId: string;
  methodType: PaymentMethodType;
  methodName: string;
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  amount: number;
  amountBase: number;
  receiptUrl?: string;
  transferReference?: string;
  providerName?: string;
  transferStatus?: 'pending_verification' | 'confirmed' | 'rejected';
  accountCredited?: boolean;
  verifiedAt?: string;
  verifiedBy?: string;
  employeeId: string;
  employeeName: string;
  notes: string;
  paidAt: string;
}

export type ExpenseCategoryKey =
  | 'rent'
  | 'electricity'
  | 'internet'
  | 'salaries'
  | 'transportation'
  | 'maintenance'
  | 'supplies'
  | 'other';

export interface ExpenseRecord extends OrgChildBase {
  category: ExpenseCategoryKey;
  title: string;
  storeId: string;
  branchId: string;
  accountId: string;
  currency: string;
  exchangeRate: number;
  baseCurrency: string;
  amount: number;
  amountBase: number;
  receiptNote?: string;
  employeeId: string;
  employeeName: string;
  spentAt: string;
}

export interface FinancialAccount extends OrgChildBase {
  name: string;
  type: 'cash' | 'bank';
  storeId?: string;
  currency: string;
  balance: number;
  reconciledBalance?: number;
  lastReconciledAt?: string;
}

export interface CurrencyConfig extends OrgChildBase {
  code: string;
  nameAr: string;
  symbol: string;
  rateToBase: number;
  isBase: boolean;
  updatedAtIso: string;
}

export interface CashSession extends OrgChildBase {
  storeId: string;
  branchId: string;
  deviceId: string;
  cashierId: string;
  cashierName: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingBalance: number;
  cashSalesTotal: number;
  otherCashIn: number;
  refundsTotal: number;
  cashExpensesTotal: number;
  expectedClosingBalance: number;
  actualClosingBalance?: number;
  difference?: number;
  notes?: string;
}

export interface NotificationItem extends OrgChildBase {
  category:
    | 'low_stock'
    | 'expiring'
    | 'sync_failed'
    | 'inventory_discrepancy'
    | 'pending_approval'
    | 'cash_difference'
    | 'financial'
    | 'device'
    | 'employee';
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'error';
  isRead: boolean;
  targetSection?: NavSectionId;
  createdAtIso: string;
}

export interface AuditLogRecord extends OrgChildBase {
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  timestampIso: string;
}

export interface SyncQueueItem {
  id: string;
  idempotencyKey: string;
  orgId: string;
  deviceId: string;
  operationType: 'sale' | 'stock_movement' | 'payment' | 'customer_update';
  payload: unknown;
  status: 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed';
  retryCount: number;
  conflictReason?: string;
  errorMessage?: string;
  createdAtIso: string;
  updatedAtIso: string;
}
