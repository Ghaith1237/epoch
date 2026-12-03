// List the signed-in user's archives and fetch a full plan only when selected.

//
// PLAN HISTORY
// renderHistory() - Lists archived plans and lets the user open, export or delete one.
//

import { changePlan, getHistory, getPlan } from "./api.js";
import { displayDate } from "./dates.mjs";
import { planningDate } from "./weekRules.mjs";
import { percentage } from "./progress.js";
import { confirmDeletion, escapeHtml } from "./ui.js";
import { exportPlanData } from "./planner.js";

// Pull lightweight summaries first. The full owned document is fetched when selected.
export async function renderHistory(container, openPlan, returnHome, homeLabel, notify) {
  container.innerHTML = '<h1 class="hero">History</h1><button class="btn g" data-back></button><p role="status">Loading history…</p><div data-list></div>';
  const back = container.querySelector("[data-back]");
  back.textContent = homeLabel;
  back.onclick = returnHome;
  const status = container.querySelector("[role=status]");
  const emptyMessage = "No previous plans yet. Finished plans will appear here.";
  try {
    const plans = await getHistory();
    // The user may have switched tabs while the request was in flight.
    if (!container.isConnected) return;
    status.textContent = plans.length ? "" : emptyMessage;
    container.querySelector("[data-list]").innerHTML = plans.map((plan) => `<section class="card">
      <h2>${escapeHtml(plan.name)}</h2><p>${displayDate(plan.startDate)} – ${displayDate(plan.endDate)}</p>
      <p class="mu">Archived ${displayDate(planningDate(new Date(plan.archivedAt)))} · ${percentage(plan.finished, plan.total)}% finished</p>
      <div class="bar"><button class="btn" data-open>Open Plan</button>
      <button class="btn g" data-export>Export JSON</button>
      <button class="btn danger-button" data-delete>Delete Plan</button></div></section>`).join("");
    const cards = container.querySelectorAll("[data-list] section");
    for (const [index, plan] of plans.entries()) {
      const card = cards[index];
      const openButton = card.querySelector("[data-open]");
      openButton.onclick = async () => {
        try {
          const savedPlan = await getPlan(plan.id);
          if (card.isConnected && !openButton.disabled) openPlan(savedPlan);
        } catch (error) { notify(error.message); }
      };
      card.querySelector("[data-export]").onclick = async () => {
        try { await exportPlanData(plan.id); }
        catch (error) { notify(error.message); }
      };
      // Remove the row only after the server confirms the targeted archive deletion.
      const deleteButton = card.querySelector("[data-delete]");
      deleteButton.onclick = async () => {
        const confirmed = await confirmDeletion('Delete "' + plan.name + '"?',
          "Its historical tasks, hours and progress will be permanently lost. This action cannot be undone.", "Delete Plan");
        if (!confirmed || !card.isConnected) return;
        deleteButton.disabled = true;
        openButton.disabled = true;
        try {
          await changePlan(plan.id, "", "DELETE");
          card.remove();
          if (!container.querySelector("[data-list] section")) status.textContent = emptyMessage;
          notify("Archived plan deleted.");
        } catch (error) { notify(error.message); }
        finally {
          deleteButton.disabled = false;
          openButton.disabled = false;
        }
      };
    }
  } catch (error) { status.textContent = error.message; }
}
