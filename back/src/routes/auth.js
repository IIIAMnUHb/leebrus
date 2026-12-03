"use strict";
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { Checker } = require("../middleware/validate");
const { bearer, requireSession } = require("../middleware/auth");
const { rateLimitHandler } = require("./common");

module.exports = function authRoutes({ librus }) {
  const r = express.Router();

  // 5 failed logins / 15 min / IP. Successful logins don't count.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: rateLimitHandler,
  });

  r.post("/login", loginLimiter, async (req, res) => {
    const c = new Checker();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const login = c.string("login", body.login, { min: 1, max: 64, trim: true });
    const password = c.string("password", body.password, { min: 1, max: 256 });
    c.done();
    res.json(await librus.login(login, password));
  });

  r.post("/logout", async (req, res) => {
    const token = bearer(req);
    if (token) await librus.logout(token);
    res.status(204).end();
  });

  r.get("/session", requireSession(librus), (req, res) => {
    res.json(librus.sessionInfo(req.session));
  });

  return r;
};
