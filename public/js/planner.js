// Look up dated weeks and days, and export a read-only JSON copy.

//
// PLAN DATES
// weekIndexForDate() - Finds the week containing a given date.
// getToday()         - Looks up today's week and daily record.
//
// PLAN BACKUPS
// exportPlanData()   - Fetches a saved plan and downloads a JSON copy.
//

import { differenceInDays, todayDate } from "./dates.mjs";
import { getPlan } from "./api.js";

// A plan's weeks are contiguous. Whole seven-day offsets map to their array index.
export function weekIndexForDate(plan, date = todayDate()) {
  const index = Math.floor(differenceInDays(plan.startDate, date) / 7);
  return index >= 0 && index < plan.weeks.length ? index : -1;
}

// Find the same daily record for the Dashboard, office and status pills.
export function getToday(plan) {
  const week = plan.weeks[weekIndexForDate(plan)];
  const day = week?.days.find((entry) => entry.date === todayDate());
  return { week, day };
}

export function downloadBackup(data, filename = "aura-planner-backup.json") {
  // Turn the text into a temporary browser download URL and release it afterward.
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Download a fresh copy through the existing owned-plan endpoint.
export async function exportPlanData(planId) {
  const plan = await getPlan(planId);
  const filename = plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const suffix = plan.status === "archived" ? "-archived.json" : ".json";
  downloadBackup(JSON.stringify(plan, null, 2), (filename || "epoch-plan") + suffix);
}
