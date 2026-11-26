// Derive week progress, monthly consistency and daily streaks from confirmed plan data.
import { addDays } from "./dates.mjs";
import { planningDate, weekItems } from "./weekRules.mjs";

// Plan and arc percentages use the weeks passed by the caller.
export function percentage(count, total) {
  return total ? Math.round(100 * count / total) : 0;
}

export function finishedWeekCount(weeks) {
  return weeks.filter((week) => week.completed === true).length;
}

// A goal can earn its own week before the overall week is finished.
export function goalHasCredit(week, goalId, today) {
  if (week.startDate > today) return false;
  const assigned = weekItems(week).filter((item) => item.goalId === goalId);
  return assigned.length > 0 && assigned.every((item) => item.done);
}

// Assign elapsed weeks to their scheduled end month, even when finished late.
export function monthlyConsistency(weeks, month, today = planningDate()) {
  const eligible = weeks.filter((week) => week.endDate < today && week.endDate.startsWith(month + "-"));
  return { elapsed: eligible.length, finished: finishedWeekCount(eligible) };
}

// A dated day counts once. Give today time to begin if yesterday was active.
export function calculateStreak(plan, today = planningDate()) {
  const activeDates = new Set();
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (day.date <= today && day.tasks.some((task) => task.done)) activeDates.add(day.date);
    }
  }
  let date = activeDates.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (activeDates.has(date)) {
    count++;
    date = addDays(date, -1);
  }
  return count;
}
