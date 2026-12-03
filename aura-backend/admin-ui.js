/* ================= AURA CONTROL ROOM — the page =====================
   Served by admin.js at /admin. One file, no external asset, no framework:
   every byte the browser runs comes from this server, under the CSP nonce
   admin.js generates per request. The page never holds a secret — the session
   lives in an HttpOnly cookie, and the CSRF token it does keep is only useful
   together with that cookie.
   ================================================================= */
"use strict";

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function page(opts) {
  const o = opts || {};
  const nonce = esc(o.nonce || "");
  const build = esc(o.build || "");
  /* token sign-in is offered when the service can verify the owner's AURA account */
  const tokenLogin = !!o.tokenLogin;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>AURA Control Room</title>
<style nonce="${nonce}">
  :root{
    --bg:#0b0f19; --panel:#121828; --panel2:#0e1422; --line:#1f2a41;
    --ink:#e8eefc; --muted:#8fa0bf; --accent:#7c9cff; --good:#3ddc97;
    --warn:#ffc857; --bad:#ff6b81; --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  }
  *{box-sizing:border-box}
  html,body{margin:0;height:100%}
  body{background:radial-gradient(1200px 600px at 15% -10%,#15203a 0%,var(--bg) 55%) no-repeat,var(--bg);
    color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  a{color:var(--accent)}
  .wrap{max-width:1120px;margin:0 auto;padding:22px 18px 60px}
  header.top{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 0 20px}
  .brand{display:flex;align-items:center;gap:10px;font-weight:650;letter-spacing:.2px}
  .dot{width:10px;height:10px;border-radius:50%;background:var(--good);box-shadow:0 0 14px var(--good)}
  .dot.bad{background:var(--bad);box-shadow:0 0 14px var(--bad)}
  .chip{font:12px/1 var(--mono);color:var(--muted);border:1px solid var(--line);
    background:var(--panel2);padding:6px 9px;border-radius:999px}
  .spacer{flex:1}
  button{font:inherit;color:var(--ink);background:var(--panel2);border:1px solid var(--line);
    border-radius:10px;padding:9px 14px;cursor:pointer}
  button:hover{border-color:#2c3b5c}
  button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  button.primary{background:linear-gradient(180deg,#4364d6,#3550b8);border-color:#4160cc;font-weight:600}
  button.ghost{background:transparent}
  button:disabled{opacity:.55;cursor:not-allowed}
  .card{background:linear-gradient(180deg,var(--panel),var(--panel2));border:1px solid var(--line);
    border-radius:16px;padding:18px}
  .grid{display:grid;gap:14px}
  .stats{grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
  .stat .k{color:var(--muted);font-size:12px;text-transform:uppercase;letter-spacing:.08em}
  .stat .v{font-size:24px;font-weight:650;margin-top:6px;font-variant-numeric:tabular-nums}
  .stat .n{color:var(--muted);font-size:12px;margin-top:4px}
  h2{font-size:15px;margin:0 0 12px;letter-spacing:.02em;color:var(--muted);text-transform:uppercase}
  nav.tabs{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 16px}
  nav.tabs button{border-radius:999px;padding:8px 14px;font-size:14px}
  nav.tabs button[aria-selected="true"]{background:#1b2640;border-color:#33507f;color:#fff}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
  th{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
  tr:last-child td{border-bottom:none}
  .mono{font-family:var(--mono);font-size:12.5px}
  .pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600;
    border:1px solid transparent;white-space:nowrap}
  .pill.ok{color:#0c2118;background:var(--good)}
  .pill.warn{color:#2a2005;background:var(--warn)}
  .pill.off{color:#2a1015;background:var(--bad)}
  .pill.info{color:#9fb4ff;background:#18233c;border-color:#2a3a60}
  .muted{color:var(--muted)}
  .list{display:flex;flex-direction:column;gap:8px}
  .row{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);
    border-radius:12px;background:var(--panel2)}
  .row .t{flex:1;min-width:0}
  .row strong{font-weight:600}
  label{display:block;font-size:13px;color:var(--muted);margin:0 0 6px}
  input{width:100%;font:inherit;color:var(--ink);background:#0b111d;border:1px solid var(--line);
    border-radius:10px;padding:11px 12px}
  input:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:#33507f}
  .field{margin-bottom:14px}
  .login{max-width:420px;margin:7vh auto 0}
  .steps{margin:12px 0 0;padding-left:20px;line-height:1.75}
  .steps li{margin:3px 0}
  #setupView .acts{margin:16px 0 0}
  a.primary{display:inline-block;padding:9px 18px;border-radius:9px;color:#fff;text-decoration:none;font-weight:600;
    background:linear-gradient(180deg,#4364d6,#3550b8);border:1px solid #4160cc}
  a.primary:hover{filter:brightness(1.07)}
  .banner{border-radius:12px;padding:12px 14px;margin:12px 0;font-size:14px;border:1px solid}
  .banner.bad{background:#2a1015;border-color:#5b2230;color:#ffd7dc}
  .banner.good{background:#0f231b;border-color:#1f5540;color:#c9ffe6}
  .banner.warn{background:#2a230f;border-color:#5f4a17;color:#ffe9b8}
  code{font-family:var(--mono);background:#0b111d;border:1px solid var(--line);
    padding:2px 6px;border-radius:6px;font-size:12.5px}
  pre{font-family:var(--mono);font-size:12.5px;background:#0b111d;border:1px solid var(--line);
    border-radius:10px;padding:12px;overflow:auto;margin:10px 0 0}
  .hidden{display:none!important}
  .foot{color:var(--muted);font-size:12px;margin-top:26px;display:flex;gap:10px;flex-wrap:wrap}
  .full{width:100%}
  .fine{font-size:12.5px;margin:12px 0 0}
  .mt14{margin-top:14px}
  .two{grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
  .pre{margin:6px 0 0}
  .top0{margin-top:0}
  @media (max-width:640px){
    .wrap{padding:16px 12px 48px}
    .stat .v{font-size:20px}
    th:nth-child(4),td:nth-child(4){display:none}
    header.top{gap:8px}
  }
</style>
</head>
<body>
<div class="wrap">

  <header class="top">
    <div class="brand"><span id="dot" class="dot"></span> AURA Control Room</div>
    <span class="chip" id="buildChip">build ${build || "—"}</span>
    <span class="chip" id="who"><span class="muted">signed out</span></span>
    <span class="spacer"></span>
    <button id="refreshBtn" class="ghost hidden">Refresh</button>
    <button id="outBtn" class="ghost hidden">Sign out</button>
  </header>

  <div id="banner" class="banner bad hidden" role="alert"></div>

  <!-- ---------- setup ---------- -->
  <section id="setupView" class="card hidden">
    <h2>Owner sign-in</h2>
    <div id="setupToken" class="${tokenLogin ? "" : "hidden"}">
      <p>This room opens with the AURA account that owns the app. No password to set, no environment variable to paste.</p>
      <ol class="steps">
        <li>Open AURA and sign in with the owner Google account.</li>
        <li>Go to <b>Settings &rarr; Admin</b> and press <b>Control room</b>.</li>
        <li>That button carries your session here, and this page signs itself in.</li>
      </ol>
      <p class="acts"><a class="primary" href="https://sourabh7300.github.io/aura/" target="_blank" rel="noopener">Open AURA</a></p>
      <p class="muted fine">The link looks like <code>/admin#t=&hellip;</code>. The token is verified on the server against Firebase and the owner list before any session cookie is set, and it is dropped from the address bar as soon as it is used.</p>
    </div>
    <div id="setupPassword" class="${tokenLogin ? "hidden" : ""}">
      <p>The control room has no password on this service yet, so it is closed on purpose &mdash; an admin page with a default password is a back door.</p>
      <p>Make a hash on your machine, then paste it into the service's environment variables and redeploy:</p>
      <pre>node aura-backend/admin-hash.js 'your-long-password'
# then set:  ADMIN_PASSWORD_HASH=&lt;the printed hash&gt;
# optional:  ADMIN_USER=owner</pre>
      <p class="muted">Prefer one variable? <code>ADMIN_PASSWORD</code> also works, but it must be 12+ characters; it is hashed in memory at boot and never written anywhere.</p>
    </div>
    <div id="setupWhy" class="muted"></div>
  </section>

  <!-- ---------- login ---------- -->
  <section id="loginView" class="login card hidden">
    <h2>Owner sign-in</h2>
    <form id="loginForm" autocomplete="on">
      <div class="field">
        <label for="user">Name</label>
        <input id="user" name="user" value="owner" autocomplete="username" spellcheck="false">
      </div>
      <div class="field">
        <label for="pass">Password</label>
        <input id="pass" name="password" type="password" autocomplete="current-password" required>
      </div>
      <button class="primary full" type="submit" id="loginBtn">Sign in</button>
      <p class="muted fine">
        Session stays in an HttpOnly cookie for ${8} hours, or 30 quiet minutes.
        Five wrong tries from one address lock it for a while.
      </p>
    </form>
  </section>

  <!-- ---------- console ---------- -->
  <section id="appView" class="hidden">
    <nav class="tabs" role="tablist" id="tabs">
      <button role="tab" data-tab="overview" aria-selected="true">Overview</button>
      <button role="tab" data-tab="people" aria-selected="false">People</button>
      <button role="tab" data-tab="integrations" aria-selected="false">Integrations</button>
      <button role="tab" data-tab="diag" aria-selected="false">Diagnostics</button>
      <button role="tab" data-tab="security" aria-selected="false">Security</button>
      <button role="tab" data-tab="logs" aria-selected="false">Logs</button>
    </nav>

    <div id="tab-overview">
      <div class="grid stats" id="statGrid"></div>
      <div class="card mt14">
        <h2>Needs attention</h2>
        <div id="attention" class="list"></div>
      </div>
    </div>

    <div id="tab-people" class="hidden">
      <div class="card">
        <h2>Who is using AURA</h2>
        <div id="peopleNote" class="muted fine">Loading the registry…</div>
        <table class="mt14"><thead><tr><th>Person</th><th>Role</th><th>Last seen</th><th>Answers</th></tr></thead>
        <tbody id="peopleBody"></tbody></table>
      </div>
    </div>

    <div id="tab-integrations" class="hidden">
      <div class="card">
        <h2>What this service is wired to</h2>
        <table><thead><tr><th>Integration</th><th>Status</th><th>Needs</th><th>Note</th></tr></thead>
        <tbody id="intBody"></tbody></table>
        <p class="muted fine">
          Values are never shown here — only whether an integration is present and answering.
        </p>
      </div>
    </div>

    <div id="tab-diag" class="hidden">
      <div class="card">
        <h2>Prove it before a user finds out</h2>
        <p class="muted top0">Runs the real lanes on this server: health, the quantum engine and its drift guard, the key bank, accounts, search, push and the GitHub lane.</p>
        <button class="primary" id="checkBtn">Run self check</button>
        <div id="checkOut" class="list mt14"></div>
      </div>
    </div>

    <div id="tab-security" class="hidden">
      <div class="grid two">
        <div class="card">
          <h2>This session</h2>
          <div class="list" id="secOut"></div>
        </div>
        <div class="card">
          <h2>How it is guarded</h2>
          <div class="list">
            <div class="row"><div class="t"><strong>Password</strong><div class="muted">scrypt hash with a per-password salt, compared in constant time. Never in the repo, never in a response.</div></div></div>
            <div class="row"><div class="t"><strong>Session</strong><div class="muted">32 random bytes kept server-side, sent as <code>HttpOnly; SameSite=Strict</code>, so page scripts cannot read it.</div></div></div>
            <div class="row"><div class="t"><strong>Writes</strong><div class="muted">Every action needs this session's CSRF header and a same-origin <code>Origin</code>; anything else is refused.</div></div></div>
            <div class="row"><div class="t"><strong>Brute force</strong><div class="muted">5 failures per address, then a doubling lockout up to an hour.</div></div></div>
            <div class="row"><div class="t"><strong>Rotate</strong><div class="muted">Change the env var, redeploy. Every existing session dies with the process.</div></div></div>
          </div>
        </div>
      </div>
      <div class="card mt14">
        <h2>Sites calling this backend</h2>
        <div class="list" id="siteOut"><div class="muted">Loading…</div></div>
      </div>
    </div>

    <div id="tab-logs" class="hidden">
      <div class="card">
        <h2>Control-room audit</h2>
        <table><thead><tr><th>When</th><th>Action</th><th>Outcome</th><th>Note</th></tr></thead>
        <tbody id="auditBody"></tbody></table>
      </div>
      <div class="card mt14">
        <h2>Server crashes</h2>
        <div id="crashOut" class="list"></div>
      </div>
    </div>

    <div class="foot">
      <span>Control room · no secrets on this page</span>
      <span>·</span>
      <a href="/health" target="_blank" rel="noreferrer noopener">public /health</a>
      <span>·</span>
      <span id="lastRefresh" class="muted"></span>
    </div>
  </section>
</div>

<script nonce="${nonce}">
(function(){
  "use strict";
  var S = { csrf: "", user: "", configured: false, tab: "overview" };
  var $ = function(id){ return document.getElementById(id); };

  function show(el, on){ if(el) el.classList[on ? "remove" : "add"]("hidden"); }
  function banner(text, kind){
    var b = $("banner");
    if(!text){ show(b, false); return; }
    b.className = "banner " + (kind || "bad");
    b.textContent = text;
    show(b, true);
  }

  function api(path, opts){
    var o = opts || {};
    var headers = { "Accept": "application/json" };
    if(o.body) headers["Content-Type"] = "application/json";
    if(o.csrf) headers["X-Aura-CSRF"] = S.csrf;
    return fetch(path, {
      method: o.method || "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: headers,
      body: o.body ? JSON.stringify(o.body) : undefined
    }).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(j){
        if(!r.ok){
          var e = new Error((j && (j.error || j.detail)) || ("HTTP " + r.status));
          e.status = r.status; e.data = j; throw e;
        }
        return j;
      });
    });
  }

  function esc(s){
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;")
      .replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }
  function num(v){ return (v === null || v === undefined || v === "") ? "—" : String(v); }
  function uptime(sec){
    sec = Number(sec) || 0;
    var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if(d) return d + "d " + h + "h";
    if(h) return h + "h " + m + "m";
    return m + "m";
  }
  function ago(iso){
    var t = Date.parse(iso);
    if(!t) return "—";
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if(s < 60) return s + "s ago";
    if(s < 3600) return Math.round(s / 60) + "m ago";
    if(s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  }
  function pill(kind, text){
    return '<span class="pill ' + kind + '">' + esc(text) + '</span>';
  }

  /* ---------- views ---------- */
  /* the owner link from AURA carries #t=<id token> */
  function tokenFromHash(){
    var m = String(location.hash || "").match(/(?:^#|&)t=([^&#?]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function renderBoot(cfg){
    S.configured = !!(cfg && cfg.configured);
    S.token = !!(cfg && cfg.token);
    $("dot").className = "dot bad";
    show($("appView"), false);
    show($("refreshBtn"), false);
    show($("outBtn"), false);
    if(!S.configured && !S.token){
      show($("setupView"), true);
      show($("setupToken"), false);
      show($("setupPassword"), true);
      show($("loginView"), false);
      $("setupWhy").textContent = (cfg && cfg.problem) || "";
      return;
    }
    show($("setupView"), !S.configured);
    show($("setupToken"), !S.configured);
    show($("setupPassword"), false);
    /* in account mode the password advice is noise: the room is meant to open this way */
    $("setupWhy").textContent = (S.configured || S.token) ? "" : ((cfg && cfg.problem) || "");
    show($("loginView"), S.configured);
    if(S.configured){
      var u = $("user");
      if(u && cfg.user) u.value = cfg.user;
    }
  }

  function signedIn(on, who){
    if(on) show($("setupView"), false);
    show($("appView"), on);
    show($("loginView"), !on && S.configured);
    show($("refreshBtn"), on);
    show($("outBtn"), on);
    if(on){
      $("dot").className = "dot";
      $("who").textContent = who || "";
    }
  }

  function stat(label, value, note){
    return '<div class="card stat"><div class="k">' + esc(label) + '</div>' +
      '<div class="v">' + esc(value) + '</div>' +
      (note ? '<div class="n">' + esc(note) + '</div>' : "") + '</div>';
  }

  function renderOverview(d){
    var ov = d.overview || {};
    var keys = ov.keys || {}, q = ov.quantum || {};
    $("statGrid").innerHTML = [
      stat("Uptime", uptime(ov.uptime), ov.started ? "since " + ago(ov.started).replace(" ago", "") : ""),
      stat("Build", num(ov.build || d.build), ov.srcBuild ? "source " + ov.srcBuild : ""),
      stat("AI key bank", (num(keys.live) || 0) + " / " + (num(keys.total) || 0), "live / total"),
      stat("Crashes", num(ov.crashes), ov.lastCrash ? "last " + ago(ov.lastCrash.at) : "none this boot"),
      stat("Memory", (ov.rssMB ? ov.rssMB + " MB" : "—"), ov.node || ""),
      stat("Sessions", num(d.sessions), "admin sessions in memory"),
      stat("Accounts", ov.accounts || "—", "Firebase admin SDK"),
      stat("Push", ov.push || "—", "VAPID keys"),
      stat("Boot", ov.bootStage || "—", ov.bootErr ? String(ov.bootErr).slice(0, 46) : "no boot error"),
      stat("Vision key", keys.vision ? "set" : "missing", "Gemini vision and speech"),
      peopleStat(peopleOf(d)),
      stat("Claude lane", claudeState(ov.claude), ov.claude ? ((ov.claude.model || "") + (ov.claude.workspace ? " · workspace set" : " · no workspace")) : "ANTHROPIC_API_KEY")
    ].join("");
    $("who").textContent = S.user ? "signed in as " + S.user : "";
    var list = d.attention || [];
    $("attention").innerHTML = list.length
      ? list.map(function(a){
          return '<div class="row"><span class="pill ' + (a.level === "warn" ? "warn" : "off") + '">' +
            esc(a.level || "check") + '</span><div class="t"><strong>' + esc(a.title || a.id) + '</strong>' +
            (a.detail ? '<div class="muted">' + esc(a.detail) + '</div>' : "") + '</div></div>';
        }).join("")
      : '<div class="row"><span class="pill ok">clear</span><div class="t"><strong>Nothing is failing right now.</strong>' +
        '<div class="muted">Every configured lane reported a healthy state on the last refresh.</div></div></div>';
    var qnote = "";
    if(q && q.maxQubits) qnote = "quantum engine: " + q.maxQubits + " qubits · " + q.maxShots + " shots max";
    $("lastRefresh").textContent = "refreshed " + new Date().toLocaleTimeString() + (qnote ? " · " + qnote : "");
  }

  function peopleOf(d){
    var p = (d && d.people) || {};
    var users = p.users || [];
    var now = Date.now(), live = 0, day = 0, answers = 0;
    users.forEach(function(u){
      if (u.updated && now - u.updated < 15 * 60000) live++;
      if (u.updated && now - u.updated < 24 * 3600_000) day++;
      answers += Number(u.msgs || 0) || 0;
    });
    return { available: !!p.available, users: users, live: live, day: day, answers: answers, note: p.note || "" };
  }
  function peopleStat(p){
    if (!p.available) return stat("People", "—", p.note || "registry unavailable");
    return stat("People", String(p.users.length), p.live + " active in 15 min · " + p.day + " in 24h");
  }
  function claudeState(c){
    if (!c || !c.available) return "off";
    if (c.ok) return "live";
    if (c.fail) return "failing";
    return "configured";
  }
  function renderPeople(d){
    var p = peopleOf(d || {});
    var note = $("peopleNote");
    if (note){
      note.textContent = p.available
        ? p.users.length + " account(s) · " + p.live + " active in the last 15 minutes · " + p.answers + " answers recorded"
        : (p.note || "The account registry is not available on this service.");
    }
    var body = $("peopleBody");
    if (!body) return;
    var rows = p.users.slice().sort(function(a, b){ return (b.updated || 0) - (a.updated || 0); });
    body.innerHTML = rows.length ? rows.map(function(u){
      var stale = u.updated && Date.now() - u.updated < 15 * 60000;
      return "<tr><td><strong>" + esc(u.name || u.email || String(u.uid || "").slice(0, 8)) + "</strong>" +
        (u.email ? '<div class="mono muted">' + esc(u.email) + "</div>" : "") + "</td>" +
        "<td>" + pill(/^(maker|ceo|admin)$/i.test(u.role) ? "warn" : "off", u.role || "user") + "</td>" +
        '<td class="muted">' + (u.updated ? esc(ago(u.updated)) : "never") + (stale ? " · online" : "") + "</td>" +
        '<td class="mono">' + esc(String(u.msgs || 0)) + "</td></tr>";
    }).join("") : '<tr><td colspan="4" class="muted">No accounts yet.</td></tr>';
  }

  function renderIntegrations(rows){
    $("intBody").innerHTML = (rows || []).map(function(r){
      var kind = r.status === "ok" ? "ok" : (r.status === "warn" ? "warn" : "off");
      var text = r.status === "ok" ? "working" : (r.status === "warn" ? "degraded" : "off");
      return "<tr><td><strong>" + esc(r.name) + "</strong>" +
        (r.id ? '<div class="mono muted">' + esc(r.id) + "</div>" : "") + "</td>" +
        "<td>" + pill(kind, text) + "</td>" +
        '<td class="mono">' + esc(r.needs || "—") + "</td>" +
        '<td class="muted">' + esc(r.note || "") + "</td></tr>";
    }).join("") || '<tr><td colspan="4" class="muted">No integrations reported.</td></tr>';
  }

  function renderCheck(d){
    var rows = d.results || [];
    $("checkOut").innerHTML = rows.map(function(r){
      return '<div class="row">' + pill(r.ok ? "ok" : "off", r.ok ? "pass" : "fail") +
        '<div class="t"><strong>' + esc(r.name) + '</strong><div class="muted">' + esc(r.detail || "") +
        (r.ms !== undefined ? " · " + r.ms + "ms" : "") + "</div></div></div>";
    }).join("") || '<div class="muted">No checks ran.</div>';
  }

  function renderSession(s){
    $("secOut").innerHTML =
      '<div class="row"><div class="t"><strong>' + esc(s.user || S.user || "owner") + '</strong>' +
      '<div class="muted">' + (s.signedIn ? "signed in" : "signed out") + '</div></div></div>' +
      '<div class="row"><div class="t"><strong>Idle timeout</strong><div class="muted">' +
      esc(s.idleMinutes || 30) + ' minutes without a call ends the session.</div></div></div>' +
      '<div class="row"><div class="t"><strong>Absolute limit</strong><div class="muted">8 hours, then sign in again.</div></div></div>';
  }

  /* who is calling: our sites, Anna, sandboxed frames, and anything else that found the
     backend. A copied page is inert, but it still shows up here by hostname. */
  function renderSites(d){
    var host = $("siteOut");
    if(!host) return;
    var rows = d.sites || [], k = d.siteKinds || {};
    var head = '<div class="row"><div class="t"><strong>' + esc(String(k.total || 0)) + ' host' + ((k.total === 1) ? '' : 's') + '</strong>' +
      '<div class="muted">' + esc(String(k.own || 0)) + ' own · ' + esc(String(k.anna || 0)) + ' Anna · ' +
      esc(String(k["null"] || 0)) + ' sandboxed · ' + esc(String(k.foreign || 0)) + ' foreign</div></div></div>';
    if(!rows.length){
      host.innerHTML = head + '<div class="row"><div class="t muted">No calls recorded since this process started.</div></div>';
      return;
    }
    host.innerHTML = head + rows.map(function(r){
      var kind = r.kind === "foreign" ? "warn" : ((r.kind === "own" || r.kind === "anna") ? "ok" : "info");
      return '<div class="row"><span class="pill ' + kind + '">' + esc(r.kind || "?") + '</span><div class="t">' +
        '<strong class="mono">' + esc(r.host || "?") + '</strong>' +
        '<div class="muted">' + esc(String(r.count || 0)) + ' request' + ((r.count === 1) ? '' : 's') +
        ' · last ' + esc(ago(r.last)) + '</div></div></div>';
    }).join("");
  }

  function renderLogs(d){
    $("auditBody").innerHTML = (d.audit || []).map(function(a){
      return "<tr><td>" + esc(ago(a.at)) + "</td><td>" + esc(a.action) + "</td><td>" +
        pill(a.outcome === "ok" ? "ok" : (a.outcome === "failed" ? "warn" : "info"), a.outcome) +
        '</td><td class="muted">' + esc(a.note || "") + "</td></tr>";
    }).join("") || '<tr><td colspan="4" class="muted">Nothing yet.</td></tr>';
    var crashes = d.crashes || [];
    $("crashOut").innerHTML = crashes.length
      ? crashes.map(function(c){
          return '<div class="row"><span class="pill off">' + esc(c.kind || "crash") + '</span><div class="t">' +
            '<div class="mono">' + esc(ago(c.at)) + "</div>" +
            '<pre class="pre">' + esc(String(c.msg || "").slice(0, 400)) + "</pre></div></div>";
        }).join("")
      : '<div class="row"><span class="pill ok">clean</span><div class="t"><strong>No crashes this boot.</strong></div></div>';
    if(d.throttle && d.throttle.fails){
      $("crashOut").innerHTML += '<div class="row"><span class="pill warn">login</span><div class="t">' +
        esc(d.throttle.fails) + " failed attempt(s) from this address" +
        (d.throttle.blockedFor ? ", locked for " + d.throttle.blockedFor + "s" : "") + "</div></div>";
    }
  }

  /* ---------- data ---------- */
  function loadOverview(){
    return api("/api/admin/overview").then(function(d){ renderOverview(d); return d; });
  }

  function refresh(){
    banner("");
    return loadOverview().then(function(d){
      renderPeople(d);
      renderSites(d);
      if(S.tab === "integrations") return api("/api/admin/integrations").then(function(d){ renderIntegrations(d.rows); });
      if(S.tab === "logs") return api("/api/admin/logs").then(renderLogs);
      if(S.tab === "security") return api("/api/admin/session").then(renderSession);
      return null;
    }).catch(function(e){ banner(e.message || "Could not refresh.", e.status === 401 ? "warn" : "bad"); });
  }

  function setTab(name){
    S.tab = name;
    ["overview","people","integrations","diag","security","logs"].forEach(function(t){
      show($("tab-" + t), t === name);
      var b = document.querySelector('[data-tab="' + t + '"]');
      if(b) b.setAttribute("aria-selected", t === name ? "true" : "false");
    });
    refresh();
  }

  document.getElementById("tabs").addEventListener("click", function(e){
    var b = e.target.closest("button[data-tab]");
    if(b) setTab(b.getAttribute("data-tab"));
  });

  $("loginForm").addEventListener("submit", function(e){
    e.preventDefault();
    var btn = $("loginBtn");
    btn.disabled = true;
    api("/api/admin/login", { method: "POST", body: { user: $("user").value.trim(), password: $("pass").value } })
      .then(function(d){
        S.csrf = d.csrf || ""; S.user = d.user || "";
        $("pass").value = "";
        signedIn(true, "signed in as " + S.user);
        banner("");
        setTab("overview");
      })
      .catch(function(err){
        banner(err.message || "Sign-in failed.");
        $("pass").value = "";
      })
      .then(function(){ btn.disabled = false; });
  });

  $("outBtn").addEventListener("click", function(){
    api("/api/admin/logout", { method: "POST", csrf: true })
      .catch(function(){})
      .then(function(){
        S.csrf = ""; S.user = "";
        signedIn(false);
        banner("Signed out.", "good");
      });
  });

  $("refreshBtn").addEventListener("click", refresh);

  $("checkBtn").addEventListener("click", function(){
    var btn = $("checkBtn");
    btn.disabled = true;
    $("checkOut").innerHTML = '<div class="muted">Running…</div>';
    api("/api/admin/selfcheck", { method: "POST", csrf: true })
      .then(function(d){ renderCheck(d); })
      .catch(function(e){ $("checkOut").innerHTML = '<div class="banner bad">' + esc(e.message) + "</div>"; })
      .then(function(){ btn.disabled = false; });
  });

  function enter(d){
    S.csrf = (d && d.csrf) || "";
    S.user = (d && d.user) || "";
    signedIn(true, "signed in as " + S.user);
    banner("");
    setTab("overview");
  }

  /* boot: the hash token first (AURA's Control room button), then an existing session */
  var hashToken = tokenFromHash();
  if(hashToken) history.replaceState(null, "", location.pathname + location.search);

  api("/api/admin/config-status").then(function(cfg){
    renderBoot(cfg);
    if(hashToken){
      return api("/api/admin/login-token", { method: "POST", body: { idToken: hashToken } })
        .then(enter)
        .catch(function(e){
          banner((e && e.message) || "That sign-in was not accepted — open the Control room from AURA again.");
          show($("setupView"), !S.configured);
        });
    }
    if(!S.configured && !S.token) return;
    return api("/api/admin/session").then(function(s){
      if(s.signedIn) enter(s);
      else if(S.configured) signedIn(false);
    });
  }).catch(function(e){
    banner(e.message || "This server did not answer.");
  });

  setInterval(function(){
    if(S.csrf && document.visibilityState === "visible" && S.tab === "overview") refresh();
  }, 15000);
})();
</script>
</body>
</html>`;
}

module.exports = { page, esc };
