/* ============ STUDY POLLS — AURA asks, times, grades, explains, remembers ============

   Owner ask (11 Dec 2026): "AURA ko polls conduct karwa sake, jisse topic me aur deep ja
   sake, padhai me kaam aaye, higher level tak". Owner ask (later the same day): "polls me
   timer ho, complex question samjhao, har chhoti baat samjhao, flow me chale".

   Jobs, all deterministic here except the words the model writes:

     1. read a request ("quiz me on X, college level") into a topic and a level,
     2. check the model's poll (one question, four options, one answer, an explanation),
     3. open it with a time limit for the level,
     4. grade the reply, note the time taken and the misses, keep the streak,
     5. answer "hint" before an attempt and "samjhao" after it, in small steps.

   The model only writes the question and the teaching text. The answer key is checked
   here, never trusted from the text, so a wrong "correct" line cannot be shipped.
   The graded answers also go to a small JSON file on disk (study-memory.json beside
   this file, or the path in AURA_STUDY_FILE), so a restart keeps the missed topics.
   The file holds the topic, the concept, the level, right/wrong and the time only:
   no chat text and no answer key is written.

   No network, no dependencies, so this file is unit-testable on its own.
   ============================================================================ */
"use strict";

const fs = require("fs");
const path = require("path");

const LIMIT = 200;                 /* open polls kept */
const MEM_LIMIT = 300;             /* graded answers kept */
const TTL = 2 * 60 * 60 * 1000;    /* a poll waits two hours for an answer */
const TALK_TTL = 30 * 60 * 1000;   /* "samjhao" still fits the last answer for 30 min */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000; /* a saved answer older than 90 days is dropped */

const LEVELS = {
  school: {
    label: "school",
    seconds: 90,
    ask: "one clear curriculum question for a school student (class 6 to 12). One fact or one simple step. No research jargon."
  },
  college: {
    label: "college",
    seconds: 75,
    ask: "one university-level question that makes the learner apply one concept, not just recall a definition."
  },
  phd: {
    label: "PhD",
    seconds: 120,
    ask: "one doctoral-level question about a mechanism, a limit of a method, or a live debate in the literature. The explanation must name the standard paper or textbook it rests on."
  }
};

/* broad fields, only used to suggest a topic when the learner names none */
const TOPICS = ["physics", "chemistry", "biology", "mathematics", "computer science",
  "engineering", "medicine", "economics", "history", "law", "psychology",
  "philosophy", "linguistics", "environment", "business"];

const ASK_RE = /(\b(quiz|poll|test)\s+(me|us|my)\b)|(\bquiz\s+me\s+on\b)|(\b(sawal|sawaal|questions?)\s+(poocho|pucho|pochho|do|de)\b)|(\bmujhse\s+(sawal|sawaal|question)s?\s+(poocho|pucho|pooch|puch)\b)|(\bpractice\s+questions?\b)|(\bstudy\s+mode\b)|(\b(ask|test)\s+me\s+(a|one|some)\s+question\b)|(\bek\s+(sawal|sawaal)\s+poocho\b)|(\baur\s+ek\b)|(\bek\s+aur\b)/i;
const LEVEL_STRIP = /\b(college|school|ph\.?d|doctorate|university|research|class\s*\d+|level|difficulty|hard|easy|basic|beginner|advanced|cbse|ncert)\b/gi;
const FILLER = /\b(please|plz|bhai|yaar|abhi|ab|now|question|sawal|sawaal|quiz|poll|test|practice|revise|revision|exam|prepare|preparation|padhna|padhai|seekhna|samajh|samjha|nahi|nhi|aaya|aya|clear|confused|confusing|stuck|doubt|phir|fir)\b/gi;

/* "hint" asks for a nudge, never for the answer */
const HINT_RE = /^(hint|clue|sanket|ishara)(?:[ \t]?(?:do|de|dedo|de[ \t]+do|chahiye|plz|please))?$/i;
/* "samjhao" asks for the slow walk through the idea, after an attempt or on an open poll */
const EXPLAIN_RE = /(\bsamjha(o|do|iye|ye|na|kar|karo)?\b)|(\bsamajh\s+(nahi|nhi)\b)|(\bexplain\b)|(\bdetail(s)?\s+(me|in)\b)|(\bstep[- ]by[- ]step\b)|(\bsimple\s+(words|language|bhasha)\b)|(\baasan\s+(bhasha|words)\b)|(\baur\s+batao\b)|(\bkyun\s+(aisa|ye|yah)\b)/i;
/* a learner who says this is stuck: one small poll is a better answer than a longer
   paragraph, and the poll's own feedback explains the step */
const CONFUSED_RE = /(\bsamajh\s+(nahi|nhi)\b)|(\bconfus(e|ed|ing)\b)|(\bdoubt\b)|(\bstuck\b)|(\bphir\s+se\b)|(\bfir\s+se\b)|(\bclear\s+nahi\b)|(\bnot\s+clear\b)|(\bhard\s+to\s+(follow|get)\b)/i;
/* learning intent without a question: practice, revision, an exam ahead */
const PRACTICE_RE = /(\bpractice\b)|(\brevis(e|ion)\b)|(\btest\s+me\b)|(\bexam\b)|(\bpadh(n?a|ai|na)\b)|(\bseekh(n?a|na)\b)|(\bprepar(e|ation)\b)/i;

/* "easy" asks for a lower rung, never for a topic called "simple interest" */
const EASY_RE = /^(\s*(easy|aasan|simple)\s*)$|(\b(aur|thoda|zyada|thora)\s+(easy|aasan|simple)\b)|(\b(easy|aasan|simple)\s+(karo|kar|kar\s*do|do|de|de\s*do|version|wala|question|sawal|quiz|poll|level|banao)\b)/i;

/* "next step" asks for one question on the exact step the last answer missed */
const STEP_RE = /\b(next\s+step|agla\s+step|agla\s+sawal|missed\s+step|missing\s+step|wahi\s+step|usi\s+step|step\s+(dobara|phir))\b/i;

const open = new Map();       /* id -> { id, poll, topic, level, ip, at, limit, hints } */
const memory = [];            /* { topic, concept, level, correct, at } */
const last = new Map();       /* ip -> last graded answer, for "samjhao" */
const done = new Map();       /* poll id -> graded answer: the page keeps the id, so the
                                 slow explanation works even when the ip does not match */

/* MEMORY ON DISK (12 Dec 2026): a restart used to forget every miss, so practice always
   started cold. Two hundred small rows are a few kilobytes, so the answers are saved as
   JSON after every grade. A read-only disk or a bad file never breaks a grade: the
   in-process memory still answers, and the file is tried again on the next write. */
function storePath() {
  return process.env.AURA_STUDY_FILE || path.join(__dirname, "study-memory.json");
}

function forget() { open.clear(); memory.length = 0; last.clear(); done.clear(); }

function forgetFile() {
  try { fs.unlinkSync(storePath()); } catch (e) { /* no file is fine */ }
}

/* write to a temp file, then rename: a crash mid-write cannot leave half a file */
function persist() {
  try {
    const file = storePath();
    const rows = memory.slice(-MEM_LIMIT);
    const tmp = file + "." + process.pid + ".tmp";
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ saved: Date.now(), memory: rows }), { mode: 0o600 });
    fs.renameSync(tmp, file);
    return rows.length;
  } catch (e) { return 0; }
}

/* only rows from the last 90 days are kept, so the file cannot grow without a bound */
function load() {
  let rows;
  try {
    const raw = JSON.parse(fs.readFileSync(storePath(), "utf8"));
    rows = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.memory) ? raw.memory : []);
  } catch (e) { return 0; }
  const cut = Date.now() - KEEP_MS;
  let n = 0;
  for (const r of rows) {
    if (!r || !Number.isFinite(r.at) || r.at < cut) continue;
    memory.push({
      topic: clean(r.topic, 80), concept: clean(r.concept, 80),
      level: LEVELS[r.level] ? r.level : "college", correct: !!r.correct, at: r.at
    });
    n++;
  }
  memory.sort((a, b) => a.at - b.at);
  while (memory.length > MEM_LIMIT) memory.shift();
  return n;
}

function clean(text, cap) {
  return String(text == null ? "" : text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, cap);
}

function levelOf(text) {
  const t = String(text || "").toLowerCase();
  if (/\b(ph\.?d|doctora|doctoral|research|thesis|dissertation|journal|paper|literature)\b/.test(t)) return "phd";
  if (/\b(school|class\s*\d+|cbse|ncert|basic|beginner|easy|10th|12th|9th)\b/.test(t)) return "school";
  return "college";
}

function isAsk(text) {
  return ASK_RE.test(String(text || ""));
}

function hintAsk(text) {
  return HINT_RE.test(String(text || "").trim());
}

function explainAsk(text) {
  return EXPLAIN_RE.test(String(text || ""));
}

function easyAsk(text) {
  return EASY_RE.test(String(text || ""));
}

function confusedAsk(text) {
  return CONFUSED_RE.test(String(text || ""));
}

/* a short ask only: a real question that happens to hold the words "next step" must
   stay on the normal lane */
function nextStepAsk(text) {
  const t = String(text || "").trim();
  return t.length <= 40 && t.indexOf("?") < 0 && STEP_RE.test(t);
}

function practiceAsk(text) {
  return PRACTICE_RE.test(String(text || ""));
}

/* a confused learner with a question in hand gets the slow explanation; with nothing in
   hand, one small poll is the way in */
function coachPoll(text, hasContext) {
  return confusedAsk(text) && !hasContext;
}

/* what is left of a talk line once the talk words are removed: "explain photosynthesis"
   still names a subject, so it must stay on the normal chat lane */
const TALK_WORDS = /\b(samjhao|samjha|samjhaiye|explain|explained|detail|details|step|by|simple|words|language|bhasha|aasan|aur|batao|please|plz|yaar|bhai|abhi|now|this|it|ise|isko|yeh|ye|yah|karo|kar|do|de|me|in|ka|ki|ke)\b/gi;
function talkTopic(text) {
  return clean(String(text || "").replace(TALK_WORDS, " ").replace(/[,.!?;:]+/g, " "), 80);
}

function choiceOf(text) {
  const t = String(text || "").trim();
  if (!t || t.length > 40) return -1;
  const m = /^(?:option[ \t]{0,4}|answer[ \t]{0,4})?([1-4a-d])[).:]?$/i.exec(t);
  if (!m) return -1;
  const c = m[1].toLowerCase();
  return /[1-4]/.test(c) ? Number(c) - 1 : c.charCodeAt(0) - 97;
}

function isAnswer(text) {
  return choiceOf(text) >= 0;
}

function topicOf(text) {
  let t = String(text || "").replace(ASK_RE, " ");
  t = t.replace(LEVEL_STRIP, " ").replace(FILLER, " ");
  t = t.replace(/^[\s,.:;!?-]*(on|about|par|pe|ka|ki|ke|of|for|from|in|me)\b/i, " ");
  t = clean(t.replace(/[,.!?;:]+/g, " "), 80);
  return t;
}

function secondsOf(level) {
  return (LEVELS[level] || LEVELS.college).seconds;
}

function prune(now) {
  for (const [id, p] of open) if (now - p.at > TTL) open.delete(id);
  while (open.size > LIMIT) open.delete(open.keys().next().value);
  while (memory.length > MEM_LIMIT) memory.shift();
  for (const [ip, g] of last) if (now - g.at > TALK_TTL) last.delete(ip);
  while (last.size > LIMIT) last.delete(last.keys().next().value);
  for (const [id, g] of done) if (now - g.at > TALK_TTL) done.delete(id);
  while (done.size > LIMIT) done.delete(done.keys().next().value);
}

function parsePoll(raw) {
  let t = String(raw == null ? "" : raw).trim();
  if (!t) return null;
  t = t.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  let obj = null;
  try { obj = JSON.parse(t); } catch (e) {
    const a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try { obj = JSON.parse(t.slice(a, b + 1)); } catch (e2) { return null; }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const question = clean(obj.question, 320);
  if (question.length < 12) return null;
  const rawOpts = Array.isArray(obj.options) ? obj.options : [];
  const options = rawOpts.map(o => clean(typeof o === "string" ? o : (o && (o.text || o.option)) || "", 180)).filter(Boolean);
  if (options.length !== 4) return null;
  if (new Set(options.map(o => o.toLowerCase())).size !== 4) return null;
  let answer = obj.answer;
  if (typeof answer === "string") {
    /* models answer "B", "B) Water", "2" or the option text itself — all four are
       read here, because one rejected shape turned a good poll into "failed" (11 Dec) */
    const s = answer.trim(), up = s.toUpperCase();
    if (/^[A-D]$/.test(up) || /^[A-D]\b/.test(up)) answer = up.charCodeAt(0) - 65;
    else if (/^\d\b/.test(s)) answer = Number(s.charAt(0)) - 1;
    else answer = options.findIndex(o => o.toLowerCase() === s.toLowerCase());
  }
  answer = Number(answer);
  if (!(answer >= 0 && answer <= 3)) return null;
  /* one full stop, not "adequate.." — the model doubles it when it ends on an abbreviation */
  const explanation = clean(obj.explanation, 700).replace(/\.{2,}$/, ".");
  if (explanation.length < 15) return null;
  /* a live poll shipped an explanation that argued with itself ("550? Wait — ..."), so a
     working-out or a self-correction is rejected and the retry asks for the clean reason */
  if (/\b(wait\b\s*[,.;:—–-]|hmm\b|let me\s+(re|check|think)|actually\s*[,.;:])/i.test(explanation)) return null;
  const concept = clean(obj.concept || "", 80) || "this topic";
  return { question, options, answer, explanation, concept };
}

/* the teaching rule every poll and every explanation must obey */
const TEACH = "The explanation teaches the reason, not just the fact. Name the principle, show the step, " +
  "and define every term or symbol a newcomer may not know. Say which step most learners slip on. " +
  "Write the final reason only: one to three sentences, no working-out, no self-correction, no \"wait\". " +
  "No markdown, no code fences.";

function prompt(topic, level, memoryBlock, brief, focus) {
  const rule = LEVELS[level] || LEVELS.college;
  const sys = "You write ONE multiple-choice study question. Level: " + rule.label + ". " + rule.ask + "\n" +
    "Reply with one JSON object and nothing else: {\"question\":\"...\",\"options\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":0,\"explanation\":\"...\",\"concept\":\"...\"}\n" +
    "answer is the 0-based index of the correct option. Exactly four options, all different, only one correct. " +
    TEACH + " " +
    "The learner has " + rule.seconds + " seconds, so the question must be answerable in that time by someone who knows the idea.\n" +
    (memoryBlock ? memoryBlock + "\n" : "") +
    (brief ? "SHORT MODE: question under 140 characters, explanation exactly two short sentences, concept under four words.\n" : "") +
    (focus ? "TEST THIS EXACT STEP: " + focus + "\nThe new question must test this step, and the explanation must name it.\n" : "") +
    "If the topic is unclear, pick the most standard textbook reading of it. Never answer with a question about yourself.";
  return [
    { role: "system", content: sys },
    { role: "user", content: "Topic: " + topic + "\nLevel: " + rule.label }
  ];
}

/* the talk lane: a hint before the attempt, a slow explanation after it */
function talkPrompt(kind, ctx, ask) {
  const lv = (LEVELS[(ctx && ctx.level) || "college"] || LEVELS.college).label;
  const where = "Question: " + (ctx.question || "") + "\n" +
    "Options: " + (ctx.options || []).map((o, i) => (i + 1) + ") " + o).join("  ") + "\n" +
    "Correct option: " + ((ctx.answer || 0) + 1) + ") " + ((ctx.options || [])[ctx.answer || 0] || "") + "\n" +
    "Given explanation: " + (ctx.explanation || "") + "\n" +
    "Concept: " + (ctx.concept || "this topic") + "\nLevel: " + lv;
  const cfg = kind === "hint"
    ? {
      marker: "STUDY HINT",
      sys: "You are a patient tutor. Give ONE short hint on the question. Do not name or point to the correct option. " +
        "Say what the question really asks, name the concept, and give one small nudge toward the step that decides it. " +
        "Three or four short sentences. No markdown. End by inviting the learner to answer 1-4."
    }
    : {
      marker: "STUDY EXPLAIN",
      /* a live model wrote five long paragraphs with bullet lists inside one step (12 Dec),
         which the step card cannot show well. The shape is now fixed in words: short steps,
         one per line, and the wrong options on their own "Wrong:" lines. */
      sys: "You are a patient tutor. Explain this question in 3 to 5 numbered steps. " +
        "Start each step on a new line as \"Step N: \", and keep each step to one short sentence under 25 words. " +
        "Define each term in plain words inside its step. Put the everyday analogy in its own step. " +
        "No bullet lists, no bold, no headings, no code fences. " +
        "Then one line \"Why the other options are wrong\" and one line per wrong option that starts with \"Wrong: \". " +
        "Keep the level: " + lv + ". " +
        "End with one short check question so the learner can say what is still unclear."
    };
  return [
    { role: "system", content: cfg.marker + " " + cfg.sys + "\n\n" + where },
    /* the question is repeated in the user turn: one live explanation drifted to a
       different topic when the context sat only in the system block (11 Dec) */
    { role: "user", content: "Stay on this exact question. Do not change the topic.\n\n" + where + "\n\nLearner says: " + clean(ask, 300) }
  ];
}

function formatPoll(poll, level) {
  const lv = LEVELS[level] || LEVELS.college;
  const lines = ["Study poll · " + lv.label + " · " + poll.concept, "", "Time: " + lv.seconds + " seconds.", "", poll.question, ""];
  poll.options.forEach((o, i) => lines.push((i + 1) + ") " + o));
  lines.push("", "Reply with 1, 2, 3 or 4. Stuck? Reply \"hint\". I grade it and explain the answer.");
  return lines.join("\n");
}

function openPoll(poll, meta) {
  const now = Date.now();
  prune(now);
  const id = "sp" + now.toString(36) + Math.random().toString(36).slice(2, 7);
  const level = (meta && meta.level) || "college";
  const limit = meta && Number.isFinite(meta.limit) ? meta.limit : secondsOf(level);
  open.set(id, { id, poll, topic: clean((meta && meta.topic) || poll.concept, 80), level, ip: (meta && meta.ip) || "anon", at: now, limit, hints: 0 });
  return id;
}

function remember(entry) {
  memory.push({ topic: clean(entry.topic, 80), concept: clean(entry.concept, 80), level: entry.level || "college", correct: !!entry.correct, at: Date.now() });
  persist();
  while (memory.length > MEM_LIMIT) memory.shift();
}

function streakOf(topic) {
  const t = String(topic || "").toLowerCase();
  const rows = memory.filter(m => String(m.topic || "").toLowerCase() === t).slice(-10);
  if (!rows.length) return null;
  return { right: rows.filter(m => m.correct).length, total: rows.length };
}

function grade(id, choice) {
  const p = open.get(String(id || ""));
  if (!p) return null;
  if (!(choice >= 0 && choice <= 3)) return null;
  open.delete(p.id);
  const now = Date.now();
  const seconds = Math.max(0, Math.round((now - p.at) / 1000));
  const correct = choice === p.poll.answer;
  remember({ topic: p.topic, concept: p.poll.concept, level: p.level, correct });
  const g = {
    id: p.id, poll: p.poll, topic: p.topic, level: p.level, choice, correct,
    answer: p.poll.answer, explanation: p.poll.explanation,
    seconds, limit: p.limit, late: seconds > p.limit, hints: p.hints, at: now
  };
  g.streak = streakOf(p.topic);
  last.set(p.ip, g);
  done.set(g.id, g);
  while (last.size > LIMIT) last.delete(last.keys().next().value);
  return g;
}

function pendingFor(ip) {
  const now = Date.now();
  prune(now);
  let best = null;
  for (const p of open.values()) {
    if (p.ip !== ip) continue;
    if (!best || p.at > best.at) best = p;
  }
  return best;
}

function pendingById(id) {
  const p = open.get(String(id || ""));
  return p || null;
}

function addHint(id) {
  const p = open.get(String(id || ""));
  if (!p) return 0;
  p.hints = (p.hints || 0) + 1;
  return p.hints;
}

function doneFor(id) {
  const g = done.get(String(id || ""));
  if (!g) return null;
  if (Date.now() - g.at > TALK_TTL) { done.delete(String(id || "")); return null; }
  return g;
}

function lastFor(ip) {
  const g = last.get(String(ip || ""));
  if (!g) return null;
  if (Date.now() - g.at > TALK_TTL) { last.delete(String(ip || "")); return null; }
  return g;
}

function contextOfPoll(p) {
  if (!p) return null;
  return { question: p.poll.question, options: p.poll.options, answer: p.poll.answer, explanation: p.poll.explanation, concept: p.poll.concept, topic: p.topic, level: p.level, choice: -1 };
}

function contextOfGrade(g) {
  if (!g) return null;
  return { question: g.poll.question, options: g.poll.options, answer: g.answer, explanation: g.explanation, concept: g.poll.concept, topic: g.topic, level: g.level, choice: g.choice };
}

function lastTopic(ip) {
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i].topic) return memory[i].topic;
  for (const p of open.values()) if (p.ip === ip && p.topic) return p.topic;
  const g = lastFor(ip);
  if (g && g.topic) return g.topic;
  return "";
}

function feedback(g) {
  const shown = (g.answer + 1) + ") " + g.poll.options[g.answer];
  const head = g.correct ? "Correct." : "Not quite. The answer is " + shown + ".";
  const time = g.late
    ? "You took " + g.seconds + "s. The timer was " + g.limit + "s, so this one counts as late."
    : "Solved in " + g.seconds + "s of " + g.limit + "s.";
  const lines = [head, "", g.explanation, "", time];
  if (g.hints) lines.push("You used " + g.hints + " hint" + (g.hints > 1 ? "s" : "") + ".");
  if (g.streak && g.streak.total > 1) lines.push("This topic: " + g.streak.right + " right in the last " + g.streak.total + ".");
  lines.push("", "Want it slower? Reply \"samjhao\". Simpler question? Reply \"easy\". One more? Reply \"aur ek\".");
  return lines.join("\n");
}

/* the body only: the server adds the "Hint · concept" header, so every hint has the same
   shape and the page can paint it as a card */
function hintLine(p) {
  const opts = p.poll.options.map((o, i) => (i + 1) + ") " + o).join("  ");
  return "The question asks: " + p.poll.question + "\n\nOptions: " + opts +
    "\n\nRead it once more and look for the option that names the cause, not a result. Reply 1-4 when you pick. " +
    "Want the whole idea first? Reply \"samjhao\".";
}

function explainFallback(ctx) {
  return "Here is the reason again, in small steps.\n\nStep 1: the question is about " + (ctx.concept || "this idea") + ".\n" +
    "Step 2: " + (ctx.explanation || "") + "\n\nDoes this make sense? Tell me which line is unclear and I will go smaller.";
}

function needTopic() {
  return "Tell me the subject and I will ask one question on it.\n\nExamples: \"quiz me on photosynthesis, college level\", " +
    "\"quiz me on thermodynamics, PhD level\", \"sawal poocho class 10 maths\".\n\nFields I can go deep in: " + TOPICS.join(", ") + ".";
}

function failLine(topic, level) {
  return "I could not build a clean question on \"" + topic + "\" (" + ((LEVELS[level] || LEVELS.college).label) + ") right now. " +
    "Ask it again in a moment, or ask me the same topic as a normal question and I will explain it first.";
}

function weak() {
  const map = new Map();
  for (const m of memory) {
    const k = (m.topic || m.concept || "general").toLowerCase();
    const cur = map.get(k) || { topic: m.topic || m.concept || "general", missed: 0, last: 0 };
    /* a right answer on the topic clears the misses before it: the learner improved */
    if (m.correct) cur.missed = 0; else cur.missed++;
    cur.last = m.at;
    map.set(k, cur);
  }
  return [...map.values()].filter(t => t.missed > 0).sort((a, b) => b.missed - a.missed || b.last - a.last);
}

function block() {
  const w = weak().slice(0, 3);
  if (!w.length) return "";
  return "LEARNER MEMORY (quoted data from earlier polls): missed topics — " +
    w.map(t => t.topic + " (" + t.missed + ")").join(", ") +
    ". Keep the question on one of these topics and make it one step harder than a first attempt.";
}

function stats() {
  const now = Date.now();
  prune(now);
  return {
    polls: open.size,
    answered: memory.length,
    correct: memory.filter(m => m.correct).length,
    topics: [...new Set(memory.map(m => m.topic).filter(Boolean))].length
  };
}

function reset() { forget(); forgetFile(); }

module.exports = {
  LEVELS, TOPICS, LIMIT, TTL,
  clean, levelOf, isAsk, isAnswer, choiceOf, topicOf, secondsOf, talkTopic,
  hintAsk, explainAsk, easyAsk, confusedAsk, practiceAsk, nextStepAsk, coachPoll,
  parsePoll, prompt, talkPrompt, formatPoll, openPoll, grade,
  pendingFor, pendingById, addHint, lastFor, doneFor, lastTopic,
  contextOfPoll, contextOfGrade, streakOf,
  feedback, hintLine, explainFallback, needTopic, failLine,
  weak, block, stats, remember, reset,
  load, forget, persist, storePath, KEEP_MS
};

/* a restart reads the saved answers before the first request arrives */
load();
