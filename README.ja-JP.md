<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**すべてのエージェントを指揮する。ひとつの場所で。**

Claude Code、Codex、Antigravity CLIなど30種類以上のエージェントを同時に実行でき、エージェント同士が互いを指揮することも可能です。

無料のオープンソース · Windows、macOS、Linux · テレメトリなし

**[Windows版、macOS版、Linux版をダウンロード](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[特長](#特長) · [プライバシー](#プライバシー) · [インストール](#インストール) · [技術スタック](#技術スタック) · [コミュニティ](#コミュニティ)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="Orchbeeアプリの3つの場面。Claude CodeがAntigravity CLIとCodexに仕事を振る。5つのエージェントのうち、返事が必要なものが黄色で示される。Webページの一部をクリックして、変更したい箇所をClaude Codeに伝える" width="838" /></a>

</div>

---

Orchbeeは、人とAIエージェントが肩を並べて働くための、ひとつの場所です。どのエージェントも、[Ghostty](https://ghostty.org)のコアをもとに作られた専用のターミナルで、そのままの姿で動きます。

**核となるのは多重化です**。従来のターミナル セッションは、ウィンドウを閉じると終わります。Orchbeeのセッションはバックグラウンドで動き続け、複数のクライアントから同時に接続できます。ターミナル インターフェイス、デスクトップ アプリ、コマンド ラインのどれからでも、同じセッションをリアルタイムに表示し、操作できます。

**だからOrchbeeは、人とエージェントが共有する環境になります**。人にできる操作はすべて、エージェントも`orchbee`コマンド ラインから同じように実行できます。Claude Code、Codex、Antigravity CLI、OpenCode、PiなどのCLIエージェントは、そのまま動くだけでなく、単独では持っていない能力を手に入れます。それが**協力して働く力**です。

Orchbeeは30種類以上のエージェントCLIを認識し、それぞれの状態をひと目でわかるように表示します。作業は、サイドバーでプロジェクトごとに整理されます。

名前は**orch**estrator（オーケストレーター）と**bee**（ミツバチ）を組み合わせたもの。独立した働き手が、ひとつのチームとして連携する姿を表しています。

> [!NOTE]
> Orchbeeは、お使いのエージェントに取って代わるものではありません。エージェントが並んで動き、協力して働けるターミナルを提供します。これにより、あなたの役割は**human-in-the-loop**から**human-on-the-loop**に変わります。全体を見守り、必要なときだけ介入すればよいのです。エージェントも、アカウントも、設定も、今のものをそのまま使えます。

## 特長

### いつものエージェントが、そのまま動く

インストールも、ログインも、設定もそのまま。全部で30種類以上のエージェントに対応しています。

<img src="resources/readme/agents.webp" alt="15種類のエージェントのマーク: Claude Code、Codex、Antigravity CLI、Grok、Oh My Pi、Pi、OpenCode、GitHub Copilot、Cursor、Cline、Amp、Kilo Code、Kimi、Qwen Code、Kiro CLI" width="838" />

### ターミナルが10個あると、探し回る。Orchbeeなら、見ればわかる。

エージェントの1つが、あなたの返事を待っています。サイドバーで黄色になっているのが、そのエージェントです。

<img src="resources/readme/compare.webp" alt="左は重なり合ったターミナル ウィンドウで、質問しているものはほかのウィンドウの下に隠れている。右はOrchbeeのサイドバーに並ぶ同じエージェントで、質問しているものが黄色で示されている" width="838" />

### ターミナルを会話形式に

エージェントの回答を読み、変更されたファイルを確認し、コマンドを承認できます。ターミナルには、いつでもワンクリックで戻れます。

現在対応しているのはAntigravity CLIのみです。ほかのエージェントでも使いたい場合は、[GitHubで教えてください](https://github.com/i-need-token/orchbee/issues/21)。

<img src="resources/readme/conversation.webp" alt="Orchbeeアプリの画面。Antigravity CLIが会話として表示され、回答、変更されたファイル、行ごとの変更内容、承認待ちのコマンドが並んでいる" width="838" />

### プロンプトひとつで、48個のサブエージェントが動く

大きな仕事は、エージェントが自分で分割し、サブエージェントを起動します。それぞれに専用のターミナルがあるので、いつでも様子を見たり、介入したりできます。

<img src="resources/readme/crew.webp" alt="Orchbeeアプリの画面。1つのエージェントが48個のモジュールを割り振り、一覧ではその下に各サブエージェントの状態が並んでいる" width="838" />

### ウィンドウを閉じても、続きはどこからでも

エージェントはウィンドウの中ではなく、コンピューターのバックグラウンドで動いています。アプリからでも、どのターミナルからでも、もう一度開けます。

<img src="resources/readme/back.webp" alt="Orchbeeアプリとターミナルに表示された同じエージェント" width="838" />

### ほかの作業も全部、同じウィンドウで

ブランチも、レビューも、サーバーも、ほかのコンピューターも、アプリを切り替えずに扱えます。

<img src="resources/readme/worktrees.webp" alt="Orchbeeアプリの画面。それぞれ専用のブランチを持つワークスペースの一覧の上に、新しいワークツリーの作成フォームが開いている" align="right" width="520" />

#### 作業ごとに専用のブランチを

サイドバーからGitワークツリーを開けば、エージェントが互いのファイルに触れることはありません。マージが済んだら、ブランチと一緒に削除できます。

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Orchbeeアプリの2つのターミナル。CodexがClaude CodeとAntigravity CLIをそれぞれコマンドひとつで起動し、Claude Codeが担当分の作業を進めている" align="left" width="520" />

#### エージェントがエージェントを動かす

コマンドひとつで、エージェントが別のエージェントを起動し、仕事を渡して、その答えを読み取ります。

<br clear="both" />

<img src="resources/readme/search.webp" alt="Orchbeeアプリの検索画面。単語を入力すると、一致するエージェント、ワークスペース、ファイルが表示されている" align="right" width="520" />

#### 何でも見つかる

エージェント、ワークスペース、ファイル、設定をまとめて検索できます。あなたを待っているエージェントは先頭に表示されます。

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="Orchbeeアプリでファイルのタブをドラッグしている画面。エージェントの隣にあるWebページの下半分が、移動先として示されている" align="left" width="520" />

#### 何でも並べて使える

エージェントも、ファイルも、Webページも、ターミナルも、すべてタブです。端にドラッグすればウィンドウを分割でき、手前に浮かせておくこともできます。

<br clear="both" />

<img src="resources/readme/review.webp" alt="Orchbeeアプリの画面。変更されたすべてのファイルの一覧の横に、1つのファイルの変更内容が行ごとに表示されている" align="right" width="520" />

#### リリース前に、すべての変更に目を通す

エージェントが変更した内容をファイルごとに確認し、その場でコミットできます。

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Orchbeeアプリの画面。ワークスペースごとに実行中のサーバーがポートとともに並び、サーバーを停止するボタンがある" align="left" width="520" />

#### どこで何が動いているかがわかる

エージェントが起動したサーバーを、ワークスペースごとにすべて表示します。止め忘れたサーバーは、ここで停止できます。

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Orchbeeアプリのワークスペースのメニュー。選べる3台のコンピューターと、それぞれの空きCPU、メモリ、ディスクが表示されている" align="right" width="520" />

#### ほかのコンピューターも一緒に使える

SSHで接続できるマシンなら、どれでも追加できます。そのマシンのエージェントも同じ一覧に表示されます。

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Orchbeeアプリの画面。すべてのブランチのコミットが1つのグラフで表示され、あるブランチのメニューが開いている" align="left" width="520" />

#### すべてのブランチを見渡せる

エージェントのブランチを、グラフ上でそのまま比較、マージ、リベースできます。

<br clear="both" />

### 自分らしい見た目に

ライトとダークのテーマが10種類ずつあり、テーマ カラーは自由に選べます。昼と夜で使い分けることもできます。

<img src="resources/readme/themes.webp" alt="いくつかのライト テーマで表示されたOrchbeeアプリ" width="838" />

## プライバシー

Orchbeeのターミナルはテレメトリを使用していません。今後も使用しません。分析のために使用状況データをアップロードしたり、ユーザーの行動を追跡したり、クラッシュ レポートを自動送信したりすることはありません。匿名のテレメトリも、オプトインのテレメトリも禁止しています。

## インストール

> [!IMPORTANT]
> Orchbeeは、Windows（x86_64）、macOS 13以降（AppleシリコンとIntel）、Linux（x86_64とARM64）で動作します。

### Windows: デスクトップ アプリ、ターミナル、CLI

[リリース ページ](https://github.com/i-need-token/orchbee/releases)から`Orchbee-<version>-windows-x86_64-setup.exe`をダウンロードして実行します。

- 現在のユーザーにのみインストールされるため、管理者権限は不要です。
- `orchbee`コマンドが`Path`に追加されます。使うには、新しいターミナルを開いてください。
- インストーラーはまだコード署名されていないため、Windows SmartScreenで確認を求められることがあります。

ターミナル インターフェイスとCLIだけをインストールする場合は、PowerShellで次のコマンドを実行します。

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: デスクトップ アプリ、ターミナル、CLI

[リリース ページ](https://github.com/i-need-token/orchbee/releases)から、お使いのMacのチップに合ったディスク イメージをダウンロードします。Appleシリコンの場合は`Orchbee-<version>-macos-aarch64.dmg`、Intelの場合は`Orchbee-<version>-macos-x86_64.dmg`です。ディスク イメージを開き、**Orchbee**を「アプリケーション」にドラッグします。初回起動時に、後述のターミナルでのインストールと同じように`orchbee`コマンドがインストールされます。

ターミナル インターフェイスとCLIだけをインストールする場合は、ターミナルで次のコマンドを実行します。AppleシリコンかIntelかは、スクリプトが自動的に判別します。

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- コマンドは`~/.local/bin/orchbee`にリンクされ、インストーラーがそのフォルダーを新しいターミナルの`PATH`に追加します。zshでは`~/.zshenv`に、bashではログイン ファイルに、2行が書き込まれます。`orchbee`を使うには、新しいターミナルを開いてください。`orchbee uninstall`を実行すると、この2行は削除されます。ほかのシェルでは、追加すべき行が表示されます。

macOSでの既知の制限:

- Intel MacはCIでのみテストしています。
- 画像は、Ghosttyやkittyなど、Kittyグラフィックス プロトコルに対応したターミナルで表示されます。iTerm2とmacOS標準の「ターミナル」では、文字セル単位の粗い画像になります。

### Linux: デスクトップ アプリ、ターミナル、CLI

[リリース ページ](https://github.com/i-need-token/orchbee/releases)から、お使いのプロセッサに合ったAppImageまたはDebianパッケージをダウンロードします。`Orchbee-<version>-linux-x86_64.AppImage`または`Orchbee-<version>-linux-x86_64.deb`で、ARM64の場合は`linux-aarch64`のものです。AppImageは、実行権限を付けて開きます。DebianまたはUbuntuでは、`sudo apt install ./Orchbee-<version>-linux-x86_64.deb`でパッケージをインストールすることもできます。初回起動時に、後述のターミナルでのインストールと同じように`orchbee`コマンドがインストールされます。

ターミナル インターフェイスとCLIだけをインストールする場合は、ターミナルで次のコマンドを実行します。x86_64かARM64かは、スクリプトが自動的に判別します。

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- すべてホーム フォルダーにインストールされるため、root権限は不要です。
- コマンドは`~/.local/bin/orchbee`にリンクされ、インストーラーがそのフォルダーを新しいターミナルの`PATH`に追加します。bashでは`~/.bashrc`に、zshでは`~/.zshenv`に、2行が書き込まれます。`orchbee`を使うには、新しいターミナルを開いてください。`orchbee uninstall`を実行すると、この2行は削除されます。ほかのシェルでは、追加すべき行が表示されます。

Linuxでの既知の制限:

- ARM64はCIでのみテストしています。
- GNOMEでOrchbeeのパネル アイコンが表示されるのは、AppIndicator拡張機能がある場合だけです。Ubuntuには最初から含まれています。
- リモート マシンのパスワードは、GNOME KeyringやKWalletなどのSecret Serviceキーリングに保存されます。サーバーなど、キーリングのない環境では、Orchbeeが毎回パスワードを尋ねます。

### ターミナルとCLIのみ

```sh
npm install -g orchbee@next
```

Node.js 22以降が必要です。ターミナル インターフェイスとCLIがインストールされます。デスクトップ アプリは含まれません。

### 起動

```sh
orchbee          # ターミナル インターフェイスを開く
```

または、Windowsではスタート メニューから、macOSでは「アプリケーション」から、Linuxではアプリケーション メニューから**Orchbee**を開きます。

### 更新

```sh
orchbee update
```

最新バージョンを、現在のバージョンと並べてインストールします。実行中のターミナルとエージェントはそのまま動き続けます。新しいバージョンを使うには、Orchbeeを開き直してください。新しいバージョンの準備ができると、デスクトップ アプリにも**更新**が表示されます。バージョン0.1.0-beta.1には更新コマンドがないため、このバージョンからは、上記のインストーラーまたはnpmを使って、次のバージョンを一度だけ手動でインストールしてください。

### アンインストール

Windowsでは、**設定 › アプリ**でOrchbeeをアンインストールするか、`orchbee uninstall`を実行します。macOSでは、`orchbee uninstall`を実行してから、「アプリケーション」にある**Orchbee**をゴミ箱に入れます。Linuxでは、`orchbee uninstall`を実行してから、AppImageを削除するか、Debianパッケージの場合は`sudo apt remove orchbee`を実行します。npmでインストールした場合は、`orchbee uninstall`に続けて`npm rm -g orchbee`を実行します。`~/.orchbee`にあるデータは残ります。データも削除するには、`--delete-data`を付けてください。

<details>
<summary>ソースからビルド</summary>

**前提条件:** Windows 11、Git、Node.js >=22、Corepack、Rust 1.97.0（rustup経由）、Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

デスクトップ アプリを起動します。

```bash
pnpm desktop
```

ターミナル インターフェイスをフォルダーにビルドし、コマンドの出力に示されたプログラムを実行します。

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## 技術スタック

- **Rust** — ターミナル インターフェイス、コマンド ライン、バックグラウンド サービス
- **Zig** — ネイティブのターミナル プロセス
- **Ghostty VT** — ターミナル エミュレーション
- **Electron** — デスクトップ アプリのシェル
- **React** — デスクトップのインターフェイス
- **TypeScript** — デスクトップ アプリと共有パッケージのコード
- **WebGPU** — GPUアクセラレーションによるターミナル描画
- **Node.js** — リポジトリのツール

## コミュニティ

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — バグ報告と機能の要望
- [セキュリティ ポリシー](SECURITY.md) — 脆弱性の非公開報告

## Star履歴

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Star履歴のグラフ" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## ライセンス

[MIT](LICENSE)。サードパーティ コンポーネントの一覧は[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)にあります。
