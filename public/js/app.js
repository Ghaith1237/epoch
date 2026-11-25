// Coordinate the signed-in planner, onboarding, storage and office.
import { todayDate } from "./dates.mjs";
import { createOffice } from "./office.js";
import { renderOnboarding } from "./onboarding.js";
import { getToday, isPlanBackup, weekIndexForDate } from "./planner.js";
import { calculateStreak, calculateTaskProgress, weekTasks } from "./progress.js";
import { renderStats } from "./stats.js";
import { animateStatus, animateView, initializeEffects, showToast } from "./ui.js";
import { renderPlan, renderSettings, renderStatus, renderToday, renderWeek } from "./views.js";

// Account-scoped browser storage
const { userId, csrfToken } = document.body.dataset;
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

function loadPlan() {
  try {
    const plan = JSON.parse(readStorage(planStorageKey));
    if (isPlanBackup(plan) && plan.ownerId === userId) return plan;
  } catch {
    showToast("The saved plan could not be read.");
  }
  return null;
}

let currentPlan = loadPlan();
let activeView = "plan";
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

function save(message) {
  try {
    localStorage.setItem(planStorageKey, JSON.stringify(currentPlan));
  } catch {
    showToast("Browser storage unavailable. Export a backup to keep your plan.");
    return;
  }
  if (message) showToast(message);
  office.sync();
}

// Keep storage ownership tied to the signed-in account when importing backups.
function openPlan(plan, message) {
  if (!isPlanBackup(plan)) throw new Error("Choose a valid Phase 3 Aura backup.");
  currentPlan = { ...plan, ownerId: userId };
  state.weekIndex = initialWeek();
  state.monthOffset = 0;
  state.selectedGoalId = "";
  state.openArcs.clear();
  save(message);
  navigate("plan");
}

async function importBackup(file) {
  let backup;
  try { backup = JSON.parse(await file.text()); }
  catch { throw new Error("Choose a valid Phase 3 Aura backup."); }
  openPlan(backup, "Backup imported");
}

function resetPlan() {
  try {
    localStorage.removeItem(planStorageKey);
  } catch {
    showToast("Aura could not remove the plan from browser storage.");
    return;
  }
  currentPlan = null;
  navigate("plan");
}

function initialWeek() {
  const index = weekIndexForDate(currentPlan);
  if (index >= 0) return index;
  return todayDate() < currentPlan.startDate ? 0 : currentPlan.weeks.length - 1;
}

// Navigation and theme controls
const tabNames = ["plan", "week", "today", "stats", "settings"];
const renderers = { plan: renderPlan, week: renderWeek, today: renderToday, stats: renderStats, settings: renderSettings };
const sun = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const moon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function navigate(view) {
  activeView = view;
  window.scrollTo({ top: 0 });
  render();
}

function mountNavigation() {
  header.innerHTML = `
    <span class="logo">aura</span><div id="tabs"><span id="pill"></span>
    ${tabNames.map((name) => `<button data-v="${name}">${name[0].toUpperCase() + name.slice(1)}</button>`).join("")}
    </div><span class="meta" id="meta"></span><button class="ib" id="th" aria-label="Switch theme"></button>`;
  for (const button of header.querySelectorAll("[data-v]")) {
    button.onclick = () => navigate(button.dataset.v);
  }
  const themeButton = header.querySelector("#th");
  const root = document.documentElement;
  function updateThemeIcon() {
    themeButton.innerHTML = root.dataset.theme === "light" ? sun : moon;
  }
  updateThemeIcon();
  themeButton.onclick = () => {
    const theme = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = theme;
    try { localStorage.setItem(themeStorageKey, theme); } catch { /* Theme still applies this visit. */ }
    updateThemeIcon();
    office.refresh();
  };
}

function updateNavigation() {
  const activeButton = header.querySelector(`[data-v="${activeView}"]`);
  if (!activeButton) return;
  for (const button of header.querySelectorAll("[data-v]")) {
    button.classList.toggle("on", button === activeButton);
  }
  const indicator = header.querySelector("#pill");
  indicator.style.width = activeButton.offsetWidth + "px";
  indicator.style.transform = `translateX(${activeButton.offsetLeft}px)`;
  const progress = calculateTaskProgress(currentPlan.weeks.flatMap(weekTasks));
  header.querySelector("#meta").textContent = `${calculateStreak(currentPlan.activity)}-day streak · ${progress}% of plan`;
}

addEventListener("keydown", (event) => {
  if (!currentPlan || event.metaKey || event.ctrlKey || event.altKey ||
      event.target.closest?.("input,select,textarea,[contenteditable]")) return;
  if (/^[1-5]$/.test(event.key)) navigate(tabNames[Number(event.key) - 1]);
});

// Render onboarding or the selected planner view.
function render() {
  if (!currentPlan) {
    header.replaceChildren();
    pills.replaceChildren();
    delete pills.dataset.status;
    office.sync();
    renderOnboarding(main, {
      csrfToken, legacyBackup: readStorage(legacyStorageKey), onImport: importBackup,
      onPlan: (plan) => openPlan(plan, "Plan generated"),
    });
    return;
  }
  if (!header.querySelector("#tabs")) mountNavigation();
  main.innerHTML = '<div class="v"></div>';
  const container = main.firstElementChild;
  renderers[activeView](container, {
    plan: currentPlan, state, save, render, navigate, notify: showToast, importBackup, resetPlan,
  });
  updateNavigation();
  if (renderStatus(pills, currentPlan)) animateStatus(pills);
  office.sync();
  animateView(container);
}

if (currentPlan) state.weekIndex = initialWeek();
render();
document.fonts?.ready.then(updateNavigation);
