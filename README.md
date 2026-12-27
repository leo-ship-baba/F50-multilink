<div align="center">

# F50 Multilink

**轻量、丝滑、低功耗的 5G CPE / OpenWrt 多端极简遥控器**

Windows x64 桌面端（WebView2） · Android 原生客户端（~78 KB） · 通用 OpenWrt + PassWall 2 · 可选 SD 卡随身空间

[![Version](https://img.shields.io/badge/version-v3.2.1-00a896?style=flat-square)](https://github.com/leo-ship-baba/F50-multilink/releases/tag/v3.2.1)
[![License](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Android%20%7C%20OpenWrt-5b6cf9?style=flat-square)](#支持机型与客户端矩阵)
[![CI](https://img.shields.io/github/actions/workflow/status/leo-ship-baba/F50-multilink/ci.yml?style=flat-square&label=CI)](https://github.com/leo-ship-baba/F50-multilink/actions)

[快速开始](#-3-步快速上手) · [新手使用说明](docs/USER_GUIDE.md) · [🤖 AI 一键主导配置 Prompt](docs/AI_SETUP_PROMPT.md) · [版本迭代记录](CHANGELOG.md) · [下载成品](https://github.com/leo-ship-baba/F50-multilink/releases)

</div>

---

![F50 Multilink 多端界面预览](docs/screenshots/preview-multi-device.png)

> **版本提醒**　`v3.2.1` 已发布（修复中兴 F50 `mu300` 固件被误识别为 `U30 Air` 的显示问题，包含 `v3.2.0` 的 F50 随身中心与热点低功耗守护），建议直接从 [Releases](https://github.com/leo-ship-baba/F50-multilink/releases/tag/v3.2.1) 下载最新版。

## 为什么做 F50 Multilink？

OpenWrt 与 PassWall 2 功能强大，但手机端打开 LuCI 后台操作繁琐、配置门槛高、小内存 5G 随身 Wi-Fi 在后台长开网页还容易发热卡顿。

**F50 Multilink** 把复杂的路由器后台浓缩成直观的现代双端应用（界面理念借鉴自 `zashboard`、`metacubexd`、`UFI-TOOLS`、`mu300-linux` 等高星开源项目）：

- **一秒开关代理与选节点**：直连路由器真实 `ubus` + PassWall 2 接口，**无需电脑运行 Clash**，内置开源通用 7 组 Clash 风格分流策略，多订阅独立隔离，写入时锁定当前设备。
- **自动绕过本机代理与蜂窝网**：Windows 采用常驻 `HttpClient`（`UseProxy=false`），Android 采用原生多网绑定（Wi-Fi + USB-C 网卡直连、`Proxy.NO_PROXY`），**电脑开着代理或手机开着 5G 流量也能毫秒直连路由器**。
- **极致轻量与后台零功耗**：Android 安装包仅 **~78 KB**，支持省电 (5s) / 实时 (2s) / 暂停三档轮询，窗口最小化、切后台或锁屏即刻停发所有请求；300+ 节点分块渲染 + 4 并发限流测速，不拖垮小内存 CPE。
- **多机型开箱即用**：完整支持 **中兴 F50 / U30 Air（OpenWrt mu300）** 的 5G 信号、锁频、温控与流量统计，同时通过 `system.board` 自动识别并优雅兼容**任意标准 OpenWrt 路由器**（无 `mu300` 或未装 PassWall 2 均平稳降级，无报错红条）。
- **可选路由端增强组件**：
  - **F50 随身中心（`vault/router/f50-center/`）**：为 F50 提供短信收件箱、实时温度曲线、按设备流量统计（`nlbwmon`）、本机广告过滤（AdGuard Home）、按需异地组网（Tailscale）、USB 保护下实验性 Wi-Fi 接收与一键服务检查。
  - **热点防锁死守护（`vault/router/f50-hotspot/`）**：定时暂停 30 / 60 / 120 分钟或「仅插 USB 期间暂停」，空闲采用 FIFO 休眠降耗，到期/拔线/重启自动恢复，彻底告别手滑关 Wi-Fi 失联。
  - **随身空间（`vault/`）**：将 CPE 的 SD 卡变成局域网 HTTPS 私有存储（网页传输、WebDAV 无线 U 盘、视频拖动播放、离线下载、PBKDF2+AES-GCM 加密配置备份）。

---

## 🤖 AI 主导现代配置（推荐）

不想手工查网卡名、写 UCI 或部署 SD 卡服务？直接把项目内置的 **[AI 主导配置 Prompt](docs/AI_SETUP_PROMPT.md)** 复制给 **Claude Code / Codex / Antigravity / Cursor / Gemini CLI**，AI 将严格遵循：

1. **只读侦察**：自动识别你的路由器型号、OpenWrt 版本、PassWall 2 状态、无线/USB 网卡名与 SD 卡挂载点；
2. **确认门禁**：先向你汇报探测结果与修改清单，经你同意后再执行任何写入；
3. **按需配置**：帮你配好客户端、热点保护、随身空间或本地私有策略（隔离在 `.gitignore` 的 `src/policies.local.js`）；
4. **验收与脱敏检查**：确保零凭据泄露、配置可回滚。

---

## 📱 支持机型与客户端矩阵

### 客户端适配（已通过 26 种视口 × 10 视图离线回归验证）

| 平台 | 覆盖设备与系统 | 核心适配特性 |
| --- | --- | --- |
| **Android APK** | Android 7.0 – 15（API 24–35）<br>小屏手机 / 全面屏 / 折叠屏内外屏 / 平板 / 横屏分屏 | 原生 `WindowInsets` 避让挖孔/刘海/手势条、软键盘自动隐藏底栏、预测性返回手势、Wi-Fi + USB-C 网卡双通道直连、`onRenderProcessGone` 崩溃自愈 |
| **Windows x64** | Windows 10 / 11<br>单屏 / 多屏混搭 DPI（100%–200%）/ 半屏分屏 / 2K / 4K | Per-Monitor DPI Aware V2、持久化 WebView2 配置与窗口位置记忆、切网自动感知、内置局域网扫码发 APK |
| **单文件 HTML** | 任意现代浏览器（同源托管 / 离线预览） | 零外部 CDN 依赖、严格 CSP、单文件 ~166 KB |

### 路由器 / CPE 兼容

| 设备类型 | 状态监控 | 代理与分流（PassWall 2） | 热点防锁死 & 随身空间 |
| --- | --- | --- | --- |
| **中兴 F50（OpenWrt mu300）** | 5G SA/NSA 信号、频段、温控、锁频、月流量、已连设备 | 完整支持（`sing-box` / `Xray`） | 完整支持（实机已验证服务部署与鉴权） |
| **中兴 U30 Air / V50（OpenWrt）** | 自动识别型号；有 `mu300` 展示全指标，无则自动降级 | 完整支持 | 按 `/etc/f50-hotspot.conf` 适配接口名 |
| **通用 OpenWrt（软路由 / MT3000 / 硬路由等）** | 自动通过 `system.board` / `system.info` / `luci-rpc` 展示型号、内存、WAN、Wi-Fi、终端 | 已装 PassWall 2 完整支持；未装时优雅占位，设备监控仍可用 | 可按需部署（支持 `uci.commit` 鉴权回退） |

---

## 🚀 3 步快速上手

> 完整图文/问答教程请看 **[新手使用说明 (docs/USER_GUIDE.md)](docs/USER_GUIDE.md)**。

1. **下载成品**：前往 [Releases](https://github.com/leo-ship-baba/F50-multilink/releases) 下载 `F50-Multilink-Windows-x64.zip`（Windows 绿色免安装）或 `F50-Multilink.apk`（Android 手机/平板）。
2. **连接设备**：电脑插 USB-C / 连路由器 Wi-Fi，或手机连路由器 Wi-Fi（无需关闭本机代理或手机流量）。
3. **输入地址登录**：填路由器管理地址（F50 常见为 `192.168.77.1`，通用 OpenWrt 常见为 `192.168.1.1`）与 OpenWrt 账号密码，即可开始控制。

---

## 🔒 安全与隐私设计

- **零个人配置残留**：开源仓库不包含任何硬编码密码、私钥、签名密码、私有订阅、机场域名、IMEI 或设备证书指纹。
- **登录与地址限制**　应用只在当前会话内使用管理密码。每次启动或切换设备都需要重新输入。原生桥接仅允许 HTTP 访问 RFC1918 私网 IPv4 或 `127.0.0.1`，禁用自动重定向，按流读取并限制单次响应为 8 MiB。HTTP 明文传输，请仅在可信网络中使用。
- **分流写入保护**　修改 PassWall 2 前检查待提交变更，写入期间禁止切换设备。写入或校验失败、设备明确拒绝提交时，客户端尝试撤回当前会话中 PassWall 2 的待提交改动。提交时若连接中断，请先回读配置确认结果。
- **随身空间防误写系统盘**：`f50vault` 校验目标必须为内核直接挂载的独立可写 SD 卡块设备（`mmcblk`），写入前预留 256 MiB 余量；WebDAV 禁用递归删除与备份目录访问；配置备份使用独立密码 PBKDF2-SHA256（600,000 次）+ AES-256-GCM 加密。

---

## 🛠️ 本地构建与测试

```powershell
# 在仓库根目录安装锁定的构建和测试依赖（Node.js 20+，Windows 需已安装 Edge）
npm ci --ignore-scripts

# 1. 构建单文件开源前端（默认使用通用模板 src/policies.js）
$env:PYTHONUTF8 = '1'
python -B build.py
# 如本地放置了 gitignored 的私有策略 src/policies.local.js，可加 --local-policies

# 2. 构建并验证 Windows x64 客户端（需 .NET Framework 4.x + qrcode-generator）
python -B pack.py --check
python -B pack.py

# 3. 构建并签名 Android APK（需 JDK 17+ 与 Android SDK 34）
# 可选：通过环境变量传入正式签名库，未设置时自动在 work/ 生成本地临时签名
# $env:F50_KEYSTORE='...'; $env:F50_KEY_ALIAS='...'; $env:F50_KS_PASS='...'
python -B pack_apk.py

# 4. 运行 26 视口 + 多型号路由 + 回滚保护全量离线回归测试
npm test

# 5. （可选）编译 ARM64 随身空间存储服务与 Windows 解密工具（需 Go 1.26+）
python -B build_storage.py
```

---

## 📂 仓库结构

```text
F50-multilink/
├── src/                        # 前端与 Windows 桌面宿主源码
│   ├── index.html / style.css  # 响应式界面（安全区 / 深浅双色 / 宽屏 / 折叠屏）
│   ├── app.js / f50api.js      # 状态机、防抖退避、多型号 OpenWrt ubus 适配层
│   ├── center.js               # F50 随身中心（短信/温度/用量/广告过滤/组网/无线接入）
│   ├── policies.js             # 开源通用 7 组 Clash 风格分流模板（零私有数据）
│   ├── routing.js / node-tools.js # 订阅隔离编译器（FLxxxxxxxx）与地区/延迟工具
│   └── Launcher.cs / windows.js   # Windows WebView2 Per-Monitor DPI v2 宿主
├── android/                    # Android 原生 WebView 工程（API 24-35，零第三方依赖）
├── vault/                      # 可选：Go 编写的 SD 卡随身空间服务 & 路由器守护脚本
│   └── router/
│       ├── f50-center/         # F50 随身中心路由端 CGI、无线接收与离线部署脚本
│       ├── f50-hotspot/        # 热点防锁死定时/USB 守护（FIFO 低功耗休眠）
│       └── f50-guard/          # SD 卡拔卡检测与安全卸载守护
├── tests/                      # regression.cjs（26 视口/隔离回滚）+ center.cjs（随身中心）
├── docs/
│   ├── USER_GUIDE.md           # 面向新手的通俗使用说明
│   ├── AI_SETUP_PROMPT.md      # AI 主导配置与新机型适配 Prompt
│   └── screenshots/            # 脱敏示例数据预览图
├── build.py / pack.py / pack_apk.py / build_storage.py
├── CHANGELOG.md                # v1.0 → v3.2.1 完整版本迭代记录
└── LICENSE                     # MIT License
```

---

## 致谢与许可

界面与交互设计参考并致谢以下优秀开源项目：
[Zephyruso/zashboard](https://github.com/Zephyruso/zashboard)、[MetaCubeX/metacubexd](https://github.com/MetaCubeX/metacubexd)、[kanoqwq/UFI-TOOLS](https://github.com/kanoqwq/UFI-TOOLS)、[dikeckaan/mu300-linux](https://github.com/dikeckaan/mu300-linux)、[xiaorouji/openwrt-passwall2](https://github.com/xiaorouji/openwrt-passwall2)。

本项目基于 **[MIT License](LICENSE)** 开源。`vendor/WebView2/` 中的 Microsoft WebView2 运行时桥接库遵循随附的 [WebView2-LICENSE.txt](vendor/WebView2/WebView2-LICENSE.txt) 与 [WebView2-NOTICE.txt](vendor/WebView2/WebView2-NOTICE.txt)。
