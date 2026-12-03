// Bind task editors and lists. One controller shares drag state across a view.

//
// HTML GENERATION
// goalOptions() - Generates goal dropdown options.
// taskEditor()  - Generates task creation controls.
// taskRows()    - Generates existing task rows.
//
// TASK CONTROLLER
// createTaskController() - Shares task interaction state.
// locationFor()          - Identifies daily or weekly list.
// bindEditor()           - Handles task creation.
// bindList()             - Handles completion, editing,
//                          deletion and drag-and-drop.
//
// TASK EDITING
// editTask() - Opens editing dialog and submits changes.
//

import { hoursOverBudget } from "./stats.js";
import { animateCompletion, escapeHtml } from "./ui.js";

function goalOptions(goals, selectedGoalId) {
  const options = goals.map(
    (goal) =>
      `<option value="${goal.id}" ${goal.id === selectedGoalId ? "selected" : ""}>${escapeHtml(goal.name)}</option>`,
  );
  return '<option value="">No goal</option>' + options.join("");
}

// Use the same task entry controls for daily tasks and weekly deliverables.
export function taskEditor(goals, selectedGoalId) {
  return `<div class="add">
    <input placeholder="Add task" aria-label="Add task">
    <div class="ar"><select aria-label="Goal">${goalOptions(goals, selectedGoalId)}</select></div>
  </div>`;
}

// Escape user text in both display labels and attributes, and link each row by its stable ID.
export function taskRows(tasks, goals) {
  return tasks
    .map((task) => {
      const goal = goals.find((entry) => entry.id === task.goalId);
      const marker = goal
        ? `<span class="ch" title="${escapeHtml(goal.name)}" style="--c:${goal.color}"></span>`
        : "";
      return `<div class="task ${task.done ? "done" : ""}" draggable="true" data-id="${task.id}">
      <button class="cb" aria-label="Toggle"><svg viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3"/></svg></button>
      <button class="tt edit-task" title="Edit task" aria-label="Edit task: ${escapeHtml(task.text)}">${escapeHtml(task.text)}</button>${marker}
      <button class="x" aria-label="Delete">✕</button>
    </div>`;
    })
    .join("");
}

// Bind a group of task lists together so one drag can move a task across cards.
export function createTaskController({ plan, week, state, save, notify }) {
  let draggedTask = null;

  // Daily lists have a date. Weekly deliverables use the selected week's ID.
  function locationFor(card) {
    if (card.dataset.day) return { date: card.dataset.day };
    return { weekId: week.id };
  }

  // Send one create request per Enter press. Leave normal typing and IME composition alone.
  function bindEditor(card) {
    const field = card.querySelector(".add input");
    if (week.completed) {
      field.disabled = true;
      field.placeholder = "Finished week";
      card.querySelector(".add select").disabled = true;
      return;
    }
    // Returning false for other keys would cancel the browser's normal typing.
    field.onkeydown = (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      const text = field.value.trim();
      if (!text) return;
      event.preventDefault();
      state.selectedGoalId = card.querySelector(".add select").value;
      if (field.readOnly) return;
      // Keep the draft visible while saving and clear it only on success.
      field.readOnly = true;
      save(
        "/tasks",
        "POST",
        { ...locationFor(card), text, goalId: state.selectedGoalId },
        "",
        (confirmedPlan) => {
          field.value = "";
          const excess = hoursOverBudget(confirmedPlan.weeks[week.number - 1]);
          if (excess) notify(`Over budget by ${excess}h this week`);
        },
      ).finally(() => {
        field.readOnly = false;
      });
    };
  }

  // A finished week keeps its visible items while task controls are disabled.
  function bindList(card, tasks) {
    if (week.completed) {
      for (const row of card.querySelectorAll(".task")) {
        row.draggable = false;
        for (const button of row.querySelectorAll("button"))
          button.disabled = true;
      }
      return;
    }
    for (const row of card.querySelectorAll(".task")) {
      const task = tasks.find((entry) => entry.id === row.dataset.id);
      row.querySelector(".edit-task").onclick = () =>
        editTask(task, plan.goals, save);
      row.querySelector(".cb").onclick = (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        save("/tasks/" + task.id, "PATCH", { done: !task.done }, "", () => {
          if (!task.done) {
            animateCompletion(button);
            notify("Done: " + task.text);
          }
        });
      };
      row.querySelector(".x").onclick = () => {
        save("/tasks/" + task.id, "DELETE");
      };
      row.ondragstart = (event) => {
        draggedTask = { tasks, task };
        event.dataTransfer?.setData("text/plain", task.id);
        row.classList.add("dragging");
      };
      row.ondragend = () => {
        draggedTask = null;
        row.classList.remove("dragging");
        for (const target of document.querySelectorAll(".day.over"))
          target.classList.remove("over");
      };
    }
    card.ondragover = (event) => {
      if (!draggedTask) return;
      event.preventDefault();
      card.classList.add("over");
    };
    card.ondragleave = (event) => {
      if (!card.contains(event.relatedTarget)) card.classList.remove("over");
    };
    // Send a location patch so a move retains the stored task and its completion.
    card.ondrop = (event) => {
      event.preventDefault();
      card.classList.remove("over");
      if (!draggedTask || draggedTask.tasks === tasks) return;
      save(
        "/tasks/" + draggedTask.task.id,
        "PATCH",
        locationFor(card),
        "Moved",
      );
      draggedTask = null;
    };
  }

  return { bindEditor, bindList };
}

// Edit text and goal together using the existing authenticated task update.
function editTask(task, goals, save) {
  const dialog = document.createElement("dialog");
  dialog.className = "task-dialog";
  dialog.setAttribute("aria-label", "Edit task");
  dialog.innerHTML = `<form><h2>Edit task</h2>
    <label>Task<input name="text" maxlength="500" required></label>
    <label>Goal<select name="goal">${goalOptions(goals, task.goalId)}</select></label>
    <button class="btn">Save</button> <button class="btn g" type="button">Cancel</button></form>`;
  const form = dialog.querySelector("form");
  form.elements.text.value = task.text;
  form.querySelector("[type=button]").onclick = () => dialog.close();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector(".btn");
    button.disabled = true;
    await save(
      "/tasks/" + task.id,
      "PATCH",
      {
        text: form.elements.text.value.trim(),
        goalId: form.elements.goal.value,
      },
      "Saved",
      () => dialog.close(),
    );
    button.disabled = false;
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
