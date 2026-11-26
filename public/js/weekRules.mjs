// Shared calendar and eligibility rules for the browser and the Express server.
const planningCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
});

export function planningDate() {
  return planningCalendar.format(new Date());
}

// Deliverables and daily tasks are equally required. Hours are independent.
export function weekItems(week) {
  return [...week.deliverables, ...week.days.flatMap((day) => day.tasks)];
}

export function finishBlockReason(week, today = planningDate()) {
  if (week.completed) return "This week is already finished.";
  if (week.startDate > today) return "This week has not started yet.";
  const items = weekItems(week);
  if (!items.length) return "Add at least one task or deliverable.";
  const remaining = items.filter((item) => !item.done).length;
  if (remaining) return `Complete the remaining ${remaining} required item(s) first.`;
  return "";
}
