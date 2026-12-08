// City Club Linen — today's rooms from Beds24: checkouts, linen changeovers, light cleans and empty rooms.
// Needs the BEDS24_TOKEN setting in Netlify (a read-only long life token from Beds24 → Settings → Marketplace → API).
import { BUILDINGS } from "./config.mjs";

const B24 = "https://beds24.com/api/v2";

// ---- dates (plain YYYY-MM-DD, worked out in UTC so there are no daylight-saving surprises) ----
const toDay = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
const fromDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const weekday = (s) => new Date(toDay(s) * 864e5).getUTCDay(); // 0 = Sunday, 6 = Saturday

// Linen change days for one stay (not counting the checkout day itself):
//  - 3 nights or fewer: no change
//  - exactly 4 nights: change after 2 nights
//  - 5 nights or more: change after every 3 nights (night 3, 6, 9 …)
//  - no changes on a Sunday: it is done on the Saturday before
export function changeDays(arrival, departure) {
  const a = toDay(arrival), d = toDay(departure), nights = d - a;
  if (nights <= 3) return [];
  const raw = nights === 4 ? [a + 2] : [];
  if (nights > 4) for (let n = a + 3; n < d; n += 3) raw.push(n);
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
        out.push({ key: `${rt.id}:${i}`, roomId: rt.id, unitId: i, name: (u && u.name) || `${rt.name} ${i}` });
      }
    } else out.push({ key: `${rt.id}:`, roomId: rt.id, unitId: null, name: rt.name || "Room " + rt.id });
  }
  return out;
}

const guest = (b) => [b.firstName, b.lastName].filter(Boolean).join(" ").trim() || b.title || "Guest";
const nice = (s) => new Date(toDay(s) * 864e5).toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export async function roomsForDay(date, env) {
  const token = env.BEDS24_TOKEN;
  if (!token) throw Object.assign(new Error("The Beds24 key is not set yet — add BEDS24_TOKEN in Netlify (Manage → Keys and secrets)"), { status: 503 });
  const [props, bookings] = await Promise.all([
    properties(token),
    // every stay that touches this day: leaving today, staying over, or arriving today
    allPages(`/bookings?arrivalTo=${date}&departureFrom=${date}`, token),
  ]);
  const live = bookings.filter((b) => !["cancelled", "inquiry"].includes(String(b.status).toLowerCase()));

  const buildings = new Map();
  const bucket = (name) => {
    if (!buildings.has(name)) buildings.set(name, { name, checkouts: [], changes: [], light: [], empty: [], blocked: [] });
    return buildings.get(name);
  };

  for (const p of props) {
    const bld = bucket(buildingOf(p.name));
    const rooms = roomsOf(p);
    const mine = live.filter((b) => +b.propertyId === +p.id);
    // match bookings to rooms; a booking with no unit given goes to the room type's first free match
    const at = (r) => mine.filter((b) => +b.roomId === +r.roomId && (r.unitId === null || +b.unitId === r.unitId || (!+b.unitId && r.unitId === 1)));
    for (const r of rooms) {
      const bs = at(r);
      const leaving = bs.find((b) => b.departure === date);
      const staying = bs.find((b) => b.arrival < date && b.departure > date);
      const arriving = bs.find((b) => b.arrival === date);
      const row = { room: r.name };
      if (arriving) row.arriving = guest(arriving);
      const blocked = [leaving, staying].find((b) => b && String(b.status).toLowerCase() === "black");
      if (blocked) { bld.blocked.push({ ...row, note: guest(blocked) }); continue; }
      if (leaving) {
        bld.checkouts.push({ ...row, guest: guest(leaving), nights: toDay(leaving.departure) - toDay(leaving.arrival) });
      } else if (staying) {
        const nights = toDay(staying.departure) - toDay(staying.arrival), night = toDay(date) - toDay(staying.arrival);
        const info = { ...row, guest: guest(staying), nights, night, leaves: nice(staying.departure) };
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

export async function handleRooms(url, user, { json, err, env, today }) {
  if (user.role === "housekeeper") return err("Not allowed", 403);
  const d = url.searchParams.get("date") || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err("Bad date");
  try { return json(await roomsForDay(d, env)); }
  catch (e) { return err(e.message, e.status || 500); }
}
