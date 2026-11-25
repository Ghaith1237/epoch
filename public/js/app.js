// Coordinate the signed-in planner, onboarding, storage and office.
import { getActivePlan, changePlan } from "./api.js";
import { todayDate } from "./dates.mjs";
import { createOffice } from "./office.js";
import { renderOnboarding } from "./onboarding.js";
import { getToday, weekIndexForDate } from "./planner.js";
import { renderDashboard } from "./dashboard.js";
import { mountNavigation, updateHeader, tabNames } from "./navigation.js";
import { renderStats } from "./stats.js";
import { animateStatus, animateView, initializeEffects, showToast } from "./ui.js";
import { renderPlan, renderSettings, renderStatus, renderWeek } from "./views.js";

// Account-scoped browser storage
const { userId } = document.body.dataset;
const planStorageKey = `aura-planner-v2:${userId}`;
const legacyStorageKey = `aura-planner-v1:${userId}`;
const themeStorageKey = `aura-theme:${userId}`;
const main = document.getElementById("main");
const header = document.getElementById("top");
const pills = document.getElementById("pills");

function readStorage(key) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

let currentPlan = null;
let activeView = "dashboard";
const state = {
  weekIndex: 0, monthOffset: 0, selectedGoalId: "", openArcs: new Map(),
};

const savedTheme = readStorage(themeStorageKey);
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
initializeEffects();

const office = createOffice(document.getElementById("arena"), () => {
  if (!currentPlan) return [];
  const { day } = getToday(currentPlan);
  return currentPlan.goals.map((goal) => ({ ...goal, hours: day?.hours[goal.id] || 0 }));
});

// Serialize edits in event order. Each request changes only its named records.
let pending = Promise.resolve();
let queuedEdits = 0;
function save(path, method, data, message, onSuccess) {
  const planId = currentPlan.id;
  queuedEdits++;
  pending = pending.then(async () => {
    try {
      if (currentPlan?.id !== planId) return;
      currentPlan = await changePlan(planId, path, method, data);
      onSuccess?.(currentPlan);
      if (message) showToast(message);
    } catch (error) {
      showToast(error.message);
    } finally {
      queuedEdits--;
      if (queuedEdits === 0) refreshAfterSave();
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
  const focusIndex = Array.from(main.querySelectorAll(otherControls)).indexOf(focused);
  if (currentPlan && focusIndex >= 0 &&
      (focused.isContentEditable || (focused.matches("input") && focused.value !== focused.defaultValue))) {
    focused.addEventListener("blur", () => {
      setTimeout(() => {
        if (focused.isConnected && queuedEdits === 0) refreshAfterSave();
      }, 0);
    }, { once: true });
    updateNavigation();
    renderStatus(pills, currentPlan);
    office.sync();
    return;
  }
  const editors = Array.from(main.querySelectorAll(".add input"));
  const drafts = editors.map((field) => ({
    text: field.value, goal: field.closest(".add").querySelector("select").value,
    focused: field === document.activeElement, start: field.selectionStart, end: field.selectionEnd,
  }));
  render();
  if (focusIndex >= 0) main.querySelectorAll(otherControls)[focusIndex]?.focus({ preventScroll: true });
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

function openPlan(plan) {
  currentPlan = plan;
  state.weekIndex = initialWeek();
  state.monthOffset = 0;
  state.selectedGoalId = "";
  state.openArcs.clear();
  navigate("dashboard");
}

function resetPlan() {
  save("", "DELETE");
}

function initialWeek() {
  const index = weekIndexForDate(currentPlan);
  if (index >= 0) return index;
  return todayDate() < currentPlan.startDate ? 0 : currentPlan.weeks.length - 1;
}

// Navigation and theme controls
const renderers = { dashboard: renderDashboard, plan: renderPlan, week: renderWeek, stats: renderStats, settings: renderSettings };

function navigate(view) {
  activeView = view;
  window.scrollTo({ top: 0 });
  render();
}

function updateNavigation() {
  if (currentPlan) updateHeader(header, activeView, currentPlan);
}
addEventListener("resize", updateNavigation);

addEventListener("keydown", (event) => {
  if (!currentPlan || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest?.("input,select,textarea,[contenteditable]")) return;
  if (/^[1-4]$/.test(event.key)) navigate(tabNames[Number(event.key) - 1]);
});

// Render onboarding or the selected planner view.
function render() {
  if (!currentPlan) {
    header.replaceChildren();
    pills.replaceChildren();
    delete pills.dataset.status;
    office.sync();
    renderOnboarding(main, {
      legacyBackup: readStorage(planStorageKey) || readStorage(legacyStorageKey),
      onPlan: openPlan,
    });
    return;
  }
  if (!header.querySelector("#tabs")) mountNavigation(header, navigate, themeStorageKey, office);
  main.innerHTML = '<div class="v"></div>';
  const container = main.firstElementChild;
  renderers[activeView](container, {
    plan: currentPlan, state, save, render, navigate, notify: showToast, resetPlan,
  });
  updateNavigation();
  if (renderStatus(pills, currentPlan)) animateStatus(pills);
  office.sync();
  animateView(container);
}

// Only a successful empty response opens onboarding.
async function initialize() {
  main.innerHTML = '<section class="card" role="status">Loading your plan…</section>';
  try {
    const plan = await getActivePlan();
    if (plan) openPlan(plan);
    else render();
  } catch (error) {
    main.innerHTML = '<section class="card"><p role="alert"></p><button class="btn">Retry</button> <a href="/login">Sign in</a></section>';
    main.querySelector("p").textContent = error.message;
    main.querySelector("button").onclick = initialize;
  }
}
initialize();
document.fonts?.ready.then(updateNavigation);
