// Apply lifecycle changes only after the router has authorized an active plan.

//
// renamePlan()   - Changes the plan name.
// renameArc()    - Changes an arc name while preserving its ID.
// extendPlan()   - Appends new weeks and optionally creates an arc.
// transferWeek() - Validates and transfers a week between arcs,
//                  adjusting both arc durations.
// archivePlan()  - Marks a plan as archived and records a timestamp.
//

const { randomUUID } = require("node:crypto");
const { fields, reject, validText, findRecord } = require("./planChanges");
const { createWeek } = require("./plan");
const { addDays, isCalendarDate } = require("../public/js/dates.mjs");
const { availableTransfers } = require("../public/js/weekRules.mjs");

// Names are labels. IDs, dates and task associations stay in place.
function renamePlan(plan, body) {
  fields(body, ["name"]);
  plan.name = validText(body.name, 80);
}
function renameArc(plan, body) {
  fields(body, ["arcId", "name"]);
  findRecord(plan.arcs, body.arcId).name = validText(body.name, 80);
}

// Append new weeks without regenerating records that already contain user work.
function extendPlan(plan, body) {
  fields(body, ["weeks", "newArcName"]);
  const duration = plan.durationWeeks + body.weeks;
  if (!Number.isInteger(body.weeks) || body.weeks < 1 || duration > 104)
    reject("Add a positive whole number of weeks, up to 104 weeks in total.");
  if (!isCalendarDate(addDays(plan.startDate, duration * 7 - 1)))
    reject("Extension exceeds the supported calendar.");
  let arc = plan.arcs.at(-1);
  if ("newArcName" in body) {
    arc = {
      id: randomUUID(),
      name: validText(body.newArcName, 80),
      durationWeeks: 0,
      focus: "",
    };
    plan.arcs.push(arc);
  }
  arc.durationWeeks += body.weeks;
  while (plan.weeks.length < duration)
    plan.weeks.push(createWeek(plan.startDate, plan.weeks.length + 1, arc.id));
  plan.durationWeeks = duration;
}

// Recompute allowed transfers from saved state. The browser's selection is only a request.
function transferWeek(plan, body) {
  fields(body, ["weekId", "sourceId", "destinationId"]);
  const choice = availableTransfers(plan).find(
    (option) =>
      option.weekId === body.weekId &&
      option.sourceId === body.sourceId &&
      option.destinationId === body.destinationId,
  );
  if (!choice)
    reject(
      "Only empty boundary weeks between future arcs can move. Each arc must retain a week.",
    );
  // Move the arc assignment and balance both durations. The week's dates and ID stay fixed.
  findRecord(plan.weeks, choice.weekId).arcId = choice.destinationId;
  findRecord(plan.arcs, choice.sourceId).durationWeeks--;
  findRecord(plan.arcs, choice.destinationId).durationWeeks++;
}

// Freeze the plan in History and use its archive timestamp as the historical reference.
function archivePlan(plan, body) {
  if (
    body !== undefined &&
    (!body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length)
  )
    reject("Archiving does not accept plan fields.");
  plan.status = "archived";
  plan.archivedAt = new Date().toISOString();
}
module.exports = {
  renamePlan,
  renameArc,
  extendPlan,
  transferWeek,
  archivePlan,
};
