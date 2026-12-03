"use strict";
// Minimal structured logger. Never pass request bodies or axios errors directly:
// axios errors carry the request config, which may contain the Librus password.

const SECRET_KEYS = /pass|password|authorization|cookie|token|secret|pepper|proxy/i;

function scrub(value, depth = 0) {
  if (value === null || typeof value !== "object" || depth > 4) return value;
  if (value instanceof Error) return describeError(value);
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEYS.test(k) ? "[redacted]" : scrub(v, depth + 1);
  }
  return out;
}

/** Safe, credential-free description of any error (including axios/socks errors). */
function describeError(err) {
  if (!err || typeof err !== "object") return { message: String(err) };
  return {
    name: err.name,
    code: err.code,
    status: err.response?.status ?? err.status,
    // socks errors may include the proxy URL with credentials in the message
    message: String(err.message || "").replace(/\/\/[^@\s/]+@/g, "//***@"),
  };
}

function write(level, msg, meta) {
  const line = { t: new Date().toISOString(), level, msg, ...(meta ? scrub(meta) : {}) };
  (level === "error" ? console.error : console.log)(JSON.stringify(line));
}

module.exports = {
  info: (msg, meta) => write("info", msg, meta),
  warn: (msg, meta) => write("warn", msg, meta),
  error: (msg, meta) => write("error", msg, meta),
  describeError,
};
