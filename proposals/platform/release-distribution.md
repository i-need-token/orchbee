# Release Distribution

| Field             | Value                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Status            | Proposed on 2026-11-11 for the first public build. Rows marked Decided restate product-owner decisions and rows marked Built restate shipped code; neither is open. Rows marked Chosen are this page's values: each stays revisable until the first candidate is tagged and is frozen from then on.                                                                                                    |
| Owner             | Maintainers of `apps/orchbee`, `apps/desktop`, `crates/local-runtime`, the release scripts under `scripts/`, and the release workflow                                                                                                                                                                                                                                                                  |
| Current authority | [Windows release installation](../../apps/orchbee/docs/windows-cli-configuration.md#windows-release-installation), [package versioning](../../docs/PACKAGES.md#versioning), the [CLI command surface](../../docs/cli/command-surface.md), the [shared runtime store](versioning-and-upgrade.md#shared-runtime-store), and [locations outside the data root](data-root-layout.md#outside-the-data-root) |
| Exit condition    | Delete this proposal once the installer, the npm package, the release workflow, and `update` ship and each rule lives in its owning guide or standard.                                                                                                                                                                                                                                                 |

Every name below is read by a person, a script, or an installed build that cannot be changed
afterwards. A builder takes names from this page and adds none. In the Basis column, Verified names
what was checked and Unverified names what a slice must still prove. Development and test builds
replace `orchbee` and `Orchbee` in every name by their
[environment](environment-isolation.md#environments) names and never create a name on this page.

## Platforms and programs

| Item            | Value                                                                                                                                                                                                  | Used by                                                                       | Basis                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Platform tokens | `windows-x86_64`, `windows-aarch64`, `macos-aarch64`, `macos-x86_64`, `linux-x86_64`, `linux-aarch64`                                                                                                  | Manifest `platform`, feed paths, download names, store admission              | Decided. Built: `manifest::own_platform()` yields exactly these                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Programs        | `orchbee`, `orchbee-server`, `orchbee-worker`, `orchbee-terminal-host`, with `.exe` on Windows; `orchbee-files`, the File Bar's process, and `rg`, which `file-bar.json` declares beside `cohort.json` | Release directory, process names, `cohort.json`                               | Built: `scripts/stage-native-windows.mjs` and `scripts/stage-local-runtime.mjs`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Launcher        | `orchbee-launcher.exe` in a Windows release directory, installed as `bin\orchbee.exe`                                                                                                                  | [Runtime store](#runtime-store)                                               | Chosen. Built on Windows                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Window launcher | `orchbee-desktop-launcher.exe` in a Windows release directory, installed as `desktop\orchbee-desktop.exe`                                                                                              | Start menu shortcut, taskbar, uninstall registration                          | Chosen in [automatic updates](automatic-updates.md#window-launcher). Built on Windows and staged in every release directory; the store's window step places it as the entry, Setup's included                                                                                                                                                                                                                                                                                                    |
| Application     | `Orchbee`; its Windows executable is `orchbee-desktop.exe`                                                                                                                                             | Window title, shortcuts, installer, bundle                                    | Built: `apps/desktop/src/distribution/desktop-distribution-profile.ts`                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Linux C library | One build per Linux token, statically linked against musl, so `linux-*` names no C library. A build that ever needs one takes a new token; `linux-x86_64` and `linux-aarch64` keep theirs              | Manifest `platform`, npm sub-packages without a `libc` field, remote installs | Chosen. Verified by reading: `Cargo.lock` holds no C-library dependency beyond `libc`, and staging already builds the Terminal Host for `x86_64-linux-musl`. Built: the Linux release rows stage every program for the row's `<cpu>-unknown-linux-musl` target with Rust's musl standard library alone, since the workspace builds no C code. Verified 2026-11-26 on `linux-x86_64` in Ubuntu: the programs are static, and the archive, install.sh and npm routes install, update and uninstall |
| Linux Desktop   | Runs on glibc only, because Electron does; its floor is Electron's                                                                                                                                     | `orchbee-desktop-*` archive                                                   | Unverified: Electron's floor was not looked up                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Versions and tags

| Item           | Value                                                                                                                                                                                                                                                                                                      | Used by                                                                  | Basis                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Scheme         | SemVer 2.0.0 without build metadata; pre-releases are `<version>-beta.<n>`. `0.1.0` is the public beta                                                                                                                                                                                                     | `--version`, manifest `version`, handshake, data root                    | Decided; `-beta.<n>` is the [package rule](../../docs/PACKAGES.md#versioning)                                            |
| One version    | Client, Server, Worker, Terminal Host, Desktop, and every npm package of a release carry the same version                                                                                                                                                                                                  | Every artifact                                                           | Decided                                                                                                                  |
| Source         | The root `Cargo.toml` `[workspace.package] version`. The Client, Server, Worker and Windows launcher crates, `crates/local-runtime`, and `apps/orchbee/crates/workbench-client` inherit it; the release-version script also writes `apps/desktop/package.json` and the Terminal Host's `build.zig` default | Release-version script, tag check                                        | Decided                                                                                                                  |
| Tag            | `v<version>`, as `v0.1.0-beta.1`. The GitHub Release takes the tag as its name and is a pre-release exactly when the version has a pre-release part                                                                                                                                                        | Release workflow trigger, release notes                                  | Chosen                                                                                                                   |
| Built once     | One tag gives one workflow run, and every download, npm package, and feed directory of that version comes from that run. A published version is never rebuilt or signed again; a fix is the next version                                                                                                   | Store directory names, feed paths, `SHA256SUMS`                          | Chosen                                                                                                                   |
| Build identity | Manifest `buildId` is `<40-hex commit>.<workflow run number>`; the commit is also `ORCHBEE_SOURCE_COMMIT`                                                                                                                                                                                                  | Diagnostics                                                              | Chosen. Verified: fits the `buildId` grammar                                                                             |
| npm dist-tag   | `next` for a version with a pre-release part, `latest` otherwise                                                                                                                                                                                                                                           | `npm i -g orchbee@next`                                                  | Chosen; the package rule requires a tag other than `latest`                                                              |
| Sequence       | Tags ascend strictly in SemVer precedence: `0.1.0-beta.1`, `0.1.0-beta.2`, …, `0.1.0`, `0.1.1`. The tree carries the next version to tag: it becomes `0.1.0-beta.1` before any release-named build leaves the machine that built it, and moves on in the commit after each tag                             | Lower-version refusal, data root `newestVersion`, upgrade backup folders | Chosen. Verified against `version_record.rs`, `data_root/state.rs`, and Desktop's `prepareDesktopDataRoot.ts`; see below |

The tree says `0.1.0` today, which SemVer orders above `0.1.0-beta.1`. The sequence rule, not a data
reset, is what keeps the first candidate safe:

- A data root is admitted by its `layout` alone. `newestVersion` is only ever raised, never compared
  for admission, and a record migrates by its own format `version`. A root that a `0.1.0` build
  wrote therefore opens under `0.1.0-beta.1` without refusal or migration and keeps saying
  `newestVersion: "0.1.0"`.
- The store does compare product versions: with `0.1.0` active, the
  [lower-version refusal](#update-minimum) would refuse `0.1.0-beta.1`. So no build that calls
  itself `0.1.0` is published into a store before the public `0.1.0`.
- Records written before the first candidate otherwise stay under the
  [pre-release rule](data-root-layout.md#persisted-data-versions-and-migration): nothing migrates,
  and the person resets a record a candidate refuses.

## Download names

`<version>` and `<platform>` are the values above. Every name is a GitHub Release asset of the
version; the [feed](#release-feed) names the archive by its address.

| File                                          | Platforms                         | Holds                                                                                                                       | Basis                                                                                           |
| --------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `Orchbee-<version>-<platform>-setup.exe`      | `windows-*`                       | The per-user installer: window application, runtime, and the `orchbee` command                                              | Chosen                                                                                          |
| `Orchbee-<version>-<platform>.dmg`            | `macos-*`                         | Developer ID-signed and notarized `Orchbee.app` with its runtime inside                                                     | Chosen                                                                                          |
| `orchbee-desktop-<version>-<platform>.tar.gz` | `linux-*`                         | The window application's per-user tree, which install.sh `--desktop` installs and `update` installs beside a running window | Decided 2026-11-26 by the product owner; built                                                  |
| `Orchbee-<version>-<platform>.AppImage`       | `linux-*`                         | The window application with its runtime inside, in one file that runs without installing                                    | Decided 2026-11-26 by the product owner; built                                                  |
| `Orchbee-<version>-<platform>.deb`            | `linux-*`                         | The window application under `/opt/orchbee/` with its menu entry, icons and AppArmor profile                                | Decided 2026-11-26 by the product owner; built                                                  |
| `orchbee-desktop-<version>-<platform>.zip`    | `windows-*`                       | The packaged window application directory, which `update` installs beside a running window                                  | Chosen in [automatic updates](automatic-updates.md#how-the-window-updates); built, not yet read |
| `orchbee-<version>-<platform>.zip`            | `windows-*`                       | The signed release directory, for the command line alone                                                                    | Chosen                                                                                          |
| `orchbee-<version>-<platform>.tar.gz`         | `macos-*`, `linux-*`              | The same, with executable modes kept                                                                                        | Chosen                                                                                          |
| `orchbee-<version>-<platform>.feed.json`      | `windows-*`, `macos-*`, `linux-*` | The [feed document](#feed-document-version-1) naming that `.zip` or `.tar.gz`                                               | Chosen                                                                                          |
| `orchbee-<version>-<platform>.feed.json.sig`  | `windows-*`, `macos-*`, `linux-*` | Its signature document, the one file `SHA256SUMS` does not list                                                             | Chosen                                                                                          |
| `orchbee-<version>.notes.json`                | One per version                   | The release notes of the version and the ones before it, for installations that do not have it yet                          | Chosen; built                                                                                   |
| `SHA256SUMS`                                  | One per version                   | One `sha256sum` line, `<64 hex>`, two spaces, file name, LF, for every other file of the version, in name order             | Chosen                                                                                          |

- An archive holds one top-level directory named like the archive without its extension.
- A signed release directory is `release.json`, `release.json.sig`, and every file the manifest
  lists at its `path`. Each manifest `url` is the relative path equal to `path`, so the one signed
  manifest of a version and platform serves the archive, the installer's bundled runtime, the npm
  sub-package, and `update`.
- The Windows installer and its programs carry no Authenticode signature in the first version
  (Decided); the README gives the SmartScreen steps.

## npm packages

| Package                     | Role                                                                                                                                                                                          | Basis                                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orchbee`                   | The only package a person installs. Its `bin` is `orchbee`, a Node launcher; it lists the sub-packages of its own version as exact `optionalDependencies`, and only those that were published | Decided. Verified 2026-11-11: the registry answers 404 for `orchbee`, and for `orch-bee` and `orch_bee`, which npm's similar-name rule compares                                         |
| `@orchbee/cli-win32-x64`    | `windows-x86_64` release directory                                                                                                                                                            | Chosen: `@orchbee/cli-<process.platform>-<process.arch>`. Verified 2026-11-11: the registry knows no `orchbee` scope and no package in it; no `packages/*` directory starts with `cli-` |
| `@orchbee/cli-win32-arm64`  | `windows-aarch64` release directory                                                                                                                                                           | As above                                                                                                                                                                                |
| `@orchbee/cli-darwin-arm64` | `macos-aarch64` release directory                                                                                                                                                             | As above                                                                                                                                                                                |
| `@orchbee/cli-darwin-x64`   | `macos-x86_64` release directory                                                                                                                                                              | As above                                                                                                                                                                                |
| `@orchbee/cli-linux-x64`    | `linux-x86_64` release directory                                                                                                                                                              | As above                                                                                                                                                                                |
| `@orchbee/cli-linux-arm64`  | `linux-aarch64` release directory                                                                                                                                                             | As above                                                                                                                                                                                |

- A sub-package holds the signed release directory under `release/`, declares `os` and `cpu`, and
  has no `bin` and no install script.
- The launcher runs nothing at install time. On each start it reads the
  [pointer](#runtime-store); when no version is active or the carried version is higher than the
  active one, it runs the carried `orchbee install --no-path`; then it runs the active `orchbee`
  with the same arguments, streams, and signals and returns its exit code. On a platform without a
  sub-package it prints one line naming the supported platforms.
- Built, not published: `scripts/package-npm.mjs` writes `orchbee` and the sub-packages of the
  release directories it is given from the templates in `apps/orchbee/npm/`. The launcher reads the
  store root by the rule `orchbee install` uses, waits while another start's install answers
  `busy`, and stops when the install reports a version directory outside that root.
- These packages are carriers of the product, not libraries under `packages/*`: their version is
  always the product version, an exception that [Packages](../../docs/PACKAGES.md#versioning)
  states.
- `npm rm -g orchbee` removes only the carrier; `orchbee uninstall` comes first.

## Commands

| Command                                                                           | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Basis                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orchbee install [--no-path] [--allow-downgrade] [--format text\|json]`           | Installs the signed release directory the running `orchbee` sits in and makes it the active version. Run from a version directory of the store, it verifies and activates that version again. `--no-path` skips the [PATH step](#runtime-store). It asks nothing, so it takes no `--yes`                                                                                                                                                                                                                                                                                                                                                                                                                                             | Chosen. Built on Windows, PATH step included; built on macOS and Linux with the link as the PATH step, run on a Mac from the 0.1.0-beta.14 rehearsal's archive                                                                                                                                                                                                                                                   |
| `orchbee uninstall [--delete-data] [--format text\|json]`                         | The one [uninstall](data-root-layout.md#uninstall): program files, PATH entry or link, installer entries, Agent integrations; data stays unless `--delete-data`. A release build lists what goes, with open terminals and Agents, and runs only when the person types `orchbee` at an interactive console; development and test builds require `--confirm`                                                                                                                                                                                                                                                                                                                                                                           | `uninstall` Decided; options Chosen under the [destructive rule](../../docs/cli/command-surface.md#destructive-and-interactive-commands); Built on Windows; built on macOS and Linux, run on a Mac from the 0.1.0-beta.14 rehearsal's archive                                                                                                                                                                    |
| `orchbee update [--format text\|json]`                                            | Installs the newest version of the selected channel from the feed, or says it is up to date when the channel offers nothing newer. With a window installed, it also installs that version's window [beside the running one](automatic-updates.md#how-the-window-updates)                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Built on Windows and macOS and offered in their release builds; withheld in Linux release builds until its download is built; `channel` stays withheld. The window part is built on Windows and macOS, on in release builds from the window self-update release on, and run on a Mac with a test build                                                                                                           |
| `curl -fsSL https://orchbee.com/install.sh \| sh`                                 | macOS and Linux: reads the `stable` feed document of its platform, downloads the archive it names and checks its size and SHA-256, runs its `orchbee install`, and removes the unpacked copy. A platform without a feed is told so in one sentence and nothing is installed. After `sh -s --`: `--version <version>`, which reads that release's feed asset, `--no-path`, and `--desktop`, which also installs the window application: on macOS it checks the window archive the feed names in `extensions.desktop` by size and SHA-256, has the application's bundled Client store that window version with `--installer-window`, and copies the application into `/Applications` when that is writable, otherwise `~/Applications` | Chosen; `--desktop` on macOS chosen 2026-11-15 while the application is ad-hoc signed, as the one prompt-free way to install it. Built in `apps/website/public/install.sh`; proven in the macOS release smoke against the row's own files; Linux `--desktop` waits for its window archive                                                                                                                        |
| `irm https://orchbee.com/install.ps1 \| iex`                                      | Windows: reads the `stable` feed document of `windows-x86_64`, downloads the archive it names and checks its size and SHA-256, runs its `orchbee install`, and removes the unpacked copy. It installs the terminal interface and CLI, not the desktop application. Run as `& ([scriptblock]::Create((irm https://orchbee.com/install.ps1)))`, it takes `-Version <version>`, which reads that release's feed asset, and `-NoPath`                                                                                                                                                                                                                                                                                                    | Built in `apps/website/public/install.ps1` so that a Windows machine can be given a release over SSH; run on Windows 2026-12-03 in Windows PowerShell 5.1 and PowerShell 7 against the live feed, each install followed by `orchbee update`; the Windows release smoke runs it in both against the row's own files. Offered beside the Windows installer on the website, decided 2026-12-03 by the product owner |
| `Orchbee-<version>-<platform>-setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART` | Unattended install; the installer's own switches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Inno Setup's documented switches; not rechecked                                                                                                                                                                                                                                                                                                                                                                  |

Five helper modes are a contract between builds, not commands: help, completion, and the Agent guide
leave them out, the owning guide documents them, and their grammar never changes. A change adds a
new name, as for [`--machine-link`](../../apps/orchbee/docs/machines.md#link-helper); no name
carries a version number.

| Helper                                                       | Run by                                                                              | Effect                                                                                                                                                                                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orchbee --complete-install [--no-path] [--allow-downgrade]` | The Client that just published this copy, by `install` or `update`                  | [Completes the install](#update-minimum) of the version it belongs to                                                                                                                          |
| `orchbee --installer-uninstall [--delete-data]`              | A platform uninstaller, after its own confirmation dialog                           | The same uninstall without a prompt. It ends no terminal: with one open in any Session of the environment it changes nothing, and the uninstaller says to quit Orchbee first. Built on Windows |
| `orchbee --automatic-update`                                 | The Session Server, on its [schedule](automatic-updates.md#who-checks-and-installs) | `update` without adding the `Path` entry, printing only its JSON document. Built on Windows                                                                                                    |
| `orchbee --record-client-failure <version>`                  | Either launcher, through the previous version, after a Client of `<version>` failed | [Records one Client failure](automatic-updates.md#what-counts-and-who-records-it) of `<version>`; prints nothing and exits `0`. Built                                                          |
| `orchbee --installer-window`                                 | Setup or install.sh, through the Client bundled in the window directory it unpacked | [Installs that window version](automatic-updates.md#what-setup-does) into the store, answering like `install`. Built on Windows and macOS; release builds answer it from the window release on |

| Variable                               | Meaning                                                                                                                                      | Basis                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `ORCHBEE_INSTALL_DIR`                  | Another store root, on every platform. `XDG_DATA_HOME` and `XDG_BIN_HOME` are not read                                                       | Decided; Built on Windows, macOS and Linux                                                    |
| `ORCHBEE_HOME`                         | Another data root                                                                                                                            | Built                                                                                         |
| `ORCHBEE_UPDATE_FEED`                  | Another feed document address, an absolute local path or an HTTPS address without a query, with `{channel}`; the signature is still required | Decided 2026-11-13; replaces `ORCHBEE_UPDATE_MANIFEST`, which no released build read          |
| `HTTPS_PROXY`, `ALL_PROXY`, `NO_PROXY` | Passed to the download of `update`, with the system proxy as the default; nothing else of the environment reaches it                         | Decided as a default; Built on Windows, the system proxy as its manual per-user settings only |

## Locations and identity

| Item                 | Windows                                                                                                                                                      | macOS                                                                                                         | Linux                                                                            | Basis                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Store root           | `%LOCALAPPDATA%\Programs\Orchbee\`                                                                                                                           | `~/.local/share/orchbee/`                                                                                     | `~/.local/share/orchbee/`                                                        | Decided                                                                                                                                        |
| `orchbee` on PATH    | One user `Path` entry, `<store root>\bin`, added once                                                                                                        | Link `~/.local/bin/orchbee`, and two marked lines in the shell startup file while `PATH` lacks `~/.local/bin` | Link `~/.local/bin/orchbee`                                                      | Decided: one entry or link; on macOS also a marked startup-file edit that uninstall removes. What the entry names is Chosen. The link is built |
| Data root            | `%USERPROFILE%\.orchbee`                                                                                                                                     | `~/.orchbee`                                                                                                  | `~/.orchbee`                                                                     | Decided, Built                                                                                                                                 |
| Window application   | `<store root>\desktop\`, with one directory per window version behind the window launcher                                                                    | `Orchbee.app` in Applications                                                                                 | `<store root>/desktop/`                                                          | Decided; the Windows inner layout is proposed in [automatic updates](automatic-updates.md#how-the-window-updates)                              |
| Application identity | AppUserModelID `com.orchbee.desktop`                                                                                                                         | Bundle identifier `com.orchbee.desktop`                                                                       | Desktop entry `~/.local/share/applications/orchbee.desktop`, icon name `orchbee` | Chosen; replaces `com.electron.orchbee`. Development and test profiles append `.dev` and `.test` as today                                      |
| System entries       | Start menu shortcut `Orchbee`; uninstall registration `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\com.orchbee.desktop_is1`, shown as `Orchbee` | Files macOS keeps under `~/Library` by the bundle identifier                                                  | Icons under `~/.local/share/icons/hicolor/`                                      | Chosen. Verified: Inno Setup names the key `<AppId>_is1` and writes it under `HKCU` in a per-user install                                      |

- The Windows installer is built with Inno Setup: `AppId` `com.orchbee.desktop` for both
  architectures, `PrivilegesRequired=lowest`, one architecture per installer. A later installer with
  the same `AppId` replaces the installation. It shows no directory, components, or licence page:
  Ready to Install, progress, then a finish page with a Launch Orchbee box, in English and
  Simplified Chinese. Chosen. Verified 2026-11-11: both GitHub Windows runner images carry Inno
  Setup 6.7.1, and an installer can be limited to `arm64`. The workflow fails when the compiler
  version differs from the one it pins. Unverified: Inno Setup appears to ship no Simplified Chinese
  translation, so the installer carries a reviewed copy of that file.
- The installer writes only `desktop\`, the shortcut, and the registration, then runs the bundled
  `orchbee install`; a higher active version stays active. Settled by the install slice: the store
  opens only its own names and never reads `desktop\`. Whichever writer comes first creates the
  root: a root `orchbee install` creates carries a protected private access rule in place of the
  one it would inherit, which `desktop\` then inherits, and an existing root is admitted when it is
  already private: the person, SYSTEM or Administrators owns it, and its access list lets no one
  else in. An elevated installer or session makes Administrators the owner, which the rule admits.
  The root the installer creates for `desktop\` inherits `%LOCALAPPDATA%\Programs`, which on some
  profiles carries another allow entry; `orchbee install` makes such a root private when that list
  is all the rule refuses and the root holds only the installer's own entries, so either order
  works there too, and a root holding anything else still refuses with `storage`. Verified
  2026-11-12 with a scratch root whose `desktop\` existed first, and 2026-11-15 below a scratch
  parent granting Users inheritable read. Unverified: an elevated installer on a fresh machine,
  which the next release dry run exercises.
- Proposed in [automatic updates](automatic-updates.md#how-the-window-updates): `update` also
  writes window versions, the window pointer, and the window launcher in `desktop\` under
  `install.lock`, and the installer writes the same names; the rest of the store still never reads
  `desktop\`.
- On macOS and Linux the window application runs the bundled `orchbee install` when it starts and
  the store holds no active version or a lower one.
- The store holds one architecture; an install that finds another refuses without writing.

## Runtime store

```text
<store root>/
├── versions/<version>/     one immutable signed release directory per installed version
├── active.json             the pointer
├── install.lock            the writer lock
├── .download/              Windows only: the update's download folder
├── bin/orchbee.exe         Windows only: the launcher
└── desktop/                Windows and macOS: the window store
    ├── orchbee-desktop.exe     Windows: the window entry, a copy of the window launcher
    ├── active.json             the window pointer
    └── versions/<version>/     one window version; on macOS its <name>.app beside its list
```

- `.download/` holds `download.lock` and, during an update, `archive.zip` and `unpacked/`. The
  update takes `download.lock` before `install.lock`, and `install` never takes it. Whoever holds
  it removes the archive and the unpacked tree when it takes the lock and on every return, never
  following a link; the folder and its lock stay. The store's other readers never open it, and
  `orchbee uninstall` removes it with the other entries.

- A version directory is named by its manifest `version` and holds that release directory
  unchanged, `release.json` and `release.json.sig` included. Publication stages inside the root and
  renames into `versions/`; an existing directory is verified and reused, never overwritten.
  `versions/` keeps version names apart from the fixed names beside it.
- `active.json` is closed JSON, replaced by a flushed rename of `active.pending` under
  `install.lock`. `version` is the record's format. `active` and the optional `previous`, the
  rollback target, each name a version directory and the lowercase SHA-256 of its `release.json`,
  which binds the directory to the manifest verified when it was installed. An optional
  `extensions` object is the only open slot.

  ```json
  {
  	"version": 1,
  	"active": { "product": "0.1.0", "manifest": "<64 hex digits>" },
  	"previous": { "product": "0.1.0-beta.3", "manifest": "<64 hex digits>" }
  }
  ```

- The pointer alone names the active version. Desktop, the npm launcher, the Windows launcher, and
  a remote start read it; nothing infers the active version from `PATH`, a link, or the highest
  directory name. A missing or unreadable pointer means no active version, which an install
  repairs.
- Windows PATH step: copy the active version's `orchbee-launcher.exe` to `bin\orchbee.exe` when its
  bytes differ, and add `<store root>\bin` to the user `Path` when it is absent. Entries of the user
  `Path` naming another directory inside the store root were written by the earlier layout; the same
  write removes them, and the result says so. The command writes the value and does not broadcast
  the change: a platform installer broadcasts at its own end (Inno Setup's `ChangesEnvironment`),
  and a broadcast from the command itself waits for an unsafe-code policy decision. The launcher
  reads `active.json`, starts `versions\<product>\orchbee.exe` with the unchanged command line,
  console, standard handles, and environment, ends it when the launcher itself is ended, and returns
  its exit code; it reads nothing else. Verified 2026-11-12 on a test build: `bin\<stem>.exe --version` took a median 17 ms
  against 9 ms for the version's own Client (two sets of 40 warm runs each on a quiet machine), so
  the launcher adds about 8 ms per `orchbee` invocation; with other builds loading the machine, both
  doubled (34–39 against 19–22 ms).
- macOS and Linux PATH step: replace `~/.local/bin/orchbee` by rename with a link to the active
  version's `orchbee`. A file there that is not a link into the store is left alone and reported.
  When the installing process's `PATH` lacks `~/.local/bin`, macOS adds two lines that put it there
  to the person's shell startup file (`~/.zshenv` for zsh, bash's login file), which uninstall
  removes; elsewhere, or for another shell, print the one line to add. A Session Server also
  appends its cohort folder to `PATH`, so the terminals it starts find `orchbee` before a profile
  names `~/.local/bin`. Built, not yet run on a Mac.
- Every process starts its children from its own version directory. Installing only adds
  directories. A version directory is deleted only under `install.lock`, by the active version or a
  newer one, when it is neither `active` nor `previous`, no process runs from it, and no Session,
  Host, or Capsule references it. Uninstall removes only the store's own entries, and only from a
  root whose `active.json` reads as a pointer: the entries above, `active.pending` and publication
  stages, then the pointer, then the root when nothing else is in it.
- This replaces the directories named by manifest SHA-256 and the `Path` entry that named one.
  The pointer cannot be that entry, because the npm and remote routes add none. Built on Windows:
  `versions\<version>`, `active.json`, `install.lock`, the completion helper, the pointer readers,
  the launcher, the PATH step, and uninstall. Built on macOS and Linux: the same without the
  launcher, the link as the PATH step.

## Release feed

Decided 2026-11-13: a small, separately signed feed document names one archive by address, exact
size, and SHA-256. `orchbee update` verifies the feed's signature, downloads the archive, checks
its size and SHA-256, and only then unpacks it; the unpacked signed release directory then installs
as `orchbee install` would, its `release.json` verified again. The storage bucket and
`dl.orchbee.com` of the earlier design are withdrawn: nothing is paid for or signed up for.

| Address                                                                       | Answers                                                                                   |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `https://orchbee.com/update/{channel}/{platform}/feed.json`                   | The feed document of the channel's current version for that platform                      |
| `https://orchbee.com/update/{channel}/{platform}/feed.json.sig`               | Its signature document                                                                    |
| `https://github.com/i-need-token/orchbee/releases/download/v<version>/<file>` | Each [download](#download-names) of that version, the feed pair and `SHA256SUMS` included |
| `https://orchbee.com/install.sh`                                              | The install script for macOS and Linux                                                    |
| `https://orchbee.com/install.ps1`                                             | The install script for Windows                                                            |

### Feed document, version 1

One document per version and platform, written by `scripts/release-feed.mjs`: UTF-8, the output
of `JSON.stringify` of these members in this order, followed by one LF, at most 64 KiB. A reader
accepts any JSON spelling of the same members; the signature covers the exact bytes, so a written
document is never reformatted.

```text
{"schemaVersion":1,"product":"orchbee","channel":"stable","platform":"windows-x86_64","version":"0.1.0-beta.2","buildId":"<label>","manifest":{"sha256":"<64 hex>"},"archive":{"format":"zip","url":"https://github.com/i-need-token/orchbee/releases/download/v0.1.0-beta.2/orchbee-0.1.0-beta.2-windows-x86_64.zip","size":27000000,"sha256":"<64 hex>"}}
```

| Member           | Rule                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| top level        | Closed: exactly the eight members above, plus an optional `extensions` object that readers check is an object and otherwise ignore                                                                                   |
| `schemaVersion`  | The number `1`                                                                                                                                                                                                       |
| `product`        | `orchbee`                                                                                                                                                                                                            |
| `channel`        | `stable` or `preview`; must equal the selected channel                                                                                                                                                               |
| `platform`       | A platform token; must equal the updater's own                                                                                                                                                                       |
| `version`        | SemVer, at most 64 bytes, no build metadata                                                                                                                                                                          |
| `buildId`        | The manifest's `buildId` grammar                                                                                                                                                                                     |
| `manifest`       | Closed object; `sha256` is the lowercase SHA-256 of the `release.json` inside the archive, the identity the store pointer records                                                                                    |
| `archive`        | Closed object of exactly `format`, `url`, `size`, `sha256`                                                                                                                                                           |
| `archive.format` | `zip` on Windows, `tar.gz` on macOS and Linux, the archive's file extension; any other value is refused. The release tooling writes macOS and Linux feeds, and `orchbee update` reads Windows, macOS and Linux feeds |
| `archive.url`    | An HTTPS address without a query, or a relative release path resolved beside the feed                                                                                                                                |
| `archive.size`   | An integer from 1 to 1 GiB                                                                                                                                                                                           |
| `archive.sha256` | 64 lowercase hexadecimal digits                                                                                                                                                                                      |

- Signed bytes: UTF-8 `orchbee-update-feed-v1`, LF, then the exact feed document. The manifest's
  domain is `orchbee-release-manifest-v2`, so a feed signature never verifies as a manifest
  signature or the reverse. The signature document format is the manifest's, unchanged: 1 to 4
  entries, at most 4 KiB, served beside the feed as `feed.json.sig`.
- Keys: the compiled table of the build, `RELEASE_KEYS` for release builds and `TEST_KEYS` for every
  other, with the [rotation rule](versioning-and-upgrade.md#release-manifest) of the manifest.
- `apps/orchbee/src/cli/update/tests/fixtures/feed.json.signed` and `feed.json.sig` are one feed
  pair signed with the test key. The release tooling's tests reproduce both byte for byte and the
  updater's tests read them, so both sides test against the same bytes. `.signed` keeps the
  formatter away from the exact bytes.
- The archive is the `.zip` (Windows) or `.tar.gz` (macOS) releases already upload: the signed
  release directory as its one top-level folder. Release assets:
  `<stem>-<version>-<platform>.zip` or `.tar.gz`, `<stem>-<version>-<platform>.feed.json`, and
  `<stem>-<version>-<platform>.feed.json.sig`.
- Chosen in [automatic updates](automatic-updates.md#window-archive-and-file-list):
  `extensions.desktop` names the window archive `orchbee-desktop-<version>-<platform>.zip` of the
  same version, a closed object of `version`, `manifest` (the SHA-256 of the archive's
  `desktop-files.json`), `archive` under the `archive` member rules, and an optional `extensions`.
  The release tooling writes it into every Windows feed; version 1 readers ignore `extensions`, no
  reader acts on it before the window self-update release, and its members freeze with the first
  version that reads them.
- Chosen: `extensions.notes` names the [release notes](../../packages/release-notes/README.md) of the
  same version, `orchbee-<version>.notes.json`, one file for all platforms: a closed object of `url`
  and `sha256` under the `archive` member rules, `size` from 1 to 512 KiB, and an optional
  `extensions`. The updater fetches the document once an update is done or a check found a version,
  so an update neither waits for the notes nor fails because of them, and the document's form only
  grows, so a client reads the notes of every later release.
- A replayed older feed keeps a client on its version, reported as up to date; there is no expiry
  field, because it would make the owner re-sign on a schedule. A signed feed of another channel or
  platform is refused by its members.

### Release tooling

- `node scripts/release-artifacts.mjs collect` writes the feed document after the `.zip`, from the
  zip's size and SHA-256, the SHA-256 of `release.json`, and the manifest's channel, platform,
  version, and `buildId`. The release profile names the archive by its GitHub release asset address,
  from the workflow run's repository or `--repository-url`; the test profile by the bare archive
  name, so a test feed works from a folder, and signs it with the test key. `SHA256SUMS` lists the
  feed document like any other file.
- On macOS, `collect` writes the `.tar.gz` in place of the `.zip`, with `scripts/tar-gzip.mjs`
  rather than the runner's tar: owner and group 0 without names, no extended attributes, and mode
  0755 for directories and the four programs `release.json` names, whatever the copy on disk says,
  because `upload-artifact` drops modes. It copies the `.dmg` that
  `apps/desktop/scripts/package.mjs --installer` wrote and packs the darwin npm platform package;
  there is no window archive. `check` reads the `.tar.gz` and every macOS or Linux npm platform
  package: the release inside must be exactly the signed release directory, file by file, with each
  program executable. It does not check the modes of the release directory beside the archive,
  which a moved copy has lost.
- On Linux, `collect` writes the `.tar.gz` the same way, the window archive
  `orchbee-desktop-<version>-<platform>.tar.gz` with the same owners and mode 0755 where the window
  list marks a file executable and 0644 otherwise, copies the AppImage and the `.deb` that
  `apps/desktop/scripts/package.mjs --installer` wrote, and packs the linux npm platform package.
- `collect` also zips the packaged window directory, with the `desktop-files.json` that
  `apps/desktop/scripts/package.mjs` wrote into it, as the window archive and names it in the
  feed's `extensions.desktop` by the same kind of address. `check` confirms that archive's one
  top-level folder, that its list matches the entry's digest and names exactly the folder's other
  files by size and SHA-256, and that the bundled `release.json` is the feed's own. The gate copy
  names both archives by their file names.
- `collect` writes the release notes with `scripts/release-notes.mjs` and names them in the feed's
  `extensions.notes` by the same kind of address. A release needs them, so the workflow's first jobs
  stop a version that lacks them in any language, and no release candidate starts without them. They
  are the same bytes in every row, and `join` keeps them once.
- The release workflow's `release-feed` job, after `release-package` and before the
  [release gate](automatic-updates.md#the-release-gate), signs the feed with
  `ORCHBEE_RELEASE_SIGNING_KEY` in one step, which alone receives the key, and in the same step a
  gate copy of the feed, `<stem>-<version>-<platform>.gate.feed.json`, that names the archive by
  its file name and is never published; `release-publish` takes the feed's signature from it.
  Ed25519 is deterministic, so "Re-run failed jobs" writes the same signatures, and the `release`
  environment requires no reviewer, so the job adds no approval.
- The feed signature is the one published top-level file `SHA256SUMS` does not list.
  `release-artifacts.mjs check` and `release-publish.mjs github` admit it only when it verifies
  under the feed domain with a key of the build's table; `check` also confirms the feed against the
  archive and the release directory, and the draft step refuses a feed without its signature. Both
  files are ordinary assets of the draft.

### Website and the order of a release

- The served pair is a tracked file pair of the website,
  `apps/website/public/update/<channel>/<platform>/feed.json.signed` and `feed.json.sig`; the build
  renames the first to `feed.json` byte for byte, and the Worker stays assets-only. Each platform
  row a release published has its pair; a channel or platform without files answers 404, which
  `update` reports as `download` and the install scripts as no release for that platform. `/update/*` is served with `Cache-Control: no-cache`, so a
  channel move or a withdrawal is seen at once.
- Order: the tag run drafts the release with all assets, publishes npm, then publishes the
  release, and only then are the assets public, because a draft's assets answer 404 to an anonymous
  request. The proposed [release gate](automatic-updates.md#the-release-gate) runs before all of
  this from the run's own files, so a failing upgrade path publishes nothing. Publication starts the
  update check, which on a fresh runner updates the version people have now to the release over
  HTTPS ([update check workflow](../../.github/workflows/update-check.yml));
  once it passes, the owner runs `pnpm website:release <version>`, commits, builds, and deploys the
  website. The channel has moved when the deploy finishes.
- `scripts/website-release.mjs` reads the platform rows a release published from the feed
  documents its `SHA256SUMS` lists, and for each row fetches the feed pair and the archive
  anonymously with the system curl, never with `gh`, verifies the signature with `RELEASE_KEYS`
  before reading the feed, checks the feed's version and the archive's size and SHA-256, and
  confirms the row's download, the setup file or the `.dmg`, is public. Only then does it write
  every row's pair and the version and each row's download in
  `apps/website/src/website/release.ts`, and remove the pair of a platform the release did not
  publish. The first failed check writes nothing. So the channel never points at an archive that
  is not public, and the download buttons and the update channel always name the same version.
- After each deploy the owner fetches `feed.json` and `feed.json.sig` with
  `%SystemRoot%\System32\curl.exe --disable` from a computer signed in nowhere and compares them
  byte for byte with the tracked pair, because clients send exactly such a request: curl's user
  agent, no cookie, no script. Cloudflare's challenge features stay off for `/update/*`; a
  challenge page or a 403 would make every client report `download` or `signature-invalid`.
- Withdrawing a version: the same command with the last good version, then a deploy, then the
  withdrawn release's `.zip` asset is deleted. Clients already above it see a lower feed and report
  up to date; the fix is the next version. The archive goes because a signed feed never expires and
  stays a public asset: a replay of it to a client below that version then ends in `download`, and
  nothing is installed.
- A published archive stays at its address for as long as a channel's feed names it, and a feed is
  signed with a key every client still in use trusts, with the old and the new key while rotating.

### What the client does

- Time: the archive transfer has its own limit, apart from the run's 600 seconds, which cover the
  feed, the decision, unpacking, verification and activation and stand still during the transfer.
  curl ends a transfer that averages below 4 KiB/s over 60 seconds, and at the latest after the
  signed size at that rate plus 600 seconds, never more than six hours; either reports `timeout`.
  A 25 MB archive may take about 113 minutes on a link that stays above the rate. The feed and its
  signature keep curl's 600-second limit. There is no resume or retry; neither is frozen.
- Answers: a 404 for the feed or the archive reads `download`; an archive longer or shorter than
  signed, or other bytes, reads `checksum`; a body cut short while the server had sent its length
  reads `download`, because curl ends that transfer itself; another update holding the lock reads
  `busy` before any archive request; a missing `System32\tar.exe` or `System32\curl.exe`, or curl
  older than 8.4 for HTTPS, reads `download-unavailable`. A loopback feed address,
  `http://127.0.0.1:<port>/…`, exists only in test builds.
- curl and `tar.exe` run in a Job that only the Client holds, so they end with it however it ends,
  and the next update removes what they left.
- `orchbee.update` keeps its `phase` values: `manifest` covers reading, verifying and deciding from
  the feed, `download` taking the folder and fetching, checking and unpacking the archive, and
  `verify` admitting the unpacked or stored release. `upToDate` is true when the feed names the
  active version, or a lower one without a channel switch, and nothing was downloaded.
- `update` answers whether something newer exists; it is not a repair. A damaged active version
  still reads up to date. Every start checks the active cohort, and `orchbee config check` reports
  a damaged one; installing again or the next version repairs it.

### What is frozen

| Frozen from the first update-capable version                                                                          | How it can still change                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The address `https://orchbee.com/update/{channel}/{platform}/feed.json` and the `.sig` suffix                         | It is on the owner's domain: what it serves changes by a deploy, and it may answer with up to five HTTPS redirects to another host. A later version may compile another address; the old one keeps serving a version that knows the new one |
| Feed document version 1 (members, bounds, `extensions`) and its signed bytes (`orchbee-update-feed-v1`, LF, document) | Additions go into `extensions`, which version 1 readers ignore. An incompatible format gets a new file name beside `feed.json`, which then stays at the last version that reads both                                                        |
| The signature document format and the release keys                                                                    | Unchanged rule: add the next key in a release before signing with it                                                                                                                                                                        |
| The archive: a zip whose one top-level folder is a signed release directory; `format` is `zip` on Windows             | Address, size, and hash are data in each signed feed, so the archive can move to any HTTPS host per release with no client change. Another format needs a bridge version                                                                    |
| Transfer rule: HTTPS only, at most five redirects to HTTPS targets, system curl 8.4 or newer, system `tar.exe`        | Cannot be relaxed for shipped clients; any future host must fit it                                                                                                                                                                          |
| The variable name `ORCHBEE_UPDATE_FEED`                                                                               | —                                                                                                                                                                                                                                           |

Not frozen: the download folder and its lock, retry and resume, timeouts, error wording, the
website's file layout behind the address, the release asset names, which are data in the feed, and
where the owner keeps the tracked pair.

## Update minimum

The first build offered as updatable, the public `0.1.0`, already holds all of this, because an
installed build is changed only by itself or by a reinstall. A candidate without it says "reinstall
to upgrade" and keeps `update` withheld.

1. **Keys.** `RELEASE_KEYS` holds two Ed25519 public keys from the first candidate on: the working
   key, whose private half is the secret `ORCHBEE_RELEASE_SIGNING_KEY` of the protected GitHub
   environment `release`, and a spare whose private half stays offline. Every manifest carries the
   working key's signature; the spare signs only after the working key is lost or compromised.
   [Rotation](versioning-and-upgrade.md#release-manifest) is unchanged.
2. **Feed.** The compiled feed address, feed document version 1, and its signature domain of
   [Release feed](#release-feed).
3. **Channel.** Until `channel set preview` is released, every version, pre-releases included, is
   published with `channel: "stable"`, because an updater refuses a manifest whose channel is not
   the selected one (Verified: `engine.rs`) and no release build can select `preview`. The `stable`
   feed moves to each candidate until `0.1.0` and from then on never names a version with a
   pre-release part.
4. **Store.** The layout, pointer, and PATH steps of [Runtime store](#runtime-store).
5. **Completion.** `install` and `update` verify the signature and every file, publish
   `versions/<version>/`, and then run that copy's `orchbee --complete-install`, passing on
   `--no-path` and `--allow-downgrade`. The completing Client, never the one that downloaded it,
   writes `active.json`, performs the PATH step, and refreshes what its version owns outside the
   store. `update` performs the PATH step unless the store's latest install ran with `--no-path`,
   which the pointer's `noPath` member records. A failed completion leaves the pointer where it
   was.
6. **Lower version.** A version that SemVer orders below the active one is never installed without
   the person's choice: `install` refuses it with `downgrade-refused` before anything is copied,
   `update` finishes as up to date, since a channel pointed back after a bad release is nothing to
   do, and the completing Client refuses again before it moves the pointer. Only the person's
   choice lifts it: `install --allow-downgrade`, or a channel switch. The proposed
   [fallback after a failed move](automatic-updates.md#falling-back-after-a-failed-move) is no
   exception: it installs nothing and only returns the pointer to the version that ran before,
   inside its bound. The version it leaves is held: `install` refuses it with `version-held`, exit
   `3`, before anything is copied, even with `--allow-downgrade`, `update` finishes as up to date,
   and the completing Client refuses it too, until a higher version has become active. An
   `update` whose manifest is the one the pointer already names finishes as up
   to date without hashing or completing anything; `install` run from a version directory verifies
   and activates it again. Built on Windows.
7. **Desktop identity.** The identities of [Locations and identity](#locations-and-identity), so a
   later installer replaces the installation instead of adding a second one.

[Automatic updates](automatic-updates.md) design background download, the Update control, and the
release gate after this minimum; restart without losing terminals follows in the
[upgrade phases](versioning-and-upgrade.md#delivery-phases).
