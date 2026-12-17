#!/usr/bin/env node
/**
 * Mobile layout checker for the farm app.
 *
 * Signs in as the farm owner (a session cookie signed with SESSION_SECRET from
 * .env.local), opens each page in headless Chrome at phone and tablet widths,
 * and reports:
 *   - page overflow: the document is wider than the screen (sideways scroll)
 *   - the elements that stick out past the right edge (outside scroll boxes)
 *   - tap targets smaller than 40px (buttons, links styled as buttons, inputs)
 * It also saves a full-page screenshot of every page at every width.
 *
 * Usage (from the repo root, with `npm run dev` running):
 *   node .claude/skills/mobile-responsive/scripts/check-mobile.mjs [routes…]
 *     --base http://localhost:3000   app URL (default)
 *     --widths 360,390,768           viewport widths in CSS px (default)
 *     --out <dir>                    where screenshots go (default: OS temp dir)
 *     --no-shots                     measure only
 *     --click "<text>"               tap the visible button/link/summary with this
 *                                    exact text before measuring (e.g. --click Menu)
 * With no routes it checks every page under src/app (dynamic routes skipped).
 * Needs Node 22+ (built-in fetch and WebSocket) and Chrome or Edge.
 */
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const root = process.cwd();
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args.splice(i, 2)[1];
};
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? false : (args.splice(i, 1), true);
};
const base = opt("base", "http://localhost:3000").replace(/\/$/, "");
const widths = opt("widths", "360,390,768").split(",").map(Number);
const out = opt("out", path.join(tmpdir(), "farm-mobile-check"));
const shots = !flag("no-shots");
const click = opt("click", "");
// Routes may be given without the leading slash ("cows"): Git Bash on Windows
// rewrites arguments that start with "/" into file paths.
const routes = args.length ? args.map((r) => "/" + r.replace(/^\/+/, "")) : discoverRoutes(path.join(root, "src", "app"));

// ---------- session cookie ----------

function readEnv() {
  const env = { ...process.env };
  for (const file of [".env", ".env.local"]) {
    const p = path.join(root, file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !line.trim().startsWith("#")) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

async function ownerId(env) {
  if (env.MONGODB_URI) {
    const { MongoClient } = createRequire(path.join(root, "package.json"))("mongodb");
    // Atlas connections from some networks time out now and then: try a few times.
    for (let attempt = 1; ; attempt++) {
      const client = new MongoClient(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
      try {
        await client.connect();
        const u = await client.db(env.MONGODB_DB || "farm").collection("users").findOne({ role: "authority", active: true }, { projection: { id: 1 } });
        return u?.id;
      } catch (err) {
        if (attempt >= 3) throw new Error(`Could not reach MongoDB to find the owner account: ${err.message}`);
        console.warn(`MongoDB not reachable (attempt ${attempt}), retrying…`);
      } finally {
        await client.close().catch(() => {});
      }
    }
  }
  const file = path.join(root, "data", "farm.json");
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, "utf8")).users?.find((u) => u.role === "authority" && u.active)?.id;
}

function sessionCookie(secret, uid) {
  const body = Buffer.from(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

// ---------- routes ----------

function discoverRoutes(dir, segs = []) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const name = entry.name;
      if (name.startsWith("[") || name.startsWith("_") || name.startsWith("@")) continue; // dynamic, private, parallel
      const seg = name.startsWith("(") && name.endsWith(")") ? [] : [name]; // route groups add nothing to the URL
      found.push(...discoverRoutes(path.join(dir, name), [...segs, ...seg]));
    } else if (/^page\.(tsx|ts|jsx|js|mdx)$/.test(entry.name)) {
      found.push("/" + segs.join("/"));
    }
  }
  return [...new Set(found)].sort();
}

// ---------- browser ----------

function chromePath(env) {
  const candidates = [
    env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error("Chrome or Edge not found. Set CHROME_PATH.");
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openBrowser(exe) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(exe, [
    "--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", "--no-default-browser-check",
    "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${mkdtempSync(path.join(tmpdir(), "mobile-check-"))}`, "about:blank",
  ], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250);
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
    } catch {}
  }
  if (!target) throw new Error("Could not connect to headless Chrome.");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, { resolve, reject });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const close = () => { try { ws.close(); } catch {} proc.kill(); };
  return { send, close };
}

/** Runs in the page: what overflows, and which tap targets are too small. */
const MEASURE = `(() => {
  const W = document.documentElement.clientWidth;
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === "auto" || ox === "scroll" || ox === "hidden" || ox === "clip") return true;
    }
    return false;
  };
  const describe = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\\s+/).slice(0, 6).join(".") : "";
    const text = (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 40);
    return el.tagName.toLowerCase() + (cls ? "." + cls : "") + (text ? ' "' + text + '"' : "");
  };
  const overflow = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.right <= W + 1 || clipped(el)) continue;
    // Report the outermost offender only.
    if (overflow.some((o) => o.el.contains(el))) continue;
    overflow.push({ el, right: Math.round(r.right) });
  }
  const small = [];
  for (const el of document.querySelectorAll("button, a.btn, a[class*=btn-], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, summary")) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (r.width === 0 || s.visibility === "hidden" || s.display === "none") continue;
    if (r.height < 40) small.push(describe(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
  }
  return {
    width: W,
    scrollWidth: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    title: document.title,
    path: location.pathname,
    overflow: overflow.slice(0, 8).map((o) => describe(o.el) + " → right edge " + o.right + "px"),
    small: [...new Set(small)].slice(0, 8),
  };
})()`;

async function main() {
  const env = readEnv();
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set in .env.local.");
  const uid = await ownerId(env);
  if (!uid) console.warn("No owner account found: pages behind login will redirect to the login screen.");
  if (shots) mkdirSync(out, { recursive: true });

  const { send, close } = await openBrowser(chromePath(env));
  let problems = 0;
  try {
    await send("Network.enable");
    if (uid) await send("Network.setCookie", { name: "farm_session", value: sessionCookie(env.SESSION_SECRET, uid), url: base });
    await send("Page.enable");
    for (const route of routes) {
      for (const width of widths) {
        await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: width < 768 });
        await send("Page.navigate", { url: base + route });
        // Wait for load, then for streamed Suspense content (skeletons carry aria-busy).
        for (let i = 0; i < 60; i++) {
          await sleep(250);
          const { result } = await send("Runtime.evaluate", {
            expression: `document.readyState === "complete" && !document.querySelector("[aria-busy=true]")`,
            returnByValue: true,
          });
          if (result.value) break;
        }
        await sleep(400);
        if (click) {
          // Open a menu or dialog first, e.g. --click Menu
          const { result: clicked } = await send("Runtime.evaluate", {
            expression: `(() => { const el = [...document.querySelectorAll("button, a, summary")].find((e) => e.offsetParent && e.textContent.trim() === ${JSON.stringify(click)}); el?.click(); return !!el; })()`,
            returnByValue: true,
          });
          if (!clicked.value) console.log(`    (no visible "${click}" control on ${route} @${width}px)`);
          await sleep(600);
        }
        const { result } = await send("Runtime.evaluate", { expression: MEASURE, returnByValue: true });
        const m = result.value;
        // Tap-target size matters on touch screens; desktop keeps its compact buttons.
        if (width >= 1024) m.small = [];
        const bad = m.scrollWidth > m.width || m.overflow.length || m.small.length;
        if (bad) problems++;
        const label = `${route} @${width}px`;
        console.log(`${bad ? "✗" : "✓"} ${label}${m.path !== route ? `  (landed on ${m.path})` : ""}${m.scrollWidth > m.width ? `  page ${m.scrollWidth}px wide on a ${m.width}px screen` : ""}`);
        for (const o of m.overflow) console.log(`    sticks out: ${o}`);
        for (const s of m.small) console.log(`    small tap target: ${s}`);
        if (shots) {
          await send("Emulation.setDeviceMetricsOverride", { width, height: Math.min(m.height, 6000), deviceScaleFactor: 1, mobile: width < 768 });
          await sleep(300);
          const shot = await send("Page.captureScreenshot", { format: "png" });
          const name = (route === "/" ? "home" : route.slice(1).replace(/\//g, "_")) + (click ? `+${click.replace(/\W+/g, "-")}` : "");
          const file = path.join(out, `${name}@${width}.png`);
          writeFileSync(file, Buffer.from(shot.data, "base64"));
        }
      }
    }
  } finally {
    close();
  }
  console.log(`\n${problems ? `${problems} page/width combination(s) need work.` : "All pages fit."}${shots ? ` Screenshots: ${out}` : ""}`);
  process.exitCode = problems ? 1 : 0;
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 2;
});
