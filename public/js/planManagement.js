// Bind the compact Plan editor to targeted server changes.

//
// PLAN CHANGES
// mountPlanEditor() - Connects the plan editor to its save, archive and delete actions.
//

import { availableTransfers } from "./weekRules.mjs";
import { confirmDeletion, escapeHtml } from "./ui.js";

function nameField(label, name) {
  return `<label>${label}<input name="name" value="${escapeHtml(name)}" maxlength="80" required></label>`;
}

// Keep each form tied to one API operation so unrelated plan fields cannot be overwritten.
export function mountPlanEditor(container, plan, save) {
  const editor = document.createElement("details");
  editor.className = "card plan-editor";
  const choices = availableTransfers(plan);
  const transferOptions = choices.map((choice, index) => {
    const week = plan.weeks.find((entry) => entry.id === choice.weekId);
    const arc = plan.arcs.find((entry) => entry.id === choice.destinationId);
    return `<option value="${index}">Week ${week.number} → ${escapeHtml(arc.name)}</option>`;
  });
  editor.innerHTML = `<summary>Edit Plan</summary>
    <form data-edit="plan">${nameField("Plan name", plan.name)}<button class="btn">Save name</button></form>
    <form data-edit="goal"><label>Goal<select name="record"></select></label>${nameField("Goal name", plan.goals[0].name)}<button class="btn">Rename goal</button></form>
    <form data-edit="arc"><label>Arc<select name="record"></select></label>${nameField("Arc name", plan.arcs[0].name)}<button class="btn">Rename arc</button></form>
    <form data-edit="extend"><label>Additional weeks<input name="weeks" type="number" min="1" max="${104-plan.durationWeeks}" required></label>
    <label>New arc name (leave blank to extend the final arc)<input name="arc" maxlength="80"></label><button class="btn" ${plan.durationWeeks === 104 ? "disabled" : ""}>Extend plan</button></form>
    ${choices.length ? `<form data-edit="transfer"><label>Adjust future arcs<select name="choice">${transferOptions.join("")}</select></label><button class="btn">Move boundary week</button></form>` : '<p class="mu">No empty boundary weeks can move between future arcs.</p>'}
    <div class="bar"><button class="btn g" data-archive>Finish and archive plan</button>
    <button class="btn danger-button" data-delete-plan>Delete Plan</button></div>`;
  container.querySelector("h1").after(editor);
  // Disable repeat submission until the shared save flow redraws the view.
  function bind(type, handler) {
    const form = editor.querySelector(`[data-edit="${type}"]`);
    form.onsubmit = (event) => {
      event.preventDefault();
      form.querySelector("button").disabled = true;
      handler(form.elements);
    };
  }
  bind("plan", (inputs) => save("", "PATCH", { name: inputs.name.value }, "Plan renamed"));
  for (const [type, records] of [["goal", plan.goals], ["arc", plan.arcs]]) {
    const inputs = editor.querySelector(`[data-edit="${type}"]`).elements;
    for (const record of records) inputs.record.add(new Option(record.name, record.id));
    inputs.record.onchange = () => { inputs.name.value = records[inputs.record.selectedIndex].name; };
    bind(type, () => save("/" + type, "PATCH", { [type + "Id"]: inputs.record.value, name: inputs.name.value }, "Name saved"));
  }
  // A missing arc name tells the server to extend the final arc.
  bind("extend", (inputs) => {
    const body = { weeks: inputs.weeks.valueAsNumber };
    if (inputs.arc.value.trim()) body.newArcName = inputs.arc.value.trim();
    save("/extend", "POST", body, "Plan extended");
  });
  if (choices.length) bind("transfer", (inputs) => save("/transfer", "PATCH", choices[inputs.choice.value], "Arc durations updated"));
  // Archive preserves the record in History. Permanent deletion has its own confirmation.
  editor.querySelector("[data-archive]").onclick = (event) => {
    if (!confirm("Move this plan to History? Your data and progress will be preserved read-only. You can create a new active plan afterward.")) return;
    event.currentTarget.disabled = true;
    save("/archive", "POST", undefined, "Plan archived");
  };
  editor.querySelector("[data-delete-plan]").onclick = async (event) => {
    const button = event.currentTarget;
    const confirmed = await confirmDeletion('Delete "' + plan.name + '"?',
      "All associated tasks, hours and progress will be permanently lost. This action cannot be undone.", "Delete Plan");
    if (!confirmed || !button.isConnected) return;
    button.disabled = true;
    await save("", "DELETE", undefined, "Plan deleted");
    button.disabled = false;
  };
}
