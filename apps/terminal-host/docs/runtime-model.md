# Terminal Host Runtime Contract and Correctness Model

On Windows, absolute `.cmd`/`.bat` selections use the system directory’s `cmd.exe` with `/e:ON /v:OFF /d /c`. The private command-line adapter distinguishes script quoting from ordinary executable argv, protects percent literals and metacharacters, and rejects NUL/CR/LF parameters and encoded lines above 8191 bytes before creating a PTY. Canonical verbatim drive/UNC paths are converted only when component meaning is preserved; device paths, relative script paths and ambiguous verbatim components are refused. The script remains responsible for its own parameter expansion. Neither `ComSpec` nor `PATH` can replace the command processor. The same suspended launch, Job containment, exit observation and cleanup own the script and descendants; no wrapper supervisor is introduced.

A Windows launch's `currentDirectory` reaches the child through the same conversion: a canonical verbatim spelling, such as a plugin root, becomes the ordinary spelling when that names the same directory and fits the `MAX_PATH` current-directory limit, because the child inherits the spelling and `cmd.exe` refuses a verbatim directory as a UNC path. A spelling that cannot be shortened faithfully is passed unchanged. Relative executables resolve against the converted directory.

## Prompt-preserving clear

The required Boolean `preservePrompt` on `ClearTerminal` selects the operation. `preservePrompt: true` preserves the complete soft-wrapped cursor line on the primary screen, erases earlier history and other output, clears selection/images and restores the active viewport. Alternate screens fail with `terminal-clear-alternate-screen` before mutation. Explicit false selects erase/home semantics; ResetTerminal never accepts this field. The same runtime lock owns mutation and one generation/revision advance, preserving modes and metadata. Input-capable attachment authorization is required; no resize lease or synthetic child bytes are used.

On Windows the bundled ConPTY keeps its own screen buffer and positions later output, such as a shell's echo of the next typed command, by that buffer's coordinates. Under the same lock the clear therefore first queues `ConptyClearPseudoConsole` with `keepCursorRow` for the terminal's [signal sender](#conpty-signals), which leaves only the cursor row at the top of ConPTY's buffer with the cursor's column, and the Host then preserves exactly that row instead of the whole soft-wrapped line, so both screens agree. Without the signal the next typed line lands where the old prompt was. The system ConHost has no such signal: a Host without the bundle keeps the whole line and ConPTY's buffer is left as it was, as it is when the sender refuses the clear. POSIX PTYs keep no buffer, so nothing is signalled there.

## ConPTY signals

A Host never resizes, clears, or signals a pseudoconsole under a lock its reader takes, and no Host thread waits for a console to take a signal. ConPTY writes each resize and clear into a 4 KiB signal pipe, and OpenConsole reads that pipe only while it can take its console lock, which it cannot while its output is unread; Host handover prototype 1 measured that the 684th resize then blocks its writer until the output is read. A blocked signal under a lock the reader takes therefore stops that reader for good, and on the dispatch thread it stops every terminal of the Host.

On Windows each pseudoconsole has one signal sender thread, the only thread that calls ConPTY's resize or clear. A resize or clear only queues for it and returns; its lock is never held across a ConPTY call. A queued size the sender has not taken yet is replaced by the newer one, and a clear keeps its place between the size before it and the size after it, so a stalled console holds what its pipe accepted, the one write blocked in it, and at most one queued size, one clear, and one more size. A clear already waiting with a size behind it refuses another clear, which then reports that nothing was signalled. A failed signal write fails every later resize of that terminal, so the engine fences it at its next resize. Close stops new signals, cancels a write blocked in the pipe with `CancelSynchronousIo`, joins the sender, and only then calls `ClosePseudoConsole`; a concurrent close returns once that close has. The reader's own lock guards only its read bookkeeping. On POSIX a resize is a `TIOCSWINSZ` ioctl that does not wait for the program and takes no reader lock, so it needs no sender.

`src/engine/__tests__/conpty_signal_stall_test.zig` runs on system ConHost in the engine suite and on the pinned bundle in the bundled-ConPTY suite. A program floods output that nobody reads; the test then sends 2,000 resizes and a clear, closes the pseudoconsole while a signal write is blocked, and lets the reader read to the end, each step within a deadline.

## Earlier output before a restored child

`StageTerminalOutput` stores at most 1 MiB of earlier output in one slot on the requesting
connection's Host aggregate, admitted by `engine/output_seed.zig` (UTF-8 text, CR, LF and SGR
only). The next `CreateTerminal` on that connection takes the slot under the same aggregate lock
whether or not its creation id matches, so staged bytes never outlive one creation attempt; a
replayed creation frees them unused. A matching creation applies them to the canonical stream
before the child or its worker exists, then resets style and ends the last line. A POSIX PTY keeps
no screen of its own, so there the seed stays in view and the child writes below it. A Windows
console starts on a [blank screen of its own](#windows-console-screen), so there the drawn rows
scroll into history with `ESC [ 22 J` and the cursor homes, and the seed is one scroll away. Nothing
reaches the PTY. The slot is freed with the aggregate.

## Windows console screen

A Windows console, the bundled ConPTY and the system ConHost alike, keeps a screen of its own and
places a line edit, an absolute move and its own redraw by the rows of that screen, so the canonical
screen must hold the same rows. The console has no history: a row that left its screen never comes
back, a taller screen gains blank rows at the bottom, and a line whose start scrolled away reflows as
the rows left of it. Ghostty instead pulls rows out of history onto a taller or reflowed screen.
On Windows `engine/runtime/terminal_resize.zig` therefore returns those rows to history within the
same resize, for a resize a program asks for as well. While the alternate screen shows, the console
leaves its main screen alone and resizes it once on the way back, so the place where that screen
starts is kept from the first resize behind the alternate screen until the main one shows again. A
POSIX resize keeps what Ghostty does.

## Status and authority

This document is the authoritative runtime model for `terminal-host`. The accepted contract is
stable enough to govern implementation and review, while the application remains experimentally
versioned. Acceptance of the model does not by itself claim that the current implementation
conforms to every invariant; conformance requires the evidence defined below.

Authority is divided deliberately:

| Concern                                                                                 | Authority                                                                        |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Host runtime ownership, lifecycle, delivery, retry, and concurrency semantics           | This document                                                                    |
| Operator-facing purpose, launcher usage, and development commands                       | `../README.md`                                                                   |
| Transport records, message schemas, codecs, format versions, and protocol safety limits | [`@orchbee/terminal-protocol`](../../../schemas/terminal/references/protocol.md) |
| Product topology, recovery policy, update policy, rendering, and platform effects       | Desktop                                                                          |
| Platform process, PTY, and endpoint behavior                                            | The owning native adapter plus its native tests                                  |

An implementation comment, source layout description, or protocol codec must not define a second
version of a fact owned here.

## Windows executable spelling

The Windows process adapter synthesizes `argv[0]` from the selected executable with backslash
separators. This prevents `cmd.exe` from interpreting forward slashes in its own executable path
as switches. Application-name candidate selection and the retained launch fingerprint keep their
original values; the adapter performs no additional lookup or fallback. Every supplied argument
in `argv[1..]` retains its original bytes and existing Windows quoting. No other platform changes.
The spelling conversion uses the spawn arena and finishes before PTY/process acquisition.

The native witness starts real ConPTY commands with backslash, forward-slash and mixed executable
spellings, requires literal slash-bearing output and exit code 37, and bounds the wait for Job
containment. The test owns and settles its Job and reader on success and failure. This establishes
process-adapter behavior, not full CLI/cohort acceptance or UNC/long-directory support.

## Terminal process queries

A read-capable attachment may request a fresh process sample for its exact retained terminal. The engine owns the process resources; brokers never inspect arbitrary PIDs, infer ownership from hooks, or substitute initial launch parameters for current facts. The query does not mutate terminal state, input, focus, or lifecycle. A disconnected attachment, deferred terminal, unavailable platform, exhausted bound, or OS query failure has an explicit failure result; it is never an empty successful sample.

Each sample is read on a thread of its own, because a call about another process returns only when that process, or a busy computer, lets it: single samples have taken ten seconds. The dispatch thread, which serves every terminal, waits for the read for at most 250 ms and then answers `process-sample-unavailable`. The read goes on alone with what it owns, so its terminal may end or move meanwhile, and until it has finished, that terminal's further samples fail at once.

On Windows, the engine enumerates only its retained Job Object (at most 256 processes) within a 250 ms budget, opens each candidate with limited query rights, and verifies membership on the opened handle before observing it. PID plus creation time identifies an observation, and every row carries both. The sample keeps these invariants:

- **No hidden member.** A member that denies limited query rights is an opaque row: no image, command line, or directory, and console `unknown`. Its creation time and parent come from one system process snapshot taken only for such members; the snapshot is read for those PIDs alone and discarded. A second Job enumeration then confirms each opaque PID is still a member, so a recycled PID never inherits a published identity.
- **Churn is not failure.** A member that exits between enumeration and reading is omitted because it is no longer a member; a process that joins later appears in the next sample. Job accounting can still count a member whose exit is under way after the Job's process list has dropped it, so the list, not the count, is the membership and that lag is not over-capacity. Membership change never fails the sample.
- **Anchor liveness.** Because every row, opaque or readable, carries PID and creation time, a consumer's anchor is live exactly when a row matches both.
- **Limited rights first.** Image, creation time, parent, command line (`ProcessCommandLineInformation`), and console come from `PROCESS_QUERY_LIMITED_INFORMATION`. Only the current directory, and the command line where the limited query is unavailable, read process memory; a denied read leaves that field absent. The engine never enables privileges.
- **Image.** The image is the path Windows recorded when the process started, with its drive letter, so a program whose updater renames its file keeps its name. The present name comes from the file system, and that call can wait while other processes start from the same file, long enough to exceed the budget in every sample of a terminal full of `bash.exe`. Only a file on a device without a drive letter, such as a network share, is asked for that way.
- **Console attachment.** Each readable row compares its console host with the live root's: `attached` when equal, `detached` for another console or a GUI-subsystem program (which reports its creator rather than a console host), `none` for a console program started without a console, and `unknown` when unobservable or after root exit. A console program reports its creator until its console connection completes, so a just-started member can briefly read `detached`.

On macOS and Linux, the members are the processes in the session the root leads, which is the domain the Host already signals and drains. A member that calls `setsid` leaves it, as a process that breaks away from a Windows Job does. The controlling terminal and the foreground process group do not define membership. The session identifier names this session only while the root is retained. The read holds no identity fence, which signals and the reaping would wait for, so a sample whose root was released by its end, like one after the release, keeps `rootPid` and lists no rows. The same 256-row bound and 250 ms budget apply, and the sample keeps these invariants:

- **Instance binding.** Candidates come from a PID scan prefiltered by `getsid`; any error other than an exited PID fails the sample. Linux reads every fact through one `/proc/<pid>` directory descriptor, which stays bound to that process. macOS reads the start time before and after the other facts. A member whose start time, session, or liveness changes between the first and last read is omitted, so a recycled PID never inherits a row. Zombies are omitted, including an exited root that is not yet reaped. A `/proc` mounted for another PID namespace fails the sample.
- **Identity.** Creation time is the kernel start time on the Windows FILETIME scale. macOS records microseconds, so the value is exact. Linux records clock ticks since boot (usually 10 ms). The wall-clock boot time comes from paired realtime and boottime clock reads, each of which falls slightly short of it. The Host keeps it 1 ms below the reading that set it, for the Host's life, and replaces it only when the wall clock steps. One process therefore keeps one creation time across samples, and a creation time is never later than the real start; it can be up to about 11 ms earlier.
- **No hidden member.** On Linux, `stat` gives identity, parent, terminal, and state. A member whose `stat` cannot be read, as under `hidepid`, fails the sample. A member that withholds its executable link, such as a setuid program, is an opaque row. A member that `hidepid=2` hides from the scan cannot be listed. On macOS, `kinfo_proc` and `proc_pidpath` work for any user's process. Arguments (`KERN_PROCARGS2`) and the directory need the member's own user and are otherwise absent. A member whose program file was removed is named by the absolute exec path `KERN_PROCARGS2` keeps; a relative or unreadable exec path leaves it an opaque row.
- **Text.** Image and directory are UTF-8 paths. The command line is the argument vector, each argument quoted as Python `shlex.quote` quotes it, joined by single spaces, so a POSIX word splitter recovers the exact arguments. Trailing NUL padding from a rewritten process title is dropped, which also drops a trailing empty argument. A program that execs between the two image reads keeps its later image and loses its arguments. Linux drops the ` (deleted)` mark from an image whose file was replaced or removed and reports a deleted directory as absent. Invalid UTF-8 and text over the 4096-unit bound are absent, never truncated.
- **Console and parent.** While the root is live, a row is `attached` when its controlling terminal is the root's terminal and `none` without a controlling terminal. A session shares one terminal, so `detached` is not expected. When the root exits, the kernel detaches the terminal from every member, so every row is `unknown`, as on Windows after root exit. The parent is the current parent, so an orphan reports the process that adopted it, not its creator.

The POSIX sampler uses no entitlement, private API, or subprocess. FreeBSD returns unsupported.

A request that sets `includeLaunchKind` also receives the launch kind the Host recorded when it started the root (see [prompt-gated input](#prompt-gated-input)); the kind comes from the launch record, never from the sampled command line. One that sets `includeResumeEvidence` receives the [resume reports](#program-resume) of the sampled processes and the terminal's [times of Enter](#times-of-enter).

On Windows, handles belong to the query, pin each process until the sample is published, and are closed on every path. The retained root process handle supplies the launch PID even after root exit. No persistent process cache is introduced.

Each process exposes PID, nullable parent PID, creation time, and nullable image path, command line, and current directory. UTF-16 strings are bounded to 4096 code units each and decoded strictly. Missing access, unsupported remote layout, invalid text, or a changing remote descriptor yields an absent optional field. Remote process parameters are untrusted diagnostic data, never commands to run or authority. Native and WOW64 parameter layouts are isolated in the Windows adapter; unavailable layouts fail closed. The total encoded reply obeys the existing 64 KiB control bound without truncating membership. A reply that would exceed it keeps every row, with its PID, parent, creation time, console and image, and writes rows' command line and current directory as absent until it fits, farthest from the root first: a row whose parent chain does not reach the root, then a longer chain before a shorter one, then a newer process before an older one. An Agent near the root keeps its text while the shells of a nested session it started give theirs up. An absent field therefore means unreadable or left out for the bound, and a reply that exceeds the bound even without these fields fails. A monotonic 250 ms sampling budget is checked between process observations; a kernel call that does not return holds only the read's own thread.

The response is a sequential observation, not an atomic process-tree snapshot, foreground group, or input-delivery guarantee. Equal membership before and after cannot detect a process born and exited entirely between samples. Windows has no POSIX foreground process group, and the POSIX sample does not report one; higher-level Agent detection must state its inference and reject missing or ambiguous evidence.

The principal operation is `sampleProcesses(allocator) -> owned sample | unavailable | changed | limit | unsupported`. The Host resolves read authority before entering it and releases the sample after response encoding. The actual consumers are `panel process-info` and subsequent Agent launch/input readiness guards through the existing Server/Worker viewer route. Verification covers empty and multi-process Jobs, escaped/unrelated PIDs, PID identity, nullable fields, remote descriptor bounds, query failures, changed membership, over-capacity, allocation cleanup, denied attachments, and an actual Windows shell/child lifecycle. On macOS and Linux it covers argument quoting, FILETIME conversion, fact decoding, and an actual shell session with nested and background members, another session, a member exit, and identity release. No query proves that an Agent has rendered an interactive prompt.

## Process table

The [processes and ports](../../../schemas/terminal/references/protocol.md#processes-and-ports) of
every terminal of the Host come from one sample of the whole computer, apart from the
[process queries](#terminal-process-queries) of one terminal: a list of all of them would run that
query dozens of times, and only one look at the computer's sockets says who has a port.

- **No terminal waits.** A sampler thread of its own reads for at most ten seconds after the last
  request. A request is answered from the latest finished sample, and the engine only lends the
  sampler what contains each terminal's processes: a duplicated Job handle on Windows, the session
  its root leads on macOS and Linux.
- **Programs that left the session.** An Agent's background command calls `setsid`, so the kernel no
  longer says which terminal it came from. On macOS and Linux a program outside every session is
  listed under the `ORCHBEE_TERMINAL_ID` its environment holds. The Host does not judge that
  identity, which may be a terminal of another Host or Session; the reader knows its own. Windows
  needs none of this: its Jobs keep such a program.
- **Commands of Codex.** Codex runs the commands of all its windows in one background server. On
  macOS and Linux that server keeps the environment of the terminal it was first started in, which may
  have closed since, and on Windows it can only run outside every terminal. A command of it is listed
  under the terminal whose window runs in the deepest folder that holds the command's own. It is known
  by the server above it, or by the `CODEX_SESSION_ID` it inherited once what started it is gone. One
  that a window outside the Host's terminals may have asked for goes to no terminal; one in no
  window's folder goes by its environment like any other program that left its session.
- **Names are read once.** Image and command line cost more than everything else together, so a
  sample takes them again only for a process it has not listed before or that ran `exec`.
- **Ending confirms on the process.** Windows compares the creation time on the handle it terminates,
  and Linux on the pidfd it signals. macOS has no such handle: the Host compares the start time and
  signals at once, which leaves the time between two system calls in which the identifier would have
  to be freed and given out again.
- **Outside programs have no way to end.** A request to end names a terminal or an inherited
  identity, and a process that belongs to neither is `foreign`. Nothing of the system ties a command
  of Codex to its terminal, so there a kept sample that lists it decides.

FreeBSD has no process table, and its Hosts do not offer the capability.

## Purpose

Terminal Host is Orchbee's local authoritative terminal-execution service. For one active trusted
local broker per endpoint, it owns:

- retained terminal identities and their lifecycle;
- each terminal's PTY and process tree;
- the canonical Ghostty terminal state;
- terminal configuration and ordered input admission;
- attachment-scoped projection, history, selection, and export state; and
- the private local endpoint through which the active broker accesses those capabilities.

The Host exists so that terminal truth and terminal resources do not move into Electron, a
renderer, or a product-layout model. A broker disconnect or restart destroys connection-scoped
capabilities but does not dispose retained terminals.

## Boundary and non-goals

One endpoint admits at most one active broker session. Every connection to it opens with one
`OBHS` frame of the [connection handshake](../../../schemas/connection/README.md) before any OBTP
byte: only an admitted `worker-host` offer continues as the broker session, and a control request
gets one reply and closes. While the broker session runs, at most four further control connections
are served concurrently; they carry no attachment, terminal, or broker authority. An accepted
connection has 2 s to send its frame, on the dispatch thread and on every control lane alike; how
long the Host had been waiting for a connection never shortens that deadline. The endpoint's
operating-system ownership checks define the trust boundary: processes running as the same
effective user are in the same trust domain. The endpoint identifier is not a secret, and the Host
does not authenticate one same-user application against another. This is a single-user local
service, not a multi-tenant isolation boundary.

The Host does not own:

- Project, Workspace, Workbench, Tab, Panel, agent, or product-session models;
- concurrent independent brokers, same-user application isolation, or authorization policy;
- TCP, HTTP, WebSocket, TLS, remote authentication, or remote sharing services;
- product recovery choices, update timing, UI, rendering, platform clipboard contents or effects,
  external navigation, or localized product copy;
- search queries or match ranking; clients search bounded text-detail rows;
- durable PTY migration, operating-system crash continuity, or the recovery of a terminal that no
  [Keeper](#keeper) holds from a lost Host; or
- a reusable native library API for another workspace.

Desktop may reconnect to a surviving Host process. If the operating system crashes, or a Host whose
terminals no Keeper holds, the contract does not promise that its PTYs or terminal processes can be
recovered.

The current Desktop adapter remains one broker implementation. The unshipped Rust Worker is an
additive implementation of the same single-broker role: only after Server admission, it performs
same-user authentication, the `worker-host` offer, and the exact-version OBTP Hello, retains the
accepted Host epoch and negotiated limits, and couples Server and Host connection liveness. This
connection-only slice sends no terminal command, creates no PTY, and adds neither launch authority
nor a concurrent broker session.

The owned process tree is the operating-system containment domain established at launch: the
dedicated session on Linux and macOS, the retained direct-child process-reaper subtree on FreeBSD,
or the Windows kill-on-close Job. Containment must observe that domain as having no live members
before cleanup is committed. On Linux and macOS, a same-user child that deliberately escapes the
POSIX session also escapes this contract; preventing hostile same-user code from detaching is not
part of the accepted trust boundary. FreeBSD containment follows the reaper subtree rather than
session membership.

On Windows, the Job keeps every descendant and kill-on-close while the Terminal runs, so process
samples, Agent identity and the foreground query still observe the whole tree. The containment domain is
the Job members that hold the Terminal console: the root, every member whose console reads
`attached`, and every member whose console is `unknown`, opaque members included. Members that read
`detached` (another console or a GUI-subsystem program) or `none` are outside it, as is a GUI child
started by a console holder. The Terminal console is the live root's console host, learned once
the root has connected and pinned by a process handle, so its PID cannot name another console after
the root exits or the pseudoconsole closes; until it is learned, every member with a console reads
`unknown`. Force termination ends the console holders round by round, waiting at most 250 ms for
each round's exits, and completes at the first round that finds none. A holder that cannot be read
or ended individually, a failed round, or holders that still appear after four rounds fall back to
terminating the whole Job, after which containment again counts every member. Before the last Job
handle closes, the Host clears kill-on-close only when that fallback was never taken and a final
reading finds no holder; the remaining members then outlive the Terminal outside Orchbee ownership.
Any failure keeps kill-on-close, so closing the handle ends every member. A Host that exits without
that release, for example by crashing, still ends every member, GUI programs included.

The runtime's foreground query answers whether something other than the retained shell holds the
terminal. On POSIX, it holds the terminal when another process group owns the PTY foreground; on
Windows, when a kill-on-close Job member other than the retained shell holds the Terminal console,
so a GUI program started from the shell alone does not count. A failed console reading keeps the
Job-wide answer, and a failed platform query is unknown. Only prompt-time recovery reads it, and
an active or unknown answer leaves application mouse and cursor state alone. It never changes
lifecycle, containment, or process ownership.

A Host with retained terminals remains available without a broker. A Host with neither a broker
nor a retained terminal may exit. The `drain` and `exit` control requests end it earlier, as
[Host lifecycle](#host-lifecycle) describes. On Linux and macOS a managed Server sends `exit` to the
Host its exited Worker left, when a Session stop or `exit` must end that Host's terminals; Windows
leaves such a Host running. A wire `ClientId` is diagnostic metadata, not connection
authority; only the current physical broker session grants attachment capabilities.

The protocol is experimental and negotiated as one exact compatible version. The Host does not
carry a compatibility translation layer. While this contract remains experimental, a breaking
wire change may reset the protocol, but its schema, TypeScript and native codecs, all producers and
consumers, conformance fixtures, and affected models must change atomically. Incompatibility closes
only the attempted broker session.

## Semantic ownership

Every mutable fact has one authoritative owner. Derived indexes and scheduler queues are allowed
only when they can be validated against, rebuilt from, or discarded without changing the owned
fact.

| Owner                        | Authoritative facts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HostState`                  | Host epoch and process defaults                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TerminalRegistry`           | Terminal membership, creation-identity binding index, inventory generation, and the stable reference to each retained session                                                                                                                                                                                                                                                                                                                                                                                                        |
| `RetainedTerminal`           | The allocation and one-to-one binding of exactly one `TerminalSession` to either one deferred `RuntimePreparation` or one started `TerminalEngine`; stable retained state never owns neither or both                                                                                                                                                                                                                                                                                                                                 |
| Local IPC connection         | `awaiting_hello`/`active`/`closing`, negotiated protocol limits, transport lifetime, and the physical connection                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `BrokerSession`              | The active connection identifier, diagnostic `ClientId`, and attachment membership                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TerminalSession`            | Terminal identity, lifecycle, committed effective configuration and its revision, committed complete runtime theme with operation/revision identity, immutable initial start geometry after start, and the rebuildable last-synchronized engine observation                                                                                                                                                                                                                                                                          |
| `TerminalEngine`             | PTY/process resources, Ghostty canonical state, content revision, generation, geometry, the terminal-scoped viewport restore target, current and default dynamic colors, color scheme, bell sequence, current progress, the current OSC 7501 program status root record, one bounded pending clipboard-write intent, one bounded FIFO of pending application signals, physical configuration/theme application, input queue, attachment-scoped held-input and focus-claim ledgers, terminal focus aggregate, and failure observation |
| `AttachmentSession`          | Terminal binding, immutable admitted capabilities, current input capability and monotonic capability revision, demand, delivery flights, bell delivery cursor, history anchor, selection, and export progress                                                                                                                                                                                                                                                                                                                        |
| Local IPC                    | Endpoint security, accept/read/write/timeout behavior, and record framing                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Native protocol adapter      | Lossless conversion between transport records and typed Host commands, replies, and events                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `@orchbee/terminal-protocol` | Wire schemas, codecs, message kinds, format versions, and protocol safety limits                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Desktop                      | Product binding, recovery decisions, escalation timing, platform effects, presentation, and updates                                                                                                                                                                                                                                                                                                                                                                                                                                  |

On Windows, Local IPC owns one overlapped listen, one persistent manual-reset
event, one byte of prefetch storage, and at most one overlapped readiness read
per pipe instance. The listen stays armed across accept timeouts, so a client
that connects between two accept waits is accepted by the next one, and
accepting reads nothing. A pipe server can impersonate its client only after
reading from the pipe, and a Rust or native client this repository opens grants
identification level only, so the server reads the client's token user but
never acts as it. The Node observation adapter sets no such flag; the local-ipc
README records that gap.
The connection's first byte arrives through the readiness wait, which keeps it
only if the client runs as the Host's user; the Host writes nothing to a
connection before that check, and a mismatch closes only that connection. Each control lane waits on its own pipe instance until the
dispatch thread stops the lanes, so an idle lane never wakes. From `idle`, a
wait on a checked connection first probes the pipe: queued bytes stay available
for a bulk framed read, while an empty pipe arms exactly one one-byte read and
enters `pending`. The 20-millisecond maintenance timeout leaves that same operation
pending; completion retains its byte and enters `prefetched`, and consuming the
byte returns to `idle`. Disconnect cancels and drains a pending operation before
clearing its state or reusing the pipe, and destruction closes the event only
after that drain, so bytes and completions cannot cross connections.

`platform/output_wake.zig` keeps a frame or urgent event from waiting out that timeout. A committed
PTY reader batch always signals the process-wide wake when it is urgent. The urgent batches are
those that:

- deliver an application signal, a clipboard write, a command completion or sequence change, a
  metadata change, a bell, or a progress change;
- change the screen, its geometry, or its graphics;
- open a cursor-paint hold (the cursor hides) or close one (the cursor shows);
- end a synchronized-output frame (DEC 2026);
- exhaust or overflow a counter (bell, feedback, or mouse input epoch), which fails the batch and
  closes a failure fence.

A batch that fails or is aborted does not commit, so the reader thread returns without signalling
for it.

Any other batch signals only while the scanner has wake-on-output set. With an active projection,
every such batch signals; without one, they are coalesced to an 8-millisecond headless floor, which
is shorter than the 20-millisecond maintenance timeout. The scanner clears wake-on-output while a
projection is throttled, holding for a paint, blocked, or awaiting acknowledgment; restores it
before rechecking revision when demand clears; restores it when a refused or failed frame must be
retried, so the next batch signals at once; and arms `output_wake` for its next due time. A batch
that the flag or the floor suppresses sends no wake, so it waits for the next signalled batch or the
20-millisecond timeout, whichever comes first. On Windows these are an auto-reset event and a
high-resolution waitable timer that the readiness wait includes; on POSIX they are a pipe in the
service's `poll` set and a shorter `poll` timeout. A wake is only a hint: the service loop owns
every delivery decision.

`TerminalEngine` remains one semantic owner, but it is not one implementation file. Its runtime
source is a directory of review units: one private state record, one narrow public handle, and
transaction modules for creation, lifecycle, containment, failure fencing, input admission and
writing, output parsing, terminal control, resize, projection, attachment, and history or
selection interaction. Each transaction module is the only implementation writer for the facts it
owns; a cross-transaction operation names its lock order and invokes the other owner through a
typed operation. Moving the owner into a directory does not create another terminal engine,
another Ghostty state, or another process owner.

The same rule applies to the Host-side owners. `state/` keeps one concrete
`HostCore` while connection, terminal-lifecycle, attachment, and projection
transactions live in separate owner-local files. `runtime_aggregate/` keeps one concrete
`HostRuntimeAggregate` while retained ownership, creation, attachment lifecycle, input admission,
configuration, runtime theme, geometry, terminal control, interaction access, projection,
termination, and maintenance orchestration are separate review units.
`runtime_maintenance/` separates scheduling from immutable runtime-observation conversion.
Their roots preserve the existing namespaces; none of these directories introduces another
registry, broker, retained-terminal map, or cleanup owner.

In particular, terminal state and terminal runtime must not live in independent authoritative maps.
The Host runtime coordinator allocates one `RetainedTerminal` whose adjacent fields are the complete
semantic session and its owned deferred launch preparation or started engine. `TerminalRegistry`
indexes a stable reference to that embedded session; it does not copy the session or maintain a
parallel engine lookup. Runtime access resolves the retained record through that reference, so
registry membership and runtime ownership cannot drift independently. An attachment is owned by its
broker session and refers to one terminal; a terminal must not keep a second authoritative
attachment registry. Terminal-scoped caches derived from active attachment demand are disposable
accelerators, not a second source of attachment truth.

The engine's input cleanup ledger is not an attachment registry: it contains no capability or
terminal binding and cannot authorize an operation. Core input-capable attachment admission creates
its empty slot in the same commit. Detach or input-capability downgrade removes it before Core
removes input authority; an upgrade prepares and commits a fresh empty slot before exposing the
new authority. The ledger owns only the exact key and application-mouse facts and attachment focus
claim accepted for that attachment, the terminal-wide OR aggregate of those claims, and the bounded
repair credit reserved for releasing them. Core projection demand remains the authoritative
visibility fact that gates whether a claim may exist.

`EngineObservation` is likewise not terminal truth. It is a monotonic snapshot copied onto the Host
owner thread at explicit synchronization boundaries so Core can validate delivery and serialize a
coherent inventory summary without reaching through an untyped runtime map. It may be rebuilt from
the engine and must never advance beyond the engine fact it records. The committed configuration is
different: `TerminalSession` owns its protocol-visible value and revision. A native update prepares
all Core preconditions, applies the value to the engine, and then performs an infallible session
commit; failed physical application leaves the committed configuration unchanged. Runtime theme
uses the same ownership direction: `TerminalSession` owns the complete protocol-visible theme
state, while a started engine or deferred `RuntimePreparation` owns its physical application. The
aggregate verifies owner agreement, applies the complete terminal theme, and only then commits the
next operation ID and theme revision infallibly. A rejected or failed effect leaves both owners at
the prior complete state.

The fair background synchronizer may process a bounded subset of retained terminals per poll. A
`ListTerminals` request therefore synchronizes the exact bounded page it will serialize after cursor
validation and before encoding it; one response never mixes an already observed page prefix with an
unsynchronized suffix merely because the global registry is larger than one poll budget.
`ReadTerminalLifecycle` resolves the exact terminal through the Core's identity indexes and
synchronizes just that terminal before reporting its lifecycle. An unrelated membership change
cannot invalidate this read.

Outcome publication has no such window. Every event poll inspects every retained terminal for a
pending outcome, so the next poll publishes the outcome of a terminal that a page read or
terminal-scoped command has already settled, whatever the registry size, and the publication
barrier on its disposal lasts only until that poll. One poll hands off at most 64 outcome notices;
a full batch resumes after its last notice, so the outcomes it left out lead the next poll and none
starves.

### Idle scrollback compression

Pinned Ghostty owns the page representation, opaque compression-activity token, and incremental
compression cursor. `TerminalEngine` owns the last observed Ghostty token, a terminal-mutex-owned
interaction serial, a 250-millisecond monotonic idle deadline, and the latest pending or dormant
scheduling outcome. Every successfully prepared non-empty client input and every committed PTY
reader batch or visible Kitty animation tick advances the interaction serial under the terminal
mutex. Service maintenance owns the disposable fair scan cursor and one process-wide 20-millisecond
opportunity cadence.

Each opportunity selects at most one retained started runtime in round-robin order. It attempts the
terminal mutex without waiting. Lock contention stutters without postponing an existing deadline.
An observed Ghostty-token change starts a fresh 250-millisecond idle interval. An observed
interaction-serial change restarts that interval only while compression is waiting or pending;
complete and unsupported work absorb the observation without waking. A due unchanged token and
serial permit exactly one Ghostty `compress(.incremental)` call. Pending work may continue only on a
later fair opportunity, complete work stays dormant until compression-relevant Ghostty activity,
and delayed polling never catches up in a burst. Unsupported targets become dormant after Ghostty
reports `unsupported`.

Ghostty currently compresses complete cold primary-screen scrollback pages that do not intersect the
editable viewport. Compression retains each virtual mapping and encoded bytes while decommitting the
raw physical backing on supported 64-bit Darwin and Linux targets; test builds simulate that
reclamation, and other production targets perform no compression. This changes storage
representation only: terminal revision, generation, geometry, logical rows, projection, history,
selection, and delivery identities are unchanged. It is broker-independent, so retained terminals
remain eligible, and its page-backing savings are not a whole-process RSS guarantee.

### Composition observation and invariant oracle

The test-only composition observation is a copied projection of owner-provided facts, not another
semantic owner. Core and Engine expose narrow testing observations from their own state, while the
Service assembles them with connection and retained-runtime membership. Engine facts are copied
under the canonical projection, terminal, then input lock order; the observation owns no mutable
domain state and cannot authorize or commit an operation.

The composition oracle first runs the Core and Engine owner-local invariant oracles, then checks
cross-owner relationships. Retained runtime membership is one-to-one with Core terminal membership;
the active connection agrees with the Core broker; committed configuration and terminal theme
agree exactly; Core's observed revision never leads the Engine, geometry agrees whenever the
revisions are equal, and a settled terminal has an exact revision match. Each attachment retains a
positive capability revision and its immutable admitted read/resize value; current input capability
agrees with Engine input-ledger membership. Every Engine focus claim belongs to an input-capable
attachment whose Core projection demand is active, and the Engine terminal-focus aggregate agrees
with whether that claim set is empty. History-ledger membership and projection cursors likewise
agree with their owners and never lead the Engine generation or revision. Explicit model-only
fixtures may omit a native runtime, but cannot own or imitate runtime facts.

Service tests invoke this oracle after shared successful request and poll boundaries. Stateful,
generated, replayed, and fault-injected traces must also invoke it after every stable action or
injected failure.

## Core data model

The following pseudo-Zig describes semantic shape, not public source names:

```zig
const HostState = struct {
    epoch: HostEpoch,
    defaults: TerminalDefaults,
    terminals: TerminalRegistry,
    broker: ?BrokerSession,
};

const ConnectionState = union(enum) {
    awaiting_hello,
    active: struct {
        connection_id: BrokerSessionId,
        limits: NegotiatedLimits,
    },
    closing,
};

const TerminalRegistry = struct {
    // Each value is a stable reference to RetainedTerminal.session.
    by_id: Map(TerminalId, *TerminalSession),
    creation_index: Map(CreationId, CreationBinding),
    inventory_generation: InventoryGeneration,
};

const RetainedTerminal = struct {
    session: TerminalSession,
    runtime: union(enum) {
        awaiting_start: RuntimePreparation,
        started: TerminalEngine,
    },
};

const TerminalSession = struct {
    id: TerminalId,
    lifecycle: TerminalLifecycle,
    environment_overlay_digest: EnvironmentOverlayDigest,
    configuration: CommittedTerminalConfiguration,
    theme: TerminalThemeState,
    start_geometry: ?TerminalGeometry,
    observed_engine: ?EngineObservation, // derived, rebuildable after start
};

const BrokerSession = struct {
    id: BrokerSessionId,
    client_id: ClientId,
    attachments: Map(AttachmentId, AttachmentSession),
};

const AttachmentSession = struct {
    terminal_id: TerminalId,
    admitted_capabilities: AttachmentCapabilities,
    capabilities: AttachmentCapabilities,
    capability_revision: CapabilityRevision,
    bell_cursor: DeliverySequence,
    projection: ProjectionState,
    interaction: InteractionState,
};
```

Identifiers for hosts, brokers, terminals, creations, attachments, theme operations, requests,
revisions, and delivery sequences are distinct types. Conversion at a wire boundary is explicit.
Zero or a missing value is not silently reinterpreted as another state.

The production `RetainedTerminal` has no unowned or empty runtime variant. An immediate creation
constructs its native engine, through the [creation pipeline](#terminal-creation-pipeline), before
committing the embedded session. A deferred creation instead
deep-copies and owns its complete prepared launch without constructing a child, PTY, Ghostty state,
or geometry, then commits the embedded `awaiting_start` session, launch-baseline theme state, and
both identity indexes in one allocation-free step. A theme transaction admitted before start
updates that owned preparation and the adjacent session together. `StartTerminal` constructs the
engine from the latest owned preparation at the request's exact geometry, releases the preparation,
and commits `running` plus the same initial geometry. A failed start retains the preparation and the
unchanged `awaiting_start` session for a safe retry. Disposal or Host shutdown removes the stable
session reference before destroying the preparation or engine and the complete retained record.

The durable launch fingerprint and the volatile environment-overlay digest are deliberately
separate. The overlay is target-normalized and order-independent, and only its digest is retained
with the exact creation generation; its values exist only while preparing and owning the runtime
process environment and are never inventory or diagnostic data. A non-empty create replay must
match the retained digest. An empty replay is a wildcard only for an already retained creation, so
Desktop can validate durable recovery identity without reconstructing a retired capability; an
absent creation with an empty overlay simply creates a runtime with no overlay.

Deterministic Core tests allocate pure
standalone sessions through a test-build-only storage harness; they do not add a model runtime
variant to `TerminalSession`, production code, or wire-visible state.

### Terminal creation pipeline

A creation that spawns, a `CreateTerminal` with geometry or a `StartTerminal`, builds its child,
PTY, and Ghostty state on a `terminal-creation` thread, so a slow spawn never holds the dispatch
thread. It passes three stages:

1. **Admit**, on the dispatch thread: the request is prepared and checked as before, the launch it
   was admitted with is taken from its preparation, and its success response and `TerminalStarted`
   are encoded.
2. **Build**, on the creator thread, which holds no Host lock: it constructs the runtime, and with
   it the child. On POSIX nothing the creator holds is held across the fork, and the spawn path
   itself is unchanged.
3. **Commit**, on the dispatch thread once the build returns: the runtime and the session commit in
   one allocation-free step as before, and the encoded records go to the requester. A failed build
   answers `spawn-failed` or `resource-exhausted`, both retryable, and leaves a start's
   `awaiting_start` terminal and prepared launch as they were.

One creation builds at a time, which keeps the capacity checked at admission valid. While it
builds, the dispatch thread keeps serving control lanes, maintenance, events, and every request
that does not depend on it. A request that depends on it is held in arrival order and dispatched
once nothing before it holds it:

- a request that names the terminal being created or started by `terminalId`: start, graceful or
  force termination, disposal, attach, configuration, and theme;
- another creation or start, output staging, and `SetTerminalDefaults`, each of which could change
  what a creation is admitted with.

Attachment-scoped requests cannot name it, because no attachment admits a terminal that is not yet
running. A held request is decided by the terminal's state when the creation ends, through the same
checks every request meets, so no request acts on a half-built terminal, and a later state that
refuses some requests until it is claimed needs no change here. At most 16 requests are held;
while that many wait, the session reads no further request until the creation settles.

A requester that disconnects does not cancel its creation: the build finishes and commits
unanswered, as a start on the dispatch thread used to complete after its requester left, so the
Worker's retry finds the terminal through the creation replay. The requests the session held are
dropped unanswered, like any request of a closed session. Host teardown waits at most 5 s for a
build in progress, before the registry's own teardown. A runtime the build made is committed
unanswered, so the registry's teardown contains it with every other terminal and, while its process
tree stays unconfirmed, keeps it under
[fatal-teardown retained cleanup](#fatal-teardown-retained-cleanup-thdd-001). A failed build
releases only what its creation acquired: for a new terminal, the admitted launch and retained
record; a start's awaiting terminal stays with the registry. A build that has not returned by then
is abandoned with the launch it reads, which is never freed, and teardown fails once every other
terminal is contained, because its child may outlive the Host. An import that adopts a terminal
instead of spawning one joins at the build stage, keeps this commit and teardown contract, and
releases only what the import acquired.

### Terminal lifecycle

```zig
const TerminalLifecycle = union(enum) {
    awaiting_start,
    running: struct {
        termination: TerminationIntent,
    },
    finishing: struct {
        first: union(enum) {
            child_exited: ProcessResult,
            output_closed: OutputClose,
        },
        termination: TerminationIntent,
    },
    containing_failure: struct {
        failure: RuntimeFailure,
        containment: FailureContainment,
    },
    settled: TerminalOutcome,
};

const FailureContainment = union(enum) {
    stopping: struct {
        process: ?ProcessObservation,
    },
    blocked: struct {
        process: ?ProcessObservation,
        cleanup_failure: RuntimeCleanupFailure,
        retry_at_ns: MonotonicTime,
    },
};

const ProcessObservation = union(enum) {
    observed: ProcessResult,
    unavailable: ProcessObservationFailure,
};

const RuntimeCleanupFailure = enum {
    contain_process,
    release_output,
    release_process_identity,
};
const ProcessObservationFailure = enum { observe_process };

const TerminalOutcome = union(enum) {
    exited: struct {
        final_revision: Revision,
        result: ProcessResult,
    },
    failed: struct {
        failure: RuntimeFailure,
        final_revision: Revision,
        process: ProcessObservation,
    },
};

const TerminationIntent = enum {
    none,
    graceful,
    force,
};

const EngineFailure = enum {
    process_observation,
    pty_read,
    pty_write,
    resize,
    worker_integrity,
};

const EngineCompletion = struct {
    child_exited: bool,
    exit_result: ?ProcessResult,
    final_revision: Revision,
    output_drained: bool,
    writer_stopped: bool,
    classification: union(enum) {
        pending,
        normal,
        failed: EngineFailure,
    },
};
```

`RuntimeFailure` is one semantic operation-stage variant. Its stable coarse wire kind is derived
from that variant, so an invalid kind/stage combination cannot be retained. It is not an English
product message. At minimum, unrecoverable PTY read, PTY write, resize fencing, process
observation, and worker-integrity failures remain distinguishable. The wire keeps the
`terminal-reply` kind and its `admit-terminal-reply` stage for compatibility, but the engine has no
such failure and never produces them: a reply that does not fit is dropped, not a failure.
The primary terminal-failure type excludes all cleanup stages. `contain_process`,
`release_output`, and `release_process_identity` exist only in `RuntimeCleanupFailure` after a
primary failure has already been retained.

`EngineCompletion.classification` is the only completion authority. `normal` and `failed` cannot
coexist, and `failed` retains exactly the first linearly published engine failure. Per-worker
diagnostic flags may not form a second completion model. A normal classification is legal only
with child completion, normal output drain, writer quiescence, and a process result. The Host maps
the engine failure into its semantic `RuntimeFailure` stage exactly once.

Outcome publication uses the semantic outcome kind (`exited` or `failed`) together with terminal
identity and final revision. It does not re-encode lifecycle as an independent failure boolean.
The transition into either settled variant captures that exact final revision in `TerminalOutcome`.
It is outcome data, not a value recomputed from later observations.

The failure carried by `ProcessObservation.unavailable` is always `observe_process`. A blocked
cleanup carries exactly one `RuntimeCleanupFailure`: process-tree containment, PTY output release,
or process-identity release. Dedicated contextual types make primary/cleanup confusion and invalid
kind/stage combinations unrepresentable in the Host model. The protocol adapter emits their
corresponding fixed wire `kind`/`stage` objects.

A retained terminal is created atomically in `awaiting_start` when its launch omits geometry, or in
`running` when an explicit geometry permits immediate startup; partially constructed terminals are
not observable. `awaiting_start` owns identity, effective configuration, and the complete prepared
launch, but no child, PTY, engine observation, geometry, attachment, termination intent, or visible
frame. Only exact start, inventory, creation replay, and direct disposal are admitted. A successful
start makes the supplied complete geometry the initial PTY, Ghostty, Core, and projected-frame
geometry. A spawn failure leaves the same deferred owner unchanged and retryable; an exact start
replay after success is idempotent, while a different geometry is a typed conflict.

`finishing` records exactly the first normal completion fact. `OutputClose` in this state means
normal PTY drain only. The complementary fact produces `settled.exited` only after the wait worker
has classified the completion path and the PTY writer is fully quiesced. An in-progress write
therefore still has an opportunity to become the terminal's typed failure before normal exit can be
committed, unless it failed because the program had ended. macOS and Windows refuse a write once
nobody holds the PTY's other end, macOS even a moment before the exit is seen, so a failed write
waits up to a second for the exit or the end of output; after either, the writer drops what is
queued and stops. Process-observation or reap failure has the same precedence. Normal and failed
classifications are terminal alternatives; later disposal diagnostics cannot rewrite a retained
normal outcome. Owner-requested output abort and natural PTY drain race through one publication
boundary: the reader rechecks the abort request while holding the terminal mutex immediately before
publishing drain. An abort that linearizes first suppresses drain publication; a natural drain that
linearizes first remains a valid normal-completion fact.

Settlement is the terminal-owned mutation barrier. Once `settled.exited` or `settled.failed` is
committed, canonical content, generation, geometry, effective configuration, configuration
revision, complete runtime theme and theme revision, and observed content revision are frozen at
the captured final revision. Input, resize, configuration, and theme updates are rejected.
The Engine freezes its own revision once it classifies an outcome or closes a failure fence, so
state the program left behind, such as a looping Kitty animation or an unfinished synchronized
update, cannot advance it. Core refuses an Engine observation that would move a settled revision,
change geometry without a revision, or move a revision backward. The refusal keeps Core's last
accepted observation and is logged; a terminal still running fails alone as `synchronize_worker`,
and no refusal ends the Host.
Projection, history, selection, export, inventory, and
outcome publication may continue only as reads of that frozen terminal state; broker-scoped
attachment and delivery state may still advance independently. The pending outcome becomes
published exactly once and is never recreated by a later read or acknowledgement. Explicit
disposal is retryably rejected until the exact settled outcome handoff commits publication; that
rejection preserves the complete retained-terminal record, outcome token, and attachments.

On POSIX, an owned descendant may remain in the process containment domain after closing every PTY
handle. Root-child completion plus normal PTY drain is still the terminal's normal outcome in that
case; the retained process domain is force-contained during explicit disposal. Keeping the POSIX
session leader identity unreaped until then prevents session-identifier reuse from weakening
containment. Exit observation therefore requires a non-reaping platform observation. On macOS the
wait worker first waits for `EVFILT_PROC/NOTE_EXIT`, then reads the exit status with a bounded
non-reaping `waitid(WNOHANG)` poll; an `EVFILT_PROC` registration `ESRCH` enters that same poll
because XNU may drain the process reference before the child becomes waitable. While waiting on a
successful registration, the worker also performs a non-reaping observation at a bounded interval
so a child cannot leave it waiting forever when XNU loses `NOTE_EXIT` across a process-reference
drain race. An audit timeout closes that kqueue before the observation, allowing its process
reference to drain; a child that is still running is registered again. A transient
`CLD_STOPPED` can never become child completion. Observation failure is a typed runtime failure,
never a fallback that reaps the leader before containment. Final identity release uses
`waitpid(WNOHANG)`. Without a prior exact exit observation, `EAGAIN` returns immediately and the
identity fence remains retained. After an exact non-reaping exit observation, the process adapter
retries only `EAGAIN` within a fixed bound while holding that fence, bridging the narrow macOS
interval in which `waitid` has reported exit but `waitpid` cannot reap yet; exhaustion still retains
the fence for a later containment, observation, and reap attempt.

POSIX shutdown closes the PTY master before it waits for the session leader. XNU lets a session
leader that owns a controlling terminal finish exiting only after the terminal's output queue
drains or its master closes (`ttywait` in `proc_exit`, with no timeout). Shutdown has already
stopped reading output, so a leader killed with output nobody read would wait for the Host while
the Host waited for its exit. Once containment is confirmed and the output read is aborted,
shutdown therefore joins the reader and the writer, the only workers that use the master, closes
the master, and only then asks the wait worker to release the identity and joins it. The kernel
discards the queued output, as it does when a terminal emulator closes a window, and the leader
finishes exiting within the bounded exit poll. Joining both workers first keeps the closed
descriptor number out of use, since a later open may reuse it. A natural exit keeps its order:
the reader drains output until end of file, so the leader's exit never waits on the Host. The exit
poll stays bounded: an unbounded poll would leave shutdown's join waiting on any leader that cannot
finish exiting, which stalls the dispatch thread and every terminal it serves; an exhausted poll
retains the runtime for a later release attempt instead. Windows keeps its order: it closes the
pseudoconsole after containment and before it joins the workers, because that close releases
their blocked pipe calls.

The reader also has an undoable stop, which only a quiesce uses (`TH-029`). A pause cancels a
blocked platform read as an output abort does, but the read reports `paused` instead of end of
output. On Windows the pause cancels only the read it found in progress, under the read's
bookkeeping lock, so no later read takes a stray cancel. On POSIX a pause writes its own marker to
the abort pipe; the read that wakes on it or the resume that withdraws it drains it, so a pause
never sets `read_aborted` and a resume never undoes an abort. The reader commits whatever the read
returned, publishes `parked` under the terminal mutex and waits there, wherever that leaves the
parsers: a program may stop inside a sequence or a character for as long as it likes, and Ghostty's
stream keeps the bytes of the one it is inside, up to 64 KiB, for an export to carry. Only inside a
longer one, which no export could carry, does the reader read on through the standing pause without
a cancel, until a batch ends it.
A resume reads on, and a failure fence or an output abort ends the parked reader as before. A pause
withdrawn before the reader parks lets it read on, and a wait for the park that runs out while the
reader reads on inside such a sequence reports `mid_sequence`. A pause the platform refuses is withdrawn
and its caller told; a resume the platform refuses withdraws the pause and fails only that terminal
as `pty_read`. A Windows read that ends in `ERROR_OPERATION_ABORTED` with bytes would lose them, so
it fails only its terminal, never the Host.

The writer has such a stop too. On macOS and Linux a write blocks once a program that does not read
has left a kilobyte, or some more on Linux, in its terminal, and it may do so for as long as the
program runs. A quiesce that waited a second for the writer then ends that write with a signal to
the writer's thread, repeated until the writer answers, because one that comes before the write
starts ends nothing. The interrupted write returns what the terminal took, so the queue holds
exactly the rest, and the writer waits until the quiesce ends. A Windows console takes every byte
whether or not its program reads, so no write to it stays blocked.

### Handover export and import

A Host moves one terminal's state as a [handover record](handover-record.md), which owns the format
(`TH-030`). The export changes no terminal state, except that it corrects the page style and
hyperlink counts that the pinned Ghostty can overstate and clears a wide character that a resize cut
in two, whose page Ghostty would not write. Under the terminal mutex and then the input mutex it
refuses a fenced terminal, a resize effect in flight, a parser inside a sequence too long to carry
or a Kitty medium the reader has not applied, a reader that has not parked, accepted input whose
writer has not stopped, or an attachment's input, key, or repair change in flight; otherwise it
encodes Ghostty's snapshot beside the engine's state, with the unfinished output it ends inside, each
screen's Kitty images, and the [`input`](handover-record.md#input) its program left unread, leaving
out screen content the record cannot carry, as its [`screen`](handover-record.md#screen) and
[`images`](handover-record.md#images) sections describe. A refusal or failure therefore leaves the
terminal as it was, and a resumed reader reads on. The import decodes and checks the whole record before it
builds a runtime or starts a worker, so a refused record creates nothing. It refuses a record only
for what its program's move needs: screen content that does not restore is dropped, as the
record's [`screen`](handover-record.md#screen) section describes. It then restores the snapshot as
far as it decodes, applies the Host's own limits, puts back each screen's Kitty images and
placements, replays held input through the input ledger's rules under fresh attachment ids, queues
the unread input for its own writer, feeds
the unfinished output to its fresh parsers, which it must only put inside that sequence, and
starts the terminal's workers. Deadlines and ages
travel as remaining durations and count again from the import's clock. The screen gate's input
record does not travel: the restored terminal starts it on its arrival revision, as
[screen-gated input](#screen-gated-input) describes. The `handover` requests
export and import as [moves between Hosts](#moves-between-hosts) describes: there an import adopts
the console the Keeper holds once its duplicates pass their checks, while a test's import starts the
launch its caller passes at the record's geometry.

### Terminal journals

While a Keeper that takes journals holds a terminal, its Host keeps the terminal's
[journal](terminal-journal.md) there (`TH-035`). A Host that crashed, hangs, or refuses every move
answers nothing more, so what rebuilds the screen and the history has to lie outside it beforehand.

- **Log**: the reader adds each batch of output before it applies it, and a resize is noted at the
  output it followed. Only a batch the reader has taken and not yet added ends with its Host. On
  Windows the reader waits for output with a read of no bytes: a waiting read that asks for bytes is
  given the next output even while the Host stands still, and neither the log nor the next Host
  would ever get it. Applying the log through the ordinary output path gives the same screen and
  history, since the same parser meets the same bytes at the same sizes. What follows from how the
  output came in batches differs: revisions, the number of a hyperlink the program gave no id, and
  how much of the oldest history one page more or less holds.
- **Base**: a handover record made under the terminal's lock, so it carries only the newest history,
  16 MiB of page memory or some 17,000 rows of 120 columns. Making it held the lock for 7 to 50 ms
  on an M1, and packing it without the lock took 11 to 146 ms and left 0.2 to 1.1 MiB. Rejected:
  the whole history, which would hold the lock ten times as long at a 100 MB scrollback.
- **Next journal**: a new base is due once the log nears its end, and a second after a change that is
  neither output nor a resize, such as a theme or a cleared screen, which only a base carries. One
  journal at a time is made in a Host, and the pause before a terminal's next one is 50 times what
  the last one cost, so journals take at most some 2% of one processor. A program that writes more
  than the log holds within that pause leaves a journal that is cut before its newest output.
- **Not in it**: what a client or the program was already told or sent, and input the program has not
  read. A Host that reads the journal cannot know how much of that happened.
- **Reading**: a recovery applies the whole journal. What ended the lost Host may be the output
  itself, so each attempt is counted in the journal: the second Host applies only its base and the
  third starts blank. A journal cut more than 60 seconds before is not used either, since the
  program may have left the modes it tells, and wrong ones send the program input it does not expect,
  such as mouse reports into a shell. A cut one that is younger leaves the terminal behind its
  program, which its claim asks to draw again.

### Stable POSIX process identity (THCR-006)

A numeric PID is never an effect authority. On Linux and macOS, a session-member scan acquires one
`SessionMemberRef` for the process currently bound to a candidate PID before its authoritative
numeric session-membership observation, and uses only that retained reference for liveness and
signaling. The reference is released after the member operation. macOS may use `getsid` on the
reusable PID only as a negative prefilter before stable acquisition; a possible member is always
rechecked authoritatively after acquisition. If acquisition cannot be prepared or an observation
cannot be completed reliably, the platform operation fails and the lifecycle retains cleanup
ownership. An `ESRCH` from the initial reusable-PID macOS prefilter may skip a vanished candidate;
once that prefilter has matched, loss and every non-`ESRCH` observation error fail conservatively.
There is no raw-PID signal or liveness fallback. An authoritative non-member may be skipped, but a
matched reference that becomes invalid during signaling fails the scan for retry rather than
reporting success. A replacement process that inherits the numeric PID is neither targeted nor
accepted as empty evidence through the invalidated reference; a same-session replacement is
observed only by a fresh scan and stable reference.

- Linux acquires `pidfd_open` before `getsid` and signals through `pidfd_send_signal`; an actual
  signal returning `ESRCH` is an invalidated-reference retry, never silent success. Liveness first
  polls that same pidfd without waiting. No readiness is exact-live; `POLLHUP`, invalid events, and
  poll errors fail conservatively. A readable non-leader is probed with signal 0 through the same
  pidfd as the linearization point: success proves the exact unreaped zombie and is non-live, while
  `ESRCH` means the PID may already name a replacement and fails for a fresh scan. Other probe errors,
  including `EPERM`, fail conservatively. The retained session leader is the only readable special
  case: the Host owns and delays its wait, so its PID cannot be reused and it is safely non-live
  without a signal-0 permission check after a credential transition.
- macOS enumerates all process PIDs rather than filtering by real or effective UID, because session
  membership survives credential transitions. It uses an initial reusable-PID `getsid` only to
  reject definite non-members, then acquires a Mach task-name right and its `TASK_AUDIT_TOKEN`
  before the authoritative `getsid` and exact PID-version rechecks. Once the prefilter has matched,
  acquisition loss, `ESRCH`, a terminated, invalid or dead task right, token change, or exact-ID
  loss fails the whole scan for retry; exec or same-session PID ABA can therefore never become false
  empty evidence. XNU refuses a task-name right with the same `KERN_FAILURE` it gives a process
  whose exit has begun, so that answer asks `getsid` again: a candidate that no longer answers, or
  answers another session, was lost and the scan retries, while one still in the session was
  refused, as a set-user-ID program such as `top` is while it runs under another effective user.
  A refused candidate is bound by the PID version that `PROC_PIDUNIQIDENTIFIERINFO` answers for a
  process of any credentials, in an audit token that holds only its PID and PID version and no task
  right; a candidate that no longer answers was lost. An empty right comes only after XNU's
  permission check, from a process whose task is gone while its exit finishes and whose `getsid`
  still names the session; it is a loss too. It signals through `proc_signal_with_audittoken`,
  validates liveness through the task right, when it holds one, and the exact PID-version
  short-record query, and deallocates the task-name right after the member operation.
- FreeBSD verifies that the Terminal Host is a process reaper before any terminal leader is forked.
  `PROC_REAP_KILL` with `REAPER_KILL_SUBTREE` and `PROC_REAP_GETPIDS` use the retained direct-child
  leader as the subtree identity; the kernel resolves members while holding process identities.
  Containment reaps only zombie descendants in that subtree that have become direct Host children,
  never the retained leader, a non-child zombie, or a member of another terminal subtree.
  Descendant waits and retained leader waits are serialized across terminals. Under that mutex,
  containment performs bounded snapshot, targeted-reap, and fresh-snapshot passes: a fresh live
  member returns non-contained, a fresh targeted zombie forces another pass, and only a fresh
  snapshot with neither may return zero. Churn, truncation, exhaustion, or wait/query error fails
  conservatively while retaining ownership.

The per-terminal identity fence serializes graceful HUP, force STOP/KILL/CONT, containment
observation, and final leader reap. It admits those operations only while the leader identity is
retained. Containment confirmation must precede reap; after reap, the numeric session/subtree key is
never consulted again. Shutdown closes the PTY master between the two, as
[Terminal lifecycle](#terminal-lifecycle) describes; the close signals no process by identifier, so
it needs no fence. Platform preparation, enumeration, stable-reference, signal, liveness, and
reap failures remain typed failures and preserve the retained ownership state for retry. A stable
member signal scan records its first member error but still attempts and releases every later
captured reference. A permanent error takes precedence over an invalidated-reference retry from
the same scan, so a later scan cannot hide a permission, resource or unknown failure. On Linux and
macOS, the native signal adapter preserves the explicit `EAGAIN` invalidation result, from a
matched candidate lost before or while binding its reference or from a reference whose process
exited before its signal, and makes at most eight fresh whole-session scans under the original
identity fence. A member that exits during force STOP or KILL is therefore rescanned rather than
reported as a failed termination. The containment count does the same: a lost candidate, or a
reference whose liveness query no longer names its process (`EAGAIN`), ends that count scan for a
fresh one. Each failed scan releases all captured references and its iterator before another scan
binds members and checks membership again. The eight-pass limit bounds retries through transient
exit or identity churn; it adds no sleep, deadline, thread or ownership state. Only a complete
successful scan returns success or a count; invalidation exhaustion remains a failure and neither
an old reference nor its reused numeric PID can authorize an effect or empty evidence. Other native
errors and FreeBSD behavior keep their existing failure semantics. A partial force KILL whose
retries fail still enters a complete CONT compensation scan; on FreeBSD, a successful
`PROC_REAP_KILL` call with `rk_fpid` set is also a partial failure.

The THCR-006 Host termination barrier captures the pending runtime before dispatch, then completes
that runtime's shutdown before resuming the admitted graceful or force request. Normal completion
alone is not an identity-release barrier: a descendant without PTY handles may still require owned
containment, as covered by THCR-028. The barrier checks actual identity release and verifies that
the resumed request issues no additional signals, commits the normal exit, and replays idempotently.

Windows declares the complementary drain fact only after no member of its kill-on-close Job holds
the Terminal console. Closing a pseudoconsole while an attached descendant remains can signal that
descendant and can block indefinitely on supported Windows versions, so the absence of console
holders is part of the Windows adapter's safe-drain condition; members without the console are not
attached and do not delay it. This changes when the shared lifecycle may leave `finishing`; it
does not create a second lifecycle or permit an unsafe normal classification. The adapter observes
Job accounting at a quiet monotonic cadence until the active count reaches zero or two consecutive
readings find no console holder, because a console program reports its creator until its console
connection completes. While holders remain, it re-reads console ownership when accounting changes
and at least once per second. Once containment or force termination has observed no holder, a
holder or a failed reading here is a race and falls back to terminating the whole Job instead of
waiting. Force termination can miss a console program its holder started just before ending: the
program still reports that creator, reads as detached, and becomes a holder only when it connects.
Natural process exit does not signal the Job handle. A signaled handle after force termination
cannot bypass that predicate or turn its retry into a busy loop.

The Windows Process owner keeps one successful root-termination submission receipt, initially
absent. A short per-Process mutex serializes termination syscalls and receipt publication; it is
not held during blocking waits, joins or PTY closure, and it acquires no other lifecycle lock;
console-holder rounds and their bounded exit waits run without it.
Containment may hold its existing outer mutex while invoking force termination; the lock order is
containment then termination, never the reverse. Successful graceful
root termination or successful force termination of the console holders or the Job publishes the
receipt before returning.
A later graceful request is then an idempotent no-op even while Windows is still completing exit.
Force requests always still target the console holders, or the whole Job after the fallback,
including after a graceful receipt, because descendants may remain. A failed syscall never creates a
receipt. Without one, a failed graceful root termination is
ignored only when a zero-time observation of the retained process handle proves exit, or when the
native status proves the root's exit already under way (`STATUS_PROCESS_IS_TERMINATING`, which
Win32 reports as `ACCESS_DENIED`), as after a concurrent force whose console-holder round has not
yet seen the root signal. A failed
force termination falls back to Job termination, whose failure always remains an error, even if the
root has exited. Exit status 259 is not a
liveness test. The receipt proves accepted termination submission only: actual child exit, Job
emptiness, PTY EOF and containment retain their existing independent observations.

Windows termination permission refusal is the typed `AccessDenied` failure, not an
unexpected-error diagnostic; it publishes no submission receipt and keeps the retained
process/Job owner available for the existing explicit retry. A Windows PTY write returning
`BROKEN_PIPE` or `NO_DATA` is the existing typed `BrokenPipe` failure. While the program runs, the
writer applies its ordinary PTY failure/containment path; classification neither invents accepted input
nor changes the independent child-exit and Job-empty observations.

The Windows retained-descendant termination witness uses a test-only child with explicit
begin/ready kernel events and no natural exit timer. Job membership is observed before releasing
the begin event, proving that a process count alone is not a readiness acknowledgment. Only after
the child signals ready does the test terminate the root, require a retained descendant, then force
termination and require complete containment. The test's Job owns cleanup on every path; event handles
are released after the owned processes stop. This fixture is a test-build dependency, never installed.

An unrecoverable runtime failure fences new client and terminal-generated input, stops further PTY
ingestion, retains the last revision known to be coherent, records the first linearly published
failure as its typed primary cause, and starts
force containment exactly once. Inventory and failure state remain observable throughout
containment. Runtime-backed projection, history, and selection are suspended while containment is
unconfirmed. A projection frame captured before the fence still requires the serialized
read-commit guard, so an unconfirmed failure cannot gain a new frame handoff through a stale
readability sample. After containment, existing read attachments may inspect retained coherent state;
resize corruption is the exception because the emulator cannot guarantee that its failed mutation
left a readable screen. When the owned process tree is confirmed stopped and runtime resources are
contained, the terminal becomes `settled.failed`, publishes its typed outcome, and remains
observable until explicit disposal. A
process observation may be typed as unavailable after an observation failure; that is distinct from
pretending that the child exited normally.

The primary failure value is the semantic stage itself; its coarser wire `kind` is derived by the
protocol adapter. Independent kind/stage fields and unowned platform-code placeholders are not part
of the Host model, so contradictory or permanently-empty diagnostics cannot be retained.

Later cleanup or observation failures are retained as containment diagnostics; they never replace
the terminal's primary runtime cause. Concurrent workers race through one atomic first-failure
publication point, so reporting does not depend on a hard-coded precedence among boolean flags.

Engine failure fencing and the first bounded containment attempt do not depend on a connected
broker. A worker performs only that engine-owned safety action; it does not mutate Host lifecycle or
connection state. The Host linearizes the immutable failure observation into `TerminalLifecycle` on
its next transition pass, and completes or retries owner cleanup there. Local IPC continues this
maintenance while waiting for an accepted connection to complete its handshake, and while the
Worker sends or takes a record; transport progress is not a cleanup scheduler gate.

### Input admission and terminal replies

Client input and terminal-generated protocol replies share one PTY writer but not one admission
budget. Accepted client inputs retain FIFO order relative to other client inputs. Terminal replies
retain FIFO order relative to other terminal replies and receive priority within a bounded reply
burst: the writer delivers at most `max_terminal_reply_burst_slices` terminal-reply slices before
yielding to a waiting accepted client entry. Each slice is at most
`max_pty_write_slice_bytes`, so the burst bounds the reply work a client entry may wait behind.
Replies therefore still sit ahead of a large client paste when the child needs a reply to make
progress, but sustained reply work cannot starve accepted client input indefinitely. Once the burst
is exhausted the writer yields to a waiting client entry and the burst restarts after that client
slice; replies continue to make progress whenever no client entry is waiting. `InputAccepted`
remains queue-admission-only and never promises delivery order relative to terminal replies.

ANSI linefeed mode `20` applies at the Host-owned PTY-write preparation boundary. While it is
enabled, every literal carriage return in client input or a terminal-generated reply is expanded
exactly once to carriage-return/line-feed before the queue reservation is charged. The expanded
length, rather than the source length, must satisfy the negotiated semantic-input limit and the
appropriate bounded queue budget. Preparation observes the canonical mode while holding
`terminal_mutex`; a later mode change does not rewrite an already prepared FIFO entry.

Semantic key and application-mouse input commit their attachment-owned held-state mutation under
the input mutex at the same linearization point that publishes their client FIFO entry. Preparation,
cancellation, rejection, and a late commit after detach mutate neither ledger nor queue. Key facts
retain the exact accepted text and modifiers; mouse facts retain press order and the latest accepted
sample. A wheel report has an empty pressed-button set and is never retained. A semantic key tap is
an ordered press and release, so it has no steady-state ownership while still remaining repairable
if attachment loss lands between the pair.

Semantic mouse preparation also captures one positive terminal-owned mouse-input epoch while
holding `terminal_mutex`. Every accepted mouse event-mode or mouse format-mode action, full reset,
and confirmed local-shell prompt recovery advances that epoch under `terminal -> input`. Final
commit takes `terminal -> input` for mouse input and rejects a
different epoch as `input-mode-changed`, including a zero-byte encoding. Advancing the epoch never
rewrites an accepted ordered input entry. Epoch exhaustion is an unrecoverable worker-integrity
failure rather than a wraparound that could admit an ABA match.

Only a buttonless semantic mouse-motion entry is classified as transient hover. Its accepted bytes
retain their client-queue position until the writer selects them. At the write-start linearization
point, an unstarted hover whose epoch is no longer current is removed, freed, and fully uncharged;
the writer then selects again. Writer start orders this check under `terminal -> input`, so a Ghostty
mode mutation and its epoch advance cannot expose an intermediate start window. Key, text, paste,
focus, mouse press/release, drag, wheel, attachment repair, raw client input, and terminal replies
are never retired by this rule. Once any byte of an entry is authorized to start, every partial
write of that entry completes under its original bytes even if the epoch changes, so the Host never
truncates a control sequence. Surviving client entries keep their relative FIFO order.

OSC 133 new-prompt markers (`A` / `fresh_line_new_prompt` and `P` / `prompt_start`) provide a narrow
recovery seam for a child that disappears without restoring the terminal, such as a crashed program
or a disconnected SSH client. It repairs what a line editor needs and no shell restores: mouse
tracking, which would type reports into the line, and a hidden cursor. Under the managed PowerShell
and cmd, which read console key events and never ask for either, it also turns off bracketed paste
and the active screen's keyboard protocols, whose marks and codes would go into the line as text.
The Host samples the retained platform process synchronously without waiting. Only a successful
observation that no foreground command remains may show the cursor, clear all canonical mouse event
modes, restore the X10 mouse format, advance the epoch, and turn off those encodings. An active
foreground command preserves them so a prompt emitted inside Zellij, SSH, or another nested shell
cannot reset its owner; an observation failure also preserves them. Parser order remains
authoritative: a later action on one of these modes in the same reader batch wins. Other modes stay:
zsh, bash and fish set bracketed paste and their own keyboard protocol around the marker, and leaving
the alternate screen would discard a prompt already drawn on it.
Without OSC 133 integration, prompt recovery is unavailable and ordinary child-emitted mode reset
remains the only automatic recovery path.

Raw and semantic input carry the attachment's positive capability revision in the binary authority
header. Core validates the exact current revision and input bit before Engine preparation, and the
prepared input validates them again immediately before its queue commit. A capability update is a
per-attachment monotonic compare-and-set: the current revision and value is an exact replay, the
exact next revision must change the input bit, and old, conflicting, or gapped revisions fail
without mutation. A downgrade first converts only that attachment's held ownership into ordered
repair and removes its ledger, then commits the new Core revision with input disabled. Already
accepted queue entries keep their one existing FIFO position; the transition neither duplicates
nor re-enqueues them. An upgrade reserves a fresh empty ledger before committing the new Core
revision and cannot restore prior held ownership or replay prior input. The original admitted
capability value remains the immutable `AttachTerminal` replay identity, so a live update cannot
turn an exact attach retry into a conflict or let that retry overwrite current authority.

An exact-revision focus input mutates the attachment's focus claim only while that attachment has
active projection demand and input capability. An input-capable attachment without read capability
holds demand for this purpose alone: it delivers no projection and does not count toward the
terminal's active read demand, so a broker that splits presentation and input across two attachments
keeps their demand equal. The Engine OR-aggregates all eligible claims for the
terminal: the first claim emits one semantic `FocusIn`, later claims emit no PTY bytes, non-final
releases emit no PTY bytes, and the final release emits one semantic `FocusOut`. Replaying the
attachment's current claim is inert. Paused, disabled, detached, or stale-revision input cannot
create a claim. Activating demand or upgrading input capability creates no claim and replays no
focus; a fresh exact-revision focus input is required. Enabling DEC mode `1004` additionally admits
one immediate report of the current aggregate through the terminal-reply budget. The mode update,
aggregate observation, and reply reservation are ordered under `terminal -> input`; prepared focus
input records the reporting mode it observed and a conflicting final commit is rejected as
`input-mode-changed`, so an enable action cannot overtake an unreported focus transition.

Every newly held key or mouse button precharges its worst-case release bytes, and the first terminal
focus claim precharges the worst-case final `FocusOut` bytes. Held state and a non-empty focus
aggregate each reserve one future repair entry against the bounded client-input budget. Ordinary
client input cannot consume that credit. Projection-demand pause repairs and clears only that
attachment's held state and focus claim while retaining its empty input ledger; detach, broker loss,
or input-capability downgrade performs the same repair and then removes the ledger. Repair encodes
accepted key releases, then mouse releases, then `FocusOut` only when removal of the target claim
makes the aggregate empty. Only after repair commits does Core publish paused demand or remove input
authority. A failure to materialize or commit repair while the runtime is still live is an integrity
failure that fences the runtime and enters its containment path; natural exit or an already-fenced
runtime needs no PTY repair. Another attachment's ledger is never released, removed, or allowed to
produce an intermediate aggregate transition.

Paste preparation carries the bracketed-paste mode observed by the reviewing projected client. The
engine holds the canonical terminal mutex while comparing that expectation with Ghostty mode and
encoding the paste. A mismatch is an `input-mode-changed` rejection and reserves no FIFO position;
it is non-retryable because automatic replay would bypass a fresh inspection decision.

Automatic paste (kind 39 `PasteAutoInput`) carries no mode expectation: preparation reads the live
bracketed-paste mode once under the canonical terminal mutex, encodes with the shared Ghostty paste
encoder — the same unsafe-byte strip set, optional twelve-byte bracketed wrapper, and non-bracketed
LF-to-CR conversion — then applies the runtime linefeed expansion on the encoded bytes. Because the
encoded bytes are snapshotted at preparation, a mode flip between prepare and commit can never
change them; commit runs later under the input-admission lock, re-authorizes the attachment, and
publishes the prepared bytes exactly once. There is no `input-mode-changed` outcome on this path.
The acknowledged `accepted_bytes` counts encoded bytes admitted to the client-input queue, at most
`2 × content + 12`; it is not a PTY write completion.

A `PasteAutoInput` with the clipboard flag, which a Worker sets only for a person's paste through a
controller, is typed as above unless the program has Kitty paste events (DEC mode `5522`) on when
it is prepared. Then preparation keeps a copy of the content as a `text/plain` paste under a fresh
one-time password from Ghostty's generator, and the queued bytes are Ghostty's paste event, which
names the type and carries the password: at most 223 bytes, so `accepted_bytes` stays at most 256.
Kind 87 `PasteFileInput` does the same for an image the Worker staged: preparation reads the file,
at most 64 MiB, before it takes the terminal mutex, answers `invalid-field` when it cannot be read,
and refuses with `input-mode-changed` when the mode is off by then. The prepared paste joins the
terminal's holds as its event is published at commit, so no read for it can come first, and goes
with a prepared input that is cancelled or fails. A terminal holds at most four pastes and 64 MiB
of their content, dropping stale pastes and then the oldest to fit; a paste stays readable for five
seconds after its event was prepared, and RIS and the reset control clear the holds.

The Host takes every OSC 5522 read before Ghostty runs it and answers it by one rule,
`paste_events.decide`. A data read is served only when its password and name match a paste this
terminal holds, and only from that paste's own content, after which the paste is gone; every other
data read gets `EPERM` and no prompt, and the primary selection holds no paste. A listing read is
always answered, with the type of the paste its password names or with none. The Host never reads
a system clipboard, and other OSC 5522 operations go on to Ghostty. A served paste is split into
Ghostty's 4,096-byte `DATA` packets and queued as consecutive terminal-reply entries of whole
packets, each at most one writer slice, under their own charge of at most 128 MiB, so a large
image neither displaces nor is dropped like an ordinary reply; when that charge cannot take it, the
read gets `EBUSY` and the paste stays for another read. `zig build test-paste-events` runs the
paste-event tests alone.

The client-byte and client-entry limits cannot consume the bounded terminal-reply byte and entry
budgets. Exhausting a client budget is ordinary retryable backpressure and never becomes a terminal
failure. A terminal-generated reply never fails the terminal either. When the independent reply
budget is exhausted, because the child generated queries faster than the bounded writer could carry
their replies, or a reply cannot be encoded or copied, the Host drops that one reply and counts it,
as xterm does; the reader batch still commits and the program keeps running. A fenced or exiting
runtime discards replies because no program is left to answer. The dispatch thread records the
dropped count in the [diagnostic log](#fatal-record-and-diagnostic-log) at most once a minute. Only a
real PTY write error while the program runs fails the terminal, as `pty_write`. The `terminal-reply` kind stays in the
wire vocabulary for compatibility, but no runtime produces it. A prepared client input reserves its
FIFO position and budget before reply preparation; cancelling it releases both and admits no bytes.

Ghostty's terminal handler remains the only terminal-state mutator. The Host-owned stream adapter
delegates every ordinary parser action and effect to that handler and intercepts the bounded
`DCS $ q` and `DCS + q` query families because the pinned allocation-free
`ghostty_vt.TerminalStream` intentionally ignores DCS actions. Ghostty's DCS handler classifies the
payload. The Host encodes DECRPSS from the same canonical SGR, cursor, and margin state, and answers
XTGETTCAP from a reviewed fixed subset of the advertised `TERM=xterm-256color` identity: terminal
name, color counts, direct-color width, and the baseline navigation and F1-F12 key strings. One
request produces one ordered response and every name and value is uppercase hexadecimal. An invalid
or unsupported first name returns `DCS 0 + r ST`; a later invalid name ends the list and preserves
the preceding semicolon-separated `DCS 1 + r ... ST` prefix, matching xterm's multi-name behavior.
The adapter does not enable XTSETTCAP, tmux control mode, or a second VT owner.
Its APC handler disables Glyph Protocol recognition: support, query, registration, and clear
requests produce neither a reply nor glossary mutation until an end-to-end projected renderer and
resource contract are accepted. A retained source-independent corpus fixes the exact ordered bytes
for DSR, primary/secondary/tertiary DA, XTWINOPS, color-scheme, XTVERSION, ENQ, DECRQSS,
XTGETTCAP, disabled Glyph requests, malformed boundaries, and parser chunking.

### Pinned Ghostty termio/effect inventory

This inventory is maintained against pinned Ghostty commit
`9c3ec931d64561a8407dde7ac984ce156ae91539`. A Ghostty pin change must re-audit
`src/termio/stream_handler.zig` and the embedded `TerminalStream.Handler` effect interface before
the Host claims compatibility. “Host effect” means the consequence is owned and bounded in the
native runtime; “renderer/application effect” means canonical state crosses the protocol before a
product owner acts; the other dispositions are intentionally not advertised as capabilities.

| Upstream effect family                                                                                                    | Disposition                                    | Orchbee contract                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary VT mutations; mode and Kitty-keyboard queries; DA, DSR, XTWINOPS, color-scheme/color, XTVERSION, and ENQ replies | Host effect                                    | The pinned terminal handler remains the sole state mutator. Profile, canonical state, and complete grid-and-cell-pixel geometry feed the bounded terminal-reply queue; a reply that does not fit is dropped and counted.                                                                      |
| BEL plus OSC title and current-directory metadata                                                                         | Host effect                                    | BEL advances one terminal sequence. Title and raw current-directory metadata remain canonical terminal facts and are revisioned for projection; product presentation does not become a second owner.                                                                                          |
| OSC 133 semantic prompts and OSC 9;4 progress                                                                             | Host effect                                    | Semantic prompt state drives bounded completion feedback; progress is one bounded current projection sample and is not generic notification authority.                                                                                                                                        |
| OSC 7501 program status                                                                                                   | Host effect beside Ghostty                     | The query is answered in stream order; the root record's state and receipt time are one bounded current projection fact, not Agent or lifecycle authority.                                                                                                                                    |
| OSC 7577 program resume                                                                                                   | Host effect beside Ghostty                     | A report proven with the terminal's own token is kept for its process, as [program resume](#program-resume) describes. It changes nothing a client sees and is never run.                                                                                                                     |
| Modes `20`, `40`, `1004`, `2026`, and `2048`, plus DEC 80/132-column mode `3`                                             | Host effect                                    | Input expansion, immediate aggregate focus reporting, synchronized-projection release, exact size reports, DECCOLM, and viewport restoration are serialized with canonical state, PTY effects, and reply admission as specified by `TH-022`.                                                  |
| Mode `2031` color-scheme notifications                                                                                    | Host effect                                    | A program that sets the mode is sent one `ESC [ ? 997 ; 1 n` (dark) or `; 2 n` (light) per change of its terminal's effective scheme, as specified by `TH-018`; reset-mode, RIS, and the Host reset end it, and DECRQM answers from the same mode state.                                      |
| Mode `2027` grapheme clustering                                                                                           | Host effect                                    | On at Host creation to match Ghostty's `grapheme-width-method = unicode`; DECRST `2027` turns it off, RIS restores the default, and DECRQM reports the state                                                                                                                                  |
| DECRQSS and the reviewed `xterm-256color` XTGETTCAP subset                                                                | Host effect                                    | The Host-owned DCS adapter supplies bounded, ordered, source-independent replies. It never installs child-supplied capabilities.                                                                                                                                                              |
| OSC 8 hyperlinks and canonical color/palette changes                                                                      | Renderer/application effect                    | Hyperlink and color facts are projected from canonical state. Link activation and browser painting remain scoped application effects; child text does not grant local-file authority.                                                                                                         |
| Bounded Kitty graphics                                                                                                    | Renderer/application effect (bounded)          | Ghostty owns direct/file/temporary/shared-memory media, animation, virtual/relative placement, crop, query/delete, and signed-z state. Host resolves those relationships and projects only owned decoded pixels and absolute placements; source capabilities never cross the native boundary. |
| Mode `5522` paste events and OSC 5522 clipboard reads                                                                     | Host effect                                    | A person's paste becomes a paste event while the mode is on, and the Host answers every read from the pastes it holds by one rule; it never reads a system clipboard. Other OSC 5522 operations go on to Ghostty.                                                                             |
| OSC 52 selection-kind `c` plain-text write                                                                                | Host effect plus application effect            | The Host publishes at most one bounded write intent; one selected readable attachment applies it. Query/read, other selection kinds, binary data, and unbounded content are deliberate product and security boundaries.                                                                       |
| Private APC prefix `orchbee.agent.v1;`                                                                                    | Host transport plus application interpretation | The Host transactionally publishes a bounded FIFO of decoded UTF-8 application signals. It does not authenticate the emitter, infer Agent/provider semantics, or request a notification; the application validates any narrower payload meaning.                                              |
| OSC 52 read, public notification channels, and OSC 22 pointer shape                                                       | Deliberate product boundary                    | OSC 9, OSC 777, OSC 99, OSC 1337, and related channels require permission, rate-limit, focus, precedence, and multi-client effect-owner decisions. They are neither silently promoted from canonical state nor advertised as current Host capabilities.                                       |
| Glyph Protocol, XTSETTCAP, and tmux control mode                                                                          | Unsupported capability                         | Glyph recognition is disabled before parsing and cannot reply or retain glossary resources. XTSETTCAP and tmux control mode are not enabled; ordinary tmux operation as a terminal application remains supported.                                                                             |
| Title-stack push/pop and Ghostty-native shell, renderer, window, notification, updater, or remote helpers                 | Unsupported or outside this boundary           | The pinned Ghostty handler itself leaves title push/pop unimplemented. Native Ghostty application integrations are not terminal-emulation capabilities and require their own Orchbee product contracts if adopted.                                                                            |

### Pinned Ghostty checks that program output reaches

The release Host is built `ReleaseSafe`, so a Ghostty assertion, `unreachable`, or `@panic` that
program output reaches ends every terminal. Each one the program-output fuzz pass or review found is
listed here with its input, its location in the pinned package, and the Host's answer. A Ghostty pin
change re-runs the fuzz pass in the release build mode and re-checks each row before the Host claims
compatibility; a row whose upstream fix lands is removed together with its Host bypass.

| Location in the pinned package                                                                                | Input that reaches it                                                                                                                                                                                                    | Host answer and proposed upstream fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The DCS handler's assertion that hooks never overlap                                                          | An unterminated DCS followed by a new DCS hook.                                                                                                                                                                          | Bypassed: the Host stream adapter in `terminal_stream.zig` discards the partial DCS parser state before Ghostty sees the new hook.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `PageList.resizeWithoutReflow` (no check fires)                                                               | A column shrink of the alternate screen, or of the primary screen without wraparound, that cuts a wide character in the new last column.                                                                                 | Bypassed: the Host projects the half of a wide pair whose partner is missing as a narrow cell. Upstream: clear a wide cell left in the new last column, and let `verifyIntegrity` check every wide cell's spacer tail.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PageList.zig:2416`, `ReflowCursor.writeCell`, `unreachable` after `setHyperlink` fails                       | A reflowing resize or DECCOLM after more than about 26,000 hyperlinked cells, for example 1,000 lines of 40 linked cells and a resize from 80 to 60 columns; fuzz seed `1` within 254 batches.                           | Bypassed: `reflow_hyperlinks.zig` drops the hyperlinks of the oldest primary-screen rows before such a resize. Upstream: `hyperlink_bytes` is 16-bit, so its last doubling saturates at 65,535 bytes without growing the 32,768-slot cell map; re-check after each increase and split the page, or widen the field.                                                                                                                                                                                                                                                                                                                                       |
| `PageList.zig:5351`, `cloneRowGrowCapacity`, `@panic("increaseCapacity OutOfSpace")`, in every build          | A page filled to 26,214 hyperlinked cells by one link, then a scroll inside a DECSTBM region that pulls a linked row from the next page into it; fuzz seeds `1` and `2` within 24,000 batches.                           | Bypassed: `hyperlink_budget.zig` keeps the hyperlinked cells and links of the pages that intersect each screen's active area within half of one saturated page. The Host stream adapter prints text without the cursor link, or does not start a new link, once the budget is spent, and after every resize the oldest rows of those pages lose their hyperlinks. Every row move that crosses a page stays within those pages and adds nothing to them, so the receiving page can always grow. Upstream: check capacity before `eraseRowBounded` rotates rows, and move the row into a new page instead of panicking when the saturated page cannot grow. |
| `ref_counted_set.zig:413`, `RefCountedSet.release`, from `Screen.scrollClear` via `cursorChangePin`           | ED 22, or ED 2 at a shell prompt, with a cursor style or link on the oldest page when the byte limit prunes it to scroll the active area; fuzz seed `0x6f72636862656501` within 50,000 batches.                          | Bypassed: `scroll_clear.zig` lifts the active screen's scrollback byte limit for each ED 2 and ED 22 and restores it afterwards. The cursor then leaves history through `cursorChangePin` on live pages, and restoring the limit prunes only whole history pages above the active area. Upstream: fixed by e257bb45e6, which re-adds the cursor style and link on the page the pin moves to; remove the bypass with a pin that includes it.                                                                                                                                                                                                               |
| `PageList.zig:5351` as above, after `RefCountedSet.addContext` returns `OutOfMemory` for a probe length of 32 | Found by review, not reproduced: 32 or more link URIs, or styles, crafted so their seed-0 Wyhash collides in the low bits of the saturated set, in the page that receives a row from a region scroll, insert, or delete. | Open: the hyperlink budget bounds counts, not probe lengths; a Host bypass would have to replicate Ghostty's hash and probe layout. Upstream: the same new-page fallback, or a rehash instead of `OutOfMemory` when a probe grows long.                                                                                                                                                                                                                                                                                                                                                                                                                   |

### Bounded real-application maintenance matrix

The latest local maintenance run replaces, rather than accumulates, the observation column. On
2026-08-23, macOS 14.8.7 used the advertised `TERM=xterm-256color` identity and an allocated PTY.
`PASS` means the program reached and left its expected terminal surface without startup,
terminfo, or geometry failure; it is discovery evidence, not a portable CI gate or a claim of
browser-pixel parity. A `TERM`, XTGETTCAP, parser, mode-effect, or Ghostty-pin change must rerun the
applicable rows alongside the Host's source-independent corpus and real-PTY integration tests.

| Surface       | Bounded probe                                                                                          | 2026-08-23 observation                                                       | Evidence boundary                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Terminfo      | `infocmp -1 xterm-256color`; `tput colors`; `tput pairs`                                               | `PASS`: system entry resolved; `256` colors and `32767` pairs                | Confirms the advertised local identity, not every optional escape sequence           |
| VT diagnostic | `vttest -V`; open its main menu in a PTY and select Exit                                               | `PASS`: vttest 2.7 (20251205) entered and exited                             | Startup smoke only; the retained compatibility corpus owns deterministic query bytes |
| Shells        | Start clean interactive Zsh and Bash sessions; print `$TERM`; exit                                     | `PASS`: Zsh 5.9 and Bash 3.2.57 both retained `xterm-256color`               | Does not claim automatic shell-integration injection                                 |
| Multiplexer   | Start a detached 90x30 tmux session, capture the pane geometry and child `$TERM`, then stop the server | `PASS`: tmux 3.7b reported `90x30` and supplied `tmux-256color` to its child | Normal terminal application path only; tmux control mode remains unsupported         |
| Editors       | Open Vim and Neovim in a PTY, query `term`, and exit                                                   | `PASS`: Vim 9.1 and Neovim 0.12.4 both observed `xterm-256color`             | Startup/full-screen capability smoke; editing behavior remains application-owned     |
| Pager         | Open `/etc/services` in `less` and quit                                                                | `PASS`: less 581.2 entered and exited                                        | Bounded alternate-screen/input smoke                                                 |
| Modern TUI    | Start btop in a PTY and quit                                                                           | `PASS`: btop 1.4.7 entered and exited                                        | Bounded modern-TUI smoke; graphics-protocol support is not inferred                  |

`TerminationIntent` moves monotonically from `none` to `graceful` to `force`; force subsumes
graceful. An accepted intent performs its platform effect at most once. A partial or failed
termination effect enters typed failure containment instead of recording a successful intent.
Failure cleanup may be retried independently when the platform reports that process containment,
PTY output release, or process-identity release did not complete. A transition into failure never
discards a child-exit observation already retained by `finishing`.

If owner cleanup cannot complete, the terminal remains in `containing_failure.blocked`. A force
request may retry cleanup. Disposal is rejected with the typed failing cleanup phase; it must not
silently orphan a process tree or release memory still reachable by a worker. The Host retains the
terminal until process containment, worker quiescence, and identity release all succeed. The Host
retries independently of broker connectivity on a bounded schedule and limits attempts per poll;
`retry_at_ns` is internal monotonic scheduling state and is not part of the wire summary.

### Fatal-teardown retained cleanup (THDD-001)

A fatal teardown is the Host's last-pass shutdown after `serveUntilIdle` fails with an error other
than a recoverable class such as `PeerIdentityMismatch` (for example listener descriptor exhaustion
before the Worker's first session; afterwards, accept failures are retried, as
[transport and request fault containment](#transport-and-request-fault-containment) describes).
The teardown attempts to stop and join every retained runtime. When one retained POSIX process tree
cannot be confirmed contained — session observation or signaling fails throughout the bounded
containment window, or live members never produce two consecutive empty observations before the
eight-attempt limit — the single failed pass must NOT abandon the tree. THDD-001 makes the ownership
explicit:

- **Retained cleanup ownership**: an unsettled failed terminal continues to use
  `containing_failure.blocked`. A terminal whose normal or failed outcome is already settled instead
  retains that immutable outcome and records the typed cleanup failure in an independent
  terminal-owned `retained_cleanup.blocked` state. Both forms carry a bounded retry deadline derived
  from the same Host-lifetime monotonic cleanup clock used by the broker-independent scheduler. The
  aggregate, runtime, and POSIX session identity remain fully retained; containment was not
  confirmed, so the session leader identity is never released (the session-identity fence from
  THCR-006 holds).
- **Bounded backoff cadence**: the Host enters a retained-cleanup window that reuses the existing
  bounded cleanup-retry scheduler. Each pass retries only cleanups whose `retry_at_ns` deadline is
  due, so retries fire on the same one-second bounded backoff cadence rather than spinning. The
  window is bounded to a fixed number of passes.
- **Endpoint and lifetime-lock behavior**: during the window the local endpoint stays bound and the
  lifetime lock stays held (the server is deinitialized only after the window resolves), so no second
  Host can start for the same endpoint while an unconfirmed tree is still owned. The Host accepts no
  new broker sessions while the lifecycle is shutting down.
- **Observability**: the retained-cleanup state is surfaced by an observable status (`active`,
  `attempts`, `exhausted`) and by completion/exhaustion logs, so an operator can see that cleanup is
  being retried rather than silently dropped.
- **Permanent-failure policy**: after the bounded budget is exhausted with a tree still unconfirmed,
  the Host does not silently orphan or release it. The blocked cleanup becomes a stable explicit
  exhausted state, the observable status records `exhausted`, the failure is surfaced loudly, and
  teardown exits with the shutdown failure instead of pretending a clean release. Exhaustion is a
  cleanup result only; it never rewrites an already-settled normal or failed terminal outcome.
- **Creation in progress**: a terminal built while teardown waits for it joins the retained
  terminals before the pass, so it is contained and retried like them. A build that never returns
  within the wait is abandoned, and teardown then exits with a failure instead of a clean release
  even when every retained terminal was contained.

### Transport and request fault containment

A fault costs at most the unit it touches. While the Host retains a terminal, no peer input,
timeout, or transient system failure ends it (`TH-027`).

- **Accept failures**: before the Worker's first session the Host holds no terminal, and an accept
  failure that is not one connection's own still ends it. After that, the serve loop runs only
  while terminals are retained, and an accept failure never leaves it. The loop replaces the broker
  pipe instance while the lifetime mutex stays held; a replacement that fails keeps the old
  instance. It records the failure in the [diagnostic log](#fatal-record-and-diagnostic-log) with
  the Win32 codes of the accept and of a failed replacement, and waits 100 ms before the next
  accept, doubling to at most 5 s while failures continue. Only an accepted connection resets the
  wait; an accept that times out does not. It keeps maintaining terminals during the wait and ends
  it early once `exit` is due or no terminal remains. POSIX keeps its listening socket and records
  no system code.
- **Worker session I/O**: from the Hello reply onward, a Worker read or write has no deadline.
  While the Worker sends or takes nothing, the dispatch thread maintains terminals every 20 ms and
  applies posted control requests, so `drain` and `exit` take effect within one 20 ms step. The
  session closes only when the pipe breaks or a read or write fails, when framing is lost, or when
  `exit` becomes due; an `exit` cancels a write that is still pending, which ends the stream. A
  slow Worker is never closed for being slow. Before this rule, a Worker that stopped reading while
  the Host had records to send, or stopped partway through a record, was closed after 5 s. Such a
  Worker now holds the session, and with it the only Worker slot, until its handle closes or
  `exit` arrives, and a new offer meanwhile is refused with `capacity`. Worker liveness therefore
  belongs to the Worker side, which must meet three requirements:
  - its supervisor ends a stuck Worker before it admits a new one, so the stuck Worker's handle
    closes and frees the session;
  - a Worker that abandons a record it has partly written closes its connection;
  - a Worker keeps reading Host records while it writes, because the Host does not read while one
    of its own writes is pending, and two full pipe buffers would otherwise leave both sides
    waiting.

  The candidate frame, the Hello, and control-lane replies keep their bounded 2 s and 5 s deadlines
  because they come before, or outside, the Worker's session.

- **Request failures**: an active-session request that fails before its commit is answered on its
  own correlation id, and the session serves the next request. `OutOfMemory`, which includes a
  framed record too large to hold (its body is read and discarded so framing is kept), and an
  outgoing-capacity invariant answer `resource-exhausted`, retryable. A framed envelope with an
  unknown required message kind or flag, conflicting flags, or a payload encoding this Host does
  not know answers `invalid-envelope`, not retryable; a record of an unknown encoding is read whole
  and discarded first, so framing is kept. Any other escaped error answers `internal-error`, not
  retryable. The commit discipline
  guarantees that such an error escaped before the commit. A request without a correlation id, or
  a failure while the connection is not active, still closes the connection.
- **Event-delivery failures**: a pass commits nothing until its whole outgoing batch exists, so a
  pass that fails, such as on `OutOfMemory`, leaves every event for the next pass and the session
  serves on; it is recorded as `events-deferred`, at most once a minute. Only a Host that is
  shutting down ends the session there.
- **Slow dispatch turns**: a Worker request or an event-delivery pass that holds the dispatch thread
  longer than 250 ms is recorded with its message kind, at most once per kind per minute.
- **Slow terminal starts**: a spawn builds on the creator thread of the
  [creation pipeline](#terminal-creation-pipeline), and its answer is written when it settles, so
  other terminals' events and requests keep flowing meanwhile. A Worker that waits for each answer
  before sending its next request still waits behind the start on its own side.
- **Slow image media**: a Kitty graphics file, temporary file, or shared-memory medium is read on
  its own thread with no terminal lock held, as the
  [Kitty graphics projection model](#kitty-graphics-projection-model) describes, so a slow or
  stalled read delays only the rest of that terminal's output, by at most 2 s.
- **Slow process samples**: a terminal's processes are read on a thread of their own, as
  [Terminal process queries](#terminal-process-queries) describes, so a read that does not return
  holds the dispatch thread for at most 250 ms.

### Fatal record and diagnostic log

A panic, a routed processor exception, or a failed serve loop leaves one closed record, and the
faults the Host survives leave bounded lines. Neither carries program output, titles, paths,
environment, or peer bytes; panic messages are dropped because they may be formatted from any of
those.

The fatal record is `<runtime_directory>/host-fatal.json`. It is armed once the Host holds its
endpoint and runtime directory. Arming moves a record an earlier Host left there to
`host-fatal.previous.json`, replacing any older one, so `host-fatal.json` only ever holds this
Host's record; a record that cannot be moved still names its own `process_id`. Each fatal exit
replaces the record with one JSON object written as a single line, shown formatted here:

```json
{
	"format": 1,
	"role": "terminal-host",
	"kind": "panic",
	"reason": "integer-overflow",
	"error": null,
	"thread": "dispatch",
	"module_offset": 4198400,
	"process_id": 4242,
	"time_unix_ms": 1763100000000
}
```

`kind` is `panic` (a safety check or explicit panic), `exception` (a processor exception the
standard handler routes: an access violation, misaligned access, illegal instruction, or stack
overflow on Windows; `SIGSEGV`, `SIGILL`, `SIGBUS`, or `SIGFPE` elsewhere), or `exit` (the serve
loop or its teardown returned an error while the endpoint was held). Every other abnormal end
leaves no record and does not exit `16`: a fail-fast exit such as heap corruption or
`__fastfail`, an in-page error or any other exception the handler passes on, `abort`, or an
external kill keeps the code the system gives it. A missing record is therefore never evidence
that the Host did not crash. A stack overflow writes its record on the overflowed stack, which is
not verified. `reason` is the hyphenated class: one per safety
check, one per exception name, or `serving-failed`. `error` is a source-defined error name for
`unwrap-error` and `exit` records, and `null` otherwise or when the name is not a plain identifier.
`thread` is `dispatch`, `control-lane`, `terminal-output`, `terminal-input`, `terminal-wait`,
`terminal-animation`, `terminal-signals`, `terminal-creation`, `terminal-media`,
`terminal-processes`, `keeper-listener`, `keeper-connection`, or `other`. `module_offset` is the faulting return or instruction address as
an offset into the Host executable image, or `null` outside it. The first fault claims the record;
a fault on another thread waits up to 2 s for it and then exits. A panic or exception exits with
code `16`; an `exit` record keeps the Host's own failure code, and a fault in the teardown that
follows it exits with that recorded code rather than `16`. A fault before the record is armed
exits with `16` and leaves no record. A Host whose standard error leads somewhere, such as one
started from a console, also writes the class and a stack trace there; a Worker-started Host has
no standard error on Windows and `/dev/null` elsewhere, and skips it. Arming also starts a
watchdog thread: once a fault claims the record, the process ends with `16` within 10 s even if
the record write or the stack trace blocks, so a fault that leaves a filesystem or console call
stuck still ends the Host and its programs. A fault before arming is not bounded.

The [Keeper](#keeper) writes the same record as `keeper-fatal.json`, moving an earlier Keeper's to
`keeper-fatal.previous.json`, with `role` `keeper` and the threads `keeper-listener` and
`keeper-connection`. Its record is armed once it holds its endpoint and runtime directory, and it
has no `exit` record, since its listener never returns after that.

The diagnostic log is `<runtime_directory>/host-diagnostics.jsonl`, one JSON line per event,
starting over when it would pass 256 KiB:

- `accept-failure`: `error` (the Host's own error name), `system_code` (the accept's Win32 code or
  `null`), `renew_system_code` (the Win32 code of a failed pipe replacement, or `null` when the
  pipe was replaced or the platform keeps its socket), `retry_after_ms`, and `suppressed` (the
  failures since the previous line that were not written), at most once a minute.
- `slow-turn`: `turn` (`request` or `events`), `request_kind` (message kind or `null`),
  `elapsed_ms`.
- `terminal-replies-dropped`: `count` since the previous line and `total`, at most once a minute.
- `terminal-failed`: `failure` (the runtime failure class the Worker also receives, such as
  `synchronize_worker` or `read_output`), when the maintenance pass fails one terminal after an
  Engine-classified failure, a refused observation, a failed resize, or unconfirmed cleanup.
- `observation-refused`: `error` (Core's refusal), `phase` (the terminal's lifecycle phase), and
  `suppressed` (the refusals since the previous line that were not written), at most once a minute.
- `events-deferred`: `error` (the Host's own error name) and `suppressed` (the failed passes since
  the previous line that were not written), when an event-delivery pass fails and leaves its events
  for the next pass, at most once a minute.
- `move-failed`: `step` (`export`, `resume`, `import`, `restore`, `recover` or `claim`), `code` and
  `reason` (the failure code and reason, or `null`, the Worker receives, such as `move-failed` and
  `invalid-record`), `error` (what the answer stands for: the Host's or Ghostty's own error name,
  such as the snapshot decode error behind `invalid-record`, or for a Keeper request the Keeper
  link's result, such as `unanswered` or
  `declined`), and `suppressed` (that step's failures since its previous line that were not
  written), at most once a minute per step. An export that refuses a terminal that cannot move, or
  cannot move yet, writes nothing.
- `move-screen-dropped`: `step` (`export`, `restore` or `recover`), `kept` (what of the terminal's
  screen the record or the import kept: `whole`, which here lost only images or a cut journal's
  newest output, `screens`, which lost the oldest history, `modes` or `nothing`), `error` (the Host's
  or Ghostty's own error name behind what was dropped, such as `RecordTooLarge`, `ForeignPin`,
  `NoJournal`, `JournalCut` or the snapshot encode or decode error), and
  `suppressed` (that step's drops since its previous line that were not written), at most once a
  minute per step, when a move drops screen content rather than failing.
- `connections-dropped`, the Keeper's only: `beyond_bounds` (connections closed at once beyond its
  bounds) and `reply_not_taken` (connections closed because their peer did not take a reply within
  2 s), each counted since the previous line, at most once a minute.

Every line also carries `time_unix_ms` and `event`. Only the dispatch thread writes; other threads
count dropped replies atomically. The Keeper's log is `keeper-diagnostics.jsonl`, written only by
its listener thread, which also records `accept-failure`; its connection threads count dropped
connections atomically. These files, with an earlier Host's record, stay after the Host exits, for
diagnosis; a [diagnostic bundle](../../orchbee/README.md#diagnostic-bundle) carries them, and named
Session deletion removes the Host's with the rest of the Session's runtime folder.

### Keeper

On Windows, `orchbee-terminal-host keep` runs the Keeper: a process that holds duplicates of each
running terminal's seven handles for the Hosts of one Session, so a program outlives the Host that
serves it, and that arbitrates which Host reads a terminal. The
[Keeper contract](../../../schemas/keeper/README.md) owns its frames, admission, messages, holding
states, and bounds; this section owns how the process meets them. From the
[Host handover](../../../proposals/platform/host-handover.md)'s H2 the Worker starts the Session's
Keeper for a Host that offers `recovery`, which a Host on the product's ConPTY does, and that Host
holds each running terminal there; a Host on the system ConHost holds none. Rule: nothing a peer sends or does ends the Keeper or a holding, because the
Keeper may hold a program's last handles (`TH-034`).

- **Endpoint**: the Keeper serves its own runtime directory and endpoint through the Host's Local
  IPC with every protection it has: the private directory, the lifetime mutex, the user-only pipe
  DACL, the same-user check when a connection's first byte arrives, and the High label with
  no-read-up and no-write-up when it runs elevated. Unlike a Host's five pipe instances, its
  listener keeps one instance waiting and counts connections itself.
- **Connections**: each accepted connection runs on its own thread. The listener takes the peer's
  process id from the pipe first, and closes a connection beyond 8 not yet admitted or carrying a
  control request at once, without a frame. A first `OBHS` frame is due within 2 s; a peer that
  has sent no byte by then was never identified and is closed without a reply, and one that stopped
  partway is refused `timeout`. Control requests are answered:
  `query` reports the role `keeper` with its holdings as `terminals`, and `drain` and `exit` apply
  as below. A `keeper` offer is answered at generation 1 unless the Keeper is draining.
- **Admission**: `hello` must be the first frame. `worker` is admitted from a process that is not a
  registered Host while no other Worker connection is open, and `host` only from a registered Host
  that has not ended, while fewer than 256 Host connections are open; otherwise the reply is
  `refused` with `not-registered` or `capacity` and the connection closes.
- **Frames**: after `hello`, a frame must complete within 2 s of its first byte. A frame or payload
  that does not decode, a reused or absent `id`, or a second request sent before the reply closes
  only that connection. A request the connection's role does not allow is refused `wrong-role`, an
  unknown one is answered `unsupported`, and the connection serves on. A reply the peer has not
  taken within 2 s closes that connection, so a peer that stops reading stalls no other and cannot
  make the Keeper late to the Worker.
- **Application**: one lock guards the holdings, the registered Hosts, and the connection counts.
  It is held across no I/O and no wait: a connection decodes before it takes the lock and writes
  after it releases it, and the duplicates a `release` frees, or the handle of a Host the table
  forgets, are closed after the lock is released. Requests therefore apply one at a time across
  every connection, so a `claim` and a `resume` of one mark never both succeed.
- **Registered Hosts**: `register-host` opens the Host with `SYNCHRONIZE`,
  `PROCESS_QUERY_LIMITED_INFORMATION`, and `PROCESS_DUP_HANDLE` and checks its creation time; a
  mismatch is `identity-mismatch`. A thread-pool wait on that handle reports the Host's end, which
  orphans the holdings it owns and clears what holdings remember of claims from it; the Keeper
  forgets an ended Host once no holding names it as owner. `unregister-host` closes the Host's
  connections.
- **Holds**: `hold` duplicates the seven handles from the Host with `DUPLICATE_SAME_ACCESS`, not
  inheritable, and then checks its own duplicates: each object's type and access through
  `NtQueryObject` with `ObjectTypeInformation` and `ObjectBasicInformation` (the Job grants
  `JOB_OBJECT_QUERY`, both processes a query, the signal and input ends `FILE_WRITE_DATA`, and the
  output end `FILE_READ_DATA`), both process identities, and the program's membership in the Job
  through `IsProcessInJob`. A failed duplicate is `handle-failed` and a failed check
  `identity-mismatch`, and either keeps nothing. No step reads, writes, or names a pipe, so a hold
  completes while another process's synchronous read blocks the pipe.
- **Status**: `status` returns up to 256 holdings in holding id order after `after`, with `next`
  while more remain, and the registered Hosts on the first page.
- **Recovery**: on a Worker connection that negotiated `recovery`, `assign` gives an orphaned
  holding a mark the Worker minted for a registered Host that has not ended, and only that Host
  then claims it; `discard` forgets an orphaned holding and closes its duplicates after the lock is
  released, so its program ends once no other process holds its Job. Neither applies to a holding
  a live Host may still claim, and without `recovery` both are answered `unsupported`.
- **Life**: after `drain` the Keeper refuses `register-host`, `hold`, and offers with `draining`,
  and it exits once it holds nothing. After `exit` it closes every duplicate before it replies and
  then ends; it terminates no Job and no process, so a program ends only where the Keeper held its
  last handle. A Keeper that has held nothing, with no Host registered and no Worker connected, for
  30 seconds exits. A drained or empty Keeper exits only while no connection is unadmitted or
  carrying a control request, and every exit uses code `0`. Startup failures exit as a Host's do:
  `11` for a runtime directory that is not private, `12` when another Keeper holds the endpoint,
  and `13` when the endpoint could not be created.

On macOS and Linux the Keeper holds each terminal's PTY master instead, under the contract's `pty`
and `parent` capabilities, and answers `hold` and `hold-program` with `unsupported`:

- **Endpoint and admission**: it listens on the Unix socket `<endpoint id>-host.sock` in its
  endpoint directory, with the Host's private-folder, same-user, and lifetime-lock protections,
  and takes a peer's process id from the socket. `register-host` checks the process's start, and
  one watcher thread sees a registered Host end: through a `kqueue` `EVFILT_PROC` filter on
  macOS, and on Linux through a pidfd per watch, which it polls with an `eventfd` a new watch
  signals. On Linux a process's start is the one the
  [Keeper contract](../../../schemas/keeper/README.md#linux-process-starts) defines.
- **Holdings**: `hold-pty` keeps the master that arrives with the request once its slave name and
  its leader's start time match; `inspect` sends a claimant the master. It raises its soft
  descriptor limit to the hard one.
- **Parented leaders**: `spawn` forks the leader with the Host's child steps and the master,
  slave, and input that arrive with the request, and reports an `exec` failure as `spawn-failed`.
  It watches each leader it parents without reaping it, by that watcher and a once-a-second
  `waitid` poll, sends `exited` once per end to the owner's connection that negotiated `parent`,
  and reaps the leader on the owner's `reap`. A leader whose holding was released while it ran is
  reaped once it ends; a release or discard that would leave more than 512 such leaders is refused
  `capacity`.
- **Update in place**: on `reexec` it runs the named program as `keep --check`, which reads the
  state from standard input and exits 0 only when it can take it over; the state reaches it through
  a pipe on macOS and a socket pair on Linux, so a check that stops reading fails by its status, not
  by `SIGPIPE`. A Linux Keeper whose own program file was removed or replaced since it started has
  no previous program to return to, and takes no update. It then stops the listener
  and each admitted connection between frames, holds the table's lock from its last snapshot through
  `execve`, and executes the program with its `keep` options, `--resume <descriptor>`, and
  `--previous <its own program>`. The new image takes the endpoint, the table, and each connection
  over before it closes any other inherited descriptor, watches each Host and leader again, and
  answers the pending `reexec`; one that cannot read the state executes the previous program with
  `--returned`, which answers `exec-failed`. Outside release builds,
  `ORCHBEE_TEST_KEEPER_REFUSE_STATE` naming a file makes the new image refuse the state once and
  remove that file.

### Keeper link

A Windows Host offers `keeper`, and to a Worker session that negotiated it, holds its running
terminals in up to two [Keepers](#keeper). The
[protocol reference](../../../schemas/terminal/references/protocol.md#host-handover) owns
`AttachKeeper`, `DetachKeeper`, their events, and `holdingId`; this section owns how the Host meets
them. Rule: a held terminal's handles end only after each Keeper holding it released them or missed
its deadline (`TH-031`).

- **Link threads**: each attachment runs one link thread, and only that thread waits on its Keeper.
  The dispatch thread starts and detaches links, offers them terminals, and applies what they
  report; no reader thread waits on a Keeper. `AttachKeeper` answers once the link reports, and
  `DetachKeeper` once the link released every holding, so no reply waits on the dispatch thread.
- **Keeper check**: within one 2 s deadline the link opens the Keeper by process id, compares its
  creation time, checks that the endpoint's server is that process, and has the Keeper answer a
  `keeper` offer and the Host's `hello`; any failure is `keeper-unavailable` and leaves nothing
  open. Attaching an attached Keeper again succeeds at once, attaching one still detaching, or one
  whose link missed a deadline, is `keeper-unavailable`, and a third is `keeper-limit`. Every later transfer is overlapped and also
  waits on the Keeper process and the link's wake event.
- **Holds**: at most every 50 ms the dispatch thread offers each running terminal with no
  termination requested to every link that has not tried it. The link duplicates the terminal's
  seven handles inside the Host, each with its source's access and not inheritable: the Job, the
  program, the pseudoconsole's console process, signal, and reference read through the pinned
  conpty's layout, and the input and output ends. It names the duplicates in a `hold`, and closes
  them once the Keeper answers, or keeps them until the Keeper ends when it does not, so no value a
  `hold` named can come to name another object. A terminal on the system's console is never held.
  The first hold mints the terminal's holding id, which every Keeper and the inventory share.
- **Not held**: a refused, unanswered, or failed hold leaves the terminal running unheld and sends
  `TerminalUnheld` with its reason; nothing is retried in that attachment.
- **Release first**: each terminal's gate stands in front of the end of its handles. Natural exit
  and close pass it on the wait thread, after the console's last attached member left and before
  the pseudoconsole closes. Forced termination passes it before the Job is terminated. A shutdown,
  for containment, disposal, or teardown, starts it before the tree is contained and passes it
  before the pseudoconsole closes. The first try wakes each link that queued or holds the terminal,
  and a link woken during another Keeper call serves the wake once that call ends; a queued hold is
  cancelled, and a held one is released and waits up to 2 s for its answer.
- **No wait on the dispatch thread**: the dispatch thread only tries the gate. A forced termination
  whose whole-Job fallback finds it closed is still applied, and maintenance retries the fallback
  each turn; a failed retry fails the terminal as a failed termination dispatch does. A shutdown
  that finds it closed returns `KeeperReleasePending`: containment stays stopping and maintenance
  retries it, and elsewhere the wait counts as the `release-output` cleanup phase on the cleanup
  schedule. The link's last settle wakes the service loop, so a retry follows the answer at once.
  Host teardown, after its dispatch loop has ended, starts every terminal's release at once and
  waits for them, each bounded by its Keeper's deadline, so its shutdowns never wait.
- **A missed deadline**: the link closes its connection, sends one `KeeperUnresponsive`, takes no
  further holds, and fails every later request at once, so the next terminal passes its gate
  without waiting. A Keeper that missed its deadline still holds its duplicates, so a terminal it
  held keeps its console until the Keeper ends or releases them. A `DetachKeeper` and a new
  `AttachKeeper` give the Host a link again: it holds each running terminal under the same holding
  id, and releases that id for each terminal and program that is ending or ended.
- **A lost Keeper**: when the Keeper process ends, the link settles every holding, closes what it
  kept, and sends `KeeperLost`; every program keeps running unheld. Events go only to a session
  that negotiated `keeper`; without a session they are dropped.
- **On macOS and Linux**: the Host offers `keeper` and links to a Keeper that answers `pty`, through its
  socket in the Host's own endpoint directory; the check compares the socket's peer process and its
  start time. A hold sends the terminal's PTY master with `hold-pty` and keeps no duplicate. While a
  link whose Keeper negotiated `parent` is attached, the newest such Keeper starts each new
  terminal's leader with `spawn`, and the terminal is held from its start; a refused `spawn` leaves
  the Host to fork the leader itself, `spawn-failed` fails the creation as a failed `exec` does,
  and an unanswered one fails it, whose holding the Keeper may make yet, so the next attachment to
  it releases that id. A parented leader's exit status is the Keeper's `exited`; once its holding was
  released or its link ended, the Host watches the leader by its start time and reports an unknown
  status. After a link that failed, the next one to the same Keeper parents the leader again, also
  one that ended meanwhile, which waits up to 10 s for its status unless the terminal is being ended.
  Nothing closes when a POSIX leader exits, so holdings are released only at
  shutdown and detach; a leader still parented when the Host gives up its process identity is
  reaped with `reap`. Between requests the link waits on its socket and its wake in 1 s slices and
  checks the Keeper's start time, so a lost Keeper is seen within a second.
- **Known builds**: the Host keeps a table of known conpty builds, keyed by the SHA-256 of
  `OpenConsole.exe`, with each build's signal format; only the Host's own pin gives the private
  pseudoconsole layout, so a pin missing from the table, or without its layout, fails the build.

The pinned conpty (`microsoft/terminal` `v1.25.2733.0`) lays a pseudoconsole out as
`src/winconpty/winconpty.h` declares, an ABI it shares with the operating system:

```cpp
typedef struct _PseudoConsole
{
    HANDLE hSignal;
    HANDLE hPtyReference;
    HANDLE hConPtyProcess;
} PseudoConsole;
```

and `src/winconpty/winconpty.cpp` packs the three handles a claim pulls into one without sending
anything to the console or duplicating them; it only checks them and stores them:

```cpp
auto pPty = (PseudoConsole*)HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, sizeof(PseudoConsole));
RETURN_IF_NULL_ALLOC(pPty);

pPty->hConPtyProcess = hProcess;
pPty->hPtyReference = hRef;
pPty->hSignal = hSignal;

*phPC = (HPCON)pPty;
return S_OK;
```

### Moves between Hosts

A Windows, macOS or Linux Host that offers `keeper` also offers `handover`, and moves a terminal to another
Host of the same Worker through the Keeper. The
[protocol reference](../../../schemas/terminal/references/protocol.md#host-handover) owns the
requests, their answers, and their refusals, and the [handover record](handover-record.md) owns the
record; this section owns how the Host meets them. Rules: at most one Host reads a terminal, and
only the Keeper's `claim` gives it to the new Host (`TH-028`, `TH-032`); no drop, discard, or end
of either Host ends a program the other Host serves or may serve (`TH-033`).

- **One move at a time**: a Host keeps at most one export and one import, and refuses another
  `QuiesceTerminal` or `ImportTerminal` as `moving`. Only the dispatch thread takes their steps,
  and it waits on none: a worker thread parks the reader and encodes the record, the creation
  pipeline builds a restore, and the Keeper link sends every Keeper request. Each request completes
  when its result is published, with its reply reserved when it arrived.
- **Eligibility**: a running terminal moves when it has no termination intent, is not on the
  system's console, and is held in the Host's one attached Keeper; a settled terminal moves once
  its outcome is published. The export leaves out screen content the record cannot carry and
  refuses only a record whose other sections alone pass the record's bound. A refusal changes
  nothing.
- **Quiesce**: from its checks on, the terminal refuses input, resizes, terminal control, and
  termination as `terminal-quiesced`, nothing ends it, and the inventory reports it `quiesced`.
  Within 1 s each, the writer and the signal sender go idle, the reader parks with its
  last batch applied (`TH-029`), and they go idle again; a writer whose program leaves its input
  unread stops instead, where its write can be ended. Otherwise the reader reads on and the
  request is refused as passing, as `mid-sequence` when the reader stayed inside a sequence too long
  to carry. The
  record is then exported under a fresh mark id (`TH-030`), and only then does the Keeper `mark` the
  holding for the new Host. A refused mark, or a failure before it, frees the record and the reader
  reads on; a mark left unanswered counts as made. The answer carries the record's size, and the
  record waits for `ReadHandoverRecord` until the deadline the request names.
- **Deadline and resume**: when the deadline passes, or on `ResumeTerminal`, the Host sends `resume`
  to the Keeper that holds the mark. `resumed` frees the record and the reader reads on, and the
  terminal is held again; `claimed` leaves the terminal `moved`, and `ResumeTerminal` answers
  `claimed-elsewhere`. So does a refusal that the Keeper no longer knows the holding, or knows it for
  another owner, since only a claim takes a marked holding away: the terminal ended on its new Host.
  Any other answer, or none, leaves it stopped, and only the Worker settles it.
  Once that Keeper is lost or missed a deadline, `ResumeTerminal` resumes without it, which also
  resumes a moved terminal.
- **Import and restore**: `ImportTerminal` reserves the record's size and starts the import's
  deadline, and `WriteHandoverRecord` takes the record in order. `RestoreTerminal` runs on the
  creation pipeline as a restore build: it decodes and checks the whole record, builds a runtime
  that reads nothing, has the Keeper `inspect` the holding, pulls and checks its seven duplicates,
  packs the pseudoconsole, and creates every thread of the terminal behind one gate. The terminal is
  `restored` under a new identity, which the answer carries, and refuses input, resizes, terminal
  control, attachment, and termination until its claim. A refused record or check creates nothing.
- **Claim**: `ClaimTerminal` sends `claim`, and after `claimed` the gate opens and the terminal runs
  as the new Host's own. A refused claim declines and discards the import, answering the refusal; a
  claim left unanswered leaves the terminal restored. Whichever answer first shows the Host
  `claimed`, to `claim` or to `decline`, completes the claim.
- **Drop and discard**: `DropTerminal` removes a moved terminal once no attachment names it, or a
  quiesced one whose Keeper is lost or missed a deadline; a quiesced terminal whose Keeper answers
  refuses it as `moving`. `DiscardImport` declines a restored import through the Keeper and then
  discards it, as the import's deadline does; an import not yet restored just ends. A drop or a
  discard stops and joins every thread of the terminal with no I/O on its pipes, then closes only
  the Host's own handles, those inside the pseudoconsole read through the pinned layout; it never
  closes the pseudoconsole, terminates or changes the Job, signals, or writes input, and sends no
  `TerminalExited`. A discard or deadline that comes while the restore builds waits for the build
  and discards when it ends.
- **Recovery**: a Host that offers `handover` also offers `recovery`, which works without
  `handover`, and a Host started with `--host-epoch` serves that epoch, the lost Host's. `RecoverTerminal` starts an import with no
  record for a program the Keeper kept after its Host ended: its build has the Keeper `inspect` the
  holding first, requires the Keeper's facts to name the request's creation and terminal under this
  Host's epoch and a known console build, checks the duplicates against those facts, builds the
  engine from the [journal](#terminal-journals) that the `inspect` brought, or an empty one at the
  request's size and profile when none reads, and continues as a restore, keeping the terminal's
  identity. `ClaimTerminal`, `DiscardImport`, and the deadline then apply unchanged. After the claim
  of a terminal that is blank or behind, the Host resizes the console one row and back, so the
  console repaints its screen and a full-screen program redraws; a failed resize leaves the terminal
  as it is. The claim of a restore whose screens did not restore does the same.
- **macOS**: a terminal's record carries no `console` section, and the quiesce parks the reader by
  aborting its read. The Keeper's `inspect` reply carries the PTY master in place of the seven
  duplicates: a restore or recovery requires the facts to name the record's terminal, or for a
  recovery the request's creation and terminal under this Host's epoch, checks that the master is
  the holding's terminal device, and checks the leader's start time unless the Keeper reports a
  parented leader that already ended. The claim makes the Host's Keeper link the parent of a
  parented leader, whose exit then arrives as `exited`. A leader the old Host forked stays that
  Host's child, which a drop does not reap, until that Host exits and launchd reaps it, so the new
  Host watches it by its start time and signals it only while that start time matches. A drop
  closes only the Host's own descriptors.
- **Settled terminals**: a settled terminal's record carries no mark and needs no Keeper; its import
  ends settled with its outcome already published, so it sends no `TerminalExited` and refuses
  `ClaimTerminal` as `not-running`, and the Worker disposes either copy as any settled terminal.
- **Keepers during a move**: a Host holds in a Keeper only terminals it reads. Holds skip a
  quiesced, moved, or restored terminal, and `DetachKeeper` is refused as `moving` while that
  Keeper holds the Host's mark or gave it its restored import. After `KeeperLost` the next Keeper
  holds only terminals the Host reads.
- **Ends**: `exit` and the ordinary and fatal teardowns, once the dispatch loop has ended and the
  creation pipeline settled, let what is in flight settle, then resume a quiesced terminal through
  the Keeper and end it only after `resumed`, drop a moved terminal or one whose resume got any
  other answer or none, complete a claim the Keeper applied, and discard any other import without a
  `decline`. A Host that ends without its teardown leaves its holdings with the Keeper, so the other
  Host resumes or claims as before.

### Attachment delivery

Projection sequencing and delivery form one state owner. The next sequence and the highest
abandoned sequence are not attachment metadata that may advance independently of the tagged
delivery state:

```zig
const ProjectionState = struct {
    next_sequence: DeliverySequence,
    last_abandoned_sequence: DeliverySequence,
    delivery: ProjectionDelivery,
};

const ProjectionDelivery = union(enum) {
    paused,
    ready: union(enum) {
        snapshot: ?FrameBase,
        delta: FrameBase,
    },
    in_flight: struct {
        base_before: ?FrameBase,
        frame: FrameFlight,
        dirty_after_capture: bool,
    },
    blocked: struct {
        base: ?FrameBase,
        observed_revision: Revision,
        reason: ProjectionBlock,
    },
};
```

`FrameBase` includes the exact acknowledged generation, revision, and sequence. The nested ready
union makes a delta without a base unrepresentable; a snapshot may retain its old base only for
duplicate-acknowledgement recognition and does not use that base for delta capture. A blocked
delivery records the exact revision captured or attempted under the engine's terminal-state mutex,
even when the scheduler has already observed a newer revision by the time encoding fails. Core
rejects a failed revision newer than its current terminal observation. A block remains stable only
while that observation is not newer than the failed revision; lazy attachment refresh therefore
makes an already-observed newer revision snapshot-ready without another PTY mutation or demand
toggle. In particular, the absence of an acknowledged base does not itself unblock an initial
snapshot failure. `base_before` lets a negative acknowledgement
invalidate the current flight without inventing an acknowledged base. Frame commit advances
`next_sequence` and enters `in_flight` as one transaction; rollback restores both. Pausing an
in-flight delivery records its sequence as abandoned before entering `paused`, so a late
acknowledgement is an idempotent no-op rather than authority over a newer flight.

Before batch handoff, a failed reservation or encoding may roll back and reuse an unpublished
sequence because no client could have observed it. Committing the exact encoded record into the
handed-off batch publishes `(HostEpoch, AttachmentId, sequence)` as an immutable delivery identity:
the Host never re-encodes different bytes or different commit metadata for that scoped sequence.
If transport fails after handoff, the broker session and its attachments are destroyed instead of
reusing or reconstructing the published sequence. This invariant lets the capability-scoped local
client recognize a duplicate from its fixed header without hashing or decoding the payload again.

An encoded projection frame remains provisional after capture. Egress first reserves record and
byte capacity and adopts the one encoded allocation, then the engine acquires a read-commit guard
on the same terminal-state mutex used by completion and failure publication. The guard revalidates
resize fencing, completion classification, the captured generation, and the one-shot failure-fence
epoch, and remains held through the allocation-free outgoing-record and Core-flight commit. A
generation change or failure publication invalidates every earlier provisional frame. Cancelling
such an adoption releases its capacity and allocation without advancing the flight, sequence,
projection cadence, scheduler position, or visible outgoing batch. If the guard wins, exactly one
frame commits before a generation-changing mutation or failure publisher can acquire the mutex.
Confirmed containment may again admit a newly prepared retained-state frame, but cannot revive a
pre-fence provisional frame; resize failure never admits retained reads.

DEC synchronized-output mode `2026` suppresses live projection capture, not canonical parsing,
revision advancement, history mutation, or terminal replies. Enabling or re-enabling the mode arms
a one-second deadline in the Engine's monotonic clock domain. An explicit reset, RIS or application
reset, a successful geometry change, or deadline expiry clears both the canonical mode and the
deadline; the next eligible scheduler pass may publish only the newest coherent revision. If a
monotonic sample or deadline addition is unavailable, the Host clears the mode immediately rather
than permitting an unbounded presentation freeze. A settled or fenced terminal clears the mode
without a revision, because no later output can finish the update and its revision is final. No
attachment owns a separate synchronized region, and pausing or attaching a client does not extend
the child-owned deadline.

History row delivery and plain-text selection export use the same principle: each flight has one
positive, strictly increasing sequence; only its exact acknowledgement can commit it. The control
boundary rejects HTML and raw VT export values before runtime access. Stale or duplicate
acknowledgements cannot advance a newer flight. An exact row acknowledgement replay and a stale
row acknowledgement at or below the attachment's issued high-water mark after a demand, screen, or
generation transition are idempotent no-ops; neither can clear a newer pending window or promote an
anchor. A tuple that misidentifies the current pending window, or a sequence beyond the issued
high-water mark, is rejected. Pausing projection or destroying the attachment abandons its flight
and invalidates its delta base without changing canonical terminal state.

The maintained Ghostty surface fixtures refine `TH-006` across the native/browser boundary. Their
bytes are produced only by enabling mode `2027`, feeding fixed UTF-8 streams through one pinned
Ghostty VT, and using one real Host projection encoder. Host verification regenerates both OBTF
snapshots and compares them byte for byte with the protocol-owned fixtures; the terminal package
consumes the primary snapshot through its decoder, packed store, and both renderers, then commits
the paired primary/alternate snapshots in sequence. This preserves one authority for grapheme
boundaries, cell widths, spacer topology, wrap placement, and terminal metadata without introducing
a browser VT. The primary corpus also carries one OSC 8 range across a soft wrap and closes it
before an explicit hard line; projected search, link, and accessibility tests consume those exact
row flags and cells instead of rebuilding equivalent synthetic rows. Its final rows set dynamic
default colors and exercise explicit RGB, inverse, faint, invisible, blink, overline,
strikethrough, every Ghostty underline kind, independent underline color, bold, and italic. The
same captured style records are decoded and rendered by both browser backends, so Host conformance
does not depend on a separately hand-built TypeScript style fixture. The second snapshot enters
the alternate screen and changes title, current directory, cursor, interaction modes, generation,
revision, and rows as one projection commit; the runtime reader test separately proves the 1049
generation transition.

Live and render-history projection use Ghostty's dynamic-color override provenance. An
otherwise-default foreground or background becomes explicit RGB only while that channel has a
program override; equality with the configured RGB never removes that provenance. Untouched or
reset channels retain the existing default sentinel. DECSCNM projects both already-swapped
effective defaults as RGB while active. Explicit SGR, resolved palette, erased-cell background,
and underline colors keep their existing priority, and cell inverse remains a style flag.
The live encoder captures the encoded default pair under the canonical terminal lock and reuses
it in both encoding passes. Any pair change, including an equal-RGB override set or reset,
invalidates every captured row for the next delta. Release or capture failure discards this
derived pair with the other capture resources. Render-history reads derive the same colors at
their existing capture boundary without moving the retained anchor. Header RGB and color-query
responses remain canonical terminal facts; no Client host-color query or wire field is added.

The same corpus carries an OSC 8 target across its soft wrap and crosses OSC 133 prompt, input, and
output boundaries in its final row. Host encoding publishes the Ghostty-owned hyperlink, cell
semantic content, and row prompt class without parsing or inferring them in an attachment. The
terminal package consumes those fields for bounded link and semantic workflows; application policy
remains the only authority that may perform an external open effect.

Projected soft-wrap topology has the same single owner. Every frame, merged delta, and row window
joins two rows exactly where the canonical page row above wraps, as Ghostty selection and reflow
do. Some Ghostty edits leave the lower half of such a pair disagreeing: IL or DL inside a wrapped
line drops a continuation below a wrap, ED 1 keeps one below a cleared row, and EL 2 on a row that
starts with a wrapped wide character keeps the spacer head above it. Host encoders therefore derive
each row's continuation from the row above instead of copying Ghostty's continuation flag, and keep
a trailing spacer head only on a wrapped row whose next row starts with the wide character; any
other spacer head is projected as a narrow blank. Ghostty also rewrites a clean neighbouring row
without marking it dirty: EL 0, EL 2, ECH, and DCH clear the next row's continuation, overwriting or
splitting a wrapped wide character rewrites the previous row's spacer head, and OSC 133 changes a
row's prompt class. Each live capture therefore compares every row's page metadata and final cell
with the incremental render state and rebuilds each row that differs. A row whose projected
topology changes advances its row revision, so a delta carries both halves of every changed pair
and a merged client grid matches a fresh snapshot of the same revision.

If a client nevertheless rejects a frame body, `NeedSnapshot(S, decoder-rejected)` abandons exact
flight `S` and also discards the terminal's incremental projection, so snapshot `S+1` is captured
afresh from canonical Ghostty state instead of re-encoding the capture that the client could not
accept. The other snapshot reasons describe client delivery state and keep the resident projection.

Captures of one terminal share a 16-millisecond sustained cadence with a burst allowance of two
intervals. A terminal quiet for that long may capture three times at once before the cadence applies,
so a program that answers one key in a few separate writes shows the last of them immediately, while
continuous output settles to 60 captures a second. Only a capture spends this budget: another reader
of the current revision costs one encode, so a sampling viewer cannot delay the next echo.

A capture also waits up to 2 milliseconds for a paint the program has only begun. ConPTY hides the
cursor, writes each paint in several pieces and shows the cursor again, so a capture after the first
piece shows only a missing cursor and pushes the text to a later frame. Only a reader batch that takes
the cursor from visible to hidden opens this wait, and showing the cursor ends it at once, so a program
that keeps its cursor hidden never pays for it.

The read-commit guard takes `projection_mutex` then `terminal_mutex`, revalidates generation and
failure-fence epoch, and holds both locks through allocation-free outgoing and Core-flight commit,
so a frame encoded before either changed is rejected without consuming its sequence.

### Kitty graphics projection model

Kitty graphics stay inside the same terminal-state and projection transaction. The problem being
closed is the former projection gap that discarded file-backed media, temporary-file media, shared
memory, Unicode-placeholder and relative placements, negative-z composition, animation, and
historical render images after pinned Ghostty had accepted them. Inputs are the untrusted PTY byte
stream, active-screen and scrollback geometry, a Host monotonic timestamp, an optional requested
history interval, and the declared resource limits. The reference scope is the complete Kitty
graphics feature set implemented by Ghostty revision
`9c3ec931d64561a8407dde7ac984ce156ae91539`, not unspecified future Ghostty behavior.

Ghostty image storage is the sole canonical owner of decoded images, animation frames, placement
relationships, and protocol replies. Host owns the Wuffs decoder installation, its temporary
directory lifetime, the monotonic animation deadline, and each immutable resolved capture. It
enables direct, regular-file, temporary-file, and, where available, POSIX shared-memory loading;
raw and PNG data, zlib compression, chunking, transmit/display/query/delete, frame composition,
animation control, virtual placements, and relative placements remain native Ghostty transitions.
The loader's Ghostty-matching 400 MiB acquisition bound for direct data, the media read bounds
below, and the Host's per-screen 32 MiB decoded-storage bound remain finite and independent. Host never serializes a source path, open file, temporary-file handle,
shared-memory name or mapping, PNG container, or compressed stream. Only Host-owned decoded pixel
bytes and fully resolved placement values can cross the native boundary.

Ghostty reads a file, temporary-file, or shared-memory medium inside its command handler, under the
terminal-state lock, where a slow disk, a network path, or a FIFO would hold every request for that
terminal. The reader therefore takes such a command at its APC end, stops feeding the PTY batch
there, and commits the output before it as its own revision. A `terminal-media` thread then reads
the medium through Ghostty's own loader, which keeps its path, blocklist, and temporary-directory
checks, and decodes it, while the reader waits without any terminal lock for at most 2 s. The next
commit hands Ghostty the decoded pixels as a direct transmission of the same command, so storage,
replies, the quiet setting, and identifiers stay Ghostty's, and the rest of the batch follows it.
Before Ghostty opens a file or temporary file, it must be a regular file whose requested bytes are
at least one and fit 32 MiB, and exactly that many bytes are read; one read holds at most 96 MiB of
medium, decoded pixels, and copies. Ghostty's path blocklist covers only POSIX paths, so on Windows
a medium path must be absolute on a local drive (`X:\` or `X:/` followed by a name); a UNC, device,
or drive-relative path, a reserved device name in any component, or a stream suffix drops the
image before anything touches the path, including in output replayed at creation. A read that
fails, exceeds a bound, or misses the deadline drops the image as a failed load does: Ghostty runs
the command without data, answers with its error unless quieted, and a warning names the medium and
the reason, never the path. A medium dropped before Ghostty's loader runs is removed as that loader
would have removed it: a temporary file whose real path lies in a temporary directory and names
`tty-graphics-protocol`, and a shared-memory object, which is unlinked without being opened; a
dropped temporary file is removed on a thread of its own, at most four at once across the Host,
and beyond that left in place with a warning. A read still blocked at the deadline finishes alone,
holding nothing of the terminal; until it does, that terminal drops each further medium at once,
and the next reader batch releases it once it has finished. Animation frames and the first chunk
of a chunked file transmission are
read off the lock but decode under it with the rest of their data, as direct ones do. A medium
command opened by a C1 string introducer, which only follows another unfinished sequence, is taken
the same way but may apply after the rest of its PTY read.

Capture executes `advance -> resolve -> encode -> commit`. While holding the terminal-state lock,
Host first advances any due animation, then resolves pinned, virtual, and relative placements to
cropped pixel rectangles and absolute cell/pixel geometry, and finally sorts images and placements
into deterministic wire order. OBKG preserves signed z values and divides composition into exactly
three ordered layers: `z < -1073741824` is below cell backgrounds,
`-1073741824 <= z < 0` is above cell backgrounds but below text, and `z >= 0` is above text. Both
Canvas2D and WebGPU consumers paint those layers at the corresponding renderer seams; neither
backend reparses Kitty commands or resolves Ghostty pins.

Live OBTF graphics extension kind `2` carries either a complete image-resource snapshot plus the
current resolved placements or a placement-only replacement naming the exact previously committed
image revision. A terminal snapshot and every changed image generation require the complete form.
A delta is placement-only only when its acknowledged base is at or after the capture revision that
installed the identical visible image set; otherwise the whole terminal frame is promoted to a
snapshot. A render-detail OBRW carries an independent complete graphics snapshot for placements
intersecting its selected rows, rebased to that window and captured at request time; text-detail
OBRW carries no graphics. History is a render snapshot, not restoration of earlier VT or animation
state. Image retransmission, visibility change, delete, reset, screen change, history eviction, and
reconnect cannot retain or resurrect stale client resources.

The projection scheduler calls Ghostty `animationTick` under the terminal-state lock using one
monotonic clock domain and retains the returned next-delay deadline per terminal. It compares the
Ghostty graphics generation before and after the tick. A tick that changes one or more displayed
frames advances the terminal revision exactly once and invalidates eligible readers; a tick with no
display change advances no revision. A settled or fenced terminal does not tick: its displayed
frames and revision stay final. A future deadline schedules a wake without a PTY byte. A
committed PTY batch wakes this scheduler only when the active screen or Kitty resource generation
changes, while no running animation schedules no wake. Counter exhaustion or an unrepresentable deadline follows
the existing typed runtime-failure or saturating bounded-time path and cannot create an ABA-valid
frame or an unbounded busy loop.

| Transition                                                           | Canonical effect                                                                                                            | Projection and failure rule                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| PTY transmit, query, display, frame, animation, or delete action     | Ghostty validates and atomically mutates its bounded graphics storage or emits its protocol reply                           | Rejection preserves the prior canonical image/placement state; no client payload is partially committed                            |
| Direct, file, temporary-file, or shared-memory load                  | Ghostty acquires bounded input, off the lock for a non-direct medium, and stores owned decoded pixels; cleanup stays native | Paths, handles, mappings, encoded containers, and compressed bytes never enter OBKG or OBRW; a failed or late read drops the image |
| Due animation tick                                                   | Ghostty selects the displayed frame and returns the next delay                                                              | A graphics-generation change advances one terminal revision; no change is a projection stutter                                     |
| Scroll, reflow, resize, screen switch, or placement mutation         | Ghostty keeps pins and placement relationships canonical                                                                    | Host resolves the current absolute crop and layer during capture; no unresolved pin crosses the boundary                           |
| Live capture and serialized handoff                                  | Host stages deterministic resources and placements against one generation/revision                                          | Exact commit publishes all bytes and base metadata together; allocation, limit, or stale-guard failure publishes none              |
| Render-detail row-window capture                                     | Host selects current placements intersecting the requested historical rows and rebases them                                 | OBRW commits rows and its independent graphics snapshot atomically; text detail excludes graphics                                  |
| Exact acknowledgement, reset, delete, eviction, detach, or reconnect | Delivery ownership advances or invalidates the attachment-scoped base                                                       | A stale acknowledgement cannot advance resources; invalidation forces a complete successor snapshot                                |

macOS and supported libc-backed Linux targets enable every medium. Windows enables direct, regular
file, and temporary file media but reports POSIX shared memory unsupported, matching the pinned
upstream implementation; this platform exclusion is explicit rather than emulated with a path or
copy side channel. Completeness here means the bounded pinned-revision Kitty graphics feature set,
not unlimited image dimensions or memory, every Kitty keyboard keysym, OSC 66, OSC 99, or
Ghostty's application/window integrations.

Conformance requires stateful placement/animation property tests, a source-independent corpus differentially checked
against the exact Ghostty pin, strict Zig/TypeScript OBKG and render-detail OBRW agreement, renderer
tests that observe all three paint seams in Canvas2D and WebGPU, and native execution or cross-build
evidence for each claimed platform. The aggregate 36 MiB frame, 33 MiB graphics-extension, 32 MiB
decoded-resource, 256-visible-image, 1024-visible-placement, and 44 MiB row-window limits remain
independent admission checks; exceeding any one rejects the current capture without weakening the
canonical terminal state or the last committed client base.

The launch profile seeds Ghostty's default foreground, background, cursor color, complete palette,
cursor shape, and cursor blinking mode. Missing cursor-default fields normalize to the product
default of a block, non-blinking cursor; current profiles retain those values explicitly. DECSCUSR
and equivalent terminal escape sequences may override the active shape and blinking mode. Ghostty
RIS and an application `reset` restore the retained profile defaults, while projection remains the
only cursor input to a renderer. OSC 4, 10, 11, and 12 changes mutate the canonical color state:
projection resolves palette cells to RGB and carries the current dynamic defaults, while queries
produce terminal-reply bytes from the same state. The maintained surface corpus covers mutation and
projection, and the runtime test covers exact pinned-Ghostty color-query replies. A separate
real-PTY trace covers Host terminal-reply routing and accounting without depending on a fixed-length
color-query read. No attachment or renderer owns a second terminal palette or cursor default.

A Ghostty bell effect advances one terminal-owned positive monotonic `bell_sequence` exactly once
while the canonical terminal-state mutex is held. A newly admitted read-capable attachment starts
its `bell_cursor` at that current sequence, so attach, reconnect, and retained-terminal recovery do
not replay earlier audible intent. While the attachment exists, each later sequence is eligible for
one attachment-scoped `TerminalBell` event. The scheduler may hand off at most the next sequence in
one poll and advances the cursor only after the exact event record is appended to the successful
outgoing batch. Batch fullness or allocation failure leaves that sequence eligible for retry;
detachment or broker loss destroys the cursor and drops undelivered bell intent. Bell delivery has
no client acknowledgement and never mutates projection, history, or canonical screen content.

Ghostty OSC 52 is admitted only for selection kind `c`, standard-base64 plain text, valid UTF-8,
and at most 16 KiB after decoding. Clipboard reads (`?`), primary selection, invalid base64, invalid
UTF-8, NUL, disallowed C0 controls, DEL, and oversized text produce no event and no terminal reply.
The reader transaction stages the decoded allocation and publishes it only with the complete PTY
read batch. Each terminal retains at most one pending request; later OSC 52 writes are dropped until
that request is handed off or the runtime is destroyed. The interaction scheduler prepares it for
one currently scanned read-capable attachment, rolls preparation back if encoding or outgoing-batch
admission fails, and removes it only after the exact `TerminalClipboardWriteRequest` record is in
the handed-off batch. Runtime-wide in-flight ownership prevents a second attachment in the same or
a later poll from receiving the request. A new attachment or reconnect never receives an already
handed-off request. The Host never reads a platform clipboard, performs the write, stores a trust or
commit policy, or receives the application outcome; those remain application effects.

Ghostty unknown APC input is admitted only when its content begins with the exact private prefix
`orchbee.agent.v1;` and the remaining unpadded base64url decodes to valid, NUL-free UTF-8 of at most
4 KiB. Truncated, empty, malformed, or oversized input produces no signal. The reader transaction
stages the decoded signal with its PTY read batch; rollback publishes nothing. Commit assigns a
positive terminal-owned sequence and appends the signal to a 64-entry FIFO; a full FIFO
conservatively drops the new signal without disturbing already admitted order. Egress encodes the
exact queue-head terminal identity, sequence, and decoded body as `TerminalApplicationSignal`;
encoding or batch fullness preserves that head, and exact append consumes only it. The record's
literal channel `orchbee.agent.v1` is an internal historical Host-to-Desktop discriminator, not the
child wire protocol. OSC 9, OSC 777, and other public notification input produces no application
signal. This path is an untrusted application transport: it authenticates no child, derives no
Agent/provider state, and owns no product or platform notification policy.

Ghostty progress reports update one terminal-owned current sample transactionally with their PTY
read batch. The state is `remove`, `set`, `error`, `indeterminate`, or `pause`; a present percentage
is bounded to `0..100`. Projection carries the sample in the optional OBTF progress extension, so
a new attachment receives current active state, intermediate values may coalesce, and `remove`
prevents an old task from reappearing. Progress never changes lifecycle, process ownership,
scheduling priority, notification policy, or terminal content revision.

OSC 7501 program status reaches the Host beside Ghostty, whose parser discards the unknown OSC. A
per-terminal scanner with the same VT500 string boundaries finds each complete
`ESC ] 7501 ; ... BEL|ST` sequence, and the reader feeds Ghostty slices that end at each one, so the
query reply and record changes take effect in stream order with Ghostty's own replies and OSC 133
effects. A sequence longer than 4096 bytes, containing a control or non-ASCII byte, or ended by
ESC, CAN, or SUB is dropped. The query `?` enqueues the reply `ESC ] 7501 ; ?` with the query's
terminator through the ordinary terminal-reply path. A report follows the specification's pair
grammar: malformed pairs and unknown keys are skipped, a repeated key keeps its last value, and an
exceeded limit, undecodable base64, or control text discards the report. Only the root record's
state is retained, with a real-time clock read taken after the report arrived; a report with an
`id` addresses a child record, which the Host does not keep, and display fields are validated and
dropped. The record is staged and committed with its reader batch. `state=clear`, RIS, and Host
reset remove it; OSC 133 `A`, `N`, and a primary `P` remove `idle`, `working`, and `blocked`
(Orchbee takes the specification's option to drop `idle`, and counts `P` because its PowerShell
integration marks prompts that way); `done` and `error` survive prompts. Screen switches do not
affect it. Projection carries the record in optional OBTF kind 7. It is the program's own claim and
never lifecycle, process, or Agent identity authority.

Ghostty OSC 133 `C` and `D` semantic-prompt actions update one terminal-owned command interval
transactionally with their PTY read batch. The Host retains only the latest completion sequence,
duration, wall-clock completion time, and normalized exit code. It never retains or projects command
text, arguments, environment, or output. A failed reader batch publishes neither a start nor a
completion. The optional OBTF command-completion extension lets a newly attached client see the
latest fact; the Host does not decide freshness, focus, notification permission, rate limiting, or
whether a client should produce an effect.

Every `ReadRows` request declares its revision policy. `exact` preserves captured-revision identity
for absolute search, buffer access, and other deterministic reads. `current-view` is admitted only
for a `viewport` request whose origin is `tail` or `committed`; the request revision is an observation
cursor, not an admission fence. While holding the terminal mutex, the Host resolves that origin
against the then-current screen or attachment-owned tracked anchor and encodes the current revision
and row count. Both policies still require the exact current projection generation. Continuous PTY
output can therefore advance revision without starving interactive viewport reads, while resize,
screen replacement, and anchor eviction remain hard barriers.

Every `HistoryChanged` event allocates a positive attachment-local monotonic event sequence
transactionally with its handoff; the sequence is never reused or reset by a demand change, so a
re-entered viewing-history session without a terminal mutation still publishes a distinct identity.
A `HistoryObserved` carries the acknowledged event's own sequence. The Host clears exactly the
currently in-flight event whose sequence and revision/generation match; an acknowledgement older
than the current flight — already observed, abandoned by a demand change or screen/generation
invalidation, or superseded by a later event — is an idempotent no-op and never clears a newer
flight.

A successful cell-grid resize advances content revision and projection generation. It abandons
generation-pinned pending row captures and cancels already encoded selection-export bytes. A
committed history anchor and active selection remain attached to Ghostty's tracked pins when those
pins survive reflow; the Host republishes the selection's reflowed endpoints. Screen replacement,
retained-row eviction, or a garbage tracked pin instead releases the selection and reports
`evicted`, so reflow and content loss are not conflated.

When DEC in-band size-report mode `2048` is enabled, the same reader transaction immediately queues
`CSI 48 ; rows ; columns ; height-pixels ; width-pixels t` from the committed canonical geometry —
real cell counts with zero pixel fields while the committed geometry is pixel-unknown.
Every later successful attachment or terminal-driven geometry commit first clears synchronized
output and then queues another report from that exact committed geometry; no-op and failed resize
attempts emit none. Report admission uses the independent terminal-reply budget. A report that
cannot be admitted is dropped and counted like any other reply; the resize still commits.

Each attachment also owns one pinned Ghostty selection gesture. Pointer actions carry one captured
generation and viewport-relative numeric endpoints, but no revision identity. Under the terminal
mutex, each action resolves its endpoint at processing time from the attachment's committed tracked
anchor while viewing history, or from the current active viewport otherwise. A revision advance can
therefore neither reject nor reinterpret the action outside that current view; generation mismatch,
screen invalidation, and anchor eviction cancel it. A start replaces the prior gesture only after its
click behavior and selection can be installed, an update applies Ghostty's within-cell, rectangle,
word-between, line, or semantic-output drag rule from bounded surface geometry, and an ordinary end
releases pointer activity while retaining only the click-sequence anchor. Cancellation is point-free
and idempotently resets the gesture and releases its tracked pin while preserving the latest
selection snapshot; it never substitutes for an ordinary end. Selection commands,
detach, generation or screen invalidation, and state teardown perform the same reset. Invalid
action-specific gesture fields are rejected by the protocol adapter before the runtime mutation
boundary.

Selection commands preserve Ghostty's canonical content semantics. Select-all trims surrounding
blank cells, excludes unused viewport rows, and leaves an empty screen unselected instead of
manufacturing a geometry-wide selection. A command that names a row holds only for the exact revision
and generation that row was read from. Clear and select-all name none, so ordinary output cannot make
them stale and only a generation mismatch rejects them.

### Program resume

With the [OSC 7577 Program Resume protocol](https://www.superlogical.com/rex/docs/build/program-resume)
a program names the command that opens again what it shows. The same scanner finds its reports, under
the same bounds, and the Host follows the specification's rules for judging one, except that it keeps
the reports of several processes at once.

- **Token.** Every terminal has a random token of its own, in `OSC7577_TOKEN` of its first process
  alone: the Host never passes on one it inherited, and no launch names one. It proves a report, since
  a file shown in the terminal cannot know it; it is no secret between programs of one terminal. It
  reaches no log, projection or reply.
- **Judging.** A report without the token's proof as its last key, without a time, more than 60
  seconds off the Host's clock, or older than the last one of its process is ignored. One that passes
  and breaks another rule withdraws what its process said before. Output rebuilt from a
  [journal](#terminal-journals) is judged by the time the journal covers.
- **Keeping.** The Host keeps the last report of at most 8 processes, each until the terminal ends: a
  program that is killed says nothing, and it is then that the report counts. Reset, screen changes and
  prompts leave it. A [process sample](#terminal-process-queries) gives only the reports of processes
  it lists, and none of a process that started after the report, which took over the identifier.
- **Use.** The Host never runs the words and decides nothing by them. The Server takes an Agent's
  conversation from them
  ([Agent session resume](../../orchbee-server/docs/agent-session-resume.md#the-agents-own-report)).

### Times of Enter

An Agent writes into a store of its own when it was sent a message, and Agents that share a folder
share that store. So that the Server can tell which of them was sent which message, the Host notes
when Enter was pressed in a terminal: the last 32 times, taken when a client's input is published to
the program. Enter is a carriage return outside a bracketed paste, or the key as the Kitty keyboard
protocol and modifyOtherKeys write it. Nothing else of the input is kept. The times reach no log,
projection or file, and a [move](#moves-between-hosts) leaves them behind.

## Command and outcome contract

The Host boundary validates each envelope before dispatch. Control-payload parsing and every
control reply or event encoding go through the native protocol adapter; representation validation
and command-specific semantic validation both finish before a domain transition is invoked. Core,
runtime, projection, and interaction owners never parse raw JSON or manually assemble control
JSON.

The protocol-owned message contract determines whether a registered kind is legal as a request,
response, or event, which payload encoding that role requires, and which success kind answers a
request. Host dispatch and egress consult the native mirror before domain work or handoff; the
cross-language conformance corpus compares that mirror with the TypeScript registry. Business
callers do not supply a second expected-kind or encoding association.

Each operation declares its retry class:

| Operation class                     | Required semantics                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read-only inventory or state query  | May be repeated; each reply describes one coherent observation                                                                                                                                                                                                                                                                                                                                                                                                    |
| Create                              | While its terminal remains retained in one Host epoch, `CreationId` plus durable launch fingerprint is idempotent. A non-empty environment-overlay replay must also match its retained digest; an empty overlay is a wildcard only for validating that retained creation. Exact replay returns the same terminal, while a launch or non-empty overlay conflict is typed. Explicit disposal releases the identity instead of retaining an unbounded Host tombstone |
| Deferred start                      | The first valid geometry starts exactly one child. An exact replay returns `already-started` with the committed geometry; reuse with different geometry is a non-retryable `start-conflict`. A typed spawn failure leaves `awaiting_start` owned and retryable.                                                                                                                                                                                                   |
| Absolute desired-state update       | Reapplying the same effective value has no additional semantic effect                                                                                                                                                                                                                                                                                                                                                                                             |
| Attach                              | An attachment identifier is session-scoped; an exact replay resolves to the same binding and conflicting reuse is rejected                                                                                                                                                                                                                                                                                                                                        |
| Detach, pause, and acknowledgements | Exact duplicates are no-ops; stale or cross-attachment values never affect current state                                                                                                                                                                                                                                                                                                                                                                          |
| Graceful and force termination      | Idempotent intents; escalation timing belongs to Desktop                                                                                                                                                                                                                                                                                                                                                                                                          |
| Input and relative interaction      | Ordered and non-replayable after an unknown result; automatic retry could duplicate user action                                                                                                                                                                                                                                                                                                                                                                   |
| Dispose                             | Removes only a contained settled terminal whose exact outcome is published; pending publication or blocked containment returns a retryable typed failure; after an unknown result Desktop reconciles through inventory                                                                                                                                                                                                                                            |

For every request, one of these externally meaningful outcomes applies:

- **rejected**: no semantic commit occurred; a typed error says whether retry is meaningful;
- **applied**: one semantic commit occurred and the reply was delivered;
- **replayed**: an idempotency identity matched an earlier commit and no duplicate effect occurred;
- **outcome unknown**: the transport failed after the commit boundary and before the broker could
  confirm the reply.

Transport loss cannot roll back an already performed PTY or process effect. Desktop may blindly
retry only operations whose retry class makes that safe. It must reconcile or ask the user for
non-replayable operations such as input.

A failed disposal keeps the complete retained terminal. Pending outcome publication returns
`outcome-publication-pending`, and a Keeper release the disposal started, which a macOS or Linux
terminal first needs at its disposal, returns `keeper-release-pending` without blocking cleanup; blocked
runtime cleanup returns one retryable typed code derived from the exact owner phase:
`cleanup-contain-process`, `cleanup-release-output`, or `cleanup-release-process-identity`. No
barrier is flattened into a permanent phase failure or a generic termination failure.

## Commit discipline

Every fallible operation has an explicit `prepare -> effect -> commit` boundary:

1. **Prepare** validates authority and state, reserves required memory and capacity, and encodes any
   response data that must exist before commit. It does not mutate authoritative state.
2. **Effect** performs the smallest necessary PTY, process, or platform operation. When an effect
   can partially succeed, its compensation or failure-containment transition is defined first.
3. **Commit** is infallible with respect to domain allocation and changes authoritative state once.
   No later domain failure may leave half of a cross-owner transition visible.
4. **Transport handoff** may still fail. That produces an unknown result for terminal-scoped
   effects and closes the broker session; it does not pretend that the domain commit rolled back.

A runtime-theme request names one `TerminalThemeOperationId`, one expected theme revision, and the
complete terminal color state: color scheme, default foreground/background, nullable cursor color,
and exactly 256 palette entries. The Host reserves the complete result record before applying the
theme. Under serialized admission it checks exact replay before compare-and-set: the current
operation with identical theme returns `already-applied`, reuse of that operation identity with a
different theme is a non-retryable conflict, and a different operation based on an old revision
returns `stale` together with the complete current theme state. None of those paths mutates Core,
the deferred preparation, or the engine.

An admitted operation applies every terminal theme field to the one deferred preparation or
started engine before Core advances the operation identity and theme revision once. Deferred start
therefore constructs its later engine from the latest committed theme. A started engine replaces
both dynamic-color defaults and their current active values atomically under the canonical Ghostty
mutation lock, clears earlier OSC 4/10/11/12 overrides, and marks palette projection dirty. If that
changes active terminal colors or clears an OSC override, content revision advances once while
generation remains unchanged. Equal-RGB overrides are still cleared by a newly admitted operation;
exact operation replay returns before physical application. If the complete defaults and active
values already match and no override remains, content revision need not advance even though the
independent Host theme revision commits the new operation. All attachments project the
same resulting content revision and color state.

Every successful semantic theme commit invalidates presentation delivery for each read-capable
attachment. A ready attachment therefore receives a fresh complete snapshot carrying the new
`themeRevision` even when the terminal content revision did not change. A frame already handed to
transport remains immutable and finishes its exact acknowledgement path; the attachment forces the
revision-tagged snapshot afterward. A blocked delivery is reopened as a snapshot, while a paused
attachment obtains the latest complete snapshot through its ordinary resume transition. Theme
revision is a presentation barrier and remains independent of content revision, projection
generation, attachment sequence, and history anchors.

After replacement, later OSC 4/10/11/12 actions may override the new runtime theme normally. Their
reset forms, terminal RIS, and Host-owned application reset restore the latest runtime theme rather
than the launch-time colors or an earlier OSC value. Cursor shape and blinking remain separate
retained profile defaults. Any validation, lifecycle, revision-overflow, runtime-coherence, or
physical preflight failure occurs before the semantic theme commit and preserves the complete prior
state. Recovery inventory always includes the current operation ID, theme revision, and complete
terminal theme, including the revision-zero launch baseline with a null operation ID.

A platform resize error is retryable only after the engine has restored the last committed PTY
geometry. If that compensation cannot be confirmed, the engine is fenced and enters typed resize
failure containment; Host state never assumes that a failed platform call was side-effect free.

A complete terminal geometry carries positive column and row counts plus one paired cell-pixel
dimension. Both pixel fields are either measured and positive together or zero together; the
paired-zero form is the single admitted representation of unknown pixel metrics. It is not an
estimate, never substitutes `8x16` or `1x1`, and is preserved verbatim across launch resolution,
engine state, the OS PTY winsize, projection-buffer headers, and encoded frames. A mixed pair —
one axis measured, the other zero — is malformed and rejected at every admission boundary. Cell
dimensions stay positive in every state; a pixel-unknown terminal is a normal runnable state,
never an error, a wait, or a fabricated grid. Every committed geometry fully replaces the pixel
pair: a known-to-unknown commit explicitly clears engine pixel metrics to zero instead of keeping
the stale measurement, and a later known commit installs the new one. Pixel-dependent surfaces
degrade honestly: XTWINOPS `14t`/`16t` pixel-size queries receive no reply while pixels are
unknown, `18t` still answers real cell counts, mode-`2048` reports carry real cells with zero
pixel fields, and semantic pixel-position mouse input has no encodable form under unknown pixels
and produces no PTY bytes. Raw cell-byte input, keyboard, and paste are unaffected.

Geometry has two admitted initiators and one native commit owner. The terminal-scoped viewport
restore target starts as the complete launch geometry. Every successful request from the current
resize-lease owner replaces that target; a geometry-changing request does so only after the PTY and
Ghostty commit, while a request already equal to canonical geometry may still replace a stale
target without a platform effect, generation change, or geometry revision. Lease transfer alone
never synthesizes a measurement or changes the target.

PTY output may instead request Ghostty's enabled 80/132-column mode. The Host stream adapter
recognizes the parsed mode action rather than reparsing bytes, serializes it with attachment resize,
applies the new OS PTY grid and pixel extent, then invokes pinned Ghostty's DECCOLM operation while
the reader batch still owns its commit. Cell pixel metrics remain unchanged and DECCOLM never
overwrites the viewport target. Every explicit DEC mode `40` set, reset, or saved-mode restore runs
the same transaction toward the saved complete viewport grid and cell-pixel geometry. An
already-equal restoration has no platform effect or geometry revision. A geometry-changing restore
releases synchronized-output suppression and, when mode `2048` is active, admits an exact report
for the committed geometry. Multiple column-mode and mode-40 actions in one batch apply in parser
order, and only the batch's final coherent geometry becomes observable.

After an attachment resize commits revision `r`, Host synchronization accepts an engine observation
at `r'` only when `r' >= r`. An observation at `r` must contain the requested complete geometry. PTY
output may commit between the resize and that observation; when it advances to `r' > r`, the newer
complete geometry and revision are canonical and are copied into Core without rewriting them or
aborting the Host. The resize acknowledgement continues to identify the accepted request commit at
`r`, while subsequent projection carries the newer observation. An application clear or reset that
commits generation `g` and revision `r` follows the same rule: the observation that follows may
already be at `g' >= g` and `r' >= r` because PTY output committed in between, Core adopts it, and
the control result still names `g` and `r`.

For each running terminal, the broker grants at most one mutable resize lease. Attachment admission
retains the immutable `requestResizeLease` fact separately from current ownership, so an exact
observer attach remains idempotent after a later transfer. A resize-capable attachment may
explicitly claim ownership. Claiming current ownership is an event-free idempotent response; a
transfer reserves its response and both ownership-event records before mutation, atomically moves
the lease and successful-claim rank, publishes the previous owner's attachment-scoped
`ResizeLeaseChanged(false)` fact, publishes the claimant's `ResizeLeaseChanged(true)` fact, and only
then publishes the complete capability response. Rejection or reservation failure preserves the
prior owner and rank.

Detaching the current owner atomically selects the eligible observer with the newest successful
claim rank; observers never granted ownership tie-break by earliest broker admission sequence. The
Host reserves the ownership event and detach response before mutation, publishes the promoted
owner's event, and only then publishes the detach acknowledgement. If no eligible observer remains,
the terminal has no attachment resize owner until a later attach or explicit claim requests the
lease. Settled terminals reject claims and do not promote a new resize owner.

The reader commit may release its terminal-state mutex only around that platform effect. A guarded
reader transaction prevents shutdown or an unrelated failure fence from treating the temporary
unlock as a completed batch, while `resize_effect_in_flight` prevents an attachment resize from
overtaking it. A failed platform effect skips the Ghostty mode mutation and the remainder of the
batch, then enters typed resize failure containment because the child cannot receive an ordinary
request rejection. A Ghostty resize failure after a successful platform effect first attempts to
restore the previous PTY geometry and still fences the engine because canonical screen memory may
be unsafe. On success, Core copies columns, rows, cell pixels, and revision from one engine
observation before projection or lifecycle settlement; a generation-changing snapshot is the
client-visible resize notification. Receiving that snapshot does not itself manufacture a reverse
attachment resize request.

Application-requested `clear` and `reset` are semantic Host operations, not PTY input. Both require
an input-capable attachment to a running terminal and execute while holding the same canonical
Ghostty mutation boundary as PTY output. They never write escape bytes to the child, enter the
client-input or terminal-reply queues, or feed synthetic bytes through a parser that may already
hold a partial child sequence. `clear` invokes Ghostty's complete active-screen erase and homes the
cursor while preserving the active screen, terminal modes, title, current directory, geometry, and
cell pixels. `reset` invokes Ghostty's full reset: it returns to the primary screen, discards the
alternate screen, clears screen and retained history, and restores modes, title, current directory,
cursor shape and blinking to their retained profile defaults, dynamic colors to the latest runtime
theme, tab stops, palette-related terminal state, and interaction ownership to their reset values;
geometry and cell pixels remain unchanged.

Each accepted operation advances terminal generation and revision exactly once, refreshes the
history model, invalidates projection bases and generation-pinned row or export work, and releases
selection or history anchors that no longer name retained Ghostty state. The next projected frame
is therefore a full canonical snapshot shared by every attachment. The initiating client also
repairs its browser-owned transient state before `reset`: it cancels IME composition, releases
pressed key and mouse state through ordinary semantic input, clears its selection through the
ordinary selection command, clears search and hover presentation, and resumes following the
bottom. The Host operation itself never drops input that was already accepted.

Authorization, running-lifecycle validation, and generation/revision overflow checks complete
before Ghostty mutation. Once mutation starts, its domain commit is infallible. A lost response
leaves the outcome unknown and must not be automatically replayed: repeated clear or reset may
converge to the same pixels but still advances revision and delivery identity. Projection
`store-reset` remains client recovery for an invalid encoded-frame base and is never interpreted as
either terminal operation.

Creation reserves registry and reply capacity before committing either retained form. Immediate
creation spawns before admission; if spawn succeeds but admission cannot complete, the process tree
is force-contained before the operation returns. Deferred creation admits the prepared launch and
identity without a process effect. Start reserves its accepted reply and required `TerminalStarted`
event before spawning, then commits the exact request geometry only after the complete engine exists.
If spawn fails, those records are rolled back and the retained preparation remains startable. Engine
workers may mutate only engine-owned queue or canonical VT state under the engine's synchronization.
They publish immutable lifecycle observations and do not mutate registry, lifecycle, broker, or
attachment state. The Host linearizes commands, runtime observations, timers, and acknowledgements
at one transition boundary.

Without a control request, a normal self-exit is legal only when no broker and no retained
terminal remain; `drain` and `exit` end the Host as [Host lifecycle](#host-lifecycle) describes. During fatal
process teardown, a failure while stopping one terminal is recorded but does not prevent the Host
from attempting to stop and join every other terminal. Errors are aggregated after every retained
runtime receives its attempt. A failed teardown pass is not described as clean resource release. If
the failed pass leaves an unconfirmed process tree, the Host does not exit through that boundary:
it retains the cleanup ownership and retries on the bounded backoff schedule for a bounded window
before reaching the permanent-failure state, so an unconfirmed tree is never silently orphaned
(see "Fatal-teardown retained cleanup (THDD-001)").

## Egress transaction

Outgoing records are built as a transaction over connection-scoped delivery state.

- Request dispatch synchronizes runtime observations before the command but emits only records
  caused by that request. Lifecycle publication, projection, and interaction scheduling run in a
  later poll, so an asynchronous encoding or scheduler failure cannot discard an already committed
  command reply.
- A record is first encoded and checked against record and byte limits. Large binary producers
  either write directly into a response reservation or return one owned allocation with transport
  header headroom. Egress adopts that allocation without copying. Immediate adoption transfers
  ownership when the record is appended; provisional adoption transfers it with a capacity
  reservation whose cancellation releases the exact allocation. Rejection or batch fullness
  leaves release with the producer.
- Its flight or acknowledgement state becomes committed only if that exact record is included in
  the batch handed to Local IPC.
- An ephemeral bell cursor follows the same append-before-commit rule even though it has no client
  acknowledgement: one appended event advances one attachment cursor by exactly one sequence.
- A pending clipboard-write intent has one runtime-wide preparation owner rather than one cursor per
  attachment. Failed append rolls it back; one successful append consumes it, so multiple readable
  attachments and reconnect cannot multiply a privileged application effect.
- A pending application signal follows the same prepare, append, and commit discipline without
  attachment selection. New admitted private-APC input joins the bounded FIFO behind predecessors;
  failed encoding or append preserves the queue head, and only the exact appended
  `TerminalApplicationSignal` consumes that head.
- If the next record does not fit, the already prepared prefix is returned normally and the next
  item remains eligible for a later batch. A full batch is scheduler backpressure, not a connection
  error.
- If an individual record can never fit, the owning capability enters a typed blocked state without
  consuming a sequence or corrupting a base.
- Before handoff, allocation or encoding failure rolls back all provisional delivery transitions
  and releases exactly one owner-held payload allocation. No large payload is reconstructed merely
  to cross the engine-to-egress ownership boundary.
- Projection adoption remains provisional until a terminal read-commit guard is held. Guard
  rejection cancels the reservation; guard success makes outgoing-record and Core-flight commit
  allocation-free and serial with failure publication.
- After handoff, any short or failed write closes the broker session. All of its attachments and
  delivery flights are destroyed. Retained terminals and their canonical state survive.

No caller may commit a frame, row flight, export chunk, or event and then discard the batch that was
supposed to carry it.

### Semantic trace vocabulary

Executable traces, reference reducers, shrink output, replay inputs, and formal counterexamples use
these exact stable action names:

- `Connect`, `Disconnect`, `Create`, `Attach`, `Detach`, and `Dispose` change composition
  membership or authority;
- `SetProjectionDemand`, `AcceptInput`, `Resize`, `UpdateConfiguration`,
  `ApplyTerminalControl`, and `RequestTermination` exercise terminal-scoped commands;
- `ObserveChildExit`, `ObservePtyDrain`, `ObserveRuntimeFailure`,
  `ConfirmFailureContainment`, and `PublishOutcome` linearize asynchronous lifecycle facts;
- `Poll` advances scheduled observation and delivery, `BeginShutdown` changes Service lifetime, and
  `Reconcile` is the required observation boundary after an outcome-unknown operation.

Every recorded step carries exactly one of `applied`, `replayed`, `rejected`, or `unknown`.
`rejected` leaves the reference state unchanged. `unknown` makes exact refinement intentionally
unavailable until a recorded `Reconcile` replaces uncertainty with a coherent composition
observation. The executable reference state contains only action-determined abstract facts; owner
queues, runtime resources, locks, and monotonic implementation counters remain outside it and are
checked by their owner-local oracles.

One externally atomic call may linearize several named actions. The reducer applies that complete
ordered action batch before comparing its single stable post-call observation. For example, a
successful `Poll` may also contain `PublishOutcome`; comparing between those inseparable commits
would invent a product state that never existed.

## State transitions

### Broker session

| Current state      | Input                                                | Next state       | Required effect                                           |
| ------------------ | ---------------------------------------------------- | ---------------- | --------------------------------------------------------- |
| no broker          | accepted local transport with an admitted offer      | `awaiting_hello` | Allocate a fresh physical session identity                |
| no broker          | refused offer, control request, or no frame in 2 s   | no broker        | Send at most one reply and close only this transport      |
| `awaiting_hello`   | valid compatible hello                               | `active`         | Commit negotiated limits and broker metadata              |
| `awaiting_hello`   | timeout, malformed or incompatible hello, disconnect | no broker        | Close only this transport; terminals are unchanged        |
| `active`           | disconnect, lost framing, or a failed read or write  | no broker        | Destroy all session attachments; terminals are unchanged  |
| `active`           | request that cannot be carried out before its commit | `active`         | Answer that correlation id; the session serves the next   |
| any broker session | another offer                                        | unchanged        | Reject it with `capacity` on a control connection         |
| any broker session | control request                                      | unchanged        | Answer it on a control connection from published facts    |
| any broker session | `drain` or `exit` request                            | unchanged        | Post it to the dispatch thread; answer once it is applied |
| `active`           | the Host lifecycle ends the Host                     | no broker        | Linger at most 1 s for the Worker to close, then close    |

### Host lifecycle

The `drain` and `exit` control requests move the Host through three process states, which `query`
and an offer's admission read. States only move forward, so a repeated, late, or reordered request
never undoes another.

| Current state          | Input                        | Next state | Required effect                                                    |
| ---------------------- | ---------------------------- | ---------- | ------------------------------------------------------------------ |
| `ready`                | `drain`                      | `draining` | Close terminal admission, then answer `drain-result` (`draining`)  |
| `ready`, `draining`    | `exit`                       | `stopping` | Answer `exit-result`, then end the Host with every terminal        |
| `draining`, `stopping` | `drain`                      | unchanged  | Answer `drain-result` with the current state                       |
| `stopping`             | `exit`                       | unchanged  | Answer `exit-result`                                               |
| `draining`             | no retained terminal remains | Host ends  | Close the broker session, then return from the serve loop normally |

`ready` admits new terminals. `draining` fails a `CreateTerminal` that would add a retained terminal
with the non-retryable `host-draining`; a replay of a retained creation, start, input, attachment,
and disposal continue. An offer to a `draining` or `stopping` Host is rejected with `stopping`,
after the `capacity` check, and control requests are still answered. "Last retained terminal" means
an empty registry: a settled terminal the broker has not disposed keeps a draining Host running, and
a creation admitted before `drain` counts as a terminal until it settles.

Only the dispatch thread changes the state. Without a broker session it applies a request on the
control connection itself. During one, a control lane posts the request and answers once the facts
the dispatch thread publishes show it applied, waiting at most 10 s and otherwise closing without a
reply; the dispatch thread applies posted requests between two Worker requests and while it waits
for the Worker to send or take a record, never inside one request, and again while it joins the
lanes. A `drain` answer therefore means no later `CreateTerminal` adds
a terminal.

A `query` answer also carries `dispatch-progress`, the turns the dispatch loop has completed. A turn
completes wherever control requests take effect: each turn of the accept loop and of the session
loop, and each wait for the Worker to send or take a record. A dispatch thread held inside one step
stops the count, and a Worker that is slow to send or take a record does not.

A `query` that asks for `usage` is also answered with the processor time and memory of the Host and
of the processes its terminals contain. Only the dispatch thread samples them: on the control
connection itself without a broker session, and during one wherever it applies posted requests,
for every lane that asked since its last sample. A lane waits at most 500 ms for a sample taken
after it asked and otherwise answers without `usage`. A terminal counts what its containment holds:
on Windows its Job, whose accounting also keeps the time of members that ended, and private commit
of the members listed now; on macOS and Linux the session its root leads, each member with the
children it reaped, and each member's physical footprint on macOS or its resident memory less the
shared pages on Linux. Members are read at most 256 per terminal, a member that cannot be read adds
nothing, and the Host's own time includes the children it reaped, so the total grows while the Host
runs. The Worker and the Keeper are not counted.

When the state ends the Host, the dispatch thread stops reading Worker requests, waits at most one
second for the broker to read what was already written and close, and closes the session; without
a broker it returns at once. The process then runs its ordinary teardown, which ends every retained
terminal and confirms its containment. After `exit`, those terminals end without `TerminalExited`
events reaching the broker.

The lifecycle has one owner and three forward-only states, and a lane only waits for a published
state, so it keeps no TLA+ model; `TH-025` maps to implementation tests.

### Terminal session

| Current state              | Input                                                        | Next state                                  | Required effect                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| absent                     | valid create with explicit geometry                          | `running`                                   | Prepare capacity, allocate one retained record, spawn exactly one runtime at that geometry, then atomically admit its embedded session and both indexes before replying |
| absent                     | valid create with deferred geometry                          | `awaiting_start`                            | Prepare capacity, allocate one retained record, retain the complete prepared launch, and atomically admit its embedded session and both indexes without spawning        |
| any retained state         | exact launch replay with an empty overlay                    | unchanged                                   | Return the retained identity without reconstructing or extending the original overlay capability                                                                        |
| any retained state         | exact launch replay with a matching non-empty overlay        | unchanged                                   | Return the retained identity after matching the target-normalized overlay digest                                                                                        |
| any retained state         | launch conflict or non-empty overlay-digest conflict         | unchanged                                   | Return a typed creation conflict without mutating identity, runtime, or process environment                                                                             |
| `awaiting_start`           | start with valid geometry; spawn succeeds                    | `running`                                   | Spawn the only runtime and atomically commit the same initial geometry to lifecycle and engine observation before replying                                              |
| `awaiting_start`           | start spawn fails                                            | unchanged                                   | Return a typed retryable failure; retain identity and prepared launch and expose no geometry, child, PTY, attachment, or frame                                          |
| `running` or later         | exact repeated start geometry                                | unchanged                                   | Return `already-started` without another process effect; conflicting geometry returns non-retryable `start-conflict`                                                    |
| `awaiting_start`           | valid runtime-theme compare-and-set                          | unchanged lifecycle                         | Replace the complete owned preparation theme, then commit its operation ID and next theme revision to the adjacent session                                              |
| `running` or `finishing`   | valid runtime-theme compare-and-set                          | unchanged lifecycle                         | Apply the complete engine defaults/current colors under one Ghostty mutation boundary, then infallibly commit the same complete semantic theme state                    |
| any retained state         | exact replay of the current theme operation and data         | unchanged                                   | Return `already-applied`; the replay check precedes lifecycle and stale checks and performs no physical or semantic mutation                                            |
| theme-mutable state        | stale theme revision                                         | unchanged                                   | Return `stale` plus the complete current theme state; conflicting current operation identity or any failed preflight also preserves both owners                         |
| `running`                  | child exits or output closes normally                        | `finishing(first)`                          | Retain exactly the first completion fact and reject new client input                                                                                                    |
| `finishing`                | complementary completion fact after writer quiescence        | `settled.exited`                            | Commit one immutable normal outcome                                                                                                                                     |
| `running` or `finishing`   | unrecoverable runtime failure                                | `containing_failure.stopping`               | Fence I/O, record failure, and initiate force containment once; do not publish a settled outcome yet                                                                    |
| `containing_failure`       | process tree and runtime resources confirmed contained       | `settled.failed`                            | Retain the typed failure and observed or explicitly unavailable process result                                                                                          |
| `containing_failure`       | owner cleanup phase fails                                    | `containing_failure.blocked`                | Retain the exact cleanup failure and schedule a broker-independent retry                                                                                                |
| `settled`                  | fatal teardown cannot confirm retained cleanup               | same outcome + `retained_cleanup.blocked`   | Retain the cleanup independently and schedule a broker-independent retry; never rewrite the outcome                                                                     |
| settled + retained cleanup | cleanup retry succeeds                                       | same outcome + `retained_cleanup.complete`  | Confirm cleanup while preserving the settled outcome and final revision                                                                                                 |
| settled + retained cleanup | bounded retry budget is exhausted                            | same outcome + `retained_cleanup.exhausted` | Keep ownership and the exact cleanup failure; reject disposal and never report clean release                                                                            |
| `running` or `finishing`   | graceful or force request                                    | same lifecycle with updated intent          | Perform each intent at most once; never dispose implicitly                                                                                                              |
| `settled`                  | input, resize, configuration, theme, or revision advancement | unchanged                                   | Reject the mutation; the captured final revision and terminal-owned visible state remain immutable                                                                      |
| `settled`                  | dispose while outcome publication is pending                 | unchanged                                   | Reject retryably before runtime shutdown or any removal side effect                                                                                                     |
| `settled`                  | dispose after outcome publication                            | absent                                      | Complete resource cleanup, remove the session reference and indexes, then destroy the retained record                                                                   |
| `awaiting_start`           | dispose                                                      | absent                                      | Remove the session reference and indexes, release the prepared launch, and destroy the retained record without termination                                              |
| any retained state         | broker disconnect                                            | unchanged                                   | Remove attachment capabilities only                                                                                                                                     |

### Attachment session

Attachment admission passes one canonical `Capabilities` value through Core
and Engine preparation. The Engine derives live-runtime admission from
`input || resize`, retained-readable admission from `read`, input-ledger
capacity from `input` only, and history state from `read` only. Resize has no
attachment-local Engine allocation. This final Engine check runs while holding
the terminal mutex, so a completion or failure that races after Core validation
cannot admit stale input or resize authority.

Core retains that admitted value as immutable attach-replay identity and initializes current
capability revision `1`. Protocol generation 1 permits only the input bit to change live; read
and resize remain equal to the admitted value. Every successful attach or update reply returns the
complete current capabilities and revision.

| Current state  | Input                                                                   | Next state                    | Required effect                                                                                                     |
| -------------- | ----------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| absent         | authorized attach with at least one capability                          | projection `paused`           | Create exactly one broker-scoped capability binding; a resize lease requires resize capability                      |
| any live state | exact current input-capability revision and value                       | same state                    | Return the complete current binding as an idempotent replay                                                         |
| any live state | exact next revision disabling input                                     | same projection state         | Repair and remove only this attachment's input ledger, then revoke Core input authority                             |
| any live state | exact next revision enabling input                                      | same projection state         | Prepare a fresh empty input ledger, then expose Core input authority; do not replay prior input                     |
| any live state | old, gapped, conflicting, or unchanged next-revision input update       | unchanged                     | Reject with a typed non-retryable capability-revision failure                                                       |
| any live state | current resize owner claims its resize-capable attachment               | same projection state         | Return the complete current capability binding without an ownership event                                           |
| any live state | another resize-capable attachment claims ownership                      | same projection state         | Atomically revoke then grant ownership, advance successful-claim rank, and publish both events before the response  |
| `paused`       | activate demand                                                         | `ready.snapshot(base = null)` | Lazily acquire terminal render resources as needed                                                                  |
| `ready`        | provisional frame wins the serialized read-commit guard                 | `in_flight`                   | Commit its reserved outgoing record, exact frame, base, and sequence together                                       |
| `in_flight`    | exact applied acknowledgement                                           | `ready`                       | Promote only the acknowledged base                                                                                  |
| `ready`        | capture cannot be represented within its semantic bound                 | `blocked`                     | Record the exact captured or attempted revision, which cannot exceed the current observation                        |
| `blocked`      | Core already observes a revision newer than the failure                 | `ready.snapshot`              | Lazily invalidate the failed capture and retry without requiring another terminal mutation                          |
| active state   | pause                                                                   | `paused`                      | Repair this attachment's held input and focus claim, then abandon the flight and invalidate its delta base          |
| any live state | owner detach selects this newest successfully claimed eligible observer | same projection state         | Grant current resize ownership and publish its scoped event before the detach acknowledgement                       |
| any state      | detach or broker loss                                                   | absent                        | Queue attachment-owned key/mouse/final-focus repair, then release pins, flights, selections, exports, and authority |

## Correctness invariants

Stable claim identifiers are used by tests, models, and review findings.

| Claim    | Invariant                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TH-001` | Each retained `TerminalId` names one registry membership whose stable session reference belongs to exactly one `RetainedTerminal`; that record contains exactly one `TerminalSession` and, in stable state, exactly one deferred launch preparation or started engine. No engine exists outside a create/start transaction or retained record.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-002` | Each mutable semantic fact has one authoritative owner; derived state cannot outlive or contradict that owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-003` | At most one broker session exists per endpoint, only an admitted `worker-host` offer opens it, and every attachment operation is authorized by that physical session plus its `AttachmentId`. While it runs, at most four control connections are served concurrently from facts the session's dispatch thread published, and post `drain` or `exit` for that thread to apply (`TH-025`); they never reach `HostService` or attachment authority, and an offer on one is rejected with `capacity` until every control lane has stopped. A running terminal has at most one current resize lease; explicit transfer revokes the old owner before granting the new owner, and owner detach promotes the eligible observer with the newest successful claim, using earliest admission only to tie-break never-granted observers, without changing immutable attach-replay identity. Accepted held input belongs to exactly that attachment; detach repairs and removes only its ledger before revoking authority.                                                                                                                                                                                                                                                                                                   |
| `TH-004` | Broker loss repairs and destroys only broker-scoped attachment state and capabilities; it never cross-releases another attachment or disposes a healthy retained terminal. An unrecoverable repair integrity failure uses the explicit runtime-failure containment path.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TH-005` | Creation is atomic and idempotent by `HostEpoch + CreationId + durable launch fingerprint` while the terminal is retained; explicit disposal releases that identity. A separate target-normalized, order-independent environment-overlay digest belongs to that retained creation generation. A non-empty replay must match it, while an empty replay is a wildcard only for an already retained creation and never reconstructs a capability. Deferred creation exposes no runtime geometry or process. Start commits exactly the supplied initial geometry once, exact replay is idempotent, conflicting replay is rejected, and failed spawn retains a startable owner without an orphan process.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TH-006` | PTY output, input encoding, projection, history, selection, and resize synchronization use one canonical Ghostty state and coherent revision/generation pair; a failed projection names its exact captured or attempted revision. A post-resize observation never regresses the accepted revision, requires exact geometry at the same revision, and adopts a newer canonical observation. Every frame, merged delta, and row window joins rows exactly where the canonical row above wraps.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TH-007` | Accepted client input occupies exactly one client-FIFO position and atomically commits any held-input cleanup ownership; rejected input occupies neither. A buttonless semantic hover may retire only while wholly unstarted and stale against the terminal-owned mouse-input epoch; every other accepted client entry remains ordered, a started entry completes without control-sequence truncation, and surviving client entries preserve relative FIFO order. Held input precharges bounded detach-repair capacity. Terminal replies have independent bounded admission and priority within a bounded reply burst after which the writer yields to a waiting accepted client entry; a reply that does not fit is dropped and counted and never fails the terminal; an unknown client-input result is never automatically replayed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TH-008` | Normal exit is published only after child completion, normal output closure, and writer quiescence, irrespective of observation order. Settlement captures one final revision; terminal-owned content, generation, geometry, configuration, and revisions cannot advance afterward.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-009` | An unrecoverable runtime failure is explicit, fences unsafe I/O, and cannot be reported as normal drain or normal exit. Unconfirmed containment admits no new frame handoff. Cleanup remains Host-owned and retryable without a broker; a settled outcome cannot be rewritten by a later cleanup symptom or removed before its exact publication commits, and disposal never silently orphans an uncontained process tree. Every POSIX member signal and liveness decision binds to one stable kernel identity before the authoritative membership observation. An invalidated matched reference cannot report signal success or empty containment and requires a fresh scan. Linux distinguishes an exact unreaped zombie from a reaped/reusable pidfd using same-reference signal-0, except that the retained leader is protected from reuse by its Host-owned delayed wait. A recycled numeric PID can never target or count its replacement through a stale reference; a same-session replacement requires a fresh stable reference.                                                                                                                                                                                                                                                                         |
| `TH-010` | An outgoing delivery transition commits if and only if its exact record is in the handed-off batch; batch fullness returns a committed prefix without dropping it. Projection record and flight commit are allocation-free while the engine read-commit guard holds the canonical `projection -> terminal` locks and validates generation and failure-fence epoch. A generation or fence change rejects an older provisional frame without advancing its sequence. A handed-off record is immutable for its scoped sequence and is never reconstructed with different bytes. `NeedSnapshot(S, decoder-rejected)` also discards the incremental projection before that snapshot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TH-011` | At most one frame, row request, or export chunk of each kind is in flight per attachment; only the exact scoped acknowledgement advances it. A published frame sequence identifies one immutable record for that Host epoch and attachment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TH-012` | Bounds and backpressure reject or defer the current operation without corrupting retained registries, canonical terminal state, delivery bases, or sequence numbers. A full outgoing batch preserves the exact unsent projection for retry without advancing delivery.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TH-013` | Every successfully acquired resource, including a POSIX stable member reference, has one release owner and is released at most once; a teardown pass attempts every retained runtime even when one attempt fails, and never reports failed cleanup as clean shutdown. FreeBSD descendant-zombie reaping is confined to the retained leader's reaper subtree and cannot consume that leader's wait result or another terminal subtree.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `TH-014` | All control JSON crosses one native protocol adapter, all binary data crosses its owning codec, and every registered role/encoding/success-kind/dispatch-operation association comes from the protocol registry; malformed, unknown, incompatible, mismatched, or unhandled records cannot reach domain transitions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TH-015` | Each Ghostty bell advances one terminal-owned sequence exactly once. A read-capable attachment receives each later sequence at most once, advances only with exact outgoing-batch append, and never replays a sequence that predates its admission or survives its destruction.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TH-016` | An input-authorized application clear or reset mutates only the Host-owned Ghostty state, advances generation and revision exactly once, invalidates dependent projection and interaction state coherently across attachments, never enters PTY input/reply queues, and is never automatically replayed after an unknown result.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `TH-017` | OSC 52 can publish only one bounded plain-text write intent for selection kind `c`; it never reads platform clipboard data. Reader-batch rollback publishes nothing, outgoing-batch rollback preserves the same request for retry, one successful handoff consumes it across all attachments, and reconnect does not replay it. The exact private APC prefix may transactionally append one decoded, bounded UTF-8 payload to a 64-entry FIFO in terminal sequence order; public notification channels, unrelated APC prefixes, malformed payloads, and reader rollback publish none, outgoing rollback preserves the exact queue head, and append consumes only that head. Neither that signal, terminal progress, nor the OSC 7501 program status record becomes Agent, provider, lifecycle, or notification authority; the Server alone decides how a program status record informs Agent state.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-018` | One accepted runtime-theme operation atomically replaces color scheme, default foreground/background, nullable cursor color, and all 256 palette entries at one independent Host theme revision. Replay, stale, conflict, validation, overflow, lifecycle, and runtime-coherence failures preserve the complete prior Core and physical state. Recovery publishes the complete current state; all attachments observe one coherent content revision, and OSC/reset/RIS resolve against the latest committed runtime theme. A color-scheme change first queues one report (`ESC [ ? 997 ; 1 n` for dark, `ESC [ ? 997 ; 2 n` for light) to each program that enabled mode `2031`, before the theme installs; palette-only changes and unsubscribed programs queue none, a stopped writer skips it, and an unqueued color-scheme notice is dropped while the theme still applies. `ESC [ ? 2031 l`, RIS, and the Host reset control end the subscription, DECRQM (`ESC [ ? 2031 $ p`) reports it from the same mode state, and neither attachment nor an exact theme replay sends one.                                                                                                                                                                                                                             |
| `TH-019` | Each attachment has one positive monotonic capability revision initialized to `1`. Input preparation and final queue commit require its exact current revision and enabled input bit. An exact capability-update replay is inert; stale, gapped, conflicting, and unchanged next revisions cannot mutate authority. Downgrade repairs and removes only the target attachment's held-input ledger before revocation, preserves already accepted FIFO entries without duplication, and upgrade creates a fresh empty ledger. Immutable admitted capabilities continue to define attach replay.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TH-020` | `TerminalEngine` OR-aggregates focus claims from attached, input-capable attachments whose Core projection demand is active. Only aggregate zero-to-nonzero and nonzero-to-zero transitions emit terminal `FocusIn` and `FocusOut`. Detach, broker loss, demand pause, and capability downgrade clear only the target claim after its key and mouse repair; a final focus repair is precharged and ordered last. Stale, disabled, paused, and detached input cannot create a claim, while activation and capability upgrade never replay one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TH-021` | The Host advertises only terminal capabilities with an owned, bounded, observable implementation. Glyph Protocol is disabled and cannot reply or mutate its glossary. XTGETTCAP answers one fixed `xterm-256color` subset with one bounded ordered response and exact hexadecimal encoding; an invalid first name returns a negative response, while a later invalid name terminates the successful prefix. It never installs capability data or introduces another VT owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TH-022` | External effects of modes `20`, `40`, `1004`, `2026`, and `2048`, plus DEC column mode `3`, refine the same canonical mode transition. Mode `20` charges CR-to-CRLF expansion before PTY-write admission. Mode `1004` orders its immediate aggregate report against prepared focus commits. Mode `2026` suppresses only projections and is bounded by explicit reset, full reset, successful geometry change, or a one-second monotonic deadline. Mode `3` serializes PTY and Ghostty 80/132-column geometry without replacing the terminal-scoped viewport target. Every explicit mode-`40` set, reset, or saved restore restores the complete latest successful resize-owner geometry; an already-equal target adds no geometry revision. Mode `2048` reports exact geometry on enable and every successful geometry commit. Resize failure enters its typed containment path without rolling back an already committed coherent geometry, and a report that does not fit is dropped and counted; no effect creates attachment-local terminal state.                                                                                                                                                                                                                                                           |
| `TH-023` | Pinned Ghostty is the only Kitty graphics state owner. Every accepted media, frame, animation, placement, query, and delete transition stays within finite loading, decoded-storage, cardinality, wire, and history bounds. A live or render-history capture names one exact terminal revision and graphics generation; every placement references an included owned image, has an in-bounds crop, contains no unresolved pin/path/handle, and belongs to exactly one signed-z paint layer. A due animation tick that changes displayed pixels advances the terminal revision exactly once, while a stutter advances none. Live OBKG and render-detail OBRW commit resources and placements atomically; text-detail OBRW contains no graphics. Reset, deletion, eviction, screen change, detach, reconnect, stale acknowledgement, or failed admission cannot retain, partially publish, or resurrect an invalid client resource base.                                                                                                                                                                                                                                                                                                                                                                           |
| `TH-024` | Cold primary-screen scrollback compression observes Ghostty's opaque activity token and a terminal-owned interaction serial only under a non-blocking terminal-lock attempt. Every successfully prepared non-empty client input and every committed PTY reader batch or visible Kitty animation tick advances that serial under the same lock. A changed Ghostty token, or a changed interaction serial while work is waiting or pending, receives at least 250 milliseconds of monotonic idle time before one bounded incremental step; interaction alone never wakes complete or unsupported work. Host maintenance offers at most one fair runtime opportunity per 20 milliseconds and never catches up in bursts; lock contention stutters without waiting or postponing an existing deadline. Pending work continues only on later fair turns; complete or unsupported work is dormant until compression-relevant Ghostty activity. Compression changes only page representation: revision, generation, geometry, logical rows, projection, history, selection, and delivery identities remain unchanged.                                                                                                                                                                                                   |
| `TH-025` | The Host lifecycle only moves forward from `ready` through `draining` to `stopping`, and only the dispatch thread moves it. Once a `drain` answer is sent, no `CreateTerminal` adds a retained terminal and every new offer is rejected with `stopping`; a draining Host ends once it retains no terminal, and a stopping Host ends with every terminal. A control lane answers `drain` or `exit` only after the published state shows it applied.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TH-026` | A prompt line occupies one client-FIFO position only when the root interactive shell is confirmed at a fresh, empty, quiet prompt at both preparation and publication; no other console program, alternate screen without that input start, input after it, moved anchor, or later prompt mark may admit it. A refusal names the first failing rule and occupies no position. Preparation never waits; only a prompt younger than the quiet period that passes every other rule is refused as retryable `settling`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-027` | While the Host retains a terminal, no program output, peer input, timeout, or transient accept failure ends it. A failure after a committed terminal change, an Engine observation Core refuses, or a post-commit contradiction in Core's own state fails at most that terminal. An accept failure is recorded and retried after a backoff from 100 ms to 5 s while terminals stay maintained. An active-session request that fails before its commit, cannot be held, or carries an unknown required kind or flag is answered on its own correlation id, and the session serves the next request. The Worker session has no read or write deadline and closes only on a broken pipe, a failed read or write, lost framing, or a due `exit`. A panic or processor exception writes exactly one closed fatal record, carrying no program output, titles, paths, or peer bytes, before exit code `16`.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TH-028` | At most one Host reads a terminal. From its mark on, a quiesced terminal's reader stays parked until the Keeper that holds the mark answers `resumed`, or the Worker resumes it after that Keeper is lost or missed a deadline; a restored terminal reads nothing until the Keeper has answered `claimed` to its Host; and a Host holds in a Keeper only terminals it reads, so no second Keeper can resume a terminal that another Host reads.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TH-029` | A pause stops a terminal's reader, and resume undoes it. The reader commits every byte a paused read returned and parks under the terminal mutex, also inside a sequence or a character whose bytes the stream still keeps; inside a longer one it reads on through a standing pause until a batch ends it. A resume, or a pause withdrawn before the park, reads on with nothing lost or repeated; a failure fence or output abort ends a parked reader, and a resume never undoes an abort. A pause the platform refuses is withdrawn, and a refused resume or a cancelled read that returned bytes fails at most that terminal. Only a quiesce pauses a reader.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `TH-030` | A handover export reads a terminal only while its reader is parked, with no fence, resize effect, input change, or unapplied Kitty medium pending and its writer idle or stopped, and changes nothing, so after a refused or failed export a resumed reader reads on, and a stopped writer writes on, with nothing lost or repeated. Its record carries every section of the [handover record](handover-record.md), with the output it ends inside and the input its program left unread, and its import restores the same screens, history, modes, cursors, colors, title, directory, engine state, and Kitty images and placements, and goes on with the program's next byte, and with the input's next byte, as the old Host would have. An import checks every checksum, the generation, and every section, and refuses unfinished output that would do more than put the parsers inside it, a pending continuation or ConPTY signal, or an unknown required section, all before any worker or process starts, so a refused record creates nothing. It reads no snapshot under a foreign Ghostty pin and no page beyond 128 MiB, and an export leaves out, and an import drops, screen content that cannot travel rather than refusing its program's move; no mutation of the Host's sections ends the Host. |
| `TH-031` | Before a held terminal's pseudoconsole, signal, reference, or Job handle closes, or its Job is terminated, at natural exit, close, forced termination, containment, or Host exit, each Keeper holding it has released it, or 2 seconds have passed and the Host has reported `KeeperUnresponsive`. After one missed deadline the link fails later requests at once until the Keeper is attached again or replaced, and the terminal's end completes once that Keeper's handles close, which a new attachment has it do. Keeper I/O runs only on a link thread per attachment, and the dispatch thread never waits for a release: a forced end or shutdown that needs one stands and is retried once it is answered. A refused, unanswered, or failed hold leaves its terminal running unheld and reported; the values an unanswered hold named stay open until that Keeper ends; and a lost Keeper leaves every program running.                                                                                                                                                                                                                                                                                                                                                                                 |
| `TH-032` | Only the Keeper's `claim` moves a terminal. Before its mark applies, any failure frees the record and the reader reads on; once marked, the old Host reads again only after `resumed` or the Worker's resume without that Keeper. A refused claim discards the import and a claim left unanswered leaves it restored, so neither lets the new Host read; whichever answer first shows the new Host `claimed`, to `claim` or to `decline`, completes the claim, and the old Host then answers `claimed-elsewhere` and only drops its copy.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TH-033` | No drop, discard, `exit`, or ordinary or fatal teardown of either Host ends or contains a program the other Host serves or may serve. A drop or a discard joins the terminal's threads with no I/O on its pipes and closes only the Host's own handles: never the pseudoconsole or the Job, with no signal, no input, and no `TerminalExited`. Every path that ends a Host's terminals resumes a quiesced one through the Keeper and ends it only after `resumed`, drops a moved one or one whose resume got any other answer or none, and discards a restored import. This narrows `TH-009` and THDD-001: a dropped or discarded terminal's process tree belongs to the Host that serves it, so leaving it uncontained orphans nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TH-034` | The Keeper applies one request at a time across all its connections, under one lock held across no I/O and no wait, so a `claim` and a `resume` of one mark never both succeed. Nothing a peer sends or does ends the Keeper, and only the Worker's `discard` under `recovery` ends a holding: a peer that fails admission, sends an invalid or late frame, goes beyond a bound, or does not take its reply loses only its own connection; a process of another user or of a lower integrity level cannot send it a frame; a hold checks its own duplicates without reading, writing, or naming a pipe, so a blocked read of a held pipe cannot stall it; a Host's end orphans its holdings without closing them; `exit` closes only the Keeper's duplicates and terminates no Job or process; and the Keeper ends by itself only once drained with nothing held, or after 30 seconds without holdings, registered Hosts, or a Worker connection.                                                                                                                                                                                                                                                                                                                                                                |
| `TH-035` | A journal tells its terminal as of the last output its Host added, at most one batch behind what the Host took from the program, or since when it does not. No work on a journal delays the terminal for longer than one base takes under its lock, and none fails the terminal, a move, or a recovery: a Host without memory for one runs on without it, and a recovery that cannot use one starts blank and has the program draw again. Output that ends the Host that applies it ends at most two more, so a journal never keeps a program from its next Host.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Scenario decisions

| Scenario                                          | Contract decision                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop restarts while terminals run              | Host retains terminals; the new broker handshakes, inventories, and creates new attachments.                                                            |
| A same-user process knows the endpoint            | It is inside the current trust boundary; application-level isolation is not promised.                                                                   |
| A second broker connects while one is active      | Its offer is rejected with `capacity`, and it dials again after the active session ends.                                                                |
| A control request arrives during a Worker session | A control connection answers it from the facts the session last published; it gains no broker authority.                                                |
| An operator drains the Host                       | Refuse new terminals with `host-draining` and new offers with `stopping`; keep retained terminals; exit once none remains.                              |
| An operator sends `exit`                          | Answer, close the broker session, and end every retained terminal and the Host through ordinary teardown.                                               |
| Protocol negotiation fails                        | Close that broker transport; retained terminals remain.                                                                                                 |
| A response is lost after input admission          | Outcome is unknown; Desktop must not automatically replay the input.                                                                                    |
| Mouse tracking changes after hover admission      | Retire only an unstarted stale buttonless hover; complete a started sequence and preserve every ordered input entry.                                    |
| OSC 133 reports a local prompt after child loss   | Clear orphaned mouse tracking and show a hidden cursor only after a successful no-active-command observation; nested or unknown state preserves both.   |
| A theme response is stale, lost, or replayed      | Return or recover the complete authoritative theme state; exact replay is idempotent, while an unknown outcome must be reconciled before rebasing.      |
| Deferred terminal start fails to spawn            | Keep the retained identity and prepared launch in `awaiting_start`; publish no geometry or start event, and permit an explicit retry or disposal.       |
| A scheduler batch fills                           | Return the prepared prefix normally and defer the next record.                                                                                          |
| A client observes a repeated frame sequence       | The already committed immutable frame is acknowledged idempotently from fixed-header metadata; it is not decoded or committed again.                    |
| PTY read, write, or resize integrity fails        | Record a typed failure, fence I/O, confirm process-tree containment, then publish and retain the failed terminal for observation and disposal.          |
| Core refuses an Engine observation                | Keep Core's last accepted observation and log the refusal; a running terminal fails alone as `synchronize_worker`, and a settled one keeps its outcome. |
| A column shrink without reflow cuts a wide pair   | Project the remaining half as a narrow cell, so every viewer accepts the frame and row window.                                                          |
| A reflow would exceed a page's hyperlink capacity | Drop the hyperlinks of the oldest primary-screen rows, keeping their text, until the screen fits half a saturated page; log the dropped count.          |
| A program floods terminal queries                 | Drop and count each reply that does not fit the reply budget; the program keeps running.                                                                |
| An accept fails while terminals are retained      | Record it, renew the endpoint, and retry after a bounded backoff while terminals stay maintained.                                                       |
| A Worker request cannot be carried out            | Answer its correlation id with a typed failure before any commit; the session serves the next request.                                                  |
| One runtime fails during Host shutdown            | Continue shutdown for all other runtimes, then report the aggregate failure.                                                                            |
| Host crashes                                      | A terminal a Keeper holds is recovered by the next Host; the others end. A Host fault leaves one closed fatal record.                                   |
| Operating system crashes                          | PTY continuity and recovery are not promised. Platform cleanup still applies where the OS provides it.                                                  |

## Required correctness evidence

The implementation is not considered conformant until claims map to executable evidence. File
coverage alone is insufficient.

Only delivery, process identity, and the handover move retain TLA protocol cores of current behavior; the handover model checks the move that [moves between Hosts](#moves-between-hosts) describes. Other workflows use the concrete tests below and their adjacent owner suites. They cover named/generated traces, not exhaustive interleavings from the retired models. All behavior obligations remain; changing evidence methods does not turn an unexecuted check into a pass.

| Evidence                                                                                | Required coverage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Delivery TLA+ model](../formal/tla/TerminalHostDelivery.tla)                           | `TH-003`, `TH-010`, `TH-011`, post-authorization by the current physical connection and `AttachmentId`, `brokerActive` as a bounded delivery scope rather than a wire epoch, batch prefixes, acknowledgement races, pause/detach, reconnect, and transport failure; the coordinator rejects prior-connection requests before this model boundary, control connections never reach it, and checked bounds live in the adjacent `.cfg`                                                                                                                                                                                 |
| [Process-identity TLA+ model](../formal/tla/TerminalHostProcessIdentity.tla)            | `TH-008`, `TH-009`, `TH-013`, a finite two-scenario proof family: the PID-race scenario acquires a stable member reference across numeric PID reuse and cannot confirm whole-session containment from one candidate, while the two-member scan retains the first error, continues through every candidate, releases every acquired reference, and confirms containment only after a complete error-free count finds no live member; later SID rebinding remains fenced, and checked bounds live in the adjacent `.cfg`                                                                                               |
| [Handover TLA+ model](../formal/tla/TerminalHostHandover.tla)                           | `TH-028`, `TH-030`, `TH-032`, `TH-033`: the move of one terminal between two Hosts under a Keeper and its recovery after the old Host ended, with crashes, lost and undecodable answers, both deadlines, a Keeper that reads a missed request late or never and is attached again, a second Keeper, and two quiesces; its invariants include one reader, only a claim committing, and a reader that remains while both Hosts run, so no drop or discard loses the last copy that can read; each design guard has a mutant configuration, and checked bounds and omissions live in the module and its adjacent `.cfg` |
| Registry and creation — `src/core/__tests__/registry_broker_test.zig`                   | `TH-001`, `TH-004`, `TH-005`: identity uniqueness, launch/overlay replay and conflicts, atomic creation failure and settlement-gated disposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Lifecycle and shutdown — `src/service/__tests__/runtime_aggregate_lifecycle_test.zig`   | `TH-005`, `TH-008`, `TH-009`, `TH-013`: start/settle/cleanup order, failure retention and attempting every runtime before shutdown completes                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Request outcomes — `src/service/__tests__/interaction_replay_test.zig`                  | `TH-005`, `TH-007`, `TH-010`, `TH-016`: prepare/commit/handoff, retryable rejection, unknown outcome and non-replayable clear/reset                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Runtime theme — `src/engine/__tests__/runtime_theme_test.zig`                           | `TH-018`: atomic defaults/palette/cursor update, exact replay, conflict and no-mutation failure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Inventory pagination — `src/service/__tests__/connection_request_test.zig`              | `TH-002`, `TH-012`: generation-bound cursors, complete membership, payload packing and stale-cursor rejection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Frame and activity publication — `src/service/__tests__/interaction_delivery_test.zig`  | `TH-006`, `TH-009`, `TH-010`, `TH-011`, `TH-012`, `TH-016`: exact acknowledgement, provisional commit, invalidation, failure containment and preserved newer flight                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Input and mouse ownership — `src/engine/__tests__/input_ownership_test.zig`             | `TH-003`, `TH-004`, `TH-007`, `TH-019`, `TH-020`: attachment-only repair, FIFO, capacity/priority, stale mouse epochs and writer cleanup                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Mode effects — `src/engine/__tests__/runtime_mode_effects_test.zig`                     | `TH-006`, `TH-007`, `TH-020`, `TH-022`: synchronized output, viewport/canonical geometry, reset/resize and failure containment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Graphics and history — `src/service/__tests__/graphics_decode_test.zig`                 | `TH-002`, `TH-006`, `TH-010`, `TH-011`, `TH-012`, `TH-016`, `TH-023`: generations, bounded capture/decoding, invalidation and exact row/export/search identity; history and renderer suites refine the corresponding seams                                                                                                                                                                                                                                                                                                                                                                                           |
| Compression scheduling — `src/service/__tests__/runtime_aggregate_maintenance_test.zig` | `TH-024`: nonblocking lock contention, idle/cadence boundaries, incremental continuation, fairness and unchanged canonical revision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Composition invariant oracle                                                            | `TH-001` through `TH-013` and `TH-016` through `TH-024` across owner boundaries: retained-runtime membership, broker identity, lifecycle and containment, configuration, terminal-theme, geometry, capability revision, input-ledger/focus eligibility agreement, graphics-generation/base agreement, compression representation-only agreement, and bounded projection observations after every stable Service step                                                                                                                                                                                                 |
| Stateful property tests                                                                 | `TH-001` through `TH-024` as applicable to each owner: registry/index coherence, lifecycle, terminal-control and runtime-theme command sequences, attachment capability-revision and focus-claim sequences, graphics placement/animation sequences, compression scheduling, projection sequences, history/export sequences, and invariant checks after every action                                                                                                                                                                                                                                                  |
| Deterministic fault-injection tests                                                     | Allocation, encoding, immediate-create and deferred-start spawn, queue admission, runtime-theme preflight, resize, PTY I/O, process observation, fail-conservative membership errors, scripted PID recycle immediately before graceful HUP, force STOP/KILL/CONT, and liveness, reply handoff, partial batch, and multi-runtime shutdown failures at every commit seam                                                                                                                                                                                                                                               |
| Native integration tests                                                                | Stable POSIX member identity and session/reaper-subtree process behavior, Windows Job/ConPTY behavior, endpoint ownership, peer identity, descriptor/handle cleanup, worker joining, and a real executable/Local IPC/PTY trace on every natively claimed platform                                                                                                                                                                                                                                                                                                                                                    |
| Cross-language protocol conformance                                                     | Every kind's role, encoding, and successful response; every native command, reply, event, identifier type, and declared union or error variant; every transport and binary format; both sides of every negotiated or hard bound; and each declared malformed-record rejection class                                                                                                                                                                                                                                                                                                                                  |
| Focused performance evidence                                                            | Bounded memory, no-demand behavior, fairness, large input backpressure, projection cadence, and history/export bounds without weakening semantic invariants                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Every TLA+ module header and stateful property-test suite must identify the transition vocabulary it
refines and the stable claim IDs it covers. Trace action names must use the transition vocabulary in
this document. Production changes that alter a state, owner, commit boundary, retry class, or
failure outcome must update this model and its evidence in the same change.

### Native evidence index

The following entries are the required executable refinements, not a claim that an unexecuted test
currently passes. A handoff may report conformance only after the package verification commands run
these entries successfully.

The following stable compatibility witnesses are aliases for existing Host invariants rather than
a parallel specification. The ordinary Host `test` gate executes the named native suites and
cross-language corpus; the linked models run when they change, as
[TLA+ models](../../../docs/VERIFICATION.md#tla-models) describes. These
witnesses control Host adapters, failure injection, and deterministic schedules, but make no claim
about application UI or operating-system effects beyond the native integrations named below.

| Stable witness                                                            | Host invariant and executable refinement                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `terminal-parity/PR-10-replies`                                           | `TH-006`, `TH-007`, and `TH-021`; [`../src/engine/__tests__/terminal_compatibility_test.zig`](../src/engine/__tests__/terminal_compatibility_test.zig), [`../src/engine/__tests__/terminal_stream_test.zig`](../src/engine/__tests__/terminal_stream_test.zig), [`../src/engine/__tests__/runtime_input_test.zig`](../src/engine/__tests__/runtime_input_test.zig), protocol conformance, and real-PTY reply routing execute the bounded pinned-Ghostty query corpus and ordered admission. |
| `terminal-parity/PR-12-deccolm`                                           | `TH-006` and `TH-022`; [`../src/engine/__tests__/runtime_mode_effects_test.zig`](../src/engine/__tests__/runtime_mode_effects_test.zig), projection/Core synchronization tests, and controlled implementation tests execute mode-3 geometry, mode-40 viewport restoration, parser order, serialization, and containment.                                                                                                                                                                    |
| `terminal-parity/PR-13-clear-reset`                                       | `TH-016`; [`../src/engine/__tests__/runtime_state_test.zig`](../src/engine/__tests__/runtime_state_test.zig), [`../src/service/__tests__/runtime_aggregate_lifecycle_test.zig`](../src/service/__tests__/runtime_aggregate_lifecycle_test.zig), protocol conformance, and request-outcome/frame-delivery implementation tests exercise authorization, one canonical mutation, complete snapshot invalidation, and unknown-result non-replay.                                                |
| `terminal-parity/IN-15-detach-repair`, `terminal-parity/IN-16-input-fifo` | `TH-003`, `TH-004`, and `TH-007`; [`../src/engine/__tests__/input_ownership_test.zig`](../src/engine/__tests__/input_ownership_test.zig), [`../src/engine/__tests__/input_queue_test.zig`](../src/engine/__tests__/input_queue_test.zig), [`../src/engine/__tests__/runtime_input_test.zig`](../src/engine/__tests__/runtime_input_test.zig), Service input tests, and controlled implementation tests execute attachment-only repair and the bounded terminal-global FIFO.                 |

`src/service/__tests__/composition_observation_test.zig` exercises native-runtime and explicit
model-only composition, while the shared checked request and poll harness applies the same oracle
throughout Service integration suites. The Core test harness delegates to the same owner-local
oracle used by composition checks, so the two evidence layers cannot silently define different Core
invariants.

`src/service/__tests__/composition_refinement_test.zig` executes the stable semantic vocabulary
against a native runtime, including applied, replayed, rejected, and outcome-unknown/reconcile
paths. The adjacent `composition_reference*.zig` files keep state shape, transition reduction,
observation comparison, and orchestration as separate review units inside the test directory.

`src/service/__tests__/composition_state_machine_test.zig` generates deterministic multi-owner
HostService command sequences, replays every candidate from a fresh Service, and checks refinement
after each stable action or atomic action batch. A failure is delta-debugged by range deletion and
command simplification, then emitted as an exact value for
`ORCHBEE_TERMINAL_HOST_PROPERTY_REPLAY`; an individual generated stream can also be reproduced with
`ORCHBEE_TERMINAL_HOST_PROPERTY_SEED`.

`src/__tests__/host_black_box_test.zig` closes the remaining in-process assumption. The build passes
it the actual `orchbee-terminal-host` artifact; the runner creates a private endpoint, launches the
Host as a child process, and uses only real Local IPC records. Its exact observation sequence is:
process start, endpoint connection and Hello acceptance, terminal creation/start and attachment,
physical disconnect, reconnect in the same Host epoch, idempotent creation replay and reattachment
with the same identities, PTY input acceptance, a successful child exit whose final revision proves
PTY output was drained into canonical state, explicit disposal, and idle Host-process exit. A
watchdog bounds Host shutdown, while record and endpoint deadlines bound every external wait.

The ordinary package `test` target runs this trace. Repository CI therefore supplies native
execution evidence on Linux, macOS, and Windows; `test:cross` compiles the same runner for FreeBSD
but does not promote that compile result to PTY, IPC, or ABI runtime evidence.

`src/__tests__/keeper_black_box_test.zig` is the [Keeper](#keeper)'s real-process evidence on
Windows x86-64, where the package `test` target, and `test-keeper` alone, run it through
`scripts/run-keeper-test.mjs`. The runner stages the built Keeper and the test beside the pinned
conpty in an owned temporary directory. The test acts as the Worker, and copies of itself act as
stand-in Hosts: each holds `cmd.exe` in a kill-on-close Job on the pinned conpty, keeps a
synchronous read of its output pending as a Host's reader does, and opens Keeper connections that
the test takes over. Every frame goes through real Local IPC. It replays every owner and claimant
sequence fixture with real handles; refuses mismatched identities; completes a hold while another
process's pipe query waits behind the pending read; keeps Host requests answered while the Worker
stops reading `status` replies; sends a `claim` and a `resume` of one mark at once 1,000 times;
sends every invalid fixture on a real connection; closes connections beyond the bounds; measures
reply times at full capacity while a spinning thread occupies every logical processor; and checks
an unregistered peer, the anonymous token, a Low-integrity child, a Host's end, `drain`, `exit`,
and both 30-second empty exits.

Run elevated, as on GitHub's Windows runner, the Keeper labels its pipe High with no-read-up, so
the Low-integrity child cannot open it at all; at Medium the pipe's default label lets that child
open it for reading only, and its write fails. Either way it sends no frame, and the anonymous
token is refused by the pipe's DACL.

`src/service/__tests__/keeper_link_test.zig` is the [Keeper link](#keeper-link)'s evidence on
Windows x86-64, where the package `test` target, and `test-keeper-link` alone, run it through
`scripts/run-keeper-link-test.mjs`, which stages the test beside the pinned conpty in an owned
temporary directory. The Host's service runs in the test with real terminals, so the test can read
the Host's own handles, end terminals every way, and contain one; the built Keeper and a stand-in
claimant from the Keeper test are real processes, and every Keeper frame crosses real Local IPC.
The test is the Keeper's Worker and registers itself as the Host. A Keeper that stops answering is
suspended, and a lost one is terminated. Neither the Host's service nor the Keeper changes with
integrity level here, so the test behaves the same run elevated.

`src/service/__tests__/handover_move_test.zig` and `handover_black_box_test.zig` beside it are the
[moves between Hosts](#moves-between-hosts)' evidence on Windows x86-64. The package `test` target
and `test-handover` run both in one executable, through the same runner, with the built Host staged
beside it; `test-handover-black-box` runs the second alone. Both start the Keeper and Host B from
the built executable in private directories under the staged test, and act as the Worker of all
three. In the first, Host A is the Host's service in the test, so a witness can count its handles,
read its screens, and feed its parser. In the second, Host A is a second process of the built Host,
and the test reads screens and history only as a Worker does: through attachments, their snapshot
frames, and the plain export of select-all. Its terminals run the probe programs of
`src/service/__tests__/handover_probe_windows.c`, which report their state in the window title, and,
with `-Dhandover-pause` in the release build mode, it reports each move's time from the quiesce
request to the claim's answer, waiting without sleeping, which bounds the pause, during a flood, at
the default scrollback, and at 100 MB of history. Each of its fixtures launches the probe once on
both Hosts before taking a baseline, since Windows keeps a key open in a process that first launches
a new image.

Named application-system refinements close the affected cross-owner boundaries without replacing
the native evidence below. The real-PTY `terminal-parity/SU-13-cursor-defaults`,
`terminal-parity/SU-16-startup-geometry`, and `terminal-parity/HS-07-selection-export` refinements
retired with the Desktop Electron suite; renderer geometry remains owner-local evidence. The controlled headed Canvas
`terminal-parity/SU-09-theme`, `terminal-parity/PR-11-bell`,
`terminal-parity/IN-10-read-only`, and `terminal-parity/IN-14-shared-focus` witnesses refine the
Host theme revision, bell sequence, capability revision, and aggregate-focus contracts through the
application boundary while capturing rather than claiming native theme, sound, notification, or
multi-window focus effects. Generated TypeScript/Zig conformance remains the authority that HTML
and raw VT formats are rejected before runtime access.

| Claims             | Required native evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TH-001`, `TH-002` | `src/core/__tests__/registry_broker_test.zig`, `lifecycle_observation_test.zig`, and `projection_state_test.zig`: registry/index coherence and all three stateful transition suites; `src/service/__tests__/runtime_aggregate_lifecycle_test.zig`: immediate/deferred ownership, failed creation/start, and replay identity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `TH-003`, `TH-004` | `src/engine/__tests__/input_ownership_test.zig` and `runtime_input_test.zig`: held-input ownership, late prepared-input rejection, precharged repair, and containment on repair failure; `src/core/__tests__/registry_broker_test.zig`: one-broker attachment ownership, explicit resize transfer, idempotence, denial, rank overflow, and recency promotion; `src/service/__tests__/connection_request_test.zig`: revoke-before-grant event order, replay, broker replacement, disconnect, and detach acknowledgement; `src/transport/__tests__/local_endpoint_test.zig`: failed-handoff preservation, and a Windows pipe that keeps listening across accept waits and gives a late first frame its 2 s deadline; `src/transport/__tests__/candidate_test.zig`: refused foreign offers, a control request before the Worker, `capacity` and `query` answers on control connections during a live Worker session, and a control lane's `dispatch-progress` that grows with dispatch turns and stops while the dispatch thread is held; `src/handshake/__tests__/handshake_test.zig`: every `schemas/connection` fixture and admission case                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-005`           | `src/model/__tests__/launch_test.zig`: all-numeric or all-null launch geometry, durable launch digest identity, target-normalized overlay validation, and order-independent overlay digest; `src/service/__tests__/runtime_aggregate_lifecycle_test.zig`: deferred ownership, failed-start retry, exact initial geometry, empty-overlay retained replay, matching and conflicting non-empty overlay replay, creation replay, and immediate creation failure; `src/service/__tests__/terminal_integration_test.zig`: real PTY disconnect/replay and isolated immediate spawn failure; `src/engine/__tests__/runtime_launch_test.zig`, `runtime_startup_test.zig`, and `runtime_state_test.zig`: canonical launch geometry, overlay application, one-shot startup, and partial-start cleanup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-006`           | `src/platform/__tests__/process_test.zig`, `src/engine/__tests__/runtime_state_test.zig`, and `runtime_input_test.zig`: active-command classification, canonical parsing, terminal replies, OSC colors, projection metadata, and terminal-driven resize ordering; `src/engine/__tests__/history_rows_test.zig`, `history_selection_test.zig`, and `history_export_test.zig`: rows, reflow, selection, and export; `src/core/__tests__/lifecycle_observation_test.zig` and `projection_state_test.zig`: observation and delivery rules; `src/service/__tests__/projection_test.zig`: immediate input invalidation, fresh inactive recovery before and after physical delivery, active-to-idle transitions, byte-bearing and zero-byte input, current OSC 133 prompt/command reclassification, platform-active precedence, and query failure; `runtime_aggregate_lifecycle_test.zig`: serialized projection races and full-geometry synchronization; `runtime_aggregate_attachment_test.zig`: rejected/focus input exclusion, accepted raw/non-focus invalidation, deterministic runtime-revision advancement between resize commit and Host synchronization, and monotonic adoption; engine stream/projection/selection unit tests and the paired pinned-Ghostty surface corpus remain required                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TH-007`           | `src/engine/__tests__/input_queue_test.zig`, `input_ownership_test.zig`, and `runtime_input_test.zig`: exact byte and entry capacity, bounded admission, priority, FIFO, settlement, and detach repair; `src/service/__tests__/runtime_aggregate_attachment_test.zig`: preparation rollback; `src/service/__tests__/input_request_test.zig`: raw/semantic failure equivalence and queue-admission-only acknowledgement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TH-008`, `TH-009` | `src/model/__tests__/lifecycle_test.zig`; `src/core/__tests__/lifecycle_observation_test.zig` and `registry_broker_test.zig`: lifecycle, immutable outcomes, and publication-gated removal; `src/platform/__tests__/process_test.zig`: retained leader/SID fencing, macOS stop-versus-exit and already-waitable pre-registration exit observation, fail-conservative membership errors, and deterministic member-PID recycle immediately before graceful HUP, force STOP/KILL/CONT, and liveness counting through the production stable-member algorithm; engine completion/containment tests plus `runtime_state_test.zig` and `runtime_failure_test.zig`: state freeze, including a looping Kitty animation and an open synchronized update after settlement, and broker-independent containment; `src/service/__tests__/event_delivery_test.zig`, `lifecycle_request_test.zig`, `runtime_aggregate_lifecycle_test.zig`, and `runtime_aggregate_cleanup_test.zig`: handoff, dispose, synchronization, exact cleanup phases, and fair retry; `src/transport/__tests__/transport_maintenance_test.zig`: brokerless maintenance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TH-010`, `TH-011` | `src/service/__tests__/outgoing_test.zig`, `projection_test.zig`, `interaction_transaction_test.zig`, and `event_delivery_test.zig`: prefix, reservation, rollback, serialized commit, scheduler fairness and generation- and fence-guarded provisional rejection; `src/engine/__tests__/selection_export_test.zig`, `history_rows_test.zig`, and `history_export_test.zig`: row/export identity, rollback, and ABA rejection; `src/service/__tests__/input_request_test.zig`: exact `decoder-rejected` flight abandonment and a freshly captured S+1 snapshot                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TH-012`           | Protocol limit tests; `src/engine/__tests__/input_queue_test.zig`, `runtime_input_test.zig`, `runtime_state_test.zig`, `projection_test.zig`, and `history_rows_test.zig`; `src/service/__tests__/projection_test.zig`: batch-full retry of the exact unsent projection; `src/service/__tests__/connection_request_test.zig`: payload-shortened inventory pages, exact emitted-count cursor advancement, and reply reservation failure; `src/__tests__/protocol_conformance_test.zig`: complete TypeScript/native limit and snapshot-reason equality                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TH-013`           | Engine startup/containment unit tests plus `runtime_state_test.zig` and `runtime_failure_test.zig`: ownership publication, partial startup, and contained destruction; platform process tests: failed exec, POSIX stable-reference release, deterministic PID-recycle containment, and Windows containment; `src/service/__tests__/runtime_aggregate_cleanup_test.zig`: all-runtime shutdown and retained cleanup; `src/transport/__tests__/local_endpoint_test.zig`: endpoint and connection cleanup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-014`           | Control decode/wire tests, protocol registry tests, and `src/__tests__/protocol_conformance_test.zig`; `src/service/__tests__/lifecycle_request_test.zig`: malformed, stale-epoch, unknown-optional, and role/encoding rejection before dispatch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TH-015`           | `src/engine/__tests__/runtime_state_test.zig`: Ghostty BEL effect counting; `src/service/__tests__/interaction_delivery_test.zig`: per-attachment baseline, ordered delivery, batch-full retry, and destruction behavior; Desktop and Web projected-terminal tests: exact scoped forwarding and client deduplication                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TH-016`           | `src/engine/__tests__/runtime_state_test.zig`: application clear/reset semantics and counter-exhaustion rejection; `src/service/__tests__/runtime_aggregate_lifecycle_test.zig`: input-capability authorization and exact Core observation synchronization; `src/__tests__/protocol_conformance_test.zig`: both control operations and exact accepted replies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `TH-017`           | `src/engine/__tests__/runtime_state_test.zig`: OSC 52 read/selection/base64/UTF-8/control rejection, exact 16 KiB boundary, first-pending ownership, retry identity, exact private-APC admission, public OSC/unrelated-prefix rejection, same-batch signal FIFO order and bound, and progress set/remove projection; `src/engine/__tests__/program_status_test.zig`: OSC 7501 chunk-independent scanning, terminators, bounds, pair grammar, field limits, root-only retention, stream-ordered query replies, report time, and prompt, RIS, Host-reset, and clear removal; `src/service/__tests__/event_delivery_test.zig`: real reader-batch private-APC application signal through control-event commit and consumption; `src/service/__tests__/interaction_delivery_test.zig`: clipboard outgoing-full rollback, one-recipient routing, consumption, and reconnect non-replay; protocol and Desktop tests cover the bounded signal event, strict v1 launch/correlation interpretation, clipboard event, and exact automatic application decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TH-018`           | `src/model/__tests__/theme_test.zig` and `src/core/__tests__/theme_revision_test.zig`: complete state validity, compare-and-set, exact replay, stale/conflict, overflow, and no-mutation rejection; `src/engine/__tests__/runtime_theme_test.zig`: atomic physical replacement, mode 2031 scheme reports, its end at reset-mode/RIS/Host reset with matching DECRQM answers, an unqueued notice dropped while the theme applies, palette-only silence, OSC override/reset, RIS/application-reset priority, failure preservation, and two-attachment revision agreement; `src/service/__tests__/runtime_aggregate_theme_test.zig` and `connection_request_test.zig`: deferred/running cross-owner commit, reply preallocation, recovery inventory, replay/stale/conflict/failure results; `src/__tests__/protocol_conformance_test.zig`: exact TypeScript/native theme request, result, state, and registry agreement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `TH-019`           | `src/core/__tests__/registry_broker_test.zig`: revision initialization, exact update/replay, stale/gap/conflict rejection, immutable attach replay, and invariants; `src/service/__tests__/input_request_test.zig`: two-attachment held ownership, target-only downgrade repair, prepared-input final reauthorization, queued-input preservation, disabled/stale wire rejection, fresh upgrade ledger, and current-revision acceptance; composition state-machine traces and protocol conformance cover revision visibility and exact cross-language bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `TH-020`           | `src/engine/__tests__/runtime_input_test.zig`: two-attachment aggregate focus transitions, duplicate claims, retained-ledger visibility reset, ordered key/mouse/focus repair, precharged final release, stale prepared-input rejection, and repair-failure containment; `src/service/__tests__/input_request_test.zig` plus composition traces: stale/paused rejection, demand-loss repair, detach and downgrade ordering, activation/upgrade without replay, and invariant agreement; `src/service/__tests__/terminal_integration_test.zig`: deterministic real-PTY two-attachment focus trace; headed `terminal-parity/IN-14-shared-focus`: two production projected surfaces and the application command trace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TH-021`           | `src/engine/__tests__/terminal_compatibility_test.zig`: disabled Glyph support/registration without reply or glossary mutation; bounded, chunked, multi-name, unsupported, malformed, and ordered XTGETTCAP/DECRQSS behavior against the fixed compatibility corpus                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TH-022`           | `src/engine/__tests__/runtime_input_test.zig`, `runtime_state_test.zig`, `runtime_mode_effects_test.zig`, and `projection_test.zig`: mode-20 expansion and post-expansion limits, mode-1004 immediate aggregate reporting and stale preparation, mode-2026 split-batch suppression/reset/resize/timeout, launch and same-canonical viewport replacement, mode-3 DECCOLM followed by mode-40 set/reset/saved restoration, parser-order convergence, serialized PTY failure, mode-2048 exact reports, and complete grid/cell-pixel geometry; `runtime_failure_test.zig`: a reply flood and an unfit size report are dropped and counted while the batch and resize commit; `src/service/__tests__/runtime_aggregate_lifecycle_test.zig`: Core adopts a newer terminal-driven viewport restoration without overwriting it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TH-023`           | `src/engine/__tests__/projection_test.zig` and `history_rows_test.zig`: pinned-Ghostty direct/file/temporary/shared-memory, raw/PNG/zlib/chunk, virtual/relative/crop/layer, animation-generation, live/history capture, deletion/reset/eviction, bounds, and source-independent differential cases; `src/service/__tests__/projection_test.zig`: monotonic due wake, one revision per changed tick, stutter, in-flight invalidation, retry, and two-attachment agreement; protocol conformance plus `src/protocol/__tests__/graphics_extension_test.zig`: exact signed-z OBKG and render-detail OBRW bytes; terminal store and both renderer backends: atomic cache replacement and three paint seams; controlled implementation tests: transition/refinement checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-024`           | `src/engine/__tests__/runtime_state_test.zig`: non-blocking lock contention, exact idle deadline, one-page-per-step bound, pending-to-complete convergence, cold-page backing savings, same-line output and prepared client-input idle restart, dormant interaction absorption, and unchanged revision/generation; `src/service/__tests__/runtime_aggregate_maintenance_test.zig`: global cadence, round-robin fairness, and no catch-up burst; controlled implementation tests: scheduling and representation-only refinement checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-025`           | `src/service/__tests__/host_lifecycle_test.zig`: every forward-only transition, terminal admission and end conditions, the `host-draining` refusal while a replayed creation is still answered, and the end after the last disposal; `src/transport/__tests__/candidate_test.zig`: `drain` and `exit` on the dispatch thread before the Worker, and on a control connection during a live Worker session, ending the session and the serve loop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TH-026`           | `src/engine/__tests__/prompt_gate_test.zig`: every refusal reason, `settling` as the last rule without a wait, publication-time refusal, and no reservation on refusal; `prompt_gate_witness_test.zig`: real cmd and managed PowerShell on system ConHost and the pinned bundle; `src/service/__tests__/input_request_test.zig`: the `prompt-unconfirmed` reply and its `reason` member.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `TH-027`           | `src/transport/__tests__/transport_adapter_test.zig`: an accept failure while a terminal is retained renews the endpoint, records the system code, and keeps serving; `src/transport/__tests__/local_endpoint_test.zig`: a request too large to hold answers `resource-exhausted`, and an unknown required flag or payload encoding answers `invalid-envelope`, on its correlation id, and each session then serves a ping; `src/transport/__tests__/transport_maintenance_test.zig`: a Worker that stops reading or stops partway through a record holds its session until `exit`, which ends it in the same step and cancels a pending write, while the retained terminal is maintained; `src/platform/__tests__/fatal_record_test.zig`: the closed record encoder and a real subprocess panic that leaves one record without its message and exits with `16`; `src/engine/__tests__/runtime_failure_test.zig`: a terminal reply flood leaves the program running; `src/engine/__tests__/program_output_fuzz_test.zig`: seeded generated program output, attachment resizes, and strictly validated frames through one terminal's reader commit either commit or fence only that terminal, and, in the release build mode, a reflow after a long hyperlinked listing keeps the terminal and its newest links                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TH-028`           | `src/service/__tests__/handover_move_test.zig`, on Windows, with two Host processes, one of them the test's own, a real Keeper, and real programs: a move in each direction in which the restored copy reads nothing and refuses termination until its claim, the old Host refuses termination and, while its Keeper answers, a drop, and every line the program printed appears once, in order, on the Host that reads it; after `KeeperLost` the next Keeper holds only the moved terminal that its Host reads; `src/service/__tests__/handover_black_box_test.zig`, on Windows, with both Hosts processes of the built executable: a numbered-line probe moved five times, four of them while it prints, and a full-screen program moved once, each keeping its program and OpenConsole, losing and repeating no line, and leaving its snapshot frame and select-all export unchanged; after a move, typed input and a resize reach the program through the new Host, and closing the terminal there ends the program and OpenConsole; and a failure forced at every step of a move, by abandoning it, ending the new Host before its claim, ending the Keeper, or ending the old Host once its record is read, leaving one reader with the same program and OpenConsole and every line once                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TH-029`           | `src/platform/__tests__/pty_test.zig`: a pause cancels a blocked read and stands for reads that stop at it, a resume reads on, a pause withdrawn before a read takes it leaves the next read reading, and an abort ends reads through a pause and survives a resume; `src/engine/__tests__/reader_pause_test.zig`: scripted reads cut a corpus of CSI, OSC, OSC 7501, both private APCs, DCS, UTF-8, and ESC sequences at every byte, and a pause parks at each cut and loses nothing; inside a sequence past 64 KiB it reports `mid_sequence` and parks once that ends; a pause the platform refuses is withdrawn and the reader reads on, a parked reader ends when its terminal fails or shuts down, and a refused resume fails only its terminal as `pty_read`; `conpty_reader_pause_test.zig`, on system ConHost and the pinned bundle: a numbered-line probe survives 1,000 pause-and-resume cycles, 100 amid its output, losing or repeating nothing, and a pause during a flood parks within 1 second and loses no line; the quiesce's forced failures join with the `handover` requests; `src/service/__tests__/handover_move_test.zig`, on Windows: a quiesce while the parser is inside a sequence too long to carry refused as `mid-sequence` with the terminal reading on, and every forced failure of a move ending with one reader and every printed line shown once; `src/service/__tests__/handover_black_box_test.zig`, on Windows: moves during a flood of colored lines lose, repeat, and damage no line, and a quiesce refused as passing leaves the terminal reading; and on the pinned bundle, which passes a program's partial sequence through, a program that stops inside its own sequence moves and completes it on its new Host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `TH-030`           | `src/engine/__tests__/handover_test.zig`: export then import restores prototype 2's corpus and a busy shell, compared by `terminal_equality.zig` in every row, cell, style, link, mode, cursor, and section, and both terminals go on identically; the corpus cut at every byte exports, and each import fed the rest ends identical to the source; an export past the page bound leaves out the oldest history with every place on a row counted from what it keeps, and one past it on the screens alone keeps the terminal's modes; a virtual placement is left out of an otherwise unchanged image section; input a program leaves unread, its terminal's replies included, written once and in order by the importing Host or, after an undone move, by the old one, and, with a real program on macOS and Linux, a blocked write stopped three times without losing a byte; an export and an import whose allocations fail in turn leave nothing allocated, the reader reading on, and nothing created; `handover_record_test.zig`: every truncation and bit flip of a record, unfinished output that rings a bell, a pending continuation in Ghostty's record, a queued ConPTY signal, input for a program that ended, and an unknown required section refused before any worker starts, an unknown optional section read past, mutations of the Host's sections under fresh checksums refused or restored without ending the Host, a foreign pin, a screen or history page that does not decode, and forged page capacities past the page bound each moving the program with what of the screen restored, without Ghostty allocating such pages, and the stored generation-1 sample imported with its whole screen; `reader_pause_test.zig` and `conpty_reader_pause_test.zig` for the park; the handover model's no loss or repeat, and a real move between two Hosts, join with the `handover` requests; `src/service/__tests__/handover_move_test.zig`, on Windows: a terminal moved between two Host processes, in each direction, losing and repeating no reply of its program; `src/service/__tests__/handover_black_box_test.zig`, on Windows: a move between two processes of the built Host leaves a probe's snapshot frame, modes included, and its history unchanged |
| `TH-031`           | `src/service/__tests__/keeper_link_test.zig`, on Windows: every running terminal held, its facts and holding id in the Keeper's status and the inventory, and each of the Keeper's seven duplicates the same object as the Host's handle in its role and no other, by `CompareObjectHandles`; natural exit, close, forced termination, containment, and Host exit each releasing first, ending the console, and completing; a Keeper that stops answering holding a close for its 2 s deadline, yielding one `KeeperUnresponsive`, letting the next terminal pass at once, and keeping both consoles open until it is ended; with such a Keeper, a forced end's whole-Job fallback and a containment returning at once, every dispatch turn staying short, and both ends going on after the deadline; a lost Keeper reported while every program runs on; an unanswered hold's values keeping the console open after its program ended until the Keeper ends; and a hold the draining Keeper refused leaving its terminal running unheld and reported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `TH-032`           | `src/service/__tests__/handover_move_test.zig`, on Windows: the `KeeperMark`, `ClaimPreparation`, `KeeperClaim`, and `KeeperResume` seams of the [commit-seam fault matrix](#commit-seam-fault-matrix); a claim under a mark the old Host resumed refused as `stale-mark` and its import discarded; a claim left unanswered never letting the new Host read, settled by discarding the import once the Keeper is ended and resuming the old Host without it; a mark and a resume left unanswered leaving the terminal stopped until the Worker resumes it without the Keeper; and both deadlines                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `TH-033`           | `src/service/__tests__/handover_move_test.zig`, on Windows: a dropped copy on either Host ending neither the program nor OpenConsole and returning that Host's handle count to its baseline; Host B's `exit` dropping a moved copy, and Host A's teardown discarding a restored copy and dropping a moved one, while their programs run on the other Host; either Host killed mid-move ending no program the other serves; and a settled terminal's import ending settled without a second `TerminalExited`; `src/service/__tests__/handover_black_box_test.zig`, on Windows: the old Host killed once its record is read, the Keeper ended at every step, and the new Host killed before its claim, each leaving the program and OpenConsole running and every surviving process's handle count at its baseline; and the old Host killed right after its quiesce leaving the program and OpenConsole running in the Keeper's orphaned holding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TH-034`           | `src/__tests__/keeper_black_box_test.zig`, on Windows: every sequence fixture of `schemas/keeper` against real handles; identity-mismatch refusals that keep nothing; a hold that completes while another process's synchronous read blocks the held pipe; a Worker that stops reading closed after the reply deadline while Host requests stay answered; 1,000 simultaneous `claim` and `resume` pairs of one mark, never both succeeding; every invalid fixture closing only its connection while a bystander is answered; immediate closes beyond the connection bounds and `capacity` beyond the Host, holding, and Host-connection bounds; the reply time at capacity under full processor load; an unregistered peer, the anonymous token, and a Low-integrity child; a Host's end orphaning its holdings; the `recovery` sequences, with a discarded holding's program ending, and `assign` and `discard` answered `unsupported` on a Worker connection that did not negotiate `recovery`; `drain`; `exit` ending no program; and the 30-second empty exit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TH-035`           | `src/engine/__tests__/journal_test.zig`: a terminal rebuilt from its journal equal to the original in the middle of a character and of a sequence, across resizes, and on both screens; a journal that ended a Host or misses output rebuilding less, never more; and generation 1's stored sample; `src/engine/__tests__/program_output_fuzz_test.zig`: the same equality at random moments of random output; `src/service/__tests__/handover_black_box_test.zig`, on Windows: programs whose Host stood still and was ended coming back on a recovery Host with every line written meanwhile, their screens, and their processes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

The deterministic commit-seam set is: creation preparation/spawn/admission; deferred-start spawn;
control-reply
reservation; raw and semantic queue reservation/publication with final capability reauthorization;
attachment input-ledger admission, focus aggregation, visibility repair, capability
downgrade/upgrade, and detach-repair materialization/publication/failure containment; application terminal-control
validation and canonical mutation; resize effect and unsafe rollback;
mode-effect reply admission, focus-mode revalidation, and synchronized-output deadline release;
graphics media acquisition/cleanup, animation advance, placement resolution, live/history provisional
capture, and atomic resource-placement commit; projection capture/encoding, provisional payload
adoption, and serialized read commit; row, history, selection, and export provisional mutation; batch
prefix/full behavior; lifecycle outcome
handoff; Local IPC partial write; process observation and containment; multi-runtime shutdown;
mouse-input epoch revalidation and unstarted-hover retirement; runtime-theme physical
application before semantic commit; the reader pause; the Keeper hold and release; and the
handover export and restore.
A new fallible seam must be added to this set and receive a
named failure test before the implementation may rely on `catch unreachable` after that seam.

### Commit-seam fault matrix

Each stable seam has one required failure disposition and one scheduling class. `rollback` restores
the pre-transition observation, `reject_without_commit` reserves or validates before mutation,
`preserve_for_retry` retains an owned value for a later handoff, `publish_prefix` exposes only the
fully committed prefix, `contain_and_retain` fences unsafe work while retaining lifecycle
ownership, and `commit_and_drop` commits the transition and drops, and counts, the optional effect
that did not fit. Allocation-index schedules fail a chosen allocation, deterministic-interleaving
schedules admit an explicit named event order, native-boundary schedules use a failing platform or
transport adapter, and single-owner schedules exercise an ordered local transaction.

| ID       | Stable seam                            | Required failure disposition | Scheduling class           |
| -------- | -------------------------------------- | ---------------------------- | -------------------------- |
| `CS-001` | `CreationPreparation`                  | rollback                     | allocation index           |
| `CS-002` | `CreationSpawn`                        | contain and retain           | native boundary            |
| `CS-003` | `CreationAdmission`                    | rollback                     | allocation index           |
| `CS-004` | `ControlReplyReservation`              | reject without commit        | allocation index           |
| `CS-005` | `RawInputReservation`                  | reject without commit        | single owner               |
| `CS-006` | `SemanticInputReservation`             | rollback                     | allocation index           |
| `CS-007` | `InputPublication`                     | rollback                     | deterministic interleaving |
| `CS-008` | `AttachmentRuntimePreparation`         | rollback                     | single owner               |
| `CS-009` | `AttachmentCoreCommit`                 | rollback                     | allocation index           |
| `CS-010` | `AttachmentInputRepairMaterialization` | contain and retain           | allocation index           |
| `CS-011` | `AttachmentInputRepairPublication`     | preserve for retry           | deterministic interleaving |
| `CS-012` | `TerminalControlMutation`              | reject without commit        | single owner               |
| `CS-013` | `ResizeEffect`                         | contain and retain           | native boundary            |
| `CS-014` | `ResizeRollback`                       | contain and retain           | deterministic interleaving |
| `CS-015` | `ProjectionCaptureEncoding`            | preserve for retry           | allocation index           |
| `CS-016` | `ProjectionPayloadAdoption`            | rollback                     | allocation index           |
| `CS-017` | `ProjectionReadCommit`                 | preserve for retry           | deterministic interleaving |
| `CS-018` | `InteractionProvisionalMutation`       | rollback                     | allocation index           |
| `CS-019` | `BatchPrefixFull`                      | publish prefix               | single owner               |
| `CS-020` | `LifecycleOutcomeHandoff`              | preserve for retry           | single owner               |
| `CS-021` | `LocalIpcPartialWrite`                 | preserve for retry           | native boundary            |
| `CS-022` | `ProcessObservationContainment`        | contain and retain           | native boundary            |
| `CS-023` | `MultiRuntimeShutdown`                 | contain and retain           | deterministic interleaving |
| `CS-024` | `DeferredStartSpawn`                   | contain and retain           | native boundary            |
| `CS-025` | `RuntimeThemeCommit`                   | reject without commit        | single owner               |
| `CS-026` | `ModeEffectReplyAdmission`             | commit and drop              | single owner               |
| `CS-027` | `FocusModeRevalidation`                | reject without commit        | deterministic interleaving |
| `CS-028` | `SynchronizedOutputDeadlineRelease`    | preserve for retry           | deterministic interleaving |
| `CS-029` | `MouseInputEpochRetirement`            | reject without commit        | deterministic interleaving |
| `CS-030` | `ReaderPause`                          | rollback                     | deterministic interleaving |
| `CS-031` | `KeeperHold`                           | commit and drop              | native boundary            |
| `CS-032` | `KeeperRelease`                        | contain and retain           | native boundary            |
| `CS-033` | `HandoverExport`                       | rollback                     | allocation index           |
| `CS-034` | `HandoverRestore`                      | reject without commit        | allocation index           |
| `CS-035` | `KeeperMark`                           | rollback                     | native boundary            |
| `CS-036` | `ClaimPreparation`                     | reject without commit        | native boundary            |
| `CS-037` | `KeeperClaim`                          | reject without commit        | native boundary            |
| `CS-038` | `KeeperResume`                         | contain and retain           | native boundary            |

`src/service/__tests__/commit_seam_matrix_test.zig` is the executable catalog. It requires a
one-to-one enum/table entry for every row above and locates the exact named test that supplies its
failure evidence. The shared scripted scheduler advances only through a declared event sequence;
concurrency evidence must use gates or that scheduler and never timing sleeps as ordering proof.

## Review rule

Review follows semantic boundaries rather than file order. For each transition, reviewers verify:

1. the authoritative owner and legal source state;
2. validation and reserved capacity before effects;
3. the external effect and its compensation or containment path;
4. one infallible domain commit;
5. reply/event handoff and unknown-result behavior;
6. resource cleanup for every failure edge; and
7. evidence for every affected claim ID.

File size is a mandatory review signal even when one semantic owner must remain intact. When an
owner no longer fits in one independently reviewable file, promote it to a directory and partition
its state declaration, public facade, and transaction implementations into named review units.
Keep one authoritative owner and make cross-unit commits explicit; merely moving code while
duplicating authority, permitting illegal state combinations, or hiding cross-owner commits is not
a boundary improvement.

The opaque runtime handle composes a private `process_handle.zig` adapter for process sampling, completion and termination. This adapter only converts the handle to private State and delegates to the existing process/lifecycle owners; it introduces no state, ordering change, or new process authority. This keeps process-facing growth out of the general runtime facade. A private `schedule_handle.zig` adapter owns the projection scheduler's deadline and capture readiness.

## Interactive PowerShell reader markers

On Windows, interactive PowerShell launches receive the Local Runtime's shared, process-local
`-NoExit -Command` bootstrap after normal profile execution. Worker-prepared argv is interactive
only when the command operand exactly equals the shared assets, preceded solely by admitted
interactive flags including `-NoExit`. The Host retains that argv without injecting it again; plain
interactive argv receives the same script. Modified scripts, extra operands and arbitrary
`-Command`/`-File` launches remain programs. The common initialization
preserves UTF-8 and invokes the original profile prompt before synchronizing process cwd. The
reader extension requires standard PSReadLine module/export ScriptBlock identity and closed
SHA-256 definition fingerprints for the two-argument 2.0.0 and status-aware three-argument 2.4.5
wrappers, normalizing only CRLF and outer whitespace. Unknown or custom definitions remain
untouched and emit no markers. Its invoked child scope keeps skipped or repeated installation
from returning out of the surrounding initializer. The wrapper captures `$?` as its first
statement, retains StrictMode/debugger behavior, then emits P/B at the already-rendered prompt's
input boundary. P marks prompt semantics without A's fresh-line action, so reader entry preserves
the cursor and prompt text. Ahead of both it turns Win32 key reports (DEC 9001) off: a program
ended by force leaves the console in that mode, which types a report into the next line in the
place of each key and never runs it. The Host cannot end the mode from its side of ConPTY, whose
own request for such reports to the Host stays on.
Windows startup, RIS and ResetTerminal default to retaining prompt cells during resize because
PSReadLine/ConPTY does not redraw them on every geometry change.
An explicit OSC 133 `A;redraw=...` still overrides that default until reset. Deterministic stream
and application-reset checks cover preservation, explicit redraw and default restoration.
The legacy reader delegates to
the original ScriptBlock; the recognized modern adapter calls native ReadLine with saved status
and the original module execution context. Both emit C in finally and preserve input/errors.
It preserves prompt output (including mise), PSReadLine key hooks, the user's history handler and all profile files.
Behind the reader the bootstrap runs the text of `ORCHBEE_SHELL_COMMANDS`, in which a launch defines
[commands of Orchbee's own](../../orchbee-worker/README.md#antigravitys-limits) and which clears the
variable, and then the Agent start.
Commands, scripts and unknown shells receive no bootstrap. Missing or restricted reader
support emits no markers. The reader
hook boundary also appears in [VS Code's PowerShell integration](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/terminal/common/scripts/shellIntegration.ps1);
Orchbee adopts read-phase markers and the bounded correlation described below; it does not report command text or environment, or remap keys.

The recurring `powershell-prompt.test.mjs` check covers reader output/exceptions, custom-module
refusal, initializer continuation and preserved hooks.
The bundled-ConPTY cursor suite also checks real Windows PowerShell and available PowerShell 7
startup, resize and draft input without moving the insertion position off the prompt line.
A real PSReadLine prediction-feedback witness checks failed/successful command status at the
native ReadLine boundary.

## Prompt-gated input

`PromptLineInput` types one shell command line only while the Host can confirm that the
terminal's root shell waits at a fresh, empty prompt; the
[protocol reference](../../../schemas/terminal/references/protocol.md) owns its payload, its seven
rules, and its refusal reasons. The terminal mutex owns one prompt-gate tracker. Reader effects
record each OSC 133 mark in stream order before Ghostty applies it: a primary prompt start (`A`,
`N`, or `P` with no kind or `k=i`) starts a candidate, and its input start (`B` or `I`) anchors it.
The anchor is a tracked Ghostty pin at the cursor, its pending-wrap state, the screen key and
generation, a digest of the cells from the pin to the end of the logical line, the monotonic mark
time, and the client input facts read under the input mutex. Trailing cells without text stay out
of the digest: a resize adds or removes them, and the pinned bundle and system ConHost leave
resized cells empty rather than repainting them. Every written character counts, a space included.
A console host draws its screen anew after a resize and may put the prompt in another row than
Ghostty did, wrap it elsewhere, leave its spaces unwritten, or, on an alternate screen a crashed
program left to the shell, cut the end of its row. The anchor therefore also keeps the first cells
of the prompt's logical line, in which a space reads as an empty cell, and how many of them lie
before the cursor. Preparation and a handover export first move the pin to the cursor where the line
there reads as that one or as a start of it, with the cursor in the same place or, where a window
narrower than the prompt cut that too, at the last cell left. An idle prompt so stays confirmable
after a resize, and type-ahead in its line still refuses. A command start or end, a newer prompt
start, a continuation or secondary prompt, or an input start without a candidate leaves the prompt;
a right prompt before the input start does not. fish draws its right prompt after the input start:
the anchor stays while the text behind it is the anchored text or none, the gate refuses as not at
the prompt until that right prompt's own input start, and that mark takes the right prompt into the
line and the digest and starts the quiet period again. fish cuts a prompt wider than the terminal to
its width, and after one that fills its line it takes the input on the line below; the anchor holds
at the start of that line too while the line is empty. fish also draws its prompt again over a line
being typed, after a resize or when an asynchronous prompt asks for it, so in managed fish an input
start with text marked as input behind or below it anchors nothing. Every transition advances a
serial, and all but a right prompt's release the previous pin.

Client input facts are a published-input sequence and the count of client queue entries reserved
or not yet written. The sequence advances when any client entry other than a focus report is
published; Host terminal replies are a separate source. Preparation checks, under the terminal
mutex, the launch record, a synchronous process sample (a failed sample refuses), in managed fish
whether a command it reported still runs, since fish marks the prompt its `read` draws as its own,
the screen, the marks, the input facts, the anchor, and last the quiet period
(`protocol.Limits.prompt_line_quiet_milliseconds`, 100 ms), in that order. The Host never sleeps:
its dispatch thread applies requests one at a time, so a wait would stall input and resize for
every terminal it serves. A prompt younger than the quiet period that passes every other rule is
refused at once as retryable `settling`, and the sender waits and retries off the Host; an anchor
without a mark time refuses as changed. An admitted line reserves one client FIFO
position holding the paste, an optional Right press and release, and an Enter press and release,
encoded under the same terminal lock. Publication takes the terminal and input mutexes and repeats
every rule from the screen on, with the reservation counted as the only pending entry. It
also requires the serial seen at preparation and no reader commit in progress, so a mark parsed
after preparation refuses. A refusal reserves nothing, and an accepted line is itself input after
the anchor, so a second line waits for a new prompt. The line mutates no input-ownership ledger.

On Windows, an interactive cmd launch receives prompt marks through its own environment. The
adapter wraps the `PROMPT` of the environment it builds for the child, launch values included, or
cmd's default `$P$G` when it is unset or empty, between `$E]133;P$E\` and `$E]133;B$E\`, with
`$E[?9001l` first, which turns Win32 key reports off as managed PowerShell does. A value already
wrapped by an outer Orchbee cmd is not wrapped again, and no registry value, AutoRun entry, or file
changes. `P` has no fresh-line action, so the prompt text and cursor stay where cmd draws them.
cmd has no preexec and sends no `C`: a command it runs keeps the old anchor, and the typed command
already advanced the input sequence. After `echo off`, or after the user changes `PROMPT` in the
session, prompts carry no marks, so every later line is refused. A nested shell inherits the
wrapped value but runs as a child the process sample sees. On current Windows `cmd /Q` still draws
its prompt and admits lines.

On macOS and Linux, a `zsh`, `bash` or `fish` launch whose arguments are only `-i`, `-l`, `-il`,
`-li` or `--login` receives the managed startup from the `shell-integration` directory installed
beside the Host executable (`src/platform/posix_shell_integration.zig`). zsh gets `ZDOTDIR` pointed at
`shell-integration/zsh`, with the person's own `ZDOTDIR`, if any, kept in `ORCHBEE_ZSH_ZDOTDIR`;
its `.zshenv` restores that value, reads the person's own `.zshenv`, and loads `orchbee.zsh` into an
interactive shell, after which zsh reads the person's `.zprofile`, `.zshrc` and `.zlogin` itself.
bash gets `--rcfile shell-integration/bash/orchbee.bash` ahead of its arguments. bash ignores
`--rcfile` in a login shell, so a login flag is dropped (`-il` and `-li` become `-i`) and
`ORCHBEE_BASH_LOGIN` asks the script to read `/etc/profile` and the first of `~/.bash_profile`,
`~/.bash_login` and `~/.profile` instead of `~/.bashrc`; that bash is then not itself a login
shell, so `shopt login_shell` is off, `logout` refuses and `~/.bash_logout` does not run. fish gets
one more argument, `--init-command`, which reads `shell-integration/fish/orchbee.fish` after every
startup file and before the first prompt, in a login shell too; a startup file that puts another
program in the shell's place leaves that program without marks. A fish before 3.1 runs as given: it
cannot read that script, and before 2.7 it ends at an option it does not know. The Host tells the
versions apart by the functions installed beside the program, where `eval` is one up to 3.0 and
`fish_add_path` from 3.2 on. No file of the person's is written.
The scripts emit the managed PowerShell's grammar: at each prompt
`OSC 133;P`, `OSC 133;B` and APC `ready` (zsh from its `zle-line-init` hook, after the line editor
drew `PROMPT` and `RPROMPT`, so `B` is the input position; bash at the end of `PS1`, with `ready`
from its last `PROMPT_COMMAND`; fish at the end of what `fish_prompt` prints, with `ready` from the
event before it and what `fish_right_prompt` prints between `OSC 133;P;k=r` and `OSC 133;B`), at
each executed line `OSC 133;C` and APC `start;<token>` with the
token exported as `ORCHBEE_RUN_TOKEN`, and at the next prompt `OSC 133;D;<status>` and APC
`finish;<token>;<status>`. Unlike managed PowerShell, every executed line, typed or submitted, gets
`D`. fish writes `A`, `C` and `D` itself since 4.0 and `B` since 4.3, unless its `mark-prompt`
feature is off, and its script adds only what the running fish leaves out. A submitted line starts
with `: orchbee-run:<32 hex digits>; `: zsh strips it in its
`zle-line-finish` hook and keeps the line out of its history; bash and fish run it as a no-op and
delete the history entry. An `ORCHBEE_AGENT_START` value runs once before the first prompt, after
the person's startup files, with APC `start` and `finish` and no `C` or `D`, as managed PowerShell
runs it. fish runs it from its init command, since it gives the terminal to no program that an
event handler or a prompt function starts; its startup files have run by then, so unlike those of
zsh and bash they see the variable. It takes the terminal back from that start only while it ignores
`SIGTTOU`, as it does by itself from 3.2 on; with a start, the Host runs fish 3.1 through a
`/bin/sh` that ignores the signal and becomes it. Before that start, and after the person's startup
files, the scripts make `agy` a function that runs the program in `ORCHBEE_ANTIGRAVITY`, where the
launch [names one](../../orchbee-worker/README.md#antigravitys-limits), and the `agy` on the search
path once that program is gone. What the person has under that name stays: a function, which an alias
is in fish, or a script, a file that begins with `#!`. An alias in zsh and bash still comes first and
then runs this function. Nothing follows the program in it, so Ctrl+Z, `fg` and the exit status are
those of a typed program. zsh before 5.3 has no line editor hooks to chain,
so its prompts carry no marks while its commands still do; bash 3.2, as macOS ships it, and fish 3.2
are fully served. fish 3.1 reports nothing after Ctrl+C ended a command until the next Enter, whose
prompt then carries that command's `D` and `finish`, and it draws `> ` in place of a prompt wider
than the terminal, so that one carries no marks. Any other launch, and a launch whose scripts are
missing, runs as given; `ORCHBEE_ZSH_ZDOTDIR`, `ORCHBEE_BASH_LOGIN` and, for an unmanaged launch,
`ORCHBEE_AGENT_START` are removed from its environment.

The adapter records the launch kind beside the interactive-shell classification:
`managed-powershell` for PowerShell receiving the managed startup, `cmd` for an interactive cmd
receiving prompt marks, `managed-zsh`, `managed-bash` and `managed-fish` for zsh, bash and fish
receiving the managed startup, and `other` otherwise. `ReadProcessInfo` reports it only when the
request asks with `includeLaunchKind`, and names `managed-fish` only to a Worker that negotiated the
capability of that name; to any other it is `other`. The cmd switches `/D`, `/Q`, `/A`, `/U`,
`/V:ON`, `/V:OFF`, `/E:ON`, and `/E:OFF` keep cmd interactive, matching the Client's shell-root
classification; any other argument makes it a program.

The deterministic decision table in `src/engine/__tests__/prompt_gate_test.zig` feeds marks, text
and input to a gated runtime and asserts each rule's refusal, `settling` without a wait and only
after every other rule, and publication-time refusal.
`src/engine/__tests__/prompt_gate_witness_test.zig` runs the same real-shell witness on system
ConHost in the engine suite and on the pinned bundle in the bundled-ConPTY suite: cmd,
managed Windows PowerShell and, when installed, PowerShell 7 admit only an idle prompt and refuse
during `set /p`, `pause`, `Read-Host`, `Start-Sleep`, a half-typed line, and after `echo off`;
cmd created at 80x24 still admits a line after widening to 109x39 and narrowing to 90x30, and
PowerShell does below a row that filled the width before it grew. A
host whose first prompt shows no marks must refuse every line; the pinned bundle must show them.
The witness submits each line as its sender does, waiting out one `settling` refusal off the Host.
PowerShell starts with `-NoProfile` and an `ORCHBEE_AGENT_START` line that moves PSReadLine's
history file into an owned directory, so the user's history is neither read nor written; every line
the test types carries the Orchbee run marker.

## Screen-gated input

`ScreenGatedKeyInput` types Enter or a bracketed paste with optional Right before Enter while the
screen is still the frame its sender decided on. The [protocol reference](../../../schemas/terminal/references/protocol.md) owns its payload,
its seven rules, and its refusal codes. `engine/runtime/screen_gate.zig` holds the rules as one
pure check over the named frame, the terminal's facts and an input record. The Host lists
capability names for it: `screen-gated-input`, which the Hosts of 0.1.0-beta.22 listed, and
`screen-gated-send`, which adds that an attachment's cleanup is not a person's input and is the
name a Worker sends the key under. A prompt also requires the `screen-gated-prompt` capability,
a process that still takes the terminal's input, and active bracketed-paste mode.

`RegionGatedKeyInput`, under the `region-gated-send` capability, types one key of a fixed set,
pressed several times where it only moves or deletes, or one bracketed paste through the same check with a region in place of the whole frame: the
frame's geometry must still match and the named rows must still hash to the sender's digest, and
the revision may have moved on. It names the age of the person's request instead of a first-seen
revision: preparation places the request's beginning on the runtime's clock, and both checks refuse
a person's input recorded since then or within the quiet time before. An input's revision could not
tell the two apart on a screen that stays still. `engine/row_encoding.zig` hashes the rows with
the same row text function a text row window uses, so the sender's and the Host's text cannot
drift apart. `engine/runtime/region_gated_key_input.zig` encodes the key through `key_tap.zig` as
the press and release a person's keyboard sends in the terminal's current keyboard mode, with Alt
as the terminal's Alt chord on every platform, as a macOS Option key that acts as Alt sends it.

The input mutex owns the input record: the revision and monotonic time of the latest person's
input, the monotonic time of the latest pointer motion that reached the program, and the revision
the screen showed when the last gated key was typed, with its time. A whole-frame key names that
revision, so a second key on it is refused; a region key may name an earlier one, so it is refused
unless its frame was drawn after the last gated key or that key is the quiet time old. Without that
end a key the program draws nothing for, as at the end of a list, would refuse every later one.
Publication of a client entry writes the record under the same
lock that queues the entry, and a client input that encodes to no bytes writes it when it commits.
A focus report leaves it alone. Pointer motion with no button held records only its time, and
only when it encodes to bytes: it is no person's input, but a program that tracks the pointer may
move a highlight under it, and the motion carries no revision of the frame it reached, so the
quiet time after it refuses a key whatever frame that key names. A gated key records only where it
was typed. The cleanup of an attachment that goes away is the
Host's own bookkeeping, and every send ends with one, a refused gated key included: it writes the
record only when it releases a key or a mouse button the attachment still held, and the focus
report it may carry never does. A runtime that this Host launched starts with no
person's input. A runtime restored from a handover record starts with one on its arrival
revision, read on the runtime's clock when the restore starts the terminal, before any worker
runs. The move keeps the generation and the revision, so a key decided before the move names a
first-seen revision at or before the arrival screen, or a request that began before the restore,
and rule 6 refuses it however late it arrives; a prompt first seen after the arrival is answered
once the quiet time since the arrival has passed. The old Host's record does not travel: every
person's input there came before its quiesce and at or before the arrival revision, so the arrival
record refuses at least every key the old record refused, its pointer motion included.

Preparation samples the terminal's processes before it takes a lock, because a sample is too
slow to hold the terminal mutex for; a failed sample refuses like a missing process. It then
takes the terminal mutex and the input mutex, checks the frame, the record, the queue and the
quiet time (`protocol.Limits.screen_gate_quiet_milliseconds`, 3000 ms), and reserves one client
FIFO position holding the encoded key and any prompt paste. Publication takes both mutexes again and
repeats every rule except the process sample, with the reservation counted as the only pending
entry. Every committed reader batch advances the content revision under the terminal mutex, and
the reader marks a batch between its parse and its commit, so output cannot arrive between the
check and the write without changing what the check reads. The Host never sleeps or retries: a
refusal is final for that key.

A hold is a client input of no bytes. Its commit writes the input record like any other person's
input and queues nothing, which makes rule 6 refuse every key whose first-seen revision is at or
before the screen the hold arrived on, and every region key whose request began before it.

`zig build test-screen-gate` runs the decision table for every rule at preparation and at
publication through the real queue, the wire refusals with the platform's real process sample,
and the arrival record through a real export and import.

## Correlated shell observation and row origin

The runtime's terminal mutex owns one `command_observation` tracker. Its oldest-row tracked Ghostty pin fences numeric row coordinates: eviction, screen replacement or origin movement increments a checked positive output epoch. Allocation failure blocks capture; epoch exhaustion never wraps. Projection generation separately fences geometry/reflow. There is no retained command history.

Private APC `orchbee.command.v1;ready`, `start;<32-lowercase-hex-id>` and `finish;<id>;<i32-status>` are bounded cooperative Shell facts. Start records generation, epoch, cursor coordinates and a real-time clock read taken after the marker's bytes arrived; only a matching unfinished invocation accepts finish. Semantic C clears ready. Reader batches stage and commit these facts with their terminal content. OBTF optional kind 5 publishes them and kind 6 the start time; old consumers can skip both. These markers grant no input, focus, close or process-lifecycle authority.

The managed PowerShell reader strips only `<#orchbee-run:<id>#> ` at the beginning of the returned command and keeps that line out of PSReadLine history; the prompt also removes its session-history entry. The prompt captures `$?` before integration work, emits D and a matching finish with 0/1 status before rendering the original prompt, then clears the ID. The original command runs in its normal scope. Readiness advertises integration capability and current reader entry; it does not reserve the input line against other writers and is not required by [prompt-gated input](#prompt-gated-input), which relies on the reader's OSC 133 marks because the system ConHost drops private APC.
