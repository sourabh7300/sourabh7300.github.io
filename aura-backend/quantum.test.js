#!/usr/bin/env node
/* ================= AURA quantum lane test =================
   Runs the shipped module, not a copy: node quantum.test.js
   Fails loudly if the simulator, the validator or the compiler drifts.
   ========================================================= */
const q = require("./quantum");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (extra != null ? "  → " + extra : "")); }
}
function near(a, b, tol) { return Math.abs(Number(a) - Number(b)) <= (tol == null ? 0.6 : tol); }
function sum(obj) { return Object.keys(obj).reduce((s, k) => s + Number(obj[k]), 0); }

(async () => {
  console.log("quantum lane · module checks");

  /* ---- the Bell state ---- */
  const bellRun = await q.run("bell state", { shots: 1024 });
  ok("bell: two outcomes", Object.keys(bellRun.probabilities).length === 2, JSON.stringify(bellRun.probabilities));
  ok("bell: |00> is 50%", near(bellRun.probabilities["00"], 50, 1), bellRun.probabilities["00"]);
  ok("bell: |11> is 50%", near(bellRun.probabilities["11"], 50, 1), bellRun.probabilities["11"]);
  ok("bell: entangled", bellRun.entangled === true);
  ok("bell: depth 2 + measurement", bellRun.circuit_depth === 3, bellRun.circuit_depth);
  ok("bell: counts add up to shots", Object.values(bellRun.counts).reduce((a, b) => a + b, 0) === 1024);
  ok("bell: probabilities add up to 100", near(sum(bellRun.probabilities), 100, 0.5), sum(bellRun.probabilities));
  ok("bell: engine is the server statevector", bellRun.engine === "server-statevector");
  ok("bell: keyword compiler used when no AI is wired", bellRun.via === "keyword-compiler");

  /* ---- GHZ-4 ---- */
  const ghz = await q.run("ghz 4 qubits", { shots: 1024 });
  ok("ghz: four qubits", ghz.num_qubits === 4);
  ok("ghz: |0000> 50%", near(ghz.probabilities["0000"], 50, 1), ghz.probabilities["0000"]);
  ok("ghz: |1111> 50%", near(ghz.probabilities["1111"], 50, 1), ghz.probabilities["1111"]);
  ok("ghz: entangled", ghz.entangled === true);

  /* ---- Grover marks |11> ---- */
  const grover = await q.run("grover search", { shots: 512 });
  ok("grover: |11> takes every shot", near(grover.probabilities["11"], 100, 0.1), JSON.stringify(grover.probabilities));
  ok("grover: 12 gates", grover.gates.length === 12, grover.gates.length);

  /* ---- Deutsch: qubit 0 ends in 1 ---- */
  const deutsch = await q.run("deutsch algorithm", { shots: 256 });
  const dKeys = Object.keys(deutsch.probabilities);
  /* q0 is the deterministic answer bit; q1 sits in |-> so it is still 50/50, and
     the key's last character is qubit 0 (the engine's bit order) */
  ok("deutsch: qubit 0 is 1 on every outcome", dKeys.every(k => /1$/.test(k)), dKeys.join(","));
  ok("deutsch: qubit 1 stays balanced", dKeys.length === 2, dKeys.join(","));

  /* ---- depth and determinism ---- */
  const a1 = await q.run("bell state", { shots: 256 });
  const a2 = await q.run("bell state", { shots: 256 });
  ok("same prompt → same counts (seeded)", JSON.stringify(a1.counts) === JSON.stringify(a2.counts));
  const deep = q.simulate(2, [{ gate: "h", targets: [0] }, { gate: "cx", controls: [0], targets: [1] }, { gate: "h", targets: [0] }], 64, 7);
  ok("sequential gates on one wire raise depth", deep.circuit_depth === 4, deep.circuit_depth);
  const par = q.simulate(2, [{ gate: "h", targets: [0] }, { gate: "h", targets: [1] }], 64, 7);
  ok("parallel gates stay at depth 1 + measurement", par.circuit_depth === 2, par.circuit_depth);
  ok("parallel product state is not entangled", par.entangled === false, par.purity);

  /* ---- the validator keeps junk out ---- */
  const dirty = q.normaliseSpec({
    num_qubits: 2,
    gates: [
      { gate: "h", targets: [0] },
      { gate: "destroy", targets: [1] },
      { gate: "x", targets: [9] },
      { gate: "cx", controls: [0], targets: [1] },
      { gate: "rz", targets: [1], angle: "0.5" }
    ]
  });
  ok("validator: 5 inputs → 3 usable gates", dirty.gates.length === 3, dirty.gates.length);
  ok("validator: unknown gate dropped", !dirty.gates.some(g => g.gate === "destroy"));
  ok("validator: out-of-range target dropped", !dirty.gates.some(g => g.targets[0] === 9));
  ok("validator: angle kept as a number", dirty.gates[2].gate === "rz" && dirty.gates[2].angle === 0.5, JSON.stringify(dirty.gates[2]));
  const clamped = q.normaliseSpec({ num_qubits: 99, gates: [{ gate: "h", targets: [0] }] });
  ok("validator: qubit count clamped to 6", clamped.num_qubits === 6, clamped.num_qubits);
  const gateCap = q.normaliseSpec({ num_qubits: 2, gates: new Array(80).fill({ gate: "h", targets: [0] }) });
  ok("validator: gate cap is 40", gateCap.gates.length === 40, gateCap.gates.length);

  /* ---- the AI compiler, and its fallback ---- */
  const fakeAI = async () => "```json\n{\"title\":\"Custom\",\"num_qubits\":3,\"gates\":[{\"gate\":\"h\",\"targets\":[0]},{\"gate\":\"cx\",\"controls\":[0],\"targets\":[2]}]}\n```";
  const aiRun = await q.run("make something strange", { shots: 128, compile: fakeAI, analyse: async () => "The two outer qubits share one outcome because the control wire ties them together." });
  ok("ai compiler: fenced JSON is parsed", aiRun.via === "ai-compiler", aiRun.via);
  ok("ai compiler: circuit came from the model", aiRun.num_qubits === 3 && aiRun.gates.length === 2, JSON.stringify(aiRun.gates));
  ok("ai compiler: model analysis is used", /control wire/.test(aiRun.analysis), aiRun.analysis);
  ok("ai compiler: still measured on the server", near(sum(aiRun.probabilities), 100, 0.5), sum(aiRun.probabilities));

  const badAI = async () => "I think a Bell state is best. {not json";
  const fallbackRun = await q.run("bell state", { shots: 128, compile: badAI });
  ok("bad AI reply → keyword compiler", fallbackRun.via === "keyword-compiler", fallbackRun.via);
  ok("bad AI reply → still a real result", near(fallbackRun.probabilities["00"], 50, 1), fallbackRun.probabilities["00"]);

  const emptyAI = async () => "{\"title\":\"Nothing\",\"num_qubits\":2,\"gates\":[]}";
  const emptyRun = await q.run("ghz 3 qubits", { shots: 64, compile: emptyAI });
  ok("AI with no gates → keyword compiler", emptyRun.via === "keyword-compiler" && emptyRun.num_qubits === 3, emptyRun.via);

  const throwAI = async () => { throw new Error("provider down"); };
  const downRun = await q.run("bell state", { shots: 64, compile: throwAI, analyse: async () => { throw new Error("down"); } });
  ok("provider throwing still answers", near(downRun.probabilities["00"], 50, 1), downRun.probabilities["00"]);
  ok("template analysis answers when AI is down", /Bell State/.test(downRun.analysis), downRun.analysis);

  /* ---- input guards ---- */
  let requiredErr = null;
  try { await q.run("   "); } catch (e) { requiredErr = e; }
  ok("empty prompt rejected", !!requiredErr, requiredErr && requiredErr.message);
  const long = await q.run("x".repeat(900), { shots: 16 });
  ok("over-long prompt is cut, not fatal", long.num_qubits >= 1);

  ok("shots are clamped to the ceiling", q.simulate(1, [{ gate: "h", targets: [0] }], 999999, 1).shots === q.MAX_SHOTS);

  /* ---- the lane must answer inside the page's 9s window ---- */
  const slow = (ms) => () => new Promise(r => setTimeout(() => r("{\"title\":\"Slow\",\"num_qubits\":2,\"gates\":[{\"gate\":\"h\",\"targets\":[0]}]}"), ms));
  const t0 = Date.now();
  const slowRun = await q.run("bell state", { shots: 64, compile: slow(9000), analyse: slow(9000) });
  const took = Date.now() - t0;
  ok("slow AI is cut off, not waited on", took < q.COMPILE_BUDGET + q.ANALYSE_BUDGET + 1500, took + "ms");
  ok("slow AI falls back to the keyword circuit", slowRun.via === "keyword-compiler" && slowRun.num_qubits === 2, slowRun.via);
  ok("slow AI still explains with the template", /Bell State/.test(slowRun.analysis), slowRun.analysis);

  /* ---- LaTeX from the model becomes readable text ---- */
  const latex = q.plainText("The Bell state \\(|\\Phi^{+}\\rangle=(|00\\rangle+|11\\rangle)/\\sqrt{2}\\) holds $50\\%$ each.");
  ok("latex is stripped from the explanation", latex.indexOf("\\") < 0 && latex.indexOf("$") < 0, latex);
  ok("latex kets stay readable", /\|00\u27e9/.test(latex) && /\u221a2/.test(latex), latex);

  /* ---- the AI compiler drifts, the named-algorithm check catches it ---- */
  const driftAI = (spec) => async () => JSON.stringify(spec);
  const grover3 = await q.run("grover 3 qubits", { shots: 1024 });
  ok("keyword Grover follows the qubit count", grover3.num_qubits === 3, grover3.num_qubits);
  ok("3-qubit Grover amplifies |111>", near(grover3.probabilities["111"], 94.5, 1), grover3.probabilities["111"]);
  ok("the template is not marked corrected", grover3.corrected === false && grover3.via === "keyword-compiler", grover3.via);

  const flat3 = { title: "Grover", num_qubits: 3, gates: [{ gate: "h", targets: [0] }, { gate: "h", targets: [1] }, { gate: "h", targets: [2] }] };
  const drift = await q.run("grover 3 qubits", { shots: 1024, compile: driftAI(flat3) });
  ok("a drifting AI Grover is corrected, not shown", drift.corrected === true && drift.via === "keyword-fallback", drift.via);
  ok("the corrected circuit is a real Grover", drift.num_qubits === 3 && near(drift.probabilities["111"], 94.5, 1), JSON.stringify(drift.probabilities));
  ok("the explanation is written from the corrected numbers", /111/.test(drift.analysis), drift.analysis.slice(0, 90));
  ok("the correction says which compiler answered", drift.aiCompiled === false, String(drift.aiCompiled));

  const keptAI = await q.run("grover 3 qubits", { shots: 512, compile: driftAI(q.heuristicSpec("grover 3 qubits")) });
  ok("a correct AI Grover is left alone", keptAI.corrected === false && keptAI.via === "ai-compiler", keptAI.via);

  const badBell = { title: "Bell", num_qubits: 2, gates: [{ gate: "x", targets: [0] }] };
  const fixedBell = await q.run("bell state banao", { shots: 512, compile: driftAI(badBell) });
  ok("a drifting AI Bell is corrected", fixedBell.corrected === true && near(fixedBell.probabilities["00"], 50, 1) && near(fixedBell.probabilities["11"], 50, 1), JSON.stringify(fixedBell.probabilities));

  const badGhz = { title: "GHZ", num_qubits: 3, gates: [{ gate: "h", targets: [0] }] };
  const fixedGhz = await q.run("ghz 3 qubits", { shots: 512, compile: driftAI(badGhz) });
  ok("a drifting AI GHZ is corrected", fixedGhz.corrected === true && near(fixedGhz.probabilities["000"], 50, 1) && near(fixedGhz.probabilities["111"], 50, 1), JSON.stringify(fixedGhz.probabilities));

  const odd = { title: "Two Qubit Mix", num_qubits: 2, gates: [{ gate: "ry", angle: 0.5, targets: [0] }] };
  const oddRun = await q.run("prepare something interesting", { shots: 256, compile: driftAI(odd) });
  ok("an unnamed circuit is never overwritten", oddRun.corrected === false && oddRun.via === "ai-compiler", oddRun.via);

  ok("the check rejects a flat Grover", q.answersAlgorithm("grover", { num_qubits: 3, probabilities: { "000": 12.5, "111": 12.5 } }) === false);
  ok("the check accepts the real Grover", q.answersAlgorithm("grover", { num_qubits: 3, probabilities: { "111": 94.53 } }) === true);
  ok("the check names only known algorithms", q.namedAlgorithm("grover 3 qubits") === "grover" && q.namedAlgorithm("what is love") === null);

  console.log("");
  if (fail) { console.log(fail + " check(s) failed, " + pass + " passed"); process.exit(1); }
  console.log("all " + pass + " quantum lane checks passed");
})();
