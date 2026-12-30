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
  "Hotel Bruxelles":     { slot: 45, max: 6, sup: "", usual: "Neema", pillows: 4, dailyTowels: true, ownLaundry: true },
  "Port View":           { slot: 35, max: 6, sup: "Meriam/Heather", usual: "Neema" },
  "Braemar":             { slot: 35, max: 6, sup: "Meriam/Heather", twins: "6, 7" },
  "Argyle":              { slot: 30, max: 7, sup: "Sihle", usual: "Dalia" },
  "City Club Reserve":   { slot: 30, max: 7, sup: "Sihle", usual: "Apoline, Bijoux", pillows: 4, dailyTowels: true },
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
    PLAN_BUILDINGS[b.name] = { slot: +b.slot || 35, max: +b.max || 6, mini: +b.mini || MINI_MIN, sup: b.sup || "", usual: b.usual || "",
      pillows: +b.pillows || 2, dailyTowels: !!b.dailyTowels, ownLaundry: !!b.ownLaundry, twins: b.twins || "", ...(g !== b.name ? { group: g } : {}) };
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
    // then TD, then minis: whoever finishes first takes the next one, so no mini starts while a TD is still waiting
    // and nobody does minis while someone else still has TDs. How many each gets is worked out that way; then each
    // person gets that many rooms next to each other (the first person the lowest rooms, as with her checkouts).
    for (const pool of [tdCells, miniCells]) {
      if (!ok || !pool.length) continue;
      const loads = rows.map((r) => r.load), count = rows.map(() => 0);
      for (const c of pool) {
        const i = loads.indexOf(Math.min(...loads));
        if (loads[i] + c.min > DAY) { ok = false; break; }
        loads[i] += c.min; count[i]++;
      }
      if (!ok) break;
      let at = 0;
      rows.forEach((r, i) => { for (const c of pool.slice(at, at + count[i])) { r.cells.push(c); r.load += c.min; } at += count[i]; });
      if (rows.some((r) => r.load > DAY)) ok = false; // a 2-bed in someone's run can tip her over: try one more person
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
// and her day keeps the order: checkouts, then TD, then minis (no minis in one building before checkouts in the next)
const KIND_ORDER = { checkout: 0, change: 1, light: 2, empty: 3 };
const kindsInOrder = (tl) => { let m = 0; for (const p of tl) for (const c of p.cells) { const k = KIND_ORDER[c.kind] ?? 0; if (k < m) return false; m = k; } return true; };
const timelineOk = (tl) => kindsInOrder(tl) && tl.every((p, i) => (i === 0 || p.leave <= LATEST_MOVE) && p.end <= PLAN_END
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
  // someone who came over from another building arrives later: if she still has TDs while a colleague in that building
  // has started minis, they swap (she takes the minis, the colleague the TD), so TDs are done before minis
  for (let guard = 0; guard < 200; guard++) {
    let best = null;
    const tls = people.map((ps) => timeline(ps));
    tls.forEach((ta, a) => ta.forEach((pa, ia) => pa.cells.forEach((ca, xa) => {
      if (ca.kind !== "light") return;
      tls.forEach((tb, b) => { if (b === a) return; tb.forEach((pb, ib) => { if (pb.group !== pa.group) return; pb.cells.forEach((cb, xb) => {
        if (cb.kind === "change" && cb.start > ca.start && (!best || cb.start - ca.start > best.gap)) best = { a, ia, xa, b, ib, xb, gap: cb.start - ca.start };
      }); }); });
    })));
    if (!best) break;
    const next = people.map((ps) => ps.map((p) => ({ ...p, cells: p.cells.slice() })));
    const A = next[best.a][best.ia], B = next[best.b][best.ib], m = A.cells[best.xa], t = B.cells[best.xb];
    A.cells[best.xa] = t; A.load += t.min - m.min; B.cells[best.xb] = m; B.load += m.min - t.min;
    // keep each part in order: checkouts, TD, minis
    for (const P of [A, B]) P.cells.sort((x, y) => (KIND_ORDER[x.kind] ?? 0) - (KIND_ORDER[y.kind] ?? 0));
    if (![next[best.a], next[best.b]].every((ps) => load(ps) <= DAY && timelineOk(timeline(ps)))) break;
    people = next;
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

// ---------- names on the plan: each row gets the best person who is working that day and may work in all its buildings.
// permanent first, then semi-permanent, then extra; within that, someone whose first building is this one;
// the hardest rows to fill (e.g. two buildings, or a building few may work in) are filled first. Nobody left → "Temp needed".
function assignNames(plans, staff) {
  const names = new Map();
  if (!staff || !staff.working || !(staff.working.length + staff.off.length)) return names; // no list uploaded yet: numbered
  const rows = new Map();
  for (const p of plans) for (const r of p.rows) if (!rows.has(r.id)) rows.set(r.id, r);
  const need = (r) => [...new Set(r.parts.flatMap((pt) => pt.group.split(" & ")))];
  const rank = (t) => ({ perm: 0, semi: 1, extra: 2 })[t] ?? 3;
  const okFor = (s, bs) => bs.every((b) => (s.buildings || []).includes(b) && !(s.notAt || []).includes(b));
  const free = staff.working.map((s, i) => ({ ...s, i }));
  const todo = [...rows.values()].map((r) => ({ r, bs: need(r) }))
    .map((x) => ({ ...x, n: free.filter((s) => okFor(s, x.bs)).length }))
    .sort((a, b) => a.n - b.n || a.r.id - b.r.id);
  for (const { r, bs } of todo) {
    // preferred building: someone who prefers this building first; someone kept for another building last
    const pref = (x) => { const p = x.prefer || []; return bs.some((b) => p.includes(b)) ? 0 : p.length ? 2 : 1; };
    const c = free.filter((s) => okFor(s, bs)).sort((a, b) => rank(a.tier) - rank(b.tier) || pref(a) - pref(b)
      || (a.buildings.indexOf(bs[0]) === 0 ? 0 : 1) - (b.buildings.indexOf(bs[0]) === 0 ? 0 : 1) || a.i - b.i)[0];
    if (!c) { names.set(r.id, null); continue; }
    free.splice(free.indexOf(c), 1);
    names.set(r.id, c);
  }
  names.spare = free; // working that day but not needed on the plan
  return names;
}
function whoHtml(names, id, esc) {
  if (!names.size) return `Housekeeper ${id}`;
  const s = names.get(id);
  if (!s) return `<span class="pl-temp">Temp needed</span>`;
  return `${esc(s.name)}${s.late ? ` <span class="pl-arr" title="Will be late (staff page)">late, ${esc(s.late)}</span>` : ""}`;
}

// ---------- one housekeeper's own day (shown in the sign-in app after she signs in)
function renderMyPlanHTML(d, myName) {
  const esc = planEsc, hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  setPlanBuildings(d.buildingInfo);
  const all = buildPlan(d.jobs), names = assignNames(all, d.staff);
  let id = null;
  for (const [k, v] of names) if (v && v.name === myName) id = k;
  if (id === null) return `<p class="mu">You are not on today's housekeeping plan. Ask your supervisor where to work.</p>`;
  const parts = new Map();
  for (const p of all) for (const r of p.rows) if (r.id === id) for (const pt of r.parts) parts.set(pt.group + "@" + pt.start, pt);
  const list = [...parts.values()].sort((a, b) => a.start - b.start);
  const what = { checkout: "Checkout", change: "TD – change the linen", light: "Mini", empty: "Check empty room" };
  const out = list.map((pt) => `<div class="mp-b"><b>${esc(pt.group)}</b> <span class="mu">from ${hm(pt.start)}</span></div><ul class="mp">${pt.cells.map((c) =>
    `<li><span class="mp-t">${hm(c.start)}</span> <b>${esc(c.rooms.map((j) => j.room).join(", "))}</b> · ${what[c.kind] || c.kind}${c.rooms.some((j) => j.arriving) ? ` <span class="mp-arr">guest arriving – first</span>` : ""}</li>`).join("")}</ul>`).join("");
  const end = Math.max(...list.map((pt) => pt.end ?? (pt.cells.length ? pt.cells[pt.cells.length - 1].end : pt.start)));
  return `${out}<p class="mu">Finished about ${hm(end)}.${end <= PLAN_END - FULL_ENOUGH ? " Then ask your supervisor for more work." : ""} Your supervisor may change the plan.</p>`;
}

const planEsc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const planDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
// ---------- drawing the plan (used by the linen app and by the staff page /team)
function renderPlanHTML(d, { building = "", buildingInfo = null, intro = true } = {}) {
  const esc = planEsc, longDay = planDay;
  setPlanBuildings(buildingInfo);
  const all = buildPlan(d.jobs);
  const names = assignNames(all, d.staff);
  const plans = building ? all.filter((p) => p.name === building || p.name.split(" & ").includes(building)) : all;
  if (!plans.length) return `<div class="empty">No rooms found in Beds24 for this day.</div>`;
  const shortB = (g) => ({ "City Club Signature": "Signature", "City Club Reserve": "Reserve", "Hotel Bruxelles": "Bruxelles" })[g] || g;
  const label = (c, multi) => {
    const nm = (j) => (multi && j.building !== multi ? (CODES_SHORT[j.building] || j.building) + " " : "") + shortRoom(j);
    const rs = c.rooms.map(nm).join(" ");
    return c.kind === "checkout" ? rs : c.kind === "change" ? rs + " TD" : c.kind === "light" ? `M ${rs} (${c.rooms.length > 1 ? c.rooms.length + " × " : ""}${Math.round(c.min / c.rooms.length)} min)` : "E " + rs;
  };
  const tags = (cs) => (cs.some((c) => c.rooms.some((j) => j.arriving)) ? ` <span class="pl-arr" title="Guest arriving — ready by ${esc(d.checkIn)}">arr</span>` : "")
    + (cs.some((c) => c.rooms.some((j) => j.added)) ? ` <span class="pl-new" title="New after ${esc(d.cutoff)}">new</span>` : "");
  const total = all.reduce((a, p) => a + p.rows.filter((r) => r.parts[0].group === p.name).length, 0);
  return `${intro ? `<div class="warnline info noprint">${names.size ? `A trial plan from Beds24 with names: permanent staff first, then semi-permanent, then extra — only in buildings each may work in, leaving out anyone off, on leave or who reported not coming in. Nobody is messaged.` : `A trial plan from Beds24, to check the room split and timing. Housekeepers are numbered — nobody is allocated or messaged.`}
      Each person gets checkouts first (guest arriving = <span class="pl-arr">arr</span>, done first), then <b>TD</b> (shared so all TDs are done before anyone starts minis), then <b>M</b> minis (15 min each, 10 at City Club — as set per building). Empty rooms are on the <b>supervisor's</b> line.
      Someone without a full day in one building is combined with another building, moving no later than 14:30. <b>${total} housekeepers</b> in all.</div>${staffNote(names, d.staff, esc)}` : ""}
    <div class="pl-key noprint"><span class="pl-checkout">checkout</span><span class="pl-change">TD</span><span class="pl-light">mini</span><span class="pl-empty">empty rooms (supervisor)</span><span class="pl-away">other building</span></div>
    ${plans.map((p) => {
      const L = p.cfg.slot, cols = p.slots.length;
      const multi = p.name.includes(" & ") ? p.name.split(" & ")[0] : null;
      const rowHtml = (r) => {
        const first = r.parts[0], here = first.group === p.name;
        const prep = here ? `<td class="pl-prep">common area</td><td class="pl-prep">linen removal</td>` : `<td class="pl-away" colspan="2">at ${esc(shortB(first.group))}</td>`;
        let skip = 0;
        const tds = p.slots.map((sl, si) => {
          if (skip > 0) { skip--; return ""; }
          const part = r.parts.find((pt) => sl.start + L > pt.start && sl.start < pt.end) || null;
          if (!part) return `<td></td>`;
          if (part.group !== p.name) return sl.start <= part.start && part.start < sl.start + L || (sl.start === p.slots[0].start && part.start <= sl.start)
            ? `<td class="pl-away">${part.start > PLAN_START ? "→ " : ""}${esc(shortB(part.group))}</td>` : `<td class="pl-away"></td>`;
          const cs = part.cells.filter((c) => c.start >= sl.start && c.start < sl.start + L);
          if (!cs.length) return sl.start < part.start && part.start < sl.start + L ? `<td class="pl-away">walk</td>` : `<td></td>`;
          // a 2-bed (two slots long) spans two columns, like on the sheet
          const span = cs.length === 1 ? Math.min(Math.round(cs[0].min / L), p.slots.length - si) : 1;
          if (span > 1) skip = span - 1;
          const beds = cs.length === 1 && cs[0].min > L && cs[0].kind !== "empty" ? ` <small>(${Math.round(cs[0].min / L)} bed)</small>` : "";
          return `<td class="pl-${cs[0].kind}"${span > 1 ? ` colspan="${span}"` : ""}>${esc(cs.map((c) => label(c, multi)).join(" · "))}${beds}${tags(cs)}</td>`;
        }).join("");
        const note = (r.elsewhere.length ? ` <small class="muted">+ ${esc(r.elsewhere.map(shortB).join(", "))}</small>` : "")
          + (PLAN_END - r.finish >= FULL_ENOUGH ? `<br><span class="pl-free">free from ${pmm(r.finish)} – ask the supervisor</span>` : "");
        return `<tr><th>${whoHtml(names, r.id, esc)}${note}</th>${prep}${tds}</tr>`;
      };
      const mine = p.rows.filter((r) => r.parts[0].group === p.name).length;
      return `<section class="card pl-b"><div class="tablewrap"><table class="pl">
        <thead><tr><th class="pl-name">${esc(p.name)}<br><small>${esc(longDay(d.date))}</small></th><th>9–10</th><th>10:15–11</th>
          <th colspan="${cols}" class="pl-goal">${p.cfg.max} checkouts · 1 TD per slot · minis ${p.cfg.mini || 15} min · ${L} min slots</th></tr>
          <tr><th>CLEANERS:</th><th></th><th></th>${p.slots.map((s) => `<th>${s.label}</th>`).join("")}</tr></thead>
        <tbody>${p.rows.map(rowHtml).join("")}
          <tr class="pl-sup"><th>SUPERVISOR</th><td colspan="2"><b>${esc(p.cfg.sup || "—")}</b></td>
            <td colspan="${cols}" class="${p.empties.length ? "pl-empty" : ""}">${p.empties.length ? `Empty rooms to check: ${esc(p.empties.map(shortRoom).join(", "))}${tags(p.empties.map((j) => ({ rooms: [j] })))}` : ""}</td></tr></tbody></table></div>
        <p class="muted small-note">${p.counts.co} checkouts${p.arrivals ? ` (${p.arrivals} with a guest arriving)` : ""} · ${p.counts.td} TD · ${p.counts.mini} minis · ${p.counts.empty} empty rooms
          ${p.big.length ? `<br>2-bed (2 slots): ${esc(p.big.map(({ j, beds }) => shortRoom(j) + (beds > 2 ? ` (${beds} bed)` : "")).join(", "))}` : ""}
          → ${p.rows.length} housekeeper${p.rows.length === 1 ? "" : "s"} here${p.rows.length > mine ? ` (${p.rows.length - mine} coming from another building)` : ""}, finishing ${p.rows.map((r) => pmm(r.finish)).join(", ")}${p.cfg.usual ? ` · usually: ${esc(p.cfg.usual)}` : ""}</p></section>`;
    }).join("")}
    <p class="muted small-note">Moves go to a nearby building first (Albert–Wex, Port View–Braemar, City Club area; City Club area and Albert/Wex linked if needed, Riverlands and Port View/Braemar to them if needed), Bruxelles only as a last resort; 5–30 min allowed for the walk or drive. A 2-bed checkout or TD takes two slots: from the Beds24 room type, and at Albert all the 200s except 217.</p>`;
}
function staffNote(names, staff, esc) {
  if (!staff) return "";
  const temps = [...names.values()].filter((v) => v === null).length;
  const spare = (names.spare || []).filter((s) => s.tier !== "extra");
  return `<div class="warnline ${temps ? "amber" : "ok"} noprint">${temps ? `<b>${temps} temp${temps === 1 ? "" : "s"} needed</b> — nobody else working that day may work in those buildings. ` : ""}`
    + `${spare.length ? `Working but not on the plan: ${esc(spare.map((s) => s.name).join(", "))}. ` : ""}`
    + `${staff.off.some((o) => o.work) ? `Other work today: ${esc(staff.off.filter((o) => o.work).map((o) => `${o.name} – ${o.work}`).join(", "))}. ` : ""}`
    + `${staff.off.some((o) => !o.work) ? `<details><summary>Off: ${staff.off.filter((o) => !o.work).length}</summary>${esc(staff.off.filter((o) => !o.work).map((o) => `${o.name} (${o.why})`).join(" · "))}</details>` : ""}</div>`;
}
const CODES_SHORT = { "Harbour View": "HV", "City Club": "CC" };
// Beds24 room names often start with the building ("Albert 308", "WEX 522"): the sheet only needs the number
const shortRoom = (j) => {
  const r = String(j.room || ""), words = [j.building, ...String(j.building || "").split(" ")].filter((w) => w && w.length > 2);
  for (const w of words.sort((a, b) => b.length - a.length)) if (r.toLowerCase().startsWith(w.toLowerCase() + " ")) return r.slice(w.length + 1).trim() || r;
  return r;
};

// ---------- linen needed (what the laundry must have ready for each cleaner and each building)
// per bed at a checkout or TD: 1 sheet, 1 cover, 2 pillowcases (4 where the building says so, e.g. Bruxelles and Reserve),
// 2 bath towels; on a mini day only buildings with fresh towels every day get bath towels (2 per bed).
// beds: studio/1-bed 1, 2-bed 2; a room with 2 single beds (e.g. Braemar 6 and 7) counts 2. No hand towels; bath mats are not cloth.
const LINEN_ITEMS = [["sheets", "Sheets"], ["covers", "Covers"], ["pillow", "Pillowcases"], ["towels", "Bath towels"]];
const twinRoom = (j) => {
  const list = String(pcfg(j.building).twins || "").split(/[,;\s]+/).filter(Boolean).map((x) => x.toLowerCase());
  const r = String(j.room || "").toLowerCase(), no = roomNo(j);
  return list.some((t) => t === r || r.endsWith(" " + t) || (no != null && String(no) === t));
};
const bedsIn = (j) => Math.max(bedrooms(j), twinRoom(j) ? 2 : 1);
function linenFor(kind, j) {
  const c = pcfg(j.building), b = bedsIn(j), z = { sheets: 0, covers: 0, pillow: 0, towels: 0 };
  if (kind === "checkout" || kind === "change") return { sheets: b, covers: b, pillow: b * (+c.pillows || 2), towels: b * 2 };
  if (kind === "light" && c.dailyTowels) return { ...z, towels: b * 2 };
  return z;
}
const addLinen = (a, b) => { for (const [k] of LINEN_ITEMS) a[k] = (a[k] || 0) + (b[k] || 0); return a; };
const zeroLinen = () => ({ sheets: 0, covers: 0, pillow: 0, towels: 0 });

function renderLinenHTML(d, { building = "", buildingInfo = null } = {}) {
  const esc = planEsc;
  setPlanBuildings(buildingInfo);
  const plans = buildPlan(d.jobs);
  const names = assignNames(plans, d.staff);
  // every cleaner once (she can appear in two buildings' blocks), with her linen per building
  const people = new Map();
  for (const p of plans) for (const r of p.rows) if (!people.has(r.id)) {
    const per = new Map();
    for (const part of r.parts) for (const c of part.cells) for (const j of c.rooms) {
      if (!per.has(j.building)) per.set(j.building, zeroLinen());
      addLinen(per.get(j.building), linenFor(c.kind, j));
    }
    people.set(r.id, per);
  }
  const byB = new Map();
  for (const per of people.values()) for (const [b, l] of per) { if (!byB.has(b)) byB.set(b, zeroLinen()); addLinen(byB.get(b), l); }
  const order = (b) => { const i = Object.keys(PLAN_BUILDINGS).indexOf(b); return i < 0 ? 99 : i; };
  const bNames = [...byB.keys()].filter((b) => !building || b === building).sort((a, b) => order(a) - order(b));
  const own = (b) => !!pcfg(b).ownLaundry;
  const nums = (l) => LINEN_ITEMS.map(([k]) => `<td class="num">${l[k] || ""}</td>`).join("");
  const head = (first) => `<thead><tr><th>${first}</th>${LINEN_ITEMS.map(([, n]) => `<th class="num">${n}</th>`).join("")}</tr></thead>`;
  // per cleaner
  const pRows = [...people.entries()].filter(([, per]) => !building || per.has(building)).map(([id, per]) => {
    const bs = [...per.keys()].sort((a, b) => order(a) - order(b));
    const tot = bs.reduce((a, b) => addLinen(a, per.get(b)), zeroLinen());
    if (bs.length === 1) return `<tr><th>${whoHtml(names, id, esc)}</th><td>${esc(bs[0])}${own(bs[0]) ? " <small>(own laundry)</small>" : ""}</td>${nums(tot)}</tr>`;
    return bs.map((b, i) => `<tr><th>${i ? "" : whoHtml(names, id, esc)}</th><td>${esc(b)}${own(b) ? " <small>(own laundry)</small>" : ""}</td>${nums(per.get(b))}</tr>`).join("")
      + `<tr class="ln-sub"><th></th><td>Her total (${bs.length} buildings)</td>${nums(tot)}</tr>`;
  }).join("");
  const main = bNames.filter((b) => !own(b)).reduce((a, b) => addLinen(a, byB.get(b)), zeroLinen());
  const bRows = bNames.filter((b) => !own(b)).map((b) => `<tr><th>${esc(b)}</th>${nums(byB.get(b))}</tr>`).join("");
  const ownRows = bNames.filter(own).map((b) => `<tr class="ln-own"><th>${esc(b)} <small>— issues and washes its own linen</small></th>${nums(byB.get(b))}</tr>`).join("");
  if (!bNames.length) return `<div class="empty">No linen needed for this day.</div>`;
  return `<div class="warnline info noprint">Linen the laundry must have ready, from the plan: per bed at a checkout or TD 1 sheet, 1 cover, 2 pillowcases (4 at Bruxelles and Reserve) and 2 bath towels;
      fresh bath towels on mini days too at Bruxelles and Reserve. A cleaner working in two buildings shows both, so her total is not one building's.</div>
    <section class="card"><h3 style="margin-top:0">Per building</h3><div class="tablewrap"><table class="lntable">${head("Building")}<tbody>${bRows}
      ${bRows ? `<tr class="ln-total"><th>Main laundry total${bNames.some(own) || Object.keys(PLAN_BUILDINGS).some(own) ? " (all buildings except " + esc(Object.keys(PLAN_BUILDINGS).filter(own).join(", ")) + ")" : ""}</th>${nums(main)}</tr>` : ""}
      ${ownRows}</tbody></table></div></section>
    <section class="card"><h3 style="margin-top:0">Per cleaner</h3><div class="tablewrap"><table class="lntable"><thead><tr><th>Cleaner</th><th>Building</th>${LINEN_ITEMS.map(([, n]) => `<th class="num">${n}</th>`).join("")}</tr></thead>
      <tbody>${pRows}</tbody></table></div>
      <p class="muted small-note">Rooms with 2 single beds (${esc(Object.entries(PLAN_BUILDINGS).filter(([, c]) => c.twins).map(([b, c]) => b + " " + c.twins).join("; ") || "none")}) count as 2 beds — single sheets and covers.</p></section>`;
}

if (typeof module !== "undefined") module.exports = { buildPlan, setPlanBuildings, assignNames, renderMyPlanHTML };
