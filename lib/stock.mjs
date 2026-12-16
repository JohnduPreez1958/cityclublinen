// City Club Linen — daily stock take of the linen in the laundry, and the reconciliation against the day before.
//
// Expected today = last count
//                + new stock brought into the laundry
//                − stock written off (stolen, rejected, worn out …)
//                − linen issued to housekeepers since the last count
//                + linen returned by housekeepers (dirty + clean) since the last count
// Difference = counted today − expected.
//
// One record per day, key "k" + YYYYMMDD: the counts per area and place, who counted, when it was finished,
// and the stock movements (new stock in, write-offs) recorded that day. Nothing is deleted; a manager can
// cancel a wrong movement with a reason, and reopen a finished count to fix it (both are logged).
import crypto from "node:crypto";
import { TIME_ZONE } from "./config.mjs";

// the four places linen is counted, and the headings in each
export const STOCK_AREAS = [
  { id: "laundry", name: "Laundry", places: [["dirty", "Dirty"], ["clean", "Clean"], ["washing", "Washing"], ["drying", "Drying"]] },
  { id: "ironing", name: "Ironing", places: [["waiting", "Waiting to iron"], ["ironing", "Being ironed"], ["ironed", "Ironed, not yet sent to store room"]] },
  { id: "store", name: "Store room / issue room", places: [["shelves", "On the shelves"]] },
  { id: "dirtyret", name: "Dirty return area", places: [["dirty", "Dirty"], ["rejected", "Rejected"], ["soaking", "Soaking"], ["stain", "Stain removal"]] },
].map((a) => ({ ...a, places: a.places.map(([id, name]) => ({ id, name })) }));

export const IN_REASONS = ["New stock", "Back from repair", "From another store", "Other"];
export const OUT_REASONS = ["Stolen", "Rejected / damaged beyond use", "Worn out", "Sent for rags", "Other"];

const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
const clean = (s, max) => String(s ?? "").trim().slice(0, max);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const key = (date) => "k" + date.replace(/-/g, "");
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

function readItems(obj, types) {
  const out = {};
  for (const t of types) {
    const v = Math.round(+((obj || {})[t.id] || 0));
    if (Number.isFinite(v) && v > 0 && v <= 99999) out[t.id] = v;
  }
  return out;
}
const add = (o, items, f = 1) => { for (const [k, v] of Object.entries(items || {})) o[k] = (o[k] || 0) + v * f; };
const blankDay = (date) => ({ date, areas: {}, finished: null, moves: [], log: [] });

// total counted in a day's record, per linen type (and per area)
export function counted(day) {
  const total = {}, byArea = {};
  for (const a of STOCK_AREAS) {
    byArea[a.id] = {};
    for (const p of a.places) { add(total, day.areas?.[a.id]?.counts?.[p.id]); add(byArea[a.id], day.areas?.[a.id]?.counts?.[p.id]); }
  }
  return { total, byArea };
}

// the last finished count before this date (looks back up to 14 days)
async function lastCount(linen, date) {
  for (let i = 1; i <= 14; i++) {
    const d = addDays(date, -i), day = await linen.getJSON(key(d));
    if (day && day.finished) return day;
  }
  return null;
}

// linen issued to / returned by housekeepers, from the daily sheets. Each movement is timed against the area it
// touches, so linen issued while the count is going on is not counted twice:
//   issued linen leaves the store room          → between the two store room counts
//   dirty linen comes back to the dirty return area → between the two dirty return area counts
//   unused clean linen goes back to the store room  → between the two store room counts
async function flows(linen, fromDate, toDate, win) {
  const a = "s" + fromDate.replace(/-/g, ""), b = "s" + toDate.replace(/-/g, "") + "~";
  const keys = (await linen.listKeys()).filter((k) => k.startsWith("s") && k >= a && k <= b);
  const sheets = (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter(Boolean);
  const issued = {}, returned = {};
  const inside = (w, t) => t > w[0] && t <= w[1];
  for (const s of sheets) {
    for (const e of s.issues || []) if (inside(win.store, e.at)) add(issued, e.items);
    for (const e of s.returns || []) {
      if (inside(win.dirtyret, e.at)) add(returned, e.dirty);
      if (inside(win.store, e.at)) add(returned, e.clean);
    }
  }
  return { issued, returned };
}

// new stock and write-offs recorded between two moments
async function moves(linen, fromDate, toDate, fromAt, toAt) {
  const inn = {}, out = {}, list = [];
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    const day = await linen.getJSON(key(d));
    for (const m of day?.moves || []) {
      if (m.voided || !(m.at > fromAt && m.at <= toAt)) continue;
      add(m.kind === "in" ? inn : out, m.items);
      list.push({ ...m, date: d });
    }
  }
  return { inn, out, list };
}

// the reconciliation for one day's count
async function reconcile(linen, day) {
  const prev = await lastCount(linen, day.date);
  const now = day.finished ? day.finished.at : Date.now();
  const cur = counted(day).total;
  if (!prev) return { opening: true, counted: cur };
  const from = prev.finished.at;
  // each area's own count time (an area not counted yet: now)
  const at = (d, id, fallback) => d.areas?.[id]?.at || fallback;
  const win = { store: [at(prev, "store", from), at(day, "store", now)], dirtyret: [at(prev, "dirtyret", from), at(day, "dirtyret", now)] };
  const f = await flows(linen, prev.date, day.date, win);
  const m = await moves(linen, prev.date, day.date, from, now);
  const before = counted(prev).total;
  const expected = {}, diff = {};
  const ids = new Set([before, m.inn, m.out, f.issued, f.returned, cur].flatMap(Object.keys));
  for (const k of ids) {
    expected[k] = (before[k] || 0) + (m.inn[k] || 0) - (m.out[k] || 0) - (f.issued[k] || 0) + (f.returned[k] || 0);
    diff[k] = (cur[k] || 0) - expected[k];
  }
  return { opening: false, prevDate: prev.date, prevAt: from, before, newStock: m.inn, writtenOff: m.out, moves: m.list,
    issued: f.issued, returned: f.returned, expected, counted: cur, diff };
}

export async function handleStock(req, url, parts, method, user, { linen, json, err }) {
  if (user.role === "housekeeper") return err("Not allowed", 403);
  const mgr = user.role === "manager";
  const cfg = (await linen.getJSON("config")) || {};
  const types = cfg.types && cfg.types.length ? cfg.types : (await import("./config.mjs")).DEFAULT_TYPES;
  const body = method === "POST" ? await req.json().catch(() => ({})) : {};
  const date = isDate(parts[1]) ? parts[1] : today();
  const now = Date.now();

  // GET /stock/<date>: the day's count, movements and the reconciliation; plus the last 14 days' totals
  if (method === "GET" && parts[0] === "stock" && parts[1] !== "history") {
    const day = (await linen.getJSON(key(date))) || blankDay(date);
    // quick check used when issuing linen: has the store room been counted today?
    if (url.searchParams.get("check") === "store") return json({ storeCounted: !!day.areas.store, finished: !!day.finished });
    return json({ day, recon: await reconcile(linen, day), areas: STOCK_AREAS, inReasons: IN_REASONS, outReasons: OUT_REASONS, today: today() });
  }
  if (method === "GET" && parts[1] === "history") {
    const to = today(), out = [];
    for (let i = 0; i < 31; i++) {
      const d = addDays(to, -i), day = await linen.getJSON(key(d));
      if (!day || !day.finished) continue;
      const r = await reconcile(linen, day);
      out.push({ date: d, finished: day.finished, counted: r.counted, diff: r.diff || null, opening: r.opening });
    }
    return json({ history: out });
  }
  if (method !== "POST") return err("Not found", 404);
  if (date > today()) return err("You cannot count a day that has not come yet");
  const day = (await linen.getJSON(key(date))) || blankDay(date);
  const log = (text) => day.log.push({ at: now, by: user.name, text });

  switch (parts[2]) {
    // save the count of one area (each area can be counted by a different person)
    case "area": {
      if (day.finished) return err("This stock take is finished — a manager must reopen it to change a count");
      const area = STOCK_AREAS.find((a) => a.id === body.area);
      if (!area) return err("Choose the area");
      const counts = {};
      for (const p of area.places) counts[p.id] = readItems((body.counts || {})[p.id], types);
      day.areas[area.id] = { counts, by: user.name, at: now };
      log(`Counted ${area.name}`);
      break;
    }
    // finish the stock take: all four areas must be counted
    case "finish": {
      if (day.finished) return err("Already finished");
      const missing = STOCK_AREAS.filter((a) => !day.areas[a.id]).map((a) => a.name);
      if (missing.length) return err("Still to count: " + missing.join(", "));
      day.finished = { by: user.name, at: now };
      log("Stock take finished");
      break;
    }
    case "reopen": {
      if (!mgr) return err("Only a manager can reopen a stock take", 403);
      const why = clean(body.note, 200);
      if (!why) return err("Say why it is reopened");
      if (!day.finished) return err("It is not finished");
      day.finished = null;
      log("Reopened: " + why);
      break;
    }
    // new stock into the laundry, or stock written off (stolen, rejected …)
    case "move": {
      const kind = body.kind === "in" ? "in" : body.kind === "out" ? "out" : null;
      if (!kind) return err("Choose new stock or write-off");
      if (date !== today()) return err("Stock movements can only be recorded for today");
      const reasons = kind === "in" ? IN_REASONS : OUT_REASONS;
      if (!reasons.includes(body.reason)) return err("Choose the reason");
      const items = readItems(body.items, types);
      if (!Object.keys(items).length) return err("Enter how many of each");
      const note = clean(body.note, 200);
      if (body.reason === "Other" && !note) return err("Add a note to say what it is");
      day.moves.push({ id: newId(), kind, reason: body.reason, items, note, at: now, by: user.name });
      log(`${kind === "in" ? "New stock in" : "Written off"} (${body.reason})${note ? ": " + note : ""}`);
      break;
    }
    case "void": {
      if (!mgr) return err("Only a manager can cancel a stock movement", 403);
      const m = day.moves.find((x) => x.id === body.id);
      if (!m || m.voided) return err("Not found", 404);
      const why = clean(body.note, 200);
      if (!why) return err("Say why it is cancelled");
      m.voided = { by: user.name, at: now, note: why };
      log(`Cancelled ${m.kind === "in" ? "new stock" : "write-off"} (${m.reason}): ${why}`);
      break;
    }
    default:
      return err("Unknown action");
  }
  await linen.setJSON(key(date), day);
  return json({ day, recon: await reconcile(linen, day), areas: STOCK_AREAS, inReasons: IN_REASONS, outReasons: OUT_REASONS, today: today() });
}
