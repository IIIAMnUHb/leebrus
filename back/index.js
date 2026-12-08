"use strict";
const config = require("./src/config");
const log = require("./src/logger");
const db = require("./src/db");
const { createApp } = require("./src/app");
const { createPgStore } = require("./src/sessions/store");
const { LibrusService } = require("./src/librus/service");
const { ProxyPool } = require("./src/librus/proxies");
const { BusService } = require("./src/buses/service");
const { StopIndex } = require("./src/buses/stops");

async function main() {
  const cfg = config.validate(config.load());
  const pool = await db.connect(cfg.databaseUrl);
  const store = createPgStore(pool);
  const proxies = ProxyPool.fromDir(cfg.proxiesDir);
  const reportProxies = (event, { invalid, files }) =>
    log[invalid.length ? "warn" : "info"](event, { dir: cfg.proxiesDir, files, ...proxies.summary(), invalid });
  reportProxies("proxies.loaded", proxies.reload());
  if (cfg.legacyProxiesEnv) {
    log.warn("proxies.envIgnored", { hint: "LIBRUS_PROXIES is no longer read: move the proxies to proxies/socks5.txt" });
  }
  const stops = StopIndex.fromFile(cfg.stopsPath);

  const librus = new LibrusService({
    store,
    proxies,
    pepper: cfg.sessionPepper,
    ttlDays: cfg.sessionTtlDays,
    clientCacheTtlSec: cfg.clientCacheTtlSec,
    timeoutMs: cfg.librusTimeoutMs,
    demo: cfg.demo,
  });
  const buses = new BusService({ stops, baseUrl: cfg.busesBaseUrl });

  const app = createApp({ librus, buses, stops, store, staticDir: cfg.staticDir, trustProxy: cfg.trustProxy });

  const timers = [
    setInterval(() => {
      librus.sweep();
      buses.sweep();
      try {
        const r = proxies.reload();
        if (r.changed) reportProxies("proxies.reloaded", r);
      } catch (err) {
        log.warn("proxies.reload.failed", { err: log.describeError(err) });
      }
    }, 60 * 1000),
    setInterval(() => {
      store
        .purgeExpired()
        .then((n) => n && log.info("sessions.purged", { count: n }))
        .catch((err) => log.warn("sessions.purge.failed", { err: log.describeError(err) }));
    }, 60 * 60 * 1000),
  ];
  timers.forEach((t) => t.unref());

  const server = app.listen(cfg.port, () =>
    log.info("server.started", { port: cfg.port, proxies: proxies.urls.length, stops: stops.stops.length })
  );

  const shutdown = (signal) => {
    log.info("server.stopping", { signal });
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  log.error("server.fatal", { err: log.describeError(err) });
  process.exit(1);
});
