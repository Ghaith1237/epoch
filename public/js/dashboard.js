// Render today's portion of the signed-in user's plan using the shared Week controls.

//
// DAILY OVERVIEW
// remainingPlanDays() - Counts scheduled days left, including today.
// renderDashboard()   - Shows today's tasks and hours or a read-only archive summary.
//

import { differenceInDays, displayDate, todayDate } from "./dates.mjs";
import { getToday } from "./planner.js";
import { referenceDate } from "./weekRules.mjs";
import { percentage, finishedWeekCount, calculateStreak } from "./progress.js";
import { renderDayHours } from "./stats.js";
import { taskEditor, taskRows } from "./tasks.js";
import { escapeHtml } from "./ui.js";
import { bindTaskCards } from "./views.js";

// Count scheduled days, including today. Before the start, all plan days remain.
export function remainingPlanDays(start, end, today) {
  const firstRemaining = today < start ? start : today;
  return Math.max(0, differenceInDays(firstRemaining, end) + 1);
}

// An archive shows a read-only summary. An active plan can show today's editable record.
export function renderDashboard(container, context) {
  const { plan, state } = context;
  if (plan.status === "archived") {
    const finished = finishedWeekCount(plan.weeks);
    container.innerHTML = `<h1 class="hero">${escapeHtml(plan.name)}</h1>
      <p>${displayDate(plan.startDate)} – ${displayDate(plan.weeks.at(-1).endDate)}</p>
      <p class="card">Archived ${displayDate(referenceDate(plan))} · ${finished} of ${plan.weeks.length} weeks finished · ${percentage(finished, plan.weeks.length)}%</p>`;
    return;
  }
  const today = todayDate();
  const { week, day } = getToday(plan);
  const end = plan.weeks.at(-1).endDate;
  const arc = plan.arcs.find((entry) => entry.id === week?.arcId);
  const position = week ? ` · ${escapeHtml(arc.name)} · Week ${week.number} of ${plan.durationWeeks}` : "";
  container.innerHTML = `
    <h1 class="hero">Welcome back, ${escapeHtml(document.body.dataset.userName)}.</h1>
    <p>${displayDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
    <p class="mu">${escapeHtml(plan.name)}${position}</p>
    <div class="dashboard-summary">
      <div class="card"><strong>${remainingPlanDays(plan.startDate, end, today)}</strong> days remaining</div>
      <div class="card"><strong>${calculateStreak(plan)}</strong> day streak</div>
    </div>`;
  // The Dashboard remains available before the plan starts and after its last day.
  if (!day) {
    const message = today < plan.startDate
      ? "Your daily planner opens on " + displayDate(plan.startDate) + "."
      : "Your last scheduled day was " + displayDate(end) + ".";
    container.insertAdjacentHTML("beforeend", `<p class="card">${message} You can still explore Plan and Week.</p>`);
    return;
  }

  // Both panels reference the same dated record used by the weekly planner.
  container.insertAdjacentHTML("beforeend", `
    <div class="dashboard-day" data-day="${day.date}">
      <section class="card"><h2>Today's tasks</h2><p class="mu">${day.tasks.filter((task) => task.done).length} of ${day.tasks.length} completed</p>
        ${taskEditor(plan.goals, state.selectedGoalId)}
        <div class="dl">${taskRows(day.tasks, plan.goals)}</div>
      </section>
      <section class="card"><h2>Today's recorded hours</h2>${renderDayHours(day, plan.goals, true)}</section>
    </div>`);
  bindTaskCards(container, week, [day], context);
}
