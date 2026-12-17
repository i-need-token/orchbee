<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**所有 Agent，一处编排。**

Claude Code、Codex、Antigravity CLI 等 30 多种 Agent 同时开工，还能互相调度。

免费开源 · Windows、macOS 与 Linux · 不做遥测

**[下载 Windows、macOS 和 Linux 版](https://orchbee.com/zh-CN/)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [中文](README.zh-CN.md)

[核心特性](#核心特性) · [隐私](#隐私) · [安装](#安装) · [技术栈](#技术栈) · [社区](#社区)

<a href="https://orchbee.com/zh-CN/"><img src="resources/readme/hero.webp" alt="给 Claude Code 一个提示：三个带队的 Agent 各用一个标签页，共启动 48 个子 Agent；一个子 Agent 需要你，你直接在原处批准；Claude Code 提交、推送，并开一个 PR" width="880" /></a>

</div>

---

Orchbee 是人与 AI Agent 并肩工作的同一个空间。每个 Agent 都以原有方式运行在自己的终端里，终端基于 [Ghostty](https://ghostty.org) 的核心构建。

**多路复用是它的核心。** 传统终端的会话随窗口关闭而结束。Orchbee 的会话在后台持续运行，并可由多个客户端同时接入：终端界面、桌面应用与命令行实时呈现并控制同一个会话。

**由此，Orchbee 成为人与 Agent 共享的工作环境。** 人可以执行的每一项操作，Agent 都可以通过 `orchbee` 命令行完成。Claude Code、Codex、Antigravity CLI、OpenCode、Pi 等 CLI Agent 以原有方式运行，并获得一项自身不具备的能力：**协同工作**。

Orchbee 可识别 30 多种 CLI Agent，直观呈现每个 Agent 的状态，并在侧边栏按项目组织工作。

名字由 **orch**estrator（编排者）和 **bee**（蜜蜂）组合而来，寓意独立个体协同如一。

> [!NOTE]
> Orchbee 不替代你的 Agent，而是给它们一个可以并排运行、互相协作的终端。你的角色从 **human-in-the-loop** 变成 **human-on-the-loop**：只需监督全局，在必要时介入。你继续使用现有的 Agent、账号和设置。

## 核心特性

**Agent 之间互相调度。** 一个 Agent 启动其他 Agent，给每个分一部分工作，再等它们完成。

<img src="resources/readme/orchestration.webp" alt="桌面应用里的 Claude Code 和它启动的三个 Agent" width="840" />

**每个子 Agent 都有自己的终端。** Agent 在自己面板的子终端里启动子 Agent，边栏把它们连同状态列在它下面。

<img src="resources/readme/sub-agents.webp" alt="桌面应用里的 Codex 和它在子终端里启动的子 Agent" width="840" />

**一个会话，三种入口。** 桌面应用、终端界面和命令行连到的是同一批 Agent。

<img src="resources/readme/session.webp" alt="桌面应用、终端界面和命令行里的同一个会话" width="840" />

**你的其他电脑，同在一个会话里。** 添加一台能通过 SSH 连上的电脑，工作区、标签页或单个终端就能在那里运行。

<img src="resources/readme/machines.webp" alt="桌面应用里这台电脑和另外两台电脑上的工作区和终端" width="840" />

**在桌面应用里审阅每处改动。** 文件栏列出工作区的文件，源代码管理列出每处改动及其差异。

<img src="resources/readme/review.webp" alt="桌面应用里的差异和文件栏中的源代码管理" width="840" />

**Agent、工作区、操作和设置，一搜就到。** 桌面应用和终端界面的搜索都把等你处理的 Agent 排在最前，桌面应用还能搜到文件。

<img src="resources/readme/search.webp" alt="桌面应用里的搜索，最佳匹配是等你处理的 Agent" width="840" />

一眼看出哪个 Agent 需要你。关掉窗口，Agent 照常工作。Claude Code、Codex 等 30 多种 Agent CLI 照原样运行。

## 隐私

Orchbee 终端现在和以后都不做遥测。我们不上传使用数据做统计，不追踪用户行为，也不自动上传崩溃报告。匿名遥测和可选遥测也一样禁止。

## 安装

> [!IMPORTANT]
> Orchbee 支持 Windows（x86_64）、macOS 13 或更高版本（Apple 芯片和 Intel），
> 以及 Linux（x86_64 和 ARM64）。

### Windows：桌面应用、终端和 CLI

从[发布页](https://github.com/i-need-token/orchbee/releases)下载
`Orchbee-<version>-windows-x86_64-setup.exe` 并运行。

- 只为当前用户安装，不需要管理员权限。
- 会把 `orchbee` 命令加入 `Path`，新开一个终端即可使用。
- 安装程序暂未做代码签名，Windows SmartScreen 可能会要求你确认。

也可以在 PowerShell 中只安装终端界面与 CLI：

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS：桌面应用、终端和 CLI

从[发布页](https://github.com/i-need-token/orchbee/releases)下载对应 Mac 芯片的磁盘映像：Apple 芯片下载
`Orchbee-<version>-macos-aarch64.dmg`，Intel 下载 `Orchbee-<version>-macos-x86_64.dmg`。打开后把
**Orchbee** 拖到“应用程序”。首次启动时会像下面的终端安装一样安装 `orchbee` 命令。

也可以在终端中只安装终端界面与 CLI，脚本会自动识别 Apple 芯片与 Intel：

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 命令链接在 `~/.local/bin/orchbee`，安装程序会把这个文件夹加入新终端的 `PATH`：zsh 写在
  `~/.zshenv`，bash 写在它的登录文件中，各两行。新开一个终端即可使用 `orchbee`；`orchbee uninstall`
  会移除这两行。其他 shell 会打印要加入的那一行。

macOS 上的已知限制：

- Intel Mac 只在 CI 中测试过。
- 终端中的图片只在支持 Kitty 图形协议的终端（如 Ghostty 和 kitty）中显示；iTerm2 和“终端”显示的是较粗的
  字符画面。

### Linux：桌面应用、终端和 CLI

从[发布页](https://github.com/i-need-token/orchbee/releases)下载对应处理器的 AppImage 或 Debian 软件包：
`Orchbee-<version>-linux-x86_64.AppImage` 或 `Orchbee-<version>-linux-x86_64.deb`，ARM64 下载
`linux-aarch64` 的版本。给 AppImage 加上可执行权限后打开，或在 Debian、Ubuntu 上用
`sudo apt install ./Orchbee-<version>-linux-x86_64.deb` 安装软件包。首次启动时会像下面的终端安装一样安装
`orchbee` 命令。

也可以在终端中只安装终端界面与 CLI，脚本会自动识别 x86_64 与 ARM64：

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 全部装在你的主目录里，不需要 root 权限。
- 命令链接在 `~/.local/bin/orchbee`，安装程序会把这个文件夹加入新终端的 `PATH`：bash 写在
  `~/.bashrc`，zsh 写在 `~/.zshenv`，各两行。新开一个终端即可使用 `orchbee`；`orchbee uninstall`
  会移除这两行。其他 shell 会打印要加入的那一行。

Linux 上的已知限制：

- ARM64 只在 CI 中测试过。
- GNOME 需要 AppIndicator 扩展才会显示 Orchbee 的面板图标，Ubuntu 已自带该扩展。
- 远程机器的密码记在 Secret Service 钥匙圈里，例如 GNOME Keyring 或 KWallet；没有钥匙圈时（例如在服务器上），
  Orchbee 每次都会询问。

### 仅终端和 CLI

```sh
npm install -g orchbee@next
```

需要 Node.js 22 或更高版本。这种方式安装终端界面和 CLI，不含桌面应用。

### 启动

```sh
orchbee          # 打开终端界面
```

也可以在 Windows 上从开始菜单、在 macOS 上从“应用程序”、在 Linux 上从应用程序菜单打开 **Orchbee**。

### 更新

```sh
orchbee update
```

在现有版本旁边安装最新版本。运行中的终端和 Agent 不会被打断，在重新启动前继续使用旧版本；重新打开
Orchbee 即可使用新版本。有新版本就绪时，桌面应用也会显示**更新**。0.1.0-beta.1 没有更新命令，从该版本
升级时，请按上面的方式用安装程序或 npm 手动安装一次新版本。

### 卸载

Windows 上，在**设置 › 应用**中移除 Orchbee，或运行 `orchbee uninstall`。macOS 上，运行
`orchbee uninstall`，再把“应用程序”中的 **Orchbee** 移到废纸篓。Linux 上，运行 `orchbee uninstall`，
再删除 AppImage，或对 Debian 软件包运行 `sudo apt remove orchbee`。通过 npm 安装的，先运行
`orchbee uninstall`，再运行 `npm rm -g orchbee`。`~/.orchbee` 中的数据会保留；加上
`--delete-data` 可一并删除。

<details>
<summary>从源码构建</summary>

**前置条件：** Windows 11、Git、Node.js >=22、Corepack、通过 rustup 安装的 Rust 1.97.0、Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

启动桌面应用：

```bash
pnpm desktop
```

将终端界面构建到一个文件夹，然后运行命令输出的程序：

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## 技术栈

- **Rust** — 终端界面、命令行与后台服务
- **Zig** — 原生终端进程
- **Ghostty VT** — 终端模拟
- **Electron** — 桌面应用外壳
- **React** — 桌面端界面
- **TypeScript** — 桌面应用与共享包代码
- **WebGPU** — GPU 加速终端渲染
- **Node.js** — 仓库工具

## 社区

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — Bug 报告与功能请求
- [安全政策](SECURITY.md) — 私下报告安全漏洞

## Star 历史

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Star 历史图表" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## 许可证

[MIT](LICENSE)。第三方组件见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
