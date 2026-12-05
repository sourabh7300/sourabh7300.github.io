/* ============================================================
   BOT DESK — the maintenance crew on the Control Room's Bots tab.

   Why this file exists: the KRATOS autopilot already sweeps, builds and reports
   on a server timer, but the owner could only see that work as scattered lines
   in /health and a raw report. This module turns the SAME state into one plain
   board: which bot is doing what, every real bug that is open right now (with the
   lane that owns it and the fix), and what got fixed today.

   Rules it keeps:
   - It never invents a finding. Every row comes from a real signal that was
     passed in (health, sweep result, queue, a failure log) — no AI call, no guess.
   - It never claims a fix that did not happen. "Today's fixes" reads published
     ship records plus the journal entries written by the routes that actually ran.
   - It is pure: the board is a function of its input, so it is regression-tested
     offline in botdesk.test.js with zero network and zero keys.
   ============================================================ */
"use strict";

const BOTS = [
  { id: "erlang", name: "ERLANG", role: "Bug sweep", glyph: "E", lane: "sweeps the real system: keys, GitHub, live page, search" },
  { id: "arthur", name: "ARTHUR", role: "Code fixes", glyph: "A", lane: "builds one verified fix per cycle and publishes it in a batch" },
  { id: "phoenix", name: "PHOENIX", role: "Knowledge", glyph: "P", lane: "keeps the world stamp and research digest current" },
  { id: "kratos", name: "KRATOS", role: "Report", glyph: "K", lane: "signs the daily report and keeps the queue honest" }
];

const SEV_RANK = { high: 0, med: 1, low: 2 };
const JOURNAL_MAX = 200;
const JOURNAL = [];

function pad(n) { return String(n).padStart(2, "0"); }
/* UTC everywhere: a ship record is stamped in ISO/UTC, so the daily buckets must
   use the same clock or an evening publish lands on the wrong day on some hosts. */
function dayOf(ts) {
  const d = new Date(ts == null ? Date.now() : ts);
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}
function sameDay(value, now) {
  if (!value) return false;
  const t = typeof value === "number" ? value : Date.parse(value);
  if (!t) return false;
  return dayOf(t) === dayOf(now);
}
function short(s, n) {
  const text = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  return text.length > n ? text.slice(0, n) + "…" : text;
}

/* every entry is written by a route that really ran something */
function record(entry) {
  /* a caller may stamp the entry (tests, replays); the routes never pass one */
  const at = entry && Number(entry.at) > 0 ? Number(entry.at) : Date.now();
  const e = {
    at,
    bot: String((entry && entry.bot) || "kratos").slice(0, 20),
    what: short(entry && entry.what, 120) || "maintenance",
    result: short(entry && entry.result, 160) || "ok"
  };
  JOURNAL.push(e);
  while (JOURNAL.length > JOURNAL_MAX) JOURNAL.shift();
  return e;
}
function journal(n) {
  return JOURNAL.slice(-(n || 20)).slice().reverse();
}
function resetJournal() { JOURNAL.length = 0; }

/* ---------------------------------------------------------------- findings
   Each row: what is wrong, what the owner should see, which bot owns it, and
   the button that actually starts the fix (null when only a human can do it). */
function findingsOf(input) {
  const h = input.health || {};
  const s = input.squad || null;
  const now = input.now || Date.now();
  const out = [];
  const add = (id, sev, area, title, detail, fix, bot, action) => {
    out.push({ id: id, sev: sev, area: area, title: title, detail: short(detail, 200), fix: short(fix, 240), bot: bot || "erlang", action: action || "" });
  };

  if (!h.keysTotal) {
    add("no-key", "high", "brain", "No AI key on this service",
      "Chat and every AI lane are down until a key exists.",
      "Add AI_KEY_PRIMARY in the hosting dashboard, then redeploy.", "erlang", "");
  } else if (h.keysLive === 0) {
    add("keys-cooling", "high", "brain", "Every AI key is cooling down",
      "All " + h.keysTotal + " key(s) hit a limit in the same window.",
      "Wait for the cooldown, or add another key slot to spread the load.", "erlang", "");
  }

  const crashes = Array.isArray(h.crashes) ? h.crashes : [];
  if (crashes.length) {
    const last = crashes[crashes.length - 1] || {};
    add("crashes", "high", "runtime", crashes.length + " crash(es) this boot",
      String(last.kind || "crash") + ": " + short(last.msg, 140),
      "Open Logs for the raw trace; ERLANG re-runs a bug scan after the fix.", "erlang", "scan");
  }
  if (h.bootStage && h.bootStage !== "ready") {
    add("boot", "high", "runtime", "Boot stopped at \"" + h.bootStage + "\"",
      String(h.bootErr || "the last step did not finish"),
      "Fix the boot error first — every other lane depends on it.", "erlang", "");
  }

  if (s && s.sweep && s.sweep.fail) {
    (s.sweep.failed || []).slice(0, 4).forEach((line, i) => {
      add("sweep-" + i, "high", "sweep", "Sweep check failed", String(line),
        "ARTHUR takes this as the next mission; re-run the scan after the fix.", "erlang", "fix");
    });
  }

  const recentFail = (s && s.fails || []).filter(f => f && f.when && now - f.when < 24 * 3600 * 1000).pop();
  if (recentFail) {
    add("last-fail", "med", "fixes", "Last fix attempt failed",
      String(recentFail.mission || "mission") + " → " + short(recentFail.reason, 120),
      "Run one fix cycle; it rebuilds the mission from the stored edits.", "arthur", "fix");
  }

  const parked = s && Array.isArray(s.missions) ? s.missions.filter(m => m.state && m.state.parked) : [];
  if (parked.length) {
    add("parked", "med", "fixes", parked.length + " mission(s) parked",
      parked.slice(0, 3).map(m => m.id).join(", "),
      "Parked work gets a fresh attempt budget tomorrow, or force one cycle now.", "arthur", "fix");
  }

  if (s && Array.isArray(s.queue) && s.queue.length) {
    add("queue", "med", "release", s.queue.length + " verified fix(es) waiting to publish",
      s.queue.map(q => q.mission).slice(0, 4).join(", "),
      "Publish the queue: one commit per feature, gates run first.", "arthur", "publish");
  }

  const claude = h.claude || {};
  if (!claude.available) {
    add("claude-off", "med", "reserve", "Claude reserve lane is off",
      "No ANTHROPIC_API_KEY reached this service, so a drained key bank has no backup brain and vision has no second eye.",
      "Set ANTHROPIC_API_KEY and ANTHROPIC_WORKSPACE_ID in the hosting dashboard, then redeploy.", "erlang", "");
  } else if (!claude.workspace) {
    add("claude-workspace", "med", "reserve", "Claude key present but unscoped",
      "The API refuses an unscoped key, so every call fails.",
      "Add ANTHROPIC_WORKSPACE_ID in the hosting dashboard, then redeploy.", "erlang", "");
  } else if (claude.fail && claude.ok === 0) {
    add("claude-fail", "med", "reserve", "Claude lane is failing",
      String(claude.lastErr || "every call returned an error"),
      "Check the key and its workspace id; the panel shows the exact API message.", "erlang", "");
  }

  if (!h.vision) {
    add("no-vision", "med", "vision", "No vision key",
      "Photo questions and speech-to-text fall back to the browser only.",
      "Add GEMINI_API_KEY in the hosting dashboard.", "erlang", "");
  }

  if (s && s.enabled === false) {
    add("autopilot-off", "low", "crew", "Autopilot is off",
      "No bot cycles run on the timer, so nothing gets fixed overnight.",
      "Turn autopilot on; the daily budget still caps paid calls.", "kratos", "enable");
  }
  if (h.build && h.srcBuild && h.build !== h.srcBuild) {
    add("build-drift", "low", "release", "Deployed build is ahead of the source",
      h.build + " vs source " + h.srcBuild,
      "Publish once so the source lane and the live build match again.", "arthur", "publish");
  }
  if (!s) {
    add("squad-unloaded", "low", "crew", "Bot state is not loaded yet",
      "The autopilot has not restored its saved state in this process.",
      "Wait for the first cycle, or run a bug scan to wake the engine.", "erlang", "scan");
  }

  return out.sort((a, b) => (SEV_RANK[a.sev] - SEV_RANK[b.sev]) || a.id.localeCompare(b.id));
}

function botRows(input, findings) {
  const h = input.health || {};
  const s = input.squad || null;
  const now = input.now || Date.now();
  const ids = findings.filter(f => f.bot === "erlang").length;

  const erlandState = !s ? "waiting" : (s.sweep ? (s.sweep.fail ? "blocked" : "healthy") : "waiting");
  const sweepLine = s && s.sweep
    ? s.sweep.pass + "/" + (s.sweep.pass + s.sweep.fail) + " checks green"
    : "no sweep yet";

  const arthurState = !s ? "waiting" : (!s.enabled ? "off" : (s.batch ? "working" : "healthy"));
  const arthurLine = !s ? "state not loaded"
    : s.batch ? "building " + (s.batch.mission || "a fix") + " · cycle " + (s.batch.cycles || 0)
    : (s.progress ? s.progress.done + "/" + s.progress.total + " missions shipped" : "no missions yet");

  const phoenixState = !s ? "waiting" : (s.world ? "healthy" : "waiting");
  const phoenixLine = s && s.world ? ("world stamped " + (s.world.stamp || "recently")) : "no world stamp yet";

  const reports = (s && s.reports) || [];
  const lastReport = reports.length ? reports[reports.length - 1] : null;
  const kratosState = !s ? "waiting" : (s.enabled ? "healthy" : "off");
  const kratosLine = lastReport && lastReport.at && now - lastReport.at < 24 * 3600 * 1000
    ? "report signed " + new Date(lastReport.at).toISOString().slice(11, 16) + " UTC"
    : (s ? "no report today" : "state not loaded");

  return BOTS.map(b => {
    if (b.id === "erlang") return Object.assign({}, b, { state: erlandState, line: sweepLine, open: ids });
    if (b.id === "arthur") return Object.assign({}, b, { state: arthurState, line: arthurLine, open: findings.filter(f => f.bot === "arthur").length });
    if (b.id === "phoenix") return Object.assign({}, b, { state: phoenixState, line: phoenixLine, open: 0 });
    return Object.assign({}, b, { state: kratosState, line: kratosLine, open: findings.filter(f => f.bot === "kratos").length });
  });
}

/* last seven days of publishes, oldest first, with a real count per day */
function barsOf(squad, now) {
  const ships = (squad && squad.ships) || [];
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const t = now - i * 86400000;
    const day = dayOf(t);
    const count = ships.filter(sp => sp && sameDay(sp.when || sp.at, t)).length;
    out.push({ day: day, label: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(t).getUTCDay()], count: count });
  }
  return out;
}

function board(input) {
  const x = input || {};
  const now = x.now || Date.now();
  const squad = x.squad || null;
  const findings = findingsOf({ health: x.health || {}, squad: squad, now: now });
  const bots = botRows({ health: x.health || {}, squad: squad, now: now }, findings);

  const shipsToday = ((squad && squad.ships) || []).filter(sp => sp && sameDay(sp.when || sp.at, now));
  const fixes = shipsToday.map(sp => ({
    at: Date.parse(sp.when) || sp.at || now,
    bot: "arthur",
    what: String(sp.mission || "feature") + (sp.title ? " — " + sp.title : ""),
    result: String(sp.sha || "") ? ("published " + sp.sha) : "published",
    source: "publish"
  }));
  journal(40).filter(e => sameDay(e.at, now)).forEach(e => {
    fixes.push({ at: e.at, bot: e.bot, what: e.what, result: e.result, source: "bot" });
  });
  fixes.sort((a, b) => (b.at || 0) - (a.at || 0));

  const high = findings.filter(f => f.sev === "high").length;
  const med = findings.filter(f => f.sev === "med").length;
  const recommended = findings.some(f => f.action === "publish") ? "publish"
    : (high ? (findings.find(f => f.sev === "high" && f.action) || {}).action || "fix"
      : (med ? "fix" : "scan"));

  return {
    at: now,
    day: (squad && squad.day) || dayOf(now),
    loaded: !!squad,
    enabled: !!(squad && squad.enabled),
    paused: (squad && squad.paused) || "",
    cyclesToday: (squad && squad.cyclesToday) || 0,
    budget: (squad && squad.maxCyclesPerDay) || 0,
    progress: (squad && squad.progress) || { done: 0, total: 0 },
    queue: ((squad && squad.queue) || []).length,
    batch: (squad && squad.batch) || null,
    bots: bots,
    findings: findings,
    counts: { open: findings.length, high: high, med: med, low: findings.length - high - med },
    fixes: fixes.slice(0, 24),
    bars: barsOf(squad, now),
    log: (squad && squad.log) || [],
    recommended: recommended
  };
}

module.exports = { board, findingsOf, botRows, barsOf, record, journal, resetJournal, BOTS, dayOf, sameDay };
