"use strict";
const { ApiError } = require("../errors");

/** express-rate-limit handler producing the standard error body. */
function rateLimitHandler(req, res, _next, options) {
  const resetMs = req.rateLimit?.resetTime ? req.rateLimit.resetTime.getTime() - Date.now() : options.windowMs;
  res.set("Retry-After", String(Math.max(1, Math.ceil(resetMs / 1000))));
  const err = new ApiError(429, "RATE_LIMITED", "Too many requests");
  res.status(429).json({ error: { code: err.code, message: err.message } });
}

module.exports = { rateLimitHandler };
