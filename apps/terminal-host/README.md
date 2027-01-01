# Terminal Host

Terminal Host is Orchbee's local authoritative terminal-execution service. It owns native terminal identities, PTYs and process trees, canonical Ghostty state, retained lifecycle, and attachment-scoped terminal capabilities for one trusted local broker.

The application is private and experimentally versioned. It installs an executable; it does not export a reusable native library.

## Contract authority

- [Runtime contract and correctness model](docs/runtime-model.md) owns Host lifecycle, state, delivery, retry, failure, concurrency, and evidence requirements.
- [Terminal protocol reference](../../schemas/terminal/references/protocol.md) owns wire records, codecs, message schemas, format versions, and protocol safety limits.
- [Handover record reference](docs/handover-record.md) owns the `obhr` format that carries one terminal's state from one Host to another.
- [Terminal journal reference](docs/terminal-journal.md) owns the `obtj` format of the shared memory from which a Host rebuilds the terminal of a lost one.
- [Worker](../orchbee-worker/README.md) is the Host's local broker and owns Host lifetime and coupled peer liveness; it owns no terminal semantics.
- Clients, such as the TUI and [Desktop](../desktop/README.md), own presentation and platform effects through the Server.

The [native runtime topology proposal](../../proposals/platform/native-runtime-topology.md#desktop-main-target-disposition) assigns Host lifetime to Worker and supersedes the former Desktop update-continuity design.

The runtime contract is accepted, but acceptance does not claim that every current implementation path already conforms. A behavioral change is complete only when its affected contract claims have the required executable evidence.

## Responsibility

Terminal Host owns:

- one retained terminal record that binds one semantic session to either one deferred launch
  preparation or one started native engine per `TerminalId`;
- PTY and process-tree creation, observation, termination, containment, and cleanup;
- the single canonical Ghostty state used by input encoding, projection, history, and selection;
- effective terminal configuration, complete revisioned runtime themes, ordered bounded input,
  revisions, and generations;
- broker-scoped attachments, demand, delivery flights, bell cursors, history anchors, selections, and exports;
- bounded OSC 52 plain-text write intent, bounded private-APC application-signal transport, current
  terminal progress, the current OSC 7501 program status root record, the OSC 7577 resume reports of
  its processes, the times of Enter, and latest semantic command completion facts derived from terminal output;
- a private local IPC endpoint protected by operating-system user identity; and
- typed native adaptation of the shared terminal protocol.

It does not own Project, Workspace, Workbench, Tab, Panel, Agent, provider, or product-session models, and it never derives Agent semantics from a terminal signal. It also does not own Electron lifecycle, product recovery choices, rendering, platform clipboard contents, application commit policy, clipboard effects, search queries, external navigation, updates, network listeners, remote authentication, encryption, or sharing.

## Runtime promises

The accepted contract requires these externally visible properties:

- One endpoint has at most one active physical local broker session.
- Every connection opens with one `OBHS` [connection handshake](../../schemas/connection/README.md)
  frame before any OBTP byte. Only an admitted `worker-host` offer of this Host's environment and
  protocol fingerprint continues as the broker session; a control request gets one reply and
  closes. While the session runs, at most four further control connections are served: another
  offer is refused with `capacity`, and `query` reports this Host's version, environment, terminal
  count, and state. Control connections carry no attachment or broker authority. Every accepted
  connection has 2 s for its frame, however long the Host had been waiting for it.
- `drain` stops the Host taking new terminals: a `CreateTerminal` that would add one fails with
  `host-draining`, a new offer is refused with `stopping`, and retained terminals keep running. The
  Host exits on its own once it retains no terminal, closing its Worker session first. `exit` closes
  the Worker session and ends every terminal and the Host. Both answer only after the Host has
  applied them, and neither can be undone.
- A broker disconnect destroys that broker's attachments but does not terminate or dispose retained terminals.
- A Host with retained terminals remains available for reconnect, unless it was drained or told to exit. A Host with no broker and no retained terminal may exit.
- Terminal creation is atomic and idempotent by creation identity and durable launch fingerprint
  while the terminal remains retained in one Host epoch. A separate, non-persistent environment
  overlay is applied only to that creation generation and represented in retained state by a
  target-normalized, order-independent digest. A non-empty replay must match the digest; an empty
  replay may validate an existing retained creation without reconstructing its capability. Explicit
  disposal releases the identity and overlay generation.
- A launch with null geometry reserves identity, configuration, and prepared launch ownership in
  `awaiting-start` without spawning a child or PTY. `StartTerminal` requires one complete geometry;
  success uses it for the child, PTY, canonical state, Core observation, and first frame. Exact
  replay is idempotent, conflicting geometry is rejected, and failed spawn remains retryable.
- Immediate, headless, and test launches provide complete explicit geometry at creation. The Host
  never substitutes a visual startup timeout or an 80x24 fallback.
- Each terminal retains one complete runtime-theme state: operation identity, independent theme
  revision, color scheme, default foreground/background, nullable cursor color, and exactly 256
  palette entries. Apply uses expected-revision compare-and-set and changes the deferred launch
  preparation or started engine before one semantic commit. Exact replay is idempotent; stale,
  conflicting, invalid, exhausted, or failed operations preserve the prior complete state and
  recovery inventory returns that state without requiring a live attachment.
- A started runtime-theme replacement updates defaults and active colors under one Ghostty mutation
  boundary, clearing prior OSC dynamic-color overrides. Later OSC 4/10/11/12 changes may override
  it; OSC reset forms, RIS, and Host reset return to the latest runtime theme. A physical color
  change advances content revision once without changing generation, so every attachment projects
  the same coherent revision.
- Cell projection preserves unmodified ANSI 0–15 as `0x03000000 | index` for each Client to
  resolve, including background-only erased cells and explicit underline colors. Extended indexes
  and direct RGB remain resolved. Inverse, bold and faint remain independent style flags; the Host
  does not brighten bold indexes. Palette-override provenance is captured under the same terminal
  lock as colors, so later OSC mutations cannot change an in-flight frame or render row window.
  **Vetoable decision:** a child OSC 4 override projects RGB, including an override equal to its
  configured slot; OSC 104 (one slot or all slots) restores tagging. This preserves existing VT
  behavior without a per-terminal wire override map. The
  [current cell encoding](../../schemas/terminal/references/protocol.md)
  owns the codes and the current pre-release generation 1 contract.
- Terminal output becomes a normal exit only after child completion, normal PTY drain, and complete quiescence of the PTY writer.
- Unrecoverable PTY read, PTY write, terminal-reply, resize, or worker-integrity failures become an explicit typed failed outcome. The Host fences unsafe I/O, contains the owned process tree, and continues bounded cleanup retries even while no broker is connected.
- No program output, and no failure after a committed terminal change, ends the Host. An Engine observation that Core refuses keeps Core's last accepted one and fails a still-running terminal alone as `synchronize_worker`; a settled terminal keeps its final revision even when its program left an animation or a synchronized update running. A post-commit contradiction between Core and the runtime fences that one terminal the same way, or refuses that one request, and never ends the Host. Before a resize that reflows more hyperlinked cells than one Ghostty page can hold, the Host drops the hyperlinks of the oldest rows and keeps their text, because Ghostty's reflow would otherwise panic.
- Graceful termination, force termination, and disposal are distinct. The broker owns escalation timing; disposal is explicit.
- Bounds and scheduler backpressure reject or defer the current operation without corrupting retained state. A full outgoing batch returns its committed prefix and is not a connection failure.
- Large projection and history records cross engine-to-egress ownership once: producers write into reserved response storage or transfer an owned envelope-ready allocation instead of copying a complete payload into a second buffer.
- Input whose reply is lost after admission has an unknown outcome and must not be automatically replayed.
- No client receives raw PTY output. Clients receive bounded protocol projections, history rows, selection state, exports, and lifecycle events derived from canonical terminal state.
- Kitty graphics remain bounded native state. Ghostty owns direct, regular-file, temporary-file,
  and supported POSIX shared-memory media plus animation, virtual/relative placement, cropping,
  query/delete, and signed-z composition. Host projects only owned decoded pixels and resolved
  placements through OBKG; render-detail OBRW includes a graphics snapshot, with smaller copies of
  images that would not fit its reader's byte maximum, while text detail excludes graphics. macOS
  and supported libc-backed Linux targets enable every medium; Windows enables direct, regular-file,
  and temporary-file media but not POSIX shared memory.
  Non-direct media are read off the terminal lock within size, memory, and time bounds; a failed
  or late read drops the image while the text goes on. On Windows a medium path must be absolute
  on a local drive; UNC, device, and reserved-name paths are refused untouched.
- Terminal control queries, including DECRQSS, read that same canonical Ghostty state and enqueue their replies through the Host-owned bounded terminal-reply path; attachments never emulate a second VT reply surface.
  The one mode the Host answers for itself is Win32 key reports (DEC 9001) on Windows: ConPTY carries
  the mode out but hands the question on, and a program told no takes a paste in as single keys.
- Attachment resize and terminal-driven 80/132-column requests share one native geometry commit
  owner. The Host correlates OS PTY size, Ghostty dimensions, cell pixels, revision, generation, Core
  observation, and the projected snapshot before clients observe the change.
- A running terminal has at most one attachment resize lease. A resize-capable observer can claim
  it explicitly; Host publishes the old owner's revocation before the new owner's grant and then
  acknowledges the claim. Detaching an owner promotes the remaining attachment with the newest
  successful claim, with earliest admission breaking ties among never-granted observers; an
  observer never has to reopen to become owner.
- Every attachment starts at capability revision `1`. A live input-capability update is accepted
  only at the exact next revision and is idempotent only for the exact current value. Raw and
  semantic PTY input must carry that current revision at preparation and final queue commit. A
  downgrade repairs only the target attachment's held key, mouse, and focus ownership before revoking
  input; an upgrade creates a fresh empty ownership ledger and never replays input.
- Focus is one terminal-wide OR aggregate over claims from attached, input-capable attachments with
  active projection demand; an attachment without read capability holds demand only for this
  eligibility and delivers no projection. Only the first claim emits `FocusIn` and only the final release emits
  `FocusOut`; demand pause, detach, broker loss, and capability downgrade repair the target's key
  and mouse ownership before clearing its claim, while activation and upgrade require fresh input.
- Application clear and reset requests execute directly against the Host-owned Ghostty state for
  an input-capable attachment. Clear erases and homes the active screen without changing its modes;
  reset returns to a fresh primary-screen state, restores the latest runtime theme colors, and
  restores the retained profile's explicit cursor shape and blinking defaults. Terminal escapes may
  override those values until their reset form, RIS, or Host reset.
  Neither operation writes escape bytes to the child or asks a projected client to emulate VT
  behavior.
- A semantic key event may mark one macOS Option chord as terminal Alt. The Host applies that intent
  to Ghostty's authoritative encoder for the current terminal modes; it never treats the renderer's
  layout-produced special character as an already encoded terminal byte sequence.
- Each Ghostty bell advances one terminal-owned sequence. A read-capable attachment receives only
  later bells, once per committed event record; reconnect does not replay earlier bell intent.
- OSC 52 can publish one bounded plain-text write intent to one read-capable attachment, but never
  reads the user's clipboard or performs a platform effect. Outgoing backpressure retries the same
  intent, while successful handoff and reconnect cannot duplicate it.
- An unknown APC beginning with the exact private prefix `orchbee.agent.v1;` can publish one
  base64url-decoded, bounded application signal. Reader-batch admission is transactional, up to 64
  admitted signals remain in FIFO order, and outgoing backpressure preserves the exact queue head
  until commit. The Host does not authenticate the emitter, interpret Agent or provider state, or
  request a product or platform notification. The protocol record's literal channel
  `orchbee.agent.v1` is only a historical Host-to-Desktop discriminator, not a child wire sequence.
  Public notification channels such as OSC 9 and OSC 777 are ignored by this transport.
- Ghostty progress reports project only the terminal's current bounded local sample; they do not
  assert process completion or request a system notification.
- OSC 7501 program status, which the pinned Ghostty ignores, is recognized beside its parser. The
  Host answers the query `OSC 7501 ; ?` with `?` in stream order, using the query's terminator, and
  keeps only the root record's state with the real time it read the report. Sequences over 4096
  bytes, with control or non-ASCII bytes, or ended by anything but BEL or ST are dropped; reports
  that exceed a field limit or carry undecodable or control text are discarded whole. Records with
  an `id` and the display fields are validated and dropped. `state=clear`, RIS, and Host reset
  remove the record; a new shell prompt removes `idle`, `working`, and `blocked`. The Host projects
  the record as a program's claim and never derives Agent semantics from it.
- OSC 7577 [program resume](docs/runtime-model.md#program-resume) reports, proven with the token the
  terminal's first process finds in `OSC7577_TOKEN`, are kept per process for the Server to read
  beside a process sample. The Host never runs them.
- OSC 133 `C` and `D` actions transactionally retain only one terminal-local completion sequence,
  monotonic duration, wall-clock completion timestamp, and normalized exit code. The Host never
  retains or projects command text, arguments, directory, environment, or output for reminders;
  freshness, focus, permission, rate limiting, and notification effects remain client policy.
- A successful grid reflow preserves a tracked selection and committed history anchor when Ghostty's pins remain valid, while cancelling stale row flights and already encoded export bytes. A committed viewport read preserves that anchor when the requested window fits and otherwise moves its start upward just enough to return a full window. Screen replacement and retained-row eviction remain explicit selection eviction boundaries.
- The public selection-export request and response admit only the literal `plain` format. Ghostty's
  internal formatter support for HTML and raw VT is not a Host protocol capability and cannot be
  selected by a client.

The complete state model, retry classes, commit boundaries, invariants, and evidence matrix live in the [runtime contract](docs/runtime-model.md).

## Trust and continuity boundary

The runtime directory and endpoint are private to the operating-system user. POSIX uses a trusted per-user rendezvous, a no-follow directory descriptor, effective-UID ownership, private mode, removal and validation of extended and inheritable ACLs, a lifetime lock, and post-bind validation of the actual Unix-domain socket. Host and each current local broker require the connected peer's effective UID through kernel credentials on every connection. Windows uses a private non-reparse runtime directory, protected DACLs, a singleton mutex, a local named pipe, and peer-SID validation when a connection's first byte arrives, before the Host writes to it. A Host running at High integrity or above, as in a Session started as administrator, also labels its pipe and mutex High with no-read-up and no-write-up, so no lower process of the same user can open them; the [local IPC rule](../../crates/local-ipc/README.md#windows-transport-refinement) is the same. The runtime directory is admitted by the [private storage rule](../../crates/local-runtime/README.md#private-storage-on-macos-and-linux) the broker's runtime applies: the token user, SYSTEM or Administrators owns it, so a directory an elevated session of the same account creates is admitted, and every allow entry names one of the three; any other owner or entry is refused and never repaired.

POSIX directory handles used for ACL inspection or mutation must be readable. Zig directory opens request `.iterate = true` alongside no-follow handling so Linux provides a descriptor that supports these operations instead of `O_PATH`; ownership, mode, and ACL rejection remain mandatory.

At Linux and macOS executable startup, the Host closes inherited descriptors above standard input/output/error before acquiring Host resources or starting workers. It lists them from `/proc/self/fd` on Linux and `/dev/fd` on macOS, and keeps every close-on-exec descriptor, which no parent can pass, such as the few the macOS system runtime opens itself; a Keeper executed in place runs the same cleanup once it has marked the descriptors it took over close-on-exec. The launcher transfers configuration through arguments and the environment, not file descriptors. This prevents a persistent Host from retaining Electron debugger sockets and storage locks, or a connection its macOS parent was accepting while it spawned the Host. On macOS a forked shell also closes every descriptor above standard error except its exec-status pipe before exec, because a control lane marks each connection it accepts close-on-exec only after accepting it. The native black-box trace injects a launcher-owned descriptor and verifies it is released while the Host is serving.

Non-Darwin builds use `src/platform/darwin-cross-libraries/libbsm.tbd` to link the two audit-token accessors declared by `process_session.c`. The descriptor names the system `/usr/lib/libbsm.0.dylib`, consistent with [Apple's OpenBSM build configuration](https://github.com/apple-oss-distributions/OpenBSM/blob/bb0681420e99d447f466ba70d38589213bb69fea/OpenBSM.xcodeproj/project.pbxproj), and contains no implementation. Keep its symbols aligned with the native accessor declarations; native macOS builds use their SDK and remain the runtime evidence for these calls.

These controls establish a same-user trust boundary. The endpoint identifier is not a secret, and Terminal Host does not distinguish one same-user application from another. It is not a multi-tenant service.

Terminal Host authenticates every accepted client, and closing a broker connection does not terminate or otherwise own the Host. PTY migration or recovery after a Host or operating-system crash is not promised.

The Worker connects only after Server admission: it authenticates the same-user Host, sends its
`worker-host` offer, dials again while the Host answers `capacity` or closes before replying, and
then completes the exact-version `Hello` exchange. Server remains the launch-authorization owner
and Host remains the terminal authority.

Process-tree ownership follows the containment domain created at launch: a dedicated session on Linux and macOS, the retained direct-child process-reaper subtree on FreeBSD, or a Windows kill-on-close Job. Cleanup is complete only after that domain has no live members. On Windows, that domain is the Job members that hold the Terminal console: closing ends them and releases the other members, such as GUI programs started from the shell, from Terminal ownership, while any failure or a Host crash still ends the whole Job ([runtime model](docs/runtime-model.md)). The Host observes Job accounting at a quiet monotonic cadence and closes HPCON only after no member holds the console; broker-owned force escalation terminates the console holders, or the whole Job when that fails, so that observation can complete. Natural process exit does not signal the Job handle. On Linux and macOS, preventing a trusted same-user child from deliberately escaping the POSIX session is not an isolation promise.

## Executable interface

The installed binary is `orchbee-terminal-host` on POSIX and `orchbee-terminal-host.exe` on Windows in the release cohort; an environment cohort names it `<stem>-terminal-host.exe`. Its private launcher ABI is:

```text
orchbee-terminal-host serve \
  --runtime-directory <absolute-path> \
  --endpoint-id <32-lowercase-hex> \
  [--scrollback-bytes <decimal-bytes>]
```

The broker derives the runtime directory and endpoint identifier from its own runtime scope; the Host treats both as infrastructure values and does not infer product topology from them.

On Windows, macOS and Linux the same binary also runs as the Keeper, which holds terminals' handles,
or on macOS and Linux their PTY masters, for the Hosts of one Session so a program outlives the Host
that serves it:

```text
orchbee-terminal-host keep \
  --runtime-directory <absolute-path> \
  --endpoint-id <32-lowercase-hex>
```

The runtime directory and endpoint are the Keeper's own. The Worker starts the Session's Keeper once
its first Host is ready, as the [Host handover](../../proposals/platform/host-handover.md)'s H2
added. The
[Keeper contract](../../schemas/keeper/README.md) owns its connection, and the
[runtime model](docs/runtime-model.md#keeper) owns its behavior and exit codes; it writes
`keeper-fatal.json` and `keeper-diagnostics.jsonl` in the Host's formats with the role `keeper`.

A Windows, macOS or Linux Host offers the `keeper`, `handover` and `recovery` capabilities, which hold its
running terminals in a Keeper, move a terminal to another Host of the same Worker, and recover one
the Keeper kept after its Host ended; a Worker offers each only where its build runs the Keeper. The
runtime model owns the [Keeper link](docs/runtime-model.md#keeper-link) and
[moves between Hosts](docs/runtime-model.md#moves-between-hosts).

A POSIX Host reads its managed zsh, bash and fish startup from `shell-integration/` beside the
binary: `zsh/.zshenv`, `zsh/orchbee.zsh`, `bash/orchbee.bash` and `fish/orchbee.fish`, the sources
in this package's `shell-integration/` directory. `zig build` installs them there for every
non-Windows target, the staging scripts copy them into the cohort, and the release manifest assigns
them to the `terminal-host` component, so every disk image, archive and npm package carries them. A
Host without them launches these shells unmanaged. The
[runtime model](docs/runtime-model.md#prompt-gated-input) owns the launch and the marks.

The binary exposes no client connection or runtime-preparation command. The broker owns those
operations, while Terminal Host remains a separately retained server process.

A failed Host's exit code names the failure, and the Worker records it when it observes the exit.
A Host that cannot begin serving exits `10` when the Windows control-signal preparation failed,
`11` when the runtime directory was refused as not private, `12` when another Host holds the
endpoint and `13` when the endpoint could not be created. A Host whose serving failed after
releasing its endpoint exits `14` when a client failed the same-user check that ends a Windows
Host, and `15` when a Windows local IPC call failed. A Host that panicked, or took one of the
processor exceptions the standard handler routes (an access violation, misaligned access, illegal
instruction, or stack overflow on Windows; `SIGSEGV`, `SIGILL`, `SIGBUS`, or `SIGFPE` elsewhere),
exits `16`. Invalid arguments and every other failure keep exit code `1`. A fail-fast exit such as
heap corruption, an in-page error, `abort`, or an external kill leaves no record, does not exit
`16`, and keeps the code the system gives it, so a missing record is not evidence that the Host
did not crash.

Once it holds its endpoint, the Host writes two files in the runtime directory. `host-fatal.json`
is the one closed record a panic, a routed exception, or a failed serve loop leaves: role, kind,
reason class, error name, thread kind, module offset, process ID, and time, never program output,
titles, paths, or peer bytes. A record an earlier Host left is moved to
`host-fatal.previous.json` when the next Host starts.
`host-diagnostics.jsonl` records the faults the Host survives: accept failures with their system
codes, dispatch turns over 250 ms, dropped terminal replies, terminals failed alone with their
failure class, refused Engine observations, event-delivery passes left for the next pass, and
failed steps of a move between Hosts with the error behind each answer, bounded at 256 KiB. The
[runtime model](docs/runtime-model.md#fatal-record-and-diagnostic-log) owns both formats.

`--scrollback-bytes` sets the startup default for newly created terminals. The current default is 10,000,000 decimal bytes; accepted values range from `0` through `1,000,000,000`. A broker may replace the process default for later terminals or supply an explicit configuration when creating one. Zero disables retained scrollback.

`orchbee-terminal-host --version` prints the executable name and its embedded semantic version. The binary version identifies the packaged process and is independent from protocol and binary format versions.

The build options that give a Host its identity are `-Dhost-version=<semver>`, `-Denvironment=<name>`
(`orchbee`, `ob-dev-<16 hex>`, or `ob-test-<16 hex>`), and the optional
`-Dsource-commit=<40 hex>`. A Host built without an environment is `unconfigured` and admits no
Worker. `build/fingerprint.zig` computes the `worker-host` protocol fingerprint from the registry's
`fingerprintInputs` exactly as `crates/connection-handshake` does, so a Worker and a Host built from
one checkout agree, and a change to any listed input refuses the other side's older build. The
package `build` script passes this checkout's `ob-test-` environment, the `apps/orchbee` version,
and `ORCHBEE_SOURCE_COMMIT` when set; the staging scripts pass their cohort's stem.

A Host runs on machines other than the one that built it, so a build for the building machine's
architecture targets that architecture's baseline CPU, as the Rust executables do, rather than
every feature of the building CPU; a Host built with features another machine lacks dies there
with an illegal instruction before it serves. Zig's build runner reads `-Dcpu=native` as no CPU
choice, so the baseline applies to it as well; a named model such as `-Dcpu=x86_64_v3` or an
explicit `-Dtarget` with its own CPU still applies.

## SSH Environment release component

The accepted schema-version-2 SSH Environment release reuses this executable unchanged as its
`terminal-host` component. This workspace owns the component build recipe; repository-level release
automation owns cross-application assembly, signing inputs, and final bundles. The exact remote
targets are `aarch64-macos` and `x86_64-linux-gnu`, built with Zig `0.16.0`, `ReleaseSafe`, stripping,
and `-Dhost-version=<semver>`.

After a client explicitly opens the accepted `terminal-host-v1` service, the remote SSH Runtime
connects to this executable's unchanged same-user private endpoint or starts the exact cohort-pinned
version, then relays opaque Terminal Host protocol bytes over the existing SSH attachment. Terminal
Host still owns native terminal identities, retained terminal state, PTYs, and process trees. The
component itself gains no network listener, SSH parsing, or generic command authority; remote
lifecycle and relay policy belong to that client and the SSH Runtime.

## Pinned native inputs

| Input                | Value                                                            |
| -------------------- | ---------------------------------------------------------------- |
| Zig                  | `0.16.0` exactly                                                 |
| Ghostty revision     | `9c3ec931d64561a8407dde7ac984ce156ae91539`                       |
| Ghostty package hash | `ghostty-1.3.2-dev-5UdBCzw0UwUUuHE16pHQg0d9Bplq2ccuQ2cmOJRYkd-y` |

`build.zig.zon` is the source dependency authority; `windows-conpty.json` owns the staged Windows binary dependency. The build rejects another Zig version or Ghostty archive content and does not read a sibling Ghostty checkout. A new Ghostty revision also updates the [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) sections of the libraries Ghostty VT compiles into the Host.

### Windows control-signal inheritance

Before publishing its endpoint or starting service workers, the Windows Host clears the inherited
ignore-Ctrl+C attribute with `SetConsoleCtrlHandler(NULL, FALSE)`. This is one process-startup
operation; failure aborts service admission. Version-only invocation does not change signal policy.
A detached Session's new process group must not make every terminal child ignore Ctrl+C. The Host
remains detached, and terminal Job containment is unchanged. No console attachment, signal broadcast,
shell injection, per-spawn global toggle or input-byte-triggered process kill is involved.

Children still own their console mode and handlers: processed input may interrupt a foreground
command; raw input receives byte 3. The Host does not override a child's deliberate signal policy.
The Windows black-box trace launches the real Host from a launcher that ignores Ctrl+C, waits for
child callback readiness, sends the byte through the terminal protocol and requires actual signal
handling before successful child exit. An input acknowledgement alone cannot satisfy that oracle.
See Microsoft's [inherited handler attribute](https://learn.microsoft.com/windows/console/setconsolectrlhandler)
and [new-process-group behavior](https://learn.microsoft.com/en-us/windows/win32/procthread/process-creation-flags).

### Windows terminal child environment

Immediately before every Windows child-process spawn, the Host reads the Machine environment from
`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment` and the User environment from
`HKCU\Environment`. It builds a fresh map containing only the inherited volatile Windows runtime and
identity values, per-drive current-directory entries, and then Machine followed by User registry
values under case-insensitive names. Arbitrary inherited names are not carried forward: a value
removed from the registry disappears from the next terminal, and a process-only value that an
application needs must be supplied by the launch profile. The Machine `USERNAME` value is excluded
because HKLM commonly records `SYSTEM` rather than the interactive user. The registry's unnamed
default value is ignored. Missing keys contribute no values; unreadable or malformed input fails
the launch as unavailable, while a bound violation fails as too large, before pseudoconsole creation.

`REG_SZ` values remain literal. `REG_EXPAND_SZ` values resolve `%NAME%` dependencies against one raw,
case-insensitive registry snapshot after User precedence, then against the admitted inherited runtime
and private Orchbee context. Expansion does not depend on registry enumeration order. Machine `PATH`
is projected first; `%PATH%` in an expandable User `PATH` refers to that projected Machine value,
never to the Host's stale `PATH`. An unknown dependency or the token that would close any other
dependency cycle remains verbatim. Other registry value types are not environment inputs.

Effective `PATH` is the expanded Machine value followed by the expanded User value. Exact segments
are deduplicated case-insensitively while preserving first occurrence and order; they are not trimmed
or normalized. If neither scope supplies `PATH`, no stale inherited `PATH` is synthesized. Inherited
`ORCHBEE_*` values are reapplied after the registry so registry data cannot replace live Session
context. The ordered launch environment follows, with authorized entries and removals before the
per-creation private Orchbee overlay, and therefore has final priority. A deferred terminal takes
this snapshot when it actually starts, and every failed-spawn retry reads it again. Already-started
terminals are unchanged, and non-Windows launch behavior keeps using the inherited process
environment plus the same ordered launch inputs.

The two registry scopes admit at most 256 enumerated values and 512 KiB of stored WTF-8 names,
values, and entry separators in aggregate. One admitted registry value, one expanded output, and the
combined `PATH` each admit at most 256 KiB. The final projected map admits at most 1,536 entries and
1 MiB of stored WTF-8 names, values, and entry separators. One projection admits 65,536 combined
expandable-value visits and token resolutions. `PATH` deduplication scans at most 4,096 input
segments, counting empty and duplicate segments. The real registry reader and deterministic snapshot
projection enforce these limits and return typed failures rather than truncating input or continuing
unbounded work.

### Windows observation transport runtime

Windows x64 development cohorts stage Microsoft ConPTY `1.25.260930003` (Terminal
`v1.25.2733.0`, MIT) beside the Host. `windows-conpty.json` owns the upstream URL,
archive and binary SHA-256 pins; the packaged license travels with the binaries. A new pin also
refreshes `licenses/Microsoft.ConPTY-NOTICE.txt` from that Terminal release's `NOTICE.md`, which
the cohort's third-party notices reproduce.
The native stager downloads this exact package and publishes only verified files.
It does not update the operating system, installed Terminal, PATH or user configuration.

The system ConHost `10.0.26100.8875` consumed the private APC in a raw comparison;
the pinned ConPTY preserved the same bytes. This runtime admission supports the native
CLI's Windows Agent correlation path without changing the v1 observation protocol.

The pinned runtime also starts a bounded Win32 cursor synchronization after a successful resize.
When a console child next queries screen-buffer information, ConPTY asks the hosting terminal
for its cursor position with a device-status report; its upstream reply wait is capped at 500 ms.
On the normal reply path, the Host's existing VT reply seam answers from the post-resize Ghostty
screen, so later child output uses the same row anchor as the rendered history instead of
overwriting an earlier PowerShell prompt. Host resize ordering, Ghostty reflow, history generations
and the wire protocol remain unchanged.

The native cursor regression first observes the resized dimensions, then starts a fresh Win32
screen-buffer query. ConPTY checks cursor synchronization before locking to read geometry, so a
query that began before resize can report the new dimensions with an unsynchronized cursor. The
fresh query establishes the intended post-resize observation; exact cursor and history assertions
remain unchanged, alongside the deterministic Host reader/resize ordering test.

| Field                | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner and inputs     | The Windows PTY adapter owns one optional DLL reference and read handles for its two immutable files. The only runtime root is `conpty` beside the executing Host; filenames and SHA-256 values come from the build's manifest. No environment/PATH/cwd DLL search is admitted.                                                                                                                                                                                                                                                                                            |
| Admission            | An absent sibling directory retains the existing system API path for standalone development Hosts; it does not promise private-APC delivery. A present directory must be non-reparse and contain both exact regular files. Open both without following their final reparse points or allowing write/delete sharing, check disk-file metadata and bounded SHA-256, then load the absolute DLL with DLL-directory and System32 dependency search only. Any present-but-invalid bundle fails PTY creation, without system fallback.                                           |
| States and ownership | Unopened → files verified and held → DLL loaded and exports resolved → pseudoconsole owned → pseudoconsole closed → DLL/file handles released. Every failed prefix releases its acquired handles. Resize/close use the same API instance that created the pseudoconsole. Existing Job containment and reader shutdown remain authoritative.                                                                                                                                                                                                                                |
| Rollout and recovery | The Windows native stager always includes the pinned bundle. Old cohorts remain usable under their existing behavior; replacing or removing a partial bundle is not an implicit repair. Revert by choosing an earlier complete cohort. This adds a Windows binary dependency; Linux/macOS runtime adapters and Agent wire contracts do not change.                                                                                                                                                                                                                         |
| Verification         | Loader admission/tamper cases, existing Windows PTY lifecycle tests, the real bundled-ConPTY resize/cursor regression, pinned-vs-system raw APC comparison and real native CLI Agent correlation. `zig build test-conpty-resize` stages the manifest-verified bundle beside an isolated test executable, covers history grow/shrink/regrow, and pairs that native oracle with the deterministic Host reader/resize gate check. Named-pipe ACK alone cannot establish success. No claim of ARM64 deployment, installed provider task completion or physical TUI acceptance. |

## Development

The repository-level `pnpm desktop` development runtime builds this package with
`zig build -Doptimize=ReleaseSafe -Denvironment=<development stem>` into its own prefix under
`target/desktop-development` and the native cohort it stages when it starts, and reuses an
identical staged cohort. It does not watch Host sources; restart `pnpm desktop` after a Host change.
A changed cohort first stops the development Session the previous cohort started, so PTY process
state, VT history, and Host identities do not cross a Host update. Packaged Host lifecycle and
protocol behavior are unchanged.

Native Windows staging with `node scripts/stage-local-runtime.mjs --output <absolute-directory>`
requires permission to create file symbolic links. The stager checks this before starting Cargo or
Zig; enable Windows Developer Mode or run the staging command from an elevated terminal so Zig can
unpack the pinned Ghostty source dependency.

The build requires the startup assets in `crates/local-runtime/src/directory/windows/`, all but
`earlier-initialization.ps1`. Tracked copy steps embed their exact concatenation, so asset-only edits change the
Host module. Encoded command helpers consume only the common initialization asset.

Run from the repository root:

```sh
pnpm --filter @orchbee/terminal-host format:check
pnpm --filter @orchbee/terminal-host build
pnpm --filter @orchbee/terminal-host test
pnpm --filter @orchbee/terminal-host test:black-box
pnpm --filter @orchbee/terminal-host test:protocol
pnpm --filter @orchbee/terminal-host test:surface-fixtures
pnpm --filter @orchbee/terminal-host test:cross
pnpm verify
```

`test` runs the current platform's native tests, the real-process Local IPC/PTY black-box trace,
cross-language protocol conformance, and the pinned-Ghostty surface-fixture comparison.
The default aggregate limits Zig to one build job (`-j1`) because Zig 0.16 on Windows has a
confirmed static risk: child processes can inherit broad handles and share stdio pipe writers.
This changes compilation/job scheduling only; all targets, tests, assertions, and deadlines remain
the same, and the runtime protocol is unchanged. This bounds inherited-pipe risk; it does not
establish the cause of every runner timeout. Review the limit when the pinned spawn implementation
restricts child handle inheritance.
`scripts/run-zig-tests.mjs` runs that Zig build under the per-test and whole-run deadlines in
[Verification](../../docs/VERIFICATION.md#required-tasks). A timeout lists the test binaries still
running, terminates only the processes that run started, and fails the command.
The generated cross-language selection cases admit only `plain` and require HTML/raw VT requests to
fail strict decoding. The real-PTY/Electron clipboard witness `terminal-parity/HS-07-selection-export`
retired with the Desktop Electron suite.
`test:black-box` runs deterministic event-oracle checks followed by that external trace: it starts the built Host, creates and attaches a
real terminal through Local IPC, disconnects, reconnects and replays the creation identity,
reattaches the same attachment identity, drives the child through PTY input, observes drained PTY
output in the final revision and a successful exit event, disposes the retained terminal, and
requires the Host process to stop cleanly. The trace also validates identity-scoped metadata
events that may arrive between lifecycle records without treating them as exit evidence; unknown
events and malformed metadata remain failures. `test:protocol` runs protocol conformance alone;
`test:surface-fixtures` regenerates and byte-compares six Host-owned native fixtures in a
temporary directory. The primary/alternate OBTF pair comes from one Ghostty terminal and Projection
across a real alternate-screen transition. A separate Ghostty terminal replays the rich primary
corpus, adds DECSCA protected and unprotected sentinels, and reaches the render-detail OBRW fixture
only through `row_encoding.encode` and `projection_buffer.encodeRenderSnapshot`. A third terminal
at 8x16-pixel cells produces three sequential OBTF frames from a direct Kitty transmission and
placement, a scroll by one row, and a delete-all: a resource snapshot, a placement-only delta, and
an empty resource snapshot. `schemas/terminal` owns the tracked bytes; `@orchbee/terminal` owns
the exact strict-view, trusted-view, and packed-store semantic oracle, and the native Workbench
Client consumes the Kitty sequence through its projection and TUI renderers. This evidence covers the deterministic native
projection mapping, not PTY delivery, history anchoring, or authorization of another trust path.
After an intentional reviewed corpus or encoder change, run
`pnpm --filter @orchbee/terminal-host surface-fixtures:generate` and review all producer and
consumer assertions. `test:cross` compiles the complete test graph, including the
black-box runner, for Linux, FreeBSD, macOS, and Windows; cross-compilation is not runtime evidence
for those platforms. Repository CI runs the package `test` command, and therefore the external Host
trace, natively on Linux, macOS, and Windows. FreeBSD remains compile-only evidence and is not
reported as native PTY or IPC conformance.

The cross-target runner builds one target at a time with `-j2`, bounding concurrent Zig build
jobs to avoid multiplying the memory cost of the large Ghostty test roots across platforms.
It uses the repository check runner to report per-target durations and failure logs, and stops
before starting another target after a failure.

The Windows service focus test builds a native console child with the same target toolchain and
enables VT input to observe the exact focus-report bytes through ConPTY. Its bounded read and
explicit stream terminator verify the complete O/I/O interval; cooked console input can discard
focus reports and is not this byte-stream oracle. Native projection/selection tests allow the
scheduler's separate startup metadata and application-feedback batches before checking their
original exact event, cancellation, and export assertions.

On native Windows, the regular `zig build test` gate also runs `test-conpty-resize`. Its console
fixture writes history at 80×24, observes each resized window through
`GetConsoleScreenBufferInfo`, and continues output after grow, shrink, and regrow transitions. The
runner downloads and verifies the declared ConPTY archive, places its DLL and `OpenConsole.exe`
beside a copied test executable, and requires that executable to confirm bundle admission before
creating the PTY. The same native path requires an exact private-APC correlation payload to reach
the Host application-signal queue. A deterministic engine check pauses an attachment resize after
the platform effect and proves a concurrent cursor query cannot produce a reply until the new
Ghostty geometry commits. Existing history-generation and selection-reflow tests remain the
authority for retained selection semantics.
The same bundled-runtime suite launches Windows PowerShell and, when installed in its standard
location, PowerShell 7 without user profiles. It requires the initial cursor and typed draft to
stay immediately after the prompt, including after a geometry change; semantic reader markers
must not insert a fresh line.
It also runs the prompt-gate witness, which the engine suite repeats on system ConHost: cmd and
managed PowerShell must admit a prompt line only at an idle prompt, as the
[runtime model](docs/runtime-model.md#prompt-gated-input) describes.
Windows preserves prompt cells during resize by default; RIS and ResetTerminal restore that
default, while explicit OSC 133 redraw options remain authoritative until reset.

On native Windows x64, `zig build test-conpty-orchbee-pointer` runs a controlled pointer-admission
witness against the same manifest-verified ConPTY bundle and the pinned Ghostty parser. A copied
Orchbee Rust test binary enters through its inherited console, native reader, input decoder and
terminal-mode guard. The Host injects semantic button-free motion: button-event tracking must emit
nothing, an ordered reset report for mode 1003 before the DA1 sentinel admits any-motion tracking,
and the same semantic motion must then arrive as a typed no-button mouse event. Before that global
probe, the child also requests the scoped menu policy (`1002h`, then `1003h`) and receives semantic
motion through its inherited reader without a capability reply; returning to button-only suppresses
idle motion again. Full pointer release
must suppress another motion, and child exit must restore the original native console modes,
primary screen and cursor. This is evidence for the pinned Windows x64 harness. It does not prove
the full UI input dispatcher, physical mouse records, another terminal emulator's query behavior,
palette or font quality, or interactive latency.

A seeded program-output fuzz pass feeds random bytes, invalid UTF-8, CSI, OSC, DCS, and APC
sequences with extreme or missing parameters, Kitty graphics and animation commands, and sequences
up to 70,000 bytes through one terminal's reader commit with a real PTY, with attachment resizes and
strictly validated projection frames in between. Each batch must commit or fail only that terminal.
`zig build test` runs it in Debug for two reader batches of at most 16 KiB on each of three fixed
seeds, under Ghostty's slow integrity checks. Volume belongs to the release build mode: the first
command runs 300 batches per fixed seed, and the second runs one seed for as long as asked. A
failing pass prints the build mode, seed and batch count that reproduce it. The release commands
also resize a terminal after a 1,000-line hyperlinked listing, which Debug skips because Ghostty's
integrity checks make it outlast the per-test bound. A long run can still stop at an open Ghostty
check that the
[runtime model](docs/runtime-model.md#pinned-ghostty-checks-that-program-output-reaches) lists with
its input and proposed upstream fix.

```sh
(cd apps/terminal-host && zig build test-output-fuzz -Doptimize=ReleaseSafe)
(cd apps/terminal-host && zig build test-output-fuzz -Doptimize=ReleaseSafe -Doutput-fuzz-seed=<decimal u64> -Doutput-fuzz-batches=100000)
```

The real PTY reader drains the PTY and discards what it reads, so only the pass commits output and
it stays seeded; committing real PTY reads, Worker IPC, and history requests are outside it.

On Windows x64, `test` also moves terminals running real probe programs between two processes of
the built Host; `test-handover-black-box` runs those moves alone. With `-Dhandover-pause=true`, in
the release build mode, they also measure the pause of a move, from the quiesce request to the
claim's answer, during a flood and at up to 100 MB of history:

```sh
(cd apps/terminal-host && zig build test-handover-black-box -Doptimize=ReleaseSafe -Dhandover-pause=true)
```

`format:check` also enforces the package boundary rule that every hand-written production Zig file
under `src/` stays at or below 500 physical lines. Scenario catalogs under `__tests__/` and
`*_test.zig` files are exempt.

The narrower POSIX endpoint-security evidence can be run without the complete Host suite:

```sh
(cd apps/terminal-host && zig build test-cli)
(cd apps/terminal-host && zig build test-platform -Dplatform-test-filter="Windows executable separator")
(cd apps/terminal-host && zig build test-transport)
(cd apps/terminal-host && zig build test-transport-compile -Dtarget=x86_64-linux-gnu)
(cd apps/terminal-host && zig build test-transport-compile -Dtarget=x86_64-freebsd)
```

The native macOS run exercises real libc ACL inheritance and `getpeereid`; the cross-target steps compile the Linux `SO_PEERCRED` and FreeBSD `getpeereid` branches but are not runtime evidence for those systems.

`test:tla` checks the Host's delivery, handover and process-identity models through the shared pinned runner; like every TLA+ model, they run only when they change ([TLA+ models](../../docs/VERIFICATION.md#tla-models)). Registry, lifecycle, shutdown, request outcomes, graphics, input and history workflows use their native unit/property/integration suites. The [runtime evidence mapping](docs/runtime-model.md#required-correctness-evidence) names the claims, concrete witnesses and limits. These implementation traces do not provide the retired models’ exhaustive interleaving assurance.

The focused throughput harness runs through the real PTY:

```sh
pnpm --filter @orchbee/terminal-host benchmark -- \
  --bytes 67108864 --columns 120 --rows 40 --mode no-demand

pnpm --filter @orchbee/terminal-host benchmark -- \
  --bytes 67108864 --columns 120 --rows 40 --mode active

pnpm --filter @orchbee/terminal-host benchmark -- \
  --file /absolute/path/to/output.txt \
  --columns 113 --rows 38 \
  --cell-pixel-width 18 --cell-pixel-height 36 \
  --mode active
```

The file-fixture mode runs the repository's fixed workload as `time -p cat -n`, resolving both utilities through the child's effective `PATH` rather than fixed FHS paths. A maintained POSIX environment needs `time` and `cat` reachable on `PATH`, and the benchmark reports a clear error otherwise.

`ORCHBEE_TERMINAL_HOST_TRACE=1` enables bounded interaction timing records for controlled benchmark runs. It is a test diagnostic, not product telemetry.

Build output remains in ignored `.zig-cache/` and `zig-out/` directories.

## Native composition boundary

`src/main.zig` is the executable composition root. `src/terminal_host.zig` is the narrow private
facade used by that executable. Each domain test graph imports its owning named module directly; the
facade does not re-export internals for tests. The build graph is the visibility authority: no other
workspace imports these Zig source files.

Source modules should follow the semantic owners in the runtime contract: local IPC transports records, the native protocol adapter translates records, the Host registry owns terminal membership, each retained terminal record binds one semantic session to its deferred launch preparation or started engine, each session owns its lifecycle, and each broker session owns its attachments. A file split is useful only when it makes one of those ownership boundaries clearer.

The package-local [module boundary contract](docs/module-boundaries.md) maps those owners to source
directories, named Zig modules, allowed imports, and test placement.

## Programmatic key encoding checks

Run `zig build test-input-encoding` for the focused legacy/Kitty semantic-key regression. Host derives encoding from the current terminal mode. Legacy Super character presses use the existing CSI-u encoder to preserve the chord, without changing negotiated mode or reporting legacy releases. Printable Shift text and full-report Kitty identity remain distinct inputs; the Worker send adapter owns logical character normalization. Without a negotiated Kitty mode or modifyOtherKeys mode 2, Ctrl+letter sends that letter's C0 control whatever Shift does, Ctrl+[ sends ESC, and Alt prefixes either with ESC, as xterm does; on macOS, Option counts as Alt only when the option-as-Alt flag is set, and other Option chords stay with the pinned Ghostty encoder. A Ctrl chord whose character names no C0 control, such as Ctrl+Plus, then sends nothing, as in VS Code's terminal: only a program that negotiated a protocol can read the CSI u sequence that carries it.

## Read-only PNG image service

`DecodeGraphicsPng` resolves the requesting connection’s readable attachment and reuses the existing Wuffs PNG decoder without terminal input or terminal graphics mutation. It reserves bounded outgoing capacity, validates the complete image and returns correlated RGBA pixels with the actual terminal identity. Invalid PNG, mismatched dimensions and foreign attachments return typed failures. Input is at most 16 MiB, decoded pixels at most 32 MiB, and dimensions at most 4096 on either axis.

`zig build test-graphics` exercises the PNG service, attachment authorization, terminal text preservation and existing direct graphics projections. Windows service fixtures create and release their own ConPTY process and runtime; they do not open a Desktop window.
