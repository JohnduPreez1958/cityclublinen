// City Club Linen — the buildings, editable by managers in Settings → Buildings (add one, or untick "Active" to stop using it;
// its history is kept). Each building also carries what the housekeeper plan needs.
import { BUILDINGS, CODES } from "./config.mjs";

// areas: which buildings are close to each other (see public/plan.js for how they link)
export const AREAS = {
  AW: "Albert & Wex",
  CC: "City Club area",
  PB: "Port View & Braemar (4 km)",
  RV: "Riverlands (4 km)",
  BX: "Bruxelles (2 km, last resort)",
  FAR: "Far away (last resort)",
};

// starting values (John, Dec 2026): slot = minutes for a checkout/TD, max = checkouts per housekeeper,
// mini = minutes for a mini clean (15 in an apartment with a kitchenette, 10 at City Club);
// linen: pillows = pillowcases per bed (4 at Bruxelles and Reserve, else 2), dailyTowels = fresh bath towels on mini days too,
// ownLaundry = issues and washes its own linen (Bruxelles), twins = rooms with 2 single beds (Braemar 6 and 7)
const START = {
  "Albert":              { slot: 35, max: 6, sup: "Shelter & Cecilia", area: "AW", usual: "Solange, Lidia, Love, Olga, Lee Martha" },
  "Wex":                 { slot: 45, max: 5, sup: "Sindy & Oscar", area: "AW", usual: "Miss, Esperance, Rachel, Tatiana, Chance" },
  "Riverlands":          { slot: 45, max: 5, sup: "Sindy & Oscar", area: "RV", usual: "Jeansy" },
  "City Club":           { slot: 30, max: 7, mini: 10, sup: "Shanaaz", area: "CC", usual: "Nathalie, Carmen", with: "Harbour View" },
  "Harbour View":        { slot: 30, max: 7, mini: 10, sup: "Shanaaz", area: "CC", with: "City Club" },
  "City Club Signature": { slot: 30, max: 7, sup: "Shanaaz", area: "CC", usual: "Dalia" },
  "Hotel Bruxelles":     { slot: 45, max: 6, sup: "", area: "BX", usual: "Neema", pillows: 4, dailyTowels: true, ownLaundry: true },
  "Port View":           { slot: 35, max: 6, sup: "Meriam/Heather", area: "PB", usual: "Neema" },
  "Braemar":             { slot: 35, max: 6, sup: "Meriam/Heather", area: "PB", twins: "6, 7" },
  "Argyle":              { slot: 30, max: 7, sup: "Sihle", area: "CC", usual: "Dalia" },
  "City Club Reserve":   { slot: 30, max: 7, sup: "Sihle", area: "CC", usual: "Apoline, Bijoux", pillows: 4, dailyTowels: true },
  "Milner":              { slot: 30, max: 7, sup: "Nadine", area: "CC", usual: "Adel" },
  "Plein":               { slot: 30, max: 7, sup: "Nadine", area: "CC", usual: "Adel" },
  "York":                { slot: 30, max: 7, sup: "Nadine", area: "CC", usual: "Bijoux" },
  "Tall Tree":           { slot: 35, max: 6, sup: "", area: "CC" },
};
// linen settings for a building that was saved before they existed
const linenDefault = (name) => { const st = START[name] || {}; return { pillows: st.pillows || 2, dailyTowels: !!st.dailyTowels, ownLaundry: !!st.ownLaundry, twins: st.twins || "" }; };
export const miniDefault = (name) => (START[name] && START[name].mini) || 15;
const autoCode = (name) => String(name).replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "BLD";

export function defaultBuildings() {
  return BUILDINGS.map((name) => ({ name, code: CODES[name] || autoCode(name), active: true, with: "", usual: "", sup: "", slot: 35, max: 6, mini: 15, area: "CC", pillows: 2, dailyTowels: false, ownLaundry: false, twins: "", ...START[name] }));
}

let cache = { at: 0, list: null };
export async function loadBuildings(linen) {
  if (cache.list && Date.now() - cache.at < 3e4) return cache.list;
  const saved = await linen.getJSON("buildings").catch(() => null);
  const list = (Array.isArray(saved?.list) && saved.list.length ? saved.list : defaultBuildings())
    .map((b) => ({ ...linenDefault(b.name), ...b, mini: b.mini || miniDefault(b.name) }));
  cache = { at: Date.now(), list };
  return list;
}
export const activeNames = (list) => list.filter((b) => b.active !== false).map((b) => b.name);

const txt = (s, n) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, lo, hi, d) => { const x = Math.round(+v); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };

// check what a manager sends; a building that was there before is never dropped, only made inactive
export function cleanBuildings(input, before) {
  const seen = new Set(), out = [];
  for (const b of Array.isArray(input) ? input : []) {
    const name = txt(b.name, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({
      name, code: txt(b.code, 4).toUpperCase().replace(/[^A-Z]/g, "") || autoCode(name), active: b.active !== false,
      slot: num(b.slot, 10, 120, 35), max: num(b.max, 1, 15, 6), mini: num(b.mini, 5, 60, miniDefault(name)), sup: txt(b.sup, 60), usual: txt(b.usual, 120),
      area: AREAS[b.area] ? b.area : "FAR", with: txt(b.with, 40),
      pillows: num(b.pillows, 1, 8, 2), dailyTowels: !!b.dailyTowels, ownLaundry: !!b.ownLaundry, twins: txt(b.twins, 120),
    });
  }
  for (const b of before) if (!seen.has(b.name.toLowerCase())) out.push({ ...b, active: false });
  return out;
}
export async function saveBuildings(linen, list) {
  await linen.setJSON("buildings", { list, at: Date.now() });
  cache = { at: Date.now(), list };
  return list;
}
