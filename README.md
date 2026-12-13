# Gemma Harness

面向本地 Gemma 模型的桌面编程与电脑操作工作台。模型推理和工具执行可以分别放在本机或其他设备上。

![Gemma Harness 浅色模式主页](docs/images/home-light.png)

*浅色模式主页，空工作区界面预览。*

## 主要功能

- **编程工作台**：对话中读取和修改项目文件、搜索代码、运行命令，并查看工具执行过程与 Git 差异。
- **电脑与浏览器操作**：通过浏览器和原生桌面工具观察界面、执行操作；可添加图片供具备视觉能力的模型使用。
- **灵活连接**：连接 LM Studio、llama.cpp 或兼容的推理服务，也可运行本地 GGUF 模型；支持将任务发送到已配对的执行设备。
- **本地工作区**：管理项目与会话，在本地保存历史，并调整主题、配色和字体。
- **版本与更新**：在设置中查看当前版本、检查并安装已验证签名的更新。

文件编辑器支持 Ctrl+S 或 ⌘S。保存时可以继续输入，新修改需再次保存。切换目录前请先保存编辑内容。终端右上角可复制当前保留的命令和输出，单独输入 `clear` 可清空显示。超长记录会自动省略早期内容。

## 下载安装

从 [GitHub 发布页面](https://github.com/superFRANK666/Gemma-Harness/releases)下载适合自己电脑的安装包：

- **Mac**：Apple 芯片选择 `macOS-arm64.dmg`；Intel 芯片选择 `macOS-x64.dmg`，需要 macOS 14 或更高版本。
- **Windows**：x64 电脑选择 `Windows-x64-setup.exe` 或 `Windows-x64.msi`。
- **Linux**：x64 的 Debian／Ubuntu 选择 `.deb`；其他兼容系统可尝试 `.AppImage`。

安装后可在「设置与连接 → 版本与控制」查看版本、检查更新。更新替换应用本身，模型文件、项目和聊天记录保留。安装包目前属于开发预发布版；macOS 包未经 Apple 公证，Windows 包未进行 Authenticode 签名。Windows、Linux 和 Intel Mac 的真实设备安装与更新仍需分别验收。

## 模型设置

进入「设置与连接 → 模型与推理」，选择一种接入方式：

- **加载本地模型**：选择 GGUF 和可选的视觉 projector。首次使用可展开「本地运行高级设置」安装引擎，或选择已有的 llama-server；启动推理后自动设为默认模型，服务地址、模型 ID 和加载上下文自动同步。修改模型、上下文或其他加载参数前需先停止推理。
- **连接已有服务**：填写 LM Studio 或其他兼容服务的地址与可选 API 密钥，通过「发现模型」选择模型，也可手动填写模型 ID。

两种方式共用默认模型、模型系列、思考模式、采样参数和诊断入口。推理服务与执行设备可独立选择；本地引擎配置可先保存，稍后再启动。

保存本地模型配置后，发送消息会按该配置启动已停止的内置引擎。首次加载最多等待 15 分钟，期间可以随时取消。设置会区分加载中、已就绪、暂未响应和进程退出。就绪状态使用 llama.cpp 的 [`/health` 接口](https://github.com/ggml-org/llama.cpp/blob/b12211/tools/server/README.md#get-health-returns-health-check-result)确认。进程异常退出时可查看日志和退出状态；本轮已完成的工具操作不会自动重放。重新启动会清除旧的能力诊断，图片功能需要重新诊断。

单次生成的自动输出上限取已加载上下文的三分之一，范围为 256 到 16,384 token。长输入会占用部分输出空间，每次请求都按当前输入重新分配。剩余空间连 256 token 都容不下时，Harness 会先将常用工具改为按需加载，再整理历史。手动设置的输出上限优先，历史整理会保留用户原始消息。

较小上下文会限制每页工具定义的大小。llama.cpp 文本请求的估算值接近容量、会影响输出分配时，Harness 才请求服务端分词。本机 IPv4、IPv6 和 localhost 连接绕过系统代理。临时超时、限流或服务故障后仍可再次尝试分词。

## Gemma 适配性

Gemma Harness 以 Gemma 为首要适配目标。下表比较各项目公开文档中的模型接入方式，以及本项目面向 Gemma 的区别：

| 对比对象 | 对方的模型接入方式 | Gemma Harness 的区别 |
| --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/config-file/config-advanced#oss-mode-local-providers) | 支持通过 `--oss` 使用 Ollama 或 LM Studio，也可配置其他模型服务；具体模型能否正常工作取决于服务和模型。 | 可选择 Gemma 4、Gemma 3 或 FunctionGemma 系列及推理后端；针对 FunctionGemma 解析原生函数格式，并在执行前校验工具参数。 |
| [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/guide/providers) | 支持自建服务及 OpenAI Chat Completions、Responses 等自定义 API，可配置模型的图片输入类型。 | 提供可管理的本地 llama.cpp 和 GGUF 模型接入；分别诊断图片输入与图片工具结果，未通过诊断时不向模型发送图片。 |
| [Claude Code](https://code.claude.com/docs/en/llm-gateway) | 官方主要面向 Claude；Anthropic 不支持通过网关将 Claude Code 路由到非 Claude 模型。 | 面向 Gemma 直接连接 LM Studio 或 llama.cpp；在 Gemma 4 与 llama.cpp 的 Chat Completions 组合下提供思考模式开关。 |

这些区别描述的是模型接入与适配设计，不代表其他工具没有类似能力，也不代表本项目的任务效果更好。目前没有使用相同模型、推理服务和任务集进行横向对照；具体表现取决于权重、量化、模板和运行环境。实测范围和局限见 [Gemma 适配与验证](docs/gemma-adaptation.md)。
