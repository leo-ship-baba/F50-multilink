# F50 随身中心路由端组件（`f50-center`）

本目录提供面向 **中兴 F50 / MU300（OpenWrt 25.12.5 / aarch64_generic）** 的可选路由端扩展脚本，用于支撑客户端「我的设备 → 随身中心」面板中的高级能力：

- **分设备用量统计**（`nlbwmon`）
- **本地 DNS 广告过滤**（`AdGuard Home`，仅监听回环 `127.0.0.1`，保留 `dnsmasq` 转发，支持离线过滤列表与域名白名单）
- **按需异地组网**（`Tailscale`，默认停用，不接管 DNS，不自动发布子网或出口路由）
- **实验性 Wi-Fi 接收模式**（`station` / `station.init`，仅限已确认 USB 管理连接时预约下一次启动接入 WPA2 网络，重启或链路断开自动回退热点）
- **统一鉴权接口**（`center.cgi` → `/www/cgi-bin/f50-center`，强制校验当前 OpenWrt 管理员 `ubus` 会话的 `uci.commit` 权限，仅接受固定白名单操作，无任意命令执行）

## 文件清单

| 文件 | 作用 |
| --- | --- |
| `center.cgi` | 随身中心本地 CGI 门面（部署至 `/www/cgi-bin/f50-center`） |
| `station` / `station.init` | 单次启动 Wi-Fi 接收与自动回退热点脚本（部署至 `/usr/libexec/f50-station` 与 `/etc/init.d/f50-station`） |
| `seed.init` | 启动时初始化 AdGuard Home 离线过滤规则缓存（部署至 `/etc/init.d/f50-seed`） |
| `adguard.yaml` | AdGuard Home 最小化配置模板（自动探测空闲回环端口并复用现有上游 DNS） |
| `defaults` | 当系统未提供两个 IPv4 上游 DNS 时的备用公共解析地址 |
| `install.sh` | 离线预检、安装与回退脚本（依赖 OpenWrt 签名仓库包与 `f50-hotspot` 守护） |

## 部署前提与安全说明

1. 仅限通过 **USB 数据线直连** 管理且已部署 `f50-hotspot` 热点保护守护的设备使用。
2. 安装前请确保热点处于正常开启状态、无未提交的 UCI 变更，且先暂停 PassWall / PassWall 2 以避免 DNS 端口或转发配置冲突。
3. 短信读取与芯片温度曲线无需部署本目录脚本，客户端直接复用现有 `mu300dash` 与前台设备读数；未部署本组件时，其余随身中心卡片会提示未就绪，不影响原有功能。
4. 如需离线部署，请按 `install.sh` 要求从官方 OpenWrt 仓库获取对应架构签名索引与软件包（`adguardhome`、`nlbwmon`、`tailscale`、`wpa-cli`、`ca-bundle` 等）并校验签名，切勿将本目录文件上传至 LuCI 固件升级页。
