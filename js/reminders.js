// Daily reminder, done with the phone's own calendar.
//
// A web app can't send a notification at a set time without a push server, and on iPhone web
// push only works for installed apps. A repeating calendar event with an alert does the same
// job on every phone, works offline, and needs no account or permission: Paceglass makes the
// calendar file and the person adds it to their calendar once.

const pad = (n) => String(n).padStart(2, '0');

/** "20:00" → { h: 20, m: 0 }, or null if it isn't a time. */
export function parseTime(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h >= 0 && h < 24 && min >= 0 && min < 60 ? { h, m: min } : null;
}

const escapeText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/**
 * An iCalendar file with one event that repeats every day at the given local time and
 * shows an alert when it starts.
 */
export function reminderICS({ time = '20:00', url = '', now = new Date(), title = 'Paceglass: fill in today' } = {}) {
  const t = parseTime(time) || { h: 20, m: 0 };
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const start = `${day}T${pad(t.h)}${pad(t.m)}00`;
  const endMin = t.h * 60 + t.m + 5;
  const end = `${day}T${pad(Math.floor(endMin / 60) % 24)}${pad(endMin % 60)}00`;
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const description = `Log today's drinks or mark the day alcohol-free.${url ? ` ${url}` : ''}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Paceglass//Daily reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:paceglass-daily-reminder-${stamp}@paceglass`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`, // no time zone: "floating" local time, so it follows the phone
    `DTEND:${end}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    ...(url ? [`URL:${url}`] : []),
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** "20:00" → "8:00 pm" */
export function formatReminderTime(value) {
  const t = parseTime(value);
  if (!t) return '';
  const h12 = t.h % 12 || 12;
  return `${h12}:${pad(t.m)} ${t.h < 12 ? 'am' : 'pm'}`;
}
