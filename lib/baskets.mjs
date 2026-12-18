// City Club Linen — the housekeeper's basket: drying-up cloths, bottles of dishwashing liquid and other products.
//
// Every housekeeper gets one basket a day, filled with the standard list (set in Settings). It is started by itself
// when her first linen of the day is issued (or when she opens her phone). Before she leaves she checks it and says
// what is short. When she brings it back the laundry counts it, and anything not back must be explained.
//
// One record per housekeeper per day, key "b" + YYYYMMDD + housekeeper id. Nothing is deleted; everything is logged.
import crypto from "node:crypto";
import { TIME_ZONE } from "./config.mjs";

export const DEFAULT_BASKET = [
  { id: "cloth", name: "Drying-up cloths", qty: 4 },
  { id: "dish", name: "Dishwashing liquid (bottle)", qty: 1 },
  { id: "allpurpose", name: "All-purpose cleaner (bottle)", qty: 1 },
  { id: "glass", name: "Glass cleaner (bottle)", qty: 1 },
  { id: "toilet", name: "Toilet cleaner (bottle)", qty: 1 },
  { id: "sponge", name: "Sponges / scourers", qty: 2 },
];
export const BASKET_REASONS = ["Left in an apartment", "Bottle empty — thrown away", "Taken home — will bring back", "Lost", "Damaged", "Other"];

const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
const clean = (s, max) => String(s ?? "").trim().slice(0, max);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const keyOf = (date, hkId) => "b" + date.replace(/-/g, "") + hkId; // housekeeper ids start with a letter

export async function basketList(linen) {
  const l = await linen.getJSON("basketcfg");
  return Array.isArray(l) && l.length ? l : DEFAULT_BASKET;
}
// whole numbers 0..99 for known items only
function readCounts(obj, list) {
  const out = {};
  for (const it of list) {
    const v = Math.round(+((obj || {})[it.id] ?? NaN));
    if (Number.isFinite(v) && v >= 0 && v <= 99) out[it.id] = v;
  }
  return out;
}
// what should come back: what was put in, less what she said was short before leaving
export function expected(b) {
  const out = {};
  for (const [k, v] of Object.entries(b.items)) out[k] = Math.max(0, v - ((b.out && b.out.short && b.out.short[k]) || 0));
  return out;
}

// start a housekeeper's basket for the day with the standard list (does nothing if she already has one)
export async function ensureBasket(linen, hk, date, by) {
  const key = keyOf(date, hk.id);
  const had = await linen.getJSON(key);
  if (had) return had;
  const list = await basketList(linen);
  const now = Date.now();
  const b = {
    id: key, date, housekeeper: hk.id, hkName: hk.name, createdAt: now, createdBy: by,
    list: list.map(({ id, name }) => ({ id, name })), items: Object.fromEntries(list.filter((i) => i.qty > 0).map((i) => [i.id, i.qty])),
    out: null, back: null, log: [{ at: now, by, text: "Basket filled: " + list.filter((i) => i.qty > 0).map((i) => `${i.qty} ${i.name}`).join(", ") }],
  };
  await linen.setJSON(key, b);
  return b;
}

async function listDay(linen, date) {
  const p = "b" + date.replace(/-/g, "");
  const keys = (await linen.listKeys()).filter((k) => k.startsWith(p) && /^b\d{8}[a-z]/i.test(k));
  return (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter(Boolean).sort((a, b) => a.hkName.localeCompare(b.hkName));
}
async function listRange(linen, from, to) {
  const a = "b" + from.replace(/-/g, ""), z = "b" + to.replace(/-/g, "") + "~";
  const keys = (await linen.listKeys()).filter((k) => /^b\d{8}[a-z]/i.test(k) && k >= a && k <= z);
  return (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter(Boolean);
}

export async function handleBaskets(req, url, parts, method, user, { linen, json, err, housekeepers }) {
  const body = method === "POST" ? await req.json().catch(() => ({})) : {};
  const staff = user.role !== "housekeeper", mgr = user.role === "manager";
  const now = Date.now();

  // the standard list (what goes into every basket)
  if (parts[1] === "config") {
    if (method === "GET") return json({ items: await basketList(linen), reasons: BASKET_REASONS });
    if (!mgr) return err("Only a manager can change the basket list", 403);
    const seen = new Set();
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 30).map((i) => {
      const name = clean(i.name, 50);
      let id = clean(i.id, 30).replace(/[^a-z0-9]/gi, "").toLowerCase() || name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || newId();
      while (seen.has(id)) id += "x";
      seen.add(id);
      return { id, name, qty: Math.max(0, Math.min(99, Math.round(+i.qty || 0))) };
    }).filter((i) => i.name);
    if (!items.length) return err("Add at least one item");
    await linen.setJSON("basketcfg", items);
    return json({ items, reasons: BASKET_REASONS });
  }

  // her own basket today (started now if there is none yet)
  if (parts[1] === "mine" && method === "GET") {
    const hk = housekeepers.find((h) => h.id === user.hkId && h.active);
    if (!hk) return err("Your login is switched off — ask a manager");
    // her basket is started with her first linen of the day (morning slip or issue)
    return json({ basket: (await linen.getJSON(keyOf(today(), hk.id))) || null, reasons: BASKET_REASONS });
  }
  if (!staff && !(parts[1] && parts[2] === "check" && method === "POST")) return err("Not allowed", 403);

  // the day's baskets, or a date range for the month report
  if (method === "GET" && !parts[1]) {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    if (from && to) {
      if (!isDate(from) || !isDate(to) || to < from) return err("Choose valid dates");
      return json({ baskets: await listRange(linen, from, to), reasons: BASKET_REASONS });
    }
    const date = isDate(url.searchParams.get("date")) ? url.searchParams.get("date") : today();
    return json({ baskets: await listDay(linen, date), reasons: BASKET_REASONS, items: await basketList(linen) });
  }
  // start a basket by hand (a housekeeper who got no linen, or added on the day)
  if (method === "POST" && !parts[1]) {
    const hk = housekeepers.find((h) => h.id === body.housekeeper && h.active);
    if (!hk) return err("Choose the housekeeper");
    const date = isDate(body.date) ? body.date : today();
    return json({ basket: await ensureBasket(linen, hk, date, user.name) });
  }

  if (method !== "POST" || !parts[1] || !parts[2]) return err("Not found", 404);
  const b = await linen.getJSON(parts[1]);
  if (!b || !/^b\d{8}[a-z]/i.test(parts[1])) return err("Basket not found", 404);
  const log = (text) => b.log.push({ at: now, by: user.name, text });
  const name = (id) => (b.list.find((i) => i.id === id) || { name: id }).name;
  const list = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${v} ${name(k)}`).join(", ");

  // before she leaves: she (or the issue lady) checks the basket and says what is short
  if (parts[2] === "check") {
    if (!staff && (b.housekeeper !== user.hkId || b.date !== today())) return err("Not allowed", 403);
    if (b.back) return err("This basket has already been checked back");
    if (b.out && !staff) return err("You already checked your basket — tell the laundry if something changed");
    const short = {};
    for (const [k, v] of Object.entries(readCounts(body.short, b.list))) if (v > 0) short[k] = Math.min(v, b.items[k] || 0);
    for (const k of Object.keys(short)) if (!short[k]) delete short[k];
    b.out = { at: now, by: user.name, short, note: clean(body.note, 200) };
    log(Object.keys(short).length ? `Checked before leaving — short: ${list(short)}${b.out.note ? " (" + b.out.note + ")" : ""}` : "Checked before leaving — everything there");
    await linen.setJSON(b.id, b);
    return json({ basket: b });
  }

  // extra or other products given on the day (e.g. a second bottle, or a product not in the standard basket)
  if (parts[2] === "add") {
    if (!staff) return err("Not allowed", 403);
    if (b.back) return err("This basket has already been checked back");
    const all = await basketList(linen);
    const add = {};
    for (const it of all) {
      const v = Math.round(+((body.items || {})[it.id] ?? 0));
      if (Number.isFinite(v) && v > 0 && v <= 99) add[it.id] = v;
    }
    if (!Object.keys(add).length) return err("Enter how many of something to add");
    for (const [k, v] of Object.entries(add)) {
      if (!b.list.find((i) => i.id === k)) b.list.push({ id: k, name: all.find((i) => i.id === k).name });
      b.items[k] = (b.items[k] || 0) + v;
    }
    b.extra = b.extra || [];
    b.extra.push({ at: now, by: user.name, items: add, note: clean(body.note, 200) });
    log(`Extra given: ${list(add)}${body.note ? " (" + clean(body.note, 200) + ")" : ""}`);
    await linen.setJSON(b.id, b);
    return json({ basket: b });
  }

  // back at the laundry: count what came back; anything missing needs a reason
  if (parts[2] === "return") {
    if (b.back && !mgr) return err("Already checked back — ask a manager to correct it");
    const counts = readCounts(body.counts, b.list);
    const exp = expected(b);
    for (const k of Object.keys(b.items)) if (counts[k] === undefined) return err(`Enter how many ${name(k).toLowerCase()} came back`);
    const short = {}, reasons = {};
    for (const [k, v] of Object.entries(exp)) if (v - (counts[k] || 0) > 0) short[k] = v - (counts[k] || 0);
    for (const k of Object.keys(short)) {
      const r = (body.reasons || {})[k] || {};
      if (!BASKET_REASONS.includes(r.reason)) return err(`${short[k]} ${name(k).toLowerCase()} not back — choose a reason`);
      if ((r.reason === "Other" || r.reason === "Left in an apartment") && !clean(r.note, 200)) return err(`Write ${r.reason === "Other" ? "a note" : "the apartment number"} for the ${name(k).toLowerCase()}`);
      reasons[k] = { reason: r.reason, note: clean(r.note, 200) };
    }
    if (b.back) log(`Correction — earlier count: ${list(b.back.counts) || "nothing"}`);
    b.back = { at: now, by: user.name, counts, short, reasons };
    log(Object.keys(short).length ? `Checked back — short: ${Object.entries(short).map(([k, v]) => `${v} ${name(k)} (${reasons[k].reason}${reasons[k].note ? ": " + reasons[k].note : ""})`).join(", ")}` : "Checked back — everything there");
    await linen.setJSON(b.id, b);
    return json({ basket: b });
  }
  return err("Not found", 404);
}
