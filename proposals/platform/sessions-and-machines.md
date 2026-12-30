# Sessions and Machines

| Field             | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status            | Proposed on 2026-11-28 from the product owner's requests of that day, and the owner agreed the same day to start along the Chosen rows. Rows marked Decided restate the owner's decisions; rows marked Chosen are this page's picks, which the owner may veto. The [open decision](#open-decisions) waits for Sharing's proposal. Slice 1 has landed, and its rules live in the owning references. Of slice 2, the desktop window's [Session switcher](../../apps/web/docs/workbench.md#session-switcher) with its menu and dialogs, [switching and the stopped window](../../apps/desktop/README.md#session-switching) have landed. Of slice 3, [installing on a machine](../../apps/orchbee/docs/machines.md#installing-on-a-machine) has landed, and so have remote nodes with the parts of [network loss](#network-loss) and [terminals on a machine](#terminals-on-a-machine) marked landed. Of slice 5, the CLI's `--machine` and `set-machine`, [machine marks](../../apps/orchbee/docs/machines.md#machine-marks) and [Change machine](../../apps/orchbee/docs/machines.md#change-machine) at every level of the TUI and the desktop window, a press on an `@name` opening that level's list, have landed. Release builds offer every part that has landed, as development and test builds do; nothing else here is implemented until its slice lands |
| Owner             | Maintainers of `apps/orchbee-server`, `apps/orchbee-worker`, `apps/terminal-host` and `crates/local-runtime` for the runtime; of `apps/orchbee` for the CLI, the TUI, the machine hub and the link helper; of `apps/web` and `apps/desktop` for the GUI; `@orchbee/i18n` maintainers for copy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Current authority | [Device and Session settings](../../crates/local-runtime/README.md#device-and-session-settings), the [Session catalog](../../crates/local-runtime/README.md#named-session-lifecycle), [Remote machines](../../apps/orchbee/docs/machines.md), the [machine contracts](../../schemas/machine/README.md), the [Distributed Session](native-runtime-topology.md#distributed-session) topology, the [data root layout](data-root-layout.md#tree), and the [Session switcher](../../apps/orchbee/docs/session-switcher.md), and the Session and Machine entries in the [glossary](../../docs/GLOSSARY.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Exit condition    | Delete this proposal once its [slices](#slices) ship and their rules live in the owning package references, the glossary and the data root layout. [Sharing](#sharing) gets its own proposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Outcomes

- One computer runs several Sessions. Each keeps its own Agent settings, saved machines, Projects and Workspaces, and a person creates and switches Sessions at the top of the sidebar.
- A Session borrows other machines' capacity. Its Server stays on its own computer, and each borrowed machine runs only a Worker and a Terminal Host for it. What the Session places on a machine never appears in that machine's own Sessions, and the Session never sees them.
- Every level of the Workbench, from a Workspace down to a child terminal, has a machine. A person changes it in the GUI or the TUI, and an Agent through the CLI, with the same reach.
- A dropped network ends nothing on a borrowed machine. When the link returns, the Session takes its terminals back and continues.
- Later, another computer, a browser or the mobile app opens a Session on this computer and reaches that Session's machines through it.

## Model

```text
Computer A
└── Session: default, work, …          its Agent settings, saved machines and Server
    └── Project
        └── Workspace @machine         default for what it holds
            └── Tab @machine
                └── Panel @machine
                    ├── main terminal @machine     where it runs
                    └── child terminal @machine    where it runs

Machines B, C, D: one remote node per Session that uses the machine
└── Worker + Terminal Host             no Server, and none of the machine's own Sessions
```

| Term           | zh-CN | Meaning                                                                                                                                    |
| -------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Session        | 会话  | As today, and it owns its Agent settings and its saved machines                                                                            |
| Machine        | 机器  | A computer a Session borrows capacity from, saved in that Session; `local` is this computer. It no longer names a Session on that computer |
| Remote node    | —     | The Worker and Terminal Host one Session runs on one machine. It is not product copy                                                       |
| Device setting | —     | A setting that belongs to the computer and applies to every Session on it                                                                  |
| Lent           | 借出  | What other computers' Sessions run on this computer, as its own Settings › Machines shows it                                               |

## Today

Verified at `6cb8a5e3c`:

- One `config.toml` at the data root serves every Session. Saved machines live in `internal/state/machines.json`, and one machine hub serves the data root ([tree](data-root-layout.md#tree)).
- A saved Machine is an SSH target plus a Session name on that computer, `default` unless set. Using it attaches to that Session, which that computer's own windows also show, so the two computers' Workspaces mix in both sidebars ([Remote machines](../../apps/orchbee/docs/machines.md)).
- A Workspace has one machine. [Change machine](../../apps/orchbee/docs/machines.md#change-machine) re-creates the Workspace on the other computer and closes the original; a Workspace in a linked worktree cannot change machine.
- Server ↔ Worker admission is local only: OBLW checks same-user peer credentials and an exact cohort ([local Worker protocol](../../crates/local-worker-protocol/README.md)). [Connections](versioning-and-upgrade.md#connections) lists Server ↔ remote Worker as not implemented.
- When the Server goes away, the Worker exits and the Terminal Host keeps every terminal ([process boundary](../../apps/orchbee-worker/README.md#process-boundary)); a replacement Worker adopts that Host ([replacement adoption](../../apps/orchbee-worker/README.md#replacement-adoption)).
- `orchbee session list`, `stop` and `delete` exist. The first use of `--session <name>` creates a Session, nothing renames one, and `default` cannot be deleted. Names are 1–64 ASCII letters, digits, `.`, `_` and `-`.
- Desktop shows one Session. Its notification-area menu counts the terminals on this computer and on every connected machine, and Stop Session… stops that Session ([window lifecycle](../../apps/desktop/docs/window-lifecycle.md#running-in-the-notification-area)).
- A machine without Orchbee reads as `not-installed`. Each build [installs](../../apps/orchbee/docs/machines.md#installing-on-a-machine) its own release there, or over an older one, through the [install channel](../../schemas/machine/README.md#install-channel) once the person consents.
- The topology's [accepted decisions](native-runtime-topology.md#accepted-decisions-from-product-review) planned a temporary, connection-scoped remote Worker and Host over SSH (decision 20) and a per-user service started at sign-in by `orchbee session enable` (decision 23); neither is built.

## Decisions

| #   | Decision                                                                                                                                                                                                                                                                                                                 | Kind    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| 1   | Sessions on one computer are isolated, Agent settings and saved machines included                                                                                                                                                                                                                                        | Decided |
| 2   | Capacity is lent, not shared. A borrowed machine runs no Server for the Session, only a Worker and a Terminal Host, and neither computer sees the other's Sessions                                                                                                                                                       | Decided |
| 3   | The Session switcher sits at the top of the sidebar, and before the Tabs while the sidebar is hidden                                                                                                                                                                                                                     | Decided |
| 4   | A new Session starts from defaults or as a copy of an existing Session                                                                                                                                                                                                                                                   | Decided |
| 5   | A setting belongs to the computer unless it widens what an Agent may do or describes the Session's own work: `agents.*`, the starting folder of a command's terminal, saved machines and which installed plugins are enabled belong to the Session (owner, 2026-12-30; until then most settings belonged to the Session) | Decided |
| 6   | The notification-area count covers only the Session on screen; Stop All Sessions and Quit… stops every Session and quits, and asks once (owner, 2026-12-13)                                                                                                                                                              | Decided |
| 7   | A Session's Server and its remote Workers run the same release, and whichever side is older updates                                                                                                                                                                                                                      | Decided |
| 8   | A level's machine sets the default for nodes added under it later, and changing it moves nothing that runs. Every level down to a terminal can change where it runs, in the GUI, the TUI and the CLI                                                                                                                     | Decided |
| 9   | A Workspace's `@name` follows its name in the sidebar. Tabs and the levels below also show `@name` and offer to change it                                                                                                                                                                                                | Decided |
| 10  | Orchbee supplies the data for balancing and chooses nothing itself. The machine picker shows each machine's free resources after its name                                                                                                                                                                                | Decided |
| 11  | The File Bar keeps today's rule: the Workspace's starting directory, on the Workspace's machine. A remote file system should work as a local one does, as in VS Code Remote                                                                                                                                              | Decided |
| 12  | Workspaces that today live in another computer's `default` Session are not migrated                                                                                                                                                                                                                                      | Decided |
| 13  | Sharing comes later, as a Settings section that is off by default                                                                                                                                                                                                                                                        | Decided |
| 14  | Session names keep today's grammar. An optional display name may use any language, and the switcher shows it                                                                                                                                                                                                             | Chosen  |
| 15  | A background Session notifies as usual; the notification names the Session, and the switcher marks it                                                                                                                                                                                                                    | Chosen  |
| 16  | A remote node keeps running until its Session stops it or its machine restarts, with no time limit                                                                                                                                                                                                                       | Chosen  |
| 17  | A machine's own Settings › Machines lists what other computers run on it, without content, and can reclaim it                                                                                                                                                                                                            | Chosen  |
| 18  | Removing a machine that still runs terminals asks first with their count and stops them                                                                                                                                                                                                                                  | Chosen  |
| 19  | A node without a machine of its own takes its parent's                                                                                                                                                                                                                                                                   | Decided |
| 20  | A machine the person disconnects stays disconnected until someone connects it; a dropped link still reconnects by itself                                                                                                                                                                                                 | Decided |
| 21  | A terminal created on a disconnected machine is refused without connecting it, with how to connect it                                                                                                                                                                                                                    | Chosen  |
| 22  | The GUI's hide-sidebar button stays where it is today and the switcher follows it, whether the sidebar shows or not                                                                                                                                                                                                      | Decided |
| 23  | A window whose Session stops stays open, says so and offers Start, a TUI's included                                                                                                                                                                                                                                      | Decided |
| 24  | Creating a Session switches the window to it, and the Session it leaves keeps running                                                                                                                                                                                                                                    | Decided |
| 25  | `Ctrl+b s` opens the TUI's switcher menu. The GUI has no default key: the action search offers Switch Session…, which keyboard settings can bind                                                                                                                                                                         | Decided |
| 26  | One blue dot marks a background Session whose Agents did something the person has not seen; its tooltip and the notification say what                                                                                                                                                                                    | Decided |
| 27  | A Session row names only an unusual state: Stopped, Starting… or Stopping…                                                                                                                                                                                                                                               | Decided |
| 28  | Each row offers Rename…, Stop Session… and Delete Session…: in the GUI from ⋯ on a hovered row, a right-click or →, in the TUI from the ▸ that ends every row                                                                                                                                                            | Decided |
| 29  | Delete Session… shows disabled on a running Session, saying to stop it first, and `default` never shows it                                                                                                                                                                                                               | Decided |
| 30  | `default` reads as Default until it has a display name, and its tooltip gives the name commands use                                                                                                                                                                                                                      | Decided |
| 31  | An Agent notification starts with its Session's display name only while two or more Sessions exist                                                                                                                                                                                                                       | Decided |
| 32  | The menu always has a search field, which filters as the person types                                                                                                                                                                                                                                                    | Decided |
| 33  | While windows show different Sessions, the notification-area menu counts and stops the Session of the window used last and names it on its first line                                                                                                                                                                    | Decided |
| 34  | Managed machines, each one's default as adding it consents, follow this computer: Orchbee installs the version it moves to there first, waiting up to five minutes, and on a machine that was away once it is back. Manual ones ask first                                                                                | Decided |

## Session isolation

Slice 1 landed. [Device and Session settings](../../crates/local-runtime/README.md#device-and-session-settings) names the settings that belong to the computer and says how `default` reads the root files until it saves its own, [Remote machines](../../apps/orchbee/docs/machines.md#catalog-and-transitions) keeps each Session's saved machines, and the [Session catalog](../../crates/local-runtime/README.md#named-session-lifecycle) creates a Session from defaults or as a copy and names it. Still to come:

- A Session owns its remote nodes ([Borrowed machines](#borrowed-machines)).
- New Session… in the [switcher](#switcher) asks for a name, an optional display name and a starting point: Defaults, or Copy of an existing Session (decision 4).

## Session management

### Switcher

Decided placement; the owner reviewed the visual design on 2026-11-28 and decided its details (decisions 22 to 33).

- GUI with the sidebar shown: the switcher follows the sidebar button, the Session's display name and a chevron. On macOS the button starts after the room the traffic lights keep, and neither moves when the sidebar shows or hides (decision 22).
- GUI with the sidebar hidden: it follows the sidebar toggle and comes before the Tab Strip.
- TUI with the sidebar shown: a new first row holds the switcher and the hide toggle `[«]`, and New workspace and Search move down one row.
- TUI with the sidebar hidden: the Tab strip leads with `[»]`, then the switcher, then the Tabs ([sidebar toggle](../../apps/orchbee/docs/tui-shell-layout.md#sidebar-toggle-and-help)).
- A long display name truncates. The switcher shows even while `default` is the only Session, since it holds New Session….
- `Ctrl+b s` opens the TUI's menu centered at every size. The Minimal tier has only that key, and Mobile puts the switcher on the list page's first touch row (decision 25).

### Menu

Decided:

- A search field, always shown, which filters the Sessions as the person types (decision 32).
- The Sessions by display name, `default` first and then in the order they were made. `default` reads as Default until it has a display name (decision 30). The current one is checked, and a row names only an unusual state: Stopped, Starting… or Stopping… (decision 27).
- A blue dot on a background Session whose Agents finished, failed or need the person since a window last showed it, and on the switcher while any does; the tooltip says what (decision 26).
- New Session….
- Per Session: Rename…, Stop Session… and Delete Session… (decision 28). Delete shows disabled on a running Session, saying to stop it first, and `default` never shows it (decision 29).

### Behavior

Chosen, except where marked:

- Switching attaches the window to the chosen Session, and the Session it leaves keeps running. A stopped Session starts, as `--session <name>` starts one today.
- Decided: creating a Session switches the window to it (decision 24).
- Decided: when the Session on screen stops, by its window or anywhere else, the window stays, says the Session is stopped and offers Start; a TUI stays too instead of exiting (decision 23).
- Each window shows one Session, so two windows can show two.
- Rename changes the display name only. The name is the Session's folder and runtime name and never changes after creation.
- Decided: the notification-area count covers the Session on screen, and Stop All Sessions and Quit… stops every Session, each on every machine it uses, and then quits, after one confirmation with their counts (decision 6). While windows show different Sessions it follows the window used last and names that Session on its first line (decision 33). Landed in development and test builds for the counts: once a remote machine runs some of its terminals, the confirmation counts them on this computer and on each machine, and says that those on a machine it cannot reach keep running until the Session starts again, they are reclaimed there, or that machine restarts.
- Quit Orchbee closes the windows and leaves every Session running, as today.
- Decision 15 covers background Sessions. Opening such a notification switches the window to its Session. Decided: a notification starts with its Session's display name only while two or more Sessions exist (decision 31).
- Deleting a Session reaches none of its machines, since a stopped Session connects to none: the terminals a stop could not end there keep running until that machine reclaims them or restarts, as [network loss](#network-loss) states. Landed in development and test builds: the confirmation names each such machine with its count of those terminals, from the Session's [binding record](../../apps/orchbee-server/docs/workbench-checkpoint.md#binding-record), and says so.

### CLI

Slice 1 landed `session create`, `session rename` and display names in `session list` in development and test builds; their help owns the grammar. `--session <name>` keeps selecting a Session, and its first use still creates one from defaults.

## Borrowed machines

### What runs where

Decided (decision 2):

- The Session's Server, state and settings stay on its own computer. On each machine it uses, the Session runs one remote node: a Worker and a Terminal Host, and the File Bar's `orchbee-files` when a Workspace there needs it.
- The machine's own Sessions never list that node, and the Session never lists the machine's Sessions.

### Link

Chosen:

- The hub's SSH link to the machine's `--machine-link` helper gains a channel for the Server ↔ Worker connection. The SSH sign-in authenticates it, as it authenticates the hub's other channels; OBLW's peer-credential check stays for local Workers.
- The Server opens that channel itself, as a hub client, so its machines stay connected without a window; today only Clients use the hub. The hub keeps SSH sign-in, where decision 20 had a local Worker run SSH.
- A node is named by the Session's computer, through an installation ID its data root creates once, and by the Session's ID. The machine keeps each node's runtime files under `internal/nodes/<installation id>/<session id>/` in its own data root, never under `sessions/`.
- The helper starts the Worker and the Host detached from the SSH connection, as the machine's signed-in user, as its `ensure-session` channel starts a Server today. This replaces decision 20's connection scope: a node outlives a dropped link. It still enrolls nothing, since the machine gains no service and opens no port.

### Terminals on a machine

Chosen:

- The Session's launch settings travel as intent and the machine resolves its own facts, as the [capability node protocol](../../crates/capability-node-protocol/README.md)'s launch capture already allows. A setting that names a program path is kept per platform; without one for the machine's platform, the machine's default applies.
- `orchbee` inside a terminal on the machine reaches the Session, never the machine's own Sessions: the Worker points the terminal at a relay that carries commands to the Server over the link. An Agent there orchestrates the whole Session, not only that machine. Landed in development and test builds for the commands that ask the Session, through [`relay` channels](../../schemas/machine/README.md#relay-channel); a Client there never starts a Session, and says the Session's computer cannot be reached while no link serves the node. Commands that read the computer's own data, such as `session` and `machine`, still read the machine's.
- The machine's Worker serves its terminals' File Bar, Git and Agent observation, as a local Worker does. Landed in development and test builds.

### What the machine's person sees

Chosen (decision 17):

- Settings › Machines on the machine gains a Lent section: each computer and Session that runs a node there, its terminal count, and its processor and memory use, without content.
- Reclaim stops that node's terminals after one confirmation, and the Session shows them as stopped by the machine.
- The isolation holds inside Orchbee only. The machine's signed-in user can see and end these processes like any other.

## Network loss

Decided: a dropped link ends nothing on the machine, and the Session resumes when the link returns. Chosen rules:

- The machine's Worker loses its Server and exits. Its Host keeps every terminal running, with screens and scrollback within today's bounds. The Session names the machine unreachable.
- Landed in development and test builds: each of that machine's terminals shows its machine [unreachable](../../apps/orchbee/docs/native-panel-lifecycle.md#unreachable-machine) and drops what is typed there, and nothing is queued to send later. Terminals on other machines are unaffected.
- A command whose result the Session cannot know reports that its outcome is unknown, and nothing retries it.
- When the hub reconnects, as it does today, the Server has the helper start a replacement Worker, which adopts the Host. Each terminal reattaches with its current screen.
- No time limit applies (decision 16). The Session's computer sleeping, restarting or losing its Server counts as a drop, and the Session reconnects when it runs again. Landed in development and test builds for a Server that ends without the Session's stop: the [binding record](../../apps/orchbee-server/docs/workbench-checkpoint.md#binding-record) keeps the machine's terminals, and the next Server reaches the machine as after a drop.
- Decided by the owner on 2026-11-28 (decision 20), and landed in development and test builds: a machine the person disconnects stays disconnected, as [remote node loss](../../apps/orchbee-server/README.md#remote-node-loss) states. Orchbee does not reconnect it by itself, in the TUI, Desktop or CLI, and the Session's terminals there keep running and show their machine disconnected, with how to connect it, until someone selects Connect or runs `orchbee machine connect`; `orchbee status` names it too. A link that drops without a disconnect still reconnects by itself.
- Chosen, which the owner may overrule (decision 21), and landed in development and test builds: while that disconnect holds, a terminal created on the machine is refused without connecting it, as [remote nodes](../../apps/orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) states.
- A stop or close made while the machine is unreachable is recorded in the Session, and the next connection carries it out before anything else. Landed in development and test builds for a close: it takes effect at once, and the node's next Worker ends its terminals before it serves anything else, as [remote node loss](../../apps/orchbee-server/README.md#remote-node-loss) states, and a Server's end keeps it. Landed in development and test builds for a stop of the Session itself: it is recorded the same way, but a stopped Session connects to no machine: that machine's terminals of the Session keep running until the Session starts again, whose first connection ends them, until the machine reclaims them, or until it restarts. A Session deleted meanwhile never connects again, so they keep running until the machine restarts or reclaims them. Landed in development and test builds too: once the node serves, the Session starts each of them there again in its Workspace's folder, as [remote node loss](../../apps/orchbee-server/README.md#remote-node-loss) states, and so does a start after a stop that ended them at once, each showing the output its last background save kept.
- When the machine restarts, its terminals are gone. Once it is reachable, the Session reopens them there, as a restarting Session restores its own, with the [output it kept](../../apps/orchbee-server/docs/workbench-checkpoint.md#terminal-output-replay). Landed in development and test builds, as [remote node loss](../../apps/orchbee-server/README.md#remote-node-loss) states, each in a fresh Presentation in its Panel, with the output its last background save kept.
- The node lifecycle, with its drops, adoptions, recorded stops, Session stops, reclaims and machine restarts, is distributed state, so slice 3 follows [Modeling and Correctness](../../docs/MODELING-AND-CORRECTNESS.md): [`RemoteNodeLifecycle`](../../apps/orchbee-server/formal/tla/RemoteNodeLifecycle.tla) checks these rules.

## Versions

Decided (decision 7), with Chosen mechanics. Development and test builds follow it now: [installing on a machine](../../apps/orchbee/docs/machines.md#installing-on-a-machine) and its [versions](../../apps/orchbee/docs/machines.md#versions) state the one release on both sides, `needs-update` installing this computer's release with the person's consent, `not-installed` getting its first installation the same way, `local-needs-update` updating this computer through its own update path, and the older of two computers updating once the machine no longer holds its release. A managed machine [follows this computer](../../apps/orchbee/docs/machines.md#following-this-computer) (decision 34): the hub installs the version this computer's Session moves to before the move, and `server restart` waits up to five minutes for it. Still to come:

- An update replaces Servers and Workers but no Host, so no terminal stops on either computer, the machine's own Sessions included; until then a Session already running on the machine keeps its build ([accepted limits](../../apps/orchbee/docs/machines.md#accepted-limits)). A running node keeps its release until its Worker is replaced.
- This replaces the negotiated target that [Connections](versioning-and-upgrade.md#connections) gave Server ↔ remote Worker.

## Placement

### Levels

Decided (decision 8):

- The levels are Workspace, Tab, Panel, main terminal and child terminal; the owner's sub-terminal is the [child terminal](../../docs/GLOSSARY.md#product-scopes).
- A level's machine is where nodes added under it go, and changing it moves nothing that runs.
- A terminal's machine is where it runs. Changing it restarts the terminal on the target, since Orchbee moves no process: a new shell in the same folder relative to home, or else in home, after the confirmation Change machine asks today when something runs. Its child terminals keep their machines.
- Chosen: a Workspace in a linked worktree keeps its machine, since its checkout stays with its repository, as Change machine refuses it today. Its Tabs and terminals may still use other machines.

### Inheritance

Decided (decision 19): a node without a machine of its own takes its parent's. A Tab takes its Workspace's, a Panel its Tab's, a main terminal its Panel's and a child terminal its main terminal's. A new Workspace still takes the machine of the Workspace in focus.

- The Workspace `api` is on B, and its Tab `tests` was changed to C. With `tests` in focus, a new Tab goes to B, and C applies only to new Panels and terminals inside `tests`. Changing the Workspace to D then sends every later Tab to D.
- Choosing a level's parent's machine for it makes it take its parent's again.

### Display

Decided (decision 9), with Chosen details:

- While the Session has more than one machine, each Workspace row shows `@name` after its name. With this computer alone, no level shows a machine.
- A lower level shows `@name` only where its machine differs from its parent's: after the Tab's title in the Tab Strip, in the Panel header, and in bottom bar items and the Sidebar's main Agent and sub-Agent rows. It is styled as a machine, never as an Agent type.
- A click on an `@name` opens the machine picker for that level. The Workspace, Tab, Panel, main Agent row and sub-Agent row menus each gain Change machine…, whether or not the level shows `@name`, and the TUI's menus gain the same entries.
- After each machine's name the picker shows its free processor, memory and disk and how many of the Session's terminals run there (decision 10).

### CLI

Chosen:

- Commands that create a Tab, a Panel or a terminal take `--machine <machine>`; without it, inheritance decides.
- `workspace set-machine`, and the same verb for a Tab, a Panel and a terminal, change a level's machine; for a terminal it restarts there. Today's re-creation of a Workspace on the other computer goes.
- `machine list` keeps each machine's free resources and adds the Session's terminal count there, which is what an Agent needs to choose.
- On other commands, `--machine` narrows the command to that machine's nodes. It no longer forwards a command to another computer's Session.

### File Bar

Decided (decision 11): the File Bar shows the Workspace's starting directory on the Workspace's machine. Its `orchbee-files` runs in that machine's remote node, so a remote folder opens, saves and searches as a local one does. Landed in development and test builds, through [`files` channels](../../schemas/machine/README.md#files-channel).

## Computers without a screen

Chosen:

- A Session can start at sign-in without a window, through the topology's `orchbee session enable` ([decision 23](native-runtime-topology.md#accepted-decisions-from-product-review)) and a matching setting.
- The Server keeps its machines connected, so no window needs to stay open.
- Without a window, only keys and remembered answers sign in. A question that needs a person, such as a new host key or a password that was not remembered, waits for a window, and the machine reads as needing a login until then.

## Sharing

Decided (decision 13), for later:

- A Settings section, Sharing (共享), off by default.
- It may offer a port on this computer that other computers on the local network connect to as Clients of a Session; later, the same view as a local-network web page opened by URL; and the mobile app connecting the same way. These may become one feature.
- A sharing Client keeps no data, and it reaches the Session's machines through this computer.
- Pairing, authentication and encryption stay with [reserved decision 1](native-runtime-topology.md#reserved-decisions-for-review) and Sharing's own proposal.

## Retired

Slice 4 removes:

- A saved Machine's remote Session name (`--machine-session`, `remote_session`), and attaching to a Session on another computer from Settings › Machines.
- The sidebar's per-machine Workspace lists, read-only observers, cached remote surfaces and the last-seen lists, each Session's `machine-spaces.json` and `internal/state/machine-spaces.json`.
- Forwarding a whole command to another computer's Session with `--machine`.
- Change machine re-creating a Workspace on another computer.
- The glossary's Machine meaning of a target plus a Session.

## Slices

Each slice lands on its own, with the GUI and the TUI together wherever both change ([interface design](../../docs/INTERFACE-DESIGN.md)).

1. **Session settings and machines.** The computer and Session split, the per-Session files, `default` reading today's files until it saves its own, Settings editing the computer's settings and the Agent settings of the Session on screen, `session create` from defaults or a copy, the hub giving each Session only its machines, and each Session choosing its plugins. Landed.
2. **Session switcher.** Placement, menu, display names, background notifications, the notification-area count per Session, and Stop All Sessions and Quit… for every Session.
3. **Remote nodes.** The link channel and its admission, the Server as a hub client, node names and runtime files on the machine, the detached lifetime, [network loss](#network-loss), the [version rule](#versions) with remote installation and update, `orchbee` on a machine reaching its Session, the File Bar in the remote node, and the Lent section. Placement stays per Workspace, through today's entries.
4. **Retirement** of everything under [Retired](#retired).
5. **Placement at every level.** A machine per Workbench node with inheritance, Change machine at each level, `@name`, the picker's data, and the CLI's `--machine` and `set-machine`.
6. **Start at sign-in** for computers without a screen.

Sharing follows in its own proposal.

## Open decisions

1. **Sharing's pairing, authentication and encryption**, with Sharing's proposal.

## Verification

- Every slice runs the [local gate](../../docs/VERIFICATION.md#local-gate).
- Slices 2 and 5: GUI evidence in both themes and both locales, and TUI screens at each [viewport tier](../../apps/orchbee/docs/tui-shell-layout.md#viewport-tiers), for one Session, several, a long display name and a background Session that needs attention, and for `@name` at each level.
- Slice 3, on two computers of different platforms with development or test builds only: a terminal on the machine survives a cut link and reattaches with its screen; a stop made while the machine is unreachable is carried out on reconnect; the machine's restart reopens its terminals with the kept output; each side being older reads as `needs-update` or `local-needs-update` and ends with matching releases; the machine's own `session list` and sidebar show no node.
