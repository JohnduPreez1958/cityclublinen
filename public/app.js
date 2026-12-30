// City Club Linen — front end
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = { token: localStorage.getItem("ccl_token"), user: null, tab: "day" };
const linen = { timer: null, cfg: null, sheets: null, date: null, building: "", month: null, report: null };

async function api(path, opts = {}) {
  const res = await fetch("/api/" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", ...(state.token ? { authorization: "Bearer " + state.token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "login") { logout(); throw new Error("Please log in again"); }
  if (!res.ok) { const e = new Error(data.error || "Something went wrong"); e.data = data; throw e; }
  return data;
}
// one id per form opened, so saving the same form twice (double tap, slow phone) only records it once
const newOp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
// save once: the button is locked while saving; "same as before" asks before saving a second time
async function saveOnce(btn, errEl, send) {
  if (btn.disabled) return;
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "Saving…";
  try { await send({}); }
  catch (e) {
    if (e.data && e.data.dup === "same") {
      errEl.innerHTML = `<b>${esc(e.message)}</b><br><span class="small-note">If she really brought a second lot with the same numbers, save it. If you scanned the same slip again, tap Back.</span>
        <br><button class="btn light small" type="button" data-dupok style="margin-top:6px">Yes — it is a second one, save it</button>`;
      errEl.scrollIntoView({ block: "center", behavior: "smooth" });
      errEl.querySelector("[data-dupok]").onclick = async (ev) => {
        ev.target.disabled = true;
        try { await send({ confirmDup: true }); } catch (e2) { formErr(errEl, e2.message); ev.target.disabled = false; }
      };
    } else formErr(errEl, e.message);
  } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = label; } }
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 3000);
}
function openSheet(html, wire) {
  const s = $("#sheet");
  s.innerHTML = `<div class="panel">${html}</div>`;
  s.classList.remove("hidden");
  s.onclick = (e) => { if (e.target === s || e.target.hasAttribute("data-close")) s.classList.add("hidden"); };
  wire && wire(s);
}
function logout() {
  localStorage.removeItem("ccl_token");
  Object.assign(state, { token: null, user: null, tab: "day" });
  Object.assign(linen, { cfg: null, sheets: null, report: null });
  clearInterval(prod.timer); Object.assign(prod, { cfg: null, running: null, report: null, date: null, shift: null });
  render();
}

async function start() {
  if (!state.token) return render();
  try {
    linen.cfg = await api("config");
    state.user = linen.cfg.user;
    linen.date = linen.date || linen.cfg.today;
    linen.month = linen.month || linen.cfg.today.slice(0, 7);
  } catch { /* api() logs out on 401 */ }
  render();
}

const svg = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  clean: svg('<path d="M9 3h6v3l2 2v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8l2-2z"/><path d="M9 6h6M10 12h4"/>'),
  day: svg('<rect x="5" y="3.5" width="14" height="18" rx="2"/><path d="M9 3.5V2.5h6v1M8.5 10h7M8.5 14h7M8.5 18h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  month: svg('<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7"/><rect x="10.5" y="6" width="3" height="12"/><rect x="16" y="9" width="3" height="9"/>'),
  floor: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4.5"/><path d="M7 6.5h2"/>'),
  rooms: svg('<path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/><path d="M14 12h1"/>'),
  more: svg('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
  stock: svg('<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 12l9 4 9-4M3 17l9 4 9-4"/>'),
  recon: svg('<path d="M9 11l2 2 4-4"/><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 17h8"/>'),
  shift: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  setup: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
};

function render() {
  const app = $("#app");
  $("#sheet").classList.add("hidden");
  if (!state.user) {
    $("#who").innerHTML = ""; $("#tabs").innerHTML = ""; $("#banner").innerHTML = "";
    app.innerHTML = `<form id="loginForm" class="login">
      <h2>Linen login</h2><p class="muted">Enter your PIN</p>
      <input id="pin" class="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" required>
      <button id="loginBtn" class="btn gold block">Log in</button>
      <p id="loginErr" style="color:var(--red);min-height:1.4em"></p></form>`;
    const pin = $("#pin");
    pin.focus();
    $("#loginForm").onsubmit = async (e) => {
      e.preventDefault();
      $("#loginBtn").disabled = true;
      try {
        const r = await api("login", { method: "POST", body: { pin: pin.value } });
        state.token = r.token; localStorage.setItem("ccl_token", r.token);
        await start();
      } catch (er) { $("#loginErr").textContent = er.message; pin.value = ""; $("#loginBtn").disabled = false; pin.focus(); }
    };
    return;
  }
  $("#who").innerHTML = `${esc(state.user.name)}${linen.cfg.demo ? "" : `<button id="mypin">My PIN</button>`}<button id="logout">Log out</button>`;
  $("#logout").onclick = logout;
  if ($("#mypin")) $("#mypin").onclick = () => openSheet(setPinView(false), (s) => wireSetPin(false, s));
  if (linen.cfg.mustSetPin) {
    $("#tabs").innerHTML = ""; $("#banner").innerHTML = "";
    app.innerHTML = setPinView(true); wireSetPin(true);
    return;
  }
  $("#banner").innerHTML = linen.cfg.demo
    ? `<div class="warn"><b>Test mode:</b> demo PINs are switched on. Set your own staff PINs in Netlify before real use.</div>` : "";
  if (state.user.role === "housekeeper") {
    $("#tabs").innerHTML = ""; document.body.classList.remove("navtop");
    return renderMine();
  }
  const mgr = state.user.role === "manager";
  const tabs = [["day", ICON.day, "Daily sheets"], ["recon", ICON.recon, "Reconcile"], ["issue", ICON.plus, "Issue linen"], ["rooms", ICON.rooms, "Rooms today"], ["floor", ICON.floor, "Machines"], ["stock", ICON.stock, "Stock take"], ["clean", ICON.clean, "Cleaning materials"], ["shift", ICON.shift, "Shift report"], ["month", ICON.month, "Month report"]];
  if (mgr) tabs.push(["setup", ICON.setup, "Settings"]);
  document.body.classList.toggle("navtop", mgr);
  // phones (bottom bar): five buttons, the rest under "More"
  const MAIN = ["day", "floor", "issue", "stock"];
  const shown = mgr ? tabs : [...MAIN.map((id) => tabs.find((t) => t[0] === id)), ["more", ICON.more, "More"]];
  const extra = tabs.filter((t) => !MAIN.includes(t[0]));
  const moreOn = !mgr && extra.some((t) => t[0] === state.tab);
  $("#tabs").innerHTML = shown.map(([id, icon, label]) => `<button data-tab="${id}" class="${state.tab === id || (id === "more" && moreOn) ? "on" : ""} ${id === "issue" ? "plus" : ""}">
    <span class="ico">${icon}</span><span class="lbl">${id === "more" && moreOn ? esc(extra.find((t) => t[0] === state.tab)[2]) : label}</span></button>`).join("");
  document.querySelectorAll("#tabs button").forEach((b) => (b.onclick = () => {
    if (b.dataset.tab === "issue") return lnIssueForm();
    if (b.dataset.tab === "more") return openSheet(`<h2>More</h2>${extra.map(([id, icon, label]) => `<button class="btn light block moreitem" data-go="${id}"><span class="ico">${icon}</span>${label}</button>`).join("")}
      <button class="btn light block" data-close style="margin-top:10px">Close</button>`, (sh) => sh.querySelectorAll("[data-go]").forEach((x) => (x.onclick = () => {
        state.tab = x.dataset.go; if (state.tab === "day") linen.sheets = null; render(); window.scrollTo(0, 0); })));
    state.tab = b.dataset.tab; if (state.tab === "day") linen.sheets = null; // always fresh (new slips from phones)
    render(); window.scrollTo(0, 0);
  }));
  document.getElementById("app")?.classList.remove("wide");
  if (state.tab !== "floor") clearInterval(prod.timer);
  if (state.tab !== "day") clearInterval(linen.timer);
  if (state.tab === "floor") return renderFloor();
  if (state.tab === "shift") return renderShift();
  if (state.tab === "rooms") return renderRooms();
  if (state.tab === "recon") return renderRecon();
  if (state.tab === "stock") return renderStock();
  if (state.tab === "clean") return renderCleaning();
  if (state.tab === "month") return renderLinenMonth("");
  if (state.tab === "setup" && mgr) return renderLinenSetup("");
  return renderLinen();
}

function setPinView(first) {
  return `<form id="pinForm" class="login">
    <h2>${first ? "Choose your own PIN" : "Change my PIN"}</h2>
    <p class="muted">${first ? `Welcome, ${esc(state.user.name)}. Please choose your own PIN so only you know it. You will use it from now on.` : "Choose a new PIN. Your old one will stop working."}</p>
    <label class="f" for="np1">New PIN (4 to 8 numbers)</label>
    <input id="np1" class="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" required>
    <label class="f" for="np2">Type it again</label>
    <input id="np2" class="pin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8" required>
    <button id="pinSave" class="btn gold block">Save my PIN</button>
    ${first ? "" : `<button type="button" class="btn light block" data-close style="margin-top:8px">Cancel</button>`}
    <p id="pinErr" style="color:var(--red);min-height:1.4em"></p>
    <p class="muted" style="font-size:13px">Don't use 1234, 0000 or your birthday. If you forget it, a manager can reset it.</p></form>`;
}
function wireSetPin(first, root = document) {
  root.querySelector("#np1").focus();
  root.querySelector("#pinForm").onsubmit = async (e) => {
    e.preventDefault();
    const a = root.querySelector("#np1").value.trim(), b = root.querySelector("#np2").value.trim(), errEl = root.querySelector("#pinErr");
    if (!/^\d{4,8}$/.test(a)) { errEl.textContent = "Use 4 to 8 numbers"; return; }
    if (a !== b) { errEl.textContent = "The two PINs are not the same"; return; }
    root.querySelector("#pinSave").disabled = true;
    try {
      await api("mypin", { method: "POST", body: { pin: a } });
      linen.cfg.mustSetPin = false;
      toast("Your PIN is saved. Use it next time you log in.");
      render();
    } catch (er) { errEl.textContent = er.message; root.querySelector("#pinSave").disabled = false; }
  };
}
async function renderStaffLogins(head) {
  const box = $("#staffLogins");
  if (!box) return;
  try {
    const r = await api("pins");
    if (r.demo) { box.innerHTML = `<p class="muted" style="margin:0">Available once the staff PIN list is in Netlify.</p>`; return; }
    const done = r.people.filter((x) => x.ownSet).length;
    box.innerHTML = `<p class="muted" style="margin:0 0 8px">${done} of ${r.people.length} have chosen their own PIN. Someone who forgot theirs: tap Reset, and they log in again with their starting PIN.</p>
      ${head || ""}
      ${r.people.map((x) => `<div class="dayoff"><span>${esc(x.name)} <small class="muted">· ${esc(x.role)}</small></span>
        <span class="row">${x.ownSet ? `<span class="badge b-done">Own PIN set</span><button class="btn light small" data-reset="${esc(x.name)}">Reset</button>` : `<span class="badge b-time">Starting PIN${x.pin ? " " + esc(x.pin) : ""}</span>`}
        ${x.id && x.id !== state.user.staffId ? `<button class="btn light small" data-sremove="${esc(x.id)}" data-sname="${esc(x.name)}">Remove</button>` : ""}</span></div>`).join("")}
      <form id="staffAdd" style="margin-top:14px;border-top:1px solid var(--line);padding-top:12px"><b>Add a manager or laundry person</b>
        <div class="setrow" style="margin-top:8px"><input class="t" id="saName" maxlength="40" placeholder="Name" aria-label="Name" autocomplete="off">
          <select class="t" id="saRole" aria-label="Role"><option value="">Role…</option><option value="laundry">Laundry</option><option value="manager">Manager / supervisor</option></select></div>
        <button class="btn gold small" id="saGo">Add person</button>
        <p class="muted small-note" style="margin:8px 0 0">The app gives them a starting PIN to log in with. They choose their own PIN the first time. A manager can approve, correct and change settings.</p>
        <p id="saErr" style="color:var(--red);min-height:1.2em;margin:4px 0 0"></p></form>`;
    $("#staffAdd").onsubmit = async (e) => {
      e.preventDefault();
      const name = $("#saName").value.trim(), role = $("#saRole").value;
      if (name.length < 2) { $("#saErr").textContent = "Type the person's name"; return; }
      if (!role) { $("#saErr").textContent = "Choose the role"; return; }
      $("#saGo").disabled = true;
      try {
        const { person: p } = await api("pins/add", { method: "POST", body: { name, role } });
        renderStaffLogins(`<div class="warn"><b>${esc(p.name)} is added.</b> Starting PIN: <b style="font-size:20px">${esc(p.pin)}</b><br>Give it to them privately. They log in at cityclublinen.netlify.app.</div>`);
      } catch (er) { $("#saErr").textContent = er.message; $("#saGo").disabled = false; }
    };
    box.querySelectorAll("[data-sremove]").forEach((b) => (b.onclick = async () => {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to remove"; return; }
      try { await api("pins/remove", { method: "POST", body: { id: b.dataset.sremove } }); toast(`${b.dataset.sname} can no longer log in`); renderStaffLogins(); } catch (e) { toast(e.message); }
    }));
    box.querySelectorAll("[data-reset]").forEach((b) => (b.onclick = async () => {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to reset"; return; }
      try { await api("pins/reset", { method: "POST", body: { name: b.dataset.reset } }); toast(`${b.dataset.reset} can log in with their starting PIN again`); renderStaffLogins(); } catch (e) { toast(e.message); }
    }));
  } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}

// ---------- linen screens
const lnTypes = () => linen.cfg.types;
const lnName = (id) => (lnTypes().find((t) => t.id === id) || { name: id }).name;
const lnCost = (id) => (lnTypes().find((t) => t.id === id) || { cost: 0 }).cost || 0;
const lnSum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const rand = (n) => "R " + Math.round(n).toLocaleString("en-ZA");

// mirrors lib/linen.mjs totals()
function lnTotals(sheet) {
  const sum = (list, key) => {
    const r = {};
    for (const e of list || []) for (const [k, v] of Object.entries(e[key] || {})) r[k] = (r[k] || 0) + v;
    return r;
  };
  const issued = sum(sheet.issues, "items"), dirty = sum(sheet.returns, "dirty"), clean = sum(sheet.returns, "clean");
  const missing = {};
  for (const m of sheet.missing || []) if (m.status !== "rejected" && m.reason !== "Damaged (returned)") missing[m.type] = (missing[m.type] || 0) + m.qty;
  const unexplained = {};
  for (const k of new Set([...Object.keys(issued), ...Object.keys(dirty), ...Object.keys(clean), ...Object.keys(missing)]))
    unexplained[k] = (issued[k] || 0) - (dirty[k] || 0) - (clean[k] || 0) - (missing[k] || 0);
  // the slip check: what her slip asked for vs what was handed over, for every issue that had a slip
  const requested = {}, slipDiff = {};
  let slips = 0, noSlip = 0;
  for (const e of sheet.issues || []) {
    if (e.correction) continue;
    if (e.noSlip) noSlip++;
    if (!e.slipPhoto && !Object.keys(e.requested || {}).length) continue;
    slips++;
    for (const k of new Set([...Object.keys(e.items || {}), ...Object.keys(e.requested || {})])) {
      requested[k] = (requested[k] || 0) + ((e.requested || {})[k] || 0);
      const d = ((e.items || {})[k] || 0) - ((e.requested || {})[k] || 0);
      if (d) slipDiff[k] = (slipDiff[k] || 0) + d;
    }
  }
  // afternoon: what her slip says she returned vs what was counted back (dirty + clean)
  const slipBack = {}, backDiff = {};
  let backSlips = 0;
  for (const e of sheet.returns || []) {
    if (e.correction) continue;
    if (e.noSlip) noSlip++;
    if (!e.slipPhoto && !Object.keys(e.slipBack || {}).length) continue;
    backSlips++;
    for (const k of new Set([...Object.keys(e.dirty || {}), ...Object.keys(e.clean || {}), ...Object.keys(e.slipBack || {})])) {
      slipBack[k] = (slipBack[k] || 0) + ((e.slipBack || {})[k] || 0);
      const d = ((e.dirty || {})[k] || 0) + ((e.clean || {})[k] || 0) - ((e.slipBack || {})[k] || 0);
      if (d) backDiff[k] = (backDiff[k] || 0) + d;
    }
  }
  const lateSlips = (sheet.issues || []).filter((e) => e.late).length;
  return { issued, dirty, clean, missing, unexplained, requested, slipDiff, slips, noSlip, slipBack, backDiff, backSlips, lateSlips };
}
const slipBadge = (t) => (t.lateSlips ? `<span class="badge b-out">Late checkout slip</span>` : "") + (Object.keys(t.slipDiff).length ? `<span class="badge b-slip">Slip ≠ issued</span>` : "") + (Object.keys(t.backDiff).length ? `<span class="badge b-slip">Slip ≠ returned</span>` : "") + (t.noSlip ? `<span class="badge b-waiting">No slip</span>` : "");
function lnStatus(s) {
  const t = lnTotals(s), u = lnSum(t.unexplained), pend = s.missing.filter((m) => m.status === "pending").length;
  const wt = (s.requests || []).filter((r) => !r.handledAt).length;
  const rc = lnRecon(s), past = (hm) => s.date < linen.cfg.today || (s.date === linen.cfg.today && nowCT() > hm);
  const rb = (past(rc.T.checkoutBy) && rc.co.notBackN ? `<span class="badge b-out">Checkout: ${rc.co.notBackN} not back by ${rc.T.checkoutBy}</span>` : "")
    + (past(rc.T.turndownBy) && rc.td.notBackN ? `<span class="badge b-out">Turndown: ${rc.td.notBackN} not back by ${rc.T.turndownBy}</span>` : "");
  const sb = rb + (wt ? `<span class="badge b-waiting">${wt} slip${wt === 1 ? "" : "s"} waiting</span>` : "") + slipBadge(t), pb = pend ? `<span class="badge b-waiting">${pend} to check</span>` : "";
  if (pendingIn(s).length && !s.approved) return `<span class="badge b-time">Handed in ${esc(pendingIn(s)[0].receivedHM)} — not counted yet</span>`;
  if (s.cleared) return `<span class="badge b-waiting">Cleared at fresh start</span>${sb}`;
  if (s.approved) return `<span class="badge b-done">Approved ✓</span>${sb}`;
  if (!s.issues.length) return sb;
  if (!s.returns.length) return `<span class="badge b-in_progress">Out · ${lnSum(t.issued)} pieces</span>${sb}`;
  if (u > 0) return `<span class="badge b-out">Short ${u}</span>${pb}${sb}`;
  if (u < 0) return `<span class="badge b-waiting">${-u} extra back</span>${sb}`;
  return `<span class="badge b-done">Balanced</span>${pb}${sb}`;
}

// ---------- reconciliation: checkout linen back by 11:30, turndown linen (plus morning linen still out) by 15:30
const lnTimes = () => ({ checkoutBy: "11:30", stayFrom: "15:30", turndownBy: "17:00", ...((linen.cfg && linen.cfg.slipTimes) || {}) });
const nowCT = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" });
// works on one sheet, or on several sheets of the same housekeeper added together
function lnRecon(sheets) {
  const list = Array.isArray(sheets) ? sheets : [sheets];
  const T = lnTimes();
  const add = (o, items) => { for (const [k, v] of Object.entries(items || {})) o[k] = (o[k] || 0) + v; };
  const g = () => ({ out: {}, back: {}, byDue: {}, by2: {}, late: 0, returns: 0 });
  const co = g(), td = g(), missing = {};
  for (const sh of list) {
    for (const e of sh.issues || []) if (!e.correction) { if (e.slipKind === "checkout") add(co.out, e.items); else if (e.slipKind === "stay") add(td.out, e.items); }
    for (const e of sh.returns || []) {
      if (e.correction || !e.returnKind) continue;
      const x = e.returnKind === "checkout" ? co : td, due = e.returnKind === "checkout" ? T.checkoutBy : T.turndownBy;
      x.returns++;
      for (const part of [e.dirty, e.clean]) {
        add(x.back, part);
        if (e.receivedHM && e.receivedHM <= due) add(x.byDue, part);
        if (e.receivedHM && e.receivedHM <= T.turndownBy) add(x.by2, part);
      }
      if (e.lateBack) x.late++;
    }
    for (const m of sh.missing || []) if (m.status !== "rejected" && m.reason !== "Damaged (returned)") missing[m.type] = (missing[m.type] || 0) + m.qty;
  }
  const ids = [...new Set([co.out, co.back, td.out, td.back, missing].flatMap(Object.keys))];
  const pos = (n) => Math.max(0, n);
  // checkouts: linen on the checkout slips that was not back by 11:30, and what is still out now
  co.notBack = {}; co.still = {};
  // turndowns: linen on the stay-over slips + checkout linen still out at 15:30, less what came back for turndowns by 15:30 and reported missing
  td.carry = {}; td.notBack = {}; td.still = {};
  for (const k of ids) {
    co.notBack[k] = pos((co.out[k] || 0) - (co.byDue[k] || 0));
    co.still[k] = pos((co.out[k] || 0) - (co.back[k] || 0));
    td.carry[k] = pos((co.out[k] || 0) - (co.by2[k] || 0));
    td.notBack[k] = pos((td.out[k] || 0) + td.carry[k] - (td.byDue[k] || 0) - (missing[k] || 0));
    td.still[k] = pos((td.out[k] || 0) + co.still[k] - (td.back[k] || 0) - (missing[k] || 0));
  }
  for (const x of [co, td]) { x.outN = lnSum(x.out); x.notBackN = lnSum(x.notBack); x.stillN = lnSum(x.still); x.byDueN = lnSum(x.byDue); }
  td.carryN = lnSum(td.carry);
  return { T, co, td, missing, missingN: lnSum(missing) };
}
const typesText = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${v} ${lnName(k).toLowerCase()}`).join(", ");
function reconBox(sheet) {
  const r = lnRecon(sheet);
  if (!r.co.outN && !r.td.outN) return "";
  const line = (title, x, due, extra) => {
    const past = sheet.date < linen.cfg.today || (sheet.date === linen.cfg.today && nowCT() > due);
    const cls = x.notBackN ? (past ? "neg" : "") : "pos";
    return `<div class="rcline"><b>${title}</b> · out ${x.outN}${extra || ""} · back by ${due}: ${x.byDueN}
      · <span class="${cls}">${x.notBackN ? `${x.notBackN} not back${past ? "" : " yet"} (${esc(typesText(x.notBack))})` : "all back ✓"}</span>
      ${x.notBackN && x.stillN !== x.notBackN ? `<span class="muted"> · now ${x.stillN ? x.stillN + " still out" : "all back"}</span>` : ""}${x.late ? ` <span class="badge b-out">${x.late} late return${x.late === 1 ? "" : "s"}</span>` : ""}</div>`;
  };
  return `<div class="card rcbox">${r.co.outN ? line("Checkout", r.co, r.T.checkoutBy) : ""}
    ${r.td.outN || r.td.carryN ? line("Turndown", { ...r.td, outN: r.td.outN }, r.T.turndownBy, r.td.carryN ? ` + ${r.td.carryN} from the morning` : "") : ""}
    ${r.missingN ? `<div class="small-note muted">Reported missing (taken off the turndown figure): ${r.missingN}</div>` : ""}</div>`;
}
// less back than went out: warn while counting, and ask for the reason (required to save)
function stillOutAfter(sheet, kind, back) {
  const out = {}, add = (items, f) => { for (const [k, v] of Object.entries(items || {})) out[k] = (out[k] || 0) + v * f; };
  for (const e of sheet.issues || []) if (kind === "stay" || e.slipKind === "checkout") add(e.items, 1);
  for (const e of sheet.returns || []) if (kind === "stay" || e.returnKind === "checkout") { add(e.dirty, -1); add(e.clean, -1); }
  add(back, -1);
  if (kind === "stay") for (const m of sheet.missing || []) if (m.status !== "rejected" && m.reason !== "Damaged (returned)") add({ [m.type]: m.qty }, -1);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v > 0));
}
const shortBox = (p) => `<div id="${p}Short" class="shortbox hidden"><p class="warnline red" id="${p}ShortMsg"></p>
  <label class="f" for="${p}ShortR">Why has it not all come back?</label>
  <select id="${p}ShortR" class="t"><option value="">Choose a reason…</option>${(linen.cfg.shortReasons || []).map((x) => `<option>${esc(x)}</option>`).join("")}</select>
  <label class="f" for="${p}ShortN">Note (which apartment, who said so …)</label><input id="${p}ShortN" class="t" maxlength="200"></div>`;
function wireShort(s, p, sheet, getKind, getBack) {
  const box = s.querySelector("#" + p + "Short"), msg = s.querySelector("#" + p + "ShortMsg");
  const update = () => {
    const kind = getKind(), out = stillOutAfter(sheet, kind, getBack());
    const n = lnSum(out);
    box.classList.toggle("hidden", !n);
    msg.innerHTML = n ? `<b>Less is coming back than went out.</b> After this ${kind === "checkout" ? "checkout" : ""} return she still has <b>${esc(typesText(out))}</b> out${kind === "checkout" ? " from her checkout slip" : ""}. Give the reason below.` : "";
  };
  return { update, read: () => ({ shortReason: s.querySelector("#" + p + "ShortR").value, shortNote: s.querySelector("#" + p + "ShortN").value }) };
}

// the receiver says which return it is (checkout or turndown) and when it came in
function retKindField(p, kind, fixedHM, startHM) {
  const T = lnTimes(), now = nowCT();
  const k = kind || (now <= T.checkoutBy ? "checkout" : "stay");
  return `<label class="f">Which return is it?</label>
    <div class="seg slipkind" id="${p}Rk" data-kind="${k}" data-at="${esc(fixedHM || "")}">
      <button type="button" data-k="checkout" class="${k === "checkout" ? "on" : ""}">Checkout linen<small>due by ${esc(T.checkoutBy)}</small></button>
      <button type="button" data-k="stay" class="${k === "stay" ? "on" : ""}">Turndown linen<small>due by ${esc(T.turndownBy)}</small></button></div>
    ${fixedHM ? `<p class="muted small-note">Sent from her phone at ${esc(fixedHM)} — that is the time it counts as received.</p>`
      : `<label class="f" for="${p}At">Time she brought it in</label><input id="${p}At" class="t" type="time" value="${esc(startHM || now)}" style="max-width:140px">
      <p class="muted small-note">${startHM ? `Handed in at ${esc(startHM)} and marked "not counted yet" — that is the time it counts as received.` : "Change it if she handed it in earlier and you are only counting now."}</p>`}
    <p id="${p}RkNote" class="warnline red hidden"></p>`;
}
function wireRetKind(s, p) {
  const box = s.querySelector("#" + p + "Rk"), at = s.querySelector("#" + p + "At"), note = s.querySelector("#" + p + "RkNote"), T = lnTimes();
  const show = () => {
    const k = box.dataset.kind, due = k === "checkout" ? T.checkoutBy : T.turndownBy;
    const hm = at ? at.value : box.dataset.at;
    const msg = hm && hm > due ? `Received at ${hm} — ${k === "checkout" ? "checkout" : "turndown"} linen was due by ${due}. It will be marked late.` : "";
    note.textContent = msg; note.classList.toggle("hidden", !msg);
  };
  box.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { box.dataset.kind = b.dataset.k; box.querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("on", x === b)); show(); box.onkind && box.onkind(); }));
  if (at) at.oninput = show;
  show();
  return () => ({ returnKind: box.dataset.kind, ...(at ? { receivedHM: at.value } : {}) });
}

// ---------- housekeepers who still have linen out (today, and earlier days not yet settled)
// still out = issued − returned (dirty + clean) − reported missing. Grouped per housekeeper (all her buildings that day).
// bags handed in but not counted yet (several housekeepers at once): counted later, at the time they arrived
const pendingIn = (sheet) => (sheet.received || []).filter((r) => !r.countedAt);
const inFrom = (r) => (r.from === "driver" ? "brought by the driver" + (r.driver ? ` (${r.driver})` : "") : "brought by herself");
function waitingCountRows(sheets) {
  const groups = {};
  for (const s of sheets) { if (s.approved || !pendingIn(s).length) continue; (groups[s.date + "|" + s.housekeeper] = groups[s.date + "|" + s.housekeeper] || []).push(s); }
  return Object.values(groups).map((list) => {
    const p = list.flatMap(pendingIn).sort((a, b) => a.at - b.at);
    return { list, name: list[0].hkName, date: list[0].date, first: p[0], bags: p.reduce((a, r) => a + (r.bags || 0), 0), mins: Math.round((Date.now() - p[0].at) / 60000) };
  }).sort((a, b) => b.mins - a.mins);
}
function waitingCountPanel(rows) {
  if (!rows.length) return "";
  const ago = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
  return `<div class="card outpanel waitcount"><div class="mhead"><b>Handed in — not counted yet · ${rows.length} housekeeper${rows.length === 1 ? "" : "s"}</b></div>
    ${rows.map((r, i) => `<div class="outrow ${r.mins >= 120 ? "lv2" : "lv0"}" data-wc="${i}"><div><b>${esc(r.name)}</b> · ${r.list.map((s) => esc(s.building)).join(" + ")}
        <div class="small-note">In at ${esc(r.first.receivedHM)}${r.date !== linen.cfg.today ? ` on ${esc(r.date)}` : ""} · ${esc(inFrom(r.first))}${r.bags ? ` · ${r.bags} bag${r.bags === 1 ? "" : "s"}` : ""}</div></div>
      <div class="outlbl">waiting ${ago(r.mins)}<br><span>Tap to count</span></div></div>`).join("")}</div>`;
}
function wireWaitingCount(root, rows) {
  root.querySelectorAll("[data-wc]").forEach((el) => (el.onclick = () => {
    const r = rows[+el.dataset.wc];
    if (r.list.length === 1) return lnDetail(r.list[0]);
    openSheet(`<h2>${esc(r.name)}</h2><p class="muted">Count each building's linen</p>${r.list.map((s) => `<button class="btn light block" data-open="${s.id}" style="margin:6px 0">${esc(s.building)} · ${esc(s.ref)}</button>`).join("")}
      <button class="btn light block" data-close>Close</button>`, (sh) => sh.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => lnDetail(r.list.find((x) => x.id === b.dataset.open)))));
  }));
}
// mark linen as handed in without counting it yet (one housekeeper, all her buildings that day)
function lnReceivedForm(list, back) {
  const T = lnTimes(), now = nowCT();
  openSheet(`<h2>Handed in — count later</h2><p class="muted">${esc(list[0].hkName)} · ${list.map((s) => esc(s.building)).join(" + ")} — note that her linen is here, and count it when you have time. The time below is the time it counts as received.</p>
    <label class="f">Which return is it?</label>
    <div class="seg slipkind" id="hiK" data-kind="${now <= T.checkoutBy ? "checkout" : "stay"}">
      <button type="button" data-k="checkout" class="${now <= T.checkoutBy ? "on" : ""}">Checkout linen<small>due by ${esc(T.checkoutBy)}</small></button>
      <button type="button" data-k="stay" class="${now > T.checkoutBy ? "on" : ""}">Turndown linen<small>due by ${esc(T.turndownBy)}</small></button></div>
    <label class="f" for="hiAt">Time it was handed in</label><input id="hiAt" class="t" type="time" value="${esc(now)}" style="max-width:140px">
    <label class="f">Brought in by</label>
    <div class="seg" id="hiF" data-f="housekeeper"><button type="button" data-f="housekeeper" class="on">The housekeeper</button><button type="button" data-f="driver">The driver</button></div>
    <div id="hiDrv" class="hidden"><label class="f" for="hiDrvN">Driver's name</label><input id="hiDrvN" class="t" maxlength="40"></div>
    <label class="f" for="hiBags">Number of bags</label><input id="hiBags" class="t" type="number" inputmode="numeric" min="0" max="30" placeholder="0" style="max-width:120px">
    <label class="f" for="hiNote">Note (optional)</label><input id="hiNote" class="t" maxlength="200">
    <p id="hiErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="hiBack">Back</button><button class="btn gold" id="hiSave">Save — count later</button></div>`, (s) => {
    const g = (id) => s.querySelector("#" + id);
    g("hiK").querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { g("hiK").dataset.kind = b.dataset.k; g("hiK").querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("on", x === b)); }));
    g("hiF").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { g("hiF").dataset.f = b.dataset.f; g("hiF").querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("on", x === b)); g("hiDrv").classList.toggle("hidden", b.dataset.f !== "driver"); }));
    g("hiBack").onclick = back;
    g("hiSave").onclick = async () => {
      g("hiSave").disabled = true;
      try {
        let last;
        for (const sh of list) last = (await api(`sheets/${sh.id}/received`, { method: "POST", body: { returnKind: g("hiK").dataset.kind, receivedHM: g("hiAt").value, from: g("hiF").dataset.f, driver: g("hiDrvN").value, bags: list.indexOf(sh) ? 0 : +g("hiBags").value || 0, note: g("hiNote").value } })).sheet;
        toast("Noted — count it when you can");
        linen.sheets = null; linen.older = null; $("#sheet").classList.add("hidden");
        render();
      } catch (e) { g("hiErr").textContent = e.message; g("hiSave").disabled = false; }
    };
  });
}

function stillOutRows(sheets, todayStr) {
  const T = lnTimes(), now = nowCT(), groups = {};
  const waiting = new Set(sheets.filter((s) => pendingIn(s).length).map((s) => s.date + "|" + s.housekeeper));
  for (const s of sheets) { if (s.approved || waiting.has(s.date + "|" + s.housekeeper)) continue; (groups[s.date + "|" + s.housekeeper] = groups[s.date + "|" + s.housekeeper] || []).push(s); }
  const rows = [];
  for (const list of Object.values(groups)) {
    const t = {}; for (const s of list) for (const [k, v] of Object.entries(lnTotals(s).unexplained)) t[k] = (t[k] || 0) + v;
    const out = Object.fromEntries(Object.entries(t).filter(([, v]) => v > 0)), n = lnSum(out);
    if (!n) continue;
    const r = lnRecon(list), date = list[0].date, earlier = date < todayStr;
    const level = earlier ? 3 : now > T.turndownBy ? 3 : r.co.stillN && now > T.checkoutBy ? 2 : 1;
    const label = earlier ? `Not returned since ${date}` : level === 3 ? `Overdue (after ${T.turndownBy})` : level === 2 ? `Checkout linen overdue (${r.co.stillN} after ${T.checkoutBy})` : "Out — not due yet";
    const last = list.flatMap((s) => s.returns || []).filter((e) => e.shortReason).sort((a, b) => a.at - b.at).pop();
    rows.push({ list, name: list[0].hkName, date, out, n, level, label, why: last });
  }
  return rows.sort((a, b) => b.level - a.level || b.n - a.n);
}
function stillOutPanel(rows) {
  if (!rows.length) return `<div class="card outpanel ok"><b>Linen still out:</b> none — every housekeeper has returned her linen ✓</div>`;
  const bad = rows.filter((r) => r.level >= 2).length;
  return `<div class="card outpanel"><div class="mhead"><b>Linen still out · ${rows.length} housekeeper${rows.length === 1 ? "" : "s"}${bad ? ` · <span class="neg">${bad} overdue</span>` : ""}</b></div>
    ${rows.map((r, i) => `<div class="outrow lv${r.level}" data-out="${i}"><div><b>${esc(r.name)}</b> · ${r.list.map((s) => esc(s.building)).join(" + ")}
        <div class="small-note">${esc(typesText(r.out))}${r.why ? ` · <span class="why">${esc(r.why.shortReason)}${r.why.shortNote ? " — " + esc(r.why.shortNote) : ""}</span>` : ""}</div></div>
      <div class="outlbl">${r.n} out<br><span>${esc(r.label)}</span><br><button class="btn light small hinbtn" data-hin="${i}">Handed in</button></div></div>`).join("")}</div>`;
}
function wireStillOut(root, rows) {
  root.querySelectorAll("[data-hin]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const r = rows[+b.dataset.hin]; lnReceivedForm(r.list, () => $("#sheet").classList.add("hidden")); }));
  root.querySelectorAll("[data-out]").forEach((el) => (el.onclick = () => {
    const r = rows[+el.dataset.out];
    if (r.list.length === 1) return lnDetail(r.list[0]);
    openSheet(`<h2>${esc(r.name)}</h2><p class="muted">${esc(r.date)}</p>${r.list.map((s) => `<button class="btn light block" data-open="${s.id}" style="margin:6px 0">${esc(s.building)} · ${esc(s.ref)}</button>`).join("")}
      <button class="btn light block" data-close>Close</button>`, (sh) => sh.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => lnDetail(r.list.find((x) => x.id === b.dataset.open)))));
  }));
}
// unapproved sheets from the last 7 days before today (linen never returned)
async function olderOpen() {
  const t = linen.cfg.today;
  if (linen.older && linen.older.today === t && Date.now() - linen.older.at < 120000) return linen.older.list;
  const from = new Date(Date.parse(t) - 7 * 864e5).toISOString().slice(0, 10), to = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  try { const r = await api(`sheets?from=${from}&to=${to}`); linen.older = { today: t, at: Date.now(), list: r.sheets.filter((s) => !s.approved) }; }
  catch { linen.older = { today: t, at: Date.now(), list: [] }; }
  return linen.older.list;
}

// the latest reason given for linen not coming back, for one kind of return
const whyText = (list, kind) => {
  const e = list.flatMap((sh) => sh.returns || []).filter((x) => x.returnKind === kind && x.shortReason).sort((a, b) => a.at - b.at).pop();
  return e ? `<div class="why">Reason: <b>${esc(e.shortReason)}</b>${e.shortNote ? ` — ${esc(e.shortNote)}` : ""}</div>` : "";
};
async function renderRecon() {
  const app = $("#app");
  if (!linen.sheets || linen.sheets.date !== linen.date) {
    app.innerHTML = `<p class="muted center pad">Loading…</p>`;
    try { const r = await api(`sheets?date=${linen.date}`); linen.sheets = { date: linen.date, list: r.sheets }; }
    catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  }
  const T = lnTimes(), isToday = linen.date === linen.cfg.today, now = nowCT();
  const past = (hm) => !isToday || now > hm;
  // one entry per housekeeper; someone in more than one building is shown separately, with her buildings added together
  const byHk = {};
  for (const s of linen.sheets.list) (byHk[s.housekeeper] = byHk[s.housekeeper] || []).push(s);
  const people = Object.values(byHk).map((list) => ({ name: list[0].hkName, list, multi: list.length > 1, r: lnRecon(list) }))
    .filter((p) => !linen.building || p.list.some((s) => s.building === linen.building));
  const single = people.filter((p) => !p.multi), multi = people.filter((p) => p.multi);
  const where = (p) => p.list.map((s) => esc(s.building)).join(" + ");
  const coRows = (list) => list.filter((p) => p.r.co.outN).sort((a, b) => b.r.co.notBackN - a.r.co.notBackN).map((p) => `<tr data-hk="${p.list[0].id}">
      <td>${esc(p.name)}</td><td>${where(p)}</td><td>${p.r.co.outN}</td><td>${p.r.co.byDueN}</td>
      <td class="${p.r.co.notBackN ? (past(T.checkoutBy) ? "neg" : "") : "pos"}">${p.r.co.notBackN || "✓"}</td>
      <td class="small-note">${esc(typesText(p.r.co.notBack))}${p.r.co.notBackN && p.r.co.stillN < p.r.co.notBackN ? ` <span class="muted">(now ${p.r.co.stillN} still out)</span>` : ""}${whyText(p.list, "checkout")}</td></tr>`).join("");
  const tdRows = (list) => list.filter((p) => p.r.td.outN || p.r.td.carryN).sort((a, b) => b.r.td.notBackN - a.r.td.notBackN).map((p) => `<tr data-hk="${p.list[0].id}">
      <td>${esc(p.name)}</td><td>${where(p)}</td><td>${p.r.td.outN}</td><td>${p.r.td.carryN || ""}</td><td>${p.r.td.byDueN}</td><td>${p.r.missingN || ""}</td>
      <td class="${p.r.td.notBackN ? (past(T.turndownBy) ? "neg" : "") : "pos"}">${p.r.td.notBackN || "✓"}</td>
      <td class="small-note">${esc(typesText(p.r.td.notBack))}${whyText(p.list, "stay")}</td></tr>`).join("");
  const coHead = `<thead><tr><th>Housekeeper</th><th>Building</th><th>Out (checkout slips)</th><th>Back by ${T.checkoutBy}</th><th>Not back</th><th>Which</th></tr></thead>`;
  const tdHead = `<thead><tr><th>Housekeeper</th><th>Building</th><th>Out (stay-over slips)</th><th>From morning</th><th>Back by ${T.turndownBy}</th><th>Missing reported</th><th>Not back</th><th>Which</th></tr></thead>`;
  const tbl = (head, rows, empty) => rows ? `<div class="tablewrap"><table class="lntable recon">${head}<tbody>${rows}</tbody></table></div>` : `<p class="muted">${empty}</p>`;
  const sum = (list, f) => list.reduce((a, p) => a + f(p), 0);
  const coShort = single.filter((p) => p.r.co.notBackN), tdShort = single.filter((p) => p.r.td.notBackN);
  const multiShort = multi.filter((p) => p.r.co.notBackN || p.r.td.notBackN);
  const noKind = linen.sheets.list.filter((s) => s.returns.some((e) => !e.correction && !e.returnKind)).length;
  const rcPool = [...(isToday ? (await olderOpen()) : []), ...linen.sheets.list].filter((s) => !linen.building || s.building === linen.building);
  const outRows = stillOutRows(rcPool, linen.cfg.today), waitRows = waitingCountRows(rcPool);
  app.innerHTML = `<div class="filters">
      <input type="date" id="rcDate" class="t" value="${esc(linen.date)}" style="max-width:170px">
      <select id="rcB"><option value="">All buildings</option>${linen.cfg.buildings.map((b) => `<option ${linen.building === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></div>
    <div class="tiles">
      <div class="tile ${coShort.length && past(T.checkoutBy) ? "bad" : ""}"><b>${sum(coShort, (p) => p.r.co.notBackN)}</b><span>Checkout linen not back by ${T.checkoutBy} · ${coShort.length} housekeeper${coShort.length === 1 ? "" : "s"}</span></div>
      <div class="tile ${tdShort.length && past(T.turndownBy) ? "bad" : ""}"><b>${sum(tdShort, (p) => p.r.td.notBackN)}</b><span>Turndown + morning linen not back by ${T.turndownBy} · ${tdShort.length} housekeeper${tdShort.length === 1 ? "" : "s"}</span></div>
      <div class="tile ${multiShort.length ? "bad" : ""}"><b>${multi.length}</b><span>In more than one building${multiShort.length ? ` · ${multiShort.length} short` : ""}</span></div>
    </div>
    ${isToday && now <= T.checkoutBy ? `<p class="warnline amber">It is ${now} — the checkout check is at ${T.checkoutBy}. Figures so far.</p>` : isToday && now <= T.turndownBy ? `<p class="warnline amber">It is ${now} — the turndown check is at ${T.turndownBy}. Turndown figures so far.</p>` : ""}
    ${noKind ? `<p class="muted small-note">${noKind} sheet${noKind === 1 ? " has returns" : "s have returns"} recorded before checkout/turndown returns were added — those are only in the day's Unexplained on Daily sheets.</p>` : ""}
    ${waitingCountPanel(waitRows)}
    ${stillOutPanel(outRows)}
    <h3>Checkouts — linen not back by ${T.checkoutBy}</h3>
    ${tbl(coHead, coRows(single), "No checkout slips on this day.")}
    <h3>Turndowns — linen not back by ${T.turndownBy} (including checkout linen still out)</h3>
    ${tbl(tdHead, tdRows(single), "No stay-over slips on this day.")}
    <h3>Works in more than one building</h3>
    <p class="muted small-note" style="margin-top:-4px">Her buildings are added together, so linen she moved from one building to another does not show as short. Open each building's sheet to check where it went.</p>
    ${multi.length ? `<h4>Checkouts</h4>${tbl(coHead, coRows(multi), "No checkout slips.")}<h4>Turndowns</h4>${tbl(tdHead, tdRows(multi), "No stay-over slips.")}` : `<p class="muted">Nobody worked in more than one building on this day.</p>`}
    <button class="btn light" onclick="window.print()" style="margin-top:12px">Print / save as PDF</button>`;
  wireStillOut(app, outRows);
  wireWaitingCount(app, waitRows);
  $("#rcDate").onchange = (e) => { if (e.target.value) { linen.date = e.target.value; renderRecon(); } };
  $("#rcB").onchange = (e) => { linen.building = e.target.value; renderRecon(); };
  app.querySelectorAll("[data-hk]").forEach((tr) => (tr.onclick = () => {
    const p = people.find((x) => x.list[0].id === tr.dataset.hk);
    if (!p.multi) return lnDetail(p.list[0]);
    openSheet(`<h2>${esc(p.name)}</h2><p class="muted">Sheets on ${esc(linen.date)}</p>${p.list.map((s) => `<button class="btn light block" data-open="${s.id}" style="margin:6px 0">${esc(s.building)} · ${esc(s.ref)}</button>`).join("")}
      <button class="btn light block" data-close>Close</button>`, (s) => s.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => lnDetail(p.list.find((x) => x.id === b.dataset.open)))));
  }));
}

// ---------- daily stock take: count the four areas, compare with yesterday ± movements
const stock = { date: null, data: null };
async function renderStock(force) {
  const app = $("#app");
  stock.date = stock.date || linen.cfg.today;
  if (force || !stock.data || stock.data.day.date !== stock.date) {
    app.innerHTML = `<p class="muted center pad">Loading the stock take…</p>`;
    try { stock.data = await api("stock/" + stock.date); } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  }
  const { day, recon: r, areas } = stock.data, mgr = state.user.role === "manager";
  const isToday = stock.date === stock.data.today;
  const done = areas.filter((a) => day.areas[a.id]).length;
  const sumO = (o) => lnSum(o || {});
  const areaTotal = (a) => a.places.reduce((n, p) => n + sumO(day.areas[a.id]?.counts?.[p.id]), 0);
  const hm2 = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" });
  const ids = lnTypes().map((t) => t.id);
  const cell = (o, k, sign = "") => { const v = (o || {})[k] || 0; return v ? sign + v : "–"; };
  const dval = (k) => (r.diff || {})[k] || 0;
  const lost = ids.reduce((a, k) => a + Math.min(0, dval(k)) * lnCost(k), 0);
  const status = day.finished ? `<span class="badge b-done">Finished by ${esc(day.finished.by)} at ${hm2(day.finished.at)}</span>`
    : done ? `<span class="badge b-in_progress">${done} of ${areas.length} areas counted</span>` : `<span class="badge b-waiting">Not started</span>`;
  const reconTable = r.opening
    ? `<p class="muted">This is the first stock take — it becomes the opening stock. From the next count on, the app compares each count with the one before.</p>`
    : `<p class="muted small-note" style="margin-top:-4px">Last count: ${esc(r.prevDate)} at ${hm2(r.prevAt)}. Issued and returned come from the housekeepers' sheets in between.${day.finished ? "" : " <b>Not finished yet — figures so far.</b>"}</p>
      <div class="tablewrap"><table class="lntable stocktbl"><thead><tr><th>Linen</th><th>Last count</th><th>+ New stock</th><th>− Written off</th><th>− Issued</th><th>+ Returned</th><th>= Expected</th><th>Counted</th><th>Difference</th></tr></thead>
      <tbody>${ids.map((k) => `<tr><td>${esc(lnName(k))}</td><td>${cell(r.before, k)}</td><td>${cell(r.newStock, k, "+")}</td><td>${cell(r.writtenOff, k, "−")}</td><td>${cell(r.issued, k, "−")}</td><td>${cell(r.returned, k, "+")}</td>
        <td><b>${r.expected[k] || 0}</b></td><td><b>${r.counted[k] || 0}</b></td><td class="${dval(k) < 0 ? "neg" : dval(k) > 0 ? "pos" : ""}"><b>${dval(k) > 0 ? "+" : ""}${dval(k)}</b></td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td><td>${sumO(r.before)}</td><td>${sumO(r.newStock)}</td><td>${sumO(r.writtenOff)}</td><td>${sumO(r.issued)}</td><td>${sumO(r.returned)}</td><td>${sumO(r.expected)}</td><td>${sumO(r.counted)}</td><td>${sumO(r.diff) > 0 ? "+" : ""}${sumO(r.diff)}</td></tr></tfoot></table></div>
      ${lost ? `<p class="warnline red">Short against expected: ${rand(-lost)} at replacement cost.</p>` : ""}`;
  const movesHere = day.moves || [];
  app.innerHTML = `<div class="filters"><input type="date" id="skDate" class="t" value="${esc(stock.date)}" max="${esc(stock.data.today)}" style="max-width:170px"></div>
    <div class="badges" style="margin:4px 0 10px">${status}</div>
    <h3>1. Count the four areas</h3>
    <div class="skareas">${areas.map((a) => `<div class="card skarea ${day.areas[a.id] ? "done" : ""}">
      <div class="mhead"><div><b>${esc(a.name)}</b><div class="small-note muted">${esc(a.places.map((p) => p.name).join(" · "))}</div>
        ${day.areas[a.id] ? `<div class="small-note">${areaTotal(a)} pieces · counted by ${esc(day.areas[a.id].by)} at ${hm2(day.areas[a.id].at)}</div>` : ""}</div>
      ${day.finished ? "" : `<button class="btn ${day.areas[a.id] ? "light" : "gold"} small" data-count="${a.id}">${day.areas[a.id] ? "Recount" : "Count"}</button>`}</div></div>`).join("")}</div>
    ${day.finished ? (mgr ? `<button class="btn light" id="skReopen">Reopen (manager)</button>` : "")
      : `<button class="btn green block" id="skFinish" ${done < areas.length ? "disabled" : ""} style="margin:10px 0">Finish stock take${done < areas.length ? ` (${areas.length - done} area${areas.length - done === 1 ? "" : "s"} still to count)` : ""}</button>`}
    <h3>2. New stock and write-offs</h3>
    ${isToday ? `<div class="row"><button class="btn" id="skIn">+ New stock into laundry</button><button class="btn light" id="skOut">− Write off (stolen, rejected …)</button></div>` : ""}
    ${movesHere.length ? movesHere.map((m) => `<div class="mline ${m.voided ? "voided" : ""}"><span><b>${m.kind === "in" ? "+ New stock" : "− Written off"}</b> · ${esc(m.reason)} · ${esc(typesText(m.items))}${m.note ? ` <span class="muted">(${esc(m.note)})</span>` : ""}
        <span class="small-note muted">· ${esc(m.by)} ${hm2(m.at)}</span>${m.voided ? ` <span class="badge b-out">Cancelled: ${esc(m.voided.note)}</span>` : ""}</span>
        ${mgr && !m.voided ? `<button class="btn light small" data-void="${m.id}">Cancel</button>` : ""}</div>`).join("") : `<p class="muted">None recorded on this day.</p>`}
    <h3>3. Compared with the last count</h3>
    ${reconTable}
    <details class="hist" style="margin-top:10px"><summary>Count per area</summary>
      <div class="tablewrap"><table class="lntable"><thead><tr><th>Linen</th>${areas.map((a) => `<th>${esc(a.name)}</th>`).join("")}<th>Total</th></tr></thead>
      <tbody>${ids.map((k) => `<tr><td>${esc(lnName(k))}</td>${areas.map((a) => `<td>${a.places.reduce((n, p) => n + ((day.areas[a.id]?.counts?.[p.id] || {})[k] || 0), 0) || "–"}</td>`).join("")}<td><b>${r.counted[k] || 0}</b></td></tr>`).join("")}</tbody></table></div>
      ${areas.map((a) => day.areas[a.id] ? `<div class="small-note" style="margin:4px 0"><b>${esc(a.name)}:</b> ${a.places.map((p) => `${esc(p.name)} — ${esc(typesText(day.areas[a.id].counts[p.id] || {})) || "none"}`).join("; ")}</div>` : "").join("")}</details>
    <details class="hist" id="skHist"><summary>Last 31 days</summary><div id="skHistBody" class="muted">Loading…</div></details>
    <button class="btn light" onclick="window.print()" style="margin-top:12px">Print / save as PDF</button>`;
  $("#skDate").onchange = (e) => { if (e.target.value) { stock.date = e.target.value; renderStock(); } };
  const post = async (action, b) => { stock.data = await api(`stock/${stock.date}/${action}`, { method: "POST", body: b }); $("#sheet").classList.add("hidden"); renderStock(); };
  app.querySelectorAll("[data-count]").forEach((b) => (b.onclick = () => stockCountForm(areas.find((a) => a.id === b.dataset.count), day, post)));
  if ($("#skFinish")) $("#skFinish").onclick = () => post("finish", {}).then(() => toast("Stock take finished")).catch((e) => toast(e.message));
  if ($("#skReopen")) $("#skReopen").onclick = () => { const note = prompt("Why is the stock take reopened?"); if (note) post("reopen", { note }).catch((e) => toast(e.message)); };
  if ($("#skIn")) $("#skIn").onclick = () => stockMoveForm("in", post);
  if ($("#skOut")) $("#skOut").onclick = () => stockMoveForm("out", post);
  app.querySelectorAll("[data-void]").forEach((b) => (b.onclick = () => { const note = prompt("Why is it cancelled?"); if (note) post("void", { id: b.dataset.void, note }).then(() => toast("Cancelled")).catch((e) => toast(e.message)); }));
  $("#skHist").ontoggle = async () => {
    if (!$("#skHist").open || $("#skHist").dataset.loaded) return;
    try {
      const h = (await api("stock/history")).history; $("#skHist").dataset.loaded = 1;
      $("#skHistBody").innerHTML = h.length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th>Date</th><th>Counted</th><th>Difference</th><th>Value</th><th>Which</th></tr></thead><tbody>${h.map((x) => {
        const d = x.diff ? lnSum(x.diff) : 0, v = x.diff ? Object.entries(x.diff).reduce((a, [k, n]) => a + Math.min(0, n) * lnCost(k), 0) : 0;
        return `<tr><td>${esc(x.date)}</td><td>${lnSum(x.counted)}</td><td class="${d < 0 ? "neg" : ""}">${x.opening ? "opening" : (d > 0 ? "+" : "") + d}</td><td>${v ? rand(-v) : "–"}</td><td class="small-note">${x.diff ? esc(Object.entries(x.diff).filter(([, n]) => n).map(([k, n]) => `${n > 0 ? "+" : ""}${n} ${lnName(k).toLowerCase()}`).join(", ")) : ""}</td></tr>`; }).join("")}</tbody></table></div>` : "No finished stock takes yet.";
    } catch (e) { $("#skHistBody").textContent = e.message; }
  };
}
function stockCountForm(a, day, post) {
  const have = day.areas[a.id]?.counts || {};
  openSheet(`<h2>Count · ${esc(a.name)}</h2><p class="muted">Count every piece in this area, place by place. Leave empty for none.</p>
    ${a.places.map((p) => `<h3>${esc(p.name)}</h3>${qtyGrid("sk_" + p.id, have[p.id] || {})}`).join("")}
    <p id="skErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn gold" id="skSave">Save count</button></div>`, (s) => {
    s.querySelector("#skSave").onclick = () => {
      const counts = Object.fromEntries(a.places.map((p) => [p.id, readGrid(s, "sk_" + p.id)]));
      post("area", { area: a.id, counts }).then(() => toast(a.name + " saved")).catch((e) => (s.querySelector("#skErr").textContent = e.message));
    };
  });
}
function stockMoveForm(kind, post) {
  const reasons = kind === "in" ? stock.data.inReasons : stock.data.outReasons;
  openSheet(`<h2>${kind === "in" ? "New stock into the laundry" : "Write off stock"}</h2>
    <p class="muted">${kind === "in" ? "Linen added to the laundry's stock (new linen, back from repair …)." : "Linen that leaves the stock for good: stolen, rejected and thrown out, worn out."}</p>
    <label class="f" for="mvR">Reason</label><select id="mvR" class="t">${reasons.map((x) => `<option>${esc(x)}</option>`).join("")}</select>
    <label class="f">How many</label>${qtyGrid("mv")}
    <label class="f" for="mvN">Note${kind === "out" ? " (e.g. which building, who reported it)" : " (e.g. supplier, invoice number)"}</label><input id="mvN" class="t" maxlength="200">
    <p id="mvErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn ${kind === "in" ? "gold" : "green"}" id="mvSave">Save</button></div>`, (s) => {
    s.querySelector("#mvSave").onclick = () => post("move", { kind, reason: s.querySelector("#mvR").value, items: readGrid(s, "mv"), note: s.querySelector("#mvN").value })
      .then(() => toast("Saved")).catch((e) => (s.querySelector("#mvErr").textContent = e.message));
  });
}

// before issuing: warn if today's store room has not been counted yet (it does not stop the issue)
async function storeWarn(s) {
  try {
    const r = await api(`stock/${linen.cfg.today}?check=store`);
    if (r.storeCounted || !s.isConnected) return;
    const panel = s.querySelector(".panel"), h = panel && panel.querySelector("h2");
    if (h) h.insertAdjacentHTML("afterend", `<p class="warnline red"><b>Store room not counted yet</b> — count it in Stock take before issuing linen, so today's stock take is right.</p>`);
  } catch { /* no warning if the check fails */ }
}

async function renderLinen() {
  const app = $("#app");
  if (!linen.cfg) {  // (loaded at login)
    app.innerHTML = `<p class="muted center pad">Loading linen…</p>`;
    try { linen.cfg = await api("config"); } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    linen.date = linen.date || linen.cfg.today;
    linen.month = linen.month || linen.cfg.today.slice(0, 7);
  }
  const head = "";

  if (!linen.sheets || linen.sheets.date !== linen.date) {
    app.innerHTML = head + `<p class="muted center pad">Loading…</p>`;
    wireLinenHead();
    try { const r = await api(`sheets?date=${linen.date}`); linen.sheets = { date: linen.date, list: r.sheets }; }
    catch (e) { app.innerHTML = head + `<div class="empty">${esc(e.message)}</div>`; wireLinenHead(); return; }
  }
  const list = linen.sheets.list.filter((s) => !linen.building || s.building === linen.building);
  const tot = { issued: 0, back: 0, missing: 0, unexplained: 0 };
  for (const s of list) {
    const t = lnTotals(s);
    tot.issued += lnSum(t.issued); tot.back += lnSum(t.dirty) + lnSum(t.clean); tot.missing += lnSum(t.missing);
    if (s.returns.length) tot.unexplained += Math.max(0, lnSum(t.unexplained));
  }
  const out = list.filter((s) => !s.returns.length).length;
  const isToday = linen.date === linen.cfg.today;
  const pool = [...(isToday ? (await olderOpen()) : []), ...list].filter((s) => !linen.building || s.building === linen.building);
  const outRows = stillOutRows(pool, linen.cfg.today), waitRows = waitingCountRows(pool);
  const bList = await loadBaskets(linen.date);
  const lateN = list.filter((s) => lnTotals(s).lateSlips).length;
  const slipOff = list.filter((s) => { const t = lnTotals(s); return Object.keys(t.slipDiff).length || Object.keys(t.backDiff).length || t.noSlip; }).length;
  app.innerHTML = `${head}
    <div class="filters">
      <input type="date" id="lnDate" class="t" value="${esc(linen.date)}" style="max-width:170px">
      <select id="lnB"><option value="">All buildings</option>${linen.cfg.buildings.map((b) => `<option ${linen.building === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
    </div>
    <div class="tiles">
      <div class="tile"><b>${tot.issued}</b><span>Issued</span></div>
      <div class="tile"><b>${tot.back}</b><span>Counted back</span></div>
      <div class="tile"><b>${tot.missing}</b><span>Reported missing</span></div>
      <div class="tile ${tot.unexplained ? "bad" : ""}"><b>${tot.unexplained}</b><span>Unexplained</span></div>
    </div>
    ${lateN ? `<p class="warnline red" style="margin:4px 0 8px">${lateN} housekeeper${lateN === 1 ? "'s checkout slip was" : "s' checkout slips were"} late (after ${esc((linen.cfg.slipTimes || {}).checkoutBy || "11:30")}).</p>` : ""}
    ${slipOff ? `<p class="warnline amber" style="margin:4px 0 8px">${slipOff} sheet${slipOff === 1 ? "" : "s"} where the count is not the same as her slip (issued or returned), or there was no slip. Open ${slipOff === 1 ? "it" : "them"} to check.</p>` : ""}
    ${waitingCountPanel(waitRows)}
    ${stillOutPanel(outRows)}
    ${basketLine(bList, isToday)}
    ${waitingSlips(linen.sheets.list)}
    <button class="btn gold block" id="lnIssue" style="margin:8px 0 14px">+ Issue linen from a paper slip</button>
    ${list.length ? list.map((s) => `<div class="card lncard" data-ln="${s.id}">
        <div class="head"><div><div class="where">${esc(s.hkName)}</div><div class="what">${esc(s.building)}${s.apartments ? ` · ${s.apartments} apartments` : ""}</div></div>
        <div class="muted" style="font-size:13px">${esc(s.ref)}</div></div>
        <div class="badges">${lnStatus(s)}</div></div>`).join("")
      : `<div class="empty">No linen issued${linen.building ? " for " + esc(linen.building) : ""} on this day yet.</div>`}`;
  wireLinenHead();
  $("#lnDate").onchange = (e) => { if (e.target.value) { linen.date = e.target.value; renderLinen(); } };
  $("#lnB").onchange = (e) => { linen.building = e.target.value; renderLinen(); };
  $("#lnIssue").onclick = () => lnIssueForm();
  wireWaiting($("#app"), linen.sheets.list);
  wireStillOut($("#app"), outRows);
  wireWaitingCount($("#app"), waitRows);
  if ($("#goClean")) $("#goClean").onclick = () => { state.tab = "clean"; render(); window.scrollTo(0, 0); };
  clearInterval(linen.timer);
  if (linen.date === linen.cfg.today) linen.timer = setInterval(() => { // new slips from phones appear by themselves
    if (state.tab === "day" && $("#sheet").classList.contains("hidden") && state.user) { linen.sheets = null; renderLinen(); }
  }, 60000);
  document.querySelectorAll("[data-ln]").forEach((c) => (c.onclick = () => lnDetail(linen.sheets.list.find((s) => s.id === c.dataset.ln))));
}

function wireLinenHead() {}

// a grid of number boxes, one per linen type
function qtyGrid(prefix, values = {}, signed = false) {
  return `<div class="qgrid">${lnTypes().map((t) => `<label class="qrow"><span>${esc(t.name)}</span>
    <input type="number" inputmode="numeric" ${signed ? "" : 'min="0"'} max="999" step="1" class="t q" id="${prefix}_${t.id}" value="${values[t.id] || ""}" placeholder="0"></label>`).join("")}</div>`;
}
const readGrid = (root, prefix) => Object.fromEntries(lnTypes().map((t) => [t.id, +(root.querySelector(`#${prefix}_${t.id}`).value || 0)]));
async function compressPhoto(file, label) {
  const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  if (label) { // her name, building, slip and time printed on the photo itself
    const fs = Math.max(16, Math.round(c.width / 30)), pad = Math.round(fs * 0.5);
    ctx.font = `bold ${fs}px system-ui, sans-serif`;
    const lines = []; let line = "";
    for (const w of label.split(" ")) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > c.width - pad * 2 && line) { lines.push(line); line = w; } else line = t; }
    lines.push(line);
    const h = lines.length * fs * 1.25 + pad * 2;
    ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.fillRect(0, c.height - h, c.width, h);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "top";
    lines.forEach((l, i) => ctx.fillText(l, pad, c.height - h + pad + i * fs * 1.25));
  }
  return c.toDataURL("image/jpeg", 0.75);
}
const photoUrl = (key) => `/api/photos/${encodeURIComponent(key)}?t=${encodeURIComponent(state.token)}`;
const showPhoto = (key, back, title) => openSheet(`<h2>${esc(title || "Her slip")}</h2><img class="full" src="${photoUrl(key)}" alt="Slip photo">
  <button class="btn light block" id="phBack" style="margin-top:12px">Back</button>`, (s) => (s.querySelector("#phBack").onclick = back));

// issuing: photo of her slip, what the slip asks for, and what is actually handed over
function photoField(p, title, btn = "Take photo of slip") {
  return `<label class="f">${title}</label>
    <div class="slipbox"><label class="btn light" for="${p}Cam">📷 ${btn}</label>
      <input id="${p}Cam" type="file" accept="image/*" capture="environment" class="hidden">
      <img id="${p}Img" class="slipthumb hidden" alt="">
      <span id="${p}Ph" class="muted small-note"></span></div>
    <label class="small-note"><input type="checkbox" id="${p}No"> No slip today (it will be flagged for the manager)</label>`;
}
// label(): text to stamp on the slip photo (her name etc.); return null to stop if no housekeeper is chosen yet
const stampTime = () => new Date().toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" });
function wirePhoto(s, p, after, label) {
  const st = { photo: null };
  const g = (id) => s.querySelector("#" + p + id);
  g("Cam").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const lbl = label ? label() : undefined;
    if (label && !lbl) { g("Ph").textContent = "Choose the housekeeper first, then take the photo"; e.target.value = ""; return; }
    g("Ph").textContent = "Saving photo…";
    try {
      // fingerprint of the photo file: the same photo used twice is caught
      st.hash = null;
      try { const buf = await f.arrayBuffer(); st.hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join(""); } catch {}
      const dataUrl = await compressPhoto(f, lbl);
      const r = await api("photos", { method: "POST", body: { dataUrl } });
      st.photo = r.key; g("Img").src = dataUrl; g("Img").classList.remove("hidden"); g("Ph").textContent = "Photo saved ✓"; g("No").checked = false;
    } catch (er) { g("Ph").textContent = er.message; }
    after && after();
  };
  return () => ({ slipPhoto: st.photo, slipHash: st.photo ? st.hash : null, noSlip: g("No").checked, has: !!st.photo });
}
const SLIPK = { checkout: "Checkout slip", stay: "Stay-over slip" };
function issueFields(p, kind) {
  const t = linen.cfg.slipTimes || { checkoutBy: "11:30", stayFrom: "15:30" };
  return `<label class="f">Which slip is it?</label>
    <div class="seg slipkind" id="${p}Kind" data-kind="${kind || ""}">
      <button type="button" data-k="checkout" class="${kind === "checkout" ? "on" : ""}">Checkout slip<small>due by ${esc(t.checkoutBy)}</small></button>
      <button type="button" data-k="stay" class="${kind === "stay" ? "on" : ""}">Stay-over slip<small>linen from ${esc(t.stayFrom)}</small></button></div>
    <p id="${p}KindNote" class="warnline red hidden" style="margin-top:6px"></p>
    ${photoField(p, "1. Photo of her slip")}
    <label class="f">2. Count it: what the slip asks for, and what you hand over</label>
    <div class="slipgrid"><div class="sg-h"><span></span><span>On her slip</span><span>Handed over</span></div>
      ${lnTypes().map((t) => `<div class="sg-r" id="${p}R_${t.id}"><span>${esc(t.name)}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="${p}Q_${t.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="${p}I_${t.id}" placeholder="0"></div>`).join("")}</div>
    <p class="muted small-note" style="margin-top:6px">Count the linen as you hand it over and type your own count — do not copy the slip.</p>
    <p id="${p}Diff" class="warnline amber hidden" style="margin-top:8px"></p>`;
}
function wireIssueFields(s, p, who) {
  const g = (id) => s.querySelector("#" + p + id);
  let photo = () => ({ has: false });
  const check = () => {
    const diffs = [];
    for (const t of lnTypes()) {
      const q = +(g("Q_" + t.id).value || 0), i = +(g("I_" + t.id).value || 0);
      const off = (photo().has || q) && q !== i;
      g("R_" + t.id).classList.toggle("off", !!off);
      if (off) diffs.push(`${t.name}: slip ${q}, handed over ${i}`);
    }
    g("Diff").classList.toggle("hidden", !diffs.length);
    g("Diff").innerHTML = diffs.length ? `<b>Not the same as her slip:</b><br>${diffs.map(esc).join("<br>")}<br><span class="small-note">If that is right (e.g. not enough stock), add a note. It will be flagged for the manager.</span>` : "";
  };
  s.querySelectorAll(".slipgrid input").forEach((x) => (x.oninput = check));
  photo = wirePhoto(s, p, check, () => {
    const w = who(); if (!w) return null;
    const k = s.querySelector("#" + p + "Kind").dataset.kind;
    return `${w.name} · ${w.building || "?"} · ${k === "checkout" ? "Checkout slip" : k === "stay" ? "Stay-over slip" : "Slip"} · ${stampTime()}`;
  });
  // checkout or stay-over slip; warn straight away if a checkout slip is late
  const kindBox = g("Kind"), times = linen.cfg.slipTimes || { checkoutBy: "11:30", stayFrom: "15:30" };
  const nowHM = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" });
  const kindNote = () => {
    const k = kindBox.dataset.kind, t = nowHM(), n = g("KindNote");
    const msg = k === "checkout" && t > times.checkoutBy ? `It is ${t} — this checkout slip is late (due by ${times.checkoutBy}). It will be marked late.`
      : k === "stay" && t < times.stayFrom ? `It is ${t} — stay-over linen is normally only handed out from ${times.stayFrom}.` : "";
    n.textContent = msg; n.classList.toggle("hidden", !msg); n.className = "warnline " + (k === "checkout" ? "red" : "amber") + (msg ? "" : " hidden");
  };
  kindBox.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => {
    kindBox.dataset.kind = b.dataset.k;
    kindBox.querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("on", x === b));
    kindNote();
  }));
  kindNote();
  return () => ({
    slipKind: kindBox.dataset.kind || null,
    slipPhoto: photo().slipPhoto, slipHash: photo().slipHash, noSlip: photo().noSlip,
    requested: Object.fromEntries(lnTypes().map((t) => [t.id, +(g("Q_" + t.id).value || 0)])),
    items: Object.fromEntries(lnTypes().map((t) => [t.id, +(g("I_" + t.id).value || 0)])),
  });
}

const lnSaved = (sheet) => {
  linen.older = null; // an older sheet may have changed
  const i = linen.sheets.list.findIndex((s) => s.id === sheet.id);
  if (i >= 0) linen.sheets.list[i] = sheet; else linen.sheets.list.push(sheet);
};

function lnIssueForm() {
  const hks = linen.cfg.housekeepers.filter((h) => h.active);
  const NEW = "__new";
  openSheet(`<h2>Issue linen</h2>
    <label class="f" for="liHk">Housekeeper</label>
    <select id="liHk" class="t"><option value="">Choose…</option>${hks.map((h) => `<option value="${h.id}">${esc(h.name)}${h.building ? " · " + esc(h.building) : ""}</option>`).join("")}
      <option value="${NEW}">+ New housekeeper (not on the list)</option></select>
    <div id="liNewBox" class="hidden"><label class="f" for="liNew">New housekeeper's name and surname</label>
      <input id="liNew" class="t" maxlength="40" autocomplete="off">
      <p class="muted small-note">She is added to the list for next time. A manager can see who added her under Settings.</p></div>
    <label class="f" for="liB">Building</label>
    <select id="liB" class="t"><option value="">Choose…</option>${linen.cfg.buildings.map((b) => `<option>${esc(b)}</option>`).join("")}</select>
    ${issueFields("is", "checkout")}
    <label class="f" for="liNote">Note (optional)</label><input id="liNote" class="t" maxlength="200">
    <p id="liErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn gold" id="liSave">Issue</button></div>`, (s) => {
    storeWarn(s);
    const readIssue = wireIssueFields(s, "is", () => {
      const id = s.querySelector("#liHk").value, b = s.querySelector("#liB").value;
      const name = id === NEW ? s.querySelector("#liNew").value.trim() : (hks.find((h) => h.id === id) || {}).name;
      return name ? { name, building: b } : null;
    });
    const sel = s.querySelector("#liHk");
    const showNew = () => { s.querySelector("#liNewBox").classList.toggle("hidden", sel.value !== NEW); if (sel.value === NEW) s.querySelector("#liNew").focus(); };
    sel.onchange = () => {
      const h = hks.find((x) => x.id === sel.value);
      if (h && h.building) s.querySelector("#liB").value = h.building;
      showNew();
    };
    if (!hks.length) { sel.value = NEW; showNew(); }
    s.querySelector("#liSave").onclick = async () => {
      const btn = s.querySelector("#liSave"), errEl = s.querySelector("#liErr"); btn.disabled = true;
      try {
        let id = sel.value;
        const building = s.querySelector("#liB").value;
        if (id === NEW) {
          if (!building) throw new Error("Choose the building");
          const r = await api("housekeepers", { method: "POST", body: { name: s.querySelector("#liNew").value, building } });
          linen.cfg.housekeepers = r.housekeepers; id = r.housekeeper.id;
          // if the sheet fails below, she is already on the list — pick her next time
          sel.insertAdjacentHTML("afterbegin", `<option value="${id}">${esc(r.housekeeper.name)}</option>`); sel.value = id; showNew();
        }
        const r = await api("sheets", { method: "POST", body: { date: linen.date, housekeeper: id, building,
          ...readIssue(), note: s.querySelector("#liNote").value } });
        lnSaved(r.sheet); $("#sheet").classList.add("hidden"); toast(`Issued · ${r.sheet.ref}`); if (state.tab !== "day") { state.tab = "day"; render(); } else renderLinen();
      } catch (e) { errEl.textContent = e.message; btn.disabled = false; }
    };
  });
}

function lnDetail(sheet) {
  if (!sheet) return;
  const mgr = state.user.role === "manager";
  const t = lnTotals(sheet);
  const ids = lnTypes().map((x) => x.id).filter((id) => [t.issued, t.dirty, t.clean, t.missing, t.unexplained, t.requested, t.slipBack].some((o) => o[id]));
  const hasSlip = t.slips > 0;
  const hasBack = t.backSlips > 0;
  const slipPhotos = [...sheet.issues.filter((e) => e.slipPhoto).map((e, i) => ({ ...e, lbl: (e.slipKind ? SLIPK[e.slipKind] : i ? "Extra issue slip" : "Issue slip") + (e.late ? " · LATE" : "") })),
    ...sheet.returns.filter((e) => e.slipPhoto).map((e) => ({ ...e, lbl: (e.returnKind === "checkout" ? "Checkout return" : e.returnKind === "stay" ? "Turndown return" : "Return slip") + (e.lateBack ? " · LATE" : "") }))];
  const canEdit = !sheet.approved || mgr;
  const row = (id) => {
    const u = t.unexplained[id] || 0;
    const sd = t.slipDiff[id] || 0;
    return `<tr><td>${esc(lnName(id))}</td>${hasSlip ? `<td class="${sd ? "slipoff" : ""}">${t.requested[id] || 0}</td>` : ""}<td class="${sd ? "slipoff" : ""}">${t.issued[id] || 0}</td>${hasBack ? `<td class="${t.backDiff[id] ? "slipoff" : ""}">${t.slipBack[id] || 0}</td>` : ""}<td class="${t.backDiff[id] ? "slipoff" : ""}">${t.dirty[id] || 0}</td><td class="${t.backDiff[id] ? "slipoff" : ""}">${t.clean[id] || 0}</td><td>${t.missing[id] || 0}</td>
      <td class="${!sheet.returns.length ? "" : u > 0 ? "neg" : u < 0 ? "pos" : ""}">${sheet.returns.length ? u : "–"}</td></tr>`;
  };
  openSheet(`<h2>${esc(sheet.hkName)} · ${esc(sheet.ref)}</h2>
    <p class="muted" style="margin-top:-6px">${esc(sheet.building)} · ${esc(sheet.date)}${sheet.apartments ? ` · ${sheet.apartments} apartments` : ""}</p>
    <div class="badges">${lnStatus(sheet)}</div>
    ${reconBox(sheet)}
    <div class="tablewrap"><table class="lntable"><thead><tr><th>Linen</th>${hasSlip ? "<th>On slip</th>" : ""}<th>Issued</th>${hasBack ? "<th>Slip: returned</th>" : ""}<th>Dirty back</th><th>Clean back</th><th>Missing</th><th>Unexplained</th></tr></thead>
      <tbody>${ids.map(row).join("")}</tbody>
      <tfoot><tr><td>Total</td>${hasSlip ? `<td>${lnSum(t.requested)}</td>` : ""}<td>${lnSum(t.issued)}</td>${hasBack ? `<td>${lnSum(t.slipBack)}</td>` : ""}<td>${lnSum(t.dirty)}</td><td>${lnSum(t.clean)}</td><td>${lnSum(t.missing)}</td><td>${sheet.returns.length ? lnSum(t.unexplained) : "–"}</td></tr></tfoot></table></div>
    ${Object.keys(t.slipDiff).length ? `<p class="warnline amber">Handed over is not the same as her slip: ${Object.entries(t.slipDiff).map(([k, d]) => `${esc(lnName(k))} ${d > 0 ? "+" : ""}${d}`).join(", ")}. Check her slip (photo or phone)${sheet.issues.some((e) => e.note) ? ` · Note: ${sheet.issues.filter((e) => e.note).map((e) => esc(e.note)).join("; ")}` : ""}.</p>` : ""}
    ${Object.keys(t.backDiff).length ? `<p class="warnline amber">Counted back is not the same as her slip: ${Object.entries(t.backDiff).map(([k, d]) => `${esc(lnName(k))} ${d > 0 ? "+" : ""}${d}`).join(", ")} (− means fewer counted than she wrote). Check her return slip${sheet.returns.some((e) => e.note) ? ` · Note: ${sheet.returns.filter((e) => e.note).map((e) => esc(e.note)).join("; ")}` : ""}.</p>` : ""}
    ${sheet.returns.filter((e) => e.shortReason).map((e) => `<p class="warnline amber"><b>${e.returnKind === "checkout" ? "Checkout" : "Turndown"} return ${esc(e.receivedHM || "")}:</b> ${esc(typesText(e.short || {}))} still out — <b>${esc(e.shortReason)}</b>${e.shortNote ? ` (${esc(e.shortNote)})` : ""} · ${esc(e.by)}</p>`).join("")}
    ${sheet.issues.filter((e) => e.late).map((e) => `<p class="warnline red">Checkout slip came in late, at ${esc(e.slipAt)} (due by ${esc((linen.cfg.slipTimes || {}).checkoutBy || "11:30")}).</p>`).join("")}
    ${t.noSlip ? `<p class="warnline amber">Linen was handed over or returned without a slip${t.noSlip > 1 ? ` (${t.noSlip} times)` : ""}.</p>` : ""}
    ${(sheet.requests || []).length ? `<div class="small-note" style="margin:6px 0">Sent from her phone: ${(sheet.requests || []).map((r) => `${kindName(r)} ${esc(r.atHM)}${r.late ? " (late)" : ""}${r.handledAt ? " ✓" : " — <b>waiting</b>"}`).join(" · ")}</div>` : ""}
    ${slipPhotos.length ? `<div class="sliprow">${slipPhotos.map((e) => `<button class="slipbtn" data-ph="${esc(e.slipPhoto)}" data-lbl="${esc(e.lbl)}"><img src="${photoUrl(e.slipPhoto)}" alt="">${e.lbl} · ${new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</button>`).join("")}</div>` : ""}
    ${pendingIn(sheet).map((r) => `<p class="warnline blue"><b>Handed in at ${esc(r.receivedHM)}</b> — ${esc(inFrom(r))}${r.bags ? `, ${r.bags} bag${r.bags === 1 ? "" : "s"}` : ""} · not counted yet${r.note ? ` (${esc(r.note)})` : ""}. Tap <b>Record return</b> to count it.</p>`).join("")}
    ${sheet.returns.length ? "" : `<p class="muted small-note">Unexplained shows once the linen has been counted back.</p>`}
    ${sheet.missing.length ? `<h3>Missing / damaged by apartment</h3>${sheet.missing.map((m) => `<div class="mline">
        <span><b>${esc(m.room)}</b> · ${m.qty} × ${esc(lnName(m.type))} · ${esc(m.reason)}${m.note ? ` <span class="muted">(${esc(m.note)})</span>` : ""}</span>
        <span>${m.status === "pending" ? (mgr ? `<button class="btn small" data-ok="${m.id}">Accept</button> <button class="btn light small" data-no="${m.id}">Reject</button>` : `<span class="badge b-waiting">To check</span>`)
          : `<span class="badge ${m.status === "accepted" ? "b-done" : m.status === "cleared" ? "b-waiting" : "b-out"}">${m.status === "accepted" ? "Accepted" : m.status === "cleared" ? "Cleared" : "Rejected"}</span>`}</span></div>`).join("")}` : ""}
    ${canEdit ? `<div class="row wrap" style="margin-top:12px">
      <button class="btn" id="ldMore">Add more linen</button>
      <button class="btn green" id="ldRet">Record return</button>
      <button class="btn light" id="ldRcv">Handed in — count later</button>
      <button class="btn light" id="ldMiss">Report missing</button>
      ${mgr ? `<button class="btn light" id="ldCor">Correction</button>` : ""}
      ${mgr && sheet.returns.length && !sheet.approved ? `<button class="btn gold" id="ldOk">Approve</button>` : ""}</div>` : `<p class="muted">Approved by ${esc(sheet.approved.by)}. Ask a manager for any correction.</p>`}
    <details class="hist" style="margin-top:12px"><summary>History (${sheet.log.length})</summary>
      ${sheet.log.map((h) => `<div>${new Date(h.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${esc(h.by)} — ${esc(h.text)}</div>`).join("")}</details>
    <button class="btn light block" data-close style="margin-top:12px">Close</button>`, (s) => {
    const act = async (action, body) => {
      const r = await api(`sheets/${sheet.id}/${action}`, { method: "POST", body });
      lnSaved(r.sheet); if (state.tab === "day") renderLinen(); lnDetail(r.sheet); return r.sheet;
    };
    s.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = () => act("check", { missingId: b.dataset.ok, ok: true }).catch((e) => toast(e.message))));
    s.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => act("check", { missingId: b.dataset.no, ok: false }).catch((e) => toast(e.message))));
    s.querySelectorAll("[data-ph]").forEach((b) => (b.onclick = () => showPhoto(b.dataset.ph, () => lnDetail(sheet), `${sheet.hkName} · ${sheet.building} · ${b.dataset.lbl}`)));
    const q = (id) => s.querySelector(id);
    if (q("#ldMore")) q("#ldMore").onclick = () => lnMoreForm(sheet, act);
    if (q("#ldRet")) q("#ldRet").onclick = () => lnReturnForm(sheet, false, act);
    if (q("#ldRcv")) q("#ldRcv").onclick = () => lnReceivedForm([sheet], () => lnDetail(sheet));
    if (q("#ldCor")) q("#ldCor").onclick = () => lnCorrect(sheet, act);
    if (q("#ldMiss")) q("#ldMiss").onclick = () => lnMissingForm(sheet, act);
    if (q("#ldOk")) q("#ldOk").onclick = () => act("approve", {}).then(() => toast("Approved")).catch((e) => toast(e.message));
  });
}

function lnMoreForm(sheet, act) {
  openSheet(`<h2>Add more linen</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)}</p>
    ${issueFields("mo", "stay")}
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save</button></div>`, (s) => {
    storeWarn(s);
    const readIssue = wireIssueFields(s, "mo", () => ({ name: sheet.hkName, building: sheet.building }));
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    const opId = newOp();
    s.querySelector("#qSave").onclick = () => saveOnce(s.querySelector("#qSave"), s.querySelector("#qErr"),
      (extra) => act("issue", { ...readIssue(), note: s.querySelector("#qNote").value, opId, ...extra }).then(() => toast("Saved ✓")));
  });
}

function lnQtyForm(sheet, title, label, save) {
  openSheet(`<h2>${title}</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)}</p>
    <label class="f">${label}</label>${qtyGrid("qa")}
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save</button></div>`, (s) => {
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    s.querySelector("#qSave").onclick = () => save(s).then(() => toast("Saved")).catch((e) => formErr(s.querySelector("#qErr"), e.message));
  });
}

// a form could not be saved: say so where it can be seen (next to Save, and as a pop-up), not only at the bottom
function formErr(el, msg) {
  el.textContent = msg; toast(msg);
  el.scrollIntoView({ block: "center", behavior: "smooth" });
}
// list everything still needed before saving, and jump to (and highlight) the first one
function showProblems(s, errEl, probs) {
  s.querySelectorAll(".needfix").forEach((x) => x.classList.remove("needfix"));
  errEl.innerHTML = `<b>Not saved yet — please fix:</b><br>${probs.map(([, m]) => "• " + esc(m)).join("<br>")}`;
  toast("Not saved yet — " + probs.length + " thing" + (probs.length === 1 ? "" : "s") + " to fix");
  for (const [id] of probs) {
    const el = s.querySelector("#" + id); if (!el) continue;
    const box = el.closest(".slipbox, .shortbox, .sg-r") || el; box.classList.add("needfix");
  }
  const first = s.querySelector("#" + probs[0][0]);
  const target = first && (first.closest(".slipbox, .shortbox, .sg-r") || first);
  if (target) { target.scrollIntoView({ block: "center", behavior: "smooth" }); if (first.focus && first.type !== "file") setTimeout(() => first.focus({ preventScroll: true }), 300); }
}
function lnReturnForm(sheet, _x, act) {
  const t = lnTotals(sheet);
  const ids = lnTypes().filter((x) => t.issued[x.id] || true);
  openSheet(`<h2>Record return</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)} — count what is handed back yourself, then compare with her slip. Damaged linen counts as dirty.</p>
    ${(() => { const pend = pendingIn(sheet)[0]; return retKindField("rt", pend && pend.returnKind, null, pend && pend.receivedHM); })()}
    ${photoField("rt", "1. Photo of her return slip")}
    <label class="f">2. Her slip, and your own count of what comes back</label>
    <div class="slipgrid ret"><div class="sg-h"><span></span><span>Out</span><span>Her slip says returned</span><span>Dirty counted</span><span>Clean counted</span></div>
      ${ids.map((x) => `<div class="sg-r" id="rtR_${x.id}"><span>${esc(x.name)}</span><span class="out">${t.issued[x.id] || 0}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rtS_${x.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rd_${x.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rc_${x.id}" placeholder="0"></div>`).join("")}</div>
    <p id="rtDiff" class="warnline amber hidden" style="margin-top:8px"></p>
    ${shortBox("rt")}
    <p class="muted small-note">Shortages on her slip: tap <b>Report missing</b> for each apartment she lists (before this return, so it is not counted as short).</p>
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn green" id="qSave">Save return</button></div>`, (s) => {
    const g = (id) => s.querySelector("#" + id);
    const opId = newOp();
    let photo = () => ({ has: false });
    const check = () => {
      const diffs = [];
      for (const x of ids) {
        const sl = +(g("rtS_" + x.id).value || 0), c = +(g("rd_" + x.id).value || 0) + +(g("rc_" + x.id).value || 0);
        const off = (photo().has || sl) && sl !== c;
        g("rtR_" + x.id).classList.toggle("off", !!off);
        if (off) diffs.push(`${x.name}: slip says ${sl}, you counted ${c}`);
      }
      g("rtDiff").classList.toggle("hidden", !diffs.length);
      g("rtDiff").innerHTML = diffs.length ? `<b>Not the same as her slip:</b><br>${diffs.map(esc).join("<br>")}<br><span class="small-note">Count again with her there. If your count is right, save — it will be flagged for the manager.</span>` : "";
    };
    s.querySelectorAll(".slipgrid input").forEach((x) => (x.oninput = check));
    photo = wirePhoto(s, "rt", check, () => {
      const k = s.querySelector("#rtRk").dataset.kind;
      return `${sheet.hkName} · ${sheet.building} · ${k === "checkout" ? "Checkout return" : "Turndown return"} · ${stampTime()}`;
    });
    const readKind = wireRetKind(s, "rt");
    const back = () => { const o = {}; for (const x of ids) o[x.id] = +(g("rd_" + x.id).value || 0) + +(g("rc_" + x.id).value || 0); return o; };
    const sh = wireShort(s, "rt", sheet, () => readKind().returnKind, back);
    s.querySelectorAll(".slipgrid input").forEach((x) => x.addEventListener("input", sh.update));
    g("rtRk").onkind = sh.update; sh.update();
    g("qBack").onclick = () => lnDetail(sheet);
    g("qSave").onclick = () => {
      const ph = photo();
      const probs = [];
      if (!ph.slipPhoto && !ph.noSlip) probs.push(["rtCam", "Take a photo of her return slip, or tick “No slip today” (at the top)"]);
      const sr = sh.read();
      if (!g("rtShort").classList.contains("hidden") && !sr.shortReason) probs.push(["rtShortR", "Less came back than went out — choose why (or count again)"]);
      if (sr.shortReason === "Other" && !sr.shortNote.trim() && !g("rtShort").classList.contains("hidden")) probs.push(["rtShortN", "Write a note for “Other”"]);
      if (probs.length) return showProblems(s, g("qErr"), probs);
      saveOnce(g("qSave"), g("qErr"), (extra) => act("return", { dirty: readGrid(s, "rd"), clean: readGrid(s, "rc"), slipBack: Object.fromEntries(ids.map((x) => [x.id, +(g("rtS_" + x.id).value || 0)])),
        slipPhoto: ph.slipPhoto, slipHash: ph.slipHash, noSlip: ph.noSlip, note: g("qNote").value, ...readKind(), ...sh.read(), opId, ...extra })
        .then(() => toast("Return saved ✓")));
    };
  });
}

function lnMissingForm(sheet, act) {
  openSheet(`<h2>Report missing or damaged</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)} — record it per apartment, before cleaning.</p>
    <label class="f" for="mRoom">Apartment</label><input id="mRoom" class="t" maxlength="20" style="max-width:140px">
    <label class="f" for="mType">Linen</label><select id="mType" class="t">${lnTypes().map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>
    <label class="f" for="mQty">How many</label><input id="mQty" class="t" type="number" inputmode="numeric" min="1" max="50" value="1" style="max-width:100px">
    <label class="f" for="mWhy">Reason</label><select id="mWhy" class="t">${linen.cfg.reasons.map((r) => `<option>${esc(r)}</option>`).join("")}</select>
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p class="muted small-note">A manager checks each report before it is accepted. Damaged linen must still be handed back.</p>
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save</button></div>`, (s) => {
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    s.querySelector("#qSave").onclick = () => act("missing", { room: s.querySelector("#mRoom").value, type: s.querySelector("#mType").value, qty: +s.querySelector("#mQty").value,
      reason: s.querySelector("#mWhy").value, note: s.querySelector("#qNote").value }).then(() => toast("Reported")).catch((e) => formErr(s.querySelector("#qErr"), e.message));
  });
}

function lnCorrect(sheet, act) {
  openSheet(`<h2>Correction</h2><p class="muted">Nothing is deleted. Enter the difference: e.g. −2 if 2 too many were recorded, +1 if 1 was missed.</p>
    <div class="row"><label><input type="radio" name="ck" value="issue" checked> Issued linen</label><label><input type="radio" name="ck" value="dirty"> Dirty returned</label><label><input type="radio" name="ck" value="clean"> Clean returned</label></div>
    ${qtyGrid("cx", {}, true)}
    <label class="f" for="qNote">Why (required)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save correction</button></div>`, (s) => {
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    s.querySelector("#qSave").onclick = () => {
      const k = s.querySelector("input[name=ck]:checked").value, g = readGrid(s, "cx"), note = s.querySelector("#qNote").value;
      const body = k === "issue" ? { kind: "issue", items: g, note } : { kind: "return", dirty: k === "dirty" ? g : {}, clean: k === "clean" ? g : {}, note };
      act("correct", body).then(() => toast("Correction saved")).catch((e) => formErr(s.querySelector("#qErr"), e.message));
    };
  });
}

// ---------- month report
async function renderLinenMonth(head) {
  const app = $("#app");
  const [y, m] = linen.month.split("-").map(Number);
  const from = `${linen.month}-01`, last = new Date(y, m, 0).getDate(), to = `${linen.month}-${String(last).padStart(2, "0")}`;
  if (!linen.report || linen.report.month !== linen.month) {
    app.innerHTML = head + `<p class="muted center pad">Loading the month…</p>`; wireLinenHead();
    try { const r = await api(`sheets?from=${from}&to=${to}`); linen.report = { month: linen.month, sheets: r.sheets }; }
    catch (e) { app.innerHTML = head + `<div class="empty">${esc(e.message)}</div>`; wireLinenHead(); return; }
  }
  const sheets = linen.report.sheets;
  const groups = { building: {}, hk: {}, type: {} };
  const blank = () => ({ issued: 0, back: 0, missing: 0, unexplained: 0, cost: 0, sheets: 0, open: 0, slipOff: 0, late: 0 });
  let all = blank();
  const clearedN = sheets.filter((s) => s.cleared).length;
  for (const s of sheets) {
    if (s.cleared) continue; // cleared at a fresh start: not counted
    const t = lnTotals(s);
    const add = (g, key) => {
      const o = (g[key] = g[key] || blank());
      o.sheets++; if (!s.approved) o.open++; if (off) o.slipOff++; o.late += t.lateSlips;
    };
    const off = Object.keys(t.slipDiff).length || Object.keys(t.backDiff).length || t.noSlip;
    add(groups.building, s.building); add(groups.hk, s.hkName);
    all.sheets++; if (!s.approved) all.open++; if (off) all.slipOff++; all.late += t.lateSlips;
    for (const id of new Set([...Object.keys(t.issued), ...Object.keys(t.unexplained)])) {
      const issued = t.issued[id] || 0, back = (t.dirty[id] || 0) + (t.clean[id] || 0), miss = t.missing[id] || 0;
      const un = s.returns.length ? Math.max(0, t.unexplained[id] || 0) : 0;
      const accepted = s.missing.filter((x) => x.type === id && x.status === "accepted" && x.reason !== "Damaged (returned)").reduce((a, x) => a + x.qty, 0);
      const cost = (un + accepted) * lnCost(id);
      for (const o of [groups.building[s.building], groups.hk[s.hkName], (groups.type[lnName(id)] = groups.type[lnName(id)] || blank()), all]) {
        o.issued += issued; o.back += back; o.missing += miss; o.unexplained += un; o.cost += cost;
      }
    }
  }
  const table = (title, g, slipCol) => {
    const rows = Object.entries(g).sort((a, b) => (b[1].unexplained + b[1].missing) - (a[1].unexplained + a[1].missing));
    return `<h3>${title}</h3>${rows.length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th></th><th>Issued</th><th>Back</th><th>Missing</th><th>Unexplained</th><th>Lost value</th>${slipCol ? "<th>Sheets ≠ slip</th><th>Late checkout slips</th>" : ""}</tr></thead>
      <tbody>${rows.map(([k, o]) => `<tr><td>${esc(k)}</td><td>${o.issued}</td><td>${o.back}</td><td>${o.missing}</td><td class="${o.unexplained ? "neg" : ""}">${o.unexplained}</td><td>${rand(o.cost)}</td>${slipCol ? `<td class="${o.slipOff ? "slipoff" : ""}">${o.slipOff}</td><td class="${o.late ? "neg" : ""}">${o.late}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nothing this month.</p>`}`;
  };
  app.innerHTML = `${head}
    <div class="filters"><input type="month" id="lnMonth" class="t" value="${esc(linen.month)}" style="max-width:190px"></div>
    <div class="tiles">
      <div class="tile"><b>${all.issued}</b><span>Issued</span></div>
      <div class="tile"><b>${all.missing}</b><span>Reported missing</span></div>
      <div class="tile ${all.unexplained ? "bad" : ""}"><b>${all.unexplained}</b><span>Unexplained</span></div>
      <div class="tile"><b>${rand(all.cost)}</b><span>Lost value</span></div>
    </div>
    <p class="muted" style="margin:4px">${all.sheets} sheets · ${all.open} not yet approved · ${all.slipOff} where a count was not the same as her slip (issued or returned), or no slip · ${all.late} late checkout slip${all.late === 1 ? "" : "s"}. Lost value = unexplained + accepted missing × replacement cost (set in Settings).${clearedN ? ` ${clearedN} sheet${clearedN === 1 ? "" : "s"} cleared at a fresh start ${clearedN === 1 ? "is" : "are"} not counted.` : ""}</p>
    ${table("By building", groups.building, true)}${table("By housekeeper", groups.hk, true)}${table("By linen type", groups.type)}
    <div id="bkMonth"></div>
    <button class="btn light" onclick="window.print()" style="margin-top:12px">Print / save as PDF</button>`;
  wireLinenHead();
  $("#lnMonth").onchange = (e) => { if (e.target.value) { linen.month = e.target.value; renderLinen(); } };
  basketMonth($("#bkMonth"), from, to);
}
// basket items not back, per housekeeper and per item
async function basketMonth(box, from, to) {
  let list;
  try { list = (await api(`baskets?from=${from}&to=${to}`)).baskets; } catch { return; }
  if (!box.isConnected || !list.length) return;
  const hk = {}, item = {};
  for (const b of list) {
    const o = (hk[b.hkName] = hk[b.hkName] || { baskets: 0, noCheck: 0, notBack: 0, shortOut: 0, shortBack: 0 });
    o.baskets++; if (!b.out) o.noCheck++; if (!b.back) o.notBack++;
    for (const [k, v] of Object.entries((b.out && b.out.short) || {})) { o.shortOut += v; const i = (item[bName(b, k)] = item[bName(b, k)] || { out: 0, back: 0, why: {} }); i.out += v; }
    for (const [k, v] of Object.entries((b.back && b.back.short) || {})) {
      o.shortBack += v; const i = (item[bName(b, k)] = item[bName(b, k)] || { out: 0, back: 0, why: {} }); i.back += v;
      const r = b.back.reasons[k]; if (r) i.why[r.reason] = (i.why[r.reason] || 0) + v;
    }
  }
  box.innerHTML = `<h3>Baskets — drying-up cloths, bottles and products</h3>
    <div class="tablewrap"><table class="lntable"><thead><tr><th>Housekeeper</th><th>Baskets</th><th>Not checked by her</th><th>Never checked back</th><th>Short when leaving</th><th>Not back</th></tr></thead>
    <tbody>${Object.entries(hk).sort((a, b) => b[1].shortBack - a[1].shortBack).map(([n, o]) => `<tr><td>${esc(n)}</td><td>${o.baskets}</td><td class="${o.noCheck ? "neg" : ""}">${o.noCheck || ""}</td><td class="${o.notBack ? "neg" : ""}">${o.notBack || ""}</td><td>${o.shortOut || ""}</td><td class="${o.shortBack ? "neg" : ""}">${o.shortBack || ""}</td></tr>`).join("")}</tbody></table></div>
    ${Object.keys(item).length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th>Item</th><th>Short when leaving</th><th>Not back</th><th>Reasons given</th></tr></thead>
    <tbody>${Object.entries(item).sort((a, b) => b[1].back - a[1].back).map(([n, i]) => `<tr><td>${esc(n)}</td><td>${i.out || ""}</td><td class="${i.back ? "neg" : ""}">${i.back || ""}</td><td class="small-note">${esc(Object.entries(i.why).map(([r, v]) => `${r} ${v}`).join(" · "))}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
}

// ---------- settings (managers)
function renderLinenSetup(head) {
  const app = $("#app");
  const types = linen.cfg.types.map((t) => ({ ...t }));
  const hks = linen.cfg.housekeepers.map((h) => ({ ...h }));
  const draw = () => {
    app.innerHTML = `${head}
      <h3>Linen types and replacement cost</h3>
      <div class="card">${types.map((t, i) => `<div class="setrow"><input class="t" data-tn="${i}" value="${esc(t.name)}" maxlength="40">
        <span class="rin">R <input class="t" data-tc="${i}" type="number" min="0" step="1" value="${t.cost || ""}" placeholder="0"></span>
        <button class="btn light small" data-tx="${i}" title="Remove">✕</button></div>`).join("")}
        <button class="btn light small" id="tAdd">+ Add linen type</button></div>
      <h3>Housekeepers</h3>
      <div class="card">${hks.map((h, i) => `<div class="setrow ${h.active ? "" : "off"}"><input class="t" data-hn="${i}" value="${esc(h.name)}" maxlength="40" placeholder="Name">
        <select class="t" data-hb="${i}"><option value="">Building…</option>${linen.cfg.buildings.map((b) => `<option ${h.building === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
        <label class="small-note"><input type="checkbox" data-ha="${i}" ${h.active ? "checked" : ""}> Working</label></div>
        ${h.id ? `<div class="hklogin">${!h.hasLogin ? `<button class="btn light small" data-hl="${h.id}">Create phone login</button>`
          : h.ownPin ? `<span class="badge b-done">Phone login · own PIN set</span> <button class="btn light small" data-hr="${h.id}">Reset PIN</button> <button class="btn light small" data-hd="${h.id}">Remove login</button>`
          : `<span class="badge b-time">Starting PIN ${esc(h.pin)}</span> <button class="btn light small" data-hd="${h.id}">Remove login</button>`}</div>` : ""}
        ${h.addedBy ? `<p class="muted small-note" style="margin:-4px 0 10px 4px">Added on the day by ${esc(h.addedBy)}, ${new Date(h.addedAt).toLocaleDateString([], { day: "numeric", month: "short" })} — check her name and building</p>` : ""}`).join("")}
        <button class="btn light small" id="hAdd">+ Add housekeeper</button>
        <button class="btn light small" id="hAllLogins">Create logins for everyone</button>
        <button class="btn light small" id="hPrint">Print starting PINs</button></div>
      <p class="muted small-note">Housekeepers who leave: untick "Working" (their old sheets stay in the reports).</p>
      <h3>Slip times</h3>
      <div class="card"><div class="setrow"><label class="small-note" style="flex:1">Checkout slip due by<input class="t" type="time" id="stCo" value="${esc((linen.cfg.slipTimes || {}).checkoutBy || "11:30")}"></label>
        <label class="small-note" style="flex:1">Stay-over linen from<input class="t" type="time" id="stSo" value="${esc((linen.cfg.slipTimes || {}).stayFrom || "15:30")}"></label>
        <label class="small-note" style="flex:1">Turndown linen back by<input class="t" type="time" id="stTd" value="${esc((linen.cfg.slipTimes || {}).turndownBy || "17:00")}"></label></div>
        <p class="muted small-note" style="margin:6px 0 0">Checkout linen must be back by the checkout time; turndown linen, plus any checkout linen still out, by the turndown time.</p></div>
      <h3>Buildings</h3><div class="card" id="buildingSetup"></div>
      <h3>Housekeepers for the plan — off days and leave</h3><div class="card" id="planStaff"><p class="muted">Loading…</p></div>
      <h3>Laundry machines</h3><div class="card" id="machineSetup"><p class="muted">Loading…</p></div>
      <h3>Staff logins</h3><div class="card" id="staffLogins"><p class="muted">Loading…</p></div>
      <h3>Fresh start — clear all linen still out</h3><div class="card" id="freshStart"><p class="muted">Loading…</p></div>
      <p id="sErr" style="color:var(--red);min-height:1.2em"></p>
      <button class="btn gold block" id="sSave">Save settings</button>`;
    wireLinenHead();
    const sync = () => {
      app.querySelectorAll("[data-tn]").forEach((x) => (types[+x.dataset.tn].name = x.value));
      app.querySelectorAll("[data-tc]").forEach((x) => (types[+x.dataset.tc].cost = +x.value || 0));
      app.querySelectorAll("[data-hn]").forEach((x) => (hks[+x.dataset.hn].name = x.value));
      app.querySelectorAll("[data-hb]").forEach((x) => (hks[+x.dataset.hb].building = x.value));
      app.querySelectorAll("[data-ha]").forEach((x) => (hks[+x.dataset.ha].active = x.checked));
    };
    app.querySelectorAll("[data-tx]").forEach((b) => (b.onclick = () => { sync(); types.splice(+b.dataset.tx, 1); draw(); }));
    $("#tAdd").onclick = () => { sync(); types.push({ id: "", name: "", cost: 0 }); draw(); };
    $("#hAdd").onclick = () => { sync(); hks.push({ id: "", name: "", building: "", active: true }); draw(); };
    const relogin = async (id, body, msg) => { try { await hkLogin(id, body); hks.forEach((h) => Object.assign(h, linen.cfg.housekeepers.find((x) => x.id === h.id) || {})); toast(msg); draw(); } catch (e) { toast(e.message); } };
    app.querySelectorAll("[data-hl]").forEach((b) => (b.onclick = () => relogin(b.dataset.hl, {}, "Login created")));
    app.querySelectorAll("[data-hr]").forEach((b) => (b.onclick = () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tap again"; return; } relogin(b.dataset.hr, { reset: true, newPin: true }, "New starting PIN made"); }));
    app.querySelectorAll("[data-hd]").forEach((b) => (b.onclick = () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tap again to remove"; return; } relogin(b.dataset.hd, { remove: true }, "Login removed"); }));
    $("#hAllLogins").onclick = async () => {
      const todo = hks.filter((h) => h.id && h.active && !h.hasLogin);
      if (!todo.length) return toast("Everyone already has a login");
      $("#hAllLogins").disabled = true;
      for (const h of todo) { try { await hkLogin(h.id, {}); } catch (e) { toast(e.message); break; } }
      hks.forEach((h) => Object.assign(h, linen.cfg.housekeepers.find((x) => x.id === h.id) || {}));
      toast(`${todo.length} logins created`); draw();
    };
    $("#hPrint").onclick = printPins;
    renderStaffLogins();
    renderBuildingSetup($("#buildingSetup"));
    renderPlanStaff($("#planStaff"));
    renderMachineSetup($("#machineSetup"));
    renderFreshStart($("#freshStart"));

    $("#sSave").onclick = async () => {
      sync();
      try {
        linen.cfg = await api("config", { method: "POST", body: { types, housekeepers: hks, slipTimes: { checkoutBy: $("#stCo").value, stayFrom: $("#stSo").value, turndownBy: $("#stTd").value } } });
        toast("Settings saved"); state.tab = "day"; render();
      } catch (e) { $("#sErr").textContent = e.message; }
    };
  };
  draw();
}

// ---------- housekeepers for the plan: who may work where, weekly off day, every-second-week day off, leave.
// The plan (Rooms today → Plan) uses this to put names on the rows. Saved on its own (button below the list).
const PS_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PS_TIERS = [["perm", "Permanent"], ["semi", "Semi-permanent"], ["extra", "Extra (temps)"]];
// every second week: the first day off of each group (the list repeats every 14 days)
const PS_ALT = [["", "—"], ["2026-12-06", "Sunday group 1 (off 3, 17, 31 Jan…)"], ["2026-12-13", "Sunday group 2 (off 10, 24 Jan…)"],
  ["2026-12-05", "Saturday group 1 (off 2, 16, 30 Jan…)"], ["2026-12-12", "Saturday group 2 (off 9, 23 Jan…)"]];
const PS_WORK = ["Laundry", "Maintenance", "Supervisor", "Public areas"];
const psShort = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
async function renderPlanStaff(box) {
  let list;
  const me = (box._ps = {}); // Settings drawn again before the list arrived: only the newest one fills the box
  try { list = (await api("hkstaff")).list.map((x) => JSON.parse(JSON.stringify(x))); if (box._ps !== me) return; } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const blds = linen.cfg.buildings || [];
  let open = null, dirty = false;
  const today = linen.cfg.today;
  const leaveTxt = (s) => (s.leave || []).filter((l) => l.to >= today && !l.work).map((l) => `${psShort(l.from)}–${psShort(l.to)}`).join(", ");
  const workTxt = (s) => [s.otherWork ? `${s.otherWork}${s.hkDays ? " (housekeeping " + s.hkDays.map((d) => PS_DAYS[d].slice(0, 3)).join("/") + ")" : ""}` : "",
    ...(s.leave || []).filter((l) => l.to >= today && l.work).map((l) => `${l.work} ${psShort(l.from)}–${psShort(l.to)}`)].filter(Boolean).join(", ");
  const bTxt = (s) => (s.buildings.length >= blds.length - 1 ? "all buildings" : s.buildings.join(", ") || "no building ticked");
  const draw = () => {
    box.innerHTML = `${list.length ? "" : `<div class="warnline amber"><b>No housekeepers loaded yet.</b> Tap <b>Upload updated list</b> and choose your Permanent list, then the Semi-permanent and the Extra lists (one at a time). Until then the plan shows Housekeeper 1, 2, 3…</div>`}
      <p class="muted small-note" style="margin-top:0">The plan uses these names: permanent first, then semi-permanent, then extra — only in the buildings ticked, and not on a day off, an every-second-week day off, leave, or after reporting "not coming in" on the staff page.</p>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn light small" id="psUp">Upload updated list (Excel)</button><input type="file" id="psFile" accept=".xlsx,.xls,.ods,.csv" class="hidden">
        <button class="btn light small" id="psAdd">+ Add housekeeper</button></div><div id="psUpOut"></div>
      ${PS_TIERS.map(([t, tn]) => `<div class="ps-tier">${tn} (${list.filter((s) => s.tier === t && s.active).length})</div>`
        + list.map((s, i) => [s, i]).filter(([s]) => s.tier === t).map(([s, i]) => `<div class="ps-row ${s.active ? "" : "off"}">
          <span class="nm">${esc(s.name)}</span>
          <span class="sm">${s.offDay !== null ? "Off " + PS_DAYS[s.offDay] : t === "extra" ? "" : "<b>no off day</b>"}${s.altOff ? " · " + esc((PS_ALT.find((a) => a[0] === s.altOff) || [, "every 2nd " + PS_DAYS[new Date(s.altOff + "T12:00:00").getDay()]])[1].replace(/ \(.*/, "")) : ""}${s.onlyDays ? " · only " + s.onlyDays.map((d) => PS_DAYS[d].slice(0, 3)).join("/") : ""}
            ${leaveTxt(s) ? ` · <b>leave ${esc(leaveTxt(s))}</b>` : ""}${workTxt(s) ? ` · <b>${esc(workTxt(s))}</b>` : ""}<br>${(s.prefer || []).length ? `prefers <b>${esc(s.prefer.join(", "))}</b> · ` : ""}${esc(bTxt(s))}${s.notAt.length ? " · not at " + esc(s.notAt.join(", ")) : ""}</span>
          <button class="btn light small" data-pse="${i}">${open === i ? "Close" : "Edit / leave"}</button></div>${open === i ? editHtml(s, i) : ""}`).join("")).join("")}
      <p id="psErr" style="color:var(--red);min-height:1.2em"></p>
      <button class="btn gold block" id="psSave" ${dirty ? "" : "disabled"}>Save housekeepers for the plan</button>`;
    box.querySelectorAll("[data-pse]").forEach((b) => (b.onclick = () => { sync(); open = open === +b.dataset.pse ? null : +b.dataset.pse; draw(); }));
    box.querySelectorAll("[data-psladd]").forEach((b) => (b.onclick = () => {
      sync(); const f = $("#psLf").value, t = $("#psLt").value || f;
      if (!f) return toast("Choose the first day of leave"); if (t < f) return toast("The last day is before the first day");
      const work = ($("#psLw").value || "").trim();
      if (list[open].leave.some((l) => l.from === f && l.to === t && (l.work || "") === work)) return toast("That is already there");
      list[open].leave.push({ from: f, to: t, ...(work ? { work } : {}) }); list[open].leave.sort((a, b) => a.from.localeCompare(b.from)); dirty = true; draw();
    }));
    box.querySelectorAll("[data-psldel]").forEach((b) => (b.onclick = () => { sync(); list[open].leave.splice(+b.dataset.psldel, 1); dirty = true; draw(); }));
    box.querySelectorAll("input,select").forEach((x) => x.addEventListener("change", () => { if (x.id !== "psFile" && x.id !== "psLf" && x.id !== "psLt" && x.id !== "psLw") { dirty = true; $("#psSave").disabled = false; } }));
    $("#psAdd").onclick = () => { sync(); list.push({ id: "", name: "", place: "", tier: "extra", buildings: [], notAt: [], offDay: null, altOff: null, onlyDays: null, leave: [], prefer: [], otherWork: null, hkDays: null, phone: "", note: "", active: true }); open = list.length - 1; dirty = true; draw(); };
    $("#psSave").onclick = async () => {
      sync();
      try { list = (await api("hkstaff", { method: "POST", body: { list } })).list; dirty = false; open = null; toast("Housekeepers for the plan saved"); draw(); }
      catch (e) { $("#psErr").textContent = e.message; }
    };
    $("#psUp").onclick = () => $("#psFile").click();
    $("#psFile").onchange = (e) => e.target.files[0] && psUpload(e.target.files[0]);
  };
  const editHtml = (s, i) => {
    const alts = PS_ALT.some((a) => a[0] === (s.altOff || "")) ? PS_ALT : [...PS_ALT, [s.altOff, "Every second week from " + psShort(s.altOff)]];
    const checks = (field, which) => `<div class="ps-checks">${blds.map((b) => `<label><input type="checkbox" data-ps${field}="${esc(b)}" ${(s[which] || []).includes(b) ? "checked" : ""}> ${esc(b)}</label>`).join("")}</div>`;
    return `<div class="ps-edit">
      <div class="setrow"><label style="flex:2">Name<input class="t" id="psName" value="${esc(s.name)}" maxlength="40"></label>
        <label style="flex:1">Group<select class="t" id="psTier">${PS_TIERS.map(([t, tn]) => `<option value="${t}" ${s.tier === t ? "selected" : ""}>${tn}</option>`).join("")}</select></label>
        <label style="flex:1"><input type="checkbox" id="psAct" ${s.active ? "checked" : ""}> Still working</label></div>
      <div class="setrow"><label style="flex:1">Weekly day off<select class="t" id="psOff"><option value="">—</option>${PS_DAYS.map((d, n) => `<option value="${n}" ${s.offDay === n ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label style="flex:2">Also off every second week<select class="t" id="psAlt">${alts.map(([v, t]) => `<option value="${v}" ${(s.altOff || "") === v ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label></div>
      <label>Only available on (leave all empty if any day)</label><div class="ps-checks">${PS_DAYS.map((d, n) => `<label><input type="checkbox" data-psday="${n}" ${(s.onlyDays || []).includes(n) ? "checked" : ""}> ${d.slice(0, 3)}</label>`).join("")}</div>
      <label><b>Leave</b></label>
      ${(s.leave || []).map((l, n) => `<div class="ps-leave">${l.work ? `<b>${esc(l.work)}</b> ` : "Leave "}${psShort(l.from)} – ${psShort(l.to)}${l.to < today ? ' <small class="muted">(past)</small>' : ""} <button class="btn light small" data-psldel="${n}">Remove</button></div>`).join("") || `<p class="muted small-note" style="margin:2px 0">No leave entered.</p>`}
      <div class="ps-leave"><select class="t" id="psLw" style="max-width:150px"><option value="">Leave</option>${PS_WORK.map((w) => `<option>${w}</option>`).join("")}</select>
        from <input type="date" class="t" id="psLf" style="max-width:160px"> to <input type="date" class="t" id="psLt" style="max-width:160px"> <button class="btn small" data-psladd="1">Add</button></div>
      <p class="muted small-note" style="margin:2px 0 8px">Leave = not at work. Laundry, Maintenance… = at work but not on the housekeeping plan those days (still signs in as usual).</p>
      <label><b>Other work</b> (moved out of housekeeping)</label>
      <div class="setrow"><label style="flex:1"><input class="t" id="psOw" list="psOwList" value="${esc(s.otherWork || "")}" placeholder="— housekeeping only —" maxlength="30"><datalist id="psOwList">${PS_WORK.map((w) => `<option value="${w}">`).join("")}</datalist></label></div>
      <label>…but does housekeeping on</label><div class="ps-checks">${PS_DAYS.map((d, n) => `<label><input type="checkbox" data-pshk="${n}" ${(s.hkDays || []).includes(n) ? "checked" : ""}> ${d.slice(0, 3)}</label>`).join("")}</div>
      <label><b>Preferred buildings</b> (used there first; still sent anywhere if needed)</label>${checks("p", "prefer")}
      <label>May work in</label>${checks("b", "buildings")}
      <label>Never at</label>${checks("n", "notAt")}
      <div class="setrow"><label style="flex:1">Staff number (sign-in app)<input class="t" id="psCode" value="${esc(s.code || "")}" maxlength="12" placeholder="e.g. T032"></label>
        <label style="flex:1">Lives in<input class="t" id="psPlace" value="${esc(s.place || "")}" maxlength="40"></label>
        <label style="flex:1">Phone<input class="t" id="psPhone" value="${esc(s.phone || "")}" maxlength="20"></label></div>
      <label>Note<input class="t" id="psNote" value="${esc(s.note || "")}" maxlength="120"></label></div>`;
  };
  const sync = () => {
    if (open === null || !$("#psName")) return;
    const s = list[open];
    s.name = $("#psName").value.trim(); s.tier = $("#psTier").value; s.active = $("#psAct").checked;
    s.offDay = $("#psOff").value === "" ? null : +$("#psOff").value; s.altOff = $("#psAlt").value || null;
    const od = [...box.querySelectorAll("[data-psday]:checked")].map((x) => +x.dataset.psday); s.onlyDays = od.length ? od : null;
    s.buildings = [...box.querySelectorAll("[data-psb]:checked")].map((x) => x.dataset.psb);
    s.notAt = [...box.querySelectorAll("[data-psn]:checked")].map((x) => x.dataset.psn);
    s.prefer = [...box.querySelectorAll("[data-psp]:checked")].map((x) => x.dataset.psp);
    s.otherWork = $("#psOw").value.trim() || null;
    const hk = [...box.querySelectorAll("[data-pshk]:checked")].map((x) => +x.dataset.pshk); s.hkDays = hk.length ? hk : null;
    s.code = $("#psCode").value.trim().toUpperCase(); s.place = $("#psPlace").value.trim(); s.phone = $("#psPhone").value.trim(); s.note = $("#psNote").value.trim();
  };
  // upload the same kind of Excel list as before (Housekeeper / Property / Comments / Off days / Leave days / Contact Number)
  async function psUpload(file) {
    const out = $("#psUpOut");
    out.innerHTML = `<p class="muted">Reading ${esc(file.name)}…</p>`;
    try {
      if (!window.XLSX) await new Promise((ok, bad) => { const sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; sc.onload = ok; sc.onerror = () => bad(new Error("Could not load the Excel reader — check the internet connection")); document.head.appendChild(sc); });
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const changes = [], next = list.map((x) => JSON.parse(JSON.stringify(x)));
      const key = (n) => String(n || "").trim().split(/\s+/)[0].toLowerCase();
      for (const name of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" }).map((r) => r.map((c) => (Object.prototype.toString.call(c) === "[object Date]" ? c : String(c))));
        const h = rows.findIndex((r) => r.some((c) => /^\s*off days\s*$/i.test(c)));
        if (h < 0) continue;
        const col = (re) => rows[h].findIndex((c) => re.test(String(c)));
        const cS = col(/sundays? off/i), cW = col(/every second/i), cG = col(/^\s*group\s*$/i), cPr = col(/prefer/i), cOw = col(/other work/i), cHd = col(/housekeeping days/i), cSn = col(/staff (no|number)/i), cP = col(/property/i), cC = col(/comment/i), cO = col(/^\s*off days\s*$/i), cL = col(/leave/i), cT = col(/contact|phone/i);
        const head = String(rows[h][0] || name);
        const sheetTier = /semi/i.test(head) ? "semi" : /perm/i.test(head) ? "perm" : "extra";
        for (const r of rows.slice(h + 1)) {
          const raw = String(r[0] || "").trim(); if (!raw) continue;
          const g = cG >= 0 ? String(r[cG] || "") : "";
          const tier = /semi/i.test(g) ? "semi" : /perm/i.test(g) ? "perm" : /extra|temp/i.test(g) ? "extra" : sheetTier;
          const [nm, place = ""] = raw.split(/\s+-\s+/);
          const off = PS_DAYS.findIndex((d) => d.toLowerCase() === String(r[cO] || "").trim().toLowerCase());
          const lv = psLeave(String(cL >= 0 ? r[cL] : ""));
          const phone = cT >= 0 ? String(r[cT] || "").replace(/[^\d ]/g, "").trim() : "";
          const prefer = cPr >= 0 ? psBlds(String(r[cPr] || ""), blds) : null;
          const ow = cOw >= 0 ? String(r[cOw] || "").trim() || null : undefined;
          const hkd = cHd >= 0 ? psDays(String(r[cHd] || "")) : undefined;
          const sn = cSn >= 0 ? String(r[cSn] || "").trim().toUpperCase() : "";
          const altTxt = cW >= 0 ? String(r[cW] || "").trim() : "";
          const alt = altTxt ? ((PS_ALT.find((a) => a[0] && a[1].toLowerCase().startsWith(altTxt.toLowerCase())) || [null])[0]) : cS >= 0 ? psAlt(r[cS]) : null;
          // same full name; or the same first name when only one person has it and she is in the same group (so "Natasha 2" stays apart)
          const same = next.filter((x) => key(x.name) === key(nm));
          let s = next.find((x) => x.name.toLowerCase() === nm.trim().toLowerCase()) || (same.length === 1 && same[0].tier === tier ? same[0] : null);
          if (!s) {
            const note = cC >= 0 ? String(r[cC] || "") : "";
            s = { id: "", name: nm.trim(), place: place.trim(), tier, buildings: psBlds(String(cP >= 0 ? r[cP] : ""), blds), notAt: /argyle/i.test(note) ? ["Argyle"] : /not.*bruxelles/i.test(note) ? ["Hotel Bruxelles"] : [],
              offDay: off >= 0 ? off : null, altOff: alt, onlyDays: psOnly(note), code: sn, leave: lv, prefer: prefer || [], otherWork: ow || null, hkDays: ow ? hkd || null : null, phone, note, active: true };
            for (const bi of linen.cfg.buildingInfo || []) // also where she usually works (Settings → Buildings), e.g. Port View
              if (String(bi.usual || "").split(",").some((u) => u.trim().toLowerCase() === s.name.toLowerCase()) && !s.buildings.includes(bi.name) && !s.notAt.includes(bi.name)) s.buildings.push(bi.name);
            s.buildings = s.buildings.filter((b) => !s.notAt.includes(b));
            next.push(s); changes.push(`<b>New:</b> ${esc(s.name)} (${tier === "perm" ? "permanent" : tier === "semi" ? "semi-permanent" : "extra"})${s.offDay !== null ? ", off " + PS_DAYS[s.offDay] : ""}${lv.length ? ", leave " + lv.map((l) => psShort(l.from) + "–" + psShort(l.to)).join(", ") : ""}`);
            continue;
          }
          if (cG >= 0 && g && s.tier !== tier) { changes.push(`${esc(s.name)}: group → <b>${PS_TIERS.find((t) => t[0] === tier)[1]}</b>`); s.tier = tier; }
          if (cW >= 0 && !altTxt && s.altOff) { changes.push(`${esc(s.name)}: no every-second-week day off any more`); s.altOff = null; }
          if (sn && sn !== (s.code || "")) { changes.push(`${esc(s.name)}: staff number → <b>${esc(sn)}</b>`); s.code = sn; }
          if (prefer && prefer.join() !== (s.prefer || []).join()) { changes.push(`${esc(s.name)}: preferred buildings → <b>${esc(prefer.join(", ") || "none")}</b>`); s.prefer = prefer; }
          if (ow !== undefined && (ow || null) !== (s.otherWork || null)) { changes.push(`${esc(s.name)}: other work → <b>${esc(ow || "housekeeping only")}</b>`); s.otherWork = ow; }
          if (hkd !== undefined && s.otherWork && JSON.stringify(hkd || null) !== JSON.stringify(s.hkDays || null)) { changes.push(`${esc(s.name)}: housekeeping days → <b>${hkd ? hkd.map((d) => PS_DAYS[d].slice(0, 3)).join("/") : "none"}</b>`); s.hkDays = hkd; }
          if (alt && s.altOff !== alt) { changes.push(`${esc(s.name)}: every-second-week day off → <b>${esc((PS_ALT.find((a) => a[0] === alt) || [, psShort(alt)])[1])}</b>`); s.altOff = alt; }
          if (off >= 0 && s.offDay !== off) { changes.push(`${esc(s.name)}: day off ${s.offDay === null ? "none" : PS_DAYS[s.offDay]} → <b>${PS_DAYS[off]}</b>`); s.offDay = off; }
          for (const l of lv) if (!s.leave.some((x) => x.from === l.from && x.to === l.to)) { changes.push(`${esc(s.name)}: <b>leave ${psShort(l.from)} – ${psShort(l.to)}</b> added`); s.leave.push(l); }
          if (phone && phone.replace(/\D/g, "").slice(-9) !== String(s.phone || "").replace(/\D/g, "").slice(-9)) { changes.push(`${esc(s.name)}: phone → ${esc(phone)}`); s.phone = phone; }
        }
      }
      if (!changes.length) { out.innerHTML = `<div class="warnline ok">Nothing new in ${esc(file.name)} — everything already matches.</div>`; return; }
      out.innerHTML = `<div class="warnline info"><b>${changes.length} change${changes.length === 1 ? "" : "s"} found in ${esc(file.name)}:</b><div class="ps-changes">${changes.map((c) => `<div>${c}</div>`).join("")}</div>
        <div class="row" style="gap:6px;margin-top:8px"><button class="btn gold small" id="psOk">Confirm and save</button><button class="btn light small" id="psNo">Cancel</button></div></div>`;
      $("#psNo").onclick = () => { out.innerHTML = ""; };
      $("#psOk").onclick = async () => {
        try { list = (await api("hkstaff", { method: "POST", body: { list: next } })).list; dirty = false; toast(`${changes.length} changes saved`); draw(); }
        catch (e) { toast(e.message); }
      };
    } catch (e) { out.innerHTML = `<div class="warnline red">${esc(e.message)}</div>`; }
    $("#psFile").value = "";
  }
  draw();
}
// "Albert/CC", "City Clubs", "Wex/Albert/CC/Bruxelle", "City Club ONLY/Signature" → building names
const PS_CC = ["City Club", "Harbour View", "City Club Signature", "City Club Reserve", "York", "Plein", "Milner", "Argyle"];
function psBlds(p, all) {
  const only = /city club only/i.test(p), out = [];
  for (const raw of p.toLowerCase().split(/[\/,]/)) {
    const t = raw.trim(); if (!t) continue;
    if (t.includes("signature")) out.push("City Club Signature");
    else if (/^(cc|city ?clubs?)( only)?$/.test(t)) out.push(...(only ? ["City Club", "Harbour View"] : PS_CC));
    else { const b = all.find((x) => x.toLowerCase().split(/\s+/).some((w) => w.startsWith(t.slice(0, 4)))); if (b) out.push(b); }
  }
  return [...new Set(out)].filter((b) => all.includes(b));
}
// "Sundays off December" column: its first date (the sheet sometimes swaps day and month) → which every-second-week group
function psAlt(v) {
  const cands = [];
  if (Object.prototype.toString.call(v) === "[object Date]") { const y = v.getFullYear(), m = v.getMonth() + 1, d = v.getDate(); cands.push([y, m, d], [y, d, m]); }
  else { const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) cands.push([+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]]); }
  for (const [y, mo, d] of cands) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    const t = new Date(Date.UTC(y, mo - 1, d)), wd = t.getUTCDay();
    if (wd !== 0 && wd !== 6) continue;
    // move it to the matching group start (every 14 days from 5/6/12/13 Dec 2026)
    for (const [a] of PS_ALT.slice(1)) { const diff = Math.round((t - new Date(a + "T00:00:00Z")) / 864e5); if (diff % 14 === 0) return a; }
    return t.toISOString().slice(0, 10);
  }
  return null;
}
// "only Sundays", "Available on Tues/Wed/Sat/Sun" → days she can work
// "Thu/Fri", "Monday, Tuesday" → [4, 5]
function psDays(t) {
  const words = String(t || "").toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
  const out = PS_DAYS.map((d, i) => (words.some((w) => d.toLowerCase().startsWith(w.slice(0, 3))) ? i : -1)).filter((i) => i >= 0);
  return out.length ? out : null;
}
function psOnly(note) {
  const n = String(note || "").toLowerCase(), m = n.match(/only (\w+)|available on ([a-z\/ ]+)/);
  if (!m) return null;
  const words = (m[1] || m[2]).split(/[\/ ,]+/).filter(Boolean);
  const out = PS_DAYS.map((d, i) => (words.some((w) => w.length >= 3 && d.toLowerCase().startsWith(w.slice(0, 3))) ? i : -1)).filter((i) => i >= 0);
  return out.length ? out : null;
}
// "30/12-05/01" or "10/12-03/01/27" → { from, to } (a date without a year: the coming one)
function psLeave(txt) { return String(txt || "").split(/[,;\n]+/).flatMap(psLeave1); }
function psLeave1(s) {
  const m = s.match(/(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\s*-\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return [];
  const [, fd, fm, td, tm, ty] = m.map((x) => (x === undefined ? x : x));
  const now = new Date(linen.cfg.today + "T12:00:00"), cy = now.getFullYear();
  let toY = ty ? (+ty < 100 ? 2000 + +ty : +ty) : null, fromY;
  if (toY) fromY = (+fm < +tm || (+fm === +tm && +fd <= +td)) ? toY : toY - 1;
  else {
    fromY = +fm < now.getMonth() + 1 - 6 ? cy + 1 : cy; // months long gone this year are next year
    toY = (+tm > +fm || (+tm === +fm && +td >= +fd)) ? fromY : fromY + 1;
  }
  const iso = (y, mo, d) => `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return [{ from: iso(fromY, fm, fd), to: iso(toY, tm, td) }];
}

// ---------- buildings: add one, or untick Active when it is no longer used (its history stays);
// each building's planning details are used by the housekeeper plan (Rooms today → Plan)
function renderBuildingSetup(box) {
  const list = (linen.cfg.buildingInfo || linen.cfg.buildings.map((name) => ({ name, active: true }))).map((b) => ({ ...b }));
  const areas = linen.cfg.areas || {};
  const draw = () => {
    box.innerHTML = `${list.map((b, i) => `<div class="bset ${b.active === false ? "off" : ""}">
        <div class="setrow"><input class="t" data-bn="${i}" value="${esc(b.name)}" maxlength="40" placeholder="Building name" style="flex:2">
          <input class="t" data-bc="${i}" value="${esc(b.code || "")}" maxlength="4" placeholder="Code" style="max-width:70px" title="Short code on sheets, e.g. ALB">
          <label class="small-note"><input type="checkbox" data-ba="${i}" ${b.active !== false ? "checked" : ""}> Active</label></div>
        <div class="setrow small-note">
          <label>Checkouts per housekeeper<input class="t" type="number" min="1" max="15" data-bmx="${i}" value="${esc(b.max || 6)}" style="max-width:70px"></label>
          <label>Minutes per checkout<input class="t" type="number" min="10" max="120" step="5" data-bsl="${i}" value="${esc(b.slot || 35)}" style="max-width:70px"></label>
          <label>Minutes per mini<input class="t" type="number" min="5" max="60" step="5" data-bmi="${i}" value="${esc(b.mini || 15)}" style="max-width:70px"></label>
          <label>Area<select class="t" data-bar="${i}">${Object.entries(areas).map(([k, v]) => `<option value="${k}" ${b.area === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
          <label>Planned together with<select class="t" data-bw="${i}"><option value="">—</option>${list.filter((x, j) => j !== i && x.name).map((x) => `<option ${b.with === x.name ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
        </div>
        <div class="setrow small-note">
          <label>Pillowcases per bed<input class="t" type="number" min="1" max="8" data-bpi="${i}" value="${esc(b.pillows || 2)}" style="max-width:70px"></label>
          <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-bdt="${i}" ${b.dailyTowels ? "checked" : ""}> Fresh towels every day</label>
          <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-bol="${i}" ${b.ownLaundry ? "checked" : ""}> Own laundry (not in main total)</label>
          <label style="flex:1">Rooms with 2 single beds<input class="t" data-btw="${i}" value="${esc(b.twins || "")}" maxlength="120" placeholder="e.g. 6, 7"></label>
        </div>
        <div class="setrow small-note">
          <label style="flex:1">Supervisor(s)<input class="t" data-bsu="${i}" value="${esc(b.sup || "")}" maxlength="60"></label>
          <label style="flex:2">Usually works there<input class="t" data-bu="${i}" value="${esc(b.usual || "")}" maxlength="120"></label>
        </div></div>`).join("")}
      <button class="btn light small" id="bAdd">+ Add building</button>
      <p class="muted small-note">A building no longer in use: untick <b>Active</b> — it drops out of the lists and the plan, and its old sheets stay in the reports.
        A new building's rooms are found in Beds24 when its name is part of the Beds24 property name (e.g. "Tall Tree" in "Tall Tree Apartments").</p>
      <p id="bErr" style="color:var(--red);min-height:1.2em"></p>
      <button class="btn gold small" id="bSave">Save buildings</button>`;
    const sync = () => {
      const set = (attr, key, f = (x) => x.value) => box.querySelectorAll(`[${attr}]`).forEach((x) => (list[+x.getAttribute(attr)][key] = f(x)));
      set("data-bn", "name"); set("data-bc", "code"); set("data-ba", "active", (x) => x.checked); set("data-bmx", "max", (x) => +x.value);
      set("data-bsl", "slot", (x) => +x.value); set("data-bmi", "mini", (x) => +x.value);
      set("data-bpi", "pillows", (x) => +x.value); set("data-bdt", "dailyTowels", (x) => x.checked); set("data-bol", "ownLaundry", (x) => x.checked); set("data-btw", "twins"); set("data-bar", "area"); set("data-bw", "with"); set("data-bsu", "sup"); set("data-bu", "usual");
    };
    box.querySelectorAll("[data-ba]").forEach((x) => (x.onchange = () => { sync(); draw(); }));
    $("#bAdd").onclick = () => { sync(); list.push({ name: "", code: "", active: true, max: 6, slot: 35, mini: 15, pillows: 2, dailyTowels: false, ownLaundry: false, twins: "", area: "CC", with: "", sup: "", usual: "" }); draw(); };
    $("#bSave").onclick = async () => {
      sync();
      try {
        const r = await api("buildings", { method: "POST", body: { list: list.filter((b) => b.name.trim()) } });
        Object.assign(linen.cfg, r);
        list.splice(0, list.length, ...r.buildingInfo.map((b) => ({ ...b })));
        toast("Buildings saved"); draw();
      } catch (e) { $("#bErr").textContent = e.message; }
    };
  };
  draw();
}

// ---------- what goes into every housekeeper's basket (filled in by itself each day)
async function renderBasketSetup(box, mgr = true) {
  let items;
  try { items = (await api("baskets/config")).items.map((i) => ({ ...i })); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  baskets.items = items.map((i) => ({ ...i }));
  if (!mgr) {
    box.innerHTML = `<div class="setrow"><b>Product</b><b>In each basket</b></div>${items.map((i) => `<div class="bline"><span>${esc(i.name)}</span><span>${i.qty || `<span class="muted small-note">only as extra</span>`}</span></div>`).join("")}
      <p class="muted small-note">A manager can add products or change the numbers.</p>`;
    return;
  }
  const draw = () => {
    box.innerHTML = `<p class="small-note" style="margin-top:0">The number is how many go into <b>every</b> basket each day. Put <b>0</b> for a product that is only given when needed (it can then be added with "Give extra").</p>
      <div class="setrow small-note muted"><span>Product</span><span>In each basket</span><span></span></div>
      ${items.map((i, n) => `<div class="setrow"><input class="t" data-bn="${n}" value="${esc(i.name)}" maxlength="50" placeholder="Product, e.g. Bleach (bottle)">
        <input class="t" data-bq="${n}" type="number" min="0" max="99" value="${i.qty}" style="max-width:80px" title="How many in each basket">
        <button class="btn light small" data-bx="${n}" title="Remove">✕</button></div>`).join("")}
      <div class="row wrap"><button class="btn light small" id="bAdd">+ Add product</button><button class="btn gold small" id="bSave">Save products</button></div>
      <p class="muted small-note">Changes apply to baskets filled from the next one onwards (baskets already out keep their list — use "Give extra" for those).</p>`;
    const sync = () => {
      box.querySelectorAll("[data-bn]").forEach((x) => (items[+x.dataset.bn].name = x.value));
      box.querySelectorAll("[data-bq]").forEach((x) => (items[+x.dataset.bq].qty = +x.value || 0));
    };
    box.querySelectorAll("[data-bx]").forEach((b) => (b.onclick = () => { sync(); items.splice(+b.dataset.bx, 1); draw(); }));
    box.querySelector("#bAdd").onclick = () => { sync(); items.push({ id: "", name: "", qty: 1 }); draw(); };
    box.querySelector("#bSave").onclick = async () => {
      sync();
      try { items = (await api("baskets/config", { method: "POST", body: { items } })).items.map((i) => ({ ...i })); toast("Products saved"); baskets.items = items.map((i) => ({ ...i })); draw(); }
      catch (e) { toast(e.message); }
    };
  };
  draw();
}

// ---------- fresh start: clear every sheet not yet approved, up to a date, so linen still out and losses start at zero
async function renderFreshStart(box) {
  const t = linen.cfg.today, yest = new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10);
  let upTo = box.dataset.upto || yest;
  const draw = async () => {
    box.innerHTML = `<p class="muted">Checking…</p>`;
    let r;
    try { r = await api("freshstart?upTo=" + upTo); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    box.innerHTML = `<p class="small-note" style="margin-top:0">Use this once, to start counting again from zero. Every daily sheet that is not yet approved, up to the date below, is closed as <b>"Cleared at fresh start"</b>. It comes off "Linen still out", and its shortages no longer count in the Month report. Nothing is deleted — each sheet keeps its history.</p>
      <div class="chips" style="margin:8px 0">
        <button class="chip ${upTo === yest ? "on" : ""}" data-up="${yest}">Up to yesterday</button>
        <button class="chip ${upTo === t ? "on" : ""}" data-up="${t}">Up to and including today</button></div>
      ${r.sheets ? `<p><b>${r.sheets} sheet${r.sheets === 1 ? "" : "s"}</b> from ${r.housekeepers} housekeeper${r.housekeepers === 1 ? "" : "s"} will be cleared${lnSum(r.out) ? ` — linen still out: <b>${esc(typesText(r.out))}</b>` : ""}.</p>
        ${upTo === t ? `<p class="warnline amber">Including today also clears linen housekeepers have out right now. Only do this at the end of the day.</p>` : ""}
        <label class="small-note">Note (optional)<input class="t" id="fsNote" maxlength="200" placeholder="e.g. Start of new system — old shortages written off"></label>
        <label class="small-note">Type <b>CLEAR</b> to confirm<input class="t" id="fsYes" autocomplete="off" style="max-width:160px"></label>
        <button class="btn gold" id="fsGo" style="margin-top:8px">Clear ${r.sheets} sheet${r.sheets === 1 ? "" : "s"}</button>`
      : `<p class="muted">Nothing to clear — every sheet up to ${esc(upTo)} is already approved ✓</p>`}
      ${r.last ? `<p class="muted small-note">Last fresh start: ${new Date(r.last.at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })} by ${esc(r.last.by)} (up to ${esc(r.last.upTo)}, ${r.last.sheets} sheets).</p>` : ""}`;
    box.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => { upTo = box.dataset.upto = b.dataset.up; draw(); }));
    if (box.querySelector("#fsGo")) box.querySelector("#fsGo").onclick = async () => {
      const yes = box.querySelector("#fsYes").value.trim().toUpperCase();
      if (yes !== "CLEAR") return toast("Type CLEAR to confirm");
      box.querySelector("#fsGo").disabled = true;
      try {
        const x = await api("freshstart", { method: "POST", body: { upTo, confirm: "CLEAR", note: box.querySelector("#fsNote").value } });
        linen.older = null; linen.report = null; linen.sheets = null;
        toast(`${x.sheets} sheets cleared — starting from zero`);
        draw();
      } catch (e) { toast(e.message); box.querySelector("#fsGo").disabled = false; }
    };
  };
  draw();
}
start();

// ---------- laundry production: machine loads per shift
const prod = { cfg: null, running: null, timer: null, date: null, shift: null, report: null };
const SHIFT_NAME = { A: "Morning 07:00–15:00", B: "Afternoon 15:00–23:00", C: "Night 23:00–07:00" };
const pItem = (id) => (prod.cfg.items.find((i) => i.id === id) || { name: id }).name;
const pMachine = (id) => prod.cfg.machines.find((m) => m.id === id);
const hm = (ts) => new Date(ts).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" });
const itemsText = (o) => Object.entries(o || {}).map(([k, v]) => `${v} ${pItem(k).toLowerCase()}`).join(", ");
const KIND_LABEL = { wash: "Washers", dry: "Dryers", line: "Drying lines", iron: "Ironing" };

async function prodCfg() {
  if (!prod.cfg) prod.cfg = await api("prod/config");
  return prod.cfg;
}

// when the current (or a given) shift began: Morning 07:00, Afternoon 15:00, Night 23:00 (Cape Town time)
const shiftStart = (n) => Date.parse(`${n.date}T${({ A: "07", B: "15", C: "23" })[n.shift]}:00:00+02:00`);
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + " min" : ""}`.trim() : `${m} min`);
async function renderFloor() {
  const app = $("#app");
  clearInterval(prod.timer);
  try {
    await prodCfg();
    const r = await api("prod/loads?running=1");
    const t = Date.now(), dryDone = (l) => l.kind === "dry" && l.minutes && t >= l.startedAt + l.minutes * 6e4;
    prod.running = r.loads.filter((l) => !dryDone(l)); prod.cfg.now = r.now; prod.status = r.status || {}; prod.recentWash = r.recentWash || [];
    prod.lastEnd = { ...(r.lastEnd || {}) };
    for (const l of r.loads.filter(dryDone)) prod.lastEnd[l.machine] = Math.max(prod.lastEnd[l.machine] || 0, l.startedAt + l.minutes * 6e4);
  } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  if (state.tab !== "floor") return;
  const now = Date.now(), slack = prod.cfg.slack || 10, start = shiftStart(prod.cfg.now);
  // how long a free washer/dryer has stood empty this shift (since it was last emptied, or since the shift began)
  const standing = (m) => {
    if (m.kind !== "wash") return 0; // dryers wait for the washers — see washWaiting below
    if (prod.status[m.id] || prod.running.some((l) => l.machine === m.id)) return 0;
    return Math.max(0, Math.round((now - Math.max(prod.lastEnd[m.id] || 0, start)) / 6e4));
  };
  const card = (m) => {
    if (m.multi || m.kind === "line") {
      const line = m.kind === "line";
      const batches = prod.running.filter((l) => l.machine === m.id);
      return `<div class="card mcard"><div class="mhead"><div><b>${esc(m.name)}</b><div class="muted small-note">${batches.length ? `${batches.length} batch${batches.length === 1 ? "" : "es"} ${line ? "hanging" : "being ironed"}` : line ? `Nothing hanging · ${Math.round(m.minutes / 6) / 10} h on the line` : "Not in use"}</div></div>
        <button class="btn gold small" data-start="${m.id}">${line ? "+ Hang a batch" : "+ Start ironing"}</button></div>
        ${batches.map((l) => {
          const due = l.minutes ? l.startedAt + l.minutes * 6e4 : null, ready = line && due && now >= due;
          return `<div class="mline ${ready ? "ready" : ""}"><span>${esc(itemsText(l.items))}<br><small class="muted">${line ? "Hung" : "Started"} ${hm(l.startedAt)} by ${esc(l.startedBy)} · ${Math.round((now - l.startedAt) / 6e4)} min</small>
            ${line ? `<br><small>${ready ? `<b class="ok">Dry — finish it in a dryer (${prod.cfg.machines.find((x) => x.kind === "dry")?.finishMinutes || 20} min)</b>` : `To the dryer at about ${hm(due)}`}</small>` : ""}</span>
          <button class="btn green small" data-finish="${l.key}">${line ? "Take down" : "Finished"}</button></div>`;
        }).join("")}</div>`;
    }
    const l = prod.running.find((x) => x.machine === m.id);
    const down = prod.status[m.id];
    if (down) return `<div class="card mcard down"><div class="mhead"><div><b>${esc(m.id)}</b> · ${esc(m.name)}
        <div class="small-note"><b>Out of order</b> — ${esc(down.note)}</div><div class="muted small-note">Marked by ${esc(down.by)}, ${new Date(down.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" })}</div></div>
      <button class="btn light small" data-up="${m.id}">Back in use</button></div></div>`;
    if (!l) {
      const st = standing(m);
      let lvl = st > slack * 3 ? "idle2" : st > slack ? "idle1" : "";
      if (m.kind === "dry" && washWaiting.length) lvl = "idle1";
      return `<div class="card mcard free ${lvl}"><div class="mhead"><div><b>${esc(m.id)}</b> · ${esc(m.name)}<div class="muted small-note">Free · ${m.kind === "iron" ? Object.entries(m.cap).map(([k, v]) => `${v} ${pItem(k).toLowerCase()}`).join(" / ") + " per hour" : `${m.minutes} min cycle`}</div>
        ${m.kind === "dry" && washWaiting.length ? `<div class="small-note idlemsg">Free while ${esc(washWaiting.map((x) => x.machine).join(", "))} ${washWaiting.length === 1 ? "has" : "have"} washing waiting — move it here</div>`
          : lvl ? `<div class="small-note idlemsg">Standing empty ${fmtMin(st)} — load it</div>` : ""}</div>
      <div class="col"><button class="btn gold small" data-start="${m.id}">${m.kind === "iron" ? "Start ironing" : "Start load"}</button>${m.kind === "wash" || m.kind === "dry" ? `<button class="linkbtn" data-down="${m.id}">Out of order?</button>` : ""}</div></div></div>`;
    }
    const mins = l.minutes || m.minutes || 0;
    const due = mins ? l.startedAt + mins * 6e4 : null, late = due && now > due + slack * 6e4;
    const pct = mins ? Math.min(100, Math.round(((now - l.startedAt) / (mins * 6e4)) * 100)) : 0;
    return `<div class="card mcard ${late ? "late" : "busy"}"><div class="mhead"><div><b>${esc(m.id)}</b> · ${esc(m.name)}
        <div class="small-note">${esc(itemsText(l.items))}${l.finishing ? " · finishing" : ""}</div>
        <div class="muted small-note">Started ${hm(l.startedAt)} by ${esc(l.startedBy)}${!due ? "" : late ? ` · <b class="neg">Ready at ${hm(due)} — waiting to be emptied ${fmtMin(Math.round((now - due) / 6e4))}</b>` : ` · ready about ${hm(due)}`}</div></div>
      ${m.kind === "iron" ? `<div class="col"><button class="btn gold small" data-nextbin="${m.id}">Next bin</button><button class="btn green small" data-finish="${l.key}">Last bin done</button></div>`
        : due && now >= due ? `<div class="col"><button class="btn gold small" data-start="${m.id}">Load again</button><button class="linkbtn" data-finish="${l.key}">Emptied only</button></div>` : ""}</div>
      <div class="pbar"><span style="width:${pct}%"></span></div></div>`;
  };
  const groups = ["wash", "line", "dry", "iron"].map((k) => [k, prod.cfg.machines.filter((m) => m.kind === k)]).filter(([, ms]) => ms.length);
  const late = prod.running.filter((l) => { const m = pMachine(l.machine); return m && m.kind !== "line" && m.kind !== "iron" && l.minutes && now > l.startedAt + (l.minutes + slack) * 6e4; }).length;
  const idle = prod.cfg.machines.filter((m) => standing(m) > slack);
  // wet linen waiting: a wash finished (past its time + allowed minutes) while a dryer stands free
  const washWaiting = prod.running.filter((l) => l.kind === "wash" && l.minutes && now > l.startedAt + (l.minutes + slack) * 6e4);
  const freeDryers = prod.cfg.machines.filter((m) => m.kind === "dry" && !prod.status[m.id] && !prod.running.some((l) => l.machine === m.id));
  const lostNow = idle.reduce((a, m) => a + standing(m) - slack, 0);
  const dryLines = prod.running.filter((l) => l.kind === "line" && l.minutes && now >= l.startedAt + l.minutes * 6e4).length;
  app.innerHTML = `<p class="muted center" style="margin:4px 0 10px">${esc(SHIFT_NAME[prod.cfg.now.shift])} shift · ${esc(prod.cfg.now.date)}</p>
    ${idle.length || late ? `<p class="warnline red"><b>Machines standing:</b> ${[idle.length ? `${idle.length} washer${idle.length === 1 ? "" : "s"} empty (${esc(idle.map((m) => m.id).join(", "))})` : "", late ? `${late} finished but not emptied` : ""].filter(Boolean).join(" · ")}. Each one has ${slack} minutes to be emptied and loaded again.${lostNow ? ` Washer time lost right now: ${fmtMin(lostNow)}.` : ""}</p>` : ""}
    ${washWaiting.length && freeDryers.length ? `<p class="warnline red"><b>Wet linen waiting:</b> ${esc(washWaiting.map((x) => x.machine).join(", "))} finished while ${freeDryers.length} dryer${freeDryers.length === 1 ? " is" : "s are"} free — move it to a dryer.</p>` : ""}
    ${dryLines ? `<p class="warnline green">${dryLines} batch${dryLines === 1 ? " has" : "es have"} been on the line long enough — take ${dryLines === 1 ? "it" : "them"} down and finish in a dryer.</p>` : ""}
    ${groups.map(([k, ms]) => `<h3>${KIND_LABEL[k]}</h3>${ms.map(card).join("")}`).join("")}`;
  app.querySelectorAll("[data-start]").forEach((b) => (b.onclick = () => { const m = pMachine(b.dataset.start); m.kind === "iron" && !m.multi ? binPicker(m, false) : loadForm(m); }));
  app.querySelectorAll("[data-nextbin]").forEach((b) => (b.onclick = () => binPicker(pMachine(b.dataset.nextbin), true)));
  const setStatus = async (id, body) => { try { await api(`prod/machines/${id}/status`, { method: "POST", body }); $("#sheet").classList.add("hidden"); renderFloor(); } catch (e) { toast(e.message); } };
  app.querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => setStatus(b.dataset.up, { down: false })));
  app.querySelectorAll("[data-down]").forEach((b) => (b.onclick = () => openSheet(`<h2>${esc(b.dataset.down)} out of order</h2>
    <p class="muted">It will not be counted as standing empty until it is marked back in use.</p>
    <label class="f" for="dnN">What is wrong with it?</label><input id="dnN" class="t" maxlength="200">
    <div class="row" style="margin-top:10px"><button class="btn light" data-close>Back</button><button class="btn gold" id="dnOk">Mark out of order</button></div>`,
    (sh) => (sh.querySelector("#dnOk").onclick = () => setStatus(b.dataset.down, { down: true, note: sh.querySelector("#dnN").value })))));
  app.querySelectorAll("[data-finish]").forEach((b) => (b.onclick = () => finishForm(prod.running.find((l) => l.key === b.dataset.finish))));
  prod.timer = setInterval(() => { if (state.tab === "floor" && $("#sheet").classList.contains("hidden")) renderFloor(); }, 60000);
}

// ironing bin by bin: one tap starts a bin of one item, filled to the standard (10 sheets, 6 covers, 60 pillowcases);
// starting the next bin marks the one before as done, so each bin's own time is kept and compared with the standard
function binPicker(m, next) {
  const bin = m.bin || {}, opts = prod.cfg.items.filter((i) => bin[i.id]);
  if (!opts.length) return loadForm(m);
  const stdMin = (id, q) => (m.cap[id] ? Math.round((q / m.cap[id]) * 60) : null);
  openSheet(`<h2>${next ? "Next bin" : "Start ironing"} · ${esc(m.name)}</h2>
    <p class="muted">${next ? "The bin being ironed now is marked as done when you start the next one." : "Tap what is in the bin."}</p>
    ${opts.map((i) => `<div class="binrow"><button class="btn gold binbtn" data-item="${i.id}">${esc(i.name)}<br><small>bin of ${bin[i.id]}${stdMin(i.id, bin[i.id]) ? ` · ${stdMin(i.id, bin[i.id])} min` : ""}</small></button>
      <label class="small-note">Not a full bin?<input type="number" inputmode="numeric" min="1" max="999" class="t" id="bq_${i.id}" placeholder="${bin[i.id]}"></label></div>`).join("")}
    <p id="bErr2" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn light" id="bMixed">Mixed batch instead</button></div>`, (s) => {
    s.querySelector("#bMixed").onclick = () => { $("#sheet").classList.add("hidden"); loadForm(m); };
    s.querySelectorAll("[data-item]").forEach((b) => (b.onclick = async () => {
      const id = b.dataset.item, q = +(s.querySelector("#bq_" + id).value || bin[id]);
      b.disabled = true;
      try {
        await api("prod/loads", { method: "POST", body: { machine: m.id, items: { [id]: q }, bin: true, next: !!next } });
        toast(`${next ? "Next bin" : "Bin"} started: ${q} ${pItem(id).toLowerCase()}${stdMin(id, q) ? ` · about ${stdMin(id, q)} min` : ""}`);
        $("#sheet").classList.add("hidden"); renderFloor();
      } catch (e) { s.querySelector("#bErr2").textContent = e.message; b.disabled = false; }
    }));
  });
}

function loadForm(m) {
  const iron = m.kind === "iron";
  const items = m.kind === "line" || (iron && !Object.keys(m.cap).length) ? prod.cfg.items : prod.cfg.items.filter((i) => m.cap[i.id]);
  openSheet(`<h2>${m.kind === "line" ? "Hang a batch" : iron ? `Start ironing · ${esc(m.name)}` : `Start load · ${esc(m.id)}`}</h2>
    <p class="muted">${esc(m.name)}${m.kind === "line" ? ` · about ${Math.round(m.minutes / 6) / 10} h, then ${m.finishMinutes || prod.cfg.machines.find((x) => x.kind === "dry")?.finishMinutes || 20} min in a dryer` : iron ? "" : ` · ${m.minutes} min`}</p>
    ${m.kind === "dry" || m.kind === "line" ? fromField(m) : ""}
    <label class="f">What is in it</label>
    <div class="qgrid">${items.map((i) => { const bin = iron && m.bin && m.bin[i.id];
      return `<label class="qrow"><span>${esc(i.name)}${m.cap[i.id] ? `<br><small class="muted">${iron ? `${m.cap[i.id]} per hour` : `full load ${m.cap[i.id]}`}</small>` : ""}
        ${bin ? `<br><small class="muted">Full bin ${bin}${m.cap[i.id] ? ` ≈ ${Math.round((bin / m.cap[i.id]) * 60)} min` : ""}</small>` : ""}</span>
      <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="ld_${i.id}" placeholder="0">
      ${bin ? `<button type="button" class="btn light small" data-bin="${i.id}">+1 bin</button>` : ""}</label>`; }).join("")}</div>
    ${iron && Object.keys(m.cap).length ? `<p class="muted" id="ldTime" style="margin-top:8px"></p>` : ""}
    ${m.kind === "line" || iron ? "" : `<div class="fillbox"><span>How full</span><div class="pbar"><span id="ldBar" style="width:0%"></span></div><b id="ldPct">0%</b></div>`}
    ${m.kind === "dry" ? `<label class="small-note" style="display:block;margin-top:8px"><input type="checkbox" id="ldFin"> Finishing: these came off the drying lines (${m.finishMinutes || 20} min)</label>` : ""}
    <label class="f" for="ldNote">Note (optional)</label><input id="ldNote" class="t" maxlength="200">
    <p id="ldErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn gold" id="ldSave">${m.kind === "line" ? "Hang" : "Start"}</button></div>`, (s) => {
    const read = () => Object.fromEntries(items.map((i) => [i.id, +(s.querySelector("#ld_" + i.id).value || 0)]));
    const upd = () => {
      if (iron && s.querySelector("#ldTime")) {
        const q = read(), mins = Math.round(Object.entries(q).reduce((a, [k, v]) => a + (m.cap[k] ? v / m.cap[k] : 0), 0) * 60);
        const bins = m.bin ? Object.entries(q).reduce((a, [k, v]) => a + (m.bin[k] ? v / m.bin[k] : 0), 0) : 0;
        s.querySelector("#ldTime").textContent = mins ? `${bins ? `${Math.round(bins * 10) / 10} bin${Math.round(bins * 10) === 10 ? "" : "s"} · ` : ""}At the normal rate this takes about ${mins} min — done about ${hm(Date.now() + mins * 6e4)}.` : "";
      }
      if (m.kind === "line" || iron) return;
      const q = read(), f = Object.entries(q).reduce((a, [k, v]) => a + (m.cap[k] ? v / m.cap[k] : 0), 0), pct = Math.round(f * 100);
      s.querySelector("#ldBar").style.width = Math.min(100, pct) + "%";
      s.querySelector("#ldBar").className = pct > 105 ? "over" : pct < 70 ? "low" : "";
      s.querySelector("#ldPct").textContent = pct + "%" + (pct > 105 ? " — too full" : pct && pct < 70 ? " — half empty" : "");
    };
    s.querySelectorAll(".qgrid input").forEach((x) => (x.oninput = upd));
    // ironing: one tap adds a full bin of that item (filled to the standard)
    s.querySelectorAll("[data-bin]").forEach((b) => (b.onclick = (e) => {
      e.preventDefault();
      const x = s.querySelector("#ld_" + b.dataset.bin);
      x.value = (+x.value || 0) + m.bin[b.dataset.bin]; x.dataset.typed = 1; upd();
    }));
    // picking a washer fills in what was in it; picking a batch from the lines ticks "finishing"
    const pickFrom = () => {
      const r = s.querySelector("[name=ldFrom]:checked"), src = r && [...prod.running, ...(prod.recentWash || [])].find((l) => l.key === r.value);
      if (!src) return;
      // fill in what was in the washer — at most one full load of this machine (a big wash may need two dryers)
      for (const i of items) { const x = s.querySelector("#ld_" + i.id); if (x && !x.dataset.typed) { const q = src.items[i.id] || 0; x.value = (m.cap[i.id] ? Math.min(q, m.cap[i.id]) : q) || ""; } }
      if (s.querySelector("#ldFin")) s.querySelector("#ldFin").checked = src.kind === "line";
      upd();
    };
    s.querySelectorAll(".qgrid input").forEach((x) => x.addEventListener("input", () => (x.dataset.typed = 1)));
    s.querySelectorAll("[name=ldFrom]").forEach((x) => (x.onchange = pickFrom));
    pickFrom();
    s.querySelector("#ldSave").onclick = async () => {
      const btn = s.querySelector("#ldSave"); btn.disabled = true;
      try {
        const fr = s.querySelector("[name=ldFrom]:checked");
        await api("prod/loads", { method: "POST", body: { machine: m.id, from: fr && fr.value !== "none" ? fr.value : undefined, items: read(), note: s.querySelector("#ldNote").value, finishing: !!(s.querySelector("#ldFin") || {}).checked } });
        toast(m.kind === "line" ? "Batch hung" : iron ? "Ironing started" : `${m.id} started`); $("#sheet").classList.add("hidden"); renderFloor();
      } catch (e) { s.querySelector("#ldErr").textContent = e.message; btn.disabled = false; }
    };
  });
}

// which washer (or batch on the lines) a dryer load / line batch comes from — the oldest finished one is chosen
function fromField(m) {
  const now = Date.now();
  const cands = prod.running.filter((l) => (l.kind === "wash" && l.minutes && now >= l.startedAt + l.minutes * 6e4) || (m.kind === "dry" && l.kind === "line"))
    .sort((a, b) => (a.kind === "line") - (b.kind === "line") || (a.startedAt + (a.minutes || 0) * 6e4) - (b.startedAt + (b.minutes || 0) * 6e4));
  if (m.kind === "dry") cands.push(...(prod.recentWash || []).sort((a, b) => b.endedAt - a.endedAt));
  const lbl = (l) => l.kind === "line" ? `From the lines · ${esc(itemsText(l.items))} · hung ${hm(l.startedAt)}`
    : l.endedAt ? `${esc(l.machine)} · rest of the load (emptied ${hm(l.endedAt)}) · ${esc(itemsText(l.items))}`
    : `${esc(l.machine)} · ${esc(itemsText(l.items))} · finished ${hm(l.startedAt + l.minutes * 6e4)}`;
  return `<label class="f">Where does it come from?</label>
    <div class="fromlist">${cands.map((l, i) => `<label class="fromopt"><input type="radio" name="ldFrom" value="${esc(l.key)}" ${i === 0 ? "checked" : ""}> ${lbl(l)}</label>`).join("")}
      <label class="fromopt"><input type="radio" name="ldFrom" value="none" ${cands.length ? "" : "checked"}> Not from a washer${m.kind === "dry" ? " or the lines" : ""}</label></div>
    <p class="muted small-note">The washer you choose is counted as emptied now. If a wash does not fit in one dryer, load the rest in another dryer and choose "rest of the load".</p>`;
}

function finishForm(l) {
  if (!l) return;
  const m = pMachine(l.machine) || { name: l.machineName, kind: l.kind };
  openSheet(`<h2>${m.kind === "line" ? "Take down" : m.kind === "iron" ? "Ironing finished" : `Finish · ${esc(l.machine)}`}</h2>
    <p class="muted">${esc(itemsText(l.items))} · started ${hm(l.startedAt)} by ${esc(l.startedBy)}</p>
    ${photoField("fn", "Photo coming out (optional)", "Take photo")}
    <label class="f" for="fnNote">Note (optional — e.g. stains, damage, still damp)</label><input id="fnNote" class="t" maxlength="200">
    <p id="fnErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn green" id="fnSave">${m.kind === "line" ? "Taken down" : "Finished"}</button></div>`, (s) => {
    s.querySelector("#fnNo").closest("label").classList.add("hidden");
    const photo = wirePhoto(s, "fn");
    s.querySelector("#fnSave").onclick = async () => {
      try {
        await api(`prod/loads/${encodeURIComponent(l.key)}/finish`, { method: "POST", body: { photo: photo().slipPhoto, note: s.querySelector("#fnNote").value } });
        toast("Done"); $("#sheet").classList.add("hidden"); renderFloor();
      } catch (e) { s.querySelector("#fnErr").textContent = e.message; }
    };
  });
}

// ---------- shift report
async function renderShift() {
  const app = $("#app");
  try { await prodCfg(); } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  prod.date = prod.date || prod.cfg.now.date; prod.shift = prod.shift || prod.cfg.now.shift;
  if (!prod.report || prod.report.date !== prod.date) {
    app.innerHTML = `<p class="muted center pad">Loading…</p>`;
    try { const r = await api(`prod/loads?from=${prod.date}`); prod.report = { date: prod.date, loads: r.loads }; }
    catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    if (state.tab !== "shift") return;
  }
  const mgr = state.user.role === "manager", now = Date.now();
  if (!prod.status) { try { prod.status = (await api("prod/loads?running=1")).status || {}; } catch { prod.status = {}; } }
  const live = prod.date === prod.cfg.now.date && prod.shift === prod.cfg.now.shift; // shift still going: don't flag low use yet
  const all = prod.report.loads.filter((l) => l.shift === prod.shift);
  const loads = all.filter((l) => !l.void);
  const pieces = (l) => Object.values(l.items).reduce((a, b) => a + b, 0);
  const sum = (arr) => arr.reduce((a, l) => a + pieces(l), 0);
  const wash = loads.filter((l) => l.kind === "wash"), dry = loads.filter((l) => l.kind === "dry"), line = loads.filter((l) => l.kind === "line"), ironed = loads.filter((l) => l.kind === "iron");
  // ironing: pieces per hour against the normal rate
  const ironRows = prod.cfg.machines.filter((m) => m.kind === "iron").map((m) => {
    const ls = ironed.filter((l) => l.machine === m.id && l.endedAt);
    const hours = ls.reduce((a, l) => a + (l.endedAt - l.startedAt), 0) / 36e5;
    const target = ls.filter((l) => l.minutes).reduce((a, l) => a + l.minutes, 0) / 60, actual = ls.filter((l) => l.minutes).reduce((a, l) => a + (l.endedAt - l.startedAt), 0) / 36e5;
    const per = {}; for (const l of ls) for (const [k, v] of Object.entries(l.items || {})) per[k] = (per[k] || 0) + v;
    // bins ironed one by one: actual minutes per bin against the standard for the same number of pieces
    const binsBy = {};
    for (const l of ls.filter((x) => x.bin)) {
      const [k, q] = Object.entries(l.items || {})[0] || [];
      if (!k) continue;
      const b = (binsBy[k] = binsBy[k] || { n: 0, pieces: 0, actual: 0, std: 0 });
      b.n++; b.pieces += q; b.actual += (l.endedAt - l.startedAt) / 6e4; b.std += l.minutes || 0;
    }
    const bins = m.bin ? Object.entries(per).reduce((a, [k, v]) => a + (m.bin[k] ? v / m.bin[k] : 0), 0) : 0;
    return { m, n: ls.length, pieces: sum(ls), per, bins, binsBy, hours, perHour: hours ? Math.round(sum(ls) / hours) : 0, pace: actual ? Math.round((target / actual) * 100) : null };
  }).filter((r) => r.n || r.m.id === "I01");
  // the items that went through the ironers this shift (sheets, covers, pillowcases …), each in its own column
  const ironItems = prod.cfg.items.filter((i) => ironRows.some((r) => r.per[i.id]) || prod.cfg.machines.some((m) => m.kind === "iron" && (m.bin || {})[i.id]));
  const rows = prod.cfg.machines.filter((m) => m.kind === "wash" || m.kind === "dry").map((m) => {
    const ls = loads.filter((l) => l.machine === m.id);
    const busy = ls.reduce((a, l) => a + ((l.endedAt || Math.min(now, l.startedAt + (l.minutes || m.minutes) * 6e4)) - l.startedAt), 0) / 6e4;
    const possible = Math.floor(480 / m.minutes);
    const fills = ls.filter((l) => l.fill !== null);
    const fill = fills.length ? Math.round((fills.reduce((a, l) => a + l.fill, 0) / fills.length) * 100) : null;
    // standing empty: gaps between loads (and before the first / after the last) beyond the minutes allowed to reload
    // waiting to be emptied: time a finished load stayed in the machine beyond the minutes allowed
    const slack = prod.cfg.slack || 10, s0 = shiftStart({ date: prod.date, shift: prod.shift }), s1 = Math.min(now, s0 + 8 * 36e5);
    let cur = s0, idle = 0, wait = 0;
    for (const l of [...ls].sort((a, b) => a.startedAt - b.startedAt)) {
      idle += Math.max(0, (l.startedAt - cur) / 6e4 - slack);
      const due = l.startedAt + (l.minutes || m.minutes) * 6e4, end = l.endedAt || (l.kind === "dry" ? Math.min(now, due) : now); // a dryer is done at the end of its cycle
      wait += Math.max(0, (end - due) / 6e4 - slack);
      cur = Math.max(cur, end);
    }
    if (s1 > cur) idle += Math.max(0, (s1 - cur) / 6e4 - slack);
    if (m.kind !== "wash" || (live && prod.status && prod.status[m.id])) idle = 0; // dryers wait for the washers; a broken machine is not standing
    return { m, n: ls.length, possible, pieces: sum(ls), busyH: busy / 60, busyPct: Math.round((busy / 480) * 100), fill, idle: Math.round(idle), wait: Math.round(wait) };
  });
  const byItem = {};
  for (const l of wash) for (const [k, v] of Object.entries(l.items)) byItem[k] = (byItem[k] || 0) + v;
  // per person: loads put in, loads taken out, pieces, and the times she recorded something —
  // the longest stretch with nothing recorded shows who was not keeping the machines going
  const people = {};
  const P = (n) => (people[n] = people[n] || { loads: 0, emptied: 0, pieces: 0, washed: 0, dried: 0, times: [] });
  const s0 = shiftStart({ date: prod.date, shift: prod.shift }), s1 = Math.min(now, s0 + 8 * 36e5);
  for (const l of loads) {
    const p = P(l.startedBy); p.loads++; p.pieces += pieces(l); p.times.push(l.startedAt);
    if (l.kind === "wash") p.washed += pieces(l); if (l.kind === "dry") p.dried += pieces(l);
    if (l.endedAt && l.endedBy && l.endedAt <= s0 + 8 * 36e5) { const q = P(l.endedBy); q.emptied++; q.times.push(l.endedAt); }
  }
  for (const p of Object.values(people)) {
    const t = p.times.filter((x) => x >= s0 && x <= s1).sort((a, b) => a - b);
    p.first = t[0]; p.last = t[t.length - 1];
    let gap = 0;
    for (let i = 1; i < t.length; i++) gap = Math.max(gap, t[i] - t[i - 1]);
    if (live && p.last) gap = Math.max(gap, now - p.last); // still on shift: time since she last recorded anything
    p.gap = Math.round(gap / 6e4); p.sinceLast = live && p.last ? Math.round((now - p.last) / 6e4) : null;
  }
  const thumb = (k) => (k ? `<img class="lthumb" data-ph="${esc(k)}" src="${photoUrl(k)}" alt="">` : "");
  app.innerHTML = `<div class="filters">
      <input type="date" id="shDate" class="t" value="${esc(prod.date)}" style="max-width:170px">
      <select id="shShift" class="t" style="max-width:240px">${Object.entries(SHIFT_NAME).map(([k, v]) => `<option value="${k}" ${prod.shift === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
    <div class="tiles">
      <div class="tile"><b>${wash.length}</b><span>Wash loads</span></div>
      <div class="tile"><b>${sum(wash)}</b><span>Pieces washed</span></div>
      <div class="tile"><b>${sum(dry)}</b><span>Pieces dried</span></div>
      <div class="tile"><b>${sum(line)}</b><span>Pieces hung</span></div>
      <div class="tile"><b>${sum(ironed)}</b><span>Pieces ironed</span></div></div>
    ${Object.keys(byItem).length ? `<p class="muted" style="margin:4px">Washed: ${esc(Object.entries(byItem).map(([k, v]) => `${v} ${pItem(k).toLowerCase()}`).join(" · "))}</p>` : ""}
    <h3>Machines this shift (8 hours)</h3>
    ${(() => { const lost = rows.reduce((a, r) => a + r.idle + r.wait, 0); return lost ? `<p class="warnline ${lost > 120 ? "red" : "amber"}"><b>Machine time lost this shift: ${fmtMin(lost)}</b> — standing empty ${fmtMin(rows.reduce((a, r) => a + r.idle, 0))}, finished loads waiting to be emptied ${fmtMin(rows.reduce((a, r) => a + r.wait, 0))}.</p>` : ""; })()}
    <div class="tablewrap"><table class="lntable"><thead><tr><th>Machine</th><th>Loads</th><th>Possible</th><th>Pieces</th><th>Avg full</th><th>Busy</th><th>Standing empty</th><th>Waiting to be emptied</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${esc(r.m.id)} <small class="muted">${esc(r.m.name)}</small></td><td>${r.n}</td><td>${r.possible}</td><td>${r.pieces}</td>
        <td class="${r.fill !== null && r.fill < 70 ? "slipoff" : ""}">${r.fill === null ? "–" : r.fill + "%"}</td>
        <td class="${!live && r.busyPct < 50 ? "slipoff" : ""}">${r.busyH.toFixed(1)} h · ${r.busyPct}%</td>
        <td class="${r.idle > 60 ? "neg" : r.idle > 0 ? "slipoff" : ""}">${live && prod.status && prod.status[r.m.id] ? `<small>Out of order</small>` : r.m.kind !== "wash" ? `<small class="muted">n/a</small>` : r.idle ? fmtMin(r.idle) : "–"}</td>
        <td class="${r.wait > 30 ? "neg" : r.wait > 0 ? "slipoff" : ""}">${r.wait ? fmtMin(r.wait) : "–"}</td></tr>`).join("")}</tbody></table></div>
    ${live ? `<p class="muted small-note">This shift is still running — the figures grow as loads are recorded.</p>` : ""}
    <p class="muted small-note">Possible = how many full cycles fit in 8 hours. Avg full = how full the loads were, against the full-load sizes in Settings (orange under 70%). Standing empty (washers only — dryers wait for the washers) and waiting to be emptied count only the time beyond the ${prod.cfg.slack || 10} minutes allowed to empty and reload (Settings).</p>
    <h3>Ironing</h3>
    <div class="tablewrap"><table class="lntable"><thead><tr><th></th><th>Batches</th><th>Bins</th>${ironItems.map((i) => `<th>${esc(i.name)}</th>`).join("")}<th>Pieces</th><th>Hours</th><th>Per hour</th><th>Pace</th></tr></thead>
      <tbody>${ironRows.map((r) => `<tr><td>${esc(r.m.name)}</td><td>${r.n}</td><td>${r.bins ? Math.round(r.bins * 10) / 10 : "–"}</td>${ironItems.map((i) => `<td>${r.per[i.id] || ""}</td>`).join("")}<td>${r.pieces}</td><td>${r.hours.toFixed(1)}</td><td>${r.perHour}</td>
        <td class="${r.pace !== null && r.pace < 80 ? "slipoff" : ""}">${r.pace === null ? "–" : r.pace + "%"}</td></tr>`).join("")}</tbody></table></div>
    ${ironRows.some((r) => Object.keys(r.binsBy).length) ? `<h3>Ironing bin by bin</h3>
    <div class="tablewrap"><table class="lntable"><thead><tr><th></th><th>Item</th><th>Bins</th><th>Pieces</th><th>Average per bin</th><th>Standard per bin</th><th>Pace</th></tr></thead>
      <tbody>${ironRows.flatMap((r) => Object.entries(r.binsBy).map(([k, b]) => { const pace = b.actual ? Math.round((b.std / b.actual) * 100) : null;
        return `<tr><td>${esc(r.m.name)}</td><td>${esc(pItem(k))}</td><td>${b.n}</td><td>${b.pieces}</td><td>${Math.round(b.actual / b.n)} min</td><td>${Math.round(b.std / b.n)} min</td>
          <td class="${pace !== null && pace < 80 ? "slipoff" : ""}">${pace === null ? "–" : pace + "%"}</td></tr>`; })).join("")}</tbody></table></div>` : ""}
    <p class="muted small-note">Bins = full bins to the standard (10 sheets, 6 covers or 60 pillowcases). Pace = time it should take at the normal rate (e.g. 20 covers, 25 sheets or 60 pillowcases an hour) against the time it took. 100% = on target; orange under 80%.</p>
    <h3>By person</h3>
    ${Object.keys(people).length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th></th><th>Loads in</th><th>Loads out</th><th>Pieces washed</th><th>Pieces dried</th><th>First – last</th><th>Longest with nothing recorded</th></tr></thead>
      <tbody>${Object.entries(people).sort((a, b) => b[1].gap - a[1].gap).map(([k, p]) => `<tr class="${p.gap > 90 ? "rowbad" : p.gap > 60 ? "rowwarn" : ""}"><td>${esc(k)}</td><td>${p.loads}</td><td>${p.emptied}</td><td>${p.washed}</td><td>${p.dried}</td>
        <td>${p.first ? `${hm(p.first)} – ${hm(p.last)}` : "–"}</td>
        <td class="${p.gap > 90 ? "neg" : p.gap > 60 ? "slipoff" : ""}">${p.gap ? fmtMin(p.gap) : "–"}${p.sinceLast !== null && p.sinceLast > 60 ? ` <small>(nothing since ${hm(p.last)})</small>` : ""}</td></tr>`).join("")}</tbody></table></div>
      <p class="muted small-note">Loads in / out = machines she loaded and emptied (washers, dryers, lines and ironing). Longest with nothing recorded: orange over 1 hour, red over 1½ hours. Someone on shift who recorded nothing at all does not appear here.</p>` : `<p class="muted">Nothing recorded this shift.</p>`}
    <h3>Every load</h3>
    ${all.length ? all.map((l) => `<div class="card lload ${l.void ? "void" : ""}"><div class="mhead"><div>
        <b>${esc(l.kind === "line" ? "Lines" : l.kind === "iron" ? (pMachine(l.machine)?.name || l.machine) : l.machine)}</b> · ${hm(l.startedAt)}–${l.endedAt ? hm(l.endedAt) : "running"} · ${esc(l.startedBy)}${l.finishing ? " · finishing" : ""}
        <div class="small-note">${esc(itemsText(l.items))}${l.fill !== null ? ` · ${Math.round(l.fill * 100)}% full` : ""}</div>
        ${l.note ? `<div class="muted small-note">${esc(l.note)}</div>` : ""}
        ${l.void ? `<div class="small-note neg">Cancelled by ${esc(l.void.by)}: ${esc(l.void.why)}</div>` : ""}</div>
        <div class="row">${thumb(l.photoIn)}${thumb(l.photoOut)}${mgr && !l.void ? `<button class="btn light small" data-void="${esc(l.key)}">Cancel</button>` : ""}</div></div></div>`).join("")
      : `<div class="empty">No loads in this shift.</div>`}
    <button class="btn light" onclick="window.print()" style="margin-top:12px">Print / save as PDF</button>`;
  $("#shDate").onchange = (e) => { if (e.target.value) { prod.date = e.target.value; renderShift(); } };
  $("#shShift").onchange = (e) => { prod.shift = e.target.value; renderShift(); };
  app.querySelectorAll("[data-ph]").forEach((i) => (i.onclick = () => showPhoto(i.dataset.ph, () => $("#sheet").classList.add("hidden"))));
  app.querySelectorAll("[data-void]").forEach((b) => (b.onclick = () => openSheet(`<h2>Cancel this load</h2><p class="muted">It stays in the list, marked cancelled, and is left out of the totals.</p>
    <label class="f" for="vWhy">Why (required)</label><input id="vWhy" class="t" maxlength="200"><p id="vErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Back</button><button class="btn gold" id="vOk">Cancel the load</button></div>`, (s) => {
    s.querySelector("#vOk").onclick = async () => {
      try { await api(`prod/loads/${encodeURIComponent(b.dataset.void)}/void`, { method: "POST", body: { note: s.querySelector("#vWhy").value } }); prod.report = null; $("#sheet").classList.add("hidden"); renderShift(); }
      catch (e) { s.querySelector("#vErr").textContent = e.message; }
    };
  })));
}

// ---------- machine settings (managers)
async function renderMachineSetup(box) {
  try { await prodCfg(); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const items = prod.cfg.items.map((i) => ({ ...i }));
  const ms = prod.cfg.machines.map((m) => ({ ...m, cap: { ...m.cap } }));
  const draw = () => {
    box.innerHTML = `<p class="muted small-note" style="margin:0 0 8px">Washers and dryers: full load = how many of one item fill the machine on its own. Dryers: "finish" = minutes for towels and covers that come off the lines. Lines: how long a batch hangs. Ironing: pieces per hour.</p>
      ${ms.map((m, i) => `<div class="mset"><div class="setrow"><input class="t" data-mid="${i}" value="${esc(m.id)}" maxlength="10" style="flex:0 0 80px">
        <input class="t" data-mn="${i}" value="${esc(m.name)}" maxlength="40">
        <select class="t" data-mk="${i}" style="flex:0 0 120px">${Object.entries({ wash: "Washer", dry: "Dryer", line: "Lines", iron: "Ironing" }).map(([k, v]) => `<option value="${k}" ${m.kind === k ? "selected" : ""}>${v}</option>`).join("")}</select>
        ${m.kind === "iron" ? "" : `<span class="rin" style="flex:0 0 ${m.kind === "line" ? 150 : 110}px"><input class="t" data-mm="${i}" type="number" min="10" max="${m.kind === "line" ? 1440 : 300}" value="${m.minutes}"> min${m.kind === "line" ? " on line" : ""}</span>`}
        ${m.kind === "dry" ? `<span class="rin" style="flex:0 0 150px"><input class="t" data-mf="${i}" type="number" min="5" max="120" value="${m.finishMinutes || 20}"> min finish</span>` : ""}
        <button class="btn light small" data-mx="${i}" title="Remove">✕</button></div>
        ${m.kind === "line" ? "" : `${m.kind === "iron" ? `<p class="muted small-note" style="margin:4px 0">Pieces per hour (leave empty if there is no normal rate)</p>` : ""}<div class="capgrid">${items.map((it) => `<label><span>${esc(it.name)}</span><input class="t" type="number" min="0" max="999" data-mc="${i}:${esc(it.id)}" value="${m.cap[it.id] || ""}" placeholder="–"></label>`).join("")}</div>`}
        ${m.kind === "iron" ? `<p class="muted small-note" style="margin:6px 0 4px">Full bin (filled to the standard)</p><div class="capgrid">${items.map((it) => `<label><span>${esc(it.name)}</span><input class="t" type="number" min="0" max="999" data-mb="${i}:${esc(it.id)}" value="${(m.bin || {})[it.id] || ""}" placeholder="–"></label>`).join("")}</div>` : ""}</div>`).join("")}
      <button class="btn light small" id="mAdd">+ Add machine</button>
      <label class="f" for="mSlack" style="margin-top:12px">Minutes allowed to empty and reload a washer or dryer</label>
      <input id="mSlack" class="t" type="number" min="2" max="60" value="${prod.cfg.slack || 10}" style="max-width:100px">
      <p class="muted small-note" style="margin:2px 0 0">After this, a machine standing empty (or a finished load not taken out) is shown amber, and red after three times as long.</p>
      <p class="f" style="margin-top:12px">Items washed</p>
      ${items.map((it, i) => `<div class="setrow"><input class="t" data-in="${i}" value="${esc(it.name)}" maxlength="40"><button class="btn light small" data-ix="${i}">✕</button></div>`).join("")}
      <button class="btn light small" id="iAdd">+ Add item</button>
      <p id="mErr" style="color:var(--red);min-height:1.2em"></p>
      <button class="btn gold block" id="mSave">Save machines</button>`;
    const sync = () => {
      box.querySelectorAll("[data-mid]").forEach((x) => (ms[+x.dataset.mid].id = x.value));
      box.querySelectorAll("[data-mn]").forEach((x) => (ms[+x.dataset.mn].name = x.value));
      box.querySelectorAll("[data-mk]").forEach((x) => (ms[+x.dataset.mk].kind = x.value));
      box.querySelectorAll("[data-mm]").forEach((x) => (ms[+x.dataset.mm].minutes = +x.value));
      box.querySelectorAll("[data-mf]").forEach((x) => (ms[+x.dataset.mf].finishMinutes = +x.value));
      box.querySelectorAll("[data-mc]").forEach((x) => { const [i, k] = x.dataset.mc.split(":"); ms[+i].cap[k] = +x.value || 0; });
      box.querySelectorAll("[data-mb]").forEach((x) => { const [i, k] = x.dataset.mb.split(":"); ms[+i].bin = ms[+i].bin || {}; ms[+i].bin[k] = +x.value || 0; });
      box.querySelectorAll("[data-in]").forEach((x) => (items[+x.dataset.in].name = x.value));
    };
    box.querySelectorAll("[data-mk]").forEach((x) => (x.onchange = () => { sync(); draw(); }));
    box.querySelectorAll("[data-mx]").forEach((b) => (b.onclick = () => { sync(); ms.splice(+b.dataset.mx, 1); draw(); }));
    box.querySelectorAll("[data-ix]").forEach((b) => (b.onclick = () => { sync(); items.splice(+b.dataset.ix, 1); draw(); }));
    box.querySelector("#mAdd").onclick = () => { sync(); ms.push({ id: "", name: "", kind: "wash", minutes: 60, cap: {} }); draw(); };
    box.querySelector("#iAdd").onclick = () => { sync(); items.push({ id: "", name: "" }); draw(); };
    box.querySelector("#mSave").onclick = async () => {
      sync();
      try { prod.cfg = { ...(await api("prod/config", { method: "POST", body: { items, machines: ms, slack: +box.querySelector("#mSlack").value } })) }; toast("Machines saved"); renderMachineSetup(box); }
      catch (e) { box.querySelector("#mErr").textContent = e.message; }
    };
  };
  draw();
}

// ---------- housekeepers: send slips from their own phone
const mine = { sheets: null, building: null };
const KIND_NAME = { checkout: "Checkout slip", stay: "Stay-over slip", return: "Return slip" };
const kindName = (r) => (r.kind === "return" && r.returnKind ? (r.returnKind === "checkout" ? "Checkout return" : "Turndown return") : KIND_NAME[r.kind]);
async function renderMine() {
  const app = $("#app");
  try { const r = await api("mine"); mine.sheets = r.sheets; mine.today = r.today; }
  catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const me = linen.cfg.housekeepers.find((h) => h.id === state.user.hkId) || {};
  mine.building = mine.building || localStorageGet("ccl_bld") || me.building || "";
  const t = linen.cfg.slipTimes || { checkoutBy: "11:30", stayFrom: "15:30" };
  const todays = mine.sheets.filter((s) => s.date === mine.today);
  const reqCard = (s, r) => {
    const issue = s.issues.find((e) => e.requestId === r.id), ret = s.returns.find((e) => e.requestId === r.id);
    const diff = (asked, got) => {
      const out = [];
      for (const k of new Set([...Object.keys(asked || {}), ...Object.keys(got || {})])) {
        const d = ((got || {})[k] || 0) - ((asked || {})[k] || 0);
        if (d) out.push(`${Math.abs(d)} ${d < 0 ? "fewer" : "more"} ${lnName(k).toLowerCase()}`);
      }
      return out;
    };
    let status = `<span class="badge b-waiting">Waiting at the laundry</span>`, detail = "";
    if (issue) { const d = diff(r.items, issue.items); status = `<span class="badge b-done">Handed over ${hm(issue.at)}</span>`; detail = d.length ? `<div class="small-note neg">You got ${esc(d.join(", "))} than you asked for.</div>` : ""; }
    if (ret) {
      const got = {}; for (const k of new Set([...Object.keys(ret.dirty || {}), ...Object.keys(ret.clean || {})])) got[k] = (ret.dirty[k] || 0) + (ret.clean[k] || 0);
      const d = diff(r.items, got); status = `<span class="badge b-done">Counted ${hm(ret.at)}</span>`;
      detail = d.length ? `<div class="small-note neg">The laundry counted ${esc(d.join(", "))} than your slip.</div>` : "";
    }
    return `<div class="card"><div class="mhead"><div><b>${kindName(r)}</b> · ${esc(s.building)} · sent ${esc(r.atHM)}${r.late ? ` <span class="badge b-out">Late</span>` : ""}
      <div class="small-note">${esc(Object.entries(r.items).map(([k, v]) => `${v} ${lnName(k).toLowerCase()}`).join(", ") || "—")}</div>${detail}</div>${status}</div></div>`;
  };
  const shortages = todays.flatMap((s) => s.missing.map((m) => ({ ...m, building: s.building })));
  let basket = null; try { basket = (await api("baskets/mine")).basket; } catch {}
  app.innerHTML = `<p class="muted center" style="margin:4px 0 10px">Hello ${esc(state.user.name)} · ${esc(mine.today)}</p>
    ${basketMineCard(basket)}
    <label class="f" for="mbB">Building</label>
    <select id="mbB" class="t"><option value="">Choose…</option>${linen.cfg.buildings.map((b) => `<option ${mine.building === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
    <div class="bigbtns">
      <button class="btn gold" data-new="checkout">Checkout slip<small>by ${esc(t.checkoutBy)}</small></button>
      <button class="btn gold" data-new="stay">Stay-over slip<small>linen from ${esc(t.stayFrom)}</small></button>
      <button class="btn green" data-new="return">Return linen<small>and shortages</small></button></div>
    <button class="btn block" id="myRooms" style="margin-top:10px">My rooms to clean today</button>
    <h3>Today</h3>
    ${todays.some((s) => s.requests.length) ? todays.flatMap((s) => s.requests.map((r) => reqCard(s, r))).reverse().join("") : `<div class="empty">No slips sent today.</div>`}
    ${shortages.length ? `<h3>Shortages you reported</h3>${shortages.map((m) => `<div class="mline"><span><b>${esc(m.room)}</b> · ${m.qty} × ${esc(lnName(m.type))} · ${esc(m.reason)}</span>
      <span class="badge ${m.status === "accepted" ? "b-done" : m.status === "rejected" ? "b-out" : "b-waiting"}">${m.status === "pending" ? "Manager to check" : m.status === "accepted" ? "Accepted" : m.status === "cleared" ? "Cleared" : "Rejected"}</span></div>`).join("")}` : ""}
    ${mine.sheets.some((s) => s.date !== mine.today) ? `<details class="hist" style="margin-top:14px"><summary>Earlier this week</summary>
      ${mine.sheets.filter((s) => s.date !== mine.today).reverse().map((s) => { const tt = lnTotals(s); return `<div>${esc(s.date)} · ${esc(s.building)} · out ${lnSum(tt.issued)} · back ${lnSum(tt.dirty) + lnSum(tt.clean)} · missing ${lnSum(tt.missing)}${s.approved ? " · approved" : ""}</div>`; }).join("")}</details>` : ""}`;
  wireBasketMine(app, basket);
  $("#mbB").onchange = (e) => { mine.building = e.target.value; localStorageSet("ccl_bld", mine.building); };
  $("#myRooms").onclick = () => { if (!mine.building) { toast("Choose your building first"); $("#mbB").focus(); return; } renderHkRooms(); };
  app.querySelectorAll("[data-new]").forEach((b) => (b.onclick = () => {
    if (!mine.building) { toast("Choose your building first"); $("#mbB").focus(); return; }
    mySlipForm(b.dataset.new, todays.find((s) => s.building === mine.building));
  }));
}
// ---------- the housekeeper's basket (drying-up cloths, bottles …)
const bName = (b, id) => (b.list.find((i) => i.id === id) || { name: id }).name;
const bText = (b, o) => Object.entries(o || {}).filter(([, v]) => v).map(([k, v]) => `${v} ${bName(b, k).toLowerCase()}`).join(", ");
function bExpected(b) { const o = {}; for (const [k, v] of Object.entries(b.items)) o[k] = Math.max(0, v - ((b.out && b.out.short && b.out.short[k]) || 0)); return o; }
function basketMineCard(b) {
  if (!b) return `<div class="card basket"><b>Your basket</b><p class="muted small-note" style="margin:4px 0 0">Your basket list shows here once your linen is issued.</p></div>`;
  const items = Object.entries(b.items);
  if (!b.out) return `<div class="card basket todo"><b>Check your basket before you leave</b>
    <p class="small-note" style="margin:4px 0 8px">It should have the things below. If something is missing, write how many are <b>short</b>. If everything is there, tap <b>Everything is there</b>.</p>
    ${items.map(([k, v]) => `<div class="bline"><span>${v} × ${esc(bName(b, k))}</span><label class="small-note">short <input type="number" inputmode="numeric" min="0" max="${v}" class="t q" data-bs="${k}" placeholder="0"></label></div>`).join("")}
    <div class="row" style="margin-top:10px"><button class="btn green" id="bkAll">Everything is there</button><button class="btn light" id="bkShort">Save what is short</button></div></div>`;
  return `<div class="card basket"><b>Your basket</b> · ${items.map(([k, v]) => `${v} ${esc(bName(b, k).toLowerCase())}`).join(", ")}
    <div class="small-note" style="margin-top:4px">${Object.keys(b.out.short).length ? `You said short: <b>${esc(bText(b, b.out.short))}</b>` : "You checked it: everything there ✓"}
    ${b.back ? ` · Checked back at the laundry ${hm(b.back.at)}${Object.keys(b.back.short).length ? ` — <span class="neg">not back: ${esc(bText(b, b.back.short))}</span>` : " — everything back ✓"}` : " · Bring everything back at the end of the day."}</div></div>`;
}
function wireBasketMine(root, b) {
  if (!b || b.out) return;
  const save = async (all) => {
    const short = {}; if (!all) root.querySelectorAll("[data-bs]").forEach((x) => { if (+x.value > 0) short[x.dataset.bs] = +x.value; });
    if (!all && !Object.keys(short).length) return toast("Write how many are short, or tap Everything is there");
    try { await api(`baskets/${b.id}/check`, { method: "POST", body: { short } }); toast("Basket checked"); renderMine(); } catch (e) { toast(e.message); }
  };
  root.querySelector("#bkAll").onclick = () => save(true);
  root.querySelector("#bkShort").onclick = () => save(false);
}

// laundry side: the day's baskets — who has not checked, who is not back, what is short
const baskets = { date: null, list: null, reasons: [] };
async function loadBaskets(date) {
  if (baskets.date === date && baskets.list && Date.now() - baskets.at < 30000) return baskets.list;
  try { const r = await api("baskets?date=" + date); Object.assign(baskets, { date, list: r.baskets, reasons: r.reasons, items: r.items || baskets.items, at: Date.now() }); }
  catch { Object.assign(baskets, { date, list: [], at: Date.now() }); }
  return baskets.list;
}
// Daily sheets: one line; everything else is on the Cleaning materials tab
function basketLine(list, isToday) {
  if (!list.length) return "";
  const late = isToday && nowCT() > lnTimes().turndownBy;
  const notBack = list.filter((b) => !b.back).length, noCheck = list.filter((b) => !b.out && !b.back).length;
  const shortBack = list.filter((b) => b.back && Object.keys(b.back.short).length).length;
  return `<button class="btn light block basketline" id="goClean">🧴 Cleaning materials · ${list.length} basket${list.length === 1 ? "" : "s"} out${noCheck ? ` · ${noCheck} not checked by her` : ""}${notBack ? ` · <span class="${late ? "neg" : ""}">${notBack} not back</span>` : ""}${shortBack ? ` · <span class="neg">${shortBack} short</span>` : ""} ›</button>`;
}
function basketPanel(list, isToday, all) {
  if (!list.length) return "";
  const T = lnTimes(), late = isToday && nowCT() > T.turndownBy;
  const notBack = list.filter((b) => !b.back), noCheck = list.filter((b) => !b.out && !b.back);
  const shortOut = list.filter((b) => b.out && Object.keys(b.out.short).length), shortBack = list.filter((b) => b.back && Object.keys(b.back.short).length);
  const rows = all ? list : list.filter((b) => !b.back || Object.keys(b.back.short).length || (b.out && Object.keys(b.out.short).length));
  const line = (b) => {
    const st = b.back ? (Object.keys(b.back.short).length ? `<span class="neg">Not back: ${esc(bText(b, b.back.short))}</span>` : "Back ✓")
      : !b.out ? `<span class="${late ? "neg" : ""}">Not checked by her${late ? " · not back" : ""}</span>` : late ? `<span class="neg">Not back yet</span>` : "Out";
    return `<div class="outrow ${b.back && Object.keys(b.back.short).length ? "lv3" : !b.back && late ? "lv2" : "lv1"}" data-bk="${b.id}"><div><b>${esc(b.hkName)}</b>
      <div class="small-note">${b.out && Object.keys(b.out.short).length ? `Short when she left: ${esc(bText(b, b.out.short))} · ` : ""}${st}</div></div>
      <div class="outlbl">${b.back ? "" : `<button class="btn light small" data-bkret="${b.id}">Check back</button>`}</div></div>`;
  };
  return `<div class="card outpanel basketpanel"><div class="mhead"><b>Baskets · ${list.length} out today</b>
      <span class="small-note">${noCheck.length ? `${noCheck.length} not checked by her · ` : ""}${notBack.length} not back yet${shortOut.length ? ` · ${shortOut.length} short when leaving` : ""}${shortBack.length ? ` · <span class="neg">${shortBack.length} short on return</span>` : ""}</span></div>
    ${rows.length ? rows.map(line).join("") : `<p class="small-note">All baskets back, nothing short ✓</p>`}</div>`;
}
function wireBaskets(root) {
  root.querySelectorAll("[data-bkret]").forEach((x) => (x.onclick = (e) => { e.stopPropagation(); basketReturnForm(baskets.list.find((b) => b.id === x.dataset.bkret)); }));
  root.querySelectorAll("[data-bk]").forEach((x) => (x.onclick = () => basketDetail(baskets.list.find((b) => b.id === x.dataset.bk))));
}
const basketSaved = (b) => { baskets.list = (baskets.list || []).map((x) => (x.id === b.id ? b : x)); };
function basketDetail(b) {
  const rows = Object.entries(b.items).map(([k, v]) => {
    const so = (b.out && b.out.short[k]) || 0, bk = b.back ? (b.back.counts[k] || 0) : null, sb = b.back ? (b.back.short[k] || 0) : 0, r = b.back && b.back.reasons[k];
    return `<tr><td>${esc(bName(b, k))}</td><td>${v}</td><td class="${so ? "neg" : ""}">${so || ""}</td><td>${bk === null ? "–" : bk}</td><td class="${sb ? "neg" : ""}">${sb || ""}${r ? ` <span class="small-note">${esc(r.reason)}${r.note ? " — " + esc(r.note) : ""}</span>` : ""}</td></tr>`;
  }).join("");
  openSheet(`<h2>${esc(b.hkName)}'s basket</h2><p class="muted" style="margin-top:-6px">${esc(b.date)}</p>
    <div class="tablewrap"><table class="lntable"><thead><tr><th>Item</th><th>In basket</th><th>Short when she left</th><th>Back</th><th>Not back</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${(b.extra || []).map((e) => `<p class="small-note">Extra given ${new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} by ${esc(e.by)}: ${esc(bText(b, e.items))}${e.note ? ` (${esc(e.note)})` : ""}</p>`).join("")}
    ${!b.out ? `<p class="warnline amber">She has not checked her basket yet.</p>` : b.out.note ? `<p class="small-note">Her note: ${esc(b.out.note)}</p>` : ""}
    <div class="row wrap" style="margin-top:10px">
      ${!b.back ? `<button class="btn" id="bdAdd">Give extra / other products</button>` : ""}
      ${!b.back ? `<button class="btn light" id="bdOut">${b.out ? "Change what was short when she left" : "Check it for her before she leaves"}</button>` : ""}
      ${!b.back || state.user.role === "manager" ? `<button class="btn green" id="bdRet">${b.back ? "Correct the count back" : "Check back"}</button>` : ""}</div>
    <details class="hist" style="margin-top:12px"><summary>History (${b.log.length})</summary>
      ${b.log.map((h) => `<div>${new Date(h.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${esc(h.by)} — ${esc(h.text)}</div>`).join("")}</details>
    <button class="btn light block" data-close style="margin-top:12px">Close</button>`, (s) => {
    if (s.querySelector("#bdOut")) s.querySelector("#bdOut").onclick = () => basketOutForm(b);
    if (s.querySelector("#bdAdd")) s.querySelector("#bdAdd").onclick = () => basketAddForm(b);
    if (s.querySelector("#bdRet")) s.querySelector("#bdRet").onclick = () => basketReturnForm(b);
  });
}
function basketOutForm(b) {
  openSheet(`<h2>${esc(b.hkName)}'s basket — before she leaves</h2>
    <p class="muted">How many of each are short? Leave 0 if it is there.</p>
    ${Object.entries(b.items).map(([k, v]) => `<div class="bline"><span>${v} × ${esc(bName(b, k))}</span><label class="small-note">short <input type="number" inputmode="numeric" min="0" max="${v}" class="t q" data-bs="${k}" value="${(b.out && b.out.short[k]) || ""}" placeholder="0"></label></div>`).join("")}
    <p id="boErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="boBack">Back</button><button class="btn gold" id="boSave">Save</button></div>`, (s) => {
    s.querySelector("#boBack").onclick = () => basketDetail(b);
    s.querySelector("#boSave").onclick = async () => {
      const short = {}; s.querySelectorAll("[data-bs]").forEach((x) => { if (+x.value > 0) short[x.dataset.bs] = +x.value; });
      try { const r = await api(`baskets/${b.id}/check`, { method: "POST", body: { short } }); basketSaved(r.basket); toast("Saved"); basketDetail(r.basket); renderLinenIfDay(); }
      catch (e) { s.querySelector("#boErr").textContent = e.message; }
    };
  });
}
function basketReturnForm(b) {
  const exp = bExpected(b);
  openSheet(`<h2>Check ${esc(b.hkName)}'s basket back</h2>
    <p class="muted">Count what is in the basket now. Anything not back needs a reason.</p>
    ${!b.out ? `<p class="warnline amber">She did not check her basket before leaving, so the full list is expected back.</p>` : Object.keys(b.out.short).length ? `<p class="small-note">She was short when she left: ${esc(bText(b, b.out.short))} — those are not expected back.</p>` : ""}
    ${Object.entries(exp).map(([k, v]) => `<div class="bret" data-row="${k}"><div class="bline"><span>${esc(bName(b, k))} <span class="muted small-note">· should be ${v}</span></span>
      <input type="number" inputmode="numeric" min="0" max="99" class="t q" data-bc="${k}" value="${b.back ? b.back.counts[k] ?? "" : ""}" placeholder="?"></div>
      <div class="bwhy hidden"><select class="t" data-br="${k}"><option value="">Why not back?</option>${baskets.reasons.map((r) => `<option>${esc(r)}</option>`).join("")}</select>
        <input class="t" data-bn="${k}" maxlength="200" placeholder="Apartment number or note"></div></div>`).join("")}
    <p id="brErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="brBack">Back</button><button class="btn green" id="brSave">Save</button></div>`, (s) => {
    const upd = () => s.querySelectorAll("[data-row]").forEach((row) => {
      const k = row.dataset.row, v = row.querySelector("[data-bc]").value;
      row.querySelector(".bwhy").classList.toggle("hidden", !(v !== "" && +v < exp[k]));
    });
    s.querySelectorAll("[data-bc]").forEach((x) => (x.oninput = upd)); upd();
    s.querySelector("#brBack").onclick = () => basketDetail(b);
    s.querySelector("#brSave").onclick = async () => {
      const counts = {}, reasons = {};
      s.querySelectorAll("[data-bc]").forEach((x) => { if (x.value !== "") counts[x.dataset.bc] = +x.value; });
      s.querySelectorAll("[data-br]").forEach((x) => { reasons[x.dataset.br] = { reason: x.value, note: s.querySelector(`[data-bn="${x.dataset.br}"]`).value }; });
      try { const r = await api(`baskets/${b.id}/return`, { method: "POST", body: { counts, reasons } }); basketSaved(r.basket); toast("Basket checked back"); basketDetail(r.basket); renderLinenIfDay(); }
      catch (e) { s.querySelector("#brErr").textContent = e.message; }
    };
  });
}
function renderLinenIfDay() { baskets.at = Date.now(); if (state.tab === "day") renderLinen(); if (state.tab === "clean") renderCleaning(); }
function basketAddForm(b) {
  const all = baskets.items || [];
  openSheet(`<h2>Give ${esc(b.hkName)} extra</h2>
    <p class="muted">Extra of what is already in her basket, or a product that is not in the standard basket. It is added to what she must bring back.</p>
    ${all.map((i) => `<div class="bline"><span>${esc(i.name)} <span class="muted small-note">${b.items[i.id] ? `· has ${b.items[i.id]}` : "· not in her basket"}</span></span>
      <label class="small-note">add <input type="number" inputmode="numeric" min="0" max="99" class="t q" data-ba="${i.id}" placeholder="0"></label></div>`).join("")}
    <p class="small-note">Product not on the list? A manager can add it under <b>Products</b> on this tab.</p>
    <label class="f" for="baNote">Note (optional)</label><input id="baNote" class="t" maxlength="200" placeholder="e.g. big apartment, oven to clean">
    <p id="baErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="baBack">Back</button><button class="btn gold" id="baSave">Give</button></div>`, (s) => {
    s.querySelector("#baBack").onclick = () => basketDetail(b);
    s.querySelector("#baSave").onclick = async () => {
      const items = {}; s.querySelectorAll("[data-ba]").forEach((x) => { if (+x.value > 0) items[x.dataset.ba] = +x.value; });
      try { const r = await api(`baskets/${b.id}/add`, { method: "POST", body: { items, note: s.querySelector("#baNote").value } }); basketSaved(r.basket); toast("Added to her basket"); basketDetail(r.basket); renderLinenIfDay(); }
      catch (e) { s.querySelector("#baErr").textContent = e.message; }
    };
  });
}

// ---------- Cleaning materials tab: every housekeeper's basket for the day, and the product list
const cleanTab = { date: null };
async function renderCleaning() {
  const app = $("#app"), mgr = state.user.role === "manager";
  const date = (cleanTab.date = cleanTab.date || linen.cfg.today), isToday = date === linen.cfg.today;
  baskets.at = 0;
  const list = await loadBaskets(date);
  const have = new Set(list.map((b) => b.housekeeper));
  const missingHk = linen.cfg.housekeepers.filter((h) => h.active && !have.has(h.id));
  app.innerHTML = `<div class="filters"><input type="date" id="clDate" class="t" value="${esc(date)}" max="${esc(linen.cfg.today)}" style="max-width:180px"></div>
    <h2 style="margin:6px 0">Cleaning materials</h2>
    <p class="muted small-note" style="margin-top:0">Every housekeeper gets a basket with the products below. It fills itself with her first linen of the day; she checks it before she leaves and you check it back.</p>
    ${list.length ? basketPanel(list, isToday, true) : `<div class="empty">No baskets ${isToday ? "yet today — they start with each housekeeper's first linen" : "on this day"}.</div>`}
    ${isToday && missingHk.length ? `<div class="row wrap" style="margin:6px 0 12px"><select id="clHk" class="t" style="max-width:220px"><option value="">Housekeeper without a basket…</option>${missingHk.map((h) => `<option value="${h.id}">${esc(h.name)}</option>`).join("")}</select>
      <button class="btn light small" id="clStart">Give her a basket</button></div>` : ""}
    <h3>Products</h3><div class="card" id="basketSetup"></div>`;
  wireBaskets(app);
  $("#clDate").onchange = (e) => { if (e.target.value) { cleanTab.date = e.target.value; renderCleaning(); } };
  if ($("#clStart")) $("#clStart").onclick = async () => {
    const id = $("#clHk").value; if (!id) return toast("Choose the housekeeper");
    try { await api("baskets", { method: "POST", body: { housekeeper: id, date } }); toast("Basket given"); renderCleaning(); } catch (e) { toast(e.message); }
  };
  renderBasketSetup($("#basketSetup"), mgr);
}

function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

function mySlipForm(kind, sheet) {
  const ret = kind === "return";
  const tt = sheet ? lnTotals(sheet) : null;
  const out = (id) => (tt ? (tt.issued[id] || 0) : 0);
  const t = linen.cfg.slipTimes || { checkoutBy: "11:30", stayFrom: "15:30" };
  const nowT = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" });
  const warn = kind === "checkout" && nowT > t.checkoutBy ? `It is ${nowT}. Checkout slips are due by ${t.checkoutBy} — this one will be marked late.` : "";
  openSheet(`<h2>${KIND_NAME[kind]}</h2><p class="muted">${esc(mine.building)} · ${ret ? "what you are bringing back now" : "the linen you need"}</p>
    ${warn ? `<p class="warnline red">${esc(warn)}</p>` : ""}
    ${ret ? `<label class="f">Which linen are you bringing back?</label>
      <div class="seg slipkind" id="myRk" data-kind="${nowT <= t.checkoutBy ? "checkout" : "stay"}">
        <button type="button" data-k="checkout" class="${nowT <= t.checkoutBy ? "on" : ""}">Checkout linen<small>due by ${esc(t.checkoutBy)}</small></button>
        <button type="button" data-k="stay" class="${nowT <= t.checkoutBy ? "" : "on"}">Turndown linen<small>due by ${esc(t.turndownBy || "17:00")}</small></button></div>` : ""}
    <div class="slipgrid ${ret ? "mineret" : "minereq"}"><div class="sg-h"><span></span>${ret ? "<span>You had</span>" : ""}<span>${ret ? "Bringing back" : "How many"}</span></div>
      ${lnTypes().map((x) => `<div class="sg-r"><span>${esc(x.name)}</span>${ret ? `<span class="out">${out(x.id)}</span>` : ""}
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="my_${x.id}" placeholder="0"></div>`).join("")}</div>
    ${ret ? `<h3>Shortages</h3><p class="muted small-note">Linen missing or damaged in an apartment. Damaged linen must still be brought back.</p>
      <div id="shortList"></div><button type="button" class="btn light small" id="shortAdd">+ Add a shortage</button>` : ""}
    <p id="myErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn ${ret ? "green" : "gold"}" id="mySend">Send to the laundry</button></div>`, (s) => {
    const rows = [];
    const rk = s.querySelector("#myRk");
    if (rk) rk.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { rk.dataset.kind = b.dataset.k; rk.querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("on", x === b)); }));
    const drawShort = () => {
      s.querySelector("#shortList").innerHTML = rows.map((r, i) => `<div class="shortrow">
        <input class="t" placeholder="Apt" maxlength="20" data-sr="${i}" value="${esc(r.room)}">
        <select class="t" data-st="${i}">${lnTypes().map((x) => `<option value="${x.id}" ${r.type === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
        <input class="t" type="number" min="1" max="50" data-sq="${i}" value="${r.qty}">
        <select class="t" data-sw="${i}">${linen.cfg.reasons.map((x) => `<option ${r.reason === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
        <button class="btn light small" data-sx="${i}">✕</button></div>`).join("");
      const sync = () => {
        s.querySelectorAll("[data-sr]").forEach((x) => (rows[+x.dataset.sr].room = x.value));
        s.querySelectorAll("[data-st]").forEach((x) => (rows[+x.dataset.st].type = x.value));
        s.querySelectorAll("[data-sq]").forEach((x) => (rows[+x.dataset.sq].qty = +x.value));
        s.querySelectorAll("[data-sw]").forEach((x) => (rows[+x.dataset.sw].reason = x.value));
      };
      s.querySelectorAll("#shortList input, #shortList select").forEach((x) => (x.onchange = sync));
      s.querySelectorAll("[data-sx]").forEach((b) => (b.onclick = () => { sync(); rows.splice(+b.dataset.sx, 1); drawShort(); }));
    };
    if (ret) s.querySelector("#shortAdd").onclick = () => { rows.push({ room: "", type: lnTypes()[0].id, qty: 1, reason: linen.cfg.reasons[0] }); drawShort(); };
    s.querySelector("#mySend").onclick = async () => {
      const btn = s.querySelector("#mySend"); btn.disabled = true;
      if (ret) s.querySelectorAll("#shortList input, #shortList select").forEach((x) => x.onchange && x.onchange());
      try {
        await api("requests", { method: "POST", body: { kind, returnKind: rk ? rk.dataset.kind : undefined, building: mine.building, items: Object.fromEntries(lnTypes().map((x) => [x.id, +(s.querySelector("#my_" + x.id).value || 0)])), shortages: rows } });
        $("#sheet").classList.add("hidden"); toast("Sent to the laundry"); renderMine();
      } catch (e) { s.querySelector("#myErr").textContent = e.message; btn.disabled = false; }
    };
  });
}

// ---------- laundry: slips waiting from housekeepers' phones
function waitingSlips(list) {
  const w = list.flatMap((s) => (s.requests || []).filter((r) => !r.handledAt).map((r) => ({ s, r }))).sort((a, b) => a.r.at - b.r.at);
  if (!w.length) return "";
  return `<h3>Slips waiting (${w.length})</h3>${w.map(({ s, r }) => `<div class="card waitslip ${r.kind === "return" ? "ret" : ""}"><div class="mhead"><div>
      <b>${esc(s.hkName)}</b> · ${esc(s.building)} · ${kindName(r)} · ${esc(r.atHM)}${r.late ? ` <span class="badge b-out">Late</span>` : ""}
      <div class="small-note">${esc(Object.entries(r.items).map(([k, v]) => `${v} ${lnName(k).toLowerCase()}`).join(", ") || "only shortages")}</div></div>
    <button class="btn ${r.kind === "return" ? "green" : "gold"} small" data-ws="${s.id}:${r.id}">${r.kind === "return" ? "Count it" : "Hand over"}</button></div></div>`).join("")}`;
}
function wireWaiting(root, list) {
  root.querySelectorAll("[data-ws]").forEach((b) => (b.onclick = () => {
    const [sid, rid] = b.dataset.ws.split(":");
    const s = list.find((x) => x.id === sid), r = (s.requests || []).find((x) => x.id === rid);
    if (r.kind === "return") countFromSlip(s, r); else handOver(s, r);
  }));
}
const slipAct = async (sheet, action, body) => {
  const r = await api(`sheets/${sheet.id}/${action}`, { method: "POST", body });
  lnSaved(r.sheet); $("#sheet").classList.add("hidden"); if (state.tab === "day") renderLinen(); return r.sheet;
};
function handOver(sheet, r) {
  const ids = lnTypes().map((x) => x.id);
  openSheet(`<h2>Hand over · ${esc(sheet.hkName)}</h2><p class="muted">${esc(sheet.building)} · ${KIND_NAME[r.kind]} sent ${esc(r.atHM)}${r.late ? " · LATE" : ""}</p>
    <div class="slipgrid"><div class="sg-h"><span></span><span>Her slip</span><span>Handed over</span></div>
      ${lnTypes().map((x) => `<div class="sg-r" id="hoR_${x.id}"><span>${esc(x.name)}</span><span class="out big">${r.items[x.id] || 0}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="ho_${x.id}" placeholder="0"></div>`).join("")}</div>
    <p class="muted small-note" style="margin-top:6px">Count the linen as you hand it over and type your own count — do not copy the slip.</p>
    <p id="hoDiff" class="warnline amber hidden" style="margin-top:8px"></p>
    <label class="f" for="hoNote">Note (e.g. not enough stock)</label><input id="hoNote" class="t" maxlength="200">
    <p id="hoErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn gold" id="hoSave">Handed over</button></div>`, (s) => {
    const check = () => {
      const d = ids.filter((k) => +(s.querySelector("#ho_" + k).value || 0) !== (r.items[k] || 0));
      ids.forEach((k) => s.querySelector("#hoR_" + k).classList.toggle("off", d.includes(k)));
      const box = s.querySelector("#hoDiff");
      box.classList.toggle("hidden", !d.length);
      box.innerHTML = d.length ? `<b>Not the same as her slip:</b> ${esc(d.map((k) => `${lnName(k)} ${r.items[k] || 0} → ${+(s.querySelector("#ho_" + k).value || 0)}`).join(", "))}. Add a note why.` : "";
    };
    storeWarn(s);
    s.querySelectorAll(".slipgrid input").forEach((x) => (x.oninput = check));
    s.querySelector("#hoSave").onclick = () => slipAct(sheet, "issue", { requestId: r.id, items: Object.fromEntries(ids.map((k) => [k, +(s.querySelector("#ho_" + k).value || 0)])), note: s.querySelector("#hoNote").value })
      .then(() => toast("Handed over")).catch((e) => (s.querySelector("#hoErr").textContent = e.message));
  });
}
function countFromSlip(sheet, r) {
  const ids = lnTypes().map((x) => x.id), t = lnTotals(sheet);
  openSheet(`<h2>Count return · ${esc(sheet.hkName)}</h2><p class="muted">${esc(sheet.building)} · return slip sent ${esc(r.atHM)} — count it yourself, with her there. Damaged linen counts as dirty.</p>
    ${retKindField("cf", r.returnKind || "", r.atHM)}
    <div class="slipgrid ret"><div class="sg-h"><span></span><span>Out</span><span>Her slip</span><span>Dirty counted</span><span>Clean counted</span></div>
      ${lnTypes().map((x) => `<div class="sg-r" id="cfR_${x.id}"><span>${esc(x.name)}</span><span class="out">${t.issued[x.id] || 0}</span><span class="out big">${r.items[x.id] || 0}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="cfd_${x.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="cfc_${x.id}" placeholder="0"></div>`).join("")}</div>
    <p id="cfDiff" class="warnline amber hidden" style="margin-top:8px"></p>
    ${sheet.missing.filter((m) => m.fromSlip && m.status === "pending").length ? `<p class="muted small-note">She reported ${sheet.missing.filter((m) => m.fromSlip && m.status === "pending").length} shortage(s) — a manager checks them on her sheet.</p>` : ""}
    ${shortBox("cf")}
    <label class="f" for="cfNote">Note (optional)</label><input id="cfNote" class="t" maxlength="200">
    <p id="cfErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn green" id="cfSave">Save count</button></div>`, (s) => {
    const g = (k, p) => +(s.querySelector(`#cf${p}_${k}`).value || 0);
    const check = () => {
      const d = ids.filter((k) => g(k, "d") + g(k, "c") !== (r.items[k] || 0));
      ids.forEach((k) => s.querySelector("#cfR_" + k).classList.toggle("off", d.includes(k)));
      const box = s.querySelector("#cfDiff");
      box.classList.toggle("hidden", !d.length);
      box.innerHTML = d.length ? `<b>Not the same as her slip:</b> ${esc(d.map((k) => `${lnName(k)}: slip ${r.items[k] || 0}, counted ${g(k, "d") + g(k, "c")}`).join(", "))}. Count again with her there.` : "";
    };
    s.querySelectorAll(".slipgrid input").forEach((x) => (x.oninput = check));
    const readKind = wireRetKind(s, "cf");
    const sh = wireShort(s, "cf", sheet, () => readKind().returnKind, () => Object.fromEntries(ids.map((k) => [k, g(k, "d") + g(k, "c")])));
    s.querySelectorAll(".slipgrid input").forEach((x) => x.addEventListener("input", sh.update));
    s.querySelector("#cfRk").onkind = sh.update; sh.update();
    s.querySelector("#cfSave").onclick = () => slipAct(sheet, "return", { requestId: r.id, returnKind: readKind().returnKind, ...sh.read(), dirty: Object.fromEntries(ids.map((k) => [k, g(k, "d")])), clean: Object.fromEntries(ids.map((k) => [k, g(k, "c")])), note: s.querySelector("#cfNote").value })
      .then(() => toast("Return counted")).catch((e) => (s.querySelector("#cfErr").textContent = e.message));
  });
}

// ---------- managers: housekeeper logins
async function hkLogin(id, body) {
  const c = await api(`housekeepers/${id}/pin`, { method: "POST", body });
  linen.cfg.housekeepers = c.housekeepers; return c;
}
function printPins() {
  const list = linen.cfg.housekeepers.filter((h) => h.active && h.pin && !h.ownPin);
  const w = window.open("", "_blank");
  if (!w) { toast("Allow pop-ups to print"); return; }
  w.document.write(`<title>Housekeeper starting PINs</title><style>body{font-family:sans-serif}div{border:1px dashed #999;padding:14px;margin:8px;display:inline-block;width:230px}</style>
    ${list.map((h) => `<div><b>${esc(h.name)}</b><br>City Club Linen<br>cityclublinen.netlify.app<br>Starting PIN: <b style="font-size:20px">${esc(h.pin)}</b><br><small>You will choose your own PIN after logging in.</small></div>`).join("")}<script>print()<\/script>`);
}

// ---------- Rooms (from Beds24): fixed at 12:00 the day before, ticked off room by room, end-of-day report
const rooms = { date: null, building: "", data: null, view: "list", timer: null, prev: null };
const RM_LABEL = { checkout: "Checkouts – full clean & linen", change: "Stay-over – linen change", light: "Stay-over – light clean", empty: "Empty – check the room" };
const RM_SHORT = { checkout: "Checkout", change: "Linen change", light: "Light clean", empty: "Check empty" };
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const rmSt = (j) => (j.inspected || j.done ? "inspected" : j.cleaned ? "cleaned" : "todo");
const rmIns = (j) => j.inspected || j.done;
const stampTxt = (x, d) => `${esc(x.hm)}${x.day !== d ? " (next day)" : ""} · ${esc(x.by)}`;
const longDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });

// draft plan laid out like the manual planning sheet (drawn by plan.js, shared with the staff page /team)
function renderPlan(d) { return renderPlanHTML(d, { building: rooms.building, buildingInfo: linen.cfg && linen.cfg.buildingInfo }); }

async function renderRooms(force) {
  const app = $("#app");
  app.classList.remove("wide");
  clearInterval(rooms.timer);
  rooms.date = rooms.date || linen.cfg.today;
  if (force || !rooms.data || rooms.data.date !== rooms.date) {
    if (!rooms.data || rooms.data.date !== rooms.date) app.innerHTML = `<p class="muted center pad">Getting rooms from Beds24…</p>`;
    try {
      rooms.data = await api("rooms?date=" + rooms.date);
      // yesterday's unfinished rooms are shown on today's list until someone deals with them
      rooms.prev = rooms.date === linen.cfg.today ? await api("rooms?date=" + addDays(rooms.date, -1)).catch(() => null) : null;
      // who has said (on the staff page) they can't come in or will be late
      rooms.absence = state.user.role === "manager" ? (await api("absence?date=" + rooms.date).catch(() => ({ list: [] }))).list : [];
    } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    if (state.tab !== "rooms") return;
  }
  const d = rooms.data, today = linen.cfg.today, isToday = d.date === today, canTick = !d.provisional && !d.untracked && d.date <= today;
  const live = d.jobs.filter((j) => !j.gone);
  const mine = (list) => list.filter((j) => !rooms.building || j.building === rooms.building);
  const jobs = mine(d.jobs), act = mine(live);
  const mgr = state.user.role === "manager";
  const done = act.filter((j) => rmSt(j) === "inspected"), todo = act.filter((j) => rmSt(j) !== "inspected"), waiting = act.filter((j) => rmSt(j) === "cleaned");
  const nowHM = d.now.hm, late = isToday && nowHM >= d.checkIn;
  const arrivals = todo.filter((j) => j.arriving && (j.kind === "checkout" || j.kind === "empty"));
  const prevLeft = rooms.prev && !rooms.prev.provisional && !rooms.prev.untracked ? rooms.prev.jobs.filter((j) => !j.gone && !rmIns(j) && (!rooms.building || j.building === rooms.building)) : [];
  const buildings = [...new Set(d.jobs.map((j) => j.building))];

  const badges = (j) => `${j.arriving ? `<span class="badge b-who">Arriving: ${esc(j.arriving)}</span>` : ""}${j.added ? `<span class="badge b-plan">New after ${esc(d.cutoff)}</span>` : ""}${j.gone ? `<span class="badge b-open">Not needed any more</span>` : ""}`;
  const info = (j) => j.kind === "checkout" ? ` · ${esc(j.guest || "")}${j.nights ? ` (${j.nights} night${j.nights === 1 ? "" : "s"})` : ""}`
    : (j.kind === "change" || j.kind === "light") ? ` · ${esc(j.guest || "")} · night ${j.night} of ${j.nights}, leaves ${esc(j.leaves || "")}${j.extended ? " · extended booking" : ""}` : "";
  const redoNote = (j) => (j.redo && j.redo.length && rmSt(j) !== "inspected" ? `<div class="small-note neg">Redo (${esc(j.redo[j.redo.length - 1].hm)}, ${esc(j.redo[j.redo.length - 1].by)}): ${esc(j.redo[j.redo.length - 1].note)}</div>` : "");
  const tick = (j) => {
    const st = rmSt(j);
    if (j.gone && st === "todo") return "";
    if (st === "inspected") { const x = rmIns(j); return `<div class="rm-act"><button class="rm-done" data-undo="${esc(j.key)}" title="Tap to undo">✓ Inspected ${stampTxt(x, d.date)}</button>${j.cleaned ? `<small class="muted">cleaned ${stampTxt(j.cleaned, d.date)}</small>` : ""}</div>`; }
    if (st === "cleaned") return `<div class="rm-act"><button class="rm-clean" data-undo="${esc(j.key)}" title="Tap to undo">Cleaned ${stampTxt(j.cleaned, d.date)}</button>
      ${canTick && mgr ? `<span class="row"><button class="btn small green" data-step="inspected" data-key="${esc(j.key)}">Pass</button><button class="btn small light" data-step="redo" data-key="${esc(j.key)}">Redo</button></span>` : `<small class="muted">waiting for inspection</small>`}</div>`;
    return canTick ? `<div class="rm-act"><span class="row"><button class="btn small" data-step="cleaned" data-key="${esc(j.key)}">Cleaned</button>${mgr ? `<button class="btn small green" data-step="inspected" data-key="${esc(j.key)}">Pass</button>` : ""}</span></div>` : "";
  };
  const row = (j) => `<li class="st-${rmSt(j)} ${j.gone ? "isgone" : ""} ${j.arriving && rmSt(j) !== "inspected" && late ? "islate" : ""}">
      <div><b>${esc(j.room)}</b><span class="muted">${info(j)}</span> ${badges(j)}${redoNote(j)}</div>${tick(j)}</li>`;

  const head = `<div class="filters noprint">
      <button class="chip ${d.date === today ? "on" : ""}" data-day="${today}">Today</button>
      <button class="chip ${d.date === addDays(today, 1) ? "on" : ""}" data-day="${addDays(today, 1)}">Tomorrow</button>
      <input type="date" id="rmDate" class="t" value="${esc(d.date)}" style="max-width:160px">
      <select id="rmBld"><option value="">All buildings</option>${buildings.map((b) => `<option ${rooms.building === b ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>
      <span class="seg">${[["list", "Room list"], ["plan", "Plan (trial)"], ["linen", "Linen needed"], ["report", "Report"]].map(([v, t]) => `<button class="chip ${rooms.view === v ? "on" : ""}" data-rmview="${v}">${t}</button>`).join("")}</span>
      <button class="btn light small" id="rmRefresh">Refresh</button><button class="btn light small" id="rmPrint">Print</button></div>
    <div class="rep-head"><h2 style="margin:0">${rooms.view === "list" ? "Rooms" : rooms.view === "plan" ? "Housekeeper plan (trial)" : rooms.view === "linen" ? "Linen needed" : "Rooms report"} · ${esc(longDay(d.date))}${rooms.building ? " · " + esc(rooms.building) : ""}</h2></div>
    ${(rooms.absence || []).length ? `<div class="warnline amber"><b>From the staff page:</b> ${rooms.absence.map((a) => `${esc(a.name)} — ${a.kind === "late" ? `late, there at ${esc(a.at)}` : "not coming in"} (${esc(a.reason)}${a.note ? ": " + esc(a.note) : ""}; sent ${esc(a.sent.hm)}${a.sent.day !== d.date ? " the day before" : ""})`).join(" · ")}</div>` : ""}
    ${d.warning ? `<div class="warnline red">${esc(d.warning)}</div>` : ""}
    ${d.untracked ? `<div class="warnline info">This day was before room lists were kept — shown from Beds24 as it is now, nothing ticked off.</div>` : d.provisional ? `<div class="warnline amber"><b>Not fixed yet.</b> This list is fixed at ${esc(d.cutoff)} on ${esc(longDay(addDays(d.date, -1)))}. Until then it follows Beds24 as bookings change.</div>`
      : `<div class="warnline info">List fixed at ${esc(hm(d.frozenAt))} on ${esc(longDay(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date(d.frozenAt))))}. Beds24 changes after that are marked <b>New</b> or <b>Not needed any more</b>.</div>`}
    ${isToday && nowHM >= d.cutoff ? `<div class="warnline ok noprint">Tomorrow's list is ready. <button class="btn small light" data-day="${addDays(today, 1)}">Open tomorrow</button></div>` : ""}
    ${prevLeft.length ? `<div class="warnline red noprint"><b>${prevLeft.length} room${prevLeft.length === 1 ? "" : "s"} from yesterday not done.</b> <button class="btn small light" data-day="${addDays(today, -1)}">Open yesterday</button></div>` : ""}
    ${d.sunday ? `<div class="warnline info">Sunday: no linen changes — they are done on the Saturday.</div>` : ""}
    ${d.saturday ? `<div class="warnline info">Saturday: includes linen changes brought forward from Sunday.</div>` : ""}`;

  if (rooms.view === "linen") {
    app.innerHTML = head + renderLinenHTML(d, { building: rooms.building, buildingInfo: linen.cfg && linen.cfg.buildingInfo });
  } else if (rooms.view === "plan") {
    app.innerHTML = head + renderPlan(d);
    app.classList.add("wide");
  } else if (rooms.view === "report") {
    const per = buildings.filter((b) => !rooms.building || b === rooms.building).map((b) => {
      const js = live.filter((j) => j.building === b), dn = js.filter((j) => rmSt(j) === "inspected");
      return { b, n: js.length, done: dn.length, wait: js.filter((j) => rmSt(j) === "cleaned").length, left: js.length - dn.length, last: dn.length ? Math.max(...dn.map((j) => rmIns(j).at)) : null,
        redo: js.reduce((a, j) => a + (j.redo ? j.redo.length : 0), 0), lateArr: js.filter((j) => j.arriving && rmIns(j) && rmIns(j).hm > d.checkIn).length };
    });
    const doneLog = done.slice().sort((a, b) => rmIns(a).at - rmIns(b).at);
    const redos = act.flatMap((j) => (j.redo || []).map((r) => ({ ...r, j })));
    app.innerHTML = head + `
      <div class="tiles"><div class="tile"><b>${act.length}</b><span>Rooms</span></div><div class="tile"><b>${done.length}</b><span>Inspected</span></div>
        <div class="tile ${todo.length ? "red" : ""}"><b>${todo.length}</b><span>Not completed</span></div><div class="tile"><b>${jobs.filter((j) => j.gone).length}</b><span>Not needed</span></div></div>
      <h3>By building</h3><div class="tablewrap"><table class="lntable"><thead><tr><th>Building</th><th>Rooms</th><th>Inspected</th><th>Cleaned, not inspected</th><th>Not completed</th><th>Redos</th><th>Last inspected</th><th>Arrival rooms after ${esc(d.checkIn)}</th></tr></thead>
      <tbody>${per.map((r) => `<tr><td>${esc(r.b)}</td><td>${r.n}</td><td>${r.done}</td><td>${r.wait}</td><td class="${r.left ? "neg" : ""}">${r.left}</td><td class="${r.redo ? "neg" : ""}">${r.redo}</td><td>${r.last ? hm(r.last) : "–"}</td><td class="${r.lateArr ? "neg" : ""}">${r.lateArr}</td></tr>`).join("")}</tbody></table></div>
      <h3>Not completed</h3>${todo.length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th>Building</th><th>Room</th><th>Job</th><th>Where it is</th><th>Note</th></tr></thead><tbody>
        ${todo.map((j) => `<tr><td>${esc(j.building)}</td><td>${esc(j.room)}</td><td>${RM_SHORT[j.kind]}</td><td>${rmSt(j) === "cleaned" ? "Cleaned " + stampTxt(j.cleaned, d.date) + ", not inspected" : "Not cleaned"}</td><td>${j.arriving ? "Guest arriving: " + esc(j.arriving) : ""}${j.added ? " · new after " + esc(d.cutoff) : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Every room is done.</p>`}
      <h3>Inspected, in order</h3>${doneLog.length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th>Inspected</th><th>Building</th><th>Room</th><th>Job</th><th>Cleaned</th><th>Inspected by</th></tr></thead><tbody>
        ${doneLog.map((j) => { const x = rmIns(j); return `<tr><td>${esc(x.hm)}${x.day !== d.date ? " (next day)" : ""}</td><td>${esc(j.building)}</td><td>${esc(j.room)}</td><td>${RM_SHORT[j.kind]}${j.arriving && x.hm > d.checkIn ? ` <span class="neg">· guest waiting</span>` : ""}</td><td>${j.cleaned ? stampTxt(j.cleaned, d.date) : x.notMarkedCleaned ? "<span class='neg'>not marked</span>" : "–"}</td><td>${esc(x.by)}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="muted">Nothing inspected yet.</p>`}
      ${redos.length ? `<h3>Sent back to redo</h3><div class="tablewrap"><table class="lntable"><thead><tr><th>Time</th><th>Building</th><th>Room</th><th>Cleaned by</th><th>Supervisor</th><th>What was wrong</th></tr></thead><tbody>
        ${redos.sort((a, b) => a.at - b.at).map((r) => `<tr><td>${esc(r.hm)}</td><td>${esc(r.j.building)}</td><td>${esc(r.j.room)}</td><td>${esc(r.cleanedBy || "–")}</td><td>${esc(r.by)}</td><td>${esc(r.note)}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  } else {
    app.innerHTML = head + `
      <div class="tiles"><div class="tile"><b>${todo.length - waiting.length}</b><span>Not cleaned</span></div><div class="tile"><b>${waiting.length}</b><span>Waiting for inspection</span></div>
        <div class="tile"><b>${done.length}</b><span>Inspected</span></div><div class="tile ${arrivals.length && late ? "red" : ""}"><b>${arrivals.length}</b><span>Arrival rooms not ready</span></div></div>
      ${arrivals.length && canTick ? `<section class="card rm-b alert"><h3 style="margin:0 0 4px">${late ? "Guests can check in now — these rooms are not ready" : `Must be cleaned and inspected by ${esc(d.checkIn)} for arriving guests`}</h3>
        <ul class="rm">${arrivals.map((j) => row({ ...j, room: j.building + " · " + j.room })).join("")}</ul></section>` : ""}
      ${buildings.filter((b) => !rooms.building || b === rooms.building).map((b) => {
        const js = d.jobs.filter((j) => j.building === b), ls = js.filter((j) => !j.gone), dn = ls.filter((j) => rmSt(j) === "inspected"), wt = ls.filter((j) => rmSt(j) === "cleaned");
        const last = dn.length ? hm(Math.max(...dn.map((j) => rmIns(j).at))) : null;
        const blk = (d.blocked || []).filter((x) => x.building === b);
        return `<section class="card rm-b"><div class="rm-top"><h3 style="margin:0">${esc(b)}</h3>
          <span class="rm-prog ${dn.length === ls.length && ls.length ? "all" : ""}">${dn.length}/${ls.length} inspected${wt.length ? ` · ${wt.length} waiting` : ""}${last ? " · last " + last : ""}</span></div>
          <div class="bar"><i style="width:${ls.length ? Math.round((dn.length / ls.length) * 100) : 0}%"></i><i class="w" style="width:${ls.length ? Math.round((wt.length / ls.length) * 100) : 0}%"></i></div>
          ${["checkout", "change", "light", "empty"].map((k) => { const l = js.filter((j) => j.kind === k).sort((x, y) => x.room.localeCompare(y.room, "en", { numeric: true }));
            return l.length ? `<h4 class="rm-h k-${k}">${RM_LABEL[k]} <span>${l.filter((j) => !j.gone && rmSt(j) !== "inspected").length} to do</span></h4><ul class="rm">${l.map(row).join("")}</ul>` : ""; }).join("")}
          ${blk.length ? `<h4 class="rm-h k-bl">Blocked in Beds24 <span>${blk.length}</span></h4><ul class="rm">${blk.map((x) => `<li><div><b>${esc(x.room)}</b><span class="muted"> · ${esc(x.note)}</span></div></li>`).join("")}</ul>` : ""}
        </section>`; }).join("") || `<div class="empty">No rooms found in Beds24 for this day.</div>`}
      <p class="muted small-note">Linen changes (TD): after every 3 nights while the guest is still staying (4 nights or more: after night 3, 6, 9…); never on a Sunday (done on the Saturday). Stays of 3 nights or fewer get minis only, then the checkout. An extension booked as a new booking (same guest, same room, back to back) counts as one stay. A room is complete only once a supervisor has inspected it.</p>`;
  }

  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => { rooms.date = b.dataset.day; renderRooms(); window.scrollTo(0, 0); }));
  $("#rmDate").onchange = (e) => { rooms.date = e.target.value || today; renderRooms(); };
  $("#rmBld").onchange = (e) => { rooms.building = e.target.value; renderRooms(); };
  document.querySelectorAll("[data-rmview]").forEach((b) => (b.onclick = () => { rooms.view = b.dataset.rmview; renderRooms(); }));
  $("#rmRefresh").onclick = () => renderRooms(true);
  $("#rmPrint").onclick = () => window.print();
  wireRoomSteps(d, () => renderRooms());
  // today's list refreshes every 2 minutes, so the supervisor sees rooms being done
  if (isToday) rooms.timer = setInterval(() => { if (state.tab === "rooms" && $("#sheet").classList.contains("hidden")) renderRooms(true); else clearInterval(rooms.timer); }, 120000);
}

// Cleaned / Pass / Redo / undo buttons (supervisor screen and housekeeper phone)
function wireRoomSteps(d, again) {
  const send = async (key, step, btn, note) => {
    btn.disabled = true;
    try {
      const r = await api("rooms/done", { method: "POST", body: { date: d.date, key, step, note } });
      const i = d.jobs.findIndex((x) => x.key === key); if (i >= 0) d.jobs[i] = r.job;
      again();
    } catch (e) { toast(e.message); btn.disabled = false; }
  };
  document.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => {
    if (b.dataset.step !== "redo") return send(b.dataset.key, b.dataset.step, b);
    const j = d.jobs.find((x) => x.key === b.dataset.key);
    openSheet(`<h2>Redo ${esc(j.room)}</h2><p class="muted">The room goes back on the list${j.cleaned ? ` for ${esc(j.cleaned.by)}` : ""}. Say what must be done again.</p>
      <textarea id="redoNote" class="t" rows="3" placeholder="e.g. bathroom floor not mopped, bed not made properly"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn light" data-close>Cancel</button><button class="btn" id="redoGo">Send back</button></div>`, (s) => {
      s.querySelector("#redoGo").onclick = (e) => { const n = s.querySelector("#redoNote").value.trim(); if (!n) return toast("Say what must be redone"); s.classList.add("hidden"); send(j.key, "redo", e.target, n); };
      s.querySelector("#redoNote").focus();
    });
  }));
  document.querySelectorAll("[data-undo]").forEach((b) => (b.onclick = () => { if (confirm("Undo the last step for this room?")) send(b.dataset.undo, "undo", b); }));
}

// ---------- housekeeper's phone: today's rooms in her building, tap "Cleaned"
async function renderHkRooms() {
  const app = $("#app");
  clearInterval(rooms.timer);
  if (!mine.building) { toast("Choose your building first"); return renderMine(); }
  app.innerHTML = `<p class="muted center pad">Getting your rooms…</p>`;
  let d;
  try { d = await api("rooms?building=" + encodeURIComponent(mine.building)); }
  catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div><button class="btn light block" id="hkBack">Back</button>`; $("#hkBack").onclick = renderMine; return; }
  const order = { checkout: 0, change: 1, light: 2, empty: 3 };
  const js = d.jobs.slice().sort((a, b) => (b.arriving ? 1 : 0) - (a.arriving ? 1 : 0) || order[a.kind] - order[b.kind] || a.room.localeCompare(b.room, "en", { numeric: true }));
  const left = js.filter((j) => rmSt(j) === "todo").length;
  const st = (j) => { const s = rmSt(j);
    if (s === "inspected") return `<span class="badge b-done">Passed ✓</span>`;
    if (s === "cleaned") return `<button class="rm-clean" data-undo="${esc(j.key)}">Cleaned ${esc(j.cleaned.hm)} · waiting for supervisor</button>`;
    return `<button class="btn small" data-step="cleaned" data-key="${esc(j.key)}">Cleaned</button>`; };
  app.innerHTML = `<button class="btn light small" id="hkBack">‹ Back</button>
    <h2 style="margin:10px 0 2px">My rooms · ${esc(mine.building)}</h2>
    <p class="muted" style="margin:0 0 8px">${left} to clean · tap <b>Cleaned</b> when a room is finished. The supervisor checks it.</p>
    ${d.provisional ? `<div class="warnline amber">This list is not fixed yet.</div>` : ""}
    ${js.length ? `<ul class="rm hk">${js.map((j) => `<li class="st-${rmSt(j)} ${j.arriving && rmSt(j) !== "inspected" ? "islate" : ""}"><div><b>${esc(j.room)}</b> <span class="muted">· ${RM_SHORT[j.kind]}</span>
      ${j.arriving ? `<span class="badge b-who">Guest arriving — ready by ${esc(d.checkIn)}</span>` : ""}${j.redo && j.redo.length && rmSt(j) === "todo" ? `<div class="small-note neg">Redo: ${esc(j.redo[j.redo.length - 1].note)}</div>` : ""}</div>${st(j)}</li>`).join("")}</ul>`
      : `<div class="empty">No rooms for ${esc(mine.building)} today.</div>`}
    <button class="btn light block" id="hkRefresh" style="margin-top:12px">Refresh</button>`;
  $("#hkBack").onclick = renderMine;
  $("#hkRefresh").onclick = renderHkRooms;
  wireRoomSteps(d, renderHkRooms);
}

// ---------- "From gallery" next to every camera button.
// On some phones (e.g. Redmi with little free space) Android closes the browser while the camera is open, so the
// photo is lost when it comes back. Taking the photo with the phone's own camera first and then choosing it from the
// gallery avoids that. The gallery picker hands the file to the same code as the camera button.
function addGalleryButtons(root) {
  root.querySelectorAll('input[type="file"][capture]:not([data-gal])').forEach((cam) => {
    cam.dataset.gal = "1";
    if (!cam.id) return;
    const gal = document.createElement("input");
    gal.type = "file"; gal.accept = cam.accept; gal.className = "hidden"; gal.id = cam.id + "Gal";
    const lbl = document.createElement("label");
    lbl.className = "btn light small galbtn"; lbl.htmlFor = gal.id; lbl.textContent = "🖼 From gallery";
    cam.after(gal); cam.after(lbl);
    gal.addEventListener("change", (e) => {
      if (!gal.files || !gal.files.length) return;
      const fake = { target: gal, currentTarget: gal, preventDefault() {} };
      if (typeof cam.onchange === "function") cam.onchange(fake);
      else cam.dispatchEvent(Object.assign(new Event("change"), {}));
    });
  });
}
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.querySelectorAll) addGalleryButtons(n); })
  .observe(document.body, { childList: true, subtree: true });
addGalleryButtons(document);

// ---------- pick up a new version of the app by itself.
// Phones keep the app open all day, so they would keep the old version. Every few minutes (and when the app comes
// back on screen) it checks whether a new version was put live; if so it reloads — but never while something is
// being typed or a pop-up is open: then it shows a "tap to update" bar instead.
(function autoUpdate() {
  const mine = (document.querySelector('script[src*="app.js"]') || {}).getAttribute?.("src") || "";
  if (!mine.includes("?v=")) return;
  let bar = null;
  const busy = () => {
    const sh = document.getElementById("sheet");
    if (sh && !sh.classList.contains("hidden")) return true;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    return [...document.querySelectorAll("#app textarea, #app input[type=text], #app input:not([type])")].some((x) => x.value && x.value.trim());
  };
  const check = async () => {
    if (document.hidden) return;
    try {
      const html = await (await fetch("/?check=" + Date.now(), { cache: "no-store" })).text();
      const m = html.match(/src="([^"]*app\.js\?v=[^"]*)"/);
      if (!m || m[1] === mine) return;
      if (!busy()) return location.reload();
      if (!bar) {
        bar = document.createElement("button");
        bar.className = "updatebar";
        bar.textContent = "A new version of the app is ready — tap to update";
        bar.onclick = () => location.reload();
        document.body.appendChild(bar);
      }
    } catch { /* offline: try again later */ }
  };
  setInterval(check, 3 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
})();
