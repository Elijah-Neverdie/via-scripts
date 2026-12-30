# MissAV Via 辅助

给 [Via](https://via-app.cn/) 用的 MissAV 用户脚本，当前版本 **1.21.0**。

脚本不再接管网站的播放器：控制条、清晰度、下载图标、亮度音量和拖动进度全部使用网站和 Via 自带的功能（代码里保留旧的整套改造开关 `PLAYER_CONTROLS_ENABLED`，默认关闭）。在原生播放器之上只叠加两样东西：左中右三分区双击，以及左右两侧各两行共 6 个 5m / 3m / 1m 快进快退按钮。磁力列表和 BTSOW 页面上的 NAS 迅雷按钮、性冷淡排版来自 [bts_web_tool](https://github.com/Elijah-Neverdie/bts_web_tool) 的两个库，在发布时打进安装包，不再在本仓库里维护第二份。

匹配 `missav.ai`、`missav.com`、`missav.ws`、`missav.live`、`thisav.com`，以及 BTSOW 官方域名：SPA 的 `btsow.garden` / `yachts` / `lat` / `com` / `live`，Classic 的 `bt1.btsow.me` / `bt2.btsow.me` / `so2.btsow.top`（及 `*.btsow.me`、`*.btsow.top`）。官方入口以 [tellme.pw/btsow](https://tellme.pw/btsow) 为准，并同时参考 [btsow.icu](https://btsow.icu/)。

安装或更新地址：

https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav.user.js

这个文件是打包结果，不是仓库里的 `missav.js`。在 Via 里打开「设置 → 脚本 → 更新」。更新后刷新正在看的页面才会生效。不要给 Via 写 `@require raw.githubusercontent.com/...`：远程依赖会报「依赖失败」。也不要 `@require` 整份 `bts_web_tool.user.js`。

### PC 油猴（Tampermonkey）

电脑浏览器只需要下载按钮和 BTSOW，不要播放器叠加，用同一次 Release 里的：

https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav-pc.user.js

源文件是仓库根目录的 `missav-pc.user.js`，当前版本 **1.3.0**（油猴里显示为「MissAV PC 辅助 1.3.0」）。功能覆盖 MissAV 页的 BTSOW 搜索（自动探测当前可用官方域名）、Sukebei 磁力列表（点击条目名称复制下载链接）与 NAS 迅雷、右下角悬浮广告屏蔽，以及 BTSOW 页的性冷淡排版 / 复制磁力 / Download To Nas。当前 so2 搜索地址为 `https://so2.btsow.top/search?key=番号&ap=1`；打开 bt1 时番号放在 `#q=`，避免外壳把查询串拼成空白的 `so2/?q=`。

### 用 Violentmonkey 从 GitHub 安装（不要 Local）

暴力猴里显示 **Local** 表示是本地粘贴/文件安装的，不会跟 GitHub 更新。请先删掉旧脚本，再用浏览器打开下面地址让 Violentmonkey 安装：

- PC：<https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav-pc.user.js>
- Via 打包：<https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav.user.js>

装好后脚本详情里应能看到 Update URL / Download URL，之后可点「检查更新」。

## 已完成的功能

### 播放器叠加（全屏同样生效）

- 双击画面左侧三分之一后退 15 秒，中间三分之一播放或暂停，右侧三分之一前进 15 秒；画面对应位置显示 `-15s`、`+15s` 或播放/暂停图标。连续双击同一侧会累加（`-30s`、`+30s`……）。
- 单击不受影响：脚本只多等约 0.3 秒确认没有第二下，然后把原来的单击交给网站，所以单击呼出或隐藏原生控制条的行为不变。点击控制条本身不会被拦截。
- 画面垂直中央左右两侧各有两行共 6 个按钮，左右内容相同：上行 5m、3m、1m 快退，下行 1m、3m、5m 快进，方便单手操作。按钮平时跟着控制条一起显示和隐藏，会避开左右两侧的倍速、锁定和圆形控件，中间留出空隙；全屏或横屏时若页面里量不到这些控件，仍按常见尺寸向内让出位置。点过其中任一按钮后，要等这次跳转的画面缓冲完成（`seeked` 之后 `readyState` 至少到可播放，且当前时间落在已缓冲区间）才开始停留 2 秒；缓冲期间按钮保持显示，这两秒里或缓冲期间再点一次就重新等待。2 秒结束后，按钮恢复成和控制条一起隐藏。
- 全屏时画面按原比例放大，裁掉上下或左右黑边，尽量铺满全屏，不拉伸。退出全屏后恢复原来的适应方式。页面全屏（Plyr 的 `.plyr--fullscreen-active`、没有 Fullscreen API 时的 `.plyr--fullscreen-fallback`，以及 Fullscreen API / webkit 全屏元素是播放器或 `video` 本身）都会这样裁切。Via 若把视频交给浏览器自己的原生全屏画面，页面样式改不到那一层。
- 连续跳转只同时发一次，等上一次跳完再补最新位置，跳转后画面不动会自动重新拉流，避免卡住。
- 脚本只使用 `video` 元素的标准接口，不修改网站的播放器配置。

### MissAV 页面

- 分享按钮旁边的按钮是「BTSOW」。点击后向共享库要当前可用的官方搜索站。旧 SPA 打开 `https://{源站}/search/番号`；当前 so2 打开 `https://so2.btsow.top/search?key=番号&ap=1`。库会立刻并行探测内置候选，第一个确认能打开搜索应用的源站胜出；探测到 `bt1`/`bt2` 外壳时会继续追真实源站。成功的源站一直用到它真的失败；随后打不开时作废缓存并再探测。
- 「BTSOW」右侧是「sukebei」。点击后用 `GM_xmlhttpRequest` 请求 `https://sukebei.nyaa.si/?page=rss&q=番号&s=seeders&o=desc`，把返回的标题、体积、做种/下载数和由 `infoHash` 拼出的磁力列在与「下载」相同的列表里；点击条目名称会复制该条磁力下载链接，并提示「已复制」。每一项右侧同样是「Download To Nas」，提交到 NAS 迅雷。列表仍按中文字幕标记优先、体积从大到小排序。普通「下载」磁力列表的名称不会因此变成复制按钮。
- 「收藏」「片单」右侧的「下载」（繁体页面为「下載」）改为弹出磁力下载列表，数据来自页面里的「磁力下载」标签；每一项右侧有「Download To Nas」按钮，用共享的 `NasXunleiButton` 提交到 NAS 迅雷。
- 有些影片网页本身没有「下载」按钮：只要「磁力下载」里有可用链接，脚本会在「分享」左侧补一个样式一致的「下载」按钮，点击弹出同样的磁力列表；网页自带「下载」时不重复添加。
- 磁力列表的排序：名称带中文字幕标记的排在前面（`C`、`-C`、`_C`、`UC`、`ch`、`chs`、`cht`，以及「中文字幕」「字幕」「中字」等；名称里的零宽字符会先去掉）；两组内部都按体积从大到小，体积相同保持页面原来的先后，没有体积的排在本组最后。
- 屏蔽延迟出现在右下角的悬浮广告（含「黄果短剧」一类推广），推荐视频卡片保持显示。

### BTSOW 页面

打开 SPA 域名（`btsow.garden` / `yachts` / `lat` / `com` / `live`）或 Classic 域名（`bt1.btsow.me` / `bt2.btsow.me` / `so2.btsow.top` 等）时，脚本只调用共享库的 `startBtsow()`，不执行 MissAV 的广告屏蔽和弹窗拦截。界面和 NAS 按钮都在 `btsow-cold.lib.js` 里：

- 两套 UI 都套性冷淡排版。打开 `bt1`/`bt2` 外壳页时会先跳到 iframe 里的真实源站（如 `so2.btsow.top`）。
- SPA 搜索行是 `.data-row` + `/magnet/detail/{hash}`；Classic 搜索行是 `.data-list > .row` + `/magnet/detail/hash/{hash}`。每一行标题左侧是一个只有图标的「Download To Nas」，点一下直接提交该行磁力。搜索结果上没有复制按钮。
- 详情页在「Open with BT Client」右侧仍是文字按钮「Download To Nas」（SPA 认 Quasar 红按钮，Classic 认 `#magnetOpen`）。长按（电脑上为右键）打开 NAS 设置。
- NAS 账号配置与 MissAV 页面共用，只需设置一次。

## 下载到 NAS 迅雷

按钮外观和下载规则都在 [bts_web_tool 的 `nas-xunlei-button.lib.js`](vendor/nas-xunlei-button.lib.js)。脚本直接调用 NAS 迅雷（`cnk3x/xunlei`，端口 2345）网页所用的接口，不打开迅雷网页，所以在 Via 里也能用。

- 首次使用：点击磁力列表右上角「NAS 设置」，或长按任意「Download To Nas」按钮，填写迅雷网页的账号和密码。地址每行一个，顺序就是提交时的尝试顺序，可以写 IPv4 或 IPv6（IPv6 请求会写成 `http://[地址]:2345/`）。脚本不能 ping，每个地址先对 2345 端口做一次短的连通性检查，通了再提交；一个不通就试下一个，某个地址已经接受这次提交（含任务已存在或按规则跳过）就停。创建请求已经发出但连接中断时，不再把同一个磁力提交到下一个地址。列表留空时仍按 `10.10.10.10`、`10.144.0.1` 的顺序尝试，默认值里没有公网 IPv6。
- 下载目录固定为「迅雷测试」，NAS 迅雷里没有这个目录就停止。
- 只下载视频：只看迅雷默认勾选的文件；视频体积不足默认勾选总大小的 45% 就跳过；视频都小于 50MB 时下载默认勾选的全部文件；否则排除非视频和不足最大视频 10% 的广告小片。
- 提交前按磁力哈希查重，已有任务时显示当前进度，不会重复添加。
- 配置存在 GM 键 `nas_cfg`。GM 读不到时用 `localStorage` 键 `via-missav-nas_cfg`。保存时两边都写。新结构是 `{"ip","ips","user","pass"}`，`ip` 始终是列表第一项。以前只存了 `{"ip","user","pass"}` 的配置仍然当成只有这一项的列表。
- 手机必须能连上 NAS（同一局域网，或通过 ZeroTier 连到 `10.144.0.1`）。局域网地址不走代理，Via 不开代理时可以直接访问。
- 需要 `GM_xmlhttpRequest`（Via 和 Tampermonkey 都支持）。Via 对 401 等非 2xx 响应会触发 `onerror`，库里只要响应带了状态码就按成功或失败处理。
- 没有 `GM_openInTab` 时，Ctrl 或 Command 加点击改为直接下载。Via 这份脚本不声明这个可选授权。

## 库从哪里来，发布包怎么打

`vendor/nas-xunlei-button.lib.js` 和 `vendor/btsow-cold.lib.js` 是从 bts_web_tool 按提交复制的。当前提交、分支和刷新命令写在 [vendor/README.md](vendor/README.md) 和 [vendor/SOURCE](vendor/SOURCE)。

```bash
scripts/vendor-bts-libs.sh 9c671a75972e6c0ed92c37df307c888f9b0b71f1
node scripts/bundle-missav.js
node scripts/check-missav.js
```

`node scripts/bundle-missav.js` 生成 `dist/missav.user.js`：先是本脚本的元数据，然后是 NAS 库、BTSOW 库，最后是 `missav.js` 里 Via 自己的播放器、广告和磁力列表。`dist/` 不提交。

推送形如 `v1.17.0` 的标签后，GitHub Actions 会做同一次打包，并把 `missav.user.js` 上传到该标签的 Release。Via 的更新地址指向 `releases/latest/download/missav.user.js`。
