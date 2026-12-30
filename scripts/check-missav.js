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
    btoa: btoa,
    unescape: unescape,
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
      "var nativeOpen = function () { return null; };\n" +
      "function toast(message, isError, ms) { hooks.toasts.push({ message: message, isError: !!isError, ms: ms }); }\n" +
      "function openExternal(url) { hooks.opened.push(url); }\n" +
      "function openBlankTab() { return { type: 'test' }; }\n" +
      "function navigateTab(tab, url) { openExternal(url); }\n" +
      "function copyText() { return false; }\n" +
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
  hooks.location = { hostname: "www.btsow.yachts" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "btsow.yachts subdomain should use the fallback host test");
  hooks.location = { hostname: "btsow.yachts" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "btsow.yachts should use the fallback host test");
  hooks.location = { hostname: "btsow.garden" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "btsow.garden should use the fallback host test");
  hooks.location = { hostname: "www.btsow.garden" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "btsow.garden subdomain should use the fallback host test");
  hooks.location = { hostname: "bt1.btsow.me" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "bt1.btsow.me should use the Classic host test");
  hooks.location = { hostname: "so2.btsow.top" };
  assert(viaApi(source, hooks).usesBtsowPage() === true, "so2.btsow.top should use the Classic host test");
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

  assert(version === "1.21.0", "unexpected version " + version);
  assert(via.indexOf("openBlankTab") !== -1, "BTSOW open should reserve a tab synchronously");
  assert(via.indexOf("BTSOW 搜索后端暂时不可用") !== -1, "BTSOW fallback should explain backend outage");
  assert(cold.indexOf("search?key=") !== -1 && cold.indexOf("&ap=1") !== -1, "BTSOW library should build so2 query search URL");
  assert(via.indexOf("https://bt1.btsow.me/#q=") !== -1 || via.indexOf("cold.entryUrl(term)") !== -1, "BTSOW fallback should open bt1 shell with hash q=");
  assert(cold.indexOf("driveShellSearch") !== -1, "BTSOW library should drive bt1 iframe search");
  assert(cold.indexOf("function entryUrl(") !== -1 && cold.indexOf("/#q=") !== -1, "BTSOW library entryUrl should use hash so the shell does not forward ?q=");
  assert(via.indexOf("PROMO_CORNER_RE") !== -1, "Via should match corner promo ads like 黄果短剧");
  assert(via.indexOf("hidePromoCornerAds") !== -1, "Via should sweep promo corner ads by text");
  assert(readme.indexOf("**" + version + "**") !== -1, "README version should match @version");
  assert(readme.indexOf("延迟最低") === -1, "README should describe ordered NAS failover");
  assert(readme.indexOf("可以复制磁力") === -1, "README should not advertise the removed copy button");
  ["tellme.pw", "btsow.icu", "btsow.garden", "btsow.yachts", "btsow.lat", "btsow.com", "btsow.live", "bt1.btsow.me", "so2.btsow.top", "sukebei.nyaa.si", "nyaa.si", "10.10.10.10", "10.144.0.1"].forEach(function (host) {
    assert(meta.indexOf("@connect      " + host) !== -1, "missing @connect " + host);
  });
  assert(meta.indexOf("@connect      *") !== -1, "missing @connect *");
  ["GM_xmlhttpRequest", "GM_getValue", "GM_setValue"].forEach(function (grant) {
    assert(meta.indexOf("@grant        " + grant) !== -1, "missing @grant " + grant);
  });
  ["btsow.garden", "btsow.yachts", "btsow.lat", "btsow.com", "btsow.live", "bt1.btsow.me", "so2.btsow.top", "missav.ai", "thisav.com"].forEach(function (host) {
    assert(meta.indexOf("*://" + host + "/*") !== -1, "missing @match " + host);
    assert(meta.indexOf("*://*." + host + "/*") !== -1, "missing subdomain @match " + host);
  });
  assert(bundledMeta.indexOf("@require") === -1, "released userscript must not @require remote files");
  assert(via.indexOf("https://btsow.live/search/") === -1, "MissAV search must not hardcode btsow.live");
  ["var BTSOW_CSS", "html.btsow-cold", "function nasApi", "uiauth", "drive/v1/task", "function nasSubmit"].forEach(function (needle) {
    assert(via.indexOf(needle) === -1, "missav.js still contains inlined BTSOW/NAS logic: " + needle);
  });
  assert(via.indexOf("cold.searchUrl(code)") !== -1, "BTSOW button should call BtsowCold.searchUrl");
  assert(via.indexOf("https://sukebei.nyaa.si/?page=rss&s=seeders&o=desc&q=") !== -1, "sukebei button should query the public RSS search");
  assert(via.indexOf('label.textContent = "sukebei"') !== -1, "sukebei button label should stay sukebei");
  assert(via.indexOf("btsow.nextElementSibling !== sukebei") !== -1, "sukebei button should sit immediately after BTSOW");
  assert(via.indexOf("function parseSukebeiRss(") !== -1, "Via should parse Sukebei RSS");
  assert(via.indexOf("magnet:?xt=urn:btih:") !== -1, "Sukebei items should become magnet links for NAS");
  assert(via.indexOf('openMagnetSheet(items, "Sukebei")') !== -1, "sukebei should reuse the magnet sheet");
  assert(via.indexOf('heading === "Sukebei"') !== -1, "only the Sukebei sheet should copy a clicked item name");
  assert(via.indexOf('toast("已复制")') !== -1, "clicking a Sukebei item name should confirm 已复制");
  assert(via.indexOf("copyText(item.href)") !== -1, "Sukebei item name click should copy the magnet download link");
  assert(via.indexOf("via-m-name-copy") !== -1, "Sukebei item names should be marked as copy targets");
  assert(via.indexOf("cold.invalidateOrigin(origin)") !== -1, "a failed origin should call invalidateOrigin");
  assert(via.indexOf("new window.NasXunleiButton(") !== -1, "magnet NAS button should use NasXunleiButton");
  assert(via.indexOf("NasXunleiButton.openSettings") !== -1, "NAS settings should use the shared dialog");
  assert(via.indexOf("window.startBtsow()") !== -1, "BTSOW hosts should start the shared UI");
  ["function sortMagnets(", "function injectAdCss(", "function installPlayerTaps(", "PLAYER_CONTROLS_ENABLED = false"].forEach(function (needle) {
    assert(via.indexOf(needle) !== -1, "Via player, ad, or magnet sort code is missing: " + needle);
  });
  ["createProbeRace", "submitOrdered", "不再尝试下一个地址", "icon: true"].forEach(function (needle) {
    assert(via.indexOf(needle) === -1, "missav.js should keep the new library behavior in vendor/: " + needle);
  });
  assert(nas.indexOf("var VERSION = '2.2.0';") !== -1, "NAS library should stay bts_web_tool 2.2.0");
  assert(cold.indexOf("var VERSION = '2.4.7';") !== -1, "BTSOW library should be bts_web_tool 2.4.7");
  assert(cold.indexOf("FALLBACK_HOSTS = ['btsow.garden', 'btsow.yachts', 'btsow.lat', 'btsow.com', 'btsow.live', 'bt1.btsow.me', 'bt2.btsow.me', 'so2.btsow.top']") !== -1, "BTSOW library should probe SPA and Classic hosts");
  assert(cold.indexOf("magnet/detail/hash/") !== -1, "BTSOW library should recognize Classic detail paths");
  assert(cold.indexOf("magnetOpen") !== -1, "BTSOW library should recognize Classic magnetOpen");
  assert(cold.indexOf("icon: true") !== -1, "search rows should mount an icon-only NAS button");
  assert(cold.indexOf("cold-copy") === -1, "search rows should not ship a copy button");
  assert(count(bundled, "var VERSION = '2.2.0';") === 1, "bundle should inline the 2.2.0 NAS library once");
  assert(count(bundled, "var VERSION = '2.4.7';") === 1, "bundle should inline the 2.4.7 BTSOW library once");
  assert(count(bundled, "drive/v1/task") === count(nas, "drive/v1/task"), "bundle should contain the NAS library once");
  assert(count(bundled, "html.btsow-cold") === count(cold, "html.btsow-cold"), "bundle should contain the cold CSS once");
  const nasAt = bundled.indexOf("window.NasXunleiButton = NasXunleiButton");
  const coldAt = bundled.indexOf("window.BtsowCold = {");
  const viaAt = bundled.indexOf("var BTN_ATTR");
  assert(nasAt > 0 && coldAt > nasAt && viaAt > coldAt, "bundle order should be NAS library, BTSOW library, then Via script");
  assert(bundled.indexOf("// ==UserScript==") === 0, "bundle must start with the userscript header");
  const sourcePin = read("vendor/SOURCE");
  assert(sourcePin.indexOf("commit: 9c671a75972e6c0ed92c37df307c888f9b0b71f1") !== -1, "vendor pin drifted");
  assert(sourcePin.indexOf("branch: main") !== -1, "vendored libraries should be pinned from bts_web_tool main");
  assert(sourcePin.indexOf("https://github.com/Elijah-Neverdie/bts_web_tool") !== -1, "vendor pin should name the upstream repo");
  assert(via.indexOf("btsow\\.(garden|lat|com|live|yachts|me|top)") !== -1, "fallback host test should include Classic btsow.me/top hosts");
  assert(via.indexOf("object-fit:cover") !== -1, "fullscreen crop should use object-fit cover");
  assert(via.indexOf("function holdSkipBar()") !== -1, "skip bar should hold after a click");
  assert(via.indexOf("function skipMediaReady(") !== -1, "skip bar should wait until the seeked position is buffered");
  assert(via.indexOf("function maybeStartSkipHold()") !== -1, "skip bar countdown should start only after the media is ready");
  assert(via.indexOf('addEventListener("canplay"') !== -1 || via.indexOf('"canplay"') !== -1, "skip bar should listen for canplay after a seek");
  assert(via.indexOf("readyState") !== -1 && via.indexOf("HAVE_FUTURE_DATA") !== -1, "skip ready check should require canplay-level readyState");
  assert(via.indexOf("#via-skip-bar{position:absolute;left:0;right:0;top:50%") !== -1, "skip bar should sit at the vertical center of the video");
  assert(via.indexOf("bottom:56px") === -1, "skip bar should no longer sit above the bottom control bar");
  assert(via.indexOf("function layoutSkipBar(") !== -1, "skip bar should inset itself away from side controls");
  assert(via.indexOf('rewind.className = "via-skip-row"') !== -1, "each skip side should have a rewind row");
  assert(via.indexOf('forward.className = "via-skip-row"') !== -1, "each skip side should have a forward row");
  assert(via.indexOf("fill(left)") !== -1 && via.indexOf("fill(right)") !== -1, "left and right skip sides should both get the six-button layout");
  assert(via.indexOf("#via-skip-bar .via-skip-group{display:flex;flex-direction:column;") !== -1, "skip groups should stack two rows");
  assert(via.slice(via.indexOf("function startSkipHoldCountdown()"), via.indexOf("function startSkipHoldCountdown()") + 500).indexOf("2000") !== -1, "skip bar hold should last 2 seconds");
  assert(via.slice(via.indexOf("function holdSkipBar()"), via.indexOf("function holdSkipBar()") + 700).indexOf("2000") === -1, "clicking a skip button must not start the 2 second hold immediately");
  assert(readme.indexOf("scripts/vendor-bts-libs.sh") !== -1, "README should document how to refresh the libraries");
  assert(readme.indexOf("node scripts/bundle-missav.js") !== -1, "README should document the bundle command");
}

const MAGNET_HASH = "0123456789abcdef0123456789abcdef01234567";

function finishGm(opts, response) {
  if (response && response.fail) {
    if (typeof opts.onerror === "function") opts.onerror(response);
    return { abort: function () {} };
  }
  if (typeof opts.onload === "function") opts.onload(response || { status: 200, responseText: "", finalUrl: opts.url });
  return { abort: function () {} };
}

function nasPage(opts, dropCreate) {
  const url = opts.url || "";
  const method = opts.method || "GET";
  const MB = 80 * 1024 * 1024;
  if (url.indexOf("device/info/watch") !== -1) {
    return { status: 200, responseText: JSON.stringify({ target: "device-1" }) };
  }
  if (url.indexOf("drive/v1/files") !== -1) {
    return {
      status: 200,
      responseText: JSON.stringify({ files: [{ name: "迅雷测试", id: "fold-1", params: { RealPath: "/迅雷测试/" } }] })
    };
  }
  if (url.indexOf("drive/v1/tasks") !== -1) return { status: 200, responseText: JSON.stringify({ tasks: [] }) };
  if (url.indexOf("drive/v1/resource/list") !== -1) {
    return {
      status: 200,
      responseText: JSON.stringify({
        list_id: "L1",
        list: {
          resources: [{
            name: "Demo",
            is_dir: true,
            file_count: 1,
            dir: { resources: [{ name: "a.mp4", is_dir: false, file_size: String(MB), file_index: 0 }] }
          }]
        }
      })
    };
  }
  if (method === "POST" && url.indexOf("drive/v1/task") !== -1) {
    if (dropCreate) return { fail: true, status: 0, responseText: "" };
    return { status: 200, responseText: JSON.stringify({ task: { id: "t1", name: "Demo" } }) };
  }
  if (url.indexOf("index.cgi") !== -1) {
    const headers = opts.headers || {};
    if (headers.Authorization || headers.authorization) {
      return { status: 200, responseText: '<html><script>function uiauth(value){return "tok-1"}</script></html>' };
    }
    return { status: 200, responseText: "probe" };
  }
  return { fail: true, status: 0, responseText: "" };
}

function nasRouter(calls, dropCreate) {
  return function (opts) {
    calls.push(opts.url);
    return finishGm(opts, nasPage(opts, dropCreate));
  };
}

function classHas(node, name) {
  return String(node && node.className || "").split(/\s+/).indexOf(name) !== -1;
}

function makeDocument() {
  const nodes = [];
  function matches(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (sel === ".file") return classHas(node, "file");
    if (sel === ".data-row") return classHas(node, "data-row");
    if (sel === ".nasxl-btn") return classHas(node, "nasxl-btn");
    if (sel === ".cold-copy") return classHas(node, "cold-copy");
    if (sel === 'a[href*="/magnet/detail/"]') {
      return node.tagName === "A" && String(node.getAttribute("href") || "").indexOf("/magnet/detail/") !== -1;
    }
    if (sel === "main.q-page .q-gutter-sm a.q-btn.bg-red") {
      return node.tagName === "A" && classHas(node, "q-btn") && classHas(node, "bg-red");
    }
    if (sel === "textarea.magnet-link") return node.tagName === "TEXTAREA" && classHas(node, "magnet-link");
    return false;
  }
  function walk(node, visit) {
    const kids = node.children || [];
    let i;
    for (i = 0; i < kids.length; i++) {
      visit(kids[i]);
      walk(kids[i], visit);
    }
  }
  function queryAll(root, sel) {
    const out = [];
    walk(root, function (node) {
      if (matches(node, sel)) out.push(node);
    });
    return out;
  }
  function createElement(tag) {
    const node = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      children: [],
      parentNode: null,
      style: { setProperty: function () {} },
      attrs: {},
      className: "",
      id: "",
      textContent: "",
      innerHTML: "",
      title: "",
      value: "",
      type: "",
      disabled: false
    };
    node.classList = {
      add: function (name) {
        const parts = String(node.className || "").split(/\s+/).filter(Boolean);
        if (parts.indexOf(name) === -1) parts.push(name);
        node.className = parts.join(" ");
      },
      contains: function (name) { return classHas(node, name); }
    };
    node.setAttribute = function (key, value) {
      node.attrs[key] = String(value);
      if (key === "id") node.id = String(value);
    };
    node.getAttribute = function (key) {
      return Object.prototype.hasOwnProperty.call(node.attrs, key) ? node.attrs[key] : null;
    };
    node.appendChild = function (child) {
      child.parentNode = node;
      node.children.push(child);
      return child;
    };
    node.removeChild = function (child) {
      const at = node.children.indexOf(child);
      if (at >= 0) node.children.splice(at, 1);
      child.parentNode = null;
      return child;
    };
    node.insertAdjacentElement = function (where, child) {
      const parent = node.parentNode;
      const at = parent ? parent.children.indexOf(node) : -1;
      if (!parent || at < 0) return null;
      child.parentNode = parent;
      parent.children.splice(where === "afterend" ? at + 1 : at, 0, child);
      return child;
    };
    node.addEventListener = function () {};
    node.removeEventListener = function () {};
    node.querySelector = function (sel) {
      const found = queryAll(node, sel);
      return found.length ? found[0] : null;
    };
    node.querySelectorAll = function (sel) { return queryAll(node, sel); };
    node.closest = function (sel) {
      let cur = node.parentNode;
      while (cur) {
        if (matches(cur, sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    };
    nodes.push(node);
    return node;
  }
  const doc = {
    nodeType: 9,
    readyState: "complete",
    createElement: createElement,
    getElementById: function (id) {
      let i;
      for (i = 0; i < nodes.length; i++) if (nodes[i].id === id) return nodes[i];
      return null;
    },
    addEventListener: function () {}
  };
  doc.documentElement = createElement("html");
  doc.head = createElement("head");
  doc.body = createElement("body");
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.querySelector = function (sel) {
    const found = queryAll(doc.documentElement, sel);
    return found.length ? found[0] : null;
  };
  doc.querySelectorAll = function (sel) { return queryAll(doc.documentElement, sel); };
  return doc;
}

function armBtsow(sandbox, doc, pathname) {
  function Observer() {}
  Observer.prototype.observe = function () {};
  Observer.prototype.disconnect = function () {};
  sandbox.document = doc;
  sandbox.location = { hostname: "btsow.lat", host: "btsow.lat", pathname: pathname || "/search/TEST" };
  sandbox.MutationObserver = Observer;
}

async function checkParallelProbe() {
  const requests = [];
  const sandbox = loadLibraries(function (opts) {
    const rec = { url: opts.url, aborted: false, done: false, opts: opts };
    requests.push(rec);
    rec.release = function (response) {
      if (rec.done || rec.aborted) return;
      rec.done = true;
      finishGm(opts, response);
    };
    return {
      abort: function () { rec.aborted = true; }
    };
  });
  function hosted(host) {
    return requests.filter(function (rec) { return rec.url.indexOf(host) !== -1; });
  }
  const pending = sandbox.BtsowCold.searchUrl("SSIS-001");
  assert(hosted("https://btsow.garden/").length === 1, "probe should start btsow.garden immediately");
  assert(hosted("https://btsow.yachts/").length === 1, "probe should start btsow.yachts immediately");
  assert(hosted("https://btsow.lat/").length === 1, "probe should start btsow.lat immediately");
  assert(hosted("https://btsow.com/").length === 1, "probe should start btsow.com immediately");
  assert(hosted("https://btsow.live/").length === 1, "probe should start btsow.live immediately");
  assert(hosted("tellme.pw").length === 1, "tellme.pw should refresh in parallel and not block the race");
  hosted("https://btsow.com/")[0].release({ status: 200, responseText: appHtml(), finalUrl: "https://btsow.com/search/btsow" });
  assert(await pending === "https://btsow.com/search/SSIS-001", "the first confirmed search app should win");
  assert(hosted("https://btsow.garden/")[0].aborted === true, "the garden probe should be aborted after another origin wins");
  assert(hosted("https://btsow.yachts/")[0].aborted === true, "the yachts probe should be aborted after another origin wins");
  assert(hosted("https://btsow.lat/")[0].aborted === true, "a later probe should be aborted after the first success");
  assert(hosted("https://btsow.live/")[0].aborted === true, "the remaining built-in probe should be aborted");
  assert(hosted("https://btsow.com/")[0].aborted === false, "the winning probe should stay open");
  assert(hosted("tellme.pw")[0].aborted === false, "the portal refresh should not be aborted with the probes");
  assert(hosted("tellme.pw")[0].done === false, "searchUrl should resolve before tellme.pw answers");

  const before = requests.length;
  assert(await sandbox.BtsowCold.searchUrl("SSIS-002") === "https://btsow.com/search/SSIS-002", "a successful origin stays cached");
  assert(requests.length === before, "a cached origin should not probe again until it fails");

  sandbox.BtsowCold.invalidateOrigin("https://btsow.com");
  const again = sandbox.BtsowCold.searchUrl("SSIS-003");
  const lat = requests.filter(function (rec) {
    return rec.url.indexOf("https://btsow.lat/") === 0 && !rec.aborted && !rec.done;
  });
  assert(lat.length === 1, "invalidateOrigin should start a new parallel probe");
  lat[0].release({ status: 200, responseText: appHtml(), finalUrl: lat[0].url });
  assert(await again === "https://btsow.lat/search/SSIS-003", "after a failure the next successful origin should be used, got " + await again);
}

function checkSearchRowIcons() {
  const search = loadLibraries(function (opts) { return finishGm(opts, { fail: true, status: 0, responseText: "" }); });
  const doc = makeDocument();
  const row = doc.createElement("div");
  const link = doc.createElement("a");
  row.className = "data-row";
  link.className = "file";
  link.setAttribute("href", "/magnet/detail/" + MAGNET_HASH.toUpperCase());
  link.textContent = "Example Name";
  row.appendChild(link);
  doc.body.appendChild(row);
  armBtsow(search, doc, "/search/TEST");
  assert(search.startBtsow() === true, "startBtsow should mount the shared BTSOW UI");
  assert(row.children.length === 2, "a search row should gain one button and no copy control, got " + row.children.length);
  assert(classHas(row.children[0], "nasxl-btn--icon") === true, "the search-row download control should be icon-only");
  assert(row.children[0].getAttribute("aria-label") === "Download To Nas", "the icon button should keep the Download To Nas name");
  assert(row.children[0].title === "Download To Nas", "the icon button title should stay Download To Nas");
  assert(row.children[0].textContent === "", "the search-row button should not show a text label");
  assert(String(row.children[0].innerHTML).indexOf("<svg") !== -1, "the search-row button should show the download icon");
  assert(row.children[1] === link, "the icon should sit before the result title");
  assert(doc.querySelector(".cold-copy") === null, "search results should not have a copy button");
  assert(doc.documentElement.classList.contains("btsow-cold") === true, "startBtsow should still apply the cold theme");

  const detailDoc = makeDocument();
  const client = detailDoc.createElement("a");
  const box = detailDoc.createElement("textarea");
  client.className = "q-btn bg-red";
  client.setAttribute("href", "#bt");
  client.textContent = "Open with BT Client";
  box.className = "magnet-link";
  box.value = "magnet:?xt=urn:btih:" + MAGNET_HASH;
  detailDoc.body.appendChild(client);
  detailDoc.body.appendChild(box);
  const detail = loadLibraries(function (opts) { return finishGm(opts, { fail: true, status: 0, responseText: "" }); });
  armBtsow(detail, detailDoc, "/magnet/detail/" + MAGNET_HASH);
  assert(detail.startBtsow() === true, "detail pages should start the shared UI");
  assert(client.parentNode.children[1] && client.parentNode.children[1].textContent === "Download To Nas", "detail NAS button should stay a text button");
  assert(classHas(client.parentNode.children[1], "nasxl-btn--icon") === false, "detail NAS button should not switch to icon-only");
}

async function checkNasFailover() {
  const magnet = "magnet:?xt=urn:btih:" + MAGNET_HASH;
  const legacyStore = loadLibraries(function () { return { abort: function () {} }; });
  legacyStore.GM_setValue("nas_cfg", JSON.stringify({ ip: "10.144.0.1", user: "me", pass: "pw" }));
  const legacyCfg = legacyStore.NasXunleiButton.getConfig();
  assert(legacyCfg.ip === "10.144.0.1", "legacy single-IP config should keep ip");
  assert(legacyCfg.ips.length === 1 && legacyCfg.ips[0] === "10.144.0.1", "legacy single-IP config should become a one-item list");

  const stored = loadLibraries(function () { return { abort: function () {} }; });
  stored.localStorage.setItem("via-missav-nas_cfg", JSON.stringify({ ip: "10.144.0.1", user: "stored", pass: "pw" }));
  const fromStorage = stored.NasXunleiButton.getConfig();
  assert(fromStorage.ip === "10.144.0.1" && fromStorage.user === "stored", "via-missav-nas_cfg should still load when GM has no value");
  assert(fromStorage.ips.length === 1 && fromStorage.ips[0] === "10.144.0.1", "stored single-IP config should stay one address");

  const orderedCalls = [];
  let sawLaterDuringFirst = false;
  const ordered = loadLibraries(function (opts) {
    orderedCalls.push(opts.url);
    if (opts.url.indexOf("10.1.1.1") !== -1) {
      sawLaterDuringFirst = orderedCalls.some(function (url) {
        return url.indexOf("2001:db8::44") !== -1 || url.indexOf("10.9.9.9") !== -1;
      });
      return finishGm(opts, { fail: true, status: 0, responseText: "" });
    }
    if (opts.url.indexOf("10.9.9.9") !== -1) return finishGm(opts, { fail: true, status: 0, responseText: "should-not" });
    return finishGm(opts, nasPage(opts, false));
  });
  ordered.GM_setValue("nas_cfg", JSON.stringify({
    ip: "10.1.1.1",
    ips: ["10.1.1.1", "2001:db8::44", "10.9.9.9"],
    user: "me",
    pass: "secret"
  }));
  const moved = await ordered.NasXunleiButton.submit(magnet);
  assert(sawLaterDuringFirst === false, "NAS addresses should be tried one at a time");
  assert(moved.status === "ok", "submit should succeed on the first reachable address, got " + moved.status);
  assert(orderedCalls.some(function (url) { return url.indexOf("http://[2001:db8::44]:2345/") === 0 && url.indexOf("drive/v1/task") !== -1 && url.indexOf("drive/v1/tasks") === -1; }), "IPv6 submit should use a bracketed host");
  assert(orderedCalls.some(function (url) { return url.indexOf("10.9.9.9") !== -1; }) === false, "failover should stop after the first accepted submit");

  const stopCalls = [];
  const stop = loadLibraries(nasRouter(stopCalls, false));
  stop.GM_setValue("nas_cfg", JSON.stringify({ ips: ["10.8.8.1", "10.8.8.2"], user: "me", pass: "secret" }));
  const stopped = await stop.NasXunleiButton.submit(magnet);
  assert(stopped.status === "ok", "the first configured address should be able to accept the task");
  assert(stopCalls.every(function (url) { return url.indexOf("10.8.8.1") !== -1; }), "a successful submit should not continue down the list");
  assert(stopCalls.some(function (url) { return url.indexOf("10.8.8.2") !== -1; }) === false, "the next address should stay unused after success");

  const legacyCalls = [];
  const legacy = loadLibraries(nasRouter(legacyCalls, false));
  legacy.GM_setValue("nas_cfg", JSON.stringify({ ip: "10.144.0.1", user: "me", pass: "secret" }));
  const legacyResult = await legacy.NasXunleiButton.submit(magnet);
  assert(legacyResult.status === "ok", "legacy nas_cfg should still submit");
  assert(legacyCalls.every(function (url) { return url.indexOf("10.144.0.1") !== -1; }), "legacy single-IP config should only contact that address");
  assert(legacyCalls.some(function (url) { return url.indexOf("10.10.10.10") !== -1; }) === false, "a saved IP should not also try the default addresses");

  const droppedCalls = [];
  const dropped = loadLibraries(nasRouter(droppedCalls, true));
  dropped.GM_setValue("nas_cfg", JSON.stringify({ ips: ["10.6.6.1", "10.6.6.2"], user: "me", pass: "secret" }));
  let dropError = null;
  try {
    await dropped.NasXunleiButton.submit(magnet);
  } catch (err) {
    dropError = err;
  }
  assert(dropError && String(dropError.message).indexOf("不再尝试下一个地址") !== -1, "a dropped create should not be retried on the next address");
  assert(droppedCalls.some(function (url) { return url.indexOf("10.6.6.2") !== -1; }) === false, "the next address should not be contacted after the create was sent");

  const defaultCalls = [];
  let sawSecondDuringFirst = false;
  const defaults = loadLibraries(function (opts) {
    defaultCalls.push(opts.url);
    if (opts.url.indexOf("10.10.10.10") !== -1) {
      sawSecondDuringFirst = defaultCalls.some(function (url) { return url.indexOf("10.144.0.1") !== -1; });
      return finishGm(opts, { fail: true, status: 0, responseText: "" });
    }
    return finishGm(opts, nasPage(opts, false));
  });
  defaults.GM_setValue("nas_cfg", JSON.stringify({ user: "me", pass: "secret" }));
  const defaultResult = await defaults.NasXunleiButton.submit(magnet);
  assert(sawSecondDuringFirst === false, "default addresses should be tried in order");
  assert(defaultResult.status === "ok", "an empty address list should fall through to the second default");
  assert(defaultCalls.some(function (url) {
    return url.indexOf("http://10.144.0.1:2345/") === 0 && url.indexOf("drive/v1/task") !== -1 && url.indexOf("drive/v1/tasks") === -1;
  }), "the second default address should be the one that accepts the task");
}

function sukebeiApi(source) {
  const names = ["decodeXml", "xmlTag", "sukebeiDate", "sukebeiMagnet", "parseSukebeiRss"];
  const body = names.map(function (name) { return extractFunction(source, name); }).join("\n");
  return vm.runInNewContext(
    "(function () {\n" + body + "\nreturn { parseSukebeiRss: parseSukebeiRss, sukebeiMagnet: sukebeiMagnet };\n})()",
    {},
    { timeout: 1000 }
  );
}

function checkSukebeiRss() {
  const xml = [
    "<rss><channel>",
    "<item>",
    "<title>[中文字幕] SSIS-001 Demo &amp; More</title>",
    "<link>https://sukebei.nyaa.si/download/1.torrent</link>",
    "<pubDate>Tue, 28 Oct 2025 20:19:51 -0000</pubDate>",
    "<nyaa:seeders>12</nyaa:seeders>",
    "<nyaa:leechers>3</nyaa:leechers>",
    "<nyaa:infoHash>30291c52bb72d46affc1574ec01a4e16fc28a292</nyaa:infoHash>",
    "<nyaa:size>2.0 GiB</nyaa:size>",
    "<nyaa:trusted>Yes</nyaa:trusted>",
    "<nyaa:remake>No</nyaa:remake>",
    "</item>",
    "<item>",
    "<title>skip-me</title>",
    "<nyaa:infoHash>not-a-hash</nyaa:infoHash>",
    "</item>",
    "</channel></rss>"
  ].join("");
  [read("missav.js"), read("missav-pc.user.js")].forEach(function (source) {
    const api = sukebeiApi(source);
    const items = api.parseSukebeiRss(xml);
    assert(items.length === 1, "Sukebei RSS should keep items with a 40-char infoHash, got " + items.length);
    assert(items[0].name === "[中文字幕] SSIS-001 Demo & More", "Sukebei title should decode XML entities, got " + items[0].name);
    assert(items[0].size === "2.0 GiB", "Sukebei size should come from nyaa:size");
    assert(items[0].seeders === "12" && items[0].leechers === "3", "Sukebei seeders and leechers should be kept");
    assert(items[0].date === "2025-10-28", "Sukebei date should use the RSS pubDate, got " + items[0].date);
    assert(items[0].tags.indexOf("trusted") !== -1, "trusted torrents should keep a tag");
    assert(items[0].href.indexOf("magnet:?xt=urn:btih:30291c52bb72d46affc1574ec01a4e16fc28a292") === 0, "Sukebei magnet should use the infoHash");
    assert(items[0].href.indexOf("&dn=") !== -1, "Sukebei magnet should include the display name");
    assert(api.parseSukebeiRss("<html>no rss</html>").length === 0, "non-RSS responses should parse as empty");
  });
  const pc = read("missav-pc.user.js");
  const pcMeta = metadata(pc);
  assert(pc.indexOf("@version      1.3.0") !== -1, "PC userscript version should be 1.3.0");
  assert(pc.indexOf("MissAV PC 辅助 1.3.0") !== -1, "PC userscript name should show 1.3.0");
  assert(pc.indexOf("https://sukebei.nyaa.si/?page=rss&s=seeders&o=desc&q=") !== -1, "PC sukebei button should query the public RSS search");
  assert(pc.indexOf('label.textContent = "sukebei"') !== -1, "PC sukebei button label should stay sukebei");
  assert(pc.indexOf("via-missav-sukebei-btn") !== -1, "PC userscript should keep the sukebei button id");
  assert(pc.indexOf("btsow.nextElementSibling !== sukebei") !== -1, "PC sukebei button should sit immediately after BTSOW");
  assert(pc.indexOf('openMagnetSheet(items, "Sukebei")') !== -1, "PC sukebei should reuse the magnet sheet");
  assert(pc.indexOf('heading === "Sukebei"') !== -1, "PC should copy names only in the Sukebei sheet");
  assert(pc.indexOf('toast("已复制")') !== -1, "PC Sukebei item name click should confirm 已复制");
  assert(pc.indexOf("copyText(item.href)") !== -1, "PC Sukebei item name click should copy the magnet download link");
  assert(pc.indexOf("Download To Nas") !== -1, "PC Sukebei list should keep Download To Nas");
  ["btsow.garden", "btsow.yachts", "btsow.lat", "btsow.com", "btsow.live"].forEach(function (host) {
    assert(pcMeta.indexOf("*://" + host + "/*") !== -1, "PC missing @match " + host);
    assert(pcMeta.indexOf("@connect      " + host) !== -1, "PC missing @connect " + host);
  });
  assert(pc.indexOf('BTSOW_FALLBACK_HOSTS = ["btsow.garden", "btsow.yachts", "btsow.lat", "btsow.com", "btsow.live", "bt1.btsow.me", "bt2.btsow.me", "so2.btsow.top"]') !== -1, "PC should probe garden with the other official hosts");
  assert(pc.indexOf("via-skip-bar") === -1, "PC userscript should stay without the Via skip bar");
  assert(pc.indexOf("holdSkipBar") === -1, "PC userscript should stay without the skip-bar hold timer");
}

function checkSkipMediaReady() {
  const source = read("missav.js");
  const ready = vm.runInNewContext("(" + extractFunction(source, "skipMediaReady") + ")", {}, { timeout: 1000 });
  function video(opts) {
    return {
      seeking: !!opts.seeking,
      readyState: opts.readyState,
      currentTime: opts.currentTime,
      duration: opts.duration,
      ended: !!opts.ended,
      buffered: {
        length: opts.ranges.length,
        start: function (i) { return opts.ranges[i][0]; },
        end: function (i) { return opts.ranges[i][1]; }
      }
    };
  }
  assert(ready(video({ seeking: true, readyState: 4, currentTime: 10, duration: 100, ranges: [[0, 20]] })) === false, "seeking video is not ready");
  assert(ready(video({ seeking: false, readyState: 2, currentTime: 10, duration: 100, ranges: [[8, 20]] })) === false, "HAVE_CURRENT_DATA is not enough to start the hold");
  assert(ready(video({ seeking: false, readyState: 3, currentTime: 10, duration: 100, ranges: [[0, 4]] })) === false, "current time outside buffered ranges is not ready");
  assert(ready(video({ seeking: false, readyState: 3, currentTime: 10, duration: 100, ranges: [[9.9, 10.05]] })) === false, "a buffered current frame without lookahead is still buffering");
  assert(ready(video({ seeking: false, readyState: 3, currentTime: 10, duration: 100, ranges: [[9.5, 12]] })) === true, "canplay-level readyState plus buffered lookahead should start the hold");
  assert(ready(video({ seeking: false, readyState: 4, currentTime: 99.8, duration: 100, ranges: [[99.6, 100]] })) === true, "the end of the video can be ready without extra lookahead");
}

async function main() {
  checkSources();
  checkSkipMediaReady();
  checkSukebeiRss();
  checkUsesBtsowPage();
  await checkLibrarySearchUrl();
  await checkParallelProbe();
  checkSearchRowIcons();
  await checkNasFailover();
  await checkViaSearch();
  process.stdout.write("missav bundle checks passed\n");
}

main().catch(function (err) {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
