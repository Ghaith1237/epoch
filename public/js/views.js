// Render the existing planner tabs using a flat array of dated weeks.

//
// weekSegments()  - Generates clickable progress segments.
// renderPlan()    - Renders plan, goals, arcs and progress.
//
// TASK CARDS
// dailyCard()       - Generates daily tasks and hours.
// deliverableCard() - Generates weekly deliverables.
// bindTaskCards()   - Attaches task and hours handlers.
//
// WEEK AND STATUS
// renderWeek()   - Renders selected week, completion,
//                  navigation and budget controls.
// renderStatus() - Updates the office status pills.
//

import { displayDate, todayDate } from "./dates.mjs";
import { getToday, weekIndexForDate } from "./planner.js";
import { percentage, finishedWeekCount, goalHasCredit } from "./progress.js";
import { hoursOverBudget, renderDayHours, renderWeekBudget } from "./stats.js";
import { createTaskController, taskEditor, taskRows } from "./tasks.js";
import { finishBlockReason, referenceDate } from "./weekRules.mjs";
import { mountPlanEditor } from "./planManagement.js";
import { animateCompletion, escapeHtml } from "./ui.js";

const monthDay = { month: "short", day: "numeric" };

// Each button keeps its original week index, including gaps in credit.
function weekSegments(
  weeks,
  credited,
  currentWeek,
  label,
  color = "var(--ac)",
) {
  const buttons = weeks.map((week, index) => {
    const status = credited[index] ? "credited" : "uncredited";
    const description = escapeHtml(
      `${label}, week ${week.number}, ${week.startDate} to ${week.endDate}, ${status}`,
    );
    return `<button class="segment ${status}" data-week="${week.number - 1}"
      ${week === currentWeek ? 'aria-current="date"' : ""} title="${description}" aria-label="${description}"></button>`;
  });
  return `<div class="segments" style="--segment-color:${color}">${buttons.join("")}</div>`;
}

// Plan overview, week links and inline goal/arc notes
export function renderPlan(
  container,
  { plan, state, save, navigate, notify, demoModeEnabled },
) {
  const today = referenceDate(plan);
  const currentWeek = plan.weeks[weekIndexForDate(plan, today)];
  // Apply the preview to display values only. Real counts and credit rules stay intact.
  const finished = finishedWeekCount(plan.weeks);
  const planCredits = plan.weeks.map(
    (week) => demoModeEnabled || week.completed,
  );
  const planProgress = demoModeEnabled
    ? 100
    : percentage(finished, plan.weeks.length);
  // Each goal divides credited weeks by the entire plan, independent of Finish Week.
  const goalRows = plan.goals.map((goal) => {
    const credits = plan.weeks.map(
      (week) => demoModeEnabled || goalHasCredit(week, goal.id, today),
    );
    const progress = percentage(
      credits.filter(Boolean).length,
      plan.weeks.length,
    );
    return `<div class="goal">
      <span class="gn" contenteditable="plaintext-only" aria-label="Goal name" data-goal="${goal.id}"
        style="border-left:3px solid ${goal.color};padding-left:10px">${escapeHtml(goal.name)}</span>
      ${weekSegments(plan.weeks, credits, currentWeek, goal.name, goal.color)}<b>${progress}%</b>
    </div>`;
  });

  // Arc progress divides finished weeks only by the weeks in that arc.
  const arcCards = [];
  for (const arc of plan.arcs) {
    const weeks = plan.weeks.filter((week) => week.arcId === arc.id);
    const arcProgress = demoModeEnabled
      ? 100
      : percentage(finishedWeekCount(weeks), weeks.length);
    const arcCredits = weeks.map((week) => demoModeEnabled || week.completed);
    const links = [];
    for (const week of weeks) {
      const progress = demoModeEnabled || week.completed ? 100 : 0;
      const isCurrent = week === currentWeek;
      links.push(`<button class="mt ${isCurrent ? "cur" : ""}" data-week="${week.number - 1}">
        <b>Week ${week.number}</b><span class="mu">${displayDate(week.startDate, monthDay)}</span><i style="--p:${progress}%"></i>
      </button>`);
    }
    const open = state.openArcs.get(arc.id) ?? currentWeek?.arcId === arc.id;
    arcCards.push(`<div class="arc ${open ? "open" : ""}" data-arc="${arc.id}">
      <button class="ah" aria-expanded="${open}"><b>${escapeHtml(arc.name)}</b><span>${arcProgress}%</span>
      <svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6l5 5 5-5"/></svg></button>
      <div class="ab"><div>${weekSegments(weeks, arcCredits, currentWeek, arc.name)}<input class="af" aria-label="Arc focus" value="${escapeHtml(arc.focus)}"
        placeholder="What should you focus on in this arc?" style="margin:0 20px 12px;width:calc(100% - 40px)">
        <div class="mg">${links.join("")}</div></div></div>
    </div>`);
  }

  let position = `Week ${currentWeek?.number} of ${plan.durationWeeks}`;
  if (!currentWeek) {
    position =
      today < plan.startDate
        ? "Starts " + displayDate(plan.startDate)
        : "Ended " + displayDate(plan.weeks.at(-1).endDate);
  }
  container.innerHTML = `
    <h1 class="hero">${escapeHtml(plan.name)}</h1><p class="mu">${position}</p>
    <p>${finished} of ${plan.weeks.length} weeks finished · ${planProgress}%</p>
    ${weekSegments(plan.weeks, planCredits, currentWeek, "Plan")}
    <h2>Goals</h2><p class="mu">Each segment is a week. Complete all its assigned items to earn goal credit.</p>${goalRows.join("")}
    <h2>Arcs</h2>${arcCards.join("")}`;

  for (const button of container.querySelectorAll("[data-week]")) {
    button.onclick = () => {
      state.weekIndex = Number(button.dataset.week);
      navigate("week");
    };
  }

  // Archives keep navigation but disable editors. The server also enforces read-only access.
  if (plan.status === "active") mountPlanEditor(container, plan, save);
  else {
    for (const field of container.querySelectorAll("[contenteditable]"))
      field.contentEditable = "false";
    for (const input of container.querySelectorAll(".af"))
      input.readOnly = true;
  }

  for (const field of container.querySelectorAll("[data-goal]")) {
    field.onblur = () => {
      const goal = plan.goals.find((entry) => entry.id === field.dataset.goal);
      const name = field.textContent.trim();
      if (name === goal.name) return;
      const duplicate = plan.goals.some(
        (entry) =>
          entry !== goal && entry.name.toLowerCase() === name.toLowerCase(),
      );
      if (!name || name.length > 80 || duplicate) {
        field.textContent = goal.name;
        return notify("Use a unique goal name of up to 80 characters.");
      }
      save("/goal", "PATCH", { goalId: goal.id, name }, "Saved");
    };
  }

  for (const card of container.querySelectorAll("[data-arc]")) {
    const arc = plan.arcs.find((entry) => entry.id === card.dataset.arc);
    const toggle = card.querySelector(".ah");
    toggle.onclick = () => {
      const open = card.classList.toggle("open");
      state.openArcs.set(arc.id, open);
      toggle.setAttribute("aria-expanded", open);
    };
    card.querySelector(".af").onchange = (event) => {
      save(
        "/focus",
        "PATCH",
        { arcId: arc.id, focus: event.target.value },
        "Saved",
      );
    };
  }
}

// Week and Dashboard share the same task cards and hour inputs.
function dailyCard(day, context, title, subtitle = "") {
  const { plan, state } = context;
  const highlightedDate =
    plan.status === "archived" ? referenceDate(plan) : todayDate();
  const currentDayClass = day.date === highlightedDate ? "today" : "";
  return `<div class="day ${currentDayClass}" data-day="${day.date}">
    <div><div class="dn">${title}</div>${subtitle ? `<div class="mu">${subtitle}</div>` : ""}</div>
    ${renderDayHours(day, plan.goals)}${taskEditor(plan.goals, state.selectedGoalId)}
    <div class="dl">${taskRows(day.tasks, plan.goals)}</div>
  </div>`;
}

// Deliverables belong to the week instead of a particular date.
function deliverableCard(week, context) {
  const { plan, state } = context;
  return `<div class="day" data-deliverables style="min-height:0;margin-bottom:10px">
    <div class="dn">Weekly deliverables</div>${taskEditor(plan.goals, state.selectedGoalId)}
    <div class="dl" id="dv">${taskRows(week.deliverables, plan.goals)}</div>
  </div>`;
}

// Connect shared task controls and per-goal hours to targeted, confirmed saves.
export function bindTaskCards(container, week, days, context) {
  const tasks = createTaskController({ ...context, week });
  const deliverables = container.querySelector("[data-deliverables]");
  if (deliverables) {
    tasks.bindEditor(deliverables);
    tasks.bindList(deliverables, week.deliverables);
  }
  for (const day of days) {
    const card = container.querySelector(`[data-day="${day.date}"]`);
    tasks.bindEditor(card);
    tasks.bindList(card, day.tasks);

    for (const input of card.querySelectorAll("[data-hours-goal]")) {
      input.onchange = () => {
        context.save(
          "/hours",
          "PATCH",
          {
            goalId: input.dataset.hoursGoal,
            date: day.date,
            hours: Number(input.value),
          },
          "",
          (confirmedPlan) => {
            const confirmedWeek = confirmedPlan.weeks[week.number - 1];
            const excess = hoursOverBudget(confirmedWeek);
            if (excess)
              context.notify(
                `Over your ${confirmedWeek.hoursBudget}h week by ${excess}h`,
              );
          },
        );
      };
    }
  }
}

// Render the selected week's schedule and the current Finish or Reopen action.
export function renderWeek(container, context) {
  const { plan, state, save, render } = context;
  const index = state.weekIndex;
  const week = plan.weeks[index];
  const arc = plan.arcs.find((entry) => entry.id === week.arcId);
  const todayIndex = weekIndexForDate(plan, referenceDate(plan));
  const cards = week.days.map((day) =>
    dailyCard(
      day,
      context,
      displayDate(day.date, { weekday: "short" }),
      displayDate(day.date, monthDay),
    ),
  );
  const daily = week.days.flatMap((day) => day.tasks);
  // Share the server's eligibility logic so the disabled button can explain why.
  const reason = finishBlockReason(week);
  const action = week.completed ? "reopen" : "finish";
  container.innerHTML = `
    <h1 class="hero">${escapeHtml(arc.name)}, week ${week.number}.</h1>
    <p class="mu">${displayDate(week.startDate, monthDay)} to ${displayDate(week.endDate, monthDay)} · ${week.completed ? "Finished week" : "Unfinished week"}</p>
    <div class="bar">
      <button class="btn g" id="pv" ${index === 0 ? "disabled" : ""}>Previous</button>
      <button class="btn g" id="nw" ${todayIndex < 0 ? "disabled" : ""}>${plan.status === "archived" ? "Archive week" : "This week"}</button>
      <button class="btn g" id="nx" ${index === plan.weeks.length - 1 ? "disabled" : ""}>Next</button>
    </div>
    <section class="card"><p>Daily tasks: ${daily.filter((task) => task.done).length}/${daily.length} · Weekly deliverables: ${week.deliverables.filter((task) => task.done).length}/${week.deliverables.length}</p>
    <button class="btn" id="week-completion" ${!week.completed && reason ? "disabled" : ""}>${week.completed ? "Reopen Week" : "Finish Week"}</button>
    <span class="mu">${week.completed ? "Reopen to edit required items." : reason || "Ready to finish."}</span></section>
    ${renderWeekBudget(week, plan.goals, index === 0)}
    ${deliverableCard(week, context)}
    <div class="days">${cards.join("")}</div>`;
  // The completion flag comes from the response. The icon only celebrates a confirmed save.
  const completionButton = container.querySelector("#week-completion");
  completionButton.onclick = () => {
    completionButton.disabled = true;
    save(
      `/weeks/${week.id}/${action}`,
      "POST",
      undefined,
      week.completed ? "Week reopened" : "Week finished",
      () => {
        if (!week.completed && completionButton.isConnected)
          animateCompletion(completionButton);
      },
    );
  };
  for (const [button, destination] of [
    ["pv", index - 1],
    ["nx", index + 1],
    ["nw", todayIndex],
  ]) {
    container.querySelector("#" + button).onclick = () => {
      state.weekIndex = destination;
      render();
    };
  }
  if (plan.status === "archived") {
    completionButton.nextElementSibling?.remove();
    for (const element of container.querySelectorAll(
      ".add, #cp, #week-completion",
    ))
      element.remove();
    for (const input of container.querySelectorAll("input, .task button"))
      input.disabled = true;
    for (const row of container.querySelectorAll(".task"))
      row.draggable = false;
    return;
  }
  container.querySelector("#tot").onchange = (event) => {
    save("/budget", "PATCH", {
      weekId: week.id,
      hours: Number(event.target.value),
    });
  };
  container.querySelector("#cp").onclick = () => {
    save(
      "/budget",
      "PATCH",
      { weekId: week.id, hours: plan.weeks[index - 1].hoursBudget },
      "Copied from last week",
    );
  };
  bindTaskCards(container, week, week.days, context);
}

// Office status follows today's recorded hours and completed daily tasks.
export function renderStatus(container, plan) {
  const { week, day } = getToday(plan);
  if (!day) {
    const changed = Boolean(container.innerHTML);
    container.replaceChildren();
    delete container.dataset.status;
    return changed;
  }

  // Use the largest hour entry for the office status, apart from the task and budget messages.
  let activeGoal;
  let mostHours = 0;
  for (const goal of plan.goals) {
    const hours = day.hours[goal.id] || 0;
    if (hours > mostHours) {
      activeGoal = goal;
      mostHours = hours;
    }
  }
  const completed = day.tasks.filter((task) => task.done).length;
  const remaining = day.tasks.length - completed;
  const excess = hoursOverBudget(week);
  const activityPill = activeGoal
    ? [activeGoal.color, "WORKING", `${activeGoal.name} · ${mostHours}h today`]
    : ["var(--mu)", "IDLE", "No hours planned today"];
  const taskPill = completed
    ? ["var(--ok)", "TASK COMPLETE", `${completed} checked off today`]
    : [
        "var(--mu)",
        "TASKS",
        remaining ? "None checked off yet" : "None added for today",
      ];
  let budgetPill = ["var(--ok)", "ALL CLEAR", "Nothing left for today"];
  if (excess)
    budgetPill = [
      "var(--hot)",
      "OVER BUDGET",
      `${excess}h above this week's hours`,
    ];
  else if (remaining)
    budgetPill = ["#F5B83D", "WAITING ON YOU", `${remaining} left today`];

  const html = [activityPill, taskPill, budgetPill]
    .map(
      ([color, title, message]) =>
        `<div class="pl" style="--c:${color}"><i></i><b>${title}</b><span>${escapeHtml(message)}</span></div>`,
    )
    .join("");
  if (html === container.dataset.status) return false;
  container.dataset.status = html;
  container.innerHTML = html;
  return true;
}
