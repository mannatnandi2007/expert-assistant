#!/usr/bin/env node
// Run Expert Assistant on your own computer with ONE command. No Docker needed.
//
//   cd local
//   npm install
//   npm start
//
// It starts three things and stops them all on Ctrl+C:
//   MongoDB  127.0.0.1:27017  downloaded automatically the first time (~100 MB),
//                              data kept in local/.data/db between runs
//   API      http://localhost:8000/docs   (FastAPI, Python virtualenv in backend/.venv)
//   Website  http://localhost:3000        (Next.js dev server)
//
// Database choice, in this order:
//   1. MONGODB_URI in backend/.env  → that database is used (e.g. your Atlas cluster)
//   2. a MongoDB already listening on 127.0.0.1:27017 → that one is used
//   3. otherwise a local MongoDB is started for you
// Needs: Node.js 20.19+ and Python 3.10+. Works on Windows, macOS, Linux and Cloud Shell.

import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const BACKEND = path.join(ROOT, "backend");
const FRONTEND = path.join(ROOT, "frontend");
const DATA = path.join(HERE, ".data");
const WIN = process.platform === "win32";
const MONGO_PORT = 27017;
const API_PORT = 8000;
const WEB_PORT = 3000;

const c = (code, s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const step = (s) => console.log(`\n${c("1;34", "▶ " + s)}`);
const ok = (s) => console.log(c("32", "✔ " + s));
const warn = (s) => console.log(c("33", "⚠ " + s));
function fail(msg, hint) {
  console.error(`\n${c("1;31", "✖ " + msg)}`);
  if (hint) console.error(`  ${hint}`);
  process.exit(1);
}

// ---------- prerequisites --------------------------------------------------
function checkNode() {
  const [maj, min] = process.versions.node.split(".").map(Number);
  if (maj < 20 || (maj === 20 && min < 19)) {
    fail(`Node.js ${process.versions.node} is too old (need 20.19 or newer).`,
      process.env.CLOUD_SHELL
        ? "In Cloud Shell run:  nvm install --lts  then  npm start  again."
        : "Install the LTS version from https://nodejs.org, then open a NEW terminal.");
  }
  ok(`Node.js ${process.versions.node}`);
}

function pyVersion(cmd, args = []) {
  const r = spawnSync(cmd, [...args, "-c", "import sys;print('%d.%d'%sys.version_info[:2])"],
    { encoding: "utf8", windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  const [maj, min] = r.stdout.trim().split(".").map(Number);
  return Number.isFinite(min) ? { maj, min, text: `${maj}.${min}` } : null;
}
const goodPy = (v) => v && v.maj === 3 && v.min >= 10;

function findPython() {
  const candidates = WIN
    ? [["py", ["-3.13"]], ["py", ["-3.12"]], ["py", ["-3"]], ["python", []], ["python3", []]]
    : [["python3.13", []], ["python3.12", []], ["python3.14", []], ["python3.11", []],
       ["python3.10", []], ["python3", []], ["python", []]];
  const tried = [];
  for (const [cmd, args] of candidates) {
    const v = pyVersion(cmd, args);
    if (goodPy(v)) { ok(`Python ${v.text} (${[cmd, ...args].join(" ")})`); return [cmd, args]; }
    if (v) tried.push(`${cmd} ${args.join(" ")} = ${v.text}`.trim());
  }
  fail("Python 3.10 or newer not found" + (tried.length ? ` (found: ${tried.join(", ")})` : "") + ".",
    WIN ? "Install Python 3.12 from https://www.python.org (tick 'Add python.exe to PATH'), then open a NEW terminal."
        : "Install Python 3.12 from https://www.python.org, then open a NEW terminal.");
}

// ---------- helpers --------------------------------------------------------
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: WIN, windowsHide: true, ...opts });
  if (r.status !== 0) fail(`Command failed: ${cmd} ${args.join(" ")}`);
}
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
function stampChanged(stampFile, value) {
  return !existsSync(stampFile) || readFileSync(stampFile, "utf8") !== value;
}
function portOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    s.setTimeout(800);
    s.once("connect", () => { s.destroy(); resolve(true); });
    s.once("timeout", () => { s.destroy(); resolve(false); });
    s.once("error", () => resolve(false));
  });
}
function readDotEnv() {
  const out = {};
  for (const f of [".env", ".env.local"]) {
    const p = path.join(BACKEND, f);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && m[2] && !m[2].startsWith("#")) out[m[1]] = m[2];
    }
  }
  return out;
}

// ---------- setup steps ----------------------------------------------------
function setupBackend(py) {
  step("Backend: Python virtual environment + packages");
  const venv = path.join(BACKEND, ".venv");
  const venvPy = WIN ? path.join(venv, "Scripts", "python.exe") : path.join(venv, "bin", "python");
  if (existsSync(venv) && !goodPy(pyVersion(venvPy))) {
    warn("backend/.venv is broken or uses an old Python: recreating it");
    rmSync(venv, { recursive: true, force: true });
  }
  if (!existsSync(venvPy)) run(py[0], [...py[1], "-m", "venv", venv]);
  if (spawnSync(venvPy, ["-m", "pip", "--version"], { stdio: "ignore" }).status !== 0) {
    run(venvPy, ["-m", "ensurepip", "--upgrade"]);
  }
  const req = path.join(BACKEND, "requirements.txt");
  const stamp = path.join(venv, ".requirements.sha256");
  if (stampChanged(stamp, sha(req))) {
    run(venvPy, ["-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", req]);
    writeFileSync(stamp, sha(req));
    ok("Python packages installed");
  } else ok("Python packages up to date");
  return venvPy;
}

function setupFrontend() {
  step("Website: npm packages");
  const lock = path.join(FRONTEND, "package-lock.json");
  const stamp = path.join(FRONTEND, "node_modules", ".lock.sha256");
  if (!existsSync(path.join(FRONTEND, "node_modules")) || stampChanged(stamp, sha(lock))) {
    run("npm", ["ci", "--no-audit", "--no-fund"], { cwd: FRONTEND });
    writeFileSync(stamp, sha(lock));
    ok("npm packages installed");
  } else ok("npm packages up to date");
}

async function setupDatabase(dotenv) {
  step("Database");
  if (dotenv.MONGODB_URI) {
    ok("Using MONGODB_URI from backend/.env (cloud / your own MongoDB)");
    return { env: {}, stop: async () => {} };
  }
  const uri = `mongodb://127.0.0.1:${MONGO_PORT}`;
  if (await portOpen(MONGO_PORT)) {
    ok(`Using the MongoDB already running on ${uri}`);
    return { env: { MONGODB_URI: uri }, stop: async () => {} };
  }
  console.log("Starting a local MongoDB (the first run downloads it, ~100 MB: give it a minute)...");
  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = await import("mongodb-memory-server"));
  } catch {
    fail("The local MongoDB package is missing.", "Run  npm install  inside the local folder first.");
  }
  const dbPath = path.join(DATA, "db");
  mkdirSync(dbPath, { recursive: true });
  let server;
  try {
    server = await MongoMemoryServer.create({
      instance: { port: MONGO_PORT, ip: "127.0.0.1", dbPath, storageEngine: "wiredTiger" },
    });
  } catch (e) {
    fail(`Could not start local MongoDB: ${e.message}`,
      "Check your internet for the first download, or use Atlas: put MONGODB_URI=... in backend/.env");
  }
  ok(`Local MongoDB running on ${uri} (data kept in local/.data/db)`);
  return { env: { MONGODB_URI: uri }, stop: () => server.stop({ doCleanup: false }) };
}

function jwtSecret(dotenv) {
  if (dotenv.JWT_SECRET_KEY) return {};
  const file = path.join(DATA, "jwt-secret");
  if (!existsSync(file)) { mkdirSync(DATA, { recursive: true }); writeFileSync(file, randomBytes(32).toString("hex")); }
  return { JWT_SECRET_KEY: readFileSync(file, "utf8").trim() };
}

// ---------- processes ------------------------------------------------------
const children = [];
let stopping = false;
let stopDb = async () => {};

function start(name, color, cmd, args, opts) {
  const child = spawn(cmd, args, { shell: WIN, windowsHide: true, ...opts, env: { ...process.env, ...opts.env } });
  const tag = c(color, `[${name}]`);
  const pipe = (stream, out) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) out.write(`${tag} ${l}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    if (stopping) return;
    console.error(`\n${c("1;31", `✖ ${name} stopped (exit code ${code}).`)}`);
    if (name === "api") console.error("  Read the [api] lines above. A database error means MongoDB is unreachable (check backend/.env).");
    shutdown(1);
  });
  children.push(child);
  return child;
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  console.log("\nStopping...");
  const running = children.filter((ch) => ch.exitCode === null && ch.signalCode === null);
  const exited = running.map((ch) => new Promise((r) => ch.once("exit", r)));
  for (const ch of running) {
    if (WIN) spawnSync("taskkill", ["/pid", String(ch.pid), "/T", "/F"], { stdio: "ignore" });
    else ch.kill("SIGTERM");
  }
  // Let the API and website finish shutting down (max 5 s) before the database goes away.
  await Promise.race([Promise.all(exited), new Promise((r) => setTimeout(r, 5000))]);
  for (const ch of running) if (ch.exitCode === null && ch.signalCode === null) ch.kill("SIGKILL");
  try { await stopDb(); } catch { /* already stopped */ }
  process.exit(code);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) {
    try { if ((await fetch(url)).ok) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

// ---------- main -------------------------------------------------------------
console.log(c("1", "Expert Assistant · local run"));
step("Checking your computer");
checkNode();
const py = findPython();
for (const [port, what] of [[API_PORT, "API"], [WEB_PORT, "website"]]) {
  if (await portOpen(port)) fail(`Port ${port} (${what}) is already in use.`, "Close the other program using it (or an earlier run), then try again.");
}

const venvPy = setupBackend(py);
setupFrontend();
const dotenv = readDotEnv();
const db = await setupDatabase(dotenv);
stopDb = db.stop;

step("Starting the API and the website");
start("api", "35", venvPy, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(API_PORT)], {
  cwd: BACKEND,
  shell: false,
  env: {
    ...db.env,
    ...jwtSecret(dotenv),
    COOKIE_SECURE: "false",
    FRONTEND_ORIGIN: `http://localhost:${WEB_PORT}`,
  },
});
if (!(await waitFor(`http://127.0.0.1:${API_PORT}/api/health`, 60))) {
  if (!stopping) { console.error(c("1;31", "✖ The API did not become healthy in 60 s.")); await shutdown(1); }
}
start("web", "36", "npm", ["run", "dev", "--", "--port", String(WEB_PORT)], {
  cwd: FRONTEND,
  env: { BACKEND_URL: `http://127.0.0.1:${API_PORT}`, NEXT_TELEMETRY_DISABLED: "1" },
});
await waitFor(`http://127.0.0.1:${WEB_PORT}/api/health`, 120);

console.log(`
${c("1;32", "🎉 Expert Assistant is running")}
   Website   ${c("1", `http://localhost:${WEB_PORT}`)}   → Account → Register
   API docs  http://localhost:${API_PORT}/docs
   Database  ${dotenv.MONGODB_URI ? "from backend/.env" : `mongodb://127.0.0.1:${MONGO_PORT}`}
Press Ctrl+C to stop everything.
`);
