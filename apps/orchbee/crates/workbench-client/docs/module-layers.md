# Workbench Client Module Layers

Status: accepted layer and lateral-import contract for this crate. Current code does not conform
yet; `pnpm lint:rust-modules` passes the cycles and upward references that the
[Rust module record](../../../../../docs/LINTING.md#rust-module-record) lists and fails any new one.

This document is the owner-local contract that
[module boundaries](../../../../../docs/MODULE-BOUNDARIES.md#native-source-trees) requires for this
crate. The [application binary](../../../docs/module-layers.md) applies the same layers to its own
modules. The [sibling transport](../../local-client/README.md#module-direction) keeps a separate
lateral list.

[`orchbee-tui`](../../../../../crates/tui/docs/module-layers.md) holds the interface that this crate
hosts and follows the same layers and rules. A module path below names the module in whichever of
the two crates holds it; the State owners table writes `orchbee-tui`'s owners with the
`orchbee_tui::` prefix.

## Layers

Layers are listed from lowest to highest.

| Layer          | Owns                                                                                                                                                                                                                                                                                      | Never                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `values`       | Identities, tokens, typed facts, geometry, component control-state types, action definitions and their discovery metadata, localized message catalogs, theme roles, and deterministic functions over them, such as event decoding and text projection                                     | Owns state that outlives a call, performs I/O, or reads clocks or the environment                          |
| `state`        | The single writer of one piece of Client state and its synchronous transitions, classified under [State owners](#state-owners)                                                                                                                                                            | Performs transport, terminal, or process I/O, paints, starts workflows, or mints canonical Workbench facts |
| `workflow`     | Multi-step and effectful operations: the connection task and lanes, observation and polling jobs, activation, Agent start, terminal-mode and exit lifecycles, and the platform-named adapters through which they reach transport, host terminal, signals, clipboard, files, and processes | Paints, routes input, or writes another owner's state except by settling its own outcome into that owner   |
| `presentation` | Read-only view models derived from state and workflow status, layout geometry, render, the frame hit map and interaction projection that render records, and the shared TUI components; layout never references render                                                                    | Mutates feature state, starts effects, or resolves input                                                   |
| `input`        | Delivery of decoded host input to the current capture owner, pointer gestures resolved against the last published frame, binding resolution, and conversion to feature intents or actions                                                                                                 | Owns feature state or performs effects other than through the intents and actions it emits                 |
| `composition`  | Lifetimes and wiring: the Workbench Client connection-task and UI-loop composition, execution of feature actions, port implementations, and the crate's export facade                                                                                                                     | Holds a business rule that a lower layer can own                                                           |

## Dependency rules

- A module may reference its own layer and lower layers. A lower layer never references a higher
  one, whether by path, `use`, re-export, or type alias.
- A module names its layer in a `// module-layer: <id>` line in the comment block that opens its
  file, or that opens its body when it is inline. A module without the line inherits its nearest
  ancestor's layer. The line is the target layer; a note under it names the part that must move
  when the module mixes layers today. A parent never re-exports or uses a descendant assigned to a
  higher layer.
- References within one layer stay acyclic. When two modules need each other, move the shared part
  into the lower of the two or into a lower layer.
- A value that a higher module produces and a lower module holds is defined below both: in a
  `values` module, or in a child of the producer assigned to a lower layer, which the producer may
  re-export for its own callers. Lower modules name such an item by its defining module, never
  through a higher module's re-export or the `workbench_client` facade.
- External protocol, runtime, and rendering crates sit below `values`. The sibling Client Connection
  transport's handles are reachable only through `local_client`, a `workflow` module; state owners
  settle its exchange outcome values without holding a handle, and sample time through their own
  clock port, which `composition` implements for the connection's operation clock and for
  `time::Clock`.
- Operating-system `cfg` selection belongs in `workflow` adapters whose path names the platform or
  capability, and in `composition`; the `host_capabilities` admission table is the one `values`
  exception. Other modules stay platform-neutral.
- The application consumes this crate only through `application`; nothing inside the crate
  references it. Code under `cfg(test)` or the `test-support` feature stays outside the layer graph
  and never widens production visibility.

## State owners

Every piece of Client state has exactly one writing module. Other modules read it through shared
borrows or receive derived values; render reads only the derived view model.

| Source               | Writer contract                                                                                                                                                         | Owners                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server projection    | Applies only validated Server or Worker results and events; never mints canonical membership or infers physical cleanup from a missing projection                       | `orchbee_tui::workbench_projection`, `orchbee_tui::workbench_state`, `orchbee_tui::agent_board`, `orchbee_tui::terminal_projection`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Client-local view    | Owns chrome, selection, focus, drafts, menus, notices, copy mode, preferences, and positions that exist only in this Client; persists only through its own single store | `orchbee_tui::client_view`, `orchbee_tui::client_view::notifications`, `orchbee_tui::action_menu`, `local_activation::session_selection`, `orchbee_tui::machine_agents::attention`, `orchbee_tui::machine_agents::view`, `orchbee_tui::machine_picker`, `orchbee_tui::machines`, `orchbee_tui::native_settings`, `orchbee_tui::processes_page`, `orchbee_tui::startup_directory`, `orchbee_tui::startup_preference`, `startup_preference`, `orchbee_tui::terminal_copy_mode`, `orchbee_tui::terminal_find`, `orchbee_tui::terminal_viewport`, `orchbee_tui::transient_notice`, `orchbee_tui::usage_page`, `orchbee_tui::workbench_client::command_notice`, `orchbee_tui::workbench_client::completion_reminders`, `orchbee_tui::workbench_client::copy_episode`, `orchbee_tui::workbench_client::image_pastes`, `orchbee_tui::workbench_client::normal_exit_hold`, `orchbee_tui::workbench_client::settings_notice`, `orchbee_tui::workbench_client::terminal_selection`, `orchbee_tui::workbench_client::ui::action_menus::episode`, `orchbee_tui::workbench_client::ui::history_positions`, `orchbee_tui::workbench_client::ui::retained_frames` |
| Connection lifecycle | Owns the queues, correlation, generations, retained evidence, and wakeups of one Client Connection; the `workflow` connection task drives it                            | `orchbee_tui::workbench_client::mailbox`, `ui_wakeup`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

`ClientView` and `WorkbenchClientUi` share five values. Each has one writer, and the other holder
receives the owner's value through composition:

- Host capabilities are a compile-time admission. Each holder receives them once at construction,
  and nothing writes them afterwards.
- `ClientView::apply_user_preferences` writes the confirmed common setting values. `WorkbenchClientUi`
  receives the owner's values in the same settlement.
- The configuration watcher writes the notification policy into the `ClientView` notifications.
  `WorkbenchClientUi` receives that policy with the revision that admitted it.
- `workbench_client::copy_episode` owns copy-mode activity. `ClientView` keeps a mirror that only
  `settle_copy_mode` writes from the owner's current answer.
- `client_view::notifications` owns the current Agent notification card and its target.
  `WorkbenchClientUi` keeps a mirror of whether one is current, which only the automatic
  notification tick writes, so the action menu offers Go to the Agent that notified only then.

Client-local notices in `ClientView` and Workbench command notices in
`workbench_client::command_notice` are separate facts with separate writers.

## Components

The levels from [TUI components](../../../../../docs/tui/components.md#ownership-and-admission)
map to layers as follows.

| Level                 | Placement                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primitive             | Shared component modules in `presentation` under `tui_render::controls`, placed by the [TUI components reference](../../../../../crates/tui/docs/tui-components.md); their control-state types belong in `values`, and the regions they paint are recorded into the frame hit map. Features never fork them.                                                                                         |
| Recurring composition | Shared `presentation` modules that arrange primitives, such as lists, pickers, modal windows, and shortcut bars; the overlay frame and modal compositions live under `tui_render::modal`. They own no feature effects.                                                                                                                                                                               |
| Business surface      | The owning feature module. Each child keeps one layer: state in `state`, view model and painter in `presentation`, gesture-to-intent mapping in `input`, and effects in `workflow`. A painter is either a feature child assigned `presentation` or a `tui_render` module that reads the feature only through its view model or accessors. A child whose layer differs from its parent names its own. |

## Input port

`TerminalInputPort` in `workbench_client::input` is the only way `input` modules reach
composition. `WorkbenchClient` implements it, and `workbench_client::ui` routes each entry to the
feature composition that owns its target. The port contract defines the input and action
vocabulary, grouped by the feature that names each action, because the witnesses it carries come
from `state`, `presentation`, and `input` modules. The port has one entry per responsibility, never
one per gesture:

| Group             | Entries                                                                                                                                                   | Carries                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facts             | `native_capture_claims`, `native_capture_context`, `copy_mode_active`, `pointer_probe`, drag sources, divider and resize projections, `navigator_catalog` | What dispatch and gesture resolution read                                                                                                                   |
| Terminal          | `forward`, `observe_terminal`                                                                                                                             | Terminal forwarding and host or input-stream observations                                                                                                   |
| Local input       | `pane_input`, `surface_input`, `scroll_list`                                                                                                              | Pane steps, input for the surface that holds input, and painted-list scrolling; the result stays with the owner                                             |
| Committed results | `surface_action`, `apply_client_action`, `tab_create_action`, action-menu entries, `activate_navigator`, `open_notification_target`                       | A feature-defined `SurfaceAction`, or a Client action resolved from bindings, menus, the navigator, or a picker, or the Agent target of a notification card |

Every implementation keeps these invariants:

- Local input never commits a product result by itself; a captured key may still lead its owner
  to a transition that the owner's keymap defines.
- A value aimed at a painted or captured incarnation carries that incarnation's witness. The owner
  revalidates it and refuses a stale witness without changing state.
- `WorkbenchClient` settles native retirement after exactly these entries: geometry observations;
  history-key, history-wheel, and scrollbar pane steps; close-confirmation keys; close decisions;
  rename and setup submissions; setup choices; and presentation activation.
- Resize-control and divider actions run through the `workbench_client::client_control` lane.
  Every other action runs through the feature composition that owns its target.
- An action whose owner reports only acceptance answers `KeepNavigator` when accepted and nothing
  when refused.
- Help, the navigator, and the machine picker are view-owned lists; `input` scrolls them without
  the port.
- `composition` builds the witnesses that the Facts entries carry, such as the navigator catalog and
  the action-menu and divider sources, from read accessors of the state view; `state` never names a
  `presentation` or `input` witness type. Drag-source witnesses are port vocabulary in
  `workbench_client::input::drag_sources`.

## Pane arrangement port

`tui_layout` projects pane geometry from the same shell layout the renderer paints. A shell without
a Workbench Client, including startup, uses the shell projection `terminal_geometry` and
`active_pane_area`. A Workbench Client's panes reach layout only through `PaneArrangement` and
`TabPanes`, which `workbench_client::ui` implements for the Client view, so layout never
references the UI composition. `WorkbenchClientView::pane_geometries` is the only production
entry into the arranged projection; the arranged active-pane area and geometry exist only for
tests.

## Host ports

The UI reaches the Session's Server and the host's clipboard, diagnostic log, graphics surface,
installed shells, System shell, and machine layer only through ports that `composition` supplies,
so another host can supply its own or none, as `orchbee_tui::browser_host` does over a page:

- `workbench_client::composition::ClientHost` is what a host adds to the Workbench Client it
  completes: its own work in each tick, the notices of its own start, the position a draw settles,
  the claim on an automatic notification, the release update, and the stop of its own background
  work. A host without them keeps the defaults.
- `workbench_client::connection::ClientConnection` is the command mailbox's worker side. The
  composition starts it beside the UI, which reaches it only through the mailbox, and joins it for
  its retained evidence when the Client retires. A host without a thread for the worker gives
  `connection::polled::PolledConnection`, which runs the worker each time the Client ticks.
- `workbench_port::WorkbenchPort` carries requests, record streams, and change watches. A feature
  whose work is a polled exchange keeps its protocol logic and uses only this port.
- `workbench_client::lane_origin::LaneOrigin` adds a factory for each lane whose work blocks on
  its own thread, and hands out the native-only plugin overlays. A feature module outside
  `workbench_client` owns its factory trait beside its lane handle, and `LaneOrigin` takes that
  factory as a supertrait; `set_agent_board_origin` gives each feature the port it needs. It also
  starts the connection that observes a retained close after the first connection ended.
- `workbench_client::clipboard_port::ClipboardWriter` writes copied text.
- `workbench_client::diagnostics_port::Diagnostics` writes the records of the UI and its
  connection worker to the host's diagnostic log, which bounds how often each repeats.
- `graphics_surface_port::GraphicsSurface` places a Panel's images on the outer terminal itself;
  the Shell lends it to each frame, and a frame without it falls back to cell drawing.
- `native_settings::detect_installed_shells` installs how the host finds the shells that Settings'
  Add profile lists.
- `workbench_client::ui::launch_profiles::SystemShell` resolves this computer's System shell, and
  whether a login shell can start, for a launch profile on a local Session; without it, no profile
  starts the System shell here.
- `time::Clock`, from `orchbee-tui`, is the host's monotonic and wall clocks, which the UI and its
  features read; code that reads no clock of its own takes the current instant from its caller. The
  composition gives them one over the Client Connection's operation clock and this computer's wall
  clock.
- `workbench_client::host_facts::HostFacts` is what the UI reads about its host: the language of
  this process's environment, this computer's home variables, the folder this Client process
  stands in, and the environment of this build. The composition samples them once: none of them
  changes while the process runs.
- `machine_status::Here` is what a Machine's words read from this computer: whether this build is
  a release, and its local clock. The native machine layer samples it and hands it to the picker
  through its machine port and to Settings › Machines with its facts; without it, no time shows.
- `machine_port::MachineLayer` is what the machine picker's exchanges ask of the machine layer:
  discovery's add, links, logins and remembered answers, `Here`, and the SSH config hosts an add
  form suggests, whose read the form holds as `machine_host_read::HostRead`.
  `machine_port::MachineStore` is the saved-machine store that the shell hands an exchange that may
  write it. The native discovery and store implement both.

`workbench_client::native_lane_origin` implements every factory over the Client Connection, and the
native lanes, runs, and writers it starts stay in their own modules, so the code that holds a port
never names them. A factory that a host cannot serve answers with an error or with none, which the
feature already treats as unavailable. A port measures the deadlines it is given, and its lanes
measure theirs, with the same clock that `composition` gives the UI, so no factory takes a clock.

## Maintenance

A new top-level module names its layer in the change that adds it. The check reports top-level
modules without a layer and fails on an unknown layer or a misplaced layer line. Run
`pnpm lint:rust-modules -- --details --member apps/orchbee/crates/workbench-client`, or
`--member crates/tui` for `orchbee-tui`, for every cycle and every upward reference with sample
source locations; [Linting](../../../../../docs/LINTING.md) owns the command.
