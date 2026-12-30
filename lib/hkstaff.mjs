// City Club Linen — housekeepers for the plan: who works where, weekly off day, every-second-week day off,
// leave, and the order they are used (permanent first, then semi-permanent, then extra).
// The plan puts real names on the rows, leaving out anyone off, on leave, or who said (staff page) she can't come in.

const KEY = "hkstaff";
export const TIERS = ["perm", "semi", "extra"];
const D = /^\d{4}-\d{2}-\d{2}$/;
const days = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const wday = (d) => new Date(d + "T12:00:00Z").getUTCDay();
const first = (s) => String(s || "").trim().split(/\s+/)[0].toLowerCase();

export async function loadStaff(linen) {
  const saved = await linen.getJSON(KEY);
  return Array.isArray(saved) ? saved : []; // filled by uploading the Excel lists (Settings); kept out of the code on purpose: phone numbers and leave are private
}

const str = (v, n) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const strs = (a) => (Array.isArray(a) ? a.map((x) => str(x, 60)).filter(Boolean) : []);
export function cleanStaff(list) {
  if (!Array.isArray(list)) throw Object.assign(new Error("Nothing to save"), { status: 400 });
  const ids = new Set();
  return list.filter((s) => s && str(s.name, 40)).slice(0, 400).map((s) => {
    let id = str(s.id, 40).replace(/[^a-z0-9]/gi, "").toLowerCase() || str(s.name, 40).replace(/[^a-z0-9]/gi, "").toLowerCase() || "hk";
    while (ids.has(id)) id += "x";
    ids.add(id);
    const dayNo = (v) => (v === null || v === "" || v === undefined || !(+v >= 0 && +v <= 6) ? null : +v);
    return {
      id, name: str(s.name, 40), code: str(s.code, 12).toUpperCase(), place: str(s.place, 40), tier: TIERS.includes(s.tier) ? s.tier : "extra",
      buildings: strs(s.buildings), notAt: strs(s.notAt), offDay: dayNo(s.offDay),
      altOff: D.test(s.altOff || "") ? s.altOff : null,
      onlyDays: Array.isArray(s.onlyDays) && s.onlyDays.length ? [...new Set(s.onlyDays.map(dayNo).filter((x) => x !== null))] : null,
      // leave, or (work: "Laundry") days on other work
      leave: (Array.isArray(s.leave) ? s.leave : []).filter((l) => l && D.test(l.from) && D.test(l.to) && l.from <= l.to)
        .map((l) => ({ from: l.from, to: l.to, ...(l.work ? { work: str(l.work, 30) } : {}), ...(l.note ? { note: str(l.note, 80) } : {}) })).slice(0, 60),
      prefer: strs(s.prefer), // buildings she should go to first (still used anywhere if needed)
      otherWork: str(s.otherWork, 30) || null, // e.g. "Laundry": not on the housekeeping plan, except on hkDays
      hkDays: Array.isArray(s.hkDays) && s.hkDays.length ? [...new Set(s.hkDays.map(dayNo).filter((x) => x !== null))] : null,
      phone: str(s.phone, 20), note: str(s.note, 120), active: s.active !== false,
    };
  });
}
export const saveStaff = (linen, list) => linen.setJSON(KEY, list);

// why someone is not working on a day (null = she can work)
export function offReason(s, date) {
  const w = wday(date);
  if (!s.active) return "not working any more";
  const l = (s.leave || []).find((x) => x.from <= date && date <= x.to);
  if (l && l.work) return { work: l.work, why: `${l.work} until ${l.to}` };
  if (l) return `on leave until ${l.to}`;
  if (s.offDay === w) return "day off";
  if (s.altOff && wday(s.altOff) === w && days(s.altOff, date) % 14 === 0) return "every-second-week day off";
  if (s.onlyDays && !s.onlyDays.includes(w)) return "not available on this day";
  if (s.otherWork && !(s.hkDays || []).includes(w)) return { work: s.otherWork, why: s.otherWork };
  return null;
}

// the day's list for the plan: who can work (in the order to use them) and who is off and why.
// absence = what staff reported on the staff page; "not coming in" takes her off the plan.
export function staffForDay(list, date, absence = []) {
  const out = absence.filter((a) => a.kind === "off").map((a) => first(a.name));
  const late = Object.fromEntries(absence.filter((a) => a.kind === "late").map((a) => [first(a.name), a.at]));
  const working = [], off = [];
  for (const s of list) {
    const r = out.includes(first(s.name)) ? "reported not coming in (staff page)" : offReason(s, date);
    if (r) { if (s.active) off.push({ name: s.name, tier: s.tier, ...(typeof r === "object" ? r : { why: r }) }); continue; }
    working.push({ id: s.id, name: s.name, tier: s.tier, buildings: s.buildings, notAt: s.notAt, prefer: s.prefer || [], ...(late[first(s.name)] ? { late: late[first(s.name)] } : {}) });
  }
  const rank = (t) => TIERS.indexOf(t);
  working.sort((a, b) => rank(a.tier) - rank(b.tier)); // stable: keeps the list order within each group
  return { working, off };
}
