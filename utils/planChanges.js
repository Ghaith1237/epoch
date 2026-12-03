// Validate specific changes against records inside one already authorized plan.

//
// VALIDATION HELPERS
// reject()            - Throws a public HTTP-friendly error.
// fields()            - Validates allowed request properties.
// validText()         - Validates and trims text.
// hours()             - Validates numerical hour values.
//
// SEARCH HELPERS
// findRecord()        - Finds a record by ID.
// findDay()           - Finds a day by date.
// requireOpenWeek()   - Prevents task edits in completed weeks.
//
// COMPLETION AND TASK HELPERS
// setWeekCompletion() - Validates and finishes or reopens a week.
// targetList()        - Finds a task's destination array.
// findTaskList()      - Finds the array containing an existing task.
// checkedGoal()       - Validates a task's associated goal.
//
// TASK OPERATIONS
// addTask()           - Creates a daily task or weekly deliverable.
// changeTask()        - Edits, completes or moves an existing task.
// deleteTask()        - Removes a task from its containing array.
//
// PLANNER OPERATIONS
// updateHours()       - Updates goal hours; enforces 24h daily limit.
// updateBudget()      - Updates weekly budget; maximum 168h.
// renameGoal()        - Renames a goal and prevents duplicate names.
// updateFocus()       - Updates or clears an arc's focus.
//

const { randomUUID } = require("node:crypto");
const { finishBlockReason } = require("../public/js/weekRules.mjs");

// -- Request validation --
// Mark validation errors so the router can safely return their messages to the caller.
function reject(message, status = 400) {
  throw Object.assign(new Error(message), { publicStatus: status });
}

// Validate the field names before touching the plan. Values are checked by each operation.
function fields(body, allowed) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    !Object.keys(body).length ||
    Object.keys(body).some((key) => !allowed.includes(key))
  )
    reject("Unexpected or missing fields.");
}

function validText(value, maximum) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maximum
  )
    reject("Enter text between 1 and " + maximum + " characters.");
  return value.trim();
}

function hours(value, maximum) {
  if (!Number.isFinite(value) || value < 0 || value > maximum)
    reject("Hours must be a number between 0 and " + maximum + ".");
  return value;
}

function findRecord(records, id) {
  const record = records.find((entry) => entry.id === id);
  if (!record) reject("Record not found.", 404);
  return record;
}

// A date must point to a day already present in the authorized plan.
function findDay(plan, date) {
  for (const week of plan.weeks) {
    const day = week.days.find((entry) => entry.date === date);
    if (day) return day;
  }
  reject("Choose a day in this plan.");
}

// -- Task, deliverable and week completion rules --
function requireOpenWeek(week) {
  if (week.completed)
    reject("Reopen this week before changing its tasks.", 409);
}

// Always check the stored week. Neither ownership nor eligibility comes from the client.
function setWeekCompletion(plan, weekId, completed, body) {
  if (
    body !== undefined &&
    (body === null ||
      Array.isArray(body) ||
      typeof body !== "object" ||
      Object.keys(body).length)
  )
    reject("This action does not accept planner fields.");
  const week = findRecord(plan.weeks, weekId);
  if (completed) {
    const reason = finishBlockReason(week);
    if (reason) reject(reason, 409);
  }
  week.completed = completed;
}

// The same task record can live in a dated task list or a weekly deliverable list.
function targetList(plan, body) {
  if (Object.hasOwn(body, "date") === Object.hasOwn(body, "weekId"))
    reject("Specify one day or deliverable week.");
  if (Object.hasOwn(body, "date")) {
    for (const week of plan.weeks) {
      const day = week.days.find((entry) => entry.date === body.date);
      if (day) {
        requireOpenWeek(week);
        return day.tasks;
      }
    }
    reject("Choose a day in this plan.");
  }
  const week = findRecord(plan.weeks, body.weekId);
  requireOpenWeek(week);
  return week.deliverables;
}

// Return the actual list holding the task so edits and deletion update the stored record.
function findTaskList(plan, id) {
  for (const week of plan.weeks) {
    const lists = [week.deliverables, ...week.days.map((day) => day.tasks)];
    for (const list of lists) {
      if (list.some((task) => task.id === id)) {
        requireOpenWeek(week);
        return list;
      }
    }
  }
  reject("Task not found.", 404);
}

function checkedGoal(plan, goalId) {
  if (goalId !== "") findRecord(plan.goals, goalId);
  return goalId;
}

// Generate identifiers and completion state on the server.
function addTask(plan, body) {
  fields(body, ["date", "weekId", "text", "goalId"]);
  const goalId = checkedGoal(
    plan,
    body.goalId === undefined ? "" : body.goalId,
  );
  targetList(plan, body).push({
    id: randomUUID(),
    text: validText(body.text, 500),
    goalId,
    done: false,
  });
}

// A patch changes only supplied fields and may move the same task to another open list.
function changeTask(plan, id, body) {
  fields(body, ["date", "weekId", "text", "goalId", "done"]);
  const list = findTaskList(plan, id);
  const task = findRecord(list, id);
  if ("goalId" in body) task.goalId = checkedGoal(plan, body.goalId);
  if ("text" in body) task.text = validText(body.text, 500);
  if ("done" in body) {
    if (typeof body.done !== "boolean")
      reject("Completion must be true or false.");
    task.done = body.done;
  }
  if ("date" in body || "weekId" in body) {
    const destinationList = targetList(plan, body);
    if (destinationList !== list) {
      // Preserve the task ID, goal and completion when moving it.
      list.splice(list.indexOf(task), 1);
      destinationList.push(task);
    }
  }
}

function deleteTask(plan, id) {
  const list = findTaskList(plan, id);
  list.splice(
    list.findIndex((task) => task.id === id),
    1,
  );
}

// -- Hours, budget and editable Plan fields --
function updateHours(plan, body) {
  fields(body, ["goalId", "date", "hours"]);
  findRecord(plan.goals, body.goalId);
  const day = findDay(plan, body.date);
  // Validate the per-goal value and the combined daily total before the router saves.
  day.hours[body.goalId] = hours(body.hours, 24);
  if (Object.values(day.hours).reduce((sum, value) => sum + value, 0) > 24)
    reject("Total recorded hours in a day cannot exceed 24.");
}

function updateBudget(plan, body) {
  fields(body, ["weekId", "hours"]);
  findRecord(plan.weeks, body.weekId).hoursBudget = hours(body.hours, 168);
}

function renameGoal(plan, body) {
  fields(body, ["goalId", "name"]);
  const goal = findRecord(plan.goals, body.goalId);
  const name = validText(body.name, 80);
  if (
    plan.goals.some(
      (entry) =>
        entry !== goal && entry.name.toLowerCase() === name.toLowerCase(),
    )
  )
    reject("Goal names must be different.");
  goal.name = name;
}

function updateFocus(plan, body) {
  fields(body, ["arcId", "focus"]);
  if (typeof body.focus !== "string" || body.focus.length > 1000)
    reject("Use up to 1000 characters.");
  findRecord(plan.arcs, body.arcId).focus = body.focus;
}

module.exports = {
  validText,
  findRecord,
  setWeekCompletion,
  reject,
  fields,
  addTask,
  changeTask,
  deleteTask,
  updateHours,
  updateBudget,
  renameGoal,
  updateFocus,
};
