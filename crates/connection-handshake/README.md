# Connection Handshake Rust Binding

## Scope

`orchbee-connection-handshake` is the Rust binding of `OBHS`, the permanent handshake that opens
every negotiated connection. The language-neutral contract, schema, registry, and fixtures live
under [`schemas/connection`](../../schemas/connection/README.md). The crate owns validated wire
values, the strict frame and message codec, the acceptor's ordered admission checks, the
initiator's checks of a reply, the Rust mirror of the generation registry, and this build's
development protocol fingerprints.

The crate does not open a transport, run a deadline timer, check peer credentials, count slots,
track lifecycle, perform a control request, pick a restart tier, decode the records that follow an
answer, derive the build's environment name, or localize a rejection.

## Public API

| API                                                                              | Contract                                                                                                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `encode_initiator_frame`, `encode_acceptor_frame`                                | Encode one frame with compact JSON, or refuse a payload above 1,048,576 bytes.                                                                                                        |
| `decode_initiator_frame`, `decode_acceptor_frame`                                | Decode exactly one complete in-memory frame for one direction.                                                                                                                        |
| `read_initiator_message`, `read_acceptor_message`                                | Read one frame from a stream and leave later bytes unread; report `ForeignProtocol` at the first byte that differs from `OBHS` and refuse a bad length before reading the payload.    |
| `CANDIDATE_DEADLINE`                                                             | The 2-second wait for a candidate's frame; the caller sets it as the stream's read timeout.                                                                                           |
| `Offer::local`, `AcceptorProfile::local`                                         | This build's offer or acceptor facts for a connection: registry generations and capabilities, and the fingerprint outside `orchbee`.                                                  |
| `AcceptorProfile::decide`                                                        | Run the ordered checks on a decoded frame and return `Accept`, `Serve`, `Unsupported`, or `Reject`.                                                                                   |
| `AcceptorProfile::reject`                                                        | Build a rejection with the acceptor's facts, for `malformed` after a decode or read failure and for `timeout`.                                                                        |
| `conclude_offer`, `conclude_request`                                             | Check the reply to an offer or a control request; the caller closes on every failure.                                                                                                 |
| `RequestKind::Handover`, `HandoverResult`, `HandoverTicket`                      | The `handover` control request, which only a Server serves, and its reply; a decoded result carries a reason exactly when it is a refusal.                                            |
| `RESTART_CLIENT`                                                                 | The `handover` request extension in which a `restart` step names the Client the Server runs as its restart helper.                                                                    |
| `ConnectionKind`, `FrameFormat`, `Delivery`                                      | The registry mirror: names, supported generations, `declared_capabilities`, and `ConnectionKind::development_fingerprint`. `capabilities` lists the declared names this build offers. |
| `FrameFormat::STREAMED`                                                          | The terminal stream formats every Session process carries, which a Server's query lists.                                                                                              |
| `KEEPER`, `HANDOVER`                                                             | The `worker-host` capabilities before a Worker may attach a Keeper and move terminals. The registry declares them; no build offers them before its Worker uses them.                  |
| `PROMPT_GATED_INPUT`                                                             | The capability name both connections list once a send may ask for a confirmed idle prompt; a peer without it gets no gated send.                                                      |
| `SCREEN_GATED_INPUT`                                                             | The original `worker-host` screen-gated input capability, retained for older Hosts.                                                                                                   |
| `SCREEN_GATED_SEND`                                                              | The `worker-host` capability required to send `ScreenGatedKeyInput` with input history preserved across an empty detach.                                                              |
| `SCREEN_GATED_PROMPT`                                                            | The `worker-host` capability for including a whole prompt in `ScreenGatedKeyInput`. The prompt also requires `SCREEN_GATED_SEND`.                                                     |
| `REGION_GATED_SEND`                                                              | The `worker-host` capability required to send `RegionGatedKeyInput`.                                                                                                                  |
| `TERMINAL_LIFECYCLE_READ`                                                        | The `worker-host` capability for the compact lifecycle read of one terminal.                                                                                                          |
| `TERMINAL_PROCESSES`                                                             | The `worker-host` capability for reading the processes and listening ports of a Host's terminals and ending one of those processes.                                                   |
| `RESUME_EVIDENCE`                                                                | The `worker-host` capability before a Worker asks a Host what the processes of a terminal said about coming back (OSC 7577) and when Enter was pressed.                               |
| `SPAWN_FAILURE_REASON`                                                           | The `worker-host` capability before a Host adds `reason` to a `spawn-failed` typed failure that its working directory caused.                                                         |
| `MANAGED_FISH`                                                                   | The `worker-host` and `client-server` capability before a Host, or a Server for its Client, names the launch kind `managed-fish`; a peer without it reads `other`.                    |
| `COMPATIBILITY_WINDOW`                                                           | The `client-server` capability that marks a Session of the first automatic-update release or later. Every build from that release lists it.                                           |
| `TERMINAL_RUNTIME`                                                               | The `client-server` capability before a Client may read `workbench.terminal-runtime`; a Client whose Server lacks it never sends the read.                                            |
| `TERMINAL_RUNTIME_MACHINES`                                                      | The `client-server` capability before a Server's `workbench.terminal-runtime` answer names the machines whose remote node serves no terminal now.                                     |
| `TERMINAL_RUNTIME_STOPS`                                                         | The `client-server` capability before a Server's `workbench.terminal-runtime` answer names the Presentations whose terminal a machine stopped for good.                               |
| `TERMINAL_RUNTIME_MACHINE_UPDATES`                                               | The `client-server` capability before `workbench.terminal-runtime` names a machine `updating`, `needs-update`, `local-needs-update` or `held-by-session`; others read `reconnecting`. |
| `TERMINAL_RUNTIME_HUB_ELEVATED`                                                  | The `client-server` capability before `workbench.terminal-runtime` names a machine `hub-elevated`; others read `reconnecting`.                                                        |
| `UNBOUNDED_CHILD_TERMINALS`                                                      | The `client-server` capability before a Server shows a Client more than 16 child terminals in one Panel; a Client without it reads each Panel's first 16.                             |
| `TERMINAL_FOCUS`                                                                 | The `client-server` capability of a Client that shows one exact terminal for a `terminal-focus` control; a Server refuses that control as unsupported for a Client without it.        |
| `CHILD_TERMINAL_LABEL`                                                           | The `client-server` capability of a Server that keeps a new child terminal's chosen name as its custom label; a CLI names one only to a Server that lists it.                         |
| `CLIENT_KIND`                                                                    | The `client-server` capability before a Client view names its Client's kind, a Desktop window or a TUI; a Client names it and a Server shows it only where both list it.              |
| `STREAM_OUTCOME_UNKNOWN`                                                         | The `client-server` capability before a Server closes one OBWP request stream as `OutcomeUnknown` instead of ending the connection.                                                   |
| `UPDATE_AVAILABLE`                                                               | The `client-server` capability before a Client may ask for a newer version not yet downloaded and send `check`; without it, a Client learns of a version once it is downloaded.       |
| `UPDATE_CHECK`                                                                   | The `client-server` capability before a Client may send `workbench.update-check`; without it, Check for updates shows as unavailable.                                                 |
| `UPDATE_PHASES`                                                                  | The `client-server` capability before a Client may ask `workbench.update-check` for `phases`; without it, a check shows only Checking and a failure without its phase.                |
| `CONFIGURED_COMMAND_SOURCE_EXITED`                                               | The `client-server` capability before a Server refuses a configured command with `source-exited`; a Client without it reads `unavailable` for that refusal.                           |
| `TERMINAL_LIMIT_REACHED`                                                         | The `client-server` capability before a Server refuses a terminal create with `terminal-limit-reached`; a Client without it reads `server-busy` for that refusal.                     |
| `MACHINE_DISCONNECTED`                                                           | The `client-server` capability before a Server refuses a terminal create with `machine-disconnected`; a Client without it reads `no-compatible-worker`.                               |
| `LAUNCH_FAILURE_CAUSE`                                                           | The `client-server` capability before a Server adds `cause` and `directory` to a `terminal-create-failed` launch failure.                                                             |
| `CURRENT_DIRECTORY_HOME`                                                         | The `client-server` capability before a Client may ask a `workbench.current-directory` read with `newWorkspace`, whose answer adds the `home` of a Workspace's other machine.         |
| `ENDED_BEFORE_RESTART`                                                           | The `client-server` capability before a Server holds a restored terminal that had ended before the restart with launch failure `ended-before-restart`.                                |
| `FILE_CONTENT_SPLIT`                                                             | The `client-server` capability before a Client may open a file content in a new Panel beside another; without it, the file opens in a Tab of its own.                                 |
| `MACHINE_PLACEMENT`                                                              | The `client-server` capability before a Client may choose the machine a new terminal runs on, or change a Workspace's, Tab's or terminal's machine.                                   |
| `AGENT_CONFIRMATION`                                                             | The `client-server` capability before a Client may read or change how a Server answers an Agent's routine confirmations; without it, a Client shows nothing about them.               |
| `AGENT_QUOTA_RESUME`                                                             | The `client-server` capability before a Client may read whether an Agent goes on after its usage limit, and ask for that or decline it; without it, a Client shows nothing about it.  |
| `AGENT_CONVERSATION_RECORD`                                                      | The `client-server` capability before a Client may follow the record an Agent keeps of its conversation while it shows that conversation; it requires `files-terminal`.               |
| `AGENT_CONVERSATION_MACHINES`                                                    | The `client-server` capability of a Client and a Server that show the conversation of an Agent on another machine of the Session; without it, only its terminal is shown.             |
| `AGENT_INTERFACE`                                                                | The `client-server` capability before a Client may read the interface the Agent in a Presentation's terminal shows, while it shows that conversation, and act on it for a person.     |
| `PROJECT_IDENTITY`                                                               | The `client-server` capability before a Client may name a Project's random identity in `project.create`; a Client never sends one to a Server without it.                             |
| `WORKSPACE_IDLE`                                                                 | The `client-server` capability before a Client may send `workbench.workspace-idle`; without it, a Client cannot tell what runs in a Workspace and asks before ending it.              |
| `WORKSPACE_GIT_CHANGES`                                                          | The `client-server` capability before a Server's `workbench.workspace-git` answer adds `changes`, the lines uncommitted changes add and remove; a Client without it reads none.       |
| `AGENT_PROVIDER_DOUBAO`                                                          | The `client-server` capability before a Server names Doubao CLI in an Agent catalog, `agentStartFailure`, identity or explanation; a Client without it reads each without Doubao CLI. |
| `WORKTREES_PATH`                                                                 | The `client-server` capability before a Server sends `worktreesPath` and a Client edits `worktrees.path`; a peer without it reads and sends the sealed `worktreesDirectory` instead.  |
| `WORKTREE_BRANCH_REMOVAL`                                                        | The `client-server` capability before a Client may send `workbench.worktree-removal-facts` and a removal's `deleteBranch`; without it, a Client keeps the branch.                     |
| `WORKTREE_PROGRESS`                                                              | The `client-server` capability before a Server counts a Worktree operation's files in its progress and fails with `file-in-use`; a Client without it reads neither.                   |
| `WORKTREE_REPOSITORIES`                                                          | The `client-server` capability before a Server's settings snapshots carry `worktreeRepositories` and a Client edits `worktrees.repositories`; without it, a Client shows neither.     |
| `MACHINE_RELEASE`                                                                | The `client-server` capability before a Client may send `workbench.machine-release`; a Client whose Server lacks it removes a machine without asking.                                 |
| `RECONNECT`                                                                      | The `client-server` capability of a Client that copes with its Server being replaced: it comes back on its own or ends with its lost-connection outcome. Every Client offers it.      |
| `WORKBENCH_AREAS`                                                                | The `client-server` capability of a Client that reads a Workspace's Areas and Panels of any contents; one without it reads the first Area of Tabs and each Panel's first terminal.    |
| `WORKBENCH_LOCAL_PAGES`                                                          | The `client-server` capability for web pages that show a file of their machine; a Client without it reads the Session without them.                                                   |
| `WORKBENCH_PROCESSES`                                                            | The `client-server` capability for the Ports & Processes page and the Session's services, processes and port forwards.                                                                |
| `WORKBENCH_USAGE`                                                                | The `client-server` capability for the usage page and for what the Agents on the Session's machines used.                                                                             |
| `QueryResult::new`, `UnknownRequest::new`, `BuildEnvironment`, `GenerationRange` | Constructors that enforce cross-member rules, so a value that encodes is a valid message.                                                                                             |
| `Extensions`                                                                     | The open `extensions` member; later records that admit extensions may reuse it.                                                                                                       |
| `parse_strict_object`                                                            | The strict JSON object parser of the payload rules, for connections whose records follow them, such as `machine-hub` and `machine-link`.                                              |

Decoding rejects every rule of the contract: duplicate members, nesting deeper than 32, integer
members spelled with a fraction, exponent, or minus sign, `null` members, unknown members, and
unordered capability or connection lists. `reason`, `role`, `state`, and `step` decode unknown names
as `Unknown`. An initiator frame of an unknown type with a valid `environment` decodes as
`UnknownRequest`.

## Development fingerprint

`build.rs` reads `schemas/connection/v1/connections.json`, computes each negotiated connection's
fingerprint over its `fingerprintInputs` with [`build/fingerprint.rs`](build/fingerprint.rs), and
compiles the values into `ConnectionKind::development_fingerprint`. Cargo reruns the script when a
listed directory changes. The integration tests compile the same algorithm file and check it
against reference values computed with coreutils.

## Maintenance

- Change generations or capability names in `connections.json` and in `src/registry.rs` together;
  the registry test compares the declared names in both directions and holds every offered name
  among them.
- Add fixtures to `schemas/connection/v1/fixtures/` rather than Rust-only cases when a rule belongs
  to the contract. Bounds too large for a fixture file stay in `tests/conformance.rs`.
- `cargo test -p orchbee-connection-handshake` runs every fixture, the schema, the registry mirror,
  the fingerprint reference, and the registry's
  [compatibility window and frozen fixtures](../../schemas/connection/README.md#compatibility-window).
