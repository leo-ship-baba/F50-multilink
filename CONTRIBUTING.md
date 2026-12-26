# 参与贡献 (Contributing)

欢迎为 **F50 Multilink** 提交 Issue、PR、机型适配反馈或文档改进！

## 开发与本地验证

在仓库根目录用 Node.js 20+ 执行 `npm ci --ignore-scripts`，安装锁定版本的二维码库和 Playwright。Windows 测试使用本机 Edge，其他平台先执行 `npx playwright-core install chromium`。

1. **构建单文件前端**（默认使用开源通用分流模板 `src/policies.js`）：
   ```bash
   python3 -B build.py
   ```
   > 如需在本地测试个人私有 Clash 规则，请放入被 `.gitignore` 忽略的 `src/policies.local.js`，然后运行 `python3 -B build.py --local-policies`。**切勿**将个人订阅、节点密钥或机场域名提交至公共仓库。

2. **运行离线多机型回归测试**（需 Node.js 20+ 与 `playwright-core`）：
   ```bash
   npm test
   ```

3. **构建与测试可选的「随身空间」后端**（需 Go 1.26+）：
   ```bash
   cd vault
   go vet ./...
   go test -v ./...
   ```

4. **Windows 客户端打包**（需 Windows + .NET Framework 4.x + `qrcode-generator`）：
   ```powershell
   $env:PYTHONUTF8='1'
   python -B pack.py --check
   python -B pack.py
   ```

5. **Android APK 打包**（需 JDK 17+ 与 Android SDK Build-Tools 34+）：
   ```powershell
   $env:PYTHONUTF8='1'
   # 可选：通过环境变量传入自定义签名库；未设置时自动在 work/ 生成临时本地密钥
   # $env:F50_KEYSTORE='path/to/release.jks'; $env:F50_KEY_ALIAS='...'; $env:F50_KS_PASS='...'
   python -B pack_apk.py
   ```

## 提交规范

- 保持零硬编码凭据、零外网遥测、原生桥接仅放行私网 IPv4 / 回环地址。
- 修改路由、UCI 写入或热点保护逻辑时，请补充或更新对应的离线模拟用例，确保失败时可安全回滚、无锁机风险。
- UI 变更请通过 `tests/regression.cjs` 覆盖 26 种手机 / 折叠屏 / 平板 / 桌面视口，确保无横向溢出。
