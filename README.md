<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**A modern, multiplexed terminal for running and orchestrating AI agents.**

Run Claude Code, Codex, Gemini CLI and more than 30 other agents side by side. See which one needs you, close the window without stopping them, and let agents hand work to each other.

Free and open source · Windows, macOS, and Linux · No telemetry

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [中文](README.zh-CN.md)

[Features](#features) · [Privacy](#privacy) · [Install](#install) · [Tech Stack](#tech-stack) · [Community](#community)

<img src="resources/readme/hero.png" alt="The Orchbee terminal interface: a sidebar of Workspaces and agents, a shell, and two agents running in split Panels" width="880" />

</div>

---

Orchbee is a modern terminal built for the age of AI agents. It is a complete terminal first, built on the core of [Ghostty](https://ghostty.org), and everything else is built around it.

**Its core is multiplexing.** A conventional terminal session ends when its window closes. An Orchbee Session persists in the background and can be attached from several clients at once: the terminal interface, the desktop application, and the command line present and control the same Session in real time.

**This makes Orchbee a shared environment for people and agents.** Every operation available to a person is equally available to an agent through the `orchbee` command line. CLI agents such as Claude Code, Codex, OpenCode, and Pi run unchanged and gain a capability they lack on their own: **the ability to work together**.

Orchbee recognizes more than 30 agent CLIs, presents the status of each at a glance, and organizes work by project in the sidebar.

The name combines **orch**estrator with **bee**—independent workers coordinating as one.

> [!NOTE]
> Orchbee does not replace your agents. It gives them a terminal where they run side by side and work together, so you move from **human-in-the-loop** to **human-on-the-loop**: you supervise, and step in only when needed. You keep the agents you use, with your own accounts and settings.

## Features

### High-Performance Terminal

<!-- TODO: Add GIF showing fast rendering with heavy output (e.g. build logs, large git diffs) -->

The terminal is built on the core of Ghostty, with 24-bit color, ligatures, Kitty graphics, clickable links, input method composition and 16 built-in themes, chosen separately for light and dark. Terminal emulation runs in a lightweight native process; the terminal interface and the desktop application receive the finished screen from that process and only draw it. The desktop application renders with WebGPU, with a Canvas 2D fallback, and bundles JetBrains Mono and Nerd Font symbols, so glyphs render without installing a font.

### Multiplexed Sessions

![The terminal interface and the desktop application attached to the same Session; a command typed in one appears in the other](resources/readme/multiplex.gif)

A Session keeps running in the background after its window is closed, along with the shells and agents in it. The terminal interface, the desktop application, and the command line can attach to the same Session at the same time, and input from one is visible in the others.

Like tmux, Orchbee keeps Sessions running in the background and splits them into Panels. It also knows which programs are agents and what state each one is in, lets agents drive each other from the command line, and comes with a desktop app as well as the terminal interface.

### Agent-to-Agent Collaboration

![An agent started, prompted, awaited, and read with orchbee commands from a shell Panel](resources/readme/agents-cli.gif)

Stop managing agents one terminal at a time. Agents can prompt and spawn other agents, read each other's output, send commands across terminals, delegate tasks, and coordinate work—while you stay in control from one place.

Each step is one `orchbee` command. Claude Code, for example, can run them through its shell tool to hand a task to Codex while you watch:

```bash
orchbee agent start codex --split right
orchbee agent list
orchbee agent prompt @panel:0x36 "Review the current changes"
orchbee agent wait @panel:0x36 --until idle --timeout 120000
orchbee agent read @panel:0x36 --source recent --lines 40
```

1. Starts Codex in a new Panel.
2. Prints the handle of each agent, such as `@panel:0x36`.
3. Submits the prompt to that agent.
4. Blocks until the agent is idle again, for two minutes at most.
5. Reads the last 40 lines of its terminal.

### Agent Status and Organization

![The Orchbee desktop application: the sidebar lists agents by project and Workspace with their states](resources/readme/desktop.png)

Orchbee recognizes more than 30 agent CLIs, such as Claude Code, Codex, Gemini CLI, GitHub Copilot CLI, Cursor, OpenCode, Amp and Grok, and reads the state of each from its screen. There is nothing to install or configure in the agents themselves. The sidebar lists every agent in every project with its state: working, waiting for you, done or idle. You know which one needs you without opening each terminal. Work is organized by project, Workspace, and Git worktree.

### One Session, Three Ways In

The desktop app, the terminal interface and the command line show and control the same Session. Use whichever fits the moment.

- **Terminal interface.** Runs inside the terminal you already use, with a sidebar, Tabs, and split Panels. Press `Ctrl+b`, then `Space`: a menu you can search lists every action with its key. The mouse works too. A new Git worktree opens as a Workspace beside the current one, so parallel work stays on separate branches. A Panel can hold child terminals for side work, such as a dev server or a second agent; each opens over the main terminal, which keeps its size, and folds away while it keeps running. Separate Sessions on one computer each keep their own Workspaces, settings, and machines, and `Ctrl+b s` switches between them.
- **Desktop application.** Presents the same Session in its own window, with a Tab strip, a sidebar, and Panels you arrange with the mouse. One search covers agents, Workspaces, actions, settings, and files. The File Bar has Explorer, Search, and Source Control for the Workspace's folder, as in VS Code, and files open over the terminals, where you edit and save them, review changes, and preview Markdown. Closing the window is not quitting: while terminals are running, Orchbee keeps running with its icon in the notification area on Windows, the menu bar on macOS, or the panel on Linux, and an agent that needs attention opens directly from the icon's menu.
- **Command line.** Every operation available to a person is equally available to an agent through the `orchbee` command line. Commands print handles such as `@panel:0x36` and take them, so the output of one command is the input of the next; add `--format json` where a command supports it to get a document for scripts. `orchbee --skill` prints an offline guide written for agents, and `orchbee completion` generates scripts for bash, elvish, fish, PowerShell, and zsh.

### Remote Machines

<!-- TODO: Add a visual showing the local machine connected to several remote machines -->

Add a computer you reach over SSH in Settings › Machines, then choose where a Workspace, a Tab, or a single terminal runs; the list shows what each computer has free. The computer can run any system Orchbee supports, and Orchbee can install itself there. Terminals there keep running when the connection drops. From the command line, `orchbee machine add` saves a computer you reach over SSH, `--machine` opens a Workspace, a Tab, or a terminal there, and `set-machine` changes where each one runs.

## Privacy

The Orchbee terminal does not use telemetry and never will. We do not upload usage data for analytics, track user behavior, or send automatic crash reports. Anonymous and opt-in telemetry are also prohibited.

## Install

> [!IMPORTANT]
> Orchbee is in beta. It runs on Windows (x86_64), on macOS 13 or later (Apple silicon and Intel)
> and on Linux (x86_64 and ARM64).

### Windows: desktop app, terminal and CLI

Download `Orchbee-<version>-windows-x86_64-setup.exe` from the
[releases page](https://github.com/i-need-token/orchbee/releases) and run it.

- Installs for the current user only; no administrator rights needed.
- Adds the `orchbee` command to your `Path`. Open a new terminal to use it.
- The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm.

Or install the terminal interface and CLI only from PowerShell:

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: desktop app, terminal and CLI

Download the disk image for your Mac's chip from the
[releases page](https://github.com/i-need-token/orchbee/releases):
`Orchbee-<version>-macos-aarch64.dmg` for Apple silicon, `Orchbee-<version>-macos-x86_64.dmg` for
Intel. Open it and drag **Orchbee** to Applications. Its first start installs the `orchbee` command
as the terminal install below does.

Or install from a terminal; the script detects Apple silicon or Intel automatically:

```sh
curl -fsSL https://orchbee.com/install.sh | sh -s -- --desktop  # desktop app, terminal and CLI (recommended)
curl -fsSL https://orchbee.com/install.sh | sh                  # terminal interface and CLI only
```

- The desktop app goes into `/Applications` when you can write to it, otherwise into
  `~/Applications`.
- The command is linked at `~/.local/bin/orchbee`, and the installer puts that folder on `PATH` for
  new terminals: two lines in `~/.zshenv` for zsh, or in bash's login file. Open a new terminal to
  use `orchbee`; `orchbee uninstall` removes those lines. For another shell it prints the line to
  add.

Known limits on macOS:

- Intel Macs are tested in CI only.
- Images show in terminals that speak the Kitty graphics protocol, such as Ghostty and kitty; iTerm2
  and Terminal.app show a coarser cell picture.

### Linux: desktop app, terminal and CLI

Download the AppImage or the Debian package for your processor from the
[releases page](https://github.com/i-need-token/orchbee/releases):
`Orchbee-<version>-linux-x86_64.AppImage` or `Orchbee-<version>-linux-x86_64.deb`, and
`linux-aarch64` for ARM64. Make the AppImage executable and open it, or install the package on
Debian or Ubuntu with `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. Its first start
installs the `orchbee` command as the terminal install below does.

Or install from a terminal; the script detects x86_64 or ARM64 automatically:

```sh
curl -fsSL https://orchbee.com/install.sh | sh -s -- --desktop  # desktop app, terminal and CLI (recommended)
curl -fsSL https://orchbee.com/install.sh | sh                  # terminal interface and CLI only
```

- Everything goes into your home folder; no root needed. The desktop app is added to your
  applications menu.
- The command is linked at `~/.local/bin/orchbee`, and the installer puts that folder on `PATH` for
  new terminals: two lines in `~/.bashrc` for bash, or in `~/.zshenv` for zsh. Open a new terminal
  to use `orchbee`; `orchbee uninstall` removes those lines. For another shell it prints the line
  to add.

Known limits on Linux:

- ARM64 is tested in CI only.
- GNOME shows Orchbee's panel icon only with the AppIndicator extension, which Ubuntu includes.
- Passwords of remote machines are remembered in a Secret Service keyring, such as GNOME Keyring or
  KWallet; without one, as on a server, Orchbee asks each time.

### Terminal and CLI only

```sh
npm install -g orchbee@next
```

Requires Node.js 22 or later. This installs the terminal interface and the CLI, without the desktop app.

### Start

```sh
orchbee          # open the terminal interface
```

Or open **Orchbee** from the Start menu on Windows, from Applications on macOS, or from the
applications menu on Linux.

### Update

```sh
orchbee update
```

Installs the newest version beside the one you have. Running terminals and Agents are not
interrupted: they keep the old version until they are restarted. Open Orchbee again to use the new
one. The desktop app also offers **Update** when a newer version is ready. Version 0.1.0-beta.1 has
no update command, so from it install the next version once by hand, with the installer or npm as
above.

### Uninstall

On Windows, remove Orchbee from **Settings › Apps**, or run `orchbee uninstall`. On macOS, run
`orchbee uninstall`, then move **Orchbee** from Applications to the Trash. On Linux, run
`orchbee uninstall`, then delete the AppImage or run `sudo apt remove orchbee` for the Debian
package. For an npm install, run
`orchbee uninstall` and then `npm rm -g orchbee`. Your data in `~/.orchbee` is kept; add
`--delete-data` to remove it too.

<details>
<summary>Build from source</summary>

**Prerequisites:** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 through rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Start the desktop application:

```bash
pnpm desktop
```

Build the terminal interface into a folder, then run the program that the command prints:

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Tech Stack

- **Rust** — terminal interface, command line, and background services
- **Zig** — native terminal process
- **Ghostty VT** — terminal emulation
- **Electron** — desktop application shell
- **React** — desktop interface
- **TypeScript** — desktop application and shared package code
- **WebGPU** — GPU-accelerated terminal rendering
- **Node.js** — repository tooling

## Community

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — bug reports and feature requests
- [Security Policy](SECURITY.md) — private vulnerability reporting

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
