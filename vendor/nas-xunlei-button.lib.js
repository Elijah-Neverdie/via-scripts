/*
 * NAS 迅雷下载按钮（可复用库，不是油猴脚本）
 *
 * 给 Violentmonkey / Tampermonkey / Via 共用。直接请求 NAS 迅雷
 * （cnk3x/xunlei，端口 2345）的 HTTP 接口提交任务，不打开后台网页，
 * 也不靠脚本存储在标签页之间传任务。Via 会把非 2xx 放进 onerror，
 * 这里只要响应带了状态码就按成功或失败交给上层判断。
 *
 * 宿主脚本需要：
 *   // @require  https://raw.githubusercontent.com/Elijah-Neverdie/bts_web_tool/main/lib/nas-xunlei-button.lib.js
 *   // @grant    GM_xmlhttpRequest
 *   // @grant    GM_getValue
 *   // @grant    GM_setValue
 *   // @grant    GM_openInTab          可选。没有时 Ctrl+点击改为直接下载
 *   // @connect  10.10.10.10
 *   // @connect  10.144.0.1
 *   // @connect  *                      设置里手填的 IP 也要能连
 *
 * 不要 @require 本仓库的 bts_web_tool.user.js。
 *
 * 存储：GM 键 nas_cfg。GM 读不到时用 localStorage 键 via-missav-nas_cfg。
 * 保存时两边都写。新结构是 {"ip","ips","user","pass"}，ips 是按顺序尝试的地址列表，
 * ip 始终是列表第一项，给只读 ip 的旧调用留着。旧的 {"ip","user","pass"} 会当成只有一项的列表。
 * 列表留空时按 10.10.10.10、10.144.0.1 的顺序做连通性检查再提交。
 * 地址可以是 IPv4 或 IPv6；IPv6 写进 URL 时会加上方括号。不要在默认值里写公网 IPv6。
 * 下载目录固定「迅雷测试」。脚本不能 ICMP ping，连通性检查是对 2345 端口的短 HTTP 请求。
 *
 * 只下载视频：默认不勾选 txt / url / nfo / lnk；视频体积不足默认勾选
 * 总大小的 45% 就跳过；视频都小于 50MB 时下载默认勾选的全部文件；
 * 否则排除非视频，以及不足最大视频 10% 的广告小片。
 * 提交前按磁力 btih 查重，已有任务则返回当前进度。
 *
 * 用法：
 *   var btn = new NasXunleiButton({
 *     name: 'Download To Nas',
 *     color: '#1c1b19',
 *     size: 'small' | 'medium' | 'large',   // 或 { minHeight, fontSize, padding }
 *     position: { target: elementOrSelector, where: 'afterend' }, // 可省略
 *     className: 'nasxl-btn--row',          // 追加在 nasxl-btn 之后，可省略
 *     icon: true,                              // 只显示下载图标，aria-label / title 仍是 name
 *     downloadLink: 'magnet:?xt=urn:btih:...' 或 function () { return magnet; }
 *   }).mount();
 *   // 没有 position 时 mount() 只创建按钮，由调用方插入页面。
 *
 *   NasXunleiButton.openSettings()
 *   NasXunleiButton.getConfig()   // { ip, ips, user, pass }
 *   NasXunleiButton.submit(magnet) // Promise<{ status, message, progress, task, line }>
 *   // status: 'ok' | 'exists' | 'skipped'
 *   // 提交时按 ips 顺序做短连通性检查。一个地址不通就试下一个。
 *   // 某个地址已经接受提交（含已存在、按规则跳过）就停止，避免同一个磁力排两次。
 *
 * 实例方法：mount() / destroy() / setName() / setColor() / setSize() / setDownloadLink() / getLink()
 * 交互：点击下载；Ctrl 或 Command+点击在有 GM_openInTab 时打开 NAS 迅雷网页；右键或长按打开设置。
 */
(function () {
  'use strict';

  if (window.NasXunleiButton) return;

  var VERSION = '2.2.0';
  var ENGINE_PORT = 2345;
  var ENGINE_PAGE = '/webman/3rdparty/pan-xunlei-com/index.cgi/';
  var CANDIDATE_IPS = ['10.10.10.10', '10.144.0.1'];
  var FOLDER_NAME = '迅雷测试';
  var CFG_KEY = 'nas_cfg';
  var LS_KEY = 'via-missav-nas_cfg';
  var BTN_TEXT = 'Download To Nas';
  var DOWNLOAD_ICON = '<svg class="nasxl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3.2a.9.9 0 0 1 .9.9v8.05l2.22-2.22a.9.9 0 1 1 1.27 1.27l-3.76 3.76a.9.9 0 0 1-1.27 0l-3.76-3.76a.9.9 0 1 1 1.27-1.27L11.1 12.15V4.1a.9.9 0 0 1 .9-.9zM5 18.2a.9.9 0 0 1 .9.9v.9h12.2v-.9a.9.9 0 1 1 1.8 0v1.8a.9.9 0 0 1-.9.9H4.1a.9.9 0 0 1-.9-.9v-1.8a.9.9 0 0 1 .9-.9z"/></svg>';
  var SESSION_MS = 10 * 60 * 1000;
  var VIDEO_EXT = ['mp4', 'mkv', 'avi', 'wmv', 'mov', 'flv', 'ts', 'm2ts', 'mts', 'rmvb', 'rm', 'mpg', 'mpeg', 'm4v', 'webm', '3gp', 'vob', 'asf', 'f4v', 'ogv', 'divx'];
  var UNCHECKED_EXT = ['txt', 'url', 'nfo', 'lnk'];
  var MIN_VIDEO_RATIO = 0.45;
  var SMALL_ALL_BYTES = 50 * 1024 * 1024;
  var SMALL_VIDEO_RATIO = 0.10;
  var nasSession = null;

  var LIB_CSS = [
    '.nasxl-btn {',
    '  appearance: none;',
    '  -webkit-appearance: none;',
    '  background: transparent;',
    '  border: 1px solid var(--nasxl-color, #1c1b19);',
    '  border-radius: 0;',
    '  color: var(--nasxl-color, #1c1b19);',
    '  cursor: pointer;',
    '  font: 400 11px/1 "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif;',
    '  letter-spacing: 0.14em;',
    '  margin: 8px 0 0 8px;',
    '  min-height: 36px;',
    '  padding: 0 16px;',
    '  text-transform: uppercase;',
    '  vertical-align: middle;',
    '}',
    '.nasxl-btn:hover:not(:disabled) {',
    '  background: var(--nasxl-color, #1c1b19);',
    '  color: #f3f2ee;',
    '}',
    '.nasxl-btn[data-state="ok"],',
    '.nasxl-btn[data-state="ok"]:hover:not(:disabled) {',
    '  background: #2f7d4f;',
    '  border-color: #2f7d4f;',
    '  color: #ffffff;',
    '  text-transform: none;',
    '}',
    '.nasxl-btn[data-state="loading"] {',
    '  background: #d9d8d3;',
    '  border-color: #b9b8b2;',
    '  color: #77766f;',
    '  cursor: wait;',
    '  text-transform: none;',
    '}',
    '.nasxl-btn[data-state="loading"]::before {',
    '  animation: nasxl-spin 0.8s linear infinite;',
    '  border: 2px solid #b9b8b2;',
    '  border-top-color: #1c1b19;',
    '  border-radius: 50%;',
    '  content: "";',
    '  display: inline-block;',
    '  height: 10px;',
    '  margin-right: 8px;',
    '  vertical-align: -1px;',
    '  width: 10px;',
    '}',
    '@keyframes nasxl-spin {',
    '  to { transform: rotate(360deg); }',
    '}',
    '.nasxl-toast {',
    '  background: #1c1b19;',
    '  color: #f3f2ee;',
    '  font: 400 13px/1.6 "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif;',
    '  left: 50%;',
    '  letter-spacing: 0.04em;',
    '  max-width: 80vw;',
    '  padding: 10px 18px;',
    '  position: fixed;',
    '  top: 72px;',
    '  white-space: pre-line;',
    '  transform: translateX(-50%);',
    '  transition: opacity 0.3s;',
    '  z-index: 2147483000;',
    '}',
    '.nasxl-toast.is-ok { background: #2f7d4f; }',
    '.nasxl-toast.is-error { background: #9b3a2f; }',
    '.nasxl-toast.is-warn { background: #9a6b1f; }',
    '.nasxl-toast.is-out { opacity: 0; }',
    '.nasxl-dialog {',
    '  align-items: center;',
    '  background: rgba(28, 27, 25, 0.35);',
    '  bottom: 0;',
    '  display: flex;',
    '  justify-content: center;',
    '  left: 0;',
    '  position: fixed;',
    '  right: 0;',
    '  top: 0;',
    '  z-index: 2147483001;',
    '}',
    '.nasxl-dialog__box {',
    '  background: #f3f2ee;',
    '  border: 1px solid #1c1b19;',
    '  color: #1c1b19;',
    '  font: 400 13px/1.6 "Avenir Next", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif;',
    '  max-width: 92vw;',
    '  padding: 20px 22px;',
    '  width: 420px;',
    '}',
    '.nasxl-dialog__title { font-size: 12px; letter-spacing: 0.14em; margin-bottom: 12px; }',
    '.nasxl-dialog__label {',
    '  color: #77766f;',
    '  display: block;',
    '  font-size: 11px;',
    '  letter-spacing: 0.1em;',
    '  margin: 10px 0 4px;',
    '}',
    '.nasxl-dialog__row { display: flex; gap: 8px; }',
    '.nasxl-dialog__input {',
    '  background: transparent;',
    '  border: 1px solid #1c1b19;',
    '  border-radius: 0;',
    '  box-sizing: border-box;',
    '  color: #1c1b19;',
    '  flex: 1;',
    '  font: inherit;',
    '  padding: 7px 9px;',
    '  width: 100%;',
    '}',
    '.nasxl-dialog__hint {',
    '  color: #77766f;',
    '  font-size: 11px;',
    '  min-height: 4px;',
    '  white-space: pre-line;',
    '}',
    '.nasxl-dialog__actions {',
    '  display: flex;',
    '  gap: 8px;',
    '  justify-content: flex-end;',
    '  margin-top: 16px;',
    '}',
    '.nasxl-dialog__btn {',
    '  background: transparent;',
    '  border: 1px solid #1c1b19;',
    '  border-radius: 0;',
    '  color: #1c1b19;',
    '  cursor: pointer;',
    '  font: inherit;',
    '  padding: 6px 14px;',
    '}',
    '.nasxl-dialog__btn.is-primary,',
    '.nasxl-dialog__btn:hover:not(:disabled) {',
    '  background: #1c1b19;',
    '  color: #f3f2ee;',
    '}',
    '.nasxl-dialog__btn:disabled { cursor: wait; opacity: 0.5; }',
    '.nasxl-dialog__area {',
    '  background: transparent;',
    '  border: 1px solid #1c1b19;',
    '  border-radius: 0;',
    '  box-sizing: border-box;',
    '  color: #1c1b19;',
    '  display: block;',
    '  font: inherit;',
    '  min-height: 96px;',
    '  padding: 7px 9px;',
    '  resize: vertical;',
    '  width: 100%;',
    '}',
    '.nasxl-btn--icon,',
    '.nasxl-btn[data-nasxl-icon="1"] {',
    '  align-items: center;',
    '  display: inline-flex;',
    '  justify-content: center;',
    '  letter-spacing: 0;',
    '  line-height: 0;',
    '  min-width: 22px;',
    '  padding: 0;',
    '  text-transform: none;',
    '}',
    '.nasxl-btn--icon .nasxl-icon,',
    '.nasxl-btn[data-nasxl-icon="1"] .nasxl-icon {',
    '  display: block;',
    '  pointer-events: none;',
    '}',
    '.nasxl-btn--icon[data-state="loading"]::before,',
    '.nasxl-btn[data-nasxl-icon="1"][data-state="loading"]::before {',
    '  margin-right: 0;',
    '}',
    '.nasxl-btn--icon[data-state="loading"] .nasxl-icon,',
    '.nasxl-btn[data-nasxl-icon="1"][data-state="loading"] .nasxl-icon {',
    '  display: none;',
    '}'
  ].join('\n');

  var SIZE_PRESETS = {
    small: { minHeight: '28px', fontSize: '10px', padding: '0 10px' },
    medium: { minHeight: '36px', fontSize: '11px', padding: '0 16px' },
    large: { minHeight: '44px', fontSize: '13px', padding: '0 22px' }
  };

  function nasError(message, kind) {
    var err = new Error(message);
    err.kind = kind || '';
    return err;
  }

  function has(list, item) {
    var i;
    for (i = 0; i < list.length; i++) if (list[i] === item) return true;
    return false;
  }

  function injectLibStyle() {
    var style;
    var parent;
    if (document.getElementById('nasxl-style')) return;
    style = document.createElement('style');
    style.id = 'nasxl-style';
    style.textContent = LIB_CSS;
    parent = document.head || document.documentElement;
    if (parent) parent.appendChild(style);
  }

  function toast(text, kind, ms) {
    var parent = document.body || document.documentElement;
    var el;
    if (!parent) return;
    injectLibStyle();
    el = document.createElement('div');
    el.className = 'nasxl-toast' + (kind ? ' is-' + kind : '');
    el.textContent = text;
    parent.appendChild(el);
    window.setTimeout(function () {
      el.className += ' is-out';
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 300);
    }, ms || 3800);
  }

  function normalizeIp(value) {
    var text = String(value || '').replace(/^\s+|\s+$/g, '');
    var end;
    if (!text) return '';
    text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    text = text.split('?')[0].split('#')[0];
    if (text.indexOf('/') !== -1) text = text.split('/')[0];
    if (text.charAt(0) === '[') {
      end = text.indexOf(']');
      text = end === -1 ? '' : text.slice(1, end);
    } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(text)) {
      text = text.replace(/:\d+$/, '');
    }
    return String(text || '').replace(/^\s+|\s+$/g, '').toLowerCase();
  }

  function parseIpText(text) {
    var parts = String(text || '').split(/[\s,;，]+/);
    var out = [];
    var i;
    var ip;
    for (i = 0; i < parts.length; i++) {
      ip = normalizeIp(parts[i]);
      if (!ip || out.indexOf(ip) !== -1) continue;
      out.push(ip);
    }
    return out;
  }

  function ipsFromCfg(cfg) {
    var source;
    var out = [];
    var i;
    var ip;
    cfg = cfg || {};
    if (typeof cfg.ips === 'string') return parseIpText(cfg.ips);
    if (cfg.ips && typeof cfg.ips.length === 'number') {
      source = cfg.ips;
      for (i = 0; i < source.length; i++) {
        ip = normalizeIp(source[i]);
        if (!ip || out.indexOf(ip) !== -1) continue;
        out.push(ip);
      }
      if (out.length) return out;
    }
    if (cfg.ip) return parseIpText(String(cfg.ip));
    return [];
  }

  function packCfg(ips, user, pass) {
    var list = ips || [];
    return { ip: list[0] || '', ips: list.slice(), user: user || '', pass: pass || '' };
  }

  function parseCfg(raw) {
    var cfg = {};
    if (!raw) return packCfg([], '', '');
    if (typeof raw === 'object') cfg = raw;
    else {
      try { cfg = JSON.parse(raw) || {}; } catch (e) { cfg = {}; }
    }
    return packCfg(ipsFromCfg(cfg), cfg.user || '', cfg.pass || '');
  }

  function getCfg() {
    var raw = '';
    try {
      if (typeof GM_getValue === 'function') raw = GM_getValue(CFG_KEY, '');
    } catch (e) { raw = ''; }
    if (!raw) {
      try { raw = window.localStorage.getItem(LS_KEY) || ''; } catch (e2) { raw = ''; }
    }
    return parseCfg(raw);
  }

  function saveCfg(cfg) {
    var packed = packCfg(ipsFromCfg(cfg), cfg.user || '', cfg.pass || '');
    var raw = JSON.stringify(packed);
    try {
      if (typeof GM_setValue === 'function') GM_setValue(CFG_KEY, raw);
    } catch (e) { /* GM 不可用时仍写 localStorage */ }
    try { window.localStorage.setItem(LS_KEY, raw); } catch (e2) { /* 隐私模式可能拒绝 */ }
    nasSession = null;
  }

  function hostForUrl(ip) {
    var v = String(ip || '').trim();
    if (v.indexOf(':') !== -1 && v.charAt(0) !== '[') return '[' + v + ']';
    return v;
  }

  function origin(ip) {
    return 'http://' + hostForUrl(ip) + ':' + ENGINE_PORT;
  }

  function nasBase(ip) {
    return origin(ip) + ENGINE_PAGE;
  }

  function enginePageUrl(ip) {
    return origin(ip) + ENGINE_PAGE + '#/home';
  }

  function basicAuth(cfg) {
    return 'Basic ' + window.btoa(unescape(encodeURIComponent(cfg.user + ':' + cfg.pass)));
  }

  function gmRequest() {
    if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
    if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') return GM.xmlHttpRequest;
    return null;
  }

  function nasHttp(method, url, headers, body, timeout) {
    return new Promise(function (resolve, reject) {
      var gm = gmRequest();
      var host = url.split('/')[2] || url;
      if (!gm) {
        reject(nasError('当前脚本环境没有 GM_xmlhttpRequest，无法连接 NAS'));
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
            resolve({ status: r && r.status, text: (r && (r.responseText || r.response)) || '' });
          },
          onerror: function (r) {
            if (r && r.status) {
              resolve({ status: r.status, text: r.responseText || r.response || '' });
              return;
            }
            reject(nasError('无法连接 NAS（' + host + '）', 'net'));
          },
          ontimeout: function () {
            reject(nasError('连接 NAS 超时（' + host + '）', 'net'));
          }
        });
      } catch (e) {
        reject(nasError(String((e && e.message) || e)));
      }
    });
  }

  function nasApi(cfg, session, method, path, body) {
    var url = nasBase(cfg.ip) + path + (path.indexOf('?') === -1 ? '?' : '&') +
      'pan_auth=' + encodeURIComponent(session.token) + '&device_space=';
    return nasHttp(method, url, {
      Authorization: basicAuth(cfg),
      'pan-auth': session.token,
      'Device-Space': '',
      'Content-Type': 'application/json'
    }, body ? JSON.stringify(body) : null, 20000).then(function (r) {
      var data = null;
      try { data = JSON.parse(r.text); } catch (e) { data = null; }
      if (r.status === 401) throw nasError('NAS 迅雷账号或密码错误（HTTP 401）', 'auth');
      if (r.status < 200 || r.status >= 300 || !data) {
        throw nasError((data && (data.error_description || data.error)) || ('NAS 迅雷接口返回 HTTP ' + r.status));
      }
      return data;
    });
  }

  function ipList(cfg) {
    var listed = ipsFromCfg(cfg);
    if (listed.length) return listed;
    return CANDIDATE_IPS.slice();
  }

  function pingIp(ip) {
    var started = Date.now();
    return nasHttp('GET', nasBase(ip), {}, null, 2500).then(function (r) {
      return { ip: ip, ok: !!(r && r.status), ms: Date.now() - started };
    }, function () {
      return { ip: ip, ok: false, ms: 0 };
    });
  }

  function checkIps(ips) {
    var index = 0;
    var results = [];
    function step() {
      var ip;
      if (index >= ips.length) return Promise.resolve(results);
      ip = ips[index];
      index += 1;
      return pingIp(ip).then(function (probe) {
        results.push(probe);
        return step();
      });
    }
    return step();
  }

  function formatDetect(results) {
    var lines = [];
    var i;
    for (i = 0; i < results.length; i++) {
      lines.push(results[i].ip + (results[i].ok ? ('  ' + (results[i].ms || 0) + 'ms') : '  不通'));
    }
    return lines.join('\n');
  }

  function firstReachable(results) {
    var i;
    for (i = 0; i < results.length; i++) if (results[i].ok) return results[i].ip;
    return '';
  }

  function nasOpen(cfg) {
    var key = cfg.ip + '|' + cfg.user + '|' + cfg.pass;
    var session;
    if (nasSession && nasSession.key === key && Date.now() - nasSession.at < SESSION_MS) {
      return Promise.resolve(nasSession);
    }
    session = { key: key, at: Date.now(), token: '', target: '', folder: null };
    return nasHttp('GET', nasBase(cfg.ip), { Authorization: basicAuth(cfg) }, null, 10000).then(function (r) {
      var matched;
      if (r.status === 401) throw nasError('NAS 迅雷账号或密码错误（HTTP 401）', 'auth');
      matched = /uiauth\(value\)\s*\{\s*return\s*"([^"]+)"/.exec(r.text || '');
      if (!matched) throw nasError('没有在 NAS 迅雷页面里找到接口令牌（HTTP ' + r.status + '）');
      session.token = matched[1];
      return nasApi(cfg, session, 'POST', 'device/info/watch', {});
    }).then(function (info) {
      session.target = (info && info.target) || '';
      if (!session.target) throw nasError('NAS 迅雷没有返回设备信息，可能还没有登录迅雷账号');
      return nasApi(cfg, session, 'GET', 'drive/v1/files?space=' + encodeURIComponent(session.target) +
        '&limit=200&parent_id=&filters=' + encodeURIComponent(JSON.stringify({ kind: { eq: 'drive#folder' } })));
    }).then(function (data) {
      var files = (data && data.files) || [];
      var i;
      for (i = 0; i < files.length; i++) {
        if (files[i].name === FOLDER_NAME) {
          session.folder = {
            id: files[i].id,
            path: (files[i].params && files[i].params.RealPath) || ('/' + FOLDER_NAME + '/')
          };
          break;
        }
      }
      if (!session.folder) throw nasError('NAS 迅雷里没有「' + FOLDER_NAME + '」下载目录，已停止');
      nasSession = session;
      return session;
    });
  }

  function nasHash(magnet) {
    var matched = /btih:([0-9a-z]+)/i.exec(magnet || '');
    var alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
    var bits = '';
    var hex = '';
    var value;
    var i;
    if (!matched) return '';
    value = matched[1].toLowerCase();
    if (/^[0-9a-f]{40}$/.test(value)) return value;
    if (!/^[a-z2-7]{32}$/.test(value)) return '';
    for (i = 0; i < 32; i++) bits += ('00000' + alphabet.indexOf(value.charAt(i)).toString(2)).slice(-5);
    for (i = 0; i < 160; i += 4) hex += parseInt(bits.substr(i, 4), 2).toString(16);
    return hex;
  }

  function nasFindTask(cfg, session, hash) {
    var filters = JSON.stringify({
      phase: { in: 'PHASE_TYPE_PENDING,PHASE_TYPE_RUNNING,PHASE_TYPE_PAUSED,PHASE_TYPE_ERROR,PHASE_TYPE_COMPLETE' },
      type: { in: 'user#download-url,user#download' }
    });
    function page(token, n) {
      return nasApi(cfg, session, 'GET', 'drive/v1/tasks?space=' + encodeURIComponent(session.target) +
        '&limit=100&page_token=' + encodeURIComponent(token) + '&filters=' + encodeURIComponent(filters))
        .then(function (data) {
          var tasks = (data && data.tasks) || [];
          var i;
          var params;
          var hashOf;
          for (i = 0; i < tasks.length; i++) {
            params = tasks[i].params || {};
            hashOf = String(params.info_hash || '').toLowerCase() || nasHash(params.url);
            if (hashOf && hashOf === hash) return tasks[i];
          }
          if (data && data.next_page_token && n < 10) return page(data.next_page_token, n + 1);
          return null;
        });
    }
    return page('', 0);
  }

  function nasTaskProgress(task) {
    if (task.phase === 'PHASE_TYPE_COMPLETE') return '已完成';
    if (task.phase === 'PHASE_TYPE_PAUSED') return '已暂停 ' + (task.progress || 0) + '%';
    if (task.phase === 'PHASE_TYPE_ERROR') return '出错（' + (task.message || '未知') + '）';
    return (task.progress || 0) + '%';
  }

  function nasFillDir(cfg, session, listId, node, n) {
    var token = node.dir && node.dir.next_page_token;
    if (!token || n > 50) return Promise.resolve();
    return nasApi(cfg, session, 'GET', 'drive/v1/resource/list/' + listId + '?page_token=' + encodeURIComponent(token))
      .then(function (data) {
        var list = (data && data.list) || {};
        node.dir.resources = (node.dir.resources || []).concat(list.resources || []);
        node.dir.next_page_token = list.next_page_token || '';
        return nasFillDir(cfg, session, listId, node, n + 1);
      });
  }

  function nasResource(cfg, session, magnet) {
    return nasApi(cfg, session, 'POST', 'drive/v1/resource/list', { urls: magnet }).then(function (data) {
      var root = data && data.list && data.list.resources && data.list.resources[0];
      if (!root) throw nasError('NAS 迅雷解析不出这个磁力（可能没有种子源）');
      return nasFillDir(cfg, session, data.list_id, root, 0).then(function () { return root; });
    });
  }

  function fileExt(name) {
    var matched = /\.([A-Za-z0-9]+)$/.exec(name || '');
    return matched ? matched[1].toLowerCase() : '';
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
      name: node.name || '',
      index: node.file_index || 0,
      bytes: Number(node.file_size) || 0,
      ext: fileExt(node.name)
    });
    return out;
  }

  function fmtBytes(n) {
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  function sumBytes(list) {
    var total = 0;
    var i;
    for (i = 0; i < list.length; i++) total += list[i].bytes;
    return total;
  }

  function maxBytes(list) {
    var max = 0;
    var i;
    for (i = 0; i < list.length; i++) if (list[i].bytes > max) max = list[i].bytes;
    return max;
  }

  function nasPick(root) {
    var leaves = nasLeaves(root, []);
    var checked = [];
    var videos = [];
    var i;
    var total;
    var videoBytes;
    var ratio;
    var largest;
    var keep = [];
    var smallMb = Math.round(SMALL_ALL_BYTES / (1024 * 1024));
    for (i = 0; i < leaves.length; i++) if (!has(UNCHECKED_EXT, leaves[i].ext)) checked.push(leaves[i]);
    for (i = 0; i < checked.length; i++) if (has(VIDEO_EXT, checked[i].ext)) videos.push(checked[i]);
    total = sumBytes(checked);
    videoBytes = sumBytes(videos);
    ratio = total > 0 ? videoBytes / total : 0;
    if (root.is_dir && root.file_count && leaves.length < root.file_count) {
      return { error: '文件列表不完整（读到 ' + leaves.length + ' / ' + root.file_count + ' 个），已停止（未下载）' };
    }
    if (!videos.length) return { skip: '默认勾选的文件里没有视频' };
    if (ratio < MIN_VIDEO_RATIO) {
      return {
        skip: '视频 ' + fmtBytes(videoBytes) + '，仅占默认勾选总大小 ' + fmtBytes(total) + ' 的 ' +
          (ratio * 100).toFixed(1) + '%（要求 ≥ ' + Math.round(MIN_VIDEO_RATIO * 100) + '%）'
      };
    }
    largest = maxBytes(videos);
    if (largest < SMALL_ALL_BYTES) {
      return {
        keep: checked,
        all: true,
        total: leaves.length,
        line: '视频都小于 ' + smallMb + 'MB，已下载默认勾选的全部 ' + checked.length + ' 个文件'
      };
    }
    for (i = 0; i < videos.length; i++) {
      if (videos[i].bytes >= largest * SMALL_VIDEO_RATIO) keep.push(videos[i]);
    }
    return {
      keep: keep,
      total: leaves.length,
      line: '仅下载视频 ' + keep.length + ' 个（' + fmtBytes(sumBytes(keep)) + '，占默认勾选 ' + (ratio * 100).toFixed(1) + '%）' +
        (checked.length - keep.length ? '，已排除 ' + (checked.length - keep.length) + ' 个非视频或小广告片' : '')
    };
  }

  function nasCreate(cfg, session, magnet, root, pick) {
    var name = String(root.name || '').replace(/[\r\n]+/g, '').trim() || 'unnamed';
    var indexes = [];
    var i;
    var body;
    for (i = 0; i < pick.keep.length; i++) indexes.push(pick.keep[i].index);
    body = {
      type: 'user#download-url',
      name: name,
      file_name: name,
      file_size: String(sumBytes(pick.keep)),
      space: session.target,
      params: {
        target: session.target,
        url: magnet,
        total_file_count: String(root.file_count || pick.total || 1),
        parent_folder_id: session.folder.id,
        parent_folder_path: session.folder.path,
        sub_file_index: indexes.join(','),
        mime_type: '',
        file_id: ''
      }
    };
    if (!root.is_dir) delete body.params.sub_file_index;
    if (!pick.keep.length) return Promise.reject(nasError('没有可下载的文件'));
    return nasApi(cfg, session, 'POST', 'drive/v1/task', body).then(function (data) {
      if (data && data.task) return data.task;
      if (data && data.error === 'task_daily_create_limit') throw nasError('今天的迅雷免费下载任务数已用完');
      throw nasError((data && (data.error_description || data.error)) || 'NAS 迅雷没有创建任务');
    }).catch(function (err) {
      if (err && err.kind === 'net') {
        throw nasError('提交已经发往 ' + cfg.ip + '，但连接中断。为避免同一个磁力重复排队，不再尝试下一个地址。', 'submit');
      }
      throw err;
    });
  }

  function nasSubmit(cfg, magnet) {
    var hash = nasHash(magnet);
    var session;
    if (!hash) return Promise.reject(nasError('磁力链接里没有 btih 哈希'));
    return nasOpen(cfg).then(function (opened) {
      session = opened;
      return nasFindTask(cfg, session, hash);
    }).then(function (task) {
      var progress;
      if (task) {
        progress = nasTaskProgress(task);
        return {
          status: 'exists',
          task: task,
          progress: progress,
          message: '已有该任务：' + (task.name || '') + '，当前进度 ' + progress
        };
      }
      return nasResource(cfg, session, magnet).then(function (root) {
        var pick = nasPick(root);
        if (pick.error) throw nasError(pick.error);
        if (pick.skip) return { status: 'skipped', message: '已跳过，未下载\n' + pick.skip };
        return nasCreate(cfg, session, magnet, root, pick).then(function (created) {
          return { status: 'ok', task: created, line: pick.line, message: 'NAS迅雷正在下载\n' + pick.line };
        });
      });
    }).catch(function (err) {
      if (err && err.kind === 'auth') nasSession = null;
      throw err;
    });
  }

  function submitOrdered(cfg, magnet) {
    var ips = ipList(cfg);
    function run(index, prev) {
      var ip;
      var attempt;
      if (index >= ips.length) {
        return Promise.reject(prev || nasError('未检测到可连通的 NAS（已尝试 ' + ips.join('、') + '）。请右键按钮检查地址。', 'net'));
      }
      ip = ips[index];
      attempt = { ip: ip, ips: ips, user: cfg.user, pass: cfg.pass };
      return pingIp(ip).then(function (probe) {
        if (!probe.ok) return run(index + 1, nasError('无法连接 NAS（' + ip + '）', 'net'));
        return nasSubmit(attempt, magnet).catch(function (err) {
          if (err && err.kind === 'net') return run(index + 1, err);
          throw err;
        });
      });
    }
    return run(0, null);
  }

  function submitMagnet(magnet) {
    var cfg;
    magnet = String(magnet || '').trim();
    if (!/^magnet:\?/.test(magnet)) return Promise.reject(nasError('无磁力链接'));
    cfg = getCfg();
    if (!cfg.user || !cfg.pass) return Promise.reject(nasError('请先设置 NAS 迅雷的账号和密码', 'config'));
    return submitOrdered(cfg, magnet);
  }

  function openEnginePage(ip) {
    var open = null;
    if (typeof GM_openInTab === 'function') open = GM_openInTab;
    else if (typeof GM !== 'undefined' && GM && typeof GM.openInTab === 'function') open = GM.openInTab;
    if (!open || !ip) return false;
    try {
      open(enginePageUrl(ip), { active: true, insert: true });
      return true;
    } catch (e) {
      return false;
    }
  }

  function fieldOf(root, name) {
    return root.querySelector('[data-f="' + name + '"]');
  }

  function hintOf(root, name) {
    return root.querySelector('[data-r="' + name + '"]');
  }

  function openSettings() {
    var cfg;
    var wrap;
    var forceSave = false;
    var onKey;
    if (document.getElementById('nasxl-nas-dialog')) return;
    injectLibStyle();
    cfg = getCfg();
    wrap = document.createElement('div');
    wrap.id = 'nasxl-nas-dialog';
    wrap.className = 'nasxl-dialog';
    wrap.innerHTML =
      '<div class="nasxl-dialog__box" role="dialog" aria-label="NAS 迅雷设置">' +
      '<div class="nasxl-dialog__title">NAS 迅雷设置</div>' +
      '<label class="nasxl-dialog__label">NAS 地址（从上到下依次尝试，支持 IPv6）</label>' +
      '<textarea class="nasxl-dialog__area" data-f="ips" rows="4" spellcheck="false" autocomplete="off"></textarea>' +
      '<div class="nasxl-dialog__actions" style="justify-content:flex-start;margin-top:8px">' +
      '<button type="button" class="nasxl-dialog__btn" data-a="detect">检测连通</button>' +
      '</div>' +
      '<div class="nasxl-dialog__hint" data-r="detect"></div>' +
      '<label class="nasxl-dialog__label">账号</label>' +
      '<input class="nasxl-dialog__input" data-f="user" autocomplete="off">' +
      '<label class="nasxl-dialog__label">密码</label>' +
      '<input class="nasxl-dialog__input" data-f="pass" type="password" autocomplete="new-password">' +
      '<div class="nasxl-dialog__hint" data-r="verify"></div>' +
      '<div class="nasxl-dialog__actions">' +
      '<button type="button" class="nasxl-dialog__btn" data-a="cancel">取消</button>' +
      '<button type="button" class="nasxl-dialog__btn is-primary" data-a="save">验证并保存</button>' +
      '</div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(wrap);
    fieldOf(wrap, 'ips').value = (cfg.ips || []).join('\n');
    fieldOf(wrap, 'ips').placeholder = '每行一个地址，按从上到下的顺序尝试。留空则使用 10.10.10.10 和 10.144.0.1。支持 IPv6。';
    fieldOf(wrap, 'user').value = cfg.user;
    fieldOf(wrap, 'pass').value = cfg.pass;

    function close() {
      document.removeEventListener('keydown', onKey, true);
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
    onKey = function (event) { if (event.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey, true);

    function targetsOf() {
      var typed = parseIpText(fieldOf(wrap, 'ips').value);
      return typed.length ? typed : CANDIDATE_IPS.slice();
    }

    function doDetect() {
      hintOf(wrap, 'detect').textContent = '检测中…';
      return checkIps(targetsOf()).then(function (results) {
        hintOf(wrap, 'detect').textContent = formatDetect(results);
        return results;
      });
    }

    wrap.addEventListener('click', function (event) {
      var action = event.target && event.target.getAttribute && event.target.getAttribute('data-a');
      var saveBtn;
      var next;
      event.stopPropagation();
      if (event.target === wrap) { close(); return; }
      if (!action) return;
      event.preventDefault();
      if (action === 'cancel') { close(); return; }
      if (action === 'detect') { doDetect(); return; }
      if (action !== 'save') return;
      saveBtn = wrap.querySelector('[data-a="save"]');
      next = packCfg(parseIpText(fieldOf(wrap, 'ips').value), fieldOf(wrap, 'user').value.trim(), fieldOf(wrap, 'pass').value);
      if (forceSave) {
        saveCfg(next);
        close();
        toast('NAS 设置已保存：' + (next.ips.length ? next.ips.join('、') : '未设置地址'));
        return;
      }
      saveBtn.disabled = true;
      checkIps(next.ips.length ? next.ips : CANDIDATE_IPS.slice()).then(function (results) {
        var reachable = firstReachable(results);
        hintOf(wrap, 'detect').textContent = formatDetect(results);
        if (!reachable) {
          saveCfg(next);
          close();
          toast('地址已保存。当前按顺序都连不上，提交时会再试。');
          return null;
        }
        if (!next.user) return { skipVerify: true };
        hintOf(wrap, 'verify').textContent = '验证账号中…';
        nasSession = null;
        return nasOpen({ ip: reachable, ips: next.ips, user: next.user, pass: next.pass });
      }).then(function (result) {
        if (result === null) return;
        saveCfg(next);
        close();
        toast('NAS 设置已保存：' + (next.ips.length ? next.ips.join('、') : '未设置地址'));
      }).catch(function (err) {
        hintOf(wrap, 'verify').textContent = '验证失败：' + ((err && err.message) || err) + '。再次点击将仍然保存。';
        saveBtn.textContent = '仍然保存';
        saveBtn.disabled = false;
        forceSave = true;
      });
    });
  }

  function isIconButton(button) {
    return !!(button && (button._nasxlIcon || button.getAttribute('data-nasxl-icon') === '1'));
  }

  function setBusy(button, busy) {
    window.clearInterval(button._tick);
    if (isIconButton(button)) {
      button.disabled = !!busy;
      if (busy) {
        button.setAttribute('data-state', 'loading');
        button.setAttribute('aria-busy', 'true');
      } else {
        if (button.getAttribute('data-state') === 'loading') button.removeAttribute('data-state');
        button.removeAttribute('aria-busy');
      }
      return;
    }
    if (busy) {
      var since = Date.now();
      button.disabled = true;
      button.setAttribute('data-state', 'loading');
      button._tick = window.setInterval(function () {
        button.textContent = '等待 NAS 响应… ' + ((Date.now() - since) / 1000).toFixed(1) + 's';
      }, 100);
      button.textContent = '等待 NAS 响应… 0.0s';
      return;
    }
    button.disabled = false;
    button.removeAttribute('data-state');
    button.textContent = button._nasxlName || BTN_TEXT;
  }

  function failDownload(button, started, err) {
    var secs = ((Date.now() - started) / 1000).toFixed(1);
    var reason = err && err.message ? err.message : String(err);
    var text = 'NAS下载失败\n原因：' + reason + '\n用时 ' + secs + ' 秒（v' + VERSION + '）';
    setBusy(button, false);
    if (typeof console !== 'undefined' && console.error) console.error('[BTSOW] NAS下载失败：', reason);
    try {
      window.alert(text);
    } catch (e) {
      toast(text, 'error', 9000);
    }
    if (err && (err.kind === 'auth' || err.kind === 'config')) openSettings();
  }

  function finishDownload(button, started, res) {
    var secs = ((Date.now() - started) / 1000).toFixed(1);
    var cost = '用时 ' + secs + ' 秒 ｜ v' + VERSION;
    setBusy(button, false);
    if (res.status === 'ok') {
      button.setAttribute('data-state', 'ok');
      if (isIconButton(button)) {
        button.setAttribute('aria-label', 'NAS迅雷正在下载');
        button.title = 'NAS迅雷正在下载 · ' + secs + 's';
      } else {
        button.textContent = 'NAS迅雷正在下载 · ' + secs + 's';
      }
      toast(res.message + '\n' + cost, 'ok', 9000);
      return;
    }
    if (res.status === 'exists') {
      toast(res.message + '\n' + cost, 'ok', 9000);
      return;
    }
    toast((res.message || '已跳过，未下载') + '\n' + cost, 'warn', 10000);
  }

  function onNasClick(button, event, magnet) {
    var visible;
    var cfg;
    var started;
    var listed;
    if (button.disabled) return;
    magnet = String(magnet || '').trim();
    if (!/^magnet:\?/.test(magnet)) {
      toast('无磁力链接', 'error');
      return;
    }
    cfg = getCfg();
    if (!cfg.user || !cfg.pass) {
      toast('请先设置 NAS 迅雷的账号和密码', 'error');
      openSettings();
      return;
    }
    visible = !!(event && (event.ctrlKey || event.metaKey));
    if (visible) {
      listed = ipsFromCfg(cfg);
      if (listed.length && openEnginePage(listed[0])) {
        toast('已打开 NAS 迅雷网页');
        return;
      }
      if (!listed.length) {
        setBusy(button, true);
        checkIps(CANDIDATE_IPS.slice()).then(function (results) {
          var ip = firstReachable(results);
          setBusy(button, false);
          if (ip && openEnginePage(ip)) toast('已打开 NAS 迅雷网页');
          else toast('没有可打开的 NAS 地址', 'error');
        });
        return;
      }
    }
    started = Date.now();
    setBusy(button, true);
    submitOrdered(cfg, magnet).then(function (res) {
      finishDownload(button, started, res);
    }).catch(function (err) {
      failDownload(button, started, err);
    });
  }

  function resolveAnchor(position) {
    if (!position || !position.target) return null;
    if (typeof position.target === 'string') return document.querySelector(position.target);
    return position.target;
  }

  function NasXunleiButton(options) {
    var o = options || {};
    this.name = o.name || BTN_TEXT;
    this.color = o.color || '#1c1b19';
    this.size = o.size || 'medium';
    this.position = o.position || null;
    this.className = o.className || '';
    this.icon = !!o.icon;
    this.downloadLink = o.downloadLink == null ? null : o.downloadLink;
    this.el = null;
  }

  NasXunleiButton.VERSION = VERSION;
  NasXunleiButton.openSettings = openSettings;
  NasXunleiButton.getConfig = getCfg;
  NasXunleiButton.submit = submitMagnet;

  NasXunleiButton.prototype.getLink = function () {
    var value = typeof this.downloadLink === 'function' ? this.downloadLink() : this.downloadLink;
    return String(value || '').trim();
  };

  NasXunleiButton.prototype.applyStyle = function () {
    var preset;
    var keys;
    var i;
    if (!this.el) return;
    this.el.style.setProperty('--nasxl-color', this.color);
    preset = typeof this.size === 'string' ? (SIZE_PRESETS[this.size] || SIZE_PRESETS.medium) : (this.size || SIZE_PRESETS.medium);
    keys = Object.keys(preset);
    for (i = 0; i < keys.length; i++) this.el.style[keys[i]] = preset[keys[i]];
  };

  NasXunleiButton.prototype.mount = function () {
    var self = this;
    var anchor = null;
    var btn;
    var pressTimer = null;
    var longPressed = false;
    var suppressClick = false;
    if (this.el && this.el.parentNode) return this.el;
    if (this.position && this.position.target) {
      anchor = resolveAnchor(this.position);
      if (!anchor) return null;
    }
    injectLibStyle();
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nasxl-btn' + (this.className ? ' ' + this.className : '');
    btn._nasxlName = this.name;
    btn._nasxlIcon = this.icon ? '1' : '';
    if (this.icon) {
      btn.innerHTML = DOWNLOAD_ICON;
      btn.setAttribute('data-nasxl-icon', '1');
      btn.setAttribute('aria-label', this.name);
      btn.title = this.name;
    } else {
      btn.textContent = this.name;
      btn.title = '点击：下载到 NAS 迅雷；Ctrl+点击：打开 NAS 迅雷网页；右键或长按：设置';
    }
    this.el = btn;
    this.applyStyle();

    function endPress() { window.clearTimeout(pressTimer); }
    function startPress() {
      longPressed = false;
      endPress();
      pressTimer = window.setTimeout(function () {
        longPressed = true;
        openSettings();
      }, 650);
    }

    btn.addEventListener('mousedown', function (event) { if (event.button === 0) startPress(); });
    btn.addEventListener('mouseup', endPress);
    btn.addEventListener('mouseleave', endPress);
    btn.addEventListener('touchstart', startPress, { passive: true });
    btn.addEventListener('touchend', endPress);
    btn.addEventListener('touchmove', endPress);
    btn.addEventListener('touchcancel', endPress);
    btn.addEventListener('contextmenu', function (event) {
      event.preventDefault();
      event.stopPropagation();
      suppressClick = true;
      openSettings();
    });
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (suppressClick) { suppressClick = false; return; }
      if (longPressed) { longPressed = false; return; }
      onNasClick(btn, event, self.getLink());
    });

    if (anchor) anchor.insertAdjacentElement(this.position.where || 'afterend', btn);
    return btn;
  };

  NasXunleiButton.prototype.destroy = function () {
    if (!this.el) return;
    window.clearInterval(this.el._tick);
    if (this.el.parentNode) this.el.parentNode.removeChild(this.el);
    this.el = null;
  };

  NasXunleiButton.prototype.setName = function (name) {
    this.name = name;
    if (!this.el) return;
    this.el._nasxlName = name;
    if (this.icon) {
      this.el.setAttribute('aria-label', name);
      if (this.el.getAttribute('data-state') !== 'ok') this.el.title = name;
      return;
    }
    if (this.el.getAttribute('data-state') !== 'loading' && this.el.getAttribute('data-state') !== 'ok') {
      this.el.textContent = name;
    }
  };

  NasXunleiButton.prototype.setColor = function (color) {
    this.color = color;
    this.applyStyle();
  };

  NasXunleiButton.prototype.setSize = function (size) {
    this.size = size;
    this.applyStyle();
  };

  NasXunleiButton.prototype.setDownloadLink = function (link) {
    this.downloadLink = link;
  };

  window.NasXunleiButton = NasXunleiButton;
})();
