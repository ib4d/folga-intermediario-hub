export const LOGISTICS_TIME_ZONE = "Europe/Warsaw";

const wallClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: LOGISTICS_TIME_ZONE, year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function toWarsawDateTimeInput(value: Date | string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(wallClock.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function formatWarsawDateTime(value: Date | string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    timeZone: LOGISTICS_TIME_ZONE, dateStyle: "short", timeStyle: "short",
  }).format(new Date(value));
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export function parseArrivalDate(value: unknown): Date {
  const invalid = () => new Error("Indica una fecha y hora válida de Polonia.");
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value !== "string") throw invalid();
  const input = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(input)) {
    const calendar = new Date(`${input.slice(0, 16)}:00Z`);
    const explicit = new Date(input);
    if (!Number.isFinite(explicit.getTime()) || !Number.isFinite(calendar.getTime()) ||
        calendar.toISOString().slice(0, 16) !== input.slice(0, 16)) throw invalid();
    return explicit;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) throw invalid();
  const naive = new Date(`${input}:00Z`);
  if (!Number.isFinite(naive.getTime()) || naive.toISOString().slice(0, 16) !== input) throw invalid();

  // Sample both offsets around a DST transition; reject skipped or ambiguous wall times.
  const offsets = new Set([-DAY, 0, DAY].map((delta) => {
    const sample = naive.getTime() + delta;
    return Date.parse(`${toWarsawDateTimeInput(new Date(sample))}:00Z`) - sample;
  }));
  const matches = [...offsets]
    .map((offset) => new Date(naive.getTime() - offset))
    .filter((date) => toWarsawDateTimeInput(date) === input);
  if (matches.length !== 1) {
    throw new Error("La hora no existe o se repite por el cambio de hora en Polonia. Selecciona otra.");
  }
  return matches[0];
}

export function addWarsawCalendarDays(date: Date, days: number): Date {
  const local = toWarsawDateTimeInput(date);
  const shifted = new Date(`${local}:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return parseArrivalDate(shifted.toISOString().slice(0, 16));
}
