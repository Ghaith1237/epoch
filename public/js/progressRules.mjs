// Share genuine weekly consistency and daily streak rules with Express.

//
// finishedWeekCount() - Counts explicitly finished weeks.
// elapsedWeeks()      - Finds weeks whose end dates passed.
// calculateStreak()   - Counts consecutive active dates.
//

import { addDays } from "./dates.mjs";
import { planningDate } from "./weekRules.mjs";

// Only an explicit Finish Week flag counts toward overall or arc progress.
export function finishedWeekCount(weeks) {
  return weeks.filter((week) => week.completed === true).length;
}

// A week is elapsed on the day after its scheduled end in Toronto.
export function elapsedWeeks(weeks, today = planningDate()) {
  return weeks.filter((week) => week.endDate < today);
}

// A dated day counts once. Give today time to begin if yesterday was active.
export function calculateStreak(plan, today = planningDate()) {
  // Collapse multiple completed tasks on the same date into one streak day.
  const activeDates = new Set();
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (day.date <= today && day.tasks.some((task) => task.done))
        activeDates.add(day.date);
    }
  }
  // Count backward from today, or yesterday if there is still time to do today's work.
  let date = activeDates.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (activeDates.has(date)) {
    count++;
    date = addDays(date, -1);
  }
  return count;
}
