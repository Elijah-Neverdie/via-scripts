# 共享库来源

`nas-xunlei-button.lib.js` 和 `btsow-cold.lib.js` 是从 [bts_web_tool](https://github.com/Elijah-Neverdie/bts_web_tool) 原样复制的，不是第二份手写实现。当前副本来自 **2.4.6**（BTSOW 库；NAS 按钮库仍是 2.2.0）。2.4.6 把番号放在 bt1 的 `#q=`，避免外壳把查询串拼成空白的 `so2/?q=`；并同时适配两套官方 UI：

- SPA：`btsow.yachts` / `lat` / `com` / `live`
- Classic：`bt1.btsow.me` / `bt2.btsow.me` 外壳 + `so2.btsow.top` 真实源站

并继续并行探测上述候选；探测到 iframe 外壳时会追到真实源站。防走失页同时看 `tellme.pw/btsow` 与 `btsow.icu`。

- 仓库：`Elijah-Neverdie/bts_web_tool`
- 路径：`lib/btsow-cold.lib.js`、`lib/nas-xunlei-button.lib.js`

机器可读的同一份记录在 [`SOURCE`](SOURCE)。当前 pin：`f1feb892b3ba98328c409a9c50dd82cfc6d19a8b`。以后上游再改这两个文件时，用新的提交或 `main` 刷新，不要在 `vendor/` 里手改规则。

不要 `@require` `bts_web_tool.user.js`，也不要在 Via 里 `@require` `raw.githubusercontent.com` 上的库文件。Via 拉远程依赖时会报「依赖失败」。发布用的 `missav.user.js` 在打包时把这两个文件拼进去，安装包本身是完整的。

## 刷新副本

在仓库根目录执行，把指定 ref（提交、分支或标签）上的两个文件覆盖到 `vendor/`，并改写 `vendor/SOURCE` 里的 `commit`。传入分支名时也会改写 `branch`。

```bash
scripts/vendor-bts-libs.sh
scripts/vendor-bts-libs.sh <commit>
scripts/vendor-bts-libs.sh main
```

不带参数时使用 `vendor/SOURCE` 里的 `commit`。脚本会改写 `SOURCE` 的 `commit`；传入分支或标签时也会改写 `branch`。换 ref 之后如果分支或说明变了，请一并改这段说明。刷新后执行 `node scripts/bundle-missav.js`，确认 `dist/missav.user.js` 里的 NAS / BTSOW 行为仍然来自新副本。

库文件保持上游原文，不要在 `vendor/` 里改规则。Via 自己的播放器、广告和磁力列表留在 `missav.js`。
