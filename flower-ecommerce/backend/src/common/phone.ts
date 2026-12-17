/**
 * Sri Lankan phone numbers.
 * Accepts: 07XXXXXXXX, 7XXXXXXXX, +947XXXXXXXX, 947XXXXXXXX, 0112345678 (landline), with spaces/dashes/brackets.
 * Returns E.164 (+94XXXXXXXXX) or null when invalid.
 * Mobile prefixes: 70, 71, 72, 74, 75, 76, 77, 78. Landlines: area code 11..91 (first digit 1-9, not 7).
 */
export function normalizeSriLankanPhone(input: string): string | null {
  const cleaned = input.trim().replace(/[\s\-().]/g, "");
  let national: string | null = null;
  let m: RegExpMatchArray | null;
  if ((m = cleaned.match(/^\+94(\d{9})$/))) national = m[1];
  else if ((m = cleaned.match(/^0094(\d{9})$/))) national = m[1];
  else if ((m = cleaned.match(/^94(\d{9})$/))) national = m[1];
  else if ((m = cleaned.match(/^0(\d{9})$/))) national = m[1];
  if (!national) return null;

  const isMobile = /^7[01245678]\d{7}$/.test(national);
  const isLandline = /^[1-689]\d{8}$/.test(national);
  return isMobile || isLandline ? `+94${national}` : null;
}
