const DAY_MS = 24 * 3600 * 1000;

/** The YYYY-MM-DD calendar date of `date` in an IANA time zone. */
function localDate(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Whole days from one YYYY-MM-DD to another (negative if `to` is earlier). */
function daysBetween(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

function isTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_REMINDERS = [1440, 60]; // a day and an hour before a meeting

/** Minutes before a start, as people say it: "1 day", "2 hours", "15 minutes". */
function reminderLabel(minutes) {
  const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (minutes % 1440 === 0) return plural(minutes / 1440, 'day');
  if (minutes % 60 === 0) return plural(minutes / 60, 'hour');
  return plural(minutes, 'minute');
}

module.exports = {
  DAY_MS,
  DEFAULT_REMINDERS,
  localDate,
  daysBetween,
  isTimeZone,
  reminderLabel,
};
