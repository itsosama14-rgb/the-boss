import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  Camera,
  Copy,
  Download,
  Edit3,
  FolderPlus,
  History,
  Layers,
  PackagePlus,
  Printer,
  Search,
  Upload,
} from 'lucide-react';
import { logAuditEvent, makeId, saveOrgDoc } from '../services/firestoreService';
import { SECTION_ICON_COLORS } from '../utils/iconColors';
import type {
  AppLang,
  Category,
  Organization,
  Product,
  ProductVariant,
  StockLevel,
  StockMovement,
  Store,
  Supplier,
} from '../types/manager';
import { detectBarcodeFormat, findProductOrVariantByBarcode, generateInternalEan13 } from '../utils/barcodeLogic';
import { arabicMatch, formatMoney, MOVEMENT_LABELS } from '../utils/i18n';
import { parseProductsCsv } from '../utils/inventoryLogic';
import { MOTION_EASE } from '../utils/motionPresets';
import { BarcodeLabelModal, BarcodeSvg, CameraScannerModal } from './BarcodeToolsModal';
import {
  AnimatedAlertBanner,
  MotionButton,
  MotionModal,
  MotionStaggerGrid,
  MotionStaggerItem,
  StockLevelMeter,
} from './MotionPrimitives';

interface ProductsViewProps {
  org: Organization;
  uid: string;
  actorName: string;
  lang: AppLang;
  stores: Store[];
  categories: Category[];
  suppliers: Supplier[];
  products: Product[];
  variants: ProductVariant[];
  stockLevels: StockLevel[];
  stockMovements: StockMovement[];
  selectedStoreId: string;
  canManage: boolean;
  onReload: () => Promise<void>;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  org,
  uid,
  actorName,
  lang,
  stores,
  categories,
  suppliers,
  products,
  variants,
  stockLevels,
  stockMovements,
  selectedStoreId,
  canManage,
  onReload,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived' | 'low_stock'>('active');
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Product Form fields
  const [storeId, setStoreId] = useState(selectedStoreId || stores[0]?.id || '');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [purchaseCost, setPurchaseCost] = useState(0);
  const [retailPrice, setRetailPrice] = useState(0);
  const [wholesalePrice, setWholesalePrice] = useState(0);
  const [taxRate, setTaxRate] = useState(org.taxRate || 0);
  const [supplierId, setSupplierId] = useState('');
  const [minStock, setMinStock] = useState(5);
  const [unit, setUnit] = useState('قطعة');
  const [expiryDate, setExpiryDate] = useState('');

  // Category Form
  const [showCatModal, setShowCatModal] = useState(false);
  const [catName, setCatName] = useState('');

  // Variants Drawer
  const [variantProduct, setVariantProduct] = useState<Product | null>(null);
  const [varName, setVarName] = useState('');
  const [varSize, setVarSize] = useState('');
  const [varColor, setVarColor] = useState('');
  const [varSku, setVarSku] = useState('');
  const [varBarcode, setVarBarcode] = useState('');
  const [varCost, setVarCost] = useState(0);
  const [varRetail, setVarRetail] = useState(0);
  const [varWholesale, setVarWholesale] = useState(0);

  // Barcode Tools & History & Bulk Update
  const [labelTarget, setLabelTarget] = useState<{
    name: string;
    sku: string;
    barcode: string;
    format: Product['barcodeType'];
    price: number;
  } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkPricePct, setBulkPricePct] = useState(0);

  const qtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of stockLevels) {
      m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity);
    }
    return m;
  }, [stockLevels]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedStoreId && p.storeId !== selectedStoreId) return false;
      if (categoryFilter && p.categoryId !== categoryFilter) return false;
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'archived' && p.isActive) return false;
      if (statusFilter === 'low_stock' && (qtyMap.get(p.id) ?? 0) > p.minStock) return false;
      if (searchQuery.trim()) {
        const hit =
          arabicMatch(p.name, searchQuery) ||
          arabicMatch(p.sku, searchQuery) ||
          arabicMatch(p.barcode, searchQuery) ||
          arabicMatch(p.brand, searchQuery);
        if (!hit) return false;
      }
      return true;
    });
  }, [products, selectedStoreId, categoryFilter, statusFilter, searchQuery, qtyMap]);

  const resetForm = () => {
    setEditingId(null);
    setStoreId(selectedStoreId || stores[0]?.id || '');
    setName('');
    setDescription('');
    setSku('');
    setBarcode('');
    setCategoryId(categories[0]?.id ?? '');
    setBrand('');
    setPurchaseCost(0);
    setRetailPrice(0);
    setWholesalePrice(0);
    setTaxRate(org.taxRate || 0);
    setSupplierId('');
    setMinStock(5);
    setUnit('قطعة');
    setExpiryDate('');
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setStoreId(p.storeId);
    setName(p.name);
    setDescription(p.description);
    setSku(p.sku);
    setBarcode(p.barcode);
    setCategoryId(p.categoryId);
    setBrand(p.brand);
    setPurchaseCost(p.purchaseCost);
    setRetailPrice(p.retailPrice);
    setWholesalePrice(p.wholesalePrice);
    setTaxRate(p.taxRate);
    setSupplierId(p.supplierId);
    setMinStock(p.minStock);
    setUnit(p.unit);
    setExpiryDate(p.expiryDate || '');
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!name.trim()) {
      setErrorMsg('يرجى إدخال اسم المنتج.');
      return;
    }
    const finalBarcode = barcode.trim() || generateInternalEan13();
    const finalSku = sku.trim() || `SKU-${Date.now().toString().slice(-6)}`;
    const dupBarcode = products.find((p) => p.barcode === finalBarcode && p.id !== editingId);
    if (dupBarcode) {
      setErrorMsg(`الباركود (${finalBarcode}) مستخدم بالفعل للمنتج (${dupBarcode.name}).`);
      return;
    }

    setSaving(true);
    try {
      const existing = editingId ? products.find((p) => p.id === editingId) : undefined;
      const prod: Product = {
        id: editingId || makeId('prod'),
        orgId: org.id,
        createdBy: existing?.createdBy ?? uid,
        storeId: storeId || stores[0]?.id || '',
        name: name.trim(),
        description: description.trim(),
        sku: finalSku,
        barcode: finalBarcode,
        barcodeType: detectBarcodeFormat(finalBarcode),
        categoryId,
        brand: brand.trim(),
        purchaseCost: Math.max(0, Number(purchaseCost) || 0),
        retailPrice: Math.max(0, Number(retailPrice) || 0),
        wholesalePrice: Math.max(0, Number(wholesalePrice) || Number(retailPrice) || 0),
        taxRate: Math.max(0, Number(taxRate) || 0),
        supplierId,
        minStock: Math.max(0, Number(minStock) || 0),
        unit: unit.trim() || 'قطعة',
        isActive: existing?.isActive ?? true,
        hasVariants: existing?.hasVariants ?? false,
        ...(expiryDate ? { expiryDate } : {}),
      };
      await saveOrgDoc(org.id, 'products', prod, !editingId);
      await logAuditEvent({
        orgId: org.id,
        actorUid: uid,
        actorName,
        action: editingId ? 'تعديل منتج' : 'إضافة منتج',
        entityType: 'product',
        entityId: prod.id,
        details: `${prod.name} (${prod.sku})`,
      });
      setStatusMsg(editingId ? `تم تحديث المنتج (${prod.name}).` : `تمت إضافة المنتج (${prod.name}).`);
      setShowProductForm(false);
      resetForm();
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ المنتج.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (p: Product) => {
    const newCode = generateInternalEan13();
    const copy: Product = {
      ...p,
      id: makeId('prod'),
      createdBy: uid,
      name: `${p.name} (نسخة)`,
      sku: `${p.sku}-CP`,
      barcode: newCode,
      barcodeType: 'INTERNAL',
      hasVariants: false,
    };
    await saveOrgDoc(org.id, 'products', copy, true);
    setStatusMsg(`تم نسخ المنتج (${copy.name}).`);
    await onReload();
  };

  const handleToggleActive = async (p: Product) => {
    await saveOrgDoc(org.id, 'products', { ...p, isActive: !p.isActive }, false);
    setStatusMsg(p.isActive ? `تمت أرشفة (${p.name}).` : `تم تفعيل (${p.name}).`);
    await onReload();
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const cat: Category = {
      id: makeId('cat'),
      orgId: org.id,
      createdBy: uid,
      name: catName.trim(),
    };
    await saveOrgDoc(org.id, 'categories', cat, true);
    setCatName('');
    setShowCatModal(false);
    setCategoryId(cat.id);
    await onReload();
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantProduct || !varName.trim()) return;
    setSaving(true);
    try {
      const code = varBarcode.trim() || generateInternalEan13();
      const v: ProductVariant = {
        id: makeId('var'),
        orgId: org.id,
        createdBy: uid,
        productId: variantProduct.id,
        name: varName.trim(),
        sku: varSku.trim() || `${variantProduct.sku}-${Date.now().toString().slice(-4)}`,
        barcode: code,
        barcodeType: detectBarcodeFormat(code),
        attributes: {
          ...(varSize ? { المقاس: varSize } : {}),
          ...(varColor ? { اللون: varColor } : {}),
        },
        purchaseCost: varCost || variantProduct.purchaseCost,
        retailPrice: varRetail || variantProduct.retailPrice,
        wholesalePrice: varWholesale || variantProduct.wholesalePrice,
        minStock: variantProduct.minStock,
        isActive: true,
      };
      await saveOrgDoc(org.id, 'product_variants', v, true);
      if (!variantProduct.hasVariants) {
        await saveOrgDoc(org.id, 'products', { ...variantProduct, hasVariants: true }, false);
      }
      setVarName('');
      setVarSize('');
      setVarColor('');
      setVarSku('');
      setVarBarcode('');
      setStatusMsg(`تمت إضافة المتغير (${v.name}).`);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseProductsCsv(text);
    if (rows.length === 0) {
      setErrorMsg('الملف فارغ أو غير مطابق لتنسيق CSV (الاسم، SKU، الباركود، التكلفة، التجزئة، الجملة، الحد الأدنى، الوحدة).');
      return;
    }
    setSaving(true);
    try {
      for (const row of rows) {
        const code = row.barcode || generateInternalEan13();
        const prod: Product = {
          id: makeId('prod'),
          orgId: org.id,
          createdBy: uid,
          storeId: selectedStoreId || stores[0]?.id || '',
          name: row.name,
          description: '',
          sku: row.sku,
          barcode: code,
          barcodeType: detectBarcodeFormat(code),
          categoryId: categories[0]?.id ?? '',
          brand: '',
          purchaseCost: row.purchaseCost,
          retailPrice: row.retailPrice,
          wholesalePrice: row.wholesalePrice,
          taxRate: org.taxRate || 0,
          supplierId: '',
          minStock: row.minStock,
          unit: row.unit,
          isActive: true,
          hasVariants: false,
        };
        await saveOrgDoc(org.id, 'products', prod, true);
      }
      setStatusMsg(`تم استيراد ${rows.length} منتج من ملف CSV بنجاح.`);
      await onReload();
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  };

  const handleExportCsv = () => {
    const header = 'الاسم,SKU,الباركود,سعر الشراء,سعر البيع,سعر الجملة,الحد الأدنى,الوحدة,الرصيد الحالي\n';
    const lines = filteredProducts.map((p) =>
      [
        `"${p.name.replace(/"/g, '""')}"`,
        p.sku,
        p.barcode,
        p.purchaseCost,
        p.retailPrice,
        p.wholesalePrice,
        p.minStock,
        p.unit,
        qtyMap.get(p.id) ?? 0,
      ].join(','),
    );
    const blob = new Blob(['\uFEFF' + header + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `products_${org.name}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkPriceAdjust = async () => {
    if (selectedProductIds.length === 0 || bulkPricePct === 0) return;
    setSaving(true);
    try {
      for (const pid of selectedProductIds) {
        const prod = products.find((p) => p.id === pid);
        if (!prod) continue;
        const factor = 1 + bulkPricePct / 100;
        await saveOrgDoc(
          org.id,
          'products',
          {
            ...prod,
            retailPrice: Math.max(0, Math.round(prod.retailPrice * factor * 100) / 100),
            wholesalePrice: Math.max(0, Math.round(prod.wholesalePrice * factor * 100) / 100),
          },
          false,
        );
      }
      setStatusMsg(`تم تحديث أسعار ${selectedProductIds.length} منتج بنسبة ${bulkPricePct}%.`);
      setSelectedProductIds([]);
      setBulkPricePct(0);
      await onReload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`w-10 h-10 rounded-[12px] ios-glass-icon ${SECTION_ICON_COLORS.products.glassTint} ${SECTION_ICON_COLORS.products.iconText} flex items-center justify-center shrink-0`}>
            <PackagePlus className="w-5 h-5 relative z-10" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">{lang === 'ar' ? 'إدارة المنتجات والباركود' : 'Products & Barcodes'}</h1>
            <p className="text-xs text-slate-600 dark:text-[#B8D6CD] mt-0.5">
              الكتالوج الموحد، التصنيفات، المتغيرات (مقاس/لون)، توليد وطباعة الباركود، الاستيراد والتصدير
            </p>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCatModal(true)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition"
            >
              <FolderPlus className="w-4 h-4" />
              تصنيف جديد
            </button>
            <label className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 cursor-pointer hover:border-[#1CA88A]/50 transition">
              <Upload className="w-4 h-4" />
              استيراد CSV
              <input type="file" accept=".csv" onChange={handleCsvImport} className="hidden" />
            </label>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5 hover:border-[#1CA88A]/50 transition"
            >
              <Download className="w-4 h-4" />
              تصدير CSV
            </button>
            <MotionButton
              type="button"
              onClick={() => {
                resetForm();
                setShowProductForm((v) => !v);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm hover:opacity-95 transition-opacity"
            >
              <PackagePlus className="w-4 h-4" />
              إضافة منتج
            </MotionButton>
          </div>
        )}
      </div>

      <AnimatedAlertBanner message={errorMsg} tone="error" lang={lang} />
      <AnimatedAlertBanner message={statusMsg} tone="status" lang={lang} />

      <MotionStaggerGrid className="space-y-6">
      {/* Search & Filters */}
      <MotionStaggerItem className="glass-panel rounded-2xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute top-2.5 right-3 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالاسم، SKU، الماركة، أو مسح الباركود..."
            className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 pr-9 pl-3 py-2 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-medium flex items-center gap-1.5"
        >
          <Camera className="w-4 h-4 text-[#0F6B5B] dark:text-[#7FE0C7]" />
          مسح بالكاميرا
        </button>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs"
        >
          <option value="">كل التصنيفات ({categories.length})</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-xs"
        >
          <option value="active">المنتجات النشطة</option>
          <option value="low_stock">المنتجات المنخفضة</option>
          <option value="archived">المؤرشفة</option>
          <option value="all">الكل</option>
        </select>

        {canManage && selectedProductIds.length > 0 && (
          <div className="flex items-center gap-2 border-r border-slate-300 dark:border-white/15 pr-3">
            <span className="text-xs font-medium">تعديل جماعي ({selectedProductIds.length}):</span>
            <input
              type="number"
              value={bulkPricePct}
              onChange={(e) => setBulkPricePct(Number(e.target.value))}
              placeholder="%"
              className="w-16 rounded-lg border border-slate-300 dark:border-white/15 px-2 py-1 text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleBulkPriceAdjust}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-medium"
            >
              تطبيق % على السعر
            </button>
          </div>
        )}
      </MotionStaggerItem>

      {/* Add / Edit Product Form */}
      <AnimatePresence initial={false}>
        {showProductForm && canManage && (
          <motion.form
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -8 }}
            transition={{ duration: 0.26, ease: MOTION_EASE }}
            style={{ overflow: 'hidden' }}
            onSubmit={handleSaveProduct}
            className="glass-panel rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">{editingId ? 'تعديل بيانات المنتج' : 'إضافة منتج جديد'}</h2>
            <button
              type="button"
              onClick={() => setShowProductForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              إلغاء
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم المنتج *"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="رمز SKU (اختياري)"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm font-mono-tabular"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="الباركود (EAN-13 / Code128)"
                className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm font-mono-tabular"
              />
              <button
                type="button"
                onClick={() => setBarcode(generateInternalEan13())}
                className="px-2.5 py-2 rounded-xl border border-[#1CA88A]/45 text-[#0F6B5B] dark:text-[#7FE0C7] text-xs font-medium whitespace-nowrap hover:bg-[#1CA88A]/10"
              >
                توليد
              </button>
            </div>
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              <option value="">بدون تصنيف</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="الماركة / العلامة التجارية"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0B1D17] px-3 py-2 text-sm"
            >
              <option value="">المورد الافتراضي (اختياري)</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="الوحدة (قطعة / علبة / كغم)"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
            />

            <div>
              <label className="text-[11px] text-slate-500 block mb-1">سعر الشراء / التكلفة</label>
              <input
                type="number"
                step="0.01"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">سعر البيع (تجزئة)</label>
              <input
                type="number"
                step="0.01"
                value={retailPrice}
                onChange={(e) => setRetailPrice(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">سعر الجملة</label>
              <input
                type="number"
                step="0.01"
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">الحد الأدنى للمخزون</label>
              <input
                type="number"
                value={minStock}
                onChange={(e) => setMinStock(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">الضريبة (%)</label>
              <input
                type="number"
                step="0.1"
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500 block mb-1">تاريخ الانتهاء (للصيدليات/المواد)</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="وصف مختصر للمنتج"
              className="sm:col-span-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm self-end"
            />
          </div>

          <MotionButton
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-sm font-semibold hover:opacity-95 shadow-sm transition-opacity"
          >
            {saving ? 'جارٍ الحفظ...' : editingId ? 'حفظ التعديلات' : 'إضافة المنتج للكتالوج'}
          </MotionButton>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Products Table */}
      <MotionStaggerItem className="glass-panel rounded-2xl p-5 overflow-x-auto">
        {filteredProducts.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-slate-500 dark:text-[#B8D6CD]">
              لا توجد منتجات مطابقة حالياً. ابدأ بإضافة أول منتج أو استيراد ملف CSV.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-[#B8D6CD]">
                {canManage && <th className="py-2 px-2 text-right">#</th>}
                <th className="py-2 text-right">المنتج</th>
                <th className="py-2 text-right">SKU / الباركود</th>
                <th className="py-2 text-right">التصنيف</th>
                <th className="py-2 text-right">التكلفة</th>
                <th className="py-2 text-right">التجزئة</th>
                <th className="py-2 text-right">الرصيد</th>
                <th className="py-2 text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const qty = qtyMap.get(p.id) ?? 0;
                const prodVars = variants.filter((v) => v.productId === p.id);
                const cat = categories.find((c) => c.id === p.categoryId);
                return (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-white/5">
                    {canManage && (
                      <td className="py-3 px-2">
                        <input
                          type="checkbox"
                          checked={selectedProductIds.includes(p.id)}
                          onChange={() =>
                            setSelectedProductIds((prev) =>
                              prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="py-3">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#B8D6CD]">
                        {p.brand ? `${p.brand} · ` : ''}
                        {p.unit}
                        {prodVars.length > 0 ? ` · ${prodVars.length} متغيرات` : ''}
                        {!p.isActive ? ' · مؤرشف' : ''}
                      </p>
                    </td>
                    <td className="py-3 text-xs font-mono-tabular">
                      <div>{p.sku}</div>
                      <div className="text-slate-500 dark:text-[#B8D6CD]">{p.barcode}</div>
                    </td>
                    <td className="py-3 text-xs">{cat?.name || '-'}</td>
                    <td className="py-3 text-xs tabular-nums">{formatMoney(p.purchaseCost, org.baseCurrency, lang)}</td>
                    <td className="py-3 text-xs tabular-nums font-semibold">
                      {formatMoney(p.retailPrice, org.baseCurrency, lang)}
                    </td>
                    <td className="py-3 text-xs tabular-nums font-bold space-y-1">
                      <div>
                        <span className={qty <= p.minStock ? 'text-amber-500' : 'text-emerald-500'}>
                          {qty}
                        </span>
                        <span className="text-slate-400 font-normal"> / {p.minStock}</span>
                      </div>
                      <StockLevelMeter currentQty={qty} minStock={p.minStock} lang={lang} />
                    </td>
                    <td className="py-3 text-left">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="طباعة الباركود"
                          onClick={() =>
                            setLabelTarget({
                              name: p.name,
                              sku: p.sku,
                              barcode: p.barcode,
                              format: p.barcodeType,
                              price: p.retailPrice,
                            })
                          }
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="المتغيرات (المقاسات/الألوان)"
                          onClick={() => setVariantProduct(p)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                        >
                          <Layers className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="سجل حركات المنتج"
                          onClick={() => setHistoryProduct(p)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              title="تعديل"
                              onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="نسخ المنتج"
                              onClick={() => handleDuplicate(p)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={p.isActive ? 'أرشفة' : 'تفعيل'}
                              onClick={() => handleToggleActive(p)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-200/60 dark:hover:bg-white/10"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </MotionStaggerItem>
      </MotionStaggerGrid>

      {/* Category Modal */}
      <MotionModal
        isOpen={showCatModal}
        onClose={() => setShowCatModal(false)}
        ariaLabel="إضافة تصنيف منتجات"
      >
        <form onSubmit={handleSaveCategory} className="glass-panel rounded-2xl max-w-sm w-full p-5 space-y-4">
          <h3 className="text-base font-bold">إضافة تصنيف منتجات</h3>
          <input
            type="text"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="اسم التصنيف (مثال: ملابس رجالية / مشروبات)"
            className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCatModal(false)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs"
            >
              إلغاء
            </button>
            <MotionButton type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold">
              حفظ التصنيف
            </MotionButton>
          </div>
        </form>
      </MotionModal>

      {/* Variants Modal */}
      <MotionModal
        isOpen={Boolean(variantProduct)}
        onClose={() => setVariantProduct(null)}
        ariaLabel="متغيرات المنتج"
      >
        {variantProduct && (
          <div className="glass-panel rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">متغيرات المنتج: {variantProduct.name}</h3>
              <button type="button" onClick={() => setVariantProduct(null)} className="text-xs text-slate-500">
                إغلاق
              </button>
            </div>

            {canManage && (
              <form onSubmit={handleAddVariant} className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 border-b border-slate-200 dark:border-white/10 pb-4">
                <input
                  type="text"
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder="اسم المتغير (مثال: أحمر - L)"
                  className="col-span-2 sm:col-span-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={varSize}
                  onChange={(e) => setVarSize(e.target.value)}
                  placeholder="المقاس / الحجم"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={varColor}
                  onChange={(e) => setVarColor(e.target.value)}
                  placeholder="اللون"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={varSku}
                  onChange={(e) => setVarSku(e.target.value)}
                  placeholder="SKU مستقل"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs font-mono-tabular"
                />
                <input
                  type="text"
                  value={varBarcode}
                  onChange={(e) => setVarBarcode(e.target.value)}
                  placeholder="باركود مستقل (يولد تلقائياً)"
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs font-mono-tabular"
                />
                <input
                  type="number"
                  step="0.01"
                  value={varRetail || ''}
                  onChange={(e) => setVarRetail(Number(e.target.value))}
                  placeholder={`سعر البيع (${variantProduct.retailPrice})`}
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  step="0.01"
                  value={varCost || ''}
                  onChange={(e) => setVarCost(Number(e.target.value))}
                  placeholder={`التكلفة (${variantProduct.purchaseCost})`}
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs tabular-nums"
                />
                <input
                  type="number"
                  step="0.01"
                  value={varWholesale || ''}
                  onChange={(e) => setVarWholesale(Number(e.target.value))}
                  placeholder={`سعر الجملة (${variantProduct.wholesalePrice})`}
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-[#0B1D17]/70 px-3 py-2 text-xs tabular-nums"
                />
                <MotionButton type="submit" disabled={saving} className="rounded-xl bg-gradient-to-l from-[#0F6B5B] to-[#1CA88A] text-white text-xs font-semibold py-2">
                  إضافة متغير
                </MotionButton>
              </form>
            )}

            <div className="space-y-2">
              {variants
                .filter((v) => v.productId === variantProduct.id)
                .map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-white/10">
                    <div>
                      <p className="text-sm font-semibold">{v.name}</p>
                      <p className="text-xs text-slate-500 font-mono-tabular">
                        {v.sku} · {v.barcode} · {formatMoney(v.retailPrice, org.baseCurrency, lang)}
                      </p>
                    </div>
                    <BarcodeSvg code={v.barcode} format={v.barcodeType} height={28} width={1.2} />
                  </div>
                ))}
            </div>
          </div>
        )}
      </MotionModal>

      {/* History Modal */}
      <MotionModal
        isOpen={Boolean(historyProduct)}
        onClose={() => setHistoryProduct(null)}
        ariaLabel="سجل حركات المنتج"
      >
        {historyProduct && (
          <div className="glass-panel rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">سجل حركات المنتج: {historyProduct.name}</h3>
              <button type="button" onClick={() => setHistoryProduct(null)} className="text-xs text-slate-500">
                إغلاق
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {stockMovements
                .filter((m) => m.productId === historyProduct.id)
                .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
                .map((m) => (
                  <div key={m.id} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-white/10">
                    <div>
                      <p className="font-semibold">{MOVEMENT_LABELS[m.movementType]?.ar || m.movementType}</p>
                      <p className="text-slate-500">{m.reason} · {m.employeeName}</p>
                    </div>
                    <div className="text-left font-mono-tabular">
                      <span className={m.quantityDelta >= 0 ? 'text-emerald-500 font-bold' : 'text-red-500 font-bold'}>
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </span>
                      <p className="text-[10px] text-slate-400">{m.occurredAt.slice(0, 16).replace('T', ' ')}</p>
                    </div>
                  </div>
                ))}
              {stockMovements.filter((m) => m.productId === historyProduct.id).length === 0 && (
                <p className="text-slate-500 text-center py-6">لا توجد حركات مسجلة لهذا المنتج بعد.</p>
              )}
            </div>
          </div>
        )}
      </MotionModal>

      {labelTarget && (
        <BarcodeLabelModal
          isOpen={true}
          onClose={() => setLabelTarget(null)}
          productName={labelTarget.name}
          sku={labelTarget.sku}
          barcode={labelTarget.barcode}
          format={labelTarget.format}
          price={labelTarget.price}
          currency={org.baseCurrency}
          orgName={org.name}
        />
      )}

      <CameraScannerModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onDetected={(rawCode) => {
          const clean = rawCode.trim();
          if (!clean) return;
          setErrorMsg('');
          const hit = findProductOrVariantByBarcode({ barcode: clean, products, variants });
          if (hit.found && hit.product) {
            if (canManage) {
              openEdit(hit.product);
              setStatusMsg(`✓ تم مسح الباركود (${clean}) وفتح بيانات المنتج (${hit.product.name}) تلقائياً.`);
            } else {
              setSearchQuery(clean);
              setStatusMsg(`✓ تم العثور على المنتج (${hit.product.name}).`);
            }
            return;
          }
          if (canManage) {
            resetForm();
            setBarcode(clean);
            setShowProductForm(true);
            setStatusMsg(`✓ تم مسح الباركود الجديد (${clean}) وفتح شاشة تعبئة البيانات تلقائياً.`);
          } else {
            setSearchQuery(clean);
          }
        }}
      />
    </div>
  );
};
