// Shared calendar and eligibility rules for the browser and the Express server.

//
// planningDate()      - Returns the Toronto planning date.
// weekItems()         - Combines tasks and deliverables.
// finishBlockReason() - Checks week completion eligibility.
// referenceDate()     - Returns today's or archive date.
// availableTransfers()- Finds eligible boundary week transfers.
//

const planningCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// Use a shared Toronto date so browser previews and server decisions agree.
export function planningDate(instant = new Date()) {
  return planningCalendar.format(instant);
}

// Deliverables and daily tasks are equally required. Hours are independent.
export function weekItems(week) {
  return [...week.deliverables, ...week.days.flatMap((day) => day.tasks)];
}

// Return the same explanation to the Week view and the server completion route.
export function finishBlockReason(week, today = planningDate()) {
  if (week.completed) return "This week is already finished.";
  if (week.startDate > today) return "This week has not started yet.";
  const items = weekItems(week);
  if (!items.length) return "Add at least one task or deliverable.";
  const remaining = items.filter((item) => !item.done).length;
  if (remaining)
    return `Complete the remaining ${remaining} required item(s) first.`;
  return "";
}

// Historical indicators use the Toronto date when the user archived the plan.
export function referenceDate(plan) {
  return plan.status === "archived"
    ? planningDate(new Date(plan.archivedAt))
    : planningDate();
}

// Transfer one empty boundary week between neighboring, entirely future arcs.
export function availableTransfers(plan, today = planningDate()) {
  // Only the two boundary weeks can move without splitting an arc into separate ranges.
  const choices = [];
  for (let index = 0; index < plan.arcs.length - 1; index++) {
    const left = plan.arcs[index],
      right = plan.arcs[index + 1];
    const leftWeeks = plan.weeks.filter((week) => week.arcId === left.id);
    const rightWeeks = plan.weeks.filter((week) => week.arcId === right.id);
    if (leftWeeks[0].startDate <= today || rightWeeks[0].startDate <= today)
      continue;
    for (const [source, destination, week] of [
      [left, right, leftWeeks.at(-1)],
      [right, left, rightWeeks[0]],
    ]) {
      if (
        source.durationWeeks < 2 ||
        week.completed ||
        week.hoursBudget ||
        weekItems(week).length
      )
        continue;
      // An entered zero still counts as recorded work for transfer eligibility.
      if (week.days.some((day) => Object.keys(day.hours).length > 0)) continue;
      choices.push({
        weekId: week.id,
        sourceId: source.id,
        destinationId: destination.id,
      });
    }
  }
  return choices;
}
