"use strict";
// Pool of SOCKS proxies for Librus. A session sticks to one proxy (Librus may bind
// a session to the client IP); a proxy that fails at the network level is benched.

const BENCH_MS = 5 * 60 * 1000;

class ProxyPool {
  constructor(urls, { now = Date.now, random = Math.random } = {}) {
    this.urls = [...new Set(urls)];
    this.benchedUntil = new Map();
    this.now = now;
    this.random = random;
  }

  get enabled() {
    return this.urls.length > 0;
  }

  has(url) {
    return this.urls.includes(url);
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

  markBad(url) {
    if (url) this.benchedUntil.set(url, this.now() + BENCH_MS);
  }
}

module.exports = { ProxyPool, BENCH_MS };
