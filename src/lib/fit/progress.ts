import { addDays } from '../localDate';
import { lunesDe } from '../fitness/sesiones';

export function attendanceSummary(dates: string[], total: number, today: string, pausedWeeks: Set<string> = new Set()) {
  const attendanceDates = [...new Set(dates)].sort();
  const days = new Set(attendanceDates);
  let streak = 0;
  const weeks = new Set(attendanceDates.map(lunesDe));
  const current = lunesDe(today);
  let cursor = weeks.has(current) ? current : addDays(current, -7);
  while (weeks.has(cursor) || pausedWeeks.has(cursor)) {
    if (weeks.has(cursor)) streak++;
    cursor = addDays(cursor, -7);
  }
  return { attendanceDates, trainedDays: days.size, streak,
    compliance: total > 0 ? Math.min(100, Math.round(days.size / total * 100)) : 0 };
}
