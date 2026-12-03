<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**一个运行和编排 AI Agent 的现代多路复用终端。**

并排运行 Claude Code、Codex、Gemini CLI 等 30 多种 Agent。哪个需要你一眼就能看到；关掉窗口，它们照常运行；Agent 之间还能互相派活。

免费开源 · Windows、macOS 与 Linux · 不做遥测

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [中文](README.zh-CN.md)

[核心特性](#核心特性) · [隐私](#隐私) · [安装](#安装) · [技术栈](#技术栈) · [社区](#社区)

<img src="resources/readme/hero.png" alt="Orchbee 终端界面：侧边栏列出工作区与 Agent，分屏面板中运行着 Shell 和两个 Agent" width="880" />

</div>

---

Orchbee 是为 AI Agent 时代打造的现代终端。它首先是一个完整的终端，基于 [Ghostty](https://ghostty.org) 的核心构建，其余能力都围绕终端展开。

**多路复用是它的核心。** 传统终端的会话随窗口关闭而结束。Orchbee 的会话在后台持续运行，并可由多个客户端同时接入：终端界面、桌面应用与命令行实时呈现并控制同一个会话。

**由此，Orchbee 成为人与 Agent 共享的工作环境。** 人可以执行的每一项操作，Agent 都可以通过 `orchbee` 命令行完成。Claude Code、Codex、OpenCode、Pi 等 CLI Agent 以原有方式运行，并获得一项自身不具备的能力：**协同工作**。

Orchbee 可识别 30 多种 CLI Agent，直观呈现每个 Agent 的状态，并在侧边栏按项目组织工作。

名字由 **orch**estrator（编排者）和 **bee**（蜜蜂）组合而来，寓意独立个体协同如一。

> [!NOTE]
> Orchbee 不替代你的 Agent，而是给它们一个可以并排运行、互相协作的终端。你的角色从 **human-in-the-loop** 变成 **human-on-the-loop**：只需监督全局，在必要时介入。你继续使用现有的 Agent、账号和设置。

## 核心特性

### 高性能终端

<!-- TODO: 添加 GIF 展示大量输出（如构建日志、大型 git diff）下的流畅渲染 -->

终端基于 Ghostty 核心构建，支持 24 位真彩色、连字、Kitty 图形协议、可点击链接和输入法组合输入，内置 16 个主题，浅色和深色可以分别选择。终端模拟运行在一个轻量原生进程中，终端界面与桌面应用从该进程接收处理好的画面，只负责绘制。桌面应用使用 WebGPU 渲染，并提供 Canvas 2D 后备；它内置 JetBrains Mono 和 Nerd Font 符号，不用另装字体。

### 会话多路复用

![终端界面与桌面应用接入同一个会话，在一处输入的命令同步出现在另一处](resources/readme/multiplex.gif)

会话在窗口关闭后继续在后台运行，其中的 Shell 与 Agent 不会中断。终端界面、桌面应用与命令行可以同时接入同一个会话，在一处输入，其他各处同步可见。

和 tmux 一样，Orchbee 让会话在后台持续运行，并能把会话分成多个面板。此外，它能识别哪些程序是 Agent、各自处于什么状态，让 Agent 通过命令行互相驱动，而且除了终端界面还提供桌面应用。

### Agent 间协作

![在 Shell 面板中用 orchbee 命令启动 Agent、发送 prompt、等待并读取输出](resources/readme/agents-cli.gif)

不再逐个盯着彼此孤立的终端。Agent 可以 prompt 和拉起其他 Agent、读取彼此的输出、跨终端发送命令、分派任务并协同推进；你只需在一个地方掌握全局。

每一步都是一条 `orchbee` 命令。比如 Claude Code 可以通过自己的 Shell 工具执行这些命令，把任务交给 Codex，你在一旁看着就行：

```bash
orchbee agent start codex --split right
orchbee agent list
orchbee agent prompt @panel:0x36 "Review the current changes"
orchbee agent wait @panel:0x36 --until idle --timeout 120000
orchbee agent read @panel:0x36 --source recent --lines 40
```

1. 在新面板中启动 Codex。
2. 列出每个 Agent 的句柄，例如 `@panel:0x36`。
3. 把 prompt 提交给这个 Agent。
4. 等到这个 Agent 回到空闲状态，最多等两分钟。
5. 读取它的终端最近 40 行输出。

### Agent 状态与组织

![Orchbee 桌面应用：侧边栏按项目和工作区列出 Agent 及其状态](resources/readme/desktop.png)

Orchbee 可识别 30 多种 CLI Agent，例如 Claude Code、Codex、Gemini CLI、GitHub Copilot CLI、Cursor、OpenCode、Amp 和 Grok，直接从屏幕上读取每个 Agent 的状态，无需在 Agent 里安装或配置任何东西。侧边栏列出所有项目里的每个 Agent 及其状态：工作中、等你处理、已完成或空闲。不用逐个打开终端，就知道该看哪一个。工作按项目、工作区和 Git 工作树组织。

### 一个会话，三种接入方式

桌面应用、终端界面和命令行呈现并控制同一个会话，按场景选用即可。

- **终端界面。** 运行在你已有的终端里，带侧边栏、标签页与分屏面板。按 `Ctrl+b`，再按空格：一个可以搜索的菜单列出每项操作和它的按键。鼠标同样能用。新建的 Git 工作树会作为相邻的工作区打开，并行的工作各在各的分支上。面板可以加最多 16 个子终端做旁支工作，比如跑开发服务器或另一个 Agent；子终端在主终端上方展开，主终端大小不变，收起后它继续运行。一台电脑上可以有多个互不相干的会话，各有自己的工作区、设置和机器，`Ctrl+b s` 在它们之间切换。
- **桌面应用。** 在独立窗口中呈现同一个会话：标签栏、侧边栏，以及可以用鼠标排布的面板。一次搜索就能覆盖 Agent、操作和设置。文件栏为工作区的文件夹提供资源管理器、搜索和源代码管理，用法和 VS Code 一样；文件在终端上方打开，可以编辑保存、查看改动、预览 Markdown。关闭窗口不等于退出：只要还有终端在运行，Orchbee 就会带着图标继续留在 Windows 的通知区域、macOS 的菜单栏或 Linux 的面板中，可以从图标菜单直接打开需要处理的 Agent。
- **命令行。** 人可以执行的每一项操作，Agent 都可以通过 `orchbee` 命令行完成。命令会输出句柄（例如 `@panel:0x36`），也接受句柄，上一条命令的输出就是下一条命令的输入；在支持的命令上加 `--format json`，即可得到供脚本使用的文档。`orchbee --skill` 输出一份写给 Agent 的离线指南，`orchbee completion` 为 bash、elvish、fish、PowerShell 和 zsh 生成补全脚本。

### 远程机器

<!-- TODO: 添加示意图，展示本机与多台远程机器的连接 -->

在“设置 › 机器”里添加一台能通过 SSH 连上的电脑，再选择工作区、标签页或单个终端在哪里运行；列表会显示每台电脑的空闲资源。那台电脑可以是 Orchbee 支持的任何系统，Orchbee 可以把自己装到那台电脑上。连接断开时，那里的终端继续运行。在命令行里，`orchbee machine add` 保存一台能通过 SSH 连上的电脑，`--machine` 在那里打开工作区、标签页或终端，`set-machine` 更换各层运行的机器。

## 隐私

Orchbee 终端现在和以后都不做遥测。我们不上传使用数据做统计，不追踪用户行为，也不自动上传崩溃报告。匿名遥测和可选遥测也一样禁止。

## 安装

> [!IMPORTANT]
> Orchbee 处于测试阶段，支持 Windows（x86_64）、macOS 13 或更高版本（Apple 芯片和 Intel），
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

也可以在终端中安装，脚本会自动识别 Apple 芯片与 Intel：

```sh
curl -fsSL https://orchbee.com/install.sh | sh -s -- --desktop  # 桌面应用、终端界面与 CLI（推荐）
curl -fsSL https://orchbee.com/install.sh | sh                  # 仅终端界面与 CLI
```

- 桌面应用装进 `/Applications`（有写权限时），否则装进 `~/Applications`。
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

也可以在终端中安装，脚本会自动识别 x86_64 与 ARM64：

```sh
curl -fsSL https://orchbee.com/install.sh | sh -s -- --desktop  # 桌面应用、终端界面与 CLI（推荐）
curl -fsSL https://orchbee.com/install.sh | sh                  # 仅终端界面与 CLI
```

- 全部装在你的主目录里，不需要 root 权限。桌面应用会加入应用程序菜单。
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

## 许可证

[MIT](LICENSE)。第三方组件见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
