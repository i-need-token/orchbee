<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**모든 에이전트를 오케스트레이션하세요. 한곳에서.**

Claude Code, Codex, Antigravity CLI 등 30여 개의 에이전트를 동시에 실행하고, 서로 오케스트레이션하게 하세요.

무료 오픈 소스 · Windows, macOS, Linux · 원격 분석 없음

**[Windows, macOS, Linux용 다운로드](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[주요 기능](#주요-기능) · [개인 정보 보호](#개인-정보-보호) · [설치](#설치) · [기술 스택](#기술-스택) · [커뮤니티](#커뮤니티)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="Orchbee 앱의 세 장면: Claude Code가 Antigravity CLI와 Codex에 일을 맡기는 모습, 에이전트 다섯 개 중 답이 필요한 에이전트가 노란색으로 표시된 모습, 웹 페이지의 한 부분을 클릭해 무엇을 바꿀지 Claude Code에 알려 주는 모습" width="838" /></a>

</div>

---

Orchbee는 사람과 AI 에이전트가 나란히 일하는 하나의 공간입니다. 모든 에이전트는 [Ghostty](https://ghostty.org)의 코어를 기반으로 만든 자기만의 터미널에서 원래 모습 그대로 실행됩니다.

**핵심은 다중화입니다.** 기존의 터미널 세션은 창을 닫으면 끝납니다. Orchbee 세션은 백그라운드에서 계속 유지되며, 여러 클라이언트가 동시에 연결할 수 있습니다. 터미널 인터페이스, 데스크톱 앱, 명령줄이 같은 세션을 실시간으로 보여 주고 제어합니다.

**그래서 Orchbee는 사람과 에이전트가 함께 쓰는 환경이 됩니다.** 사람이 할 수 있는 모든 작업을 에이전트도 `orchbee` 명령줄로 똑같이 할 수 있습니다. Claude Code, Codex, Antigravity CLI, OpenCode, Pi 같은 CLI 에이전트는 원래 모습 그대로 실행되면서, 혼자서는 갖지 못한 능력을 얻습니다. 바로 **함께 일하는 능력**입니다.

Orchbee는 30개가 넘는 에이전트 CLI를 인식하고, 각각의 상태를 한눈에 보여 주며, 사이드바에서 작업을 프로젝트별로 정리합니다.

이름은 **orch**estrator(오케스트레이터)와 **bee**(벌)를 합친 것으로, 독립된 일꾼들이 하나처럼 협력한다는 뜻을 담고 있습니다.

> [!NOTE]
> Orchbee는 쓰던 에이전트를 대체하지 않습니다. 에이전트들이 나란히 실행되고 함께 일할 수 있는 터미널을 제공합니다. 그러면 여러분의 역할은 **human-in-the-loop**에서 **human-on-the-loop**로 바뀝니다. 전체를 지켜보다가 필요할 때만 개입하면 됩니다. 쓰던 에이전트도, 계정도, 설정도 그대로 유지됩니다.

## 주요 기능

### 쓰던 에이전트를 그대로 쓰세요

설치도, 로그인도, 설정도 그대로입니다. 모두 30개가 넘는 에이전트를 지원합니다.

<img src="resources/readme/agents.webp" alt="에이전트 열다섯 개의 로고: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code, Kiro CLI" width="838" />

### 터미널이 열 개면 찾아다녀야 합니다. Orchbee에서는 그냥 보입니다.

에이전트 하나가 여러분의 답을 기다리고 있습니다. 사이드바에서 노란색으로 표시된 에이전트입니다.

<img src="resources/readme/compare.webp" alt="왼쪽은 겹겹이 쌓인 터미널 창들로, 질문하는 창이 다른 창 아래에 가려져 있음. 오른쪽은 Orchbee의 사이드바에 있는 같은 에이전트들로, 질문하는 에이전트가 노란색으로 표시됨" width="838" />

### 터미널을 대화로 바꾸세요

에이전트의 답변을 읽고, 바뀐 파일을 확인하고, 명령을 승인하세요. 클릭 한 번이면 언제든 터미널로 돌아갑니다.

지금은 Antigravity CLI에서만 사용할 수 있습니다. 다른 에이전트에서도 원하시나요? [GitHub에서 알려 주세요](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="Orchbee 앱에서 Antigravity CLI가 대화로 표시되고, 답변, 바뀐 파일, 줄 단위 변경 내용, 승인을 기다리는 명령이 보이는 모습" width="838" />

### 프롬프트 하나면 하위 에이전트 48개가 일합니다

큰 작업은 에이전트가 직접 나누고 하위 에이전트를 시작합니다. 하위 에이전트마다 자기 터미널이 있어 언제든 들여다보거나 개입할 수 있습니다.

<img src="resources/readme/crew.webp" alt="Orchbee 앱에서 한 에이전트가 모듈 48개를 나눠 주고, 목록의 그 아래에 하위 에이전트의 상태가 하나씩 표시된 모습" width="838" />

### 창을 닫아도 어디서든 이어집니다

에이전트는 창이 아니라 컴퓨터의 백그라운드에서 실행됩니다. 앱에서든 어느 터미널에서든 다시 열 수 있습니다.

<img src="resources/readme/back.webp" alt="Orchbee 앱과 터미널에 표시된 같은 에이전트들" width="838" />

### 나머지 일도 모두 같은 창에서

분기도, 검토도, 서버도, 다른 컴퓨터도 앱을 전환하지 않고 다룰 수 있습니다.

<img src="resources/readme/worktrees.webp" alt="Orchbee 앱의 작업 영역 목록 위에 새 작업 트리 양식이 열려 있고, 작업 영역마다 자체 분기가 있는 모습" align="right" width="520" />

#### 작업마다 분기 하나씩

사이드바에서 Git 작업 트리를 열면 에이전트끼리 서로의 파일을 건드리지 않습니다. 병합한 뒤에는 분기와 함께 제거하세요.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Orchbee 앱의 터미널 두 개. Codex가 명령 하나씩으로 Claude Code와 Antigravity CLI를 시작했고, Claude Code가 맡은 부분을 작업하는 모습" align="left" width="520" />

#### 에이전트가 에이전트를 지휘합니다

명령 하나로 에이전트가 다른 에이전트를 시작하고, 일을 맡기고, 답을 읽습니다.

<br clear="both" />

<img src="resources/readme/search.webp" alt="Orchbee 앱의 검색에 단어를 입력하자 일치하는 에이전트, 작업 영역, 파일이 나온 모습" align="right" width="520" />

#### 무엇이든 찾으세요

에이전트, 작업 영역, 파일, 설정을 한 번에 검색합니다. 여러분을 기다리는 에이전트가 맨 위에 나옵니다.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="Orchbee 앱에서 파일 탭을 끄는 중이며, 에이전트 옆 웹 페이지의 아래쪽 절반이 놓일 자리로 표시된 모습" align="left" width="520" />

#### 무엇이든 나란히 놓으세요

에이전트, 파일, 웹 페이지, 터미널이 모두 탭입니다. 탭을 가장자리로 끌어 창을 나누거나, 맨 위에 띄워 두세요.

<br clear="both" />

<img src="resources/readme/review.webp" alt="Orchbee 앱에서 바뀐 파일 전체 목록 옆에 한 파일의 변경 내용이 줄 단위로 표시된 모습" align="right" width="520" />

#### 배포하기 전에 모든 변경 내용을 확인하세요

에이전트가 바꾼 내용을 파일별로 살펴보고 그 자리에서 커밋하세요.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Orchbee 앱에 작업 영역별로 실행 중인 서버와 포트, 서버를 중지하는 버튼이 표시된 모습" align="left" width="520" />

#### 무엇이 어디서 실행되는지 바로 확인하세요

에이전트가 시작한 모든 서버를 작업 영역별로 보여 줍니다. 잊고 있던 서버는 여기서 중지하세요.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Orchbee 앱의 작업 영역 메뉴에서 컴퓨터 세 대 중 하나를 고를 수 있고, 컴퓨터마다 여유 CPU, 메모리, 디스크가 표시된 모습" align="right" width="520" />

#### 다른 컴퓨터도 함께 쓰세요

SSH로 연결할 수 있는 머신은 무엇이든 추가할 수 있습니다. 그 머신의 에이전트도 같은 목록에 나타납니다.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Orchbee 앱에서 모든 분기의 커밋이 하나의 그래프로 표시되고, 한 분기의 메뉴가 열린 모습" align="left" width="520" />

#### 모든 분기를 한눈에 보세요

에이전트의 분기를 그래프에서 바로 비교하고 병합하고 리베이스하세요.

<br clear="both" />

### 내 취향대로 꾸미세요

밝은 테마 10개, 어두운 테마 10개, 그리고 원하는 테마 색. 낮과 밤에 서로 다른 테마를 쓸 수도 있습니다.

<img src="resources/readme/themes.webp" alt="여러 밝은 색 테마를 적용한 Orchbee 앱의 모습" width="838" />

## 개인 정보 보호

Orchbee 터미널은 원격 분석(텔레메트리)을 사용하지 않으며, 앞으로도 사용하지 않습니다. 분석을 위해 사용 데이터를 업로드하지 않고, 사용자의 행동을 추적하지 않으며, 크래시 보고서를 자동으로 보내지 않습니다. 익명 원격 분석과 사용자가 동의하는 옵트인 방식의 원격 분석도 금지합니다.

## 설치

> [!IMPORTANT]
> Orchbee는 Windows(x86_64), macOS 13 이상(Apple Silicon 및 Intel), Linux(x86_64 및 ARM64)에서 실행됩니다.

### Windows: 데스크톱 앱, 터미널, CLI

[릴리스 페이지](https://github.com/i-need-token/orchbee/releases)에서 `Orchbee-<version>-windows-x86_64-setup.exe`를 다운로드해 실행하세요.

- 현재 사용자에게만 설치되며 관리자 권한이 필요 없습니다.
- `orchbee` 명령을 `Path`에 추가합니다. 사용하려면 새 터미널을 여세요.
- 설치 관리자에 아직 코드 서명이 되어 있지 않아 Windows SmartScreen에서 확인을 요청할 수 있습니다.

터미널 인터페이스와 CLI만 설치하려면 PowerShell에서 다음을 실행하세요.

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: 데스크톱 앱, 터미널, CLI

[릴리스 페이지](https://github.com/i-need-token/orchbee/releases)에서 Mac의 칩에 맞는 디스크 이미지를 다운로드하세요. Apple Silicon은 `Orchbee-<version>-macos-aarch64.dmg`, Intel은 `Orchbee-<version>-macos-x86_64.dmg`입니다. 디스크 이미지를 열고 **Orchbee**를 응용 프로그램 폴더로 드래그하세요. 처음 시작할 때 아래의 터미널 설치와 같은 방식으로 `orchbee` 명령이 설치됩니다.

터미널 인터페이스와 CLI만 설치하려면 터미널에서 다음을 실행하세요. 스크립트가 Apple Silicon인지 Intel인지 자동으로 감지합니다.

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 명령은 `~/.local/bin/orchbee`에 링크되며, 설치 관리자가 이 폴더를 새 터미널의 `PATH`에 추가합니다. zsh는 `~/.zshenv`에, bash는 로그인 파일에 두 줄이 들어갑니다. `orchbee`를 사용하려면 새 터미널을 여세요. `orchbee uninstall`을 실행하면 이 두 줄이 제거됩니다. 다른 셸에서는 추가해야 할 줄을 출력합니다.

macOS의 알려진 제한 사항:

- Intel Mac은 CI에서만 테스트합니다.
- 이미지는 Ghostty와 kitty처럼 Kitty 그래픽 프로토콜을 지원하는 터미널에서 표시됩니다. iTerm2와 macOS 기본 터미널 앱에서는 문자 셀로 그린 거친 그림으로 표시됩니다.

### Linux: 데스크톱 앱, 터미널, CLI

[릴리스 페이지](https://github.com/i-need-token/orchbee/releases)에서 프로세서에 맞는 AppImage 또는 Debian 패키지를 다운로드하세요. `Orchbee-<version>-linux-x86_64.AppImage` 또는 `Orchbee-<version>-linux-x86_64.deb`이며, ARM64는 `linux-aarch64`가 붙은 파일입니다. AppImage에 실행 권한을 주고 열거나, Debian 또는 Ubuntu에서는 `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`로 패키지를 설치하세요. 처음 시작할 때 아래의 터미널 설치와 같은 방식으로 `orchbee` 명령이 설치됩니다.

터미널 인터페이스와 CLI만 설치하려면 터미널에서 다음을 실행하세요. 스크립트가 x86_64인지 ARM64인지 자동으로 감지합니다.

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- 모든 파일이 홈 폴더에 설치되므로 root 권한이 필요 없습니다.
- 명령은 `~/.local/bin/orchbee`에 링크되며, 설치 관리자가 이 폴더를 새 터미널의 `PATH`에 추가합니다. bash는 `~/.bashrc`에, zsh는 `~/.zshenv`에 두 줄이 들어갑니다. `orchbee`를 사용하려면 새 터미널을 여세요. `orchbee uninstall`을 실행하면 이 두 줄이 제거됩니다. 다른 셸에서는 추가해야 할 줄을 출력합니다.

Linux의 알려진 제한 사항:

- ARM64는 CI에서만 테스트합니다.
- GNOME에서는 AppIndicator 확장이 있어야 Orchbee의 패널 아이콘이 표시됩니다. Ubuntu에는 이 확장이 포함되어 있습니다.
- 원격 머신의 암호는 GNOME Keyring이나 KWallet 같은 Secret Service 키링에 저장됩니다. 서버처럼 키링이 없는 환경에서는 Orchbee가 매번 암호를 묻습니다.

### 터미널과 CLI만

```sh
npm install -g orchbee@next
```

Node.js 22 이상이 필요합니다. 데스크톱 앱 없이 터미널 인터페이스와 CLI가 설치됩니다.

### 시작

```sh
orchbee          # 터미널 인터페이스 열기
```

또는 Windows에서는 시작 메뉴, macOS에서는 응용 프로그램 폴더, Linux에서는 애플리케이션 메뉴에서 **Orchbee**를 여세요.

### 업데이트

```sh
orchbee update
```

기존 버전 옆에 최신 버전을 설치합니다. 실행 중인 터미널과 에이전트는 계속 실행됩니다. 새 버전을 사용하려면 Orchbee를 다시 여세요. 새 버전이 준비되면 데스크톱 앱에도 **업데이트**가 표시됩니다. 버전 0.1.0-beta.1에는 업데이트 명령이 없으므로, 이 버전에서는 위의 설치 관리자나 npm으로 다음 버전을 한 번 직접 설치하세요.

### 제거

Windows에서는 **설정 › 앱**에서 Orchbee를 제거하거나 `orchbee uninstall`을 실행하세요. macOS에서는 `orchbee uninstall`을 실행한 다음, 응용 프로그램 폴더의 **Orchbee**를 휴지통으로 옮기세요. Linux에서는 `orchbee uninstall`을 실행한 다음 AppImage를 삭제하거나, Debian 패키지라면 `sudo apt remove orchbee`를 실행하세요. npm으로 설치했다면 `orchbee uninstall`을 실행한 다음 `npm rm -g orchbee`를 실행하세요. `~/.orchbee`에 있는 데이터는 유지됩니다. 데이터도 함께 제거하려면 `--delete-data`를 추가하세요.

<details>
<summary>소스에서 빌드</summary>

**필수 구성 요소:** Windows 11, Git, Node.js >=22, Corepack, rustup으로 설치한 Rust 1.97.0, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

데스크톱 앱을 시작합니다.

```bash
pnpm desktop
```

터미널 인터페이스를 폴더에 빌드한 다음, 명령이 출력하는 프로그램을 실행합니다.

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## 기술 스택

- **Rust** — 터미널 인터페이스, 명령줄, 백그라운드 서비스
- **Zig** — 네이티브 터미널 프로세스
- **Ghostty VT** — 터미널 에뮬레이션
- **Electron** — 데스크톱 앱 셸
- **React** — 데스크톱 인터페이스
- **TypeScript** — 데스크톱 앱과 공유 패키지 코드
- **WebGPU** — GPU 가속 터미널 렌더링
- **Node.js** — 리포지토리 도구

## 커뮤니티

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — 버그 신고 및 기능 요청
- [보안 정책](SECURITY.md) — 취약점 비공개 신고

## Star 기록

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Star 기록 차트" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## 라이선스

[MIT](LICENSE). 타사 구성 요소는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 나와 있습니다.
