"use strict";
// Live departures from MZDiK Radom. Session tokens are obtained and kept on the
// server; clients never see them (see api-contracts/03-buses.md).

const unpacker = require("unpacker");
const { E } = require("../errors");
const { departuresRequest, streetsRequest, parseDepartures } = require("./soap");
const defaultLog = require("../logger");

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
const DEPARTURES_CACHE_MS = 15 * 1000;
const TIMEOUT_MS = 10 * 1000;

/** Extracts { cookieToken, scriptPath } from the MZDiK homepage HTML. */
function parseHomepage(html) {
  const part = String(html).split('<script src="cache/js/')[1];
  if (!part) throw new Error("MZDiK homepage: token script not found");
  return { cookieToken: part.slice(0, 24), scriptPath: part.slice(0, 47) };
}

/** Extracts the request token `s` from the packed MZDiK JS. */
function parseRequestToken(packedJs) {
  const unpacked = unpacker.unpack(packedJs);
  const part = unpacked.split("\\');s=\\'")[1];
  if (!part) throw new Error("MZDiK script: request token not found");
  return part.split("\\';WebSe")[0];
}

class BusService {
  constructor({ stops, baseUrl = "http://rkm.mzdik.radom.pl", fetchImpl = fetch, log = defaultLog, now = Date.now }) {
    Object.assign(this, { stops, baseUrl, fetchImpl, log, now });
    this.tokens = null;
    this.tokensPromise = null;
    this.cache = new Map(); // stopId → { exp, value }
    this.inflight = new Map(); // stopId → Promise
  }

  async _fetch(url, init = {}) {
    const res = await this.fetchImpl(url, {
      ...init,
      headers: { "user-agent": USER_AGENT, ...(init.headers || {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`MZDiK HTTP ${res.status}`);
    return res.text();
  }

  async _loadTokens() {
    const { cookieToken, scriptPath } = parseHomepage(await this._fetch(`${this.baseUrl}/`));
    const requestToken = parseRequestToken(await this._fetch(`${this.baseUrl}/cache/js/${scriptPath}`));
    // Same as the original site: a first call "activates" the server-side session.
    await this._soap("GetStreets", streetsRequest(requestToken), cookieToken);
    return { cookieToken, requestToken };
  }

  /**
   * Single-flight token load. Pass the tokens that turned out to be expired as
   * `stale`: if someone already replaced them, the fresh ones are reused.
   */
  async getTokens(stale = null) {
    if (this.tokensPromise) return this.tokensPromise;
    if (this.tokens && this.tokens !== stale) return this.tokens;
    this.tokensPromise = this._loadTokens()
      .then((t) => {
        this.tokens = t;
        return t;
      })
      .finally(() => {
        this.tokensPromise = null;
      });
    return this.tokensPromise;
  }

  _soap(action, body, cookieToken) {
    return this._fetch(`${this.baseUrl}/PublicService.asmx`, {
      method: "POST",
      headers: {
        "content-type": "text/xml;charset=UTF-8",
        cookie: `ASP.NET_SessionId=${cookieToken}`,
        soapaction: `http://PublicService/${action}`,
      },
      body,
    });
  }

  async _departures(stopId) {
    let stale = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const tokens = await this.getTokens(stale);
      const xml = await this._soap("CNR_GetRealDepartures", departuresRequest(stopId, tokens.requestToken), tokens.cookieToken);
      const parsed = parseDepartures(xml, new Date(this.now()));
      if (parsed) return parsed;
      this.log.info("buses.tokenExpired");
      stale = tokens;
    }
    throw new Error("MZDiK token refresh did not help");
  }

  /** @returns {Promise<{stop:{id,name}, fetchedAt:string, departures:object[]}>} */
  async departures(stopId) {
    const stop = this.stops.get(stopId);
    if (!stop) throw E.notFound("Stop");

    const hit = this.cache.get(stop.id);
    if (hit && hit.exp > this.now()) return hit.value;
    if (this.inflight.has(stop.id)) return this.inflight.get(stop.id);

    const p = this._departures(stop.id)
      .then(({ name, departures }) => {
        const value = { stop: { id: stop.id, name: name || stop.name }, fetchedAt: new Date(this.now()).toISOString(), departures };
        this.cache.set(stop.id, { exp: this.now() + DEPARTURES_CACHE_MS, value });
        return value;
      })
      .catch((err) => {
        this.log.error("buses.departures.failed", { stopId: stop.id, err: this.log.describeError(err) });
        throw E.busesUnavailable();
      })
      .finally(() => this.inflight.delete(stop.id));
    this.inflight.set(stop.id, p);
    return p;
  }

  sweep() {
    const t = this.now();
    for (const [k, v] of this.cache) if (v.exp <= t) this.cache.delete(k);
  }
}

module.exports = { BusService, parseHomepage, parseRequestToken };
