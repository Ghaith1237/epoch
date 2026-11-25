// Task-based progress and completion streaks retain the prototype's rules.
import { addDays, todayDate } from "./dates.mjs";

export function weekTasks(week) {
  return [...week.deliverables, ...week.days.flatMap((day) => day.tasks)];
}

export function calculateTaskProgress(tasks) {
  if (tasks.length === 0) return 0;
  const completedTasks = tasks.filter((task) => task.done);
  return Math.round(completedTasks.length / tasks.length * 100);
}

export function calculateWeekProgress(week) {
  return calculateTaskProgress(weekTasks(week));
}

export function calculateStreak(activity) {
  let date = todayDate();
  let days = 0;
  while (activity[date] > 0) {
    days++;
    date = addDays(date, -1);
  }
  return days;
}
