// Coordinate the signed-in planner, onboarding, storage and office.

//
// STORAGE AND STATE
// readStorage()      - Safely reads browser localStorage.
// viewedPlan()       - Returns archived or active plan.
//
// SAVING AND SYNCHRONIZATION
// save()             - Queues API modifications and updates
//                      state using confirmed server data.
// refreshAfterSave() - Refreshes UI while preserving drafts,
//                      focus and unfinished input.
//
// PLAN AND VIEW MANAGEMENT
// openPlan()         - Opens an active or archived plan.
// resetViewState()   - Resets temporary interface selections.
// initialWeek()      - Finds the appropriate starting week.
//
// NAVIGATION
// navigate()         - Changes the current view and renders.
// updateNavigation() - Updates the navigation header.
//
// RENDERING AND STARTUP
// render()           - Selects and renders the appropriate view.
// initialize()       - Loads the active plan from the backend
//                      and handles loading or connection errors.
//

import { getActivePlan, changePlan } from "./api.js";
import { referenceDate } from "./weekRules.mjs";
import { renderHistory } from "./history.js";
import { renderLeaderboard } from "./leaderboard.js";
import { createOffice } from "./office.js";
import { renderOnboarding } from "./onboarding.js";
import { getToday, weekIndexForDate } from "./planner.js";
import { renderDashboard } from "./dashboard.js";
import { mountNavigation, updateHeader, tabNames } from "./navigation.js";
import { renderStats } from "./stats.js";
import {
  animateStatus,
  animateView,
  initializeEffects,
  showToast,
} from "./ui.js";
import { renderSettings } from "./settings.js";
import { renderPlan, renderStatus, renderWeek } from "./views.js";

// -- Account-scoped browser storage --
const { userId } = document.body.dataset;
const planStorageKey = `aura-planner-v2:${userId}`;
const legacyStorageKey = `aura-planner-v1:${userId}`;
const themeStorageKey = `aura-theme:${userId}`;
const main = document.getElementById("main");
const header = document.getElementById("top");
const pills = document.getElementById("pills");

// Legacy browser plans are read for export only. Active edits go through the API.
function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let activePlan = null;
let archivedPlan = null;
// Demo state lives only in this page and changes only how progress is drawn.
let demoModeEnabled = false;

// Browsing an archive never replaces the editable active plan.
function viewedPlan() {
  return archivedPlan || activePlan;
}
let activeView = "dashboard";
// View selections and unfinished input context are local to this page.
const state = {
  weekIndex: 0,
  monthOffset: 0,
  selectedGoalId: "",
  openArcs: new Map(),
};

const savedTheme = readStorage(themeStorageKey);
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
initializeEffects();

// Supply the current view's goals when the office syncs. Archives display labels without live desk hours.
const office = createOffice(document.getElementById("arena"), () => {
  const currentPlan = viewedPlan();
  if (!currentPlan) return [];
  const day = archivedPlan ? null : getToday(currentPlan).day;
  return currentPlan.goals.map((goal) => ({
    ...goal,
    hours: day?.hours[goal.id] || 0,
  }));
});

// -- Saving and restoring the view --
// Serialize edits in event order. Each request changes only its named records.
let pending = Promise.resolve();
let queuedEdits = 0;
function save(path, method, data, message, onSuccess) {
  if (archivedPlan || !activePlan) return Promise.resolve();
  const planId = activePlan.id;
  // Count queued requests so rapid edits trigger one final view refresh.
  queuedEdits++;
  pending = pending.then(async () => {
    try {
      if (activePlan?.id !== planId) return;
      const confirmed = await changePlan(planId, path, method, data);
      // Replace the local snapshot only with confirmed server data. Archive and delete free the active slot.
      activePlan = confirmed?.status === "active" ? confirmed : null;
      if (!activePlan) {
        demoModeEnabled = false;
        if (!archivedPlan && renderers[activeView]) activeView = "dashboard";
      }
      onSuccess?.(confirmed);
      if (message) showToast(message);
    } catch (error) {
      showToast(error.message);
    } finally {
      queuedEdits--;
      if (queuedEdits === 0) {
        if (!activePlan) render();
        else if (!archivedPlan && renderers[activeView]) refreshAfterSave();
      }
    }
  });
  return pending;
}

// Keep unfinished task text and the caret when a save refreshes the current view.
function refreshAfterSave() {
  // A response may arrive while the user is editing a different number or
  // goal name. Let its normal change/blur handler finish before rebuilding it.
  const focused = document.activeElement;
  const otherControls = "select, [contenteditable], input:not(.add input)";
  const focusIndex = Array.from(main.querySelectorAll(otherControls)).indexOf(
    focused,
  );
  if (
    activePlan &&
    focusIndex >= 0 &&
    (focused.isContentEditable ||
      (focused.matches("input") && focused.value !== focused.defaultValue))
  ) {
    focused.addEventListener(
      "blur",
      () => {
        setTimeout(() => {
          if (focused.isConnected && queuedEdits === 0) refreshAfterSave();
        }, 0);
      },
      { once: true },
    );
    updateNavigation();
    renderStatus(pills, activePlan);
    office.sync();
    return;
  }
  // Save draft text and caret positions before replacing DOM nodes.
  const editors = Array.from(main.querySelectorAll(".add input"));
  const drafts = editors.map((field) => ({
    text: field.value,
    goal: field.closest(".add").querySelector("select").value,
    focused: field === document.activeElement,
    start: field.selectionStart,
    end: field.selectionEnd,
  }));
  // Restore focus on the matching replacement controls without scrolling.
  render();
  if (focusIndex >= 0)
    main
      .querySelectorAll(otherControls)
      [focusIndex]?.focus({ preventScroll: true });
  main.querySelectorAll(".add input").forEach((field, index) => {
    const draft = drafts[index];
    if (!draft) return;
    field.value = draft.text;
    field.closest(".add").querySelector("select").value = draft.goal;
    if (draft.focused) {
      field.focus({ preventScroll: true });
      field.setSelectionRange(draft.start, draft.end);
    }
  });
}

// Choose the plan shown by the planner. An archive never takes over the editable slot.
function openPlan(plan) {
  archivedPlan = plan?.status === "archived" ? plan : null;
  if (archivedPlan || plan?.id !== activePlan?.id) demoModeEnabled = false;
  if (!archivedPlan) activePlan = plan;
  resetViewState(plan);
  navigate("dashboard");
}

// A week index or open arc belongs to the plan it came from.
function resetViewState(plan) {
  state.weekIndex = plan ? initialWeek(plan) : 0;
  state.monthOffset = 0;
  state.selectedGoalId = "";
  state.openArcs.clear();
}

// Start on the reference date's week, or the nearest endpoint for past and future plans.
function initialWeek(plan) {
  const date = referenceDate(plan);
  const index = weekIndexForDate(plan, date);
  if (index >= 0) return index;
  return date < plan.startDate ? 0 : plan.weeks.length - 1;
}

// -- Navigation and theme controls --
const renderers = {
  dashboard: renderDashboard,
  plan: renderPlan,
  week: renderWeek,
  stats: renderStats,
};

// Clear archive-only selections when entering account Settings or the History list.
function navigate(view) {
  if (archivedPlan && (view === "history" || view === "settings")) {
    archivedPlan = null;
    resetViewState(activePlan);
  }
  activeView = view;
  window.scrollTo({ top: 0 });
  render();
}

function updateNavigation() {
  if (viewedPlan())
    updateHeader(
      header,
      activeView,
      viewedPlan(),
      demoModeEnabled && activeView !== "leaderboard",
    );
}
addEventListener("resize", updateNavigation);

addEventListener("keydown", (event) => {
  if (
    !viewedPlan() ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.target.closest?.("input,select,textarea,[contenteditable]")
  )
    return;
  if (/^[1-4]$/.test(event.key)) navigate(tabNames[Number(event.key) - 1]);
});

// -- View rendering --
// Render onboarding or the selected planner view.
function render() {
  // Rebuild the header only when the available planner tabs change.
  const currentPlan = viewedPlan();
  if (
    !header.querySelector("#profile-button") ||
    Boolean(header.querySelector("#tabs")) !== Boolean(currentPlan)
  ) {
    mountNavigation(header, navigate, themeStorageKey, office);
    if (!currentPlan) header.querySelector("#tabs").remove();
    header.classList.toggle("without-plan", !currentPlan);
  }
  // Mount a fresh subtree so handlers from the old tab do not keep running.
  main.innerHTML = '<div class="v"></div>';
  const container = main.firstElementChild;
  if (
    !currentPlan ||
    archivedPlan ||
    activeView === "history" ||
    activeView === "leaderboard"
  ) {
    pills.replaceChildren();
    delete pills.dataset.status;
  }
  office.sync();
  const homeLabel = activePlan ? "Back to active plan" : "Back to onboarding";
  const demoBadge = document.getElementById("demo-indicator");
  demoBadge.hidden = !demoModeEnabled || activeView === "leaderboard";
  if (activeView === "settings") {
    updateNavigation();
    renderSettings(container, {
      activePlan,
      demoModeEnabled,
      notify: showToast,
      setDemoMode(enabled) {
        demoModeEnabled = Boolean(activePlan && !archivedPlan && enabled);
        demoBadge.hidden = !demoModeEnabled;
        updateNavigation();
      },
      updateAccountName(name) {
        document.body.dataset.userName = name;
        header.querySelector("#profile-panel strong").textContent = name;
      },
    });
    return;
  }
  // Wait for a queued archive or delete request before loading the list.
  if (activeView === "history") {
    updateNavigation();
    pending.then(() => {
      if (container.isConnected)
        renderHistory(
          container,
          openPlan,
          () => openPlan(activePlan),
          activePlan ? "Back to active plan" : "Back to onboarding",
          showToast,
        );
    });
    return;
  }
  if (activeView === "leaderboard") {
    updateNavigation();
    // Wait for any local plan edit so opening the board shows its confirmed result.
    pending.then(() => {
      if (container.isConnected)
        renderLeaderboard(
          container,
          () => navigate("settings"),
          () => navigate("dashboard"),
        );
    });
    return;
  }
  if (!currentPlan) {
    renderOnboarding(container, {
      legacyBackup:
        readStorage(planStorageKey) || readStorage(legacyStorageKey),
      onPlan: openPlan,
    });
    return;
  }
  if (archivedPlan) {
    container.insertAdjacentHTML(
      "beforebegin",
      `<div class="bar archive-banner"><b>Archived · Read-only</b>
      <button class="btn g" data-home>${homeLabel}</button><button class="btn g" data-history>Back to History</button></div>`,
    );
    main.querySelector("[data-home]").onclick = () => openPlan(activePlan);
    main.querySelector("[data-history]").onclick = () => navigate("history");
  }
  renderers[activeView](container, {
    plan: currentPlan,
    state,
    save,
    render,
    navigate,
    notify: showToast,
    demoModeEnabled,
  });
  updateNavigation();
  if (!archivedPlan && renderStatus(pills, currentPlan)) animateStatus(pills);
  animateView(container);
}

// Only a successful empty response opens onboarding.
async function initialize() {
  main.innerHTML =
    '<section class="card" role="status">Loading your plan…</section>';
  try {
    const plan = await getActivePlan();
    if (plan) openPlan(plan);
    else render();
  } catch (error) {
    main.innerHTML =
      '<section class="card"><p role="alert"></p><button class="btn">Retry</button> <a href="/login">Sign in</a></section>';
    main.querySelector("p").textContent = error.message;
    main.querySelector("button").onclick = initialize;
  }
}
initialize();
document.fonts?.ready.then(updateNavigation);
