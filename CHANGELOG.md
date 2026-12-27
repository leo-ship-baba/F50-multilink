# 版本迭代记录 (Changelog)

本项目完整保留了从早期桌面原型到多端多机型 OpenWrt 控制台的演进历程。以下按真实开发迭代顺序记录每个里程碑版本的核心变化。

---

## v3.2.1 — 修正中兴 F50（mu300）型号误识别（2026-12-27）

- 修复 `friendlyDeviceName` 中 `/u30/i` 缺少词边界导致中兴 F50（`mu300` 固件名包含子串 `u30`）被误显示为「中兴 U30 Air」的问题。
- 为 `u30`、`v50|mu3351`、`f50|mu300|ums9620` 型号正则补充词边界匹配，并在 `tests/regression.cjs` 增加 `mu300` / `U30 Air` / `V50` / 通用 OpenWrt 的离线型号识别回归测试。

---

## v3.2.0 — F50 随身中心与热点低功耗守护（2026-12-27）

**主题**：在保持多型号 OpenWrt 优雅兼容与零个人配置原则的基础上，为 F50 新增模块化**「随身中心」**面板与路由端可选组件，同时优化热点保护守护的待机功耗。

### 新增功能
- **F50 随身中心面板（`src/center.js` + `F50API.center`）**：
  - 在「我的设备」页顶部为 F50 / `mu300` 设备新增 8 宫格随身中心入口（通用 OpenWrt 自动隐藏，不产生干扰）：
    - **短信收件箱**：按需分页读取与查看短信正文（不本地持久化、防 HTML 注入转义）。
    - **温度曲线**：复用前台设备读数绘制本次连接的 SoC 温度趋势折线图与极值，切换设备自动清空。
    - **设备用量**：对接路由端 `nlbwmon`，按终端展示上下行累计流量并自动匹配设备备注名。
    - **广告过滤**：对接本机回环 AdGuard Home，支持开关过滤保护、查看拦截计数与管理白名单域名。
    - **异地组网**：按需启停 Tailscale（不接管 DNS、不发布子网/出口），展示登录授权链接。
    - **无线接入（实验性）**：仅在确认 USB 管理连接且满足安全前提时，预约下次启动接入指定 WPA2 上级 Wi-Fi，重启或链路断开自动恢复热点。
    - **随身空间**与**服务检查**：直达随身空间入口，并一键核验路由端各组件与移动网络出口状态。
- **可选路由端组件（`vault/router/f50-center/`）**：
  - 新增统一鉴权门面 `center.cgi`（校验当前管理员 `ubus` 会话的 `uci.commit` 权限与固定操作白名单）、单次启动无线接入守护 `station` / `station.init`、AdGuard Home 回环模板与离线预检/安装/回退脚本 `install.sh`。
- **热点守护低功耗唤醒（`vault/router/f50-hotspot/guard`）**：
  - 空闲无定时计划时改为命名管道（FIFO）休眠等待（最长 300 秒周期唤醒），操作时即时唤醒，减少小内存设备常驻轮询开销；同时联动 `f50-station` 状态检测与恢复。

### 细节与测试改进
- **客户端与构建改进**：
  - 移除已连设备列表中 `192.168.77.200` 的硬编码 USB 判断，统一按接口/主机特征识别；随身空间弹窗补充照片上传与离线下载指引。
  - `build.py --local-policies` 升级为基于开源模板 `policies.js` 的合并覆写模式（`Object.assign`），构建目录升级至 `dist-v3.2`。
- **自动化回归测试扩展**：
  - 新增 `tests/center.cjs` 覆盖 6 种视口下的全部随身中心卡片交互、XSS 转义校验与未部署组件时的优雅报错，纳入 `npm test` 与 GitHub Actions CI。

---

## v3.1.1 — 多设备写入和登录保护（2026-12-26）

- 每次登录创建独立会话，分流写入期间锁定设备，拒绝从旧设备带入的分流计划。
- 移除记住密码和自动登录，清除当前应用存储中的旧版密码。修改设备地址或账号时清空密码框。
- 写入前检查 UCI 待提交变更。明确提交失败时尝试撤回 PassWall 2 待提交改动，未收到提交结果时提示回读。
- 限制管理地址为规范私网 IPv4 或 127.0.0.1。禁用自动重定向，Windows 按流限制响应大小。
- 在仓库根目录提供 npm 依赖清单和锁文件。增加设备切换、密码清理、地址校验及提交异常的离线回归测试。

## v3.1.0 — 开源发布、多型号适配与多端稳定性升级（2026-12）

**主题**：从面向单台 F50 的个人工具，全面升级为面向社区的**多型号 OpenWrt / 5G CPE 双端极简控制台**，并完成隐私脱敏与 AI 主导配置支持。

### 新增功能
- **多型号 OpenWrt 自动识别与优雅降级**：
  - 登录后自动调用 `ubus system.board` 识别设备型号（中兴 F50、U30 Air、V50 或任意标准 OpenWrt 路由器）。
  - 自动探测 `mu300` 蜂窝扩展与 `passwall2` 插件能力：通用 OpenWrt 自动回退至标准 `system.info` / `network.interface.dump` / `network.device.status` / `luci-rpc` 接口，无 `mu300` 或无 PassWall 2 时平稳隐藏/占位，不再弹出同步失败红条。
- **开源通用分流策略模板 + 任意订阅自动隔离**：
  - 彻底移除私有机场策略快照，内置干净的通用 7 组策略模板（节点选择、自动选择、海外 AI、国际流媒体、港台影音、游戏与开发、国内直连）。
  - 新增 FNV-1a 确定性键名生成器（`FLxxxxxxxx`），任意用户自定义的 PassWall 2 订阅名均可获得互不冲突的独立分流配置，同时兼容 `sing-box` 与 `Xray`。
  - 支持可选的本地私有策略覆盖（gitignored `src/policies.local.js` + `build.py --local-policies`）。
- **多设备快速切换**：登录窗展示最近连接过的设备（仅保存主机地址、用户名与型号，绝不保存密码），支持跨多台路由器一键填入切换。
- **AI 主导配置工作流**：新增 [`docs/AI_SETUP_PROMPT.md`](docs/AI_SETUP_PROMPT.md) 与新手指南 [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md)。

### 多端适配与稳定性加固
- **Android（API 24–35 / Android 7.0–15）**：
  - 新增原生 `WindowInsets` 注入 `--safe-top/bottom/left/right` 及软键盘 `ime-open` 类，全面适配挖孔屏、刘海屏、全面屏手势条、横屏与折叠屏。
  - 原生网络路由同时支持 Wi-Fi 与 USB-C / 以太网（`TRANSPORT_WIFI` + `TRANSPORT_ETHERNET`）按目标子网打分绑定；注册 `NetworkCallback` 自动感知切网并通知前端。
  - 支持 API 30+ `WindowInsetsController`、API 33+ 预测性返回手势（`OnBackInvokedCallback`）、`resizeableActivity="true"` 分屏与折叠屏无缝切换。
  - 新增 8 MiB 响应体上限保护与 `onRenderProcessGone` WebView 崩溃自动恢复。
- **Windows（Windows 10 / 11）**：
  - 升级为 **Per-Monitor DPI Aware V2**，解决多屏不同缩放（100% / 125% / 150% / 200%）下的模糊与布局错位。
  - WebView2 用户配置迁移至持久化 `%LOCALAPPDATA%\F50-multilink\WebView2` 并自动清理旧版残留 `.wv2-*` 目录；支持记忆窗口尺寸与位置。
  - 新增 `NetworkAddressChanged` 防抖监听自动识别网关切换，新增 8 MiB 响应体上限。
- **前端并发与防抖稳定性**：
  - 引入 `app.epoch` 请求代际令牌，切设备或重连时自动丢弃过期的旧异步响应，杜绝状态串台。
  - 轮询新增指数退避（异常时自动拉长至 12s / 30s，恢复后立即重置），新增 `Ctrl+R` / `F5` 快捷刷新。
  - 修正了 `Routing.scope` 策略安装状态与 PassWall 2 包安装状态的字段命名冲突（分离 `pwInstalled` 与 `installed`）。
  - 路由端 `f50-guard` 与 `f50-hotspot` 全面去硬编码，支持配置文件覆盖与标准 OpenWrt `uci.commit` 鉴权回退。
- **验证覆盖**：离线 Playwright 回归套件 `tests/regression.cjs` 通过 **26 种手机 / 折叠屏 / 平板 / 桌面视口 × 10 视图**、安全区/IME 模拟、三种路由器模式及热插拔/回滚保护检查（0 溢出、0 报错）。

---

## v3.0.1 — 热点防锁死守护（2026-12）

- 新增纯内存运行的路由器端热点保护守护（`vault/router/f50-hotspot/`）：
  - 支持定时暂停热点 **30 / 60 / 120 分钟**（基于单调时钟 `/proc/uptime`，到点自动恢复）。
  - 支持 **「仅插 USB 期间暂停」**（由路由端通过连接地址、ARP 邻居表与网桥 FDB 核验真实 USB 来源，拔线后自动恢复；Wi-Fi 客户端无法误触发）。
  - 运行时暂停，重启设备或重启服务自动恢复热点，彻底避免关闭 Wi-Fi 后失联锁机。
- CGI 接口强制校验已登录的 OpenWrt 管理员 `ubus` 会话，拒绝未授权或伪造请求。

---

## v3.0 — 随身空间（SD 卡 HTTPS 私有存储服务）（2026-12）

- 新增 Go 编写的轻量级 ARM64 OpenWrt 存储服务 `vault/`（内存限制 `GOMEMLIMIT=72MiB`），监听局域网 `https://<LAN_IP>:8787/`：
  - **严格系统盘保护**：启动与写入前强制校验目标路径必须为独立可写 SD 卡块设备分区，绝不写入 `/overlay` 或系统盘；写入前预留 256 MiB 安全余量，支持原子重命名与残文件清理。
  - **无线 U 盘（WebDAV `/dav/`）**：支持主流文件管理器与播放器挂载浏览、下载、创建目录与上传（禁用递归删除与备份区访问，降低误删风险）。
  - **影音库与 Range 拖动播放**：自动扫描视频文件并支持原生断点拖动播放。
  - **离线下载**：仅放行公网 HTTP/HTTPS 80/443 直链（防 SSRF），支持进度查看与随时取消。
  - **OpenWrt 配置加密备份与离线解密**：调用 `sysupgrade -b` 后采用 PBKDF2-HMAC-SHA256（600,000 次迭代）+ AES-256-GCM 独立密码加密保存，配套 Windows 本地体验与离线 `.f50` 解密工具。
- 新增 `vault/router/f50-guard/` 拔卡检测与安全卸载守护脚本。

---

## v2.1 — 多订阅作用域隔离与离线策略编译（2026-12）

- 引入订阅作用域隔离机制（`src/routing.js`）：顶部切换订阅仅切换浏览范围，为各订阅独立维护收藏、搜索与 PassWall 2 分流目标，严格拦截跨订阅节点误绑。
- 写入路由器前采用「修改预览 → 明确确认 → UCI 原子提交」流程，遇到未提交挂起变更主动中止，写入失败自动 `uci revert` 回滚。
- 新增 `src/node-tools.js` 统一处理 28+ 国家/地区旗帜与名称识别、延迟升序/降序/地区排序，优化移动端防回弹滚动、设备自定义别名与多设备布局回归测试。

---

## v2.0 — 架构重构：零子进程直连真实 OpenWrt 与 PassWall 2（2026-12）

- **彻底移除早期原型中误连本机 Clash 与假数据的实现**，全面对接真实 OpenWrt `ubus`（`mu300dash` / `mu300cell` / `mu300rates` / `uci`）与 LuCI PassWall 2 接口。
- **双端零子进程原生直连引擎**：
  - Windows 端（`Launcher.cs` + WebView2）采用常驻 `HttpClient`（`UseProxy=false` + HTTP/1.1 Keep-Alive），无视电脑本机系统代理直连路由器，内置局域网扫码发 APK 功能。
  - Android 端（`MainActivity.java` 原生 WebView，仅 ~78 KB，无重型框架）采用 4 线程池 `HttpURLConnection` + `Proxy.NO_PROXY` + `Network.openConnection` 优先走 Wi-Fi，开蜂窝流量也能直连 CPE。
- **低功耗分级轮询与大列表提速**：
  - 实时网速仅拉取 ~120 字节的轻量计数器；切后台、最小化或锁屏即刻暂停全部定时器（后台 0 耗电）。
  - 300+ 节点列表采用分块渲染 + `content-visibility: auto` + 80ms 防抖搜索 + 4 并发限流测速队列。

---

## v1.0 – v1.2 — 早期 UI 探索与桌面原型（2026-12）

- **v1.0**：初版 CPE 控制面板视觉与交互原型（借鉴 `zashboard`、`metacubexd`、`UFI-TOOLS`、`mu300-linux` 等开源项目的现代卡片化仪表盘理念），确立浅色/深色双主题与单文件前端构建思路。
- **v1.1**：补充桌面 WebView2 封装探索、设备卡片与基础移动端响应布局。
- **v1.2**：早期混合演示原型（曾短暂桥接电脑本地代理端口与模拟指标，随后在 v2.0 中被彻底重写并替换为全真实 OpenWrt 接口）。
