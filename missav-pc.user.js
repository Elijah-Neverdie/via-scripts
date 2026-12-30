// ==UserScript==
// @name         MissAV PC 辅助 1.3.0
// @name:zh-CN   MissAV PC 辅助 1.3.0
// @namespace    https://github.com/Elijah-Neverdie/via-scripts
// @version      1.3.0
// @description  PC 浏览器：分享旁增加 BTSOW 搜索（自动探测当前可用官方域名）和 sukebei 搜索；Sukebei 列表点击条目名称可复制下载链接；视频下方“下载”弹出磁力列表，可一键下载到 NAS 迅雷；屏蔽右下角悬浮广告（含短剧推广）。BTSOW 页面使用性冷淡排版，搜索结果可复制磁力，详情页可 Download To Nas。不改动播放器。
// @author       Elijah-Neverdie
// @homepageURL  https://github.com/Elijah-Neverdie/via-scripts
// @updateURL    https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav-pc.user.js
// @downloadURL  https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav-pc.user.js
// @installURL   https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav-pc.user.js
// @match        *://missav.ai/*
// @match        *://*.missav.ai/*
// @match        *://missav.com/*
// @match        *://*.missav.com/*
// @match        *://missav.ws/*
// @match        *://*.missav.ws/*
// @match        *://missav.live/*
// @match        *://*.missav.live/*
// @match        *://thisav.com/*
// @match        *://*.thisav.com/*
// @match        *://btsow.yachts/*
// @match        *://*.btsow.yachts/*
// @match        *://btsow.lat/*
// @match        *://*.btsow.lat/*
// @match        *://btsow.com/*
// @match        *://*.btsow.com/*
// @match        *://btsow.live/*
// @match        *://*.btsow.live/*
// @match        *://btsow.garden/*
// @match        *://*.btsow.garden/*
// @match        *://bt1.btsow.me/*
// @match        *://*.bt1.btsow.me/*
// @match        *://bt2.btsow.me/*
// @match        *://*.bt2.btsow.me/*
// @match        *://*.btsow.me/*
// @match        *://so2.btsow.top/*
// @match        *://*.so2.btsow.top/*
// @match        *://*.btsow.top/*
// @match        *://btsow.top/*
// @run-at       document-start
// @connect      tellme.pw
// @connect      btsow.icu
// @connect      btsow.yachts
// @connect      *.btsow.yachts
// @connect      btsow.lat
// @connect      btsow.com
// @connect      btsow.live
// @connect      btsow.garden
// @connect      *.btsow.garden
// @connect      bt1.btsow.me
// @connect      bt2.btsow.me
// @connect      so2.btsow.top
// @connect      *.btsow.top
// @connect      sukebei.nyaa.si
// @connect      nyaa.si
// @connect      10.10.10.10
// @connect      10.144.0.1
// @connect      *
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_openInTab
// @grant        GM_setClipboard
// ==/UserScript==

(function () {
  "use strict";

  /* PC 版：MissAV 的 BTSOW / Sukebei / 磁力下载 / 右下角浮层广告屏蔽，以及 BTSOW 页面本身。
     不接管播放器，不拦截 window.open。 */

  var BTN_ATTR = "data-via-missav-extra";
  var BTN_ID = "via-missav-extra-btn";
  var SUKEBEI_BTN_ID = "via-missav-sukebei-btn";
  var STYLE_ID = "via-missav-extra-style";
  var AD_STYLE_ID = "via-missav-pc-ad-style";
  var MAGNET_ID = "via-missav-magnets";
  var MAGNET_BTN_ID = "via-missav-magnet-btn";
  var MAX_TRIES = 40;
  var TRY_EVERY_MS = 400;
  var PROMO_CORNER_RE = /黄果|短剧|看短剧|免费短剧|追剧神器|点击安装|立即下载APP|打开APP/;

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function textOf(el) {
    return (el && el.textContent ? el.textContent : "").replace(/\s+/g, " ").trim();
  }

  function compactText(el) {
    return textOf(el).replace(/\s+/g, "");
  }

  function isOurButton(el) {
    return el && (el.id === BTN_ID || el.id === SUKEBEI_BTN_ID || el.id === MAGNET_BTN_ID || el.getAttribute(BTN_ATTR) === "1");
  }

  function isWatchPath() {
    return /\/[a-z]{2,14}-\d{2,6}/i.test(location.pathname || "");
  }

  function lockPage(on) {
    var root = document.documentElement;
    if (!root) return;
    if (on) {
      root.classList.add("via-missav-lock");
      return;
    }
    if (document.getElementById("via-nasxl-dialog")) return;
    if (document.querySelector("#" + MAGNET_ID + ".via-open")) return;
    root.classList.remove("via-missav-lock");
  }

  function toast(message, isError, ms) {
    ensureStyles();
    var el = document.getElementById("via-missav-toast");
    if (!el) {
      if (!document.body) return;
      el = document.createElement("div");
      el.id = "via-missav-toast";
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.setAttribute("data-state", isError ? "error" : "ok");
    el.style.display = "block";
    if (toast.timer) window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(function () {
      el.style.display = "none";
    }, ms || 1800);
  }
  toast.timer = 0;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var parent = document.head || document.documentElement;
    if (!parent) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      "html.via-missav-lock,html.via-missav-lock body{overflow:hidden!important;}" +
      "#" + BTN_ID + ",#" + SUKEBEI_BTN_ID + ",#" + MAGNET_BTN_ID + "{display:inline-flex!important;align-items:center;gap:.4rem;cursor:pointer;visibility:visible!important;}" +
      "#" + BTN_ID + " svg,#" + SUKEBEI_BTN_ID + " svg,#" + MAGNET_BTN_ID + " svg{width:1.25rem;height:1.25rem;flex:none;}" +
      "#via-missav-toast{position:fixed;left:50%;bottom:1.5rem;transform:translateX(-50%);" +
      "z-index:2147483647;padding:.65rem 1rem;border-radius:12px;font-size:14px;line-height:1.45;white-space:pre-line;text-align:center;" +
      "background:rgba(46,52,64,.96);color:#eceff4;border:1px solid #4c566a;" +
      "box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:none;max-width:min(520px,90vw);}" +
      "#via-missav-toast[data-state='error']{border-color:#bf616a;color:#eceff4;}" +
      "#" + MAGNET_ID + "{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483200;display:none;}" +
      "#" + MAGNET_ID + ".via-open{display:block;}" +
      "#" + MAGNET_ID + " .via-m-back{position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.52);cursor:pointer;}" +
      "#" + MAGNET_ID + " .via-m-sheet{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);" +
      "width:min(720px,calc(100vw - 48px));max-height:min(78vh,760px);overflow:auto;box-sizing:border-box;" +
      "background:#2e3440;color:#eceff4;border:1px solid #4c566a;border-radius:12px;" +
      "box-shadow:0 18px 50px rgba(0,0,0,.45);}" +
      "#" + MAGNET_ID + " .via-m-head{display:flex;align-items:center;justify-content:space-between;gap:1rem;" +
      "position:sticky;top:0;z-index:1;background:#2e3440;padding:.85rem 1rem .55rem;font-size:14px;color:rgba(236,239,244,.7);}" +
      "#" + MAGNET_ID + " .via-m-actions{display:flex;align-items:center;gap:1rem;}" +
      "#" + MAGNET_ID + " .via-m-setup{appearance:none;-webkit-appearance:none;background:transparent;border:0;padding:0;" +
      "font:inherit;font-size:13px;color:#88c0d0;cursor:pointer;}" +
      "#" + MAGNET_ID + " .via-m-setup:hover{color:#eceff4;}" +
      "#" + MAGNET_ID + " .via-m-item{display:flex;align-items:center;gap:.75rem;box-sizing:border-box;" +
      "margin:0;padding:.7rem 1rem;border-top:1px solid rgba(255,255,255,.08);text-align:left;line-height:1.35;}" +
      "#" + MAGNET_ID + " .via-m-item:hover{background:rgba(255,255,255,.04);}" +
      "#" + MAGNET_ID + " .via-m-info{flex:1;min-width:0;}" +
      ".via-nasxl-btn{appearance:none;-webkit-appearance:none;flex:none;background:transparent;border:1px solid #eceff4;" +
      "border-radius:0;color:#eceff4;cursor:pointer;font:400 10px/1 'Avenir Next','Segoe UI','PingFang SC','Microsoft YaHei UI',sans-serif;" +
      "letter-spacing:.14em;min-height:32px;padding:0 12px;text-transform:uppercase;white-space:nowrap;}" +
      ".via-nasxl-btn:hover:not(:disabled){background:#eceff4;color:#2e3440;}" +
      ".via-nasxl-btn[data-state='ok']{background:#2f7d4f;border-color:#2f7d4f;color:#fff;text-transform:none;letter-spacing:.04em;}" +
      ".via-nasxl-btn[data-state='ok']:hover:not(:disabled){background:#2f7d4f;color:#fff;}" +
      ".via-nasxl-btn[data-state='loading']{background:#d9d8d3;border-color:#b9b8b2;color:#77766f;cursor:wait;" +
      "text-transform:none;letter-spacing:.04em;}" +
      "#via-nasxl-dialog{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483300;display:flex;" +
      "align-items:center;justify-content:center;background:rgba(28,27,25,.45);}" +
      "#via-nasxl-dialog .via-nasxl-box{background:#f3f2ee;border:1px solid #1c1b19;color:#1c1b19;box-sizing:border-box;" +
      "font:400 13px/1.6 'Avenir Next','Segoe UI','PingFang SC','Microsoft YaHei UI',sans-serif;width:380px;max-width:calc(100vw - 32px);padding:20px 22px;}" +
      "#via-nasxl-dialog .via-nasxl-title{font-size:12px;letter-spacing:.14em;margin-bottom:12px;}" +
      "#via-nasxl-dialog .via-nasxl-label{display:block;color:#77766f;font-size:11px;letter-spacing:.1em;margin:10px 0 4px;}" +
      "#via-nasxl-dialog .via-nasxl-row{display:flex;gap:8px;}" +
      "#via-nasxl-dialog .via-nasxl-input{flex:1;width:100%;box-sizing:border-box;background:transparent;border:1px solid #1c1b19;" +
      "border-radius:0;color:#1c1b19;font:inherit;padding:7px 9px;}" +
      "#via-nasxl-dialog .via-nasxl-input:focus{outline:1px solid #1c1b19;outline-offset:1px;}" +
      "#via-nasxl-dialog .via-nasxl-hint{color:#77766f;font-size:11px;min-height:4px;white-space:pre-line;}" +
      "#via-nasxl-dialog .via-nasxl-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:16px;}" +
      "#via-nasxl-dialog .via-nasxl-dbtn{background:transparent;border:1px solid #1c1b19;border-radius:0;color:#1c1b19;" +
      "cursor:pointer;font:inherit;padding:6px 14px;}" +
      "#via-nasxl-dialog .via-nasxl-dbtn:hover:not(:disabled):not(.is-primary){background:#1c1b19;color:#f3f2ee;}" +
      "#via-nasxl-dialog .via-nasxl-dbtn.is-primary{background:#1c1b19;color:#f3f2ee;}" +
      "#via-nasxl-dialog .via-nasxl-dbtn.is-primary:hover:not(:disabled){background:#3b4252;}" +
      "#via-nasxl-dialog .via-nasxl-dbtn:disabled{opacity:.5;cursor:wait;}" +
      "#" + MAGNET_ID + " .via-m-name{display:block;font-size:14px;color:#ebcb8b;word-break:break-all;user-select:text;}" +
      "#" + MAGNET_ID + " .via-m-name-copy{cursor:pointer;}" +
      "#" + MAGNET_ID + " .via-m-name-copy:hover{text-decoration:underline;}" +
      "#" + MAGNET_ID + " .via-m-tag{display:inline-block;margin-left:.5em;padding:0 .45em;border-radius:4px;" +
      "font-size:12px;color:#fff;background:#bf616a;vertical-align:baseline;}" +
      "#" + MAGNET_ID + " .via-m-meta{display:block;margin-top:.15rem;font-size:12px;color:rgba(236,239,244,.6);user-select:text;}" +
      ".via-nasxl-btn:focus-visible,#" + MAGNET_ID + " .via-m-setup:focus-visible,#via-nasxl-dialog .via-nasxl-dbtn:focus-visible{" +
      "outline:2px solid #88c0d0;outline-offset:2px;}";
    parent.appendChild(style);
  }

  function getTitle() {
    var h1 = $("h1");
    var title = textOf(h1);
    if (title) return title;
    var og = $('meta[property="og:title"]');
    if (og) {
      var content = og.getAttribute("content");
      if (content) return content.replace(/\s+/g, " ").trim();
    }
    return (document.title || "").replace(/\s*[-|·].*$/, "").trim();
  }

  function getCode(title) {
    var path = location.pathname || "";
    var pathMatch = path.match(/\/([a-z]{2,12}-\d{2,6}[a-z0-9]*)(?:-|$)/i);
    if (pathMatch) return pathMatch[1].toUpperCase();
    var titleMatch = (title || "").match(/^([A-Z0-9]{2,12}-?\d{2,6}(?:-[A-Z0-9]+)?)/i);
    if (titleMatch) return titleMatch[1].toUpperCase();
    return "";
  }

  function payload() {
    var title = getTitle();
    var code = getCode(title);
    return { code: code, title: title };
  }

  function searchIcon() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("fill", "none");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("d", "M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z");
    svg.appendChild(path);
    return svg;
  }

  function downloadIcon() {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("fill", "none");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("d", "M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3M12 4v11m0 0l-4-4m4 4l4-4");
    svg.appendChild(path);
    return svg;
  }

  /* 官方入口以 https://tellme.pw/btsow 为准；当前列出 btsow.garden / btsow.com，
     并保留 btsow.yachts、btsow.lat、btsow.live 作为候选。按钮会先探测当前可用源站再打开搜索。 */
  var BTSOW_PORTALS = ["https://tellme.pw/btsow", "https://btsow.icu/"];
  var BTSOW_FALLBACK_HOSTS = ["btsow.garden", "btsow.yachts", "btsow.lat", "btsow.com", "btsow.live", "bt1.btsow.me", "bt2.btsow.me", "so2.btsow.top"];
  var BTSOW_ORIGIN_KEY = "btsow_origin";
  var BTSOW_HOSTS_KEY = "btsow_official_hosts";
  var BTSOW_HOSTS_TTL = 10 * 60 * 1000;
  var BTSOW_PROBE_PATH = "/search/btsow";
  var BTSOW_ENTRY_ORIGIN = "https://bt1.btsow.me";
  var BTSOW_SEARCH_ORIGIN = "https://so2.btsow.top";
  var BTSOW_PENDING_KEY = "btsow_pending_search";
  var btsowHostsFlight = null;
  var btsowResolveFlight = null;
  var btsowDeadHosts = {};

  function btsowGm() {
    if (typeof GM_xmlhttpRequest === "function") return GM_xmlhttpRequest;
    if (typeof GM !== "undefined" && GM && typeof GM.xmlHttpRequest === "function") return GM.xmlHttpRequest;
    return null;
  }

  function btsowNormalizeHost(text) {
    var matched;
    text = String(text || "").replace(/^\s+|\s+$/g, "").toLowerCase();
    if (!text) return "";
    matched = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(text);
    if (matched) text = matched[1];
    text = text.split("/")[0].split("?")[0].split("#")[0];
    if (text.charAt(0) === "[") {
      var end = text.indexOf("]");
      return end === -1 ? "" : text.slice(1, end);
    }
    if (text.charAt(text.length - 1) === ".") text = text.slice(0, -1);
    return text.split(":")[0];
  }

  function btsowHostIs(host, base) {
    host = btsowNormalizeHost(host);
    base = btsowNormalizeHost(base);
    if (!host || !base) return false;
    return host === base || host.slice(-(base.length + 1)) === "." + base;
  }

  function btsowIsPortalHost(host) {
    return btsowHostIs(host, "tellme.pw") || btsowHostIs(host, "btsow.icu");
  }

  function btsowIsClassicFamilyHost(host) {
    return btsowHostIs(host, "btsow.me") || btsowHostIs(host, "btsow.top");
  }

  function btsowDecodeBase64(value) {
    try {
      if (typeof atob === "function") return atob(value);
    } catch (e) {}
    return "";
  }

  function btsowShellOriginFromHtml(text) {
    var source = String(text || "");
    var matched = /atob\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)/i.exec(source);
    var decoded;
    var origin;
    if (matched) {
      decoded = btsowDecodeBase64(matched[1]);
      origin = btsowUrlOrigin(decoded);
      if (origin && !btsowIsPortalHost(origin)) return origin;
    }
    matched = /<iframe\b[^>]*\bsrc\s*=\s*['"](https?:\/\/[^'"]+)['"]/i.exec(source);
    if (matched) {
      origin = btsowUrlOrigin(matched[1]);
      if (origin && !btsowIsPortalHost(origin)) return origin;
    }
    return "";
  }

  function btsowLooksLikeShell(text) {
    text = String(text || "");
    if (btsowLooksLikeApp(text)) return false;
    return !!btsowShellOriginFromHtml(text) && /<iframe\b/i.test(text);
  }

  function btsowDedupeHosts(list) {
    var out = [];
    var i;
    var host;
    for (i = 0; i < list.length; i++) {
      host = btsowNormalizeHost(list[i]);
      if (!host || btsowIsPortalHost(host) || out.indexOf(host) !== -1) continue;
      out.push(host);
    }
    return out;
  }

  function btsowReadStore(key, lsKey) {
    var raw = "";
    try {
      if (typeof GM_getValue === "function") raw = GM_getValue(key, "");
    } catch (e) {}
    if (!raw) {
      try {
        raw = window.localStorage.getItem("via-missav-" + lsKey) || "";
      } catch (e2) {}
    }
    try {
      return typeof raw === "string" ? JSON.parse(raw || "null") : raw;
    } catch (e3) {
      return null;
    }
  }

  function btsowWriteStore(key, lsKey, value) {
    var raw = JSON.stringify(value || null);
    try {
      if (typeof GM_setValue === "function") GM_setValue(key, raw);
    } catch (e) {}
    try {
      window.localStorage.setItem("via-missav-" + lsKey, raw);
    } catch (e2) {}
  }

  function btsowReadOrigin() {
    var data = btsowReadStore(BTSOW_ORIGIN_KEY, BTSOW_ORIGIN_KEY);
    var origin;
    if (!data || !data.origin) return "";
    origin = String(data.origin);
    if (btsowIsPortalHost(btsowNormalizeHost(origin))) return "";
    return origin;
  }

  function btsowWriteOrigin(origin) {
    btsowWriteStore(BTSOW_ORIGIN_KEY, BTSOW_ORIGIN_KEY, { origin: origin || "", at: Date.now() });
  }

  function btsowOfficialHosts() {
    var data = btsowReadStore(BTSOW_HOSTS_KEY, BTSOW_HOSTS_KEY);
    return data && data.hosts && data.hosts.length ? data.hosts.slice() : [];
  }

  function btsowWriteHosts(hosts) {
    btsowWriteStore(BTSOW_HOSTS_KEY, BTSOW_HOSTS_KEY, {
      hosts: btsowDedupeHosts(hosts),
      at: Date.now()
    });
  }

  function btsowResponseText(response) {
    if (!response) return "";
    if (typeof response.responseText === "string") return response.responseText;
    if (typeof response.response === "string") return response.response;
    return "";
  }

  function btsowHeaderValue(headers, name) {
    var matched = new RegExp("^" + name + "\\s*:\\s*(.+)$", "im").exec(headers || "");
    return matched ? matched[1].trim() : "";
  }

  function btsowUrlOrigin(url) {
    var host = btsowNormalizeHost(url);
    return host ? "https://" + host : "";
  }

  function btsowResolveRedirect(base, loc) {
    loc = String(loc || "").replace(/^\s+|\s+$/g, "");
    if (!loc) return "";
    if (/^https?:\/\//i.test(loc)) return loc;
    if (loc.slice(0, 2) === "//") return "https:" + loc;
    if (loc.charAt(0) === "/") return btsowUrlOrigin(base) + loc;
    return btsowUrlOrigin(base) + "/" + loc;
  }

  function btsowHttpGet(url, timeout) {
    return new Promise(function (resolve, reject) {
      var gm = btsowGm();
      if (!gm) {
        reject(new Error("当前浏览器的脚本不支持跨域请求（GM_xmlhttpRequest）"));
        return;
      }
      try {
        gm({
          method: "GET",
          url: url,
          timeout: timeout || 8000,
          anonymous: true,
          headers: { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
          onload: function (response) {
            resolve({
              status: response.status,
              text: btsowResponseText(response),
              headers: response.responseHeaders || "",
              finalUrl: response.finalUrl || response.responseURL || response.responseUrl || url
            });
          },
          onerror: function (response) {
            if (response && response.status) {
              resolve({
                status: response.status,
                text: btsowResponseText(response),
                headers: response.responseHeaders || "",
                finalUrl: response.finalUrl || response.responseURL || response.responseUrl || url
              });
              return;
            }
            reject(new Error("network"));
          },
          ontimeout: function () {
            reject(new Error("timeout"));
          }
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function btsowLooksLikeSpaApp(text) {
    text = String(text || "");
    if (text.indexOf("bts.min.js") !== -1 || text.indexOf("bts-site-index") !== -1) return true;
    return text.indexOf("搜一搜啥都有") !== -1 && text.indexOf("立即搜索") !== -1;
  }

  function btsowLooksLikeClassicApp(text) {
    text = String(text || "");
    if (btsowLooksLikeSpaApp(text)) return false;
    return (
      text.indexOf("magnet/detail/hash/") !== -1 ||
      text.indexOf('id="magnetOpen"') !== -1 ||
      text.indexOf("$APP_VIEW_URL") !== -1 ||
      (text.indexOf("data-list") !== -1 && text.indexOf('class="row"') !== -1)
    );
  }

  function btsowLooksLikeApp(text) {
    return btsowLooksLikeSpaApp(text) || btsowLooksLikeClassicApp(text);
  }

  function btsowLooksLikePortal(text) {
    text = String(text || "");
    if (btsowLooksLikeApp(text) || btsowLooksLikeShell(text)) return false;
    return text.indexOf("tm-links") !== -1 || text.indexOf("tm-page") !== -1;
  }

  function btsowHostsFromPortal(html) {
    var source = String(html || "");
    var start = source.indexOf("tm-links");
    var slice;
    var end;
    var re;
    var matched;
    var hosts = [];
    if (start >= 0) {
      slice = source.slice(start, start + 12000);
      end = slice.indexOf("</div>");
      if (end !== -1) slice = slice.slice(0, end);
      re = /<a\b[^>]*\bhref\s*=\s*(['"])(https?:\/\/[^'"]+)\1/gi;
      while ((matched = re.exec(slice))) hosts.push(matched[2]);
    }
    if (!hosts.length) {
      re = /https?:\/\/[^\s"'<>]+/gi;
      while ((matched = re.exec(source))) {
        if (/(^|\.)btsow\./i.test(btsowNormalizeHost(matched[0]))) hosts.push(matched[0]);
      }
    }
    return btsowDedupeHosts(hosts);
  }

  function btsowRefreshOfficialHosts() {
    var cached = btsowReadStore(BTSOW_HOSTS_KEY, BTSOW_HOSTS_KEY);
    if (cached && cached.hosts && cached.hosts.length && Date.now() - Number(cached.at) < BTSOW_HOSTS_TTL) {
      return Promise.resolve(cached.hosts.slice());
    }
    if (btsowHostsFlight) return btsowHostsFlight;
    btsowHostsFlight = Promise.all(
      BTSOW_PORTALS.map(function (url) {
        return btsowHttpGet(url, 8000).then(
          function (r) {
            return btsowHostsFromPortal(r.text || "");
          },
          function () {
            return [];
          }
        );
      })
    ).then(
      function (lists) {
        var hosts = btsowDedupeHosts([].concat.apply([], lists));
        btsowHostsFlight = null;
        if (hosts.length) btsowWriteHosts(hosts);
        return hosts.length ? hosts.slice() : btsowOfficialHosts();
      },
      function () {
        btsowHostsFlight = null;
        return btsowOfficialHosts();
      }
    );
    return btsowHostsFlight;
  }

  function btsowMarkDead(host) {
    host = btsowNormalizeHost(host);
    if (host) btsowDeadHosts[host] = Date.now();
  }

  function btsowIsDead(host) {
    var at = btsowDeadHosts[btsowNormalizeHost(host)];
    return at && Date.now() - at < 10 * 60 * 1000;
  }

  function btsowFollowShellOrApp(host, hops, text) {
    var shellOrigin;
    var nextHost;
    if (btsowLooksLikeApp(text) && !btsowLooksLikePortal(text)) return Promise.resolve("https://" + host);
    if (btsowLooksLikeShell(text)) {
      shellOrigin = btsowShellOriginFromHtml(text);
      nextHost = btsowNormalizeHost(shellOrigin);
      if (!nextHost || nextHost === host || btsowIsPortalHost(nextHost)) return Promise.resolve("");
      if (btsowIsDead(nextHost)) return Promise.resolve("");
      return btsowProbeHost(nextHost, hops + 1);
    }
    return Promise.resolve("");
  }

  function btsowProbeHost(host, hops, path) {
    var probePath = path || BTSOW_PROBE_PATH;
    var requestUrl = "https://" + host + probePath;
    var triedHome = probePath === "/";
    if (hops > 5 || !host || btsowIsPortalHost(host)) return Promise.resolve("");
    if (btsowIsDead(host)) return Promise.resolve("");
    return btsowHttpGet(requestUrl, 5000).then(
      function (r) {
        var status = Number(r.status) || 0;
        var finalHost = btsowNormalizeHost(r.finalUrl);
        var location = btsowHeaderValue(r.headers, "location");
        var nextHost;
        if (finalHost && finalHost !== host) {
          if (btsowIsPortalHost(finalHost) || btsowLooksLikePortal(r.text)) return "";
          return btsowFollowShellOrApp(finalHost, hops, r.text).then(function (origin) {
            if (origin) return origin;
            if (!triedHome) return btsowProbeHost(host, hops, "/");
            return "";
          });
        }
        if (status >= 300 && status < 400 && location) {
          nextHost = btsowNormalizeHost(btsowResolveRedirect(requestUrl, location));
          if (!nextHost || nextHost === host || btsowIsPortalHost(nextHost)) {
            if (!triedHome) return btsowProbeHost(host, hops, "/");
            return "";
          }
          return btsowProbeHost(nextHost, hops + 1);
        }
        if (status >= 200 && status < 300) {
          return btsowFollowShellOrApp(host, hops, r.text).then(function (origin) {
            if (origin) return origin;
            // bt1/bt2 只在首页返回 iframe 外壳，/search/* 是 nginx 404。
            if (!triedHome) return btsowProbeHost(host, hops, "/");
            return "";
          });
        }
        if (!triedHome) return btsowProbeHost(host, hops, "/");
        btsowMarkDead(host);
        return "";
      },
      function () {
        if (!triedHome) return btsowProbeHost(host, hops, "/");
        btsowMarkDead(host);
        return "";
      }
    );
  }

  function btsowCandidateHosts(official) {
    return btsowDedupeHosts(BTSOW_FALLBACK_HOSTS.concat(official || []));
  }

  function btsowDiscoverOrigin() {
    return new Promise(function (resolve) {
      var pending = 0;
      var portalSettled = false;
      var settled = false;
      var seen = {};

      function finish(origin) {
        if (settled) return;
        settled = true;
        resolve(origin || "");
      }

      function maybeEmpty() {
        if (!settled && pending === 0 && portalSettled) finish("");
      }

      function start(host) {
        host = btsowNormalizeHost(host);
        if (!host || btsowIsPortalHost(host) || seen[host] || settled) return;
        seen[host] = true;
        pending += 1;
        btsowProbeHost(host, 0).then(function (origin) {
          if (settled) return;
          if (origin) {
            finish(origin);
            return;
          }
          pending -= 1;
          maybeEmpty();
        });
      }

      btsowCandidateHosts(btsowOfficialHosts()).forEach(start);
      btsowRefreshOfficialHosts().then(
        function (hosts) {
          (hosts || []).forEach(start);
          portalSettled = true;
          maybeEmpty();
        },
        function () {
          portalSettled = true;
          maybeEmpty();
        }
      );
    });
  }

  function btsowInvalidateOrigin(origin) {
    var cached = btsowReadOrigin();
    var cachedHost = btsowNormalizeHost(cached);
    var failedHost = btsowNormalizeHost(origin);
    if (!origin || (cachedHost && failedHost && cachedHost === failedHost)) {
      btsowWriteOrigin("");
    }
  }

  function btsowResolveOrigin(options) {
    var cached;
    options = options || {};
    if (options.failedOrigin) btsowInvalidateOrigin(options.failedOrigin);
    if (!options.force) {
      cached = btsowReadOrigin();
      if (cached) {
        btsowRefreshOfficialHosts();
        return Promise.resolve(cached);
      }
      if (btsowResolveFlight && !options.failedOrigin) return btsowResolveFlight;
    }
    btsowResolveFlight = btsowDiscoverOrigin().then(function (origin) {
      btsowResolveFlight = null;
      if (origin) btsowWriteOrigin(origin);
      return origin || "";
    }, function (err) {
      btsowResolveFlight = null;
      throw err;
    });
    return btsowResolveFlight;
  }

  function btsowBuildSearchUrl(origin, code) {
    var host = btsowNormalizeHost(origin);
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    var enc = encodeURIComponent(term);
    // 当前 so2 / bt 外壳后端用 query：/search?key=番号&ap=1（旧版 /search/番号 打不开）
    if (
      btsowHostIs(host, "so2.btsow.top") ||
      btsowHostIs(host, "btsow.top") ||
      btsowHostIs(host, "bt1.btsow.me") ||
      btsowHostIs(host, "bt2.btsow.me") ||
      /\.btsow\.top$/i.test(host)
    ) {
      return BTSOW_SEARCH_ORIGIN + "/search?key=" + enc + "&ap=1";
    }
    return String(origin || "").replace(/\/+$/, "") + "/search/" + enc;
  }

  function btsowSearchUrl(code) {
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    return btsowResolveOrigin().then(function (origin) {
      if (!origin) throw new Error("没有可用的 BTSOW 搜索站");
      return btsowBuildSearchUrl(origin, term);
    });
  }

  function openExternal(url) {
    var a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.display = "none";
    (document.body || document.documentElement).appendChild(a);
    a.click();
    window.setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 0);
  }

  function openBlankTab() {
    var open;
    if (typeof GM_openInTab === "function") return { type: "gm" };
    if (typeof GM !== "undefined" && GM && typeof GM.openInTab === "function") return { type: "gm" };
    try {
      open = window.open("about:blank", "_blank");
    } catch (e) {
      open = null;
    }
    return { type: "win", win: open };
  }

  function navigateTab(tab, url) {
    var open;
    if (!url) return;
    if (typeof GM_openInTab === "function") open = GM_openInTab;
    else if (typeof GM !== "undefined" && GM && typeof GM.openInTab === "function") open = GM.openInTab;
    if (open) {
      try {
        open(url, { active: true, insert: true });
      } catch (e) {
        try {
          open(url, true);
        } catch (e2) {
          openExternal(url);
        }
      }
      if (tab && tab.win) {
        try {
          tab.win.close();
        } catch (e3) {}
      }
      return;
    }
    if (tab && tab.win && !tab.win.closed) {
      try {
        tab.win.location.href = url;
        try {
          tab.win.focus();
        } catch (e4) {}
        return;
      } catch (e5) {}
    }
    openExternal(url);
  }

  function copyText(text) {
    text = String(text || "");
    if (!text) return false;
    try {
      if (typeof GM_setClipboard === "function") {
        GM_setClipboard(text, "text");
        return true;
      }
    } catch (e) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e2) {}
    return false;
  }

  function btsowSearchPath(code) {
    return "/search?key=" + encodeURIComponent(String(code || "").replace(/^\s+|\s+$/g, "")) + "&ap=1";
  }

  /* 外壳 jQuery 会把 location.pathname + location.search 拼到 so2 上。
     ?q= 会变成 so2/?q=番号，不是搜索页，iframe 空白。
     番号放 hash：外壳仍打开 so2/，脚本再把 iframe 指到 /search?key=。
     hash 带时间戳，避免复用已经打开的 bt1 首页。 */
  function btsowEntryUrl(code) {
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    return BTSOW_ENTRY_ORIGIN + "/#q=" + encodeURIComponent(term) + "&_=" + Date.now();
  }

  function btsowCodeFromLocation() {
    var params;
    var code;
    var matched;
    var hash = String(location.hash || "").replace(/^#/, "");
    if (hash) {
      try {
        params = new URLSearchParams(hash);
        code = params.get("q") || params.get("key") || "";
        if (code) return String(code).replace(/^\s+|\s+$/g, "");
      } catch (e0) {}
    }
    try {
      params = new URLSearchParams(location.search || "");
      code = params.get("q") || params.get("key") || "";
      if (code) return String(code).replace(/^\s+|\s+$/g, "");
    } catch (e) {}
    matched = String(location.pathname || "").match(/^\/search\/([^/?#]+)/i);
    if (matched) {
      try {
        return decodeURIComponent(matched[1]).replace(/^\s+|\s+$/g, "");
      } catch (e2) {
        return String(matched[1] || "").replace(/^\s+|\s+$/g, "");
      }
    }
    return "";
  }

  function btsowSavePending(code) {
    var payload = { code: String(code || "").replace(/^\s+|\s+$/g, ""), at: Date.now() };
    if (!payload.code) return;
    try {
      if (typeof GM_setValue === "function") GM_setValue(BTSOW_PENDING_KEY, payload);
    } catch (e) {}
    try {
      window.localStorage.setItem("via-missav-" + BTSOW_PENDING_KEY, JSON.stringify(payload));
    } catch (e2) {}
  }

  function btsowPeekPending() {
    var raw = "";
    var payload = null;
    try {
      if (typeof GM_getValue === "function") payload = GM_getValue(BTSOW_PENDING_KEY, null);
    } catch (e) {}
    if (!payload) {
      try {
        raw = window.localStorage.getItem("via-missav-" + BTSOW_PENDING_KEY) || "";
        payload = raw ? JSON.parse(raw) : null;
      } catch (e2) {
        payload = null;
      }
    }
    if (!payload || !payload.code) return null;
    if (Date.now() - Number(payload.at || 0) > 2 * 60 * 1000) return null;
    return payload;
  }

  function btsowTakePending() {
    var payload = btsowPeekPending();
    try {
      if (typeof GM_setValue === "function") GM_setValue(BTSOW_PENDING_KEY, null);
    } catch (e3) {}
    try {
      window.localStorage.removeItem("via-missav-" + BTSOW_PENDING_KEY);
    } catch (e4) {}
    return payload;
  }

  function btsowIsSo2Family(origin) {
    var host = btsowNormalizeHost(origin);
    return (
      btsowHostIs(host, "so2.btsow.top") ||
      btsowHostIs(host, "btsow.top") ||
      btsowHostIs(host, "bt1.btsow.me") ||
      btsowHostIs(host, "bt2.btsow.me") ||
      /\.btsow\.top$/i.test(host)
    );
  }

  /* 不少环境顶层打开 so2 会失败，但 bt1 外壳里的 iframe 可以加载 so2。
     外壳 jQuery 会在 ready 时把 iframe 设回 so2/，必须事后反复钉住搜索地址。 */
  function btsowDriveShellSearch(code) {
    var iframe;
    var searchUrl;
    var homeUrl = BTSOW_SEARCH_ORIGIN.replace(/\/+$/, "") + "/";
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    var step = 0;
    var ticks = 0;
    var timer;
    var obs;
    function currentSrc() {
      return String((iframe && (iframe.src || iframe.getAttribute("src"))) || "");
    }
    function isSearchSrc(src) {
      return /so2\.btsow\.top\/search\?key=/i.test(src) && src.indexOf(encodeURIComponent(term)) !== -1;
    }
    function isHomeSrc(src) {
      return /^https?:\/\/so2\.btsow\.top\/?$/i.test(String(src || "").split("#")[0]);
    }
    function goSearch() {
      if (!iframe) return;
      step = 2;
      try {
        iframe.setAttribute("src", searchUrl);
        iframe.src = searchUrl;
      } catch (e) {}
    }
    function goHomeThenSearch() {
      if (!iframe) return;
      step = 1;
      try {
        iframe.setAttribute("src", homeUrl);
        iframe.src = homeUrl;
      } catch (e) {}
      window.setTimeout(goSearch, 800);
    }
    function pin() {
      var src = currentSrc();
      if (!term || !iframe) return;
      // 外壳 jQuery 常把地址打回 so2/，这里强制改回搜索页。
      if (step >= 1 && !isSearchSrc(src)) goSearch();
    }
    if (!term) return false;
    iframe = document.querySelector("iframe");
    if (!iframe) return false;
    searchUrl = btsowBuildSearchUrl(BTSOW_SEARCH_ORIGIN, term);
    if (isSearchSrc(currentSrc())) return true;
    // 只有真正的 so2/ 才直接切搜索。so2/?q= 是外壳误转发，必须先回首页。
    if (isHomeSrc(currentSrc())) {
      goSearch();
    } else {
      goHomeThenSearch();
    }
    iframe.addEventListener("load", function () {
      if (step < 2) goSearch();
      else pin();
    });
    try {
      obs = new MutationObserver(pin);
      obs.observe(iframe, { attributes: true, attributeFilter: ["src"] });
    } catch (e2) {}
    timer = window.setInterval(function () {
      ticks += 1;
      pin();
      if (ticks >= 40) {
        window.clearInterval(timer);
        if (obs) obs.disconnect();
      }
    }, 250);
    return true;
  }

  function btsowFillPageSearch(code) {
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    var input;
    var buttons;
    var i;
    var btn;
    if (!term) return false;
    input =
      document.querySelector('input[placeholder*="搜"]') ||
      document.querySelector('input[type="search"]') ||
      document.querySelector("input:not([type]), input[type='text']");
    if (input) {
      input.focus();
      input.value = term;
      try {
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (e) {}
    }
    buttons = document.querySelectorAll("button, a, [role='button']");
    for (i = 0; i < buttons.length; i++) {
      btn = buttons[i];
      if (/立即搜索/.test(compactText(btn))) {
        btn.click();
        return true;
      }
    }
    try {
      location.href = btsowBuildSearchUrl(location.origin, term);
      return true;
    } catch (e2) {
      return false;
    }
  }

  function btsowApplyPendingSearch() {
    var pending = btsowPeekPending();
    var host = btsowNormalizeHost(location.hostname);
    var code = (pending && pending.code) || btsowCodeFromLocation();
    if (!code) return false;
    if (btsowIsShellDocument() || btsowHostIs(host, "bt1.btsow.me") || btsowHostIs(host, "bt2.btsow.me")) {
      if (btsowDriveShellSearch(code)) {
        btsowTakePending();
        return true;
      }
      return false;
    }
    if (btsowHostIs(host, "so2.btsow.top") || /\.btsow\.top$/i.test(host)) {
      btsowTakePending();
      return btsowFillPageSearch(code);
    }
    return false;
  }

  function openBtsowSearch(code, done) {
    var tried = {};
    var tab = openBlankTab();
    var term = String(code || "").replace(/^\s+|\s+$/g, "");
    function finish() {
      if (typeof done === "function") done();
    }
    function openViaShell(reason) {
      var copied = copyText(term);
      btsowSavePending(term);
      navigateTab(tab, btsowEntryUrl(term));
      toast(
        (reason || "正在打开 BTSOW") +
          "。已通过入口页检索" +
          (copied ? "，番号已复制" : "") +
          "：" +
          term,
        false,
        10000
      );
      finish();
    }
    function fail(err) {
      var msg = (err && err.message) || "BTSOW 搜索失败";
      openViaShell(String(msg).indexOf("没有可用") !== -1 ? "BTSOW 直连不稳定" : msg);
    }
    function attempt(failedOrigin) {
      btsowResolveOrigin(failedOrigin ? { failedOrigin: failedOrigin, force: true } : {})
        .then(function (origin) {
          if (!origin) throw new Error("没有可用的 BTSOW 搜索站");
          return btsowProbeHost(btsowNormalizeHost(origin), 0).then(function (alive) {
            if (alive) {
              // so2 / bt 家族一律走 bt1 外壳，避免顶层打开 so2 被拦。
              if (btsowIsSo2Family(alive)) {
                openViaShell("正在打开 BTSOW");
                return;
              }
              btsowSavePending(term);
              navigateTab(tab, btsowBuildSearchUrl(alive, term));
              finish();
              return;
            }
            if (!origin || tried[origin]) throw new Error("没有可用的 BTSOW 搜索站");
            tried[origin] = 1;
            attempt(origin);
          });
        })
        .catch(fail);
    }
    toast("正在查找 BTSOW…", false, 8000);
    attempt();
  }

  function parentGap(el) {
    var parent = el.parentElement;
    if (!parent || !window.getComputedStyle) return 0;
    var gap = window.getComputedStyle(parent).gap || window.getComputedStyle(parent).columnGap;
    if (!gap || gap === "normal") return 0;
    var n = parseFloat(gap);
    return isNaN(n) ? 0 : n;
  }

  function looksLikeShare(el) {
    if (!el || isOurButton(el)) return false;
    var tag = el.tagName;
    if (tag !== "BUTTON" && tag !== "A" && el.getAttribute("role") !== "button") return false;

    var compact = compactText(el);
    if (/^(分享|Share|共有)$/i.test(compact)) return true;
    if (compact.length <= 8 && /(分享|Share)/i.test(compact)) return true;

    var aria = ((el.getAttribute("aria-label") || "") + " " + (el.getAttribute("title") || "")).trim();
    if (/^(分享|Share)$/i.test(aria) || /分享/.test(aria)) return true;

    var clickHint =
      (el.getAttribute("@click") || "") +
      (el.getAttribute("@click.prevent") || "") +
      (el.getAttribute("x-on:click") || "") +
      (el.getAttribute("x-on:click.prevent") || "") +
      (el.getAttribute("wire:click") || "");
    if (/share/i.test(clickHint) && /modal|open|true|show|togglepanel/i.test(clickHint)) return true;

    var svg = el.querySelector("svg");
    if (svg) {
      var markup = svg.innerHTML || "";
      if (markup.indexOf("M8.684") !== -1) return true;
      if (markup.indexOf("m0 2.684a3 3") !== -1) return true;
    }
    return false;
  }

  function shareIsVisible(el) {
    var style;
    var rects;
    if (!el) return false;
    if (el.hidden) return false;
    try {
      style = window.getComputedStyle ? window.getComputedStyle(el) : null;
    } catch (e) {
      style = null;
    }
    if (style && (style.display === "none" || style.visibility === "hidden")) return false;
    rects = el.getClientRects ? el.getClientRects() : null;
    if (rects && !rects.length) return false;
    return true;
  }

  function findShareButton() {
    var nodes = document.querySelectorAll('button, a, [role="button"]');
    var i;
    var el;
    var firstTextShare = null;
    var firstIconShare = null;
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      if (!looksLikeShare(el)) continue;
      if (compactText(el).length) {
        if (shareIsVisible(el)) return el;
        if (!firstTextShare) firstTextShare = el;
      } else if (!firstIconShare) {
        firstIconShare = el;
      }
    }
    return firstTextShare || firstIconShare;
  }

  /* ---- 视频下方“下载”：弹出页面「磁力下载」里的列表 ---- */

  function readMagnets() {
    var anchors = document.querySelectorAll('a[href^="magnet:"]');
    var seen = {};
    var list = [];
    var i;
    var a;
    var href;
    var row;
    var meta;
    var others;
    var tags;
    var spans;
    var s;
    var text;
    for (i = 0; i < anchors.length; i++) {
      a = anchors[i];
      href = a.getAttribute("href") || "";
      if (!href || seen[href]) continue;
      seen[href] = 1;
      row = a.closest ? a.closest("tr") : null;
      if (!row) row = a.parentElement;
      meta = textOf(row);
      if (row && row.tagName === "TR" && row.children.length > 1) {
        others = Array.prototype.filter
          .call(row.children, function (cell) {
            return !cell.contains(a);
          })
          .map(textOf)
          .join(" ");
        if (/\d\s*[TGMK]i?B/i.test(others)) meta = others;
      }
      tags = [];
      spans = row ? row.querySelectorAll("span") : [];
      for (s = 0; s < spans.length; s++) {
        text = textOf(spans[s]);
        if (text && text.length <= 8 && !a.contains(spans[s]) && tags.indexOf(text) === -1) tags.push(text);
      }
      list.push({
        href: href,
        name: textOf(a) || href.slice(0, 60),
        tags: tags,
        size: (meta.match(/\d+(?:\.\d+)?\s*[TGMK]i?B/i) || [""])[0],
        date: (meta.match(/\d{4}-\d{2}-\d{2}/) || [""])[0]
      });
    }
    return list;
  }

  function magnetBytes(size) {
    var m = String(size || "").match(/(\d+(?:\.\d+)?)\s*([TGMK])/i);
    var power;
    if (!m) return 0;
    power = { T: 4, G: 3, M: 2, K: 1 }[m[2].toUpperCase()];
    return parseFloat(m[1]) * Math.pow(1024, power);
  }

  function magnetHasSub(name) {
    var text = String(name || "").replace(/[\u200b-\u200d\u2060\ufeff]/g, "");
    if (/中文字幕|中字|字幕|简中|繁中|中文/.test(text)) return true;
    if (/[a-z]-?\d{2,6}(?:uc|c|ch[st]?)(?![a-z0-9])/i.test(text)) return true;
    return /(?:^|[^a-z0-9])(?:uc|c|ch[st]?)(?![a-z0-9])/i.test(text);
  }

  function sortMagnets(list) {
    var rows = list.map(function (item, index) {
      return { item: item, index: index, sub: magnetHasSub(item.name), bytes: magnetBytes(item.size) };
    });
    rows.sort(function (a, b) {
      if (a.sub !== b.sub) return a.sub ? -1 : 1;
      if (a.bytes !== b.bytes) return b.bytes - a.bytes;
      return a.index - b.index;
    });
    return rows.map(function (row) {
      return row.item;
    });
  }

  function closeMagnets() {
    var wrap = document.getElementById(MAGNET_ID);
    if (wrap) wrap.classList.remove("via-open");
    lockPage(false);
  }

  function openMagnets() {
    var items = sortMagnets(readMagnets());
    if (!items.length) {
      toast("这个视频没有磁力下载", true);
      return;
    }
    openMagnetSheet(items, "磁力下载");
  }

  function openMagnetSheet(items, heading) {
    var wrap;
    var sheet;
    var head;
    var actions;
    var setup;
    var closeBtn;
    var title;
    var back;
    var i;
    heading = heading || "磁力下载";
    ensureStyles();
    wrap = document.getElementById(MAGNET_ID);
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    wrap = document.createElement("div");
    wrap.id = MAGNET_ID;
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", heading);
    back = document.createElement("div");
    back.className = "via-m-back";
    back.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      closeMagnets();
    });
    sheet = document.createElement("div");
    sheet.className = "via-m-sheet";
    head = document.createElement("div");
    head.className = "via-m-head";
    title = document.createElement("span");
    title.textContent = heading;
    actions = document.createElement("div");
    actions.className = "via-m-actions";
    setup = document.createElement("button");
    setup.type = "button";
    setup.className = "via-m-setup";
    setup.textContent = "NAS 设置";
    setup.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      nasSettings();
    });
    closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "via-m-setup";
    closeBtn.textContent = "关闭";
    closeBtn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      closeMagnets();
    });
    actions.appendChild(setup);
    actions.appendChild(closeBtn);
    head.appendChild(title);
    head.appendChild(actions);
    sheet.appendChild(head);
    for (i = 0; i < items.length; i++) sheet.appendChild(magnetItem(items[i], heading === "Sukebei"));
    wrap.appendChild(back);
    wrap.appendChild(sheet);
    (document.body || document.documentElement).appendChild(wrap);
    wrap.classList.add("via-open");
    lockPage(true);
    closeBtn.focus();
  }

  function magnetItem(item, copyName) {
    var row = document.createElement("div");
    var info = document.createElement("div");
    var name = document.createElement("span");
    var meta = document.createElement("span");
    var parts = [];
    var i;
    var tag;
    var tags = item.tags || [];
    row.className = "via-m-item";
    info.className = "via-m-info";
    name.className = "via-m-name";
    name.appendChild(document.createTextNode(item.name));
    for (i = 0; i < tags.length; i++) {
      tag = document.createElement("span");
      tag.className = "via-m-tag";
      tag.textContent = tags[i];
      name.appendChild(tag);
    }
    if (copyName && item.href) {
      name.className += " via-m-name-copy";
      name.setAttribute("role", "button");
      name.setAttribute("title", "点击复制下载链接");
      name.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (copyText(item.href)) toast("已复制");
        else toast("复制失败", true);
      });
    }
    meta.className = "via-m-meta";
    if (item.size) parts.push(item.size);
    if (item.seeders != null && item.seeders !== "") parts.push("S " + item.seeders);
    if (item.leechers != null && item.leechers !== "") parts.push("L " + item.leechers);
    if (item.date) parts.push(item.date);
    meta.textContent = parts.join("  ·  ");
    info.appendChild(name);
    if (parts.length) info.appendChild(meta);
    row.appendChild(info);
    row.appendChild(nasButton(item.href));
    return row;
  }

  var SUKEBEI_RSS = "https://sukebei.nyaa.si/?page=rss&s=seeders&o=desc&q=";

  function decodeXml(text) {
    return String(text || "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  function xmlTag(block, tag) {
    var re = new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i");
    var matched = re.exec(block);
    return matched ? decodeXml(matched[1]) : "";
  }

  function sukebeiDate(pubDate) {
    var d = new Date(pubDate);
    var month;
    var day;
    if (isNaN(d.getTime())) return "";
    month = d.getUTCMonth() + 1;
    day = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (month < 10 ? "0" : "") + month + "-" + (day < 10 ? "0" : "") + day;
  }

  function sukebeiMagnet(hash, title) {
    hash = String(hash || "").replace(/[^0-9a-f]/gi, "").toLowerCase();
    if (hash.length !== 40) return "";
    return "magnet:?xt=urn:btih:" + hash + "&dn=" + encodeURIComponent(title || hash);
  }

  function parseSukebeiRss(xml) {
    var text = String(xml || "");
    var blocks = text.split(/<item[\s>]/i);
    var list = [];
    var seen = {};
    var i;
    var block;
    var title;
    var hash;
    var href;
    var tags;
    if (blocks.length < 2) return list;
    for (i = 1; i < blocks.length; i++) {
      block = blocks[i];
      title = xmlTag(block, "title");
      hash = xmlTag(block, "nyaa:infoHash");
      href = sukebeiMagnet(hash, title);
      if (!href || seen[href]) continue;
      seen[href] = 1;
      tags = [];
      if (/^yes$/i.test(xmlTag(block, "nyaa:trusted"))) tags.push("trusted");
      if (/^yes$/i.test(xmlTag(block, "nyaa:remake"))) tags.push("remake");
      list.push({
        href: href,
        name: title || href.slice(0, 60),
        tags: tags,
        size: xmlTag(block, "nyaa:size"),
        date: sukebeiDate(xmlTag(block, "pubDate")),
        seeders: xmlTag(block, "nyaa:seeders"),
        leechers: xmlTag(block, "nyaa:leechers")
      });
    }
    return list;
  }

  function fetchSukebeiRss(code) {
    return btsowHttpGet(SUKEBEI_RSS + encodeURIComponent(String(code || "").replace(/^\s+|\s+$/g, "")), 12000).then(
      function (response) {
        var status = Number(response && response.status) || 0;
        var text = (response && response.text) || "";
        if (status >= 200 && status < 300 && text) return text;
        throw new Error(status ? "Sukebei 返回 " + status : "Sukebei 请求失败");
      },
      function (err) {
        var msg = (err && err.message) || "";
        if (msg === "timeout") throw new Error("Sukebei 请求超时");
        if (msg === "network") throw new Error("Sukebei 请求失败");
        throw err;
      }
    );
  }

  function openSukebeiSearch(code, done) {
    function finish() {
      if (typeof done === "function") done();
    }
    toast("正在查找 Sukebei…", false, 8000);
    fetchSukebeiRss(code).then(
      function (xml) {
        var items = sortMagnets(parseSukebeiRss(xml));
        if (!items.length) {
          toast("Sukebei 没有找到 " + code, true);
          finish();
          return;
        }
        openMagnetSheet(items, "Sukebei");
        finish();
      },
      function (err) {
        toast((err && err.message) || "Sukebei 搜索失败", true, 4000);
        finish();
      }
    );
  }

  function magnetEntry(node) {
    var a = node && node.closest ? node.closest("a") : null;
    var row;
    var text;
    if (!a || isOurButton(a)) return null;
    if (!/^下[载載]$/.test(compactText(a))) return null;
    if (a.closest && a.closest("table, .plyr, #player")) return null;
    row = a.parentElement;
    if (!row) return null;
    text = compactText(row);
    if (text.indexOf("收藏") === -1 || !/片单|片單/.test(text)) return null;
    return a;
  }

  function armMagnetDownload() {
    var links = document.querySelectorAll("a");
    var i;
    var a;
    for (i = 0; i < links.length; i++) {
      a = links[i];
      if (a.getAttribute("data-via-missav-magnet") === "1") continue;
      if (!magnetEntry(a)) continue;
      a.setAttribute("data-via-missav-magnet", "1");
      a.setAttribute("data-via-missav-href", a.getAttribute("href") || "");
      a.setAttribute("href", "#");
      a.removeAttribute("target");
    }
    if (armMagnetDownload.listening) return;
    armMagnetDownload.listening = true;
    document.addEventListener(
      "click",
      function (event) {
        var entry = magnetEntry(event.target);
        if (!entry) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        openMagnets();
      },
      true
    );
  }

  function createMagnetButton(shareBtn, label) {
    var btn = document.createElement("button");
    var icon = downloadIcon();
    var shareSvg = shareBtn.querySelector("svg");
    var shareSpan = shareBtn.querySelector("span");
    var text = document.createElement("span");
    btn.type = "button";
    btn.id = MAGNET_BTN_ID;
    btn.setAttribute(BTN_ATTR, "1");
    btn.className = shareBtn.className || "";
    btn.setAttribute("aria-label", label);
    if (shareSvg && shareSvg.getAttribute("class")) icon.setAttribute("class", shareSvg.getAttribute("class"));
    btn.appendChild(icon);
    if (shareSpan && shareSpan.className) text.className = shareSpan.className;
    text.textContent = label;
    btn.appendChild(text);
    if (!parentGap(shareBtn)) btn.style.marginRight = "8px";
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      openMagnets();
    });
    return btn;
  }

  function ensureMagnetButton() {
    var own = document.getElementById(MAGNET_BTN_ID);
    var shareBtn;
    var row;
    var rowText;
    if (document.querySelector('a[data-via-missav-magnet="1"]')) {
      if (own && own.parentNode) own.parentNode.removeChild(own);
      return;
    }
    if (!isWatchPath()) return;
    shareBtn = findShareButton();
    if (!shareBtn || !shareBtn.parentElement) return;
    row = shareBtn.parentElement;
    rowText = compactText(row);
    if (rowText.indexOf("收藏") === -1 || !/片单|片單/.test(rowText)) return;
    if (own && own.parentElement === row) {
      if (!document.querySelector('a[href^="magnet:"]')) row.removeChild(own);
      return;
    }
    if (own && own.parentNode) own.parentNode.removeChild(own);
    if (!document.querySelector('a[href^="magnet:"]')) return;
    ensureStyles();
    shareBtn.insertAdjacentElement("beforebegin", createMagnetButton(shareBtn, /片單/.test(rowText) ? "下載" : "下载"));
  }

  function createButton(shareBtn) {
    var btn = document.createElement("button");
    var icon = searchIcon();
    var shareSvg = shareBtn.querySelector("svg");
    var shareSpan = shareBtn.querySelector("span");
    var label = document.createElement("span");
    btn.type = "button";
    btn.id = BTN_ID;
    btn.setAttribute(BTN_ATTR, "1");
    btn.className = shareBtn.className || "";
    btn.setAttribute("aria-label", "在 BTSOW 搜索番号");
    if (shareSvg && shareSvg.getAttribute("class")) icon.setAttribute("class", shareSvg.getAttribute("class"));
    btn.appendChild(icon);
    if (shareSpan && shareSpan.className) label.className = shareSpan.className;
    label.textContent = "BTSOW";
    btn.appendChild(label);
    if (!parentGap(shareBtn)) btn.style.marginLeft = "8px";
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var data = payload();
      if (!data.code) {
        toast("没有找到番号", true);
        return;
      }
      openBtsowSearch(data.code);
    });
    return btn;
  }

  function createSukebeiButton(shareBtn) {
    var btn = document.createElement("button");
    var icon = searchIcon();
    var shareSvg = shareBtn.querySelector("svg");
    var shareSpan = shareBtn.querySelector("span");
    var label = document.createElement("span");
    btn.type = "button";
    btn.id = SUKEBEI_BTN_ID;
    btn.setAttribute(BTN_ATTR, "1");
    btn.className = shareBtn.className || "";
    btn.setAttribute("aria-label", "在 Sukebei 搜索番号");
    if (shareSvg && shareSvg.getAttribute("class")) icon.setAttribute("class", shareSvg.getAttribute("class"));
    btn.appendChild(icon);
    if (shareSpan && shareSpan.className) label.className = shareSpan.className;
    label.textContent = "sukebei";
    btn.appendChild(label);
    if (!parentGap(shareBtn)) btn.style.marginLeft = "8px";
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var data = payload();
      if (!data.code) {
        toast("没有找到番号", true);
        return;
      }
      if (btn.getAttribute("data-busy") === "1") return;
      btn.setAttribute("data-busy", "1");
      openSukebeiSearch(data.code, function () {
        btn.removeAttribute("data-busy");
      });
    });
    return btn;
  }

  function insertCopyButton() {
    var shareBtn = findShareButton();
    var btsow = document.getElementById(BTN_ID);
    var sukebei = document.getElementById(SUKEBEI_BTN_ID);
    if (!shareBtn || !shareBtn.parentNode) return !!(btsow && sukebei);
    ensureStyles();
    if (!btsow) {
      btsow = createButton(shareBtn);
      shareBtn.insertAdjacentElement("afterend", btsow);
    }
    if (!sukebei) sukebei = createSukebeiButton(shareBtn);
    if (btsow.nextElementSibling !== sukebei) btsow.insertAdjacentElement("afterend", sukebei);
    return true;
  }

  /* ---- NAS 迅雷：直接调用迅雷网页用的接口提交任务 ---- */

  var NAS_PORT = 2345;
  var NAS_PATH = "/webman/3rdparty/pan-xunlei-com/index.cgi/";
  var NAS_IPS = ["10.10.10.10", "10.144.0.1"];
  var NAS_FOLDER = "迅雷测试";
  var NAS_CFG_KEY = "nas_cfg";
  var NAS_BTN_TEXT = "Download To Nas";
  var NAS_VIDEO_EXT = "mp4 mkv avi wmv mov flv ts m2ts mts rmvb rm mpg mpeg m4v webm 3gp vob asf f4v ogv divx".split(" ");
  var NAS_UNCHECKED_EXT = ["txt", "url", "nfo", "lnk"];
  var NAS_MIN_VIDEO_RATIO = 0.45;
  var NAS_SMALL_ALL_BYTES = 50 * 1024 * 1024;
  var NAS_SMALL_VIDEO_RATIO = 0.1;
  var NAS_SESSION_MS = 10 * 60 * 1000;
  var nasSession = null;

  function nasError(message, kind) {
    var err = new Error(message);
    err.kind = kind || "";
    return err;
  }

  function nasGetCfg() {
    var raw = "";
    var cfg = {};
    try {
      if (typeof GM_getValue === "function") raw = GM_getValue(NAS_CFG_KEY, "");
    } catch (e) {}
    if (!raw) {
      try {
        raw = window.localStorage.getItem("via-missav-" + NAS_CFG_KEY) || "";
      } catch (e2) {}
    }
    try {
      cfg = (typeof raw === "string" ? JSON.parse(raw || "{}") : raw) || {};
    } catch (e3) {
      cfg = {};
    }
    return { ip: cfg.ip || "", user: cfg.user || "", pass: cfg.pass || "" };
  }

  function nasSaveCfg(cfg) {
    var raw = JSON.stringify({ ip: cfg.ip || "", user: cfg.user || "", pass: cfg.pass || "" });
    try {
      if (typeof GM_setValue === "function") GM_setValue(NAS_CFG_KEY, raw);
    } catch (e) {}
    try {
      window.localStorage.setItem("via-missav-" + NAS_CFG_KEY, raw);
    } catch (e2) {}
    nasSession = null;
  }

  function nasBase(ip) {
    var host = String(ip || "").trim();
    if (host.indexOf(":") !== -1 && host.charAt(0) !== "[") host = "[" + host + "]";
    return "http://" + host + ":" + NAS_PORT + NAS_PATH;
  }

  function nasAuth(cfg) {
    return "Basic " + window.btoa(unescape(encodeURIComponent(cfg.user + ":" + cfg.pass)));
  }

  function nasHttp(method, url, headers, body, timeout) {
    return new Promise(function (resolve, reject) {
      var gm = null;
      var host = url.split("/")[2] || url;
      if (typeof GM_xmlhttpRequest === "function") gm = GM_xmlhttpRequest;
      else if (typeof GM !== "undefined" && GM && typeof GM.xmlHttpRequest === "function") gm = GM.xmlHttpRequest;
      if (!gm) {
        reject(nasError("当前浏览器的脚本不支持跨域请求（GM_xmlhttpRequest），无法连接 NAS"));
        return;
      }
      try {
        gm({
          method: method,
          url: url,
          headers: headers || {},
          data: body || undefined,
          timeout: timeout || 15000,
          anonymous: true,
          onload: function (r) {
            resolve({ status: r.status, text: r.responseText || "" });
          },
          onerror: function (r) {
            if (r && r.status) {
              resolve({ status: r.status, text: r.responseText || "" });
              return;
            }
            reject(nasError("无法连接 NAS（" + host + "）", "net"));
          },
          ontimeout: function () {
            reject(nasError("连接 NAS 超时（" + host + "）", "net"));
          }
        });
      } catch (e) {
        reject(nasError(String((e && e.message) || e)));
      }
    });
  }

  function nasApi(cfg, s, method, path, body) {
    var url = nasBase(cfg.ip) + path + (path.indexOf("?") === -1 ? "?" : "&") +
      "pan_auth=" + encodeURIComponent(s.token) + "&device_space=";
    return nasHttp(
      method,
      url,
      {
        Authorization: nasAuth(cfg),
        "pan-auth": s.token,
        "Device-Space": "",
        "Content-Type": "application/json"
      },
      body ? JSON.stringify(body) : null,
      20000
    ).then(function (r) {
      var data = null;
      try {
        data = JSON.parse(r.text);
      } catch (e) {}
      if (r.status === 401) throw nasError("NAS 迅雷账号或密码错误（HTTP 401）", "auth");
      if (r.status < 200 || r.status >= 300 || !data) {
        throw nasError((data && (data.error_description || data.error)) || "NAS 迅雷接口返回 HTTP " + r.status);
      }
      return data;
    });
  }

  function nasProbe(ip) {
    var started = Date.now();
    return nasHttp("GET", nasBase(ip), {}, null, 2500).then(
      function () {
        return { ip: ip, ok: true, ms: Date.now() - started };
      },
      function () {
        return { ip: ip, ok: false, ms: 0 };
      }
    );
  }

  function nasDetect() {
    return Promise.all(NAS_IPS.map(nasProbe)).then(function (results) {
      var ok = results.filter(function (r) {
        return r.ok;
      }).sort(function (a, b) {
        return a.ms - b.ms;
      });
      return { best: ok.length ? ok[0].ip : "", results: results };
    });
  }

  function nasDetectText(results) {
    return results.map(function (r) {
      return r.ip + (r.ok ? "  " + r.ms + "ms" : "  不通");
    }).join("\n");
  }

  function nasOpen(cfg) {
    var key = cfg.ip + "|" + cfg.user + "|" + cfg.pass;
    var s;
    if (nasSession && nasSession.key === key && Date.now() - nasSession.at < NAS_SESSION_MS) {
      return Promise.resolve(nasSession);
    }
    s = { key: key, at: Date.now(), token: "", target: "", folder: null };
    return nasHttp("GET", nasBase(cfg.ip), { Authorization: nasAuth(cfg) }, null, 10000)
      .then(function (r) {
        var m;
        if (r.status === 401) throw nasError("NAS 迅雷账号或密码错误（HTTP 401）", "auth");
        m = /uiauth\(value\)\s*\{\s*return\s*"([^"]+)"/.exec(r.text || "");
        if (!m) throw nasError("没有在 NAS 迅雷页面里找到接口令牌（HTTP " + r.status + "）");
        s.token = m[1];
        return nasApi(cfg, s, "POST", "device/info/watch", {});
      })
      .then(function (info) {
        s.target = (info && info.target) || "";
        if (!s.target) throw nasError("NAS 迅雷没有返回设备信息，可能还没有登录迅雷账号");
        return nasApi(
          cfg,
          s,
          "GET",
          "drive/v1/files?space=" + encodeURIComponent(s.target) + "&limit=200&parent_id=&filters=" +
            encodeURIComponent(JSON.stringify({ kind: { eq: "drive#folder" } }))
        );
      })
      .then(function (data) {
        var files = (data && data.files) || [];
        var i;
        for (i = 0; i < files.length; i++) {
          if (files[i].name === NAS_FOLDER) {
            s.folder = {
              id: files[i].id,
              path: (files[i].params && files[i].params.RealPath) || "/" + NAS_FOLDER + "/"
            };
            break;
          }
        }
        if (!s.folder) throw nasError("NAS 迅雷里没有「" + NAS_FOLDER + "」下载目录，已停止");
        nasSession = s;
        return s;
      });
  }

  function nasHash(magnet) {
    var m = /btih:([0-9a-z]+)/i.exec(magnet || "");
    var alphabet = "abcdefghijklmnopqrstuvwxyz234567";
    var bits = "";
    var hex = "";
    var v;
    var i;
    if (!m) return "";
    v = m[1].toLowerCase();
    if (/^[0-9a-f]{40}$/.test(v)) return v;
    if (!/^[a-z2-7]{32}$/.test(v)) return "";
    for (i = 0; i < 32; i++) bits += ("00000" + alphabet.indexOf(v.charAt(i)).toString(2)).slice(-5);
    for (i = 0; i < 160; i += 4) hex += parseInt(bits.substr(i, 4), 2).toString(16);
    return hex;
  }

  function nasFindTask(cfg, s, hash) {
    var filters = JSON.stringify({
      phase: { in: "PHASE_TYPE_PENDING,PHASE_TYPE_RUNNING,PHASE_TYPE_PAUSED,PHASE_TYPE_ERROR,PHASE_TYPE_COMPLETE" },
      type: { in: "user#download-url,user#download" }
    });
    function page(token, n) {
      return nasApi(
        cfg,
        s,
        "GET",
        "drive/v1/tasks?space=" + encodeURIComponent(s.target) + "&limit=100&page_token=" +
          encodeURIComponent(token) + "&filters=" + encodeURIComponent(filters)
      ).then(function (data) {
        var tasks = (data && data.tasks) || [];
        var i;
        var p;
        var h;
        for (i = 0; i < tasks.length; i++) {
          p = tasks[i].params || {};
          h = String(p.info_hash || "").toLowerCase() || nasHash(p.url);
          if (h && h === hash) return tasks[i];
        }
        if (data && data.next_page_token && n < 10) return page(data.next_page_token, n + 1);
        return null;
      });
    }
    return page("", 0);
  }

  function nasTaskProgress(task) {
    if (task.phase === "PHASE_TYPE_COMPLETE") return "已完成";
    if (task.phase === "PHASE_TYPE_PAUSED") return "已暂停 " + (task.progress || 0) + "%";
    if (task.phase === "PHASE_TYPE_ERROR") return "出错（" + (task.message || "未知") + "）";
    return (task.progress || 0) + "%";
  }

  function nasFillDir(cfg, s, listId, node, n) {
    var token = node.dir && node.dir.next_page_token;
    if (!token || n > 50) return Promise.resolve();
    return nasApi(cfg, s, "GET", "drive/v1/resource/list/" + listId + "?page_token=" + encodeURIComponent(token)).then(
      function (d) {
        var list = (d && d.list) || {};
        node.dir.resources = (node.dir.resources || []).concat(list.resources || []);
        node.dir.next_page_token = list.next_page_token || "";
        return nasFillDir(cfg, s, listId, node, n + 1);
      }
    );
  }

  function nasResource(cfg, s, magnet) {
    return nasApi(cfg, s, "POST", "drive/v1/resource/list", { urls: magnet }).then(function (data) {
      var root = data && data.list && data.list.resources && data.list.resources[0];
      if (!root) throw nasError("NAS 迅雷解析不出这个磁力（可能没有种子源）");
      return nasFillDir(cfg, s, data.list_id, root, 0).then(function () {
        return root;
      });
    });
  }

  function nasExt(name) {
    var m = /\.([A-Za-z0-9]+)$/.exec(name || "");
    return m ? m[1].toLowerCase() : "";
  }

  function nasLeaves(node, out) {
    var kids;
    var i;
    if (node.is_dir) {
      kids = (node.dir && node.dir.resources) || [];
      for (i = 0; i < kids.length; i++) nasLeaves(kids[i], out);
      return out;
    }
    out.push({
      name: node.name || "",
      index: node.file_index || 0,
      bytes: Number(node.file_size) || 0,
      ext: nasExt(node.name)
    });
    return out;
  }

  function nasBytes(n) {
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + " GB";
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
    return Math.max(1, Math.round(n / 1024)) + " KB";
  }

  function nasSum(list) {
    return list.reduce(function (sum, l) {
      return sum + l.bytes;
    }, 0);
  }

  function nasPick(root) {
    var leaves = nasLeaves(root, []);
    var checked = leaves.filter(function (l) {
      return NAS_UNCHECKED_EXT.indexOf(l.ext) === -1;
    });
    var videos = checked.filter(function (l) {
      return NAS_VIDEO_EXT.indexOf(l.ext) !== -1;
    });
    var total = nasSum(checked);
    var videoBytes = nasSum(videos);
    var ratio = total > 0 ? videoBytes / total : 0;
    var maxVideo;
    var keep;
    if (root.is_dir && root.file_count && leaves.length < root.file_count) {
      return { error: "文件列表不完整（读到 " + leaves.length + " / " + root.file_count + " 个），已停止（未下载）" };
    }
    if (!videos.length) return { skip: "默认勾选的文件里没有视频" };
    if (ratio < NAS_MIN_VIDEO_RATIO) {
      return {
        skip: "视频 " + nasBytes(videoBytes) + "，仅占默认勾选总大小 " + nasBytes(total) + " 的 " +
          (ratio * 100).toFixed(1) + "%（要求 ≥ " + Math.round(NAS_MIN_VIDEO_RATIO * 100) + "%）"
      };
    }
    maxVideo = Math.max.apply(null, videos.map(function (v) {
      return v.bytes;
    }));
    if (maxVideo < NAS_SMALL_ALL_BYTES) {
      return { keep: checked, all: true, total: leaves.length, line: "视频都小于 50MB，已下载默认勾选的全部 " + checked.length + " 个文件" };
    }
    keep = videos.filter(function (v) {
      return v.bytes >= maxVideo * NAS_SMALL_VIDEO_RATIO;
    });
    return {
      keep: keep,
      total: leaves.length,
      line: "仅下载视频 " + keep.length + " 个（" + nasBytes(nasSum(keep)) + "，占默认勾选 " + (ratio * 100).toFixed(1) + "%）" +
        (checked.length - keep.length ? "，已排除 " + (checked.length - keep.length) + " 个非视频或小广告片" : "")
    };
  }

  function nasCreate(cfg, s, magnet, root, pick) {
    var name = String(root.name || "").replace(/[\r\n]+/g, "").trim() || "unnamed";
    var body = {
      type: "user#download-url",
      name: name,
      file_name: name,
      file_size: String(nasSum(pick.keep)),
      space: s.target,
      params: {
        target: s.target,
        url: magnet,
        total_file_count: String(root.file_count || pick.total || 1),
        parent_folder_id: s.folder.id,
        parent_folder_path: s.folder.path,
        sub_file_index: pick.keep.map(function (l) {
          return l.index;
        }).join(","),
        mime_type: "",
        file_id: ""
      }
    };
    if (!root.is_dir) delete body.params.sub_file_index;
    return nasApi(cfg, s, "POST", "drive/v1/task", body).then(function (data) {
      if (data && data.task) return data.task;
      if (data && data.error === "task_daily_create_limit") throw nasError("今天的迅雷免费下载任务数已用完");
      throw nasError((data && (data.error_description || data.error)) || "NAS 迅雷没有创建任务");
    });
  }

  function nasSubmit(cfg, magnet) {
    var hash = nasHash(magnet);
    var s;
    var root;
    var pick;
    if (!hash) return Promise.reject(nasError("磁力链接里没有 btih 哈希"));
    return nasOpen(cfg)
      .then(function (session) {
        s = session;
        return nasFindTask(cfg, s, hash);
      })
      .then(function (task) {
        if (task) return { status: "exists", task: task, message: "已有该任务：" + task.name + "，当前进度 " + nasTaskProgress(task) };
        return nasResource(cfg, s, magnet).then(function (r) {
          root = r;
          pick = nasPick(root);
          if (pick.error) throw nasError(pick.error);
          if (pick.skip) return { status: "skipped", message: "已跳过，未下载\n" + pick.skip };
          return nasCreate(cfg, s, magnet, root, pick).then(function (created) {
            return { status: "ok", task: created, message: "NAS迅雷正在下载\n" + pick.line };
          });
        });
      })
      .catch(function (err) {
        if (err && err.kind === "auth") nasSession = null;
        throw err;
      });
  }

  function nasSetBusy(btn, busy) {
    window.clearInterval(btn._nasTick);
    if (busy) {
      var since = Date.now();
      btn.disabled = true;
      btn.setAttribute("data-state", "loading");
      btn._nasTick = window.setInterval(function () {
        btn.textContent = "等待 NAS 响应… " + ((Date.now() - since) / 1000).toFixed(1) + "s";
      }, 100);
      btn.textContent = "等待 NAS 响应… 0.0s";
      return;
    }
    btn.disabled = false;
    btn.removeAttribute("data-state");
    btn.textContent = NAS_BTN_TEXT;
  }

  function nasClick(btn, magnet) {
    var cfg = nasGetCfg();
    var started = Date.now();
    var ready;
    if (btn.disabled) return;
    if (!cfg.user || !cfg.pass) {
      toast("请先设置 NAS 迅雷的账号和密码", true);
      nasSettings();
      return;
    }
    nasSetBusy(btn, true);
    if (cfg.ip) {
      ready = Promise.resolve(cfg);
    } else {
      ready = nasDetect().then(function (d) {
        if (!d.best) {
          throw nasError("没有检测到可连通的 NAS（已尝试 " + NAS_IPS.join("、") + "），请右键按钮手动设置 IP\n" + nasDetectText(d.results));
        }
        cfg.ip = d.best;
        nasSaveCfg(cfg);
        return cfg;
      });
    }
    ready
      .then(function (c) {
        return nasSubmit(c, magnet);
      })
      .then(function (res) {
        var secs = ((Date.now() - started) / 1000).toFixed(1);
        nasSetBusy(btn, false);
        if (res.status === "ok") {
          btn.setAttribute("data-state", "ok");
          btn.textContent = "NAS迅雷正在下载 · " + secs + "s";
          toast(res.message + "\n用时 " + secs + " 秒", false, 6000);
        } else if (res.status === "exists") {
          btn.setAttribute("data-state", "ok");
          btn.textContent = "已在 NAS 迅雷中";
          toast(res.message, false, 6000);
        } else {
          toast(res.message, true, 8000);
        }
      })
      .catch(function (err) {
        nasSetBusy(btn, false);
        toast("NAS下载失败\n" + ((err && err.message) || err), true, 9000);
        if (err && err.kind === "auth") nasSettings();
      });
  }

  function nasButton(magnet) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "via-nasxl-btn";
    btn.textContent = NAS_BTN_TEXT;
    btn.title = "点击：下载到 NAS 迅雷；右键：设置";
    btn.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      nasSettings();
    });
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      nasClick(btn, typeof magnet === "function" ? magnet() : magnet);
    });
    return btn;
  }

  function nasSettings() {
    var cfg = nasGetCfg();
    var wrap;
    var box;
    var forceSave = false;
    if (document.getElementById("via-nasxl-dialog")) return;
    ensureStyles();
    wrap = document.createElement("div");
    wrap.id = "via-nasxl-dialog";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", "NAS 迅雷设置");
    box = document.createElement("div");
    box.className = "via-nasxl-box";
    box.innerHTML =
      '<div class="via-nasxl-title">NAS 迅雷设置</div>' +
      '<label class="via-nasxl-label">NAS IP</label>' +
      '<div class="via-nasxl-row"><input class="via-nasxl-input" data-f="ip" placeholder="留空则自动检测延迟最低的 IP" autocomplete="off" spellcheck="false">' +
      '<button type="button" class="via-nasxl-dbtn" data-a="detect">检测</button></div>' +
      '<div class="via-nasxl-hint" data-r="detect"></div>' +
      '<label class="via-nasxl-label">账号</label>' +
      '<input class="via-nasxl-input" data-f="user" autocomplete="off" spellcheck="false">' +
      '<label class="via-nasxl-label">密码</label>' +
      '<input class="via-nasxl-input" data-f="pass" type="password" autocomplete="new-password">' +
      '<div class="via-nasxl-hint" data-r="verify"></div>' +
      '<div class="via-nasxl-actions"><button type="button" class="via-nasxl-dbtn" data-a="cancel">取消</button>' +
      '<button type="button" class="via-nasxl-dbtn is-primary" data-a="save">验证并保存</button></div>';
    wrap.appendChild(box);
    (document.body || document.documentElement).appendChild(wrap);
    lockPage(true);

    function field(name) {
      return box.querySelector('[data-f="' + name + '"]');
    }
    function hint(name) {
      return box.querySelector('[data-r="' + name + '"]');
    }
    function close() {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      lockPage(false);
    }
    function detect() {
      hint("detect").textContent = "检测中…";
      return nasDetect().then(function (d) {
        hint("detect").textContent = nasDetectText(d.results);
        if (d.best) field("ip").value = d.best;
        return d.best;
      });
    }
    field("ip").value = cfg.ip;
    field("user").value = cfg.user;
    field("pass").value = cfg.pass;
    window.setTimeout(function () {
      field("user").focus();
    }, 0);

    wrap.addEventListener("click", function (event) {
      var action = event.target && event.target.getAttribute ? event.target.getAttribute("data-a") : "";
      var saveBtn = box.querySelector('[data-a="save"]');
      var next;
      event.stopPropagation();
      if (event.target === wrap) {
        close();
        return;
      }
      if (!action) return;
      event.preventDefault();
      if (action === "cancel") {
        close();
        return;
      }
      if (action === "detect") {
        detect();
        return;
      }
      next = { ip: field("ip").value.trim(), user: field("user").value.trim(), pass: field("pass").value };
      if (forceSave) {
        nasSaveCfg(next);
        close();
        toast("NAS 设置已保存：" + (next.ip || "未设置 IP"));
        return;
      }
      saveBtn.disabled = true;
      (next.ip ? Promise.resolve(next.ip) : detect())
        .then(function (ip) {
          if (!ip) throw nasError("没有检测到可连通的 NAS，请手动填写 IP");
          next.ip = ip;
          hint("verify").textContent = "验证账号中…";
          nasSession = null;
          return nasOpen(next);
        })
        .then(function () {
          nasSaveCfg(next);
          close();
          toast("NAS 设置已保存：" + next.ip);
        })
        .catch(function (err) {
          hint("verify").textContent = "验证失败：" + ((err && err.message) || err) + "。再次点击将仍然保存。";
          saveBtn.textContent = "仍然保存";
          saveBtn.disabled = false;
          forceSave = true;
        });
    });
    wrap.addEventListener("keydown", function (event) {
      var saveBtn;
      if (event.key !== "Enter") return;
      if (!event.target || !event.target.getAttribute || !event.target.getAttribute("data-f")) return;
      saveBtn = box.querySelector('[data-a="save"]');
      if (!saveBtn || saveBtn.disabled) return;
      event.preventDefault();
      saveBtn.click();
    });
  }

  /* ================= BTSOW 页面 ================= */

  var BTSOW_CSS = `
html.btsow-cold {
  background: #f3f2ee !important;
  color-scheme: light;
}
html.btsow-cold body {
  background: #f3f2ee !important;
  color: #1c1b19 !important;
  font-family: "Avenir Next", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei UI", sans-serif !important;
  font-weight: 400 !important;
  letter-spacing: 0.01em;
}
html.btsow-cold ::selection {
  background: #1c1b19;
  color: #f3f2ee;
}

html.btsow-cold .q-header,
html.btsow-cold .q-header.bg-grey-9,
html.btsow-cold .q-header.toolbar-bg,
html.btsow-cold .q-header.glossy {
  background: #f3f2ee !important;
  color: #1c1b19 !important;
  box-shadow: none !important;
  border-bottom: 1px solid #1c1b19;
}
html.btsow-cold .q-header.glossy::before,
html.btsow-cold .q-header.glossy::after,
html.btsow-cold .q-layout__shadow {
  display: none !important;
  background: none !important;
}
html.btsow-cold .q-header .q-toolbar {
  min-height: 58px !important;
  color: #1c1b19 !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}
html.btsow-cold .q-header .text-white,
html.btsow-cold .q-header .q-toolbar__title {
  color: #1c1b19 !important;
}
html.btsow-cold .q-header img {
  height: 16px !important;
  width: auto !important;
  filter: grayscale(1) contrast(1.15);
  opacity: 0.8;
}
html.btsow-cold .q-toolbar__title {
  font-family: "Palatino Linotype", "Songti SC", "STSong", "PMingLiU", serif !important;
  font-size: 15px !important;
  font-weight: 400 !important;
  letter-spacing: 0.34em !important;
  line-height: 1 !important;
  min-width: 0 !important;
  padding-left: 10px !important;
}
html.btsow-cold .material-icons,
html.btsow-cold .q-icon {
  font-family: "Material Icons" !important;
  font-weight: normal !important;
  font-style: normal !important;
  letter-spacing: normal !important;
  text-transform: none !important;
  line-height: 1 !important;
}
html.btsow-cold .q-header .q-toolbar.q-container,
html.btsow-cold .q-page-container.q-container {
  max-width: none !important;
  width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  padding-left: clamp(32px, 2.8vw, 56px) !important;
  padding-right: clamp(32px, 2.8vw, 56px) !important;
  box-sizing: border-box;
}
html.btsow-cold .q-header .q-toolbar > a {
  flex: none;
}
html.btsow-cold .q-header .q-btn-toggle {
  flex: none;
  margin-left: 32px !important;
}
html.btsow-cold .q-page-container {
  background: transparent !important;
  padding-top: 58px !important;
}

html.btsow-cold .YL__toolbar-input-container {
  align-items: center;
  flex: 1 1 auto !important;
  width: auto !important;
  max-width: none !important;
  border-bottom: 1px solid #1c1b19;
  margin-right: 0 !important;
  padding-right: 0 !important;
  min-width: 0;
}
html.btsow-cold .YL__toolbar-input-container .q-field,
html.btsow-cold .YL__toolbar-input-container .q-field__control,
html.btsow-cold .YL__toolbar-input-container .bg-white {
  background: transparent !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}
html.btsow-cold .YL__toolbar-input-container .q-field__control::before,
html.btsow-cold .YL__toolbar-input-container .q-field__control::after {
  border: none !important;
}
html.btsow-cold .YL__toolbar-input-container .q-field__native {
  color: #1c1b19 !important;
  font-size: 13px !important;
  letter-spacing: 0.04em;
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}
html.btsow-cold .YL__toolbar-input-container .q-field__native::placeholder {
  color: #a39e94 !important;
  letter-spacing: 0.12em;
}
html.btsow-cold .YL__toolbar-input-container .q-btn,
html.btsow-cold .YL__toolbar-input-container .q-btn.bg-grey-3 {
  background: transparent !important;
  color: #1c1b19 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  min-width: 36px;
}
html.btsow-cold .YL__toolbar-input-container .q-icon {
  color: #1c1b19 !important;
  font-size: 18px !important;
}

html.btsow-cold .q-btn-toggle {
  background: transparent !important;
  box-shadow: none !important;
  border-radius: 0 !important;
}
html.btsow-cold .q-btn-toggle .q-btn {
  background: transparent !important;
  color: #8d897f !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  min-height: 58px;
}
html.btsow-cold .q-btn-toggle .q-btn .block {
  color: inherit !important;
  font-weight: 400 !important;
  letter-spacing: 0.16em;
  font-size: 11px !important;
  text-transform: uppercase;
}
html.btsow-cold .q-btn-toggle .q-btn .q-icon {
  color: inherit !important;
  font-size: 16px !important;
}
html.btsow-cold .q-btn-toggle .q-btn[aria-pressed="true"] {
  color: #1c1b19 !important;
  box-shadow: inset 0 -1px 0 #1c1b19 !important;
}
html.btsow-cold .q-focus-helper {
  opacity: 0 !important;
}
html.btsow-cold .q-btn:focus-visible,
html.btsow-cold a:focus-visible,
html.btsow-cold input:focus-visible,
html.btsow-cold textarea:focus-visible {
  outline: 1px solid #1c1b19;
  outline-offset: 2px;
}

html.btsow-cold iframe,
html.btsow-cold .tags-recommendation-ad-grid,
html.btsow-cold .upload-container > div:has(iframe),
html.btsow-cold .row:has(iframe),
html.btsow-cold .q-px-md:has(iframe),
html.btsow-cold .q-pb-md:has(iframe) {
  display: none !important;
}

html.btsow-cold .q-page-container > .tags-box,
html.btsow-cold .detail .tags-box {
  padding: 22px 8px 4px !important;
  margin: 0 !important;
  line-height: 2.15 !important;
  font-size: 13px !important;
  word-break: break-word;
}
html.btsow-cold .tags-box .ln {
  display: none !important;
}
html.btsow-cold .tags-box a.tag,
html.btsow-cold .tags-box a.tag.t1,
html.btsow-cold .tags-box a.tag.t2,
html.btsow-cold .tags-box a.tag.t3,
html.btsow-cold .tags-box a.tag.t4,
html.btsow-cold .tags-box a.tag.t5,
html.btsow-cold .tags-box a.tag.t6,
html.btsow-cold .tags-box a.tag.t7,
html.btsow-cold .tags-box a.tag.t8,
html.btsow-cold .tags-box a.tag.t9 {
  display: inline !important;
  background: transparent !important;
  color: #6f6b63 !important;
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  text-shadow: none !important;
  font-weight: 400 !important;
  font-size: 13px !important;
  margin: 0 !important;
  padding: 0 !important;
  text-decoration: none !important;
}
html.btsow-cold .tags-box > a.tag + a.tag::before {
  content: "·";
  display: inline-block;
  margin: 0 0.72em;
  color: #c8c3b8 !important;
  font-weight: 400;
  pointer-events: none;
}
html.btsow-cold .tags-box a.tag:hover,
html.btsow-cold .tags-box a.router-link-active {
  color: #1c1b19 !important;
}
html.btsow-cold .tags-box a.router-link-active {
  box-shadow: inset 0 -1px 0 #1c1b19;
}

html.btsow-cold .data-list {
  padding-top: 8px;
}
html.btsow-cold .data-list .data-row {
  align-items: baseline !important;
  background: transparent !important;
  border: none !important;
  border-bottom: 1px solid #e3e0d8 !important;
  margin: 0 !important;
  padding: 15px 0 !important;
}
html.btsow-cold .data-list:not(.detail) > .data-row,
html.btsow-cold .data-list:not(.detail) .q-infinite-scroll > .data-row {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) 6.5rem 8.75rem;
  column-gap: 2.5rem;
}
html.btsow-cold .data-list:not(.detail) .data-row > div {
  width: auto !important;
  max-width: none !important;
  flex: none !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
}
html.btsow-cold .detail.data-list > .data-row:has(.value) {
  display: grid !important;
  grid-template-columns: 10rem minmax(0, 1fr);
  column-gap: 1.75rem;
}
html.btsow-cold .detail.data-list > .data-row:not(:has(.value)) {
  display: grid !important;
  grid-template-columns: minmax(0, 1fr) 8.75rem;
  column-gap: 2.5rem;
}
html.btsow-cold .detail.data-list > .data-row > div {
  width: auto !important;
  max-width: none !important;
  flex: none !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
}
html.btsow-cold .data-list .data-row:hover {
  background: rgba(28, 27, 25, 0.035) !important;
}
html.btsow-cold .data-list .thead,
html.btsow-cold .data-list .thead:hover {
  background: transparent !important;
  border-bottom: 1px solid #1c1b19 !important;
  padding-top: 18px !important;
  padding-bottom: 8px !important;
}
html.btsow-cold .data-list .field {
  margin: 0 !important;
  color: #8d897f !important;
  font-weight: 400 !important;
  font-size: 10px !important;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
html.btsow-cold .data-list a,
html.btsow-cold .data-list a:hover {
  color: #1c1b19 !important;
  text-decoration: none !important;
}
html.btsow-cold .data-list a.file,
html.btsow-cold .data-list .file {
  margin: 0 !important;
  font-size: 14px !important;
  line-height: 1.5 !important;
  font-weight: 400 !important;
  word-break: break-word;
}
html.btsow-cold .data-list em {
  color: inherit !important;
  font-style: normal !important;
  background-image: linear-gradient(#1c1b19, #1c1b19);
  background-repeat: no-repeat;
  background-size: 100% 1px;
  background-position: 0 1.08em;
}
html.btsow-cold .data-list .size,
html.btsow-cold .data-list .date,
html.btsow-cold .data-list .size-date {
  color: #8d897f !important;
  font-weight: 400 !important;
  font-size: 12px !important;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
}
html.btsow-cold .cold-title {
  display: flex !important;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 14px;
  row-gap: 4px;
}
html.btsow-cold .cold-title > a.file {
  flex: 1 1 auto;
  min-width: 0;
}
html.btsow-cold .cold-title > .size-date {
  flex: 1 0 100%;
}
html.btsow-cold .cold-copy {
  appearance: none;
  background: transparent;
  border: none;
  border-bottom: 1px solid transparent;
  color: #8d897f;
  cursor: pointer;
  flex: none;
  font: 400 11px/1 "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  letter-spacing: 0.2em;
  margin: 0;
  padding: 0 0 2px;
}
html.btsow-cold .cold-copy:hover,
html.btsow-cold .cold-copy[data-state="ok"] {
  color: #1c1b19;
  border-bottom-color: #1c1b19;
}

html.btsow-cold main.q-page {
  max-width: none;
  width: 100%;
  margin: 0;
  padding: 8px 0 64px !important;
}
html.btsow-cold main.q-page:not(.flex-center) {
  min-height: 0 !important;
  align-items: stretch !important;
  justify-content: flex-start !important;
}
html.btsow-cold main.q-page.flex-center {
  min-height: calc(100vh - 58px) !important;
}
html.btsow-cold .force-break {
  font-family: "Palatino Linotype", "Songti SC", "STSong", "PMingLiU", serif !important;
  font-weight: 400 !important;
  font-size: 14px !important;
  line-height: 1.45 !important;
  letter-spacing: 0 !important;
  color: #1c1b19 !important;
  text-align: left !important;
  margin: 20px 0 10px !important;
  padding: 0 !important;
}
html.btsow-cold textarea.magnet-link,
html.btsow-cold textarea.detail-link {
  display: block;
  width: 100% !important;
  margin: 0;
  background: transparent !important;
  color: #3f3d38 !important;
  border: 1px solid #d5d1c8 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  font-family: "Cascadia Mono", "Sarasa Mono SC", Consolas, "Source Code Pro", ui-monospace, monospace !important;
  font-size: 12px !important;
  line-height: 1.55 !important;
  letter-spacing: 0.01em;
  padding: 14px 16px !important;
  resize: vertical;
}
html.btsow-cold textarea.magnet-link {
  height: auto !important;
  min-height: 4.6em;
}
html.btsow-cold textarea.detail-link {
  height: auto !important;
  min-height: 3em;
}
html.btsow-cold .detail .data-row {
  padding-top: 12px !important;
  padding-bottom: 12px !important;
}
html.btsow-cold .detail .hash {
  font-family: "Cascadia Mono", Consolas, ui-monospace, monospace !important;
  font-size: 12px !important;
  letter-spacing: 0.04em;
  color: #1c1b19 !important;
}
html.btsow-cold .detail .value {
  color: #1c1b19 !important;
  font-size: 14px;
}
html.btsow-cold .glyphicon {
  color: #8d897f !important;
}

html.btsow-cold .upload-container {
  align-items: stretch !important;
  border: none !important;
  gap: 0 !important;
  width: min(460px, calc(100vw - 48px)) !important;
  min-width: 0 !important;
  padding: 0 !important;
  background: transparent !important;
}
html.btsow-cold .b2m,
html.btsow-cold .m2b {
  display: none !important;
}
html.btsow-cold .upload-btn,
html.btsow-cold .upload-btn.bg-light-green-7 {
  background: transparent !important;
  color: #1c1b19 !important;
  border: 1px solid #1c1b19 !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  min-height: 46px !important;
  height: 46px;
  padding: 0 24px !important;
  width: 100%;
  font-size: 12px !important;
  font-weight: 400 !important;
  letter-spacing: 0.18em !important;
  text-transform: uppercase !important;
}
html.btsow-cold .upload-btn .block,
html.btsow-cold .upload-btn .q-btn__content {
  color: inherit !important;
  font-weight: 400 !important;
  letter-spacing: 0.18em;
}
html.btsow-cold .upload-btn:hover,
html.btsow-cold .upload-btn:hover .block,
html.btsow-cold .upload-btn:hover .q-btn__content {
  background: #1c1b19 !important;
  color: #f3f2ee !important;
}

html.btsow-cold main.q-page .q-gutter-sm {
  margin-top: 8px !important;
  justify-content: flex-start !important;
}
html.btsow-cold main.q-page .q-btn.bg-primary,
html.btsow-cold main.q-page .q-btn.bg-secondary,
html.btsow-cold main.q-page a.q-btn.bg-red,
html.btsow-cold main.q-page .q-btn.bg-primary .q-btn__content,
html.btsow-cold main.q-page .q-btn.bg-secondary .q-btn__content,
html.btsow-cold main.q-page a.q-btn.bg-red .q-btn__content,
html.btsow-cold main.q-page .q-btn .block,
html.btsow-cold main.q-page .q-btn .q-icon {
  background: transparent !important;
  color: #1c1b19 !important;
  box-shadow: none !important;
}
html.btsow-cold main.q-page .q-btn.bg-primary,
html.btsow-cold main.q-page .q-btn.bg-secondary,
html.btsow-cold main.q-page a.q-btn.bg-red {
  border: 1px solid #1c1b19 !important;
  border-radius: 0 !important;
  min-height: 36px;
  padding: 0 16px !important;
}
html.btsow-cold main.q-page .q-btn .block {
  font-size: 11px !important;
  font-weight: 400 !important;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
html.btsow-cold main.q-page .q-btn--push::before,
html.btsow-cold main.q-page .q-btn--push::after {
  display: none !important;
}
html.btsow-cold main.q-page .q-btn.bg-primary:hover,
html.btsow-cold main.q-page .q-btn.bg-secondary:hover,
html.btsow-cold main.q-page a.q-btn.bg-red:hover {
  background: #1c1b19 !important;
}
html.btsow-cold main.q-page .q-btn.bg-primary:hover .q-btn__content,
html.btsow-cold main.q-page .q-btn.bg-secondary:hover .q-btn__content,
html.btsow-cold main.q-page a.q-btn.bg-red:hover .q-btn__content,
html.btsow-cold main.q-page .q-btn.bg-primary:hover .block,
html.btsow-cold main.q-page .q-btn.bg-secondary:hover .block,
html.btsow-cold main.q-page a.q-btn.bg-red:hover .block,
html.btsow-cold main.q-page .q-btn.bg-primary:hover .q-icon,
html.btsow-cold main.q-page .q-btn.bg-secondary:hover .q-icon,
html.btsow-cold main.q-page a.q-btn.bg-red:hover .q-icon {
  color: #f3f2ee !important;
}

html.btsow-cold .alert,
html.btsow-cold .alert-danger {
  background: transparent !important;
  color: #1c1b19 !important;
  border: 1px solid #1c1b19 !important;
  border-radius: 0 !important;
  font-weight: 400 !important;
}
html.btsow-cold .q-spinner,
html.btsow-cold .text-primary {
  color: #1c1b19 !important;
}
html.btsow-cold .q-loading-bar {
  background: #1c1b19 !important;
}
html.btsow-cold .q-notification {
  background: #1c1b19 !important;
  color: #f3f2ee !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

@media (max-width: 720px) {
  html.btsow-cold .q-header .q-toolbar.q-container,
  html.btsow-cold .q-page-container.q-container {
    padding-left: 16px !important;
    padding-right: 16px !important;
  }
  html.btsow-cold .q-toolbar__title {
    letter-spacing: 0.22em !important;
    font-size: 14px !important;
  }
  html.btsow-cold .q-btn-toggle .q-btn .block {
    display: none !important;
  }
  html.btsow-cold .data-list:not(.detail) > .data-row,
  html.btsow-cold .data-list:not(.detail) .q-infinite-scroll > .data-row,
  html.btsow-cold .detail.data-list > .data-row:has(.value),
  html.btsow-cold .detail.data-list > .data-row:not(:has(.value)) {
    display: flex !important;
    grid-template-columns: none;
    column-gap: 0;
  }
  html.btsow-cold .upload-container {
    min-width: 0;
    padding: 40px 20px !important;
  }
  html.btsow-cold .force-break {
    font-size: 14px !important;
  }
}

/* Via 内置：NAS 按钮沿用性冷淡配色 */
html.btsow-cold .via-nasxl-btn {
  color: #1c1b19;
  border-color: #1c1b19;
  min-height: 36px;
  padding: 0 16px;
  font-size: 11px;
  letter-spacing: 0.14em;
}
html.btsow-cold .via-nasxl-btn:active:not(:disabled) {
  background: #1c1b19;
  color: #f3f2ee;
}

html.btsow-cold .via-nasxl-btn:hover:not(:disabled) {
  background: #1c1b19;
  color: #f3f2ee;
}
`;

  function isBtsowHost(host) {
    var extra;
    var i;
    if (btsowIsPortalHost(host)) return false;
    if (btsowIsClassicFamilyHost(host)) return true;
    for (i = 0; i < BTSOW_FALLBACK_HOSTS.length; i++) {
      if (btsowHostIs(host, BTSOW_FALLBACK_HOSTS[i])) return true;
    }
    extra = btsowOfficialHosts();
    for (i = 0; i < extra.length; i++) {
      if (btsowHostIs(host, extra[i])) return true;
    }
    return false;
  }

  function btsowInjectStyle() {
    var root = document.documentElement;
    var style;
    if (!root) return false;
    root.classList.add("btsow-cold");
    if (!document.getElementById("btsow-cold-style")) {
      style = document.createElement("style");
      style.id = "btsow-cold-style";
      style.textContent = BTSOW_CSS;
      (document.head || root).appendChild(style);
    }
    return true;
  }

  function btsowTitle(link) {
    return link.querySelector(".file") || link;
  }

  function btsowMagnet(link) {
    var href = link.getAttribute("href") || "";
    var match = href.match(/\/magnet\/detail\/(?:hash\/)?([A-Fa-f0-9]{32,40})/i);
    var name;
    if (!match) return "";
    name = (btsowTitle(link).textContent || "")
      .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return "magnet:?xt=urn:btih:" + match[1] + (name ? "&dn=" + encodeURIComponent(name) : "");
  }

  function btsowCopy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      try {
        if (document.execCommand("copy")) resolve();
        else reject(new Error("copy"));
      } catch (error) {
        reject(error);
      } finally {
        if (area.parentNode) area.parentNode.removeChild(area);
      }
    });
  }

  function btsowReadDetailMagnet() {
    var open = document.querySelector("a#magnetOpen");
    var box;
    var link;
    var href;
    var matched;
    if (open) {
      href = open.getAttribute("href") || "";
      if (/^magnet:/i.test(href)) return href;
    }
    box = document.querySelector("textarea.magnet-link");
    if (box) return box.value || box.textContent || "";
    link = document.querySelector("#magnetLink");
    if (link) {
      href = link.getAttribute("href") || "";
      if (/^magnet:/i.test(href)) return href;
      return String(link.value || link.textContent || "").trim();
    }
    matched = String(location.pathname || "").match(/\/magnet\/detail\/(?:hash\/)?([A-Fa-f0-9]{32,40})/i);
    return matched ? "magnet:?xt=urn:btih:" + matched[1] : "";
  }

  function btsowNasButton(scope) {
    var root = scope || document;
    var bt;
    if (!/\/magnet\/detail\/(?:hash\/)?[A-Fa-f0-9]{32,40}/i.test(location.pathname || "")) return;
    bt = root.querySelector("main.q-page .q-gutter-sm a.q-btn.bg-red") || root.querySelector("a#magnetOpen");
    if (!bt || !bt.parentElement || bt.parentElement.querySelector(".via-nasxl-btn")) return;
    ensureStyles();
    bt.insertAdjacentElement("afterend", nasButton(btsowReadDetailMagnet));
  }

  function btsowSearchResultRow(link) {
    var row;
    if (!link || !link.closest) return null;
    row = link.closest(".data-row");
    if (row) return row;
    if (!link.closest(".data-list")) return null;
    return link.closest(".row");
  }

  function btsowIsShellDocument() {
    var iframe = document.querySelector("iframe");
    var bodyText;
    if (!iframe) return false;
    if (document.querySelector(".data-list, .data-row, #bts-site-index, main.q-page, #magnetOpen, textarea.magnet-link")) {
      return false;
    }
    bodyText = String((document.body && document.body.innerText) || "").replace(/\s+/g, "");
    if (bodyText.length > 40) return false;
    return !!btsowShellOriginFromHtml(document.documentElement ? document.documentElement.innerHTML : "");
  }

  function btsowJumpShellIfNeeded() {
    // 不要顶层跳到 so2：很多网络环境直接打开 so2 失败，只能留在 bt1 里改 iframe。
    if (!(btsowIsShellDocument() || btsowHostIs(btsowNormalizeHost(location.hostname), "bt1.btsow.me") || btsowHostIs(btsowNormalizeHost(location.hostname), "bt2.btsow.me"))) {
      return false;
    }
    if (btsowPeekPending() || btsowCodeFromLocation()) return btsowApplyPendingSearch();
    return false;
  }

  function btsowDecorate(scope) {
    var root = scope || document;
    btsowNasButton(root);
    Array.prototype.forEach.call(root.querySelectorAll('a[href*="/magnet/detail/"]'), function (link) {
      var title = btsowTitle(link);
      var holder;
      var button;
      if (!btsowSearchResultRow(link)) return;
      if (link.querySelector(".cold-copy") || (title.parentElement && title.parentElement.querySelector(".cold-copy"))) return;
      holder = title.parentElement;
      if (holder) holder.classList.add("cold-title");
      button = document.createElement("button");
      button.type = "button";
      button.className = "cold-copy";
      button.textContent = "复制";
      button.setAttribute("aria-label", "复制磁力链接");
      button.addEventListener("click", function (event) {
        var magnet = btsowMagnet(link);
        event.preventDefault();
        event.stopPropagation();
        if (!magnet) return;
        btsowCopy(magnet)
          .then(function () {
            button.setAttribute("data-state", "ok");
            button.textContent = "已复制";
            window.setTimeout(function () {
              button.setAttribute("data-state", "");
              button.textContent = "复制";
            }, 1400);
          })
          .catch(function () {
            button.textContent = "失败";
            window.setTimeout(function () {
              button.textContent = "复制";
            }, 1400);
          });
      });
      title.insertAdjacentElement("afterend", button);
    });
  }

  function btsowWatchShellSearch() {
    var pendingTries = 0;
    var pendingTimer = 0;
    if (!(btsowPeekPending() || btsowCodeFromLocation())) return;
    if (btsowApplyPendingSearch()) return;
    pendingTimer = window.setInterval(function () {
      pendingTries += 1;
      if (btsowApplyPendingSearch() || pendingTries >= 80) {
        window.clearInterval(pendingTimer);
      }
    }, 100);
  }

  function startBtsow() {
    var scheduled = false;
    var waiter;
    // 另一份脚本可能先占了 __btsowCold，但仍要在本页把 iframe 指到搜索。
    btsowWatchShellSearch();
    if (window.__btsowCold) return;
    window.__btsowCold = true;
    if (btsowApplyPendingSearch()) return;
    if (btsowJumpShellIfNeeded()) return;

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(function () {
        scheduled = false;
        btsowDecorate(document);
        if (btsowPeekPending()) btsowApplyPendingSearch();
      }, 60);
    }

    function boot() {
      if (!btsowInjectStyle()) return;
      btsowDecorate(document);
      if (btsowPeekPending()) btsowApplyPendingSearch();
      new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    }

    if (!btsowInjectStyle()) {
      waiter = new MutationObserver(function () {
        if (btsowInjectStyle()) {
          waiter.disconnect();
          boot();
        }
      });
      waiter.observe(document, { childList: true, subtree: true });
    } else if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }

  function injectAdCss() {
    var parent = document.head || document.documentElement;
    var style = document.getElementById(AD_STYLE_ID);
    if (!parent) return;
    if (!style) {
      style = document.createElement("style");
      style.id = AD_STYLE_ID;
      parent.appendChild(style);
    }
    style.textContent =
      'div[class*="fixed"][class*="bottom-"][class*="right-"],' +
      'div[class*="fixed"][class*="right-"][class*="bottom-"],' +
      'body > iframe[style*="position:fixed"],' +
      'body > iframe[style*="position: fixed"],' +
      'iframe[src*="tsyndicate"],iframe[src*="exoclick"],iframe[src*="juicyads"],' +
      'iframe[src*="myavlive"],iframe[src*="smartpop"],iframe[src*="stripcash"],' +
      'iframe[src*="inpage"],iframe[src*="liveef"],' +
      '[data-ts-spot],#b-a-b,[class*="ts-outstream"],[class*="ts-inpage"],[class*="inpage-push"],' +
      '[data-via-missav-ad="1"]{display:none!important;pointer-events:none!important;' +
      "visibility:hidden!important;opacity:0!important;height:0!important;overflow:hidden!important;}";
  }

  function isMainPlayer(el) {
    if (!el || el.tagName !== "VIDEO") return false;
    if (el.id === "player" || el.classList && el.classList.contains("player")) return true;
    if (el.closest && el.closest("#player, .plyr, .plyr__video-wrapper")) return true;
    var rect = el.getBoundingClientRect();
    return rect.width >= Math.min(480, (window.innerWidth || 0) * 0.45);
  }

  function holdsMainPlayer(el) {
    var videos;
    var i;
    if (!el || !el.querySelector) return false;
    if (el.id === "player" || (el.classList && el.classList.contains("plyr"))) return true;
    videos = el.querySelectorAll("video");
    for (i = 0; i < videos.length; i++) {
      if (isMainPlayer(videos[i])) return true;
    }
    return false;
  }

  function isAdProtected(el) {
    if (!el || el === document.body || el === document.documentElement) return true;
    if (isOurButton(el) || el.id === "via-missav-toast" || el.id === MAGNET_ID || el.id === "via-nasxl-dialog") {
      return true;
    }
    if (el.id === "player" || el.tagName === "H1" || el.tagName === "VIDEO") return true;
    if (holdsMainPlayer(el)) return true;
    if (el.closest && el.closest("#" + MAGNET_ID + ", #via-nasxl-dialog, #" + BTN_ID + ", #" + SUKEBEI_BTN_ID + ", #" + MAGNET_BTN_ID)) {
      return true;
    }
    return false;
  }

  function hideAdNode(el) {
    if (!el || isAdProtected(el) || holdsMainPlayer(el)) return;
    el.setAttribute("data-via-missav-ad", "1");
    el.style.setProperty("display", "none", "important");
    el.style.setProperty("visibility", "hidden", "important");
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("opacity", "0", "important");
    el.hidden = true;
  }

  function inRecommendCard(el) {
    var node = el;
    var hops = 0;
    var cls;
    if (!el) return false;
    if ((el.id || "").indexOf("preview-") === 0) return true;
    while (node && node.nodeType === 1 && hops < 8) {
      if (node === document.body || node === document.documentElement) return false;
      cls = node.className && node.className.toString ? node.className.toString() : "";
      if (/thumbnail|preview/.test(cls) && !/\bplyr\b|\bplayer\b/.test(cls)) return true;
      node = node.parentElement;
      hops += 1;
    }
    return false;
  }

  function screenView() {
    var vv = window.visualViewport;
    var width = window.innerWidth || 1;
    var height = window.innerHeight || 1;
    var left = 0;
    var top = 0;
    if (vv && vv.width > 0 && vv.height > 0) {
      width = vv.width;
      height = vv.height;
      left = vv.offsetLeft || 0;
      top = vv.offsetTop || 0;
    }
    return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height };
  }

  function floatingHost(el) {
    var hops = 0;
    var style;
    while (el && hops < 8) {
      if (el === document.body || el === document.documentElement) return null;
      if (isAdProtected(el) || holdsMainPlayer(el)) return null;
      if (window.getComputedStyle) {
        style = window.getComputedStyle(el);
        if (style && (style.position === "fixed" || style.position === "sticky" || style.position === "absolute")) {
          return el;
        }
      }
      el = el.parentElement;
      hops += 1;
    }
    return null;
  }

  function isCornerFloat(el) {
    var style;
    var rect;
    var view;
    var text;
    var pos;
    if (!el || el.nodeType !== 1 || isAdProtected(el) || holdsMainPlayer(el) || inRecommendCard(el)) return false;
    if (!window.getComputedStyle) return false;
    style = window.getComputedStyle(el);
    if (!style) return false;
    pos = style.position;
    if (pos !== "fixed" && pos !== "sticky" && pos !== "absolute") return false;
    if (style.display === "none" || style.visibility === "hidden") return false;
    rect = el.getBoundingClientRect();
    view = screenView();
    if (!rect || rect.width < 48 || rect.height < 48) return false;
    if (rect.width > view.width * 0.82 || rect.height > view.height * 0.55) return false;
    if (rect.right < view.right - Math.min(280, view.width * 0.4)) return false;
    if (rect.bottom < view.bottom - Math.min(340, view.height * 0.4)) return false;
    text = compactText(el).slice(0, 48);
    if (PROMO_CORNER_RE.test(text)) return true;
    if (el.tagName === "IFRAME" || el.tagName === "VIDEO") return true;
    if (el.querySelector && el.querySelector("iframe, video, img, a[target='_blank']")) return true;
    if (pos === "fixed" || pos === "sticky") return true;
    return false;
  }

  function hideFloatingAdTree(el) {
    var parent;
    hideAdNode(el);
    parent = el.parentElement;
    if (
      parent &&
      parent !== document.body &&
      parent !== document.documentElement &&
      !isAdProtected(parent) &&
      !holdsMainPlayer(parent) &&
      parent.childElementCount <= 3 &&
      isCornerFloat(parent)
    ) {
      hideAdNode(parent);
    }
  }

  function hideKnownCornerSelectors() {
    var selectors = [
      'div[class*="fixed"][class*="bottom-"][class*="right-"]',
      'div[class*="fixed"][class*="right-"][class*="bottom-"]',
      'body > iframe[style*="position:fixed"]',
      'body > iframe[style*="position: fixed"]',
      'iframe[src*="tsyndicate"]',
      'iframe[src*="exoclick"]',
      'iframe[src*="juicyads"]',
      'iframe[src*="myavlive"]',
      "[data-ts-spot]",
      "#b-a-b"
    ];
    var i;
    var n;
    var nodes;
    for (i = 0; i < selectors.length; i++) {
      try {
        nodes = document.querySelectorAll(selectors[i]);
      } catch (e) {
        nodes = [];
      }
      for (n = 0; n < nodes.length; n++) hideAdNode(nodes[n]);
    }
  }

  function sweepCornerHits() {
    var points;
    var p;
    var stack;
    var i;
    var host;
    var view;
    if (!isWatchPath() || !document.elementsFromPoint) return;
    view = screenView();
    points = [
      [view.right - 16, view.bottom - 16],
      [view.right - 48, view.bottom - 48],
      [view.right - 16, view.bottom - 120],
      [view.right - 140, view.bottom - 16],
      [view.right - 80, view.bottom - 80],
      [view.right - 200, view.bottom - 90],
      [view.right - 180, view.bottom - 180]
    ];
    for (p = 0; p < points.length; p++) {
      try {
        stack = document.elementsFromPoint(points[p][0], points[p][1]) || [];
      } catch (e) {
        stack = [];
      }
      for (i = 0; i < stack.length; i++) {
        if (inRecommendCard(stack[i])) continue;
        host = floatingHost(stack[i]);
        if (host && !inRecommendCard(host) && isCornerFloat(host)) hideFloatingAdTree(host);
      }
    }
  }

  function hideBodyCornerAds() {
    var view;
    var nodes;
    var i;
    var node;
    if (!document.body) return;
    view = screenView();
    nodes = [];
    for (node = document.body.firstElementChild; node; node = node.nextElementSibling) nodes.push(node);
    try {
      node = document.querySelectorAll(
        "iframe, video, [style*='position:fixed'], [style*='position: fixed'], [style*='position:absolute'], [class*='fixed'], [class*='absolute']"
      );
      for (i = 0; i < node.length; i++) nodes.push(node[i]);
    } catch (e) {}
    for (i = 0; i < nodes.length; i++) {
      if (isCornerFloat(nodes[i])) hideFloatingAdTree(nodes[i]);
    }
    void view;
  }

  function hidePromoCornerAds() {
    var nodes;
    var i;
    var el;
    var host;
    var text;
    if (!isWatchPath() || !document.body) return;
    try {
      nodes = document.body.querySelectorAll("div, a, aside, section, figure");
    } catch (e) {
      return;
    }
    for (i = 0; i < nodes.length && i < 2500; i++) {
      el = nodes[i];
      if (!el || isAdProtected(el) || holdsMainPlayer(el) || inRecommendCard(el)) continue;
      text = compactText(el);
      if (!text || text.length > 36) continue;
      if (!PROMO_CORNER_RE.test(text)) continue;
      host = floatingHost(el) || el;
      if (isCornerFloat(host) || PROMO_CORNER_RE.test(compactText(host).slice(0, 48))) {
        hideFloatingAdTree(host);
      }
    }
  }

  function sweepFloatingAds() {
    injectAdCss();
    hideKnownCornerSelectors();
    hideBodyCornerAds();
    sweepCornerHits();
    hidePromoCornerAds();
  }

  function scheduleAdSweep() {
    if (scheduleAdSweep.timer) return;
    scheduleAdSweep.timer = window.setTimeout(function () {
      scheduleAdSweep.timer = 0;
      sweepFloatingAds();
    }, 80);
  }

  function startFloatingAdWatch() {
    if (startFloatingAdWatch.started) return;
    startFloatingAdWatch.started = true;
    injectAdCss();
    sweepFloatingAds();
    new MutationObserver(scheduleAdSweep).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "id", "src", "hidden"]
    });
    window.setInterval(sweepFloatingAds, 1000);
  }

  function startMissav() {
    function tick() {
      insertCopyButton();
      armMagnetDownload();
      ensureMagnetButton();
      if (isWatchPath()) sweepFloatingAds();
    }
    startFloatingAdWatch();
    tick();
    var tries = 0;
    var timer = window.setInterval(function () {
      tries += 1;
      tick();
      if (tries >= MAX_TRIES) window.clearInterval(timer);
    }, TRY_EVERY_MS);
    var last = 0;
    new MutationObserver(function () {
      var now = Date.now();
      if (now - last < 200) return;
      last = now;
      tick();
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function bindKeys() {
    document.addEventListener(
      "keydown",
      function (event) {
        var nas;
        if (event.key !== "Escape") return;
        nas = document.getElementById("via-nasxl-dialog");
        if (nas) {
          event.preventDefault();
          event.stopPropagation();
          if (nas.parentNode) nas.parentNode.removeChild(nas);
          lockPage(false);
          return;
        }
        if (!document.querySelector("#" + MAGNET_ID + ".via-open")) return;
        event.preventDefault();
        closeMagnets();
      },
      true
    );
  }

  if (window.top !== window) return;
  bindKeys();
  if (isBtsowHost(location.hostname)) {
    startBtsow();
    return;
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startMissav);
  } else {
    startMissav();
  }
})();
