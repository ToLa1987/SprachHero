import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import worker from "../worker/index.mjs";
import { exportDeviceBackup, importDeviceBackup } from "../src/core/device-backup.js";

const site = "https://sprachhero-private.example.workers.dev";
const makeCode = () => randomBytes(18).toString("hex");
const env = {
  ACCESS_CODE: makeCode(), SESSION_SECRET: makeCode() + randomBytes(14).toString("hex"),
  LOGIN_LIMIT: { limit: async () => ({ success: true }) },
  ASSETS: { fetch: request => new Response(new URL(request.url).pathname, {
    headers: { "Content-Type": new URL(request.url).pathname.endsWith(".wav") ? "audio/wav" : "text/plain" }
  }) }
};
const fetchWorker = (path, init, bindings = env) => worker.fetch(new Request(site + path, init), bindings);
const unlock = (code, bindings = env, origin = site) => fetchWorker("/__access/unlock", {
  method: "POST", headers: { Origin: origin, "CF-Connecting-IP": "192.0.2.1" },
  body: new URLSearchParams({ code })
}, bindings);

test("alle privaten URLs werden vor dem Assets-Binding geprüft", async () => {
  const bindings = { ...env, ASSETS: { fetch: () => assert.fail("Asset ohne Freischaltung") } };
  const root = await fetchWorker("/", {}, bindings);
  assert.equal(root.status, 401);
  assert.match(await root.text(), /type="password"/);
  for (const path of ["/index.html", "/app.js", "/data/sprachhero_en.csv", "/%61pp.js",
    "/assets/hero.png", "/assets/sfx/levelup.wav", "/manifest.json", "/service-worker.js", "/api/test"]) {
    assert.equal((await fetchWorker(path, {}, bindings)).status, 401, path);
    assert.equal((await fetchWorker(path, { method: "HEAD" }, bindings)).status, 401, path);
  }
  assert.equal((await fetchWorker("/app.js", {}, { ...bindings, ACCESS_CODE: "" })).status, 503);
});

test("Freischaltung, Cookie, erneuter Aufruf, Ablauf und Widerruf", async context => {
  const response = await unlock(env.ACCESS_CODE);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/");
  const setCookie = response.headers.get("Set-Cookie");
  assert.match(setCookie, /^__Host-sprachhero-access=.*; Path=\/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax$/);
  const cookie = setCookie.split(";")[0];
  const init = { headers: { Cookie: cookie } };
  assert.equal(await (await fetchWorker("/", init)).text(), "/index.html");
  const asset = await fetchWorker("/app.js", init);
  assert.equal(asset.headers.get("Cache-Control"), "private, no-store");
  assert.equal(asset.headers.get("X-SprachHero-Private-Asset"), "1");
  const audio = await fetchWorker("/assets/sfx/levelup.wav", { headers: { Cookie: cookie, Range: "bytes=0-1" } });
  assert.equal(audio.status, 206);
  assert.equal(await audio.text(), "/a");
  assert.equal((await fetchWorker("/", { headers: { Cookie: cookie.replace(/.$/, "x") } })).status, 401);
  assert.equal((await fetchWorker("/", init, { ...env, ACCESS_CODE: makeCode() })).status, 401);
  assert.equal((await fetchWorker("/", init, { ...env, SESSION_SECRET: randomBytes(32).toString("hex") })).status, 401);
  const expiration = Number(cookie.split("=")[1].split(".")[0]);
  context.mock.method(Date, "now", () => expiration * 1000);
  assert.equal((await fetchWorker("/", init)).status, 401);
});

test("falscher Code, fremde Herkunft und Rate Limit", async () => {
  assert.equal((await unlock("incorrect")).status, 401);
  assert.equal((await unlock(env.ACCESS_CODE, env, "https://example.net")).status, 403);
  const throttled = await unlock(env.ACCESS_CODE, { ...env, LOGIN_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get("Retry-After"), "60");
});

function memoryStorage(initial) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key: index => [...map.keys()][index],
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key)
  };
}

test("Gesamtsicherung übernimmt Daten verlustfrei und schützt vorhandene Zielwerte", () => {
  const entries = {
    sprachhero_users: '[{"id":"1","name":"Test"}]',
    sprachhero_current_user: '1',
    sprachhero_global_v7: '{"darkMode":true}',
    sprachhero_progress_v7: '{"1":{"la":{}}}',
    sprachhero_last_story_v1: '{"1":"comic"}',
    quests_1: '{"done":true}',
    learn_state_1_la: '{"index":5}',
    learn_speech_rate: '0.8'
  };
  const source = memoryStorage({ ...entries, unrelated: "secret" });
  const target = memoryStorage({});
  const archive = JSON.parse(JSON.stringify(exportDeviceBackup(source)));
  assert.deepEqual(archive.entries, entries);
  importDeviceBackup(target, archive);
  assert.deepEqual({ ...exportDeviceBackup(target).entries }, entries);
  assert.throws(() => importDeviceBackup(memoryStorage({ sprachhero_users: "[]" }), archive), /bereits andere/);
  const failing = memoryStorage({});
  const save = failing.setItem;
  failing.setItem = (key, value) => {
    if (key === "sprachhero_global_v7") throw new Error("quota");
    save(key, value);
  };
  assert.throws(() => importDeviceBackup(failing, archive), /Browserspeicher/);
  assert.equal(failing.length, 0);
});

test("privater Service Worker nutzt alte Dateien nur bei Netzfehlern und löscht den Cache bei 401", async () => {
  const listeners = {};
  const cacheEntries = new Map();
  let network;
  const source = await readFile(new URL("../service-worker.js", import.meta.url), "utf8");
  const cache = {
    addAll: async keys => {
      for (const key of keys) assert.ok(existsSync("." + new URL(key).pathname), key);
    },
    match: async request => cacheEntries.get(request.url)?.clone(),
    put: async (request, response) => cacheEntries.set(request.url, response)
  };
  runInNewContext(source, {
    PRIVATE_ACCESS: true, Request, Response, URL,
    self: { registration: { scope: site + "/" },
      addEventListener: (name, fn) => { listeners[name] = fn; }, skipWaiting() {} },
    caches: { open: async () => cache, delete: async () => cacheEntries.clear() },
    fetch: () => network()
  });
  let installation;
  listeners.install({ waitUntil: promise => { installation = promise; } });
  await installation;
  async function load() {
    let result;
    listeners.fetch({ request: new Request(site + "/app.js"), respondWith: promise => { result = promise; } });
    return result;
  }
  network = () => new Response("App", { headers: { "X-SprachHero-Private-Asset": "1" } });
  assert.equal(await (await load()).text(), "App");
  network = () => { throw new Error("offline"); };
  assert.equal(await (await load()).text(), "App");
  network = () => new Response("Dienst nicht verfügbar", { status: 503 });
  assert.equal((await load()).status, 503);
  network = () => new Response("Freischalten", { status: 401 });
  assert.equal((await load()).status, 401);
  network = () => { throw new Error("offline"); };
  assert.equal((await load()).type, "error");
});
