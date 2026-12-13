## v0.3.13（2026-12-13）

- 文件保存期间可以继续编辑。新输入会保留为未保存修改，重复按保存快捷键不会重复写入。原文件统一使用 CRLF 时，保存后保留该换行格式。
- 在设置中切换工作目录或执行设备时，当前文件有未保存修改会要求明确确认。新会话创建失败时，输入框会恢复文字和图片。
- 终端增加复制按钮。命令结束时先接收最后一段输出，再显示退出状态。长时间使用时会省略较早的终端记录并显示提示。
- 小上下文按预算保留常用文件工具。推理服务使用 CR、LF 或 CRLF 换行时，分片传输的事件都能正常解析。

本次在 Apple Silicon Mac 上完成前端、Rust 和浏览器测试。测试使用模拟推理服务，真实模型性能和不同平台的安装体验仍需分别验收。

## 下载

- macOS 14+：Apple Silicon 下载 `macOS-arm64.dmg`；Intel 下载 `macOS-x64.dmg`。
- Windows x64：下载 `Windows-x64-setup.exe` 或 `Windows-x64.msi`。
- Linux x64：Debian／Ubuntu 下载 `.deb`，其他兼容环境可尝试 `.AppImage`；后者可能需要 FUSE 2 运行库（Ubuntu 24.04 为 `libfuse2t64`）。
- `SHA256SUMS` 可用于核对下载文件；`.sig`、`latest.json` 和 macOS `.app.tar.gz` 供应用更新器使用。原有 0.3.1 及后续版本用户可以通过应用内更新；0.3.0 没有更新器，需手动安装一次。

这是开发预发布版。macOS 安装包未经过 Apple Developer ID 签名及公证，Windows 安装包未经 Authenticode 签名，系统可能显示安全提示。Windows、Linux 和 Intel Mac 的真实设备安装及更新仍需分别验收；自动化构建和校验不代表这些设备已完成验收。
