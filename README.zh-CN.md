<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**所有 Agent，一处编排。**

Claude Code、Codex、Antigravity CLI 等 30 多种 Agent 同时开工，还能互相调度。

免费开源 · Windows、macOS 与 Linux · 不做遥测

**[下载 Windows、macOS 和 Linux 版](https://orchbee.com/zh-CN/)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[核心特性](#核心特性) · [隐私](#隐私) · [安装](#安装) · [技术栈](#技术栈) · [社区](#社区)

<a href="https://orchbee.com/zh-CN/"><img src="resources/readme/hero.webp" alt="Orchbee 应用的三段演示：Claude Code 给 Antigravity CLI 和 Codex 派活；五个 Agent 里，等你回答的那个标成黄色；在网页上点一处，就告诉 Claude Code 要改哪里" width="838" /></a>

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

### 你在用的 Agent，直接就能跑

安装、登录和设置都照旧，一共支持 30 多种 Agent。

<img src="resources/readme/agents.webp" alt="十五种 Agent 的标志：Claude Code、Codex、Antigravity CLI、Grok、Oh My Pi、Pi、OpenCode、GitHub Copilot、Cursor、Cline、Amp、Kilo Code、Kimi、Qwen Code 和 Kiro CLI" width="838" />

### 开十个终端，你得一个个找。在 Orchbee 里，一眼就看到。

有个 Agent 正等着你回答，在边栏里，它是黄色的那个。

<img src="resources/readme/compare.webp" alt="左边是叠在一起的终端窗口，正在提问的那个被压在下面；右边是 Orchbee 边栏里同样的 Agent，提问的那个标成黄色" width="838" />

### 把终端变成对话

Agent 怎么回答、改了哪些文件、想运行什么命令，都清清楚楚。想看终端，随时一键切回。

目前只支持 Antigravity CLI。想让别的 Agent 也能这样用？[到 GitHub 留言告诉我们](https://github.com/i-need-token/orchbee/issues/21)。

<img src="resources/readme/conversation.webp" alt="Orchbee 应用：Antigravity CLI 以对话的形式显示，有它的回答、改过的文件、逐行的改动，还有一条等你批准的命令" width="838" />

### 一句话，48 个子 Agent 开工

大活儿由你的 Agent 自己拆分，再启动子 Agent 去做。每个子 Agent 都有自己的终端，你随时可以进去看，也可以插手。

<img src="resources/readme/crew.webp" alt="Orchbee 应用里，一个 Agent 把 48 个模块分了出去，列表中它的下面是每个子 Agent 的状态" width="838" />

### 关掉窗口也不停，在哪儿都能接上

Agent 在你电脑的后台运行，不依赖窗口。从应用或任意终端都能重新打开。

<img src="resources/readme/back.webp" alt="同一批 Agent 在 Orchbee 应用和终端里" width="838" />

### 其他的事，也都在这个窗口里

看分支、审改动、管服务、用别的电脑，都不用切换应用。

<img src="resources/readme/worktrees.webp" alt="Orchbee 应用里新建工作树的表单，后面是工作区列表，每个工作区各在自己的分支上" align="right" width="520" />

#### 一件活，一个分支

在边栏里新建一个 Git 工作树，几个 Agent 就不会改到同一份文件。合并以后，工作树和分支一起移除。

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Orchbee 应用的两个终端：Codex 用两条命令分别启动了 Claude Code 和 Antigravity CLI，Claude Code 正在做分到的那部分" align="left" width="520" />

#### Agent 也能指挥 Agent

Agent 用一条命令就能启动另一个 Agent，把活交给它，再读它的回答。

<br clear="both" />

<img src="resources/readme/search.webp" alt="Orchbee 应用里的搜索：输入一个词，列出匹配的 Agent、工作区和文件" align="right" width="520" />

#### 想找什么，搜一下就到

Agent、工作区、文件和设置都能搜，等你处理的 Agent 排在最前面。

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="在 Orchbee 应用里拖动一个文件的标签页：Agent 旁边网页的下半部分亮起，松手就放在那里" align="left" width="520" />

#### 什么都能并排放

Agent、文件、网页和终端都是标签页。拖到边上就能分屏，也可以让它浮在最上面。

<br clear="both" />

<img src="resources/readme/review.webp" alt="Orchbee 应用里一个文件的逐行改动，旁边是所有改过的文件" align="right" width="520" />

#### 提交之前，先看清每处改动

Agent 改了什么，一个文件一个文件看，看完当场提交。

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Orchbee 应用里各个工作区正在运行的服务、它们的端口，以及停止服务的按钮" align="left" width="520" />

#### 什么在跑，一看就知道

Agent 启动的服务，按工作区全部列出。忘了关的，在这里停掉。

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Orchbee 应用里一个工作区的菜单：可以在三台电脑里选一台，并看到各自空闲的 CPU、内存和磁盘" align="right" width="520" />

#### 其他电脑也能一起用

SSH 能连上的机器都可以加进来，上面的 Agent 也出现在同一个列表里。

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Orchbee 应用里所有分支的提交连成的一张图，和其中一个分支的菜单" align="left" width="520" />

#### 所有分支，一眼看全

Agent 的分支，直接在图上比较、合并、变基。

<br clear="both" />

### 换成你喜欢的样子

十款浅色、十款深色主题，主题色随你定。白天和晚上可以各用一款。

<img src="resources/readme/themes.webp" alt="Orchbee 应用的几种浅色主题" width="838" />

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

在现有版本旁边安装最新版本。运行中的终端和 Agent 会继续运行；重新打开 Orchbee 即可使用新版本。
有新版本就绪时，桌面应用也会显示**更新**。0.1.0-beta.1 没有更新命令，从该版本升级时，请按上面的方式
用安装程序或 npm 手动安装一次新版本。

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
