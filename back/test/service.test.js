"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const c = require("../src/security/crypto");
const { makeService, fakeLibrus, PEPPER } = require("./helpers");

test("login creates an encrypted session; DB never sees token or password", async () => {
  const { service, store } = makeService();
  const res = await service.login("jan", "secret");
  assert.ok(c.isWellFormedToken(res.token));
  assert.equal(res.user.nameSurname, "Jan Kowalski");
  assert.equal(res.user.class, "2 B");
  const [[id, row]] = [...store.rows];
  assert.equal(id, c.sessionId(res.token));
  const raw = row.payload.toString("latin1");
  assert.ok(!raw.includes("secret") && !raw.includes("jan"));
  assert.equal(c.decrypt(row.payload, c.deriveKey(res.token, PEPPER), id).password, "secret");
});

test("bad credentials → INVALID_CREDENTIALS, nothing stored", async () => {
  const { service, store } = makeService();
  await assert.rejects(service.login("jan", "nope"), { code: "INVALID_CREDENTIALS", status: 401 });
  assert.equal(store.rows.size, 0);
});

test("authenticate: unknown/malformed tokens rejected; works after memory cache is dropped", async () => {
  const { service } = makeService();
  await assert.rejects(service.authenticate("short"), { code: "UNAUTHORIZED" });
  await assert.rejects(service.authenticate(c.generateToken()), { code: "UNAUTHORIZED" });
  const { token } = await service.login("jan", "secret");
  service.entries.clear();
  const ctx = await service.authenticate(token);
  const g = await service.call(ctx, null, (cl) => cl.info.getGrades());
  assert.equal(g[0].name, "Matematyka");
});

test("expired Librus session → silent re-login and retry, new cookies persisted", async () => {
  const { service, world, store } = makeService();
  const { token } = await service.login("jan", "secret");
  const ctx = await service.authenticate(token);
  world.expireAll = true;
  const n = await service.call(ctx, null, (cl) => cl.info.getLuckyNumber());
  assert.equal(n, 7);
  assert.equal(world.logins, 2);
  const id = c.sessionId(token);
  const payload = c.decrypt(store.rows.get(id).payload, c.deriveKey(token, PEPPER), id);
  assert.equal(payload.cookies.sid, "sid-2");
});

test("password changed in Librus → LIBRUS_REAUTH_FAILED and session deleted", async () => {
  const { service, world, store } = makeService();
  const { token } = await service.login("jan", "secret");
  const ctx = await service.authenticate(token);
  world.accounts.jan = "changed";
  world.expireAll = true;
  await assert.rejects(service.call(ctx, null, (cl) => cl.info.getLuckyNumber()), { code: "LIBRUS_REAUTH_FAILED" });
  assert.equal(store.rows.size, 0);
  await assert.rejects(service.authenticate(token), { code: "UNAUTHORIZED" });
});

test("proxy failover on login and on requests", async () => {
  const world = fakeLibrus({ downProxies: new Set(["socks5://a:1"]) });
  const { service } = makeService({ proxies: ["socks5://a:1", "socks5://b:1"], world });
  const { token } = await service.login("jan", "secret");
  const ctx = await service.authenticate(token);
  assert.equal(ctx.entry.payload.proxy, "socks5://b:1");

  world.downProxies = new Set(["socks5://b:1"]);
  service.proxies.benchedUntil.clear();
  const n = await service.call(ctx, null, (cl) => cl.info.getLuckyNumber());
  assert.equal(n, 7);
  assert.equal(ctx.entry.payload.proxy, "socks5://a:1");
});

test("all proxies down → LIBRUS_UNAVAILABLE", async () => {
  const world = fakeLibrus({ downProxies: new Set(["socks5://a:1", "socks5://b:1"]) });
  const { service } = makeService({ proxies: ["socks5://a:1", "socks5://b:1"], world });
  await assert.rejects(service.login("jan", "secret"), { code: "LIBRUS_UNAVAILABLE", status: 502 });
});

test("response cache and logout", async () => {
  const { service, store } = makeService();
  const { token } = await service.login("jan", "secret");
  const ctx = await service.authenticate(token);
  let calls = 0;
  const fn = async () => ++calls;
  assert.equal(await service.call(ctx, "k", fn), 1);
  assert.equal(await service.call(ctx, "k", fn), 1);
  await service.logout(token);
  assert.equal(store.rows.size, 0);
  assert.equal(service.responses.size, 0);
  await assert.rejects(service.authenticate(token), { code: "UNAUTHORIZED" });
});

test("sliding expiry is refreshed in the store", async () => {
  let t = Date.now();
  const { service, store } = makeService({ now: () => t });
  const { token } = await service.login("jan", "secret");
  const id = c.sessionId(token);
  const before = store.rows.get(id).expiresAt.getTime();
  t += 10 * 60 * 1000;
  await service.authenticate(token);
  assert.ok(store.rows.get(id).expiresAt.getTime() > before);
});
