"use strict";
const { Pool } = require("pg");

const MIGRATION = `
CREATE TABLE IF NOT EXISTS sessions (
  id            CHAR(64)    PRIMARY KEY,           -- hex SHA-256(token)
  payload       BYTEA       NOT NULL,              -- AES-256-GCM, key = HKDF(token, pepper)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);
`;

async function connect(databaseUrl) {
  const pool = new Pool({ connectionString: databaseUrl, max: 10 });
  await pool.query(MIGRATION);
  return pool;
}

module.exports = { connect, MIGRATION };
