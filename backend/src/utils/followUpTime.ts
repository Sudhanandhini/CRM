import { HttpError } from '../middleware/auth.js';

// Local inputs carry wall time in the chosen zone. Older clients send an ISO instant.
export function followUpTime(value: string, timeZone: string) {
  if (typeof value !== 'string' || typeof timeZone !== 'string' || !timeZone) throw new HttpError(400, 'Invalid follow-up date or time zone');
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('sv-SE', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
  } catch { throw new HttpError(400, 'Choose a valid time zone'); }
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value))) return new Date(value);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw new HttpError(400, 'Invalid follow-up date');
  const target = Date.parse(value + 'Z');
  if (!Number.isFinite(target)) throw new HttpError(400, 'Invalid follow-up date');
  const local = (ms: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(ms).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  // Check offsets on either side of a daylight-saving transition, preferring the earlier occurrence.
  for (const sample of [target - 86400000, target + 86400000]) {
    const instant = target - (Date.parse(local(sample) + 'Z') - sample);
    if (local(instant) === value) return new Date(instant);
  }
  throw new HttpError(400, 'This date or time does not exist in the selected time zone');
}
