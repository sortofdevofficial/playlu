// Playlu account server for Wispbyte. Node 22.5+ (node:sqlite), express only.
// Data: playlu.db (SQLite). Profile pictures are saved as data URLs in users.p.
// Short names:
//   users(i=id, u=username, e=email, h=password hash, p=picture data URL, j=first time at Playlu, l=last login/seen at Playlu, o=online now 1 or offline 0, b=pixel balance)
//   games: fixed in code, game 1 = Bonkly (GAMES), character 1 = Calcium (CHARS)
//   game1(u=user id, p=total Bonkly playtime, s=best time, j=first time in Bonkly, l=last time in Bonkly,
//         k1=kills with character 1 (Calcium), p1=playtime with character 1)
//   dev(i=row, id=user id, d=device, ip=ip address, k=browser device key, t=time)  -> signed-in devices
//   pending(e=email, h=password hash, c=code, x=expires, s=sent, n=tries)
// Gmail addresses are saved without "@gmail.com" and get it back in code when read.
// There are no login tokens and no server secret. A device is known by its IP address
// and a random browser key made in the page and kept in localStorage (x-dev header).
// If this IP and this browser key are saved in dev for a user, the page loads that user.
// Two browsers on the same IP have different keys, so they do not share a login.
const express = require("express");
const { randomBytes, randomInt, scryptSync, timingSafeEqual } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");

// Also read keys from .env next to this file (KEY=value per line), for hosts with no env panel.
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    const k = line.slice(0, i).trim();
    if (i > 0 && !/^#/.test(k) && process.env[k] === undefined) process.env[k] = line.slice(i + 1).trim();
  }
} catch {}

const DB_FILE = path.join(__dirname, "playlu.db");
const db = new DatabaseSync(DB_FILE);
const GAMES = { 1: "Bonkly" };
const CHARS = { 1: "Calcium" };
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    i INTEGER PRIMARY KEY AUTOINCREMENT,
    u TEXT NOT NULL DEFAULT '',
    e TEXT NOT NULL UNIQUE,
    h TEXT NOT NULL,
    p TEXT NOT NULL DEFAULT '',
    j INTEGER NOT NULL DEFAULT 0,
    l INTEGER NOT NULL DEFAULT 0,
    o INTEGER NOT NULL DEFAULT 0,
    b INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS dev (
    i INTEGER PRIMARY KEY AUTOINCREMENT,
    id INTEGER NOT NULL,
    d TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    k TEXT NOT NULL DEFAULT '',
    t INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pending (
    e TEXT PRIMARY KEY,
    h TEXT NOT NULL,
    c TEXT NOT NULL,
    x INTEGER NOT NULL,
    s INTEGER NOT NULL,
    n INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS game1 (
    u INTEGER PRIMARY KEY,
    p INTEGER NOT NULL DEFAULT 0,
    s INTEGER NOT NULL DEFAULT 0,
    j INTEGER NOT NULL DEFAULT 0,
    l INTEGER NOT NULL DEFAULT 0,
    k1 INTEGER NOT NULL DEFAULT 0,
    p1 INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS px (
    x INTEGER NOT NULL,
    y INTEGER NOT NULL,
    c INTEGER NOT NULL,
    u INTEGER NOT NULL DEFAULT 0,
    t INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (x, y)
  );
  CREATE TABLE IF NOT EXISTS pxl (
    i INTEGER PRIMARY KEY AUTOINCREMENT,
    t INTEGER NOT NULL,
    u INTEGER NOT NULL DEFAULT 0,
    o INTEGER NOT NULL DEFAULT 0,
    x INTEGER NOT NULL,
    y INTEGER NOT NULL,
    c INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS asess (
    t TEXT PRIMARY KEY,
    u INTEGER NOT NULL,
    x INTEGER NOT NULL
  );
`;
const q1 = (sql, ...p) => db.prepare(sql).get(...p);
const qa = (sql, ...p) => db.prepare(sql).all(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "sortofdevofficial@gmail.com").toLowerCase();
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const BREVO_KEY = process.env.BREVO_KEY || "";
const BREVO_FROM = process.env.BREVO_FROM || ADMIN_EMAIL;
const BREVO_API = process.env.BREVO_API || "https://api.brevo.com/v3/smtp/email";
const app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "300kb" }));
app.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Content-Type, x-uid, x-dev, x-admin-key");
  res.set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Realtime events (read-only): pages listen here and reload open views as soon as data changes.
// No extra saves or writes are made for this.
const events = new Set();
function broadcast(msg) {
  const s = "data: " + JSON.stringify(msg) + "\n\n";
  for (const r of events) { try { r.write(s); } catch {} }
}
app.get("/api/events", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  res.write("retry: 2000\n\n");
  res.write("data: {\"t\":\"hello\"}\n\n");
  events.add(res);
  const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 25000);
  req.on("close", () => { clearInterval(ping); events.delete(res); });
});

const now = () => Math.floor(Date.now() / 1000);
const hash = (pw, salt) => scryptSync(String(pw), salt, 32).toString("hex");
const same = (a, b) => {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};
// Email is saved short: "name" for gmail, full address for other domains.
const encE = (e) => { e = String(e || "").trim().toLowerCase(); return e.endsWith("@gmail.com") ? e.slice(0, -10) : e; };
const decE = (e) => (String(e || "").includes("@") ? String(e) : String(e) + "@gmail.com");
const okEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 120;
const okName = (s) => /^[a-zA-Z0-9_]{3,24}$/.test(s);
const userById = (id) => { const n = Number(id); return Number.isInteger(n) && n > 0 ? q1("SELECT * FROM users WHERE i = ?", n) : undefined; };
const userByEmail = (e) => q1("SELECT * FROM users WHERE e = ?", encE(e));
const nameTaken = (name, id) => !!q1("SELECT i FROM users WHERE lower(u) = lower(?) AND i != ?", name, id);
const isAdminEmail = (e) => e === encE(ADMIN_EMAIL);
// Admin page sign-in on the data host: an HttpOnly cookie with a random token saved in asess.
// This works without an IP match and without the site headers (the admin page is another origin).
const admTok = (req) => {
  const m = String(req.headers.cookie || "").match(/(?:^|;\s*)pladm=([a-f0-9]{64})/);
  return m ? m[1] : "";
};
const admCookie = (req) => {
  const tk = admTok(req);
  if (!tk) return undefined;
  const s = q1("SELECT u, x FROM asess WHERE t = ?", tk);
  if (!s || s.x < now()) return undefined;
  const r = userById(s.u);
  return r && isAdminEmail(r.e) ? r : undefined;
};

// Pictures are saved in the users row as data URLs. No image folder is used.
// Only real JPG, PNG and WebP images work. GIF, video and other files are refused.
const saveImg = (s) => {
  s = String(s ?? "");
  if (s === "") return "";
  const m = s.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  if (!buf.length || buf.length > 200000) return null;
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  const real = ext === "png"
    ? buf.length > 8 && buf[0] === 0x89 && buf.toString("latin1", 1, 4) === "PNG"
    : ext === "jpg"
      ? buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
      : buf.length > 12 && buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP";
  if (!real) return null;
  return "data:image/" + m[1] + ";base64," + m[2];
};

// Device name from the browser (User-Agent), for the login history.
const devName = (ua = "") => {
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const o = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown";
  return b + " on " + o;
};
// First time at Playlu (j) and last login at Playlu (l) are saved on the user row.
// pack returns the previous login time (pl) so the page can say "you logged in after X".
const pack = (r, prev) => ({ i: r.i, u: r.u || "", p: r.p || "", e: decE(r.e), j: r.j || 0, l: r.l || 0, o: r.o ? 1 : 0, b: r.b || 0, pl: prev || 0, a: isAdminEmail(r.e) ? 1 : 0 });
const touch = (r, t) => {
  const prev = r.l || 0;
  run("UPDATE users SET j = CASE WHEN j = 0 THEN ? ELSE j END, l = ?, o = 1 WHERE i = ?", t, t, r.i);
  return prev;
};
// Device IP from the request (works behind the Wispbyte proxy).
const clientIp = (req) => {
  const raw = String(req.ip || req.socket?.remoteAddress || "");
  return raw.replace(/^::ffff:/, "").split(",")[0].trim();
};
// Browser device key from the page (localStorage), sent as x-dev. No key means no device login.
const devKey = (req) => String(req.headers["x-dev"] || "").trim().replace(/[^a-f0-9]/gi, "").slice(0, 64);
// Find the user saved for this IP and browser key. With uid, only that user is checked (two users can share one IP).
const devUser = (req, uid) => {
  const ip = clientIp(req), dk = devKey(req);
  if (!ip || !dk) return undefined;
  if (uid !== undefined && uid !== null && uid !== "") {
    const id = Number(uid);
    if (!Number.isInteger(id) || id < 1) return undefined;
    const d = q1("SELECT i FROM dev WHERE id = ? AND ip = ? AND k = ? ORDER BY t DESC, i DESC LIMIT 1", id, ip, dk);
    return d ? userById(id) : undefined;
  }
  const d = q1("SELECT id FROM dev WHERE ip = ? AND k = ? ORDER BY t DESC, i DESC LIMIT 1", ip, dk);
  return d ? userById(d.id) : undefined;
};
// Admin page is served on the data host (other origin), so it has no browser key from the site.
// It may still open for the admin account when the admin is already signed in from this IP.
const devAdmin = (req, uid) => {
  const ip = clientIp(req), id = Number(uid) || 0;
  if (!ip || id < 1) return undefined;
  const d = q1("SELECT i FROM dev WHERE id = ? AND ip = ? ORDER BY t DESC, i DESC LIMIT 1", id, ip);
  const r = d && userById(d.id);
  return r && isAdminEmail(r.e) ? r : undefined;
};
// A real login saves this IP and browser key as a signed-in device.
const addDev = (uid, req, extra = {}) => {
  const ip = clientIp(req), dk = devKey(req);
  if (!dk) return;
  run("DELETE FROM dev WHERE id = ? AND ip = ? AND k = ?", uid, ip, dk);
  run("INSERT INTO dev(id, d, ip, k, t) VALUES(?,?,?,?,?)", uid, extra.d || devName(req.headers["user-agent"] || ""), ip, dk, extra.t || now());
};

db.exec(SCHEMA);
// Small column checks for older databases: users.o = online now (1) or offline (0); dev.k = browser device key.
try { db.exec("ALTER TABLE users ADD COLUMN o INTEGER NOT NULL DEFAULT 0"); } catch {}
try { db.exec("ALTER TABLE dev ADD COLUMN k TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN b INTEGER NOT NULL DEFAULT 0"); } catch {}

function need(req, res, next) {
  const r = devUser(req, req.headers["x-uid"]);
  if (!r) return res.status(401).json({ error: "sign in first" });
  req.id = r.i;
  next();
}

// Send the 6-digit code to the email through Brevo.
async function sendCode(e, code) {
  const r = await fetch(BREVO_API, {
    method: "POST",
    headers: { "api-key": BREVO_KEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "Playlu", email: BREVO_FROM },
      to: [{ email: e }],
      subject: "Playlu code: " + code,
      textContent: `Your Playlu signup code is ${code}. It works for 10 minutes. If you did not sign up, ignore this email.`,
      htmlContent: `<p>Your Playlu signup code is <b style="font-size:20px">${code}</b>.</p><p>It works for 10 minutes. If you did not sign up, ignore this email.</p>`,
    }),
  });
  if (!r.ok) throw new Error("brevo " + r.status + " " + (await r.text()).slice(0, 200));
}

// Sign up step 1: email + password. We send a 6-digit code to that email. No account is made yet.
app.post("/api/signup", async (req, res) => {
  const e = encE(req.body?.email || ""), p = String(req.body?.pass || "");
  console.log("signup try:", decE(e));
  if (!okEmail(decE(e))) return res.status(400).json({ error: "enter a valid email" });
  if (p.length < 6 || p.length > 100) return res.status(400).json({ error: "password must be 6+ characters" });
  if (userByEmail(e)) return res.status(409).json({ error: "email already used. sign in instead." });
  if (!BREVO_KEY) return res.status(503).json({ error: "email check is not set up yet (BREVO_KEY)" });
  const t = now();
  run("DELETE FROM pending WHERE x + 3600 < ?", t);
  const old = q1("SELECT * FROM pending WHERE e = ?", e);
  if (old && t - old.s < 30) return res.status(429).json({ error: "code sent. wait " + (30 - (t - old.s)) + "s to send again." });
  const code = String(randomInt(100000, 1000000));
  try {
    await sendCode(decE(e), code);
  } catch (err) {
    console.log("mail fail:", err.message);
    return res.status(502).json({ error: "could not send the email. try again later." });
  }
  const salt = randomBytes(16).toString("hex");
  run(`INSERT INTO pending(e, h, c, x, s, n) VALUES(?,?,?,?,?,0)
       ON CONFLICT(e) DO UPDATE SET h = excluded.h, c = excluded.c, x = excluded.x, s = excluded.s, n = 0`,
    e, salt + ":" + hash(p, salt), code, t + 600, t);
  console.log("signup: code sent to", decE(e));
  res.json({ verify: 1, email: decE(e) });
});

// Sign up step 2: correct code makes the account. Username and picture come next.
app.post("/api/verify", (req, res) => {
  const e = encE(req.body?.email || ""), c = String(req.body?.code || "").trim();
  console.log("verify try:", decE(e));
  const v = q1("SELECT * FROM pending WHERE e = ?", e), t = now();
  if (!v || v.x < t) return res.status(400).json({ error: "code expired. sign up again." });
  if (userByEmail(e)) { run("DELETE FROM pending WHERE e = ?", e); return res.status(409).json({ error: "email already used. sign in instead." }); }
  if (v.c !== c) {
    if ((v.n || 0) + 1 >= 5) {
      run("DELETE FROM pending WHERE e = ?", e);
      return res.status(400).json({ error: "too many wrong codes. sign up again." });
    }
    run("UPDATE pending SET n = n + 1 WHERE e = ?", e);
    return res.status(400).json({ error: "wrong code." });
  }
  // New users start with 1 pixel for the Pixel Wall.
  const info = run("INSERT INTO users(u, e, h, p, j, l, b) VALUES(?,?,?,?,?,?,1)", "", e, v.h, "", t, t);
  const id = Number(info.lastInsertRowid);
  run("DELETE FROM pending WHERE e = ?", e);
  addDev(id, req, { t });
  console.log("verify ok:", decE(e), "id", id);
  broadcast({ t: "users" });
  res.json(pack(userById(id), 0));
});

app.post("/api/login", (req, res) => {
  const e = encE(req.body?.email || ""), p = String(req.body?.pass || "");
  const r = userByEmail(e);
  if (!r) return res.status(401).json({ error: "wrong email or password" });
  const [salt, hex] = String(r.h || "").split(":");
  if (!salt || !hex || !same(hash(p, salt), hex)) return res.status(401).json({ error: "wrong email or password" });
  const t = now(), prev = touch(r, t);
  addDev(r.i, req, { t });
  broadcast({ t: "users" });
  res.json(pack(userById(r.i), prev));
});

// Sign out: remove this browser from this user's device rows so the next load does not sign in again.
// With a browser key, only that browser is removed. Other browsers on the same IP stay signed in as other users.
app.post("/api/logout", (req, res) => {
  const ip = clientIp(req), dk = devKey(req), id = Number(req.headers["x-uid"] || req.body?.id) || 0;
  if (ip) {
    if (dk) {
      if (id > 0) {
        run("DELETE FROM dev WHERE id = ? AND ip = ? AND k = ?", id, ip, dk);
        if (!q1("SELECT i FROM dev WHERE id = ? LIMIT 1", id)) run("UPDATE users SET o = 0 WHERE i = ?", id);
      } else {
        const d = q1("SELECT id FROM dev WHERE ip = ? AND k = ? ORDER BY t DESC, i DESC LIMIT 1", ip, dk);
        run("DELETE FROM dev WHERE ip = ? AND k = ?", ip, dk);
        if (d && !q1("SELECT i FROM dev WHERE id = ? LIMIT 1", d.id)) run("UPDATE users SET o = 0 WHERE i = ?", d.id);
      }
    } else if (id > 0) {
      // Admin page on the data host has no browser key: remove this IP for that user as before.
      run("DELETE FROM dev WHERE id = ? AND ip = ?", id, ip);
      if (!q1("SELECT i FROM dev WHERE id = ? LIMIT 1", id)) run("UPDATE users SET o = 0 WHERE i = ?", id);
    }
  }
  broadcast({ t: "users" });
  res.json({ ok: 1 });
});

// Page load: sign the device in only if this IP and this browser key are saved for the user in the page.
// No key or no saved user id means no login (another browser on the same IP does not get in).
// The old last-seen time (l) is returned as pl so the page can say how long the player was away.
app.post("/api/device", (req, res) => {
  const ip = clientIp(req), dk = devKey(req), want = Number(req.body?.id) || 0;
  if (!ip || !dk || want < 1) return res.json(null);
  const d = q1("SELECT id FROM dev WHERE id = ? AND ip = ? AND k = ? ORDER BY t DESC, i DESC LIMIT 1", want, ip, dk);
  const r = d && userById(d.id);
  if (!r) return res.json(null);
  const prev = touch(r, now());
  broadcast({ t: "users" });
  res.json(pack(userById(r.i), prev));
});

// Online or offline: saved in users.o in realtime. The page sends online on load and as a heartbeat, offline on leave.
app.post("/api/presence", (req, res) => {
  const r = devUser(req, req.headers["x-uid"] || req.body?.id || undefined);
  if (!r) return res.json({ ok: 0 });
  const on = req.body?.online ? 1 : 0;
  if (on) run("UPDATE users SET o = 1, l = ? WHERE i = ?", now(), r.i);
  else run("UPDATE users SET o = 0 WHERE i = ?", r.i);
  if ((r.o ? 1 : 0) !== on) broadcast({ t: "users" });
  res.json({ ok: 1, o: on });
});

app.get("/api/me", need, (req, res) => res.json(pack(userById(req.id))));

// Setup check: is the mail key loaded?
app.get("/api/health", (req, res) => res.json({ mail: !!BREVO_KEY, from: BREVO_FROM }));

// All users for the Users tab and welcome page: id, username, picture, joined, last seen and online (o).
// Users with no heartbeat for 2 minutes are saved as offline.
app.get("/api/users", (req, res) => {
  run("UPDATE users SET o = 0 WHERE o = 1 AND l < ?", now() - 120);
  res.json({ users: qa("SELECT i, u, p, j, l, o FROM users ORDER BY i").map((r) => ({ i: r.i, u: r.u || "", p: r.p || "", j: r.j || 0, l: r.l || 0, o: r.o ? 1 : 0 })) });
});

// Games list: id + name from GAMES.
app.get("/api/games", (req, res) => res.json({ games: Object.entries(GAMES).map(([i, n]) => ({ i: Number(i), n })) }));

// Leaderboards for Bonkly (game 1): top 10 by playtime (p), best time (s) and Calcium kills (k1).
// Each row: i=user id, u=username, img=picture path, v=value. Only players with a value above 0.
app.get("/api/leaderboard", (req, res) => {
  const top = (col) => qa(`SELECT g.u AS i, g.${col} AS v, u.u AS n, u.p AS img FROM game1 g JOIN users u ON u.i = g.u WHERE g.${col} > 0 ORDER BY g.${col} DESC, g.u ASC LIMIT 10`)
    .map((r) => ({ i: r.i, u: r.n || "", img: r.img || "", v: r.v }));
  res.json({ g: { "1": { n: GAMES[1], p: top("p"), s: top("s"), k: top("k1") } } });
});

// Saves of one user, keyed by game id: { "1": { n, p, s, j, l, c: { "1": { n, k, p } } } }
const gameSaves = (id) => {
  const out = {}, x = q1("SELECT * FROM game1 WHERE u = ?", id);
  if (!x) return out;
  const c = {};
  for (const id of Object.keys(CHARS)) if (x["k" + id] || x["p" + id]) c[id] = { n: CHARS[id], k: x["k" + id] || 0, p: x["p" + id] || 0 };
  out["1"] = { n: GAMES[1], p: x.p, s: x.s, j: x.j, l: x.l, c };
  return out;
};

// Pixel wall (infinite grid, any whole x and y from -PXMAX to PXMAX).
// px = pixels now: x, y, color (0xRRGGBB), owner user id (u), time placed (t).
// pxl = change log: t = unix time, u = user id that placed or removed it, o = owner user id on place
// (0 on remove), x, y, c = color (0xRRGGBB) or -1 when the pixel was removed.
const PXMAX = 999999;
app.get("/api/px", (req, res) => {
  res.json({ p: qa("SELECT x, y, c FROM px ORDER BY y, x").map((r) => [r.x, r.y, r.c]) });
});
// Place a pixel with your pixel balance (users.b). Costs 1 pixel. Body: x, y, c (0xRRGGBB).
app.post("/api/px", need, (req, res) => {
  const b = req.body || {}, x = Number(b.x), y = Number(b.y), c = Number(b.c);
  if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > PXMAX || Math.abs(y) > PXMAX) return res.status(400).json({ error: "bad x or y" });
  if (!Number.isInteger(c) || c < 0 || c > 0xffffff) return res.status(400).json({ error: "bad color" });
  const r = userById(req.id);
  if (!r || !(r.b > 0)) return res.status(400).json({ error: "no pixels left. buy pixels in Discord." });
  const t = now();
  run("UPDATE users SET b = b - 1 WHERE i = ?", req.id);
  run("INSERT INTO px(x, y, c, u, t) VALUES(?,?,?,?,?) ON CONFLICT(x, y) DO UPDATE SET c = excluded.c, u = excluded.u, t = excluded.t", x, y, c, req.id, t);
  run("INSERT INTO pxl(t, u, o, x, y, c) VALUES(?,?,?,?,?,?)", t, req.id, req.id, x, y, c);
  broadcast({ t: "px" });
  res.json({ ok: 1, b: r.b - 1, t });
});
// History of one pixel: l = last 20 changes [t, name of user, name of owner if other, color or -1].
app.get("/api/pxlog", (req, res) => {
  const x = Number(req.query.x), y = Number(req.query.y);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return res.status(400).json({ error: "bad x or y" });
  const nm = (id) => { const r = userById(id); return r ? (r.u || "User #" + r.i) : (id ? "User #" + id : ""); };
  res.json({ l: qa("SELECT t, u, o, c FROM pxl WHERE x = ? AND y = ? ORDER BY i DESC LIMIT 20", x, y).map((r) => [r.t, nm(r.u), r.o && r.o !== r.u ? nm(r.o) : "", r.c]) });
});
app.get("/api/admin/px", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "wrong admin key" });
  res.json({ p: qa("SELECT x, y, c, u, t FROM px ORDER BY y, x"), l: qa("SELECT t, u, o, x, y, c FROM pxl ORDER BY i DESC LIMIT 50") });
});
app.post("/api/admin/px", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "wrong admin key" });
  const b = req.body || {}, x = Number(b.x), y = Number(b.y), c = Number(b.c);
  const u = Math.max(0, Math.floor(Number(b.u) || 0)), o = Math.max(0, Math.floor(Number(b.o) || 0));
  if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > PXMAX || Math.abs(y) > PXMAX) return res.status(400).json({ error: "bad x or y" });
  if (!Number.isInteger(c) || c < -1 || c > 0xffffff) return res.status(400).json({ error: "bad color" });
  const t = now();
  if (c < 0) run("DELETE FROM px WHERE x = ? AND y = ?", x, y);
  else run("INSERT INTO px(x, y, c, u, t) VALUES(?,?,?,?,?) ON CONFLICT(x, y) DO UPDATE SET c = excluded.c, u = excluded.u, t = excluded.t", x, y, c, o, t);
  run("INSERT INTO pxl(t, u, o, x, y, c) VALUES(?,?,?,?,?,?)", t, u, o, x, y, c);
  broadcast({ t: "px" });
  res.json({ ok: 1 });
});

app.get("/api/users/:id", (req, res) => {
  const r = userById(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  const online = r.o && (r.l || 0) > now() - 120 ? 1 : 0;
  res.json({ i: r.i, u: r.u || "", p: r.p || "", j: r.j || 0, l: r.l || 0, o: online, b: r.b || 0, g: gameSaves(r.i) });
});

// Save Bonkly (game 1) data into game1: add playtime and kills, keep the best time,
// set first time in the game (j) once and last time (l) every time.
// c is the character id (1 = Calcium): its kills go to k1 and its playtime to p1.
app.post("/api/users/:id/save", need, (req, res) => {
  const r = userById(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  if (r.i !== req.id) return res.status(403).json({ error: "forbidden" });
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const c = n(req.body?.c) || 1, t = now(), kc = "k" + c, pc = "p" + c;
  if (!CHARS[c]) return res.status(400).json({ error: "unknown character" });
  const p = n(req.body?.p), k = n(req.body?.k), s = n(req.body?.s);
  run(`INSERT INTO game1(u, p, s, j, l, ${kc}, ${pc}) VALUES(?,?,?,?,?,?,?)
       ON CONFLICT(u) DO UPDATE SET p = game1.p + excluded.p, s = MAX(game1.s, excluded.s),
       l = excluded.l, ${kc} = game1.${kc} + excluded.${kc}, ${pc} = game1.${pc} + excluded.${pc}`,
    r.i, p, s, t, t, k, p);
  broadcast({ t: "game", id: r.i });
  res.json({ ok: 1 });
});

// Save profile settings only: username (required) and picture (optional).
app.put("/api/users/:id", need, (req, res) => {
  const r = userById(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  if (r.i !== req.id) return res.status(403).json({ error: "forbidden" });
  let name = r.u || "", photo = r.p || "";
  if (req.body?.name !== undefined) {
    name = String(req.body.name || "").trim();
    if (!name) return res.status(400).json({ error: "USERNAME IS REQUIRED" });
    if (!okName(name)) return res.status(400).json({ error: "username: 3-24 chars a-z 0-9 _" });
    if (nameTaken(name, r.i)) return res.status(409).json({ error: "username taken" });
  }
  if (!name) return res.status(400).json({ error: "USERNAME IS REQUIRED" });
  if (req.body?.photo !== undefined) {
    const np = saveImg(req.body.photo);
    if (np === null) return res.status(400).json({ error: "picture must be a JPG, PNG or WebP image up to 200 KB" });
    photo = np;
  }
  run("UPDATE users SET u = ?, p = ? WHERE i = ?", name, photo, r.i);
  broadcast({ t: "users" });
  broadcast({ t: "game", id: r.i });
  res.json({ ok: 1, u: name, p: photo });
});

// ---- Admin: the ADMIN_EMAIL account (signed in with its Playlu password) can open /admin and edit data. ----
const isAdmin = (req) => {
  if (ADMIN_KEY && String(req.headers["x-admin-key"] || "") === ADMIN_KEY) return true;
  const r = admCookie(req) || devUser(req, req.headers["x-uid"]) || devAdmin(req, req.headers["x-uid"]);
  return !!(r && isAdminEmail(r.e));
};

// Admin sign-in: email and password of the ADMIN_EMAIL account. Sets the pladm cookie for 30 days.
app.post("/api/admin/login", (req, res) => {
  const e = encE(req.body?.email || ""), p = String(req.body?.pass || "");
  const r = userByEmail(e);
  if (!r || !isAdminEmail(r.e)) return res.status(401).json({ error: "not an admin email" });
  const [salt, hex] = String(r.h || "").split(":");
  if (!salt || !hex || !same(hash(p, salt), hex)) return res.status(401).json({ error: "wrong email or password" });
  const tk = randomBytes(32).toString("hex"), t = now();
  run("DELETE FROM asess WHERE x < ?", t);
  run("INSERT INTO asess(t, u, x) VALUES(?,?,?)", tk, r.i, t + 30 * 86400);
  res.set("Set-Cookie", "pladm=" + tk + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + 30 * 86400);
  res.json({ ok: 1, i: r.i });
});
app.post("/api/admin/logout", (req, res) => {
  const tk = admTok(req);
  if (tk) run("DELETE FROM asess WHERE t = ?", tk);
  res.set("Set-Cookie", "pladm=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
  res.json({ ok: 1 });
});

app.get("/api/admin/users", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "wrong admin key" });
  res.json({ users: qa("SELECT * FROM users ORDER BY i").map((r) => ({ ...pack(r), g: gameSaves(r.i), dv: qa("SELECT d, ip, t FROM dev WHERE id = ? ORDER BY t ASC", r.i) })) });
});

app.put("/api/admin/users/:id", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "wrong admin key" });
  const r = userById(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  const b = req.body || {};
  if (b.del) {
    run("DELETE FROM dev WHERE id = ?", r.i);
    run("DELETE FROM game1 WHERE u = ?", r.i);
    run("DELETE FROM users WHERE i = ?", r.i);
    broadcast({ t: "users" });
    broadcast({ t: "game", id: r.i });
    return res.json({ ok: 1, deleted: r.i });
  }
  let name = r.u || "", email = r.e, photo = r.p || "", h = r.h;
  if (b.u !== undefined) {
    name = String(b.u || "").trim();
    if (!okName(name)) return res.status(400).json({ error: "username: 3-24 chars a-z 0-9 _" });
    if (nameTaken(name, r.i)) return res.status(409).json({ error: "username taken" });
  }
  if (b.e !== undefined) {
    const full = String(b.e || "").trim().toLowerCase();
    if (!okEmail(full)) return res.status(400).json({ error: "bad email" });
    email = encE(full);
    const o = userByEmail(email);
    if (o && o.i !== r.i) return res.status(409).json({ error: "email taken" });
  }
  if (b.i !== undefined) {
    const np = saveImg(b.i);
    if (np === null) return res.status(400).json({ error: "picture must be a JPG, PNG or WebP image up to 200 KB, or empty" });
    photo = np;
  }
  if (b.pw) {
    if (String(b.pw).length < 6) return res.status(400).json({ error: "password must be 6+ characters" });
    const salt = randomBytes(16).toString("hex");
    h = salt + ":" + hash(b.pw, salt);
  }
  run("UPDATE users SET u = ?, e = ?, p = ?, h = ? WHERE i = ?", name, email, photo, h, r.i);
  if (b.b !== undefined) run("UPDATE users SET b = ? WHERE i = ?", Math.max(0, Math.floor(Number(b.b) || 0)), r.i);
  broadcast({ t: "users" });
  broadcast({ t: "game", id: r.i });
  res.json({ ok: 1, ...pack(userById(r.i)) });
});

const ADMIN_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Playlu Admin</title>
<style>
:root{--bg:#0e1117;--card:#161b24;--line:#242c3a;--txt:#e6e9ef;--mut:#93a0b4;--ok:#4ade80}
*{box-sizing:border-box}
body{font:14px system-ui,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--txt);margin:0;padding:24px}
.wrap{max-width:1240px;margin:0 auto}
header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:18px}
h1{font-size:22px;margin:0 8px 0 0}
h2{font-size:15px;margin:0 0 12px;letter-spacing:.3px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:18px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
input,button{font:inherit;color:var(--txt);background:#0f141c;border:1px solid var(--line);border-radius:8px;padding:7px 9px}
input:focus{outline:2px solid #2d64c8}
button{cursor:pointer;background:#1c2431;border-color:#2c3a50}
button:hover{background:#243043}
button.pri{background:#2563eb;border-color:#2563eb}
button.pri:hover{background:#1d4ed8}
button.del{background:#3a1a1f;border-color:#5b2730;color:#fca5a5}
button.del:hover{background:#4a2027}
.mut{color:var(--mut)}
#st{color:var(--mut);margin-left:auto}
.tblwrap{overflow-x:auto;margin-top:12px}
table{border-collapse:collapse;width:100%;min-width:1020px}
th{font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:var(--mut);text-align:left;padding:8px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:8px;border-bottom:1px solid #1c2330;vertical-align:middle}
tr:hover td{background:#131923}
.av{width:40px;height:40px;border-radius:10px;object-fit:cover;background:#222b3a;display:flex;align-items:center;justify-content:center;font-weight:700;color:#9fb3d1}
.in{width:150px}.in.sm{width:84px}.in.nm{width:128px}.in.px{width:74px;text-align:right}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#3b4658;margin-right:6px}
.dot.on{background:var(--ok)}
.dv{max-width:250px;font-size:12px;color:var(--mut)}
.stats{font-size:12px;color:var(--mut);white-space:nowrap}
.stats b{color:var(--txt);font-weight:600}
.acts{white-space:nowrap}
.pxwrap{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start}
#pxc{border:1px solid var(--line);border-radius:10px;image-rendering:pixelated;cursor:crosshair;background:#0b0f18;max-width:100%}
#pxm{min-height:18px;color:var(--mut);font-size:12px;margin-top:8px}
#pxl{margin-top:8px;font-size:12px;color:var(--mut);max-height:190px;overflow:auto;border-top:1px solid var(--line);padding-top:8px}
#pxl div{padding:2px 0}
.lab{font-size:12px;color:var(--mut)}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:middle;margin-right:4px}
</style></head><body><div class="wrap">
<header><h1>Playlu Admin</h1><button onclick="load()">Refresh</button><button onclick="logout()">Sign out</button><span id="st"></span></header>

<div class="card">
<h2>Users</h2>
<div class="row"><input id="q" placeholder="Search by id, username or email" style="width:280px" oninput="draw()"><span class="mut" id="cnt"></span></div>
<div class="tblwrap"><table id="t"></table></div>
</div>

<div class="card">
<h2>Pixel wall</h2>
<div class="pxwrap">
<canvas id="pxc" width="480" height="240"></canvas>
<div>
<div class="row"><span class="lab">X <input id="pxx" type="number" value="0" style="width:78px"></span> <span class="lab">Y <input id="pxy" type="number" value="0" style="width:78px"></span> <span class="lab">Color <input id="pxcl" type="color" value="#ffffff" style="padding:2px;height:34px"></span> <span class="lab">Owner id <input id="pxu" type="number" min="0" value="0" style="width:78px"></span></div>
<div class="row" style="margin-top:10px"><button class="pri" onclick="pxSet(0)">Place pixel</button><button class="del" onclick="pxSet(-1)">Remove pixel</button></div>
<div id="pxm"></div>
<div id="pxl"></div>
</div>
</div>
</div>
</div>
<script>
var $=function(s){return document.querySelector(s)};
var T="__UID__";
var USERS=[];
var st=function(m){$("#st").textContent=m};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})};
var api=async function(p,o){o=o||{};o.headers={"Content-Type":"application/json","x-uid":T};var r=await fetch(p,o),j=await r.json().catch(function(){return{}});if(!r.ok)throw new Error(j.error||r.status);return j};
var dt=function(t){return t?new Date(t*1000).toLocaleString():"-"};
var ago=function(t){if(!t)return "-";var s=Math.floor(Date.now()/1000)-t;if(s<60)return s+"s ago";if(s<3600)return Math.floor(s/60)+"m ago";if(s<86400)return Math.floor(s/3600)+"h ago";return Math.floor(s/86400)+"d ago"};
function logout(){fetch("/api/admin/logout",{method:"POST",headers:{"Content-Type":"application/json","x-uid":T}}).catch(function(){}).then(function(){location.reload()})}
function av(x){if(x.p)return '<img class="av" src="'+esc(x.p)+'">';return '<div class="av">'+esc(String(x.u||"?")[0].toUpperCase())+'</div>'}
function row(x){
var on=x.o?" on":"";
var dev=(x.dv&&x.dv.length)?'<div class="dv">'+x.dv.map(function(d,i){return '<div>'+(i+1)+'. '+esc(d.d||"unknown device")+(d.ip?' / '+esc(d.ip):'')+' <span class="mut">'+esc(dt(d.t))+'</span></div>'}).join("")+'</div>':'-';
var g=x.g&&x.g["1"];
var gs=g?('<div class="stats"><b>'+Math.floor(g.p||0)+'s</b> play<br><b>'+Math.floor(g.s||0)+'s</b> best<br><b>'+(((g.c||{})["1"]||{}).k||0)+'</b> kills</div>'):'<span class="mut">-</span>';
return '<tr id="u'+x.i+'">'
+'<td>'+x.i+'</td>'
+'<td>'+av(x)+'</td>'
+'<td><input class="in nm" value="'+esc(x.u)+'" placeholder="username"></td>'
+'<td><input class="in em" value="'+esc(x.e)+'" placeholder="email"></td>'
+'<td><input class="in sm pw" type="password" placeholder="keep" title="New password. Empty = no change."></td>'
+'<td><input class="in px" type="number" min="0" value="'+(x.b||0)+'"></td>'
+'<td class="mut">'+esc(dt(x.j))+'</td>'
+'<td><span class="dot'+on+'"></span>'+esc(ago(x.l))+'</td>'
+'<td>'+dev+'</td>'
+'<td>'+gs+'</td>'
+'<td class="acts"><button class="pri" onclick="save('+x.i+')">Save</button> <button class="del" onclick="del('+x.i+')">Delete</button></td>'
+'</tr>';
}
function draw(){
var qv=($("#q").value||"").trim().toLowerCase();
var list=USERS.filter(function(x){if(!qv)return true;return String(x.i)===qv||String(x.u||"").toLowerCase().indexOf(qv)>=0||String(x.e||"").toLowerCase().indexOf(qv)>=0});
$("#t").innerHTML='<tr><th>ID</th><th>Picture</th><th>Username</th><th>Email</th><th>New password</th><th>Pixels</th><th>Joined</th><th>Last seen</th><th>Saved devices</th><th>Bonkly</th><th></th></tr>'+(list.map(row).join("")||'<tr><td colspan="11" class="mut">No users.</td></tr>');
$("#cnt").textContent=list.length+" shown";
}
async function load(){st("Loading...");try{var d=await api("/api/admin/users");USERS=d.users||[];draw();st(USERS.length+" users")}catch(e){st(e.message)}pxLoad()}
async function save(id){var tr=document.getElementById("u"+id);if(!tr)return;var o=USERS.filter(function(y){return y.i===id})[0]||{};var b={b:+tr.querySelector(".px").value||0};var nm=tr.querySelector(".nm").value.trim(),em=tr.querySelector(".em").value.trim();if(nm!==(o.u||""))b.u=nm;if(em!==(o.e||""))b.e=em;var pw=tr.querySelector(".pw").value;if(pw)b.pw=pw;try{await api("/api/admin/users/"+id,{method:"PUT",body:JSON.stringify(b)});await load();st("Saved user #"+id)}catch(e){st(e.message)}}
async function del(id){if(!confirm("Delete user #"+id+"? This cannot be undone."))return;try{await api("/api/admin/users/"+id,{method:"PUT",body:JSON.stringify({del:1})});await load();st("Deleted user #"+id)}catch(e){st(e.message)}}
var PXC=document.getElementById("pxc"),PXG=PXC.getContext("2d"),PXD=[],PXV=[0,0],C=10,W=48,H=24;
function pxHex(c){return "#"+("000000"+c.toString(16)).slice(-6)}
function pxDraw(){var ox=PXV[0]-W/2,oy=PXV[1]-H/2;PXG.fillStyle="#0b0f18";PXG.fillRect(0,0,W*C,H*C);PXD.forEach(function(p){var sx=(p.x-ox)*C,sy=(p.y-oy)*C;if(sx<0||sy<0||sx>=W*C||sy>=H*C)return;PXG.fillStyle=pxHex(p.c);PXG.fillRect(sx,sy,C,C)});PXG.strokeStyle="rgba(255,255,255,.07)";PXG.beginPath();for(var i=1;i<W;i++){PXG.moveTo(i*C+.5,0);PXG.lineTo(i*C+.5,H*C)}for(var j=1;j<H;j++){PXG.moveTo(0,j*C+.5);PXG.lineTo(W*C,j*C+.5)}PXG.stroke()}
function pxCenter(){PXV=[+$("#pxx").value||0,+$("#pxy").value||0];pxDraw()}
function pxLoad(){api("/api/admin/px").then(function(d){PXD=d.p||[];pxDraw();$("#pxl").innerHTML=(d.l||[]).map(function(x){return '<div><span class="mut">'+(x.t?new Date(x.t*1000).toLocaleString():"-")+'</span> ('+x.x+','+x.y+') '+(x.c<0?'removed':'<span class="sw" style="background:'+pxHex(x.c)+'"></span>'+pxHex(x.c))+' by #'+x.u+(x.c<0?'':' owner #'+x.o)+'</div>'}).join("")||"No changes yet."}).catch(function(e){$("#pxm").textContent=e.message})}
PXC.onclick=function(e){var r=PXC.getBoundingClientRect(),x=PXV[0]-W/2+Math.floor((e.clientX-r.left)/r.width*W),y=PXV[1]-H/2+Math.floor((e.clientY-r.top)/r.height*H);$("#pxx").value=x;$("#pxy").value=y;$("#pxm").textContent="Picked "+x+", "+y};
function pxSet(c){var x=+$("#pxx").value,y=+$("#pxy").value,u=+$("#pxu").value||0;api("/api/admin/px",{method:"POST",body:JSON.stringify({x:x,y:y,c:c<0?-1:parseInt($("#pxcl").value.slice(1),16),u:+T,o:c<0?0:u})}).then(function(){$("#pxm").textContent=(c<0?"Removed ":"Placed ")+x+", "+y;pxLoad()}).catch(function(e){$("#pxm").textContent=e.message})}
$("#pxx").onchange=$("#pxy").onchange=pxCenter;
load();
if(window.EventSource){var es=new EventSource("/api/events"),lt=0;es.onmessage=function(e){var d;try{d=JSON.parse(e.data)}catch(_){return}if(!d||d.t==="hello")return;var aE=document.activeElement;if(aE&&aE.tagName==="INPUT")return;clearTimeout(lt);lt=setTimeout(load,500)}}
</script></body></html>`;
const ADMIN_LOGIN = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Playlu Admin Login</title>
<style>
body{font:14px system-ui,Segoe UI,Roboto,sans-serif;background:#0e1117;color:#e6e9ef;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
form{background:#161b24;border:1px solid #242c3a;border-radius:14px;padding:22px;width:320px}
h1{font-size:18px;margin:0 0 14px}
input{width:100%;box-sizing:border-box;font:inherit;color:#e6e9ef;background:#0f141c;border:1px solid #242c3a;border-radius:8px;padding:9px;margin-bottom:10px}
button{width:100%;font:inherit;cursor:pointer;color:#fff;background:#2563eb;border:0;border-radius:8px;padding:9px}
#m{color:#fca5a5;font-size:12px;min-height:16px;margin-top:8px}
</style></head><body>
<form id="f"><h1>Playlu Admin</h1><input id="e1" type="email" placeholder="Admin email" autocomplete="username"><input id="p1" type="password" placeholder="Password" autocomplete="current-password"><button type="submit">Sign in</button><div id="m"></div></form>
<script>
var f=document.getElementById("f");
f.onsubmit=async function(ev){ev.preventDefault();var m=document.getElementById("m");m.textContent="Signing in...";try{var r=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:document.getElementById("e1").value.trim(),pass:document.getElementById("p1").value})});var j=await r.json().catch(function(){return{}});if(!r.ok)throw new Error(j.error||r.status);location.reload()}catch(err){m.textContent=err.message}};
</script></body></html>`;
app.get("/admin", (req, res) => {
  // The admin page opens on the data host. The admin signs in with email and password (pladm cookie).
  // Old paths also still work: uid in the URL or a Playlu sign-in from this IP.
  const ip = clientIp(req), uid = req.headers["x-uid"] || req.query.uid;
  const byIp = () => q1("SELECT u.* FROM dev d JOIN users u ON u.i = d.id WHERE d.ip = ? AND u.e = ? ORDER BY d.t DESC, d.i DESC LIMIT 1", ip, encE(ADMIN_EMAIL));
  const r = admCookie(req) || devUser(req, uid) || devAdmin(req, uid) || devAdmin(req, 0) || byIp();
  const adm = r && isAdminEmail(r.e) ? r : byIp();
  if (!adm) return res.set("Cache-Control", "no-store").type("html").send(ADMIN_LOGIN);
  res.set("Cache-Control", "no-store").type("html").send(ADMIN_PAGE.replace("__UID__", String(adm.i)));
});

const port = Number(process.env.PORT) || 9407;
app.listen(port, "0.0.0.0", () => {
  console.log(`Playlu account server on 0.0.0.0:${port}`);
  console.log(`Admin page: /admin  admin email: ${ADMIN_EMAIL}`);
  if (!BREVO_KEY) console.log("BREVO_KEY is not set: signup email codes will not send.");
});
