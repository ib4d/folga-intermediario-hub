// Import only from known phone fields or the legacy contact block, never from arbitrary cells.
export function normalizeImportedPhone(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  if (typeof raw === "number" && (!Number.isSafeInteger(raw) || raw < 0)) return null;
  const value = String(raw).trim().replace(/^(?:tel(?:efono|éfono)?|phone)\s*[:.]?\s*/i, "");
  if (!/^\+?[0-9][0-9 ()-]*$/.test(value)) return null;
  if (/^\d{1,4}-\d{1,2}-\d{2,4}$/.test(value)) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return value.startsWith("+") ? `+${digits}` : digits;
}
