// City Club Linen — staff logins with PINs (same system as the maintenance app, but its own list).
import crypto from "node:crypto";

// Used ONLY until STAFF_PINS is set in Netlify. The app shows a warning while these are active.
const DEMO_USERS = [
  { pin: "1111", name: "Manager", role: "manager" },
  { pin: "2222", name: "Laundry", role: "laundry" },
];
export const ROLES = ["manager", "laundry", "housekeeper"];
const MAX_TRIES = 5;
const LOCK_MINUTES = 15;

const roleOf = (r) => (String(r || "").toLowerCase().startsWith("manager") || String(r || "").toLowerCase().startsWith("supervisor") ? "manager" : "laundry");

// STAFF_PINS accepts JSON [{"name":"…","role":"manager","pin":"1234"}] or a spreadsheet list Name,Role,PIN
// (also when a one-line box has squashed the line breaks).
function parseStaffPins(raw) {
  let t = String(raw).replace(/[“”″]/g, '"').replace(/[‘’]/g, "'").replace(/ /g, " ").trim();
  t = t.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/, "").trim();
  const a = t.indexOf("["), b = t.lastIndexOf("]");
  if (a >= 0 && b > a) {
    const list = JSON.parse(t.slice(a, b + 1));
    if (Array.isArray(list)) return list.map((u) => ({ ...u, role: roleOf(u.role) }));
  }
  const flat = t.replace(/^\s*name\s*,\s*role\s*,\s*pin\s*/i, "");
  const re = /([A-Za-z][A-Za-z' .-]*?)\s*,\s*("[^"]*"|[A-Za-z][^,"]*?)\s*,\s*(\d{4,8})(?!\d)/g;
  const found = [];
  for (let m; (m = re.exec(flat)); ) found.push({ pin: m[3], name: m[1].trim(), role: roleOf(m[2].replace(/"/g, "").trim()) });
  if (found.length) return found;
  throw new Error("bad");
}

export function loadUsers(env) {
  if (!env.STAFF_PINS) return { list: DEMO_USERS, demo: true };
  try {
    const ok = parseStaffPins(env.STAFF_PINS).filter((u) => u && u.pin && u.name).map((u) => ({ ...u, pin: String(u.pin).trim() }));
    if (!ok.length) throw new Error("empty");
    return { list: ok, demo: false };
  } catch {
    return { list: [], demo: false, error: "STAFF_PINS setting is not valid — in Netlify, check the list" };
  }
}

export const pinHash = (pin) => crypto.createHash("sha256").update("ccl-pin:" + String(pin)).digest("hex");
export const personKey = (name) => String(name).trim().toLowerCase();
export async function loadOwnPins(settings) { return (await settings.getJSON("ownpins")) || {}; }
// own PINs are filed under the person: staff by name, housekeepers by "hk:" + their id
export const userKey = (u) => (u.hkId ? "hk:" + u.hkId : personKey(u.name));
// managers and laundry staff added in the app (Settings → Staff logins), on top of the STAFF_PINS list
export async function loadAddedStaff(settings) { return (await settings.getJSON("staff")) || []; }
// a login is checked on every request: someone removed in the app is out at once
export async function currentUser(token, { env, settings }) {
  const u = verify(token, env);
  if (!u || !u.staffId) return u;
  const s = (await loadAddedStaff(settings)).find((x) => x.id === u.staffId);
  return s ? { ...u, name: s.name, role: s.role } : null;
}
// a free 4-digit starting PIN: not anyone's starting PIN, not anyone's own PIN, not easy to guess
export function freePin(taken, own) {
  const hashes = new Set(Object.values(own).map((v) => v.hash));
  let pin;
  do pin = String(1000 + crypto.randomInt(9000)); while (taken.has(pin) || hashes.has(pinHash(pin)) || weakPin(pin));
  return pin;
}
// everyone who can log in: staff from STAFF_PINS, staff added in the app, and housekeepers whose login a manager created
async function everyone(env, extraUsers) {
  const us = loadUsers(env);
  const staff = us.list.map((u) => ({ ...u, key: personKey(u.name) }));
  const extra = extraUsers ? await extraUsers() : [];
  return { ...us, all: [...staff, ...extra.map((u) => ({ ...u, key: userKey(u) }))] };
}
export const weakPin = (p) => /^(\d)\1+$/.test(p) || "0123456789".includes(p) || "9876543210".includes(p);

const secret = (env) => env.SESSION_SECRET || crypto.createHash("sha256").update("ccl:" + (env.STAFF_PINS || "demo")).digest("hex");
const b64u = (s) => Buffer.from(s).toString("base64url");
function sign(payload, env) {
  const body = b64u(JSON.stringify(payload));
  return body + "." + crypto.createHmac("sha256", secret(env)).update(body).digest("base64url");
}
export function verify(token, env) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const expected = crypto.createHmac("sha256", secret(env)).update(body).digest("base64url");
  if (!mac || mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function login(req, { settings, env, json, err, extraUsers }) {
  const { pin } = await req.json().catch(() => ({}));
  const users = await everyone(env, extraUsers);
  if (users.error) return err(users.error, 500);
  const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const failKey = "fail" + crypto.createHash("sha256").update(ip).digest("hex").slice(0, 24);
  const now = Date.now();
  let fails = (await settings.getJSON(failKey)) || { count: 0, last: 0, until: 0 };
  if (fails.until > now) {
    const mins = Math.ceil((fails.until - now) / 60000);
    return err(`Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, 429);
  }
  if (now - fails.last > LOCK_MINUTES * 60000) fails = { count: 0, last: 0, until: 0 };
  const own = users.demo ? {} : await loadOwnPins(settings);
  const h = pinHash(String(pin || ""));
  let u = users.all.find((x) => own[x.key]?.hash === h);
  let starting = false;
  if (!u) { u = users.all.find((x) => !own[x.key] && x.pin && String(x.pin) === String(pin || "")); starting = !!u; }
  if (!u) {
    fails.count++; fails.last = now;
    if (fails.count >= MAX_TRIES) fails.until = now + LOCK_MINUTES * 60000;
    await settings.setJSON(failKey, fails);
    await sleep(800);
    const left = MAX_TRIES - fails.count;
    return err(left > 0 ? `Wrong PIN — ${left} tr${left === 1 ? "y" : "ies"} left` : `Wrong PIN. Locked for ${LOCK_MINUTES} minutes.`, 401);
  }
  if (fails.count) await settings.setJSON(failKey, { count: 0, last: 0, until: 0 });
  const user = { name: u.name, role: u.role, ...(u.hkId ? { hkId: u.hkId } : {}), ...(u.staffId ? { staffId: u.staffId } : {}) };
  const token = sign({ ...user, exp: Date.now() + 30 * 24 * 3600 * 1000 }, env);
  return json({ token, user, demo: users.demo, mustSetPin: starting && (!users.demo || !!u.hkId) });
}

export async function myPin(req, user, { settings, env, json, err, extraUsers }) {
  const us = await everyone(env, extraUsers);
  if (us.demo && !user.hkId) return err("Own PINs can be set once the staff PIN list is in Netlify");
  const me = us.all.find((x) => x.key === userKey(user));
  if (!me) return err("You are not on the staff list any more", 403);
  const b = await req.json().catch(() => ({}));
  const pin = String(b.pin || "").trim();
  if (!/^\d{4,8}$/.test(pin)) return err("Your PIN must be 4 to 8 numbers");
  if (weakPin(pin)) return err("That PIN is too easy to guess — choose another");
  const own = await loadOwnPins(settings);
  const h = pinHash(pin);
  if (us.all.some((x) => x.pin && String(x.pin) === pin) || Object.entries(own).some(([k, v]) => k !== me.key && v.hash === h))
    return err("That PIN can't be used — choose another");
  own[me.key] = { hash: h, at: Date.now() };
  await settings.setJSON("ownpins", own);
  return json({ ok: true });
}

export async function pins(req, method, parts, user, { settings, env, json, err, extraUsers }) {
  if (user.role !== "manager") return err("Only a manager can see this", 403);
  const us = loadUsers(env);
  const own = us.demo ? {} : await loadOwnPins(settings);
  const added = us.demo ? [] : await loadAddedStaff(settings);
  if (method === "GET")
    return json({ demo: us.demo, people: [
      ...us.list.map((x) => ({ name: x.name, role: x.role, ownSet: !!own[personKey(x.name)] })),
      ...added.map((x) => { const ownSet = !!own[personKey(x.name)]; return { id: x.id, name: x.name, role: x.role, ownSet, addedBy: x.addedBy, addedAt: x.addedAt, ...(ownSet ? {} : { pin: x.pin }) }; }),
    ] });
  const takenPins = async () => new Set((await everyone(env, extraUsers)).all.map((x) => String(x.pin)));
  if (method === "POST" && (parts[1] === "add" || parts[1] === "remove") && us.demo) return err("Available once the staff PIN list is in Netlify");
  // add a manager or laundry person: the app gives a starting PIN, they choose their own after the first login
  if (method === "POST" && parts[1] === "add") {
    if (us.error) return err(us.error, 500);
    const b = await req.json().catch(() => ({}));
    const name = String(b.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (name.length < 2) return err("Type the person's name");
    if (b.role !== "manager" && b.role !== "laundry") return err("Choose manager or laundry");
    const k = personKey(name);
    if ([...us.list, ...added].some((x) => personKey(x.name) === k)) return err(`${name} is already on the staff list — add a surname or initial if this is someone else`);
    if (own[k]) { delete own[k]; await settings.setJSON("ownpins", own); } // left over from someone with this name who left
    const person = { id: "u" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex"), name, role: b.role, pin: freePin(await takenPins(), own), addedBy: user.name, addedAt: Date.now() };
    await settings.setJSON("staff", [...added, person]);
    return json({ person });
  }
  if (method === "POST" && parts[1] === "remove") {
    const b = await req.json().catch(() => ({}));
    const p = added.find((x) => x.id === b.id);
    if (!p) return err("Only people added in the app can be removed here");
    if (user.staffId === p.id) return err("You can't remove your own login — ask another manager");
    await settings.setJSON("staff", added.filter((x) => x !== p));
    if (own[personKey(p.name)]) { delete own[personKey(p.name)]; await settings.setJSON("ownpins", own); }
    return json({ ok: true });
  }
  if (method === "POST" && parts[1] === "reset") {
    const b = await req.json().catch(() => ({}));
    const k = b.key && String(b.key).startsWith("hk:") ? String(b.key) : personKey(b.name || "");
    if (!own[k]) return err("That person is already on their starting PIN");
    // someone added in the app gets a new starting PIN; the others go back to the one in STAFF_PINS
    const p = added.find((x) => personKey(x.name) === k);
    if (p) { p.pin = freePin(await takenPins(), own); await settings.setJSON("staff", added); }
    delete own[k];
    await settings.setJSON("ownpins", own);
    return json({ ok: true, ...(p ? { pin: p.pin } : {}) });
  }
  return err("Not found", 404);
}
