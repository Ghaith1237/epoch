// Render account settings and submit only the fields needed for each action.

//
// ACCOUNT SETTINGS
// renderSettings()            - Loads account settings and connects the available controls.
// bindAccountForm()           - Submits account changes and reports the result.
// bindLeaderboardPreference() - Saves the user's choice about joining the rankings.
//

import { changeAccount, getAccount } from "./api.js";
import { exportPlanData } from "./planner.js";
import { confirmDeletion } from "./ui.js";

// Keep the checkbox in sync with the last preference confirmed by the server.
function bindLeaderboardPreference(container, enabled) {
  const toggle = container.querySelector("[data-leaderboard-toggle]");
  const status = container.querySelector("[data-leaderboard-status]");
  toggle.checked = enabled;
  toggle.onchange = async () => {
    toggle.disabled = true;
    status.textContent = "Saving preference…";
    try {
      const saved = await changeAccount("/leaderboard", "PATCH", { leaderboardEnabled: toggle.checked });
      enabled = saved.leaderboardEnabled;
      status.textContent = "Leaderboard preference saved.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      toggle.checked = enabled;
      toggle.disabled = false;
    }
  };
}

// Account forms keep errors beside the action and report only confirmed saves.
function bindAccountForm(form, path, method, saveMessage, onSaved, confirm = null) {
  const button = form.querySelector("button");
  const status = form.querySelector("[role=status]");
  form.onsubmit = async (event) => {
    event.preventDefault();
    // Read only the fields in this form. Account identity comes from the session.
    const values = Object.fromEntries(new FormData(form));
    button.disabled = true;
    status.textContent = "";
    try {
      if (confirm) {
        if (!(await confirm())) return;
        values.confirmed = true;
      }
      const account = await changeAccount(path, method, values);
      for (const field of form.querySelectorAll('input[type="password"]')) field.value = "";
      // Password changes and account deletion end the session before the redirect.
      if (account.redirect) {
        window.location.assign(account.redirect);
        return;
      }
      onSaved(account);
      status.textContent = saveMessage;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

// Appearance and presentation reuse the existing header and planner state.
export async function renderSettings(container, {
  activePlan, demoModeEnabled, setDemoMode, updateAccountName, notify,
}) {
  const currentPassword = '<label>Current password<input type="password" name="currentPassword" autocomplete="current-password" required></label>';
  const status = '<p role="status" class="settings-status"></p>';
  container.innerHTML = '<h1 class="hero">Settings</h1><p role="status">Loading account settings…</p>';
  try {
    // Load the current private settings so a refreshed page shows the saved choices.
    const account = await getAccount();
    if (!container.isConnected) return;
    container.innerHTML = '<h1 class="hero">Settings</h1>' +
      '<section class="card settings-section"><h2>Account</h2>' +
      '<form data-name><label>Registered name<input name="name" autocomplete="name" maxlength="80" required></label>' +
      '<button class="btn">Save name</button>' + status + '</form>' +
      '<form data-email><label>Email address<input type="email" name="email" autocomplete="email" maxlength="254" required></label>' +
      currentPassword + '<button class="btn">Save email</button>' + status + '</form>' +
      '<form data-password><h3>Change password</h3>' + currentPassword +
      '<label>New password<input type="password" name="password" autocomplete="new-password" minlength="8" required></label>' +
      '<label>Confirm new password<input type="password" name="confirmPassword" autocomplete="new-password" required></label>' +
      '<button class="btn">Change password</button>' + status + '</form></section>' +
      '<section class="card settings-section"><h2>Appearance</h2><button class="btn g" data-theme>Switch theme</button></section>' +
      '<section class="card settings-section"><h2>Data</h2><p>Download your active plan here or export an archived plan from History. Backup import is unavailable.</p>' +
      '<button class="btn" data-export>Export active plan</button></section>' +
      '<section class="card settings-section"><h2>Presentation</h2><p>Preview fully filled progress bars for your active plan. Your saved progress stays the same.</p>' +
      '<label class="demo-toggle"><input type="checkbox" data-demo> Demo Mode</label><p class="mu" data-demo-help></p></section>' +
      '<section class="card settings-section"><h2>Leaderboard</h2>' +
      '<label class="leaderboard-toggle"><input type="checkbox" data-leaderboard-toggle aria-describedby="leaderboard-sharing"> Appear on Leaderboard</label>' +
      '<p class="mu" id="leaderboard-sharing">Shares your registered display name, elapsed week totals, consistency and current streak with other signed-in users.</p>' +
      '<p role="status" class="settings-status" data-leaderboard-status></p></section>' +
      '<section class="card settings-section danger-section"><h2>Danger zone</h2><p>Permanently delete your account and every plan you own.</p>' +
      '<form data-delete>' + currentPassword + '<button class="btn danger-button">Delete Account</button>' + status + '</form></section>';

    const nameForm = container.querySelector("[data-name]");
    const emailForm = container.querySelector("[data-email]");
    nameForm.elements.name.value = account.name;
    emailForm.elements.email.value = account.email;
    bindLeaderboardPreference(container, account.leaderboardEnabled);
    bindAccountForm(nameForm, "/name", "PATCH", "Name saved.", (saved) => {
      nameForm.elements.name.value = saved.name;
      updateAccountName(saved.name);
    });
    bindAccountForm(emailForm, "/email", "PATCH", "Email saved.", (saved) => {
      emailForm.elements.email.value = saved.email;
    });
    bindAccountForm(container.querySelector("[data-password]"), "/password", "PATCH");
    bindAccountForm(container.querySelector("[data-delete]"), "", "DELETE", "", null,
      () => confirmDeletion("Delete your account?", "Your account and all its active and archived plans will be permanently deleted. This action cannot be undone.", "Delete Account"));

    container.querySelector("[data-theme]").onclick = () => document.getElementById("th").click();
    const exportButton = container.querySelector("[data-export]");
    exportButton.disabled = !activePlan;
    exportButton.onclick = async () => {
      try { await exportPlanData(activePlan.id); }
      catch (error) { notify(error.message); }
    };
    const demoToggle = container.querySelector("[data-demo]");
    demoToggle.checked = demoModeEnabled;
    demoToggle.disabled = !activePlan;
    if (!activePlan) container.querySelector("[data-demo-help]").textContent = "Create an active plan to use Demo Mode.";
    demoToggle.onchange = () => setDemoMode(demoToggle.checked);
  } catch (error) {
    container.querySelector("[role=status]").textContent = error.message;
  }
}
