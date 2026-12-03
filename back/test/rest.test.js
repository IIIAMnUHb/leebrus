"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { ProxiedLibrus } = require("../src/librus/client");
const { LibrusSessionExpired } = require("../src/errors");

const GW = "https://synergia.librus.pl/gateway/api/2.0";

/**
 * Fake axios: /refreshToken sets the oauth_token cookie (as Synergia does), gateway answers
 * from `script` (a function of the request count).
 */
async function fake(respond) {
  const client = new ProxiedLibrus({ timeoutMs: 1000 });
  await client._callerReady;
  const calls = [];
  client.caller = {
    get: async (url) => {
      calls.push(url);
      if (url.endsWith("/refreshToken")) {
        client.cookie.setCookieSync(`oauth_token=T${calls.length}; Path=/`, "https://synergia.librus.pl/");
        return { status: 200, data: "" };
      }
      const hasToken = client.cookie.getCookiesSync(`${GW}/`).some((c) => c.key === "oauth_token");
      return respond(url, hasToken, calls);
    },
  };
  return { client, calls };
}

test("gateway: token cookie fetched once via /refreshToken, then reused", async () => {
  const { client, calls } = await fake((url, hasToken) =>
    hasToken ? { status: 200, data: { Attendances: [] } } : { status: 401, data: { Message: "Request is denied" } }
  );
  assert.deepEqual(await client.restGet("Attendances"), { Attendances: [] });
  await client.restGet("Attendances/Types");
  assert.deepEqual(calls, ["https://synergia.librus.pl/refreshToken", `${GW}/Attendances`, `${GW}/Attendances/Types`]);
});

test("gateway: 401 with a token → refresh once and retry", async () => {
  let n = 0;
  const { client, calls } = await fake(() => (++n === 2 ? { status: 401, data: {} } : { status: 200, data: { Grades: [] } }));
  await client.restGet("Grades"); // refresh + 200
  assert.deepEqual(await client.restGet("Grades"), { Grades: [] }); // 401 → refresh → 200
  assert.equal(calls.filter((u) => u.endsWith("/refreshToken")).length, 2);
});

test("gateway: still 401 after refresh → Synergia session expired (service re-logs in)", async () => {
  const { client } = await fake(() => ({ status: 401, data: { Message: "Request is denied" } }));
  await assert.rejects(client.restGet("Grades"), (e) => e instanceof LibrusSessionExpired);
});

test("gateway: other errors are LibrusRestError (attendance falls back to HTML)", async () => {
  const { client } = await fake(() => ({ status: 403, data: { Code: "AccessDeny" } }));
  await assert.rejects(client.restGet("Attendances"), (e) => e.name === "LibrusRestError" && e.code === "AccessDeny");
});
