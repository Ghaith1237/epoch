// Derive week progress, monthly consistency and daily streaks from confirmed plan data.

//
// PROGRESS
// goalHasCredit()      - Checks whether all assigned work for a goal is done that week.
// monthlyConsistency() - Counts elapsed and finished weeks for the selected month.
//

import { weekItems } from "./weekRules.mjs";
import { elapsedWeeks, finishedWeekCount } from "./progressRules.mjs";
export { calculateStreak, finishedWeekCount } from "./progressRules.mjs";

// Plan and arc percentages use the weeks passed by the caller.
export function percentage(count, total) {
  return total ? Math.round(100 * count / total) : 0;
}

// A goal can earn its own week before the overall week is finished.
export function goalHasCredit(week, goalId, today) {
  if (week.startDate > today) return false;
  // A week without work for this goal earns no goal credit, even if the week is finished.
  const assigned = weekItems(week).filter((item) => item.goalId === goalId);
  return assigned.length > 0 && assigned.every((item) => item.done);
}

// Assign elapsed weeks to their scheduled end month, even when finished late.
export function monthlyConsistency(weeks, month, today) {
  const eligible = elapsedWeeks(weeks, today).filter((week) => week.endDate.startsWith(month + "-"));
  return { elapsed: eligible.length, finished: finishedWeekCount(eligible) };
}
