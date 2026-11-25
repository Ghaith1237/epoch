// Render the existing planner tabs using a flat array of dated weeks.
import { displayDate, todayDate } from "./dates.mjs";
import { downloadBackup, getToday, weekIndexForDate } from "./planner.js";
import { calculateTaskProgress, calculateWeekProgress, weekTasks } from "./progress.js";
import { hoursOverBudget, renderDayHours, renderWeekBudget } from "./stats.js";
import { createTaskController, taskEditor, taskRows } from "./tasks.js";
import { escapeHtml } from "./ui.js";

const monthDay = { month: "short", day: "numeric" };

// Plan overview, week links and inline goal/arc notes
export function renderPlan(container, { plan, state, save, navigate, notify }) {
  const currentIndex = weekIndexForDate(plan);
  const currentWeek = plan.weeks[currentIndex];
  const allTasks = plan.weeks.flatMap(weekTasks);
  const goalRows = plan.goals.map((goal) => {
    const progress = calculateTaskProgress(allTasks.filter((task) => task.goalId === goal.id));
    return `<div class="goal">
      <span class="gn" contenteditable="plaintext-only" aria-label="Goal name" data-goal="${goal.id}"
        style="border-left:3px solid ${goal.color};padding-left:10px">${escapeHtml(goal.name)}</span>
      <div class="trk"><i style="background:${goal.color}" data-w="${progress}"></i></div><b>${progress}%</b>
    </div>`;
  });

  const runway = [];
  const arcCards = [];
  for (const arc of plan.arcs) {
    const weeks = plan.weeks.filter((week) => week.arcId === arc.id);
    const bars = [];
    const links = [];
    for (const week of weeks) {
      const progress = calculateWeekProgress(week);
      const isCurrent = week === currentWeek;
      const height = 14 + progress * 0.7;
      let barClass = "";
      if (isCurrent) barClass = "n";
      else if (progress) barClass = "p";
      bars.push(`<button class="wb ${barClass}" style="--i:${week.number - 1};--h:${isCurrent ? Math.max(44, height) : height}px"
        data-week="${week.number - 1}" data-tip="Week ${week.number} · ${progress}% done" aria-label="Week ${week.number}"></button>`);
      links.push(`<button class="mt ${isCurrent ? "cur" : ""}" data-week="${week.number - 1}">
        <b>Week ${week.number}</b><span class="mu">${displayDate(week.startDate, monthDay)}</span><i style="--p:${progress}%"></i>
      </button>`);
    }
    runway.push(`<div class="arcg"><div class="bars">${bars.join("")}</div><div class="alab">${escapeHtml(arc.name)}</div></div>`);
    const open = state.openArcs.get(arc.id) ?? currentWeek?.arcId === arc.id;
    arcCards.push(`<div class="arc ${open ? "open" : ""}" data-arc="${arc.id}">
      <button class="ah" aria-expanded="${open}"><b>${escapeHtml(arc.name)}</b><span>${calculateTaskProgress(weeks.flatMap(weekTasks))}%</span>
      <svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6l5 5 5-5"/></svg></button>
      <div class="ab"><div><input class="af" aria-label="Arc focus" value="${escapeHtml(arc.focus)}"
        placeholder="What should you focus on in this arc?" style="margin:0 20px 12px;width:calc(100% - 40px)">
        <div class="mg">${links.join("")}</div></div></div>
    </div>`);
  }

  let position = `Week ${currentWeek?.number} of ${plan.durationWeeks}`;
  if (!currentWeek) {
    position = todayDate() < plan.startDate
      ? "Starts " + displayDate(plan.startDate)
      : "Ended " + displayDate(plan.weeks.at(-1).endDate);
  }
  container.innerHTML = `
    <h1 class="hero">${escapeHtml(plan.name)}</h1><p class="mu">${position}</p>
    <div class="run">${runway.join("")}</div><p class="mu">Each bar is a week. Taller means more done. Tap one to open it.</p>
    <h2>Goals</h2><p class="mu">Progress counts the tasks you tag with each goal.</p>${goalRows.join("")}
    <h2>Arcs</h2>${arcCards.join("")}`;

  const activeBar = container.querySelector(".wb.n");
  const timeline = container.querySelector(".run");
  if (activeBar) timeline.scrollLeft = activeBar.offsetLeft - timeline.clientWidth / 2;
  const tooltip = document.getElementById("tip");
  function hideTooltip() { tooltip.style.opacity = 0; }
  for (const button of container.querySelectorAll("[data-week]")) {
    if (button.dataset.tip) {
      button.onmouseenter = () => {
        const bounds = button.getBoundingClientRect();
        tooltip.textContent = button.dataset.tip;
        tooltip.style.left = bounds.left + bounds.width / 2 + "px";
        tooltip.style.top = bounds.top - 34 + "px";
        tooltip.style.transform = "translateX(-50%)";
        tooltip.style.opacity = 1;
      };
      button.onmouseleave = hideTooltip;
    }
    button.onclick = () => {
      hideTooltip();
      state.weekIndex = Number(button.dataset.week);
      navigate("week");
    };
  }

  for (const field of container.querySelectorAll("[data-goal]")) {
    field.onblur = () => {
      const goal = plan.goals.find((entry) => entry.id === field.dataset.goal);
      const name = field.textContent.trim();
      if (name === goal.name) return;
      const duplicate = plan.goals.some((entry) => entry !== goal && entry.name.toLowerCase() === name.toLowerCase());
      if (!name || name.length > 80 || duplicate) {
        field.textContent = goal.name;
        return notify("Use a unique goal name of up to 80 characters.");
      }
      goal.name = name;
      save("Saved");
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
      arc.focus = event.target.value;
      save("Saved");
    };
  }
}

// Week and Today share the same task cards and hour inputs.
function dailyCard(day, context, title, subtitle = "") {
  const { plan, state } = context;
  return `<div class="day ${day.date === todayDate() ? "today" : ""}" data-day="${day.date}">
    <div><div class="dn">${title}</div>${subtitle ? `<div class="mu">${subtitle}</div>` : ""}</div>
    ${renderDayHours(day, plan.goals)}${taskEditor(plan.goals, state.selectedGoalId)}
    <div class="dl">${taskRows(day.tasks, plan.goals)}</div>
  </div>`;
}

function deliverableCard(week, context, editable) {
  const { plan, state } = context;
  const title = editable ? "Weekly deliverables" : "This week's deliverables";
  return `<div class="day" data-deliverables ${editable ? 'style="min-height:0;margin-bottom:10px"' : ""}>
    <div class="dn">${title}</div>${editable ? taskEditor(plan.goals, state.selectedGoalId) : ""}
    <div class="dl" id="dv">${taskRows(week.deliverables, plan.goals)}</div>
  </div>`;
}

function bindTaskCards(container, week, days, context, editableDeliverables) {
  const tasks = createTaskController({ ...context, week });
  const deliverables = container.querySelector("[data-deliverables]");
  if (editableDeliverables) tasks.bindEditor(deliverables, week.deliverables);
  tasks.bindList(deliverables, week.deliverables);
  for (const day of days) {
    const card = container.querySelector(`[data-day="${day.date}"]`);
    tasks.bindEditor(card, day.tasks);
    tasks.bindList(card, day.tasks);

    for (const input of card.querySelectorAll("[data-hours-goal]")) {
      input.onchange = () => {
        day.hours[input.dataset.hoursGoal] = Math.max(0, input.valueAsNumber || 0);
        const excess = hoursOverBudget(week);
        if (excess) context.notify(`Over your ${week.hoursBudget}h week by ${excess}h`);
        context.save();
        context.render();
      };
    }
  }
}

export function renderWeek(container, context) {
  const { plan, state, save, render } = context;
  const index = state.weekIndex;
  const week = plan.weeks[index];
  const arc = plan.arcs.find((entry) => entry.id === week.arcId);
  const todayIndex = weekIndexForDate(plan);
  const cards = week.days.map((day) => dailyCard(day, context,
    displayDate(day.date, { weekday: "short" }), displayDate(day.date, monthDay)));
  container.innerHTML = `
    <h1 class="hero">${escapeHtml(arc.name)}, week ${week.number}.</h1>
    <p class="mu">${displayDate(week.startDate, monthDay)} to ${displayDate(week.endDate, monthDay)} · ${calculateWeekProgress(week)}% done · drag tasks between days</p>
    <div class="bar">
      <button class="btn g" id="pv" ${index === 0 ? "disabled" : ""}>Previous</button>
      <button class="btn g" id="nw" ${todayIndex < 0 ? "disabled" : ""}>This week</button>
      <button class="btn g" id="nx" ${index === plan.weeks.length - 1 ? "disabled" : ""}>Next</button>
    </div>
    ${renderWeekBudget(week, plan.goals, index === 0)}
    ${deliverableCard(week, context, true)}
    <div class="days">${cards.join("")}</div>`;
  for (const [button, destination] of [["pv", index - 1], ["nx", index + 1], ["nw", todayIndex]]) {
    container.querySelector("#" + button).onclick = () => {
      state.weekIndex = destination;
      render();
    };
  }
  container.querySelector("#tot").onchange = (event) => {
    week.hoursBudget = Math.max(0, event.target.valueAsNumber || 0);
    save();
    render();
  };
  container.querySelector("#cp").onclick = () => {
    week.hoursBudget = plan.weeks[index - 1].hoursBudget;
    save("Copied from last week");
    render();
  };
  bindTaskCards(container, week, week.days, context, true);
}

export function renderToday(container, context) {
  const { week, day } = getToday(context.plan);
  if (!day) {
    const upcoming = todayDate() < context.plan.startDate;
    container.innerHTML = `<h1 class="hero">Today</h1><div class="day"><p class="mu">${upcoming
      ? "Your plan starts " + displayDate(context.plan.startDate) + "."
      : "Your plan has ended."}</p></div>`;
    return;
  }

  const completed = day.tasks.filter((task) => task.done).length;
  container.innerHTML = `
    <h1 class="hero">${displayDate(day.date, { weekday: "long" })}.</h1>
    <div class="trk big"><i data-w="${calculateTaskProgress(day.tasks)}"></i></div>
    <p class="mu">${completed} of ${day.tasks.length} done today</p>
    <div class="two">${dailyCard(day, context, "Today")}${deliverableCard(week, context, false)}</div>`;
  bindTaskCards(container, week, [day], context, false);
}

export function renderSettings(container, { plan, notify, importBackup, resetPlan }) {
  container.innerHTML = `<h1 class="hero">Settings</h1>
    <p class="mu" style="max-width:52ch">Your plan is saved in this browser. Export a backup to keep a copy or move it to another device.</p>
    <div class="bar"><button class="btn" id="ex">Export backup</button><button class="btn g" id="im">Import backup</button><button class="btn g" id="rs">Reset plan</button></div>
    <input type="file" id="f" accept=".json" hidden>`;
  const input = container.querySelector("#f");
  container.querySelector("#ex").onclick = () => {
    downloadBackup(JSON.stringify(plan, null, 2));
    notify("Backup exported");
  };
  container.querySelector("#im").onclick = () => input.click();
  input.onchange = async () => {
    try {
      if (input.files[0]) await importBackup(input.files[0]);
    } catch (error) {
      notify(error.message);
      input.value = "";
    }
  };
  const reset = container.querySelector("#rs");
  let resetPending = false;
  reset.onclick = () => {
    if (resetPending) return resetPlan();
    resetPending = true;
    reset.textContent = "Tap again to delete this plan";
    setTimeout(() => {
      resetPending = false;
      reset.textContent = "Reset plan";
    }, 4000);
  };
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
    : ["var(--mu)", "TASKS", remaining ? "None checked off yet" : "None added for today"];
  let budgetPill = ["var(--ok)", "ALL CLEAR", "Nothing left for today"];
  if (excess) budgetPill = ["var(--hot)", "OVER BUDGET", `${excess}h above this week's hours`];
  else if (remaining) budgetPill = ["#F5B83D", "WAITING ON YOU", `${remaining} left today`];

  const html = [activityPill, taskPill, budgetPill].map(([color, title, message]) =>
    `<div class="pl" style="--c:${color}"><i></i><b>${title}</b><span>${escapeHtml(message)}</span></div>`).join("");
  if (html === container.dataset.status) return false;
  container.dataset.status = html;
  container.innerHTML = html;
  return true;
}
