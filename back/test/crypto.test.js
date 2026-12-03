"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../src/security/crypto");

test("token is 256 random bytes in base64url", () => {
  const t = c.generateToken();
  assert.equal(t.length, 342);
  assert.equal(Buffer.from(t, "base64url").length, 256);
  assert.ok(c.isWellFormedToken(t));
  assert.notEqual(t, c.generateToken());
  assert.ok(!c.isWellFormedToken(t + "a"));
  assert.ok(!c.isWellFormedToken("x".repeat(341) + "!"));
  assert.ok(!c.isWellFormedToken(undefined));
});

test("encrypt/decrypt round trip, bound to key and session id", () => {
  const t = c.generateToken();
  const id = c.sessionId(t);
  assert.match(id, /^[0-9a-f]{64}$/);
  const key = c.deriveKey(t, "pepper-pepper-pepper-pepper-pepper!!");
  const data = { login: "jan", password: "zażółć" };
  const blob = c.encrypt(data, key, id);
  assert.ok(!blob.toString("latin1").includes("jan"));
  assert.deepEqual(c.decrypt(blob, key, id), data);

  const otherKey = c.deriveKey(c.generateToken(), "pepper-pepper-pepper-pepper-pepper!!");
  assert.throws(() => c.decrypt(blob, otherKey, id));
  const otherPepper = c.deriveKey(t, "another-pepper-another-pepper-another");
  assert.throws(() => c.decrypt(blob, otherPepper, id));
  assert.throws(() => c.decrypt(blob, key, "0".repeat(64)), "AAD must match");
  const tampered = Buffer.from(blob);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => c.decrypt(tampered, key, id));
});
