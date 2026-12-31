// City Club Linen — daily linen issue and return per housekeeper, shortages, and reports.
// Every housekeeper gets a daily sheet: linen issued (morning + extra), linen returned
// (dirty + unused clean), and linen reported missing by apartment. The app works out
// what is unexplained. Nothing is deleted; managers fix mistakes with corrections.
import crypto from "node:crypto";
import { CODES, TIME_ZONE, DEFAULT_TYPES, REASONS, NOT_A_LOSS, SHORT_REASONS } from "./config.mjs";
import { handleAbsence } from "./absence.mjs";
import { loadStaff, cleanStaff, saveStaff, TIERS } from "./hkstaff.mjs";
import { loadBuildings, activeNames, cleanBuildings, saveBuildings, AREAS } from "./buildings.mjs";
import { login, myPin, pins, currentUser, loadUsers, loadOwnPins, loadAddedStaff, personKey, userKey, freePin } from "./auth.mjs";
import { handleProduction } from "./production.mjs";
import { handleRooms, signinPlan, signinExpected } from "./rooms.mjs";
import { handleStock } from "./stock.mjs";
import { handleBaskets, ensureBasket } from "./baskets.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const err = (msg, status = 400) => json({ error: msg }, status);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
const clean = (s, max) => String(s ?? "").trim().slice(0, max);
const code = (b) => CODES[b] || b.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

async function loadConfig(linen) {
  const c = (await linen.getJSON("config")) || {};
  // "Queen sheets" / "Duvet covers" became just "Sheets" / "Covers" (same linen, so old sheets still add up)
  const renamed = { "Queen sheets": "Sheets", "Duvet covers": "Covers" };
  if (c.types) for (const t of c.types) if (renamed[t.name]) t.name = renamed[t.name];
  return { types: c.types && c.types.length ? c.types : DEFAULT_TYPES, housekeepers: c.housekeepers || [], slipTimes: { checkoutBy: "11:30", stayFrom: "15:30", turndownBy: "17:00", ...(c.slipTimes || {}) } };
}

// quantities: { typeId: whole number } — only known types, 0..999 (or -999..999 for corrections)
function readItems(obj, types, signed) {
  const out = {};
  for (const t of types) {
    const v = Math.round(+((obj || {})[t.id] || 0));
    if (!Number.isFinite(v)) continue;
    if (signed ? v !== 0 && Math.abs(v) <= 999 : v > 0 && v <= 999) out[t.id] = v;
  }
  return out;
}

// the housekeeper's handwritten slip: what she asked for, plus a photo of it
// key: "requested" (morning: what she asks for) or "slipBack" (afternoon: what she says she returns)
// what time it is now in Cape Town, as "HH:MM"
const nowHM = () => new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const isHM = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
// which slip it is: the checkout slip (due by 11:30) or the stay-over slip (linen from 15:30)
function slipKind(body, times) {
  const kind = body.slipKind === "checkout" || body.slipKind === "stay" ? body.slipKind : null;
  if (!kind) return {};
  const t = nowHM();
  return { slipKind: kind, slipAt: t, ...(kind === "checkout" && t > times.checkoutBy ? { late: true } : {}), ...(kind === "stay" && t < times.stayFrom ? { early: true } : {}) };
}
// returns: checkout linen is due back by 11:30, turndown (stay-over) linen by 15:30.
// The kind is chosen by the receiver (or on her phone); if not chosen, the time decides.
function returnKind(kind, hm, times) {
  const k = kind === "checkout" || kind === "stay" ? kind : hm <= times.checkoutBy ? "checkout" : "stay";
  const due = k === "checkout" ? times.checkoutBy : times.turndownBy;
  return { returnKind: k, receivedHM: hm, ...(hm > due ? { lateBack: true } : {}) };
}
// linen still out on a sheet after a return of this kind (+ the counts of the return being recorded now)
function stillOut(sheet, kind, dirty, cl) {
  const out = {}, add = (items, f) => { for (const [k, v] of Object.entries(items || {})) out[k] = (out[k] || 0) + v * f; };
  for (const e of sheet.issues || []) if (kind === "stay" || e.slipKind === "checkout") add(e.items, 1);
  for (const e of sheet.returns || []) if (kind === "stay" || e.returnKind === "checkout") { add(e.dirty, -1); add(e.clean, -1); }
  add(dirty, -1); add(cl, -1);
  if (kind === "stay") for (const m of sheet.missing || []) if (m.status !== "rejected" && m.reason !== NOT_A_LOSS) add({ [m.type]: m.qty }, -1);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v > 0));
}
function readSlip(body, types, key = "requested") {
  const nums = readItems(body[key], types, false);
  const photo = typeof body.slipPhoto === "string" && /^p[a-z0-9]{6,30}$/.test(body.slipPhoto) ? body.slipPhoto : null;
  return { [key]: nums, slipPhoto: photo, noSlip: !photo && !!body.noSlip };
}
function slipCheck(user, slip, key = "requested") {
  if (user.role === "manager") return null;
  if (!slip.slipPhoto && !slip.noSlip) return "Take a photo of her slip (or tick \"No slip\")";
  if (slip.slipPhoto && !Object.keys(slip[key]).length) return key === "requested" ? "Enter what her slip asks for" : "Enter what her slip says she returned";
  return null;
}

const hkView = (s) => ({
  id: s.id, date: s.date, building: s.building, ref: s.ref, approved: !!s.approved, requests: s.requests || [],
  issues: s.issues.map((e) => ({ at: e.at, items: e.items, requested: e.requested, slipKind: e.slipKind, requestId: e.requestId, correction: e.correction })),
  returns: s.returns.map((e) => ({ at: e.at, dirty: e.dirty, clean: e.clean, slipBack: e.slipBack, requestId: e.requestId, correction: e.correction, returnKind: e.returnKind, receivedHM: e.receivedHM, lateBack: e.lateBack, short: e.short, shortReason: e.shortReason })),
  missing: s.missing.map((m) => ({ room: m.room, type: m.type, qty: m.qty, reason: m.reason, status: m.status })),
});

export function totals(sheet) {
  const sum = (list, key) => {
    const r = {};
    for (const e of list || []) for (const [k, v] of Object.entries(e[key] || {})) r[k] = (r[k] || 0) + v;
    return r;
  };
  const issued = sum(sheet.issues, "items"), dirty = sum(sheet.returns, "dirty"), cleanBack = sum(sheet.returns, "clean");
  const missing = {};
  for (const m of sheet.missing || []) if (m.status !== "rejected" && m.reason !== NOT_A_LOSS) missing[m.type] = (missing[m.type] || 0) + m.qty;
  const unexplained = {};
  for (const k of new Set([...Object.keys(issued), ...Object.keys(dirty), ...Object.keys(cleanBack), ...Object.keys(missing)])) {
    unexplained[k] = (issued[k] || 0) - (dirty[k] || 0) - (cleanBack[k] || 0) - (missing[k] || 0);
  }
  return { issued, dirty, clean: cleanBack, missing, unexplained };
}

async function listRange(linen, from, to) {
  const a = "s" + from.replace(/-/g, ""), b = "s" + to.replace(/-/g, "") + "~";
  const keys = (await linen.listKeys()).filter((k) => k.startsWith("s") && k >= a && k <= b);
  return (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter(Boolean).sort((x, y) => x.createdAt - y.createdAt);
}

// ---------- stop the same slip being recorded twice
// opId: one id per form opened — the same form saved twice (a double tap, or a retry on a slow phone) is saved once.
// slipHash: a fingerprint of the slip photo file — the same photo used again on this sheet is refused.
// same figures within 20 minutes: asks "is this really a second one?" (the app sends confirmDup to save anyway).
const okOp = (v) => (typeof v === "string" && /^[a-z0-9]{6,40}$/i.test(v) ? v : null);
const okHash = (v) => (typeof v === "string" && /^[a-f0-9]{64}$/.test(v) ? v : null);
const stamp = (body) => ({ ...(okOp(body.opId) ? { opId: okOp(body.opId) } : {}), ...(okHash(body.slipHash) ? { slipHash: okHash(body.slipHash) } : {}) });
const jres = (o, status) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
function same(a, b) {
  const ka = Object.keys(a || {}).filter((k) => a[k]), kb = Object.keys(b || {}).filter((k) => b[k]);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}
function dupCheck(sheet, listName, body, sameAs) {
  const list = sheet[listName] || [];
  const op = okOp(body.opId), hash = okHash(body.slipHash);
  if (op && list.some((e) => e.opId === op)) return jres({ sheet, repeat: true }, 200);
  if (body.confirmDup) return null;
  const hm = (t) => new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
  const what = listName === "issues" ? "issue" : "return";
  const byPhoto = hash && list.find((e) => e.slipHash === hash);
  if (byPhoto) return jres({ error: `This slip photo was already used for the ${what} recorded at ${hm(byPhoto.at)} by ${byPhoto.by}. It looks like the same slip, so it was not saved again.`, dup: "photo" }, 409);
  const recent = list.find((e) => Date.now() - e.at < 20 * 60000 && sameAs(e));
  if (recent) return jres({ error: `The same ${what} (same numbers) was already recorded at ${hm(recent.at)} by ${recent.by}. Is this really a second one?`, dup: "same" }, 409);
  return null;
}

async function handleLinen(req, parts, method, user, { linen, settings, env, needsPin }) {
  const url = new URL(req.url);
  const cfg = await loadConfig(linen);
  const body = method === "POST" ? await req.json().catch(() => ({})) : {};
  // the buildings (Settings → Buildings): new slips etc. only for active ones
  const blist = await loadBuildings(linen), BUILDINGS = activeNames(blist);
  const code = (b) => (blist.find((x) => x.name === b) || {}).code || CODES[b] || b.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
  const bInfo = { buildings: BUILDINGS, buildingInfo: blist, areas: AREAS };
  // managers see each housekeeper's starting PIN (until she chooses her own); nobody else sees PINs
  const cfgFor = async (u, c = cfg) => {
    if (u.role !== "manager") return { ...c, housekeepers: c.housekeepers.map(({ pin, ...h }) => ({ ...h, hasLogin: !!pin })) };
    const own = await loadOwnPins(settings);
    return { ...c, housekeepers: c.housekeepers.map((h) => ({ ...h, hasLogin: !!h.pin, ownPin: !!own["hk:" + h.id] })) };
  };
  const saveCfg = () => linen.setJSON("config", { types: cfg.types, housekeepers: cfg.housekeepers, slipTimes: cfg.slipTimes });
  const findOrStartSheet = async (hk, building, date, now) => {
    const sameDay = await listRange(linen, date, date);
    const found = sameDay.find((s) => s.housekeeper === hk.id && s.building === building);
    if (found) return found;
    const n = sameDay.filter((s) => s.building === building).length + 1;
    return {
      id: "s" + date.replace(/-/g, "") + newId(), date, building, housekeeper: hk.id, hkName: hk.name, apartments: 0,
      ref: `${code(building)}-${String(n).padStart(3, "0")}`, createdAt: now, createdBy: user.name,
      issues: [], returns: [], missing: [], requests: [], approved: null, log: [],
    };
  };

  // housekeepers only send their own slips and see their own sheets
  if (user.role === "housekeeper") {
    const ok = (parts[0] === "config" && method === "GET") || (parts[0] === "mine" && method === "GET") || (parts[0] === "requests" && method === "POST");
    if (!ok) return err("Not allowed", 403);
  }

  // a manager creates (or removes) a housekeeper's login: a 4-digit starting PIN she changes after her first login
  if (parts[0] === "housekeepers" && parts[1] && parts[2] === "pin" && method === "POST") {
    if (user.role !== "manager") return err("Only a manager can do this", 403);
    const h = cfg.housekeepers.find((x) => x.id === parts[1]);
    if (!h) return err("Housekeeper not found", 404);
    const own = await loadOwnPins(settings);
    if (body.remove) { delete h.pin; delete own["hk:" + h.id]; await settings.setJSON("ownpins", own); }
    else {
      if (body.reset) { delete own["hk:" + h.id]; await settings.setJSON("ownpins", own); }
      if (!h.pin || body.newPin) {
        const taken = new Set([...loadUsers(env).list.map((u) => String(u.pin)), ...(await loadAddedStaff(settings)).map((u) => u.pin), ...cfg.housekeepers.map((x) => x.pin).filter(Boolean)]);
        h.pin = freePin(taken, own);
      }
    }
    await saveCfg();
    return json(await cfgFor(user));
  }

  // a housekeeper sends her slip from her phone: checkout slip, stay-over slip, or what she returns (with shortages)
  if (parts[0] === "requests" && method === "POST") {
    const hk = user.role === "housekeeper" ? cfg.housekeepers.find((h) => h.id === user.hkId && h.active) : cfg.housekeepers.find((h) => h.id === body.housekeeper && h.active);
    if (!hk) return err(user.role === "housekeeper" ? "Your login is switched off — ask a manager" : "Choose the housekeeper");
    const kind = ["checkout", "stay", "return"].includes(body.kind) ? body.kind : null;
    if (!kind) return err("Choose the slip");
    const building = BUILDINGS.includes(body.building) ? body.building : hk.building;
    if (!building) return err("Choose the building");
    const items = readItems(body.items, cfg.types, false);
    const short = (Array.isArray(body.shortages) ? body.shortages : []).slice(0, 30).map((m) => ({
      room: clean(m.room, 20), type: cfg.types.find((t) => t.id === m.type)?.id, qty: Math.round(+m.qty),
      reason: REASONS.includes(m.reason) ? m.reason : "Missing on checkout",
    })).filter((m) => m.room && m.type && m.qty >= 1 && m.qty <= 50);
    if (!Object.keys(items).length && !(kind === "return" && short.length)) return err(kind === "return" ? "Enter what you are bringing back" : "Enter the linen you need");
    const now = Date.now(), date = today();
    const sheet = await findOrStartSheet(hk, building, date, now);
    if (sheet.approved) return err("Today's sheet is already approved — speak to a manager");
    sheet.requests = sheet.requests || [];
    if (kind === "return" && !sheet.issues.length && !sheet.requests.some((r) => r.kind !== "return"))
      return err(`You have no linen from the laundry for ${building} today`);
    const t = nowHM();
    const r = { id: newId(), kind, items, at: now, atHM: t, by: user.name, handledAt: null,
      ...(kind === "checkout" && t > cfg.slipTimes.checkoutBy ? { late: true } : {}), ...(kind === "stay" && t < cfg.slipTimes.stayFrom ? { early: true } : {}),
      ...(kind === "return" ? returnKind(body.returnKind, t, cfg.slipTimes) : {}) };
    sheet.requests.push(r);
    for (const m of short) sheet.missing.push({ id: newId(), ...m, note: "", at: now, by: user.name, status: "pending", fromSlip: true });
    const what = kind === "return" ? (r.returnKind === "checkout" ? "checkout return slip" : "turndown return slip") + (r.lateBack ? " (LATE)" : "") : kind === "checkout" ? "checkout slip" : "stay-over slip";
    sheet.log.push({ at: now, by: user.name, text: `Sent ${what} from phone at ${t}${r.late ? " (LATE)" : ""}${short.length ? ` with ${short.length} shortage${short.length === 1 ? "" : "s"}` : ""}` });
    await linen.setJSON(sheet.id, sheet);
    await ensureBasket(linen, hk, date, user.name).catch(() => {});
    return json({ sheet: hkView(sheet) });
  }

  // a housekeeper's own sheets (last 7 days)
  if (parts[0] === "mine" && method === "GET") {
    if (!user.hkId) return err("Only for housekeepers", 403);
    const to = today(), from = new Date(Date.parse(to) - 6 * 864e5).toISOString().slice(0, 10);
    const list = (await listRange(linen, from, to)).filter((s) => s.housekeeper === user.hkId).map(hkView);
    return json({ sheets: list, today: to });
  }


  // Settings → Buildings: add a building, change its planning details, or untick Active to stop using it
  if (parts[0] === "buildings" && method === "POST") {
    if (user.role !== "manager") return err("Only a manager can change the buildings", 403);
    const list = cleanBuildings(body.list, blist);
    if (!activeNames(list).length) return err("Keep at least one active building");
    await saveBuildings(linen, list);
    return json({ buildings: activeNames(list), buildingInfo: list, areas: AREAS });
  }

  // Settings → Housekeepers for the plan: off days, leave, buildings (managers only; phone numbers stay here)
  if (parts[0] === "hkstaff") {
    if (user.role !== "manager") return err("Only a manager can see the housekeeper list", 403);
    if (method === "GET") return json({ list: await loadStaff(linen), tiers: TIERS });
    if (method === "POST") { let list; try { list = cleanStaff(body.list); } catch (e) { return err(e.message); } await saveStaff(linen, list); return json({ list, tiers: TIERS }); }
  }

  // settings: linen types (with replacement cost) and housekeepers
  if (parts[0] === "config") {
    if (method === "GET") return json({ ...(await cfgFor(user)), ...bInfo, reasons: REASONS, shortReasons: SHORT_REASONS, today: today(), user, demo: loadUsers(env).demo, mustSetPin: await needsPin(user) });
    if (user.role !== "manager") return err("Only a manager can change the linen settings", 403);
    const ids = new Set();
    const types = (body.types || []).map((t) => ({
      id: clean(t.id, 20).toLowerCase().replace(/[^a-z0-9]/g, "") || "t" + newId().slice(-5),
      name: clean(t.name, 40), cost: Math.max(0, Math.round(+t.cost * 100) / 100 || 0),
    })).filter((t) => t.name && !ids.has(t.id) && ids.add(t.id));
    if (!types.length) return err("Keep at least one linen type");
    const was = Object.fromEntries(cfg.housekeepers.map((h) => [h.id, h]));
    const hk = (body.housekeepers || []).map((h) => {
      const prev = was[h.id] || {};
      return {
        id: clean(h.id, 20) || "h" + newId().slice(-6), name: clean(h.name, 40),
        building: blist.some((b) => b.name === h.building) ? h.building : "", active: h.active !== false,
        ...(prev.addedBy ? { addedBy: prev.addedBy, addedAt: prev.addedAt } : {}),
        ...(prev.pin ? { pin: prev.pin } : {}),
      };
    }).filter((h) => h.name);
    const st = body.slipTimes || {};
    const slipTimes = { checkoutBy: isHM(st.checkoutBy) ? st.checkoutBy : cfg.slipTimes.checkoutBy, stayFrom: isHM(st.stayFrom) ? st.stayFrom : cfg.slipTimes.stayFrom,
      turndownBy: isHM(st.turndownBy) ? st.turndownBy : cfg.slipTimes.turndownBy };
    await linen.setJSON("config", { types, housekeepers: hk, slipTimes });
    return json({ ...(await cfgFor(user, { types, housekeepers: hk, slipTimes })), ...bInfo, reasons: REASONS, shortReasons: SHORT_REASONS, today: today(), user, demo: loadUsers(env).demo, mustSetPin: false });
  }

  // add a new housekeeper at the last moment (laundry staff or managers), straight from "Issue linen"
  if (parts[0] === "housekeepers" && method === "POST") {
    const name = clean(body.name, 40);
    if (name.length < 2) return err("Type the housekeeper's name");
    const building = BUILDINGS.includes(body.building) ? body.building : "";
    const same = cfg.housekeepers.find((h) => h.name.toLowerCase() === name.toLowerCase());
    if (same && same.active) return err(`${same.name} is already on the list — choose her from the list`);
    let h;
    if (same) { same.active = true; if (building) same.building = building; h = same; }
    else {
      h = { id: "h" + newId().slice(-6), name, building, active: true, addedBy: user.name, addedAt: Date.now() };
      cfg.housekeepers.push(h);
    }
    await linen.setJSON("config", { types: cfg.types, housekeepers: cfg.housekeepers, slipTimes: cfg.slipTimes });
    return json({ housekeeper: h, housekeepers: cfg.housekeepers });
  }

  // fresh start: clear every sheet not yet approved, up to a date, so "linen still out" and the losses start again from zero.
  // Nothing is deleted — each sheet is marked approved + cleared, and pending missing items are closed, all logged.
  if (parts[0] === "freshstart") {
    if (user.role !== "manager") return err("Only a manager can do this", 403);
    const upTo = isDate(body.upTo || url.searchParams.get("upTo")) ? (body.upTo || url.searchParams.get("upTo")) : null;
    if (!upTo || upTo > today()) return err("Choose a date up to today");
    const b = "s" + upTo.replace(/-/g, "") + "~";
    const keys = (await linen.listKeys()).filter((k) => /^s\d{8}/.test(k) && k <= b);
    const open = (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter((x) => x && !x.approved);
    const out = {}, hks = new Set();
    for (const sh of open) {
      hks.add(sh.hkName);
      const t = totals(sh);
      for (const [k, v] of Object.entries(t.unexplained)) if (v > 0) out[k] = (out[k] || 0) + v;
    }
    if (method === "GET") return json({ upTo, sheets: open.length, housekeepers: hks.size, out, last: (await linen.getJSON("freshstart")) || null });
    if (method !== "POST") return err("Not found", 404);
    if (body.confirm !== "CLEAR") return err("Type CLEAR to confirm");
    const now = Date.now(), note = clean(body.note, 200) || "Fresh start — cleared";
    for (const sh of open) {
      sh.approved = { by: user.name, at: now, note };
      sh.cleared = { by: user.name, at: now, upTo };
      for (const m of sh.missing || []) if (m.status === "pending") m.status = "cleared";
      sh.log.push({ at: now, by: user.name, text: `Cleared at fresh start (everything up to ${upTo}): ${note}` });
      await linen.setJSON(sh.id, sh);
    }
    const rec = { upTo, at: now, by: user.name, note, sheets: open.length, out };
    await linen.setJSON("freshstart", rec);
    return json({ ok: true, ...rec });
  }

  // one day's sheets, or a date range for reports
  if (parts[0] === "sheets" && method === "GET" && !parts[1]) {
    const from = url.searchParams.get("from") || url.searchParams.get("date") || today();
    const to = url.searchParams.get("to") || from;
    if (!isDate(from) || !isDate(to) || to < from) return err("Choose valid dates");
    if ((new Date(to) - new Date(from)) / 864e5 > 92) return err("Choose at most three months");
    return json({ sheets: await listRange(linen, from, to), today: today() });
  }

  // morning issue: start a housekeeper's sheet for the day
  if (parts[0] === "sheets" && method === "POST" && !parts[1]) {
    const date = isDate(body.date) ? body.date : today();
    const hk = cfg.housekeepers.find((h) => h.id === body.housekeeper && h.active);
    if (!hk) return err("Choose the housekeeper");
    const building = BUILDINGS.includes(body.building) ? body.building : hk.building;
    if (!building) return err("Choose the building");
    const items = readItems(body.items, cfg.types, false);
    if (!Object.keys(items).length) return err("Enter how much linen is issued");
    const slip = { ...readSlip(body, cfg.types), ...slipKind(body, cfg.slipTimes) };
    if (user.role !== "manager" && !slip.slipKind) return err("Choose which slip it is: checkout or stay-over");
    const slipErr = slipCheck(user, slip);
    if (slipErr) return err(slipErr);
    const sameDay = await listRange(linen, date, date);
    if (sameDay.some((s) => s.housekeeper === hk.id && s.building === building))
      return err(`${hk.name} already has a sheet for ${building} today — use "Add more linen" on it`);
    const n = sameDay.filter((s) => s.building === building).length + 1;
    const now = Date.now();
    const sheet = {
      id: "s" + date.replace(/-/g, "") + newId(), date, building, housekeeper: hk.id, hkName: hk.name,
      apartments: Math.max(0, Math.min(200, Math.round(+body.apartments || 0))),
      ref: `${code(building)}-${String(n).padStart(3, "0")}`, createdAt: now, createdBy: user.name,
      issues: [{ at: now, by: user.name, items, ...slip, note: clean(body.note, 200) }], returns: [], missing: [], approved: null,
      log: [{ at: now, by: user.name, text: "Linen issued" + (slip.slipKind ? ` — ${slip.slipKind === "checkout" ? "checkout" : "stay-over"} slip at ${slip.slipAt}${slip.late ? " (LATE)" : ""}` : "") + (slip.noSlip ? " — no slip" : slip.slipPhoto ? " (slip photo taken)" : "") + (body.note ? ": " + clean(body.note, 200) : "") }],
    };
    await linen.setJSON(sheet.id, sheet);
    await ensureBasket(linen, hk, date, user.name).catch(() => {}); // her basket for the day goes out with her first linen
    return json({ sheet });
  }

  // changes to a sheet
  if (parts[0] === "sheets" && parts[1] && parts[2] && method === "POST") {
    const sheet = await linen.getJSON(parts[1]);
    if (!sheet) return err("Sheet not found", 404);
    const now = Date.now();
    const log = (text) => sheet.log.push({ at: now, by: user.name, text });
    const locked = sheet.approved && user.role !== "manager";
    if (locked) return err("This sheet is already approved — ask a manager to correct it");
    const note = clean(body.note, 200);

    switch (parts[2]) {
      case "issue": {
        const items = readItems(body.items, cfg.types, false);
        if (!Object.keys(items).length) return err("Enter how much extra linen is issued");
        const dupI = dupCheck(sheet, "issues", body, (e) => same(e.items, items));
        if (dupI) return dupI;
        const rq = body.requestId ? (sheet.requests || []).find((r) => r.id === body.requestId && r.kind !== "return") : null;
        if (body.requestId && (!rq || rq.handledAt)) return err("That slip has already been handed over");
        const slip = rq ? { requested: rq.items, slipKind: rq.kind, slipAt: rq.atHM, requestId: rq.id, online: true, ...(rq.late ? { late: true } : {}), ...(rq.early ? { early: true } : {}) }
          : { ...readSlip(body, cfg.types), ...slipKind(body, cfg.slipTimes) };
        if (user.role !== "manager" && !slip.slipKind) return err("Choose which slip it is: checkout or stay-over");
        if (rq) rq.handledAt = now;
        sheet.issues.push({ at: now, by: user.name, items, ...slip, note, ...stamp(body) });
        log("Linen issued" + (slip.slipKind ? ` — ${slip.slipKind === "checkout" ? "checkout" : "stay-over"} slip at ${slip.slipAt}${slip.late ? " (LATE)" : ""}${slip.early ? " (before " + cfg.slipTimes.stayFrom + ")" : ""}` : "") + (note ? ": " + note : ""));
        break;
      }
      case "return": {
        const dirty = readItems(body.dirty, cfg.types, false), cl = readItems(body.clean, cfg.types, false);
        if (!Object.keys(dirty).length && !Object.keys(cl).length) return err("Enter the linen counted back");
        const dupR = body.correction ? null : dupCheck(sheet, "returns", body, (e) => !e.correction && same(e.dirty, dirty) && same(e.clean, cl));
        if (dupR) return dupR;
        const rq = body.requestId ? (sheet.requests || []).find((r) => r.id === body.requestId && r.kind === "return") : null;
        if (body.requestId && (!rq || rq.handledAt)) return err("That return slip has already been counted");
        const slip = rq ? { slipBack: rq.items, requestId: rq.id, online: true } : readSlip(body, cfg.types, "slipBack");
        const slipErr = body.correction || rq ? null : slipCheck(user, slip, "slipBack");
        if (slipErr) return err(slipErr);
        // checkout or turndown return, and when it came in (the phone slip's time, or the time the receiver enters)
        let rk;
        if (rq) rk = returnKind(body.returnKind || rq.returnKind, rq.atHM, cfg.slipTimes);
        else {
          if (user.role !== "manager" && body.returnKind !== "checkout" && body.returnKind !== "stay") return err("Choose which return it is: checkout or turndown");
          const nowT = nowHM();
          let hm = isHM(body.receivedHM) ? body.receivedHM : nowT;
          if (sheet.date === today() && hm > nowT) return err("The time received cannot be later than now");
          if (sheet.date > today()) hm = nowT;
          rk = returnKind(body.returnKind, hm, cfg.slipTimes);
        }
        // what is still out after this return: checkout linen against the checkout slips; turndown against everything,
        // less linen reported missing. If anything is still out, the receiver must give a reason.
        const shortNow = stillOut(sheet, rk.returnKind, dirty, cl);
        let why = {};
        if (Object.keys(shortNow).length && !body.correction) {
          if (!SHORT_REASONS.includes(body.shortReason)) return err("Less came back than went out (" + Object.entries(shortNow).map(([k, v]) => `${v} ${(cfg.types.find((t) => t.id === k) || { name: k }).name.toLowerCase()}`).join(", ") + ") — choose a reason");
          if (body.shortReason === "Other" && !clean(body.shortNote, 200)) return err("Write a note for the reason");
          why = { short: shortNow, shortReason: body.shortReason, shortNote: clean(body.shortNote, 200) };
        }
        if (rq) rq.handledAt = now;
        // bags that were marked "back — not counted yet" are counted now
        for (const r of sheet.received || []) if (!r.countedAt && !body.correction) { r.countedAt = now; r.countedBy = user.name; }
        sheet.returns.push({ at: now, by: user.name, dirty, clean: cl, ...slip, ...rk, ...why, note, ...stamp(body) });
        if (why.shortReason) log(`Still out after this return: ${Object.entries(shortNow).map(([k, v]) => v + " " + k).join(", ")} — ${why.shortReason}${why.shortNote ? ": " + why.shortNote : ""}`);
        log(`${rk.returnKind === "checkout" ? "Checkout" : "Turndown"} linen returned at ${rk.receivedHM}${rk.lateBack ? " (LATE)" : ""} and counted` + (slip.noSlip ? " — no slip" : slip.slipPhoto ? " (slip photo taken)" : "") + (note ? ": " + note : ""));
        break;
      }
      // linen handed in but not counted yet (several housekeepers at once): note the time and who brought it,
      // so the late check uses the time it arrived and the receiver can count it later
      case "received": {
        if (sheet.date > today()) return err("This sheet is for a later day");
        const nowT = nowHM();
        const hm = isHM(body.receivedHM) ? body.receivedHM : nowT;
        if (sheet.date === today() && hm > nowT) return err("The time received cannot be later than now");
        const from = body.from === "driver" ? "driver" : "housekeeper";
        const bags = Math.max(0, Math.min(30, Math.round(+body.bags || 0)));
        const kind = body.returnKind === "checkout" || body.returnKind === "stay" ? body.returnKind : (hm <= cfg.slipTimes.checkoutBy ? "checkout" : "stay");
        sheet.received = sheet.received || [];
        sheet.received.push({ id: newId(), at: now, by: user.name, receivedHM: hm, from, driver: from === "driver" ? clean(body.driver, 40) : "", bags, returnKind: kind, note });
        log(`Linen handed in at ${hm} by ${from === "driver" ? "the driver" + (body.driver ? " (" + clean(body.driver, 40) + ")" : "") : "the housekeeper"}${bags ? ` — ${bags} bag${bags === 1 ? "" : "s"}` : ""} — not counted yet` + (note ? ": " + note : ""));
        break;
      }
      case "missing": {
        const t = cfg.types.find((x) => x.id === body.type);
        const qty = Math.round(+body.qty);
        if (!t) return err("Choose the linen type");
        if (!(qty >= 1 && qty <= 50)) return err("Quantity must be 1 to 50");
        if (!REASONS.includes(body.reason)) return err("Choose a reason");
        const room = clean(body.room, 20);
        if (!room) return err("Enter the apartment number");
        sheet.missing.push({ id: newId(), room, type: t.id, qty, reason: body.reason, note, at: now, by: user.name, status: "pending" });
        log(`Reported ${qty} × ${t.name} ${body.reason.toLowerCase()} in ${room}`);
        break;
      }
      case "check": {
        if (user.role !== "manager") return err("Only a manager can verify shortages", 403);
        const m = sheet.missing.find((x) => x.id === body.missingId);
        if (!m) return err("Not found", 404);
        m.status = body.ok ? "accepted" : "rejected";
        m.checkedBy = user.name; m.checkedAt = now;
        log(`${m.status === "accepted" ? "Accepted" : "Rejected"} shortage in ${m.room}`);
        break;
      }
      case "correct": {
        if (user.role !== "manager") return err("Only a manager can correct a sheet", 403);
        if (!note) return err("Say why the correction is needed");
        const kind = body.kind === "return" ? "return" : "issue";
        if (kind === "issue") {
          const items = readItems(body.items, cfg.types, true);
          if (!Object.keys(items).length) return err("Enter the correction");
          sheet.issues.push({ at: now, by: user.name, items, note, correction: true });
        } else {
          const dirty = readItems(body.dirty, cfg.types, true), cl = readItems(body.clean, cfg.types, true);
          if (!Object.keys(dirty).length && !Object.keys(cl).length) return err("Enter the correction");
          sheet.returns.push({ at: now, by: user.name, dirty, clean: cl, note, correction: true });
        }
        sheet.approved = null;
        log(`Correction to ${kind === "issue" ? "issued" : "returned"} linen: ${note}`);
        break;
      }
      case "approve": {
        if (user.role !== "manager") return err("Only a manager can approve", 403);
        if (!sheet.returns.length) return err("Record the returned linen first");
        sheet.approved = { by: user.name, at: now, note };
        log("Approved" + (note ? ": " + note : ""));
        break;
      }
      default:
        return err("Unknown action");
    }
    await linen.setJSON(sheet.id, sheet);
    return json({ sheet });
  }
  return err("Not found", 404);
}

export async function handle(req, { settings, linen, photos, env }) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;
  const extraUsers = async () => {
    const c = (await linen.getJSON("config")) || {};
    const hks = (c.housekeepers || []).filter((h) => h.active !== false && h.pin).map((h) => ({ name: h.name, role: "housekeeper", pin: h.pin, hkId: h.id }));
    const us = loadUsers(env);
    if (us.demo) return hks;
    const listed = new Set(us.list.map((u) => personKey(u.name)));
    const staff = (await loadAddedStaff(settings)).filter((x) => !listed.has(personKey(x.name)));
    return [...staff.map((x) => ({ name: x.name, role: x.role, pin: x.pin, staffId: x.id })), ...hks];
  };
  const ctx = { settings, env, json, err, extraUsers };
  try {
    if (parts[0] === "login" && method === "POST") return await login(req, ctx);
    // from the sign-in app's page (another web address): her plan after she signs in there
    if (parts[0] === "signin-expected") {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-headers": "content-type, authorization" };
      if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (method !== "GET") return err("Not found", 404);
      const res = await signinExpected(req, { json, err, env, linen });
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }
    if (parts[0] === "signin-plan") {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
      if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (method !== "POST") return err("Not found", 404);
      const res = await signinPlan(req, { json, err, env, linen });
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }
    // photos are shown with <img>, so the login token comes in the address
    if (parts[0] === "photos" && method === "GET" && parts[1]) {
      if (!(await currentUser(url.searchParams.get("t"), ctx))) return err("Not logged in", 401);
      const item = await photos.getBinary(parts[1]);
      if (!item) return err("Not found", 404);
      return new Response(item.data, { headers: { "content-type": item.contentType || "image/jpeg", "cache-control": "private, max-age=86400" } });
    }
    const user = await currentUser((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""), ctx);
    if (!user) return err("Not logged in", 401);
    if (parts[0] === "mypin" && method === "POST") return await myPin(req, user, ctx);
    if (parts[0] === "pins") return await pins(req, method, parts, user, ctx);
    if (parts[0] === "photos" && method === "POST") {
      const { dataUrl } = await req.json().catch(() => ({}));
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl || "");
      if (!m) return err("Photo not readable");
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 2.5 * 1024 * 1024) return err("Photo too large");
      const key = "p" + newId();
      await photos.setBinary(key, buf, m[1]);
      return json({ key });
    }
    const needsPin = async (u) => (!loadUsers(env).demo || u.hkId) && !(await loadOwnPins(settings))[userKey(u)];
    if (parts[0] === "absence" && (user.role !== "housekeeper" || !(await needsPin(user)))) return await handleAbsence(req, url, method, user, { linen, json, err });
    if (parts[0] === "rooms" && (user.role !== "housekeeper" || !(await needsPin(user)))) return await handleRooms(req, url, parts, method, user, { json, err, env, linen });
    if (parts[0] === "baskets" && (user.role !== "housekeeper" || !(await needsPin(user))))
      return await handleBaskets(req, url, parts, method, user, { linen, json, err, housekeepers: (await loadConfig(linen)).housekeepers });
    if (parts[0] === "stock") return await handleStock(req, url, parts, method, user, { linen, json, err });
    if (parts[0] === "prod" && user.role === "housekeeper") return err("Not allowed", 403);
    if (parts[0] === "prod") return await handleProduction(req, parts, method, user, { linen, json, err });
    return await handleLinen(req, parts, method, user, { linen, settings, env, needsPin });
  } catch (e) {
    console.error(e);
    return err("Something went wrong on the server", 500);
  }
}
