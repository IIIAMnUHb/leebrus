"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ProxyPool, parseLine, redact } = require("../src/librus/proxies");

test("proxy lines: the usual formats, the scheme taken from the file", () => {
  assert.equal(parseLine("1.2.3.4:1080", "socks5"), "socks5://1.2.3.4:1080");
  assert.equal(parseLine("u:p@1.2.3.4:1080", "socks5"), "socks5://u:p@1.2.3.4:1080");
  assert.equal(parseLine("1.2.3.4:8080:user:pa:ss", "http"), "http://user:pa%3Ass@1.2.3.4:8080");
  assert.equal(parseLine("http://u:p@proxy.example:3128  # office", "http"), "http://u:p@proxy.example:3128");
  assert.equal(parseLine("socks5h://h:1", "socks5"), "socks5h://h:1");
  assert.equal(parseLine("socks5://h:1", "http"), null); // wrong file
  assert.equal(parseLine("proxy.example:443:u:p", "https"), "https://u:p@proxy.example:443");
  assert.equal(parseLine("https://h:443", "http"), null); // TLS proxies go to https.txt
  assert.equal(parseLine("http://h:80", "https"), null);
  assert.equal(parseLine("just-a-host", "http"), null);
  assert.equal(parseLine("  # comment", "http"), null);
  assert.equal(redact("http://user:secret@h:3128"), "http://h:3128");
  assert.equal(redact("https://user:secret@h:443"), "https://h:443");
});

test("pool from a directory: both files, invalid lines by number, reload keeps the bench", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proxies-"));
  fs.writeFileSync(path.join(dir, "socks5.txt"), "# SOCKS5\n1.1.1.1:1080\nbroken\n\n2.2.2.2:1080:u:p\n");
  fs.writeFileSync(path.join(dir, "http.txt"), "3.3.3.3:8080\n");
  fs.writeFileSync(path.join(dir, "https.txt"), "proxy.example:443:u:p\n");
  const pool = ProxyPool.fromDir(dir, { random: () => 0 });
  assert.deepEqual(pool.urls, ["socks5://1.1.1.1:1080", "socks5://u:p@2.2.2.2:1080", "http://3.3.3.3:8080", "https://u:p@proxy.example:443"]);
  assert.deepEqual(pool.summary(), { socks5: 2, http: 1, https: 1 });
  fs.rmSync(path.join(dir, "https.txt"));
  pool.reload();
  const first = pool.reload();
  assert.equal(first.changed, false);
  assert.deepEqual(first.invalid, [{ file: "socks5.txt", line: 3 }]);

  pool.markBad("http://3.3.3.3:8080");
  pool.markBad("socks5://1.1.1.1:1080");
  fs.writeFileSync(path.join(dir, "socks5.txt"), "2.2.2.2:1080:u:p\n");
  assert.equal(pool.reload().changed, true);
  assert.deepEqual(pool.urls, ["socks5://u:p@2.2.2.2:1080", "http://3.3.3.3:8080"]);
  assert.deepEqual([...pool.benchedUntil.keys()], ["http://3.3.3.3:8080"]);
  assert.equal(pool.pick(), "socks5://u:p@2.2.2.2:1080");

  fs.rmSync(path.join(dir, "socks5.txt"));
  fs.rmSync(path.join(dir, "http.txt"));
  pool.reload();
  assert.equal(pool.enabled, false); // no files → direct
  assert.equal(pool.pick(), null);
});

test("the client builds an HTTP CONNECT agent for http:// proxies and SOCKS for socks5://", async () => {
  const { ProxiedLibrus } = require("../src/librus/client");
  const { HttpsProxyAgent } = require("https-proxy-agent");
  const { SocksProxyAgent } = require("socks-proxy-agent");
  const http = new ProxiedLibrus({ proxy: "http://u:p@127.0.0.1:3128" });
  const socks = new ProxiedLibrus({ proxy: "socks5://127.0.0.1:1080" });
  await Promise.all([http._callerReady, socks._callerReady].map((p) => Promise.resolve(p).catch(() => {})));
  assert.ok(http.caller.defaults.httpsAgent instanceof HttpsProxyAgent);
  assert.ok(socks.caller.defaults.httpsAgent instanceof SocksProxyAgent);
});

test("a proxy refusing our credentials is benched for 30 minutes, other failures for 5", () => {
  const { BENCH_MS, AUTH_BENCH_MS } = require("../src/librus/proxies");
  const pool = new ProxyPool(["socks5://a:1", "socks5://b:1"], { now: () => 0 });
  pool.markBad("socks5://a:1", new Error("Socks5 Authentication failed"));
  pool.markBad("socks5://b:1", new Error("Socket closed"));
  assert.equal(pool.benchedUntil.get("socks5://a:1"), AUTH_BENCH_MS);
  assert.equal(pool.benchedUntil.get("socks5://b:1"), BENCH_MS);
});

test("no more than PER_PROXY requests at a time through one proxy, for all clients together", async (t) => {
  const http = require("node:http");
  const { ProxiedLibrus, PER_PROXY } = require("../src/librus/client");
  let active = 0;
  let peak = 0;
  const server = http.createServer((req, res) => {
    active++;
    peak = Math.max(peak, active);
    setTimeout(() => {
      active--;
      res.end(req.url === "/fail" ? "" : "ok");
    }, 30);
  });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const a = new ProxiedLibrus({});
  const b = new ProxiedLibrus({});
  await Promise.all([a._callerReady, b._callerReady]);
  const calls = [];
  for (let i = 0; i < 12; i++) calls.push((i % 2 ? a : b).caller.get(`${base}/${i}`));
  calls.push(a.caller.get(`${base}/missing`, { timeout: 1 }).catch(() => "failed")); // errors free their slot too
  const results = await Promise.all(calls);
  assert.equal(peak, PER_PROXY);
  assert.equal(results.length, 13);
  const after = await a.caller.get(`${base}/again`);
  assert.equal(after.data, "ok");
});

test("HTTPS proxy: TLS to the proxy, then CONNECT with Proxy-Authorization", async (t) => {
  const { execFileSync } = require("node:child_process");
  const tls = require("node:tls");
  const http = require("node:http");
  const net = require("node:net");
  const { HttpsProxyAgent } = require("https-proxy-agent");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tlsproxy-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost",
    "-addext", "subjectAltName=DNS:localhost", "-keyout", path.join(dir, "k.pem"), "-out", path.join(dir, "c.pem")], { stdio: "ignore" });
  const cert = fs.readFileSync(path.join(dir, "c.pem"));

  const target = http.createServer((req, res) => res.end("hello through tls"));
  await new Promise((r) => target.listen(0, r));
  let auth = null;
  // Minimal HTTPS proxy: TLS server that understands CONNECT.
  const proxy = tls.createServer({ key: fs.readFileSync(path.join(dir, "k.pem")), cert }, (sock) => {
    sock.once("data", (buf) => {
      const head = buf.toString();
      auth = /proxy-authorization: basic (\S+)/i.exec(head)?.[1];
      const [host, port] = head.split(" ")[1].split(":");
      const up = net.connect(Number(port), host, () => {
        sock.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        up.pipe(sock).pipe(up);
      });
    });
  });
  await new Promise((r) => proxy.listen(0, r));
  t.after(() => (proxy.close(), target.close()));

  const agent = new HttpsProxyAgent(`https://u:p%3Aq@localhost:${proxy.address().port}`, { ca: cert });
  const body = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${target.address().port}/`, { agent }, (res) => {
      let s = "";
      res.on("data", (d) => (s += d)).on("end", () => resolve(s));
    }).on("error", reject);
  });
  assert.equal(body, "hello through tls");
  assert.equal(Buffer.from(auth, "base64").toString(), "u:p:q");

  // The app accepts any proxy certificate (self-signed here, no `ca`)...
  const { trustAnyProxyCert } = require("../src/librus/client");
  const https = require("node:https");
  const loose = () => trustAnyProxyCert(new HttpsProxyAgent(`https://localhost:${proxy.address().port}`));
  const plain = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${target.address().port}/`, { agent: loose() }, (res) => {
      let s = "";
      res.on("data", (d) => (s += d)).on("end", () => resolve(s));
    }).on("error", reject);
  });
  assert.equal(plain, "hello through tls");
  // ...but the server behind the tunnel (Librus) must still prove its certificate.
  const tlsTarget = https.createServer({ key: fs.readFileSync(path.join(dir, "k.pem")), cert }, (req, res) => res.end("x"));
  await new Promise((r) => tlsTarget.listen(0, r));
  t.after(() => tlsTarget.close());
  await assert.rejects(
    new Promise((resolve, reject) => https.get(`https://localhost:${tlsTarget.address().port}/`, { agent: loose() }, resolve).on("error", reject)),
    /self.signed|certificate/i
  );

  const { ProxiedLibrus } = require("../src/librus/client");
  const c = new ProxiedLibrus({ proxy: "https://u:p@localhost:443" });
  await Promise.resolve(c._callerReady).catch(() => {});
  assert.ok(c.caller.defaults.httpsAgent instanceof HttpsProxyAgent);
  assert.equal(c.caller.defaults.httpsAgent.proxy.protocol, "https:");
  assert.equal(c.caller.defaults.httpsAgent.connectOpts.rejectUnauthorized, false); // the proxy socket only
  assert.notEqual(c.caller.defaults.httpsAgent.options?.rejectUnauthorized, false); // not the Librus TLS
});
