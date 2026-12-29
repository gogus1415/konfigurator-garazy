/** Whole-number axis from 0 with at most four steps, ending just above `max`; never below 4. */
export function countAxis(max: number): { top: number; ticks: number[] } {
  let step = 1;
  for (let base = 1; step * 4 < max; base *= 10)
    step = [base, 2 * base, 5 * base, 10 * base].find((s) => s * 4 >= max) ?? step;
  const n = Math.max(Math.ceil(4 / step), Math.ceil(max / step));
  return { top: n * step, ticks: Array.from({ length: n + 1 }, (_, i) => i * step) };
}

// Noon keeps the calendar day in every time zone.
const day = (iso: string, plus = 0) => new Date(Date.parse(`${iso}T12:00:00Z`) + plus * 86_400_000);
const fmt = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pl-PL', { timeZone: 'UTC', ...options });
const shortDay = fmt({ day: '2-digit', month: '2-digit' });
const shortMonth = fmt({ month: 'short' });
const longMonth = fmt({ month: 'long', year: 'numeric' });

/** Label under a column: "21.12" or "gru". */
export const bucketLabel = (start: string, unit: 'week' | 'month') =>
  (unit === 'week' ? shortDay : shortMonth).format(day(start));

/** Full name: "21.12–27.12" or "grudzień 2026". */
export const bucketName = (start: string, unit: 'week' | 'month') =>
  unit === 'week'
    ? `${shortDay.format(day(start))}–${shortDay.format(day(start, 6))}`
    : longMonth.format(day(start));
