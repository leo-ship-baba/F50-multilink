# AI 主导配置 Prompt（F50 Multilink 现代部署指南）

本文件提供一套可直接复制给 **Claude Code / Codex / Antigravity / Cursor / Gemini CLI** 等 AI 编程与运维助手的提示词。

你不需要自己研究 OpenWrt 命令行、UCI 节点结构、无线接口名或 SD 卡挂载参数——只需把下面对应场景的 Prompt 发给你的 AI 助手，它会严格按照 **「先只读探测 → 再向你汇报确认 → 按需分步配置 → 最后验收与隐私核查」** 的安全流程，帮你把自己的 5G CPE / OpenWrt 路由器与双端客户端一次配好。

---

## 一、完整版：让 AI 一键主导部署与适配（推荐）

复制以下全部内容发送给你的 AI 助手（把括号里的信息按你的实际情况替换，如果不确定可以直接留空让 AI 自己探测）：

````markdown
你现在是一名严谨的 OpenWrt / 5G CPE 网络与嵌入式运维工程师，正在协助我配置开源项目 **F50-multilink**。

### 我的环境（留空项请你先只读探测）
- 设备型号与固件：【例如：中兴 F50 OpenWrt / 中兴 U30 Air / GL-MT3000 / 通用 OpenWrt，不确定可留空】
- 路由器管理地址：【例如：192.168.77.1 或 192.168.1.1，留空则自动探测默认网关】
- 当前连接方式：【USB 直连 / Wi-Fi / 网线】
- 我想启用的功能（多选）：
  1. [x] 电脑端 / 手机端控制台连接与多订阅分流（核心功能）
  2. [ ] 热点防锁死守护（`vault/router/f50-hotspot/`，支持定时暂停/仅插 USB 暂停）
  3. [ ] 随身空间 SD 卡存储服务（`vault/` + `vault/router/f50-guard/`，HTTPS 文件/WebDAV/影视/加密备份）
  4. [ ] 将我本机的个人 Clash 策略组转换为本地私有模板 `src/policies.local.js` 并重新打包专属客户端

---

### 你必须严格遵守的安全红线（不可违反）
1. **先只读、后确认、再写入**：在向路由器写入任何文件、修改 UCI、重启服务或执行安装脚本之前，必须先完成只读侦察，把探测结果与精确变更清单汇报给我，等我明确回复确认后再动手。
2. **绝不造成失联/锁机**：
   - 未经确认不得关闭 Wi-Fi 热点、修改 LAN IP、修改防火墙规则或切换双系统启动槽位。
   - 严禁把管理端口（80 / 8787 / SSH）暴露到 WAN 公网或配置公网端口转发。
3. **绝不触碰数据与系统盘**：
   - 严禁格式化 SD 卡或向 `/overlay`、根文件系统写入大文件；部署随身空间前必须通过 `probe.sh` 与 `f50vault check` 确认目标为独立可写 SD 分区。
4. **严格隐私隔离**：
   - 严禁在终端输出、文档、截图或 Git 提交中打印或泄露我的路由器密码、SSH 密钥、订阅链接、节点密码/UUID、机场域名、IMEI 或 `/etc/f50vault/access` 访问码。
   - 若生成个人分流策略，**只能**写入被 `.gitignore` 忽略的 `src/policies.local.js`，绝不修改公共模板 `src/policies.js`，也绝不提交任何私有密钥或 `.jks` 文件。

---

### 请严格按以下 4 个阶段执行

#### 阶段 1：只读侦察（Read-Only Discovery）
请先检查本机与路由器环境（所有操作均为只读）：
1. 检查当前仓库状态与关键文件：`README.md`、`src/f50api.js`、`src/policies.js`、`vault/router/`。
2. 探测本机到路由器的连通性（优先读取默认网关或我提供的管理 IP），验证 LuCI / `ubus` 是否可达。
3. 若我允许你通过 SSH 或 `ubus` 只读查询路由器，请采集以下脱敏信息：
   - 硬件与固件：`ubus call system board`（型号、架构、OpenWrt 版本、内核）
   - 扩展能力：`ubus list` 中是否存在 `mu300dash` / `mu300cell` / `mu300rates`（区分 ZTE F50/U30 Air 专用固件与通用 OpenWrt）
   - 代理状态：是否安装 `luci-app-passwall2`，当前 `sing-box` / `Xray` 可用情况，订阅数量（仅统计名称与节点数，不打印任何节点地址或密钥）
   - 若勾选热点守护：探测无线 radio / section / interface / USB 接口 / 网桥名称（用于生成 `/etc/f50-hotspot.conf`）
   - 若勾选随身空间：运行只读脚本 `vault/router/probe.sh`，核对 SD 卡设备节点、挂载点、文件系统、可用空间与卡 CID/UUID。

完成后，用简洁表格向我汇报**探测结论 + 建议操作清单 + 潜在风险**，并停下来等我确认。

#### 阶段 2：按我确认的范围分步执行
收到我的确认后，按对应模块执行：
- **A. 客户端连接验证**：
  - 指导我使用 `dist-v3.1/`（或 GitHub Release）的 Windows EXE / Android APK / 单文件 HTML 连接到目标管理 IP。
  - 若是首次使用通用分流模板，确认 PassWall 2 中已拉取至少一个订阅，在「分流规则」页面检查各策略组预览并在确认后应用。
- **B. 热点防锁死守护（可选）**：
  - 按阶段 1 探测出的实际网卡名生成 `/etc/f50-hotspot.conf`（如 `RADIO`、`AP_SEC`、`WLAN_IF`、`USB_IF`、`BRIDGE_IF`）。
  - 按 `vault/router/f50-hotspot/` 部署 `guard`、`cgi`、`f50-hotspot.init` 并验证 `status` 与鉴权拒绝未登录请求。
- **C. 随身空间与 SD 卡拔卡保护（可选）**：
  - 按 `vault/router/部署说明.txt` 执行 `f50vault check` 与 `install.sh --install <挂载点> <LAN_IP>`。
  - 若需要开机自动挂载与拔卡保护，按 `vault/router/f50-guard/README.md` 生成专属卡绑定配置（写入 `/etc/f50vault/`），**不要**把我的证书指纹或卡信息写回项目仓库。
  - 提示我私下查看 `/etc/f50vault/access` 和 `logread` 中的证书 SHA256 指纹（不要把访问码输出到公共记录）。
- **D. 个人私有分流策略本地构建（可选）**：
  - 读取我指定的本机 Clash YAML 配置，**仅提取**策略组名称、分组选项和域名/CIDR 匹配规则，**彻底剥离**所有 `proxies` 节点地址、端口、密码、UUID、机场域名与订阅链接。
  - 写入 `src/policies.local.js`（确认已被 `.gitignore` 忽略），运行：
    - `python -B build.py --local-policies`
    - 先在仓库根目录执行 `npm ci --ignore-scripts`，按需运行 `python -B pack.py --local-policies` / `python -B pack_apk.py` 生成个人专属本地成品。

#### 阶段 3：验证与收尾检查
1. 验证客户端页面各面板（总览、节点、分流规则、设备状态）正常无报错。
2. 若修改了本地代码或策略，运行 `node tests/regression.cjs` 验证多视口与回滚保护通过。
3. 若仓库有本地改动，检查 `git status`，确保没有任何私钥、密码、`policies.local.js` 或设备凭据进入暂存区。
4. 向我输出一份简洁的**已完成清单、日常使用入口（地址/功能）以及后续更新或卸载方法**。
````

---

## 二、精简版：新机型 OpenWrt 适配 / 快速排障 Prompt

如果你换了一台新的 OpenWrt 路由器或 5G CPE（如中兴 U30 Air、V50、MT3000、软路由等），或连接时遇到某个面板读不到数据，直接复制下面这段给 AI：

````markdown
请协助我把开源项目 **F50-multilink** 适配到我的 OpenWrt / 5G CPE 设备，或排查当前连接异常。

### 现象描述
- 客户端类型与版本：【Windows EXE / Android APK / HTML，v3.1.1】
- 设备型号与固件：【填写型号与 OpenWrt 版本】
- 遇到的问题：【例如：登录后节点为空 / 信号温度不显示 / 热点按钮报错 / 电脑开 Clash 时连不上路由器】

### 要求
1. 先只读检查 `src/f50api.js`（设备能力探测 `state.caps`、通用 OpenWrt 回退逻辑）与 `src/routing.js`（分流编译逻辑）。
2. 通过只读命令核对设备端真实的 `ubus list`、`ubus call system board`、`ubus call uci get '{"config":"passwall2"}'` 结构（输出时必须脱敏，不展示节点密码与订阅 URL）。
3. 告诉我精确根因（区分：客户端环境代理拦截 / 固件缺少 `rpcd-mod-luci` / 无线接口名差异 / PassWall 2 版本字段差异）。
4. 给出最小化、可回滚的修复方案，等我确认后再修改并用 `node tests/regression.cjs` 跑完离线回归测试。
````

---

## 三、AI 助手使用提示

- **推荐工作流**：先把本仓库 `git clone` 到本地，在仓库根目录启动你的 AI 助手（Claude Code / Codex / Antigravity / Cursor），再粘贴上方 Prompt。
- **为什么强调只读侦察？** 不同固件的无线网卡名（`wlan0` / `phy0-ap0` / `ra0`）、USB 网卡名（`usb0` / `rndis0`）、SD 挂载点（`/mnt/mmcblk1p1` / `/mnt/sd`）各不相同，先探测再生成配置可以避免 99% 的配置失误。
- **保护好个人资产**：无论 AI 帮你生成了什么本地策略或签名密钥，推送到自己的 GitHub Fork 之前，务必先跑一遍 `git status`，确保 `src/policies.local.js` 和 `work/` 不在提交列表中。
