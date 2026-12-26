# OpenWrt SD 卡安全挂载守护（f50-guard）

本目录提供一套可选的 OpenWrt 开关机保护脚本（`guard` + `f50vault.init`），用于在启用「随身空间」存储服务时防止异常断电、换卡或脏卷导致的数据损坏。

## 核心保护机制

1. **卡身份强绑定**：通过读取 SD 卡硬件 CID 与 exFAT 卷 UUID 的组合 SHA-256（保存在 `/etc/f50vault/card.sha256`）识别指定存储卡，换卡或格式异常时拒绝挂载。
2. **启动前只读体检**：挂载前强制执行 `fsck.exfat -n`（只读检查，绝不自动修复或格式化），并检查 exFAT 卷状态标志位（偏移 106 字节为 `0000`）；若检测到上次异常掉电留下的脏位，立即拒绝挂载并写入系统日志，提示用户人工离线核查。
3. **安全关机自动弹出**：注册 `START=96` / `STOP=12`（`procd` 托管）。停止服务或关机时等待 `f50vault` 退出后自动 `sync` + `umount`，确保卷状态清零。

## 部署配置项（`/etc/f50vault/`）

| 文件 | 说明 | 示例 |
|---|---|---|
| `/etc/f50vault/mount` | 存储卡挂载点 | `/mnt/f50sd` |
| `/etc/f50vault/lan` | 路由器局域网 IPv4 | `192.168.77.1` |
| `/etc/f50vault/dev` | 可选，SD 卡分区设备节点 | `/dev/mmcblk1p1` |
| `/etc/f50vault/card.sha256` | `printf '%s/%s' "$CID" "$UUID" \| sha256sum` 摘要 | 64 位十六进制 |
| `/etc/f50vault/fsck.exfat` | 可选，`exfat-fsck` 可执行文件（或系统 `PATH` 内已安装） | 来自对应 OpenWrt 架构包 |

## 安全提示

- 首次连接 `https://<路由器IP>:8787/` 时，请务必与终端输出的自签证书 SHA-256 指纹核对后再输入访问码。
- 拔卡或断电前请先停止服务（`/etc/init.d/f50vault stop`）并确认卸载完成。
- 切勿将设备专属的 `/etc/f50vault/access`、`device.key` 或 `card.sha256` 提交到公共仓库。
