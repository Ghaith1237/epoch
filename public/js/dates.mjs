// Calendar dates use YYYY-MM-DD. UTC arithmetic keeps daylight saving out of
// day counts, while the browser's local calendar determines what today means.

//
// CALENDAR DATES
// isCalendarDate()   - Checks that a date exists on the calendar.
// addDays()          - Moves a date forward or backward by whole days.
// differenceInDays() - Counts the days between two dates.
// todayDate()        - Returns today's date in the browser's local time.
// displayDate()      - Formats a stored date for display.
//

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

// Round-trip the date to reject values JavaScript would normalize, such as February 30.
export function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Advance whole calendar days in UTC to avoid daylight-saving offsets.
export function addDays(value, days) {
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split("T")[0];
}

export function differenceInDays(start, end) {
  return (Date.parse(end) - Date.parse(start)) / DAY_MILLISECONDS;
}

// The Dashboard uses the browser's local today. Week eligibility uses planningDate.
export function todayDate() {
  const now = new Date();
  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Apply the user's locale while pinning UTC so a stored date keeps the same calendar day.
export function displayDate(value, options = { dateStyle: "medium" }) {
  return new Date(value + "T00:00:00Z").toLocaleDateString(undefined, {
    ...options, timeZone: "UTC",
  });
}
