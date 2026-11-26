// List the signed-in user's archives and fetch a full plan only when selected.
import { getHistory, getPlan } from "./api.js";
import { displayDate } from "./dates.mjs";
import { planningDate } from "./weekRules.mjs";
import { percentage } from "./progress.js";
import { escapeHtml } from "./ui.js";

export async function renderHistory(container, openPlan, returnHome, homeLabel, notify) {
  container.innerHTML = '<h1 class="hero">History</h1><button class="btn g" data-back></button><p role="status">Loading history…</p><div data-list></div>';
  const back = container.querySelector("[data-back]");
  back.textContent = homeLabel;
  back.onclick = returnHome;
  const status = container.querySelector("[role=status]");
  try {
    const plans = await getHistory();
    if (!container.isConnected) return;
    status.textContent = plans.length ? "" : "No previous plans yet. Finished plans will appear here.";
    container.querySelector("[data-list]").innerHTML = plans.map((plan) => `<section class="card">
      <h2>${escapeHtml(plan.name)}</h2><p>${displayDate(plan.startDate)} – ${displayDate(plan.endDate)}</p>
      <p class="mu">Archived ${displayDate(planningDate(new Date(plan.archivedAt)))} · ${percentage(plan.finished, plan.total)}% finished</p>
      <button class="btn" data-open="${plan.id}">Open Plan</button></section>`).join("");
    for (const button of container.querySelectorAll("[data-open]")) {
      button.onclick = async () => {
        try {
          const plan = await getPlan(button.dataset.open);
          if (container.isConnected) openPlan(plan);
        } catch (error) { notify(error.message); }
      };
    }
  } catch (error) { status.textContent = error.message; }
}
