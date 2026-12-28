<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Orchestrate all your agents. One space.**

Run Claude Code, Codex, Antigravity CLI and 30 more at once, and let them orchestrate each other.

Free and open source · Windows, macOS, and Linux · No telemetry

**[Download for Windows, macOS and Linux](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Features](#features) · [Privacy](#privacy) · [Install](#install) · [Tech Stack](#tech-stack) · [Community](#community)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="The Orchbee app in three scenes: Claude Code puts Antigravity CLI and Codex to work; a yellow mark shows which of five agents needs an answer; a click on one part of a web page tells Claude Code what to change" width="838" /></a>

</div>

---

Orchbee is one space where people and AI agents work side by side. Every agent runs unchanged in its own terminal, built on the core of [Ghostty](https://ghostty.org).

**Its core is multiplexing.** A conventional terminal session ends when its window closes. An Orchbee Session persists in the background and can be attached from several clients at once: the terminal interface, the desktop application, and the command line present and control the same Session in real time.

**This makes Orchbee a shared environment for people and agents.** Every operation available to a person is equally available to an agent through the `orchbee` command line. CLI agents such as Claude Code, Codex, Antigravity CLI, OpenCode, and Pi run unchanged and gain a capability they lack on their own: **the ability to work together**.

Orchbee recognizes more than 30 agent CLIs, presents the status of each at a glance, and organizes work by project in the sidebar.

The name combines **orch**estrator with **bee**—independent workers coordinating as one.

> [!NOTE]
> Orchbee does not replace your agents. It gives them a terminal where they run side by side and work together, so you move from **human-in-the-loop** to **human-on-the-loop**: you supervise, and step in only when needed. You keep the agents you use, with your own accounts and settings.

## Features

### Runs the agents you already use

Same installs, same logins, same settings. More than 30 agents in all.

<img src="resources/readme/agents.webp" alt="The marks of fifteen agents: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code and Kiro CLI" width="838" />

### In ten terminals, you go looking. In Orchbee, you just see it.

One of your agents is waiting for an answer. In the sidebar, it’s the yellow one.

<img src="resources/readme/compare.webp" alt="Left, terminal windows piled on each other, the one that asks something under the others; right, the same agents in Orchbee’s sidebar, that one marked in yellow" width="838" />

### Turn the terminal into a chat

Read your agent’s answers, see the files it changed and approve its commands. The terminal is always one click away.

For now, this works with Antigravity CLI only. Want it for another agent? [Tell us on GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="The Orchbee app: Antigravity CLI as a conversation, with its answer, the files it changed, each change line by line, and a command that waits for approval" width="838" />

### One prompt, 48 sub-agents at work

Your agent splits a big job and starts the sub-agents itself. Each has a terminal of its own, so you can look in or step in at any time.

<img src="resources/readme/crew.webp" alt="An agent in the Orchbee app that handed out 48 modules, with the state of each sub-agent under it in the list" width="838" />

### Close the window. Pick up anywhere.

The agents run in the background on your computer, not in the window. Open them again in the app or in any terminal.

<img src="resources/readme/back.webp" alt="The same agents in the Orchbee app and in a terminal" width="838" />

### Everything else, in the same window

Branches, reviews, servers and your other computers, without switching apps.

<img src="resources/readme/worktrees.webp" alt="The form for a new worktree in the Orchbee app, over the list of workspaces, each on a branch of its own" align="right" width="520" />

#### Give every job its own branch

Open a Git worktree from the sidebar, and agents never touch each other’s files. Once it’s merged, remove it together with its branch.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Two terminals of the Orchbee app: Codex has started Claude Code and Antigravity CLI with one command each, and Claude Code works on its part" align="left" width="520" />

#### Agents can run agents

With one command, an agent starts another, hands it work and reads its answer.

<br clear="both" />

<img src="resources/readme/search.webp" alt="Search in the Orchbee app: a word typed, and the agents, the workspace and the files that match it" align="right" width="520" />

#### Find anything

Agents, workspaces, files and settings. The agents waiting for you come first.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="The Orchbee app while a file’s tab is dragged: the lower half of the web page beside the agent is marked as its new place" align="left" width="520" />

#### Put anything side by side

Agents, files, web pages and terminals are all tabs. Drag one to an edge to split the window, or let it float on top.

<br clear="both" />

<img src="resources/readme/review.webp" alt="The changes to a file, line by line, beside the list of all changed files in the Orchbee app" align="right" width="520" />

#### Read every change before it ships

Go through what an agent changed, file by file, and commit it right there.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="The servers that run in each workspace in the Orchbee app, with their ports and the button that stops one" align="left" width="520" />

#### Know what runs where

Every server your agents started, by workspace. Stop the one you forgot.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="The menu of a workspace in the Orchbee app: three computers to choose from, with the CPU, memory and disk each has free" align="right" width="520" />

#### Use your other computers too

Add any machine you reach over SSH. Its agents show up in the same list.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="The commits of all branches as one graph in the Orchbee app, and the menu of one branch" align="left" width="520" />

#### See every branch

Compare, merge and rebase your agents’ branches right in the graph.

<br clear="both" />

### Make it look like yours

Ten light themes, ten dark ones, and any theme color you like. Use one by day and another by night.

<img src="resources/readme/themes.webp" alt="The Orchbee app in several light color themes" width="838" />

## Privacy

The Orchbee terminal does not use telemetry and never will. We do not upload usage data for analytics, track user behavior, or send automatic crash reports. Anonymous and opt-in telemetry are also prohibited.

## Install

> [!IMPORTANT]
> Orchbee runs on Windows (x86_64), on macOS 13 or later (Apple silicon and Intel) and on Linux
> (x86_64 and ARM64).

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

Or install the terminal interface and CLI only from a terminal; the script detects Apple silicon
or Intel automatically:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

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

Or install the terminal interface and CLI only from a terminal; the script detects x86_64 or ARM64
automatically:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Everything goes into your home folder; no root needed.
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

Installs the newest version beside the one you have. Running terminals and Agents keep running; open
Orchbee again to use the new one. The desktop app also offers **Update** when a newer version is
ready. Version 0.1.0-beta.1 has no update command, so from it install the next version once by hand,
with the installer or npm as above.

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

## Star History

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
