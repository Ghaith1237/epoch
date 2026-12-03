// Mount the planner header and keep its tab, profile and theme controls in sync.

//
// PLANNER HEADER
// mountNavigation() - Connects the tabs, profile menu and theme switch.
// updateHeader()    - Highlights the current tab and updates the plan summary.
//

import { referenceDate } from "./weekRules.mjs";
import { calculateStreak, percentage, finishedWeekCount } from "./progress.js";

export const tabNames = ["dashboard", "plan", "week", "stats"];

// Theme icons and header controls
const sun = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const moon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

// Mount the header and bind controls after the plan or onboarding state is known.
export function mountNavigation(header, navigate, themeStorageKey, office) {
  header.innerHTML = `
    <span class="logo">Epoch</span><nav id="tabs" aria-label="Planner"><span id="pill"></span>
    ${tabNames.map((name) => `<button data-v="${name}">${name[0].toUpperCase() + name.slice(1)}</button>`).join("")}
    </nav><span class="meta" id="meta"></span><button class="ib" id="th" aria-label="Switch theme"></button>
    <div class="profile"><button class="ib" id="profile-button" aria-label="Profile" aria-expanded="false" aria-controls="profile-panel">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4 21a8 8 0 0 1 16 0"/></svg></button>
      <div id="profile-panel" hidden><strong></strong><button type="button" data-settings>Settings</button><button type="button" data-history>History</button>
      <button type="button" data-leaderboard>Leaderboard</button>
      <button type="submit" form="logout-form">Log out</button></div></div>`;
  for (const button of header.querySelectorAll("[data-v]")) {
    button.onclick = () => navigate(button.dataset.v);
  }
  const profileButton = header.querySelector("#profile-button");
  const panel = header.querySelector("#profile-panel");
  panel.querySelector("strong").textContent = document.body.dataset.userName;
  profileButton.onclick = () => showProfile(panel.hidden);
  // Each menu item closes the disclosure and restores keyboard focus before navigating.
  for (const view of ["settings", "history", "leaderboard"]) {
    panel.querySelector("[data-" + view + "]").onclick = () => {
      showProfile(false);
      profileButton.focus();
      navigate(view);
    };
  }
  panel.querySelector("[type=submit]").onclick = () => showProfile(false);

  // CSS follows the root theme attribute, and the office rebuilds its cached art.
  const themeButton = header.querySelector("#th");
  const root = document.documentElement;
  function updateThemeIcon() {
    themeButton.setAttribute("aria-label", root.dataset.theme === "light" ? "Switch to dark theme" : "Switch to light theme");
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

// Profile disclosure. Bind these once because reset can mount a new header.
function showProfile(open) {
  const panel = document.getElementById("profile-panel");
  if (!panel) return;
  panel.hidden = !open;
  document.getElementById("profile-button").setAttribute("aria-expanded", String(open));
}

document.addEventListener("click", (event) => {
  if (!event.target.closest(".profile")) showProfile(false);
});
document.addEventListener("keydown", (event) => {
  const panel = document.getElementById("profile-panel");
  if (event.key === "Escape" && panel && !panel.hidden) {
    showProfile(false);
    document.getElementById("profile-button").focus();
  }
});

// Keep the visible highlight and the accessible current-page state together.
export function updateHeader(header, activeView, currentPlan, demoModeEnabled) {
  const activeButton = header.querySelector(`[data-v="${activeView}"]`);
  if (!header.querySelector("#tabs")) return;
  for (const button of header.querySelectorAll("[data-v]")) {
    if (button === activeButton) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
    button.classList.toggle("on", button === activeButton);
  }
  // The pill follows the rendered tab's position, including when the header wraps.
  const indicator = header.querySelector("#pill");
  indicator.hidden = !activeButton;
  if (activeButton) {
    indicator.style.width = activeButton.offsetWidth + "px";
    indicator.style.transform = `translateX(${activeButton.offsetLeft}px)`;
  }
  const progress = demoModeEnabled ? 100 : percentage(finishedWeekCount(currentPlan.weeks), currentPlan.weeks.length);
  header.querySelector("#meta").textContent = `${calculateStreak(currentPlan, referenceDate(currentPlan))}-day streak · ${progress}% of plan`;
}
