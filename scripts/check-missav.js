#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { bundle } = require("./bundle-missav");

const root = path.resolve(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function fail(message) {
  throw new Error(message);
}

function assert(cond, message) {
  if (!cond) fail(message);
}

function extractFunction(source, name) {
  const start = source.indexOf("function " + name + "(");
  if (start < 0) fail("missing function " + name);
  let i = source.indexOf("{", start);
  let depth = 0;
  for (; i < source.length; i++) {
    const ch = source.charAt(i);
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  fail("unclosed function " + name);
}

function metadata(text) {
  const end = text.indexOf("// ==/UserScript==");
  if (text.indexOf("// ==UserScript==") !== 0 || end < 0) fail("userscript header missing");
  return text.slice(0, end);
}

function count(text, needle) {
  let n = 0;
  let at = 0;
  while ((at = text.indexOf(needle, at)) !== -1) {
    n += 1;
    at += needle.length;
  }
  return n;
}

function memoryStorage() {
  const data = {};
  return {
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem: function (key, value) { data[key] = String(value); },
    removeItem: function (key) { delete data[key]; }
  };
}

function loadLibraries(gm) {
  const store = {};
  const sandbox = {
    window: null,
    console: console,
    localStorage: memoryStorage(),
    GM_getValue: function (key, fallback) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : fallback;
    },
    GM_setValue: function (key, value) { store[key] = value; },
    GM_xmlhttpRequest: gm
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read("vendor/nas-xunlei-button.lib.js") + "\n" + read("vendor/btsow-cold.lib.js"), sandbox, { timeout: 1000 });
  return sandbox;
}

function portalHtml() {
  return '<div class="tm-links"><a href="https://btsow.lat/">lat</a><a href="https://btsow.com/">com</a></div>';
}

function appHtml() {
  return "<!doctype html><script src=\"/static/bts.min.js\"></script>";
}

function gmRouter(routes) {
  return function (opts) {
    const hit = routes(opts.url);
    const response = hit || { status: 0, responseText: "", finalUrl: "" };
    if (response.fail) {
      if (typeof opts.onerror === "function") opts.onerror(response);
      return;
    }
    if (typeof opts.onload === "function") opts.onload(response);
  };
}

async function checkLibrarySearchUrl() {
  let latAlive = true;
  const sandbox = loadLibraries(gmRouter(function (url) {
    if (url.indexOf("https://tellme.pw/btsow") === 0) {
      return { status: 200, responseText: portalHtml(), finalUrl: url };
    }
    if (url.indexOf("https://btsow.lat/") === 0) {
      if (!latAlive) return { status: 200, responseText: "<html class=\"tm-page\">", finalUrl: "https://tellme.pw/btsow" };
      return { status: 200, responseText: appHtml(), finalUrl: url };
    }
    if (url.indexOf("https://btsow.com/") === 0) {
      return { status: 200, responseText: appHtml(), finalUrl: url };
    }
    return { fail: true, status: 0, responseText: "" };
  }));
  const first = await sandbox.BtsowCold.searchUrl("ABP-123");
  assert(first === "https://btsow.lat/search/ABP-123", "searchUrl should use the probed official origin, got " + first);
  sandbox.BtsowCold.invalidateOrigin("https://btsow.lat");
  latAlive = false;
  const second = await sandbox.BtsowCold.searchUrl("ABP-123");
  assert(second === "https://btsow.com/search/ABP-123", "invalidateOrigin should force another official origin, got " + second);
  assert(typeof sandbox.NasXunleiButton === "function", "NasXunleiButton should load before BTSOW uses it");
  assert(typeof sandbox.startBtsow === "function", "startBtsow should be exported");
}

function viaApi(source, hooks) {
  const names = [
    "btsowOriginOf",
    "btsowGm",
    "btsowResponseText",
    "classifyBtsowResponse",
    "probeBtsowOrigin",
    "openBtsowSearch",
    "usesBtsowPage"
  ];
  const body = names.map(function (name) { return extractFunction(source, name); }).join("\n");
  const factory = vm.runInNewContext(
    "(function (hooks) {\n" +
      "var window = hooks.window;\n" +
      "var location = hooks.location;\n" +
      "var GM_xmlhttpRequest = hooks.gm;\n" +
      "var GM = undefined;\n" +
      "function toast(message, isError, ms) { hooks.toasts.push({ message: message, isError: !!isError, ms: ms }); }\n" +
      "function openExternal(url) { hooks.opened.push(url); }\n" +
      body + "\n" +
      "return { openBtsowSearch: openBtsowSearch, classifyBtsowResponse: classifyBtsowResponse, usesBtsowPage: usesBtsowPage };\n" +
    "})",
    {},
    { timeout: 1000 }
  );
  return factory(hooks);
}

function donePromise(api, code) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () { reject(new Error("openBtsowSearch did not finish")); }, 1000);
    api.openBtsowSearch(code, function () {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function checkViaSearch() {
  const source = read("missav.js");
  const opened = [];
  const toasts = [];
  const invalidated = [];
  let step = 0;
  const hooks = {
    opened: opened,
    toasts: toasts,
    location: { hostname: "missav.ai" },
    window: {
      BtsowCold: {
        searchUrl: function (code) {
          step += 1;
          if (step === 1) return Promise.resolve("https://btsow.live/search/" + code);
          return Promise.resolve("https://btsow.com/search/" + code);
        },
        invalidateOrigin: function (origin) { invalidated.push(origin); },
        isHost: function () { return false; }
      }
    },
    gm: gmRouter(function (url) {
      if (url === "https://btsow.live/search/btsow") {
        return { status: 200, responseText: "<div class=\"tm-page\"></div>", finalUrl: "https://tellme.pw/btsow" };
      }
      if (url === "https://btsow.com/search/btsow") {
        return { status: 200, responseText: appHtml(), finalUrl: url };
      }
      return { fail: true, status: 0, responseText: "" };
    })
  };
  const api = viaApi(source, hooks);
  await donePromise(api, "SSIS-001");
  assert(invalidated.length === 1 && invalidated[0] === "https://btsow.live", "a failed origin must be invalidated, got " + invalidated.join(","));
  assert(opened.length === 1 && opened[0] === "https://btsow.com/search/SSIS-001", "retry should open the next search URL, got " + opened.join(","));
  assert(opened[0].indexOf("https://btsow.live/search/") !== 0, "the opened URL must not stay on the failed btsow.live search");

  opened.length = 0;
  invalidated.length = 0;
  toasts.length = 0;
  hooks.window.BtsowCold.searchUrl = function (code) {
    return Promise.resolve("https://btsow.lat/search/" + code);
  };
  hooks.gm = function (opts) {
    opts.onload({ status: 200, responseText: appHtml(), finalUrl: opts.url });
  };
  const direct = viaApi(source, hooks);
  await donePromise(direct, "ABP-123");
  assert(direct && opened[0] === "https://btsow.lat/search/ABP-123", "a live origin should open searchUrl unchanged, got " + opened[0]);
  assert(invalidated.length === 0, "a live origin must not be invalidated");

  const verdict = api.classifyBtsowResponse({ status: 200, responseText: "", finalUrl: "https://btsow.lat/search/btsow" });
  assert(verdict === "unknown", "empty 200 should stay unknown so the browser can still open it, got " + verdict);
}

function checkUsesBtsowPage() {
  const source = read("missav.js");
  const hooks = {
    opened: [],
    toasts: [],
    location: { hostname: "www.btsow.lat" },
    window: {},
    gm: function () {}
  };
  const api = viaApi(source, hooks);
  assert(api.usesBtsowPage() === true, "btsow.lat subdomain should start the shared BTSOW UI");
  hooks.location = { hostname: "missav.ai" };
  assert(viaApi(source, hooks).usesBtsowPage() === false, "MissAV host should keep the Via player and magnet UI");
  hooks.location = { hostname: "btsow.example" };
  hooks.window = { BtsowCold: { isHost: function (host) { return host === "btsow.example"; } } };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "BtsowCold.isHost should decide BTSOW pages");
}

function checkSources() {
  const via = read("missav.js");
  const nas = read("vendor/nas-xunlei-button.lib.js");
  const cold = read("vendor/btsow-cold.lib.js");
  const readme = read("README.md");
  const bundledPath = bundle();
  const bundled = read(path.relative(root, bundledPath));
  const meta = metadata(via);
  const bundledMeta = metadata(bundled);
  const version = (meta.match(/@version\s+(\S+)/) || [])[1];

  assert(version === "1.15.0", "unexpected version " + version);
  assert(readme.indexOf("**" + version + "**") !== -1, "README version should match @version");
  ["tellme.pw", "btsow.lat", "btsow.com", "btsow.live", "10.10.10.10", "10.144.0.1"].forEach(function (host) {
    assert(meta.indexOf("@connect      " + host) !== -1, "missing @connect " + host);
  });
  assert(meta.indexOf("@connect      *") !== -1, "missing @connect *");
  ["GM_xmlhttpRequest", "GM_getValue", "GM_setValue"].forEach(function (grant) {
    assert(meta.indexOf("@grant        " + grant) !== -1, "missing @grant " + grant);
  });
  ["btsow.lat", "btsow.com", "btsow.live", "missav.ai", "thisav.com"].forEach(function (host) {
    assert(meta.indexOf("*://" + host + "/*") !== -1, "missing @match " + host);
    assert(meta.indexOf("*://*." + host + "/*") !== -1, "missing subdomain @match " + host);
  });
  assert(bundledMeta.indexOf("@require") === -1, "released userscript must not @require remote files");
  assert(via.indexOf("https://btsow.live/search/") === -1, "MissAV search must not hardcode btsow.live");
  ["var BTSOW_CSS", "html.btsow-cold", "function nasApi", "uiauth", "drive/v1/task", "function nasSubmit"].forEach(function (needle) {
    assert(via.indexOf(needle) === -1, "missav.js still contains inlined BTSOW/NAS logic: " + needle);
  });
  assert(via.indexOf("cold.searchUrl(code)") !== -1, "BTSOW button should call BtsowCold.searchUrl");
  assert(via.indexOf("cold.invalidateOrigin(origin)") !== -1, "a failed origin should call invalidateOrigin");
  assert(via.indexOf("new window.NasXunleiButton(") !== -1, "magnet NAS button should use NasXunleiButton");
  assert(via.indexOf("NasXunleiButton.openSettings") !== -1, "NAS settings should use the shared dialog");
  assert(via.indexOf("window.startBtsow()") !== -1, "BTSOW hosts should start the shared UI");
  assert(count(bundled, "drive/v1/task") === count(nas, "drive/v1/task"), "bundle should contain the NAS library once");
  assert(count(bundled, "html.btsow-cold") === count(cold, "html.btsow-cold"), "bundle should contain the cold CSS once");
  const nasAt = bundled.indexOf("window.NasXunleiButton = NasXunleiButton");
  const coldAt = bundled.indexOf("window.BtsowCold = {");
  const viaAt = bundled.indexOf("var BTN_ATTR");
  assert(nasAt > 0 && coldAt > nasAt && viaAt > coldAt, "bundle order should be NAS library, BTSOW library, then Via script");
  assert(bundled.indexOf("// ==UserScript==") === 0, "bundle must start with the userscript header");
  assert(read("vendor/SOURCE").indexOf("commit: e6d20f7220db32bc0de38d2d1fb5bedab890eefe") !== -1, "vendor pin drifted");
  assert(readme.indexOf("scripts/vendor-bts-libs.sh") !== -1, "README should document how to refresh the libraries");
  assert(readme.indexOf("node scripts/bundle-missav.js") !== -1, "README should document the bundle command");
}

async function main() {
  checkSources();
  checkUsesBtsowPage();
  await checkLibrarySearchUrl();
  await checkViaSearch();
  process.stdout.write("missav bundle checks passed\n");
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
