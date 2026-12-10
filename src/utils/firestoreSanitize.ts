function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively removes `undefined` fields from plain objects and arrays before writing to Firestore.
 * Preserves non-plain objects such as Firestore FieldValue sentinels (`serverTimestamp()`),
 * `Date`, and `Timestamp` instances intact.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function normalizePaymentMethodsForOrg(
  methods: ReadonlyArray<{
    type: string;
    nameAr: string;
    nameEn: string;
    requiresIntegration?: boolean;
  }>,
  enabledPaymentTypes: ReadonlyArray<string>,
) {
  return methods.map((pm) => ({
    id: `pm_${pm.type}`,
    nameAr: pm.nameAr,
    nameEn: pm.nameEn,
    type: pm.type,
    isActive: enabledPaymentTypes.includes(pm.type),
    requiresIntegration: Boolean(pm.requiresIntegration),
  }));
}
