"use strict";
const { E } = require("../errors");

function bearer(req) {
  const h = req.get("authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}

/** Requires a valid session; sets req.session = { id, entry }. */
function requireSession(librus) {
  return async (req, _res, next) => {
    const token = bearer(req);
    if (!token) throw E.unauthorized();
    req.session = await librus.authenticate(token);
    next();
  };
}

module.exports = { bearer, requireSession };
