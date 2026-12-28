<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**所有代理程式，一處編排。**

讓 Claude Code、Codex、Antigravity CLI 等 30 多種代理程式同時開工，還能互相調度。

免費且開放原始碼 · Windows、macOS 與 Linux · 沒有遙測

**[下載 Windows、macOS 與 Linux 版](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[主要功能](#主要功能) · [隱私權](#隱私權) · [安裝](#安裝) · [技術架構](#技術架構) · [社群](#社群)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="Orchbee 應用程式的三段示範：Claude Code 派工給 Antigravity CLI 和 Codex；五個代理程式中，等你回答的那個以黃色標示；在網頁上點一個地方，就能告訴 Claude Code 要改什麼" width="838" /></a>

</div>

---

Orchbee 是人與 AI 代理程式並肩工作的共同空間。每個代理程式都原封不動地在自己的終端機中執行，終端機則以 [Ghostty](https://ghostty.org) 的核心打造。

**它的核心是多工（multiplexing）。** 一般的終端機工作階段會隨著視窗關閉而結束。Orchbee 的工作階段則會在背景持續存在，並可由多個用戶端同時連線：終端機介面、桌面應用程式和命令列會即時呈現並控制同一個工作階段。

**因此，Orchbee 成為人與代理程式共用的環境。** 人能執行的每一項操作，代理程式同樣能透過 `orchbee` 命令列執行。Claude Code、Codex、Antigravity CLI、OpenCode 和 Pi 等 CLI 代理程式不需任何修改就能執行，還多了一項單靠自己做不到的能力：**協同工作**。

Orchbee 可辨識 30 多種代理程式 CLI，讓你一眼看出每個代理程式的狀態，並在側邊欄中依專案整理工作。

這個名字結合了 **orch**estrator（協調者）與 **bee**（蜜蜂），象徵各自獨立的個體協同運作、合而為一。

> [!NOTE]
> Orchbee 不會取代你的代理程式，而是提供一個終端機，讓它們並排執行、互相合作。你的角色也從 **human-in-the-loop** 轉為 **human-on-the-loop**：你負責監督，只在必要時介入。你可以繼續使用原本的代理程式，以及自己的帳號和設定。

## 主要功能

### 你慣用的代理程式，直接就能跑

沿用原有的安裝、登入和設定，總共支援 30 多種代理程式。

<img src="resources/readme/agents.webp" alt="十五種代理程式的標誌：Claude Code、Codex、Antigravity CLI、Grok、Oh My Pi、Pi、OpenCode、GitHub Copilot、Cursor、Cline、Amp、Kilo Code、Kimi、Qwen Code 和 Kiro CLI" width="838" />

### 開十個終端機，你得一個一個找。在 Orchbee 裡，一眼就看到。

你的一個代理程式正在等你回答。在側邊欄中，就是黃色的那個。

<img src="resources/readme/compare.webp" alt="左邊是層層疊疊的終端機視窗，正在提問的那個被壓在下面；右邊是 Orchbee 側邊欄中同樣的代理程式，提問的那個以黃色標示" width="838" />

### 把終端機變成對話

代理程式的回答、改過的檔案一目了然，要執行的命令直接核准。終端機隨時按一下就能切回。

目前只支援 Antigravity CLI。希望其他代理程式也能這樣用？[到 GitHub 告訴我們](https://github.com/i-need-token/orchbee/issues/21)。

<img src="resources/readme/conversation.webp" alt="Orchbee 應用程式：以對話呈現的 Antigravity CLI，有它的回答、改過的檔案、逐行的變更，以及一個等待核准的命令" width="838" />

### 一個提示，48 個子代理程式開工

碰到大工程，你的代理程式會自行拆分，再啟動子代理程式分頭進行。每個子代理程式都有自己的終端機，你隨時可以進去查看或介入。

<img src="resources/readme/crew.webp" alt="Orchbee 應用程式中，一個代理程式分派出 48 個模組，清單中它的下方是每個子代理程式的狀態" width="838" />

### 關掉視窗，到哪都能接著做

代理程式是在你電腦的背景執行，而不是在視窗裡。從應用程式或任何終端機都能重新開啟。

<img src="resources/readme/back.webp" alt="同一批代理程式，分別顯示在 Orchbee 應用程式和終端機中" width="838" />

### 其他大小事，也都在同一個視窗

看分支、審閱變更、管理伺服器、使用其他電腦，都不必切換應用程式。

<img src="resources/readme/worktrees.webp" alt="Orchbee 應用程式中建立工作樹的表單，後方是工作區清單，每個工作區各在自己的分支上" align="right" width="520" />

#### 每件工作都有自己的分支

從側邊欄開啟 Git 工作樹，代理程式就不會動到彼此的檔案。合併之後，連同分支一起移除。

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Orchbee 應用程式的兩個終端機：Codex 各用一個命令啟動了 Claude Code 和 Antigravity CLI，Claude Code 正在處理分到的部分" align="left" width="520" />

#### 代理程式也能指揮代理程式

只要一個命令，代理程式就能啟動另一個代理程式，把工作交給它，再讀取它的回答。

<br clear="both" />

<img src="resources/readme/search.webp" alt="Orchbee 應用程式中的搜尋：輸入一個字詞，列出相符的代理程式、工作區和檔案" align="right" width="520" />

#### 什麼都找得到

代理程式、工作區、檔案和設定都能搜尋，正在等你的代理程式排在最前面。

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="在 Orchbee 應用程式中拖曳一個檔案分頁：代理程式旁那個網頁的下半部已標示為它的新位置" align="left" width="520" />

#### 什麼都能並排

代理程式、檔案、網頁和終端機全都是分頁。拖到邊緣就能分割視窗，也可以讓它浮在最上層。

<br clear="both" />

<img src="resources/readme/review.webp" alt="Orchbee 應用程式中一個檔案的逐行變更，旁邊是所有已變更檔案的清單" align="right" width="520" />

#### 上線之前，看過每一處變更

代理程式改了什麼，逐檔看清楚，當場就能提交。

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Orchbee 應用程式中各工作區正在執行的伺服器及其連接埠，以及停止伺服器的按鈕" align="left" width="520" />

#### 什麼在哪裡執行，一清二楚

代理程式啟動的每個伺服器，都依工作區列出。忘了關的，在這裡停止。

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Orchbee 應用程式中一個工作區的選單：有三台電腦可選，並顯示各自可用的 CPU、記憶體和磁碟" align="right" width="520" />

#### 其他電腦也能一起用

能用 SSH 連上的機器都可以新增，上面的代理程式會列在同一份清單裡。

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Orchbee 應用程式中，所有分支的提交畫成一張圖形，並開著一個分支的選單" align="left" width="520" />

#### 所有分支，一覽無遺

直接在圖形上比較、合併代理程式的分支，或重定基底。

<br clear="both" />

### 換成你的風格

淺色和深色佈景主題各十款，主題色彩隨你選。白天用一款，晚上換一款。

<img src="resources/readme/themes.webp" alt="Orchbee 應用程式的幾款淺色佈景主題" width="838" />

## 隱私權

Orchbee 終端機沒有遙測，未來也不會有。我們不會上傳使用資料進行分析，不會追蹤使用者行為，也不會自動傳送當機報告。匿名遙測和由使用者自願開啟的遙測也一律禁止。

## 安裝

> [!IMPORTANT]
> Orchbee 可在 Windows（x86_64）、macOS 13 或更新版本（Apple 晶片與 Intel）以及 Linux（x86_64 與 ARM64）上執行。

### Windows：桌面應用程式、終端機和 CLI

從[發行頁面](https://github.com/i-need-token/orchbee/releases)下載 `Orchbee-<version>-windows-x86_64-setup.exe` 並執行。

- 只為目前使用者安裝，不需要系統管理員權限。
- 會將 `orchbee` 命令加入你的 `Path`。開啟新的終端機即可使用。
- 安裝程式尚未進行程式碼簽署，因此 Windows SmartScreen 可能會要求你確認。

或者，在 PowerShell 中只安裝終端機介面和 CLI：

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS：桌面應用程式、終端機和 CLI

從[發行頁面](https://github.com/i-need-token/orchbee/releases)下載符合你 Mac 晶片的磁碟映像檔：Apple 晶片請下載 `Orchbee-<version>-macos-aarch64.dmg`，Intel 請下載 `Orchbee-<version>-macos-x86_64.dmg`。打開後，將 **Orchbee** 拖到「應用程式」。首次啟動時會安裝 `orchbee` 命令，方式與下方的終端機安裝相同。

或者，在終端機中只安裝終端機介面和 CLI；指令碼會自動偵測 Apple 晶片或 Intel：

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 命令的連結位於 `~/.local/bin/orchbee`，安裝程式也會將該資料夾加入新終端機的 `PATH`：zsh 寫入 `~/.zshenv`，bash 寫入它的登入設定檔，各兩行。開啟新的終端機即可使用 `orchbee`；`orchbee uninstall` 會移除這兩行。若使用其他 shell，則會顯示需要加入的那一行。

macOS 上的已知限制：

- Intel Mac 只在 CI 中測試。
- 圖片可在支援 Kitty 圖形通訊協定的終端機中顯示，例如 Ghostty 和 kitty；iTerm2 和 macOS 內建的「終端機」則以字元格呈現較粗略的畫面。

### Linux：桌面應用程式、終端機和 CLI

從[發行頁面](https://github.com/i-need-token/orchbee/releases)下載符合你處理器的 AppImage 或 Debian 套件：`Orchbee-<version>-linux-x86_64.AppImage` 或 `Orchbee-<version>-linux-x86_64.deb`，ARM64 則選擇 `linux-aarch64`。將 AppImage 設為可執行後開啟，或在 Debian、Ubuntu 上用 `sudo apt install ./Orchbee-<version>-linux-x86_64.deb` 安裝套件。首次啟動時會安裝 `orchbee` 命令，方式與下方的終端機安裝相同。

或者，在終端機中只安裝終端機介面和 CLI；指令碼會自動偵測 x86_64 或 ARM64：

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 所有檔案都安裝在你的家目錄中，不需要 root 權限。
- 命令的連結位於 `~/.local/bin/orchbee`，安裝程式也會將該資料夾加入新終端機的 `PATH`：bash 寫入 `~/.bashrc`，zsh 寫入 `~/.zshenv`，各兩行。開啟新的終端機即可使用 `orchbee`；`orchbee uninstall` 會移除這兩行。若使用其他 shell，則會顯示需要加入的那一行。

Linux 上的已知限制：

- ARM64 只在 CI 中測試。
- GNOME 必須安裝 AppIndicator 擴充功能，才會在面板上顯示 Orchbee 的圖示；Ubuntu 已內建此擴充功能。
- 遠端機器的密碼會儲存在 Secret Service 鑰匙圈中，例如 GNOME Keyring 或 KWallet；若沒有鑰匙圈（例如在伺服器上），Orchbee 每次都會詢問。

### 僅終端機和 CLI

```sh
npm install -g orchbee@next
```

需要 Node.js 22 或更新版本。這會安裝終端機介面和 CLI，不含桌面應用程式。

### 啟動

```sh
orchbee          # 開啟終端機介面
```

也可以從 Windows 的「開始」功能表、macOS 的「應用程式」檔案夾或 Linux 的應用程式選單開啟 **Orchbee**。

### 更新

```sh
orchbee update
```

將最新版本安裝在現有版本旁邊。執行中的終端機和代理程式會繼續執行；重新開啟 Orchbee 即可使用新版本。有新版本可用時，桌面應用程式也會顯示**更新**。0.1.0-beta.1 版沒有更新命令；若你使用的是該版本，請依照上述方式，用安裝程式或 npm 手動安裝一次新版本。

### 解除安裝

在 Windows 上，從**設定 › 應用程式**移除 Orchbee，或執行 `orchbee uninstall`。在 macOS 上，執行 `orchbee uninstall`，再將 **Orchbee** 從「應用程式」移到「垃圾桶」。在 Linux 上，執行 `orchbee uninstall`，再刪除 AppImage；若安裝的是 Debian 套件，則執行 `sudo apt remove orchbee`。若透過 npm 安裝，請先執行 `orchbee uninstall`，再執行 `npm rm -g orchbee`。`~/.orchbee` 中的資料會保留；加上 `--delete-data` 即可一併移除。

<details>
<summary>從原始碼建置</summary>

**必要條件：** Windows 11、Git、Node.js >=22、Corepack、透過 rustup 安裝的 Rust 1.97.0、Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

啟動桌面應用程式：

```bash
pnpm desktop
```

將終端機介面建置到資料夾中，再執行命令所顯示的程式：

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## 技術架構

- **Rust** — 終端機介面、命令列和背景服務
- **Zig** — 原生終端機處理程序
- **Ghostty VT** — 終端機模擬
- **Electron** — 桌面應用程式外殼
- **React** — 桌面介面
- **TypeScript** — 桌面應用程式與共用套件的程式碼
- **WebGPU** — GPU 加速的終端機算繪
- **Node.js** — 存放庫工具

## 社群

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — 錯誤回報與功能建議
- [安全性政策](SECURITY.md) — 私下回報安全性弱點

## Star 歷史

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Star 歷史圖表" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## 授權條款

[MIT](LICENSE)。第三方元件列於 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
