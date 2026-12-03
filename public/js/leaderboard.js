// Show the shared rankings and explain how to participate.

//
// RANKINGS
// renderLeaderboard() - Loads the leaderboard and shows how to join.
// renderRankings()    - Displays the ranked entries.
//

import { getAccount, getLeaderboard } from "./api.js";

// Load shared results and the caller's own consent preference for the eligibility hint.
export async function renderLeaderboard(container, openSettings, returnToPlanner) {
  container.innerHTML = '<h1 class="hero">Leaderboard</h1>' +
    '<section class="card leaderboard-card"><p>Consistency is the share of elapsed weeks you finished. A week counts after its scheduled end.</p>' +
    '<p class="mu">Rankings reflect how closely participants followed their own plans. Effort is self-reported.</p>' +
    '<p role="status" data-ranking-status>Loading leaderboard…</p><div data-rankings></div>' +
    '<div class="bar"><button class="btn g" data-leaderboard-settings>Leaderboard settings</button>' +
    '<button class="btn g" data-leaderboard-back>Back to planner</button></div></section>';
  container.querySelector("[data-leaderboard-settings]").onclick = openSettings;
  container.querySelector("[data-leaderboard-back]").onclick = returnToPlanner;

  const status = container.querySelector("[data-ranking-status]");
  try {
    const [entries, account] = await Promise.all([getLeaderboard(), getAccount()]);
    if (!container.isConnected) return;
    status.textContent = "";
    if (!entries.length) status.textContent = "No eligible participants yet.";
    // An opted-in account without a row still needs an eligible active plan.
    if (account.leaderboardEnabled && !entries.some((entry) => entry.isCurrentUser)) {
      const eligibility = document.createElement("p");
      eligibility.className = "mu";
      eligibility.textContent = "Your ranking will appear once you have an active plan with at least one elapsed week.";
      status.after(eligibility);
    }
    if (entries.length) renderRankings(container.querySelector("[data-rankings]"), entries);
  } catch (error) {
    status.textContent = error.message;
  }
}

// Names are account input, so render them as text with no links to private plans.
function renderRankings(container, entries) {
  container.innerHTML = '<table class="leaderboard-table" aria-label="Weekly consistency rankings">' +
    '<thead><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col">Weeks finished</th>' +
    '<th scope="col">Consistency</th><th scope="col">Streak</th></tr></thead><tbody></tbody></table>';
  const body = container.querySelector("tbody");
  for (const [index, entry] of entries.entries()) {
    const row = body.insertRow();
    row.classList.toggle("leaderboard-current", entry.isCurrentUser);
    const name = entry.isCurrentUser ? entry.name + " (you)" : entry.name;
    const columns = [
      index + 1, name, entry.finishedWeeks + "/" + entry.elapsedWeeks,
      entry.consistency + "%", entry.streak + "d",
    ];
    for (const value of columns) row.insertCell().textContent = value;
  }
}
