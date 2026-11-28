# Environment variables

This table is the one list of the `ORCHBEE_*` variables Orchbee programs read or inject, as the
[command surface](../../../docs/cli/command-surface.md#environment-variables) requires. Other
documents link here and describe only the behavior they own.

The level says who may rely on a variable:

- **Public**: people, scripts and Agents may set or read it; a rename after the first public
  release keeps the old name working with a diagnostic.
- **Private**: Orchbee sets it for its own processes; do not set or parse it, and expect it to
  change without notice.
- **Unstable**: usable, but its name, values and output may change in any release with no
  migration.

## Read by Orchbee

| Variable                              | Level    | Meaning                                                                                                                                                                                                                                                |
| ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ORCHBEE_HOME`                        | Public   | An absolute data root that replaces `~/.orchbee` (or the build's own data folder); see [data root](../../../crates/local-runtime/README.md).                                                                                                           |
| `ORCHBEE_CONFIG_FILE`                 | Public   | An absolute settings file that replaces the data root's `config.toml` and every Session's own, so it holds every key for every Session; see [device and Session settings](../../../crates/local-runtime/README.md#device-and-session-settings).        |
| `ORCHBEE_SESSION`                     | Public   | The Session a command or a release Desktop uses when no `--session` names one, whose own settings and saved machines it reads; see [Session selection](native-cli-query.md).                                                                           |
| `ORCHBEE_UPDATE_FEED`                 | Public   | Advanced: another update feed `orchbee update` reads instead of the Orchbee one; the release's built-in key still verifies the feed and the release it names ([update](windows-cli-configuration.md)).                                                 |
| `ORCHBEE_TUI_MEASUREMENTS`            | Unstable | Diagnostics: a new absolute file the TUI writes timing samples to; the file's format is unstable ([measurement](../README.md#measurement)).                                                                                                            |
| `ORCHBEE_AGENT_DETECTION_CATALOG_URL` | Unstable | Experimental: an HTTP(S) catalog of Agent detection rules; there is no default source and rules are not signed ([detection rules](../../orchbee-server/docs/agent-screen-model.md)).                                                                   |
| `ORCHBEE_INSTALL_DIR`                 | Private  | The installation store the installer and tests use in place of the default; a Session start also reads it to find the store's active version ([release installation](windows-cli-configuration.md#windows-release-installation)).                      |
| `ORCHBEE_DESKTOP_SESSION`             | Private  | The Session a development or test Desktop joins; a packaged release ignores it ([Desktop](../../desktop/README.md)).                                                                                                                                   |
| `ORCHBEE_DESKTOP_WINDOW_HIDDEN`       | Private  | Automation: a development or test Desktop window that is never shown; a packaged release ignores it.                                                                                                                                                   |
| `ORCHBEE_DESKTOP_DEBUG_PORT`          | Private  | Automation: the loopback DevTools port of a development or test Desktop window, `0` for a free one; a packaged release ignores it ([Desktop](../../desktop/README.md#development)).                                                                    |
| `ORCHBEE_DESKTOP_*` (others)          | Private  | Development runs of the Desktop entry, listed in the [Desktop guide](../../desktop/README.md#window).                                                                                                                                                  |
| `ORCHBEE_TERMINAL_HOST_TRACE`         | Private  | Benchmark runs: interaction timing records from the Terminal Host ([Terminal Host](../../terminal-host/README.md)).                                                                                                                                    |
| `ORCHBEE_TUI_CAPTURE_DIR`             | Private  | Tests: where render tests write captured frames.                                                                                                                                                                                                       |
| `ORCHBEE_MACHINE_HUB_EXPIRY_MS`       | Private  | Tests: a development or test build's machine hub expiry in milliseconds, from 1,000 to 600,000; a release never reads it ([machine hub](machines.md#lifetime)).                                                                                        |
| `ORCHBEE_MACHINE_HUB_QUESTION_MS`     | Private  | Tests: a development or test build's machine hub bound on an open login question, and on a command's wait for a person at an interface, in milliseconds, from 1,000 to 120,000; a release never reads it ([login episode](machines.md#login-episode)). |
| `ORCHBEE_MACHINE_HUB_SSH_STAND_IN`    | Private  | Tests: an absolute program a development or test build's machine hub runs in place of `ssh`; any other value fails every attempt; a release never reads it ([carrier child](machines.md#the-carrier-child)).                                           |
| `ORCHBEE_MACHINE_INSTALL_RELEASES`    | Private  | Development and tests: an absolute folder of further signed releases, one folder each, that a development or test build's machine hub may install on a machine; a release never reads it ([releases to install](machines.md#releases-to-install)).     |
| `ORCHBEE_TEST_REGISTRY_KEY`           | Private  | Tests: a scratch key under `HKCU\Software\ob-test-scratch\` that a test build's uninstall and PATH step edit instead of the real ones ([uninstall](windows-cli-configuration.md)).                                                                     |
| `ORCHBEE_TEST_UNINSTALL_CLIENT`       | Private  | Tests: the packaged test Client the ignored uninstall rehearsal installs from.                                                                                                                                                                         |

## Set by Orchbee in the processes it starts

| Variable                                                               | Level    | Meaning                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORCHBEE_TERMINAL_ID`                                                  | Public   | Present in every Orchbee terminal: the program runs inside Orchbee. The value is an opaque ID.                                                                                                                          |
| `ORCHBEE_COMMAND_ID`                                                   | Public   | In a [custom command](custom-commands.md): the catalog ID of the command that started it.                                                                                                                               |
| `ORCHBEE_BIN_PATH`                                                     | Public   | In a custom command, plugin action or plugin panel: the absolute path of the `orchbee` that started it.                                                                                                                 |
| `ORCHBEE_WORKSPACE_ID`, `ORCHBEE_TAB_ID`, `ORCHBEE_PANEL_ID`           | Public   | In a custom command, plugin action or plugin panel: the focused Workspace, Tab and Panel when it started, if any.                                                                                                       |
| `ORCHBEE_PANEL_CWD`                                                    | Public   | In a custom command: the focused Panel's reported working directory, if any.                                                                                                                                            |
| `ORCHBEE_RUNTIME_BASE`, `ORCHBEE_RUNTIME_SCOPE`, `ORCHBEE_ENVIRONMENT` | Private  | In a Session's terminals: the runtime folder, Session and build that an `orchbee` command run there reaches.                                                                                                            |
| `ORCHBEE_WORKER_ID`                                                    | Private  | In every Orchbee terminal: the Worker that owns it.                                                                                                                                                                     |
| `ORCHBEE_AGENT_OBSERVATION_SOCKET`                                     | Private  | In Agent terminals, except on Windows: where Agent hooks report ([Worker](../../orchbee-worker/README.md)).                                                                                                             |
| `ORCHBEE_AGENT_START`, `ORCHBEE_RUN_TOKEN`                             | Private  | In managed PowerShell, zsh and bash: the Agent start line and the per-command run marker ([Agent start](windows-agent-start.md), [run](native-terminal-run.md)).                                                        |
| `ORCHBEE_ZSH_ZDOTDIR`, `ORCHBEE_BASH_LOGIN`                            | Private  | In a starting managed zsh or bash: its own `ZDOTDIR` and a login request ([Terminal Host](../../terminal-host/docs/runtime-model.md#prompt-gated-input)).                                                               |
| `ORCHBEE_AGENT_EXTENSION_ROOT`, `ORCHBEE_AGENT_HOOK_ROOT`              | Private  | In Agent hooks: the installed observation Capsule they run from ([integrations](windows-agent-integrations.md)).                                                                                                        |
| `ORCHBEE_RELAUNCH`, `ORCHBEE_RELAUNCH_V1`                              | Private  | In a Client a launcher starts that follows the [relaunch protocol](../../orchbee-launcher/README.md#relaunch-protocol): the launcher's process id, under both names; releases up to 0.1.0-beta.24 read only the second. |
| `ORCHBEE_ROUTED_COMMAND`                                               | Private  | In a command a far machine runs for a `--machine` route: `1`, so a creating command does not start the Session ([routing](machines.md#command-routing-contract)).                                                       |
| `ORCHBEE_MACHINE_ASKPASS`                                              | Private  | In the machine hub's `ssh` children: the hub's askpass endpoint and the carrier's ticket; it makes `orchbee` the [askpass helper](machines.md#askpass-helper).                                                          |
| `ORCHBEE_PLUGIN_*`                                                     | Unstable | In plugin processes: plugin identity, folders, context and event, as [Windows plugins](windows-plugins.md) lists; unstable like plugins themselves.                                                                     |

`ORCHBEE_SESSION` and `ORCHBEE_RUNTIME_SCOPE` stay separate: the first is a person's choice, while
the second is the route a terminal inherits from its Session, takes precedence, and applies only to
the build `ORCHBEE_ENVIRONMENT` names.

A process started in an Orchbee terminal keeps that terminal's variables after the terminal closes,
so a long-running process started there should drop `ORCHBEE_TERMINAL_ID` and `ORCHBEE_WORKER_ID`
or name its targets explicitly. A command that takes its Panel from them fails `not-found` for the
closed terminal and says where it found it.

Build scripts also pass `ORCHBEE_ARTIFACT_STEM`, `ORCHBEE_ENVIRONMENT_STEM`, `ORCHBEE_CHECKOUT_NAME`
and `ORCHBEE_SOURCE_COMMIT` to the compiler; a built program never reads them.
