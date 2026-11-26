// Pure re-implementations of the formulas in sumo/neuronio.py, sumo/regras.py and
// desafio2 (activation/init). No DOM here so the numbers can be unit-tested.

export const ACTIONS = ["ataque", "defesa", "agarrao"];
export const NONE = "nenhum";
export const SLOTS = [...ACTIONS, NONE];
export const MAX_LIVES = 10;
export const LABEL = { ataque: "Ataque", defesa: "Defesa", agarrao: "Agarrão", nenhum: "Nenhum" };

// Training constants (sumo/neuronio.py)
export const WIDTH = 64;
export const DEPTH = 4;
export const STEPS = 225;
export const BATCH = 128;
export const LR_MUON = 0.1;
export const LR_ADAMW = 0.01;
export const WEIGHT_DECAY = 0.01;
export const REAL_ONLY_THRESHOLD = 200;
export const INPUT_SIZE = 6 * SLOTS.length + 2; // 26
export const DIMS = [INPUT_SIZE, WIDTH, WIDTH, WIDTH, ACTIONS.length];

// regras.py: action -> action it beats; counter(a) = action that beats a
const BEATS = { ataque: "agarrao", agarrao: "defesa", defesa: "ataque" };
export const beats = (a) => BEATS[a];
export function counter(action) {
  const winner = Object.keys(BEATS).find((w) => BEATS[w] === action);
  if (!winner) throw new Error(`Ação inválida: ${action}`);
  return winner;
}
export function roundResult(player, ai) {
  if (player === ai) return "empate";
  return BEATS[player] === ai ? "jogador" : "ia";
}

export const oneHot = (action) => SLOTS.map((s) => (s === action ? 1 : 0));

/** encode(): [player t1..t3, ai t1..t3] one-hot (most recent first), then lives / 10. */
export function encode({ playerLast, aiLast, playerLives, aiLives }) {
  const out = [];
  for (const a of [...playerLast, ...aiLast]) out.push(...oneHot(a));
  out.push(playerLives / MAX_LIVES, aiLives / MAX_LIVES);
  return out;
}

export const FEATURE_GROUPS = [
  { from: 0, to: 3, label: "Último golpe humano", side: "jogador" },
  { from: 4, to: 7, label: "Penúltimo golpe humano", side: "jogador" },
  { from: 8, to: 11, label: "Antepenúltimo golpe humano", side: "jogador" },
  { from: 12, to: 15, label: "Último golpe da IA", side: "ia" },
  { from: 16, to: 19, label: "Penúltimo golpe da IA", side: "ia" },
  { from: 20, to: 23, label: "Antepenúltimo golpe da IA", side: "ia" },
  { from: 24, to: 24, label: "Vidas humanas / 10", side: "jogador" },
  { from: 25, to: 25, label: "Vidas da IA / 10", side: "ia" },
];

// desafio2: ativacao(x) = 0.5 * tanh(x)
export const ACTIVATION_SCALE = 0.5;
export const act = (z) => ACTIVATION_SCALE * Math.tanh(z);
export const dact = (z) => ACTIVATION_SCALE * (1 - Math.tanh(z) ** 2);

export function neuron(x, w, b) {
  const products = x.map((xi, i) => xi * w[i]);
  const sum = products.reduce((s, v) => s + v, 0);
  const z = sum + b;
  return { products, sum, z, h: act(z) };
}

/** Numerically stable softmax (subtract the max logit before exp). */
export function softmax(logits) {
  const max = Math.max(...logits);
  const shifted = logits.map((z) => z - max);
  const exps = shifted.map(Math.exp);
  const sum = exps.reduce((s, v) => s + v, 0);
  return { max, shifted, exps, sum, probs: exps.map((e) => e / sum) };
}

/** P(AI action) after sampling a prediction and applying counter(). */
export function aiDistribution(playerProbs) {
  const out = { ataque: 0, defesa: 0, agarrao: 0 };
  ACTIONS.forEach((a, i) => { out[counter(a)] += playerProbs[i]; });
  return ACTIONS.map((a) => out[a]);
}

/** Cross-entropy for one example: -ln(p_y). p_y = 0 -> +Infinity (limit). */
export const crossEntropy = (py) => (py <= 0 ? Infinity : -Math.log(py));

/** dL/dz_k = p_k - 1(k = y) for one example. */
export const gradLogits = (probs, y) => probs.map((p, k) => p - (k === y ? 1 : 0));

/** neuronio._cosine: 1 on step 1, 0 on the last step. */
export function cosine(step, total = STEPS) {
  const progress = (step - 1) / Math.max(1, total - 1);
  return 0.5 * (1 + Math.cos(Math.PI * progress));
}

/** torch.optim.Muon adjust_lr_fn="original": sqrt(max(1, rows/cols)). */
export const muonAdjust = (rows, cols) => Math.sqrt(Math.max(1, rows / cols));

/** desafio2.inicializar gain for layer `index` (1-based) of `n` layers. */
export function initGain(fanIn, fanOut, index, n = DEPTH) {
  const rect = Math.sqrt(Math.max(fanIn, fanOut) / fanIn);
  if (index === 1) return 0.5 * rect;
  if (index === n) return 2.0 * rect;
  return 2.2;
}

export function paramTable(dims = DIMS) {
  const rows = [];
  for (let i = 0; i < dims.length - 1; i++) {
    const weights = dims[i] * dims[i + 1];
    const biases = dims[i + 1];
    rows.push({ inF: dims[i], outF: dims[i + 1], weights, biases, total: weights + biases });
  }
  return rows;
}

/** build_training_set() branch and per-row sampling weights. */
export function samplingPlan(nFake, nReal) {
  if (nReal >= REAL_ONLY_THRESHOLD) {
    return { branch: "real", rows: nReal, wFake: 0, wReal: 1, massFake: 0, massReal: 1 };
  }
  if (nReal > 0 && nFake > 0) {
    return { branch: "mix", rows: nFake + nReal, wFake: 0.5 / nFake, wReal: 0.5 / nReal,
      massFake: 0.5, massReal: 0.5 };
  }
  if (nFake + nReal === 0) return { branch: "empty", rows: 0 };
  return nFake > 0
    ? { branch: "fake-only", rows: nFake, wFake: 1, wReal: 0, massFake: 1, massReal: 0 }
    : { branch: "real", rows: nReal, wFake: 0, wReal: 1, massFake: 0, massReal: 1 };
}

/** Small seeded PRNG (mulberry32) so a demo can be replayed with the same seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Weighted draw of one index (like random.choices / torch.multinomial with replacement). */
export function weightedIndex(weights, random) {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

/** Portuguese number formatting with a fixed number of decimals. */
export function fmt(value, digits = 4) {
  if (value === Infinity) return "∞";
  if (value === -Infinity) return "−∞";
  const s = value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return s.replace("-", "−");
}
export const pct = (v, digits = 1) => `${fmt(v * 100, digits)}%`;
export const int = (v) => v.toLocaleString("pt-BR");
