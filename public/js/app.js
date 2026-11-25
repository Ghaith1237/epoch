import { createOffice } from "./office.js";

// Keep plans and theme preferences separate for each signed-in account.
const accountId = document.body.dataset.userId;
const themeStorageKey = `aura-theme:${accountId}`;

try {
  const th = localStorage.getItem(themeStorageKey);
  if (th) document.documentElement.dataset.theme = th;
} catch (_) {}
const KEY = `aura-planner-v1:${accountId}`,
  uid = () => Math.random().toString(36).slice(2, 9),
  $ = (id) => document.getElementById(id);
let S = null,
  view = "plan",
  openArc = {},
  drag = null;
const TABS = [
  ["plan", "Plan"],
  ["week", "Week"],
  ["today", "Today"],
  ["stats", "Stats"],
  ["settings", "Settings"],
];
function load() {
  try {
    const r = localStorage.getItem(KEY);
    if (r) {
      S = JSON.parse(r);
      fix();
    }
  } catch (e) {}
}
function save(m) {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    toast("Storage unavailable: export a backup");
  }
  if (m) toast(m);
}
function toast(m) {
  const t = document.createElement("div");
  t.className = "ti";
  t.textContent = m;
  $("toast").append(t);
  setTimeout(() => t.remove(), 2200);
}
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
// dates
const dk = (d) =>
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0"),
  today = () => dk(new Date());
const startD = () => new Date(S.startDate + "T00:00:00");
const rawIdx = () =>
  Math.floor(
    Math.round((new Date(today() + "T00:00:00") - startD()) / 864e5) / 7,
  );
const nowIdx = () => Math.max(0, Math.min(95, rawIdx()));
const toCur = (i) => {
  i = Math.max(0, Math.min(95, i));
  return { a: Math.floor(i / 24), s: Math.floor((i % 24) / 4), w: i % 4 };
};
const idxOf = (c) => c.a * 24 + c.s * 4 + c.w,
  weekAt = (i) => {
    const c = toCur(i);
    return S.arcs[c.a].subs[c.s].weeks[c.w];
  };
const dayDate = (i, d) => {
  const x = startD();
  x.setDate(x.getDate() + i * 7 + d);
  return x;
};
function fix() {
  S.goals.forEach((g) => (g.id = g.id || uid()));
  if (!S.startDate) S.startDate = dk(new Date(S.created || Date.now()));
  S.cursor = toCur(nowIdx());
}
// plan
function build(goals, startDate) {
  const arcs = [],
    nm = ["Foundation", "Build", "Accelerate", "Mastery"];
  for (let a = 0; a < 4; a++) {
    const subs = [];
    for (let s = 0; s < 6; s++) {
      const weeks = [];
      for (let w = 0; w < 4; w++)
        weeks.push({
          id: uid(),
          title: `Week ${w + 1}`,
          deliverables: [],
          days: {},
        });
      subs.push({
        id: uid(),
        title: `Month ${a * 6 + s + 1}`,
        focus: "",
        weeks,
      });
    }
    arcs.push({
      id: uid(),
      title: `Arc ${a + 1}: ${nm[a]}`,
      focus: "",
      subs,
    });
  }
  return {
    start: +startDate.slice(0, 4),
    startDate,
    goals: goals.map((g) => ({ id: uid(), title: g.title })),
    arcs,
    cursor: { a: 0, s: 0, w: 0 },
    activity: {},
    created: Date.now(),
  };
}
const weekItems = (w) => [
    ...w.deliverables,
    ...Object.values(w.days).flat(),
  ],
  pct = (l) =>
    l.length
      ? Math.round((l.filter((i) => i.done).length / l.length) * 100)
      : 0;
const subPct = (s) => pct(s.weeks.flatMap(weekItems)),
  arcPct = (a) => pct(a.subs.flatMap((s) => s.weeks.flatMap(weekItems))),
  totalPct = () =>
    pct(
      S.arcs.flatMap((a) =>
        a.subs.flatMap((s) => s.weeks.flatMap(weekItems)),
      ),
    );
function streak() {
  let n = 0;
  const d = new Date();
  while (S.activity[dk(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
// ui helpers
const grow = (el) =>
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      el
        .querySelectorAll("[data-w]")
        .forEach((i) => (i.style.width = i.dataset.w + "%")),
    ),
  );
function burst(el) {
  const b = el.getBoundingClientRect(),
    cx = b.left + b.width / 2,
    cy = b.top + b.height / 2;
  for (let i = 0; i < 14; i++) {
    const p = document.createElement("div");
    p.className = "burst";
    p.style.left = cx + "px";
    p.style.top = cy + "px";
    p.style.background = ["#2B3BFF", "#FF5A36", "#12B76A", "#FFC23D"][
      i % 4
    ];
    document.body.append(p);
    const g = (i / 14) * 6.28,
      d = 28 + Math.random() * 34;
    p.animate(
      [
        { transform: "translate(0,0) rotate(0)", opacity: 1 },
        {
          transform: `translate(${Math.cos(g) * d}px,${Math.sin(g) * d}px) rotate(180deg) scale(.2)`,
          opacity: 0,
        },
      ],
      { duration: 650, easing: "cubic-bezier(.2,.8,.3,1)" },
    ).onfinish = () => p.remove();
  }
}
const rowHTML = (t) =>
  `<div class="task ${t.done ? "done" : ""}" draggable="true" data-id="${esc(t.id)}"><button class="cb" aria-label="Toggle"><svg viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3"/></svg></button><span class="tt">${esc(t.text)}</span>${t.g || t.h ? `<span class="ch" style="--c:${gcol(t.g)}">${t.h ? esc(t.h) + "h" : ""}</span>` : ""}<button class="x" aria-label="Delete">✕</button></div>`;
const taskList = (l) => l.map(rowHTML).join("");
function bindList(box, list) {
  box.querySelectorAll(".task").forEach((row) => {
    const t = list.find((x) => x.id == row.dataset.id);
    row.querySelector(".cb").onclick = (e) => {
      t.done = !t.done;
      row.classList.toggle("done", t.done);
      if (t.done) {
        burst(e.currentTarget);
        S.activity[today()] = (S.activity[today()] || 0) + 1;
        toast("Done: " + t.text);
      }
      save();
      setTimeout(render, 550);
    };
    row.querySelector(".x").onclick = () => {
      list.splice(list.indexOf(t), 1);
      save();
      render();
    };
    row.ondragstart = () => {
      drag = { list, t };
      row.classList.add("dragging");
    };
    row.ondragend = () => {
      drag = null;
      row.classList.remove("dragging");
    };
  });
  const card = box.closest(".day") || box;
  card.ondragover = (e) => {
    if (drag) {
      e.preventDefault();
      card.classList.add("over");
    }
  };
  card.ondragleave = () => card.classList.remove("over");
  card.ondrop = (e) => {
    e.preventDefault();
    card.classList.remove("over");
    if (drag && drag.list !== list) {
      drag.list.splice(drag.list.indexOf(drag.t), 1);
      list.push(drag.t);
      save("Moved");
      render();
    }
  };
}
const GC = ["#22D3EE", "#8B5CF6", "#FF6B4A", "#34D399"];
let CW = null,
  lastG = "",
  statM = 0;
const gi = (id) => S.goals.findIndex((g) => g.id == id),
  gcol = (id) => (gi(id) < 0 ? "var(--mu)" : GC[gi(id) % 4]);
const bud = (w) => w.budget || (w.budget = { total: 0, alloc: {} });
const planned = (w, gid) =>
  Object.values(w.hrs || {}).reduce(
    (s, d) =>
      s +
      Object.entries(d).reduce(
        (a, [g, v]) =>
          a + (gid === undefined || g == gid ? v[0] || 0 : 0),
        0,
      ),
    0,
  );
const over = (w) => {
  const b = bud(w);
  return b.total > 0 ? +Math.max(0, planned(w) - b.total).toFixed(1) : 0;
};
const gPct = (i) => {
  const id = S.goals[i].id;
  return pct(
    S.arcs
      .flatMap((a) => a.subs.flatMap((s) => s.weeks.flatMap(weekItems)))
      .filter((t) => t.g == id),
  );
};
const adder = (k, hrs) =>
  `<div class="add"><input data-k="${k}" placeholder="Add task"><div class="ar"><select aria-label="Goal"><option value="">No goal</option>${S.goals.map((g) => `<option value="${esc(g.id)}" ${g.id == lastG ? "selected" : ""}>${esc(g.title)}</option>`).join("")}</select>${hrs ? '<input class="hh" type="number" min="0" step=".5" placeholder="hrs" aria-label="Hours">' : ""}</div></div>`;
function addTo(inp, list) {
  const box = inp.closest(".add"),
    go = () => {
      const v = inp.value.trim();
      if (!v) return;
      const h = box.querySelector(".hh");
      lastG = box.querySelector("select").value;
      list.push({
        id: uid(),
        text: v,
        done: false,
        g: lastG,
        h: h ? +h.value || 0 : 0,
      });
      save();
      if (CW && over(CW) > 0)
        toast(`Over budget by ${over(CW)}h this week`);
      render();
    };
  inp.onkeydown = (e) => {
    if (e.key === "Enter") go();
  };
  const h = box.querySelector(".hh");
  if (h) h.onkeydown = inp.onkeydown;
}
const hrsHTML = (wk, k) => {
  const h = (wk.hrs || {})[k] || {},
    tot = Object.values(h).reduce((s, v) => s + (v[0] || 0), 0);
  return `<div class="hs">${S.goals.map((g, i) => `<div class="hr" style="--c:${GC[i % 4]}" title="${esc(g.title)}"><span class="ch"></span><input data-h="${k}|${esc(g.id)}" type="number" min="0" step=".5" value="${esc((h[g.id] || [])[0] || "")}" placeholder="0" aria-label="${esc(g.title)} hours"></div>`).join("")}<div class="mu">${+tot.toFixed(1)}h this day</div></div>`;
};
function bindHrs(el, wk) {
  el.querySelectorAll("[data-h]").forEach(
    (x) =>
      (x.onchange = () => {
        const [k, g] = x.dataset.h.split("|"),
          H = (wk.hrs = wk.hrs || {});
        H[k] = H[k] || {};
        H[k][g] = [+x.value || 0, 0];
        save();
        const b = bud(wk);
        if (over(wk) > 0)
          toast(`Over your ${b.total}h week by ${over(wk)}h`);
        render();
      }),
  );
}
function budgetHTML(wk) {
  const b = bud(wk),
    pl = +planned(wk).toFixed(1),
    ov = over(wk);
  const msg = !b.total
    ? "Set your weekly hours to see if your days add up."
    : ov
      ? `<span class="warn">Your days add up to ${pl}h, over your ${esc(b.total)}h by ${ov}h. Trim a day.</span>`
      : `<span class="okk">${pl}h planned of ${esc(b.total)}h · ${+(b.total - pl).toFixed(1)}h free</span>`;
  return `<div class="card"><div class="bar"><b class="dn">Hours this week</b><input id="tot" type="number" min="0" step=".5" value="${esc(b.total || "")}" placeholder="Weekly hours" style="width:130px"><button class="btn g" id="cp">Copy last week</button></div><p class="mu" style="margin:0">${msg}</p><div class="split ${ov ? "over" : ""}">${S.goals.map((g, i) => `<i style="--c:${GC[i % 4]}" data-w="${(planned(wk, g.id) / Math.max(b.total, pl, 1)) * 100}"></i>`).join("")}</div>${S.goals.map((g, i) => `<div class="br" style="grid-template-columns:1fr auto"><span class="ch" style="--c:${GC[i % 4]}">${esc(g.title)}</span><b>${+planned(wk, g.id).toFixed(1)}h</b></div>`).join("")}</div>`;
}
function vStats(el) {
  const d = new Date();
  d.setMonth(d.getMonth() + statM, 1);
  const mk =
      d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
    dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
    sp = {},
    pd = Array(dim).fill(0);
  let ts = 0;
  S.arcs.forEach((a) =>
    a.subs.forEach((s) =>
      s.weeks.forEach((w) =>
        Object.entries(w.hrs || {}).forEach(([k, o]) => {
          if (k.slice(0, 7) != mk) return;
          Object.entries(o).forEach(([g, v]) => {
            const h = v[0] || 0;
            sp[g] = (sp[g] || 0) + h;
            ts += h;
            pd[+k.slice(8) - 1] += h;
          });
        }),
      ),
    ),
  );
  const rows = S.goals.map((g, i) => ({
      id: g.id,
      n: g.title,
      c: GC[i % 4],
    })),
    mx = Math.max(...pd, 1);
  el.innerHTML = `<h1 class="hero">${d.toLocaleDateString(undefined, { month: "long", year: "numeric" })}.</h1><p class="mu">${+ts.toFixed(1)}h in total, from the hours you set each day.</p>
  <div class="bar"><button class="btn g" id="pm">Previous month</button><button class="btn g" id="tm">This month</button><button class="btn g" id="nm">Next month</button></div>
  <div class="card"><div class="split">${rows.map((r) => `<i style="--c:${r.c}" data-w="${ts ? ((sp[r.id] || 0) / ts) * 100 : 0}"></i>`).join("")}</div>${rows.map((r) => `<div class="br"><span class="ch" style="--c:${r.c}">${esc(r.n)}</span><b>${+(sp[r.id] || 0).toFixed(1)}h</b><div class="trk"><i data-w="${ts ? ((sp[r.id] || 0) / ts) * 100 : 0}"></i></div><span class="mu">${ts ? Math.round(((sp[r.id] || 0) / ts) * 100) : 0}%</span></div>`).join("")}</div>
  <h2>Hours per day</h2><div class="dbars">${pd.map((h, i) => `<div class="db" title="Day ${i + 1}: ${h}h"><i style="--h:${Math.max(3, (h / mx) * 100)}%;--i:${i}"></i><span>${i + 1}</span></div>`).join("")}</div>`;
  $("pm").onclick = () => {
    statM--;
    render();
  };
  $("nm").onclick = () => {
    statM++;
    render();
  };
  $("tm").onclick = () => {
    statM = 0;
    render();
  };
}
const SPR = (() => {
  const p = [];
  for (let i = 0; i <= 40; i++) {
    const x = i / 40;
    p.push((1 - Math.exp(-8 * x) * Math.cos(13 * x)).toFixed(3));
  }
  return `linear(${p.join(",")})`;
})();
document.documentElement.style.setProperty("--spr", SPR);
function enter(v) {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  try {
    [...v.children].forEach((c, i) =>
      c.animate(
        [
          { opacity: 0, transform: "translateY(24px) scale(.97)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 850, delay: i * 55, easing: SPR, fill: "backwards" },
      ),
    );
  } catch (e) {}
}
addEventListener("pointermove", (e) => {
  const r = document.documentElement.style;
  r.setProperty("--mx", e.clientX + "px");
  r.setProperty("--my", e.clientY + "px");
  const g = e.target.closest && e.target.closest(".day,.arc,.mt,.card");
  if (g) {
    const b = g.getBoundingClientRect();
    g.style.setProperty("--cx", e.clientX - b.left + "px");
    g.style.setProperty("--cy", e.clientY - b.top + "px");
  }
});
// Give the office the current goals and today's first hours value per goal.
const office = createOffice($("arena"), () => {
  if (!S) return null;
  const hours = (weekAt(nowIdx()).hrs || {})[today()] || {};
  return S.goals.map((goal, i) => ({
    title: goal.title,
    color: GC[i % 4],
    hours: (hours[goal.id] || [])[0] || 0,
  }));
});
function pills() {
  const el = $("pills");
  if (!el) return;
  if (!S) {
    el.innerHTML = "";
    el.dataset.h = "";
    return;
  }
  const k = today(),
    wk = weekAt(nowIdx()),
    l = wk.days[k] || [],
    h = (wk.hrs || {})[k] || {},
    done = l.filter((t) => t.done).length,
    left = l.length - done,
    o = over(wk);
  let top = null;
  S.goals.forEach((g, i) => {
    const v = (h[g.id] || [])[0] || 0;
    if (v > (top ? top.v : 0)) top = { g, i, v };
  });
  const a = [
    top
      ? {
          c: GC[top.i % 4],
          t: "WORKING",
          m: `${esc(top.g.title)} · ${esc(top.v)}h today`,
        }
      : { c: "var(--mu)", t: "IDLE", m: "No hours planned today" },
    done
      ? {
          c: "var(--ok)",
          t: "TASK COMPLETE",
          m: `${done} task${done > 1 ? "s" : ""} checked off today`,
        }
      : {
          c: "var(--mu)",
          t: "TASKS",
          m: l.length ? "None checked off yet" : "None added for today",
        },
    o > 0
      ? {
          c: "var(--hot)",
          t: "OVER BUDGET",
          m: `${o}h above this week's hours`,
        }
      : left > 0
        ? {
            c: "#F5B83D",
            t: "WAITING ON YOU",
            m: `${left} task${left > 1 ? "s" : ""} left today`,
          }
        : { c: "var(--ok)", t: "ALL CLEAR", m: "Nothing left for today" },
  ];
  const html = a
    .map(
      (x) =>
        `<div class="pl" style="--c:${x.c}"><i></i><b>${x.t}</b><span>${x.m}</span></div>`,
    )
    .join("");
  if (html !== el.dataset.h) {
    el.dataset.h = html;
    el.innerHTML = html;
    [...el.children].forEach((c, i) =>
      c.animate(
        [
          { opacity: 0, transform: "translateX(30px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 700, delay: i * 80, easing: SPR, fill: "backwards" },
      ),
    );
  }
}
function themeInit() {
  const b = $("th"),
    ic = () => {
      const l = document.documentElement.dataset.theme == "light";
      b.innerHTML = l
        ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
        : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
    };
  ic();
  b.onclick = () => {
    const n =
      document.documentElement.dataset.theme == "light"
        ? "dark"
        : "light";
    document.documentElement.dataset.theme = n;
    try {
      localStorage.setItem(themeStorageKey, n);
    } catch (_) {}
    ic();
    office.refresh();
  };
}
addEventListener("keydown", (e) => {
  if (
    !S ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.target.closest("input,select,textarea,[contenteditable]")
  )
    return;
  const i = +e.key - 1;
  if (i >= 0 && i < TABS.length) {
    view = TABS[i][0];
    window.scrollTo({ top: 0 });
    render();
  }
});
// shell
function mount() {
  $("top").innerHTML =
    `<span class="logo">aura</span><div id="tabs"><span id="pill"></span>${TABS.map((t) => `<button data-v="${t[0]}">${t[1]}</button>`).join("")}</div><span class="meta" id="meta"></span><button class="ib" id="th" aria-label="Switch theme"></button>`;
  $("tabs")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          view = b.dataset.v;
          window.scrollTo({ top: 0 });
          render();
        }),
    );
  themeInit();
}
function tick() {
  const b = $("tabs").querySelector(`[data-v="${view}"]`);
  $("tabs")
    .querySelectorAll("button")
    .forEach((x) => x.classList.toggle("on", x === b));
  const p = $("pill");
  p.style.width = b.offsetWidth + "px";
  p.style.transform = `translateX(${b.offsetLeft}px)`;
  pills();
  office.sync();
  $("meta").textContent =
    `${streak()}-day streak · ${totalPct()}% of plan`;
}
function render() {
  if (!S) {
    $("top").innerHTML = "";
    return setup();
  }
  if (!$("tabs")) mount();
  CW = null;
  const el = $("main");
  el.innerHTML = '<div class="v"></div>';
  ({
    plan: vPlan,
    week: vWeek,
    today: vToday,
    stats: vStats,
    settings: vSet,
  })[view](el.firstChild);
  tick();
  grow(el);
  enter(el.firstChild);
}
function setup() {
  $("main").innerHTML =
    `<div class="v" style="max-width:560px;margin:7vh auto 0"><h1 class="hero">What are you building over the next two years?</h1><p class="mu">Name up to four goals. Aura splits the time into 4 arcs, 24 months and 96 weeks from your start date.</p>${[0, 1, 2, 3].map((i) => `<input id="g${i}" placeholder="Goal ${i + 1}" style="margin:6px 0">`).join("")}<label class="mu" for="yr" style="display:block;margin-top:18px">Start date</label><input id="yr" type="date" value="${today()}"><p><button class="btn" id="go">Generate plan</button></p></div>`;
  $("go").onclick = () => {
    const g = [0, 1, 2, 3]
      .map((i) => ({ title: $("g" + i).value.trim() }))
      .filter((x) => x.title);
    if (!g.length) return toast("Enter at least one goal");
    S = build(g, $("yr").value || today());
    fix();
    save("Plan generated");
    view = "plan";
    render();
  };
}
// views
function vPlan(el) {
  const n = nowIdx(),
    raw = rawIdx(),
    c = toCur(n),
    a0 = S.arcs[c.a];
  const runway = S.arcs
    .map(
      (a, ai) =>
        `<div class="arcg"><div class="bars">${Array.from(
          { length: 24 },
          (_, k) => {
            const i = ai * 24 + k,
              p = pct(weekItems(weekAt(i))),
              now = i == n && raw >= 0,
              h = 14 + p * 0.7;
            return `<button class="wb ${now ? "n" : p ? "p" : ""}" style="--i:${i};--h:${now ? Math.max(44, h) : h}px" data-i="${i}" data-t="Week ${i + 1} · ${p}% done" aria-label="Week ${i + 1}"></button>`;
          },
        ).join("")}</div><div class="alab">${esc(a.title)}</div></div>`,
    )
    .join("");
  const arcs = S.arcs
    .map(
      (a, ai) =>
        `<div class="arc ${(openArc[ai] ?? ai == c.a) ? "open" : ""}" data-a="${ai}"><button class="ah"><b>${esc(a.title)}</b><span>${arcPct(a)}%</span><svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6l5 5 5-5"/></svg></button><div class="ab"><div><input class="af" value="${esc(a.focus)}" placeholder="What do all four goals need in this arc?" style="margin:0 20px 12px;width:calc(100% - 40px)"><div class="mg">${a.subs
          .map((s, k) => {
            const st = ai * 24 + k * 4,
              cur = raw >= 0 && n >= st && n < st + 4;
            return `<button class="mt ${cur ? "cur" : ""}" data-i="${cur ? n : st}"><b>${esc(s.title)}</b><div class="mu">${raw >= st + 4 ? "Done" : cur ? "Now" : "Upcoming"}</div><i style="--p:${subPct(s)}%"></i></button>`;
          })
          .join("")}</div></div></div></div>`,
    )
    .join("");
  el.innerHTML = `<h1 class="hero">${raw < 0 ? "Starts " + esc(S.startDate) + "." : `Month ${c.a * 6 + c.s + 1} of 24, week ${c.w + 1}.`}</h1><p class="mu">${esc(a0.title)}${a0.focus ? " · " + esc(a0.focus) : ""}</p>
  <div class="run">${runway}</div><p class="mu">Each bar is a week. Taller means more done. Tap one to open it.</p>
  <h2>Goals</h2><p class="mu">Progress counts the tasks you tag with each goal.</p>${S.goals.map((g, i) => `<div class="goal"><span class="gn" contenteditable data-g="${i}" style="border-left:3px solid ${GC[i % 4]};padding-left:10px">${esc(g.title)}</span><div class="trk"><i style="background:${GC[i % 4]}" data-w="${gPct(i)}"></i></div><b>${gPct(i)}%</b></div>`).join("")}
  <h2>Arcs</h2>${arcs}`;
  const nb = el.querySelector(".wb.n");
  if (nb)
    el.querySelector(".run").scrollLeft =
      nb.offsetLeft - el.querySelector(".run").clientWidth / 2;
  el.querySelectorAll(".wb").forEach((b) => {
    b.onmouseenter = () => {
      const r = b.getBoundingClientRect(),
        t = $("tip");
      t.textContent = b.dataset.t;
      t.style.left = r.left + r.width / 2 + "px";
      t.style.top = r.top - 34 + "px";
      t.style.transform = "translateX(-50%)";
      t.style.opacity = 1;
    };
    b.onmouseleave = () => ($("tip").style.opacity = 0);
    b.onclick = () => {
      $("tip").style.opacity = 0;
      S.cursor = toCur(+b.dataset.i);
      save();
      view = "week";
      render();
    };
  });
  el.querySelectorAll(".gn").forEach(
    (h) =>
      (h.onblur = () => {
        S.goals[h.dataset.g].title = h.textContent;
        save("Saved");
      }),
  );
  el.querySelectorAll(".ah").forEach(
    (b) =>
      (b.onclick = () => {
        const a = b.parentElement;
        a.classList.toggle("open");
        openArc[a.dataset.a] = a.classList.contains("open");
      }),
  );
  el.querySelectorAll(".af").forEach(
    (i) =>
      (i.onchange = () => {
        S.arcs[i.closest(".arc").dataset.a].focus = i.value;
        save("Saved");
      }),
  );
  el.querySelectorAll(".mt").forEach(
    (t) =>
      (t.onclick = () => {
        S.cursor = toCur(+t.dataset.i);
        save();
        view = "week";
        render();
      }),
  );
}
function vWeek(el) {
  const i = idxOf(S.cursor),
    sub = S.arcs[S.cursor.a].subs[S.cursor.s],
    wk = weekAt(i);
  const f = (d) =>
      d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    nm = (d) => d.toLocaleDateString(undefined, { weekday: "short" });
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const dt = dayDate(i, d),
      k = dk(dt);
    wk.days[k] = wk.days[k] || [];
    return { k, dt, l: wk.days[k] };
  });
  el.innerHTML = `<h1 class="hero">${esc(sub.title)}, ${esc(wk.title.toLowerCase())}.</h1><p class="mu">${f(days[0].dt)} to ${f(days[6].dt)} · ${pct(weekItems(wk))}% done · drag tasks between days</p>
  <div class="bar"><button class="btn g" id="pv">Previous</button><button class="btn g" id="nw">This week</button><button class="btn g" id="nx">Next</button></div>
  ${budgetHTML(wk)}<div class="day" style="min-height:0;margin-bottom:10px"><div class="dn">Weekly deliverables</div>${adder("dv", false)}<div class="dl" id="dv">${taskList(wk.deliverables)}</div></div>
  <p class="mu">Set hours per goal on each day, in this order: ${S.goals.map((g, i) => `<span class="ch" style="--c:${GC[i % 4]};display:inline-flex;margin-right:10px">${esc(g.title)}</span>`).join("")}</p><div class="days">${days.map((d) => `<div class="day ${d.k == today() ? "today" : ""}"><div><div class="dn">${nm(d.dt)}</div><div class="mu">${f(d.dt)}</div></div>${hrsHTML(wk, d.k)}${adder(d.k, false)}<div class="dl" data-k="${d.k}">${taskList(d.l)}</div></div>`).join("")}</div>`;
  const go = (n) => {
    S.cursor = toCur(n);
    save();
    render();
  };
  $("pv").onclick = () => go(i - 1);
  $("nx").onclick = () => go(i + 1);
  $("nw").onclick = () => go(nowIdx());
  CW = wk;
  bindHrs(el, wk);
  $("tot").onchange = (e) => {
    bud(wk).total = +e.target.value || 0;
    save();
    render();
  };
  $("cp").onclick = () => {
    wk.budget = JSON.parse(JSON.stringify(bud(weekAt(i - 1))));
    save("Copied from last week");
    render();
  };
  addTo(el.querySelector('input[data-k="dv"]'), wk.deliverables);
  bindList($("dv"), wk.deliverables);
  days.forEach((d) => {
    addTo(el.querySelector(`input[data-k="${d.k}"]`), d.l);
    bindList(el.querySelector(`.dl[data-k="${d.k}"]`), d.l);
  });
}
function vToday(el) {
  const wk = weekAt(nowIdx()),
    k = today();
  wk.days[k] = wk.days[k] || [];
  const l = wk.days[k],
    p = pct(l);
  el.innerHTML = `<h1 class="hero">${new Date().toLocaleDateString(undefined, { weekday: "long" })}.</h1><div class="trk big"><i data-w="${p}"></i></div><p class="mu">${l.filter((t) => t.done).length} of ${l.length} done today</p>
  <div class="two"><div class="day"><div class="dn">Today</div>${hrsHTML(wk, k)}${adder("td", false)}<div class="dl" id="dl">${taskList(l)}</div></div><div class="day"><div class="dn">This week's deliverables</div><div class="dl" id="dv">${taskList(wk.deliverables)}</div></div></div>`;
  CW = wk;
  bindHrs(el, wk);
  addTo(el.querySelector('input[data-k="td"]'), l);
  bindList($("dl"), l);
  bindList($("dv"), wk.deliverables);
}
function vSet(el) {
  el.innerHTML = `<h1 class="hero">Settings</h1><p class="mu" style="max-width:52ch">Your plan is saved in this browser. Export a backup to keep a copy or move it to another device.</p><div class="bar"><button class="btn" id="ex">Export backup</button><button class="btn g" id="im">Import backup</button><button class="btn g" id="rs">Reset plan</button></div><input type="file" id="f" accept=".json" hidden>`;
  $("ex").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(S, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "aura-planner-backup.json";
    a.click();
    toast("Backup exported");
  };
  $("im").onclick = () => $("f").click();
  $("f").onchange = (e) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!d.arcs) throw 0;
        S = d;
        fix();
        save("Backup imported");
        render();
      } catch (_) {
        toast("Not a valid Aura backup file");
      }
    };
    r.readAsText(e.target.files[0]);
  };
  let rc = 0;
  $("rs").onclick = (e) => {
    const b = e.target;
    if (!rc) {
      rc = 1;
      b.textContent = "Tap again to delete everything";
      setTimeout(() => {
        rc = 0;
        b.textContent = "Reset plan";
      }, 4000);
      return;
    }
    S = null;
    view = "plan";
    try {
      localStorage.removeItem(KEY);
    } catch (_) {}
    render();
  };
}
load();
render();
document.fonts &&
  document.fonts.ready.then(() => S && $("tabs") && tick());
