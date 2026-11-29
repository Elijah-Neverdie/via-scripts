# MissAV Via 辅助

给 [Via](https://via-app.cn/) 用的 MissAV 用户脚本，当前版本 **1.13.0**。

脚本不再改动网站的播放器：手势、控制条、清晰度、下载图标等视频控件全部交还给网站和 Via 自带的功能（代码里保留总开关 `PLAYER_CONTROLS_ENABLED`，默认关闭）。脚本只做三件事：BTSOW 搜索、磁力下载（含一键下载到 NAS 迅雷）、屏蔽悬浮广告；并且 BTSOW 页面本身也整合了 [bts_web_tool](https://github.com/Elijah-Neverdie/bts_web_tool) 的功能。

匹配 `missav.ai`、`missav.com`、`missav.ws`、`missav.live`、`thisav.com`、`btsow.live` 及其子域名。

安装或更新地址：

https://github.com/Elijah-Neverdie/via-scripts/releases/latest/download/missav.user.js

在 Via 里打开「设置 → 脚本 → 更新」。更新后刷新正在看的页面才会生效。

## 已完成的功能

### MissAV 页面

- 分享按钮旁边的按钮改为「BTSOW」，点击后打开 `https://btsow.live/search/番号`，例如 DAL-013。
- 「收藏」「片单」右侧的「下载」（繁体页面为「下載」）改为弹出磁力下载列表，数据来自页面里的「磁力下载」标签；每一项右侧有「Download To Nas」按钮，点击后直接提交到 NAS 迅雷。
- 屏蔽延迟出现在右下角的悬浮广告，推荐视频卡片保持显示。

### BTSOW 页面（整合 bts_web_tool）

打开 `btsow.live` 时脚本只运行这一部分，不会执行 MissAV 的广告屏蔽和弹窗拦截：

- 性冷淡排版：搜索结果、详情页、磁力转换页统一为浅色极简样式，隐藏页面广告 iframe。
- 搜索结果每一项增加「复制」，直接复制该条磁力链接。
- 详情页在「Open with BT Client」右侧增加「Download To Nas」，点击后把页面上的磁力提交到 NAS 迅雷；长按（电脑上为右键）打开 NAS 设置。
- NAS 账号配置与 MissAV 页面共用，只需设置一次。

## 下载到 NAS 迅雷

按钮外观和规则沿用 [bts_web_tool](https://github.com/Elijah-Neverdie/bts_web_tool)，但不打开迅雷网页，而是直接调用 NAS 迅雷（`cnk3x/xunlei`，端口 2345）网页所用的接口提交任务，所以在 Via 里也能用。

- 首次使用：点击磁力列表右上角「NAS 设置」，或长按任意「Download To Nas」按钮，填写迅雷网页的账号和密码。IP 留空会自动在 `10.10.10.10` 和 `10.144.0.1` 中选延迟最低的。
- 下载目录固定为「迅雷测试」，NAS 迅雷里没有这个目录就停止。
- 只下载视频：只看迅雷默认勾选的文件；视频体积不足默认勾选总大小的 45% 就跳过；视频都小于 50MB 时下载默认勾选的全部文件；否则排除非视频和不足最大视频 10% 的广告小片。
- 提交前按磁力哈希查重，已有任务时显示当前进度，不会重复添加。
- 手机必须能连上 NAS（同一局域网，或通过 ZeroTier 连到 `10.144.0.1`）。局域网地址不走代理，Via 不开代理时可以直接访问。
- 需要浏览器支持 `GM_xmlhttpRequest`（Via 和 Tampermonkey 都支持）。Via 对 401 等非 2xx 响应会触发 `onerror`，脚本已按带状态码的响应处理。
