"use strict";
// Checks every proxy from proxies/*.txt against Librus: up to 3 attempts each. A proxy that fails
// all of them is removed from its file (the line is appended to proxies/removed.txt, which is
// never read, so it can be put back). Prints host:port only, never credentials.
//
//   node scripts/check-proxies.js              check and remove dead proxies
//   node scripts/check-proxies.js --dry-run    only check
//   node scripts/check-proxies.js --force      remove even when ALL proxies fail
//
// In Docker (the proxies/ mount must be writable, the files belong to root on the host):
//   docker exec -u root multitool_app node scripts/check-proxies.js
const fs = require("node:fs");
const path = require("node:path");
const axios = require("axios");
const { SocksProxyAgent } = require("socks-proxy-agent");
const { HttpsProxyAgent } = require("https-proxy-agent");
const { load } = require("../src/config");
const { parseLine, redact } = require("../src/librus/proxies");
const { trustAnyProxyCert } = require("../src/librus/client");

const TARGET = "https://synergia.librus.pl/loguj";
const FILES = { "socks5.txt": "socks5", "http.txt": "http", "https.txt": "https" };
const ATTEMPTS = 3;
const PAUSE_MS = 2000;
const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const FORCE = args.has("--force");

function writable(p) {
  try {
    fs.accessSync(p, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(url) {
  const agent = /^https?:/.test(url) ? trustAnyProxyCert(new HttpsProxyAgent(url)) : new SocksProxyAgent(url);
  const t = Date.now();
  try {
    const res = await axios.get(TARGET, { httpsAgent: agent, proxy: false, timeout: 20000, validateStatus: () => true, maxRedirects: 0 });
    return { ok: res.status < 500, info: `HTTP ${res.status}`, ms: Date.now() - t };
  } catch (err) {
    return { ok: false, info: err.code || err.message, ms: Date.now() - t };
  } finally {
    agent.destroy?.();
  }
}

async function check(url) {
  const errors = [];
  for (let i = 1; i <= ATTEMPTS; i++) {
    const r = await once(url);
    if (r.ok) return { ...r, attempt: i, errors };
    errors.push(r.info);
    if (i < ATTEMPTS) await sleep(PAUSE_MS);
  }
  return { ok: false, attempt: ATTEMPTS, errors, info: errors[errors.length - 1], ms: 0 };
}

(async () => {
  const dir = load().proxiesDir;
  // Every proxy line with its file and line number, so a dead one can be cut out exactly.
  const entries = [];
  const texts = {};
  for (const [file, kind] of Object.entries(FILES)) {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) continue;
    texts[file] = fs.readFileSync(p, "utf8");
    texts[file].split(/\r?\n/).forEach((line, i) => {
      if (!line.replace(/#.*/, "").trim()) return;
      const url = parseLine(line, kind);
      if (url) entries.push({ file, index: i, url, line });
      else console.log(`  skipped: ${file}, line ${i + 1} (not a valid proxy, left as is)`);
    });
  }
  console.log(`${dir}: ${Object.keys(texts).join(", ") || "no files"}; ${entries.length} proxies, up to ${ATTEMPTS} attempts each`);
  if (!entries.length) return console.log("No proxies — Librus is called directly.");

  // Say it before a minute of checking, not after: removing needs write access to the files.
  const readOnly = DRY ? [] : Object.keys(texts).filter((f) => !writable(path.join(dir, f)));
  if (readOnly.length) {
    console.log(`  note: no write access to ${readOnly.join(", ")} — dead proxies will only be listed.`);
    console.log(`        To remove them run as root: docker exec -u root multitool_app node scripts/check-proxies.js`);
  }

  const results = await Promise.all(entries.map(async (e) => ({ ...e, r: await check(e.url) })));
  for (const { file, url, r } of results) {
    const where = `${redact(url)} (${file})`.padEnd(48);
    console.log(r.ok ? `OK   ${where} ${String(r.ms).padStart(6)} ms  ${r.info}${r.attempt > 1 ? `, attempt ${r.attempt}` : ""}` : `FAIL ${where} ${r.errors.join(" / ")}`);
  }
  const dead = results.filter((x) => !x.r.ok);
  console.log(`\n${results.length - dead.length} working, ${dead.length} failing`);
  if (!dead.length) return;

  if (DRY) return console.log("--dry-run: nothing removed.");
  if (readOnly.length) {
    process.exitCode = 1;
    return console.log("Nothing removed (no write access). Run: docker exec -u root multitool_app node scripts/check-proxies.js");
  }
  if (dead.length === results.length && !FORCE) {
    process.exitCode = 1;
    return console.log("All proxies failed — probably Librus or this server's network, not the proxies. Nothing removed (--force to remove anyway).");
  }

  // Rewrite in place (keeps the file's owner and mode), lines removed by number.
  const stamp = new Date().toISOString();
  const removed = [];
  for (const file of new Set(dead.map((d) => d.file))) {
    const drop = new Set(dead.filter((d) => d.file === file).map((d) => d.index));
    const lines = texts[file].split(/\r?\n/);
    fs.writeFileSync(path.join(dir, file), lines.filter((_, i) => !drop.has(i)).join("\n"));
    for (const d of dead.filter((x) => x.file === file)) removed.push(`# ${stamp} ${file}: ${d.r.errors.join(" / ")}\n${d.line.trim()}\n`);
  }
  fs.appendFileSync(path.join(dir, "removed.txt"), removed.join(""));
  console.log(`Removed ${dead.length} dead proxies; the lines are kept in proxies/removed.txt. The server picks the change up within a minute.`);
})();
