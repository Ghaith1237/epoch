// The onboarding form collects plan settings and sends them to Express.
import { addDays, displayDate, isCalendarDate, todayDate } from "./dates.mjs";
import { downloadBackup } from "./planner.js";
import { escapeHtml } from "./ui.js";

// Put remainder weeks into the first arcs, keeping the difference at most one.
export function distributeWeeks(weeks, arcCount) {
  const minimum = Math.floor(weeks / arcCount);
  const remainder = weeks % arcCount;
  return Array.from({ length: arcCount }, (_, index) => minimum + (index < remainder ? 1 : 0));
}

export function renderOnboarding(container, { csrfToken, onPlan, legacyBackup, onImport }) {
  container.innerHTML = `
    <section class="card onboarding">
      <h1 class="hero">Build your plan.</h1>
      <form id="onboarding-form">
        <div class="onboarding-fields">
          <label>Plan name<input name="name" required maxlength="80"></label>
          <label>Start date<input name="startDate" type="date" required value="${todayDate()}"></label>
          <label>Duration in weeks<input name="durationWeeks" type="number" required min="1" max="104" value="12"></label>
        </div>
        <p class="mu" data-end-date aria-live="polite"></p>
        <fieldset><legend>Goals</legend>
          <div data-goals></div><button class="btn g" type="button" data-add-goal>Add goal</button>
        </fieldset>
        <fieldset><legend>Arcs</legend>
          <label>Number of arcs<input name="arcCount" type="number" required min="1" max="12" value="1"></label>
          <div data-arcs></div>
          <p class="mu" data-allocation aria-live="polite"></p>
        </fieldset>
        <p class="warn onboarding-error" role="alert" hidden></p>
        <button class="btn" type="submit">Generate plan</button>
      </form>
      <div class="bar onboarding-backup">
        <label class="btn g" for="onboarding-backup">Import backup</label>
        <input type="file" id="onboarding-backup" accept=".json">
        ${legacyBackup ? '<button class="btn g" type="button" data-download-legacy>Download previous plan backup</button>' : ""}
      </div>
      ${legacyBackup ? '<p class="mu">Your previous plan is preserved separately. This version imports Phase 3 backups.</p>' : ""}
    </section>`;
  const form = container.querySelector("form");
  const goals = form.querySelector("[data-goals]");
  const arcs = form.querySelector("[data-arcs]");
  const addGoal = form.querySelector("[data-add-goal]");
  const arcCount = form.elements.arcCount;
  const error = form.querySelector("[role=alert]");
  const submit = form.querySelector("[type=submit]");

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  function updateGoalControls() {
    const rows = Array.from(goals.children);
    rows.forEach((row, index) => {
      row.querySelector("span").textContent = `Goal ${index + 1}`;
      row.querySelector("button").disabled = rows.length === 1;
    });
    addGoal.disabled = rows.length >= 20;
  }

  function appendGoal(focus = false) {
    if (goals.children.length >= 20) return;
    const row = document.createElement("div");
    row.className = "onboarding-row";
    row.innerHTML = '<label><span></span><input name="goal" required maxlength="80"></label><button class="btn g" type="button">Remove</button>';
    goals.append(row);
    row.querySelector("button").onclick = () => {
      if (goals.children.length > 1) row.remove();
      updateGoalControls();
      addGoal.focus();
    };
    updateGoalControls();
    if (focus) row.querySelector("input").focus();
  }

  // Rebalance only when the plan duration or arc count changes. Preserve names.
  function rebuildArcs() {
    const weeks = form.elements.durationWeeks.valueAsNumber;
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 104) return;
    arcCount.max = weeks;
    if (arcCount.valueAsNumber > weeks) arcCount.value = weeks;
    const count = arcCount.valueAsNumber;
    if (!Number.isInteger(count) || count < 1) return;
    const names = Array.from(arcs.querySelectorAll("[name=arcName]"), (input) => input.value);
    arcs.innerHTML = distributeWeeks(weeks, count).map((duration, index) => `
      <div class="onboarding-row">
        <label>Arc ${index + 1} name<input name="arcName" required maxlength="80"
          value="${escapeHtml(names[index] ?? `Arc ${index + 1}`)}"></label>
        <label>Weeks<input name="arcWeeks" type="number" min="1" max="${weeks}" required value="${duration}"></label>
      </div>`).join("");
  }

  function updatePreview() {
    const weeks = form.elements.durationWeeks.valueAsNumber;
    const start = form.elements.startDate.value;
    let end = "";
    if (Number.isInteger(weeks) && weeks >= 1 && weeks <= 104 && isCalendarDate(start)) {
      end = addDays(start, weeks * 7 - 1);
    }
    form.querySelector("[data-end-date]").textContent = isCalendarDate(end)
      ? `Last included day: ${displayDate(end)}` : "Choose a valid date and duration.";
    const allocations = Array.from(arcs.querySelectorAll("[name=arcWeeks]"));
    const allocated = allocations.reduce((sum, input) => sum + (input.valueAsNumber || 0), 0);
    const remaining = (weeks || 0) - allocated;
    const allocation = remaining < 0 ? `${-remaining} over` : `${remaining} remaining`;
    form.querySelector("[data-allocation]").textContent = `${allocated} weeks allocated · ${allocation}`;
    submit.disabled = !isCalendarDate(end) || remaining !== 0 ||
      allocations.length !== arcCount.valueAsNumber || allocations.some((input) => !input.validity.valid);
  }

  addGoal.onclick = () => appendGoal(true);
  form.addEventListener("input", (event) => {
    if (event.target.name === "durationWeeks" || event.target === arcCount) rebuildArcs();
    updatePreview();
  });
  appendGoal();
  rebuildArcs();
  updatePreview();

  container.querySelector("[data-download-legacy]")?.addEventListener("click", () => {
    downloadBackup(legacyBackup, "aura-phase-2-backup.json");
  });
  container.querySelector("[type=file]").onchange = async (event) => {
    try {
      if (event.target.files[0]) await onImport(event.target.files[0]);
    } catch (failure) {
      showError(failure.message);
      event.target.value = "";
    }
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    showError("");
    submit.disabled = true;
    const goalNames = Array.from(goals.querySelectorAll("input"), (input) => input.value.trim());
    const settings = {
      name: form.elements.name.value,
      startDate: form.elements.startDate.value,
      durationWeeks: form.elements.durationWeeks.valueAsNumber,
      goals: goalNames,
      arcs: Array.from(arcs.children, (row) => ({
        name: row.querySelector("[name=arcName]").value,
        durationWeeks: row.querySelector("[name=arcWeeks]").valueAsNumber,
      })),
    };
    try {
      if (new Set(goalNames.map((name) => name.toLowerCase())).size !== goalNames.length) {
        throw new Error("Goal names must be different.");
      }
      const response = await fetch("/api/plans/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify(settings),
      });
      if (response.redirected) throw new Error("Your session expired. Sign in again to generate a plan.");
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Aura could not generate your plan. Please try again.");
      onPlan(result);
    } catch (failure) {
      showError(failure.message);
    } finally {
      updatePreview();
    }
  };
}
