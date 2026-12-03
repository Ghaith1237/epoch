// Handle authenticated planner requests and enforce ownership before accessing records.

//
// MIDDLEWARE
// requireLogin     - Authenticates all planner requests.
// verifyCsrf       - Protects non-GET/HEAD requests.
// express.json     - Parses JSON bodies with a 64kb limit.
//
// CORE HELPERS
// findOwnedPlan()  - Finds a plan and verifies ownership.
// ownedPlan()      - Wraps authorized reads and modifications,
//                    enforces active status and persists edits.
//
// PLAN ROUTES
// GET    /active               - Retrieve active plan.
// POST   /                     - Validate and create a plan.
// GET    /history              - Retrieve archived summaries.
// GET    /:planId              - Retrieve a specific owned plan.
// DELETE /:planId              - Delete an owned plan.
// POST   /:planId/weeks/:weekId/finish - Finish week.
// POST   /:planId/weeks/:weekId/reopen - Reopen week.
// PATCH  /:planId              - Rename plan.
// PATCH  /:planId/arc          - Rename arc.
// POST   /:planId/extend       - Extend plan.
// PATCH  /:planId/transfer     - Transfer week.
// POST   /:planId/archive      - Archive plan.
//
// TASKS AND PLANNER FIELDS
// POST   /:planId/tasks        - Add task.
// PATCH  /:planId/tasks/:id    - Modify task.
// DELETE /:planId/tasks/:id    - Delete task.
// PATCH  /:planId/hours        - Update hours.
// PATCH  /:planId/budget       - Update budget.
// PATCH  /:planId/goal         - Rename goal.
// PATCH  /:planId/focus        - Update focus.
//
// ERROR HANDLER
// Handles public validation errors, invalid JSON and
// unexpected internal errors.
//

const express = require("express");
const { requireLogin, verifyCsrf } = require("../auth");
const { generatePlan, validateOnboarding } = require("../utils/plan");
const { readPlans, savePlans } = require("../utils/plans");
const changes = require("../utils/planChanges");
const management = require("../utils/planManagement");
const router = express.Router();

// -- Authentication, CSRF and JSON parsing --
// The session supplies identity. All writes also need the session's CSRF token.
router.use((request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
});
router.use(requireLogin);
router.use((request, response, next) => {
  if (["GET", "HEAD"].includes(request.method)) return next();
  verifyCsrf(request, response, next);
});
router.use(express.json({ limit: "64kb" }));

// -- Active plan and archive summaries --
// A null active plan is a successful response and tells the browser to show onboarding.
router.get("/active", (request, response) => {
  const active = readPlans().find(
    (plan) =>
      plan.ownerId === request.session.userId && plan.status === "active",
  );
  response.json(active || null);
});

// Generate the plan only after validating fields and confirming the account has an open slot.
router.post("/", (request, response) => {
  const settings = request.body;
  changes.fields(settings, [
    "name",
    "startDate",
    "durationWeeks",
    "goals",
    "arcs",
  ]);
  const error = validateOnboarding(settings);
  if (error) changes.reject(error);
  for (const arc of settings.arcs)
    changes.fields(arc, ["name", "durationWeeks"]);
  const plans = readPlans();
  const ownerId = request.session.userId;
  if (
    plans.some((plan) => plan.ownerId === ownerId && plan.status === "active")
  )
    changes.reject("You already have an active plan.", 409);
  const plan = generatePlan(settings, ownerId);
  plans.push(plan);
  savePlans(plans);
  response.status(201).json(plan);
});

// Only send this account's history metadata. Load the full plan when opened.
router.get("/history", (request, response) => {
  const history = readPlans()
    .filter(
      (plan) =>
        plan.ownerId === request.session.userId && plan.status === "archived",
    )
    .sort((first, second) => second.archivedAt.localeCompare(first.archivedAt))
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      startDate: plan.startDate,
      endDate: plan.weeks.at(-1).endDate,
      archivedAt: plan.archivedAt,
      total: plan.weeks.length,
      finished: plan.weeks.filter((week) => week.completed).length,
    }));
  response.json(history);
});

// -- Ownership and plan operations --
// A plan ID selects the record. The session's user ID authorizes access to it.
function findOwnedPlan(plans, request) {
  const plan = plans.find(
    (entry) =>
      entry.id === request.params.planId &&
      entry.ownerId === request.session.userId,
  );
  if (!plan) changes.reject("Plan not found.", 404);
  return plan;
}

// The read, validation and write run synchronously in this process.
// Save only after an operation completes without throwing.
function ownedPlan(operation) {
  return (request, response) => {
    const plans = readPlans();
    const plan = findOwnedPlan(plans, request);
    if (!operation) return response.json(plan);
    // Archives can be read or deleted explicitly, while edits require an active plan.
    if (plan.status !== "active")
      changes.reject("Archived plans are read-only.", 409);
    operation(plan, request);
    savePlans(plans);
    response.json(plan);
  };
}

router.post(
  "/:planId/weeks/:weekId/finish",
  ownedPlan((plan, request) =>
    changes.setWeekCompletion(plan, request.params.weekId, true, request.body),
  ),
);
router.post(
  "/:planId/weeks/:weekId/reopen",
  ownedPlan((plan, request) =>
    changes.setWeekCompletion(plan, request.params.weekId, false, request.body),
  ),
);
router.patch(
  "/:planId",
  ownedPlan((plan, request) => management.renamePlan(plan, request.body)),
);
router.patch(
  "/:planId/arc",
  ownedPlan((plan, request) => management.renameArc(plan, request.body)),
);
router.post(
  "/:planId/extend",
  ownedPlan((plan, request) => management.extendPlan(plan, request.body)),
);
router.patch(
  "/:planId/transfer",
  ownedPlan((plan, request) => management.transferWeek(plan, request.body)),
);
router.post(
  "/:planId/archive",
  ownedPlan((plan, request) => management.archivePlan(plan, request.body)),
);
router.get("/:planId", ownedPlan());
// Deletion is a separate lifecycle action. The active-only edit guard stays intact.
router.delete("/:planId", (request, response) => {
  const plans = readPlans();
  const plan = findOwnedPlan(plans, request);
  plans.splice(plans.indexOf(plan), 1);
  savePlans(plans);
  response.json(null);
});
// -- Tasks, hours and plan fields --
router.post(
  "/:planId/tasks",
  ownedPlan((plan, request) => changes.addTask(plan, request.body)),
);
router.patch(
  "/:planId/tasks/:id",
  ownedPlan((plan, request) =>
    changes.changeTask(plan, request.params.id, request.body),
  ),
);
router.delete(
  "/:planId/tasks/:id",
  ownedPlan((plan, request) => changes.deleteTask(plan, request.params.id)),
);
router.patch(
  "/:planId/hours",
  ownedPlan((plan, request) => changes.updateHours(plan, request.body)),
);
router.patch(
  "/:planId/budget",
  ownedPlan((plan, request) => changes.updateBudget(plan, request.body)),
);
router.patch(
  "/:planId/goal",
  ownedPlan((plan, request) => changes.renameGoal(plan, request.body)),
);
router.patch(
  "/:planId/focus",
  ownedPlan((plan, request) => changes.updateFocus(plan, request.body)),
);

// Only deliberately public validation messages may leave the server.
router.use((error, request, response, next) => {
  if (error.publicStatus)
    return response.status(error.publicStatus).json({ error: error.message });
  if (error.type === "entity.parse.failed" || error.type === "entity.too.large")
    return response
      .status(error.status)
      .json({ error: "Invalid planner request." });
  console.error("Planner storage or request failed:", error.message);
  response
    .status(500)
    .json({ error: "Planner data is unavailable. Please retry." });
});
module.exports = router;
