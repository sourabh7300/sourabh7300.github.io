/* ============ USAGE COUNTERS — counts, not profiles ============

   Four daily totals: unique browsers (daily users), answers delivered, Workbench opens
   and voice sessions. Day boundary is UTC, same as the daily caps in server.js.

   Nothing personal is stored here: no IP, user agent, account id, prompt text, answer
   text or voice audio. A browser sends one random 16-character id per UTC day; this
   module salts and hashes it with SHA-256 before writing anything, and the raw id never
   reaches the store. The salt comes from METRICS_SALT; when that variable is missing the
   server derives a stable salt from an existing server secret so production still counts
   users. Only when no secret exists at all is no hash stored and users stays null.

   Store: Firestore `aura_metrics/{YYYY-MM-DD}` with integer fields; daily unique
   browsers live in `aura_metrics/{day}/daily/{hash}`. Every write is FieldValue.increment
   so two app instances cannot lose a count. If Firestore is missing or fails, counts
   stay in memory for this boot and `snapshot()` reports source "memory" with `since`.

   No dependencies beyond Node's crypto, so memory mode is unit-testable offline.
   ============================================================================ */
"use strict";

const crypto = require("crypto");

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = { open: true, workbench: true, voice: true };
const FIELD = { answer: "answers", workbench: "workbenchOpens", voice: "voiceSessions" };
const RATE_LIMIT = 120; /* events per day id per UTC day */
const RETENTION_DAYS = 90;

function iso(ms) { return new Date(ms).toISOString(); }
function dayKey(ms) { return new Date(ms).toISOString().slice(0, 10); }

const state = {
  salt: String(process.env.METRICS_SALT || ""),
  now: () => Date.now(),
  getDb: () => null,
  getFieldValue: () => null,
  bootAt: Date.now(),
  retentionDays: RETENTION_DAYS,
  dbFailed: false,
  mem: { days: new Map(), seen: new Map() },
  rate: new Map()
};

function configure(opts) {
  const o = opts || {};
  if ("salt" in o) state.salt = String(o.salt || "");
  if (typeof o.now === "function") state.now = o.now;
  if ("getDb" in o) state.getDb = o.getDb;
  if ("getFieldValue" in o) state.getFieldValue = o.getFieldValue;
  if (o.retentionDays) state.retentionDays = Math.max(1, parseInt(o.retentionDays, 10) || RETENTION_DAYS);
  if (o.resetDbState) state.dbFailed = false;
  return api;
}

function resetForTests(opts) {
  const o = opts || {};
  state.salt = "salt" in o ? String(o.salt || "") : "";
  state.now = typeof o.now === "function" ? o.now : () => Date.now();
  state.getDb = o.getDb || (() => null);
  state.getFieldValue = o.getFieldValue || (() => null);
  state.bootAt = state.now();
  state.retentionDays = o.retentionDays || RETENTION_DAYS;
  state.dbFailed = false;
  state.mem = { days: new Map(), seen: new Map() };
  state.rate = new Map();
  return api;
}

function validDayId(dayId) {
  return typeof dayId === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(dayId);
}

function hashDayId(dayId) {
  if (!state.salt) return "";
  return crypto.createHash("sha256").update(state.salt + "|" + String(dayId)).digest("hex");
}

/* Stable fallback salt for deployments without a separate METRICS_SALT env var.
   The input is an existing server secret; only its SHA-256 digest is used. */
function deriveSalt(secret) {
  const base = String(secret || "").trim();
  if (!base) return "";
  return crypto.createHash("sha256").update("aura-metrics-salt-v1|" + base).digest("hex");
}

function memDay(day) {
  let d = state.mem.days.get(day);
  if (!d) {
    d = { day: day, users: 0, opens: 0, answers: 0, workbenchOpens: 0, voiceSessions: 0, updatedAt: iso(state.now()) };
    state.mem.days.set(day, d);
  }
  return d;
}

function rawDb() {
  try {
    const d = typeof state.getDb === "function" ? state.getDb() : state.getDb;
    return d && typeof d.collection === "function" ? d : null;
  } catch (e) { return null; }
}

function usableDb() {
  if (state.dbFailed) return null;
  const d = rawDb();
  if (!d) return null;
  try {
    const fv = typeof state.getFieldValue === "function" ? state.getFieldValue() : null;
    if (!fv || typeof fv.increment !== "function") return null;
  } catch (e) { return null; }
  return d;
}

function fv() {
  try { return typeof state.getFieldValue === "function" ? state.getFieldValue() : null; } catch (e) { return null; }
}

function stamp() {
  const f = fv();
  if (f && typeof f.serverTimestamp === "function") { try { return f.serverTimestamp(); } catch (e) {} }
  return iso(state.now());
}

function alreadyExists(e) {
  const code = e && (e.code !== undefined ? e.code : "");
  return code === 6 || code === "6" || /already[- ]?exists/i.test(String((e && e.message) || e || ""));
}

async function writeDay(day, patch, newUserId) {
  const d = usableDb();
  if (!d) return;
  try {
    const F = fv();
    const today = d.collection("aura_metrics").doc(day);
    let addUser = !!newUserId;
    if (addUser && newUserId !== true) {
      try {
        await today.collection("daily").doc(newUserId).create({ at: stamp() });
      } catch (e) {
        if (alreadyExists(e)) addUser = false;
        else throw e;
      }
    }
    const fields = Object.assign({ day: day, updatedAt: stamp() }, patch);
    if (addUser) fields.users = F.increment(1);
    await today.set(fields, { merge: true });
  } catch (e) {
    state.dbFailed = true; /* memory stays honest for this boot */
  }
}

async function recordOpen(dayId) {
  const now = state.now();
  const day = dayKey(now);
  const m = memDay(day);
  m.opens++;
  m.updatedAt = iso(now);
  let hash = "";
  let freshUser = false;
  if (state.salt && validDayId(dayId)) {
    hash = hashDayId(dayId);
    let seen = state.mem.seen.get(day);
    if (!seen) { seen = new Set(); state.mem.seen.set(day, seen); }
    if (!seen.has(hash)) { seen.add(hash); freshUser = true; m.users++; }
  }
  if (usableDb()) await writeDay(day, { opens: fv().increment(1) }, freshUser ? hash : "");
  return { ok: true, user: freshUser ? 1 : 0, opens: 1 };
}

async function bump(kind) {
  const field = FIELD[kind];
  if (!field) return { ok: false, error: "unknown event" };
  const now = state.now();
  const day = dayKey(now);
  const m = memDay(day);
  m[field]++;
  m.updatedAt = iso(now);
  if (usableDb()) await writeDay(day, { [field]: fv().increment(1) }, "");
  return { ok: true };
}

function recordEvent(kind) { return bump(kind); }
function recordAnswer() { return bump("answer"); }

function checkRate(dayId) {
  const now = state.now();
  const day = dayKey(now);
  const idKey = dayId ? (state.salt ? hashDayId(dayId) : String(dayId)) : "no-id";
  const key = day + "|" + idKey;
  const rec = state.rate.get(key) || { day: day, n: 0 };
  if (rec.day !== day) { rec.day = day; rec.n = 0; }
  if (rec.n >= RATE_LIMIT) return false;
  rec.n++;
  state.rate.set(key, rec);
  if (state.rate.size > 5000) {
    for (const [k, v] of state.rate) if (v.day !== day) state.rate.delete(k);
  }
  return true;
}

async function acceptEvent(event, dayId) {
  const kind = String(event || "").trim().toLowerCase();
  if (!KINDS[kind]) return { ok: false, code: 400, error: "Unknown event. Allowed: open, workbench, voice." };
  const id = dayId == null ? "" : String(dayId);
  if (id && !validDayId(id)) return { ok: false, code: 400, error: "dayId must be 4 to 64 letters, digits, dash or underscore." };
  if (!checkRate(id)) return { ok: false, code: 429, error: "Too many metric events from this browser today." };
  if (kind === "open") await recordOpen(id);
  else await bump(kind);
  return { ok: true };
}

function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }

function rowFromDoc(day, data) {
  const d = data || {};
  return {
    day: day,
    users: num(d.users),
    opens: num(d.opens),
    answers: num(d.answers),
    workbenchOpens: num(d.workbenchOpens),
    voiceSessions: num(d.voiceSessions),
    updatedAt: toIso(d.updatedAt)
  };
}

function toIso(v) {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v.toDate === "function") { try { return v.toDate().toISOString(); } catch (e) {} }
  if (typeof v === "number") return iso(v);
  return "";
}

async function snapshot() {
  const now = state.now();
  const day = dayKey(now);
  const cutoff = dayKey(now - 29 * DAY_MS);
  let source = "memory";
  let since = iso(state.bootAt);
  let rows = [];

  const d = usableDb();
  if (d) {
    try {
      const q = d.collection("aura_metrics").where("day", ">=", cutoff);
      const snap = await q.get();
      rows = (snap && snap.docs ? snap.docs : []).map(function (doc) {
        const data = doc.data ? doc.data() : {};
        return rowFromDoc(data.day || doc.id, data);
      }).filter(function (r) { return r.day >= cutoff && r.day <= day; });
      rows.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
      rows = rows.slice(-30);
      source = "firestore";
      since = day + "T00:00:00.000Z";
    } catch (e) {
      state.dbFailed = true;
      source = "memory";
      since = iso(state.bootAt);
      rows = [];
    }
  }

  if (source === "memory") {
    rows = [];
    for (const r of state.mem.days.values()) {
      if (r.day >= cutoff && r.day <= day) rows.push(rowFromDoc(r.day, r));
    }
    rows.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
    rows = rows.slice(-30);
  }

  const hasSalt = !!state.salt;
  const shape = function (r) {
    return {
      day: r.day,
      users: hasSalt ? r.users : null,
      opens: r.opens,
      answers: r.answers,
      workbenchOpens: r.workbenchOpens,
      voiceSessions: r.voiceSessions
    };
  };
  const last30 = rows.map(shape);
  let todayRow = last30.find(function (r) { return r.day === day; });
  if (!todayRow) todayRow = { day: day, users: hasSalt ? 0 : null, opens: 0, answers: 0, workbenchOpens: 0, voiceSessions: 0 };
  const totals = { opens: 0, answers: 0, workbenchOpens: 0, voiceSessions: 0 };
  for (const r of last30) {
    totals.opens += r.opens;
    totals.answers += r.answers;
    totals.workbenchOpens += r.workbenchOpens;
    totals.voiceSessions += r.voiceSessions;
  }
  const updatedAt = rows.length ? (rows[rows.length - 1].updatedAt || iso(now)) : iso(now);
  const out = {
    ok: true,
    day: day,
    today: todayRow,
    last30: last30,
    totals: totals,
    source: source,
    since: since,
    updatedAt: updatedAt
  };
  if (!hasSalt) out.note = "METRICS_SALT is not set — unique daily users are not counted.";
  return out;
}

function pruneMem() {
  const cutoff = dayKey(state.now() - state.retentionDays * DAY_MS);
  for (const k of Array.from(state.mem.days.keys())) if (k < cutoff) state.mem.days.delete(k);
  for (const k of Array.from(state.mem.seen.keys())) if (k < cutoff) state.mem.seen.delete(k);
}

/* Keep 90 days. Old day documents and their hash-only subcollection are removed in
   small batches; a failure never crashes the boot. */
async function cleanup() {
  pruneMem();
  const d = usableDb();
  if (!d) return { ok: true, source: "memory", removed: 0 };
  const cutoff = dayKey(state.now() - state.retentionDays * DAY_MS);
  let removed = 0;
  try {
    const snap = await d.collection("aura_metrics").where("day", "<", cutoff).limit(50).get();
    for (const doc of (snap.docs || [])) {
      try {
        const sub = await doc.ref.collection("daily").limit(100).get();
        for (const s of (sub.docs || [])) { try { await s.ref.delete(); } catch (e) {} }
      } catch (e) {}
      try { await doc.ref.delete(); removed++; } catch (e) {}
    }
  } catch (e) {
    state.dbFailed = true;
    return { ok: false, source: "memory", removed: removed };
  }
  return { ok: true, source: "firestore", removed: removed };
}

async function persist() {
  const c = await cleanup();
  return { ok: c.ok, source: c.source, removed: c.removed };
}

const api = {
  configure, recordOpen, recordEvent, recordAnswer, acceptEvent, snapshot, persist, cleanup,
  _reset: resetForTests, hashDayId, deriveSalt, validDayId, dayKey,
  KINDS, RATE_LIMIT, RETENTION_DAYS
};
module.exports = api;
