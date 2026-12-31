// City Club Linen — today's rooms from Beds24: checkouts, linen changeovers, light cleans and empty rooms.
// Needs the BEDS24_TOKEN setting in Netlify (a read-only long life token from Beds24 → Settings → Marketplace → API).
import { TIME_ZONE } from "./config.mjs";
import { loadStaff, staffForDay } from "./hkstaff.mjs";
import { loadBuildings } from "./buildings.mjs";

// the building list from Settings → Buildings (refreshed on each request); rooms of an inactive building are left out
let BUILDINGS = [], OFF = new Set(), bStamp = "";
async function useBuildings(linen) {
  const list = await loadBuildings(linen);
  const stamp = JSON.stringify(list.map((b) => [b.name, b.active]));
  if (stamp !== bStamp) { BUILDINGS = list.map((b) => b.name); OFF = new Set(list.filter((b) => b.active === false).map((b) => b.name)); bStamp = stamp; liveCache.clear(); }
}

const B24 = "https://beds24.com/api/v2";

// ---- dates (plain YYYY-MM-DD, worked out in UTC so there are no daylight-saving surprises) ----
const toDay = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
const fromDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const weekday = (s) => new Date(toDay(s) * 864e5).getUTCDay(); // 0 = Sunday, 6 = Saturday

// Linen change days for one stay (not counting the checkout day itself):
//  - 3 nights or fewer: no change
//  - 4 nights or more: change after every 3 nights while still staying (night 3, 6, 9 …)
//  - no changes on a Sunday: it is done on the Saturday before
export function changeDays(arrival, departure) {
  const a = toDay(arrival), d = toDay(departure), nights = d - a;
  // a TD after every 3 nights the guest is still staying: night 3, 6, 9… (3 nights or fewer: checkout only)
  if (nights <= 3) return [];
  const raw = [];
  for (let n = a + 3; n < d; n += 3) raw.push(n);
  return raw.map((n) => (weekday(fromDay(n)) === 0 ? n - 1 : n)).filter((n) => n > a).map(fromDay);
}

// ---- Beds24 calls ----
async function b24(path, token) {
  const res = await fetch(B24 + path, { headers: { token, accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error("Beds24 did not accept the key — check BEDS24_TOKEN in Netlify (it may have expired)"), { status: 502 });
  if (!res.ok || data.success === false) throw Object.assign(new Error("Beds24 error: " + (data.error || data.message || res.status)), { status: 502 });
  return data;
}
async function allPages(path, token) {
  const out = [];
  for (let page = 1; page <= 30; page++) {
    const r = await b24(path + (path.includes("?") ? "&" : "?") + "page=" + page, token);
    out.push(...(r.data || []));
    if (!r.pages?.nextPageExists) break;
  }
  return out;
}

// properties and rooms change rarely: keep them for an hour
let propCache = { at: 0, list: null };
async function properties(token) {
  if (propCache.list && Date.now() - propCache.at < 36e5) return propCache.list;
  const list = await allPages("/properties?includeAllRooms=true&includeUnitDetails=true", token);
  propCache = { at: Date.now(), list };
  return list;
}

// which of our buildings a Beds24 property belongs to ("Wex 1 Apartments" → Wex). Longest name wins,
// so "City Club Signature …" is not taken for "City Club".
function buildingOf(propName) {
  const p = String(propName || "").toLowerCase();
  const hits = BUILDINGS.filter((b) => p.includes(b.toLowerCase())).sort((x, y) => y.length - x.length);
  return hits[0] || String(propName || "Other").trim();
}

// every lettable room: a room type with units lists each unit, otherwise the room type is one room
function roomsOf(prop) {
  const out = [];
  for (const rt of prop.roomTypes || []) {
    const units = Array.isArray(rt.units) ? rt.units : [];
    const qty = +rt.qty || 1;
    if (units.length > 1 || qty > 1) {
      const n = Math.max(units.length, qty);
      for (let i = 1; i <= n; i++) {
        const u = units.find((x) => +x.id === i) || units[i - 1];
        out.push({ key: `${rt.id}:${i}`, roomId: rt.id, unitId: i, name: (u && u.name) || `${rt.name} ${i}`, type: rt.name || "" });
      }
    } else out.push({ key: `${rt.id}:`, roomId: rt.id, unitId: null, name: rt.name || "Room " + rt.id, type: rt.name || "" });
  }
  return out;
}

// one guest's stay in one room, joining back-to-back bookings of the same guest (an extension booked separately)
const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z]/g, "");
const digits = (x) => String(x || "").replace(/\D/g, "").slice(-9);
function sameGuest(a, b) {
  const na = norm(a.firstName) + norm(a.lastName), nb = norm(b.firstName) + norm(b.lastName);
  if (na && na === nb) return true;
  if (a.email && b.email && String(a.email).trim().toLowerCase() === String(b.email).trim().toLowerCase()) return true;
  const pa = digits(a.mobile || a.phone), pb = digits(b.mobile || b.phone);
  return pa.length >= 9 && pa === pb;
}
function stays(bs) {
  const out = [];
  for (const b of [...bs].sort((x, y) => String(x.arrival).localeCompare(String(y.arrival)))) {
    const prev = out.find((s) => s.departure === b.arrival && String(b.status).toLowerCase() !== "black" && String(s.status).toLowerCase() !== "black" && sameGuest(s, b));
    if (prev) { prev.departure = b.departure; prev.extended = (prev.extended || 1) + 1; }
    else out.push({ ...b });
  }
  return out;
}

const guest = (b) => [b.firstName, b.lastName].filter(Boolean).join(" ").trim() || b.title || "Guest";
const nice = (s) => new Date(toDay(s) * 864e5).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const liveCache = new Map(); // date -> { at, data } — kept 2 minutes so many phones don't each call Beds24
export async function roomsForDay(date, env, fresh) {
  const c = liveCache.get(date);
  if (!fresh && c && Date.now() - c.at < 12e4) return c.data;
  const data = await roomsForDayLive(date, env);
  liveCache.set(date, { at: Date.now(), data });
  return data;
}
async function roomsForDayLive(date, env) {
  const token = env.BEDS24_TOKEN;
  if (!token) throw Object.assign(new Error("The Beds24 key is not set yet — add BEDS24_TOKEN in Netlify (Manage → Keys and secrets)"), { status: 503 });
  const [props, bookings] = await Promise.all([
    properties(token),
    // every stay that touches this day, plus the weeks before it: an extension booked as a new booking
    // (same guest, same room, arriving the day the first one leaves) counts as one stay from the first arrival
    allPages(`/bookings?arrivalTo=${date}&departureFrom=${fromDay(toDay(date) - 42)}`, token),
  ]);
  const live = bookings.filter((b) => !["cancelled", "inquiry"].includes(String(b.status).toLowerCase()));

  const buildings = new Map();
  const bucket = (name) => {
    if (!buildings.has(name)) buildings.set(name, { name, checkouts: [], changes: [], light: [], empty: [], blocked: [] });
    return buildings.get(name);
  };

  for (const p of props) {
    const bname = buildingOf(p.name);
    if (OFF.has(bname)) continue; // a building no longer in use
    const bld = bucket(bname);
    const rooms = roomsOf(p);
    const mine = live.filter((b) => +b.propertyId === +p.id);
    // match bookings to rooms; a booking with no unit given goes to the room type's first free match
    const at = (r) => mine.filter((b) => +b.roomId === +r.roomId && (r.unitId === null || +b.unitId === r.unitId || (!+b.unitId && r.unitId === 1)));
    for (const r of rooms) {
      const bs = stays(at(r));
      const leaving = bs.find((b) => b.departure === date);
      const staying = bs.find((b) => b.arrival < date && b.departure > date);
      const arriving = bs.find((b) => b.arrival === date);
      const row = { room: r.name, type: r.type || "" };
      if (arriving) row.arriving = guest(arriving);
      const blocked = [leaving, staying].find((b) => b && String(b.status).toLowerCase() === "black");
      if (blocked) { bld.blocked.push({ ...row, note: guest(blocked) }); continue; }
      if (leaving) {
        bld.checkouts.push({ ...row, guest: guest(leaving), nights: toDay(leaving.departure) - toDay(leaving.arrival), ...(leaving.extended ? { extended: leaving.extended } : {}) });
      } else if (staying) {
        const nights = toDay(staying.departure) - toDay(staying.arrival), night = toDay(date) - toDay(staying.arrival);
        const info = { ...row, guest: guest(staying), nights, night, leaves: nice(staying.departure), ...(staying.extended ? { extended: staying.extended } : {}) };
        if (changeDays(staying.arrival, staying.departure).includes(date)) bld.changes.push(info);
        else bld.light.push(info);
      } else bld.empty.push(row);
    }
  }

  const order = (n) => { const i = BUILDINGS.indexOf(n); return i < 0 ? 99 : i; };
  const byRoom = (a, b) => a.room.localeCompare(b.room, "en", { numeric: true });
  const list = [...buildings.values()].filter((b) => b.checkouts.length + b.changes.length + b.light.length + b.empty.length + b.blocked.length)
    .sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name));
  for (const b of list) for (const k of ["checkouts", "changes", "light", "empty", "blocked"]) b[k].sort(byRoom);
  return { date, sunday: weekday(date) === 0, saturday: weekday(date) === 6, buildings: list, fetchedAt: Date.now() };
}

// ---------- the day's job list: fixed at 12:00 the day before, then ticked off room by room ----------
export const CUTOFF = "12:00";   // tomorrow's list is fixed at this time today
export const CHECK_IN = "15:00"; // guests can check in from this time: their room must be done by then
const KINDS = ["checkouts", "changes", "light", "empty"];
const KIND_ONE = { checkouts: "checkout", changes: "change", light: "light", empty: "empty" };
const sast = () => {
  const d = new Date();
  return {
    date: new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d),
    hm: new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d),
  };
};
// the list for `date` is fixed from 12:00 the day before
export function pastCutoff(date) {
  const now = sast(), dayBefore = fromDay(toDay(date) - 1);
  return now.date > dayBefore || (now.date === dayBefore && now.hm >= CUTOFF);
}
const jobKey = (building, room, kind) => `${building}|${room}|${kind}`;
function jobsFrom(live) {
  const jobs = [];
  for (const b of live.buildings) for (const k of KINDS) for (const r of b[k])
    jobs.push({ key: jobKey(b.name, r.room, KIND_ONE[k]), building: b.name, room: r.room, kind: KIND_ONE[k],
      guest: r.guest || null, arriving: r.arriving || null, nights: r.nights || null, night: r.night || null, leaves: r.leaves || null, type: r.type || null, ...(r.extended ? { extended: r.extended } : {}) });
  return jobs;
}
const blockedFrom = (live) => live.buildings.flatMap((b) => b.blocked.map((r) => ({ building: b.name, room: r.room, note: r.note })));
const listKey = (date) => "rj" + date.replace(/-/g, "");

// fix the list now (from the 12:00 job or the first look after 12:00)
export async function freezeDay(date, env, linen) {
  const have = await linen.getJSON(listKey(date));
  if (have) return have;
  await useBuildings(linen);
  const live = await roomsForDay(date, env);
  const list = { date, frozenAt: Date.now(), jobs: jobsFrom(live), blocked: blockedFrom(live), log: [] };
  await linen.setJSON(listKey(date), list);
  return list;
}

// after the cut-off, Beds24 changes are added (flagged) or marked "not needed" — nothing fixed is lost
function merge(list, live) {
  let changed = false;
  const now = Date.now(), fresh = jobsFrom(live), seen = new Set(fresh.map((j) => j.key));
  for (const j of fresh) {
    const old = list.jobs.find((x) => x.key === j.key);
    if (!old) { list.jobs.push({ ...j, added: now }); changed = true; continue; }
    if (old.gone) { delete old.gone; changed = true; }
    if (old.arriving !== j.arriving) { old.arriving = j.arriving; changed = true; }
    if (j.type && old.type !== j.type) { old.type = j.type; changed = true; } // room type (e.g. 2 bedroom), for the plan
  }
  for (const j of list.jobs) if (!seen.has(j.key) && !j.gone && !j.done && !j.cleaned && !j.inspected) { j.gone = now; changed = true; }
  const bl = blockedFrom(live);
  if (JSON.stringify(bl) !== JSON.stringify(list.blocked)) { list.blocked = bl; changed = true; }
  return changed;
}

async function dayView(date, env, linen) {
  await useBuildings(linen);
  const today = sast().date;
  let list = await linen.getJSON(listKey(date));
  let live = null, liveErr = null;
  if (!list || date >= today) { try { live = await roomsForDay(date, env); } catch (e) { liveErr = e; } }
  if (!list && date < today && live) // a past day that was never fixed (before this page existed): show it, don't save it
    return { date, sunday: weekday(date) === 0, saturday: weekday(date) === 6, cutoff: CUTOFF, checkIn: CHECK_IN, now: sast(), fetchedAt: live.fetchedAt,
      provisional: false, untracked: true, jobs: jobsFrom(live), blocked: blockedFrom(live) };
  if (!list && pastCutoff(date) && live) {
    list = { date, frozenAt: Date.now(), jobs: jobsFrom(live), blocked: blockedFrom(live), log: [] };
    await linen.setJSON(listKey(date), list);
  } else if (list && live && date >= today && merge(list, live)) await linen.setJSON(listKey(date), list);
  if (!list && !live) throw liveErr;
  const w = weekday(date);
  const base = { date, sunday: w === 0, saturday: w === 6, cutoff: CUTOFF, checkIn: CHECK_IN, now: sast(), fetchedAt: live ? live.fetchedAt : null,
    warning: liveErr ? "Beds24 could not be reached just now — showing the list as it was last saved. " + liveErr.message : null };
  if (!list) return { ...base, provisional: true, jobs: jobsFrom(live), blocked: blockedFrom(live) };
  return { ...base, provisional: false, frozenAt: list.frozenAt, jobs: list.jobs, blocked: list.blocked || [] };
}

// a room is complete only when a supervisor has inspected it:
//   to do → cleaned (housekeeper says it's done) → inspected (supervisor passes it)
//   a supervisor can send it back ("redo", with a note): it goes back to "to do"
// older lists used `done` for a finished room: that counts as inspected
const addDay = (d) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const statusOf = (j) => (j.inspected || j.done ? "inspected" : j.cleaned ? "cleaned" : "todo");

// housekeepers see their building's rooms for today without guest names
const forHk = (v, building) => ({ ...v, jobs: v.jobs.filter((j) => j.building === building && !j.gone)
  .map(({ guest, arriving, ...j }) => ({ ...j, arriving: arriving ? "Guest arriving" : null })), blocked: [] });

// who works on the plan that day (names, buildings, order) and who is off; no phone numbers
async function planStaff(d, linen) {
  const absence = (await linen.getJSON(`absence-${d}`)) || [];
  return staffForDay(await loadStaff(linen), d, absence);
}

// the sign-in app (cityclub-signin) asks for a housekeeper's plan once she has signed in there:
// her staff number and PIN are checked by the sign-in app's own database; only today, no guest names.
const SIGNIN = { url: "https://prcuyjfbcqlivkftxitc.supabase.co", key: "sb_publishable_jsDJ_KGREKXJqQ9LDn2NbA_W3LjzAbD" }; // publishable key: public
export async function signinPlan(req, { json, err, env, linen }) {
  const { code, pin } = await req.json().catch(() => ({}));
  if (!code || !pin) return err("Staff number and PIN needed");
  const url = env.SIGNIN_SUPABASE_URL || SIGNIN.url, key = env.SIGNIN_SUPABASE_KEY || SIGNIN.key;
  const r = await fetch(url + "/rest/v1/rpc/staff_status", { method: "POST", headers: { "content-type": "application/json", apikey: key },
    body: JSON.stringify({ p_code: String(code).slice(0, 20), p_pin: String(pin).slice(0, 12) }) });
  const s = await r.json().catch(() => ({}));
  if (!r.ok || !s.ok) return err(s.msg || "Staff number or PIN not accepted", 401);
  if (!s.open) return json({ ok: true, signedIn: false });
  const list = await loadStaff(linen), up = String(code).trim().toUpperCase(), nm = String(s.name || "").trim().toLowerCase();
  const firstOf = (x) => x.split(/\s+/)[0];
  const me = list.find((h) => (h.code || "").toUpperCase() === up) || list.find((h) => h.name.toLowerCase() === nm)
    || ((m) => (m.length === 1 ? m[0] : null))(list.filter((h) => firstOf(h.name.toLowerCase()) === firstOf(nm)));
  if (!me) return json({ ok: true, signedIn: true, onList: false });
  const d = sast().date;
  let v; try { v = await dayView(d, env, linen); } catch (e) { return err(e.message, 503); }
  const jobs = v.jobs.filter((j) => !j.gone).map(({ key, building, room, kind, arriving, added, type }) =>
    ({ key, building, room, kind, arriving: arriving ? "Guest arriving" : null, ...(added ? { added } : {}), type: type || null }));
  const staff = await planStaff(d, linen);
  return json({ ok: true, signedIn: true, onList: true, name: me.name, date: d, jobs, buildingInfo: await loadBuildings(linen),
    staff: { working: staff.working, off: [] } });
}

// the sign-in app's manager page asks who should be at work today (permanent and semi-permanent housekeepers
// not off, on leave or on other work), to show who has not signed in. Only a signed-in sign-in-app manager may ask.
export async function signinExpected(req, { json, err, env, linen }) {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return err("Not signed in", 401);
  const url = env.SIGNIN_SUPABASE_URL || SIGNIN.url, key = env.SIGNIN_SUPABASE_KEY || SIGNIN.key;
  const u = await fetch(url + "/auth/v1/user", { headers: { apikey: key, authorization: "Bearer " + token } });
  if (!u.ok) return err("Not signed in", 401);
  const d = sast().date, list = await loadStaff(linen), absence = (await linen.getJSON(`absence-${d}`)) || [];
  const day = staffForDay(list, d, absence), code = (n) => (list.find((h) => h.name === n) || {}).code || "";
  const core = (t) => t === "perm" || t === "semi";
  return json({ date: d, listed: list.length > 0,
    expected: day.working.filter((h) => core(h.tier)).map((h) => ({ name: h.name, code: code(h.name), tier: h.tier, ...(h.late ? { late: h.late } : {}) })),
    off: day.off.filter((h) => core(h.tier)).map((h) => ({ name: h.name, code: code(h.name), why: h.why })) });
}

export async function handleRooms(req, url, parts, method, user, { json, err, env, linen }) {
  const hk = user.role === "housekeeper", mgr = user.role === "manager";
  try {
    // the plan for the staff page (/team): today or tomorrow, every building, no guest names
    if (method === "GET" && parts[1] === "plan") {
      const now = sast(), tomorrow = addDay(now.date), d = url.searchParams.get("date") || now.date;
      if (!mgr && d !== now.date && d !== tomorrow) return err("Only today's and tomorrow's plan", 403);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err("Bad date");
      const v = await dayView(d, env, linen);
      const jobs = v.jobs.filter((j) => !j.gone).map(({ key, building, room, kind, arriving, added, type }) =>
        ({ key, building, room, kind, arriving: arriving ? "Guest arriving" : null, ...(added ? { added } : {}), type: type || null }));
      return json({ date: d, today: now.date, tomorrow, cutoff: v.cutoff, checkIn: v.checkIn, jobs, buildingInfo: await loadBuildings(linen), staff: await planStaff(d, linen) });
    }
    if (method === "GET") {
      const now = sast(), d = hk ? now.date : url.searchParams.get("date") || now.date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err("Bad date");
      const v = await dayView(d, env, linen);
      return json(hk ? forHk(v, url.searchParams.get("building") || "") : mgr ? { ...v, staff: await planStaff(d, linen) } : v);
    }
    // { date, key, step: "cleaned" | "inspected" | "redo" | "undo", note }
    if (method === "POST" && parts[1] === "done") {
      const b = await req.json().catch(() => ({}));
      const now = sast(), d = String(b.date || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err("Bad date");
      if (d > now.date) return err("Rooms can only be ticked off on the day itself");
      if (hk && d !== now.date) return err("Only today's rooms", 403);
      const step = ["cleaned", "inspected", "redo", "undo"].includes(b.step) ? b.step : "cleaned";
      if ((step === "inspected" || step === "redo") && !mgr) return err("Only a supervisor or manager can inspect rooms", 403);
      const list = (await linen.getJSON(listKey(d))) || (await freezeDay(d, env, linen));
      const job = list.jobs.find((j) => j.key === b.key);
      if (!job) return err("Room not on the list", 404);
      const stamp = { at: Date.now(), hm: now.hm, day: now.date, by: user.name };
      const note = String(b.note || "").trim().slice(0, 300);
      const st = statusOf(job);
      if (step === "cleaned") {
        if (st !== "todo") return json({ job });
        job.cleaned = { ...stamp, ...(note ? { note } : {}) };
      } else if (step === "inspected") {
        if (st === "inspected") return json({ job });
        job.inspected = { ...stamp, ...(note ? { note } : {}), ...(job.cleaned ? {} : { notMarkedCleaned: true }) };
      } else if (step === "redo") {
        if (!note) return err("Say what must be redone");
        job.redo = [...(job.redo || []), { ...stamp, note, cleanedBy: job.cleaned?.by || null }];
        delete job.cleaned; delete job.inspected; delete job.done;
      } else { // undo the last step
        if (st === "inspected") { if (!mgr) return err("Only a supervisor or manager can undo an inspection", 403); delete job.inspected; delete job.done; }
        else if (st === "cleaned") { if (!mgr && job.cleaned.by !== user.name) return err("Only a supervisor or the person who marked it can undo it", 403); delete job.cleaned; }
      }
      list.log.push({ ...stamp, key: job.key, what: step, ...(note ? { note } : {}) });
      await linen.setJSON(listKey(d), list);
      return json({ job: hk ? forHk({ jobs: [job] }, job.building).jobs[0] : job });
    }
    return err("Not found", 404);
  } catch (e) { return err(e.message, e.status || 500); }
}
