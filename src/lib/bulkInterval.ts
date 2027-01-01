// Flexible bulk stagger interval: minutes, hours, days or weeks.
export type BulkIntervalUnit = "minutes" | "hours" | "days" | "weeks";

export const BULK_INTERVAL_UNITS: BulkIntervalUnit[] = [
  "minutes",
  "hours",
  "days",
  "weeks",
];

const UNIT_MS: Record<BulkIntervalUnit, number> = {
  minutes: 60 * 1000,
  hours: 60 * 60 * 1000,
  days: 24 * 60 * 60 * 1000,
  weeks: 7 * 24 * 60 * 60 * 1000,
};

export const BULK_INTERVAL_MIN_MS = 5 * UNIT_MS.minutes;
export const BULK_INTERVAL_MAX_MS = 52 * UNIT_MS.weeks;

export function bulkIntervalMs(
  value: number,
  unit: BulkIntervalUnit,
): number | null {
  if (!Number.isInteger(value) || value < 1) return null;
  const ms = value * UNIT_MS[unit];
  if (ms < BULK_INTERVAL_MIN_MS || ms > BULK_INTERVAL_MAX_MS) return null;
  return ms;
}

export function bulkIntervalError(
  value: number,
  unit: BulkIntervalUnit,
): string | null {
  if (!Number.isInteger(value) || value < 1)
    return "Interval must be a whole number bigger than 0.";
  const ms = value * UNIT_MS[unit];
  if (ms < BULK_INTERVAL_MIN_MS)
    return "Interval is too short — use at least 5 minutes between posts.";
  if (ms > BULK_INTERVAL_MAX_MS)
    return "Interval is too long — use at most 52 weeks between posts.";
  return null;
}

export function bulkIntervalLabel(
  value: number,
  unit: BulkIntervalUnit,
): string {
  const singular = unit.slice(0, -1);
  return `${value} ${value === 1 ? singular : unit}`;
}
