// City Club Linen — draft housekeeper plan, laid out like the manual planning sheet:
// one block per building, housekeepers down the side, time slots across the top.
// A trial only: it uses the rooms from Beds24 (Rooms today) and numbered housekeepers; nobody is allocated or messaged.
//
// How the work is shared out (John, Dec 2026):
//  - as few housekeepers as possible, each with a full day (11:00–17:00 after prep and linen removal)
//  - everyone in a building gets checkouts first (arrival rooms first), then TD (stay-over linen change) shared evenly, then minis
//  - rooms are numbered per floor: each person gets rooms next to each other (same or nearby floor) to save walking
//  - empty rooms go on the supervisor's line (she checks them)
//  - someone without a full day in her building is combined with another building early in the day — never sent elsewhere late

// slot = minutes for one checkout or one linen change (TD); max = checkouts per housekeeper;
// group = buildings planned together on one sheet; usual = who normally works there (shown as a hint only)
let PLAN_BUILDINGS = {
  "Albert":              { slot: 35, max: 6, sup: "Shelter & Cecilia", usual: "Solange, Lidia, Love, Olga, Lee Martha" },
  "Wex":                 { slot: 45, max: 5, sup: "Sindy & Oscar", usual: "Miss, Esperance, Rachel, Tatiana, Chance" },
  "Riverlands":          { slot: 45, max: 5, sup: "Sindy & Oscar", usual: "Jeansy" },
  "City Club":           { slot: 30, max: 7, mini: 10, sup: "Shanaaz", usual: "Nathalie, Carmen", group: "City Club & Harbour View" },
  "Harbour View":        { slot: 30, max: 7, mini: 10, sup: "Shanaaz", group: "City Club & Harbour View" },
  "City Club Signature": { slot: 30, max: 7, sup: "Shanaaz", usual: "Dalia" },
  "Hotel Bruxelles":     { slot: 45, max: 6, sup: "", usual: "Neema" },
  "Port View":           { slot: 35, max: 6, sup: "Meriam/Heather", usual: "Neema" },
  "Braemar":             { slot: 35, max: 6, sup: "Meriam/Heather" },
  "Argyle":              { slot: 30, max: 7, sup: "Sihle", usual: "Dalia" },
  "City Club Reserve":   { slot: 30, max: 7, sup: "Sihle", usual: "Apoline, Bijoux" },
  "Milner":              { slot: 30, max: 7, sup: "Nadine", usual: "Adel" },
  "Plein":               { slot: 30, max: 7, sup: "Nadine", usual: "Adel" },
  "York":                { slot: 30, max: 7, sup: "Nadine", usual: "Bijoux" },
};
const PLAN_DEFAULT = { slot: 35, max: 6, sup: "" };
// bedrooms per room, where Beds24's room type name doesn't say it (John, Dec 2026):
// Albert — all the 200s except 217 are 2-bed; City Club — 11A is 2-bed
const PLAN_BEDROOMS = {
  "Albert": (no) => (no >= 200 && no < 300 && no !== 217 ? 2 : 1),
  "City Club": (no, name) => (/(^|\s)11a$/i.test(name.trim()) ? 2 : 1),
};
const roomNo = (j) => { const m = String(j.room || "").match(/(\d+)\D*$/); return m ? +m[1] : null; };
// 2-bed takes two studio slots for a checkout or TD (3-bed three); studio and 1-bed one
function bedrooms(j) {
  const t = `${j.type || ""} ${j.room || ""}`.toLowerCase();
  const m = t.match(/\b(2|3|two|three)[\s-]*(bed|br\b|slaap)/);
  if (m) return ({ 2: 2, 3: 3, two: 2, three: 3 })[m[1]];
  const rule = PLAN_BEDROOMS[j.building];
  return rule ? rule(roomNo(j), String(j.room || "")) : 1;
}
const PLAN_START = 11 * 60, PLAN_END = 17 * 60; // checkouts from 11:00 (after linen removal 10:15–11:00); day ends 17:00
const DAY = PLAN_END - PLAN_START;
const EMPTY_MIN = 5;          // checking an empty room, walking included
const MINI_MIN = 15;  // minutes for a mini clean unless the building says otherwise (City Club 10)
// which buildings are close (John, Dec 2026): Albert and Wex are next door; Port View and the Braemars are close;
// City Club, Reserve, York, Plein, Milner and Argyle are close and can be linked to Albert/Wex if required;
// Riverlands is about 4 km away, and Port View/Braemar 4 km the opposite way: each linked to the main group
// (Albert/Wex, City Club area) as required, but not to each other except as a last resort;
// Hotel Bruxelles is about 2 km away: linked only as a last resort
let PLAN_AREA = {
  "Albert": "AW", "Wex": "AW", "Riverlands": "RV",
  "Port View": "PB", "Braemar": "PB",
  "City Club & Harbour View": "CC", "City Club Signature": "CC", "City Club Reserve": "CC",
  "York": "CC", "Plein": "CC", "Milner": "CC", "Argyle": "CC",
  "Hotel Bruxelles": "BX",
};
// the buildings as set in Settings → Buildings (the values above are only the starting point)
function setPlanBuildings(list) {
  if (!Array.isArray(list) || !list.length) return;
  const on = list.filter((b) => b.active !== false), byName = Object.fromEntries(on.map((b) => [b.name, b]));
  const group = (b) => { const w = byName[b.with]; if (!w) return b.name; const pair = [b, w].sort((x, y) => on.indexOf(x) - on.indexOf(y)); return pair.map((x) => x.name).join(" & "); };
  PLAN_BUILDINGS = {}; PLAN_AREA = {};
  for (const b of on) {
    const g = group(b);
    PLAN_BUILDINGS[b.name] = { slot: +b.slot || 35, max: +b.max || 6, mini: +b.mini || MINI_MIN, sup: b.sup || "", usual: b.usual || "", ...(g !== b.name ? { group: g } : {}) };
    PLAN_AREA[g] = b.area || "FAR";
  }
}
// 1 = close by, 2 = can be linked if required, 3 = last resort
// City Club and Signature are one building complex: totally interchangeable, no walk (0 = best)
const SAME_COMPLEX = (g1, g2) => [g1, g2].sort().join("|") === "City Club & Harbour View|City Club Signature";
function nearness(g1, g2) {
  if (SAME_COMPLEX(g1, g2)) return 0;
  const a = PLAN_AREA[g1], b = PLAN_AREA[g2];
  if (a && a === b && a !== "BX" && a !== "FAR") return 1;
  const pair = [a, b].sort().join("-");
  if (["AW-CC", "AW-RV", "CC-RV", "AW-PB", "CC-PB"].includes(pair)) return 2;
  return 3;
}
const MOVE_BY = { 1: 10, 2: 15, 3: 30 }; // minutes to walk/drive there
const moveMin = (g1, g2) => SAME_COMPLEX(g1, g2) ? 0 : (g1 === "Albert" && g2 === "Wex") || (g1 === "Wex" && g2 === "Albert") ? 5
  : PLAN_AREA[g1] !== PLAN_AREA[g2] && ["RV", "PB"].some((x) => PLAN_AREA[g1] === x || PLAN_AREA[g2] === x) ? 30 : MOVE_BY[nearness(g1, g2)];
const MOVE_MIN = 15; // shown in the notes
const LATEST_MOVE = 14 * 60 + 30; // nobody is sent to another building after this
const CHECK_IN = 15 * 60;     // rooms with a guest arriving must be done by then
const FULL_ENOUGH = 60;       // less than this much free time = a full day

const pmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const roomSort = (a, b) => String(a.room).localeCompare(String(b.room), "en", { numeric: true });
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const pcfg = (b) => PLAN_BUILDINGS[b] || PLAN_DEFAULT;
const groupOf = (b) => pcfg(b).group || b;

// one building (or group): the housekeepers it needs, each a list of jobs ("cells") of `min` minutes
function planGroup(name, jobs) {
  const cfg = pcfg(jobs[0].building), L = cfg.slot;
  const live = jobs.filter((j) => !j.gone);
  const co = live.filter((j) => j.kind === "checkout").sort(roomSort); // in room-number (floor) order
  const td = live.filter((j) => j.kind === "change").sort(roomSort);
  const mini = live.filter((j) => j.kind === "light").sort(roomSort);
  const empty = live.filter((j) => j.kind === "empty").sort(roomSort);
  const cell = (kind, rooms, min) => ({ kind, rooms, min, group: name });
  const coCells = co.map((j) => cell("checkout", [j], L * bedrooms(j)));
  const tdCells = td.map((j) => cell("change", [j], L * bedrooms(j)));
  // minis: as many as fit in one slot (e.g. 2 × 15 min in a 35-min slot, 3 × 10 min at City Club)
  const mm = cfg.mini || MINI_MIN, perSlot = Math.max(1, Math.floor(L / mm));
  const miniCells = chunk(mini, perSlot).map((r) => cell("light", r, r.length * mm));
  // empty rooms are checked by the supervisor, not given to a cleaner
  const total = [...coCells, ...tdCells, ...miniCells].reduce((a, c) => a + c.min, 0);
  if (!total) return empty.length ? { name, cfg, rows: [], empties: empty } : null;
  // fewest people that can do it all in a day, and no more checkouts each than the building allows
  let n = Math.max(1, Math.ceil(co.length / cfg.max), Math.ceil(total / DAY));
  for (;; n++) {
    const rows = Array.from({ length: n }, () => ({ cells: [], load: 0 }));
    // rooms are numbered per floor, so to save walking each person gets rooms next to each other:
    // checkouts cut into n runs of neighbouring rooms, about the same time each; she does her arrival rooms first
    const coTime = coCells.reduce((a, c) => a + c.min, 0);
    let k = 0, acc = 0;
    for (const c of coCells) {
      if (k < n - 1 && acc >= (coTime * (k + 1)) / n) k++;
      rows[k].cells.push(c); rows[k].load += c.min; acc += c.min;
    }
    for (const r of rows) r.cells.sort((a, b) => (!!b.rooms[0].arriving - !!a.rooms[0].arriving) || roomSort(a.rooms[0], b.rooms[0]));
    let ok = true;
    // then TD shared evenly, from the same floors: the i-th run of neighbouring TDs to the i-th person
    // (if she has no time left, the nearest person who has)
    tdCells.forEach((c, i) => {
      if (!ok) return;
      const want = Math.min(n - 1, Math.floor((i * n) / tdCells.length));
      const near = rows.map((r, x) => ({ r, d: Math.abs(x - want) })).filter(({ r }) => r.load + c.min <= DAY).sort((a, b) => a.d - b.d)[0];
      if (!near) { ok = false; return; }
      near.r.cells.push(c); near.r.load += c.min;
    });
    // then minis: fill one person's day before starting the next
    for (const c of ok ? miniCells : []) {
      const r = rows.find((x) => x.load + c.min <= DAY);
      if (!r) { ok = false; break; }
      r.cells.push(c); r.load += c.min;
    }
    if (ok || n > 40) return { name, cfg, rows, empties: empty };
  }
}

// a row's timeline: when each job starts and ends; parts = the buildings she works in, in order
function timeline(parts) {
  let t = PLAN_START;
  const out = [];
  parts.forEach((p, i) => {
    const leave = t;
    if (i) t += moveMin(parts[i - 1].group, p.group);
    const start = t;
    const cells = p.cells.map((c) => { const x = { ...c, start: t, end: t + c.min }; t += c.min; return x; });
    out.push({ group: p.group, start, end: t, cells, leave });
  });
  return out;
}
// guests arriving: their rooms done by check-in; and nobody moved on late
const timelineOk = (tl) => tl.every((p, i) => (i === 0 || p.leave <= LATEST_MOVE) && p.end <= PLAN_END
  && p.cells.every((c) => !(c.kind === "checkout" && c.rooms.some((j) => j.arriving)) || c.end <= CHECK_IN));

function buildPlan(jobs) {
  const groups = new Map();
  for (const j of jobs) {
    const g = groupOf(j.building);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(j);
  }
  const plans = [...groups.entries()].map(([g, js]) => planGroup(g, js)).filter(Boolean);
  // every housekeeper as a list of parts (one per building)
  let people = plans.flatMap((p) => p.rows.map((r) => [{ group: p.name, cells: r.cells, load: r.load }]));
  const load = (ps) => ps.reduce((a, p, i) => a + p.load + (i ? moveMin(ps[i - 1].group, p.group) : 0), 0);
  const tier = (ps) => ps.reduce((m, p, i) => (i ? Math.max(m, nearness(ps[i - 1].group, p.group)) : m), 0);
  // combine people without a full day: the emptiest first, with the one that fits best
  for (;;) {
    const short = people.map((ps, i) => ({ ps, i, free: DAY - load(ps) })).filter((x) => x.free >= FULL_ENOUGH).sort((a, b) => b.free - a.free);
    let best = null;
    for (const a of short) for (const b of short) {
      if (a.i >= b.i || a.ps.some((p) => b.ps.some((q) => q.group === p.group))) continue;
      for (const order of [[...a.ps, ...b.ps], [...b.ps, ...a.ps]]) {
        if (load(order) > DAY || !timelineOk(timeline(order))) continue;
        const left = DAY - load(order);
        const near = tier(order); // close buildings first; further ones only if nothing closer fits
        if (!best || near < best.near || (near === best.near && left < best.left)) best = { a: a.i, b: b.i, order, left, near };
      }
    }
    if (!best) break;
    people = people.filter((_, i) => i !== best.a && i !== best.b).concat([best.order]);
  }
  // number everyone in building order; each building block lists who works there
  const order = (g) => { const i = Object.keys(PLAN_BUILDINGS).findIndex((b) => groupOf(b) === g); return i < 0 ? 99 : i; };
  people.sort((x, y) => order(x[0].group) - order(y[0].group));
  const hks = people.map((ps, i) => ({ id: i + 1, tl: timeline(ps) }));
  return plans.sort((a, b) => order(a.name) - order(b.name)).map((p) => {
    const L = p.cfg.slot, nSlots = Math.floor(DAY / L);
    const slots = Array.from({ length: nSlots }, (_, i) => ({ start: PLAN_START + i * L, label: `${pmm(PLAN_START + i * L)}–${pmm(PLAN_START + (i + 1) * L)}` }));
    const rows = hks.filter((h) => h.tl.some((part) => part.group === p.name)).map((h) => ({
      id: h.id, parts: h.tl, finish: h.tl[h.tl.length - 1].end,
      elsewhere: h.tl.filter((part) => part.group !== p.name).map((part) => part.group),
    }));
    const live = p.rows.flatMap((r) => r.cells).flatMap((c) => c.rooms.map((j) => [c.kind, j]));
    const cnt = (k) => live.filter(([kind]) => kind === k).length;
    const big = [...new Set(live.filter(([k, j]) => (k === "checkout" || k === "change") && bedrooms(j) > 1).map(([, j]) => j))].map((j) => ({ j, beds: bedrooms(j) }));
    return { name: p.name, cfg: p.cfg, slots, rows, big, empties: p.empties || [],
      counts: { co: cnt("checkout"), td: cnt("change"), mini: cnt("light"), empty: (p.empties || []).length },
      arrivals: live.filter(([k, j]) => k === "checkout" && j.arriving).length };
  });
}

if (typeof module !== "undefined") module.exports = { buildPlan, setPlanBuildings };
