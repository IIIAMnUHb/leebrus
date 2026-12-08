"use strict";
// Pool of proxies for Librus, read from the proxies/ directory at the repository root:
//   proxies/socks5.txt — SOCKS5 proxies
//   proxies/http.txt   — HTTP proxies (CONNECT tunnel)
//   proxies/https.txt  — HTTPS proxies: the same CONNECT, but the connection to the proxy is TLS
//                        (its certificate is verified, so use the host name it was issued for)
// One per line: host:port, host:port:user:pass, user:pass@host:port or a full URL of the
// file's kind; empty lines and # comments are skipped. No files / empty files = direct.
// The files are re-read every minute, so editing them needs no restart.
//
// A session sticks to one proxy (Librus may bind a session to the client IP); a proxy
// that fails at the network level is benched.

const fs = require("node:fs");
const path = require("node:path");

const BENCH_MS = 5 * 60 * 1000;
/** A proxy that refuses our login/password will not get better in 5 minutes. */
const AUTH_BENCH_MS = 30 * 60 * 1000;
const FILES = { "socks5.txt": "socks5", "http.txt": "http", "https.txt": "https" };
// old LIBRUS_PROXIES lists may hold socks4
const SCHEMES = { socks5: /^socks[45]h?:$/, http: /^http:$/, https: /^https:$/ };

/**
 * One line → proxy URL, or null when it is not a valid proxy of that kind.
 * @param kind "socks5" | "http" | "https"
 */
function parseLine(line, kind) {
  const s = line.replace(/#.*/, "").trim();
  if (!s) return null;
  let url;
  if (/^[a-z0-9]+:\/\//i.test(s)) {
    url = s;
  } else {
    const parts = s.split(":");
    // host:port:user:pass (the usual format of bought proxy lists); the password may contain ":"
    if (!s.includes("@") && parts.length >= 4) {
      const [host, port, user, ...pass] = parts;
      url = `${kind}://${encodeURIComponent(user)}:${encodeURIComponent(pass.join(":"))}@${host}:${port}`;
    } else {
      url = `${kind}://${s}`;
    }
  }
  try {
    const u = new URL(url);
    // The port must be written out (URL drops a default one, e.g. 443 for https: — check the text).
    if (!SCHEMES[kind].test(u.protocol) || !u.hostname || !/:\d{1,5}\/?$/.test(url)) return null;
    return url;
  } catch {
    return null;
  }
}

/**
 * @returns { urls, invalid: [{ file, line }], files: [found file names] }
 *   (`invalid` carries line numbers only: lines hold credentials and must not reach the logs)
 */
function loadProxyDir(dir) {
  const urls = [];
  const invalid = [];
  const files = [];
  for (const [file, kind] of Object.entries(FILES)) {
    let text;
    try {
      text = fs.readFileSync(path.join(dir, file), "utf8");
    } catch (err) {
      if (err.code === "ENOENT") continue;
      throw err;
    }
    files.push(file);
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.replace(/#.*/, "").trim()) return;
      const url = parseLine(line, kind);
      if (url) urls.push(url);
      else invalid.push({ file, line: i + 1 });
    });
  }
  return { urls: [...new Set(urls)], invalid, files };
}

/** Proxy URL without credentials, for logs. */
function redact(url) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.hostname}:${u.port || { "https:": 443, "http:": 80 }[u.protocol] || "?"}`;
  } catch {
    return "?";
  }
}

class ProxyPool {
  constructor(urls = [], { now = Date.now, random = Math.random } = {}) {
    this.urls = [...new Set(urls)];
    this.benchedUntil = new Map();
    this.now = now;
    this.random = random;
  }

  /** Reads `dir` now; `reload()` re-reads it (keeps the bench of proxies still listed). */
  static fromDir(dir, opts) {
    const pool = new ProxyPool([], opts);
    pool.dir = dir;
    pool.reload();
    return pool;
  }

  /** @returns { changed, invalid, files } */
  reload() {
    const { urls, invalid, files } = loadProxyDir(this.dir);
    const changed = urls.length !== this.urls.length || urls.some((u, i) => u !== this.urls[i]);
    if (changed) {
      this.urls = urls;
      for (const u of this.benchedUntil.keys()) if (!urls.includes(u)) this.benchedUntil.delete(u);
    }
    return { changed, invalid, files };
  }

  get enabled() {
    return this.urls.length > 0;
  }

  has(url) {
    return this.urls.includes(url);
  }

  /** Counts per kind, for logs. */
  summary() {
    return {
      socks5: this.urls.filter((u) => u.startsWith("socks")).length,
      http: this.urls.filter((u) => u.startsWith("http:")).length,
      https: this.urls.filter((u) => u.startsWith("https:")).length,
    };
  }

  /** Random healthy proxy, avoiding `exclude`. Null when proxying is disabled. */
  pick(exclude = []) {
    if (!this.enabled) return null;
    const t = this.now();
    const healthy = this.urls.filter((u) => !exclude.includes(u) && !((this.benchedUntil.get(u) || 0) > t));
    const pool = healthy.length ? healthy : this.urls.filter((u) => !exclude.includes(u));
    const from = pool.length ? pool : this.urls;
    return from[Math.floor(this.random() * from.length)];
  }

  /** @param err the network error: a refused proxy login benches it for longer */
  markBad(url, err = null) {
    const ms = /authentication failed|407/i.test(String(err?.message)) ? AUTH_BENCH_MS : BENCH_MS;
    if (url) this.benchedUntil.set(url, this.now() + ms);
  }
}

module.exports = { ProxyPool, BENCH_MS, AUTH_BENCH_MS, parseLine, loadProxyDir, redact };
