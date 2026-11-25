// Bind task editors and lists. One controller shares drag state across a view.
import { todayDate } from "./dates.mjs";
import { hoursOverBudget } from "./stats.js";
import { animateCompletion, escapeHtml } from "./ui.js";

export function taskEditor(goals, selectedGoalId) {
  const options = goals.map((goal) =>
    `<option value="${goal.id}" ${goal.id === selectedGoalId ? "selected" : ""}>${escapeHtml(goal.name)}</option>`);
  return `<div class="add">
    <input placeholder="Add task" aria-label="Add task">
    <div class="ar"><select aria-label="Goal"><option value="">No goal</option>${options.join("")}</select></div>
  </div>`;
}

export function taskRows(tasks, goals) {
  return tasks.map((task) => {
    const goal = goals.find((entry) => entry.id === task.goalId);
    const marker = goal ? `<span class="ch" title="${escapeHtml(goal.name)}" style="--c:${goal.color}"></span>` : "";
    return `<div class="task ${task.done ? "done" : ""}" draggable="true" data-id="${task.id}">
      <button class="cb" aria-label="Toggle"><svg viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3"/></svg></button>
      <span class="tt">${escapeHtml(task.text)}</span>${marker}
      <button class="x" aria-label="Delete">✕</button>
    </div>`;
  }).join("");
}

export function createTaskController({ plan, week, state, save, render, notify }) {
  let draggedTask = null;

  function bindEditor(card, tasks) {
    const field = card.querySelector(".add input");
    // Returning false for other keys would cancel the browser's normal typing.
    field.onkeydown = (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      const text = field.value.trim();
      if (!text) return;
      event.preventDefault();
      state.selectedGoalId = card.querySelector(".add select").value;
      tasks.push({ id: crypto.randomUUID(), text, done: false, goalId: state.selectedGoalId });
      save();
      const excess = hoursOverBudget(week);
      if (excess) notify(`Over budget by ${excess}h this week`);
      render();
    };
  }

  function bindList(card, tasks) {
    for (const row of card.querySelectorAll(".task")) {
      const task = tasks.find((entry) => entry.id === row.dataset.id);
      row.querySelector(".cb").onclick = (event) => {
        task.done = !task.done;
        row.classList.toggle("done", task.done);
        if (task.done) {
          animateCompletion(event.currentTarget);
          const date = todayDate();
          plan.activity[date] = (plan.activity[date] || 0) + 1;
          notify("Done: " + task.text);
        }
        save();
        // Only refresh the same view if the user has not already navigated.
        setTimeout(() => { if (row.isConnected) render(); }, 550);
      };
      row.querySelector(".x").onclick = () => {
        tasks.splice(tasks.indexOf(task), 1);
        save();
        render();
      };
      row.ondragstart = (event) => {
        draggedTask = { tasks, task };
        event.dataTransfer?.setData("text/plain", task.id);
        row.classList.add("dragging");
      };
      row.ondragend = () => {
        draggedTask = null;
        row.classList.remove("dragging");
        for (const target of document.querySelectorAll(".day.over")) target.classList.remove("over");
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
    card.ondrop = (event) => {
      event.preventDefault();
      card.classList.remove("over");
      if (!draggedTask || draggedTask.tasks === tasks) return;
      draggedTask.tasks.splice(draggedTask.tasks.indexOf(draggedTask.task), 1);
      tasks.push(draggedTask.task);
      draggedTask = null;
      save("Moved");
      render();
    };
  }

  return { bindEditor, bindList };
}
