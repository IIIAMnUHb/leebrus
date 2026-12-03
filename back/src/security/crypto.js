"use strict";
const crypto = require("node:crypto");

const TOKEN_BYTES = 256;
const TOKEN_LENGTH = Math.ceil((TOKEN_BYTES * 4) / 3); // base64url, no padding → 342
const TOKEN_RE = new RegExp(`^[A-Za-z0-9_-]{${TOKEN_LENGTH}}$`);
const HKDF_INFO = "multitool/session/v1";
const FORMAT_VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** 256 random bytes, base64url encoded. Given to the client, never stored. */
function generateToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString("base64url");
}

function isWellFormedToken(token) {
  return typeof token === "string" && TOKEN_RE.test(token);
}

/** Lookup key stored in the DB: hex SHA-256 of the token. */
function sessionId(token) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Per-session AES key: needs both the client token and the server pepper. */
function deriveKey(token, pepper) {
  return Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(token, "base64url"), Buffer.from(pepper, "utf8"), HKDF_INFO, 32)
  );
}

/**
 * AES-256-GCM. Layout: [version 1B][iv 12B][tag 16B][ciphertext].
 * The session id is bound as AAD, so a payload cannot be moved to another row.
 */
function encrypt(obj, key, aad) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([FORMAT_VERSION]), iv, cipher.getAuthTag(), ct]);
}

function decrypt(buf, key, aad) {
  if (!Buffer.isBuffer(buf) || buf.length < 1 + IV_BYTES + TAG_BYTES || buf[0] !== FORMAT_VERSION) {
    throw new Error("Unsupported session payload");
  }
  const iv = buf.subarray(1, 1 + IV_BYTES);
  const tag = buf.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ct = buf.subarray(1 + IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8"));
}

module.exports = { TOKEN_BYTES, TOKEN_LENGTH, generateToken, isWellFormedToken, sessionId, deriveKey, encrypt, decrypt };
