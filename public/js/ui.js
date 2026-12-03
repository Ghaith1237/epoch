// Shared HTML escaping, toast messages and the original planner transitions.

//
// MESSAGES AND CONFIRMATION
// escapeHtml()        - Makes user text safe to include in HTML.
// confirmDeletion()   - Asks the user to confirm a destructive action.
// showToast()         - Displays a short message.
//
// ANIMATION
// animateView()       - Animates the switch to a planner view.
// animateCompletion() - Animates a task's completion button.
//

// Use before interpolating text into markup. textContent is safe for text-only DOM updates.
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

// Keep destructive actions cancellable with a button or Escape.
export function confirmDeletion(title, message, actionLabel) {
  const dialog = document.createElement("dialog");
  dialog.className = "card deletion-dialog";
  dialog.setAttribute("aria-labelledby", "deletion-title");
  dialog.setAttribute("aria-describedby", "deletion-message");
  dialog.innerHTML = '<h2 id="deletion-title"></h2><p id="deletion-message"></p>' +
    '<form method="dialog" class="bar"><button class="btn g" value="cancel" autofocus>Cancel</button>' +
    '<button class="btn danger-button" value="delete"></button></form>';
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("p").textContent = message;
  dialog.querySelector('[value="delete"]').textContent = actionLabel;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "delete");
    }, { once: true });
  });
}

export function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "ti";
  toast.textContent = message;
  document.getElementById("toast").append(toast);
  setTimeout(() => toast.remove(), 2200);
}

// Sample the same spring curve used by the original interface.
const springSamples = [];
for (let index = 0; index <= 40; index++) {
  const time = index / 40;
  springSamples.push((1 - Math.exp(-8 * time) * Math.cos(13 * time)).toFixed(3));
}
const springEasing = `linear(${springSamples.join(",")})`;

// Set the transition curve and update the shared pointer position used by CSS highlights.
export function initializeEffects() {
  document.documentElement.style.setProperty("--spr", springEasing);
  addEventListener("pointermove", (event) => {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--mx", event.clientX + "px");
    rootStyle.setProperty("--my", event.clientY + "px");
    const panel = event.target.closest?.(".day,.arc,.mt,.card");
    if (!panel) return;
    const bounds = panel.getBoundingClientRect();
    panel.style.setProperty("--cx", event.clientX - bounds.left + "px");
    panel.style.setProperty("--cy", event.clientY - bounds.top + "px");
  });
}

export function animateView(view) {
  // Wait for the initial widths to be painted before changing progress bars.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const bar of view.querySelectorAll("[data-w]")) bar.style.width = bar.dataset.w + "%";
  }));
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  Array.from(view.children).forEach((element, index) => {
    element.animate([
      { opacity: 0, transform: "translateY(24px) scale(.97)" },
      { opacity: 1, transform: "none" },
    ], { duration: 850, delay: index * 55, easing: springEasing, fill: "backwards" });
  });
}

// Scatter short-lived DOM particles around the completed task or week button.
export function animateCompletion(button) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  const bounds = button.getBoundingClientRect();
  const colors = ["#2B3BFF", "#FF5A36", "#12B76A", "#FFC23D"];
  for (let index = 0; index < 14; index++) {
    const particle = document.createElement("div");
    particle.className = "burst";
    particle.style.left = bounds.left + bounds.width / 2 + "px";
    particle.style.top = bounds.top + bounds.height / 2 + "px";
    particle.style.background = colors[index % colors.length];
    const angle = index / 14 * Math.PI * 2;
    const distance = 28 + Math.random() * 34;
    document.body.append(particle);
    particle.animate([
      { transform: "translate(0,0) rotate(0)", opacity: 1 },
      { transform: `translate(${Math.cos(angle) * distance}px,${Math.sin(angle) * distance}px) rotate(180deg) scale(.2)`, opacity: 0 },
    ], { duration: 650, easing: "cubic-bezier(.2,.8,.3,1)" }).onfinish = () => particle.remove();
  }
}

// Stagger status pill transitions after a confirmed plan change.
export function animateStatus(container) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  Array.from(container.children).forEach((pill, index) => {
    pill.animate([
      { opacity: 0, transform: "translateX(30px)" },
      { opacity: 1, transform: "none" },
    ], { duration: 700, delay: index * 80, easing: springEasing, fill: "backwards" });
  });
}
