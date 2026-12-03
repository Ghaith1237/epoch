// Validate onboarding settings and build the flat plan returned to the browser.

//
// CONFIGURATION
// goalColors           - Palette of 20 predefined goal colors.
//
// VALIDATION
// validName()          - Checks name type, length and whitespace.
// validateOnboarding() - Validates dates, duration, goals, arcs
//                        and total allocated weeks.
//
// GENERATION
// createWeek()         - Generates one week with seven dated days,
//                        empty tasks, hours and deliverables.
// generatePlan()       - Generates goals, arcs and weeks, assigns
//                        unique IDs and returns the complete plan.
//

const { randomUUID } = require("node:crypto");
const { addDays, isCalendarDate } = require("../public/js/dates.mjs");

const goalColors = [
  "#22d3ee",
  "#8b5cf6",
  "#ff6b4a",
  "#34d399",
  "#f5b83d",
  "#f472b6",
  "#60a5fa",
  "#a3e635",
  "#fb923c",
  "#c084fc",
  "#2dd4bf",
  "#e879f9",
  "#818cf8",
  "#f87171",
  "#bef264",
  "#38bdf8",
  "#fbbf24",
  "#fda4af",
  "#a78bfa",
  "#4ade80",
];

function validName(value) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= 80
  );
}

// Validate types before calling methods on values supplied by the browser.
function validateOnboarding(settings) {
  if (!settings || !validName(settings.name))
    return "Enter a plan name of up to 80 characters.";
  const { startDate, durationWeeks, goals, arcs } = settings;
  if (!isCalendarDate(startDate)) return "Enter a valid start date.";
  if (
    !Number.isInteger(durationWeeks) ||
    durationWeeks < 1 ||
    durationWeeks > 104
  ) {
    return "Choose a duration from 1 to 104 whole weeks.";
  }
  // Include the start day when calculating the last day of the plan.
  if (!isCalendarDate(addDays(startDate, durationWeeks * 7 - 1)))
    return "Choose an earlier start date.";
  if (
    !Array.isArray(goals) ||
    goals.length < 1 ||
    goals.length > goalColors.length
  ) {
    return "Enter between 1 and 20 goals.";
  }
  if (!goals.every(validName))
    return "Give each goal a name of up to 80 characters.";
  // Compare normalized names for uniqueness while retaining each label's original case.
  const normalizedGoals = goals.map((name) => name.trim().toLowerCase());
  if (new Set(normalizedGoals).size !== goals.length)
    return "Goal names must be different.";
  if (!Array.isArray(arcs) || arcs.length < 1 || arcs.length > durationWeeks) {
    return "Choose at least one arc and no more arcs than weeks.";
  }
  let allocatedWeeks = 0;
  for (const arc of arcs) {
    if (!arc || !validName(arc.name))
      return "Give each arc a name of up to 80 characters.";
    if (
      !Number.isInteger(arc.durationWeeks) ||
      arc.durationWeeks < 1 ||
      arc.durationWeeks > durationWeeks
    ) {
      return "Each arc must have a positive whole number of weeks within the plan.";
    }
    allocatedWeeks += arc.durationWeeks;
  }
  if (allocatedWeeks !== durationWeeks)
    return "Arc durations must add up to the total plan duration.";
  return "";
}

// Onboarding and extension build identical, empty seven-day records.
function createWeek(startDate, number, arcId) {
  const weekStart = addDays(startDate, (number - 1) * 7);
  const days = Array.from({ length: 7 }, (_, offset) => ({
    date: addDays(weekStart, offset),
    tasks: [],
    hours: {},
  }));
  return {
    id: randomUUID(),
    number,
    arcId,
    startDate: weekStart,
    endDate: days[6].date,
    completed: false,
    hoursBudget: 0,
    deliverables: [],
    days,
  };
}

// Store records as flat arrays and connect them with stable IDs.
function generatePlan(settings, ownerId) {
  const { startDate, durationWeeks } = settings;
  const goals = settings.goals.map((name, index) => ({
    id: randomUUID(),
    name: name.trim(),
    color: goalColors[index],
  }));
  const arcs = settings.arcs.map((arc) => ({
    id: randomUUID(),
    name: arc.name.trim(),
    durationWeeks: arc.durationWeeks,
    focus: "",
  }));

  // Walk the arcs in order and advance one calendar week for each week generated.
  const weeks = [];
  for (const arc of arcs) {
    for (let index = 0; index < arc.durationWeeks; index++) {
      weeks.push(createWeek(startDate, weeks.length + 1, arc.id));
    }
  }
  return {
    version: 2,
    id: randomUUID(),
    ownerId,
    name: settings.name.trim(),
    status: "active",
    startDate,
    durationWeeks,
    goals,
    arcs,
    weeks,
  };
}

module.exports = { validateOnboarding, generatePlan, createWeek };
