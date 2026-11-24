// The office owns its canvas, tile grid, characters and animation loop.
export function createOffice(canvas, getGoals) {
  const c = canvas,
    x = c.getContext("2d"),
    TS = 16,
    SK = ["#f2c9a0", "#d9a273", "#a9704a", "#6b4429"],
    HR = [
      "#22d3ee",
      "#8b5cf6",
      "#ff6b4a",
      "#1b1b26",
      "#e8e8f0",
      "#f5b83d",
    ],
    SH = [
      "#22d3ee",
      "#a78bfa",
      "#ff6b4a",
      "#34d399",
      "#f5b83d",
      "#e8e8f0",
      "#f472b6",
    ];
  let W,
    H,
    cols,
    rows,
    off,
    cx,
    solid,
    seats,
    desks,
    P = [],
    T = 0,
    sd = 11,
    last = 0,
    act = [],
    LT = 0,
    ST = 0;
  const tcc = {};
  const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647,
    pk = (a) => a[(Math.random() * a.length) | 0],
    R = (a, b, w, h, k) => {
      cx.fillStyle = ST ? tc(k) : k;
      cx.fillRect(a, b, w, h);
    },
    blk = (a, b) => {
      solid[b * cols + a] = 1;
    };
  function seat(tx, ty, face, kind, desk) {
    const s = { tx, ty, face, kind, occ: null };
    seats.push(s);
    if (desk) desk.seat = s;
  }
  function chair(tx, ty, face, kind, desk) {
    const a = tx * TS,
      b = ty * TS;
    R(a + 3, b + 4, 10, 9, "#3d3178");
    R(a + 3, face == "u" ? b + 11 : b + 3, 10, 3, "#5b49b8");
    seat(tx, ty, face, kind, desk);
  }
  function plant(tx, ty) {
    const a = tx * TS,
      b = ty * TS;
    R(a + 4, b + 10, 8, 5, "#b4533f");
    R(a + 3, b + 3, 10, 8, "#1f8a5b");
    R(a + 5, b + 1, 6, 6, "#34d399");
    R(a + 2, b + 6, 4, 4, "#34d399");
    R(a + 10, b + 5, 4, 4, "#2fb67f");
    blk(tx, ty);
  }
  function room(ox, oy, type) {
    const w = 10,
      h = 7,
      fl = {
        office: ["#122029", "#15303a"],
        meet: ["#171a2b", "#1c2036"],
        lounge: ["#251c2e", "#2c2237"],
        kitchen: ["#172229", "#1e2c34"],
      }[type],
      I = (i, j) => [ox + 1 + i, oy + 1 + j];
    for (let ty = oy; ty < oy + h; ty++)
      for (let tx = ox; tx < ox + w; tx++) {
        const a = tx * TS,
          b = ty * TS;
        R(a, b, TS, TS, fl[0]);
        if (type == "lounge") R(a, b + 7, TS, 1, fl[1]);
        else if (type == "meet") {
          if ((tx + ty) & 1) R(a, b, TS, TS, fl[1]);
        } else {
          R(a, b, TS, 1, fl[1]);
          R(a, b, 1, TS, fl[1]);
        }
      }
    for (let ty = oy; ty < oy + h; ty++)
      for (let tx = ox; tx < ox + w; tx++) {
        if (
          !(tx == ox || tx == ox + w - 1 || ty == oy || ty == oy + h - 1)
        )
          continue;
        const a = tx * TS,
          b = ty * TS;
        if (ty == oy + h - 1 && (tx == ox + 4 || tx == ox + 5)) {
          R(a, b, TS, TS, "#1b2133");
          continue;
        }
        if (ty == oy) {
          R(a, b, TS, TS, "#1f2536");
          R(a, b, TS, 3, "#2d3550");
          R(a, b + TS - 3, TS, 3, "#0f1220");
        } else {
          R(a, b, TS, TS, "#191e2c");
          R(a, b, TS, 3, "#2d3550");
        }
        blk(tx, ty);
      }
    [2, 6].forEach((k) => {
      const a = (ox + k) * TS,
        b = oy * TS,
        q = (rn() * 3) | 0;
      if (q == 0) {
        R(a + 1, b + 3, 14, 10, "#0b0d14");
        R(a + 2, b + 4, 12, 8, "#17506a");
        R(a + 2, b + 4, 12, 2, "#22d3ee");
      } else if (q == 1) {
        R(a + 3, b + 3, 10, 9, "#4c3d8f");
        R(a + 4, b + 4, 8, 7, "#ff6b4a");
        R(a + 4, b + 8, 8, 3, "#8b5cf6");
      } else {
        R(a + 4, b + 3, 8, 8, "#cfd6e6");
        R(a + 7, b + 5, 1, 4, "#0b0d14");
        R(a + 7, b + 8, 3, 1, "#0b0d14");
      }
    });
    if (type == "office") {
      for (const [i, j] of [
        [1, 0],
        [5, 0],
        [1, 3],
        [5, 3],
      ]) {
        const [tx, ty] = I(i, j),
          a = tx * TS,
          b = ty * TS,
          d = { x: a + 2, y: b - 2 };
        R(a, b + 2, 2 * TS, TS - 3, "#2a3044");
        R(a, b + 2, 2 * TS, 2, "#3b4466");
        R(a + TS + 3, b + 6, 7, 4, "#e5e7eb");
        R(a + TS + 9, b + 4, 3, 3, "#ff6b4a");
        R(a + 3, b + 10, 10, 3, "#0b0d14");
        blk(tx, ty);
        blk(tx + 1, ty);
        desks.push(d);
        chair(tx, ty + 1, "u", "desk", d);
      }
      plant(...I(7, 0));
      plant(...I(0, 4));
    } else if (type == "meet") {
      const [tx, ty] = I(2, 1),
        a = tx * TS,
        b = ty * TS;
      R(a + 1, b + 2, 4 * TS - 2, 2 * TS - 4, "#262d44");
      R(a + 1, b + 2, 4 * TS - 2, 2, "#3a4466");
      R(a + 20, b + 12, 10, 6, "#e5e7eb");
      R(a + 40, b + 16, 5, 4, "#22d3ee");
      for (let i = 0; i < 4; i++) {
        blk(tx + i, ty);
        blk(tx + i, ty + 1);
        chair(tx + i, ty - 1, "d", "meet");
        chair(tx + i, ty + 2, "u", "meet");
      }
      plant(...I(0, 0));
      plant(...I(7, 4));
    } else if (type == "lounge") {
      const [tx, ty] = I(2, 1),
        a = tx * TS,
        b = ty * TS;
      R(a, b, 4 * TS, 3 * TS, "#2b1f45");
      R(a + 2, b + 2, 4 * TS - 4, 3 * TS - 4, "#3b2a66");
      R(a + 6, b + 6, 4 * TS - 12, 3 * TS - 12, "#4a3585");
      const [sx, sy] = I(2, 0);
      R(sx * TS, sy * TS + 3, 3 * TS, TS - 3, "#6d4bd6");
      R(sx * TS, sy * TS + 3, 3 * TS, 4, "#8b6cf0");
      for (let i = 0; i < 3; i++) seat(sx + i, sy, "d", "lounge");
      const [qx, qy] = I(3, 2);
      R(qx * TS + 3, qy * TS + 4, 10, 8, "#2a3044");
      R(qx * TS + 3, qy * TS + 4, 10, 2, "#3b4466");
      blk(qx, qy);
      plant(...I(7, 0));
      plant(...I(0, 4));
    } else {
      for (let i = 0; i < 5; i++) {
        const [tx, ty] = I(1 + i, 0),
          a = tx * TS,
          b = ty * TS;
        R(a, b + 1, TS, TS - 2, "#2d3548");
        R(a, b + 1, TS, 3, "#44506f");
        R(a + 7, b + 6, 2, 6, "#0b0d14");
        blk(tx, ty);
      }
      const [mx, my] = I(6, 0);
      R(mx * TS + 2, my * TS - 1, 12, 15, "#3a4260");
      R(mx * TS + 4, my * TS + 2, 8, 5, "#0b0d14");
      R(mx * TS + 11, my * TS + 9, 2, 2, "#ff6b4a");
      blk(mx, my);
      seat(mx, my + 1, "u", "coffee");
      const [fx, fy] = I(0, 0);
      R(fx * TS + 1, fy * TS - 2, 14, 18, "#46506b");
      R(fx * TS + 12, fy * TS + 4, 2, 5, "#0b0d14");
      blk(fx, fy);
      const [ix, iy] = I(2, 2);
      R(ix * TS, iy * TS + 2, 3 * TS, TS - 3, "#2d3548");
      R(ix * TS, iy * TS + 2, 3 * TS, 3, "#44506f");
      blk(ix, iy);
      blk(ix + 1, iy);
      blk(ix + 2, iy);
      for (const dx of [0, 2]) {
        const a = (ix + dx) * TS,
          b = (iy + 1) * TS;
        R(a + 4, b + 5, 8, 7, "#5b49b8");
        seat(ix + dx, iy + 1, "u", "stool");
      }
      plant(...I(7, 4));
    }
    if (rn() < 0.6 && ox + 10 < cols) plant(ox + 10, oy + h - 1);
  }
  // Visit walkable tiles in queue order. Each tile records its predecessor
  // so the shortest route can be rebuilt from the destination back to the start.
  function bfs(sx, sy, tx, ty) {
    const q = [sy * cols + sx],
      pv = new Int32Array(cols * rows).fill(-1),
      t = ty * cols + tx;
    pv[q[0]] = q[0];
    for (let i = 0; i < q.length && pv[t] < 0; i++) {
      const k = q[i],
        a = k % cols,
        b = (k / cols) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = a + dx,
          ny = b + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const n = ny * cols + nx;
        if (pv[n] >= 0 || solid[n]) continue;
        pv[n] = k;
        q.push(n);
      }
    }
    if (pv[t] < 0) return null;
    const path = [];
    for (let k = t; k != q[0]; k = pv[k])
      path.push([k % cols, (k / cols) | 0]);
    return path.reverse();
  }
  function rt() {
    for (let i = 0; i < 200; i++) {
      const a = (Math.random() * cols) | 0,
        b = (Math.random() * rows) | 0;
      if (!solid[b * cols + a]) return [a, b];
    }
    return [0, 0];
  }
  function go(p, init) {
    const f = seats.filter((s) => !s.occ),
      r = Math.random(),
      k =
        p.g != null
          ? r < ((act[p.g] || 0) > 0 ? 0.85 : 0.12)
            ? "desk"
            : r < 0.6
              ? "coffee"
              : r < 0.8
                ? "lounge"
                : "meet"
          : r < 0.5
            ? "desk"
            : r < 0.62
              ? "coffee"
              : r < 0.78
                ? "lounge"
                : r < 0.9
                  ? "meet"
                  : "stool";
    let pool = f.filter((s) => s.kind == k);
    if (!pool.length) pool = f;
    if (p.seat) p.seat.occ = null;
    p.seat = null;
    const s = pool.length ? pk(pool) : null;
    if (init) {
      const q = s ? [s.tx, s.ty] : rt();
      if (s) {
        s.occ = p;
        p.seat = s;
        p.dir = s.face;
      }
      p.x = q[0] * TS + 8;
      p.y = q[1] * TS + 13;
      p.state = "sit";
      p.t = 2 + Math.random() * 12;
      return;
    }
    const q = s ? [s.tx, s.ty] : rt(),
      path = bfs(
        Math.floor(p.x / TS),
        Math.floor((p.y - 4) / TS),
        q[0],
        q[1],
      );
    if (!path) {
      p.state = "wait";
      p.t = 1;
      return;
    }
    if (s) {
      s.occ = p;
      p.seat = s;
    }
    p.path = path;
    p.state = "walk";
  }
  function upd(p, dt) {
    if (p.state == "walk") {
      const n = p.path[0];
      if (!n) {
        p.state = "sit";
        p.t =
          p.seat && p.seat.kind == "coffee"
            ? 3 + Math.random() * 3
            : p.seat
              ? (p.g != null && (act[p.g] || 0) > 0 ? 16 : 6) +
                Math.random() * 16
              : 2 + Math.random() * 4;
        if (p.seat) p.dir = p.seat.face;
        return;
      }
      const tx = n[0] * TS + 8,
        ty = n[1] * TS + 13,
        dx = tx - p.x,
        dy = ty - p.y,
        d = Math.hypot(dx, dy),
        st = 34 * dt;
      if (d <= st) {
        p.x = tx;
        p.y = ty;
        p.path.shift();
      } else {
        p.x += (dx / d) * st;
        p.y += (dy / d) * st;
      }
      if (Math.abs(dx) > Math.abs(dy)) p.dir = dx > 0 ? "r" : "l";
      else if (d > 0.5) p.dir = dy > 0 ? "d" : "u";
    } else {
      p.t -= dt;
      if (p.t <= 0) go(p);
    }
  }
  function dp(p) {
    const sit = p.state == "sit" && p.seat && p.seat.kind != "coffee",
      wk = p.state == "walk",
      f = wk ? ((T * 8) | 0) & 1 : 0,
      ox = Math.round(p.x) - 5,
      oy = Math.round(p.y) - 15 + (sit ? 3 : 0) - (wk && f ? 1 : 0),
      k = "#0b0d14";
    if (!sit) R(ox + 1, Math.round(p.y) - 1, 10, 3, "rgba(0,0,0,.35)");
    R(ox + 3, oy, 6, 6, p.dir == "u" ? p.hair : p.skin);
    R(ox + 2, oy + 1, 1, 3, p.hair);
    R(ox + 9, oy + 1, 1, 3, p.hair);
    if (p.dir != "u") {
      R(ox + 3, oy, 6, 2, p.hair);
      if (p.dir == "d") {
        R(ox + 4, oy + 3, 1, 1, k);
        R(ox + 7, oy + 3, 1, 1, k);
      } else R(p.dir == "l" ? ox + 3 : ox + 8, oy + 3, 1, 1, k);
    }
    R(ox + 2, oy + 6, 8, 6, p.shirt);
    R(ox + 1, oy + 7, 1, 4, p.shirt);
    R(ox + 10, oy + 7, 1, 4, p.shirt);
    R(ox + 1, oy + 11, 1, 1, p.skin);
    R(ox + 10, oy + 11, 1, 1, p.skin);
    if (!sit) {
      const a = f ? 3 : 2,
        b = f ? 2 : 3;
      R(ox + 3, oy + 12, 2, a, p.pant);
      R(ox + 7, oy + 12, 2, b, p.pant);
      R(ox + 3, oy + 12 + a, 2, 1, k);
      R(ox + 7, oy + 12 + b, 2, 1, k);
    }
  }
  function draw() {
    cx = x;
    x.drawImage(off, 0, 0);
    desks.forEach((d) => {
      const on = d.seat && d.seat.occ && d.seat.occ.state == "sit";
      R(d.x, d.y, 12, 9, "#0b0d14");
      R(d.x + 1, d.y + 1, 10, 6, on ? "#22d3ee" : "#10303a");
      if (on)
        for (let i = 0; i < 3; i++)
          R(
            d.x + 2,
            d.y + 2 + i * 2,
            3 + (((T * 3 + i * 5) | 0) % 6),
            1,
            "#c7f9ff",
          );
      R(d.x + 5, d.y + 9, 2, 2, "#0b0d14");
    });
    [...P].sort((a, b) => a.y - b.y).forEach(dp);
    labels();
  }
  function tc(k) {
    if (!LT || k[0] != "#") return k;
    if (tcc[k]) return tcc[k];
    const r = parseInt(k.slice(1, 3), 16) / 255,
      gg = parseInt(k.slice(3, 5), 16) / 255,
      b = parseInt(k.slice(5, 7), 16) / 255,
      mx = Math.max(r, gg, b),
      mn = Math.min(r, gg, b),
      l = (mx + mn) / 2,
      d = mx - mn;
    let h = 0,
      s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h =
        mx == r
          ? ((gg - b) / d + 6) % 6
          : mx == gg
            ? (b - r) / d + 2
            : (r - gg) / d + 4;
    }
    const L = 0.97 - 0.88 * l,
      C = (1 - Math.abs(2 * L - 1)) * Math.min(1, s * 0.75),
      X = C * (1 - Math.abs((h % 2) - 1)),
      m = L - C / 2,
      q = [
        [C, X, 0],
        [X, C, 0],
        [0, C, X],
        [0, X, C],
        [X, 0, C],
        [C, 0, X],
      ][Math.min(5, h | 0)];
    return (tcc[k] =
      `rgb(${((q[0] + m) * 255) | 0},${((q[1] + m) * 255) | 0},${((q[2] + m) * 255) | 0})`);
  }
  function sync() {
    const goals = getGoals();
    if (!goals) return;
    act = goals.map((goal) => goal.hours);
    P.forEach((p, i) => {
      if (i < goals.length) {
        p.g = i;
        p.shirt = goals[i].color;
        p.name = goals[i].title.slice(0, 10).toUpperCase();
      } else p.g = null;
    });
  }
  function labels() {
    P.forEach((p) => {
      if (p.g == null || !p.name) return;
      cx = x;
      x.font = "bold 6px ui-monospace,Menlo,monospace";
      x.textAlign = "center";
      const w = Math.ceil(x.measureText(p.name).width) + 4,
        px = Math.round(p.x),
        py =
          Math.round(p.y) -
          (p.state == "sit" && p.seat && p.seat.kind != "coffee"
            ? 20
            : 23);
      R((px - w / 2) | 0, py, w, 9, "rgba(9,10,15,.82)");
      R((px - w / 2) | 0, py + 9, w, 1, p.shirt);
      x.fillStyle = "#fff";
      x.fillText(p.name, px, py + 7);
    });
  }
  // Cache the static rooms in an offscreen canvas for reuse on every frame.
  function layout() {
    LT = document.documentElement.dataset.theme == "light";
    ST = 1;
    cols = Math.ceil(W / TS);
    rows = Math.ceil(H / TS);
    solid = new Uint8Array(cols * rows);
    seats = [];
    desks = [];
    sd = 11;
    off = document.createElement("canvas");
    off.width = cols * TS;
    off.height = rows * TS;
    cx = off.getContext("2d");
    for (let ty = 0; ty < rows; ty++)
      for (let tx = 0; tx < cols; tx++) {
        R(
          tx * TS,
          ty * TS,
          TS,
          TS,
          (tx + ty) & 1 ? "#0f131c" : "#11151f",
        );
        R(tx * TS, ty * TS, TS, 1, "#151a27");
        R(tx * TS, ty * TS, 1, TS, "#151a27");
      }
    let n = 0;
    for (let oy = 1; oy + 7 <= rows; oy += 9)
      for (let ox = 1; ox + 10 <= cols; ox += 12) {
        room(
          ox,
          oy,
          ["office", "office", "meet", "lounge", "kitchen", "office"][
            (rn() * 6) | 0
          ],
        );
        n++;
      }
    ST = 0;
    P = [];
    for (let i = 0; i < Math.min(26, Math.max(5, n * 2)); i++) {
      const p = {
        x: 0,
        y: 0,
        path: [],
        seat: null,
        state: "sit",
        t: 0,
        dir: "d",
        skin: pk(SK),
        hair: pk(HR),
        shirt: pk(SH),
        pant: pk(["#252b40", "#1c2030", "#3a3350"]),
      };
      P.push(p);
      go(p, true);
    }
    sync();
  }
  function size() {
    W = Math.ceil(innerWidth / 2);
    H = Math.ceil(innerHeight / 2);
    c.width = W;
    c.height = H;
    layout();
    draw();
  }
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0);
    last = ts;
    T += dt;
    P.forEach((p) => upd(p, dt));
    draw();
    requestAnimationFrame(frame);
  }
  addEventListener("resize", size);
  addEventListener("pointermove", (e) => {
    c.style.setProperty(
      "--ax",
      (0.5 - e.clientX / innerWidth) * 20 + "px",
    );
    c.style.setProperty(
      "--ay",
      (0.5 - e.clientY / innerHeight) * 14 + "px",
    );
  });
  size();
  if (!matchMedia("(prefers-reduced-motion:reduce)").matches)
    requestAnimationFrame(frame);
  return { sync, refresh: size };
}
