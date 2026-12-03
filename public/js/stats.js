// Numeric hour totals, budget feedback and calendar-month statistics.

//
// RECORDED HOURS
// calculateWeekHours() - Adds up recorded hours for a week or a single goal.
// renderDayHours()     - Builds the daily hours fields for each goal.
// renderWeekBudget()   - Shows the week's budget and recorded hours.
//
// MONTHLY STATISTICS
// getMonthlyHours()    - Totals recorded hours by goal for the selected month.
// renderStats()        - Shows the monthly charts and month controls.
//

import { referenceDate } from "./weekRules.mjs";
import { monthlyConsistency, percentage } from "./progress.js";
import { displayDate } from "./dates.mjs";
import { escapeHtml } from "./ui.js";

// A goal ID filters the totals. An omitted ID adds all hours across the week's days.
export function calculateWeekHours(week, goalId) {
  let totalHours = 0;
  for (const day of week.days) {
    const dayHours = goalId ? (day.hours[goalId] || 0) : sumHours(day.hours);
    totalHours += dayHours;
  }
  return totalHours;
}

function sumHours(hoursByGoal) {
  return Object.values(hoursByGoal).reduce((total, hours) => total + hours, 0);
}

function roundHours(hours) {
  return Number(hours.toFixed(1));
}

// A zero budget means none has been set. Recorded hours remain independent of completion.
export function hoursOverBudget(week) {
  if (week.hoursBudget <= 0) return 0;
  return roundHours(Math.max(0, calculateWeekHours(week) - week.hoursBudget));
}

// Both day views use these inputs. The goal ID connects each input to its saved hours.
export function renderDayHours(day, goals, showNames = false) {
  const inputs = goals.map((goal) => `
    <div class="hr" style="--c:${goal.color}" title="${escapeHtml(goal.name)}">
      <span class="ch"></span>
      ${showNames ? `<span class="hours-name">${escapeHtml(goal.name)}</span>` : ""}
      <input data-hours-goal="${goal.id}" type="number" min="0" step=".5"
        value="${day.hours[goal.id] || ""}" placeholder="0" aria-label="${escapeHtml(goal.name)} hours">
    </div>`).join("");
  return `<div class="hs">${inputs}<div class="mu">${roundHours(sumHours(day.hours))}h this day</div></div>`;
}

// Show how the daily entries fit the selected week's budget.
export function renderWeekBudget(week, goals, firstWeek) {
  const total = roundHours(calculateWeekHours(week));
  const over = hoursOverBudget(week);
  let message = "Set your weekly hours to see if your days add up.";
  if (over) {
    message = `<span class="warn">Your days add up to ${total}h, over your ${week.hoursBudget}h by ${over}h. Trim a day.</span>`;
  } else if (week.hoursBudget) {
    message = `<span class="okk">${total}h planned of ${week.hoursBudget}h · ${roundHours(week.hoursBudget - total)}h free</span>`;
  }

  // Compare against the larger of budget or total so over-budget segments still fit.
  const tracks = [];
  const totals = [];
  for (const goal of goals) {
    const hours = calculateWeekHours(week, goal.id);
    const width = hours / Math.max(week.hoursBudget, total, 1) * 100;
    tracks.push(`<i style="--c:${goal.color}" data-w="${width}"></i>`);
    totals.push(`<div class="br" style="grid-template-columns:1fr auto"><span class="ch" style="--c:${goal.color}">${escapeHtml(goal.name)}</span><b>${roundHours(hours)}h</b></div>`);
  }
  return `<div class="card">
    <div class="bar"><b class="dn">Hours this week</b>
      <input id="tot" type="number" min="0" step=".5" value="${week.hoursBudget || ""}" placeholder="Weekly hours" aria-label="Weekly hours" style="width:130px">
      <button class="btn g" id="cp" ${firstWeek ? "disabled" : ""}>Copy last week</button>
    </div><p class="mu" style="margin:0">${message}</p>
    <div class="split ${over ? "over" : ""}">${tracks.join("")}</div>${totals.join("")}
  </div>`;
}

// Return one month's goal totals and day totals, with a cutoff when viewing an archive.
export function getMonthlyHours(plan, monthKey, throughDate) {
  const goalTotals = new Map(plan.goals.map((goal) => [goal.id, 0]));
  const dayTotals = new Map();
  let total = 0;

  // Group real dated entries, even when a plan week straddles two months.
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (!day.date.startsWith(monthKey + "-") || (throughDate && day.date > throughDate)) continue;
      const dayHours = sumHours(day.hours);
      dayTotals.set(Number(day.date.slice(-2)), dayHours);
      total += dayHours;
      for (const [goalId, hours] of Object.entries(day.hours)) {
        goalTotals.set(goalId, goalTotals.get(goalId) + hours);
      }
    }
  }
  return { goalTotals, dayTotals, total };
}

// The active view starts in today's month. Archived charts start at the final visible month.
export function renderStats(container, { plan, state, render }) {
  const reference = referenceDate(plan);
  const planEnd = plan.weeks.at(-1).endDate;
  const lastVisibleDate = reference < planEnd ? reference : planEnd;
  const archived = plan.status === "archived";
  const month = archived ? new Date(lastVisibleDate.slice(0, 7) + "-01T12:00:00") : new Date();
  month.setDate(1);
  month.setMonth(month.getMonth() + state.monthOffset);
  const year = month.getFullYear();
  const monthNumber = month.getMonth() + 1;
  // Match the four-digit year used in saved dates, including years before 1000.
  const monthKey = `${String(year).padStart(4, "0")}-${String(monthNumber).padStart(2, "0")}`;
  const monthLabel = displayDate(monthKey + "-01", { month: "long", year: "numeric" });
  let daysInMonth = new Date(year, monthNumber, 0).getDate();
  if (archived && monthKey === lastVisibleDate.slice(0, 7)) daysInMonth = Number(lastVisibleDate.slice(-2));
  const { goalTotals, dayTotals, total } = getMonthlyHours(plan, monthKey, archived ? reference : undefined);
  // Consistency counts eligible weeks. Hour totals above come from dated entries.
  const consistency = monthlyConsistency(plan.weeks, monthKey, reference);
  const summary = consistency.elapsed
    ? `${consistency.finished} of ${consistency.elapsed} elapsed weeks finished · ${percentage(consistency.finished, consistency.elapsed)}%`
    : "No elapsed planning weeks yet.";
  const slices = [];
  const rows = [];
  for (const goal of plan.goals) {
    const hours = goalTotals.get(goal.id);
    const share = total ? hours / total * 100 : 0;
    slices.push(`<i style="--c:${goal.color}" data-w="${share}"></i>`);
    rows.push(`<div class="br"><span class="ch" style="--c:${goal.color}">${escapeHtml(goal.name)}</span>
      <b>${roundHours(hours)}h</b><div class="trk"><i style="background:${goal.color}" data-w="${share}"></i></div><span class="mu">${Math.round(share)}%</span></div>`);
  }
  // Scale the bars against the largest daily value and keep the baseline visible.
  const maximum = Math.max(1, ...dayTotals.values());
  const bars = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const hours = dayTotals.get(day) || 0;
    bars.push(`<div class="db" title="Day ${day}: ${roundHours(hours)}h"><i style="--h:${Math.max(3, hours / maximum * 100)}%;--i:${day - 1}"></i><span>${day}</span></div>`);
  }
  container.innerHTML = `
    <h1 class="hero">${monthLabel}.</h1><p class="mu">${roundHours(total)}h in total, from the hours you set each day.</p>
    <div class="bar"><button class="btn g" id="pm" ${archived && monthKey <= plan.startDate.slice(0,7) ? "disabled" : ""}>Previous month</button><button class="btn g" id="tm">${archived ? "Final month" : "This month"}</button><button class="btn g" id="nm" ${archived && state.monthOffset >= 0 ? "disabled" : ""}>Next month</button></div>
    <div class="card"><div class="split">${slices.join("")}</div>${rows.join("")}</div>
    <section class="card"><h2>Monthly consistency</h2><p>${summary}</p><p class="mu">Weeks count after their last day, in the month that day falls in.</p></section>
    <h2>Hours per day</h2><div class="dbars">${bars.join("")}</div>`;
  for (const [button, offset] of [["pm", -1], ["tm", 0], ["nm", 1]]) {
    container.querySelector("#" + button).onclick = () => {
      state.monthOffset = offset === 0 ? 0 : state.monthOffset + offset;
      render();
    };
  }
}
