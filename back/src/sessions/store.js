"use strict";
// Session persistence. Rows contain only an opaque id and an encrypted blob.

/** PostgreSQL-backed store. */
function createPgStore(pool) {
  return {
    async create({ id, payload, expiresAt }) {
      const { rows } = await pool.query(
        "INSERT INTO sessions (id, payload, expires_at) VALUES ($1, $2, $3) RETURNING created_at, expires_at",
        [id, payload, expiresAt]
      );
      return { createdAt: rows[0].created_at, expiresAt: rows[0].expires_at };
    },
    async get(id) {
      const { rows } = await pool.query(
        "SELECT payload, created_at, last_used_at, expires_at FROM sessions WHERE id = $1 AND expires_at > now()",
        [id]
      );
      if (!rows.length) return null;
      const r = rows[0];
      return { payload: r.payload, createdAt: r.created_at, lastUsedAt: r.last_used_at, expiresAt: r.expires_at };
    },
    async touch(id, expiresAt) {
      const { rowCount } = await pool.query(
        "UPDATE sessions SET last_used_at = now(), expires_at = $2 WHERE id = $1 AND expires_at > now()",
        [id, expiresAt]
      );
      return rowCount > 0;
    },
    async updatePayload(id, payload) {
      await pool.query("UPDATE sessions SET payload = $2 WHERE id = $1", [id, payload]);
    },
    async delete(id) {
      await pool.query("DELETE FROM sessions WHERE id = $1", [id]);
    },
    async purgeExpired() {
      const { rowCount } = await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
      return rowCount;
    },
    async ping() {
      await pool.query("SELECT 1");
      return true;
    },
  };
}

/** In-memory store with the same interface (tests / local experiments). */
function createMemoryStore() {
  const rows = new Map();
  const alive = (r) => r && r.expiresAt > new Date();
  return {
    rows,
    async create({ id, payload, expiresAt }) {
      const now = new Date();
      rows.set(id, { payload, createdAt: now, lastUsedAt: now, expiresAt });
      return { createdAt: now, expiresAt };
    },
    async get(id) {
      const r = rows.get(id);
      return alive(r) ? { ...r } : null;
    },
    async touch(id, expiresAt) {
      const r = rows.get(id);
      if (!alive(r)) return false;
      Object.assign(r, { lastUsedAt: new Date(), expiresAt });
      return true;
    },
    async updatePayload(id, payload) {
      const r = rows.get(id);
      if (r) r.payload = payload;
    },
    async delete(id) {
      rows.delete(id);
    },
    async purgeExpired() {
      let n = 0;
      for (const [id, r] of rows) if (!alive(r)) rows.delete(id), n++;
      return n;
    },
    async ping() {
      return true;
    },
  };
}

module.exports = { createPgStore, createMemoryStore };
