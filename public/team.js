// City Club staff page (/team): staff log in with their linen-app PIN and see only
//  - the housekeeper plan for today and tomorrow (no guest names), and
//  - "I can't come in" / "I'm running late", which managers see on Rooms today.
// Nothing else of the linen app (sheets, stock, costs, reports, settings) is shown here.
const $ = (s) => document.querySelector(s);
const esc = planEsc;
const T = { token: localStorage.getItem("ccl_team_token"), user: null, day: "today", plan: {}, mine: {} };
const REASONS = { sick: "Sick", family: "Family", transport: "Transport", other: "Other" };

async function api(path, opts = {}) {
  const res = await fetch("/api/" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", ...(T.token ? { authorization: "Bearer " + T.token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "login") { logout(); throw new Error("Please log in again"); }
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}
function logout() { T.token = null; T.user = null; localStorage.removeItem("ccl_team_token"); localStorage.removeItem("ccl_team_user"); showLogin(); }

function showLogin(msg = "") {
  $("#who").textContent = "";
  $("#app").innerHTML = `<div class="tm-card" style="max-width:360px;margin:30px auto">
      <h2 style="margin-top:0">Log in</h2>
      <p class="muted">Use your PIN for the City Club linen app.</p>
      <input class="t tm-pin" id="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" placeholder="PIN">
      <p class="tm-err" id="err">${esc(msg)}</p>
      <button class="btn gold tm-big" id="go">Log in</button></div>`;
  const go = async () => {
    try {
      const r = await api("login", { method: "POST", body: { pin: $("#pin").value } });
      T.token = r.token; T.user = r.user;
      localStorage.setItem("ccl_team_token", r.token); localStorage.setItem("ccl_team_user", JSON.stringify(r.user));
      r.mustSetPin ? showSetPin() : start();
    } catch (e) { $("#err").textContent = e.message; }
  };
  $("#go").onclick = go;
  $("#pin").onkeydown = (e) => { if (e.key === "Enter") go(); };
  $("#pin").focus();
}

function showSetPin() {
  $("#app").innerHTML = `<div class="tm-card" style="max-width:360px;margin:30px auto">
      <h2 style="margin-top:0">Choose your own PIN</h2>
      <p class="muted">4 to 8 numbers that only you know. You will use it here and in the linen app.</p>
      <input class="t tm-pin" id="p1" type="password" inputmode="numeric" maxlength="8" placeholder="New PIN">
      <input class="t tm-pin" id="p2" type="password" inputmode="numeric" maxlength="8" placeholder="Again" style="margin-top:8px">
      <p class="tm-err" id="err"></p>
      <button class="btn gold tm-big" id="save">Save my PIN</button></div>`;
  $("#save").onclick = async () => {
    if ($("#p1").value !== $("#p2").value) return ($("#err").textContent = "The two PINs are not the same");
    try { await api("mypin", { method: "POST", body: { pin: $("#p1").value } }); start(); } catch (e) { $("#err").textContent = e.message; }
  };
}

async function start() {
  T.user = T.user || JSON.parse(localStorage.getItem("ccl_team_user") || "null");
  $("#who").innerHTML = `${esc(T.user ? T.user.name : "")} · <a href="#" id="out" style="color:#fff">Log out</a>`;
  $("#out").onclick = (e) => { e.preventDefault(); logout(); };
  $("#app").innerHTML = `<p class="muted center pad">Loading…</p>`;
  try {
    const p = await api("rooms/plan");
    T.dates = { today: p.today, tomorrow: p.tomorrow };
    T.plan = { [p.date]: p };
    await loadMine();
    draw();
  } catch (e) { $("#app").innerHTML = `<div class="tm-card">${esc(e.message)}</div>`; }
}
async function loadMine() {
  for (const k of ["today", "tomorrow"]) {
    const d = T.dates[k];
    T.mine[d] = (await api("absence?date=" + d).catch(() => ({ list: [] }))).list[0] || null;
  }
}
const dayLabel = (d) => (d === T.dates.today ? "today" : "tomorrow");

function draw() {
  const d = T.dates[T.day];
  const reported = [T.dates.today, T.dates.tomorrow].map((x) => T.mine[x] && `<div class="tm-ok">You told us: <b>${T.mine[x].kind === "late" ? `late ${dayLabel(x)}, there at ${esc(T.mine[x].at)}` : `not coming in ${dayLabel(x)}`}</b>
      (${esc(REASONS[T.mine[x].reason] || T.mine[x].reason)}${T.mine[x].note ? ": " + esc(T.mine[x].note) : ""}).
      <button class="btn light small" data-cancel="${x}">Cancel this</button></div>`).filter(Boolean).join("");
  $("#app").innerHTML = `
    <div class="tm-card">
      ${reported}
      <div class="tm-row" style="margin-top:${reported ? 10 : 0}px">
        <button class="btn gold tm-big" id="off">I can't come in</button>
        <button class="btn light tm-big" id="late">I'm running late</button>
      </div>
      <div id="form"></div>
    </div>
    <div class="tm-card">
      <div class="tm-row tm-seg" style="margin-bottom:8px">
        <button class="btn light ${T.day === "today" ? "on" : ""}" data-day="today">Today's plan</button>
        <button class="btn light ${T.day === "tomorrow" ? "on" : ""}" data-day="tomorrow">Tomorrow's plan</button>
      </div>
      <div id="plan">${T.plan[d] ? planHtml(T.plan[d]) : `<p class="muted">Loading…</p>`}</div>
    </div>`;
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = async () => {
    T.day = b.dataset.day; const dd = T.dates[T.day];
    if (!T.plan[dd]) { draw(); try { T.plan[dd] = await api("rooms/plan?date=" + dd); } catch (e) { T.plan[dd] = { error: e.message }; } }
    draw();
  }));
  document.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = async () => {
    await api("absence", { method: "POST", body: { date: b.dataset.cancel, kind: "cancel" } }); T.mine[b.dataset.cancel] = null; draw();
  }));
  $("#off").onclick = () => form("off");
  $("#late").onclick = () => form("late");
}
function planHtml(p) {
  if (p.error) return `<p class="muted">${esc(p.error)}</p>`;
  return `<p class="muted small-note">The plan for ${esc(planDay(p.date))}. Housekeepers are numbered for now; your supervisor gives you your rooms.</p>`
    + renderPlanHTML(p, { buildingInfo: p.buildingInfo, intro: false });
}

function form(kind) {
  $("#form").innerHTML = `<div style="margin-top:10px">
      <div class="tm-row">
        <label>When<select class="t" id="fDay"><option value="${T.dates.today}">Today</option><option value="${T.dates.tomorrow}">Tomorrow</option></select></label>
        <label>Why<select class="t" id="fWhy">${Object.entries(REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        ${kind === "late" ? `<label>I will be there at<input class="t" id="fAt" type="time" value="09:30"></label>` : ""}
      </div>
      <label>Anything else (optional)<input class="t" id="fNote" maxlength="200" placeholder="e.g. clinic in the morning"></label>
      <p class="tm-err" id="fErr"></p>
      <button class="btn gold tm-big" id="fSend">${kind === "late" ? "Send: I'm running late" : "Send: I can't come in"}</button>
    </div>`;
  $("#fSend").onclick = async () => {
    try {
      const date = $("#fDay").value;
      const r = await api("absence", { method: "POST", body: { date, kind, reason: $("#fWhy").value, at: kind === "late" ? $("#fAt").value : "", note: $("#fNote").value } });
      T.mine[date] = r.list[0];
      draw();
    } catch (e) { $("#fErr").textContent = e.message; }
  };
}

T.token ? start() : showLogin();
