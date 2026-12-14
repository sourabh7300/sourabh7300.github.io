/* Study polls (11 Dec 2026) — the owner asked AURA to run polls so a topic can go deeper.

   Part A checks the pure module: reading a request into topic + level, checking the model's
   answer key, grading a reply, and the memory of missed topics. Part B drives the real
   route with a canned model, because the page talks to /v1/chat/completions and nothing
   else: a poll request must come back with four options and an id, and the next short
   reply must be graded against the stored key, not a second model call.

   Run: node study.test.js        (no keys, no network, ~5 s)
*/
"use strict";
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const os = require("os");
const fsm = require("fs");
/* a test must not touch the real study-memory.json, so the file is set before the module
   loads: the module reads its saved answers on require now */
process.env.AURA_STUDY_FILE = path.join(os.tmpdir(), "aura-study-test-" + process.pid + ".json");

const S = require("./study");

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("  ok " + name); }
  else { fail++; console.log("  FAIL " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

console.log("A. a request becomes topic + level");
ok("quiz me on photosynthesis, college level", S.isAsk("quiz me on photosynthesis, college level"));
ok("sawal poocho class 10 maths", S.isAsk("sawal poocho class 10 maths"));
ok("ek sawal poocho", S.isAsk("ek sawal poocho"));
ok("a plain question is not a poll request", S.isAsk("what is photosynthesis") === false);
ok("topic is the subject only", S.topicOf("quiz me on photosynthesis, college level") === "photosynthesis", S.topicOf("quiz me on photosynthesis, college level"));
ok("topic after a Hinglish trigger", /maths/.test(S.topicOf("sawal poocho class 10 maths")), S.topicOf("sawal poocho class 10 maths"));
ok("PhD level is read", S.levelOf("quiz me on thermodynamics, PhD level") === "phd");
ok("school level is read", S.levelOf("sawal poocho class 10 maths") === "school");
ok("plain ask defaults to college", S.levelOf("quiz me on photosynthesis") === "college");
ok("1 is option index 0", S.choiceOf("1") === 0);
ok("B is option index 1", S.choiceOf("B") === 1);
ok("option c is index 2", S.choiceOf("option c") === 2);
ok("answer 4 is index 3", S.choiceOf("answer 4") === 3);
ok("a sentence is not an answer", S.choiceOf("water is split") === -1);
ok("\"hint\" is read as a hint", S.hintAsk("hint") && S.hintAsk("hint do"));
ok("a hint inside a real question is not a hint", S.hintAsk("what is a hint in css") === false);
ok("\"samjhao\" is read as explain", S.explainAsk("samjhao") && S.explainAsk("explain step by step"));
ok("a plain question is not explain talk", S.explainAsk("what is photosynthesis") === false);
ok("\"easy\" asks for a lower rung", S.easyAsk("easy") && S.easyAsk("thoda easy karo"));
ok("a topic with the word simple is not an easy ask", S.easyAsk("quiz me on simple interest") === false);
ok("\"samajh nahi aaya\" is a confused learner", S.confusedAsk("samajh nahi aaya") && S.confusedAsk("I am stuck on this"));
ok("a plain question is not confusion", S.confusedAsk("what is photosynthesis") === false);
ok("confusion with no question in hand asks a poll", S.coachPoll("samajh nahi aaya", false) === true);
ok("confusion with a question in hand explains it", S.coachPoll("samajh nahi aaya", true) === false);
ok("\"practice\" is a learning goal", S.practiceAsk("practice on water cycle") && S.practiceAsk("exam preparation"));
ok("\"next step\" asks for the missed step", S.nextStepAsk("next step") && S.nextStepAsk("wahi step poocho"));
ok("a real question about a next step stays normal", S.nextStepAsk("what is the next step of mitosis?") === false);
ok("the step poll names the step in the prompt", /TEST THIS EXACT STEP: photosystem II/.test(S.prompt("photosynthesis", "college", "", false, "photosystem II: water is split")[0].content));
ok("a plain question is not practice", S.practiceAsk("what is photosynthesis") === false);
ok("confusion words leave the topic behind", S.topicOf("samajh nahi aaya") === "", S.topicOf("samajh nahi aaya"));
ok("practice words leave the topic behind", S.topicOf("practice on water cycle") === "water cycle", S.topicOf("practice on water cycle"));
ok("talk words leave a subject behind", S.talkTopic("samjhao") === "" && S.talkTopic("explain photosynthesis") === "photosynthesis", S.talkTopic("explain photosynthesis"));
ok("each level has its own timer", S.secondsOf("college") === 75 && S.secondsOf("phd") > S.secondsOf("college"), [S.secondsOf("college"), S.secondsOf("phd")]);

console.log("B. the model's poll is checked, not trusted");
const good = { question: "Which molecule is split to release oxygen in photosynthesis?", options: ["CO2", "Water", "Glucose", "ATP"], answer: 1, explanation: "Water is split at photosystem II and oxygen is released.", concept: "light reactions" };
const p1 = S.parsePoll(JSON.stringify(good));
ok("a clean poll passes", !!p1 && p1.options.length === 4 && p1.answer === 1);
ok("a fenced poll passes", !!S.parsePoll("```json\n" + JSON.stringify(good) + "\n```"));
ok("a letter answer becomes an index", S.parsePoll(JSON.stringify(Object.assign({}, good, { answer: "B" }))).answer === 1);
ok("a letter with the option text still becomes an index", S.parsePoll(JSON.stringify(Object.assign({}, good, { answer: "B) Water" }))).answer === 1);
ok("an answer given as the option text is found", S.parsePoll(JSON.stringify(Object.assign({}, good, { answer: "Water" }))).answer === 1);
ok("a number as text becomes an index", S.parsePoll(JSON.stringify(Object.assign({}, good, { answer: "2" }))).answer === 1);
ok("three options are rejected", S.parsePoll(JSON.stringify(Object.assign({}, good, { options: good.options.slice(0, 3) }))) === null);
ok("duplicate options are rejected", S.parsePoll(JSON.stringify(Object.assign({}, good, { options: ["Water", "Water", "Glucose", "ATP"] }))) === null);
ok("an answer outside the options is rejected", S.parsePoll(JSON.stringify(Object.assign({}, good, { answer: 7 }))) === null);
ok("an answer with no explanation is rejected", S.parsePoll(JSON.stringify(Object.assign({}, good, { explanation: "" }))) === null);
ok("an explanation that argues with itself is rejected", S.parsePoll(JSON.stringify(Object.assign({}, good, { explanation: "The result is 550. Wait — the runoff is 550. However it could be 650." }))) === null);
ok("plain prose is rejected", S.parsePoll("Here is your question: which one?") === null);
const fmt = S.formatPoll(p1, "college");
ok("the poll shows four numbered options", (fmt.match(/^\d\) /gm) || []).length === 4, fmt);
ok("the poll asks for a number", /Reply with 1, 2, 3 or 4/.test(fmt));
ok("the poll names the level", /college/.test(fmt));
ok("the poll shows the timer", /Time: 75 seconds\./.test(fmt), fmt);
ok("the poll offers a hint", /reply "hint"/i.test(fmt), fmt);
ok("brief mode asks for a short question", /SHORT MODE/.test(S.prompt("x", "college", "", true)[0].content));

console.log("C. grading and memory");
S.reset();
const id = S.openPoll(p1, { topic: "photosynthesis", level: "college", ip: "1.2.3.4" });
ok("the open poll is found for this client", !!S.pendingFor("1.2.3.4"));
ok("another client does not get it", S.pendingFor("9.9.9.9") === null);
const wrong = S.grade(id, 0);
ok("a wrong reply is marked wrong", wrong && wrong.correct === false && wrong.answer === 1);
ok("the feedback names the right option", /The answer is 2\) Water\./.test(S.feedback(wrong)), S.feedback(wrong));
ok("the feedback teaches the reason", /photosystem II/.test(S.feedback(wrong)));
ok("the feedback gives the time taken", /Solved in \d+s of 75s\./.test(S.feedback(wrong)), S.feedback(wrong));
ok("the feedback offers the slow explanation", /samjhao/.test(S.feedback(wrong)));
/* a test knob: any positive time passes a limit of -1, so late grading is checked without a sleep */
const lateId = S.openPoll(p1, { topic: "mitosis", level: "college", ip: "7.7.7.7", limit: -1 });
const lateG = S.grade(lateId, 1);
ok("an answer past the timer is marked late", lateG.correct === true && lateG.late === true, lateG && { s: lateG.seconds, l: lateG.late });
ok("the late answer says so in plain words", /counts as late/.test(S.feedback(lateG)), S.feedback(lateG));
ok("the same poll cannot be graded twice", S.grade(id, 1) === null);
ok("the miss is remembered", S.weak()[0].topic === "photosynthesis" && S.weak()[0].missed === 1, S.weak());
ok("the memory line reaches the next prompt", /photosynthesis/.test(S.block()), S.block());
ok("the last answer is kept for the explain lane", !!S.lastFor("1.2.3.4") && S.contextOfGrade(S.lastFor("1.2.3.4")).answer === 1);
ok("a hint line repeats the question, not the answer", /which molecule is split/i.test(S.hintLine(S.pendingFor("1.2.3.4") || { poll: p1, topic: "photosynthesis" })));
ok("the fallback explanation uses the stored reason", /photosystem II/.test(S.explainFallback(S.contextOfGrade(wrong))));
ok("the talk prompt repeats the question and holds the topic", /Stay on this exact question/.test(S.talkPrompt("explain", S.contextOfGrade(wrong), "samjhao")[1].content) && /photosystem II/.test(S.talkPrompt("explain", S.contextOfGrade(wrong), "samjhao")[1].content));
ok("the streak counts this topic", S.streakOf("photosynthesis").total >= 1, S.streakOf("photosynthesis"));
ok("stats count the answered polls", S.stats().answered === 2 && S.stats().correct === 1, S.stats());
const id2 = S.openPoll(p1, { topic: "photosynthesis", level: "college", ip: "1.2.3.4" });
ok("a right reply is marked right", S.grade(id2, 1).correct === true);
ok("a right reply on the same topic clears the miss", S.block() === "", S.block());
ok("the graded poll is found by its id", !!S.doneFor(id2) && S.doneFor(id2).correct === true);
ok("lastTopic survives the graded poll", S.lastTopic("1.2.3.4") === "photosynthesis", S.lastTopic("1.2.3.4"));
S.reset();
ok("reset clears the lane", S.stats().answered === 0 && S.stats().polls === 0);

console.log("C2. the missed topics stay on disk");
S.remember({ topic: "osmosis", concept: "water potential", level: "college", correct: false });
ok("a graded answer writes the memory file", fsm.existsSync(process.env.AURA_STUDY_FILE));
const saved = JSON.parse(fsm.readFileSync(process.env.AURA_STUDY_FILE, "utf8"));
ok("the file holds the topic, not the chat", /osmosis/.test(JSON.stringify(saved)) && !/question/i.test(JSON.stringify(saved)));
S.forget();
ok("forget drops the process copy", S.stats().answered === 0);
ok("load brings the miss back", S.load() === 1 && /osmosis/.test(S.block()), [S.stats(), S.block()]);
fsm.writeFileSync(process.env.AURA_STUDY_FILE, "not json");
const kept = S.stats().answered;
ok("a broken file loads as empty", S.load() === 0 && S.stats().answered === kept);
S.reset();
ok("reset removes the memory file", !fsm.existsSync(process.env.AURA_STUDY_FILE));
/* the real proof: a second process is a restart, and it must read the same file */
const freshFile = path.join(os.tmpdir(), "aura-study-restart-" + process.pid + ".json");
const freshEnv = Object.assign({}, process.env, { AURA_STUDY_FILE: freshFile });
const probe = "const S=require('./study');const b=S.block();" +
  "if(b)console.log('READ '+b);else{S.remember({topic:'titration',concept:'equivalence point',level:'college',correct:false});console.log('WROTE '+S.stats().answered)}";
const w = spawnSync(process.execPath, ["-e", probe], { cwd: __dirname, env: freshEnv, encoding: "utf8" });
ok("a grade in one process writes the file", /^WROTE 1/.test(String(w.stdout || "").trim()) && fsm.existsSync(freshFile), w.stdout + w.stderr);
const r = spawnSync(process.execPath, ["-e", probe], { cwd: __dirname, env: freshEnv, encoding: "utf8" });
ok("a fresh process still knows the miss", /^READ .*titration/.test(String(r.stdout || "").trim()), r.stdout + r.stderr);
try { fsm.unlinkSync(freshFile); } catch (e) { /* no file */ }

/* ---------------- D. the real route ---------------- */
const PORT = 8897;
const ROUTE_FILE = path.join(os.tmpdir(), "aura-study-route-" + process.pid + ".json");
async function waitUp(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch("http://127.0.0.1:" + PORT + "/health", { signal: AbortSignal.timeout(1500) });
      if (r.ok) return true;
    } catch (e) { /* not yet */ }
    await sleep(250);
  }
  return false;
}
async function ask(text, pollId) {
  const r = await fetch("http://127.0.0.1:" + PORT + "/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://sourabh7300.github.io" },
    body: JSON.stringify({ model: "openai/gpt-oss-120b", messages: [{ role: "user", content: text }], poll_id: pollId || "", max_tokens: 900 }),
    signal: AbortSignal.timeout(30000)
  });
  const raw = await r.text();
  let json = null;
  try { json = JSON.parse(raw); } catch (e) { /* not JSON */ }
  const content = String((((json || {}).choices || [])[0] || {}).message && json.choices[0].message.content || "");
  return { status: r.status, study: r.headers.get("x-aura-study"), content, json };
}

(async () => {
  console.log("D. the route the page calls");
  const child = spawn(process.execPath, ["-r", "./study-route.stub.js", "server.js"], {
    cwd: __dirname,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), GEMINI_API_KEY: "test-key", AURA_STUDY_FILE: ROUTE_FILE,
      AURA_DEBUG: "", VISITOR_DAILY_CAP: "0", SQUAD_AUTOPILOT: "0", SQUAD_AUTO: "0"
    }),
    stdio: ["ignore", "pipe", "pipe"]
  });
  let out = "";
  child.stdout.on("data", d => { out += d; });
  child.stderr.on("data", d => { out += d; });
  try {
    ok("the real server boots offline", await waitUp(45000), out.slice(-300));
    if (!await waitUp(1)) return;

    const poll = await ask("quiz me on photosynthesis, college level");
    ok("a poll request is answered by the study lane", poll.status === 200 && poll.study === "poll", { status: poll.status, study: poll.study });
    ok("the poll carries four numbered options", (poll.content.match(/^\d\) /gm) || []).length === 4, poll.content);
    ok("the poll has an id for the next turn", !!(poll.json && poll.json.poll && /^sp/.test(poll.json.poll.id)), poll.json && poll.json.poll);
    ok("the answer key is not in the text", !/answer is/i.test(poll.content), poll.content);

    const hint = await ask("hint", poll.json.poll.id);
    ok("a hint is answered by the study lane", hint.study === "hint", hint.study);
    ok("the hint does not repeat the options as an answer key", /Hint/.test(hint.content) && !/The answer is/.test(hint.content), hint.content);
    ok("the hint starts with the card header", /^Hint · /.test(hint.content), hint.content.slice(0, 40));
    ok("the poll stays open after a hint", hint.json && hint.json.poll && hint.json.poll.done === false, hint.json && hint.json.poll);

    const graded = await ask("2", poll.json.poll.id);
    ok("a short reply is graded without a model", graded.study === "answer", graded.study);
    ok("the grade is correct for option 2", /^Correct\./.test(graded.content), graded.content);
    ok("the grade explains the reason", /photosystem II/.test(graded.content), graded.content);
    ok("the poll is closed after grading", graded.json && graded.json.poll && graded.json.poll.done === true, graded.json && graded.json.poll);

    const again = await ask("2", poll.json.poll.id);
    ok("a closed poll is not graded twice", again.study !== "answer", again.study);
    const explain = await ask("samjhao", poll.json.poll.id);
    ok("\"samjhao\" reaches the explain lane", explain.study === "explain", explain.study);
    ok("the explanation walks in steps", /Step 1/.test(explain.content), explain.content);
    ok("the explanation carries the card header", /^Explain · light reactions/.test(explain.content), explain.content.slice(0, 40));

    const easy = await ask("easy");
    ok("\"easy\" opens a lower-level poll", easy.study === "poll" && /school/.test(easy.content), easy.content.slice(0, 120));

    /* the owner asked for one click on the missed step after a wrong answer */
    const miss = await ask("1", easy.json.poll.id);
    ok("a wrong reply is graded for the step lane", miss.study === "answer" && /^Not quite\./.test(miss.content), miss.content.slice(0, 40));
    const step = await ask("next step", easy.json.poll.id);
    ok("\"next step\" asks the missed step", step.study === "poll" && /One step back/.test(step.content), step.content.slice(0, 90));
    ok("the step poll is still a full poll", (step.content.match(/^\d\) /gm) || []).length === 4, step.content);

    const confused = await ask("samajh nahi aaya");
    ok("a confused learner with an open poll gets the slow explanation", confused.study === "explain", confused.study);

    const practice = await ask("practice on water cycle");
    ok("a practice goal starts a poll", practice.study === "poll" && /Practice on water cycle/.test(practice.content), practice.content.slice(0, 90));

    const plain = await ask("what is photosynthesis");
    ok("an ordinary question stays on the normal lane", plain.study === null, plain.study);
  } finally {
    try { child.kill(); await new Promise(r => { child.once("exit", r); setTimeout(r, 3000); }); } catch (e) { /* already gone */ }
    try { fsm.unlinkSync(ROUTE_FILE); } catch (e) { /* no file */ }
  }
  console.log("\n" + (fail ? "FAILED " + fail + " (" + pass + " passed)" : "all " + pass + " checks passed"));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("harness error:", e && e.message); process.exit(2); });
