# Rust Orchbee Worker

Experimental private Rust Worker application for admitted local Session operations on Windows,
Linux, and macOS, with explicit-endpoint POSIX support. The emitted `orchbee-worker` executable belongs to
the verified four-artifact cohort and participates in the root Cargo gate. Server owns activation;
Worker owns its admitted Host connection and authorized job lifetimes.

## Diagnostic log

The managed Worker records `started` and `exited`, and its Terminal Host start as `host-started` or
`host-start-failed`, in the
[daily diagnostic log](../../crates/local-runtime/README.md#diagnostic-log). A failed start
names its cause: `error`, the closed I/O error kind; `stage`, one of `directory` (the Host's runtime
folder), `endpoint` (the address, or an endpoint that already existed), `registration`
(the Session record), `spawn` (process creation), `release` (publishing the Host's identity and
resuming it), `exited` (the Host ended before its endpoint appeared), `connect` (the dial never
reached the Host), `handshake` (the `worker-host` offer or protocol `Hello`) or `deadline` (no
endpoint within the shared five seconds); `osError`, the operating-system error code the failure
carries, when it has one; `hostExit`, the Host's exit code when it had exited, which a failed dial
waits up to 250 milliseconds to observe (the Host's failure codes are in its
[executable interface](../terminal-host/README.md#executable-interface)); and `elapsedMs`, the
milliseconds since the start began.

A replacement Worker records its adoption as `adoption`: `target` (`no-host`, `host` or
`recovery`), `outcome` (`adopted` or the failure token, such as `host-gone`), the `imported`,
`quarantined` and `missing` counts, `pages`, `inventoryRestarts` and `elapsedMs` since the last page
arrived. A failed adoption also ends the Worker with an `exited` record at site `adopt`.

The Worker records the [Session's Keeper](#the-sessions-keeper): `keeper-started` once
its first Host attached it or, on macOS and Linux, once the request that started it stopped waiting
for it, `keeper-replaced` when one that ended was replaced, `keeper-reattached`
when a Host whose link to it had failed attached it again,
`keeper-updated` with the `terminals` and `programs` the new Keeper held, or on macOS and Linux the
holdings the Keeper carried into the program it executed, and `elapsedMs` when an update committed,
`keeper-update-failed` with `error`, `osError`, `step` (`start`, `attach`, `compare` or `commit`,
`reexec` on macOS and Linux, or what an update that could not begin waited for: `wait-retiring`,
`wait-attach`, `wait-held`, `wait-status` or `wait-start`) and `attempt`, the failures in a row,
when one rolled back, and `keeper-failed` for a step that
failed, with `error`, `osError` and `step` (`start`, `replace`, `attach`, `adopt`, `discard`, `hold`
when the Host runs a terminal its Keeper does not hold, `link` when a Host's link to the Keeper
failed, `answer` when a living Keeper left the Worker unanswered, `compare` or `commit` when another
could not take the place of one that hangs, `detach`, `release`, or `end`). A
step that keeps failing is recorded once until it succeeds. `keeper-hung` records a living Keeper
that answered nothing for `silentMs`: `replaced` when another took its place, and otherwise once
while it has to stay. `host-hung` records a Host whose
dispatch stopped turning: `stalledMs`, and `ended` when the Worker ended it. `host-taken-over`
records the `slot` of an older Host the Worker ended so that its programs are recovered into a Host
of its own version, and the `reason` no move could take its terminals. `host-epoch-unrecorded`
records, with `error`, a Host epoch the Session record did not take. `host-unbound-disposed` records the `slot` of an older Host and the `terminals` it
disposed of that no binding named. `host-draining` records the `slot` of an older Host the Worker
told to drain, or ended because nothing ran in it any more, and `host-drained` its end: `slot`, and
`released` once the Session record freed that slot. It also
records the slot of an older Host that ended on its own running no program and no bound terminal,
and of an adopted Host that had ended holding nothing.
`terminal-moved` records a terminal [moved](#several-hosts) into the own Host: the `from` and `to`
slots, `recordBytes`, `settled` when its program had ended, and `elapsedMs`, the last and the size 0
for a move a later turn found committed; `terminal-move-failed`
a move's step that did not pass: `step` (`quiesce`, `import`, `record`, `restore`, `claim`,
`discard`, `resume`, `drop` or `detach`, or `recover` for a terminal or program a recovery left out),
`class` (`ineligible`, `passing` or `failed`), and `reason`, the Host's refusal reason or
`unexpected` or `other`, or `claimed-late` when both Hosts gave the terminal up. It is recorded once
for each step and reason in a row of the same terminal, since a refused move is tried again.
`terminal-output-cancelled` records that the Worker cancelled the escape sequence a terminal had
stopped in, or could not: `cancelled`, and `error`. `terminal-taken-back` records the `slot` of a
Host that reads a terminal again which both Hosts of a move had given up. `stop-incomplete` records a stop attempt that
did not end everything: `stage` (`background-jobs`, `inventory`, `force`, `dispose` or `host-exit`),
`failure` (`deadline`, `transport`, `protocol`, `refused` or `process-wait`) and, when a Host
refused, its `reason`.

A failed `exited` also names where and why the Worker stopped: `site`, the step it was serving
(`server-receive`, `server-send`, `viewer`, `process-read`, `lifecycle`, `graphics`, `control`,
`send`, `launch`, `start`, `drain`, `titles`, `cleanup`, `handoff`, `host-start`, `shutdown`,
`adopt` or `move`);
`reason`, one of `deadline` (a peer stayed silent past its bound), `host-closed`, `host-protocol`
(the Host lost its record framing: a bad magic or a length that does not match, after which no
later record can be found), `server-closed`,
`server-protocol`, `state` (a Worker invariant refused to continue), `local` or `panic` (the
serving thread panicked); `peer`, `host`, `server` or `none`; and, for a bound that passed,
`waitedMs` and `budgetMs`. A run writes one `exited` record. `host-slow` records a Host exchange
that succeeded after more than a second, with its `site` and `waitedMs`; `host-unexpected` records
an intact Host message the Worker dropped or refused instead of ending, with its `site`, its
`kind`, the Host message kind number, and its `anomaly`: `answer` (a correlated answer the request
cannot use, which refuses or settles only that request), `stray` (a response no request waits
for), `unknown-attachment` (an event for an attachment the Worker does not hold), `flow` (a break
in one attachment's flow or sequence, which closes only that viewer or controller) or `contract`
(an event whose envelope or payload breaks its contract: it is dropped, and a viewer it names is
closed). Each of the two is
written at most once a minute for each site, with `suppressed`, the number of that site's records
left out since the last one written. `cleanup-unproven` records, with its `error` kind, background
jobs whose stop the loop's end could not prove; it is written beside that end's `exited` record,
which keeps the loop's own cause. `files-start-failed` records an
[`orchbee-files` start](#orchbee-files-process) that failed: `error`, `osError` and `stage`
(`previous` when the process it held did not end first, `unverified` when the file did not match
the cohort's digest, or `spawn`). `files-groups-ended` records the groups an ended `orchbee-files`
left running that the Worker then ended: `signalled`, and `leftOut`, those its report named past the
1,024 it keeps; `files-groups-failed` records, with `error` and `osError`, a report the Worker could
not read or a group it could not signal.
`request-declined` records a whole Server request the Worker declined instead of ending, with its
`kind` (`launch`, `start`, `viewer`, `control`, `lifecycle`, `cwd-validation`, `send`,
`worktree-job`, `agent-drain`, `shutdown`, `worktree-mutation`, `titles`, `handoff`,
`agent-integration-job`, `agent-probe-job`, `host-query`, `title-changes`, `plugin-job`,
`graphics-decode`, `adopt-host`, `move-turn` or `files-process`) and its `cause`: `unserved` (a kind this Worker does not serve on its platform,
or a terminal request before the first Launch), `fence` (addressed to another Worker or
generation), `watermark` (an Agent drain acknowledgement above what this Worker offered), `handoff`
(an ordinary request while a Server handoff is prepared), `unavailable` (a request to a replacement
Worker before its adoption, or an adoption page that breaks the pages before it) or `state` (the
operation kernel refused it before anything reached the Host); it is written at most once a minute
for each cause, with `suppressed`. `server-unexpected` records, with its `message`, a Server frame
the Worker could neither serve nor decline: `worker-only`, a message only a Worker sends, dropped
unanswered, or `unreadable`, a whole frame it could not decode, answered as unreadable.
`request-unprepared` records, with its `site` and `error` kind, a terminal operation that failed
before handoff because the Worker could not prepare it, such as a home folder lookup past its bound
or a request too large for one Host record. Each of these two is
written at most once a minute, the second for each site, with `suppressed`.
`send-outcome-unbuildable` records, with its `site` (`send`), a terminal send outcome this
Worker built and the protocol refused: that request got the conservative unknown outcome,
and the Worker kept serving. It is written at most once a minute, with `suppressed`.
`panicked`
records the `file` stem and `line` of a Worker panic, never its message. A panic on the serving
thread ends the Worker, so it also writes the run's `exited` record, with `error` `other`, the site
it was serving, `reason` `panic` and `peer` `none`; a panic on any other thread writes `panicked`
alone. These are the only Host diagnostics the log holds; terminal content, input and paths never
reach it.

## Child CLI routing

Managed launches on every platform overlay `ORCHBEE_RUNTIME_BASE` and `ORCHBEE_RUNTIME_SCOPE` from the
admitted Session runtime directory, plus `ORCHBEE_ENVIRONMENT` set to this build's environment
stem (`orchbee` for release), alongside the existing terminal and Worker identities. Plugin jobs
started with a Session route receive the same three variables. A Client whose own stem differs from
`ORCHBEE_ENVIRONMENT` treats the inherited base and scope as unset and uses its own defaults, so a
development build started in a release terminal reaches its own Session; `ORCHBEE_SESSION` and
`--session` are unaffected. The
[environment rules](../../crates/local-runtime/README.md#windows-named-runtime-identity) own that
reader rule. The overlay wins over inherited and launch-supplied values. Both deferred and immediate
launches use the same route; unavailable or invalid path text rejects preparation instead
of silently routing child CLI commands to another Session. Explicit-endpoint launches without
a managed runtime retain their existing behavior.

That reader rule also sends a release `orchbee` typed in a development terminal to the person's own
Session. On Windows a development build therefore names its terminals a `PATH` that begins with its
cohort's `bin` folder, where `orchbee.exe` links to the cohort's own Client, unless the creation
names a `PATH`. Release and test builds, and every build on macOS and Linux, name none.

## Process boundary

On macOS and Linux, the exact private development invocation is:

```text
orchbee-worker \
  --local-endpoint <absolute-server-socket> \
  --terminal-host-runtime-directory <absolute-directory> \
  --terminal-host-endpoint-id <32-lowercase-hex>
```

Worker first connects to the supplied Server Unix-domain socket, requires the same effective
operating-system user, submits its bounded cohort handshake, and verifies typed admission. It does
not contact Terminal Host before Server accepts that Worker connection.

After Server admission, Worker resolves only `<runtime-directory>/<endpoint-id>-host.sock`, connects to the
existing Terminal Host, independently requires the same effective user, and opens with this build's
`worker-host` [connection handshake](../../schemas/connection/README.md) offer: its package version,
the commit `ORCHBEE_SOURCE_COMMIT` named at compile time, its compiled environment, and the
protocol fingerprint. The Host's reply is bounded by the two-second candidate deadline. A
`capacity` rejection or a close before any reply means the Host still holds another Worker
session, so Worker dials again every 20 milliseconds until its deadline; any other rejection,
including `environment-mismatch` or `fingerprint-mismatch`, fails the connection. After an answer,
Worker performs the existing exact-version Terminal Protocol `Hello`/`HelloAccepted` exchange. The
request identifies one fixed diagnostic Worker broker client, advertises the protocol hard limits
and no optional feature, and is accepted only through the registered request/response roles, exact correlation, exact protocol
version, matching negotiated limits, an empty feature intersection, and a nonzero Host epoch.

Only after both peers accept does Worker write `ready\n` to stdout. Its main thread then runs one
serialized OBCN Launch/Start, lifecycle, viewer, controller, and cwd-validation request loop over
the two owned sockets. It has no connection thread or operation queue; each viewer owns one bounded
delivery slot. Server loss closes the Host broker socket. Host loss stops admission and allows only
a bounded delivery attempt for an already classified result before closing the Server attachment.
Either peer loss exits silently with status `1`; retained terminals remain owned by Host. Invalid
invocation, connection, authentication, handshake rejection, framing, output, or transport failure
has the same silent status-`1` result. A valid operation-level rejection returns its typed OBCN result
and leaves the loop available for the next request.

Worker consumes authorization only from the admitted same-user Server and uses the OBLW generation
for its authorization kernel. It sends Create/Start only after local admission and a fresh handoff
check. Explicit-endpoint mode does not start a Host; managed mode uses the lazy workflow below, and a
replacement Worker adopts its predecessor's Host as [Replacement adoption](#replacement-adoption)
describes. Connection retry, PTY/VT operations, Agent behavior, service installation and other
recovery remain excluded.

## Managed explicit shutdown

The managed Worker retains its exact Host child handle until completion. A generation-fenced
shutdown request permanently closes ordinary operation admission; unmanaged and wrong-generation
requests refuse before effects. Shutdown first stops every [background job owner](#background-job-owners-and-exit), then uses the
existing Host inventory, force and dispose contracts under one request deadline (at most 60 seconds).
Each inventory request selects the first remaining terminal; force is sent once per selected active
terminal in an attempt, and disposal requires a disposable observed phase and an exact acknowledgement.
What a [move](#several-hosts) left in the Host is settled first: a quiesced terminal is resumed, then
ended like any other, and the copy of one another Host claimed is dropped, which ends no program. A
Host that cannot drop such a copy is ended once every other terminal is disposed.
The inventory read that observes a settled phase can leave its outcome unpublished until the Host's
next event poll, and a macOS or Linux terminal's disposal first starts its Keeper's release, so a disposal
refused as `outcome-publication-pending` or `keeper-release-pending` is asked again for the same
terminal after a 10-millisecond pause until the request deadline; any other Host refusal ends the
attempt. Prepared target cleanup retires local viewer/controller ownership only after that
acknowledgement.
An empty complete inventory permits broker disconnection, followed by a wait on the retained Host
handle. Pipe disappearance alone cannot establish shutdown. The Server must separately confirm
Worker exit before publishing restart authority.

Incomplete attempts retain their failure stage, reason and count of known disposal acknowledgements
from that attempt. The Worker then accepts only explicit shutdown requests. A subsequent attempt may
continue a healthy connection or wait for an already-disconnected, empty Host; protocol or transport
uncertainty retires the Host connection and never authorizes mutation replay or reconnection; only a
replacement Worker adopts that Host.
Unknown background job cleanup prevents success. A no-Host or confirmed Host-exit result ends the
Worker after its bounded result-write attempt; ordinary Server loss retains its existing semantics.

A shutdown with the Keep terminal disposition, sent for a Server `exit`, stops the same background
job owners and then only closes the Host broker connection: no inventory, force, dispose or Host
exit wait follows, and the retained Host child is released without termination. The Host keeps
every terminal, and the Worker ends after answering Released, or NoHost before any Host started.
The managed Linux and macOS Worker runs the same shutdown with no plugin job owner, and its Server
sends only the Dispose disposition, so a Host never outlives a stopped Session there.

## Managed lazy Host startup

The private `--runtime-directory <absolute-runtime-directory>` entry verifies the shared runtime and
four-artifact cohort, then registers with Server without creating a Host directory or process.
The [shared modeling record](../../crates/local-runtime/README.md) owns process/failure boundaries.

The first Launch passes the existing authorization kernel and resolves launch facts before Host
startup. Typed invalid-lease/generation rejection creates no Host. Generation-pinned cwd validation
and worktree-job requests may complete before that Launch without starting a Host — the discovery
slot survives the handoff so an admitted job stays owned across it; any other terminal request
before that Launch is declined, and the Worker keeps serving. The admitted dispatch and same kernel survive Host startup, and authorization is
checked again before handoff. The Host directory is `host` under the runtime and holds the Host's
lock; the Host receives the Session's endpoint ID and the socket folder as `--endpoint-id` and
`--endpoint-directory`, and binds `<endpoint-id>-host.sock` there. The absolute endpoint address is
checked against the platform socket-address ABI before the directory or the Host process is created; an
address that cannot fit produces the same pre-handoff failure without either side effect. On macOS and
Linux the socket of a Host that was ended by force outlives it: while no Host holds the slot's lock, a
start removes it. An endpoint a Host still serves immediately requires recovery; only the newly
spawned Host may be awaited for its final 0600 socket.
Host startup, its dial, the `worker-host` offer with its `capacity` redials, and the strict OBTP
handshake share five seconds without renewal. The start also spends the first Launch's request
bound, which runs from when that Launch became readable: a creation the remaining bound has no room
for is never sent, the Launch fails before handoff with no effect, and the started Host serves the
next Launch. A kernel refusal of that Launch is declined with cause `state`, and an ordinary request
under a prepared Windows handoff with cause `handoff`, as in the admitted loop.
A preparation failure refuses only its Launch. A Host start failure answers its Launch with the
definite pre-handoff failure, which reaches the person who asked for the terminal as
`terminal-runtime-unavailable`. A Host that was created but never got ready runs nothing: the Worker
ends it and frees its slot. After a failed start that left no Host behind the Worker keeps serving, and
a later authorized Launch starts a Host again, up to three starts in all. After the third, after one
whose Host or slot could not be cleared, and after one every later start would repeat, such as an
endpoint a Host still serves, the Worker sends its answer, then exits with the start failure's cause,
and the Session stops and cleans up by the [Server's Worker-exit rule](../orchbee-server/README.md).
Uncertain handed-off outcomes are never replayed. Later operations use the
same serialized loop and replay cache.

On Unix, every Launch on this managed path also propagates the local Agent observation channel
through the existing Terminal Protocol `environmentOverlay`. For each admitted Launch the launch adapter derives
the Session's Agent observation socket, `<endpoint-id>-agent.sock` in the socket folder, from the
verified `--runtime-directory` runtime directory through the shared runtime crate and admits the candidate only when `lstat` proves an existing socket owned by this
Worker's effective user. An admitted socket sets
`ORCHBEE_AGENT_OBSERVATION_SOCKET` to its absolute path inside the existing 16-entry and 4 KiB
overlay bounds; a missing, non-socket, foreign-owned, or non-UTF-8 candidate emits no variable and
never fails the launch. The gate re-evaluates on every Launch instead of caching admission. The
explicit-endpoint path carries no Session runtime directory and has no observation overlay — remote and
non-managed launches gain no observation channel, and no CNP field or Server-private import is
introduced for it. Windows withdrew the channel, so its launches never set the variable, even when a
pipe of that name exists: the Server binds none, so only another process could hold it. The
[writer crate's README](../../crates/agent-integration-writer/README.md#windows-observation-channel-withdrawn)
records the decision.

The child reaper only waits for exit; it never kills Host. Host retains terminals after the
Server/Worker connection closes, for a replacement Worker to adopt; a replacement Host is never
started. Explicit-endpoint mode retains its existing two-peer readiness semantics.

## Replacement adoption

`--runtime-directory <dir> --worker-id <32 lowercase hex digits>` starts a replacement Worker. It
registers with that Server-minted ID on every platform and serves only
[AdoptHost](../../crates/capability-node-protocol/README.md#adopthost-messages) pages and
`WorkerShutdownRequest` until its adoption completes; every other request is declined with cause
`unavailable`, and it never ends itself while it waits. Page 0 begins an adoption, discarding one in
progress; each later page must name the same adoption ID and target with the next index, and all
pages together hold at most 1,024 bindings without naming a terminal twice, or a Host terminal or
creation of one epoch twice. A page that breaks this is declined as `adopt-host` with cause `unavailable` and leaves the
pages before it unchanged; a page before the last is answered `PageAccepted`. Without `--worker-id`
nothing changes. On Windows a trailing `--ticket <32 lowercase hex digits>` names the Server that
started this Worker as the successor of a
[restart that keeps terminals](../orchbee-server/README.md#server-and-worker-restart): the Worker
connects to the Worker endpoint that ticket names instead of the Session's own, which the replaced
Server still serves.

The last page is answered within 18 seconds of its arrival, inside the Server's 20-second window:

- A target with no slot is answered `Adopted` with no counts, and the Worker continues in the lazy
  loop above. The Worker adopts every slot the target names, each as below, and the first that fails
  fails the adoption.
- For a Host, the Worker dials the endpoint of its slot. A slot that names no process takes the one
  the Worker's own runtime record registers there, with the epoch that Host recorded, as a remote
  node's Server, which cannot read the node's record, names every slot; a slot the record registers
  no Host in is passed over, and a target whose every slot is passed over is `host-gone`, as the
  Host its bindings name is gone. A slot that names no process and whose Host is gone, by that
  record or, on macOS and Linux, by the Host lock, is recovered as a `Recovery` slot below, from the
  running Keeper the record names; it is `recovery-failed` when that Keeper cannot be adopted, and
  `host-gone` when the record names none. Windows opens the recorded process by ID, requires it
  alive with the recorded creation time, keeps its handle, and after the dial requires the pipe's
  server process to be that process.
  macOS and Linux require the Host lock held, the endpoint to be a socket of this user with mode
  0600, and the peer's effective user to be this user; a recorded process ID never proves the Host
  there.
- The dial offers `worker-host`, and dials again while the Host cannot be reached or still serves
  the lost Worker's session, then performs the `Hello`. A recorded epoch must be the Host's.
- A Host that has left the Worker unanswered for ten seconds is asked for its `dispatch-progress`,
  twice, a second apart. One whose count grew gets the rest of the 18 seconds. One whose count
  stands, or that stays silent, is ended if the Session's Keeper holds every program it runs,
  recorded as `host-hung`, and recovered as a Host that ended. Otherwise it is left running and
  fails the adoption, so the Server tries again, as does one that the Hosts before it left fewer
  than ten seconds. A Host no binding names has no screen to lose and gets two seconds.
- `ListTerminals` is read page by page; a changed inventory or a stale cursor restarts the read, at
  most eight times, and at most 4,096 Host terminals are read.
- One kernel import of every adopted Host's inventory together then gives the new kernel the
  bindings: a binding matches the Host terminal with
  its whole identity and the same started state (an exited or failed terminal counts as started),
  and is imported with its fence as a floor, so every Start or lifecycle step at or below it is
  refused. A Close in flight keeps its receipts: no step of its attempt at or below the issued
  ordinal reaches the Host, a step whose effect was unknown closes that attempt, and only a later
  attempt continues. A Host terminal no binding matches is quarantined for the connection's life:
  it is never attached, sent input, named in a title or drained, and a Start naming it is refused;
  an older Host that holds nothing else is asked to dispose of it ([Several Hosts](#several-hosts)).
  A binding the inventory lacks or contradicts is reported missing.
- On Windows, before that import, the copies a half-done move left of a terminal a binding names
  pair by creation id across the adopted Hosts, from the `handoverState` a Host reports while moves
  run ([H3 design](../../proposals/platform/host-handover.md#a-terminal-in-two-hosts)). The copy
  that runs owns the terminal, or, when none does, the one quiesced copy, or, when none is either and
  a binding names the terminal, the copy its Host gave up as claimed, which that Host then takes back
  from the Keeper; two that run, or no owner, leave the copies to the import. A `moved` copy, or a quiesced one beside a running owner, is
  dropped, the quiesced one resumed through its Keeper first when it refuses the drop as moving; a `restored` import is discarded; a quiesced owner is resumed. A copy whose drop or
  discard is refused, or unanswered before the deadline, stays and is quarantined. A binding that named another
  copy is imported as its owner and answered in `moved`, at most 16. A discard answering `claimed`,
  or a resume answering `claimed-elsewhere`, is `inventory-failed`, and a lost Host exchange
  `host-unreachable`, so the next attempt reads the settled states.

A `Recovery` slot comes with the Session's Keeper, which kept the programs of the Host that ended
there. The Worker adopts that Keeper, once for every slot of the target, requiring the recorded
process ID and creation time, starts a
recovery Host in that slot that serves the lost epoch, the one the target names or else the first
that a binding names and no other slot does, registers it with the Keeper and has it attach the Keeper. For each binding, the orphaned holding of that epoch with the binding's identity is
assigned to the recovery Host under a mark derived from the holding and that Host, so a retry assigns
it again without effect; `RecoverTerminal` restores it at 80 by 24 cells with the system's display
mode and the default color themes, and `ClaimTerminal` completes it. Each orphaned program holding
is then assigned the same way and recovered with `RecoverProgram`, which needs a recovery Host
that negotiated `background-programs`. The recovery Host's inventory is then read and imported as
for a Host, and its programs are adopted through `ListPrograms` with the other Host programs. A
refusal holds back only the terminal or program it names: the Worker tries it again for five
seconds and then leaves it out, recorded as `terminal-move-failed` at step `recover`; its program
runs on in the Keeper, and a binding of it is reported missing. A refusal that passes by itself, a
lost exchange, or a recovery in which every bound terminal is refused fails the adoption as
`recovery-failed`, recorded with reason `host-protocol`: a terminal already recovered stays
recovered, and the next replacement adopts the recovery Host. Adopting a Host while the record
names a live Keeper adopts the Keeper too and recovers the orphans of that Host's epoch the same way
before its inventory is read again. A Keeper that cannot be adopted leaves the terminals unheld and
the adoption going on, for the Worker's care of the Keeper to have the Host attach it later, unless
the Host lacks a terminal a binding names, which that Keeper may hold: then the adoption fails as
`recovery-failed`. Once an import succeeded, each orphan of the Host's epoch that no binding
names is discarded, which ends its program. A macOS Keeper holds terminals only, each by its PTY
master and leader, so a macOS recovery recovers no program; the lost Host's socket outlives it, and
the Worker removes it once that Host's lock is free, before it starts the recovery Host.

On Windows, once a Worker reached a Host it started or adopted, it writes the Host's epoch into that
slot of the Session record; a failed write changes nothing else.

After `Adopted` the Worker serves the admitted loop with the imported kernel. Its stop still
inventories, forces and disposes every Host terminal, then waits for each adopted Host to exit: on
Windows on the retained process handle, and on macOS and Linux until the Host lock is free. `exit`
releases each Host as for a started one.

A failure is answered, then ends the Worker with an `exited` record at site `adopt`. No process with
the recorded ID, or a free Host lock, is `host-gone`; a failed dial, a missing endpoint or a Host
still busy after five seconds is `host-unreachable`; another creation time, another pipe server
process, no recorded process on Windows, a foreign endpoint or a refused peer user is
`host-unverified`; another epoch is `host-mismatch`; a handshake refusal for any reason but capacity
is `host-refused`; and an inventory that cannot be read, never stays the same, or cannot be imported
is `inventory-failed`. Host gone and unreachable record reason `host-closed`, the others
`host-protocol`.

A Host that refuses the dial with `stopping` drains or stops on its own: once its process ends
within two seconds the Worker frees its slot, records `host-drained`, and adopts the other slots
without it, so that Host's bindings are reported missing. One that does not and whose epoch no
binding names is ended, once the Keeper holds whatever it runs, as a Host that hangs is. When no
slot is left, the target is answered as one with no slot, with every binding missing.

A Host that ended on its own, as an empty Host ends with its Worker, does not fail the adoption:
when the dial fails `host-gone` or `host-unreachable`, no binding names its epoch (when its epoch is
unknown, any epoch no other slot recorded), its end is proven (the record shows it gone, the exact Windows process
ended, or the macOS or Linux Host lock is free within two seconds), and the Session's Keeper keeps
no terminal, holding or program of it and no orphaned program, the Worker frees its slot, records
`host-drained`, and adopts the other slots without it. A Host the Server sent as a recovery slot
is freed the same way when the Keeper keeps nothing of it.

While the Worker serves, an older Host whose connection ends, running no program and no terminal
a binding names, while the Worker holds its own Host, is freed once its process exits, recording
`host-drained`. One still there half a second later is ended when the Keeper holds nothing that runs
for it; any other end of an older Host still ends the Worker.

A real Windows Host witness in `src/terminal_host_operation/tests.rs` starts a terminal through one
connection, drops it, adopts the Host with a second, imports the terminal and has it answer. Kernel
tests in `src/terminal_authorization/import/tests.rs` cover the fence floor, Close receipts,
quarantine and missing bindings. The macOS and Linux verification has no Host witness yet.

## Several Hosts

One Worker can hold a Host in each of the Session's four slots: its own Host,
which runs its cohort's Terminal Host, and older Hosts a replacement adopted from another
installation. An adopted Host is the Worker's own when its process image is that program, read on
macOS by the recorded process ID while its start time matches; a Host whose image cannot be read
counts as its own, so it is never drained by mistake. A request goes to the Host that serves
what it names: a terminal by the epoch of its identity, an attachment by the Host that holds it, a
background program by the Host that runs it. A Launch and a new program go to the own Host; when the
Worker holds none, the Launch starts one in the lowest slot whose Host is gone, and a failed start
fails only that Launch, as in the lazy loop, while the older Hosts keep serving. After a start that
left a Host behind, or three that failed in a row, the next waits ten seconds, doubling up to five
minutes, for as long as the Worker runs. A new program while no own Host runs
starts as it does before any Host. A Host query and a title read ask every Host; title changes come
from one projection the Hosts share. Between requests the Worker reads every Host's events, and the
loss of any Host ends the Worker as before, so the next replacement adopts the others and recovers
the lost one; on macOS the Server replaces the Worker without a lost Host whose terminals no settled
binding names.

While it holds its own Host, the Worker checks each older Host between requests at most every two
seconds and tells one that runs no terminal and no program to drain; before each check it collects
the program exits a Host reported and disposes of those programs, so a Host whose last program ended
counts as running none without waiting for a plugin-job request. When every terminal an older Host
still holds is one its adoption quarantined, which no binding names and no person can reach, the
Worker first asks the Host to dispose of each: the Host disposes of one that settled or never
started and refuses one whose program still runs, so only a running program keeps that Host and an
ended one never keeps the previous version alive. An older Host that still counts terminals 60
seconds after nothing ran in it any more, by the Keeper's holdings and the Host's child processes,
is ended: it keeps a copy it refuses to drop, or waits for a console the Keeper keeps open. A
drained Host takes nothing new and ends; its end is normal, the Worker drops it and, once its
process exited, frees its slot in the Session record. One that hangs in its own end is ended: 60
seconds after it was told to drain, or half a second after its connection closed. A stop that
disposes ends every Host in turn, the oldest first and the own one last, counting the terminals of
all; the first Host that does not stop answers the attempt, and a later attempt finds the stopped
ones stopped. The outcome names the own Host's epoch, or the first Host's. `exit` releases every
Host.

While moves are live (`moves_live`), each move turn the Server sends moves at most one terminal of
an older Host that offers `handover` into the own Host, starting one when none runs, as the
[H3 design](../../proposals/platform/host-handover.md#h3-design) decides; elsewhere a turn answers
Done. A terminal is due two seconds after the Worker last relayed it input, a paste, a resize or a
send, or ten minutes after a turn first found it waiting, and only while both Hosts hold their
terminals in the Keeper and no Keeper replacement runs. The move runs inside the turn: the old Host
quiesces and exports the terminal, the record passes chunk by chunk, and the own Host restores and
claims it; a step refused before the claim discards the import and resumes the terminal.

A refused move holds back only its terminal, and never for good. The next try waits two seconds
after a refusal that may pass by itself and ten after any other, twice as long after each further
one, up to five minutes and an hour, and comes only while no terminal got input for two seconds, or
ten minutes later. Three terminals that fail one after another at the same step for the same reason
hold back every move the same way, since the cause is then no single terminal's. What a move waits
for is answered as `Waiting`. Once every terminal left has been refused for ten minutes, or the
Keeper or the start of the own Host has kept every move waiting for as long, the turn answers
`Stopped` with that step and reason, so a person learns of it; later turns go on.

A Host of an earlier version cannot export a terminal whose program stopped inside an escape
sequence. After six such refusals in a row, about two minutes, the Worker writes one CAN to the
terminal the Keeper holds, as the program itself could, before it tries again: on macOS and Linux to
the terminal device, and on Windows from a short-lived process of its own program
(`--cancel-output <pid> <creation time>`), since a process that attaches to a console receives that
console's control events.

An older Host is taken over when its terminals cannot move at all: the Worker ends it, if the Keeper
holds every program it runs, and its replacement recovers them into a Host of its own version, as
after a crash. The programs run on; what each terminal showed is lost until its program draws again.
A turn takes one Host over, the one with the fewest terminals, when a move that could not be undone
has kept a terminal of it stopped for ten seconds, or a copy keeps it from moving any other; and,
only for a Host that runs another program than the Worker's own and while nobody types, when every
Host slot is taken so that no own Host can start, or when the Host itself has refused to export
every terminal left on it for ten minutes. A program keeps its Host while that still holds input the
program left unread, as one before 0.1.0-beta.35 does on macOS and Linux, since the input would be
lost.

After the claim the kernel binds the terminal to
its new identity and runs requests that name the old one against it, answering them in their own
words; each controller attaches to the own Host under its identities and consumed sequence, and each
viewer closes, so its Client attaches again. The old Host takes the drop only once it saw `claimed`
itself, so the Worker has it ask the Keeper through a resume, which answers `claimed-elsewhere`,
right after the claim: a terminal that ends in the own Host is released there, and the Keeper then
forgets who claimed it. The next turn drops the old copy, or disposes it when the program had ended,
and an older Host left with no terminal drains as above.

An old copy that was not dropped, and a move that could not be undone whole, stay noted with their
Host, where an adoption also notes the ones it finds. Each turn tries them first and answers
`Waiting` instead of `Done` meanwhile. A Host exports one terminal at a time, so its other terminals
wait for that copy; after 30 turns, not counting those while the Keeper changes, the Host is taken
over as above. Other Hosts are not affected. A claim the new Host sent but never saw answered may
still reach the Keeper after the new Host discarded its import, so that neither Host reads the
terminal; the old Host then detaches the Keeper, resumes the terminal by itself and attaches the
Keeper again, recorded as `terminal-taken-back`. An older Host left with nothing but copies of
terminals that moved is ended, which ends no program.

## The Session's Keeper

The managed Worker cares for the Session's Keeper between Server requests,
never under a prepared handoff: first right after the answer that admitted its Host, then every two
seconds, and offers its Hosts `keeper` and `recovery`. A Host that offers both `keeper`
and `recovery` and has no Keeper gets one: the Worker starts it, registers the Host with it and has the
Host attach it, so the Host holds each running terminal there. A Windows Host without `recovery`,
such as one on the system ConHost, gets none, since no Host could take a kept program back. A
replacement Worker adopts the recorded Keeper instead: the current one, or the one live Keeper left
in the other slot, which it makes current, and it retires a live Keeper in the slot it
did not adopt. Every Host the Worker holds attaches the one Keeper, a Host the Worker
starts later at its next care; an attachment that fails is recorded once, leaves that Host's
terminals unheld, and is tried again after two seconds, doubling up to one minute. A failed Keeper
step leaves the terminals running unheld and the Worker serving; Keeper starts are 30 seconds apart,
and after failed ones up to ten minutes, for as long as the Worker runs. A Keeper the record names
that lives but does not answer the adoption stays the Session's, and the Worker asks it again until
it hangs, as below. A macOS or Linux Worker does not wait for its care when it starts a Host for a request: the Host attaches the
Keeper, started first when none runs, before it starts that request's terminal, since a Keeper
parents only the programs it starts and a terminal its Host forked loses its exit status once a move
lets that Host end. That request waits for the Keeper only as long as its own exchange can still start
in time afterwards; then its Host forks the terminal, and the care takes over the Keeper that is still
starting and has the Host attach it once it answers, or ends one that never comes up. A stop
ends the Keeper, and a Keeper still retiring, once every Host is gone.

On Windows an adopted Keeper whose program is not the Worker's own Host program, by canonical path,
is updated before any move: once every Host that holds in Keepers is attached to it, it holds
nothing moving, orphaned or unknown, and the Session record names this Worker, which a restart's
successor waits for until its Server commits the restart, the Worker starts a new Keeper from its
own program in the other slot, has every such Host attach it, waits up to two seconds until the new
Keeper holds every terminal and program holding the old one does, by holding id, Host and processes,
and commits by making the new slot current. The old Keeper then retires: each Host detaches it, at
the next care again when a detach fails, then the Worker ends it and frees its slot, so no Host
reports it lost. Only a Host of an earlier build that keeps the copy of a terminal whose claim that
Keeper forgot refuses the detach for good; it is not waited for, and the Keeper's end lets it drop
the copy. The new Keeper need not hold what ended meanwhile. A failure before the commit retires the
new Keeper instead; the next attempt follows 30 seconds later, doubling up to ten minutes. An update
that cannot begin for 60 seconds in a row, because a Host did not attach the Keeper, the Keeper holds
something not held for a running Host or does not answer, a Keeper still retires, or a new one may
not start yet, counts as a failed attempt. Move turns answer `Waiting` while an update is due and
while a Keeper retires, naming what they wait for; after three failed attempts in a row they go on
under the old Keeper while the attempts continue.

On macOS and Linux such a Keeper, when it offers `reexec`, is updated in place once it holds nothing
moving, orphaned or unknown: the Worker sends `reexec` naming its own Host program, and the Keeper
keeps its process, its holdings and every connection while it runs that program. A failed update is
tried again as on Windows; a Keeper that does not answer within the update's 10-second bound may
still have run the program, so the Worker first reads again which one it runs.

A Host exchange between requests does not watch the Server, so a request that arrives meanwhile
waits for it, at most three seconds for an `AttachKeeper`, and that request's bound runs from when
the care began.

A Keeper whose process ended is replaced, and every Host attaches the new one. One that only is slow
is waited for. A Host fails its link to the Keeper for good at the first
answer it misses, and none of its terminals moves then. The Worker asks a Keeper that left it or a
Host unanswered again after two seconds, doubling up to one minute; once it answers, each such Host
detaches what is left of its link and attaches the Keeper anew.

A living Keeper that answered nothing for 30 seconds, asked five times, counts as hung; a refusal is
an answer, and the 30 seconds begin again when the care itself did not run for six. One this Worker
started that never came up, so that no Host was asked to attach it, holds nothing: it is ended as a
start that failed, whether or not another can start, and so it is when this Worker ends before
that, since the next Worker cannot tell and would not give up a lost Host's terminals while it
lives. In place of any other the Worker
starts another in the other slot, has every Host attach it, waits up to two seconds until it holds
every program the hung one named in its last status that still runs, makes its slot current, and
retires the hung one as an update does. The new Keeper knows only what running Hosts offered it, so
a hung Keeper that alone holds a program is never ended, however long it is silent; the new one is
ended instead, as after any other failure, and the next try follows 30 seconds later, doubling up to
ten minutes. A hung Keeper that never answered this Worker names nothing: its silence would have
failed the adoption had a recorded Host ended or a bound terminal been in none, so whatever it alone
holds is bound nowhere. On macOS and Linux the programs the hung Keeper started lose their exit
status, as when a Keeper ends by itself. Once a minute the Worker discards
what the Keeper still holds of a program that ended with no Host left to release it, unless a binding
names it.

The same care reads each Host's `dispatch-progress` with a `query` on a control lane, within one
second. A count that has not changed for 20 seconds, or a Host that has not answered for as long,
counts as hung; the 20 seconds begin again when the care itself did not run for six, as while the
computer slept. Ending a Host costs its terminals their screens and history, so one that only is
slow gets that long to come back. The Worker ends it only when the Keeper holds every terminal that
still runs there, wherever a move left it, and every live child process of the Host is one the Keeper
holds; recovery then follows as for a crash. Otherwise the Host is left running and the stall
recorded once. A request that meets a hung Host first holds the care off until its exchange passes
the 10-second bound, which ends the Worker and leaves the Host to the next Worker's
[adoption](#replacement-adoption), which waits for it once more.

## Worktree discovery job

The serialized request loop admits OBCN worktree-job requests (start/poll/cancel) for the
`worktree list` Server flow both before the first Launch and after Host admission. One process-level slot runs one discovery job at a time — a
`git rev-parse --path-format=absolute --git-common-dir` probe followed by `git worktree list
--porcelain -z` inside the Server-supplied directory; a source query adds `--show-toplevel`
to the same probe and splits its two lines, so one Git start answers both. These reads,
[status reads](#workspace-git-status-reads) and removal facts start the
[read Git](../../crates/git-process/README.md#program), which on Windows can be the Git that
the Git for Windows launcher would start; mutations keep `git.exe`. Both reads run under a fixed five-second TTL counted
from admission and one shared 64 KiB stdout budget across both stages; the stage that crosses
the combined budget owns the `too-large` attribution. Every request is fenced by the exact
`{workerId, generation, jobId}` tuple and answers a typed result frame; `rejected-fencing`,
`busy`, and `dead` are honest outcomes, never fabricated completions. The job reports raw
bounded bytes only — porcelain parsing and malformed-listing rejection are the Server's
authority, not the Worker's. A Git start that is cancelled or runs out of time or room ends
together with what it started, such as a filter: its Job on Windows, its process group elsewhere.
The owner reaps its child autonomously — a dead or evicted
job retains only a bounded receipt until the next start replaces it; cancellation keeps the
terminal outcome observable through `poll`.

## Agent integration job

`agent_integration_jobs::AgentIntegrationJobs` answers OBCN kind 31 in both the pre-Host and Host
request loops and is the Session's only Agent integration job writer; `uninstall` runs the writer's disable in its own process once every Session has stopped. Every action is fenced to this Worker
ID and generation before owner access. Start decodes the contract request, then runs one writer
thread; while it runs, another Start answers `Busy`, and a replayed Start with the same document
answers `Accepted`. The writer uses this Worker's own home directory and `PATH`, with the macOS
addition below, under the request budget or the contract's 40-second ceiling. Cancel sets the
cooperative termination the writer observes between bounded steps. Poll returns the encoded
report; a job that panics or whose report exceeds the contract bound is `Abandoned`. Eight
settled jobs stay pollable, and admission evicts the oldest settled one first.

On macOS a Session that the window started from Finder or the Dock inherits launchd's `PATH`,
`/usr/bin:/bin:/usr/sbin:/sbin`, which has none of the folders a profile adds, such as
`~/.local/bin`, Homebrew's or npm's, so the writer would find no Agent installed there. Before each
operation the job therefore runs the system shell a new terminal starts (`$SHELL`, the account
shell, then `/bin/sh`) once as `-i -l -c 'exec /bin/sh -c "$ORCHBEE_LOGIN_PATH"'`, through
`posix_spawn` with an empty signal mask, standard input from `/dev/null` and its own process group,
as the Agent probe below does; `/bin/sh` prints a marker line and then the `PATH` the startup files
left. The writer searches that value first, then this Worker's own `PATH`, and starts every provider
command with the two joined, so a program an npm install put there finds `node`. The lookup gets
six seconds within the budget and observes Cancel; a lookup that fails or prints no marker leaves
this Worker's own `PATH`. An interactive shell takes a controlling terminal when it has one; this
Worker has none, since the Server starts its own session. Other platforms search only this Worker's
`PATH`.

## Agent probe job

`agent_probe_jobs::AgentProbeJobs` answers OBCN kind 37 in both the pre-Host and Host request loops
and runs the node's one Agent probe, the lookup behind the Server's Agent catalog, or one Agent's
model list. Every action is
fenced to this Worker ID and generation before owner access. Start runs one lookup thread for the
requested command names; while it runs, another Start answers `Busy`, and a replayed Start with the
same names answers `Accepted`. Poll returns one result per name in request order; Cancel sets the
flag every query observes. Eight settled jobs stay pollable, and admission evicts the oldest
settled one first. Windows, macOS and Linux each have a lookup.

On Windows the lookup, which no Client runs on its own, uses the system directory's
`where.exe /Q $PATH:<name>` with a cleared environment, the fixed `PATHEXT` `.EXE;.COM;.CMD;.BAT;.PS1`,
no window, and a kill-on-close Job; four threads each run one query at a time, a query gets 900
milliseconds, and the whole probe six seconds, 0.6 seconds of it reserved for teardown. Exit code 0
is Found and 1 Missing; any other ending, a deadline, or a cancellation leaves the name
`Unavailable`. The search path is not this Worker's `PATH`, which was inherited when the Session
started: the Terminal Host builds every shell's environment from the registry at launch, so the
probe reads the Machine and User registry environment once and repeats the Host's projection of
`PATH` (Machine `Path`, then User `Path`, each expanded from registry values and the runtime values
the Host keeps, joined by `;`). A registry scope it cannot read, or a projection past the Host's
bounds, leaves every name `Unavailable`, because such a launch fails too. This is the search path a
shell has before its profile runs: a directory stored in the registry `Path`, such as a version
manager's shim directory, is searched, but a directory a shell profile adds, such as one that
`mise activate`, nvm or fnm puts on `PATH`, is not, so an Agent that only a profile enables reads
`Missing` although it starts in a Panel.

On macOS and Linux a new terminal starts a login shell, so the lookup searches the `PATH` such a shell ends
up with. It starts the system shell a new terminal starts (`$SHELL`, the account shell, then
`/bin/sh`) once as `-i -l -c 'exec /bin/sh -c "$ORCHBEE_AGENT_PROBE"'`, with standard input from
`/dev/null` and its own process group: the system profile (on macOS `/etc/zprofile`'s
`path_helper`), the person's profile and
their interactive startup file run first, then `/bin/sh` runs the script in that variable, which
prints a marker line and then `found` or `missing` for each name in `ORCHBEE_AGENT_PROBE_COMMANDS`
by `command -v`, with globbing off. Neither the names nor the script are ever parsed by the
person's shell. The whole probe gets six seconds before the process group settles; answers printed
before a deadline or a cancellation stay answers, and every other name, or a missing marker, is
`Unavailable`. The lookup thread clears its signal mask before it starts the shell, because a
child keeps the mask of the thread that starts it.

A model list, `StartModels`, runs the named Agent's `models` subcommand the way a person's new
terminal runs a command they type: through the shell such a terminal starts, after its profile or
startup files, so their own alias or function of the name applies. The name is limited to ASCII
letters, digits, `.`, `_` and `-`, and each `--settings` value goes in quoted. On Windows
the default PowerShell, with its profile, reads the script on standard input with `-NoLogo
-NonInteractive -Command -`, in the person's home folder, with the registry search path above and
no window, in a kill-on-close Job; on macOS and Linux the system shell above runs `-i -l -c` with
the command line in `ORCHBEE_TYPED_COMMAND`, which it evaluates, so the person's shell parses it
there; fish gets the line in its own grammar. The script first prints a marker and what the name
resolved to, which the answer's first line, `orchbee-agent-models`, repeats, so the Server can tell
the person's own wrapper from the program. The run gets 14 seconds and at most 256 KiB of output;
the lines after the marker are the answer, up to 128 with that first one, only when the command
exits 0, and none otherwise. Nothing it prints is logged. The run itself is
`orchbee_local_runtime::TypedCommand`, which `orchbee-files` shares.

## orchbee-files process

`files_process::FilesProcess` answers OBCN kind 45 in both the pre-Host and Host request loops and
is the only owner and reaper of this generation's one `orchbee-files` process, which the Server
starts for the File Bar. Both actions are fenced to this Worker ID and generation. A start ends a
process the Worker still holds first, since the Server asks for one only when it holds no link, so
a generation never runs two. It then opens the cohort's `<stem>-files` and checks it against the
digest the cohort's `file-bar.json` declares; a cohort without that sidecar or that file, and a
Worker started with explicit endpoints, which has no cohort, answer `Missing`. The program gets `--local-endpoint <endpoint>`
and the token line on standard input, never among the arguments, which other processes of the user
can read, and the environment a terminal launch starts from: on macOS a new terminal's login
`PATH`, because a Worker that launchd started lacks the person's tools, such as a Homebrew `git`.
On Windows it runs in a kill-on-close Job, and on macOS and Linux it leads its own process group
through the retained spawn, so the Worker's end also ends it. The answer comes once the process
exists, with the process ID and start time that name it exactly; its admission is between it and
the Server, which names that identity to end a start whose link never became ready. An end settles
only the process of that identity, `SIGTERM` and then `SIGKILL` to its group on macOS and Linux or
its Job's end on Windows, within the five-second settle budget, which the request loop waits out.
The loops reap a process that ended on its own, as at its idle exit, between requests.

Each Git command the process runs leads a process group of its own, outside the process's group,
so a killed process would leave it running. On macOS and Linux the process's standard output is
therefore a pipe that a thread of its own reads: the process reports there each group it starts,
and once the process ended, killed or not, the thread ends each group still reported, as a
[group report](../../crates/local-runtime/README.md#retained-commands) does. The thread ends with
it, and its outcome reaches the diagnostic log; a Worker that exits first ends no group. On Windows
the process's Job ends every child with it.

## Background job owners and exit

Each Worker generation owns five kinds of background jobs. The request loop borrows them;
pre-Host to Host handoff and Windows Server handoff keep the same owners, so ownership never
moves to another thread or connection.

| Job                            | Owner                                           | Platforms | Physical cleanup bound after cancellation                                          |
| ------------------------------ | ----------------------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| Worktree discovery             | `worktree_discovery_job::WorktreeDiscoverySlot` | all       | five-second Job/child settlement                                                   |
| Worktree mutation              | `worktree_mutation_job::WorktreeMutationSlot`   | all       | five-second Job/group settlement                                                   |
| Plugin and configured commands | `plugin_jobs::PluginJobs`                       | all       | five-second Job settlement; five-second process-group settlement off Windows       |
| Agent integration              | `agent_integration_jobs::AgentIntegrationJobs`  | all       | 0.6-second provider command teardown                                               |
| Agent probe                    | `agent_probe_jobs::AgentProbeJobs`              | all       | 0.6-second `where.exe` Job teardown; five-second process-group settlement on macOS |

Every owner separates the stop request from task completion. `request_stop` closes new
admission where the owner has admission, signals every running task and never waits.
`stop_before(deadline)` requests stop, then joins tasks only after they finish: `Ok` means
every task has ended, `TimedOut` means stop is requested but completion is unproven, and
any other error means cleanup is unknown and admission is retired. Drop requests stop and
joins only already-finished tasks; it never waits for an unfinished one.

`terminal_operations::background_jobs` applies one contract to every exit path. It
requests stop from all owners before waiting, observes each owner against one shared
deadline even after another fails, and reports the first failure. Explicit shutdown uses
the request deadline (at most 60 seconds for the whole shutdown); a shutdown that keeps the
terminals goes on to release the Host even when that stop fails, since no kept terminal depends on
a background job, and records the failure as `cleanup-unproven`, while one that disposes them
reports it as incomplete. Every other loop exit,
including Server disconnection, protocol failure and Host start failure, uses one
six-second window, which exceeds each owner's five-second cleanup bound. Unproven cleanup
never replaces the loop's own error: it is recorded as `cleanup-unproven`, the loop's error
keeps naming why the loop ended, and a loop that ended cleanly reports the cleanup failure
instead. A task still running when the window closes is detached, and the Worker never claims
its cleanup succeeded.

## Live viewer relay refinement

After Host acknowledges a projection pause, Worker drops that Viewer's pending projection record,
frame flight and blocked marker while preserving event/lifecycle queues and its sequence cursor.
This mirrors Host abandonment: old feedback cannot settle the reactivated projection, and the next
full snapshot cannot collide with an obsolete relay flight. The pause regression in
`src/host_connection/viewers/tests.rs` covers queued and delivered frames, event preservation,
byte-budget release, neighboring Viewers and sequence fencing.

The Worker owns one broker connection per Host; Server alone issues viewer attachments. Each generation-scoped viewer has read capability, an independent bounded delivery slot and at most one frame awaiting exact Client feedback, beside which a pushed viewer may have frames already acknowledged to the Host. Worker validates the envelope and fixed routing metadata, retaining the opaque Host record without decoding rows, VT or history. Attach/poll/feedback/detach serialize with Launch/Start on the admitted Server connection. Poll transfers ready records without awaiting terminal output; downstream delivery cannot retain the Worker operation slot. The Server relay core abstracts lane isolation; concrete carrier tests check this integration.

When a viewer's record or event first becomes pollable, the Worker's server transport writes one
`TerminalViewerRecordReady` between requests, while it waits for the next one. A viewer repeats the
hint only after a later Poll, so an unread record costs one message however many frames replace
it. Poll never crosses to the Host and still returns the record itself.

A viewer attached with pushed delivery, which the Server asks for on a remote node's wire, gets the
record itself in the hint's place, as `TerminalViewerRecordPushed`, taken as its Poll would take
it. The viewer then holds that record outside until the Server shows it taken: a frame's feedback,
a pause that abandons the frame, or a Poll; a Poll's own record is outside in turn. After the pushes
at each boundary, the Worker acknowledges to its Host each pushed frame that went out, by a push or
a Poll's answer, so the Host sends the next while the Client's feedback crosses the link; that frame
no longer holds the viewer's place, and one more record may follow it out. A viewer keeps at most
`PUSHED_FRAMES_AHEAD` frames ahead, and once more than one is ahead, at most `PUSHED_BYTES_AHEAD`
record bytes among them: small frames, such as typed echoes, keep a long round trip full, while a
large frame waits until feedback makes room or goes alone. The Server's feedback settles the oldest
frame ahead in the Worker: applied, the frame in flight follows the others ahead if they have room;
refused, the deltas ahead behind it can no longer apply, so the Server drops them unseen up to a
snapshot ahead, which the Client takes instead. With no snapshot ahead, the Worker asks the Host for
a snapshot in place of a delta in flight, or, with none in flight, pauses and activates the
attachment so the Host's next frame is a snapshot. Dropped deltas still count as frames ahead, and
a delta abandoned after it went out holds back every acknowledgement, until a later frame's feedback
shows the Server dropped them. A Host that does not take an acknowledgement
closes the viewer; a failed Host connection ends as a failed read does. Host records read during
these exchanges ready their viewers for another boundary at once. Pushes follow the hints and the title note at each boundary between
requests, one record for each ready viewer, even when the Server's next request is already
waiting: on a remote node's wire the Server writes requests ahead, and stopping for one would hold
records back for as long as requests keep coming. Each record is written whole within its own
record bound while every Host is still read, and a request that arrives meanwhile waits for it.
These records count against that request's bound, which starts at its first readable byte or, for
a request already waiting, at the boundary. A closed or moved viewer is hinted instead, since only
its Poll tells the Client.

Beside the frame record slot, each viewer keeps a bounded four-deep FIFO of complete opaque viewer
events counted in the same retained-byte budget. It carries kind-53 `HistoryChanged` plus the
selection and external-effect records named below; Worker decodes only the attachment and event
family identity needed to validate exact routing and ordering. Bell and clipboard-write keep
separate strictly increasing sequence cursors, so the same sequence value may occur once in each;
their accepted records share the FIFO's arrival order. Poll serves one of two sources — the
frame/projection-blocked record slot or the event FIFO — under an explicit next-preference that flips
after every successful delivery and prefers the record slot initially, so an unsettled frame flight
never blocks a queued event and a continuously ready source overtakes the other at most once. Event
delivery never touches `flight.delivered`, `last_sequence`, or frame acknowledgement state, and
`HistoryObserved` travels the existing feedback lane without settling a frame flight. Selection
state is a level the Host reports again after every generation change, so a pane resized column by
column emits a burst of selection snapshots: each new snapshot removes the queued snapshots of its
viewer, other than an eviction the Client must observe, before it is queued. Only distinct events
can therefore fill the FIFO. FIFO or aggregate-byte saturation closes only that viewer; close,
remove, cleanup, Host loss, and target cleanup release frame and event bytes exactly once. A valid
viewer event addressed to an already-retired viewer is consumed like a late frame record instead of
retiring the broker. So is one for an attachment this Host epoch detached, whose identity the broker
keeps among the last 256 detached, and one for any other attachment it does not hold, which also
writes a rate-limited `host-unexpected` record. No viewer event ends the broker. A break in one
viewer's flow or sequence, such as a frame sequence that does not advance, a delta without its
snapshot, a stale recovery or projection block, or a replayed bell or clipboard write, closes only
that viewer, releases its bytes and writes a `flow` record; an event whose envelope or payload
breaks its contract is dropped with a `contract` record, and a viewer it names is closed. A later
cleanup detaches each closed viewer, and every other viewer keeps its slot and sequence.

The OBCN viewer carrier and Worker attachment transitions now serve Server's admitted Client
Session relay, with actual Host process traces. Server owns OBCS viewer messages and Session cleanup;
bare Linux entry now consumes this path.
The live-viewer bound per Host connection, at most one retained Host record per viewer, and a
128 MiB aggregate retained-record budget are implementation bounds, not release performance
budgets; the owning model is the
[viewer capacity and record budget reference](docs/viewer-capacity-and-record-budget.md).
A missing or contradictory feedback never acknowledges a Host frame.
`NeedSnapshot` preserves its reason and sequence; `ProjectionBlocked` remains an attachment event.
A full delivery slot closes only that viewer and releases its queued bytes, and a valid record
that would cross the aggregate budget retires only its addressed viewer the same way. Its Host
detach runs in a later cleanup, after an ordinary Server operation's own work and before its reply;
lifecycle steps bypass this cleanup. Late events for that closing viewer are drained without
retaining another frame. No blocked event or frame is silently replaced; only a newer selection
snapshot supersedes a queued one of the same viewer. The broker's `host_connection`
module owns event routing, viewer slots, controller grants, and the shared deadline exchange; `terminal_viewer_operation`
maps admitted read-only commands and validates their exact Host responses. No viewer-state borrow
survives Host I/O. Attach performs two sequential bounded exchanges (capabilities, then active
projection demand). Cleanup detaches closed viewers and their controllers after a request's own
work, within its own share of the request bound (see
[the request loop](#integrated-authorized-request-loop)); what it does not
reach waits for a later request. Server budgets twenty seconds for a request's exchanges and OBNR
record delivery. A correlated Host refusal or other answer than the exact acknowledgement refuses
only that request as `HostRejected` and closes that viewer, which a later cleanup detaches; a
refused Detach counts as detached.
Lifecycle and
metadata notifications are validated and drained, while application-signal effects use the Agent
drain. Bell, clipboard-write, selection-changed, selection-export-chunk, and
selection-export-finished records retain their original bytes in the exact viewer's bounded event
FIFO and leave through Poll; Worker never performs their external effects. Their Client behavior is
owned by [native terminal selection and effects](../orchbee/docs/native-terminal-selection-effects.md).
Detach and broker loss release transient attachments and preserve retained terminals. Reattachment
requires a fresh Server-issued attachment identity; no input or resize authority is granted here.

Evidence maps the existing authority/relay model to deterministic routing, exact-feedback, stale
scope, and capacity tests, plus a real Worker/Host trace with two viewers, a stalled viewer, snapshot
feedback, detach, reattach, and retained terminal lifetime. Wire tests check bounded framing and
opaque byte preservation. The current-context challenge pass is not independent review evidence.

## Controller grant and effects

`terminal_control_operation` consumes Server-issued OBCN acquisition, input, resize, paste, file
paste, and internal release requests; paste arrives as the dedicated `OBNQ` record on the same
stream.
`host_connection::controllers` owns bounded pure grant state: one controller per
Host terminal, the exact viewer and controller identities, pending or accepted Host capability
revision, and the highest consumed sequence. No grant-state borrow spans Host I/O. Both viewer and
controller adapters use the correlated, deadline-bounded exchange owned by `host_connection`.

Acquisition requires a live read-only viewer and creates a separate Host attachment with read
disabled, input and resize enabled, and the resize lease requested. It preserves that viewer's
projection baseline. Only an exact capability acknowledgement commits the grant. That attachment
has no projection, but the Host admits its focus claim by its own demand, so the Worker keeps that
demand equal to the viewer's: a new grant takes the viewer's current demand, and a viewer's demand
change reaches its controller first, which repairs held input and the focus claim before the viewer
pauses. Input preserves
1 through 4,096 raw bytes and uses the accepted capability revision; the Host must acknowledge the
entire byte count. Resize must acknowledge the complete geometry. Paste preserves 1 through
262,144 opaque bytes as kind-39 `PasteAutoInput`; the Host must acknowledge a positive
`accepted_bytes` no greater than `min(2 × content + 12, negotiated input limit)`, and its typed
failures map to the four `HostInput*` rejections. A paste through a controller is a person's, so
when the Host offers `paste-events` it carries the clipboard flag: a program that turned on kitty
paste events receives it as a paste event, and the bound rises to at least 256 bytes, the longest
event. A Send's paste never carries the flag, so it is typed in its place among the Send's records.
A file paste names a file this Worker's [terminal file stage](#terminal-file-stage) stored and one
of four image types, and becomes kind-87 `PasteFileInput`: a Host without `paste-events` answers
it `HostInputUnavailable` before any Host I/O, a path that is not a completed file directly in the
stage folder `HostInputInvalid`, and a Host whose program turned paste events off meanwhile
`HostInputUnavailable`, so the Client pastes another way. The Host must acknowledge it with
`InputAccepted` and any byte count. These actions reject a wrong
viewer/grant or non-increasing sequence before Host I/O. Known Host rejection consumes the sequence
and keeps the grant. A contradictory acknowledgement consumes it too and releases the grant, and the
request answers `NotController`, so a Client that wants control acquires it anew; a lost exchange
closes the broker. Nothing is replayed. For a request made under a grant, `NotController` and
`ViewerUnavailable` are the only refusals that mean the grant is gone, released here or with a
viewer this Worker closed, and the Server's lease follows them; every `HostRejected` such a request
receives leaves the grant in place. A refused Acquire or Takeover leaves its requester without a
new grant, whatever it answers.

Viewer detach or closure first releases its controller, then detaches the viewer. Internal release
is idempotent only when that viewer has no controller; it never clears a different current grant.
A lease event that contradicts a live grant closes only that controller's viewer, which a later
cleanup detaches with its controller, and writes a `flow` record; a lease event for a controller
the broker does not hold is dropped and recorded. A release whose Detach the Host
refuses or answers otherwise still forgets the grant. Exact retired-target events
after known Dispose are validated and drained. Neither release nor loss promotes another
viewer or terminates retained execution. Controller grants stay capped by the protocol's
`MAXIMUM_CONTROLLER_GRANTS` regardless of viewer count; cleanup and normal operations share the
single Host writer.

Deterministic grant tests cover exclusivity, stale scope, pending acquisition, sequence exhaustion,
and explicit re-acquisition. The paste process test covers typed Host failures with no replay.
Server's real two-Client process witness verifies shell input,
actual PTY geometry, non-controller rejection, detach, and a fresh grant for the other Client.
These runtime witnesses refine the existing authority/relay models; they do not establish public
TUI behavior, independent review, or measured release performance.

### Semantic paste admission modeling record

The model folds Server's per-controller sequence and Worker's per-grant sequence into one
`grantSequence`, keeps a static grant set, and folds child exit, writer stop, failure fencing, and
client input closure into `terminalAlive`. Preparation snapshots the bracketed-paste mode under
the terminal mutex; commit publishes under the separate input-admission lock after Core
re-authorization — the model never claims one mutex spans both. It asserts no fairness:
`ReservationReleasedOnce` is transition safety, `SettledRequestHasOutcome` states only
`settled => outcome # "none"`, and exactly-once sequence consumption follows the unidirectional
phase graph. Byte budgets, identity widths, and the four typed rejection codes remain
codec/schema/process-test evidence, not model claims.

## Default interactive launch resolution

The Worker never opens `config.toml`. The Session reads its last valid settings once before it
admits each creation and sends the confirmed scrollback, terminal default colors
and, for a default launch, the selected profile's command in the
[launch preference capture](../../crates/capability-node-protocol/README.md#launch-preference-capture).
A saved change therefore reaches only later creations; running terminals, cached launch facts and
deferred Start keep their capture. The Worker resolves device facts itself: explicit programs
bypass default-shell discovery, a custom profile uses its literal argv, and the System shell uses
the resolver below with optional POSIX login. The Worker runs that resolver once per generation,
before it registers with the Server, and reports the resolved shell's file name in its
[`WorkerHello`](../../crates/local-worker-protocol/README.md#framing-and-messages) so the Server can
name the generation's default launches. Every default launch of the generation reuses the result:
a shell installed while the Session runs becomes the System shell only in the next Session, and
removing the resolved shell turns later System-shell launches into the Host's typed launch failure
until then. An `Unavailable` capture refuses only that creation before Host effects. An `Absent`
capture keeps the System shell, Host colors and Host scrollback.

The shared `UserTerminalColors` resolver supplies Host-default Light/Dark from explicit application
appearance, while System keeps the existing Host baseline. Explicit terminal Light/Dark/Custom win.
The launch profile installs those foreground/background defaults with their scheme, so Host OSC
10/11 replies use the captured launch colors. Controlling Clients update existing query palettes through revision-fenced theme application;
reversible Settings previews remain local until committed. See
[native themes](../orchbee/docs/native-themes.md).

When an admitted OBCN Launch carries an explicit launch selection, the request loop adopts its
executable and argument vector, with only the Windows interactive PowerShell refinement below:
no `PATH` search, no shell resolution, and no
silent fallback to the default shell — a spawn failure is the Host's typed launch failure. The
selection shares the same default environment and cwd/profile composition below. On macOS the
program also gets the `PATH` a new terminal's shell has, unless its launch environment names
`PATH`: the generation's first explicit launch runs the
[Agent integration job's login-shell lookup](#agent-integration-job) once, on the serving thread
within six seconds, and every later explicit launch reuses that value followed by this Worker's
own `PATH` folders it lacks, such as the cohort's. A lookup that fails leaves this Worker's own
`PATH` for the rest of the generation, and a profile change reaches explicit launches in the next
Session.

The shared runtime's `default_interactive_launch` module supplies the running request loop's
launch-fact composition only when no explicit selection is present. Its transport-neutral
`DefaultInteractiveLaunch` output owns only one
resolved executable, an exactly empty literal argument vector, and three fixed environment entries.
The loop combines these with Worker-local cwd, Terminal Protocol profile, geometry, and independent
creation identity. The three entries map to the Terminal Protocol launch environment. The
invocation-scoped `CreateTerminal.environmentOverlay` stays empty on the explicit-endpoint path;
on the managed local-runtime path it carries the single Agent observation variable described below.

Per-launch `cwd` arrives already selected by the Server: explicit override, accepted Workspace
directory, then Worker home if absent. Host owns the actual directory check and spawn failure. The
Worker home is looked up on a helper thread, since an account service or a profile folder on an
unreachable share can stall: the serving thread waits for it at most two seconds, and past that, or
while four lookups are still running, the Launch fails before handoff with a `request-unprepared`
record and any late answer is dropped.
The loop appends the validated OBCN environment to the three default launch entries, for either
an explicit program or the default shell. Host inherits its environment and applies these literal
entries; Worker process environment is never changed. The caller cannot override Orchbee or
terminal identity variables. This is launch data, separate from the observation-only
`CreateTerminal.environmentOverlay` described above.

Resolution considers an inherited `SHELL`, then the effective operating-system account's shell,
then `/bin/sh`. A candidate is valid only when its path is nonempty, absolute, valid UTF-8, free of
U+0000, no longer than 4,096 bytes, resolves to a regular file, and is executable by the process's
effective user at resolution time. An invalid or unusable candidate falls through without exposing
its value. If even `/bin/sh` is unusable, resolution returns the typed `NoUsableShell` failure.

The native adapter reads only `SHELL`, the effective-user account record, and executable metadata
and access state. It neither canonicalizes a selected path nor starts a process. The result always
sets exactly `TERM=xterm-256color`, `COLORTERM=truecolor`, and `TERM_PROGRAM=ghostty`; it never
copies caller-transient or product variables, reads a cwd or launch profile, emits diagnostics,
opens a Server/OBCN/Host transport, or constructs a Host command. Pure table tests own candidate
admission, all selection combinations, output facts, and typed failure; native tests cover the
executable probe and the current-machine resolution boundary. A file can change after this
observation, so the eventual Host execution boundary still owns typed launch failure.

### Character locale

On macOS and Linux every launch, default shell or explicit program, also receives a UTF-8 character
locale when the environment it would start with names none: when neither its entries nor the
Worker's environment set a nonempty `LC_ALL`, `LC_CTYPE` or `LANG`, the entries gain `LANG`, which
is `en_US.UTF-8` on macOS and `C.UTF-8` on Linux. A Session started from Finder, the Dock, a login
item or a restart by an update inherits launchd's environment, which has none, and its shells would
otherwise run in the C locale, where `ls` prints `?` for every byte of a non-ASCII name and the line
editor refuses non-ASCII input. Terminal.app, iTerm2, VS Code and Ghostty set `LANG` in the same
case. A locale already named, UTF-8 or not, is never replaced, no other variable changes, and nothing
is added when the host lacks the locale (`/usr/share/locale/en_US.UTF-8` on macOS,
`/usr/lib/locale/C.utf8` or `C.UTF-8` on Linux). Windows launches are unchanged. The rule lives in
the shared runtime's `character_locale_entry`; a Worker on another machine applies it to that
machine's environment.

### Claude Code's limits

Unless the Session's `agents.plan_limits` is off, every launch has Claude Code hand over what its
provider told it of the plan's limits and which model it used, which
[`orchbee-files`](../orchbee-files/README.md#what-the-agents-used) reads. Claude Code loads the
plugins in the folders that `CLAUDE_CODE_PLUGIN_DIRS` names for one process alone, so the
environment gains that variable: the folder of the plugin in `claude-code-limits/`, as the Worker
lays it down in the data root of its machine, in front of the folders the launch or the person's
environment names. Nothing is written into the settings of Claude Code, and a version that does not
know the variable ignores it. Claude Code itself counts every plugin it ever loaded: the entry
`orchbee-limits@inline` under `pluginUsage` of its own `.claude.json` stays there, also once Orchbee
is uninstalled.

An organization's managed settings can make Claude Code refuse to start with such a folder. Where any
exist, of which the Worker looks at nothing else, the variable therefore stays what it was. So it
does when the files cannot be laid down within half a second: no terminal fails for them.

### Antigravity's limits

Under the same setting every Antigravity of a terminal hands over what it knows of its account's
limits, whether the person types `agy`, an alias or a function of theirs calls it, or Orchbee
[starts it](#agent-start-command). In a managed shell, and in bash and cmd on Windows, `agy` is a
program of Orchbee's, which starts Antigravity and names settings to it for that one run
([Files](../orchbee-files/README.md#what-the-agents-used)). Nothing is written into the person's
files.

The program is a copy of the `orchbee-files` beside this Worker and acts by its name, `<stem>-agy`.
It lies in the data root's `internal/limits/antigravity/` and not in the folder of a version, which a
terminal can outlive. Before such a shell starts on a machine where Antigravity was used or can be
found, the Worker lays the copy down, anew only where it no longer has the size and the time of
`orchbee-files`. It counts only once it ran, since a home folder can forbid that. No terminal waits
for this longer than half a second or fails for it. The copy is no hard link, because a cohort admits
no file that has one. Windows replaces no program that runs, so there the earlier copy gets another
name and goes once it no longer runs.

The managed startup of the shell defines `agy` after the person's own startup files. zsh, bash and
fish [define a function](../terminal-host/docs/runtime-model.md#prompt-gated-input) that runs the
program in `ORCHBEE_ANTIGRAVITY`. PowerShell runs the commands in `ORCHBEE_SHELL_COMMANDS`. They
define an alias, since a function there changes the arguments it hands on, and a second one,
`agy.exe`, for functions that say so.

bash and cmd have no managed startup on Windows. A bash gets the function in its environment
(`BASH_FUNC_agy%%`), so the scripts it runs know it too. A cmd gets an alias of its console, as
`doskey` sets one, which counts for the lines typed there. Once the Host has started it, a
short-lived process of the Worker's own program attaches to that console and sets it
(`--define-antigravity <pid> <creation time> <program>`); nothing waits for that. cmd titles its window
with the line it runs, which would name a terminal by the program's path, so the alias puts
`--typed-in-cmd` first and the program has the title say `agy` again. The PowerShell that
[carries an Agent's arguments](../orchbee/docs/windows-agent-start.md#windows-argument-boundary) from
a cmd runs the commands in `ORCHBEE_SHELL_COMMANDS` as well.

What the person has under the name `agy` stays theirs: a function, a script and, in PowerShell, fish
and cmd, an alias. A path, `command agy`, a batch file and every other shell start Antigravity as
ever.

A resumed run takes over the
[options](../orchbee-server/docs/agent-session-resume.md#carried-options) of the run before it but
not these settings, which every run is named anew.

### Terminal launch palette

The effective default colors also choose the rest of the launch theme. Their scheme selects the
slot of that polarity from the launch capture's `lightTheme` and `darkTheme` ids, and
[`orchbee_color_themes::select`](../../crates/color-themes/README.md) resolves the slot's id to a
shipped theme; an id this build does not ship, or one of the other polarity, takes the Orchbee theme
of that polarity. A launch without a Session capture uses the Orchbee pair. The launch profile
carries the theme's cursor and ANSI 0–15, then the standard xterm color cube and 24-step gray ramp,
so a dark terminal never inherits light-tuned ANSI colors. The theme never replaces the default
colors: Theme and Host under an explicit appearance capture the selected theme's canvas, while a
Custom or observed Host pair keeps its values and takes the theme of its luminance-derived scheme.
Every created terminal retains its last complete query theme for compare-and-set updates. On
control acquisition and confirmed palette changes, `host-colors` supplies the controlling Client's
effective defaults, cursor and ANSI 0–15, regardless of the launch's display mode. Known entries
replace the query palette through `ApplyTerminalTheme`; extended entries stay Host-owned. A stale
revision reconciles the complete current theme and retries once. Read-only Clients resolve their
own tagged cells without changing this shared query state. Named TUI themes report without waiting
for an outer-terminal probe, so Windows Light cannot answer OSC 11 for a dark controlling TUI.

**Vetoable decision:** when the outer terminal does not answer every OSC 4/12 query, unknown slots
and cursor remain explicit absences in the report. The Worker preserves their current query
fallback and applies observed entries. This is not evidence that an unobserved slot matches a
custom outer palette; Terminal colors still paints the true slot through `Indexed(n)`. The system
appearance is only the default before a Client reports; it cannot override a controlling report.

## Worker-local authorized Host-operation kernel

The application-private `terminal_authorization` module is the running request loop's
carrier-neutral deterministic kernel for the private Host launch adapter. It consumes the semantic
[`orchbee-capability-node-protocol`](../../crates/capability-node-protocol/README.md) Launch and
Start values. The loop constructs one kernel per admitted Server attachment.

The composition root constructs this intrinsically version 2 kernel with only the current
local-Session `WorkerId` and the nonzero Worker generation accepted by OBLW.
Its carrier must authenticate the active authoritative Server and supply only well-formed issuance:
within that Server authority, every `OperationId` is globally fresh across Terminals, Workers, and
Worker generations. The kernel deliberately keeps no unbounded cross-terminal collision ledger and
does not claim to contain a Server that violates that producer invariant.
A successor Server authority may begin a new producer scope only after its generation, lease, and
fence transition makes every earlier authorization non-current.

One kernel represents one accepted Worker generation and counts at most 1,024 terminal bindings
that may still name a Host terminal for that generation. A binding stops counting as soon as the
kernel records its terminal Disposed or its Launch definitively rejected or failed, and it leaves
the map only when the Server retires it with the lifecycle `Retire` step; there is no TTL, LRU, or
other eviction transition. Capacity rejects
only a previously unseen `TerminalId`; exact cached replay and a valid higher-fence replacement of
an existing terminal remain eligible when the map is full. This behavior is terminal-launch
capability version 1; a mismatched request fails closed as
`UnsupportedCapability` before capacity is considered. The current kernel is intrinsically a
version 2 implementation; its constructor cannot be configured to admit a legacy or future
capability while retaining version 2 capacity semantics.

A replacement Worker's kernel begins with one import instead of admissions: an imported binding
holds only its fence, as a floor at and below which every operation is refused, its Host identity
and the receipts of a Close in flight, and the kernel also holds the Host terminals the adoption
quarantined, whose Start it refuses. A higher fence replaces an imported binding as it replaces an
admitted one; [Replacement adoption](#replacement-adoption) owns the import's rules.

Every admission or pre-handoff decision also receives an explicit Unix-millisecond time, and Start
admission receives the currently observed Host epoch. A returned dispatch is permission to prepare
the matching operation, not evidence that a Host effect occurred. The adapter must call
`begin_host_handoff` with a fresh observed Host epoch immediately before the first possible Host
effect, then report one typed Host completion, definite pre-handoff failure, or post-handoff unknown
outcome through the same private dispatch token. The kernel retains the maximum time it has
observed, so a caller-visible wall-clock rollback cannot revive any expired lease.

### Authorization-kernel modeling record

| Field        | Current contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem      | The OBCN carrier may deliver a Server-authorized Launch or Start more than once, late, for the wrong Worker generation, or after authority has advanced. Worker must decide locally whether one Host operation may begin and must preserve the exact terminal result without acquiring Server placement authority or performing the Host effect itself.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Inputs       | Canonical OBCN `AuthorizedTerminalLaunch` or `AuthorizedTerminalStart` from an authenticated authoritative Server that obeys the globally fresh `OperationId` producer invariant, with its authorization capability checked against the kernel's intrinsic version 2 policy; the caller-supplied current local-Session Worker ID, nonzero OBLW generation, and current Unix-millisecond time; the observed Host epoch at Start admission and again at the handoff boundary; and a typed Host completion. A missing result or occupied slot remains explicit state rather than inferred success.                                                                                                                                                                                          |
| Data         | `AuthorizedHostOperationKernel` owns complete highest-fence bindings per Worker generation, at most 1,024 of them still able to name a Host terminal, keyed by product `TerminalId` and including operation kind, full authorization, Launch or Start payload, and an optional exact cached result. It separately owns one process-local slot in `empty`, `awaiting-handoff`, `handed-off`, or `result-ready` state and a maximum-observed Unix-millisecond high-water mark. A private `AuthorizedHostDispatch` retains the complete admitted operation and therefore its generation and authority binding.                                                                                                                                                                              |
| Outputs      | Admission returns `Dispatch`, `ResultReady`, or `SlotOccupied`; handoff returns `HandedOff` or `ResultReady`; `take_result` returns one typed OBCN Launch or Start result, including `CapacityExceeded` for a valid unseen terminal after the retained-binding limit is reached; invalid completion observations return a typed internal error without changing the slot. The kernel opens no carrier, performs no Host call, emits no product event, and writes no durable state.                                                                                                                                                                                                                                                                                                       |
| Invariants   | Wrong Worker, stale generation, unsupported capability, expired new lease, lower fence, conflicting same-fence binding, and a valid unseen terminal beyond capacity never dispatch. An exact binding dispatches at most once and replays only its cached exact result, even after expiry or at capacity. Once the kernel observes a lease as expired, a lower later time cannot revive it. A valid higher fence replaces the prior binding and clears its cache even at capacity. Capacity rejection never inserts a tombstone or changes any binding. At most one operation or undelivered result occupies the global slot. Only `handed-off` can become a Host outcome.                                                                                                                |
| Decisions    | Classification order is occupied slot, Worker identity, Worker generation, exact cached replay, capability, lease expiry, per-terminal fence, an adoption's quarantined Start target, unseen-terminal capacity, then Start target epoch. Consequently unsupported or expired new requests retain their capability or lease classification at capacity; existing lower and same-fence requests retain their fence classifications; and only a valid unseen terminal receives `CapacityExceeded`. At Start admission and again at handoff, a target epoch mismatch becomes `HostIdentityChanged`; capacity precedes that check for an unseen terminal. Handoff expiry prevents an effect, and accepted Start identity, epoch, and geometry must remain exact.                              |
| Model        | One deterministic state owner combines a generation-local per-terminal monotonic binding map, counting at most 1,024 bindings that may still name a Host terminal, with one globally bounded operation/result slot. `admit_launch` and `admit_start` are the principal entry points; `begin_host_handoff` is the named external-effect boundary; typed observation methods close the accepted binding and queue its result. Capacity tests cover cross-terminal limits and an unseen identity while the global slot is empty, operation-pending or result-ready.                                                                                                                                                                                                                         |
| Transitions  | The transition table below defines admission, handoff, completion, exact replay, result delivery, conflict, and stale-token behavior. Rejection before a binding is accepted queues an uncached result; every terminal outcome after a binding is accepted is cached before it is exposed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Dependencies | The Rust standard library, canonical local-Session Worker identity, and OBCN semantic types and constructors only. Time, socket liveness, decoded framing, current Host epoch, and Host observations are supplied as values by the operation adapters; the kernel monotonizes supplied time but never reads a clock. It does not read an environment, filesystem, socket, process, profile, executable, shell, or working directory, and it does not parse or encode Host framing.                                                                                                                                                                                                                                                                                                       |
| Ownership    | Server continues to own placement, authorization issuance, and reconciliation. OBCN owns the carrier-independent request/result types and wire codec. Worker owns only local validation, monotonic replay memory, the single dispatch gate, and classification around the Host handoff boundary. Terminal Host remains the sole owner of terminal and process effects.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Verification | Table-driven unit tests exercise both operation kinds across wrong identity, generation, legacy and future capability mismatch, expiry and clock rollback, overlapping rejection priorities, the 1,023/1,024/1,025 capacity boundary, no-tombstone rejection, exact replay and higher-fence replacement at capacity, lower and conflicting fences, exact replay of every accepted/rejected/failed/unknown outcome, expiry after admission, stale and wrong completions, slot backpressure, initial and raced Start identity changes, mismatched Start completion geometry, both Launch modes, both Start success transitions, and a `Retire` refused before Disposed that afterwards leaves every request naming the terminal `BindingUnavailable`. OBCN tests own value/codec validity. |
| Correctness  | Authorization and capacity tests check exact binding/fence admission, a single global slot, replay, rejection preservation and cached outcome/epoch/transition. Process tests connect those decisions to the Host. The kernel has no separate TLA workflow proof.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Limits       | The running private Worker request loop invokes this kernel and its Host adapter. Bindings and cached results are process-local, are not crash-persistent, and remain until the kernel is dropped, a higher fence replaces them, or the Server retires a Disposed one. A Disposed or definitively failed record awaiting retirement does not count against the 1,024 limit; one whose `Retire` was lost stays, uncounted, until the kernel is dropped. The kernel cannot detect a Server's cross-terminal `OperationId` reuse without an unbounded ledger.                                                                                                                                                                                                                               |

| Current slot       | Input or observation                                | Guard                                                                          | Next slot          | Binding/result effect                                                                                                     |
| ------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `empty`            | New or higher-fence Launch/Start                    | Worker, generation, capability, lease, and fence are current                   | `awaiting-handoff` | Store the complete binding with an empty cache and return its private dispatch.                                           |
| `empty`            | Invalid new, stale, or conflicting request          | A named rejection applies                                                      | `result-ready`     | Queue the exact-echo typed rejection without accepting or replacing a binding.                                            |
| `empty`            | Valid unseen Launch/Start at 1,024 counted bindings | Worker, generation, capability, and lease are current                          | `result-ready`     | Queue exact-echo `CapacityExceeded`; do not insert a tombstone or change any binding.                                     |
| `empty`            | Lifecycle `Retire`                                  | Worker, generation, capability, fence, and Host identity are current           | `result-ready`     | With a live lease and a Disposed record, remove the binding and queue `Retired`; otherwise queue the refusal and keep it. |
| `empty`            | Exact accepted binding                              | Its exact terminal result is cached                                            | `result-ready`     | Queue the cached result semantically unchanged; do not dispatch or re-evaluate expiry.                                    |
| `awaiting-handoff` | `begin_host_handoff`                                | Lease remains live and any Start target epoch equals the observed one          | `handed-off`       | Preserve the complete dispatch and observed Host epoch; only now may the adapter perform its first effect.                |
| `awaiting-handoff` | Expiry, Start epoch replacement, or definite loss   | No Host effect has begun                                                       | `result-ready`     | Cache and queue lease/identity rejection or `HostUnavailableBeforeHandoff`.                                               |
| `handed-off`       | Accepted, rejected, failed, or unknown Host result  | Dispatch and Host observation are consistent; accepted Start geometry is exact | `result-ready`     | Cache and queue the exact typed result; Launch state derives from its admitted mode.                                      |
| `result-ready`     | `take_result`                                       | One result is present                                                          | `empty`            | Deliver the queued result once while retaining any accepted binding cache for replay.                                     |
| Any occupied slot  | Another admission                                   | An operation or undelivered result already owns the slot                       | Unchanged          | Return `SlotOccupied`; do not compare or mutate terminal authority.                                                       |
| Any phase          | Wrong, stale, or out-of-phase dispatch observation  | Dispatch or phase does not match                                               | Unchanged          | Return a typed internal error and preserve the current operation/result.                                                  |

| Decision partition                       | Launch evidence                                                                     | Start evidence                                                             | Required result                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Worker, generation, capability, or lease | Table case for every rejection                                                      | Same table cases                                                           | Exact request echo, no dispatch.                                                                      |
| Overlapping invalid conditions           | Lower plus unsupported, lower plus expired, same-fence changed capability or expiry | Shared classification path                                                 | Capability precedes expiry, expiry precedes fence, and only an exact cached binding bypasses expiry.  |
| Per-terminal fence                       | Lower, same-operation, lease, and payload conflicts; higher replacement             | Lower, cross-kind, target, and geometry conflicts; higher replacement      | Stale or conflicting rejection; valid higher fence clears the old cache.                              |
| Retained-binding capacity                | 1,023 admits, 1,024 is full, 1,025th identity rejects; replay/rebind while full     | Same boundary plus identity-mismatched unseen Start                        | Only an unseen identity receives `CapacityExceeded`; no tombstone, binding mutation, or eviction.     |
| Exact replay after expiry                | Accepted in both launch modes, rejected, failed, and unknown                        | `Started`, `AlreadyStarted`, rejected, failed, and unknown                 | The original complete cached result; no new Host effect.                                              |
| Handoff boundary                         | Expiry, definite failure, and Host epoch-bound completion                           | Admission mismatch, expiry, target epoch replacement, and definite failure | No accepted Host observation before handoff; post-handoff loss is unknown.                            |
| Completion identity and ordering         | Wrong token, stale token, wrong phase, and wrong epoch                              | Wrong operation kind, target identity, epoch, or accepted geometry         | Typed error with unchanged state; a later valid completion or unknown observation can still close it. |
| Global result slot                       | Awaiting, handed-off, and result-ready backpressure                                 | Shared slot behavior                                                       | Exactly one outstanding operation or undelivered result across both kinds.                            |
| Time rollback                            | Expired unaccepted request and admission-to-handoff expiry                          | Expired unaccepted request                                                 | Maximum-observed time prevents an expired lease from becoming dispatchable again.                     |

## Worker-local Terminal Host launch adapter

The application-private `terminal_host_launch_adapter` module is consumed by the running single-operation
Host exchange. It is a pure value mapper between one admitted `AuthorizedHostDispatch`,
existing Terminal Protocol request/response values, and the Host observations already accepted by
`terminal_authorization`; it neither opens a Host socket nor changes kernel state.

### Launch-adapter modeling record

| Field        | Current contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem      | An admitted OBCN Launch or Start must cross the existing Terminal Protocol without giving the carrier authority to invent a process, directory, environment, identity, geometry, or outcome.                                                                                                                                                                                                                                                                                                                                |
| Inputs       | One private admitted dispatch; for Launch only, an injected `ResolvedTerminalLaunchFacts` containing a stable Host `CreationId`, previously resolved executable, literal arguments, durable launch environment, omitted-cwd default, terminal profile, and optional terminal configuration; or one decoded Host success/`TypedFailure` plus the response envelope's exact Host epoch.                                                                                                                                       |
| Data         | The mapper retains no state. `ResolvedTerminalLaunchFacts::new` is the narrow composition seam for the node-local default-interactive-launch resolver and separately supplied creation-identity/cwd/profile/configuration facts; operating-system, account, environment, and filesystem lookup remain outside this module.                                                                                                                                                                                                  |
| Outputs      | Launch becomes `CreateTerminal`; Start becomes `StartTerminal`; Host success or `TypedFailure` becomes the existing `LaunchHostCompletion` or `StartHostCompletion`. The caller remains responsible for framing, I/O, correlation, handoff, and applying an observation to the kernel.                                                                                                                                                                                                                                      |
| Invariants   | Launch copies the independently resolved stable Host `CreationId`; it is not derived from product `TerminalId`. Start sends the OBCN target's Host `TerminalId` and preserves its full identity without imposing a product/Host byte-equality policy. Explicit cwd is copied exactly; omission selects the injected Worker-user-home default. Immediate Launch and Start preserve all four geometry dimensions; deferred Launch carries no geometry. Caller overlay is always empty. Other launch facts are copied exactly. |
| Decisions    | The mapper reuses the Terminal Protocol encoders as pure preflight validation, so public protocol values cannot bypass its identity, text, count, palette, geometry, or control-payload bounds. Terminal Protocol `TypedFailure.retryable` controls retry guidance, not failure kind; every generic `TypedFailure` therefore becomes `HostReportedFailure`. `HostRejected` requires a future explicit stable rejection contract. Response kind, identity, epoch, and geometry contradictions remain typed adapter errors.   |
| Model        | `Launch(dispatch, facts) -> CreateTerminal`; `Start(dispatch) -> StartTerminal`; `(Launch dispatch, expected CreationId, response epoch, exact response) -> Launch completion`; `(Start dispatch, response epoch, exact response) -> Start completion`. The operation exchange owns the transport handoff distinction. Each function is deterministic and side-effect free.                                                                                                                                                 |
| Dependencies | Application-private OBCN authorization types and the existing Rust Terminal Protocol semantic values/encoders only. The module has no socket, envelope codec, carrier, clock, process, filesystem, account-database, environment-reader, shell resolver, or kernel-orchestration dependency.                                                                                                                                                                                                                                |
| Ownership    | The default-interactive-launch resolver owns node-local executable and durable default environment selection. The composition root owns stable Host creation identity plus omitted-cwd, profile, and optional configuration facts. This adapter owns only deterministic translation and cross-contract consistency checks. Terminal Host still owns PTY/process effects; the carrier owns exact envelope/correlation transport; the authorization kernel owns replay and outcome state.                                     |
| Verification | Unit tests cover deliberately different product `TerminalId` and Host `CreationId` values, immediate and deferred Launch, explicit and omitted cwd, stable Host creation identity, empty overlay and accepted default environment, Start, both transitions, both `retryable` values mapping to reported failure for each operation, wrong response kinds, identity/epoch/geometry contradictions, and exact argument/environment plus malformed-value bounds.                                                               |
| Limits       | The mapper performs no default resolution itself and does not own Host framing, socket I/O, activation, retry, reconciliation, or a Terminal Protocol change.                                                                                                                                                                                                                                                                                                                                                               |

| Authorized input | Terminal Protocol request | Successful Host response                           | Kernel completion                                                                 |
| ---------------- | ------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------- |
| Immediate Launch | `CreateTerminal`          | `TerminalIdentity`                                 | Accepted identity; kernel derives `Started` from the authorized complete geometry |
| Deferred Launch  | `CreateTerminal`          | `TerminalIdentity`                                 | Accepted identity; kernel derives `AwaitingStart`                                 |
| Start            | `StartTerminal`           | `TerminalStartAccepted` with exact target/geometry | Accepted identity, geometry, and `started` or `already-started` transition        |

## Local Host broker modeling record

The checked model governs the complete broker lifecycle. The single-operation exchange and
integrated request loop below refine its Host effect and bounded result-delivery boundaries.
The executable now invokes both after its two handshakes; restart recovery remains unimplemented.

The accepted `HostBrokerConnection` epoch is immutable. The epoch is a `HostEpoch`, whose constructors refuse all-zero bytes and which the handshake admits only through them, so converting its bytes back cannot fail. Host loss before handoff fails closed; replacing Host requires teardown and a fresh Worker/Host handshake. Deterministic tests check epoch preservation and handshake-only installation, including the kernel’s defensive `HostIdentityChanged` result. There is no in-place hot replacement.

| Field        | Modeled broker contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem      | After Server-first dual admission, the Worker carrier must turn one dispatch already admitted by the authorization kernel into at most one Terminal Host effect and return its exact OBCN result. It must preserve kernel `ResultReady` decisions made during `begin_host_handoff`, validate an actual Host response rather than a diagnostic label, and never invent a Host-rejection classification that the wire does not carry.                                                                                                                                                                                                                                                                                                                                                             |
| Inputs       | Accepted Server and Host links and their immutable handshake Host epoch; one OBCN Launch or Start `Dispatch` already admitted through the kernel's identity, generation, intrinsic capability, lease, fence, 1,024-binding capacity, and global-slot gates; the Start target Host epoch; the retained connection epoch supplied to `begin_host_handoff`; one nonzero command correlation; the actual Host response role, kind, correlation, and epoch; timeout or link loss; and one bounded OBCN result-delivery opportunity. A retained Host terminal may also be observed after Worker loss.                                                                                                                                                                                                 |
| Data         | One process-local broker phase; one operation phase projected onto the kernel's single global `empty`/`awaiting-handoff`/`handed-off`/`result-ready` slot; the Launch/Start kind; handoff-attempt and effect-boundary counts; Start target and retained handoff Host epochs; mapped Host command and correlation; retained response role, kind, correlation, and epoch; whether Host applied the command; the exact completion source and cached-result fact; one bounded delivery count; an unknown retry barrier; and retained-terminal disposition. No adapter queue or durable state is introduced.                                                                                                                                                                                         |
| Outputs      | Launch maps only to Host `CreateTerminal`; Start maps only to Host `StartTerminal`. Lease expiry during `begin_host_handoff` returns cached OBCN `Rejected(LeaseExpired)` without crossing the effect boundary. Definite transport failure or Host loss before the call remains cached `Failed(HostUnavailableBeforeHandoff)`. Exact success becomes `HostAccepted`; an exact generic Terminal Protocol `TypedFailure` becomes `Failed(HostReportedFailure)`. Unknown and retained-state outcomes follow the prior bounded lifecycle.                                                                                                                                                                                                                                                           |
| Invariants   | Server admission precedes Host contact. Readiness requires both accepted links and a nonzero Host epoch. The active connection's Host epoch cannot change. At most one kernel-global operation/result slot and one Host command exist. A successful `begin_host_handoff` precedes the first possible Host effect; its modeled `ResultReady` branch retains an attempted call but zero crossed boundaries, commands, or effects. A known Host completion requires actual response role `Response`, the request-specific expected kind, exact command correlation, and exact retained handoff Host epoch. An exact generic `TypedFailure` can produce only `HostReportedFailure`; a mismatched one fails closed as cached unknown, and neither can produce `HostRejected`. Unknown never retries. |
| Decisions    | Kernel results before dispatch, including `CapacityExceeded`, `SlotOccupied`, and a defensive Start `HostIdentityChanged`, remain distinct and never enter this adapter model. During the modeled handoff, lease expiry is an exact cached rejection rather than a transport failure. Host loss fails closed, and a different Host epoch can be installed only by a fresh connection lifecycle. An authoritative Host-rejection discriminator does not exist in the current Terminal Protocol, so identical exact generic `TypedFailure` input maps conservatively to OBCN `Failed(HostReportedFailure)`. OBCN `HostRejected` is reserved for a future explicitly classified owner contract. Post-handoff loss, timeout, or invalid response is `OutcomeUnknown`.                               |
| Model        | One concrete adapter preserves Server-first admission and the accepted Host epoch, consumes an authorized dispatch, and maps awaiting-handoff and handed-off phases onto the single kernel operation slot. The [Host contract](../terminal-host/docs/runtime-model.md) owns the effect/unknown boundary.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Transitions  | The table below covers admission, the lease-expiry `begin_host_handoff -> ResultReady` branch, definite pre-call transport failure, successful handoff, command emission and possible apply, concrete response validation, conservative generic failure, independently ordered Server/Host loss, bounded exact-result delivery, the unknown retry barrier, and retained-terminal recovery.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Dependencies | Authorization kernel and generation-local capacity, OBCN values/codec, local-Session carrier, Terminal Protocol bindings, Host outcomes, authenticated sockets and bounded timers. Framing, deadlines, queue storage and PTY behavior remain with their concrete owners.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Ownership    | Server owns placement, issuance, generation and reconciliation. Worker kernel owns capacity, admission/replay, cached results and the single operation/result slot. Adapter consumes only `Dispatch` and adds no parallel slot. OBCN owns result variants, Terminal Protocol owns correlation/response identity, and Host owns commit/effect/reply order.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Verification | Kernel and socket tests cover admission, lease expiry, pre-call failure, handoff, exact/mismatched response, generic failure, ordered link loss, delivery, no-retry and immutable epoch. Real Worker/Host process witnesses below connect these traces to integration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Correctness  | Keep slot ownership exact, distinguish attempted handoff from possible effect, preserve cached results through delivery or abandonment, reject mismatched fields, classify exact generic failure as `HostReportedFailure` and mismatches as unknown, and never replay unknown effects. These obligations are checked through implementation traces.                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Limits       | Controlled and generated traces are finite implementation evidence. They do not prove all interleavings, operating-system scheduling, arbitrary byte streams or unbounded capacity. Binding capacity and Host behavior require their own tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

| Current state                   | Observation or action                                                   | Next state               | Exact result and lifecycle rule                                                                                                 |
| ------------------------------- | ----------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Before Server admission         | Host connect attempt                                                    | Forbidden                | Host contact has no enabled transition.                                                                                         |
| Ready, kernel slot empty        | Consume one kernel `Dispatch`                                           | `admitted`               | Project the global slot to `awaiting-handoff`; capacity, replay, rejection, and occupied-slot results do not dispatch.          |
| `admitted`                      | `begin_host_handoff` observes expired lease                             | `result-ready`           | Cache and queue exact `Rejected(LeaseExpired)`; record one attempted call and no crossed effect boundary or Host command.       |
| `admitted`                      | Definite transport failure or Host loss before the handoff call         | `result-ready`           | Cache and queue `Failed(HostUnavailableBeforeHandoff)` distinctly from the lease rejection.                                     |
| `admitted`                      | Successful `begin_host_handoff` with the retained immutable Host epoch  | `handed-off`             | Cross the named external-effect boundary exactly once and project the kernel slot to `handed-off`.                              |
| `handed-off`                    | Emit mapped command with one operation correlation                      | `awaiting-host`          | Send at most one Host command; Host may apply it before a response is observable.                                               |
| `awaiting-host`                 | `Response` + expected success kind + exact correlation + handoff epoch  | `result-ready`           | Queue cached OBCN `HostAccepted`.                                                                                               |
| `awaiting-host`                 | `Response` + generic `TypedFailure` + exact correlation + handoff epoch | `result-ready`           | Queue cached `Failed(HostReportedFailure)`; never derive `HostRejected` from the same exact record.                             |
| `awaiting-host`                 | Exact correlation with a wrong role, kind, or Host epoch                | `result-ready`           | Record the mismatched answer, cache outcome unknown, and block retry; Host stays open because the stream is still in step.      |
| `awaiting-host`                 | A response that names another correlation                               | `awaiting-host`          | Drop and record it as stray; the operation keeps waiting within its deadline.                                                   |
| `handed-off` or `awaiting-host` | Host loss or timeout                                                    | `draining-result`        | Queue cached outcome unknown, close Host, block retry, and retain Server only for bounded result delivery.                      |
| Any live operation/result       | Server loss                                                             | `stopped`                | Close both links immediately; an unobserved in-flight dispatch is unknown and any undelivered exact result is abandoned intact. |
| `result-ready`                  | Result write succeeds or its bounded opportunity expires                | `completed` or `stopped` | Empty the global slot; deliver the cached result exactly once, or abandon it without changing its classification.               |
| `stopped`, retained terminal    | Recovery classification                                                 | `recovery-required`      | Preserve the unmatched disposition for explicit reconciliation; only a replacement Worker's adoption imports it.                |

For runtime refinement, keep capacity, `SlotOccupied`, pre-admission rejection, cached replay, and
the one global slot in `AuthorizedHostOperationKernel`; consume only its post-capacity `Dispatch`
and never introduce an adapter-local operation queue. Call
`begin_host_handoff` once and inspect its return before any Host send: forward its exact
`ResultReady` lease rejection unchanged, or retain the returned handoff epoch for one command. Allocate
one nonzero correlation for that dispatch. A known completion requires actual `Response` role, the
request-specific success kind or generic `TypedFailure`, exact correlation, and exact handoff Host
epoch. Map generic `TypedFailure` only to `HostReportedFailure` until an authoritative classified
Host-rejection contract exists. Treat any post-boundary uncertainty as outcome unknown, cache it in
the kernel, and never resend. Keep delivery single-slot and bounded, and leave inventory after Worker
death to a replacement Worker's [adoption](#replacement-adoption), which quarantines what no binding
matches.

### Single-operation Host exchange refinement

The accepted local-terminal milestone delegates the `terminal_host_operation` adapter to the
Worker owner. Its consumer is the running Worker OBCN request loop: after kernel admission,
that loop supplies resolved launch facts and a fresh nonzero Host correlation, executes one
prepared command, then delivers the kernel's exact result before admitting another request.
Server request consumption, default cwd/profile/creation-identity composition, and result delivery
belong to that loop, not to this adapter.

`PreparedHostOperation` binds one kernel dispatch to a validated Create or Start payload and its
correlation. Preparation is effect-free and cannot change the kernel. `execute` uses the admitted
Host connection, the already admitted Server stream, an injected lease clock, and a caller-supplied
positive I/O budget. A single monotonic deadline bounds the complete Host write and response read,
including fragmented records; it does not choose a release timeout. Kernel state is the only
operation/result slot. No queue, result cache, retry, identity allocator, shell resolver, terminal
inventory, or VT state is added. Valid lifecycle and metadata events are drained as described below,
including before handoff and between a command write and its exact response. They cannot complete
an operation and consume the same Host deadline.

| Boundary         | Runtime refinement and evidence obligation                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before handoff   | Check both peers without consuming Server bytes. Observed Server loss closes both links and abandons the pending operation; the Server's next request, which it may write before this one is answered, waits unread. Host loss or lost Host framing closes Host and records the kernel's exact pre-handoff failure (or expired-lease rejection); other unsolicited Host data is contained as on any connection. Preparation and invalid budgets send nothing. |
| Handoff          | Call `begin_host_handoff` once with the retained immutable handshake epoch and freshly sampled lease clock. Its `ResultReady` branch sends nothing and preserves the exact cached lease rejection. Only `HandedOff` permits the first write.                                                                                                                                                                                                                  |
| Response         | Require exact protocol, mandatory control encoding, Response role, command correlation, and handoff epoch before decoding the operation-specific success or generic `TypedFailure`. The existing mapper validates payload identity and geometry. Generic failure maps only to `HostReportedFailure`.                                                                                                                                                          |
| Uncertainty      | Any write/read/timeout failure after handoff records the kernel's exact unknown result and shuts down Host. An intact answer that does not settle the operation records it, caches the same unknown result, and keeps Host open. Observed Server loss closes both links; no command is resent.                                                                                                                                                                |
| Result ownership | Success and every classified failure remain in the kernel slot. The caller must deliver or abandon that result and honor `HostClosed`/`ServerClosed`; this adapter never drains the slot or claims OBCN delivery.                                                                                                                                                                                                                                             |

A Launch that carried earlier output stages it first, in the same exchange and before handoff:
the request loop takes the output from the OBCN launch before kernel admission, so the kernel never
retains it, and `StageTerminalOutput` names the Create's exact `CreationId`. A typed refusal writes a
`terminal-launch` diagnostic and the Create proceeds without the output; an intact answer that is
neither the receipt nor a refusal writes a `host-unexpected` record and the Create proceeds as
well. Only a failed exchange is a pre-handoff Host failure. The staged receipt and refusal are
bounded at 64 KiB.

The module depends only on `host_connection`, `terminal_authorization`,
`terminal_host_launch_adapter`, and their protocol values. Its private `transport` child owns
nonblocking byte I/O and polls the Server alongside every Host wait; it imports no product policy.
These directions are one-way. The running request loop invokes this module.

Deterministic socket witnesses cover handoff, exact completion, mismatch, ordered loss and unknown/no-retry behavior. A real built Zig Host trace covers deferred Create/Start, stable identity and retained inventory after broker loss. Delivery belongs to the request loop and recovery has separate evidence. Mapping uses the existing checked mapper; finite protocol partitions and controlled socket timelines cover this adapter. Native process evidence applies only to the platform actually run, not the full Client path.

| Claim                                     | Runtime witness (`terminal_host_operation::tests`)                                                                                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Handoff rejection sends nothing           | `handoff_rejections_and_invalid_preparation_never_send_a_command`                                                                                                                                     |
| Exact completion and one result slot      | `exact_launch_success_remains_in_the_kernel_slot_and_replays_without_an_effect`, `start_responses_preserve_transitions_and_reject_contradictory_payloads`                                             |
| Generic Host failure stays failed         | `exact_generic_failure_is_failed_even_when_its_diagnostics_say_rejected_and_retryable`                                                                                                                |
| Invalid response is unknown without retry | `malformed_response_partitions_cache_unknown_and_never_resend`                                                                                                                                        |
| Ordered loss closes the right links       | `observed_host_loss_before_handoff_is_a_definite_failure`, `server_loss_before_handoff_abandons_without_sending_or_inventing_a_result`, `server_loss_interrupts_a_waiting_host_and_closes_both_links` |
| Deadline and retained execution           | `a_silent_host_is_bounded_by_the_operation_deadline`, `real_zig_host_creates_starts_and_retains_the_same_terminal_after_broker_loss`                                                                  |

## Host process query

The Server's OBCN Host query asks for the process entry of every Host connected to this Worker. The
Worker opens a new connection to the endpoint its Host broker connection dialed and sends one
handshake `query` control request, which the Host answers from the facts it publishes without
touching the broker connection. The Host is asked rather than described from the Worker's records
because only the Host knows its state, its live terminal count and the generations it supports.
The exchange shares a 500-millisecond budget; a Host that refuses, answers with another process, or
has not answered by then is left out of the result rather than ending the Worker. The relayed entry
carries no capabilities. Before the first Launch starts a Host, and for a request fenced to another
Worker or generation, the result lists no Host.

## Host process readings

The Server's OBCN Host processes request reads the processes and listening ports of one Host's
terminals or ends some of them. The Worker carries the Host's control JSON both ways unread, since
the Host alone knows whose a process is, and answers for itself only what no Host can: that it serves
no such Host, or that the Host predates the exchange. A request that names no Host goes to the one
that takes new terminals. Every result names the Hosts the Worker serves, so the Server finds the
older ones that still hold terminals after an update.

A Host answers a reading from its latest finished sample and takes the next one afterwards, so the
Worker's loop, which also carries terminal input, never waits for a sample.

## Integrated authorized request loop

`terminal_operations` composes the accepted local-terminal milestone inside the private Worker.
Its inputs are the admitted Server stream, admitted Host broker, local Worker identity, and OBLW
generation. It owns their serialized operation lifetime; `terminal_authorization` remains the only
launch binding/cache/operation authority. Viewer/control requests use the Host broker
attachment state and their respective operation adapters. Its private `server_transport` child adapts canonical OBCN
`Read`/`Write` codecs to nonblocking sockets and peer observation. Its private `launch_facts` child
resolves native launch inputs. Neither child gains Server placement authority or Host process state.

The refinement is `idle -> bounded request read -> kernel admission -> optional preparation and
Host exchange -> bounded exact result delivery -> idle`. A cached replay or rejection skips
preparation and Host I/O. No next request is admitted until result delivery completes. On a remote
node's wire the Server writes up to three requests behind one not yet answered; they wait unread in
the stream, and the Worker answers each in order. A whole,
well-formed request this Worker does not serve, on its platform or before its first Launch, or one
it refuses before any effect, gets a
[decline](../../crates/capability-node-protocol/README.md#declined-requests) that echoes it, one
`request-declined` record at most each minute for its cause, and the loop goes on; one request
never ends the Worker and its terminals. The refusals before any effect are: an Agent drain fenced
to another Worker or generation or acknowledging more than was offered, an ordinary request while a
Windows handoff is prepared, and a Launch, Start or lifecycle step the operation kernel refuses at
admission, including an occupied slot. A Launch, Start or lifecycle step the Worker cannot prepare,
such as one too large for a Host record, fails before handoff with a `request-unprepared` record. A
message only a Worker sends answers no Server request, so it is dropped unanswered with a
`server-unexpected` record.
Input, semantic input, paste and resize requests are checked before they are encoded: each value the
Host encoder receives is already inside the bound it checks (`ControlInput` at most 4,096 bytes
against the 1 MiB write bound; `PasteContent` at most 256 KiB, the paste bound; resize geometry and
semantic input under the same predicates on decode and on encode), and each payload fits its
envelope bound. Input above the negotiated input limit is answered `HostRejected`, and a semantic
input the Host codec refuses is answered `HostInputInvalid`, both before any encode. If an encode
still fails there, only that request is answered: `HostInputInvalid` for a semantic input, and
`HostRejected` for input, paste and resize. Nothing reaches the Host, the grant stays as it was,
the Worker keeps serving, and the failure is logged as `request-unprepared`, at most once a minute
per site.

Once a request is dispatched, the kernel's own phase checks and the
taking of its result stay fatal: every dispatched path settles the slot before it returns, the loop
is serialized, and Host events never touch the kernel, so a failure there is the Worker's own broken
invariant, not a peer's. A whole frame the Worker cannot decode, such as a request kind newer
than this Worker, an unknown tag, a malformed value or a trailing byte, keeps the frame boundary:
the Worker answers it with `WorkerRequestUnreadable`, which the Server matches to the oldest
request it has not had answered and reads as a decline, writes a `server-unexpected` record and
serves on. A header whose magic, version or length cannot locate the next frame, and a frame that
stops arriving within its budget, still close the attachment: each loses the frame boundary, so the
next frames cannot be trusted either. Bytes the Server writes while a result is being delivered are
its next request, read once the result is whole. The codec bounds OBCN
payload allocation to 8 KiB. Idle waits have no timeout; once a record is readable and the hints
and pushed records of the boundary are out, all its fragments share one hard two-second monotonic
budget. Result writes also share one two-second budget. Both waits observe Host loss. Host loss during result delivery preserves that
bounded delivery attempt, then ends the Worker; Server loss abandons delivery and closes Host.
These paths, like a Host exchange past its bound or a lost Host stream, end only the Worker: the
Host and its terminals keep running, and the managed Server's replacement Worker takes them over
through [adoption](#replacement-adoption).

A Host that answers slowly is waited for; only one that stays silent past a hard bound is lost.
Each Host exchange, its request written and its answer read, ends within ten seconds. The request
bound is a start limit: an exchange of one Server request starts only if its whole ten seconds end
within fifteen seconds of the moment the request's first bytes became readable, or, for a request
that arrived while an earlier one was served, of the boundary where the Worker turned to it, so
none starts later than five seconds in, and one that has started keeps its whole bound. With the two-second
result write, the reply leaves by seventeen seconds, three seconds inside the Server carrier's
twenty-second result wait. Work that no longer fits is never sent and never counts against the
Host; the request gets the answer below, which neither the Worker nor the Server retries. Unless
noted below, the Worker keeps the viewer and any grant, and the Server keeps the viewer and its
controller lease. A refused input or resize loses only that action, keeps control, and shows its
failure notice. A refused resize sends its size again on the next layout change. A viewer request
answered `HostBusy` reaches the Client as `server-busy`, and both clients send it again after a
bounded backoff. Past that bound a frame feedback that is still busy releases the pane's viewer
and the pane recovers as from a lost viewer, while a Poll that is still busy is asked again on the
next poll. The client rules are owned by the
[TUI panel lifecycle](../orchbee/docs/native-panel-lifecycle.md) and the
[window client](../web/README.md#server-client-path).

| Request                           | Answer when its exchange cannot start           |
| --------------------------------- | ----------------------------------------------- |
| Viewer Attach                     | `CapacityExceeded`                              |
| Viewer row reads                  | `RowsRejected` with `ResourceExhausted`         |
| Viewer lifecycle reads            | `CapacityExceeded`                              |
| Viewer Detach                     | `Detached`                                      |
| Other viewer requests             | `HostBusy`                                      |
| Acquire, Takeover                 | `ControllerBusy`                                |
| Semantic input, paste, file paste | `HostInputBackpressure`                         |
| Resize                            | `HostRejected`                                  |
| Raw input, Clear, Reset           | `HostInputUnavailable`                          |
| Release                           | `Released`                                      |
| Host colors                       | `HostColorsAccepted`                            |
| Send                              | `InputBudgetExhausted` with the progress so far |
| Launch, Start, lifecycle requests | a failure before handoff, with no effect        |

A Detach or Release that cannot start still ends its viewer or grant and leaves the Host Detach
to a later cleanup, and Host colors that cannot start wait for the next colors. A released
controller keeps its terminal's resize lease until that Host Detach, so an Acquire or Takeover
sends every deferred Detach before its own exchanges; one with no room for them answers
`ControllerBusy`, and any incumbent keeps control. A Takeover whose
incumbent Detach went ahead but whose Attach cannot start leaves no grant at either end, and the
Client may ask again. A `HostBusy` answer leaves the viewer as it was, and the Server keeps its
slot and answers `server-busy`. A `HostRejected` answer reaches the Client with that category.
After demand, history, rows-applied and selection requests the Server keeps the viewer, since the
Host refused only that request; after `FrameApplied`, `NeedSnapshot`, Poll or any read request it
releases the viewer and its lease with it, because that answer can come from containment, which
has already closed the viewer in the Worker. Both clients then recover the pane as from a lost
viewer.

A viewer request whose messages the Worker cannot build or check, or whose answer breaks its
contract, refuses that request and closes its viewer, which a later cleanup detaches. Two requests
refuse only themselves and keep the viewer, because nothing reached the Host for them: a selection
gesture the Worker cannot encode answers `HostRejected`, and a row read it cannot encode answers
`RowsRejected` with `InvalidField`. The Server rule above for demand, history, rows-applied and
selection requests assumes a Host refusal, so a contained failure of one of them is the exception to
it. Only a failure of a connection itself still ends the connection: a Host connection failure,
including lost Host framing, or a Server connection failure.

A request reaches its first exchange within its two-second record read, so these answers need a
Worker stalled for seconds; later steps of one request and its cleanup meet the limit sooner, and a
send detaches an attachment it already made. Cleanup of closed viewers and controllers runs after
the request's own work, so it never takes that work's room, and starts exchanges only within its
own two-second share and while the request bound has room; ids it does not reach wait for the next
request. Launch stages earlier output and creates the
terminal as two exchanges, each with its own whole bound: a stage with no room is skipped, since
earlier output is optional, and a creation with no room is never sent, also after a successful
stage, so the Launch fails before handoff with no effect. A stage that no creation followed is
inert: the Host keeps one staged seed, gives it only to a creation of the same identity on the same
connection, and discards it at the next creation or stage on that connection or when the
connection ends. Smaller budgets an operation keeps for itself, such as the input step of a send or
the fallback inventory walk of a viewer attachment, only decide whether it starts or continues; they never
end the Worker. While it writes a request and waits for the answer, the Worker reads the Host's
events, so a Host writing to a full stream is never stalled by a Worker waiting on it. Bytes that
have already arrived are read before a bound is checked: a late Worker never refuses an answer that
is waiting, and a bound ends an exchange only while the Host has sent nothing more. A request the
Worker abandons part way, at its bound or on an error, closes the Host connection at once, since
the stream is out of step for good. An answer that arrives whole leaves the stream in step: one the
request cannot use refuses or settles only that request and writes `host-unexpected` with
`answer`, and a response that names another request is dropped as `stray`; the connection serves
on. Host records are read incrementally: a record the Host has
only begun stays with the connection and the next read continues it, so a Host that pauses inside
an event never holds a Server record or the next request. Before a request, the Worker drains at
most 64 queued events, and after the bound it reads at most 64 more records that have already
arrived, so a Host that floods events cannot hold the serving thread. An exchange that succeeds
after more than a second writes `host-slow`. The serving thread stops reading the Host only for
Worker work between exchanges, for local resolution below, and for the directory check of
`TerminalCwdValidation`, which runs on a helper thread and answers that it cannot tell after two seconds,
discarding a late result. These are experimental local bounds, not a measured release
performance claim. Local account/filesystem resolution is synchronous;
those OS calls are not covered by the socket deadline. A slow or failed resolution may therefore
make Server's outcome unknown. A preparation failure closes the attachment before any Host command,
without inventing a Host-reported failure. A missing or unrepresentable wall clock expires leases;
the kernel still prevents time rollback from reviving previously expired authority.

For an admitted Launch, explicit absolute cwd is preserved literally and requires no account-home
lookup. Omission reads the effective user's account home, ignoring inherited `HOME` and Worker
startup cwd. The existing shell resolver supplies executable, empty arguments, and the three
fixed launch environment entries. The production preference snapshot supplies configuration.
The baseline Terminal Protocol profile, before the confirmed color defaults above, uses the light
scheme with `0xfcfcfc` background and `0x141414` foreground and the cursor and palette of the
[terminal launch palette](#terminal-launch-palette). Every profile has a nonblinking block cursor,
conformance level 62 with feature 22, and `Orchbee` version response. This profile consumes the
shared runtime resolver without importing Desktop source or adding an appearance preference.

Host also sends unsolicited `TerminalStarted`, `TerminalExited`, `TerminalFailed`, and
`TerminalMetadataChanged` events. The private `host_connection::events` adapter validates their
Event role, absent correlation, exact protocol/epoch, payload codec, and matching identity epoch.
It drains these notifications without a lifecycle/metadata projection. The broker routes viewer
frames and blocked events through their independent slots, including events interleaved with a
Launch/Start response. Events never acknowledge an operation or adopt retained terminals.
An event the Worker cannot use never ends the connection: a Response-like, unknown, malformed, or
wrong-epoch event is dropped with a `contract` record, a break in one attachment's flow closes only
that attachment with a `flow` record, and only a record whose framing is lost ends the connection,
because no later record can be found after it. An event the Host has begun
stays with the connection for the next read to continue; between requests and while a Server
record is read or written, a Host that has not finished it within the ten-second exchange bound of
its first byte ends the connection, and inside an exchange that exchange's bound applies.
Allocation is bounded by the OBTP header plus the
36 MiB frame limit; the envelope still enforces the 64 KiB control limit. Valid discarded lifecycle
events remain state-preserving steps in the symbolic operation model.

Creation and command correlation identities are independent 128-bit reads from the POSIX OS
random source. A zero value or read failure fails preparation closed. Product Terminal identity is
never used as a Host creation identity. Resolved facts live only in the one prepared operation;
replay uses the kernel's exact cached result and never resolves another launch or creates another
Host terminal. Start resolves neither shell nor cwd and preserves the exact authorized Host target
and complete geometry. A Worker never reconnects to its Host; only a replacement Worker adopts
retained Host inventory.

Process witnesses in `tests/process/terminal_operations.rs` cover real Worker and Zig Host deferred
Create, Start, immediate Create, exact replay, and both retained terminals after Server/Worker loss;
a fake Host checks omitted/explicit cwd, launch environment, profile, and independent identities.
Further partitions cover authorization rejection with no command, wrong-direction/oversized/partial
OBCN, and exact result delivery after Host closes immediately after its response. The
Host bounds have unit witnesses with injected bounds, so none waits ten seconds:
`src/host_connection/tests/host_pacing.rs` covers a drain resumed after its deadline, a busy Host,
a Host that pauses mid-record and a partial event continued by the next read, and a late event,
refused Detach and refused feedback that leave the Worker serving;
`src/terminal_operations/tests/host_bound.rs` covers a silent Host ending the connection with reason
`deadline` and a slow Host whose answered exchanges together pass the request bound while every
request is still served.
These are concrete admission, delivery, loss and no-retry witnesses on the actual carrier. They do not
prove Server Client Session viewer routing, activation, restart reconciliation, or another OS platform.
The viewer process trace separately proves two read attachments, a stalled viewer, exact feedback,
snapshot recovery, detach/reattach, and terminal retention through the real Worker and Host.

## Agent drain queue and request loop

One `AgentDrain` queue (`src/agent_drain.rs`) is owned by each admitted Worker-to-Server
connection and created before any Host startup. A shared `Rc<RefCell<AgentDrain>>` handle is a
required `HostBrokerConnection` constructor argument on both connection paths — the eager path
builds it between Server admission and Host connect, and the lazy path builds it at the top of the
pre-Host loop and passes the same handle through `start_host` into the admitted loop. There is no
optional owner, no empty fallback, and no per-viewer or per-request allocation; the queue's
lifetime is exactly the admitted Server connection epoch. `Rc<RefCell>` is sound because the
Worker event loop is single-threaded, and the borrow is always released before Server I/O:
`server_transport::send` may consume Host events during POLLOUT waits, and those events append to
the same queue.

`HostBrokerConnection::receive_event` is the single producer. After envelope and Host-epoch
validation it decodes every kind-58 application signal, converts the Terminal Host identity
through the existing launch adapter, and appends to the shared drain before borrowing viewers —
a terminal with no attached viewer still enters the queue. A signal for a foreign Host epoch mints
nothing and is dropped with a `contract` record, and an `ApplicationSignal` reaching the viewer path
is unexpected rather than silently dropped. Bell and Clipboard routing is unchanged.

The queue retains at most 1,024 entries and 4 MiB of encoded bytes. Overflow evicts the oldest
sequence, covering it with a merged leading `Gap` that consumes its own slot and bytes.
Each queued entry carries at most 4,096 payload bytes, and a page is cut with the same entry-byte
arithmetic its reply validator applies, so every page taken from the queue passes that validation. Replies
page by both an entry count of 480 and 8,165 encoded entry bytes; a successful send commits the
watermark captured at request time, for both `Ok(false)` and `Ok(true)` write results. A request
acknowledging above the offered watermark, or fenced to another Worker or generation, is declined
before it changes the queue, and the loop serves on; a stale or zero acknowledgement is a no-op
that leaves unconfirmed sequences offered, and the echoed token is exactly the request's.

The pre-Host loop answers drain requests with the same shared dispatch as the admitted loop, so
a request before any Host returns a truthful empty page without starting a Host, and the same
owner, token, and acknowledgement state survives the first launch.

## Terminal cwd validation

The integrated request loop handles `TerminalCwdValidationRequest` before terminal authorization or
viewer/controller cleanup. The lazy Linux loop handles it before resolving launch facts or starting
a Terminal Host. Worker first compares the request's exact logical Worker ID and generation with its
admitted OBLW identity. A mismatch returns `WorkerUnavailable` without observing the path. A match
uses one `std::fs::metadata` lookup on a helper thread, follows symbolic links, and preserves the
supplied path spelling. The serving thread waits at most two seconds for the helper, so a stalled
filesystem, such as an unreachable network share, cannot keep it from reading the Terminal Host;
past that wait, or while sixteen probes are still running, the Worker cannot tell: the answer is
`WorkerUnavailable`, which says nothing about the folder, and any late result is dropped. An existing directory then gets one `std::fs::read_dir` open to prove that the account
can list it; its entries are never read. `DirectoryAvailable` is returned only when that open
succeeds. A missing path, or one whose parent component is not a directory, returns
`DirectoryMissing`; an existing non-directory returns `NotADirectory`; a directory that cannot be
opened for listing, such as one with denied access, returns `DirectoryInaccessible`, as does every
other metadata error. If the folder changes between the two calls, the open's own outcome applies.
Arbitrary OS error details do not cross OBCN.

Validation is a point-in-time read. It creates no directory, terminal, Host, attachment, controller,
lease, launch binding or replay cache entry and sends no Terminal Protocol record. Its response uses
the existing bounded OBCN read/write path. The Server still owns association admission, current
Worker revalidation and canonical state. Filesystem metadata and listing-open calls are synchronous
and are not made interruptible by carrier deadlines; the current runtime claim is limited to the
supported local Linux filesystem cohort. Unit tests exercise a real directory, spelling-preserving
symlink lookup, regular and missing paths, and Worker identity/generation rejection without a Host
dependency.

## Terminal file stage

The integrated request loop stores the chunks of a `TerminalFileStageRequest`, the files a Client
pastes or drops into one of this Worker's terminals; before the first Launch the request is
declined, since no terminal is shown yet. A request naming another Worker ID or generation answers
`WorkerUnavailable` and writes nothing. Each chunk is written on a helper thread the serving thread
waits on for at most two seconds, as the cwd probe does; past that wait, or while two writes are
still running, the answer is `NotWritten`.

Files go to `orchbee-paste` in the system temporary folder (`$TMPDIR`, else `/tmp`, on macOS and
Linux, where the folder also carries the account's user ID because `/tmp` is shared; `%TEMP%` on
Windows). The folder is created private to the account; an existing one, or a link at its name,
that another account owns or can reach is refused as `NotWritten`, never repaired. A file is
written under `.partial-` and its transfer ID and takes its stored name only when its last chunk
arrives: the original name's last component with every character a common shell reads specially
replaced by `_`, a Windows device name prefixed with `_`, and the extension kept; a file without a
name, such as a screenshot, is named `image` or `file` with the extension its media type names. A
name already taken gets `-2` through `-99`, then part of the transfer ID; a hard link publishes it,
so it never replaces another Worker's file. A chunk that does not continue its file where the
stored part ends answers `OutOfOrder`, a full disk `NoSpace`.

A file's first chunk also starts one cleanup of the folder on a thread that ends after one look at
it: regular files older than seven days, and partial copies untouched for an hour, are deleted; it
follows no link and looks at no more than 4,096 entries. Nothing else cleans the folder, and no
process, timer or helper stays behind for it.

## Ownership

The [`orchbee-local-worker-protocol`](../../crates/local-worker-protocol/README.md) crate owns the
Server-Worker framing. The
[`orchbee-local-peer-credentials`](../../crates/local-peer-credentials/README.md) crate owns the
kernel same-user proof used for both local connections. The
[`orchbee-terminal-protocol`](../../schemas/terminal/references/protocol.md) package owns
the Host wire; its independent Rust binding supplies the consumed control, envelope, and routing codecs.
The capability-node protocol crate owns OBCN semantic values and framing without importing either
local-Session or Terminal Host types. Worker owns admission order, the Host broker connection, coupled
liveness, integrated deterministic validation/replay/dispatch, bounded default interactive launch
resolution, Host operation mapping, transient viewer relay state, and grant-scoped control effects. Server remains the only
placement, authorization-issuance, and reconciliation owner. Terminal Host remains the sole PTY,
process-tree, VT, history, and attachment authority.

The Server owns admission and Worker-generation authority; the Worker preserves Server-first admission before Host handoff. Capability version 2 grants authority and version 1 is an unsupported-request witness. Deterministic authorization and capacity tests cover handoff, cached results, rejection priority, the generation-local binding bound and the single global operation/result slot. The startup and send-transaction cores own their separately declared protocol claims; they do not prove the whole authorization workflow or the production capacity.

## Close lifecycle-step model

The accepted [Close contract](../orchbee-server/docs/terminal-tab-close.md) is checked through the Worker implementation and deterministic/process witnesses mapped below. These cover authorized lifecycle requests, inventory pages and exact target-cache settlement. Server orchestration and reservation ownership remain separate; there is no separate Worker workflow TLA proof.

The `identity` configuration explores Terminate, Force, Dispose and one inventory page, one current
product/Worker/generation/Host epoch/creation/terminal tuple and a distinct mismatch for each field.
The `target-cleanup` configuration fixes Dispose and explores empty, target, unrelated and full
(two-slot) viewer caches, target/unrelated controller reservations, distinct old/new controller IDs,
queued target frame/feedback, old leases and an already admitted Acquire. These finite bounds do
not establish the implementation's actual slot bounds. Initial state assumes one authenticated
admitted broker with immutable epoch/generation; the model has no adoption transition, and a Host terminal an adoption
quarantines never enters these caches. Configurations use
no symmetry, state constraint or fairness assumption and claim no eventual cleanup success.

| Owned claim                                               | Model actions and properties                                                                                                                                                                                                     | Required implementation refinement                                                                                                                                                                                                     |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact fresh authority and one Host request per step/page  | `RejectAuthorization`, `RejectFreshHandoff`, `SubmitHostRequest`; `HandoffRequiresFreshExactAuthorization`, `OneHostRequestPerStep`                                                                                              | Reject every wrong product/Worker/Host field, grant and stale handoff before effects; count actual Host requests for every step kind.                                                                                                  |
| Known acknowledgment and unknown delivery remain distinct | `ReceiveExactAck`, `ReceiveTypedFailure`, `ReceiveInvalidAck`, timeout/loss actions; `KnownAckRequiresFullCorrelation`, `KnownDisposeNeverRegresses`, `UnknownNeverDispatchesAnotherLifecycleRequest`                            | Check actual success ACK terminal ID plus envelope role/kind/epoch/correlation; typed failure is conservative and needs no invented terminal echo. Check full retained identity and operation/attempt/step separately on OBCN results. |
| Dispose success waits for exact Worker and Server cleanup | `CommitWorkerTargetCleanup`, `ObserveExactWorkerResult`, `CommitServerTargetCleanup`; `WorkerDisposedResultRequiresTargetCleanup`, `TargetFrameAndFeedbackFreed`, `ServerCompletionRequiresExactReservationRevocation`           | Prepare bounded exact cleanup before Dispose; retain known ACK before nonallocating target removal; exercise every slot, queued frames/feedback, unrelated survival, lost Worker result and Server cleanup failure.                    |
| Closing fences fresh grants and old cleanup remains exact | `RejectAcquireAfterClose`, `DropOldLeaseExactMatch`, `DropOldLeaseMismatchedReservation`, `DropOldViewer`; `LateAcquireCannotRestoreClosingTarget`, `OldLeaseCannotDeleteDifferentReservation`, `OldLeaseAfterRevocationIsLocal` | Revalidate Acquire after its acknowledgment; old lease Drop after revocation makes no stale Host call and cannot remove a newer controller ID. Unknown Close still permits legitimate exact lease cleanup.                             |
| Attempt expiry preserves admitted receipts                | `ExpireAttempt`, `ReceiveLateExactAck`; `ExpiryCannotDiscardOutstandingOrKnownReceipt`                                                                                                                                           | Preserve an outstanding result and exact late ACK beyond the 30s attempt admission deadline; settle before Resume or next-step admission.                                                                                              |

`prepared` includes the admitted carrier step and cleanup seal; `sent` marks the first possible Host effect. Result-ready and completed/abandoned boundaries retain the exact receipt without evicting launch bindings. A generic typed failure validates its correlated envelope and is known failure even if an effect preceded it. An inventory-page success is an opaque exact page observation, never absence or disposal permission. Host containment and whole-walk validation remain with Host and Server; lifecycle implementation tests check these decisions.

Independent expiry actions abstract the existing **10s Worker HostExchange**, **2s Server frame
I/O**, **20s Server response wait** and **30s Close attempt admission** boundaries. They do not
simulate numeric timing or guarantee return/join time. Exact Worker Dispose knowledge survives
loss even when Server can report only Unknown. Server-local cleanup can stay pending indefinitely;
there is no automatic retry after an ambiguous lifecycle effect. The post-ACK nonallocation claim
needs code-local bounded-removal evidence; this model proves ordering only, not allocator behavior.

Update this model and its registered action coverage when the lifecycle adapter, carrier result,
viewer/controller cleanup or Server reservation fence changes. Remove it and its registration
when a maintained replacement owns these claims and their executable refinement mapping.

### Retained lifecycle receipts

The accepted Worker refinement keeps one optional Close cell inside each existing retained terminal
binding. It adds no binding eviction or second global operation/result slot; the Server's `Retire`
step removes a binding whose cell records KnownDisposed. The cell owns one sticky
Close operation/target, the highest attempt/step, the last exact step receipt, the last exact mutating
receipt, and sticky mutating-Unknown/KnownDisposed facts.
[The lifecycle kernel](src/terminal_authorization/lifecycle.rs)
implements this receipt state inside the existing binding and global slot.

After checking current Worker/generation/target association and lifecycle capability, exact last-step
replay returns its cached result; otherwise exact last-mutation replay remains readable after queries.
Reusing either retained request ID with changed fields is `LifecycleConflict`. Other old/conflicting
steps are refused without effects; there is no unbounded receipt ledger. New dispatch needs a fresh
lifecycle lease and fresh handoff validation. Cached exact replay does not require renewing that lease.
The current attempt requires a strictly greater step ordinal; a later attempt begins at ordinal one.
The wire domains are ordinal **1..32** and nonzero u64 attempt generation; neither wraps, and retained
exact replay remains available at exhaustion.

Inventory observation cannot erase a mutating Unknown or KnownDisposed. Once mutation is Unknown,
all later mutation is refused, including a higher attempt. The current Server parks this state
nonresumable and does not grant a new query/reconciliation budget. Known blocked states may Resume;
this Worker observation allowance creates no new Server recovery route. After KnownDisposed, queries
may report failure without erasing disposal; only the exact retained Dispose receipt can replay
Disposed, and only after the one-step cleanup boundary. New termination or Dispose is refused.

Original exact cached Launch/Start replay precedes the `LifecycleActive` fence. A different operation
or higher-fence replacement on the same product binding cannot reset the Close owner or start new
execution. The existing global slot is a structural single-slot premise; it does not independently
prove concurrency correctness.

| Sequence claim                        | Required finite observation                                                                                                                                  | Required deterministic refinement                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Retained ID conflicts cannot dispatch | Candidates keep an old request ID while changing attempt/ordinal; actual handoff counts include an error value of two and independently require at most one. | Same ID with higher ordering/action conflict; exact old mutation replay after queries; older receipt refusal after replacement. |
| Queries preserve lifetime facts       | Observe actual handoff history after mutation Unknown and retained KnownDisposed after query Unknown.                                                        | Query after Unknown then higher-attempt mutation refusal; Dispose followed by query failure and exact replay.                   |
| Exhaustion does not erase replay      | Complete a maximum-attempt/maximum-ordinal receipt, then reach its exact replay.                                                                             | Ordinal 31/32/exhaustion and attempt MAX-1/MAX/exhaustion without wrap or cached-result loss.                                   |

The additional receipt model fixes one existing association, two attempts, two ordinals, two fresh-ID
variants and a conflicting Close owner. Derived fresh IDs permit multiple queries; explicit retained-ID
adversaries make identity independent of ordering where conflicts matter. It excludes transport,
cache products, fairness and successful recovery; the one-step model owns handoff/cleanup refinement.
The runtime adapter must branch to lifecycle before ordinary `cleanup_closed`, which can issue extra
Host requests. Dispose uses prepared fixed target IDs and existing nonallocating removals. Current
Host Dispose removes attachments without emitting a false resize-lease event; this slice preserves
existing event rules and adds no speculative pre-ACK revocation policy.

### Worker runtime refinement

[The lifecycle adapter](src/terminal_lifecycle_operation.rs) consumes one admitted request and uses
the bounded `HostExchange`. Its dispatch branch precedes `cleanup_closed`, so unrelated
closed viewers cannot add Host requests to a lifecycle step. Preflight Host loss is the known
`HostUnavailableBeforeHandoff`; loss after handoff is Unknown. Exact ACK knowledge is retained before
result delivery, including Host or Server loss after that observation. Inventory requests ask for
at most 128 terminals in one page, also subject to the Host control-record byte bound. Every decoded
row, identity collision, cursor generation and offset is checked before projecting the target.

[Target cleanup](src/host_connection/target_cleanup.rs) captures every exact viewer ID of the
target, up to the viewer bound, and one exact controller ID before Host I/O. It reserves one
generation-local retired-target cell, bounded by the existing 1,024 bindings and freed when the Server's `Retire` removes the binding,
so one Host connection can dispose any number of terminals over its life. After the exact Dispose ACK, committing this prepared cell
and removing existing map entries performs no allocation or further Host exchange. Dropping viewer
entries releases queued records and feedback flights. Exact retired IDs absorb late validated
events and make old viewer Detach local; new attachment to the disposed target is rejected.
Prepared cleanup without an ACK neither removes owners nor establishes disposal.

| Runtime boundary                                              | Executable evidence                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Receipt ordering, identity, expiry and exhaustion             | [Kernel tests](src/terminal_authorization/lifecycle/tests.rs) cover old mutation replay after multiple queries, changed retained IDs, all later mutation after Unknown, original Launch/Start replay and the `LifecycleActive` fence.                                                                             |
| One request, ACK correlation, page validation and result loss | [Adapter tests](src/terminal_lifecycle_operation/tests.rs) exercise the actual dispatch loop with an unrelated closed viewer, all mutation ACK kinds, one fixed-limit page, every target phase, identity conflicts and pre/post-handoff loss.                                                                     |
| Exact bounded nonallocating cleanup                           | [Cleanup tests](src/host_connection/target_cleanup/tests.rs) exercise zero, one, all but one and all viewers, the refusal past the bound, queued record/flight removal, every other controller surviving at the grant bound, distinct later IDs, the 1,024-cell boundary and a retired cell freeing room past it. |
| Real Worker and Host                                          | [Process witness](tests/process/terminal_operations/lifecycle.rs) fills the viewer bound with target viewer entries, forces and observes settlement, disposes the target, replays after inventory, detaches old IDs locally and attaches as many fresh sibling viewers.                                           |

These Worker witnesses do not prove Server's live Client reservations at its per-Worker bound,
delayed Acquire revalidation, old Client lease Drop or the final Closed publication gate. Those
remain Server-owned refinement obligations; no Worker receipt permits automatic recovery from mutating Unknown.

## Verification

Run from the repository root. The real Host process witness consumes the normal Terminal Host build
artifact, so build it before a focused Cargo test; the root merge gate already builds before tests.

```sh
pnpm --filter @orchbee/terminal-host build
cargo test -p orchbee-worker --all-targets --all-features --locked
cargo clippy -p orchbee-worker --all-targets --all-features --locked -- -D warnings
cargo test -p orchbee-capability-node-protocol --all-targets --all-features --locked
cargo clippy -p orchbee-capability-node-protocol --all-targets --all-features --locked -- -D warnings
cargo test -p orchbee-local-peer-credentials --all-targets --all-features --locked
pnpm verify
```

## Windows native execution

### Git process ownership

Windows Git discovery owns one suspended-assigned Job per command. Its private
adapter polls the inner root, then terminates remaining Job members and polls for
both root exit and the exact all-processes-exited completion event, or, when Windows dropped
that event, a zero active-process count with every terminated member's own exit, as
[the process-wrap correction](../../third-party/process-wrap/README.md#completion-contract)
describes. Settlement has
one five-second cooperative cleanup budget on the retained discovery thread.
Only successful settlement permits a terminal receipt, the next command or slot
reuse. Failure retires the slot as `PhysicalUnknown` and keeps the command: each later look
terminates the Job's members again, and once the Job is seen complete the job's outcome becomes its
receipt and the slot is free; `stop_before` keeps looking until its deadline. A root exit alone
never frees it.

The states are running, settling, settled or physically unknown. Settling retains
the Job and thread owner. OS calls may overrun cooperative deadlines; `poll` stays
pending and `stop_before` returns bounded failure without claiming cleanup. Drop
requests termination without blocking and proves no exit. Abrupt Worker death and
OS termination failure are outside successful-cleanup claims. Neither root exit
nor an empty Job member list proves all descendant process handles have signaled.

The existing `process-wrap` 10.0.1 `std`, `job-object`, `creation-flags` features and
`windows` 0.62.2 Threading bindings are shared with the native Client. The reviewed
[dependency correction](../../third-party/process-wrap/README.md) fixes completion
notification interpretation and resumes each suspended command from a snapshot of its own
process, without adding authored unsafe or new dependency versions.
The Client's [dependency review](../orchbee/docs/windows-agent-integrations.md)
still governs the existing bindings. Native tests use already pinned `winsafe`
0.0.29 `kernel` as a Windows-only development dependency: retain a live descendant
handle before releasing the root or cancelling, then require it already signaled at
the terminal result. Existing discovery tests cover binary output, cancellation,
limits, failure cleanup and real Git execution.

The managed native Windows path uses the same Worker authorization, receipts, replay fences, and Host protocol. Private named pipes replace Unix sockets. The exact sibling terminal host, `orchbee-terminal-host.exe` in the release cohort or `<stem>-terminal-host.exe` in an environment cohort, starts lazily after authorized Launch and uses ConPTY. Default launch uses the configured shell, or the first compatible PowerShell 7 on absolute PATH followed by system Windows PowerShell, with `USERPROFILE` as the initial directory. Worktree discovery runs Windows Git through owned child-output pipes with bounded output, cancellation, deadlines, and kill/wait cleanup. Native tests cover real Host retention after broker loss and real Git discovery. See the [Client quick start](../orchbee/README.md#native-windows-quick-start) for staging and limits.

## Windows child caller context

Every admitted Windows Launch adds `ORCHBEE_TERMINAL_ID` and `ORCHBEE_WORKER_ID`
to the Terminal Protocol environment overlay. Worker derives their full lowercase
hex values from the product launch authorization; Host applies them after inherited
and per-launch environment values. They are lookup hints for the native CLI, never
credentials. The existing overlay limits remain unchanged. This also applies to
explicit-endpoint Windows launches; the observation-channel policy is independent.
No Panel or Workspace position is stored because a Panel may later move. The native
`panel current` query resolves the location from one Server snapshot. Existing child
processes are not modified, and no Mac/Linux context injection is introduced.

Windows additionally mints one nonzero 128-bit Worker ID from the existing OS random
source before Server connection, unless a replacement Worker received its ID from the Server. `WorkerHello`, retained `ServerConnection`, and the
operation kernel share that exact identity. Separate connections do not reuse the
old fixed local diagnostic ID: otherwise different Sessions' terminal counters could
alias a stale caller. RNG failure or zero fails before connecting. Identity collision
resistance relies on the OS random source. This changes no OBLW/OBCN fields and does
not enable reconnect; only a replacement Worker's adoption imports old Worker bindings.
Mac/Linux retain their existing identity behavior. Two independent Windows Session
process traces cover reused Terminal IDs and refusal of the old Worker context.

## Worktree mutation owner

The [private mutation contract](../../crates/capability-node-protocol/README.md#worktree-mutation-job-contract)
owns the checked intents and wire vocabulary. `worktree_mutation_job` owns admission,
retained intent identity, one physical thread for each running job and completion receipts; the
`worktree_mutation_git` adapter owns literal argv, the deletion of a worktree's folder and its
failure vocabulary; each command is a
[Git run](../../crates/git-process/README.md#runs), which owns bounded output and exact process
settlement: a Job on Windows, a process group on Linux and macOS. On Windows Git also ends with a
Worker that dies; elsewhere a Create that is repeated waits up to ten seconds for that Git, which
ends at its next report and takes its half-made worktree away. Shared `git_repository` prepares
every Git command's environment and trust; `orchbee-git-process` owns the program name and path
spelling. The Server continuation remains responsible for Workspace association and end-to-end CLI
recovery.

Start validates Worker identity/generation before touching the slot. Equal retained
ID/intent observes Existing; changed intent conflicts. At most four jobs run side by side, since a
large checkout or removal takes minutes, and at most 64 receipts are retained, the oldest complete
one giving way to a new job.
A channel releases the owner only after its intent and join handle are retained. Poll
joins only an already-finished thread. A panic or unproven process cleanup retires new
admission and stays PhysicalUnknown. Cancellation is a request, never rollback. Session
shutdown cancels and joins this owner before reporting that background work has stopped;
pre-Host to Host handoff preserves the same slot. Normal transport exit settles it with the
other [background job owners](#background-job-owners-and-exit) in one six-second window. Drop only requests cancellation.

A job has no time limit: how long it takes depends on the size of the checkout and on the disk. A
Git command ends as Timeout only after it said nothing for a minute, or for ten where it reads or
writes the checkout's files. Git reports a checkout at least once a second; those reports are the
file counts Poll returns, and are left out of the diagnostics. Stdout is bounded at 64 KiB and
diagnostics at 2 KiB. A tracked native-spawn boundary distinguishes known no-child failure from post-creation
wrapper failure; the latter retires admission in discovery and mutation owners.
Every read is nonblocking and quantum-bounded; cancellation or a limit settles
the existing Job or process group using the separate five-second cleanup budget. A mutation handoff
changes the failure observation to MayHaveChanged before it can affect the filesystem.
Windows admits only absolute drive paths; UNC/device and drive-relative paths are rejected.
Linux and macOS admit absolute paths and canonicalize them before use. Inherited `GIT_*` variables cannot redirect repository, index or config. Explicit trust
applies only to this command's source repository; global config is never changed.

Create makes a missing branch at its base before it checks it out; base
is ignored for an existing branch, and an optional base the repository lacks becomes `HEAD`. A branch
that only remotes have is taken from the one `checkout.defaultRemote` names, else `origin`, else the
first that has it, where `git switch` refuses a branch of several remotes. `git
branch` can write the repository's configuration and fails where another Git holds that file, so
jobs take turns for this step. Open selects one registered checkout by path or branch.

A Git that was ended in the middle of a checkout leaves a worktree it calls locked `initializing`,
with some of the files and often its `index.lock`. A Create of that branch at that path, or an Open
of that worktree, writes the missing files and unlocks it, unless a file there holds something else
than the commit (Dirty) or a Git still writes to it (InUse).

InspectRemove observes registration and dirty state. Remove rechecks common-directory identity,
excludes the main checkout and makes Git's own refusals for a lock, submodules and, without force,
uncommitted work before it changes anything. It then deletes the folder itself instead of through
`git worktree remove`, which forgets the worktree also when files are left, so that such a removal
could never be repeated, and which leaves every Windows junction behind. The rules that keep a
repeated removal possible and safe:

- On Windows, a survey finds a file that a program keeps open before the first file is deleted, so
  that removal fails with InUse and the checkout is still whole.
- `.git` goes last of the folder, then the repository's record, then the branch where that was asked.
  Until the record is gone, every attempt finds the same worktree and goes on with what is left.
- A link or junction goes as a link; nothing behind it is touched.
- The folder that held the worktree beside those of other repositories was made for them, so it goes
  with the last one, and stays as soon as anything else is in it.
- Only the worktree's own folder is deleted: the one whose `.git` names the record or, once a
  removal took that file, the one made within a minute of the record. Anything else at the path
  fails with CheckoutNotFound, and so does a path Git no longer lists while a file is left there.
- What counts as uncommitted is decided by the index the repository keeps for the worktree, also
  when `.git` is gone: a changed or new file does, and one that an earlier attempt deleted does not.

Checkout and common-directory facts are canonical observations, not a transaction against another
Git process or filesystem writer. A post-mutation observation failure preserves possible
effects instead of claiming rollback.

Native tests own disposable Git fixtures until the final child, pipe and repository
consumer has ended. Transition tests cover duplicate/conflicting Start, capacity,
cancellation, failed settlement and generation fencing. Real Git tests cover branch
creation/reuse, open selectors, dirty refusal, force removal, branch preservation and deletion
only at the requested tip, and the completion of a checkout or removal that was ended halfway, on every platform; a file kept by its share mode, junctions and a running program are tested on Windows only.
These do not prove external-writer exclusion. No CLI parity is
inferred from this Worker boundary alone.

InspectSource resolves the checkout containing the source directory; Open permits the main checkout. Create re-observes its branch after Git completes, so a successful hook changing HEAD yields RepositoryChanged with possible effects, not a false successful association. The Server now consumes these observations through its retained continuation; ownership and cleanup remain in this Worker.

## Source-based Worktree reads

`Start` with a present `trust_repository` reuses the discovery owner and physical slot for source discovery. Admission validates path syntax only: a drive path on Windows, an absolute path on Linux and macOS. Its owned task canonicalizes the directory and prepares trust, rechecks cancellation/deadline before spawning, and observes common Git directory and checkout root, then lists porcelain entries under one five-second job budget. Shared `git_repository` removes inherited `GIT_*` repository/config injection and applies optional trust to the exact canonical repository for this command only; mutations use the same command preparation. An absent trust policy selects registered-directory listing. Real Git tests cover main/linked subdirectories, untouched dirty files/configuration, exact trust scope and owner shutdown. See the [source-query contract](../orchbee/docs/windows-worktrees.md#source-based-discovery).

A survey finds every repository in reach: of the folders a person stands in and of the others their
Project stands in. A folder in no repository stands for those one level below it, which is where the
worktrees of one piece of work lie and where many people keep a front end beside its back end. Of
several checkouts of one repository there the main one counts. A folder that only collects its
worktrees stands for none of them, or a new branch would start from whichever is first by name.
Deeper levels are left out, since looking through them takes as long as the disk needs. Which folders
belong to one repository is read from the file system; only then is Git asked, a few reads at a time
and for at most four seconds, so a slow repository costs its own rows and not the answer.

## Windows interactive PowerShell directory model

The launch-fact owner recognizes only `powershell[.exe]` and `pwsh[.exe]` on Windows,
with no arguments or at most three exact case-insensitive `-NoLogo`, `-NoProfile`,
`-NoExit` switches. It preserves those switches and appends fixed in-process
initialization through `-NoExit -Command`. Unknown flags, scripts, command strings,
other executables and other platforms retain verbatim launch arguments.

The shared Local Runtime startup concatenates its common initialization and interactive
reader assets. Host builds consume those same bytes and recognize the exact prepared argv as an
interactive shell without injecting it twice. The `-Command` switch alone never grants this
classification: a modified script, extra command operand or noninteractive flag remains a program.
The reader admits only standard PSReadLine module/export identity and known definition fingerprints;
custom or unsupported definitions remain untouched and emit no prompt markers. A/B/C markers
preserve the preceding command's status, reader results and key hooks. History keeps the user's
own lines and handler; a line submitted with the Orchbee run prefix is withheld from PSReadLine
history for that read only. Skipped or repeated installation cannot abort surrounding
initialization. Encoded command helpers set only UTF-8 encoding, with no prompt or reader hook.

Initialization sets this child's native-output decoding and outgoing pipeline encoding to
UTF-8 without a BOM. Native CLI JSON therefore survives PowerShell pipelines on both 5.1
and 7. It changes no external shell or stored profile. The wrapper captures the profile-defined prompt, invokes it first so status-aware prompts
observe the previous command's success, then synchronizes a FileSystem provider location
to `[Environment]::CurrentDirectory`. Non-filesystem providers and failed assignments leave
the process directory unchanged. It installs once per process, never writes a user profile,
never interpolates launch data, and emits the original prompt result. The first prompt also removes the
startup command's own session-history entry, and each later prompt removes the entry of a
run-prefixed line, so `Get-History` and PSReadLine history hold only user-typed commands. Root process sampling
can then observe directory changes for native CLI creation without acquiring terminal input.

This is launch preparation before the existing Host handoff, not a second shell/process or
an acknowledgment that a terminal launched. Existing terminals receive no retrofit. Unit
admission cases and actual Windows PowerShell 5.1/7 prompt and pipeline tests cover native
UTF-8 decoding, custom prompts, session history, failed
commands, Unicode directories, non-filesystem providers and idempotence. A Host engine test
(`zig build test-powershell-history`) runs real 5.1 and 7 shells under ConPTY with PSReadLine's
history file in a private temporary directory and checks that a submitted line stays out of
session history, PSReadLine memory and the file. Real ConPTY creation
checks the root process cwd after Set-Location. Arbitrary custom startup commands remain outside
this integration; no current-directory accuracy claim is made for their private shell state.

## Agent start command

A launch's `AgentStartCommand` reaches the shell only when the Host runs it as managed PowerShell:
PowerShell with only plain flags (`-NoLogo`, `-NoProfile`, `-NoExit`, `-Login`, `-l`), which the
Worker or the Host completes with the managed startup above, or with that exact startup already
prepared. That startup is the only one that reads it, so the Worker mirrors the Host's
classification and sets `ORCHBEE_AGENT_START` to the line `windows_agent_start_command` composes
from the catalog program and its literal arguments. Arguments that need quoting use the configured
executable's Windows argv adapter. Every other Windows launch, including cmd, custom
launch profiles and PowerShell with unadmitted flags, removes the variable, so a value inherited
from the Worker's environment never starts anything. The startup clears the variable before the
Agent runs, so nested shells never repeat it. On macOS and Linux the Worker mirrors the Host's
managed zsh, bash and fish rule instead: `zsh`, `bash` or `fish` with only `-i`, `-l`, `-il`, `-li`
or `--login` gets a line whose shell quoting preserves every argument. Every other launch removes
the variable. A Host without the scripts removes it too. A table test covers the line per shell
kind, and an actual 5.1/7 test covers the marker, the cleared variable and a shell that keeps
working after a command that is not found.

## Explicit controller takeover

Takeover validates the expected committed incumbent and target before any Host effect. The single
operation loop releases that exact controller, waits for DetachTerminalAccepted, then attaches the
new input/resize controller. Late old effects fail token admission; late old cleanup cannot release
the replacement. Host refusal after detach leaves the old grant revoked. Missing detach proof
ends the operation with a broker error and never attempts new Attach. A Takeover naming the same
controller as incumbent and replacement only confirms the requesting viewer's grant: with no Host
exchange, deferred Detach or backlog check, it answers Acquired and keeps the grant, its sequence
and demand while that viewer holds that committed grant on the exact terminal, `ControllerBusy`
while another viewer holds that ID, and `NotController` otherwise. Windows-capable local-pipe
tests exercise real protocol exchanges, not a packaged Worker/Host process acceptance. The
[Server transfer model](../orchbee-server/docs/terminal-controller-takeover.md) owns the joint contract.

## Windows plugin process ownership

The admitted request loop also serves bounded plugin-job start/list/get/cancel/running records before and after Host creation. The running query answers from memory how many plugin jobs and configured commands still run, the Worker's own apart from those its Terminal Host runs: the Server's [idle move](../orchbee-server/README.md#idle-move) reads both, and a restart's check only the Worker's own; an owner whose cleanup is unknown refuses it with `physical-unknown`, and it changes nothing. `plugin_jobs` retains up to 32 command owners and 200 logs. Where the Host negotiated `background-programs`, it runs them instead, and the Worker keeps their records, reads a finished plugin job's output from the Host, disposes of the program, and on adoption rebuilds each record from the label it gave the Host; the shared `orchbee-local-runtime` Windows command owner supplies the same Job settlement used by Git. CLI disconnect leaves accepted work running. Explicit Session shutdown signals, settles and joins all plugin owners before reporting success; every other exit uses the shared [background job window](#background-job-owners-and-exit), and Drop never waits. [Native plugin behavior](../orchbee/docs/windows-plugins.md) owns invocation, paging, output limits and remaining integration.

Off Windows the same owner serves configured commands and the running count, while plugin start, list, get and cancel answer `unsupported`, because plugins run only on Windows. A configured command runs in the person's login shell as the leader of its own process group, and the shared Unix command owner settles that whole group; [custom commands](../orchbee/docs/custom-commands.md#macos-and-linux) owns the launch. A macOS or Linux Worker offers `background-programs` only while it runs the Keeper; where the Host negotiated it, the Host runs a configured command as the login shell with the command text as one raw argument.

## Plugin terminal launch environment

An explicit terminal launch may carry a separate `PluginTerminalEnvironment` (`pluginEnvironment` in OBCS). It admits only plugin ID/root/entrypoint/config/state/context, native binary path and optional Workspace/Tab/Pane display IDs: ten unique named entries, seven required, at most 24 KiB combined UTF-8. These are display data, not authority or plugin registration. The ordinary caller environment retains its existing limits and reserved-name refusal. Runtime base/scope and Worker/terminal identities remain owned by the Worker adapter. A plugin environment requires an explicit executable. OBCN launch kind 3 transports the explicit selection, ordinary environment and plugin environment under the 40 KiB frame limit. Server checks the complete encoded plugin launch before reserving a physical operation. Worker removes inherited known plugin display fields before applying this launch's values. Workbench plugin resolution, Pane association and Client placement remain separate integration responsibilities. Focused boundary and launch-fact tests cover this carrier; this is not a complete plugin Panel receipt.

## Physical title projection

The admitted Host connection retains exact `TerminalMetadataChanged` title
observations before the viewer consumer. Its `Titles` projection owns at most
1024 identities and 64 MiB of title text, rejects decreasing revisions and changed
replays, and drops observations at confirmed physical disposal or connection end.
The original title is presentation data, independent of Agent reports and input.

A read-only title batch uses the existing low-priority carrier on every platform, so a
macOS or Linux Worker answers the title reads a projected Agent row asks for instead of
ending at an unexpected request. The lazy loop answers unavailable without starting a Host. The admitted loop drains queued
events, capped at 32 per read so a busy stream cannot require global quiescence,
and returns complete exact identities/revisions/nullable titles; it creates
no attachment or new thread. Invalid/corrupt Host events retire the connection,
with no stale title promotion. See the [title wire](../../crates/capability-node-protocol/README.md#windows-physical-title-observations)
and [Client model](../orchbee/docs/machines.md#live-terminal-title-observation-model)
for framing, Session fences, rendering and evidence limits.

### Title change reads

The same projection numbers every change for the Server's
[physical title change](../../crates/capability-node-protocol/README.md#physical-title-changes)
reads. Each terminal keeps one change, its latest: a new title or revision, or
its removal at confirmed disposal. A removal is retained as a tombstone so an
incremental reader drops that title; at most 1024 tombstones are kept, and
dropping the oldest raises the resumable floor, so a reader behind it is reset.
Rows older than the floor then move to new changes, so the next page of a fresh
read always resumes above the floor. A cursor below the floor or past the newest
change is reset; a fresh read skips tombstones. Pages hold at most 256 rows and
1 MiB of titles. Reads answer from memory: they never drain Host events, start a
Host, attach a viewer or wait. Before the lazy loop starts a Host, cursor 0
reads an empty complete page and any other cursor is reset. A fencing mismatch
reads nothing.

The idle transport writes kind 35 only between requests, after any viewer
readiness hints, when the projection holds changes past the last answered read
and no note is outstanding. A note stays outstanding until a later read is
answered with a complete page or a reset; an incomplete page needs no note,
since the Server continues at once. A sequence that would overflow retires the
connection on the next observation, and a removal at that point makes every
nonzero cursor reset. A seeded model test drives two readers through bursts,
byte-bound pages, churn past the tombstone bound, identity reuse and notes.

## Workspace Git status reads

`StartStatus` asks which branch the checkout around a folder is on and how far that is from its
upstream; `StartStatusWithChanges` also asks how many lines the uncommitted changes of the whole
checkout add and remove. Both use the owned discovery slot and its five-second budget. Clients ask
about each of their Workspaces every few seconds, so the slot remembers what Git last said of each
checkout, whichever Client or folder asked, and starts Git only when the answer may have changed:

- **The checkout.** The Worker looks for it as Git does, in the folder and above it. A folder in none
  gets Git's own refusal, exit code 128, without a start, so a repository created there shows at the
  next question.
- **Branch facts** stand while the files they come from are the same: the checkout's `HEAD`, index and
  own settings; the repository's settings, packed references, shallow boundary, ignore and attribute
  files; its branch and upstream; and the person's Git settings in their default places. Every
  question compares the sizes and times of these files, so a commit, switch, stash or fetch shows at
  the next question, whoever made it.
- **Line counts** also stand only while nothing in the working tree changes, which a watch of the
  checkout notices. The first change is counted at the next question, further ones at most every four
  seconds, or every four times what the last read took. Changes to ignored entries, and in
  repositories inside the checkout, such as submodules, change no count and start nothing.

The watch begins with a checkout's first count, finished or not. Windows and macOS watch the checkout
as a whole; Linux watches each of its folders but the ignored ones, for all checkouts together at
most 32,768 and a quarter of what the system lets a person watch. Two minutes after the last
question, longer than a window nobody sees waits between two, a checkout is forgotten and its watch
ends, and the watching thread ends with the last one. On Windows a watch holds the checkout's folder
open: that folder can still be renamed or deleted, but not renamed along with a folder above it.

Where no watch vouches for a count, it stands for ten seconds, and twice as long each time Git says
the same, up to two minutes; branch facts are compared at every question there too. That is the case
for a checkout that is the root of a drive or file system or holds the person's home folder; on a
network, shared or user-space file system, which does not report what another machine changes; and
where the system refuses the watch or a checkout does not fit the limit above, which is tried again
after one minute, doubling to an hour. A refusal by Git waits as long as such a count.

A read starts Git once, and again only when tracked files changed. `git status --porcelain=v2
--branch -z --no-renames --untracked-files=all --ignored=matching --ignore-submodules=all` names the
branch, the changed tracked paths, the untracked files and what is ignored. `git diff-index
--shortstat -M HEAD`, with external diff and text conversion off, then counts the lines of the
tracked changes, staged and unstaged, naming those paths when they are few; plumbing never writes the
index. The Worker counts the lines of each untracked file itself, as Git counts an added file: a file
with a NUL in its first 8,000 bytes counts nothing, a symbolic link counts one line and is never
followed, and at most 16 MiB of files are read. Before the first commit every listed file counts as
added. A count gets one second of the job's budget and 16 MiB of Git's output. Any Git refusal,
unexpected record or unreadable file leaves it unknown, as does running out of time or bytes. After
that the checkout goes uncounted for ten seconds, and for twice as long each time it happens again:
up to an hour while a watch notices no change, up to two minutes where none does, and no more than a
minute once something changed. A count never fails the status: without one, and for a Server that
asks for none, `git status --porcelain=v2 --branch -z --untracked-files=no --ignore-submodules=all --
:(top,exclude)**` names the branch and looks at no file.

Command-local `core.fsmonitor=false`, `core.untrackedCache=false`, optional locks off, isolated Git
environment and no trust expansion prevent incidental hooks/cache/configuration writes; no fetch
occurs. Terminal receipts require child/pipes settlement and retain exact status/stderr bounds. Real
Git tests on every platform cover ahead/behind, no upstream, detached/unborn/linked/nonrepository
states and unchanged data/config, and that a checkout is read again when it changed and only then.
See the [status wire](../../crates/capability-node-protocol/README.md#workspace-git-status-observations)
and [Client model](../orchbee/docs/machines.md#workspace-sidebar-model).

## Windows Server transport handoff

An explicit current-Server request can prepare, commit or abort an authenticated standby
connection. The same Worker loop retains its Host, authorization kernel, terminal identities,
Agent Drain and job owners; ordinary EOF never reconnects. This internal transport is available
before and after Host startup. [The owning model](docs/windows-server-handoff.md) defines exact
tickets, deadlines, rollback and evidence limits. Public Server state/endpoint handoff remains
a separate integration requirement; this transport receipt is not final CLI success.
