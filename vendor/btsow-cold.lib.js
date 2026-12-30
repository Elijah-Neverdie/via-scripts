/*
 * BTSOW 性冷淡排版、搜索结果 / 详情页 NAS 按钮（可复用库，不是油猴脚本）
 *
 * Violentmonkey / Tampermonkey / Via 共用。不要 @require bts_web_tool.user.js。
 *
 *   // @require  https://raw.githubusercontent.com/Elijah-Neverdie/bts_web_tool/main/lib/btsow-cold.lib.js
 *   // @require  https://raw.githubusercontent.com/Elijah-Neverdie/bts_web_tool/main/lib/nas-xunlei-button.lib.js
 *   // @match    *://btsow.garden/*
 *   // @match    *://*.btsow.garden/*
 *   // @match    *://btsow.yachts/*
 *   // @match    *://*.btsow.yachts/*
 *   // @match    *://btsow.lat/*
 *   // @match    *://*.btsow.lat/*
 *   // @match    *://btsow.com/*
 *   // @match    *://*.btsow.com/*
 *   // @match    *://btsow.live/*
 *   // @match    *://*.btsow.live/*
 *   // @match    *://bt1.btsow.me/*
 *   // @match    *://*.bt1.btsow.me/*
 *   // @match    *://bt2.btsow.me/*
 *   // @match    *://*.bt2.btsow.me/*
 *   // @match    *://*.btsow.me/*
 *   // @match    *://so2.btsow.top/*
 *   // @match    *://*.so2.btsow.top/*
 *   // @match    *://*.btsow.top/*
 *   // @match    *://btsow.top/*
 *   // @connect  tellme.pw
 *   // @connect  btsow.icu
 *   // @connect  btsow.garden
 *   // @connect  *.btsow.garden
 *   // @connect  btsow.yachts
 *   // @connect  *.btsow.yachts
 *   // @connect  btsow.lat
 *   // @connect  btsow.com
 *   // @connect  btsow.live
 *   // @connect  bt1.btsow.me
 *   // @connect  bt2.btsow.me
 *   // @connect  so2.btsow.top
 *   // @connect  *.btsow.top
 *   // @connect  *
 *   // @grant    GM_xmlhttpRequest
 *   // @grant    GM_getValue
 *   // @grant    GM_setValue
 *   // 再加上 nas-xunlei-button.lib.js 头部列出的 NAS 授权。
 *
 * 两套官方 UI：
 *   1) SPA（Quasar）：btsow.garden / yachts / lat / com / live 等，页面有 bts.min.js，
 *      搜索行是 .data-row，详情是 /magnet/detail/{hash} + textarea.magnet-link。
 *   2) Classic（Bootstrap）：bt1.btsow.me / bt2.btsow.me 只是 iframe 外壳，真正应用在
 *      so2.btsow.top（或同类 *.btsow.top）。搜索行是 .data-list > .row，详情是
 *      /magnet/detail/hash/{hash} + a#magnetOpen。打开外壳时会跳到 iframe 里的源站。
 *
 * 官方入口以 https://tellme.pw/btsow 的 .tm-links 为准，并同时参考 https://btsow.icu/。
 * 内置候选包含 SPA 五个域名，以及 bt1.btsow.me / bt2.btsow.me / so2.btsow.top。
 * 可用搜索站必须自己返回 BTSOW 应用（SPA：bts.min.js；Classic：magnet/detail/hash 或
 * #magnetOpen / $APP_VIEW_URL）。外壳页和 tellme.pw / btsow.icu 不会被当成源站。
 *
 *   startBtsow()
 *   BtsowCold.start({ mountNas: fn, mountRowNas: fn })
 *   BtsowCold.isHost(host)
 *   BtsowCold.refreshOfficialHosts() -> Promise<string[]>
 *   BtsowCold.resolveAvailableBtsowOrigin({ force, failedOrigin }) -> Promise<string>
 *   BtsowCold.searchUrl(code) -> Promise<string>
 *   BtsowCold.invalidateOrigin(origin)
 *   BtsowCold.magnetFromAnchor(anchor) -> magnet
 *   resolveAvailableBtsowOrigin(options)
 *
 * resolveAvailableBtsowOrigin / searchUrl：
 *   1. 已有成功过的源站就直接用（GM 键 btsow_origin，否则 localStorage via-missav-btsow_origin）。
 *      不按时间过期，直到调用方确认它失效。
 *   2. 否则立刻并行探测内置候选，以及缓存里的官方主机。不等防走失页。
 *   3. 同时刷新 tellme.pw/btsow 与 btsow.icu。列表里多出来的官方主机会加入同一次竞速，
 *      但不能挡住已经成功的探测。探测到 iframe 外壳时，会继续探测外壳里的真实源站。
 *   4. 第一个确认能打开搜索应用的源站胜出，其余探测会中止。搜索地址：旧 SPA 为 https://{origin}/search/{code}；当前 so2 为 https://so2.btsow.top/search?key={code}&ap=1。
 *   5. 把胜出的源站写回缓存。以后失败时传 { failedOrigin: origin }，丢掉缓存并重新并行探测。
 *
 * 搜索结果标题左侧是一个只有图标的 Download To Nas。点击直接提交该行磁力，不进入详情页。
 * 搜索结果上没有复制按钮。mountRowNas(title, getMagnet) 可替换这一按钮；返回 false 表示稍后再试。
 * mountNas(anchor) 挂详情页「Open with BT Client」右侧的按钮，约定相同。
 * 不传则在 NasXunleiButton 已加载时使用默认按钮。传 false 关闭对应按钮。
 */
(function () {
  'use strict';

  if (window.BtsowCold && window.startBtsow) return;

  var VERSION = '2.4.7';
  var PORTAL_URLS = ['https://tellme.pw/btsow', 'https://btsow.icu/'];
  // SPA 候选 + Classic 外壳 / 真实源站。探测一开始就并行，不必先等防走失页。
  var FALLBACK_HOSTS = ['btsow.garden', 'btsow.yachts', 'btsow.lat', 'btsow.com', 'btsow.live', 'bt1.btsow.me', 'bt2.btsow.me', 'so2.btsow.top'];
  var ORIGIN_KEY = 'btsow_origin';
  var HOSTS_KEY = 'btsow_official_hosts';
  var ORIGIN_LS = 'via-missav-btsow_origin';
  var HOSTS_LS = 'via-missav-btsow_official_hosts';
  var PENDING_KEY = 'btsow_pending_search';
  var PENDING_LS = 'via-missav-btsow_pending_search';
  var HOSTS_TTL = 10 * 60 * 1000;
  var PROBE_PATH = '/search/btsow';
  var SEARCH_ORIGIN = 'https://so2.btsow.top';
  var ENTRY_ORIGIN = 'https://bt1.btsow.me';
  var bootOptions = {};
  var hostsFlight = null;
  var resolveFlight = null;
  var resolveSeq = 0;

  var CSS = [
"",
"html.btsow-cold {",
"  background: #f3f2ee !important;",
"  color-scheme: light;",
"}",
"html.btsow-cold body {",
"  background: #f3f2ee !important;",
"  color: #1c1b19 !important;",
"  font-family: \"Avenir Next\", \"Segoe UI\", \"PingFang SC\", \"Hiragino Sans GB\", \"Noto Sans SC\", \"Microsoft YaHei UI\", sans-serif !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.01em;",
"}",
"html.btsow-cold ::selection {",
"  background: #1c1b19;",
"  color: #f3f2ee;",
"}",
"",
"html.btsow-cold .q-header,",
"html.btsow-cold .q-header.bg-grey-9,",
"html.btsow-cold .q-header.toolbar-bg,",
"html.btsow-cold .q-header.glossy {",
"  background: #f3f2ee !important;",
"  color: #1c1b19 !important;",
"  box-shadow: none !important;",
"  border-bottom: 1px solid #1c1b19;",
"}",
"html.btsow-cold .q-header.glossy::before,",
"html.btsow-cold .q-header.glossy::after,",
"html.btsow-cold .q-layout__shadow {",
"  display: none !important;",
"  background: none !important;",
"}",
"html.btsow-cold .q-header .q-toolbar {",
"  min-height: 58px !important;",
"  color: #1c1b19 !important;",
"  padding-top: 0 !important;",
"  padding-bottom: 0 !important;",
"}",
"html.btsow-cold .q-header .text-white,",
"html.btsow-cold .q-header .q-toolbar__title {",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold .q-header img {",
"  height: 16px !important;",
"  width: auto !important;",
"  filter: grayscale(1) contrast(1.15);",
"  opacity: 0.8;",
"}",
"html.btsow-cold .q-toolbar__title {",
"  font-family: \"Palatino Linotype\", \"Songti SC\", \"STSong\", \"PMingLiU\", serif !important;",
"  font-size: 15px !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.34em !important;",
"  line-height: 1 !important;",
"  min-width: 0 !important;",
"  padding-left: 10px !important;",
"}",
"html.btsow-cold .material-icons,",
"html.btsow-cold .q-icon {",
"  font-family: \"Material Icons\" !important;",
"  font-weight: normal !important;",
"  font-style: normal !important;",
"  letter-spacing: normal !important;",
"  text-transform: none !important;",
"  line-height: 1 !important;",
"}",
"html.btsow-cold .q-header .q-toolbar.q-container,",
"html.btsow-cold .q-page-container.q-container {",
"  max-width: none !important;",
"  width: 100% !important;",
"  margin-left: 0 !important;",
"  margin-right: 0 !important;",
"  padding-left: clamp(32px, 2.8vw, 56px) !important;",
"  padding-right: clamp(32px, 2.8vw, 56px) !important;",
"  box-sizing: border-box;",
"}",
"html.btsow-cold .q-header .q-toolbar > a {",
"  flex: none;",
"}",
"html.btsow-cold .q-header .q-btn-toggle {",
"  flex: none;",
"  margin-left: 32px !important;",
"}",
"html.btsow-cold .q-page-container {",
"  background: transparent !important;",
"  padding-top: 58px !important;",
"}",
"",
"html.btsow-cold .YL__toolbar-input-container {",
"  align-items: center;",
"  flex: 1 1 auto !important;",
"  width: auto !important;",
"  max-width: none !important;",
"  border-bottom: 1px solid #1c1b19;",
"  margin-right: 0 !important;",
"  padding-right: 0 !important;",
"  min-width: 0;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-field,",
"html.btsow-cold .YL__toolbar-input-container .q-field__control,",
"html.btsow-cold .YL__toolbar-input-container .bg-white {",
"  background: transparent !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-field__control::before,",
"html.btsow-cold .YL__toolbar-input-container .q-field__control::after {",
"  border: none !important;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-field__native {",
"  color: #1c1b19 !important;",
"  font-size: 13px !important;",
"  letter-spacing: 0.04em;",
"  padding-top: 6px !important;",
"  padding-bottom: 6px !important;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-field__native::placeholder {",
"  color: #a39e94 !important;",
"  letter-spacing: 0.12em;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-btn,",
"html.btsow-cold .YL__toolbar-input-container .q-btn.bg-grey-3 {",
"  background: transparent !important;",
"  color: #1c1b19 !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  min-width: 36px;",
"}",
"html.btsow-cold .YL__toolbar-input-container .q-icon {",
"  color: #1c1b19 !important;",
"  font-size: 18px !important;",
"}",
"",
"html.btsow-cold .q-btn-toggle {",
"  background: transparent !important;",
"  box-shadow: none !important;",
"  border-radius: 0 !important;",
"}",
"html.btsow-cold .q-btn-toggle .q-btn {",
"  background: transparent !important;",
"  color: #8d897f !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  min-height: 58px;",
"}",
"html.btsow-cold .q-btn-toggle .q-btn .block {",
"  color: inherit !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.16em;",
"  font-size: 11px !important;",
"  text-transform: uppercase;",
"}",
"html.btsow-cold .q-btn-toggle .q-btn .q-icon {",
"  color: inherit !important;",
"  font-size: 16px !important;",
"}",
"html.btsow-cold .q-btn-toggle .q-btn[aria-pressed=\"true\"] {",
"  color: #1c1b19 !important;",
"  box-shadow: inset 0 -1px 0 #1c1b19 !important;",
"}",
"html.btsow-cold .q-focus-helper {",
"  opacity: 0 !important;",
"}",
"html.btsow-cold .q-btn:focus-visible,",
"html.btsow-cold a:focus-visible,",
"html.btsow-cold input:focus-visible,",
"html.btsow-cold textarea:focus-visible {",
"  outline: 1px solid #1c1b19;",
"  outline-offset: 2px;",
"}",
"",
"html.btsow-cold iframe,",
"html.btsow-cold .tags-recommendation-ad-grid,",
"html.btsow-cold .upload-container > div:has(iframe),",
"html.btsow-cold .row:has(iframe),",
"html.btsow-cold .q-px-md:has(iframe),",
"html.btsow-cold .q-pb-md:has(iframe) {",
"  display: none !important;",
"}",
"",
"html.btsow-cold .q-page-container > .tags-box,",
"html.btsow-cold .detail .tags-box {",
"  padding: 22px 8px 4px !important;",
"  margin: 0 !important;",
"  line-height: 2.15 !important;",
"  font-size: 13px !important;",
"  word-break: break-word;",
"}",
"html.btsow-cold .tags-box .ln {",
"  display: none !important;",
"}",
"html.btsow-cold .tags-box a.tag,",
"html.btsow-cold .tags-box a.tag.t1,",
"html.btsow-cold .tags-box a.tag.t2,",
"html.btsow-cold .tags-box a.tag.t3,",
"html.btsow-cold .tags-box a.tag.t4,",
"html.btsow-cold .tags-box a.tag.t5,",
"html.btsow-cold .tags-box a.tag.t6,",
"html.btsow-cold .tags-box a.tag.t7,",
"html.btsow-cold .tags-box a.tag.t8,",
"html.btsow-cold .tags-box a.tag.t9 {",
"  display: inline !important;",
"  background: transparent !important;",
"  color: #6f6b63 !important;",
"  border: none !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  text-shadow: none !important;",
"  font-weight: 400 !important;",
"  font-size: 13px !important;",
"  margin: 0 !important;",
"  padding: 0 !important;",
"  text-decoration: none !important;",
"}",
"html.btsow-cold .tags-box > a.tag + a.tag::before {",
"  content: \"\u00b7\";",
"  display: inline-block;",
"  margin: 0 0.72em;",
"  color: #c8c3b8 !important;",
"  font-weight: 400;",
"  pointer-events: none;",
"}",
"html.btsow-cold .tags-box a.tag:hover,",
"html.btsow-cold .tags-box a.router-link-active {",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold .tags-box a.router-link-active {",
"  box-shadow: inset 0 -1px 0 #1c1b19;",
"}",
"",
"html.btsow-cold .data-list {",
"  padding-top: 8px;",
"}",
"html.btsow-cold .data-list .data-row {",
"  align-items: baseline !important;",
"  background: transparent !important;",
"  border: none !important;",
"  border-bottom: 1px solid #e3e0d8 !important;",
"  margin: 0 !important;",
"  padding: 15px 0 !important;",
"}",
"html.btsow-cold .data-list:not(.detail) > .data-row,",
"html.btsow-cold .data-list:not(.detail) .q-infinite-scroll > .data-row {",
"  display: grid !important;",
"  grid-template-columns: minmax(0, 1fr) 6.5rem 8.75rem;",
"  column-gap: 2.5rem;",
"}",
"html.btsow-cold .data-list:not(.detail) .data-row > div {",
"  width: auto !important;",
"  max-width: none !important;",
"  flex: none !important;",
"  padding-left: 0 !important;",
"  padding-right: 0 !important;",
"}",
"html.btsow-cold .detail.data-list > .data-row:has(.value) {",
"  display: grid !important;",
"  grid-template-columns: 10rem minmax(0, 1fr);",
"  column-gap: 1.75rem;",
"}",
"html.btsow-cold .detail.data-list > .data-row:not(:has(.value)) {",
"  display: grid !important;",
"  grid-template-columns: minmax(0, 1fr) 8.75rem;",
"  column-gap: 2.5rem;",
"}",
"html.btsow-cold .detail.data-list > .data-row > div {",
"  width: auto !important;",
"  max-width: none !important;",
"  flex: none !important;",
"  padding-left: 0 !important;",
"  padding-right: 0 !important;",
"}",
"html.btsow-cold .data-list .data-row:hover {",
"  background: rgba(28, 27, 25, 0.035) !important;",
"}",
"html.btsow-cold .data-list .thead,",
"html.btsow-cold .data-list .thead:hover {",
"  background: transparent !important;",
"  border-bottom: 1px solid #1c1b19 !important;",
"  padding-top: 18px !important;",
"  padding-bottom: 8px !important;",
"}",
"html.btsow-cold .data-list .field {",
"  margin: 0 !important;",
"  color: #8d897f !important;",
"  font-weight: 400 !important;",
"  font-size: 10px !important;",
"  letter-spacing: 0.18em;",
"  text-transform: uppercase;",
"}",
"html.btsow-cold .data-list a,",
"html.btsow-cold .data-list a:hover {",
"  color: #1c1b19 !important;",
"  text-decoration: none !important;",
"}",
"html.btsow-cold .data-list a.file,",
"html.btsow-cold .data-list .file {",
"  margin: 0 !important;",
"  font-size: 14px !important;",
"  line-height: 1.5 !important;",
"  font-weight: 400 !important;",
"  word-break: break-word;",
"}",
"html.btsow-cold .data-list em {",
"  color: inherit !important;",
"  font-style: normal !important;",
"  background-image: linear-gradient(#1c1b19, #1c1b19);",
"  background-repeat: no-repeat;",
"  background-size: 100% 1px;",
"  background-position: 0 1.08em;",
"}",
"html.btsow-cold .data-list .size,",
"html.btsow-cold .data-list .date,",
"html.btsow-cold .data-list .size-date {",
"  color: #8d897f !important;",
"  font-weight: 400 !important;",
"  font-size: 12px !important;",
"  font-variant-numeric: tabular-nums;",
"  letter-spacing: 0.03em;",
"}",
"html.btsow-cold .cold-title {",
"  display: flex !important;",
"  flex-wrap: wrap;",
"  align-items: center;",
"  column-gap: 14px;",
"  row-gap: 4px;",
"}",
"html.btsow-cold .cold-title > a.file {",
"  flex: 1 1 auto;",
"  min-width: 0;",
"}",
"html.btsow-cold .cold-title > .size-date {",
"  flex: 1 0 100%;",
"}",
"html.btsow-cold main.q-page {",
"  max-width: none;",
"  width: 100%;",
"  margin: 0;",
"  padding: 8px 0 64px !important;",
"}",
"html.btsow-cold main.q-page:not(.flex-center) {",
"  min-height: 0 !important;",
"  align-items: stretch !important;",
"  justify-content: flex-start !important;",
"}",
"html.btsow-cold main.q-page.flex-center {",
"  min-height: calc(100vh - 58px) !important;",
"}",
"html.btsow-cold .force-break {",
"  font-family: \"Palatino Linotype\", \"Songti SC\", \"STSong\", \"PMingLiU\", serif !important;",
"  font-weight: 400 !important;",
"  font-size: 14px !important;",
"  line-height: 1.45 !important;",
"  letter-spacing: 0 !important;",
"  color: #1c1b19 !important;",
"  text-align: left !important;",
"  margin: 20px 0 10px !important;",
"  padding: 0 !important;",
"}",
"html.btsow-cold textarea.magnet-link,",
"html.btsow-cold textarea.detail-link {",
"  display: block;",
"  width: 100% !important;",
"  margin: 0;",
"  background: transparent !important;",
"  color: #3f3d38 !important;",
"  border: 1px solid #d5d1c8 !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  font-family: \"Cascadia Mono\", \"Sarasa Mono SC\", Consolas, \"Source Code Pro\", ui-monospace, monospace !important;",
"  font-size: 12px !important;",
"  line-height: 1.55 !important;",
"  letter-spacing: 0.01em;",
"  padding: 14px 16px !important;",
"  resize: vertical;",
"}",
"html.btsow-cold textarea.magnet-link {",
"  height: auto !important;",
"  min-height: 4.6em;",
"}",
"html.btsow-cold textarea.detail-link {",
"  height: auto !important;",
"  min-height: 3em;",
"}",
"html.btsow-cold .detail .data-row {",
"  padding-top: 12px !important;",
"  padding-bottom: 12px !important;",
"}",
"html.btsow-cold .detail .hash {",
"  font-family: \"Cascadia Mono\", Consolas, ui-monospace, monospace !important;",
"  font-size: 12px !important;",
"  letter-spacing: 0.04em;",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold .detail .value {",
"  color: #1c1b19 !important;",
"  font-size: 14px;",
"}",
"html.btsow-cold .glyphicon {",
"  color: #8d897f !important;",
"}",
"",
"html.btsow-cold .upload-container {",
"  align-items: stretch !important;",
"  border: none !important;",
"  gap: 0 !important;",
"  width: min(460px, calc(100vw - 48px)) !important;",
"  min-width: 0 !important;",
"  padding: 0 !important;",
"  background: transparent !important;",
"}",
"html.btsow-cold .b2m,",
"html.btsow-cold .m2b {",
"  display: none !important;",
"}",
"html.btsow-cold .upload-btn,",
"html.btsow-cold .upload-btn.bg-light-green-7 {",
"  background: transparent !important;",
"  color: #1c1b19 !important;",
"  border: 1px solid #1c1b19 !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  min-height: 46px !important;",
"  height: 46px;",
"  padding: 0 24px !important;",
"  width: 100%;",
"  font-size: 12px !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.18em !important;",
"  text-transform: uppercase !important;",
"}",
"html.btsow-cold .upload-btn .block,",
"html.btsow-cold .upload-btn .q-btn__content {",
"  color: inherit !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.18em;",
"}",
"html.btsow-cold .upload-btn:hover,",
"html.btsow-cold .upload-btn:hover .block,",
"html.btsow-cold .upload-btn:hover .q-btn__content {",
"  background: #1c1b19 !important;",
"  color: #f3f2ee !important;",
"}",
"",
"html.btsow-cold main.q-page .q-gutter-sm {",
"  margin-top: 8px !important;",
"  justify-content: flex-start !important;",
"}",
"html.btsow-cold main.q-page .q-btn.bg-primary,",
"html.btsow-cold main.q-page .q-btn.bg-secondary,",
"html.btsow-cold main.q-page a.q-btn.bg-red,",
"html.btsow-cold main.q-page .q-btn.bg-primary .q-btn__content,",
"html.btsow-cold main.q-page .q-btn.bg-secondary .q-btn__content,",
"html.btsow-cold main.q-page a.q-btn.bg-red .q-btn__content,",
"html.btsow-cold main.q-page .q-btn .block,",
"html.btsow-cold main.q-page .q-btn .q-icon {",
"  background: transparent !important;",
"  color: #1c1b19 !important;",
"  box-shadow: none !important;",
"}",
"html.btsow-cold main.q-page .q-btn.bg-primary,",
"html.btsow-cold main.q-page .q-btn.bg-secondary,",
"html.btsow-cold main.q-page a.q-btn.bg-red {",
"  border: 1px solid #1c1b19 !important;",
"  border-radius: 0 !important;",
"  min-height: 36px;",
"  padding: 0 16px !important;",
"}",
"html.btsow-cold main.q-page .q-btn .block {",
"  font-size: 11px !important;",
"  font-weight: 400 !important;",
"  letter-spacing: 0.14em;",
"  text-transform: uppercase;",
"}",
"html.btsow-cold main.q-page .q-btn--push::before,",
"html.btsow-cold main.q-page .q-btn--push::after {",
"  display: none !important;",
"}",
"html.btsow-cold main.q-page .q-btn.bg-primary:hover,",
"html.btsow-cold main.q-page .q-btn.bg-secondary:hover,",
"html.btsow-cold main.q-page a.q-btn.bg-red:hover {",
"  background: #1c1b19 !important;",
"}",
"html.btsow-cold main.q-page .q-btn.bg-primary:hover .q-btn__content,",
"html.btsow-cold main.q-page .q-btn.bg-secondary:hover .q-btn__content,",
"html.btsow-cold main.q-page a.q-btn.bg-red:hover .q-btn__content,",
"html.btsow-cold main.q-page .q-btn.bg-primary:hover .block,",
"html.btsow-cold main.q-page .q-btn.bg-secondary:hover .block,",
"html.btsow-cold main.q-page a.q-btn.bg-red:hover .block,",
"html.btsow-cold main.q-page .q-btn.bg-primary:hover .q-icon,",
"html.btsow-cold main.q-page .q-btn.bg-secondary:hover .q-icon,",
"html.btsow-cold main.q-page a.q-btn.bg-red:hover .q-icon {",
"  color: #f3f2ee !important;",
"}",
"",
"html.btsow-cold .alert,",
"html.btsow-cold .alert-danger {",
"  background: transparent !important;",
"  color: #1c1b19 !important;",
"  border: 1px solid #1c1b19 !important;",
"  border-radius: 0 !important;",
"  font-weight: 400 !important;",
"}",
"html.btsow-cold .q-spinner,",
"html.btsow-cold .text-primary {",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold .q-loading-bar {",
"  background: #1c1b19 !important;",
"}",
"html.btsow-cold .q-notification {",
"  background: #1c1b19 !important;",
"  color: #f3f2ee !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"}",
"",
"@media (max-width: 720px) {",
"  html.btsow-cold .q-header .q-toolbar.q-container,",
"  html.btsow-cold .q-page-container.q-container {",
"    padding-left: 16px !important;",
"    padding-right: 16px !important;",
"  }",
"  html.btsow-cold .q-toolbar__title {",
"    letter-spacing: 0.22em !important;",
"    font-size: 14px !important;",
"  }",
"  html.btsow-cold .q-btn-toggle .q-btn .block {",
"    display: none !important;",
"  }",
"  html.btsow-cold .data-list:not(.detail) > .data-row,",
"  html.btsow-cold .data-list:not(.detail) .q-infinite-scroll > .data-row,",
"  html.btsow-cold .detail.data-list > .data-row:has(.value),",
"  html.btsow-cold .detail.data-list > .data-row:not(:has(.value)) {",
"    display: flex !important;",
"    grid-template-columns: none;",
"    column-gap: 0;",
"  }",
"  html.btsow-cold .upload-container {",
"    min-width: 0;",
"    padding: 40px 20px !important;",
"  }",
"  html.btsow-cold .force-break {",
"    font-size: 14px !important;",
"  }",
"}",
"html.btsow-cold .cold-title > .nasxl-btn--row,",
"html.btsow-cold .cold-title > .nasxl-btn--icon {",
"  align-self: center;",
"  flex: none;",
"  height: 22px;",
"  margin: 0 8px 0 0;",
"  min-height: 22px;",
"  padding: 0;",
"  vertical-align: middle;",
"  width: 22px;",
"}",
"html.btsow-cold .cold-title > a[href*=\"/magnet/detail/\"] {",
"  flex: 1 1 auto;",
"  min-width: 0;",
"}",

"html.btsow-cold .data-list > .row {",
"  align-items: baseline !important;",
"  background: transparent !important;",
"  border: none !important;",
"  border-bottom: 1px solid #e3e0d8 !important;",
"  margin: 0 !important;",
"  padding: 15px 0 !important;",
"  display: grid !important;",
"  grid-template-columns: minmax(0, 1fr) 6.5rem 8.75rem;",
"  column-gap: 2.5rem;",
"}",
"html.btsow-cold .data-list > .row.hidden-xs:not(:has(a[href*=\"/magnet/detail/\"])) {",
"  display: grid !important;",
"  border-bottom: 1px solid #1c1b19 !important;",
"  padding-top: 18px !important;",
"  padding-bottom: 8px !important;",
"}",
"html.btsow-cold .data-list > .row > a[href*=\"/magnet/detail/\"] {",
"  display: contents;",
"}",
"html.btsow-cold .data-list > .row > .size,",
"html.btsow-cold .data-list > .row > .date {",
"  text-align: right !important;",
"}",
"html.btsow-cold .navbar,",
"html.btsow-cold .navbar-inverse,",
"html.btsow-cold .navbar-default,",
"html.btsow-cold .top-bar,",
"html.btsow-cold .top-search-bar {",
"  background: #f3f2ee !important;",
"  border: none !important;",
"  border-bottom: 1px solid #1c1b19 !important;",
"  box-shadow: none !important;",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold .navbar a,",
"html.btsow-cold .navbar .glyphicon {",
"  color: #1c1b19 !important;",
"}",
"html.btsow-cold #magnetOpen,",
"html.btsow-cold a#magnetOpen.btn,",
"html.btsow-cold a.btn.btn-primary {",
"  background: transparent !important;",
"  color: #1c1b19 !important;",
"  border: 1px solid #1c1b19 !important;",
"  border-radius: 0 !important;",
"  box-shadow: none !important;",
"  min-height: 36px;",
"  padding: 8px 16px !important;",
"  font-size: 11px !important;",
"  letter-spacing: 0.14em;",
"  text-transform: uppercase;",
"}",
"html.btsow-cold #magnetOpen:hover,",
"html.btsow-cold a#magnetOpen.btn:hover,",
"html.btsow-cold a.btn.btn-primary:hover {",
"  background: #1c1b19 !important;",
"  color: #f3f2ee !important;",
"}",
"@media (max-width: 720px) {",
"  html.btsow-cold .data-list > .row {",
"    display: flex !important;",
"    flex-wrap: wrap;",
"    grid-template-columns: none;",
"    column-gap: 0;",
"  }",
"  html.btsow-cold .data-list > .row > a[href*=\"/magnet/detail/\"] {",
"    display: block;",
"    width: 100%;",
"  }",
"}",
""
].join("\n");

  function nasError(message) {
    return new Error(message);
  }

  function gmGet(key) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, '');
    } catch (e) { /* 没有授权时改走 localStorage */ }
    return '';
  }

  function gmSet(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
    } catch (e) { /* 仍然写 localStorage */ }
  }

  function readStore(key, lsKey) {
    var raw = gmGet(key);
    if (!raw) {
      try { raw = window.localStorage.getItem(lsKey) || ''; } catch (e) { raw = ''; }
    }
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch (e2) { return null; }
  }

  function writeStore(key, lsKey, value) {
    var raw = JSON.stringify(value);
    gmSet(key, raw);
    try { window.localStorage.setItem(lsKey, raw); } catch (e) { /* 隐私模式 */ }
  }

  function normalizeHost(value) {
    var text = String(value || '').trim().toLowerCase();
    var matched;
    if (!text) return '';
    matched = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#]+)/i.exec(text);
    if (matched) text = matched[1];
    text = text.split('/')[0].split('?')[0].split('#')[0];
    if (text.charAt(0) === '[') {
      var end = text.indexOf(']');
      return end === -1 ? '' : text.slice(1, end);
    }
    if (text.charAt(text.length - 1) === '.') text = text.slice(0, -1);
    return text.split(':')[0];
  }

  function hostIs(host, base) {
    host = normalizeHost(host);
    base = normalizeHost(base);
    if (!host || !base) return false;
    return host === base || host.slice(-(base.length + 1)) === '.' + base;
  }

  function isPortalHost(host) {
    return hostIs(host, 'tellme.pw') || hostIs(host, 'btsow.icu');
  }

  function isClassicFamilyHost(host) {
    return hostIs(host, 'btsow.me') || hostIs(host, 'btsow.top');
  }

  function dedupeHosts(list) {
    var out = [];
    var i;
    var host;
    for (i = 0; i < list.length; i++) {
      host = normalizeHost(list[i]);
      if (!host || isPortalHost(host) || out.indexOf(host) !== -1) continue;
      out.push(host);
    }
    return out;
  }

  function readOrigin() {
    var data = readStore(ORIGIN_KEY, ORIGIN_LS);
    var origin;
    if (!data || !data.origin) return '';
    origin = String(data.origin);
    if (isPortalHost(normalizeHost(origin))) return '';
    return origin;
  }

  function writeOrigin(origin) {
    writeStore(ORIGIN_KEY, ORIGIN_LS, { origin: origin, at: Date.now() });
  }

  function readHostsRecord() {
    var data = readStore(HOSTS_KEY, HOSTS_LS);
    if (!data || !data.hosts || !data.hosts.length) return null;
    return data;
  }

  function writeHosts(hosts) {
    writeStore(HOSTS_KEY, HOSTS_LS, { hosts: dedupeHosts(hosts), at: Date.now() });
  }

  function officialHosts() {
    var data = readHostsRecord();
    return data && data.hosts ? data.hosts.slice() : [];
  }

  function isBtsowHost(host) {
    var extra;
    var i;
    if (isPortalHost(host)) return false;
    if (isClassicFamilyHost(host)) return true;
    for (i = 0; i < FALLBACK_HOSTS.length; i++) {
      if (hostIs(host, FALLBACK_HOSTS[i])) return true;
    }
    extra = officialHosts();
    for (i = 0; i < extra.length; i++) {
      if (hostIs(host, extra[i])) return true;
    }
    return false;
  }

  function pageHost() {
    try { return normalizeHost(location.hostname || location.host || ''); }
    catch (e) { return ''; }
  }

  function gmRequest() {
    if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
    if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') return GM.xmlHttpRequest;
    return null;
  }

  function responseTextOf(r) {
    if (!r) return '';
    if (typeof r.responseText === 'string') return r.responseText;
    if (typeof r.response === 'string') return r.response;
    return '';
  }

  function probeToken() {
    return {
      aborted: false,
      handle: null,
      abort: function () {
        var handle = this.handle;
        this.aborted = true;
        this.handle = null;
        if (handle && typeof handle.abort === 'function') {
          try { handle.abort(); } catch (e) { /* 引擎不支持中止时，后续响应会被丢掉 */ }
        }
      }
    };
  }

  function httpGet(url, timeout, token) {
    return new Promise(function (resolve, reject) {
      var gm = gmRequest();
      var handle = null;
      var settled = false;
      function finish(err, value) {
        if (settled) return;
        settled = true;
        if (token && token.handle === handle) token.handle = null;
        if (err) reject(err);
        else resolve(value);
      }
      if (token && token.aborted) {
        reject(nasError('已取消探测'));
        return;
      }
      if (!gm) {
        reject(nasError('当前脚本环境没有 GM_xmlhttpRequest，无法探测 BTSOW 域名'));
        return;
      }
      try {
        handle = gm({
          method: 'GET',
          url: url,
          timeout: timeout || 8000,
          anonymous: true,
          redirect: 'manual',
          headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
          onload: function (r) {
            if (token && token.aborted) {
              finish(nasError('已取消探测'));
              return;
            }
            finish(null, {
              status: r && r.status,
              text: responseTextOf(r),
              headers: (r && r.responseHeaders) || '',
              finalUrl: (r && (r.finalUrl || r.responseURL || r.responseUrl)) || ''
            });
          },
          onerror: function (r) {
            if (token && token.aborted) {
              finish(nasError('已取消探测'));
              return;
            }
            if (r && r.status) {
              finish(null, {
                status: r.status,
                text: responseTextOf(r),
                headers: r.responseHeaders || '',
                finalUrl: r.finalUrl || r.responseURL || r.responseUrl || ''
              });
              return;
            }
            finish(nasError('无法连接 ' + url));
          },
          ontimeout: function () {
            if (token && token.aborted) finish(nasError('已取消探测'));
            else finish(nasError('连接超时 ' + url));
          }
        }) || null;
        if (token) {
          token.handle = handle;
          if (token.aborted && handle && typeof handle.abort === 'function') {
            try { handle.abort(); } catch (e2) { /* 请求已经结束 */ }
          }
        }
      } catch (e) {
        finish(nasError(String((e && e.message) || e)));
      }
    });
  }

  function headerValue(headers, name) {
    var matched = new RegExp('^' + name + '\\s*:\\s*(.+)$', 'im').exec(headers || '');
    return matched ? matched[1].trim() : '';
  }

  function urlOrigin(url) {
    var host = normalizeHost(url);
    return host ? 'https://' + host : '';
  }

  function resolveRedirect(base, loc) {
    loc = String(loc || '').replace(/^\s+|\s+$/g, '');
    if (!loc) return '';
    if (/^https?:\/\//i.test(loc)) return loc;
    if (loc.slice(0, 2) === '//') return 'https:' + loc;
    if (loc.charAt(0) === '/') return urlOrigin(base) + loc;
    return urlOrigin(base) + '/' + loc;
  }

  function hostsFromHrefList(html) {
    var source = String(html || '');
    var re = /https?:\/\/[^\s"'<>]+/gi;
    var matched;
    var hosts = [];
    while ((matched = re.exec(source))) hosts.push(matched[0]);
    return dedupeHosts(hosts);
  }

  function hostsFromPortal(html) {
    var source = String(html || '');
    var start = source.indexOf('tm-links');
    var slice;
    var end;
    var re;
    var matched;
    var hosts = [];
    if (start >= 0) {
      slice = source.slice(start, start + 12000);
      end = slice.indexOf('</div>');
      if (end !== -1) slice = slice.slice(0, end);
      re = /<a\b[^>]*\bhref\s*=\s*(['"])(https?:\/\/[^'"]+)\1/gi;
      while ((matched = re.exec(slice))) hosts.push(matched[2]);
    }
    if (!hosts.length) {
      hosts = hostsFromHrefList(source).filter(function (host) {
        return !isPortalHost(host) && /(^|\.)btsow\./i.test(host);
      });
    }
    return dedupeHosts(hosts).filter(function (host) {
      return !isPortalHost(host);
    });
  }

  function refreshOfficialHosts() {
    var cached = readHostsRecord();
    if (cached && Date.now() - Number(cached.at) < HOSTS_TTL) return Promise.resolve(cached.hosts.slice());
    if (hostsFlight) return hostsFlight;
    hostsFlight = Promise.all(PORTAL_URLS.map(function (url) {
      return httpGet(url, 8000).then(function (r) {
        return hostsFromPortal(r.text || '');
      }, function () {
        return [];
      });
    })).then(function (lists) {
      var hosts = dedupeHosts([].concat.apply([], lists));
      hostsFlight = null;
      if (hosts.length) writeHosts(hosts);
      return hosts.length ? hosts.slice() : officialHosts();
    }, function () {
      hostsFlight = null;
      return officialHosts();
    });
    return hostsFlight;
  }

  function looksLikeSpaApp(text) {
    text = String(text || '');
    if (text.indexOf('bts.min.js') !== -1 || text.indexOf('bts-site-index') !== -1) return true;
    // 当前 so2 首页/搜索页（搜一搜啥都有）
    return text.indexOf('搜一搜啥都有') !== -1 && text.indexOf('立即搜索') !== -1;
  }

  function looksLikeClassicApp(text) {
    text = String(text || '');
    if (looksLikeSpaApp(text)) return false;
    return text.indexOf('magnet/detail/hash/') !== -1
      || text.indexOf('id="magnetOpen"') !== -1
      || text.indexOf('$APP_VIEW_URL') !== -1
      || (text.indexOf('data-list') !== -1 && text.indexOf('class="row"') !== -1);
  }

  function looksLikeSearchApp(text) {
    return looksLikeSpaApp(text) || looksLikeClassicApp(text);
  }

  function decodeBase64(value) {
    try {
      if (typeof atob === 'function') return atob(value);
    } catch (e) { /* 继续试 Buffer */ }
    try {
      if (typeof Buffer !== 'undefined') return Buffer.from(value, 'base64').toString('utf8');
    } catch (e2) { /* 无法解码 */ }
    return '';
  }

  function shellOriginFromHtml(text) {
    var source = String(text || '');
    var matched = /atob\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)/i.exec(source);
    var decoded;
    var origin;
    if (matched) {
      decoded = decodeBase64(matched[1]);
      origin = urlOrigin(decoded);
      if (origin && !isPortalHost(origin)) return origin;
    }
    matched = /<iframe\b[^>]*\bsrc\s*=\s*['"](https?:\/\/[^'"]+)['"]/i.exec(source);
    if (matched) {
      origin = urlOrigin(matched[1]);
      if (origin && !isPortalHost(origin)) return origin;
    }
    return '';
  }

  function looksLikeShell(text) {
    text = String(text || '');
    if (looksLikeSearchApp(text)) return false;
    return !!shellOriginFromHtml(text) && /<iframe\b/i.test(text);
  }

  function looksLikePortal(text) {
    text = String(text || '');
    if (looksLikeSearchApp(text) || looksLikeShell(text)) return false;
    return text.indexOf('tm-links') !== -1 || text.indexOf('tm-page') !== -1;
  }

  function followShellOrApp(host, hops, token, text) {
    var shellOrigin;
    var nextHost;
    if (looksLikeSearchApp(text) && !looksLikePortal(text)) return Promise.resolve('https://' + host);
    if (looksLikeShell(text)) {
      shellOrigin = shellOriginFromHtml(text);
      nextHost = normalizeHost(shellOrigin);
      if (!nextHost || nextHost === host || isPortalHost(nextHost)) return Promise.resolve('');
      return probeHost(nextHost, hops + 1, token);
    }
    return Promise.resolve('');
  }

  function probeHost(host, hops, token, path) {
    var probePath = path || PROBE_PATH;
    var requestUrl = 'https://' + host + probePath;
    var triedHome = probePath === '/';
    if ((token && token.aborted) || hops > 5 || !host || isPortalHost(host)) return Promise.resolve('');
    return httpGet(requestUrl, 8000, token).then(function (r) {
      var status = Number(r.status) || 0;
      var finalHost = normalizeHost(r.finalUrl);
      var location = headerValue(r.headers, 'location');
      var nextHost;
      if (token && token.aborted) return '';
      if (finalHost && finalHost !== host) {
        if (isPortalHost(finalHost) || looksLikePortal(r.text)) return '';
        return followShellOrApp(finalHost, hops, token, r.text).then(function (origin) {
          if (origin) return origin;
          if (!triedHome) return probeHost(host, hops, token, '/');
          return '';
        });
      }
      if (status >= 300 && status < 400 && location) {
        nextHost = normalizeHost(resolveRedirect(requestUrl, location));
        if (!nextHost || nextHost === host || isPortalHost(nextHost)) {
          if (!triedHome) return probeHost(host, hops, token, '/');
          return '';
        }
        return probeHost(nextHost, hops + 1, token);
      }
      if (status >= 200 && status < 300) {
        return followShellOrApp(host, hops, token, r.text).then(function (origin) {
          if (origin) return origin;
          // bt1/bt2 只在首页返回 iframe 外壳，/search/* 是 nginx 404。
          if (!triedHome) return probeHost(host, hops, token, '/');
          return '';
        });
      }
      if (!triedHome) return probeHost(host, hops, token, '/');
      return '';
    }, function () {
      if (!triedHome) return probeHost(host, hops, token, '/');
      return '';
    });
  }

  function candidateHosts(official) {
    return dedupeHosts(FALLBACK_HOSTS.concat(official || []));
  }

  function createProbeRace() {
    var race = {
      settled: false,
      portalSettled: false,
      pending: 0,
      seen: {},
      tokens: [],
      resolve: null,
      promise: null
    };
    race.promise = new Promise(function (resolve) { race.resolve = resolve; });
    race.finish = function (origin, keep) {
      var i;
      if (race.settled) return;
      race.settled = true;
      for (i = 0; i < race.tokens.length; i++) {
        if (race.tokens[i] !== keep) race.tokens[i].abort();
      }
      race.resolve(origin || '');
    };
    race.maybeEmpty = function () {
      if (race.settled) return;
      if (race.pending === 0 && race.portalSettled) race.finish('');
    };
    race.portalDone = function () {
      race.portalSettled = true;
      race.maybeEmpty();
    };
    race.start = function (host) {
      var token;
      host = normalizeHost(host);
      if (!host || isPortalHost(host) || race.seen[host] || race.settled) return;
      race.seen[host] = true;
      race.pending += 1;
      token = probeToken();
      race.tokens.push(token);
      probeHost(host, 0, token).then(function (origin) {
        if (race.settled) return;
        if (origin) {
          race.finish(origin, token);
          return;
        }
        race.pending -= 1;
        race.maybeEmpty();
      });
    };
    return race;
  }

  function discoverOrigin() {
    var race = createProbeRace();
    var seeded = candidateHosts(officialHosts());
    var i;
    for (i = 0; i < seeded.length; i++) race.start(seeded[i]);
    refreshOfficialHosts().then(function (hosts) {
      var list = hosts || [];
      var j;
      for (j = 0; j < list.length; j++) race.start(list[j]);
      race.portalDone();
    }, function () {
      race.portalDone();
    });
    return race.promise;
  }

  function invalidateOrigin(origin) {
    var cached = readOrigin();
    var cachedHost = normalizeHost(cached);
    var failedHost = normalizeHost(origin);
    if (!origin || (cachedHost && failedHost && cachedHost === failedHost)) {
      writeStore(ORIGIN_KEY, ORIGIN_LS, { origin: '', at: 0 });
    }
  }

  function resolveAvailableBtsowOrigin(options) {
    var seq;
    var cached;
    options = options || {};
    if (options.failedOrigin) invalidateOrigin(options.failedOrigin);
    if (!options.force) {
      cached = readOrigin();
      if (cached) {
        refreshOfficialHosts();
        return Promise.resolve(cached);
      }
      if (resolveFlight && !options.failedOrigin) return resolveFlight;
    }
    seq = ++resolveSeq;
    resolveFlight = discoverOrigin().then(function (origin) {
      if (seq === resolveSeq) {
        resolveFlight = null;
        if (origin) writeOrigin(origin);
      }
      return origin || '';
    }, function (err) {
      if (seq === resolveSeq) resolveFlight = null;
      throw err;
    });
    return resolveFlight;
  }

  function buildSearchUrl(origin, code) {
    var host = normalizeHost(origin);
    var term = String(code || '').replace(/^\s+|\s+$/g, '');
    var enc = encodeURIComponent(term);
    // 当前 so2 / bt 外壳后端用 query：/search?key=番号&ap=1（/search/番号 无法加载）
    if (hostIs(host, 'so2.btsow.top') || hostIs(host, 'btsow.top') || hostIs(host, 'bt1.btsow.me') || hostIs(host, 'bt2.btsow.me') || /\.btsow\.top$/i.test(host)) {
      return 'https://so2.btsow.top/search?key=' + enc + '&ap=1';
    }
    return String(origin || '').replace(/\/+$/, '') + '/search/' + enc;
  }

  function searchUrl(code) {
    var term = String(code || '').replace(/^\s+|\s+$/g, '');
    return resolveAvailableBtsowOrigin().then(function (origin) {
      if (!origin) throw nasError('没有可用的 BTSOW 搜索站');
      return buildSearchUrl(origin, term);
    });
  }

  function injectStyle() {
    var root = document.documentElement;
    var style;
    if (!root) return false;
    root.classList.add('btsow-cold');
    if (!document.getElementById('btsow-cold-style')) {
      style = document.createElement('style');
      style.id = 'btsow-cold-style';
      style.textContent = CSS;
      (document.head || root).appendChild(style);
    }
    return true;
  }

  function titleOf(link) {
    var inner = link.querySelector ? link.querySelector('.file') : null;
    return inner || link;
  }

  function magnetFromAnchor(anchor) {
    var href = (anchor && anchor.getAttribute && anchor.getAttribute('href')) || '';
    var matched = href.match(/\/magnet\/detail\/(?:hash\/)?([A-Fa-f0-9]{32,40})/i);
    var name;
    if (!matched) return '';
    name = (titleOf(anchor).textContent || '')
      .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
    return 'magnet:?xt=urn:btih:' + matched[1] + (name ? '&dn=' + encodeURIComponent(name) : '');
  }

  function clickableBlock(title) {
    var anchor;
    if (!title) return null;
    if (title.tagName === 'A') return title;
    anchor = title.closest ? title.closest('a') : null;
    return anchor || title;
  }

  function placeBeside(title, node, where) {
    var block = clickableBlock(title);
    if (!block || !block.parentNode) return false;
    if (block.parentNode.classList) block.parentNode.classList.add('cold-title');
    block.insertAdjacentElement(where === 'before' ? 'beforebegin' : 'afterend', node);
    return true;
  }

  function isDetailPage() {
    var path = '';
    try { path = location.pathname || ''; } catch (e) { path = ''; }
    return /\/magnet\/detail\/(?:hash\/)?[A-Fa-f0-9]{32,40}/i.test(path);
  }

  function readDetailMagnet() {
    var open = document.querySelector('a#magnetOpen');
    var href;
    var box;
    var link;
    var matched;
    if (open) {
      href = open.getAttribute('href') || '';
      if (/^magnet:/i.test(href)) return href;
    }
    box = document.querySelector('textarea.magnet-link');
    if (box) return box.value || box.textContent || '';
    link = document.querySelector('#magnetLink');
    if (link) {
      href = (link.getAttribute && link.getAttribute('href')) || '';
      if (/^magnet:/i.test(href)) return href;
      return String(link.value || link.textContent || '').replace(/^\s+|\s+$/g, '');
    }
    try { matched = String(location.pathname || '').match(/\/magnet\/detail\/(?:hash\/)?([A-Fa-f0-9]{32,40})/i); }
    catch (e) { matched = null; }
    return matched ? ('magnet:?xt=urn:btih:' + matched[1]) : '';
  }

  function defaultMountNas(anchor) {
    var button;
    if (!window.NasXunleiButton) return false;
    button = new window.NasXunleiButton({
      name: 'Download To Nas',
      color: '#1c1b19',
      size: 'medium',
      position: { target: anchor, where: 'afterend' },
      downloadLink: readDetailMagnet
    }).mount();
    return button || false;
  }

  function defaultMountRowNas(title, getMagnet) {
    var button;
    if (!window.NasXunleiButton) return false;
    button = new window.NasXunleiButton({
      name: 'Download To Nas',
      icon: true,
      color: '#1c1b19',
      className: 'nasxl-btn--row nasxl-btn--icon',
      size: {
        minHeight: '22px',
        width: '22px',
        height: '22px',
        padding: '0',
        margin: '0 8px 0 0',
        letterSpacing: '0',
        flex: 'none'
      },
      downloadLink: function () { return getMagnet(); }
    }).mount();
    if (!button) return false;
    if (!placeBeside(title, button, 'before')) {
      if (button.parentNode) button.parentNode.removeChild(button);
      return false;
    }
    return button;
  }

  function callHook(hook, fallback, args) {
    var fn = hook;
    if (hook === false || hook === null) return true;
    if (typeof hook !== 'function') fn = fallback;
    try {
      return fn.apply(null, args);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) console.error('[BTSOW] 挂载 NAS 按钮失败', err);
      return true;
    }
  }

  function parentHasDetailButton(bt) {
    var buttons;
    var i;
    if (!bt.parentNode || !bt.parentNode.querySelectorAll) return false;
    buttons = bt.parentNode.querySelectorAll('.nasxl-btn');
    for (i = 0; i < buttons.length; i++) {
      if (!buttons[i].classList || !buttons[i].classList.contains('nasxl-btn--row')) return true;
    }
    return false;
  }

  function ensureDetailNas(scope) {
    var root = scope || document;
    var bt;
    var mounted;
    if (!isDetailPage()) return;
    bt = root.querySelector('main.q-page .q-gutter-sm a.q-btn.bg-red')
      || root.querySelector('a#magnetOpen');
    if (!bt || bt.getAttribute('data-btsow-nas') === '1') return;
    if (parentHasDetailButton(bt)) {
      bt.setAttribute('data-btsow-nas', '1');
      return;
    }
    mounted = callHook(bootOptions.mountNas, defaultMountNas, [bt]);
    if (mounted !== false) bt.setAttribute('data-btsow-nas', '1');
  }

  function searchResultRow(link) {
    var row;
    if (!link || !link.closest) return null;
    row = link.closest('.data-row');
    if (row) return row;
    if (!link.closest('.data-list')) return null;
    return link.closest('.row');
  }

  function decorate(scope) {
    var root = scope || document;
    var links;
    var i;
    var link;
    var title;
    var block;
    var mounted;
    injectStyle();
    ensureDetailNas(root);
    if (!root.querySelectorAll) return;
    links = root.querySelectorAll('a[href*="/magnet/detail/"]');
    for (i = 0; i < links.length; i++) {
      link = links[i];
      if (!searchResultRow(link)) continue;
      title = titleOf(link);
      block = clickableBlock(title);
      if (!block || isDetailPage() || block.getAttribute('data-btsow-row') === '1') continue;
      mounted = callHook(bootOptions.mountRowNas, defaultMountRowNas, [title, (function (anchor) {
        return function () { return magnetFromAnchor(anchor); };
      })(link)]);
      if (mounted !== false) block.setAttribute('data-btsow-row', '1');
    }
  }

  function isShellDocument() {
    var iframe;
    var html;
    var bodyText;
    try { iframe = document.querySelector('iframe[src]'); }
    catch (e) { iframe = null; }
    if (!iframe) return false;
    try {
      if (document.querySelector('.data-list, .data-row, #bts-site-index, main.q-page, #magnetOpen, textarea.magnet-link')) {
        return false;
      }
    } catch (e2) { /* 继续按外壳判断 */ }
    try { bodyText = String((document.body && document.body.innerText) || '').replace(/\s+/g, ''); }
    catch (e3) { bodyText = ''; }
    if (bodyText.length > 40) return false;
    try { html = document.documentElement ? document.documentElement.innerHTML : ''; }
    catch (e4) { html = ''; }
    return !!shellOriginFromHtml(html);
  }

  function readPendingSearch() {
    var payload = null;
    var raw = '';
    try {
      if (typeof GM_getValue === 'function') payload = GM_getValue(PENDING_KEY, null);
    } catch (e) {}
    if (!payload) {
      try {
        raw = window.localStorage.getItem(PENDING_LS) || '';
        payload = raw ? JSON.parse(raw) : null;
      } catch (e2) {
        payload = null;
      }
    }
    if (!payload || !payload.code) return null;
    if (Date.now() - Number(payload.at || 0) > 2 * 60 * 1000) return null;
    return payload;
  }

  function clearPendingSearch() {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(PENDING_KEY, null);
    } catch (e) {}
    try {
      window.localStorage.removeItem(PENDING_LS);
    } catch (e2) {}
  }

  /* 外壳会把 pathname+search 拼到 so2。?q= 会变成 so2/?q= 空白页。
     番号放 hash，外壳仍打开 so2/，再由脚本切到 /search?key=。 */
  function entryUrl(code) {
    var term = String(code || '').replace(/^\s+|\s+$/g, '');
    return ENTRY_ORIGIN + '/#q=' + encodeURIComponent(term) + '&_=' + Date.now();
  }

  function codeFromLocation() {
    var params;
    var code;
    var matched;
    var hash = String(location.hash || '').replace(/^#/, '');
    if (hash) {
      try {
        params = new URLSearchParams(hash);
        code = params.get('q') || params.get('key') || '';
        if (code) return String(code).replace(/^\s+|\s+$/g, '');
      } catch (e0) {}
    }
    try {
      params = new URLSearchParams(location.search || '');
      code = params.get('q') || params.get('key') || '';
      if (code) return String(code).replace(/^\s+|\s+$/g, '');
    } catch (e) {}
    matched = String(location.pathname || '').match(/^\/search\/([^/?#]+)/i);
    if (matched) {
      try { return decodeURIComponent(matched[1]).replace(/^\s+|\s+$/g, ''); }
      catch (e2) { return String(matched[1] || '').replace(/^\s+|\s+$/g, ''); }
    }
    return '';
  }

  function driveShellSearch(code) {
    var iframe = document.querySelector('iframe');
    var searchUrl;
    var homeUrl = SEARCH_ORIGIN.replace(/\/+$/, '') + '/';
    var term = String(code || '').replace(/^\s+|\s+$/g, '');
    var step = 0;
    var ticks = 0;
    var timer;
    var obs;
    function currentSrc() {
      return String((iframe && (iframe.src || iframe.getAttribute('src'))) || '');
    }
    function isSearchSrc(src) {
      return /so2\.btsow\.top\/search\?key=/i.test(src) && src.indexOf(encodeURIComponent(term)) !== -1;
    }
    function isHomeSrc(src) {
      return /^https?:\/\/so2\.btsow\.top\/?$/i.test(String(src || '').split('#')[0]);
    }
    function goSearch() {
      if (!iframe) return;
      step = 2;
      try {
        iframe.setAttribute('src', searchUrl);
        iframe.src = searchUrl;
      } catch (e) {}
    }
    function pin() {
      if (!iframe || !term) return;
      if (step >= 1 && !isSearchSrc(currentSrc())) goSearch();
    }
    if (!iframe || !term) return false;
    searchUrl = buildSearchUrl(SEARCH_ORIGIN, term);
    if (isSearchSrc(currentSrc())) return true;
    if (isHomeSrc(currentSrc())) {
      goSearch();
    } else {
      step = 1;
      try {
        iframe.setAttribute('src', homeUrl);
        iframe.src = homeUrl;
      } catch (e2) {}
      window.setTimeout(goSearch, 800);
    }
    iframe.addEventListener('load', function () {
      if (step < 2) goSearch();
      else pin();
    });
    try {
      obs = new MutationObserver(pin);
      obs.observe(iframe, { attributes: true, attributeFilter: ['src'] });
    } catch (e3) {}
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

  function jumpShellIfNeeded() {
    var pending;
    var code;
    var host = pageHost();
    // 顶层跳 so2 常失败；优先在 bt1 iframe 里打开搜索。
    // bt1/bt2 即使外壳特征不明显（翻译浮层等）也按主机名驱 iframe。
    if (!(isShellDocument() || hostIs(host, 'bt1.btsow.me') || hostIs(host, 'bt2.btsow.me'))) {
      return false;
    }
    pending = readPendingSearch();
    code = (pending && pending.code) || codeFromLocation();
    if (code && driveShellSearch(code)) {
      clearPendingSearch();
      return true;
    }
    return false;
  }

  function arm() {
    var scheduled = false;
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      window.setTimeout(function () {
        var pending;
        scheduled = false;
        pending = readPendingSearch();
        if (pending) jumpShellIfNeeded();
        decorate(document);
      }, 60);
    }
    function boot() {
      jumpShellIfNeeded();
      decorate(document);
      if (window.__btsowColdWatch || !document.documentElement) return;
      window.__btsowColdWatch = true;
      new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    }
    if (!document.documentElement) {
      var waiter = new MutationObserver(function () {
        if (!document.documentElement) return;
        waiter.disconnect();
        boot();
      });
      waiter.observe(document, { childList: true, subtree: true });
      return;
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
      boot();
    } else {
      boot();
    }
  }

  function startBtsow(options) {
    if (window.top && window.top !== window) return false;
    if (window.__btsowCold) return true;
    if (options) bootOptions = options;
    if (!isBtsowHost(pageHost())) return false;
    window.__btsowCold = true;
    if (jumpShellIfNeeded()) return true;
    arm();
    refreshOfficialHosts();
    return true;
  }

  window.BtsowCold = {
    version: VERSION,
    start: startBtsow,
    isHost: isBtsowHost,
    refreshOfficialHosts: refreshOfficialHosts,
    resolveAvailableBtsowOrigin: resolveAvailableBtsowOrigin,
    searchUrl: searchUrl,
    buildSearchUrl: buildSearchUrl,
    entryUrl: entryUrl,
    invalidateOrigin: invalidateOrigin,
    magnetFromAnchor: magnetFromAnchor
  };
  window.startBtsow = startBtsow;
  window.resolveAvailableBtsowOrigin = resolveAvailableBtsowOrigin;
})();
