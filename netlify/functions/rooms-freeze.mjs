// Runs every day at 12:00 Cape Town time (10:00 UTC): fixes tomorrow's room list from Beds24.
// (If this ever misses, the list is fixed the first time someone opens it after 12:00.)
import { getStore } from "@netlify/blobs";
import { freezeDay } from "../../lib/rooms.mjs";
import { TIME_ZONE } from "../../lib/config.mjs";

export default async () => {
  const s = getStore({ name: "linen-sheets", consistency: "strong" });
  const linen = { getJSON: (k) => s.get(k, { type: "json" }), setJSON: (k, v) => s.setJSON(k, v) };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  try {
    const list = await freezeDay(tomorrow, process.env, linen);
    console.log(`Room list for ${tomorrow} fixed: ${list.jobs.length} jobs`);
  } catch (e) { console.error("Could not fix tomorrow's room list:", e.message); }
};

export const config = { schedule: "0 10 * * *" };
