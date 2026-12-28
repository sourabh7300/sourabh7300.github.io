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
    --bg:#070b14; --panel:#101728; --panel2:#0c1220; --line:#1e2a44;
    --ink:#e9effc; --muted:#8b9cbd; --accent:#7c9cff; --accent2:#5eead4;
    --good:#3ddc97; --warn:#ffc857; --bad:#ff6b81;
    --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  }
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%}
  body{background:
      radial-gradient(900px 520px at 8% -12%,#172444 0%,transparent 62%),
      radial-gradient(760px 420px at 96% -6%,#0f3040 0%,transparent 58%),
      var(--bg);
    color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
    -webkit-font-smoothing:antialiased}
  a{color:var(--accent)}
  .wrap{max-width:1160px;margin:0 auto;padding:24px 20px 64px}
  header.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:6px 0 22px}
  .brand{display:flex;align-items:center;gap:11px;font-weight:650;letter-spacing:.2px}
  .mark{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;font-weight:700;font-size:14px;
    color:#08111f;background:linear-gradient(145deg,var(--accent2),var(--accent));box-shadow:0 6px 18px rgba(124,156,255,.28)}
  .brand small{display:block;font-weight:500;font-size:11.5px;color:var(--muted);letter-spacing:.06em;text-transform:uppercase}
  .dot{width:9px;height:9px;border-radius:50%;background:var(--good);box-shadow:0 0 0 4px rgba(61,220,151,.14)}
  .dot.bad{background:var(--bad);box-shadow:0 0 0 4px rgba(255,107,129,.14)}
  .chip{font:12px/1 var(--mono);color:var(--muted);border:1px solid var(--line);
    background:rgba(12,18,32,.7);padding:7px 10px;border-radius:999px}
  .spacer{flex:1}
  button{font:inherit;color:var(--ink);background:rgba(15,22,38,.9);border:1px solid var(--line);
    border-radius:10px;padding:9px 14px;cursor:pointer;transition:border-color .15s,background .15s,transform .05s}
  button:hover{border-color:#33456b;background:#131c30}
  button:active{transform:translateY(1px)}
  button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  button.primary{background:linear-gradient(180deg,#4a6ae0,#3450b6);border-color:#4765cf;font-weight:600;
    box-shadow:0 6px 18px rgba(74,106,224,.24)}
  button.primary:hover{filter:brightness(1.06)}
  button.ghost{background:transparent}
  button.tiny{padding:6px 11px;font-size:13px;border-radius:8px}
  button:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
  .card{background:linear-gradient(180deg,rgba(18,26,44,.92),rgba(11,17,29,.94));
    border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:0 14px 34px rgba(3,7,16,.35)}
  .grid{display:grid;gap:14px}
  .stats{grid-template-columns:repeat(auto-fit,minmax(168px,1fr))}
  .stat{position:relative;overflow:hidden;padding-top:20px}
  .stat::before{content:"";position:absolute;top:0;left:0;right:0;height:2px;
    background:linear-gradient(90deg,var(--accent),var(--accent2));opacity:.55}
  .stat .k{color:var(--muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.09em}
  .stat .v{font-size:25px;font-weight:650;margin-top:7px;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
  .stat .n{color:var(--muted);font-size:12px;margin-top:5px;line-height:1.4}
  h2{font-size:12px;margin:0;letter-spacing:.1em;color:var(--muted);text-transform:uppercase;font-weight:650}
  .cardhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px}
  .cardhead .acts{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
  nav.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:20px 0 18px;padding:5px;
    border:1px solid var(--line);border-radius:14px;background:rgba(9,14,25,.6);width:fit-content;max-width:100%}
  nav.tabs button{border:0;background:transparent;border-radius:10px;padding:8px 14px;font-size:13.5px;color:var(--muted)}
  nav.tabs button:hover{color:var(--ink);background:rgba(124,156,255,.08)}
  nav.tabs button[aria-selected="true"]{background:linear-gradient(180deg,#1d2a4a,#17223c);color:#fff;
    box-shadow:inset 0 0 0 1px #2f4370}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th,td{text-align:left;padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:top}
  th{color:var(--muted);font-weight:600;font-size:11.5px;text-transform:uppercase;letter-spacing:.07em}
  tr:last-child td{border-bottom:none}
  .mono{font-family:var(--mono);font-size:12.5px}
  .pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:650;
    border:1px solid transparent;white-space:nowrap;letter-spacing:.02em}
  .pill.ok{color:#062a1c;background:var(--good)}
  .pill.warn{color:#2c2103;background:var(--warn)}
  .pill.off{color:#2c0a12;background:var(--bad)}
  .pill.info{color:#a6b8ff;background:#182341;border-color:#2b3b63}
  .muted{color:var(--muted)}
  .list{display:flex;flex-direction:column;gap:9px}
  .row{display:flex;gap:11px;align-items:flex-start;padding:12px 13px;border:1px solid var(--line);
    border-radius:12px;background:rgba(10,16,28,.72)}
  .row .t{flex:1;min-width:0}
  .row strong{font-weight:600}
  .row .muted{font-size:13px;line-height:1.5}
  label{display:block;font-size:13px;color:var(--muted);margin:0 0 6px}
  input{width:100%;font:inherit;color:var(--ink);background:#080e1a;border:1px solid var(--line);
    border-radius:10px;padding:11px 12px}
  input:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:#33507f}
  .field{margin-bottom:14px}
  .login{max-width:420px;margin:7vh auto 0}
  .steps{margin:12px 0 0;padding-left:20px;line-height:1.75}
  .steps li{margin:3px 0}
  #setupView .acts{margin:16px 0 0}
  a.primary{display:inline-block;padding:9px 18px;border-radius:9px;color:#fff;text-decoration:none;font-weight:600;
    background:linear-gradient(180deg,#4a6ae0,#3450b6);border:1px solid #4765cf}
  a.primary:hover{filter:brightness(1.07)}
  .banner{border-radius:12px;padding:12px 14px;margin:12px 0;font-size:14px;border:1px solid}
  .banner.bad{background:#2a1015;border-color:#5b2230;color:#ffd7dc}
  .banner.good{background:#0f231b;border-color:#1f5540;color:#c9ffe6}
  .banner.warn{background:#2a230f;border-color:#5f4a17;color:#ffe9b8}
  code{font-family:var(--mono);background:#080e1a;border:1px solid var(--line);
    padding:2px 6px;border-radius:6px;font-size:12.5px}
  pre{font-family:var(--mono);font-size:12.5px;background:#080e1a;border:1px solid var(--line);
    border-radius:10px;padding:12px;overflow:auto;margin:10px 0 0}
  .hidden{display:none}
  .foot{color:var(--muted);font-size:12px;margin-top:28px;display:flex;gap:10px;flex-wrap:wrap}
  .full{width:100%}
  .fine{font-size:12.5px;margin:12px 0 0;line-height:1.55}
  .mt14{margin-top:14px}
  .two{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
  .pre{margin:6px 0 0}
  .top0{margin-top:0}

  /* ---- bot desk ---- */
  .bot{display:flex;flex-direction:column;gap:10px}
  .bothead{display:flex;align-items:center;gap:10px}
  .avatar{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;font-weight:700;font-size:14px;
    background:linear-gradient(145deg,#233258,#17213a);border:1px solid #2c3d63;color:#c4d3ff}
  .bothead strong{display:block;font-size:14px;letter-spacing:.04em}
  .bothead .muted{font-size:11.5px;text-transform:uppercase;letter-spacing:.07em}
  .botline{font-size:13.5px;color:#cfdbf5}
  .sev-high{border-color:#5a2634;background:linear-gradient(180deg,rgba(44,15,23,.55),rgba(10,16,28,.72))}
  .sev-med{border-color:#4d3d18}
  .fixline{display:flex;gap:7px;margin-top:7px;font-size:12.5px;color:#b9c8e6}
  .tag{font:10.5px/1.6 var(--mono);letter-spacing:.08em;color:var(--accent2);border:1px solid #244a48;
    background:#0d2222;border-radius:5px;padding:0 5px;align-self:flex-start}
  .timeline{display:flex;flex-direction:column;gap:0;padding-left:4px}
  .tl{display:flex;gap:12px;padding:9px 0;border-bottom:1px solid rgba(30,42,68,.6)}
  .tl:last-child{border-bottom:0}
  .tl .bullet{width:8px;height:8px;border-radius:50%;margin-top:7px;flex:none;
    background:var(--good);box-shadow:0 0 0 3px rgba(61,220,151,.14)}
  .tl .bullet.bot{background:var(--accent);box-shadow:0 0 0 3px rgba(124,156,255,.14)}
  .bars{display:flex;gap:10px;align-items:flex-end;height:118px;margin-top:4px}
  .barcol{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:7px;height:100%}
  .bar{width:100%;border-radius:7px;background:linear-gradient(180deg,var(--accent),#3a53ad);min-height:4px}
  .bar[data-level="0"]{height:4px;opacity:.3}
  .bar[data-level="1"]{height:22px}
  .bar[data-level="2"]{height:40px}
  .bar[data-level="3"]{height:58px}
  .bar[data-level="4"]{height:76px}
  .bar[data-level="5"]{height:96px}
  .barcol span{font-size:11px;color:var(--muted);letter-spacing:.05em}
  .logline{display:flex;gap:10px;align-items:baseline;font-size:13px;padding:6px 0;border-bottom:1px solid rgba(30,42,68,.5)}
  .logline:last-child{border-bottom:0}
  .logline .who{font:11px/1.6 var(--mono);text-transform:uppercase;letter-spacing:.08em;color:var(--accent);
    min-width:58px}
  .logline .when{font-size:11.5px;color:var(--muted);min-width:62px;text-align:right}
  .empty{padding:14px;border:1px dashed var(--line);border-radius:12px;color:var(--muted);font-size:13.5px}
  @media (max-width:640px){
    .wrap{padding:16px 12px 48px}
    .stat .v{font-size:21px}
    th:nth-child(4),td:nth-child(4){display:none}
    header.top{gap:8px}
    nav.tabs{width:100%}
    nav.tabs button{flex:1;padding:8px 6px;font-size:12.5px}
  }
</style>
<style nonce="${nonce}">
  /* AURA brand redesign (28 Dec 2026): deep-space shell, cyan/violet accents, sidebar nav. */
  :root{
    --bg:#05060c; --bg2:#080b16; --panel:#0d1424; --panel2:#0a101d; --line:#1b2944;
    --ink:#eaf2ff; --muted:#8a9bbd; --accent:#3fd0ff; --accent2:#7b5cff;
    --good:#37d399; --warn:#ffc857; --bad:#ff6b81;
  }
  body{background:
      radial-gradient(900px 520px at -10% -10%,rgba(63,208,255,.16),transparent 60%),
      radial-gradient(760px 480px at 110% 0%,rgba(123,92,255,.16),transparent 60%),
      var(--bg)}
  a{color:var(--accent)}
  .shell{display:grid;grid-template-columns:236px minmax(0,1fr);min-height:100vh}
  .side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:14px;padding:22px 16px;
    border-right:1px solid var(--line);background:linear-gradient(180deg,rgba(10,16,30,.96),rgba(5,7,14,.98));
    backdrop-filter:blur(8px);overflow-y:auto}
  .mark{background:linear-gradient(145deg,#3fd0ff,#7b5cff);color:#04101f;box-shadow:0 6px 18px rgba(63,208,255,.3)}
  .side-status{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);
    padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:rgba(8,12,22,.7)}
  .main{min-width:0;padding:22px 28px 56px}
  header.top{position:sticky;top:0;z-index:6;display:flex;align-items:center;gap:10px;flex-wrap:wrap;
    padding:12px 0 16px;background:linear-gradient(180deg,rgba(5,6,12,.94),rgba(5,6,12,.55) 75%,transparent);
    backdrop-filter:blur(6px)}
  .page-title h1{margin:0;font-size:21px;letter-spacing:-.01em}
  .page-title p{margin:4px 0 0;color:var(--muted);font-size:13px}
  nav.tabs.sidenav{display:flex;flex-direction:column;gap:4px;width:auto;max-width:none;margin:0;padding:0;
    border:0;border-radius:0;background:transparent}
  nav.tabs.sidenav button{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:10px 12px;
    border-radius:10px;font-size:13.5px;position:relative;white-space:nowrap}
  nav.tabs.sidenav button::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.45;flex:none}
  nav.tabs.sidenav button:hover{background:rgba(63,208,255,.08);color:var(--ink)}
  nav.tabs.sidenav button[aria-selected="true"]{background:linear-gradient(90deg,rgba(63,208,255,.16),rgba(123,92,255,.12));
    color:#fff;box-shadow:inset 0 0 0 1px rgba(63,208,255,.35)}
  nav.tabs.sidenav button[aria-selected="true"]::before{background:var(--accent);opacity:1;box-shadow:0 0 0 3px rgba(63,208,255,.16)}
  .navbadge{margin-left:auto;font:11px/1.5 var(--mono);padding:1px 6px;border-radius:999px;
    background:rgba(255,107,129,.14);color:#ffb3bf;border:1px solid rgba(255,107,129,.35)}
  .navbadge.info{background:rgba(63,208,255,.14);color:#a9ebff;border-color:rgba(63,208,255,.3)}
  .side-foot{margin-top:auto;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--muted)}
  .side-foot a{color:var(--accent);text-decoration:none}
  .panel{animation:fade .18s ease}
  @keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
  button.primary{background:linear-gradient(180deg,#8b6dff,#5f42d6);border-color:#7b5cff;box-shadow:0 8px 22px rgba(123,92,255,.26)}
  .card{background:linear-gradient(180deg,rgba(16,24,42,.92),rgba(9,14,25,.96));border-color:var(--line);
    border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.35)}
  .stat .v{color:#fff}
  .stat .k{color:#93a6c9}
  .stat::before{background:linear-gradient(90deg,var(--accent),var(--accent2))}
  .row{background:rgba(8,13,24,.7)}
  .empty{background:rgba(8,13,24,.4)}
  .chip{border-color:var(--line);background:rgba(10,16,30,.82)}
  .pill.info{color:#a9ebff;background:rgba(63,208,255,.12);border-color:rgba(63,208,255,.3)}
  .tablewrap{overflow-x:auto;margin-top:14px;border:1px solid var(--line);border-radius:12px}
  .tablewrap table{margin:0}
  .tablewrap th,.tablewrap td{padding:11px 12px}
  .banner{position:sticky;top:62px;z-index:5}
  .login{max-width:430px;margin:8vh auto 0}
  #setupView{max-width:780px;margin:6vh auto 0}
  .bars .bar{background:linear-gradient(180deg,var(--accent),var(--accent2))}
  .avatar{background:linear-gradient(145deg,#1f3154,#141d34);border-color:#2c4674;color:#bfe9ff}
  .tag{color:#9fe9ff;border-color:#1f4c5e;background:#0a2028}
  .bar{background:linear-gradient(180deg,var(--accent),var(--accent2))}
  .tl .bullet.bot{background:var(--accent2);box-shadow:0 0 0 3px rgba(123,92,255,.16)}
  @media (max-width:900px){
    .shell{grid-template-columns:1fr}
    .side{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:14px 12px}
    nav.tabs.sidenav{flex-direction:row;overflow-x:auto;gap:6px;padding-bottom:2px}
    nav.tabs.sidenav button{width:auto;flex:0 0 auto;padding:8px 11px}
    .navbadge{margin-left:6px}
    .side-foot{display:none}
    .main{padding:14px 12px 44px}
    header.top{padding:8px 0 12px}
    .banner{top:0}
    .page-title h1{font-size:18px}
  }
</style>
</head>
<body>
<div class="shell">
  <aside class="side">
    <div class="brand"><span class="mark">A</span><span>AURA<br><small>Control Room</small></span></div>
    <div class="side-status"><span id="dot" class="dot bad" aria-hidden="true"></span><span id="sideState">signed out</span></div>
    <nav class="tabs sidenav hidden" role="tablist" id="tabs" aria-label="Control room sections">
      <button id="tabbtn-overview" role="tab" data-tab="overview" aria-selected="true" aria-controls="tab-overview">Overview<span class="navbadge info hidden" id="attnCount"></span></button>
      <button id="tabbtn-bots" role="tab" data-tab="bots" aria-selected="false" aria-controls="tab-bots">Bots<span class="navbadge hidden" id="botCount"></span></button>
      <button id="tabbtn-people" role="tab" data-tab="people" aria-selected="false" aria-controls="tab-people">People</button>
      <button id="tabbtn-integrations" role="tab" data-tab="integrations" aria-selected="false" aria-controls="tab-integrations">Integrations</button>
      <button id="tabbtn-diag" role="tab" data-tab="diag" aria-selected="false" aria-controls="tab-diag">Diagnostics</button>
      <button id="tabbtn-security" role="tab" data-tab="security" aria-selected="false" aria-controls="tab-security">Security</button>
      <button id="tabbtn-logs" role="tab" data-tab="logs" aria-selected="false" aria-controls="tab-logs">Logs</button>
    </nav>
    <div class="side-foot">
      <a href="/live" target="_blank" rel="noreferrer noopener">public /live</a>
      <a href="/health" target="_blank" rel="noreferrer noopener">public /health</a>
      <span>No secrets on this page.</span>
      <span id="lastRefresh"></span>
    </div>
  </aside>
  <main class="main">
  <header class="top">
    <div class="page-title"><h1 id="pageTitle">Control Room</h1><p id="pageSub">Sign in to see the live state.</p></div>
    <span class="spacer"></span>
    <span class="chip" id="buildChip">build ${build || "—"}</span>
    <span class="chip" id="who"><span class="muted">signed out</span></span>
    <button id="refreshBtn" class="ghost hidden">Refresh</button>
    <button id="outBtn" class="ghost hidden">Sign out</button>
  </header>

  <div id="banner" class="banner bad hidden" role="alert" aria-live="polite"></div>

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
    <div id="tab-overview" class="panel" role="tabpanel" aria-labelledby="tabbtn-overview">
      <div class="grid stats" id="statGrid"></div>
      <div class="grid two mt14">
        <div class="card">
          <h2>Needs attention</h2>
          <div id="attention" class="list mt14"></div>
        </div>
        <div class="card">
          <div class="cardhead">
            <h2>Bot desk</h2>
            <div class="acts"><button class="ghost tiny" id="toBots">Open bots</button></div>
          </div>
          <div id="botMini" class="list"><div class="empty">Loading the crew…</div></div>
        </div>
      </div>
    </div>

    <div id="tab-bots" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-bots">
      <div class="grid stats" id="botGrid"></div>
      <div class="card mt14">
        <div class="cardhead">
          <h2>Bugs found</h2>
          <div class="acts">
            <button class="primary tiny" id="scanBtn">Run bug scan</button>
            <button class="ghost tiny" id="fixBtn">Fix next bug</button>
            <button class="ghost tiny hidden" id="pubBtn">Publish queue</button>
          </div>
        </div>
        <div id="findOut" class="list"><div class="empty">Loading what the bots found…</div></div>
      </div>
      <div class="grid two mt14">
        <div class="card">
          <h2>Fixed today</h2>
          <div id="fixOut" class="timeline mt14"></div>
        </div>
        <div class="card">
          <h2>Publishes · last 7 days</h2>
          <div id="bars" class="bars"></div>
          <div class="muted fine" id="barsNote"></div>
        </div>
      </div>
      <div class="card mt14">
        <h2>Bot log</h2>
        <div id="botLog" class="mt14"></div>
      </div>
      <div class="card mt14">
        <div class="cardhead">
          <h2>Autopilot</h2>
          <div class="acts"><button class="ghost tiny" id="autoBtn">Pause</button></div>
        </div>
        <div class="botline" id="autoState">Loading…</div>
        <p class="muted fine">
          The crew runs on the server clock even when nobody has AURA open. Every cycle: ERLANG sweeps the real
          lanes, ARTHUR builds one verified fix, PHOENIX stamps knowledge and KRATOS signs the report. Paid model
          calls stay inside the daily budget; a spent budget still runs free maintenance.
        </p>
      </div>
    </div>

    <div id="tab-people" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-people">
      <div class="card">
        <h2>Who is using AURA</h2>
        <div id="peopleNote" class="muted fine">Loading the registry…</div>
        <div class="tablewrap"><table><thead><tr><th>Person</th><th>Role</th><th>Last seen</th><th>Answers</th></tr></thead>
        <tbody id="peopleBody"></tbody></table></div>
      </div>
    </div>

    <div id="tab-integrations" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-integrations">
      <div class="card">
        <h2>What this service is wired to</h2>
        <div class="tablewrap"><table><thead><tr><th>Integration</th><th>Status</th><th>Needs</th><th>Note</th></tr></thead>
        <tbody id="intBody"></tbody></table></div>
        <p class="muted fine">
          Values are never shown here — only whether an integration is present and answering.
        </p>
      </div>
    </div>

    <div id="tab-diag" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-diag">
      <div class="card">
        <h2>Prove it before a user finds out</h2>
        <p class="muted top0">Runs the real lanes on this server: health, the quantum engine and its drift guard, the key bank, accounts, search, push and the GitHub lane.</p>
        <button class="primary" id="checkBtn">Run self check</button>
        <div id="checkOut" class="list mt14"></div>
      </div>
    </div>

    <div id="tab-security" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-security">
      <div class="grid two">
        <div class="card">
          <h2>This session</h2>
          <div class="list mt14" id="secOut"></div>
        </div>
        <div class="card">
          <h2>How it is guarded</h2>
          <div class="list mt14">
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
        <div class="list mt14" id="siteOut"><div class="muted">Loading…</div></div>
      </div>
    </div>

    <div id="tab-logs" class="panel hidden" role="tabpanel" aria-labelledby="tabbtn-logs">
      <div class="card">
        <h2>Control-room audit</h2>
        <div class="tablewrap"><table><thead><tr><th>When</th><th>Action</th><th>Outcome</th><th>Note</th></tr></thead>
        <tbody id="auditBody"></tbody></table></div>
      </div>
      <div class="card mt14">
        <h2>Server crashes</h2>
        <div id="crashOut" class="list mt14"></div>
      </div>
    </div>
  </section>
  </main>
</div>

<script nonce="${nonce}">
(function(){
  "use strict";
  var S = { csrf: "", user: "", configured: false, tab: "overview", squad: null, busy: false };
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
    var t = typeof iso === "number" ? iso : Date.parse(iso);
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
  function statePill(state){
    var map = { healthy: ["ok", "healthy"], working: ["info", "working"], blocked: ["off", "blocked"], waiting: ["info", "waiting"], off: ["warn", "off"] };
    var m = map[state] || ["info", state || "unknown"];
    return pill(m[0], m[1]);
  }

  /* ---------- views ---------- */
  /* the owner link from AURA carries #t=<id token> */
  function tokenFromHash(){
    var m = String(location.hash || "").match(/(?:^#|&)t=([^&#?]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  var TAB_META = {
    overview: ["Overview", "Live state of this service, needs-attention list and the crew at a glance."],
    bots: ["Bots", "Real findings from the maintenance crew, fixes shipped today and autopilot."],
    people: ["People", "Who is using AURA and when they were last active."],
    integrations: ["Integrations", "What this service is wired to — presence and status only, never values."],
    diag: ["Diagnostics", "Run the real lanes on demand and see pass or fail with timings."],
    security: ["Security", "This session, how the room is guarded, and hosts calling this backend."],
    logs: ["Logs", "Control-room audit trail, server crashes and login throttle state."]
  };

  function renderBoot(cfg){
    S.configured = !!(cfg && cfg.configured);
    S.token = !!(cfg && cfg.token);
    $("dot").className = "dot bad";
    show($("appView"), false);
    show($("tabs"), false);
    show($("refreshBtn"), false);
    show($("outBtn"), false);
    $("sideState").textContent = "signed out";
    $("pageTitle").textContent = "Control Room";
    $("pageSub").textContent = "Sign in to see the live state.";
    $("who").innerHTML = '<span class="muted">signed out</span>';
    $("lastRefresh").textContent = "";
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
    show($("appView"), on);
    show($("tabs"), on);
    show($("refreshBtn"), on);
    show($("outBtn"), on);
    if(on){
      show($("setupView"), false);
      show($("loginView"), false);
      $("dot").className = "dot";
      $("sideState").textContent = "signed in";
      $("who").textContent = who || "";
    } else {
      /* account-only mode has no password form: show the "open from AURA" steps again */
      show($("setupView"), !S.configured && !!S.token);
      show($("loginView"), !!S.configured);
      $("dot").className = "dot bad";
      $("sideState").textContent = "signed out";
      $("who").innerHTML = '<span class="muted">signed out</span>';
      $("pageTitle").textContent = "Control Room";
      $("pageSub").textContent = "Sign in to see the live state.";
      $("lastRefresh").textContent = "";
    }
  }

  function expire(){
    S.csrf = ""; S.user = ""; S.squad = null;
    signedIn(false);
    banner("Session ended — sign in again.", "warn");
  }

  function stat(label, value, note){
    return '<div class="card stat"><div class="k">' + esc(label) + '</div>' +
      '<div class="v">' + esc(value) + '</div>' +
      (note ? '<div class="n">' + esc(note) + '</div>' : "") + '</div>';
  }

  function renderOverview(d){
    var ov = d.overview || {};
    var keys = ov.keys || {}, q = ov.quantum || {};
    var board = d.squad || null;
    var bugs = (board && board.counts) || { open: 0, high: 0, med: 0 };
    $("statGrid").innerHTML = [
      stat("Uptime", uptime(ov.uptime), ov.started ? "since " + ago(ov.started).replace(" ago", "") : ""),
      stat("Build", num(ov.build || d.build), ov.srcBuild ? "source " + ov.srcBuild : ""),
      stat("Open bugs", String(bugs.open), bugs.high + " high · " + bugs.med + " med"),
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
    if(board){ S.squad = board; renderBotMini(board); }
    else $("botMini").innerHTML = '<div class="empty">The bot desk is not wired on this service.</div>';
    var qnote = "";
    if(q && q.maxQubits) qnote = "quantum engine: " + q.maxQubits + " qubits · " + q.maxShots + " shots max";
    $("lastRefresh").textContent = "refreshed " + new Date().toLocaleTimeString() + (qnote ? " · " + qnote : "");
    var bc = $("botCount"), ac = $("attnCount");
    if(bc){
      bc.textContent = String(bugs.open || 0);
      show(bc, (bugs.open || 0) > 0);
    }
    if(ac){
      ac.textContent = String(list.length);
      show(ac, list.length > 0);
    }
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

  /* ---------- bot desk ---------- */
  function renderBotMini(board){
    var host = $("botMini");
    if(!host) return;
    var bots = board.bots || [];
    host.innerHTML = bots.map(function(b){
      return '<div class="row"><span class="pill ' + (b.state === "healthy" ? "ok" : (b.state === "blocked" ? "off" : "info")) + '">' +
        esc(b.state) + '</span><div class="t"><strong>' + esc(b.name) + '</strong> <span class="muted">' + esc(b.role) + '</span>' +
        '<div class="muted">' + esc(b.line) + '</div></div></div>';
    }).join("") || '<div class="empty">No crew reported.</div>';
  }

  function botCard(b){
    return '<div class="card bot">' +
      '<div class="bothead"><span class="avatar">' + esc(b.glyph || b.name.slice(0, 1)) + '</span>' +
      '<div><strong>' + esc(b.name) + '</strong><div class="muted">' + esc(b.role) + '</div></div>' +
      '<span class="spacer"></span>' + statePill(b.state) + '</div>' +
      '<div class="botline">' + esc(b.line) + '</div>' +
      '<div class="muted fine">' + esc(b.lane || "") + '</div></div>';
  }

  function actionLabel(a){
    return { scan: "Scan again", fix: "Fix now", publish: "Publish", enable: "Turn on", disable: "Turn off" }[a] || "Run";
  }

  function renderFindings(board){
    var host = $("findOut");
    var rows = board.findings || [];
    if(!rows.length){
      host.innerHTML = '<div class="row"><span class="pill ok">clear</span><div class="t"><strong>No open bugs.</strong>' +
        '<div class="muted">Every lane the desk can see reported healthy on the last read.</div></div></div>';
      return;
    }
    host.innerHTML = rows.map(function(f){
      var kind = f.sev === "high" ? "off" : (f.sev === "med" ? "warn" : "info");
      return '<div class="row sev-' + esc(f.sev) + '">' +
        '<span class="pill ' + kind + '">' + esc(f.sev) + '</span>' +
        '<div class="t"><strong>' + esc(f.title) + '</strong>' +
        (f.detail ? '<div class="muted">' + esc(f.detail) + '</div>' : "") +
        '<div class="fixline"><span class="tag">FIX</span><span>' + esc(f.fix) + '</span></div></div>' +
        (f.action ? '<button class="ghost tiny" data-run="' + esc(f.action) + '">' + esc(actionLabel(f.action)) + '</button>' : "") +
        '</div>';
    }).join("");
  }

  function renderFixes(board){
    var host = $("fixOut");
    var rows = board.fixes || [];
    host.innerHTML = rows.length ? rows.map(function(f){
      return '<div class="tl"><span class="bullet' + (f.source === "bot" ? " bot" : "") + '"></span>' +
        '<div class="t"><strong>' + esc(f.what) + '</strong>' +
        '<div class="muted">' + esc(f.result) + ' · ' + esc(f.bot) + ' · ' + esc(ago(f.at)) + '</div></div></div>';
    }).join("") : '<div class="empty">Nothing fixed yet today. A scan or a fix cycle will show up here.</div>';
  }

  function renderBars(board){
    var bars = board.bars || [];
    var max = 1;
    bars.forEach(function(b){ if(b.count > max) max = b.count; });
    $("bars").innerHTML = bars.map(function(b){
      var level = b.count === 0 ? 0 : Math.min(5, 1 + Math.round((b.count / max) * 4));
      return '<div class="barcol"><div class="bar" data-level="' + level + '" title="' + esc(b.day + " · " + b.count + " publish(es)") + '"></div>' +
        '<span>' + esc(b.label) + '</span></div>';
    }).join("");
    var total = bars.reduce(function(n, b){ return n + b.count; }, 0);
    $("barsNote").textContent = total ? (total + " publish(es) in the last 7 days") : "No publishes in the last 7 days.";
  }

  function renderBotLog(board){
    var log = (board.log || []).slice(-12).reverse();
    $("botLog").innerHTML = log.length ? log.map(function(l){
      return '<div class="logline"><span class="who">' + esc(l.who || "bot") + '</span>' +
        '<span class="t">' + esc(l.msg) + '</span>' +
        '<span class="when">' + esc(ago(l.t)) + '</span></div>';
    }).join("") : '<div class="empty">No bot activity recorded yet.</div>';
  }

  function renderAuto(board){
    var on = !!board.enabled;
    var label = on ? "Pause autopilot" : "Resume autopilot";
    var btn = $("autoBtn");
    btn.textContent = label;
    btn.setAttribute("data-run", on ? "disable" : "enable");
    $("autoState").innerHTML = on
      ? '<span class="pill ok">on</span> cycle ' + esc(String(board.cyclesToday || 0)) + '/' + esc(String(board.budget || 0)) + ' today' +
        (board.paused ? ' · paused: ' + esc(board.paused) : "") + (board.batch ? ' · building ' + esc(board.batch.mission || "a fix") : "")
      : '<span class="pill warn">off</span> the crew only answers buttons until autopilot is on';
  }

  function renderSquad(board){
    if(!board || board.available === false){
      $("botGrid").innerHTML = '<div class="card"><div class="muted">The bot desk is not wired on this service yet.</div></div>';
      $("findOut").innerHTML = '<div class="empty">' + esc((board && board.note) || "No bot data.") + '</div>';
      return;
    }
    $("botGrid").innerHTML = (board.bots || []).map(botCard).join("");
    renderFindings(board);
    renderFixes(board);
    renderBars(board);
    renderBotLog(board);
    renderAuto(board);
    show($("pubBtn"), !!(board.queue > 0));
  }

  function loadSquad(){
    return api("/api/admin/squad").then(function(d){
      S.squad = d;
      renderSquad(d);
      if(d && d.bots) renderBotMini(d);
      return d;
    });
  }

  function runAction(action){
    if(!action || S.busy) return;
    S.busy = true;
    var btns = ["scanBtn","fixBtn","pubBtn","autoBtn"];
    btns.forEach(function(id){ var b = $(id); if(b) b.disabled = true; });
    var labels = { scan: "Bug scan", fix: "Fix cycle", publish: "Publish queue", enable: "Autopilot on", disable: "Autopilot off" };
    banner((labels[action] || "Run") + " started — this runs on the real lanes, give it a moment…", "warn");
    api("/api/admin/squad/run", { method: "POST", csrf: true, body: { action: action } })
      .then(function(d){
        if(d.board) renderSquad(d.board);
        else return loadSquad();
        var done = (labels[action] || "Run") + " finished";
        if(d.skipped) done += " — " + d.skipped;
        banner(done, "good");
      })
      .catch(function(e){
        if(e && e.status === 401){ expire(); return; }
        banner((e && e.message) || "That action failed.", "bad");
      })
      .then(function(){
        S.busy = false;
        btns.forEach(function(id){ var b = $(id); if(b) b.disabled = false; });
      });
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
      /* the hosts list lives inside the overview payload, not at the top level */
      renderSites((d && d.overview) || {});
      if(S.tab === "bots") return loadSquad();
      if(S.tab === "integrations") return api("/api/admin/integrations").then(function(d){ renderIntegrations(d.rows); });
      if(S.tab === "logs") return api("/api/admin/logs").then(renderLogs);
      if(S.tab === "security") return api("/api/admin/session").then(renderSession);
      return null;
    }).catch(function(e){
      if(e && e.status === 401){ expire(); return; }
      banner((e && e.message) || "Could not refresh.", "bad");
    });
  }

  function setTab(name){
    if(!TAB_META[name]) name = "overview";
    S.tab = name;
    ["overview","bots","people","integrations","diag","security","logs"].forEach(function(t){
      show($("tab-" + t), t === name);
      var b = document.querySelector('[data-tab="' + t + '"]');
      if(b) b.setAttribute("aria-selected", t === name ? "true" : "false");
    });
    $("pageTitle").textContent = TAB_META[name][0];
    $("pageSub").textContent = TAB_META[name][1];
    /* keep the chosen tab in the URL, but never touch the #t= owner token */
    if(location.hash && location.hash.indexOf("#t=") !== 0){
      try{ history.replaceState(null, "", location.pathname + location.search + "#" + name); }catch(e){}
    }
    if(window.scrollY > 0) window.scrollTo(0, 0);
    refresh();
  }

  document.getElementById("tabs").addEventListener("click", function(e){
    var b = e.target.closest("button[data-tab]");
    if(b) setTab(b.getAttribute("data-tab"));
  });

  /* one listener for every bot action button (rows, toolbar, autopilot toggle) */
  document.getElementById("appView").addEventListener("click", function(e){
    var b = e.target.closest("button[data-run]");
    if(b && !b.disabled) runAction(b.getAttribute("data-run"));
  });
  $("toBots").addEventListener("click", function(){ setTab("bots"); });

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
        S.csrf = ""; S.user = ""; S.squad = null;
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
      .catch(function(e){
        if(e && e.status === 401){ expire(); return; }
        $("checkOut").innerHTML = '<div class="banner bad">' + esc(e.message) + "</div>";
      })
      .then(function(){ btn.disabled = false; });
  });

  function enter(d, tab){
    S.csrf = (d && d.csrf) || "";
    S.user = (d && d.user) || "";
    signedIn(true, "signed in as " + S.user);
    banner("");
    setTab(TAB_META[tab] ? tab : "overview");
  }

  /* boot: the hash token first (AURA's Control room button), then an existing session */
  var hashToken = tokenFromHash();
  var savedTab = String(location.hash || "").replace(/^#/, "");
  if(hashToken || !TAB_META[savedTab]){
    if(hashToken) history.replaceState(null, "", location.pathname + location.search);
  }

  api("/api/admin/config-status").then(function(cfg){
    renderBoot(cfg);
    if(hashToken){
      return api("/api/admin/login-token", { method: "POST", body: { idToken: hashToken } })
        .then(function(d){ enter(d, savedTab); })
        .catch(function(e){
          banner((e && e.message) || "That sign-in was not accepted — open the Control room from AURA again.");
          show($("setupView"), !S.configured);
        });
    }
    if(!S.configured && !S.token) return;
    return api("/api/admin/session").then(function(s){
      if(s.signedIn) enter(s, savedTab);
      else if(S.configured) signedIn(false);
    });
  }).catch(function(e){
    banner(e.message || "This server did not answer.");
  });

  setInterval(function(){
    if(S.csrf && document.visibilityState === "visible" && (S.tab === "overview" || S.tab === "bots")) refresh();
  }, 15000);
})();
</script>
</body>
</html>`;
}

module.exports = { page, esc };
