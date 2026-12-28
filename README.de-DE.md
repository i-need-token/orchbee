<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Alle Ihre Agenten orchestrieren. An einem Ort.**

Lassen Sie Claude Code, Codex, Antigravity CLI und 30 weitere Agenten gleichzeitig arbeiten und sich gegenseitig orchestrieren.

Kostenlos und Open Source · Windows, macOS und Linux · Keine Telemetrie

**[Für Windows, macOS und Linux herunterladen](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Funktionen](#funktionen) · [Datenschutz](#datenschutz) · [Installation](#installation) · [Tech-Stack](#tech-stack) · [Community](#community)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="Die Orchbee-App in drei Szenen: Claude Code spannt Antigravity CLI und Codex ein; eine gelbe Markierung zeigt, welcher von fünf Agenten eine Antwort braucht; ein Klick auf einen Teil einer Webseite sagt Claude Code, was zu ändern ist" width="838" /></a>

</div>

---

Orchbee ist ein gemeinsamer Ort, an dem Menschen und KI-Agenten Seite an Seite arbeiten. Jeder Agent läuft unverändert in seinem eigenen Terminal, das auf dem Kern von [Ghostty](https://ghostty.org) aufbaut.

**Die Grundlage ist Multiplexing.** Eine herkömmliche Terminalsitzung endet, wenn ihr Fenster geschlossen wird. Eine Orchbee-Sitzung läuft im Hintergrund weiter, und mehrere Clients können sich gleichzeitig mit ihr verbinden: Terminaloberfläche, Desktop-App und Befehlszeile zeigen und steuern dieselbe Sitzung in Echtzeit.

**So wird Orchbee zur gemeinsamen Umgebung für Menschen und Agenten.** Alles, was ein Mensch hier tun kann, kann ein Agent genauso über die Befehlszeile `orchbee` tun. CLI-Agenten wie Claude Code, Codex, Antigravity CLI, OpenCode und Pi laufen unverändert und können damit etwas, das ihnen allein fehlt: **zusammenarbeiten**.

Orchbee erkennt mehr als 30 Agenten-CLIs, zeigt den Status jedes Agenten auf einen Blick und ordnet die Arbeit in der Seitenleiste nach Projekten.

Der Name verbindet **orch**estrator (Dirigent) mit **bee** (Biene) – unabhängige Arbeiterinnen, die wie eine Einheit zusammenwirken.

> [!NOTE]
> Orchbee ersetzt Ihre Agenten nicht. Es gibt ihnen ein Terminal, in dem sie nebeneinander laufen und zusammenarbeiten. So wechseln Sie von **human-in-the-loop** zu **human-on-the-loop**: Sie behalten die Aufsicht und greifen nur ein, wenn es nötig ist. Sie nutzen weiterhin Ihre gewohnten Agenten, mit Ihren eigenen Konten und Einstellungen.

## Funktionen

### Läuft mit den Agenten, die Sie schon nutzen

Gleiche Installation, gleiche Anmeldung, gleiche Einstellungen. Insgesamt mehr als 30 Agenten.

<img src="resources/readme/agents.webp" alt="Die Logos von fünfzehn Agenten: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code und Kiro CLI" width="838" />

### In zehn Terminals müssen Sie suchen. In Orchbee sehen Sie es sofort.

Einer Ihrer Agenten wartet auf eine Antwort. In der Seitenleiste ist es der gelbe.

<img src="resources/readme/compare.webp" alt="Links übereinanderliegende Terminalfenster, das fragende unter den anderen; rechts dieselben Agenten in der Seitenleiste von Orchbee, der fragende gelb markiert" width="838" />

### Aus dem Terminal wird ein Chat

Lesen Sie die Antworten Ihres Agenten, sehen Sie die geänderten Dateien und genehmigen Sie seine Befehle. Das Terminal ist immer nur einen Klick entfernt.

Derzeit funktioniert das nur mit Antigravity CLI. Sie möchten es für einen anderen Agenten? [Sagen Sie es uns auf GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="Die Orchbee-App: Antigravity CLI als Unterhaltung, mit seiner Antwort, den geänderten Dateien, jeder Änderung Zeile für Zeile und einem Befehl, der auf Genehmigung wartet" width="838" />

### Ein Prompt, 48 Sub-Agenten bei der Arbeit

Ihr Agent teilt eine große Aufgabe auf und startet die Sub-Agenten selbst. Jeder hat sein eigenes Terminal, sodass Sie jederzeit hineinsehen oder eingreifen können.

<img src="resources/readme/crew.webp" alt="Ein Agent in der Orchbee-App, der 48 Module verteilt hat; darunter in der Liste der Status jedes Sub-Agenten" width="838" />

### Fenster schließen. Überall weitermachen.

Die Agenten laufen im Hintergrund auf Ihrem Computer, nicht im Fenster. Öffnen Sie sie wieder in der App oder in einem beliebigen Terminal.

<img src="resources/readme/back.webp" alt="Dieselben Agenten in der Orchbee-App und in einem Terminal" width="838" />

### Alles andere im selben Fenster

Branches, Reviews, Server und Ihre anderen Computer, ohne die App zu wechseln.

<img src="resources/readme/worktrees.webp" alt="Das Formular für einen neuen Worktree in der Orchbee-App, über der Liste der Arbeitsbereiche, jeder auf einem eigenen Branch" align="right" width="520" />

#### Ein eigener Branch für jede Aufgabe

Öffnen Sie einen Git-Worktree aus der Seitenleiste, und Ihre Agenten kommen sich bei den Dateien nie in die Quere. Nach dem Merge entfernen Sie ihn samt Branch.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Zwei Terminals der Orchbee-App: Codex hat Claude Code und Antigravity CLI mit je einem Befehl gestartet, und Claude Code arbeitet an seinem Teil" align="left" width="520" />

#### Agenten können Agenten steuern

Mit einem Befehl startet ein Agent einen anderen, übergibt ihm Arbeit und liest seine Antwort.

<br clear="both" />

<img src="resources/readme/search.webp" alt="Die Suche in der Orchbee-App: ein eingetipptes Wort und die dazu passenden Agenten, der Arbeitsbereich und die Dateien" align="right" width="520" />

#### Alles finden

Agenten, Arbeitsbereiche, Dateien und Einstellungen. Agenten, die auf Sie warten, stehen ganz oben.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="Die Orchbee-App, während der Tab einer Datei gezogen wird: Die untere Hälfte der Webseite neben dem Agenten ist als sein neuer Platz markiert" align="left" width="520" />

#### Alles nebeneinander anordnen

Agenten, Dateien, Webseiten und Terminals: alles Tabs. Ziehen Sie einen an den Rand, um das Fenster zu teilen, oder lassen Sie ihn frei darüber schweben.

<br clear="both" />

<img src="resources/readme/review.webp" alt="Die Änderungen an einer Datei, Zeile für Zeile, neben der Liste aller geänderten Dateien in der Orchbee-App" align="right" width="520" />

#### Jede Änderung lesen, bevor sie rausgeht

Gehen Sie Datei für Datei durch, was ein Agent geändert hat, und committen Sie es gleich dort.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Die Server, die in jedem Arbeitsbereich laufen, in der Orchbee-App, mit ihren Ports und der Schaltfläche, die einen stoppt" align="left" width="520" />

#### Wissen, was wo läuft

Alle Server, die Ihre Agenten gestartet haben, nach Arbeitsbereich. Stoppen Sie den, den Sie vergessen haben.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Das Menü eines Arbeitsbereichs in der Orchbee-App: drei Computer zur Auswahl, jeweils mit freier CPU, freiem Arbeitsspeicher und freiem Datenträgerplatz" align="right" width="520" />

#### Auch Ihre anderen Computer nutzen

Fügen Sie jede Maschine hinzu, die Sie über SSH erreichen. Die Agenten dort erscheinen in derselben Liste.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Die Commits aller Branches als ein Diagramm in der Orchbee-App und das Menü eines Branches" align="left" width="520" />

#### Alle Branches im Blick

Vergleichen, mergen und rebasen Sie die Branches Ihrer Agenten direkt im Git-Diagramm.

<br clear="both" />

### Ganz in Ihrem Stil

Zehn helle Designs, zehn dunkle und jede Designfarbe, die Ihnen gefällt. Nutzen Sie tagsüber eines und nachts ein anderes.

<img src="resources/readme/themes.webp" alt="Die Orchbee-App in mehreren hellen Designs" width="838" />

## Datenschutz

Das Orchbee-Terminal verwendet keine Telemetrie und wird das auch nie tun. Wir laden keine Nutzungsdaten zu Analysezwecken hoch, verfolgen kein Nutzerverhalten und senden keine automatischen Absturzberichte. Auch anonyme Telemetrie und Telemetrie auf Opt-in-Basis sind untersagt.

## Installation

> [!IMPORTANT]
> Orchbee läuft unter Windows (x86_64), unter macOS 13 oder neuer (Apple Silicon und Intel) und unter Linux (x86_64 und ARM64).

### Windows: Desktop-App, Terminal und CLI

Laden Sie `Orchbee-<version>-windows-x86_64-setup.exe` von der [Releases-Seite](https://github.com/i-need-token/orchbee/releases) herunter, und führen Sie die Datei aus.

- Wird nur für den aktuellen Benutzer installiert, ohne Administratorrechte.
- Fügt den Befehl `orchbee` zu Ihrem `Path` hinzu. Öffnen Sie ein neues Terminal, um ihn zu verwenden.
- Das Installationsprogramm ist noch nicht codesigniert, daher fragt Windows SmartScreen möglicherweise nach einer Bestätigung.

Oder installieren Sie über PowerShell nur die Terminaloberfläche und die CLI:

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: Desktop-App, Terminal und CLI

Laden Sie das Disk-Image für den Chip Ihres Mac von der [Releases-Seite](https://github.com/i-need-token/orchbee/releases) herunter: `Orchbee-<version>-macos-aarch64.dmg` für Apple Silicon, `Orchbee-<version>-macos-x86_64.dmg` für Intel. Öffnen Sie es, und ziehen Sie **Orchbee** in den Ordner „Programme“. Beim ersten Start wird der Befehl `orchbee` eingerichtet, genau wie bei der Installation über das Terminal weiter unten.

Oder installieren Sie über ein Terminal nur die Terminaloberfläche und die CLI; das Skript erkennt Apple Silicon oder Intel automatisch:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Der Befehl wird unter `~/.local/bin/orchbee` verlinkt, und das Installationsskript nimmt diesen Ordner für neue Terminals in `PATH` auf: mit zwei Zeilen in `~/.zshenv` für zsh oder in der Login-Datei von bash. Öffnen Sie ein neues Terminal, um `orchbee` zu verwenden; `orchbee uninstall` entfernt diese Zeilen wieder. Bei einer anderen Shell gibt das Skript die Zeile aus, die Sie hinzufügen müssen.

Bekannte Einschränkungen unter macOS:

- Intel-Macs werden nur in der CI getestet.
- Bilder erscheinen in Terminals, die das Kitty-Grafikprotokoll beherrschen, etwa Ghostty und kitty; iTerm2 und das macOS-Programm „Terminal“ zeigen ein gröberes Bild aus Zeichenzellen.

### Linux: Desktop-App, Terminal und CLI

Laden Sie das AppImage oder das Debian-Paket für Ihren Prozessor von der [Releases-Seite](https://github.com/i-need-token/orchbee/releases) herunter: `Orchbee-<version>-linux-x86_64.AppImage` oder `Orchbee-<version>-linux-x86_64.deb`, für ARM64 die Dateien mit `linux-aarch64`. Machen Sie das AppImage ausführbar und öffnen Sie es, oder installieren Sie das Paket unter Debian oder Ubuntu mit `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. Beim ersten Start wird der Befehl `orchbee` eingerichtet, genau wie bei der Installation über das Terminal weiter unten.

Oder installieren Sie über ein Terminal nur die Terminaloberfläche und die CLI; das Skript erkennt x86_64 oder ARM64 automatisch:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Alles landet in Ihrem Home-Verzeichnis; Root-Rechte sind nicht nötig.
- Der Befehl wird unter `~/.local/bin/orchbee` verlinkt, und das Installationsskript nimmt diesen Ordner für neue Terminals in `PATH` auf: mit zwei Zeilen in `~/.bashrc` für bash oder in `~/.zshenv` für zsh. Öffnen Sie ein neues Terminal, um `orchbee` zu verwenden; `orchbee uninstall` entfernt diese Zeilen wieder. Bei einer anderen Shell gibt das Skript die Zeile aus, die Sie hinzufügen müssen.

Bekannte Einschränkungen unter Linux:

- ARM64 wird nur in der CI getestet.
- GNOME zeigt das Orchbee-Symbol in der oberen Leiste nur mit der AppIndicator-Erweiterung an, die in Ubuntu enthalten ist.
- Kennwörter für andere Maschinen werden in einem Secret-Service-Schlüsselbund gespeichert, etwa GNOME Keyring oder KWallet; fehlt ein solcher, zum Beispiel auf einem Server, fragt Orchbee jedes Mal nach.

### Nur Terminal und CLI

```sh
npm install -g orchbee@next
```

Erfordert Node.js 22 oder neuer. Damit installieren Sie die Terminaloberfläche und die CLI, ohne die Desktop-App.

### Starten

```sh
orchbee          # Terminaloberfläche öffnen
```

Oder öffnen Sie **Orchbee** unter Windows über das Startmenü, unter macOS aus dem Ordner „Programme“ oder unter Linux über das Anwendungsmenü.

### Aktualisieren

```sh
orchbee update
```

Installiert die neueste Version neben der vorhandenen. Laufende Terminals und Agenten arbeiten weiter; öffnen Sie Orchbee erneut, um die neue Version zu verwenden. Auch die Desktop-App bietet **Aktualisieren** an, sobald eine neuere Version bereitsteht. Version 0.1.0-beta.1 hat keinen Update-Befehl. Installieren Sie von dort aus die nächste Version einmal von Hand, mit dem Installationsprogramm oder über npm wie oben beschrieben.

### Deinstallieren

Unter Windows entfernen Sie Orchbee unter **Einstellungen › Apps** oder führen `orchbee uninstall` aus. Unter macOS führen Sie `orchbee uninstall` aus und legen dann **Orchbee** aus dem Ordner „Programme“ in den Papierkorb. Unter Linux führen Sie `orchbee uninstall` aus; danach löschen Sie das AppImage oder führen beim Debian-Paket `sudo apt remove orchbee` aus. Bei einer Installation über npm führen Sie `orchbee uninstall` und danach `npm rm -g orchbee` aus. Ihre Daten in `~/.orchbee` bleiben erhalten; mit `--delete-data` werden auch sie entfernt.

<details>
<summary>Aus dem Quellcode bauen</summary>

**Voraussetzungen:** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 über rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Starten Sie die Desktop-App:

```bash
pnpm desktop
```

Bauen Sie die Terminaloberfläche in einen Ordner, und führen Sie dann das Programm aus, das der Befehl ausgibt:

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Tech-Stack

- **Rust** – Terminaloberfläche, Befehlszeile und Hintergrunddienste
- **Zig** – nativer Terminalprozess
- **Ghostty VT** – Terminalemulation
- **Electron** – Rahmen der Desktop-App
- **React** – Oberfläche der Desktop-App
- **TypeScript** – Code der Desktop-App und der gemeinsamen Pakete
- **WebGPU** – GPU-beschleunigte Terminaldarstellung
- **Node.js** – Werkzeuge im Repository

## Community

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) – Fehlerberichte und Funktionswünsche
- [Sicherheitsrichtlinie](SECURITY.md) – Sicherheitslücken vertraulich melden

## Star-Verlauf

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Diagramm des Star-Verlaufs" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## Lizenz

[MIT](LICENSE). Komponenten von Drittanbietern sind in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) aufgeführt.
