// Look up dated weeks and days, and export a read-only JSON copy.
import { differenceInDays, todayDate } from "./dates.mjs";

export function weekIndexForDate(plan, date = todayDate()) {
  const index = Math.floor(differenceInDays(plan.startDate, date) / 7);
  return index >= 0 && index < plan.weeks.length ? index : -1;
}

export function getToday(plan) {
  const week = plan.weeks[weekIndexForDate(plan)];
  const day = week?.days.find((entry) => entry.date === todayDate());
  return { week, day };
}

export function downloadBackup(data, filename = "aura-planner-backup.json") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
