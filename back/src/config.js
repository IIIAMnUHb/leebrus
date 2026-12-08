"use strict";
const path = require("node:path");

function int(name, def, { min = -Infinity, max = Infinity } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Env ${name} must be an integer in [${min}, ${max}]`);
  }
  return n;
}

function list(name) {
  return (process.env[name] || "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function load() {
  const pepper = process.env.SESSION_PEPPER || "";
  return {
    port: int("PORT", 3000, { min: 1, max: 65535 }),
    databaseUrl: process.env.DATABASE_URL || "",
    sessionPepper: pepper,
    sessionTtlDays: int("SESSION_TTL_DAYS", 30, { min: 1, max: 365 }),
    clientCacheTtlSec: int("CLIENT_CACHE_TTL_SEC", 600, { min: 0, max: 86400 }),
    // Proxies live in files (proxies/socks5.txt, proxies/http.txt), not in the environment.
    proxiesDir: path.resolve(__dirname, "..", process.env.PROXIES_DIR || "../proxies"),
    legacyProxiesEnv: list("LIBRUS_PROXIES").length > 0,
    librusTimeoutMs: int("LIBRUS_TIMEOUT_MS", 30000, { min: 1000, max: 120000 }),
    trustProxy: process.env.TRUST_PROXY === "true",
    staticDir: path.resolve(__dirname, "..", process.env.STATIC_DIR || "../front/dist"),
    stopsPath: path.resolve(__dirname, "..", process.env.STOPS_PATH || "../STOPS.json"),
    // Demo account for showing the app ("aaa" / "bbb"); DEMO_LOGIN= (empty) turns it off.
    demo: process.env.DEMO_LOGIN === "" ? null : {
      login: process.env.DEMO_LOGIN || "aaa",
      password: process.env.DEMO_PASSWORD || "bbb",
    },
    busesBaseUrl: process.env.BUSES_BASE_URL || "http://rkm.mzdik.radom.pl",
  };
}

function validate(config) {
  if (!config.databaseUrl) throw new Error("DATABASE_URL is required");
  if (Buffer.byteLength(config.sessionPepper) < 32) {
    throw new Error(
      "SESSION_PEPPER is required and must be at least 32 bytes. " +
        "Generate: node -e \"console.log(require('crypto').randomBytes(32).toString('base64url'))\""
    );
  }
  return config;
}

module.exports = { load, validate };
