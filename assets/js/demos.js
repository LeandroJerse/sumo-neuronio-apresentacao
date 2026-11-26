// Interactive demonstrations. Every number shown is computed with nn.js,
// which mirrors the project's Python code.
import * as nn from "./nn.js";
import { el, icon, plot, pathOf, drawNet, reducedMotion } from "./ui.js";

const ICON = { ataque: "ataque", defesa: "defesa", agarrao: "agarrao", nenhum: "nenhum" };
const mvHTML = (a) => `<span class="mv ${a}">${icon(ICON[a])}${nn.LABEL[a]}</span>`;
const short = (v) => {
  if (!Number.isFinite(v)) return nn.fmt(v);
  const r = Math.round(v * 10000) / 10000;
  const s = (r === 0 ? 0 : r).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
  return s.replace("-", "−");
};
const num = (input, fallback = 0) => {
  const v = parseFloat(String(input.value).replace(",", "."));
  input.setAttribute("aria-invalid", String(!Number.isFinite(v)));
  return Number.isFinite(v) ? v : fallback;
};
const shared = { softmaxProbs: [0.6652, 0.2447, 0.09] };

// ---------------------------------------------------------------- one-hot
function onehot(root) {
  const cells = root.querySelector("[data-oh-cells]");
  const code = root.querySelector("[data-oh-code]");
  cells.innerHTML = nn.SLOTS.map((s, i) => `
    <div class="stack" style="gap:10px;align-items:center">
      <div class="cell" data-slot="${s}" style="width:96px;height:96px;font-size:42px"><span class="ix" style="top:-24px;font-size:16px">${i}</span>0</div>
      <span class="mv ${s} small">${icon(ICON[s])}${nn.LABEL[s]}</span>
    </div>`).join("");
  const update = () => {
    const value = root.querySelector('input[name="oh"]:checked').value;
    const vec = nn.oneHot(value);
    cells.querySelectorAll(".cell").forEach((c, i) => {
      const on = vec[i] === 1;
      c.className = `cell${on ? ` one ${nn.SLOTS[i]}` : ""}`;
      c.lastChild.textContent = String(vec[i]);
      c.style.transform = on && !reducedMotion() ? "translateY(-6px)" : "";
    });
    code.textContent = `_one_hot("${value}")  →  [${vec.join(", ")}]`;
  };
  root.addEventListener("change", update);
  update();
}

// ---------------------------------------------------------------- encoder (26 inputs)
function encoder(root) {
  const sides = { player: root.querySelector('[data-enc-side="player"]'), ai: root.querySelector('[data-enc-side="ai"]') };
  const defaults = { player: ["ataque", "defesa", "ataque"], ai: ["agarrao", "ataque", "defesa"] };
  const labels = ["t−1", "t−2", "t−3"];
  for (const [side, box] of Object.entries(sides)) {
    box.querySelector("[data-enc-selects]").innerHTML = labels.map((l, k) => `
      <label class="field grow">${l}
        <select data-k="${k}" aria-label="${side === "player" ? "Você" : "Neurônio"}, ${l}" style="min-height:44px;border-radius:10px;border:2px solid var(--line);background:#0d0b14;padding:0 8px;font-size:var(--fs-tiny)">
          ${nn.ACTIONS.map((a) => `<option value="${a}" ${defaults[side][k] === a ? "selected" : ""}>${nn.LABEL[a]}</option>`).join("")}
          <option value="nenhum">Nenhum</option>
        </select>
      </label>`).join("");
  }
  const lifeInputs = { pl: root.querySelector('[data-enc-life="pl"]'), ai: root.querySelector('[data-enc-life="ai"]') };
  const lifeOut = { pl: root.querySelector('[data-enc-out="pl"]'), ai: root.querySelector('[data-enc-out="ai"]') };
  const note = root.querySelector("[data-enc-note]");
  const vecBox = root.querySelector("[data-enc-vec]");
  const code = root.querySelector("[data-enc-code]");

  const groupHTML = (g) => {
    const cls = g.side === "jogador" ? "j" : "ia";
    const ids = [];
    for (let i = g.from; i <= g.to; i++) ids.push(i);
    return `<div class="vgroup"><span class="gl ${cls}">${g.label}</span><div class="vec">${ids.map((i) =>
      `<div class="cell${g.from === g.to ? " life" : ""}" data-i="${i}"><span class="ix">${i}</span><span>0</span></div>`).join("")}</div></div>`;
  };
  const G = nn.FEATURE_GROUPS;
  vecBox.innerHTML = `
    <div class="row" style="gap:22px;flex-wrap:wrap">${G.slice(0, 3).map(groupHTML).join("")}</div>
    <div class="row" style="gap:22px;flex-wrap:wrap">${G.slice(3, 6).map(groupHTML).join("")}</div>
    <div class="row" style="gap:22px;flex-wrap:wrap">${G.slice(6).map(groupHTML).join("")}</div>`;

  const read = (side) => [...sides[side].querySelectorAll("select")].map((s) => s.value);

  function update() {
    const rounds = Number(root.querySelector('input[name="enc-r"]:checked').value);
    for (const side of Object.keys(sides)) {
      sides[side].querySelectorAll("select").forEach((s, k) => {
        const active = k < rounds;
        s.disabled = !active;
        if (!active) s.value = "nenhum";
        else if (s.value === "nenhum") s.value = defaults[side][k];
        s.querySelector('option[value="nenhum"]').disabled = active;
      });
    }
    const playerLast = read("player");
    const aiLast = read("ai");
    let lives = { pl: Number(lifeInputs.pl.value), ai: Number(lifeInputs.ai.value) };
    if (rounds < 3) {
      // With at most 2 rounds played the whole history is visible: lives follow from the rules.
      lives = { pl: 10, ai: 10 };
      for (let k = rounds - 1; k >= 0; k--) {
        const r = nn.roundResult(playerLast[k], aiLast[k]);
        if (r === "jogador") lives.ai -= 1;
        if (r === "ia") lives.pl -= 1;
      }
      lifeInputs.pl.value = lives.pl; lifeInputs.ai.value = lives.ai;
      note.textContent = rounds === 0
        ? "Início da partida: os seis blocos valem “nenhum” e as vidas são 10 e 10."
        : `Com ${rounds} rodada(s) jogada(s), as vidas decorrem do histórico pelas regras (vidas ajustáveis só em “3 ou mais”).`;
    } else {
      note.textContent = "Com 3 ou mais rodadas, as mais antigas não aparecem na entrada; ajuste as vidas livremente.";
    }
    lifeInputs.pl.disabled = lifeInputs.ai.disabled = rounds < 3;
    lifeOut.pl.textContent = lives.pl; lifeOut.ai.textContent = lives.ai;

    const x = nn.encode({ playerLast, aiLast, playerLives: lives.pl, aiLives: lives.ai });
    const blocks = [...playerLast, ...aiLast];
    vecBox.querySelectorAll(".cell").forEach((c) => {
      const i = Number(c.dataset.i);
      const v = x[i];
      if (i < 24) {
        const slot = nn.SLOTS[i % 4];
        const on = v === 1;
        c.className = `cell${on ? ` one ${slot}` : ""}`;
        c.title = `x[${i}] = ${v} (${nn.LABEL[slot]}${on ? ", ativo" : ""}; bloco: ${nn.LABEL[blocks[Math.floor(i / 4)]]})`;
        c.lastChild.textContent = String(v);
      } else {
        c.lastChild.textContent = v.toFixed(1).replace(".", ",");
        c.title = `x[${i}] = ${v}`;
      }
    });
    const chunk = (a, b) => x.slice(a, b).map((v) => (Number.isInteger(v) ? v : v.toFixed(1))).join(",");
    code.textContent = `encode(ctx) →\n[${chunk(0, 4)}, ${chunk(4, 8)}, ${chunk(8, 12)},   # você\n ${chunk(12, 16)}, ${chunk(16, 20)}, ${chunk(20, 24)},   # IA\n ${x[24].toFixed(1)}, ${x[25].toFixed(1)}]   # vidas / 10`;
  }
  root.addEventListener("change", update);
  root.addEventListener("input", (e) => { if (e.target.type === "range") update(); });
  update();
}

// ---------------------------------------------------------------- single neuron
function neuron(root) {
  const DEF = { x: [1, 0, 0.8], w: [0.4, -0.2, 0.5], b: -0.1 };
  const tbody = root.querySelector("[data-nr-rows]");
  tbody.innerHTML = [0, 1, 2].map((i) => `<tr>
      <td class="mono">${i + 1}</td>
      <td><input type="number" step="0.1" min="-3" max="3" data-nr-x="${i}" value="${DEF.x[i]}" aria-label="entrada x${i + 1}"></td>
      <td><input type="number" step="0.1" min="-3" max="3" data-nr-w="${i}" value="${DEF.w[i]}" aria-label="peso w${i + 1}"></td>
      <td class="num" data-nr-p="${i}"></td></tr>`).join("");
  const bInput = root.querySelector("[data-nr-b]");
  const out = (k) => root.querySelector(`[data-nr="${k}"]`);
  const line = root.querySelector("[data-nr-line]");
  const svg = root.querySelector("[data-nr-chart]");
  const P = plot(svg, { xmin: -4, xmax: 4, ymin: -0.6, ymax: 0.6, xticks: [-4, -2, 0, 2, 4], yticks: [-0.5, 0, 0.5],
    yfmt: (v) => nn.fmt(v, 1), xfmt: (v) => String(v).replace("-", "−"), xlabel: "z", margin: { l: 64, r: 16, t: 20, b: 46 } });
  el("path", { class: "curve", d: pathOf(nn.act, P.x, P.y, -4, 4) }, P.layer);
  const guideV = el("line", { class: "guide" }, P.layer);
  const guideH = el("line", { class: "guide" }, P.layer);
  const dot = el("circle", { class: "marker", r: 11 }, P.layer);
  const lbl = el("text", { class: "lbl", "font-size": 22 }, P.layer);

  function update() {
    const x = [0, 1, 2].map((i) => num(root.querySelector(`[data-nr-x="${i}"]`)));
    const w = [0, 1, 2].map((i) => num(root.querySelector(`[data-nr-w="${i}"]`)));
    const b = num(bInput);
    const r = nn.neuron(x, w, b);
    r.products.forEach((p, i) => { root.querySelector(`[data-nr-p="${i}"]`).textContent = short(p); });
    out("sum").textContent = short(r.sum);
    out("b").textContent = (b >= 0 ? "+ " : "− ") + short(Math.abs(b));
    out("z").textContent = short(r.z);
    out("h").textContent = nn.fmt(r.h, 4);
    const terms = x.map((xi, i) => `${short(xi)}(${short(w[i])})`).join(" + ");
    line.textContent = `z = ${terms} ${b >= 0 ? "+" : "−"} ${short(Math.abs(b))} = ${short(r.z)}\nh = 0,5·tanh(${short(r.z)}) ≈ ${nn.fmt(r.h, 4)}`;
    const zc = Math.max(-4, Math.min(4, r.z));
    const cx = P.x(zc), cy = P.y(nn.act(zc));
    dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
    guideV.setAttribute("x1", cx); guideV.setAttribute("x2", cx); guideV.setAttribute("y1", P.y(0)); guideV.setAttribute("y2", cy);
    guideH.setAttribute("x1", P.x(0)); guideH.setAttribute("x2", cx); guideH.setAttribute("y1", cy); guideH.setAttribute("y2", cy);
    lbl.setAttribute("x", Math.min(cx + 16, 420)); lbl.setAttribute("y", cy - 16);
    lbl.textContent = Math.abs(r.z) > 4 ? `z = ${short(r.z)} (fora do eixo)` : `(${short(r.z)}; ${nn.fmt(r.h, 4)})`;
  }
  root.addEventListener("input", update);
  root.querySelector("[data-nr-reset]").addEventListener("click", () => {
    [0, 1, 2].forEach((i) => {
      root.querySelector(`[data-nr-x="${i}"]`).value = DEF.x[i];
      root.querySelector(`[data-nr-w="${i}"]`).value = DEF.w[i];
    });
    bInput.value = DEF.b;
    update();
  });
  update();
}

// ---------------------------------------------------------------- activation curve
function activation(root) {
  const svg = root.querySelector("[data-act-chart]");
  const P = plot(svg, { xmin: -4, xmax: 4, ymin: -0.6, ymax: 0.6, xticks: [-4, -3, -2, -1, 0, 1, 2, 3, 4],
    yticks: [-0.5, -0.25, 0, 0.25, 0.5], yfmt: (v) => nn.fmt(v, 2), xfmt: (v) => String(v).replace("-", "−"), xlabel: "z" });
  el("rect", { class: "sat", x: P.x(-4), y: P.y(0.6), width: P.x(-2) - P.x(-4), height: P.y(-0.6) - P.y(0.6) }, P.layer);
  el("rect", { class: "sat", x: P.x(2), y: P.y(0.6), width: P.x(4) - P.x(2), height: P.y(-0.6) - P.y(0.6) }, P.layer);
  el("text", { class: "tick", x: P.x(-3), y: P.y(0.53), "text-anchor": "middle", text: "saturação" }, P.layer);
  el("text", { class: "tick", x: P.x(3), y: P.y(-0.5), "text-anchor": "middle", text: "saturação" }, P.layer);
  el("path", { class: "curve2", d: pathOf(nn.dact, P.x, P.y, -4, 4) }, P.layer);
  el("path", { class: "curve", d: pathOf(nn.act, P.x, P.y, -4, 4) }, P.layer);
  const dotD = el("circle", { r: 8, fill: "#82deff", stroke: "#1c1414", "stroke-width": 3 }, P.layer);
  const dot = el("circle", { class: "marker", r: 12 }, P.layer);
  const input = root.querySelector("[data-act-z]");
  const out = (k) => root.querySelector(`[data-act-out="${k}"]`);
  function update() {
    const z = Number(input.value);
    dot.setAttribute("cx", P.x(z)); dot.setAttribute("cy", P.y(nn.act(z)));
    dotD.setAttribute("cx", P.x(z)); dotD.setAttribute("cy", P.y(nn.dact(z)));
    out("z").textContent = nn.fmt(z, 2);
    out("f").textContent = nn.fmt(nn.act(z), 4);
    out("d").textContent = nn.fmt(nn.dact(z), 4);
    const a = Math.abs(z);
    out("zone").textContent = a < 0.5 ? "Região quase linear: f(z) ≈ 0,5·z."
      : a < 2 ? "Transição: a curva começa a achatar."
        : "Saturação: f′(z) < 0,036; quase nenhum gradiente passa.";
  }
  input.addEventListener("input", update);
  update();
}

// ---------------------------------------------------------------- forward shapes
function forward(root) {
  const shapes = (B) => [`${B} × 26`, `${B} × 64`, `${B} × 64`, `${B} × 64`, `${B} × 3`];
  const note = root.querySelector("[data-fw-note]");
  function update() {
    const B = root.querySelector('input[name="fw-b"]:checked').value;
    const train = B !== "1";
    shapes(B).forEach((s, i) => { root.querySelector(`[data-fw="${i}"]`).textContent = s; });
    root.querySelector('[data-fw="5"]').textContent = train ? "1 número" : "1 × 3";
    root.querySelector("[data-fw-last]").textContent = train ? "Entropia cruzada" : "Softmax";
    root.querySelector("[data-fw-lastsub]").textContent = train ? "perda média do lote" : "probabilidades";
    note.innerHTML = train
      ? "<strong>Treino:</strong> lote de <span class=\"mono\">min(128, N)</span> linhas sorteadas. Os logits 128 × 3 vão direto para <code>cross_entropy</code>, que devolve a perda média. Sem softmax antes."
      : "<strong>Partida:</strong> <code>predict_proba()</code> monta um tensor 1 × 26, roda sem gradientes (<code>no_grad</code>) e aplica <code>softmax</code> nos 3 logits.";
  }
  root.addEventListener("change", update);
  update();
}

// ---------------------------------------------------------------- softmax
function softmax(root) {
  const sliders = root.querySelector("[data-sm-sliders]");
  const init = [2, 1, 0];
  sliders.innerHTML = nn.ACTIONS.map((a, i) => `
    <label class="field">${mvHTML(a)} logit <span class="mono">z<sub>${i}</sub></span> = <output data-sm-o="${i}">${init[i]}</output>
      <input type="range" min="-5" max="15" step="0.1" value="${init[i]}" data-sm-z="${i}"></label>`).join("");
  const rows = root.querySelector("[data-sm-rows]");
  const bars = root.querySelector("[data-sm-bars]");
  bars.innerHTML = nn.ACTIONS.map((a) => `<div class="bar-row">${mvHTML(a)}<div class="bar-track"><div class="bar-fill ${a}"></div></div><span class="v"></span></div>`).join("");
  function update() {
    const z = nn.ACTIONS.map((_, i) => Number(root.querySelector(`[data-sm-z="${i}"]`).value));
    z.forEach((v, i) => { root.querySelector(`[data-sm-o="${i}"]`).textContent = nn.fmt(v, 1); });
    const r = nn.softmax(z);
    shared.softmaxProbs = r.probs;
    rows.innerHTML = nn.ACTIONS.map((a, i) => `<tr><td>${mvHTML(a)}</td><td class="num">${nn.fmt(z[i], 1)}</td><td class="num">${nn.fmt(r.shifted[i], 1)}</td><td class="num">${nn.fmt(r.exps[i], 4)}</td><td class="num">${nn.fmt(r.probs[i], 4)}</td></tr>`).join("");
    root.querySelector("[data-sm-sumexp]").textContent = nn.fmt(r.sum, 4);
    root.querySelector("[data-sm-sum]").textContent = nn.fmt(r.probs.reduce((s, p) => s + p, 0), 4);
    bars.querySelectorAll(".bar-row").forEach((row, i) => {
      row.querySelector(".bar-fill").style.width = `${r.probs[i] * 100}%`;
      row.querySelector(".v").textContent = nn.pct(r.probs[i], 1);
    });
    document.dispatchEvent(new CustomEvent("softmax-change"));
  }
  root.addEventListener("input", update);
  root.querySelectorAll("[data-sm-preset]").forEach((b) => b.addEventListener("click", () => {
    b.dataset.smPreset.split(",").map(Number).forEach((v, i) => { root.querySelector(`[data-sm-z="${i}"]`).value = v; });
    update();
  }));
  update();
}

// ---------------------------------------------------------------- sampling + counter
function sampling(root) {
  let source = "0.7,0.2,0.1";
  const pl = root.querySelector("[data-sp-player]");
  const ai = root.querySelector("[data-sp-ai]");
  const obs = root.querySelector("[data-sp-obs]");
  const summary = root.querySelector("[data-sp-summary]");
  const rowsHTML = () => nn.ACTIONS.map((a) => `<div class="bar-row">${mvHTML(a)}<div class="bar-track"><div class="bar-fill ${a}"></div></div><span class="v"></span></div>`).join("");
  pl.innerHTML = rowsHTML(); ai.innerHTML = rowsHTML();
  const probs = () => {
    if (source === "uniform") return [1 / 3, 1 / 3, 1 / 3];
    if (source === "softmax") return shared.softmaxProbs;
    return source.split(",").map(Number);
  };
  const fill = (box, values) => box.querySelectorAll(".bar-row").forEach((row, i) => {
    row.querySelector(".bar-fill").style.width = `${values[i] * 100}%`;
    row.querySelector(".v").textContent = nn.pct(values[i], 1);
  });
  function update() {
    const p = probs();
    fill(pl, p);
    fill(ai, nn.aiDistribution(p));
    obs.innerHTML = "";
    summary.textContent = "Frequências observadas aparecem aqui, ao lado das teóricas.";
  }
  root.querySelectorAll("[data-sp-preset]").forEach((b) => b.addEventListener("click", () => {
    source = b.dataset.spPreset;
    root.querySelectorAll("[data-sp-preset]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    update();
  }));
  document.addEventListener("softmax-change", () => { if (source === "softmax") update(); });
  root.querySelector("[data-sp-draw]").addEventListener("click", () => {
    const p = probs();
    const theo = nn.aiDistribution(p);
    const counts = { ataque: 0, defesa: 0, agarrao: 0 };
    for (let n = 0; n < 100; n++) {
      const predicted = nn.ACTIONS[nn.weightedIndex(p, Math.random)];
      counts[nn.counter(predicted)] += 1;
    }
    obs.innerHTML = nn.ACTIONS.map((a, i) => `<div class="bar-row"><span class="small">IA: ${mvHTML(a)}</span>
      <div class="bar-track" style="color:var(--${{ ataque: "atk", defesa: "def", agarrao: "grab" }[a]})"><div class="bar-fill obs" style="width:${counts[a]}%"></div></div>
      <span class="v">${counts[a]}/100</span></div>`).join("");
    summary.textContent = `Observado nesta simulação: ${nn.ACTIONS.map((a, i) => `${nn.LABEL[a]} ${counts[a]}% (teórico ${nn.pct(theo[i], 0)})`).join(" · ")}. Clique de novo: muda.`;
  });
  update();
}

// ---------------------------------------------------------------- data mix (200-real rule)
function mix(root) {
  const nrIn = root.querySelector("[data-mix-nr]");
  const out = (k) => root.querySelector(`[data-mix-out="${k}"]`);
  const branchBox = root.querySelector("[data-mix-branch]");
  const mass = root.querySelector("[data-mix-mass]");
  const batchOut = root.querySelector("[data-mix-batch]");
  const w = (v) => (v === 0 ? "—" : v.toLocaleString("pt-BR", { maximumSignificantDigits: 4 }));
  const state = () => ({ nr: Number(nrIn.value), nf: Number(root.querySelector('input[name="mix-nf"]:checked').value) });
  function update() {
    const { nr, nf } = state();
    const p = nn.samplingPlan(nf, nr);
    out("nr").textContent = nn.int(nr);
    const text = {
      mix: ["Mistura 50/50", `Menos de 200 reais e os dois grupos existem: ${nn.int(nf + nr)} linhas, cada grupo com metade da massa.`],
      real: ["Só reais", nr >= 200 ? "200 ou mais rodadas reais: sintéticos ficam de fora; pesos iguais." : "Só há reais: pesos iguais."],
      "fake-only": ["Só sintéticos", "Ainda não há rodada real: pesos iguais entre os sintéticos."],
      empty: ["Sem dados", "Erro: “Sem dados para treinar.”"],
    }[p.branch];
    branchBox.innerHTML = `<b style="font-family:var(--display);font-size:30px;color:var(--gold)">${text[0]}</b><span class="small">${text[1]}</span>`;
    const mf = p.massFake ?? 0, mr = p.massReal ?? 0;
    mass.innerHTML = `
      ${mf > 0 ? `<div style="width:${mf * 100}%;background:var(--arena);color:var(--ink);display:grid;place-items:center;font-weight:700;font-size:20px">sintéticos ${nn.pct(mf, 0)}</div>` : ""}
      ${mr > 0 ? `<div style="width:${mr * 100}%;background:var(--player);color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px">reais ${nn.pct(mr, 0)}</div>` : ""}`;
    out("wf").textContent = w(p.branch === "mix" ? p.wFake : p.wFake ? 1 : 0);
    out("wr").textContent = w(p.branch === "mix" ? p.wReal : p.wReal ? 1 : 0);
    out("ratio").innerHTML = p.branch === "mix"
      ? `Cada real pesa <b class="gold">${(p.wReal / p.wFake).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}×</b> um sintético.`
      : p.branch === "real" ? "Todos os exemplos usados têm o mesmo peso." : p.branch === "fake-only" ? "Todos os exemplos usados têm o mesmo peso." : "";
    batchOut.innerHTML = "Sorteio com reposição, como <code>torch.multinomial</code>.";
    root.querySelector("[data-mix-draw]").disabled = p.branch === "empty";
  }
  root.querySelector("[data-mix-draw]").addEventListener("click", () => {
    const { nr, nf } = state();
    const p = nn.samplingPlan(nf, nr);
    const B = Math.min(nn.BATCH, p.rows);
    let fake = 0;
    const realRows = new Set();
    for (let n = 0; n < B; n++) {
      if (Math.random() < (p.massFake ?? 0)) fake += 1;
      else realRows.add(Math.floor(Math.random() * nr));
    }
    const real = B - fake;
    batchOut.innerHTML = `Lote de ${B}: <b>${fake}</b> sintéticos, <b>${real}</b> reais${real ? ` (${realRows.size} linhas reais distintas: houve repetição de ${real - realRows.size})` : ""}. Sorteie de novo: muda.`;
  });
  root.addEventListener("input", update);
  root.addEventListener("change", update);
  update();
}

// ---------------------------------------------------------------- cross-entropy
function loss(root) {
  const svg = root.querySelector("[data-loss-chart]");
  const P = plot(svg, { xmin: 0, xmax: 1, ymin: 0, ymax: 5, xticks: [0, 0.25, 0.5, 0.75, 1], yticks: [0, 1, 2, 3, 4, 5],
    xfmt: (v) => nn.fmt(v, 2), yfmt: (v) => String(v), xlabel: "p_y", ylabel: "L" });
  el("path", { class: "curve", d: pathOf((p) => -Math.log(p), P.x, P.y, Math.exp(-5), 1, 300) }, P.layer);
  el("text", { class: "lbl", x: P.x(0.07), y: P.y(4.55), text: "→ ∞ quando p_y → 0" }, P.layer);
  const guide = el("line", { class: "guide" }, P.layer);
  const dot = el("circle", { class: "marker", r: 12 }, P.layer);
  const input = root.querySelector("[data-loss-p]");
  const out = (k) => root.querySelector(`[data-loss-out="${k}"]`);
  function update() {
    const p = Number(input.value);
    const L = nn.crossEntropy(p);
    out("p").textContent = nn.fmt(p, 2);
    const shown = Math.min(L, 5);
    dot.setAttribute("cx", P.x(p)); dot.setAttribute("cy", P.y(shown));
    guide.setAttribute("x1", P.x(p)); guide.setAttribute("x2", P.x(p)); guide.setAttribute("y1", P.y(0)); guide.setAttribute("y2", P.y(shown));
    out("L").textContent = L === Infinity ? "L = +∞" : `L = ${nn.fmt(L, 3)}`;
    out("msg").textContent = p === 0
      ? "Limite: −ln p → +∞ quando p → 0⁺. Exibimos o limite em vez de calcular −ln 0. No PyTorch a perda vem dos logits e p nunca é exatamente 0."
      : L > 5 ? "Fora da escala do gráfico (marcador no topo)." : p >= 0.9 ? "Previsão confiante e correta: perda pequena." : p <= 0.1 ? "Pouca probabilidade no golpe certo: perda grande." : "";
  }
  input.addEventListener("input", update);
  update();
}

// ---------------------------------------------------------------- cosine schedule
function cosine(root) {
  const svg = root.querySelector("[data-cos-chart]");
  const P = plot(svg, { xmin: 1, xmax: 225, ymin: 0, ymax: 1, xticks: [1, 57, 113, 169, 225], yticks: [0, 0.5, 1],
    yfmt: (v) => nn.fmt(v, 1), xlabel: "passo t", ylabel: "c(t)", margin: { l: 64, r: 20, t: 24, b: 50 } });
  el("path", { class: "curve", d: pathOf((t) => nn.cosine(t), P.x, P.y, 1, 225, 224) }, P.layer);
  const guide = el("line", { class: "guide" }, P.layer);
  const dot = el("circle", { class: "marker", r: 11 }, P.layer);
  const input = root.querySelector("[data-cos-t]");
  const out = (k) => root.querySelector(`[data-cos-out="${k}"]`);
  const lr = (v) => (v === 0 ? "0" : v.toLocaleString("pt-BR", { maximumSignificantDigits: 4 }));
  function update() {
    const t = Number(input.value);
    const c = nn.cosine(t);
    const cz = Math.abs(c) < 1e-12 ? 0 : c;
    dot.setAttribute("cx", P.x(t)); dot.setAttribute("cy", P.y(cz));
    guide.setAttribute("x1", P.x(t)); guide.setAttribute("x2", P.x(t)); guide.setAttribute("y1", P.y(0)); guide.setAttribute("y2", P.y(cz));
    dot.setAttribute("fill", cz === 0 ? "#da4048" : "");
    out("t").textContent = String(t);
    out("c").textContent = nn.fmt(cz, 4);
    out("m").textContent = lr(nn.LR_MUON * cz);
    out("a").textContent = lr(nn.LR_ADAMW * cz);
    out("m1").textContent = lr(nn.LR_MUON * cz * nn.muonAdjust(64, 26));
    out("msg").textContent = t === 225 ? "Taxa zero: ainda há forward e backward, mas a atualização não muda os parâmetros."
      : t === 1 ? "Passo 1: taxas-base, sem warmup." : t === 113 ? "Metade do caminho: fator 0,5." : "";
  }
  input.addEventListener("input", update);
  update();
}

// ---------------------------------------------------------------- orthogonal illustration
function ortho(svg) {
  const panels = [
    { cx: 90, r: 40, rot: 0, label: "x" },
    { cx: 270, r: 40, rot: 30, label: "Qx" },
    { cx: 452, r: 88, rot: 30, label: "2,2 · Qx" },
  ];
  const cy = 118;
  panels.forEach((p, i) => {
    el("circle", { cx: p.cx, cy, r: p.r, fill: "none", stroke: "#5a4646", "stroke-width": 2, "stroke-dasharray": "5 5" }, svg);
    const a = (p.rot * Math.PI) / 180;
    const v1 = [Math.cos(a) * p.r, -Math.sin(a) * p.r];
    const v2 = [-Math.sin(a) * p.r, -Math.cos(a) * p.r];
    el("line", { x1: p.cx, y1: cy, x2: p.cx + v1[0], y2: cy + v1[1], stroke: "#eeba56", "stroke-width": 4, "stroke-linecap": "round" }, svg);
    el("line", { x1: p.cx, y1: cy, x2: p.cx + v2[0], y2: cy + v2[1], stroke: "#82deff", "stroke-width": 4, "stroke-linecap": "round" }, svg);
    el("text", { class: "lbl", x: p.cx, y: 238, "text-anchor": "middle", text: p.label }, svg);
    if (i < 2) el("text", { class: "tick", x: [180, 337][i], y: cy + 6, "text-anchor": "middle", text: "→" }, svg);
  });
}

// ---------------------------------------------------------------- networks (drawn once; steppers highlight)
export function nets() {
  const arch = document.querySelector('[data-net="arch"]');
  const archNet = drawNet(arch, {
    subs: ["", "W₁ 64×26 · 0,5·tanh", "W₂ 64×64 · 0,5·tanh", "W₃ 64×64 · 0,5·tanh", "W₄ 3×64 · logits"],
    top: 20, bottom: 110,
  });
  const back = document.querySelector('[data-net="back"]');
  const backNet = drawNet(back, { top: 14, bottom: 70, shown: [5, 6, 6, 6, 3] });
  const optim = document.querySelector('[data-net="optim"]');
  drawNet(optim, { top: 14, bottom: 80, shown: [5, 6, 6, 6, 3], groups: ["muon", "muon", "muon", "adamw"], biases: true });
  return {
    arch: (s) => {
      archNet.cols.forEach((g, i) => g.classList.toggle("hot", s > 0 && i === s - 1));
      archNet.edges.forEach((g, i) => g.classList.toggle("hot", s > 1 && i === s - 2));
    },
    backprop: (s) => {
      const firstCol = { 0: 9, 1: 4, 2: 3, 3: 3, 4: 0, 5: 0 }[s];
      const firstEdge = { 0: 9, 1: 9, 2: 3, 3: 2, 4: 0, 5: 0 }[s];
      backNet.cols.forEach((g, i) => g.classList.toggle("back", i >= firstCol && i > 0));
      backNet.edges.forEach((g, i) => g.classList.toggle("back", i >= firstEdge));
    },
  };
}

export function paramCounter() {
  const target = document.querySelector("[data-param-count]");
  const totals = [0, 1728, 5888, 10048, 10243, 10243];
  let shown = 0, raf = 0;
  return (s) => {
    const goal = totals[s];
    cancelAnimationFrame(raf);
    if (reducedMotion()) { shown = goal; target.textContent = nn.int(goal); return; }
    const from = shown, t0 = performance.now();
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / 700);
      shown = Math.round(from + (goal - from) * (1 - (1 - u) ** 3));
      target.textContent = nn.int(shown);
      if (u < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };
}

const DEMOS = { onehot, encoder, neuron, activation, forward, softmax, sampling, mix, loss, cosine };

export function initDemos() {
  document.querySelectorAll("[data-demo]").forEach((root) => {
    const fn = DEMOS[root.dataset.demo];
    if (fn) fn(root);
  });
  const o = document.querySelector("[data-ortho]");
  if (o) ortho(o);
}
