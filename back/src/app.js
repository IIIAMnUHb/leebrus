"use strict";
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const { ApiError, E } = require("./errors");
const defaultLog = require("./logger");
const authRoutes = require("./routes/auth");
const librusRoutes = require("./routes/librus");
const busRoutes = require("./routes/buses");

/**
 * @param {object} deps
 * @param {import('./librus/service').LibrusService} deps.librus
 * @param {import('./buses/service').BusService} deps.buses
 * @param {import('./buses/stops').StopIndex} deps.stops
 * @param {{ ping(): Promise<boolean> }} deps.store
 */
function createApp({ librus, buses, stops, store, staticDir = null, trustProxy = false, log = defaultLog }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy ? 1 : false);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": ["'self'", "'unsafe-inline'"],
          "img-src": ["'self'", "data:"],
          "connect-src": ["'self'"],
          "object-src": ["'none'"],
          "frame-ancestors": ["'none'"],
          "base-uri": ["'self'"],
          "form-action": ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: "no-referrer" },
    })
  );

  const api = express.Router();
  api.use(express.json({ limit: "10kb" }));

  api.get("/health", async (_req, res) => {
    const db = await store.ping().catch(() => false);
    res.status(db ? 200 : 503).json({ status: db ? "ok" : "degraded", db });
  });

  const noStore = (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  };
  api.use("/auth", noStore, authRoutes({ librus }));
  api.use("/librus", noStore, librusRoutes({ librus }));
  api.use("/buses", busRoutes({ buses, stops }));

  api.use(() => {
    throw E.notFound("Route");
  });

  app.use("/api/v1", api);
  app.use("/api", (_req, _res) => {
    throw E.notFound("Route");
  });

  // Built front-end (SPA) — same origin, so no CORS is needed.
  if (staticDir && fs.existsSync(path.join(staticDir, "index.html"))) {
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders(res, filePath) {
          const name = path.basename(filePath);
          if (name === "sw.js" || name === "manifest.webmanifest") {
            // Must be revalidated on every load, or app updates never reach users.
            res.set("Cache-Control", "no-cache");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.set("Cache-Control", "public, max-age=31536000, immutable"); // content-hashed names
          } else {
            res.set("Cache-Control", "public, max-age=3600");
          }
        },
      })
    );
    app.get(/.*/, (_req, res) => {
      res.set("Cache-Control", "no-cache");
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  // Error handler: uniform body, no internals leaked.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
      err = E.validation({ body: err.type === "entity.too.large" ? "too large" : "invalid JSON" });
    }
    if (!(err instanceof ApiError)) {
      log.error("unhandled", { path: req.path, err: log.describeError(err) });
      err = new ApiError(500, "INTERNAL", "Internal server error");
    }
    if (res.headersSent) return res.destroy();
    const body = { code: err.code, message: err.message };
    if (err.details) body.details = err.details;
    res.status(err.status).json({ error: body });
  });

  return app;
}

module.exports = { createApp };
