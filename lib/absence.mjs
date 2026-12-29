// City Club Linen — staff tell us they can't come in or are running late (from the staff page, /team).
// Managers see everyone's for a day (Rooms today); everyone else only their own.
import { TIME_ZONE } from "./config.mjs";

const key = (d) => `absence-${d}`;
const REASONS = ["sick", "family", "transport", "other"];
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const nowHm = () => new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const addDay = (d) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
const who = (u) => u.hkId || u.staffId || u.name;

export async function handleAbsence(req, url, method, user, { linen, json, err }) {
  const mgr = user.role === "manager", t = today(), tm = addDay(t);
  if (method === "GET") {
    const d = url.searchParams.get("date") || t;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return err("Bad date");
    const list = (await linen.getJSON(key(d))) || [];
    return json({ date: d, list: mgr ? list : list.filter((a) => a.who === who(user)) });
  }
  if (method === "POST") {
    const b = await req.json().catch(() => ({}));
    const d = String(b.date || t);
    if (d !== t && d !== tm) return err("Only for today or tomorrow");
    const list = (await linen.getJSON(key(d))) || [];
    const rest = list.filter((a) => a.who !== who(user));
    if (b.kind === "cancel") { await linen.setJSON(key(d), rest); return json({ date: d, list: [] }); }
    const kind = b.kind === "late" ? "late" : "off";
    const at = String(b.at || "");
    if (kind === "late" && !/^\d{2}:\d{2}$/.test(at)) return err("Say what time you will be there");
    const entry = {
      who: who(user), name: user.name, kind, reason: REASONS.includes(b.reason) ? b.reason : "other",
      ...(kind === "late" ? { at } : {}), note: String(b.note || "").replace(/[<>]/g, "").trim().slice(0, 200),
      sent: { day: t, hm: nowHm(), ms: Date.now() },
    };
    await linen.setJSON(key(d), [...rest, entry]);
    return json({ date: d, list: [entry] });
  }
  return err("Not found", 404);
}
