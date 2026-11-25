// Flat plan lookup, account-scoped storage and backup validation.
import { addDays, differenceInDays, isCalendarDate, todayDate } from "./dates.mjs";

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

// Check everything the views consume before replacing the active plan.
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isName(value) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 80;
}

function isId(value) {
  return typeof value === "string" && /^[a-z0-9-]{1,80}$/i.test(value);
}

function isHourValue(value) {
  return Number.isFinite(value) && value >= 0;
}

function validateTasks(tasks, taskIds, goalIds) {
  if (!Array.isArray(tasks)) return false;
  for (const task of tasks) {
    if (!isRecord(task) || !isId(task.id) || taskIds.has(task.id) ||
        typeof task.text !== "string" || !task.text.trim() ||
        typeof task.done !== "boolean" || (task.goalId !== "" && !goalIds.has(task.goalId))) {
      return false;
    }
    taskIds.add(task.id);
  }
  return true;
}

export function isPlanBackup(plan) {
  if (!isRecord(plan) || plan.version !== 2 || plan.status !== "active" ||
      !isName(plan.name) || !isId(plan.id) || !isCalendarDate(plan.startDate) ||
      !Number.isInteger(plan.durationWeeks) || plan.durationWeeks < 1 || plan.durationWeeks > 104 ||
      !Array.isArray(plan.weeks) || plan.weeks.length !== plan.durationWeeks ||
      !Array.isArray(plan.arcs) || !plan.arcs.length ||
      !Array.isArray(plan.goals) || !plan.goals.length || plan.goals.length > 20 ||
      !isRecord(plan.activity)) return false;

  if (!isCalendarDate(addDays(plan.startDate, plan.durationWeeks * 7 - 1))) return false;

  const ids = new Set([plan.id]);
  const colors = new Set();
  const names = new Set();
  const goalIds = new Set();

  for (const goal of plan.goals) {
    if (!isRecord(goal) || !isId(goal.id) || ids.has(goal.id) || !isName(goal.name) ||
        typeof goal.color !== "string" || !/^#[0-9a-f]{6}$/i.test(goal.color)) return false;
    const name = goal.name.trim().toLowerCase();
    const color = goal.color.toLowerCase();
    if (names.has(name) || colors.has(color)) return false;
    names.add(name);
    colors.add(color);
    ids.add(goal.id);
    goalIds.add(goal.id);
  }

  const weekArcIds = [];
  for (const arc of plan.arcs) {
    if (!isRecord(arc) || !isId(arc.id) || ids.has(arc.id) || !isName(arc.name) ||
        typeof arc.focus !== "string" || !Number.isInteger(arc.durationWeeks) ||
        arc.durationWeeks < 1 || weekArcIds.length + arc.durationWeeks > plan.durationWeeks) return false;
    ids.add(arc.id);
    for (let index = 0; index < arc.durationWeeks; index++) weekArcIds.push(arc.id);
  }

  if (weekArcIds.length !== plan.durationWeeks) return false;
  for (const [index, week] of plan.weeks.entries()) {
    const expectedStart = addDays(plan.startDate, index * 7);
    if (!isRecord(week) || !isId(week.id) || ids.has(week.id) ||
        week.number !== index + 1 || week.arcId !== weekArcIds[index] ||
        week.startDate !== expectedStart || week.endDate !== addDays(expectedStart, 6) ||
        !isCalendarDate(week.endDate) || !isHourValue(week.hoursBudget) ||
        !Array.isArray(week.days) || week.days.length !== 7) return false;
    ids.add(week.id);
    if (!validateTasks(week.deliverables, ids, goalIds)) return false;

    for (const [offset, day] of week.days.entries()) {
      if (!isRecord(day) || day.date !== addDays(expectedStart, offset) ||
          !isRecord(day.hours) || !validateTasks(day.tasks, ids, goalIds)) return false;
      for (const [goalId, hours] of Object.entries(day.hours)) {
        if (!goalIds.has(goalId) || !isHourValue(hours)) return false;
      }
    }
  }
  return Object.entries(plan.activity).every(([date, count]) =>
    isCalendarDate(date) && Number.isSafeInteger(count) && count >= 0);
}
