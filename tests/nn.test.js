// Reference values were computed with the project's own Python code
// (sumo/neuronio.py + torch 2.15.0) on 2026-11-26.
import { describe, expect, test } from "bun:test";
import * as nn from "../assets/js/nn.js";

const close = (a, b, eps = 1e-4) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("encoding", () => {
  test("26 features in the documented order", () => {
    const x = nn.encode({ playerLast: ["ataque", "defesa", "nenhum"],
      aiLast: ["agarrao", "ataque", "nenhum"], playerLives: 8, aiLives: 7 });
    expect(x).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0.8, 0.7]);
    expect(nn.INPUT_SIZE).toBe(26);
  });
  test("one-hot includes 'nenhum'", () => {
    expect(nn.oneHot("nenhum")).toEqual([0, 0, 0, 1]);
    expect(nn.oneHot("agarrao")).toEqual([0, 0, 1, 0]);
  });
});

describe("rules", () => {
  test("counter mapping", () => {
    expect(nn.counter("ataque")).toBe("defesa");
    expect(nn.counter("defesa")).toBe("agarrao");
    expect(nn.counter("agarrao")).toBe("ataque");
  });
  test("round result", () => {
    expect(nn.roundResult("ataque", "agarrao")).toBe("jogador");
    expect(nn.roundResult("ataque", "defesa")).toBe("ia");
    expect(nn.roundResult("defesa", "defesa")).toBe("empate");
  });
  test("AI distribution 70/20/10 -> 10/70/20", () => {
    const d = nn.aiDistribution([0.7, 0.2, 0.1]);
    close(d[0], 0.1); close(d[1], 0.7); close(d[2], 0.2);
  });
});

describe("neuron and activation", () => {
  test("didactic example z = 0.7, h ≈ 0.3022", () => {
    const r = nn.neuron([1, 0, 0.8], [0.4, -0.2, 0.5], -0.1);
    close(r.z, 0.7, 1e-12);
    close(r.h, 0.3022);
  });
  test("0.5 tanh table", () => {
    [[-3, -0.4975], [-1, -0.3808], [0, 0], [1, 0.3808], [3, 0.4975]].forEach(([z, f]) => close(nn.act(z), f));
    close(nn.dact(0), 0.5, 1e-12);
  });
});

describe("architecture", () => {
  test("10,243 parameters", () => {
    const rows = nn.paramTable();
    expect(rows.map((r) => r.total)).toEqual([1728, 4160, 4160, 195]);
    expect(rows.reduce((s, r) => s + r.total, 0)).toBe(10243);
    expect(rows.reduce((s, r) => s + r.weights, 0)).toBe(10048);
  });
  test("init gains", () => {
    close(nn.initGain(26, 64, 1), 0.7845);
    expect(nn.initGain(64, 64, 2)).toBe(2.2);
    expect(nn.initGain(64, 64, 3)).toBe(2.2);
    expect(nn.initGain(64, 3, 4)).toBe(2.0);
  });
});

describe("softmax and loss", () => {
  test("softmax [2,1,0]", () => {
    const { probs } = nn.softmax([2, 1, 0]);
    close(probs[0], 0.6652); close(probs[1], 0.2447); close(probs[2], 0.09);
    close(probs.reduce((s, p) => s + p, 0), 1, 1e-12);
  });
  test("stable for large logits", () => {
    const { probs } = nn.softmax([1000, 999, 998]);
    close(probs[0], 0.6652);
  });
  test("cross-entropy table and p=0 limit", () => {
    close(nn.crossEntropy(0.9), 0.105, 1e-3);
    close(nn.crossEntropy(0.5), 0.693, 1e-3);
    close(nn.crossEntropy(0.1), 2.303, 1e-3);
    expect(nn.crossEntropy(0)).toBe(Infinity);
  });
  test("gradient on logits", () => {
    const g = nn.gradLogits([0.6, 0.3, 0.1], 1);
    close(g[0], 0.6, 1e-12); close(g[1], -0.7, 1e-12); close(g[2], 0.1, 1e-12);
  });
});

describe("training schedule and sampling", () => {
  test("cosine 1 / 0.5 / 0", () => {
    close(nn.cosine(1), 1, 1e-12);
    close(nn.cosine(113), 0.5, 1e-12);
    close(nn.cosine(225), 0, 1e-12);
  });
  test("Muon original adjustment", () => {
    close(nn.muonAdjust(64, 26), 1.569, 1e-3);
    expect(nn.muonAdjust(64, 64)).toBe(1);
  });
  test("sampling plan 1000 fake + 50 real", () => {
    const p = nn.samplingPlan(1000, 50);
    expect(p.branch).toBe("mix");
    close(p.wFake, 0.0005, 1e-12); close(p.wReal, 0.01, 1e-12);
    close(p.wReal / p.wFake, 20, 1e-9);
  });
  test("200 real -> real only; empty -> error branch", () => {
    expect(nn.samplingPlan(7382, 200).branch).toBe("real");
    expect(nn.samplingPlan(7382, 0).branch).toBe("fake-only");
    expect(nn.samplingPlan(0, 0).branch).toBe("empty");
  });
});

describe("formatting", () => {
  test("pt-BR decimals and infinity", () => {
    expect(nn.fmt(0.3022, 4)).toBe("0,3022");
    expect(nn.fmt(-0.2, 1)).toBe("−0,2");
    expect(nn.fmt(Infinity)).toBe("∞");
  });
});
