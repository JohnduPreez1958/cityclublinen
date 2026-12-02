// City Club Linen — daily linen issue and return per housekeeper, shortages, and reports.
// Every housekeeper gets a daily sheet: linen issued (morning + extra), linen returned
// (dirty + unused clean), and linen reported missing by apartment. The app works out
// what is unexplained. Nothing is deleted; managers fix mistakes with corrections.
import crypto from "node:crypto";
import { BUILDINGS, CODES, TIME_ZONE, DEFAULT_TYPES, REASONS, NOT_A_LOSS } from "./config.mjs";
import { login, myPin, pins, verify, loadUsers, loadOwnPins, personKey } from "./auth.mjs";
import { handleProduction } from "./production.mjs";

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
  return { types: c.types && c.types.length ? c.types : DEFAULT_TYPES, housekeepers: c.housekeepers || [], slipTimes: { checkoutBy: "11:30", stayFrom: "15:30", ...(c.slipTimes || {}) } };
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

async function handleLinen(req, parts, method, user, { linen, env, needsPin }) {
  const url = new URL(req.url);
  const cfg = await loadConfig(linen);
  const body = method === "POST" ? await req.json().catch(() => ({})) : {};

  // settings: linen types (with replacement cost) and housekeepers
  if (parts[0] === "config") {
    if (method === "GET") return json({ ...cfg, buildings: BUILDINGS, reasons: REASONS, today: today(), user, demo: loadUsers(env).demo, mustSetPin: await needsPin(user) });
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
        building: BUILDINGS.includes(h.building) ? h.building : "", active: h.active !== false,
        ...(prev.addedBy ? { addedBy: prev.addedBy, addedAt: prev.addedAt } : {}),
      };
    }).filter((h) => h.name);
    const st = body.slipTimes || {};
    const slipTimes = { checkoutBy: isHM(st.checkoutBy) ? st.checkoutBy : cfg.slipTimes.checkoutBy, stayFrom: isHM(st.stayFrom) ? st.stayFrom : cfg.slipTimes.stayFrom };
    await linen.setJSON("config", { types, housekeepers: hk, slipTimes });
    return json({ types, housekeepers: hk, slipTimes, buildings: BUILDINGS, reasons: REASONS, today: today(), user, demo: loadUsers(env).demo, mustSetPin: false });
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
        const slip = { ...readSlip(body, cfg.types), ...slipKind(body, cfg.slipTimes) };
        if (user.role !== "manager" && !slip.slipKind) return err("Choose which slip it is: checkout or stay-over");
        sheet.issues.push({ at: now, by: user.name, items, ...slip, note });
        log("Linen issued" + (slip.slipKind ? ` — ${slip.slipKind === "checkout" ? "checkout" : "stay-over"} slip at ${slip.slipAt}${slip.late ? " (LATE)" : ""}${slip.early ? " (before " + cfg.slipTimes.stayFrom + ")" : ""}` : "") + (note ? ": " + note : ""));
        break;
      }
      case "return": {
        const dirty = readItems(body.dirty, cfg.types, false), cl = readItems(body.clean, cfg.types, false);
        if (!Object.keys(dirty).length && !Object.keys(cl).length) return err("Enter the linen counted back");
        const slip = readSlip(body, cfg.types, "slipBack");
        const slipErr = body.correction ? null : slipCheck(user, slip, "slipBack");
        if (slipErr) return err(slipErr);
        sheet.returns.push({ at: now, by: user.name, dirty, clean: cl, ...slip, note });
        log("Linen returned and counted" + (slip.noSlip ? " — no slip" : slip.slipPhoto ? " (slip photo taken)" : "") + (note ? ": " + note : ""));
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
  const ctx = { settings, env, json, err };
  try {
    if (parts[0] === "login" && method === "POST") return await login(req, ctx);
    // photos are shown with <img>, so the login token comes in the address
    if (parts[0] === "photos" && method === "GET" && parts[1]) {
      if (!verify(url.searchParams.get("t"), env)) return err("Not logged in", 401);
      const item = await photos.getBinary(parts[1]);
      if (!item) return err("Not found", 404);
      return new Response(item.data, { headers: { "content-type": item.contentType || "image/jpeg", "cache-control": "private, max-age=86400" } });
    }
    const user = verify((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""), env);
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
    const needsPin = async (u) => !loadUsers(env).demo && !(await loadOwnPins(settings))[personKey(u.name)];
    if (parts[0] === "prod") return await handleProduction(req, parts, method, user, { linen, json, err });
    return await handleLinen(req, parts, method, user, { linen, env, needsPin });
  } catch (e) {
    console.error(e);
    return err("Something went wrong on the server", 500);
  }
}
