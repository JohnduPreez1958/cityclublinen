// City Club Linen — laundry production: every machine load (wash, dry) and every batch hung
// on the drying lines, with a photo, per 8-hour shift. Nothing is deleted; a manager can void
// a wrong load with a reason.
import crypto from "node:crypto";
import { TIME_ZONE } from "./config.mjs";

export const SHIFTS = [
  { id: "A", name: "Morning", from: 7, to: 15 },
  { id: "B", name: "Afternoon", from: 15, to: 23 },
  { id: "C", name: "Night", from: 23, to: 7 },
];

const DEFAULT_ITEMS = [
  ["covers", "Duvet covers"], ["sheets", "Sheets"], ["pillow", "Pillowcases"],
  ["towels", "Towels"], ["inners", "Duvet inners"], ["blankets", "Blankets"],
].map(([id, name]) => ({ id, name }));

// wash/dry: cap = a full load of only that item. iron: cap = pieces per hour.
// line: minutes = how long a batch hangs before it goes to the dryer to finish.
const small = { covers: 6, sheets: 10, pillow: 60, towels: 16 };
const dryer = { covers: 4, sheets: 6, towels: 10, pillow: 60 };
const dryerM = (n) => ({ id: "D0" + n, name: `Dryer ${n} (10.5 kg)`, kind: "dry", minutes: 60, finishMinutes: 20, cap: dryer });
const topM = (n) => ({ id: "W0" + (n + 1), name: `Top loader ${n} (16 kg)`, kind: "wash", minutes: 60, cap: small });
// 1 industrial washer (25 kg), 4 top loaders (16 kg), 6 dryers (10.5 kg)
const DEFAULT_MACHINES = [
  { id: "W01", name: "Industrial washer (25 kg)", kind: "wash", minutes: 90, cap: { covers: 18, sheets: 30, towels: 32, inners: 3, blankets: 8 } },
  topM(1), topM(2), topM(3), topM(4),
  dryerM(1), dryerM(2), dryerM(3), dryerM(4), dryerM(5), dryerM(6),
  { id: "LINES", name: "Drying lines", kind: "line", minutes: 180, cap: {}, multi: true },
  // bin = a full bin of one item, filled to the standard (John, Dec 2026): 10 sheets, 6 covers or 60 pillowcases
  { id: "I01", name: "Roller ironer", kind: "iron", minutes: 0, cap: { covers: 20, sheets: 25, pillow: 60 }, bin: { sheets: 10, covers: 6, pillow: 60 } },
  { id: "H01", name: "Hand irons (backup)", kind: "iron", minutes: 0, cap: {}, multi: true },
];
const KINDS = ["wash", "dry", "line", "iron"];

const newId = () => Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
const clean = (s, max) => String(s ?? "").trim().slice(0, max);
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isPhoto = (k) => typeof k === "string" && /^p[a-z0-9]{6,30}$/.test(k);

function localParts(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}
const dayBefore = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1)).toISOString().slice(0, 10);
// the night shift that starts at 23:00 belongs to the day it started
export function shiftOf(ts) {
  const { date, hour } = localParts(ts);
  if (hour < 7) return { date: dayBefore(date), shift: "C" };
  if (hour < 15) return { date, shift: "A" };
  if (hour < 23) return { date, shift: "B" };
  return { date, shift: "C" };
}

async function loadCfg(linen) {
  const c = (await linen.getJSON("prodconfig")) || {};
  const machines = c.machines && c.machines.length ? c.machines : DEFAULT_MACHINES;
  // settings saved before ironing existed: add the ironers, the 3 hours on the line and the 20-minute finish
  if (c.machines && !c.v2) {
    for (const m of machines) {
      if (m.kind === "line" && !m.minutes) { m.minutes = 180; m.multi = true; }
      if (m.kind === "dry" && !m.finishMinutes) m.finishMinutes = 20;
    }
    if (!machines.some((m) => m.kind === "iron")) machines.push(...DEFAULT_MACHINES.filter((m) => m.kind === "iron"));
  }
  // ironers saved before bins existed get the standard bin
  for (const m of machines) if (m.kind === "iron" && !m.bin) m.bin = { sheets: 10, covers: 6, pillow: 60 };
  // slack: minutes allowed to empty and reload a washer or dryer before it is shown as standing
  return { items: c.items && c.items.length ? c.items : DEFAULT_ITEMS, machines, slack: c.slack || 10 };
}
function readQty(obj, items) {
  const out = {};
  for (const it of items) {
    const v = Math.round(+((obj || {})[it.id] || 0));
    if (Number.isFinite(v) && v > 0 && v <= 999) out[it.id] = v;
  }
  return out;
}
const loadKey = (date, id) => "L" + date.replace(/-/g, "") + id;

async function listLoads(linen, from, to) {
  const a = "L" + from.replace(/-/g, ""), b = "L" + to.replace(/-/g, "") + "~";
  const keys = (await linen.listKeys()).filter((k) => k.startsWith("L") && k >= a && k <= b);
  return (await Promise.all(keys.map((k) => linen.getJSON(k)))).filter(Boolean).sort((x, y) => x.startedAt - y.startedAt);
}
// loads still running (looks back 3 days so nothing is lost over a weekend)
async function running(linen) {
  const today = shiftOf(Date.now()).date;
  let from = today;
  for (let i = 0; i < 3; i++) from = dayBefore(from);
  return (await listLoads(linen, from, today)).filter((l) => !l.endedAt && !l.void);
}

export async function handleProduction(req, parts, method, user, { linen, json, err }) {
  const cfg = await loadCfg(linen);
  const body = method === "POST" ? await req.json().catch(() => ({})) : {};
  const url = new URL(req.url);
  const now = Date.now();

  if (parts[1] === "config") {
    if (method === "GET") return json({ ...cfg, shifts: SHIFTS, now: shiftOf(now) });
    if (user.role !== "manager") return err("Only a manager can change the machines", 403);
    const ids = new Set();
    const items = (body.items || []).map((i) => ({ id: clean(i.id, 20).toLowerCase().replace(/[^a-z0-9]/g, "") || "i" + newId().slice(-5), name: clean(i.name, 40) }))
      .filter((i) => i.name && !ids.has(i.id) && ids.add(i.id));
    if (!items.length) return err("Keep at least one item");
    const mids = new Set();
    const machines = (body.machines || []).map((m) => ({
      id: clean(m.id, 10).toUpperCase().replace(/[^A-Z0-9]/g, ""), name: clean(m.name, 40),
      kind: KINDS.includes(m.kind) ? m.kind : "wash",
      minutes: m.kind === "iron" ? 0 : Math.max(10, Math.min(m.kind === "line" ? 1440 : 300, Math.round(+m.minutes) || 60)),
      ...(m.kind === "dry" ? { finishMinutes: Math.max(5, Math.min(120, Math.round(+m.finishMinutes) || 20)) } : {}),
      multi: m.kind === "line" || (m.kind === "iron" && !!m.multi),
      cap: m.kind === "line" ? {} : readQty(m.cap, items),
      ...(m.kind === "iron" ? { bin: readQty(m.bin, items) } : {}),
    })).filter((m) => m.id && m.name && !mids.has(m.id) && mids.add(m.id));
    if (!machines.length) return err("Keep at least one machine");
    const slack = Math.max(2, Math.min(60, Math.round(+body.slack) || cfg.slack || 10));
    await linen.setJSON("prodconfig", { items, machines, slack, v2: true });
    return json({ items, machines, slack, shifts: SHIFTS, now: shiftOf(now) });
  }

  if (parts[1] === "loads" && method === "GET" && !parts[2]) {
    if (url.searchParams.get("running")) {
      // also: when each machine was last emptied (to see how long it has stood empty), and machines out of order
      const today = shiftOf(now).date, recent = await listLoads(linen, dayBefore(today), today);
      const lastEnd = {};
      for (const l of recent) if (l.endedAt && !l.void) lastEnd[l.machine] = Math.max(lastEnd[l.machine] || 0, l.endedAt);
      return json({ loads: recent.filter((l) => !l.endedAt && !l.void).concat((await running(linen)).filter((l) => l.date < dayBefore(today))),
        lastEnd, status: (await linen.getJSON("mstatus")) || {}, now: shiftOf(now),
        // washers emptied in the last 30 minutes: the rest of a load that did not fit in one dryer
        recentWash: recent.filter((l) => l.kind === "wash" && l.endedAt && !l.void && now - l.endedAt < 30 * 6e4) });
    }
    const from = url.searchParams.get("from"), to = url.searchParams.get("to") || from;
    if (!isDate(from) || !isDate(to) || to < from) return err("Choose valid dates");
    if ((new Date(to) - new Date(from)) / 864e5 > 92) return err("Choose at most three months");
    return json({ loads: await listLoads(linen, from, to), now: shiftOf(now) });
  }

  // mark a machine out of order (with the reason) or back in use — it is then not shown as standing empty
  if (parts[1] === "machines" && parts[2] && parts[3] === "status" && method === "POST") {
    const m = cfg.machines.find((x) => x.id === parts[2]);
    if (!m) return err("Machine not found", 404);
    const st = (await linen.getJSON("mstatus")) || {};
    if (body.down) {
      const note = clean(body.note, 200);
      if (!note) return err("Say what is wrong with it");
      st[m.id] = { down: true, note, by: user.name, at: now };
    } else delete st[m.id];
    await linen.setJSON("mstatus", st);
    return json({ status: st });
  }

  // start a load: machine, what is in it, and a photo of it
  if (parts[1] === "loads" && method === "POST" && !parts[2]) {
    const m = cfg.machines.find((x) => x.id === body.machine);
    if (!m) return err("Choose the machine");
    const items = readQty(body.items, cfg.items);
    if (!Object.keys(items).length) return err("Enter what is in the load");
    // no photo needed: what is in the load and how many is enough
    // only loading is tapped — emptying is worked out:
    //  · loading a machine again closes its last load (a dryer at the end of its cycle, a washer now)
    //  · loading a dryer, or hanging a batch, from a washer (or the lines) empties that washer (takes the batch down)
    const run = await running(linen), hhmm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE });
    const closing = [];
    if (!m.multi && m.kind !== "line") {
      const prev = run.find((l) => l.machine === m.id);
      if (prev) {
        const due = prev.startedAt + (prev.minutes || m.minutes) * 6e4;
        if (m.kind !== "iron" && now < due) return err(`${m.id} is still running until about ${hhmm(due)}`);
        // ironing bin by bin: starting the next bin marks the one before as done
        if (m.kind === "iron" && !body.next) return err(`${m.name} is still in use — tap Next bin or Finished`);
        closing.push({ ...prev, endedAt: prev.kind === "dry" ? due : now, endedBy: user.name, autoEnded: m.kind === "iron" ? "next bin" : "loaded again" });
      }
    }
    let src = null;
    if (body.from) {
      src = run.find((l) => l.key === body.from);
      if (src) {
        if (src.kind === "wash" && now < src.startedAt + (src.minutes || 0) * 6e4) return err(`${src.machine} has not finished yet`);
        closing.push({ ...src, endedAt: now, endedBy: user.name, autoEnded: "moved to " + m.id });
      } else {
        // the rest of a washer load emptied a little earlier (it did not all fit in one dryer)
        const done = typeof body.from === "string" && body.from.startsWith("L") ? await linen.getJSON(body.from) : null;
        if (!done || done.void || !done.endedAt || now - done.endedAt > 30 * 6e4) return err("That load is no longer in the machine — choose again");
        src = done;
      }
    }
    const fill = m.kind === "line" || m.kind === "iron" ? null : Object.entries(items).reduce((a, [k, v]) => a + (m.cap[k] ? v / m.cap[k] : 0), 0);
    if (fill !== null && fill > 1.05 && !clean(body.note, 200)) return err(`That is more than a full load for ${m.name}. Remove some, or add a note why.`);
    const { date, shift } = shiftOf(now);
    const load = {
      id: newId(), machine: m.id, machineName: m.name, kind: m.kind, items,
      // how long it should take: cycle time; finishing in a dryer; hanging time; or ironing at the normal rate
      minutes: m.kind === "iron" ? (Object.entries(items).every(([k]) => m.cap[k]) ? Math.round(Object.entries(items).reduce((a, [k, v]) => a + v / m.cap[k], 0) * 60) : null)
        : m.kind === "dry" && body.finishing ? m.finishMinutes || 20 : m.minutes,
      fill: fill === null ? null : Math.round(fill * 100) / 100, finishing: m.kind === "dry" && !!body.finishing,
      ...(m.kind === "iron" && body.bin ? { bin: true } : {}),
      startedAt: now, startedBy: user.name, photoIn: isPhoto(body.photo) ? body.photo : null, note: clean(body.note, 200),
      date, shift, endedAt: null, endedBy: null, photoOut: null, void: null,
    };
    load.key = loadKey(date, load.id);
    if (src) { load.from = src.key; load.fromMachine = src.machine; }
    for (const c of closing) await linen.setJSON(c.key, c);
    await linen.setJSON(load.key, load);
    return json({ load });
  }

  // finish a load (or take a batch down from the lines), or void a wrong one
  if (parts[1] === "loads" && parts[2] && method === "POST") {
    const load = await linen.getJSON(parts[2]);
    if (!load) return err("Load not found", 404);
    if (parts[3] === "finish") {
      if (load.endedAt) return err("Already finished");
      if (load.void) return err("This load was cancelled");
      load.endedAt = now; load.endedBy = user.name;
      if (isPhoto(body.photo)) load.photoOut = body.photo;
      if (clean(body.note, 200)) load.note = [load.note, clean(body.note, 200)].filter(Boolean).join(" · ");
    } else if (parts[3] === "void") {
      if (user.role !== "manager") return err("Only a manager can cancel a load", 403);
      const why = clean(body.note, 200);
      if (!why) return err("Say why the load is cancelled");
      load.void = { by: user.name, at: now, why };
    } else return err("Unknown action");
    await linen.setJSON(load.key, load);
    return json({ load });
  }
  return err("Not found", 404);
}
