"use strict";
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { Checker } = require("../middleware/validate");
const { rateLimitHandler } = require("./common");

module.exports = function busRoutes({ buses, stops }) {
  const r = express.Router();

  r.use(
    rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: "draft-7", legacyHeaders: false, handler: rateLimitHandler })
  );

  r.get("/stops", (req, res) => {
    const c = new Checker();
    const q = c.string("q", req.query.q, { max: 64, def: "" });
    const limit = c.intParam("limit", req.query.limit, { min: 1, max: 1000, def: 50 });
    c.done();
    res.set("Cache-Control", "public, max-age=3600");
    res.json(stops.search(q, limit));
  });

  r.get("/stops/:id/departures", async (req, res) => {
    const c = new Checker();
    if (!/^\d{1,9}$/.test(req.params.id)) c.fail("id", "must be a numeric stop id");
    c.done();
    const data = await buses.departures(req.params.id);
    res.set("Cache-Control", "public, max-age=15");
    res.json(data);
  });

  return r;
};
