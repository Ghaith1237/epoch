// Rank consenting accounts using only genuine progress from their active plans.

//
// compareEntries() - Ranks participants by exact consistency,
//                    finished weeks, then alphabetical name.
//
// GET /api/leaderboard
// - Requires an authenticated session.
// - Filters accounts that opted into participation.
// - Maps active plans by owner ID.
// - Calculates elapsed weeks, consistency and streaks.
// - Returns sorted entries containing only permitted information.
//

const express = require("express");
const { requireLogin } = require("../auth");
const { readUsers } = require("../utils/users");
const { readPlans } = require("../utils/plans");
const { planningDate } = require("../public/js/weekRules.mjs");
const {
  calculateStreak,
  elapsedWeeks,
  finishedWeekCount,
} = require("../public/js/progressRules.mjs");

const router = express.Router();

// Compare fractions by cross-multiplying so equally rounded scores rank correctly.
function compareEntries(first, second) {
  const difference =
    second.finishedWeeks * first.elapsedWeeks -
    first.finishedWeeks * second.elapsedWeeks;
  if (difference) return difference;
  if (first.finishedWeeks !== second.finishedWeeks)
    return second.finishedWeeks - first.finishedWeeks;
  return first.name.localeCompare(second.name, "en");
}

// Recalculate on each signed-in request so opt-outs and edits take effect on the next read.
router.get(
  "/",
  (request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  },
  requireLogin,
  (request, response) => {
    const participants = readUsers().filter(
      (account) => account.leaderboardEnabled === true,
    );
    const activePlans = new Map();
    for (const plan of readPlans()) {
      if (plan.status === "active") activePlans.set(plan.ownerId, plan);
    }

    // Capture the Toronto date once so every participant has the same cutoff.
    const today = planningDate();
    const entries = [];
    for (const account of participants) {
      const plan = activePlans.get(account.id);
      if (!plan) continue;
      const weeks = elapsedWeeks(plan.weeks, today);
      if (!weeks.length) continue;
      // The numerator and denominator cover the same elapsed period in the active plan.
      const finishedWeeks = finishedWeekCount(weeks);

      // Build a new object with only the fields participants agreed to share.
      entries.push({
        name: account.name,
        consistency: Math.round((100 * finishedWeeks) / weeks.length),
        finishedWeeks,
        elapsedWeeks: weeks.length,
        streak: calculateStreak(plan, today),
        isCurrentUser: account.id === request.session.userId,
      });
    }
    response.json(entries.sort(compareEntries));
  },
);

module.exports = router;
