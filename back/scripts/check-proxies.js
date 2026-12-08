"use strict";
// Checks every proxy from proxies/*.txt: can it reach Librus? Prints host:port only, never credentials.
//   node scripts/check-proxies.js            (in Docker: docker exec multitool_app node scripts/check-proxies.js)
const axios = require("axios");
const { SocksProxyAgent } = require("socks-proxy-agent");
const { HttpsProxyAgent } = require("https-proxy-agent");
const { load } = require("../src/config");
const { ProxyPool, redact } = require("../src/librus/proxies");
const { trustAnyProxyCert } = require("../src/librus/client");

const TARGET = "https://synergia.librus.pl/loguj";

async function check(url) {
  const agent = /^https?:/.test(url) ? trustAnyProxyCert(new HttpsProxyAgent(url)) : new SocksProxyAgent(url);
  const t = Date.now();
  try {
    const res = await axios.get(TARGET, { httpsAgent: agent, proxy: false, timeout: 20000, validateStatus: () => true, maxRedirects: 0 });
    return { ok: res.status < 500, info: `HTTP ${res.status}`, ms: Date.now() - t };
  } catch (err) {
    return { ok: false, info: err.code || err.message, ms: Date.now() - t };
  }
}

(async () => {
  const dir = load().proxiesDir;
  const pool = ProxyPool.fromDir(dir);
  const { invalid, files } = pool.reload();
  console.log(`${dir}: ${files.join(", ") || "no files"}; ${pool.urls.length} proxies`);
  for (const i of invalid) console.log(`  skipped: ${i.file}, line ${i.line} (not a valid proxy)`);
  if (!pool.urls.length) return console.log("No proxies — Librus is called directly.");
  const results = await Promise.all(pool.urls.map(async (u) => [u, await check(u)]));
  for (const [u, r] of results) console.log(`${r.ok ? "OK  " : "FAIL"} ${redact(u).padEnd(36)} ${String(r.ms).padStart(6)} ms  ${r.info}`);
  const bad = results.filter(([, r]) => !r.ok).length;
  console.log(`\n${results.length - bad} working, ${bad} failing`);
  process.exitCode = bad === results.length ? 1 : 0;
})();
