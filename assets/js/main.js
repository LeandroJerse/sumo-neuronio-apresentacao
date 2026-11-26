import { Stepper, icon } from "./ui.js";
import { initDemos, nets, paramCounter } from "./demos.js";
import { Deck } from "./deck.js";

function renderMath() {
  if (!window.katex) return; // formulas stay readable as TeX source
  document.querySelectorAll(".tex").forEach((node) => {
    try {
      window.katex.render(node.textContent, node, {
        displayMode: node.classList.contains("display"),
        throwOnError: false,
        strict: "ignore",
      });
    } catch { /* keep the source text */ }
  });
}

function decorateMoves() {
  document.querySelectorAll(".mv").forEach((node) => {
    if (node.querySelector("svg")) return;
    const kind = ["ataque", "defesa", "agarrao", "nenhum"].find((k) => node.classList.contains(k));
    if (kind) node.insertAdjacentHTML("afterbegin", icon(kind));
  });
}

renderMath();
decorateMoves();
initDemos();
const netHooks = nets();
const hooks = { arch: netHooks.arch, backprop: netHooks.backprop, params: paramCounter() };

const steppers = new Map();
document.querySelectorAll(".stepper").forEach((root) => {
  const slide = root.closest(".slide");
  const st = new Stepper(root, { onStep: hooks[root.dataset.stepper] || null });
  if (!steppers.has(slide)) steppers.set(slide, []);
  steppers.get(slide).push(st);
});

new Deck({ steppers });
