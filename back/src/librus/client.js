"use strict";
// librus-api, extended so that every request goes through a proxy (SOCKS5, HTTP or HTTPS CONNECT).
//
// Upstream builds its axios instance with axios-cookiejar-support, which refuses
// custom http(s) agents. We override _initializeCaller() and attach cookie-aware
// agents ourselves (http-cookie-agent wrapping socks-/https-proxy-agent), keeping all of
// the library's auth flow and HTML parsers untouched.

const axios = require("axios");
const { CookieJar } = require("tough-cookie");
const { createCookieAgent, HttpCookieAgent, HttpsCookieAgent } = require("http-cookie-agent/http");
const { SocksProxyAgent } = require("socks-proxy-agent");
const { HttpsProxyAgent } = require("https-proxy-agent");
const Librus = require("librus-api");
const { LibrusSessionExpired } = require("../errors");

const SocksCookieAgent = createCookieAgent(SocksProxyAgent);
const HttpProxyCookieAgent = createCookieAgent(HttpsProxyAgent);
/**
 * At most PER_PROXY requests at a time through one proxy (for all sessions together; "direct"
 * when there is none). Cheap proxies cap simultaneous connections and drop the rest
 * ("Socket closed"), then refuse logins for a while; one Aktywność load alone is ~16 requests.
 */
const PER_PROXY = 4;
const gates = new Map(); // proxy → { active, queue }
function gate(proxy) {
  const key = proxy || "direct";
  if (!gates.has(key)) gates.set(key, { active: 0, queue: [] });
  return gates.get(key);
}
function acquire(g) {
  if (g.active < PER_PROXY) {
    g.active++;
    return Promise.resolve();
  }
  return new Promise((resolve) => g.queue.push(resolve));
}
function release(g) {
  const next = g.queue.shift();
  if (next) next(); // the slot passes straight to the next request
  else g.active--;
}
/** Wraps an axios instance so that each request holds a slot of its proxy's gate. */
function limitConcurrency(instance, proxy) {
  const g = gate(proxy);
  const done = (config) => {
    if (config?.__slot) {
      config.__slot = false;
      release(g);
    }
  };
  instance.interceptors.request.use(async (config) => {
    await acquire(g);
    config.__slot = true;
    return config;
  });
  instance.interceptors.response.use(
    (res) => (done(res.config), res),
    (err) => {
      done(err?.config);
      throw err;
    }
  );
  return instance;
}

/**
 * HTTPS proxies often have self-signed certificates: the TLS connection TO THE PROXY accepts any.
 * Only that one: `connectOpts` is what https-proxy-agent uses for the proxy socket, while
 * Librus's own certificate (the TLS inside the tunnel) is still verified. Passing
 * rejectUnauthorized to the constructor instead would also reach the Librus connection.
 */
function trustAnyProxyCert(agent) {
  if (agent.proxy?.protocol === "https:") agent.connectOpts.rejectUnauthorized = false;
  return agent;
}

/**
 * socks5://… → SOCKS agent; http://… → HTTP CONNECT tunnel (Librus is HTTPS only);
 * https://… → the same tunnel inside TLS to the proxy (any proxy certificate, see above).
 */
const proxyAgent = (proxy, opts) =>
  /^https?:/.test(proxy) ? trustAnyProxyCert(new HttpProxyCookieAgent(proxy, opts)) : new SocksCookieAgent(proxy, opts);
const PAGE_URL = "https://synergia.librus.pl";
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// Librus REST API, the same JSON API Szkolny.eu reads (Attendances, Grades, …), reached through
// the Synergia web gateway with the web session: GET /refreshToken turns the DZIENNIKSID session
// into an `oauth_token` cookie that /gateway/api/2.0 accepts. (api.librus.pl/OAuth/Token with
// grant_type=password, which Szkolny used for Synergia logins, now answers unsupported_grant_type.)
const REST_URL = `${PAGE_URL}/gateway/api/2.0`;
const REST_REFRESH_URL = `${PAGE_URL}/refreshToken`;

class LibrusRestError extends Error {
  constructor(code, status) {
    super(`Librus REST API: ${code}`);
    this.name = "LibrusRestError";
    this.code = code;
    this.status = status;
  }
}

/** Synergia answers 200 + "Brak dostępu" (no access) when the session is gone. */
function isNoAccessPage(html) {
  return typeof html === "string" && /Brak dost(ę|&#281;|&eogon;)pu/i.test(html) && !/wyloguj/i.test(html);
}

/**
 * Rows of Synergia's "Zadania domowe" table (moje_zadania). librus-api's own parser crashes
 * on the whole list when one row has no "podgląd" button; here such rows are skipped.
 * Columns: przedmiot, nauczyciel, temat, kategoria, data udostępnienia, -, termin, -, status, podgląd.
 */
function parseHomeworkRows($) {
  const out = [];
  $("table.decorated.myHomeworkTable tbody tr").each((_, row) => {
    const td = $(row).children("td");
    const link = /\/podglad\/(\d+)/.exec($(row).html() || "");
    if (!link || td.length < 7) return;
    const cell = (i) => $(td[i]).text().replace(/\s+/g, " ").trim();
    out.push({ id: Number(link[1]), subject: cell(0), user: cell(1), title: cell(2), type: cell(3), from: cell(4), to: cell(6), status: cell(8) });
  });
  return out;
}

class ProxiedLibrus extends Librus {
  /**
   * @param {object} opts
   * @param {string|null} opts.proxy   socks5://… or http://user:pass@host:port, null for direct
   * @param {object|null} opts.cookies tough-cookie serialized jar to restore
   * @param {number} opts.timeoutMs
   */
  constructor({ proxy = null, cookies = null, timeoutMs = 30000 } = {}) {
    const jar = cookies ? CookieJar.deserializeSync(cookies) : new CookieJar();
    super(undefined, { requestTimeout: timeoutMs, proxy, jar });
    // Read-only "Zadania domowe": a list parser that tolerates odd rows (see parseHomeworkRows).
    this.homework.listHomework = (subjectId, from, to) => {
      const form = new FormData();
      form.append("dataOd", from);
      form.append("dataDo", to);
      form.append("przedmiot", String(subjectId));
      form.append("submitFiltr", "Filtruj");
      return this._request("post", "moje_zadania", form).then(parseHomeworkRows);
    };
  }

  // Called from the parent constructor (this.options is already set, `this.cookie` too).
  async _initializeCaller() {
    // Upstream put "TestCookie" into its own fresh jar; use ours (possibly restored) instead.
    if (this.options.jar) this.cookie = this.options.jar;
    const jar = this.cookie;
    if (!jar.getCookiesSync(PAGE_URL).some((c) => c.key === "TestCookie")) {
      jar.setCookieSync("TestCookie=1", PAGE_URL);
    }
    const proxy = this.options.proxy;
    const agentOpts = { cookies: { jar }, keepAlive: true };
    const httpAgent = proxy ? proxyAgent(proxy, agentOpts) : new HttpCookieAgent(agentOpts);
    const httpsAgent = proxy ? proxyAgent(proxy, agentOpts) : new HttpsCookieAgent(agentOpts);
    this.caller = limitConcurrency(axios.create({
      httpAgent,
      httpsAgent,
      proxy: false, // never pick up HTTP(S)_PROXY from env: traffic goes through our proxy agent
      timeout: this.options.requestTimeout,
      maxContentLength: 10 * 1024 * 1024,
      maxBodyLength: 1024 * 1024,
      headers: { "User-Agent": USER_AGENT, Referer: "https://portal.librus.pl/rodzina/synergia/loguj" },
    }), proxy);
  }

  async authorize(login, pass) {
    await this._callerReady;
    return super.authorize(login, pass);
  }

  /** Same as upstream, plus detection of an expired Synergia session. */
  async _request(method, apiFunction, data) {
    await this._callerReady;
    const url = apiFunction.startsWith("https://") ? apiFunction : `${PAGE_URL}/${apiFunction}`;
    const res = await this.caller.request({ method, url, data });
    if (isNoAccessPage(res.data)) throw new LibrusSessionExpired();
    return Librus._loadDocument(res.data);
  }

  async _restRefresh() {
    await this.caller.get(REST_REFRESH_URL, { validateStatus: () => true });
  }

  /**
   * GET gateway/api/2.0/<endpoint> → parsed JSON.
   * 401: refresh the gateway token once; still 401 → the Synergia session itself is gone
   * (LibrusSessionExpired, so LibrusService logs in again and retries).
   */
  async restGet(endpoint) {
    await this._callerReady;
    const hasToken = () => this.cookie.getCookiesSync(`${REST_URL}/`).some((c) => c.key === "oauth_token");
    if (!hasToken()) await this._restRefresh();
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.caller.get(`${REST_URL}/${endpoint}`, {
        headers: { Accept: "application/json" },
        validateStatus: () => true,
      });
      if (res.status === 401) {
        if (attempt === 0) {
          await this._restRefresh();
          continue;
        }
        throw new LibrusSessionExpired();
      }
      if (res.status !== 200 || !res.data || typeof res.data !== "object") {
        throw new LibrusRestError(res.data?.Code || res.data?.Message || `http_${res.status}`, res.status);
      }
      return res.data;
    }
    throw new LibrusSessionExpired();
  }

  /** Raw attendance page (parsed by ./attendance.js; librus-api's getAbsences mis-groups semesters). */
  getAttendancePage() {
    return this._request("get", "przegladaj_nb/uczen");
  }

  async _getFile(path) {
    await this._callerReady;
    return super._getFile(path);
  }

  serializeCookies() {
    return this.cookie.serializeSync();
  }
}

module.exports = { ProxiedLibrus, parseHomeworkRows, isNoAccessPage, LibrusRestError, PER_PROXY, trustAnyProxyCert };
