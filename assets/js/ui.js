// Shared UI helpers: step-by-step player, SVG builders, chart and network drawing.

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVGNS = "http://www.w3.org/2000/svg";

export function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  if (parent) parent.appendChild(node);
  return node;
}

export function icon(name, cls = "icon") {
  return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

/**
 * Stepper: declarative step-by-step animation.
 * Elements inside the root with [data-from="k"] get .on when step >= k;
 * [data-at="a b"] get .now when step is in the list. Captions come from
 * <ol class="step-captions">; the control bar goes into [data-bar].
 */
export class Stepper {
  constructor(root, { onStep = null, interval = 2400 } = {}) {
    this.root = root;
    this.captions = [...root.querySelectorAll(":scope .step-captions > li")];
    this.count = Math.max(1, this.captions.length);
    this.step = 0;
    this.timer = null;
    this.onStep = onStep;
    this.interval = Number(root.dataset.interval) || interval;
    this.buildBar();
    this.render();
  }

  buildBar() {
    const bar = this.root.querySelector("[data-bar]") || this.root.appendChild(document.createElement("div"));
    bar.classList.add("stepper-bar");
    bar.innerHTML = `
      <button class="btn icon-only" type="button" data-act="back" aria-label="Passo anterior">${icon("stepback")}</button>
      <button class="btn icon-only" type="button" data-act="play" aria-label="Reproduzir animação">${icon("play")}</button>
      <button class="btn icon-only" type="button" data-act="next" aria-label="Próximo passo">${icon("step")}</button>
      <button class="btn icon-only" type="button" data-act="reset" aria-label="Reiniciar animação">${icon("reset")}</button>
      <p class="status" aria-live="polite"></p>`;
    this.bar = bar;
    this.status = bar.querySelector(".status");
    this.playBtn = bar.querySelector('[data-act="play"]');
    bar.addEventListener("click", (e) => {
      const act = e.target.closest("button")?.dataset.act;
      if (act === "back") { this.pause(); this.go(this.step - 1); }
      if (act === "next") { this.pause(); this.go(this.step + 1); }
      if (act === "reset") this.reset();
      if (act === "play") this.toggle();
    });
  }

  go(step) {
    this.step = Math.max(0, Math.min(this.count - 1, step));
    this.render();
  }

  /** Advance one step; returns false when already at the end (deck then moves on). */
  advance() {
    if (this.step >= this.count - 1) return false;
    this.pause();
    this.go(this.step + 1);
    return true;
  }

  retreat() {
    if (this.step <= 0) return false;
    this.pause();
    this.go(this.step - 1);
    return true;
  }

  reset() { this.pause(); this.go(0); }

  toggle() { this.timer ? this.pause() : this.play(); }

  play() {
    if (this.step >= this.count - 1) this.go(0);
    this.timer = setInterval(() => {
      if (this.step >= this.count - 1) { this.pause(); return; }
      this.go(this.step + 1);
    }, reducedMotion() ? Math.max(this.interval, 3200) : this.interval);
    this.updatePlay();
  }

  pause() {
    clearInterval(this.timer);
    this.timer = null;
    this.updatePlay();
  }

  updatePlay() {
    const playing = Boolean(this.timer);
    this.playBtn.innerHTML = icon(playing ? "pause" : "play");
    this.playBtn.setAttribute("aria-label", playing ? "Pausar animação" : "Reproduzir animação");
  }

  render() {
    const s = this.step;
    this.root.dataset.step = s;
    this.root.querySelectorAll("[data-from]").forEach((n) => n.classList.toggle("on", s >= Number(n.dataset.from)));
    this.root.querySelectorAll("[data-hide-until]").forEach((n) => n.classList.toggle("on", s >= Number(n.dataset.hideUntil)));
    this.root.querySelectorAll("[data-at]").forEach((n) => {
      const list = n.dataset.at.split(/\s+/).map(Number);
      n.classList.toggle("now", list.includes(s));
    });
    const caption = this.captions[s]?.innerHTML ?? "";
    this.status.innerHTML = `<b>${s + 1}/${this.count}</b>${caption}`;
    this.bar.querySelector('[data-act="back"]').disabled = s === 0;
    this.bar.querySelector('[data-act="next"]').disabled = s === this.count - 1;
    if (this.onStep) this.onStep(s, this);
  }
}

/** Linear scale helper for charts. */
export function scale(d0, d1, r0, r1) {
  const f = (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
  f.invert = (p) => d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
  return f;
}

/**
 * Draw axes + function curves into an SVG with a viewBox.
 * Returns {x, y, layer} so callers can add markers.
 */
export function plot(svg, { xmin, xmax, ymin, ymax, xticks = [], yticks = [], xfmt = String, yfmt = String,
  margin = { l: 70, r: 20, t: 20, b: 50 }, xlabel = "", ylabel = "" }) {
  const [, , w, h] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
  svg.innerHTML = "";
  const x = scale(xmin, xmax, margin.l, w - margin.r);
  const y = scale(ymin, ymax, h - margin.b, margin.t);
  const g = el("g", {}, svg);
  yticks.forEach((v) => {
    el("line", { class: "grid", x1: x(xmin), x2: x(xmax), y1: y(v), y2: y(v) }, g);
    el("text", { class: "tick", x: margin.l - 10, y: y(v) + 6, "text-anchor": "end", text: yfmt(v) }, g);
  });
  xticks.forEach((v) => {
    el("line", { class: "grid", x1: x(v), x2: x(v), y1: y(ymin), y2: y(ymax) }, g);
    el("text", { class: "tick", x: x(v), y: h - margin.b + 28, "text-anchor": "middle", text: xfmt(v) }, g);
  });
  if (ymin < 0 && ymax > 0) el("line", { class: "axis", x1: x(xmin), x2: x(xmax), y1: y(0), y2: y(0) }, g);
  else el("line", { class: "axis", x1: x(xmin), x2: x(xmax), y1: y(ymin), y2: y(ymin) }, g);
  if (xmin < 0 && xmax > 0) el("line", { class: "axis", x1: x(0), x2: x(0), y1: y(ymin), y2: y(ymax) }, g);
  else el("line", { class: "axis", x1: x(xmin), x2: x(xmin), y1: y(ymin), y2: y(ymax) }, g);
  if (xlabel) el("text", { class: "lbl", x: x(xmax), y: h - 6, "text-anchor": "end", text: xlabel }, g);
  if (ylabel) el("text", { class: "lbl", x: margin.l + 8, y: margin.t + 4, text: ylabel, "dominant-baseline": "hanging" }, g);
  return { x, y, layer: el("g", {}, svg) };
}

export function pathOf(fn, x, y, x0, x1, n = 240, clip = null) {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const v = x0 + ((x1 - x0) * i) / n;
    let fv = fn(v);
    if (clip) fv = Math.max(clip[0], Math.min(clip[1], fv));
    d += `${i ? "L" : "M"}${x(v).toFixed(2)} ${y(fv).toFixed(2)}`;
  }
  return d;
}

/**
 * Abbreviated MLP drawing. Columns show a few nodes plus an ellipsis and the
 * real dimension as a label; it never claims a layer has the drawn count.
 */
export function drawNet(svg, { real = [26, 64, 64, 64, 3], shown = [6, 7, 7, 7, 3],
  names = ["Entrada", "Oculta 1", "Oculta 2", "Oculta 3", "Saída"], subs = null,
  top = 30, bottom = 90, edgeLabels = null, groups = null, biases = false } = {}) {
  const [, , w, h] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
  svg.innerHTML = "";
  const left = 110, right = w - 110;
  const xs = real.map((_, i) => left + ((right - left) * i) / (real.length - 1));
  const usable = h - top - bottom;
  const spacing = Math.min(46, usable / 8.2);
  const cols = shown.map((n, i) => {
    const hasGap = real[i] > n;
    const slots = hasGap ? n + 1 : n;
    const y0 = top + usable / 2 - ((slots - 1) * spacing) / 2;
    const pts = [];
    for (let k = 0; k < slots; k++) {
      if (hasGap && k === Math.floor(slots / 2)) { pts.gap = y0 + k * spacing; continue; }
      pts.push([xs[i], y0 + k * spacing]);
    }
    return pts;
  });
  const edgeLayers = [];
  for (let i = 0; i < cols.length - 1; i++) {
    const cls = groups ? `edges ${groups[i]}` : "edges";
    const g = el("g", { class: cls, "data-layer": i + 1 }, svg);
    cols[i].forEach(([x1, y1]) => cols[i + 1].forEach(([x2, y2]) => el("line", { class: "edge", x1, y1, x2, y2 }, g)));
    edgeLayers.push(g);
  }
  const colGroups = cols.map((pts, i) => {
    const g = el("g", { class: "col", "data-col": i }, svg);
    pts.forEach(([x, y], k) => {
      const isOut = i === cols.length - 1 && real[i] === 3;
      const cls = isOut ? `node out-${["ataque", "defesa", "agarrao"][k]}` : "node";
      el("circle", { class: cls, cx: x, cy: y, r: i === cols.length - 1 ? 17 : 13 }, g);
    });
    if (pts.gap) el("text", { class: "dots", x: xs[i], y: pts.gap + 10, "text-anchor": "middle", text: "⋮" }, g);
    el("text", { class: "clabel", x: xs[i], y: h - bottom + 44, "text-anchor": "middle", text: `${names[i]} · ${real[i]}` }, g);
    if (subs?.[i]) el("text", { class: "csub", x: xs[i], y: h - bottom + 72, "text-anchor": "middle", text: subs[i] }, g);
    if (biases && i > 0) {
      const lastY = pts[pts.length - 1][1];
      el("rect", { class: "bias", x: xs[i] - 24, y: lastY + 26, width: 48, height: 24, rx: 6 }, g);
      el("text", { class: "biaslbl", x: xs[i], y: lastY + 43, "text-anchor": "middle", text: `+b${"₁₂₃₄"[i - 1]}` }, g);
    }
    return g;
  });
  if (edgeLabels) {
    edgeLabels.forEach((t, i) => el("text", {
      class: "elabel", x: (xs[i] + xs[i + 1]) / 2, y: top - 6, "text-anchor": "middle", text: t,
    }, svg));
  }
  // output class labels
  const out = cols[cols.length - 1];
  if (real[real.length - 1] === 3) {
    ["ataque", "defesa", "agarrão"].forEach((t, k) => el("text", {
      class: "csub", x: out[k][0] + 30, y: out[k][1] + 6, text: t,
    }, svg));
  }
  return { cols: colGroups, edges: edgeLayers };
}
