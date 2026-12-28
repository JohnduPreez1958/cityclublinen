// City Club Linen — draft housekeeper plan, laid out like the manual planning sheet:
// one block per building, housekeepers down the side, time slots across the top.
// A trial only: it uses the rooms from Beds24 (Rooms today) and numbered housekeepers; nobody is allocated or messaged.

// slot = minutes for one checkout or one linen change (TD); max = checkouts per housekeeper;
// group = buildings planned together on one sheet; usual = who normally works there (shown as a hint only)
const PLAN_BUILDINGS = {
  "Albert":              { slot: 35, max: 6, sup: "Shelter & Cecilia", usual: "Solange, Lidia, Love, Olga, Lee Martha" },
  "Wex":                 { slot: 45, max: 5, sup: "Sindy & Oscar", usual: "Miss, Esperance, Rachel, Tatiana, Chance" },
  "Riverlands":          { slot: 45, max: 5, sup: "Sindy & Oscar", usual: "Jeansy" },
  "City Club":           { slot: 30, max: 7, sup: "Shanaaz", usual: "Nathalie, Carmen", group: "City Club & Harbour View" },
  "Harbour View":        { slot: 30, max: 7, sup: "Shanaaz", group: "City Club & Harbour View" },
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
const PLAN_START = 11 * 60, PLAN_END = 17 * 60; // checkouts from 11:00 (after linen removal 10:15–11:00); day ends 17:00
const EMPTY_MIN = 5;   // checking an empty room, walking included
const MINIS_PER_SLOT = 2;

const pmm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const roomSort = (a, b) => String(a.room).localeCompare(String(b.room), "en", { numeric: true });

// jobs: Rooms-today jobs for one group (kind: checkout | change | light | empty; arriving; gone)
function planGroup(name, jobs) {
  const cfg = PLAN_BUILDINGS[jobs[0]?.building] || PLAN_DEFAULT;
  const L = cfg.slot, nSlots = Math.floor((PLAN_END - PLAN_START) / L);
  const live = jobs.filter((j) => !j.gone);
  const co = live.filter((j) => j.kind === "checkout").sort((a, b) => (!!b.arriving - !!a.arriving) || roomSort(a, b));
  const td = live.filter((j) => j.kind === "change").sort(roomSort);
  const mini = live.filter((j) => j.kind === "light").sort(roomSort);
  const empty = live.filter((j) => j.kind === "empty").sort(roomSort);
  const perEmpty = Math.max(1, Math.floor(L / EMPTY_MIN));
  // cells: one slot each
  const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
  const tdCells = td.map((j) => ({ kind: "change", rooms: [j] }));
  const miniCells = chunk(mini, MINIS_PER_SLOT).map((r) => ({ kind: "light", rooms: r }));
  const emptyCells = chunk(empty, perEmpty).map((r) => ({ kind: "empty", rooms: r }));
  const total = co.length + tdCells.length + miniCells.length + emptyCells.length;
  if (!total) return null;
  let n = Math.max(1, Math.ceil(co.length / cfg.max), Math.ceil(total / nSlots));
  for (;; n++) {
    const hk = Array.from({ length: n }, () => []);
    co.forEach((j, i) => hk[i % n].push({ kind: "checkout", rooms: [j] })); // spread checkouts, arrivals first
    const least = () => hk.reduce((a, b) => (b.length < a.length ? b : a));
    for (const c of [...tdCells, ...miniCells, ...emptyCells]) least().push(c);
    if (hk.every((r) => r.length <= nSlots) || n > 40) {
      const slots = Array.from({ length: nSlots }, (_, i) => `${pmm(PLAN_START + i * L)}–${pmm(PLAN_START + (i + 1) * L)}`);
      return { name, cfg, slots, rows: hk, counts: { co: co.length, td: td.length, mini: mini.length, empty: empty.length },
        arrivals: co.filter((j) => j.arriving).length, finish: hk.map((r) => PLAN_START + r.length * L) };
    }
  }
}

function buildPlan(jobs, buildingFilter) {
  const groups = new Map();
  for (const j of jobs) {
    if (buildingFilter && j.building !== buildingFilter) continue;
    const g = (PLAN_BUILDINGS[j.building] || {}).group || j.building;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(j);
  }
  return [...groups.entries()].map(([g, js]) => planGroup(g, js)).filter(Boolean);
}

if (typeof module !== "undefined") module.exports = { buildPlan, PLAN_BUILDINGS };
