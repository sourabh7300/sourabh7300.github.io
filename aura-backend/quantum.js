"use strict";
/* ================= AURA QUANTUM LANE — POST /api/quantum =================
   The Node backend cannot import Qiskit (a Python wheel), so this module does
   the two things the in-page engine cannot do on its own:

     A) AI COMPILER — any sentence, including one the keyword compiler has never
        seen, becomes a validated circuit spec (1..6 qubits, allow-listed gates,
        <= 40 gates). The browser's keyword compiler only knows its templates.
     B) AUTHORITATIVE RUN — the same gates are executed here on a server-side
        statevector, so the numbers the card shows are not produced by the page
        that displays them, and a client cannot invent a distribution.
     C) EXPLANATION — the measured distribution is narrated in the active
        persona's voice, and the template writer answers when the AI lane is down.

   Honesty note: results are exact (statevector, not a noisy device). The engine
   field says "server-statevector" — Qiskit Aer is only reported by the FastAPI
   service, which really imports qiskit_aer.

   The maths mirrors the shipped in-page engine gate for gate (same bit order,
   same per-qubit depth, same qubit-0 purity entanglement test), so both engines
   agree on the same circuit.
   ======================================================================== */

const MAX_QUBITS = 6;
const MAX_GATES = 40;
const MAX_SHOTS = 2048;
const DEFAULT_SHOTS = 1024;
const DEFAULT_ANGLE = 1.5708;

const ONE_QUBIT = ["h", "x", "y", "z", "s", "sdg", "t", "tdg", "rx", "ry", "rz"];
const TWO_QUBIT = ["cx", "cz", "swap"];
const THREE_QUBIT = ["ccx"];
const ALLOWED = new Set(ONE_QUBIT.concat(TWO_QUBIT, THREE_QUBIT));
const ANGLE_GATES = new Set(["rx", "ry", "rz"]);

const COMPILER_PROMPT = [
  "You are a quantum circuit compiler. Turn the user's request into ONE circuit specification and reply with JSON only — no prose, no markdown fences, no comments.",
  "Schema:",
  '{"title": str, "num_qubits": int, "gates": [{"gate": str, "targets": [int], "controls": [int], "angle": float}]}',
  "Rules:",
  "- 1 <= num_qubits <= 6.",
  "- Every qubit index is an integer in 0..num_qubits-1.",
  "- Allowed gates: h, x, y, z, s, sdg, t, tdg, rx, ry, rz, cx, cz, swap, ccx.",
  "- cx, cz and swap take one control and one target; ccx takes two controls and one target.",
  "- rx, ry and rz take an optional angle in radians (default 1.5708).",
  "- Use at least one gate and stay under 40 gates.",
  "- title is a short human name for the circuit (max 60 characters).",
  'Example for "entangle two qubits":',
  '{"title": "Bell State Entanglement", "num_qubits": 2, "gates": [{"gate": "h", "targets": [0]}, {"gate": "cx", "controls": [0], "targets": [1]}]}',
  "Reply with the JSON object only."
].join("\n");

/* ---------- the statevector simulator ---------- */

/* [m00re,m00im, m01re,m01im, m10re,m10im, m11re,m11im] */
function gateMatrix(name, angle) {
  const a = Number.isFinite(Number(angle)) ? Number(angle) : DEFAULT_ANGLE;
  const R2 = Math.SQRT1_2;
  const c45 = Math.cos(Math.PI / 4), s45 = Math.sin(Math.PI / 4);
  switch (name) {
    case "h": return [R2, 0, R2, 0, R2, 0, -R2, 0];
    case "x": return [0, 0, 1, 0, 1, 0, 0, 0];
    case "y": return [0, 0, 0, -1, 0, 1, 0, 0];
    case "z": return [1, 0, 0, 0, 0, 0, -1, 0];
    case "s": return [1, 0, 0, 0, 0, 0, 0, 1];
    case "sdg": return [1, 0, 0, 0, 0, 0, 0, -1];
    case "t": return [1, 0, 0, 0, 0, 0, c45, s45];
    case "tdg": return [1, 0, 0, 0, 0, 0, c45, -s45];
    case "rx": { const c = Math.cos(a / 2), s = Math.sin(a / 2); return [c, 0, 0, -s, 0, -s, c, 0]; }
    case "ry": { const c = Math.cos(a / 2), s = Math.sin(a / 2); return [c, 0, -s, 0, s, 0, c, 0]; }
    case "rz": { const c = Math.cos(a / 2), s = Math.sin(a / 2); return [c, -s, 0, 0, 0, 0, c, s]; }
  }
  return null;
}

function applyOne(st, q, m) {
  const step = 1 << q, re = st.re, im = st.im, N = re.length;
  for (let i = 0; i < N; i++) {
    if (i & step) continue;
    const j = i | step;
    const ar = re[i], ai = im[i], br = re[j], bi = im[j];
    re[i] = m[0] * ar - m[1] * ai + m[2] * br - m[3] * bi;
    im[i] = m[0] * ai + m[1] * ar + m[2] * bi + m[3] * br;
    re[j] = m[4] * ar - m[5] * ai + m[6] * br - m[7] * bi;
    im[j] = m[4] * ai + m[5] * ar + m[6] * bi + m[7] * br;
  }
}

function applyControlled(st, controls, q, m) {
  const step = 1 << q, re = st.re, im = st.im, N = re.length;
  let cMask = 0;
  for (const c of controls) cMask |= 1 << c;
  for (let i = 0; i < N; i++) {
    if (i & step) continue;
    if ((i & cMask) !== cMask) continue;
    const j = i | step;
    const ar = re[i], ai = im[i], br = re[j], bi = im[j];
    re[i] = m[0] * ar - m[1] * ai + m[2] * br - m[3] * bi;
    im[i] = m[0] * ai + m[1] * ar + m[2] * bi + m[3] * br;
    re[j] = m[4] * ar - m[5] * ai + m[6] * br - m[7] * bi;
    im[j] = m[4] * ai + m[5] * ar + m[6] * bi + m[7] * br;
  }
}

function applySwap(st, a, b) {
  const re = st.re, im = st.im, N = re.length;
  const sa = 1 << a, sb = 1 << b;
  for (let i = 0; i < N; i++) {
    if ((i & sb) || !(i & sa)) continue;
    const j = (i ^ sa) | sb;
    const r = re[i], m = im[i];
    re[i] = re[j]; im[i] = im[j];
    re[j] = r; im[j] = m;
  }
}

/* reduced purity of qubit 0: 1 = no entanglement with the rest */
function qubitPurity(st) {
  const n = st.n;
  if (n < 2) return 1;
  const re = st.re, im = st.im, N = re.length;
  let p0 = 0, p1 = 0, or = 0, oi = 0;
  for (let i = 0; i < N; i++) {
    const pr = re[i] * re[i] + im[i] * im[i];
    if (i & 1) p1 += pr;
    else {
      p0 += pr;
      const j = i | 1;
      or += re[i] * re[j] + im[i] * im[j];
      oi += re[i] * im[j] - im[i] * re[j];
    }
  }
  return p0 * p0 + p1 * p1 + 2 * (or * or + oi * oi);
}

function pad(i, n) {
  return i.toString(2).padStart(n, "0");
}

function hashSeed(text) {
  let h = 2166136261;
  const s = String(text); /* bounded work for a long prompt */
  const n = Math.min(s.length, 4096);
  for (let i = 0; i < n; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* the circuit really runs: every gate multiplies the state vector, then the
   measurement samples |amplitude|^2 exactly `shots` times (deterministic seed) */
function simulate(numQubits, gates, shots, seed) {
  const started = Date.now();
  const n = Math.max(1, Math.min(MAX_QUBITS, parseInt(numQubits, 10) || 1));
  const total = Math.max(1, Math.min(MAX_SHOTS, parseInt(shots, 10) || DEFAULT_SHOTS));
  const N = 1 << n;
  const st = { n, re: new Float64Array(N), im: new Float64Array(N) };
  st.re[0] = 1;
  const depth = new Array(n).fill(0);

  for (let g = 0; g < gates.length && g < MAX_GATES; g++) {
    const gate = gates[g] || {};
    const name = String(gate.gate || "").toLowerCase();
    const t = gate.targets && gate.targets[0];
    if (typeof t !== "number" || t < 0 || t >= n) continue;
    const controls = Array.isArray(gate.controls) ? gate.controls.filter(c => typeof c === "number" && c >= 0 && c < n && c !== t) : [];

    if (name === "swap") {
      if (!controls.length) continue;
      applySwap(st, controls[0], t);
    } else if (name === "ccx") {
      if (controls.length < 2) continue;
      applyControlled(st, controls.slice(0, 2), t, gateMatrix("x"));
    } else {
      const m = name === "cx" ? gateMatrix("x") : name === "cz" ? gateMatrix("z") : gateMatrix(name, gate.angle);
      if (!m) continue;
      if (controls.length) applyControlled(st, controls.slice(0, name === "cx" || name === "cz" ? 1 : 2), t, m);
      else applyOne(st, t, m);
    }

    const involved = [t].concat(controls);
    let layer = 0;
    for (const q of involved) layer = Math.max(layer, depth[q] + 1);
    for (const q of involved) depth[q] = layer;
  }

  const probs = new Float64Array(N);
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const p = st.re[i] * st.re[i] + st.im[i] * st.im[i];
    probs[i] = p; sum += p;
  }
  if (sum <= 0) { probs[0] = 1; sum = 1; }

  const rng = mulberry32(seed >>> 0);
  const cum = new Float64Array(N);
  let acc = 0;
  for (let i = 0; i < N; i++) { acc += probs[i] / sum; cum[i] = acc; }
  cum[N - 1] = 1;

  const counts = {};
  for (let s = 0; s < total; s++) {
    const r = rng();
    let lo = 0, hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < r) lo = mid + 1; else hi = mid;
    }
    const key = pad(lo, n);
    counts[key] = (counts[key] || 0) + 1;
  }

  const rows = [];
  for (let i = 0; i < N; i++) {
    const pct = probs[i] * 100 / sum;
    if (pct >= 0.005) rows.push([pad(i, n), Math.round(pct * 100) / 100]);
  }
  rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const probabilities = {};
  for (let i = 0; i < rows.length && i < 16; i++) probabilities[rows[i][0]] = rows[i][1];

  const purity = qubitPurity(st);
  return {
    counts,
    probabilities,
    circuit_depth: Math.max(...depth) + 1, /* + the measurement layer */
    entangled: n > 1 ? purity < 0.999 : false,
    purity: Math.round(purity * 1000) / 1000,
    states: rows.length,
    shots: total,
    ms: Math.max(1, Date.now() - started)
  };
}

/* ---------- the keyword compiler (works with no key, no network) ---------- */

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function wantedQubits(p) {
  const m = p.match(/\b([1-6])\s*(?:qubits?|qbits?)\b/);
  if (m) return parseInt(m[1], 10);
  if (/\b(?:a|an|one|single|the)\s+(?:single\s+)?(?:qubit|qbit)\b/.test(p)) return 1;
  for (const w of Object.keys(NUMBER_WORDS)) {
    if (new RegExp("\\b" + w + "\\b").test(p)) return NUMBER_WORDS[w];
  }
  return 2;
}

const h = (i) => ({ gate: "h", targets: [i] });
const x = (i) => ({ gate: "x", targets: [i] });
const cx = (c, t) => ({ gate: "cx", controls: [c], targets: [t] });
const cz = (c, t) => ({ gate: "cz", controls: [c], targets: [t] });
const ccx = (a, b, t) => ({ gate: "ccx", controls: [a, b], targets: [t] });
const rz = (a, t) => ({ gate: "rz", angle: a, targets: [t] });

function heuristicSpec(prompt) {
  const p = " " + String(prompt || "").toLowerCase().replace(/\s+/g, " ").trim() + " ";
  let n = Math.max(1, Math.min(MAX_QUBITS, wantedQubits(p)));
  let gates = [];

  if (/\bghz\b/.test(p)) {
    n = Math.max(3, n);
    gates = [h(0)];
    for (let q = 1; q < n; q++) gates.push(cx(q - 1, q));
    return { title: n + "-Qubit GHZ State", num_qubits: n, gates };
  }
  if (/\b(grover|amplitude[ -]amplification|search)\b/.test(p)) {
    /* Grover follows the qubit count in the question: 2 qubits need one iteration with a
       CZ oracle, 3 qubits two iterations with a CCX oracle. Both are exact and the oracle
       marks |11…1⟩; the template used to be hard-wired to 2 qubits, which made it a poor
       fallback for a drifting 3-qubit compile. */
    const gn = Math.max(2, Math.min(3, n));
    const oracle = () => gn === 2 ? [cz(0, 1)] : [h(2), ccx(0, 1, 2), h(2)];
    const diffuse = () => {
      const d = [];
      for (let i = 0; i < gn; i++) d.push(h(i));
      for (let i = 0; i < gn; i++) d.push(x(i));
      d.push(...oracle());
      for (let i = 0; i < gn; i++) d.push(x(i));
      for (let i = 0; i < gn; i++) d.push(h(i));
      return d;
    };
    const gates = [];
    for (let i = 0; i < gn; i++) gates.push(h(i));
    for (let i = 0; i < (gn === 3 ? 2 : 1); i++) gates.push(...oracle(), ...diffuse());
    return { title: gn + "-Qubit Grover Search — marks |" + "1".repeat(gn) + "\u27e9", num_qubits: gn, gates };
  }
  if (/\bdeutsch\b/.test(p)) {
    return { title: "Deutsch's Algorithm (balanced)", num_qubits: 2, gates: [x(1), h(0), h(1), cx(0, 1), h(0)] };
  }
  if (/\bteleport/.test(p)) {
    return {
      title: "Teleportation Setup (Bell pair + measurement)",
      num_qubits: 3,
      gates: [h(1), cx(1, 2), cx(0, 1), h(0), cz(0, 2), cx(1, 2)]
    };
  }
  if (/\bbloch\b/.test(p)) {
    return { title: "Bloch Rotation", num_qubits: 1, gates: [h(0), { gate: "ry", angle: DEFAULT_ANGLE, targets: [0] }] };
  }
  if (/\b(qaoa|optimis|optimi[sz]ation)\b/.test(p)) {
    n = Math.max(2, Math.min(n, 3));
    gates = [];
    for (let q = 0; q < n; q++) gates.push(h(q));
    for (let q = 0; q < n; q++) gates.push(rz(0.7854, q));
    for (let q = 0; q < n - 1; q++) gates.push(cx(q, q + 1));
    return { title: "QAOA Layer (p = 1)", num_qubits: n, gates };
  }
  if (/\b(bell|entangl)\w*/.test(p)) {
    return { title: "Bell State Entanglement", num_qubits: 2, gates: [h(0), cx(0, 1)] };
  }
  if (/\b(not gate|x gate|bit flip|flip|invert)\b/.test(p)) {
    return { title: "Bit Flip", num_qubits: 1, gates: [x(0)] };
  }
  if (/\b(rx|ry|rotation|rotate|phase)\b/.test(p)) {
    return { title: "Qubit Rotation", num_qubits: 1, gates: [{ gate: "rx", angle: DEFAULT_ANGLE, targets: [0] }] };
  }

  gates = [];
  for (let q = 0; q < n; q++) gates.push(h(q));
  for (let q = 1; q < n; q++) gates.push(cx(0, q));
  return {
    title: n === 1 ? "Single Qubit Superposition" : n + "-Qubit Superposition",
    num_qubits: n,
    gates
  };
}

/* ---------- spec validation: nothing unvetted reaches the simulator ---------- */

function normaliseSpec(raw, fallbackTitle) {
  const src = raw && typeof raw === "object" ? raw : {};
  const n = Math.max(1, Math.min(MAX_QUBITS, parseInt(src.num_qubits, 10) || 1));
  const gates = [];
  const list = Array.isArray(src.gates) ? src.gates : [];
  for (let i = 0; i < list.length && gates.length < MAX_GATES; i++) {
    const g = list[i] || {};
    const name = String(g.gate || "").toLowerCase();
    if (!ALLOWED.has(name)) continue;
    const t = Array.isArray(g.targets) ? g.targets[0] : undefined;
    if (typeof t !== "number" || !Number.isInteger(t) || t < 0 || t >= n) continue;
    const controls = [];
    if (Array.isArray(g.controls)) {
      for (const c of g.controls) {
        if (controls.length >= 2) break;
        if (typeof c === "number" && Number.isInteger(c) && c >= 0 && c < n && c !== t && controls.indexOf(c) < 0) controls.push(c);
      }
    }
    const gate = { gate: name, targets: [t], controls };
    if (ANGLE_GATES.has(name)) gate.angle = Number.isFinite(Number(g.angle)) ? Number(g.angle) : DEFAULT_ANGLE;
    gates.push(gate);
  }
  return {
    title: String(src.title || fallbackTitle || "Quantum Circuit").slice(0, 60),
    num_qubits: n,
    gates
  };
}

function parseSpec(text) {
  const s = String(text || "").replace(/\r/g, "");
  if (!s.trim()) return null;
  const cleaned = s.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    if (obj && typeof obj === "object") return obj.circuit && typeof obj.circuit === "object" ? obj.circuit : obj;
  } catch (e) { /* not JSON → the keyword compiler answers */ }
  return null;
}

/* ---------- the explanation, written only from measured numbers ---------- */

function templateAnalysis(persona, d) {
  const keys = Object.keys(d.probabilities || {});
  const top = keys.slice(0, 3);
  const shown = top.map(k => "|" + k + "\u27e9 " + d.probabilities[k] + "%").join(", ") || "no states";
  const lead = top.length ? Number(d.probabilities[top[0]]) : 0;
  const second = top.length > 1 ? Number(d.probabilities[top[1]]) : 0;
  let insight;
  if (lead >= 95) insight = "one outcome takes almost every shot, so the gates line up instead of interfering";
  else if (top.length > 1 && Math.abs(lead - second) <= 6) insight = "two outcomes carry the same weight, which is a balanced superposition";
  else insight = "the weight is spread over several states, so interference decides the winner";
  const ent = d.entangled
    ? "The qubits are entangled: one measurement fixes the other, so this is not two separate coin flips."
    : "Each qubit keeps its own state here, so the histogram is a product of independent biases.";
  if (persona === "zeus") {
    return d.title + " \u2014 " + d.num_qubits + " qubit(s), depth " + d.circuit_depth +
      ". The measurement hands you " + shown + ": " + insight + ". Next order: raise the qubit count and keep the same edge.";
  }
  return d.title + " runs " + d.num_qubits + " qubit(s) at depth " + d.circuit_depth +
    ", and " + d.shots + " shots land on " + shown + " \u2014 " + insight + ". " + ent;
}

const PERSONAS = {
  aura: "You are AURA, a precise quantum-computing guide. Explain the circuit and its measured distribution in at most three sentences. Only state physics this circuit actually demonstrates; never invent a result that is not in the numbers you were given.",
  zeus: "You are ZEUS, AURA's commanding quantum tactician. Explain the circuit and its measured distribution in at most three sentences, in an authoritative voice. Only state physics this circuit actually demonstrates; never invent a result that is not in the numbers you were given."
};

/* The page gives the lane 9s before it falls back, so the AI steps get a hard
   budget here instead of the providers' own (Gemini 6s, Groq 45s per model).
   Whatever misses the budget is answered by the keyword compiler / template. */
const COMPILE_BUDGET = 3500;
const ANALYSE_BUDGET = 2000;

function withTimeout(promise, ms) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => finish(null), Math.max(1, ms));
    Promise.resolve(promise).then(finish, () => finish(null));
  });
}

/* Gemini writes LaTeX; the card draws plain text, so backslashes would show up raw */
function plainText(t) {
  return String(t || "")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\$\$?/g, "")
    .replace(/\\rangle/g, "\u27e9")
    .replace(/\\langle/g, "\u27e8")
    .replace(/\\sqrt\{([^}]*)\}/g, "\u221a$1")
    .replace(/\\(Phi|phi)/g, "\u03a6")
    .replace(/\\(Psi|psi)/g, "\u03a8")
    .replace(/\\([%&_#{}])/g, "$1")
    .replace(/\\([a-zA-Z]+)\s*/g, "")
    .replace(/\\([^a-zA-Z\s])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function analysisText(persona, d, ai) {
  if (typeof ai === "function") {
    const top = Object.keys(d.probabilities || {}).slice(0, 6)
      .map(k => "|" + k + "\u27e9 " + d.probabilities[k] + "%").join(", ");
    try {
      const t = await withTimeout(ai([
        { role: "system", content: PERSONAS[persona] || PERSONAS.aura },
        {
          role: "user",
          content: "Circuit: " + d.title + " — " + d.num_qubits + " qubit(s), " + d.gates.length +
            " gates, depth " + d.circuit_depth + ", " + d.shots + " shots, entangled: " + (d.entangled ? "yes" : "no") +
            "\nMeasured distribution: " + top
        }
      ], 300), ANALYSE_BUDGET);
      const clean = plainText(t);
      if (clean.length >= 20) return clean.slice(0, 600);
    } catch (e) { /* the template writer answers */ }
  }
  return templateAnalysis(persona, d);
}

/* ---------- does the circuit answer the question? ----------
   The AI compiler is good at new wording and unreliable at the physics it half
   remembers: "grover 3 qubits" came back as three Hadamards, a flat 50/50. These are
   the signatures of the algorithms the keyword compiler also knows, so a drifting AI
   circuit is replaced by the exact template instead of being shown as an answer. */
function namedAlgorithm(prompt) {
  const p = " " + String(prompt || "").toLowerCase() + " ";
  if (/\bghz\b/.test(p)) return "ghz";
  if (/\b(grover|amplitude[ -]amplification)\b/.test(p)) return "grover";
  if (/\b(bell|entangl)\w*/.test(p)) return "bell";
  return null;
}

function answersAlgorithm(id, d) {
  const probs = d && d.probabilities ? d.probabilities : {};
  const entries = Object.keys(probs).map(k => ({ k, v: Number(probs[k]) || 0 }));
  const lead = entries.slice().sort((a, b) => b.v - a.v)[0] || { k: "", v: 0 };
  if (id === "grover") {
    /* the marked state is all ones and has to dominate: 100% at two qubits, ~94.5% at
       three. 80% leaves room without accepting a 50/50 spread */
    return /^1+$/.test(lead.k) && lead.v >= 80;
  }
  if (id === "bell") {
    const got = entries.filter(e => e.v >= 1);
    return got.length === 2 && got.every(e => e.k === "00" || e.k === "11") &&
      Math.abs(Number(probs["00"]) - Number(probs["11"])) <= 5;
  }
  if (id === "ghz") {
    /* the width comes from the keys themselves: simulate() reports probabilities, not
       num_qubits, and a check that silently reads undefined rejects every real GHZ */
    const n = entries.reduce((w, e) => /^[01]+$/.test(e.k) ? Math.max(w, e.k.length) : w, 0);
    if (!n) return false;
    const zeros = "0".repeat(n), ones = "1".repeat(n);
    const got = entries.filter(e => e.v >= 1);
    return got.length === 2 && got.every(e => e.k === zeros || e.k === ones) &&
      Math.abs((Number(probs[zeros]) || 0) - (Number(probs[ones]) || 0)) <= 5;
  }
  return true;
}

/* ---------- the lane ---------- */

async function run(prompt, opts) {
  const o = opts || {};
  const text = String(prompt || "").trim().slice(0, 300);
  if (!text) throw new Error("prompt is required");
  const persona = o.persona === "zeus" ? "zeus" : "aura";

  const fallback = normaliseSpec(heuristicSpec(text), "Quantum Circuit");
  let spec = null, via = "keyword-compiler";

  if (typeof o.compile === "function") {
    try {
      const raw = await withTimeout(o.compile([
        { role: "system", content: COMPILER_PROMPT },
        { role: "user", content: text }
      ], 400), COMPILE_BUDGET);
      const parsed = parseSpec(raw);
      const norm = parsed ? normaliseSpec(parsed, "") : null;
      if (norm && norm.gates.length) { spec = norm; via = "ai-compiler"; }
    } catch (e) { /* fall through to the keyword compiler */ }
  }
  if (!spec) spec = fallback;
  if (!spec.gates.length) { spec = fallback; via = "keyword-compiler"; }

  let sim = simulate(spec.num_qubits, spec.gates, o.shots, hashSeed(text.toLowerCase()));
  let corrected = false;

  /* an AI circuit that does not do what the prompt names is replaced by the keyword
     template — but only when the template really passes the same check, so a bad
     prompt never swaps one wrong circuit for another */
  const wanted = via === "ai-compiler" ? namedAlgorithm(text) : null;
  if (wanted && !answersAlgorithm(wanted, sim)) {
    const alt = simulate(fallback.num_qubits, fallback.gates, o.shots, hashSeed(text.toLowerCase()));
    if (answersAlgorithm(wanted, alt)) {
      spec = fallback;
      sim = alt;
      via = "keyword-fallback";
      corrected = true;
    }
  }

  const out = Object.assign({
    title: spec.title,
    num_qubits: spec.num_qubits,
    gates: spec.gates,
    engine: "server-statevector",
    via,
    aiCompiled: via === "ai-compiler",
    corrected
  }, sim);
  out.analysis = await analysisText(persona, out, o.analyse);
  return out;
}

module.exports = {
  MAX_QUBITS, MAX_GATES, MAX_SHOTS, DEFAULT_SHOTS, DEFAULT_ANGLE,
  ALLOWED, gateMatrix, simulate, heuristicSpec, normaliseSpec, parseSpec,
  namedAlgorithm, answersAlgorithm,
  templateAnalysis, plainText, withTimeout, COMPILE_BUDGET, ANALYSE_BUDGET, run
};
