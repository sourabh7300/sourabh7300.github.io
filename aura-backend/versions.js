/* ============================================================
   VERSION FRESHNESS — "latest Python is 3.14.3" was a confident wrong answer while the
   live page already listed 3.15.2. A year-old figure is not two years old, so the old
   year-based check never fired. This compares the version numbers themselves.

   Pure functions, so the rule is testable without a model or a network call.
   ============================================================ */
const ASK_NEWEST = /\b(newest|latest|current|most recent|naya|nayi|naya version|abhi ka|aaj ka)\b/i;

/* every MAJOR.MINOR[.PATCH] in a text, highest first */
function versions(text) {
  const out = [];
  const re = /\b(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?\b/g;
  let m;
  const s = String(text || "");
  while ((m = re.exec(s))) {
    const maj = Number(m[1]), min = Number(m[2]), pat = m[3] === undefined ? -1 : Number(m[3]);
    /* 12.34.56 style IPs and times are not releases; a version above 99 in any part is not
       something we can compare safely */
    if (maj > 99 || min > 99) continue;
    out.push({ maj, min, pat, raw: m[0] });
  }
  out.sort((a, b) => (b.maj - a.maj) || (b.min - a.min) || ((b.pat) - (a.pat)));
  return out;
}

function highest(text) {
  const v = versions(text);
  return v.length ? v[0] : null;
}

/* true when the question asks for the newest thing, both texts name a version of the
   SAME major line, and the answer is behind the evidence */
function behind(question, answer, evidence) {
  if (!ASK_NEWEST.test(String(question || ""))) return false;
  const a = highest(answer);
  const e = highest(evidence);
  if (!a || !e) return false;
  if (a.maj !== e.maj) return false; /* different product lines: not comparable */
  if (e.min > a.min) return true;
  if (e.min < a.min) return false;
  if (e.pat >= 0 && a.pat >= 0) return e.pat > a.pat;
  return false; /* "3.15" in the answer is not behind "3.15.2" in the evidence */
}

module.exports = { versions, highest, behind, ASK_NEWEST };
