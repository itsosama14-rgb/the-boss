/**
 * Validates user-supplied external transfer/receipt URLs safely.
 * Blocks javascript:, data:, vbscript:, file:, and malformed URLs.
 */
export function sanitizeExternalReceiptUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidSixDigitEmploymentCode(code: string | undefined | null): boolean {
  if (!code) return false;
  return /^\d{6}$/.test(code.trim());
}
