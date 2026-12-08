"use strict";
const { createMemoryStore } = require("../src/sessions/store");
const { LibrusService } = require("../src/librus/service");
const { ProxyPool } = require("../src/librus/proxies");
const { LibrusSessionExpired } = require("../src/errors");

const silentLog = { info() {}, warn() {}, error() {}, describeError: (e) => ({ message: e?.message }) };
const PEPPER = "test-pepper-test-pepper-test-pepper-123";

/**
 * Fake Librus "server": accounts + which proxies are down. Each created client
 * records the proxy it was created with.
 */
function fakeLibrus({ accounts = { jan: "secret" }, downProxies = new Set() } = {}) {
  const world = { accounts, downProxies, created: [], expireAll: false, logins: 0 };
  world.createClient = ({ proxy, cookies }) => {
    let authed = Boolean(cookies && cookies.sid);
    let sid = cookies?.sid || null;
    const netCheck = () => {
      if (proxy && world.downProxies.has(proxy)) {
        const e = new Error("Socks5 proxy rejected connection");
        e.code = "ECONNREFUSED";
        throw e;
      }
    };
    const guard = async () => {
      netCheck();
      if (!authed || world.expireAll) throw new LibrusSessionExpired();
    };
    const client = {
      proxy,
      async authorize(login, pass) {
        netCheck();
        world.logins++;
        if (world.accounts[login] !== pass) {
          const e = new Error("Request failed with status code 403");
          e.response = { status: 403, data: { errors: [{ message: "bad" }] } };
          throw e;
        }
        authed = true;
        world.expireAll = false;
        sid = `sid-${world.logins}`;
      },
      serializeCookies: () => ({ sid }),
      info: {
        getAccountInfo: async () => (await guard(), { student: { nameSurname: "Jan  Kowalski", class: "2 B" }, account: { login: "jan" } }),
        getLuckyNumber: async () => (await guard(), 7),
        getNotifications: async () => (await guard(), { grades: 1 }),
        getGrades: async () => (await guard(), [{ name: "Matematyka", semester: [{ grades: [{ id: 1, value: "5", info: "x" }], tempAverage: 5, average: NaN }], tempAverage: 5, average: NaN }]),
      },
    };
    world.created.push(client);
    return client;
  };
  return world;
}

function makeService({ proxies = [], world = fakeLibrus(), now, demo = null } = {}) {
  const store = createMemoryStore();
  const service = new LibrusService({
    store,
    proxies: new ProxyPool(proxies, { random: () => 0 }),
    pepper: PEPPER,
    createClient: world.createClient,
    log: silentLog,
    ...(now ? { now } : {}),
    demo,
  });
  return { store, service, world };
}

module.exports = { fakeLibrus, makeService, silentLog, PEPPER };
