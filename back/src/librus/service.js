"use strict";
// Turns a client session token into a working, logged-in Librus client.
//
//   token ──SHA-256──▶ row id ──▶ encrypted payload ──HKDF(token, pepper)──▶ { login, password, cookies, proxy }
//
// Handles: login, sticky proxies with failover, silent re-login when the Synergia
// session expires, persisting rotated cookies, and short in-memory caches.

const crypto = require("../security/crypto");
const { E, ApiError, LibrusSessionExpired } = require("../errors");
const { ProxiedLibrus } = require("./client");
const { createDemoClient } = require("./demo");
const mappers = require("./mappers");
const defaultLog = require("../logger");

const NETWORK_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNABORTED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EPIPE",
  "ERR_SOCKET_CLOSED",
]);
const TOUCH_EVERY_MS = 5 * 60 * 1000;
const RESPONSE_CACHE_MS = 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 3;

/** True when the request never got an HTTP answer (proxy down, timeout, DNS...). */
function isNetworkError(err) {
  if (!err || err instanceof ApiError || err instanceof LibrusSessionExpired) return false;
  if (err.response) return false;
  return NETWORK_CODES.has(err.code) || /socks|proxy/i.test(String(err.message)) || err.isAxiosError === true;
}

/** Librus answers bad credentials with 4xx + JSON errors, or without a continuation URL. */
function isCredentialError(err) {
  if (/did not provide a continuation URL/i.test(String(err?.message))) return true;
  const status = err?.response?.status;
  return (status === 400 || status === 401 || status === 403) && Boolean(err.response.data?.errors);
}

class LibrusService {
  constructor({
    store,
    proxies,
    pepper,
    ttlDays = 30,
    clientCacheTtlSec = 600,
    timeoutMs = 30000,
    createClient = (opts) => new ProxiedLibrus(opts),
    log = defaultLog,
    now = Date.now,
    demo = null, // { login, password }: the demo account, served by createDemoClient without Librus
  }) {
    Object.assign(this, { store, proxies, pepper, ttlDays, timeoutMs, createClient, log, now, demo });
    this.clientTtlMs = clientCacheTtlSec * 1000;
    this.entries = new Map(); // session id → decrypted session (in memory only, short-lived)
    this.responses = new Map(); // `${id}|${key}` → { exp, value }
  }

  _expiresAt() {
    return new Date(this.now() + this.ttlDays * 86400000);
  }

  /** Log in to Librus, failing over to another proxy on network errors. */
  _isDemo(login, password) {
    return Boolean(this.demo?.login) && login === this.demo.login && password === this.demo.password;
  }

  async _authorize(login, password, preferredProxy = null) {
    if (this._isDemo(login, password)) return { client: createDemoClient(), proxy: null };
    const tried = [];
    let proxy = preferredProxy && this.proxies.has(preferredProxy) ? preferredProxy : this.proxies.pick();
    for (let attempt = 0; attempt < MAX_LOGIN_ATTEMPTS; attempt++) {
      const client = this.createClient({ proxy, timeoutMs: this.timeoutMs });
      try {
        await client.authorize(login, password);
        return { client, proxy };
      } catch (err) {
        if (isNetworkError(err)) {
          this.log.warn("librus.authorize.network", { attempt, err: this.log.describeError(err) });
          if (!this.proxies.enabled) break;
          this.proxies.markBad(proxy, err);
          tried.push(proxy);
          proxy = this.proxies.pick(tried);
          continue;
        }
        if (isCredentialError(err)) throw E.invalidCredentials();
        this.log.error("librus.authorize.failed", { err: this.log.describeError(err) });
        throw E.librusUnavailable();
      }
    }
    throw E.librusUnavailable();
  }

  async login(login, password) {
    const { client, proxy } = await this._authorize(login, password);

    let info = mappers.me(null);
    try {
      info = mappers.me(await client.info.getAccountInfo());
    } catch (err) {
      // Authorized but Synergia still says "no access": treat as rejected credentials.
      if (err instanceof LibrusSessionExpired) throw E.invalidCredentials();
      this.log.warn("librus.login.accountInfo", { err: this.log.describeError(err) });
    }

    const token = crypto.generateToken();
    const id = crypto.sessionId(token);
    const key = crypto.deriveKey(token, this.pepper);
    const payload = { v: 1, login, password, cookies: client.serializeCookies(), proxy };
    const { createdAt, expiresAt } = await this.store.create({
      id,
      payload: crypto.encrypt(payload, key, id),
      expiresAt: this._expiresAt(),
    });
    this.entries.set(id, this._entry(id, key, payload, { createdAt, expiresAt }, client));

    return {
      token,
      expiresAt: new Date(expiresAt).toISOString(),
      user: {
        nameSurname: info.student.nameSurname || info.account.nameSurname,
        class: info.student.class,
        login: info.account.login || login,
      },
    };
  }

  _entry(id, key, payload, { createdAt, expiresAt }, client = null) {
    const t = this.now();
    return {
      id,
      key,
      payload,
      client,
      createdAt: new Date(createdAt),
      expiresAt: new Date(expiresAt),
      savedCookies: JSON.stringify(payload.cookies),
      lastTouch: t,
      lastUsed: t,
      relogin: null,
    };
  }

  /**
   * Validates a bearer token and returns the session context.
   * Slides the expiry window at most once per TOUCH_EVERY_MS.
   */
  async authenticate(token) {
    if (!crypto.isWellFormedToken(token)) throw E.unauthorized();
    const id = crypto.sessionId(token);
    let entry = this.entries.get(id);

    if (!entry) {
      const row = await this.store.get(id);
      if (!row) throw E.unauthorized();
      const key = crypto.deriveKey(token, this.pepper);
      let payload;
      try {
        payload = crypto.decrypt(row.payload, key, id);
      } catch {
        throw E.unauthorized(); // wrong pepper / tampered row
      }
      entry = this._entry(id, key, payload, row);
      entry.lastTouch = new Date(row.lastUsedAt).getTime();
      this.entries.set(id, entry);
    }

    const t = this.now();
    entry.lastUsed = t;
    if (t - entry.lastTouch > TOUCH_EVERY_MS) {
      const expiresAt = this._expiresAt();
      if (!(await this.store.touch(id, expiresAt))) {
        this._forget(id);
        throw E.unauthorized();
      }
      entry.expiresAt = expiresAt;
      entry.lastTouch = t;
    }
    return { id, entry };
  }

  sessionInfo(ctx) {
    return { createdAt: ctx.entry.createdAt.toISOString(), expiresAt: ctx.entry.expiresAt.toISOString() };
  }

  async logout(token) {
    if (!crypto.isWellFormedToken(token)) return;
    const id = crypto.sessionId(token);
    await this.store.delete(id);
    this._forget(id);
  }

  _forget(id) {
    this.entries.delete(id);
    for (const k of this.responses.keys()) if (k.startsWith(`${id}|`)) this.responses.delete(k);
  }

  /**
   * Run `fn(client)` for the session. `cacheKey` enables the 60 s response cache.
   * @template T
   * @param {{id: string, entry: object}} ctx
   * @param {string|null} cacheKey
   * @param {(client: ProxiedLibrus) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async call(ctx, cacheKey, fn) {
    const rk = cacheKey ? `${ctx.id}|${cacheKey}` : null;
    const hit = rk && this.responses.get(rk);
    if (hit && hit.exp > this.now()) return hit.value;

    const value = await this._run(ctx.entry, fn);
    if (rk) this.responses.set(rk, { exp: this.now() + RESPONSE_CACHE_MS, value });
    return value;
  }

  async _run(entry, fn) {
    if (entry.relogin) await entry.relogin.catch(() => {});
    if (!entry.client && this._isDemo(entry.payload.login, entry.payload.password)) {
      entry.client = createDemoClient();
    }
    if (!entry.client) {
      const proxy =
        entry.payload.proxy && this.proxies.has(entry.payload.proxy) ? entry.payload.proxy : this.proxies.pick();
      entry.payload.proxy = proxy;
      entry.client = this.createClient({ proxy, cookies: entry.payload.cookies, timeoutMs: this.timeoutMs });
    }

    let result;
    try {
      result = await fn(entry.client);
    } catch (err) {
      if (err instanceof LibrusSessionExpired) {
        await this._relogin(entry, false);
      } else if (isNetworkError(err)) {
        this.log.warn("librus.request.network", { err: this.log.describeError(err) });
        this.proxies.markBad(entry.payload.proxy, err);
        await this._relogin(entry, true);
      } else {
        throw this._mapError(err);
      }
        try {
        result = await fn(entry.client);
      } catch (retryErr) {
        throw this._mapError(retryErr);
      }
    }

    await this._persistCookies(entry);
    return result;
  }

  /** Single-flight re-login with the stored credentials. */
  _relogin(entry, changeProxy) {
    if (!entry.relogin) {
      entry.relogin = (async () => {
        try {
          const preferred = changeProxy ? null : entry.payload.proxy;
          const { client, proxy } = await this._authorize(entry.payload.login, entry.payload.password, preferred);
          entry.client = client;
          entry.payload.proxy = proxy;
          entry.savedCookies = null; // force persist
        } catch (err) {
          if (err instanceof ApiError && err.code === "INVALID_CREDENTIALS") {
            await this.store.delete(entry.id);
            this._forget(entry.id);
            throw E.reauthFailed();
          }
          throw err;
        } finally {
          entry.relogin = null;
        }
      })();
    }
    return entry.relogin;
  }

  async _persistCookies(entry) {
    const cookies = entry.client.serializeCookies();
    const serialized = JSON.stringify(cookies);
    if (serialized === entry.savedCookies) return;
    entry.payload.cookies = cookies;
    try {
      await this.store.updatePayload(entry.id, crypto.encrypt(entry.payload, entry.key, entry.id));
      entry.savedCookies = serialized;
    } catch (err) {
      this.log.warn("session.persistCookies", { err: this.log.describeError(err) });
    }
  }

  _mapError(err) {
    if (err instanceof ApiError) return err;
    if (err?.response?.status === 404) return E.notFound();
    this.log.error("librus.request.failed", { err: this.log.describeError(err) });
    return E.librusUnavailable();
  }

  /** Drop idle decrypted sessions and stale cached responses. */
  sweep() {
    const t = this.now();
    for (const [id, e] of this.entries) {
      if (t - e.lastUsed > this.clientTtlMs && !e.relogin) this.entries.delete(id);
    }
    for (const [k, v] of this.responses) if (v.exp <= t) this.responses.delete(k);
  }
}

module.exports = { LibrusService, isNetworkError, isCredentialError };
