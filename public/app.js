// City Club Linen — front end
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = { token: localStorage.getItem("ccl_token"), user: null, tab: "day" };
const linen = { cfg: null, sheets: null, date: null, building: "", month: null, report: null };

async function api(path, opts = {}) {
  const res = await fetch("/api/" + path, {
    method: opts.method || "GET",
    headers: { "content-type": "application/json", ...(state.token ? { authorization: "Bearer " + state.token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "login") { logout(); throw new Error("Please log in again"); }
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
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
  day: svg('<rect x="5" y="3.5" width="14" height="18" rx="2"/><path d="M9 3.5V2.5h6v1M8.5 10h7M8.5 14h7M8.5 18h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  month: svg('<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7"/><rect x="10.5" y="6" width="3" height="12"/><rect x="16" y="9" width="3" height="9"/>'),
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
  const mgr = state.user.role === "manager";
  const tabs = [["day", ICON.day, "Daily sheets"], ["issue", ICON.plus, "Issue linen"], ["month", ICON.month, "Month report"]];
  if (mgr) tabs.push(["setup", ICON.setup, "Settings"]);
  document.body.classList.toggle("navtop", mgr);
  $("#tabs").innerHTML = tabs.map(([id, icon, label]) => `<button data-tab="${id}" class="${state.tab === id ? "on" : ""} ${id === "issue" ? "plus" : ""}">
    <span class="ico">${icon}</span><span class="lbl">${label}</span></button>`).join("");
  document.querySelectorAll("#tabs button").forEach((b) => (b.onclick = () => {
    if (b.dataset.tab === "issue") return lnIssueForm();
    state.tab = b.dataset.tab; render(); window.scrollTo(0, 0);
  }));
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
async function renderStaffLogins() {
  const box = $("#staffLogins");
  if (!box) return;
  try {
    const r = await api("pins");
    if (r.demo) { box.innerHTML = `<p class="muted" style="margin:0">Available once the staff PIN list is in Netlify.</p>`; return; }
    const done = r.people.filter((x) => x.ownSet).length;
    box.innerHTML = `<p class="muted" style="margin:0 0 8px">${done} of ${r.people.length} have chosen their own PIN. Someone who forgot theirs: tap Reset, and they log in again with their starting PIN.</p>
      ${r.people.map((x) => `<div class="dayoff"><span>${esc(x.name)} <small class="muted">· ${esc(x.role)}</small></span>
        ${x.ownSet ? `<span class="row"><span class="badge b-done">Own PIN set</span><button class="btn light small" data-reset="${esc(x.name)}">Reset</button></span>` : `<span class="badge b-time">Starting PIN</span>`}</div>`).join("")}`;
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
  return { issued, dirty, clean, missing, unexplained, requested, slipDiff, slips, noSlip, slipBack, backDiff, backSlips };
}
const slipBadge = (t) => (Object.keys(t.slipDiff).length ? `<span class="badge b-slip">Slip ≠ issued</span>` : "") + (Object.keys(t.backDiff).length ? `<span class="badge b-slip">Slip ≠ returned</span>` : "") + (t.noSlip ? `<span class="badge b-waiting">No slip</span>` : "");
function lnStatus(s) {
  const t = lnTotals(s), u = lnSum(t.unexplained), pend = s.missing.filter((m) => m.status === "pending").length;
  const sb = slipBadge(t), pb = pend ? `<span class="badge b-waiting">${pend} to check</span>` : "";
  if (s.approved) return `<span class="badge b-done">Approved ✓</span>${sb}`;
  if (!s.returns.length) return `<span class="badge b-in_progress">Out · ${lnSum(t.issued)} pieces</span>${sb}`;
  if (u > 0) return `<span class="badge b-out">Short ${u}</span>${pb}${sb}`;
  if (u < 0) return `<span class="badge b-waiting">${-u} extra back</span>${sb}`;
  return `<span class="badge b-done">Balanced</span>${pb}${sb}`;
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
    ${slipOff ? `<p class="warnline amber" style="margin:4px 0 8px">${slipOff} sheet${slipOff === 1 ? "" : "s"} where the count is not the same as her slip (issued or returned), or there was no slip. Open ${slipOff === 1 ? "it" : "them"} to check.</p>` : ""}
    ${out ? `<p class="muted" style="margin:4px">${out} housekeeper${out === 1 ? " has" : "s have"} not returned linen yet.</p>` : ""}
    <button class="btn gold block" id="lnIssue" style="margin:8px 0 14px">+ Issue linen to a housekeeper</button>
    ${list.length ? list.map((s) => `<div class="card lncard" data-ln="${s.id}">
        <div class="head"><div><div class="where">${esc(s.hkName)}</div><div class="what">${esc(s.building)}${s.apartments ? ` · ${s.apartments} apartments` : ""}</div></div>
        <div class="muted" style="font-size:13px">${esc(s.ref)}</div></div>
        <div class="badges">${lnStatus(s)}</div></div>`).join("")
      : `<div class="empty">No linen issued${linen.building ? " for " + esc(linen.building) : ""} on this day yet.</div>`}`;
  wireLinenHead();
  $("#lnDate").onchange = (e) => { if (e.target.value) { linen.date = e.target.value; renderLinen(); } };
  $("#lnB").onchange = (e) => { linen.building = e.target.value; renderLinen(); };
  $("#lnIssue").onclick = () => lnIssueForm();
  document.querySelectorAll("[data-ln]").forEach((c) => (c.onclick = () => lnDetail(linen.sheets.list.find((s) => s.id === c.dataset.ln))));
}

function wireLinenHead() {}

// a grid of number boxes, one per linen type
function qtyGrid(prefix, values = {}, signed = false) {
  return `<div class="qgrid">${lnTypes().map((t) => `<label class="qrow"><span>${esc(t.name)}</span>
    <input type="number" inputmode="numeric" ${signed ? "" : 'min="0"'} max="999" step="1" class="t q" id="${prefix}_${t.id}" value="${values[t.id] || ""}" placeholder="0"></label>`).join("")}</div>`;
}
const readGrid = (root, prefix) => Object.fromEntries(lnTypes().map((t) => [t.id, +(root.querySelector(`#${prefix}_${t.id}`).value || 0)]));
async function compressPhoto(file) {
  const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  return c.toDataURL("image/jpeg", 0.75);
}
const photoUrl = (key) => `/api/photos/${encodeURIComponent(key)}?t=${encodeURIComponent(state.token)}`;
const showPhoto = (key, back) => openSheet(`<h2>Her slip</h2><img class="full" src="${photoUrl(key)}" alt="Slip photo">
  <button class="btn light block" id="phBack" style="margin-top:12px">Back</button>`, (s) => (s.querySelector("#phBack").onclick = back));

// issuing: photo of her slip, what the slip asks for, and what is actually handed over
function photoField(p, title) {
  return `<label class="f">${title}</label>
    <div class="slipbox"><label class="btn light" for="${p}Cam">📷 Take photo of slip</label>
      <input id="${p}Cam" type="file" accept="image/*" capture="environment" class="hidden">
      <img id="${p}Img" class="slipthumb hidden" alt="">
      <span id="${p}Ph" class="muted small-note"></span></div>
    <label class="small-note"><input type="checkbox" id="${p}No"> No slip today (it will be flagged for the manager)</label>`;
}
function wirePhoto(s, p, after) {
  const st = { photo: null };
  const g = (id) => s.querySelector("#" + p + id);
  g("Cam").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    g("Ph").textContent = "Saving photo…";
    try {
      const dataUrl = await compressPhoto(f);
      const r = await api("photos", { method: "POST", body: { dataUrl } });
      st.photo = r.key; g("Img").src = dataUrl; g("Img").classList.remove("hidden"); g("Ph").textContent = "Photo saved ✓"; g("No").checked = false;
    } catch (er) { g("Ph").textContent = er.message; }
    after && after();
  };
  return () => ({ slipPhoto: st.photo, noSlip: g("No").checked, has: !!st.photo });
}
function issueFields(p) {
  return `${photoField(p, "1. Photo of her slip")}
    <label class="f">2. Count it: what the slip asks for, and what you hand over</label>
    <div class="slipgrid"><div class="sg-h"><span></span><span>On her slip</span><span>Handed over</span></div>
      ${lnTypes().map((t) => `<div class="sg-r" id="${p}R_${t.id}"><span>${esc(t.name)}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="${p}Q_${t.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="${p}I_${t.id}" placeholder="0"></div>`).join("")}</div>
    <button type="button" class="btn light small" id="${p}Same" style="margin-top:6px">Handed over = same as slip</button>
    <p id="${p}Diff" class="warnline amber hidden" style="margin-top:8px"></p>`;
}
function wireIssueFields(s, p) {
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
  g("Same").onclick = () => { for (const t of lnTypes()) g("I_" + t.id).value = g("Q_" + t.id).value; check(); };
  photo = wirePhoto(s, p, check);
  return () => ({
    slipPhoto: photo().slipPhoto, noSlip: photo().noSlip,
    requested: Object.fromEntries(lnTypes().map((t) => [t.id, +(g("Q_" + t.id).value || 0)])),
    items: Object.fromEntries(lnTypes().map((t) => [t.id, +(g("I_" + t.id).value || 0)])),
  });
}

const lnSaved = (sheet) => {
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
    <label class="f" for="liApt">Apartments to service</label>
    <input id="liApt" class="t" type="number" inputmode="numeric" min="0" max="200" style="max-width:120px">
    ${issueFields("is")}
    <label class="f" for="liNote">Note (optional)</label><input id="liNote" class="t" maxlength="200">
    <p id="liErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" data-close>Cancel</button><button class="btn gold" id="liSave">Issue</button></div>`, (s) => {
    const readIssue = wireIssueFields(s, "is");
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
          apartments: +s.querySelector("#liApt").value || 0, ...readIssue(), note: s.querySelector("#liNote").value } });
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
  const slipPhotos = [...sheet.issues.filter((e) => e.slipPhoto).map((e, i) => ({ ...e, lbl: i ? "Extra issue slip" : "Issue slip" })),
    ...sheet.returns.filter((e) => e.slipPhoto).map((e) => ({ ...e, lbl: "Return slip" }))];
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
    <div class="tablewrap"><table class="lntable"><thead><tr><th>Linen</th>${hasSlip ? "<th>On slip</th>" : ""}<th>Issued</th>${hasBack ? "<th>Slip: returned</th>" : ""}<th>Dirty back</th><th>Clean back</th><th>Missing</th><th>Unexplained</th></tr></thead>
      <tbody>${ids.map(row).join("")}</tbody>
      <tfoot><tr><td>Total</td>${hasSlip ? `<td>${lnSum(t.requested)}</td>` : ""}<td>${lnSum(t.issued)}</td>${hasBack ? `<td>${lnSum(t.slipBack)}</td>` : ""}<td>${lnSum(t.dirty)}</td><td>${lnSum(t.clean)}</td><td>${lnSum(t.missing)}</td><td>${sheet.returns.length ? lnSum(t.unexplained) : "–"}</td></tr></tfoot></table></div>
    ${Object.keys(t.slipDiff).length ? `<p class="warnline amber">Handed over is not the same as her slip: ${Object.entries(t.slipDiff).map(([k, d]) => `${esc(lnName(k))} ${d > 0 ? "+" : ""}${d}`).join(", ")}. Check the slip photo${sheet.issues.some((e) => e.note) ? ` · Note: ${sheet.issues.filter((e) => e.note).map((e) => esc(e.note)).join("; ")}` : ""}.</p>` : ""}
    ${Object.keys(t.backDiff).length ? `<p class="warnline amber">Counted back is not the same as her slip: ${Object.entries(t.backDiff).map(([k, d]) => `${esc(lnName(k))} ${d > 0 ? "+" : ""}${d}`).join(", ")} (− means fewer counted than she wrote). Check the return slip photo${sheet.returns.some((e) => e.note) ? ` · Note: ${sheet.returns.filter((e) => e.note).map((e) => esc(e.note)).join("; ")}` : ""}.</p>` : ""}
    ${t.noSlip ? `<p class="warnline amber">Linen was handed over or returned without a slip${t.noSlip > 1 ? ` (${t.noSlip} times)` : ""}.</p>` : ""}
    ${slipPhotos.length ? `<div class="sliprow">${slipPhotos.map((e) => `<button class="slipbtn" data-ph="${esc(e.slipPhoto)}"><img src="${photoUrl(e.slipPhoto)}" alt="">${e.lbl} · ${new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</button>`).join("")}</div>` : ""}
    ${sheet.returns.length ? "" : `<p class="muted small-note">Unexplained shows once the linen has been counted back.</p>`}
    ${sheet.missing.length ? `<h3>Missing / damaged by apartment</h3>${sheet.missing.map((m) => `<div class="mline">
        <span><b>${esc(m.room)}</b> · ${m.qty} × ${esc(lnName(m.type))} · ${esc(m.reason)}${m.note ? ` <span class="muted">(${esc(m.note)})</span>` : ""}</span>
        <span>${m.status === "pending" ? (mgr ? `<button class="btn small" data-ok="${m.id}">Accept</button> <button class="btn light small" data-no="${m.id}">Reject</button>` : `<span class="badge b-waiting">To check</span>`)
          : `<span class="badge ${m.status === "accepted" ? "b-done" : "b-out"}">${m.status === "accepted" ? "Accepted" : "Rejected"}</span>`}</span></div>`).join("")}` : ""}
    ${canEdit ? `<div class="row wrap" style="margin-top:12px">
      <button class="btn" id="ldMore">Add more linen</button>
      <button class="btn green" id="ldRet">Record return</button>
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
    s.querySelectorAll("[data-ph]").forEach((b) => (b.onclick = () => showPhoto(b.dataset.ph, () => lnDetail(sheet))));
    const q = (id) => s.querySelector(id);
    if (q("#ldMore")) q("#ldMore").onclick = () => lnMoreForm(sheet, act);
    if (q("#ldRet")) q("#ldRet").onclick = () => lnReturnForm(sheet, false, act);
    if (q("#ldCor")) q("#ldCor").onclick = () => lnCorrect(sheet, act);
    if (q("#ldMiss")) q("#ldMiss").onclick = () => lnMissingForm(sheet, act);
    if (q("#ldOk")) q("#ldOk").onclick = () => act("approve", {}).then(() => toast("Approved")).catch((e) => toast(e.message));
  });
}

function lnMoreForm(sheet, act) {
  openSheet(`<h2>Add more linen</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)}</p>
    ${issueFields("mo")}
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save</button></div>`, (s) => {
    const readIssue = wireIssueFields(s, "mo");
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    s.querySelector("#qSave").onclick = () => act("issue", { ...readIssue(), note: s.querySelector("#qNote").value }).then(() => toast("Saved")).catch((e) => (s.querySelector("#qErr").textContent = e.message));
  });
}

function lnQtyForm(sheet, title, label, save) {
  openSheet(`<h2>${title}</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)}</p>
    <label class="f">${label}</label>${qtyGrid("qa")}
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn gold" id="qSave">Save</button></div>`, (s) => {
    s.querySelector("#qBack").onclick = () => lnDetail(sheet);
    s.querySelector("#qSave").onclick = () => save(s).then(() => toast("Saved")).catch((e) => (s.querySelector("#qErr").textContent = e.message));
  });
}

function lnReturnForm(sheet, _x, act) {
  const t = lnTotals(sheet);
  const ids = lnTypes().filter((x) => t.issued[x.id] || true);
  openSheet(`<h2>Record return</h2><p class="muted">${esc(sheet.hkName)} · ${esc(sheet.ref)} — count what is handed back yourself, then compare with her slip. Damaged linen counts as dirty.</p>
    ${photoField("rt", "1. Photo of her slip (the returned part filled in)")}
    <label class="f">2. Her slip, and what you count back</label>
    <div class="slipgrid ret"><div class="sg-h"><span></span><span>Out</span><span>Her slip says returned</span><span>Dirty counted</span><span>Clean counted</span></div>
      ${ids.map((x) => `<div class="sg-r" id="rtR_${x.id}"><span>${esc(x.name)}</span><span class="out">${t.issued[x.id] || 0}</span>
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rtS_${x.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rd_${x.id}" placeholder="0">
        <input type="number" inputmode="numeric" min="0" max="999" class="t q" id="rc_${x.id}" placeholder="0"></div>`).join("")}</div>
    <p id="rtDiff" class="warnline amber hidden" style="margin-top:8px"></p>
    <p class="muted small-note">Shortages on her slip: after saving, tap <b>Report missing</b> for each apartment she lists.</p>
    <label class="f" for="qNote">Note (optional)</label><input id="qNote" class="t" maxlength="200">
    <p id="qErr" style="color:var(--red);min-height:1.2em"></p>
    <div class="row"><button class="btn light" id="qBack">Back</button><button class="btn green" id="qSave">Save return</button></div>`, (s) => {
    const g = (id) => s.querySelector("#" + id);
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
    photo = wirePhoto(s, "rt", check);
    g("qBack").onclick = () => lnDetail(sheet);
    g("qSave").onclick = () => {
      const ph = photo();
      act("return", { dirty: readGrid(s, "rd"), clean: readGrid(s, "rc"), slipBack: Object.fromEntries(ids.map((x) => [x.id, +(g("rtS_" + x.id).value || 0)])),
        slipPhoto: ph.slipPhoto, noSlip: ph.noSlip, note: g("qNote").value })
        .then(() => toast("Return saved")).catch((e) => (g("qErr").textContent = e.message));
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
      reason: s.querySelector("#mWhy").value, note: s.querySelector("#qNote").value }).then(() => toast("Reported")).catch((e) => (s.querySelector("#qErr").textContent = e.message));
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
      act("correct", body).then(() => toast("Correction saved")).catch((e) => (s.querySelector("#qErr").textContent = e.message));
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
  const blank = () => ({ issued: 0, back: 0, missing: 0, unexplained: 0, cost: 0, sheets: 0, open: 0, slipOff: 0 });
  let all = blank();
  for (const s of sheets) {
    const t = lnTotals(s);
    const add = (g, key) => {
      const o = (g[key] = g[key] || blank());
      o.sheets++; if (!s.approved) o.open++; if (off) o.slipOff++;
    };
    const off = Object.keys(t.slipDiff).length || Object.keys(t.backDiff).length || t.noSlip;
    add(groups.building, s.building); add(groups.hk, s.hkName);
    all.sheets++; if (!s.approved) all.open++; if (off) all.slipOff++;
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
    return `<h3>${title}</h3>${rows.length ? `<div class="tablewrap"><table class="lntable"><thead><tr><th></th><th>Issued</th><th>Back</th><th>Missing</th><th>Unexplained</th><th>Lost value</th>${slipCol ? "<th>Sheets ≠ slip</th>" : ""}</tr></thead>
      <tbody>${rows.map(([k, o]) => `<tr><td>${esc(k)}</td><td>${o.issued}</td><td>${o.back}</td><td>${o.missing}</td><td class="${o.unexplained ? "neg" : ""}">${o.unexplained}</td><td>${rand(o.cost)}</td>${slipCol ? `<td class="${o.slipOff ? "slipoff" : ""}">${o.slipOff}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : `<p class="muted">Nothing this month.</p>`}`;
  };
  app.innerHTML = `${head}
    <div class="filters"><input type="month" id="lnMonth" class="t" value="${esc(linen.month)}" style="max-width:190px"></div>
    <div class="tiles">
      <div class="tile"><b>${all.issued}</b><span>Issued</span></div>
      <div class="tile"><b>${all.missing}</b><span>Reported missing</span></div>
      <div class="tile ${all.unexplained ? "bad" : ""}"><b>${all.unexplained}</b><span>Unexplained</span></div>
      <div class="tile"><b>${rand(all.cost)}</b><span>Lost value</span></div>
    </div>
    <p class="muted" style="margin:4px">${all.sheets} sheets · ${all.open} not yet approved · ${all.slipOff} where a count was not the same as her slip (issued or returned), or no slip. Lost value = unexplained + accepted missing × replacement cost (set in Settings).</p>
    ${table("By building", groups.building, true)}${table("By housekeeper", groups.hk, true)}${table("By linen type", groups.type)}
    <button class="btn light" onclick="window.print()" style="margin-top:12px">Print / save as PDF</button>`;
  wireLinenHead();
  $("#lnMonth").onchange = (e) => { if (e.target.value) { linen.month = e.target.value; renderLinen(); } };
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
        ${h.addedBy ? `<p class="muted small-note" style="margin:-4px 0 10px 4px">Added on the day by ${esc(h.addedBy)}, ${new Date(h.addedAt).toLocaleDateString([], { day: "numeric", month: "short" })} — check her name and building</p>` : ""}`).join("")}
        <button class="btn light small" id="hAdd">+ Add housekeeper</button></div>
      <p class="muted small-note">Housekeepers who leave: untick "Working" (their old sheets stay in the reports).</p>
      <h3>Staff logins</h3><div class="card" id="staffLogins"><p class="muted">Loading…</p></div>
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
    renderStaffLogins();
    $("#sSave").onclick = async () => {
      sync();
      try {
        linen.cfg = await api("config", { method: "POST", body: { types, housekeepers: hks } });
        toast("Settings saved"); state.tab = "day"; render();
      } catch (e) { $("#sErr").textContent = e.message; }
    };
  };
  draw();
}
start();
