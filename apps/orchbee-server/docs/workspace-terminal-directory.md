# Workspace terminal directories

Status: implemented local protocol and runtime slice; native Client UX and public delivery remain outside scope.
The product decision owner accepted this slice in the active development conversation. This record
owns the Server's Directory association and Workspace terminal-creation behavior. The
[Workbench authority](workbench-authority.md) owns its ledger and canonical commit machinery.

## Outcome and scope

An admitted local Client associates an empty unconfigured Workspace with a directory on the selected Worker. The Worker validates the path before Server accepts it. Later Tab/Panel creation without an explicit cwd starts in the Workspace's current directory, its `terminalDirectory` while present, otherwise that exact accepted path, always on the accepted Directory's Worker; missing configuration or unavailable Worker never falls back to home. A Workspace can be ungrouped and still owns its Context and directory independently.

Navigation owns a global, identity-sorted pool of `Directory { directoryId, workerId, path }`
records. Workspace holds a required nullable `primaryDirectoryId` referencing that pool, and a
separate required nullable `projectId` for optional grouping. Project contains only an identity and
label; it does not own Directories or terminal resources. Workspaces in different Projects or no
Project may reference the same Directory. Regrouping and dissolving a Project preserve Directory
identities, references, Worker placement and cwd. Unused Directory records remain valid.

Newly created Workspaces are unconfigured and Empty. Directory identities use the existing nonzero
128-bit identity form and Session allocation cursor. The global pool admits at most 65,536 Directories,
subject to the 1 MiB snapshot bound; the historical 256-Directory per-Project limit no longer governs
current admission. Paths follow the authorized local-platform cwd contract: absolute UTF-8,
1 through 4,096 bytes, no NUL, including admitted Windows drive-absolute paths.
Preserve path spelling and follow symbolic links when
validating; no realpath-based identity, enumeration, Git discovery or directory creation is implied.

The explicit `workspace.primary-directory.accept` action carries Workspace ID and path
under the existing command request ID, Session and expected revision. The Server selects the current
local Worker; the Client supplies no Worker generation, fence or lease. This first operation creates
one global Directory and selects it for that Workspace atomically, including when the Workspace
is ungrouped. It is set-once and requires an empty context. This command does not select or deduplicate
existing Directory records. Rebinding, deletion and general Directory CRUD remain outside this
operation. An independent directory-association grant is required in addition to
navigation authority. Read-only snapshot access does not confer association or launch authority.

## Admission and transitions

| Phase                  | Input and guard                                                                                                                          | Result and owner effect                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admission              | Grant, live authority, exact replay/conflict, ledger capacity, Session/revision, exact Workspace, empty context and no primary Directory | Definite refusal preserves canonical state; exact replay returns its retained result without validation                                                                                  |
| Prepared validation    | A compatible current Worker and bounded request slot exist                                                                               | Capture exact Worker identity/generation and path; release registry and Session locks before I/O                                                                                         |
| Worker observation     | Exact request/generation; directory metadata and listing-open lookup on that Worker                                                      | Correlated valid, missing, not-a-directory, inaccessible or wrong-worker result; no Host, shell or canonical mutation                                                                    |
| Revalidation           | Validation succeeds before the carrier deadline                                                                                          | Reacquire registry then Session; repeat admission and require the captured Worker generation still current                                                                               |
| Commit preparation     | Identity, Directory count, revision, snapshot encoding and ledger bytes fit                                                              | Prepare complete projection and fixed result before any canonical mutation                                                                                                               |
| Commit                 | All prepared checks succeed                                                                                                              | Append Directory, select it, advance one revision and retain one immutable acceptance result atomically                                                                                  |
| Result loss            | Commit may already have happened                                                                                                         | Client does not replay effects blindly; an exact command replay returns the original retained acceptance                                                                                 |
| Workspace Tab creation | Exact context resolves to its Workspace and configured global Directory                                                                  | Derive cwd from `terminalDirectory`, else the Directory path, and the Directory's exact Worker constraint; jointly commit membership and terminal intent using existing Create machinery |

Different commands racing to configure one Workspace cannot both commit. Concurrent exact requests
may perform duplicate read-only validations before either commits, but only one logical association
commits. Negative/unavailable validation and stale Worker generation consume no canonical identity,
revision or retained ledger entry. A revision conflict after validation does not silently rebase.
Association success is `workspace-primary-directory-accepted` with revision, Directory ID and Worker
ID. Missing configuration is `workspace-directory-unavailable`; an already configured Workspace or
nonempty context is `workspace-directory-conflict`. A negative Worker observation keeps the cause the
Worker named: `directory-missing` when nothing exists at the path or a parent component is not a
directory, `not-a-directory` when something else exists there, and `directory-inaccessible` when it
cannot be inspected or opened for listing, as when access is denied or the folder does not answer
within two seconds. A path that is not an absolute
cwd for the Worker platform uses `directory-unavailable`. Carrier/Worker unavailability retains
existing typed unavailable results.

Created members are exposed through authorized snapshots and `attach-binding`. Pending/final command results, immutable completion tokens and unknown-outcome rules remain authoritative. A path removed after association produces a truthful launch failure and retains committed membership; no second home launch follows. When the machine's Host reports why its process could not start in the path, with the same three causes, the failure names the path and that cause to a Client whose handshake answer lists `launch-failure-cause`. Association validates one point in time, not future accessibility. Deadlines do not make arbitrary filesystem syscalls interruptible; process claims remain bounded by the supported host/filesystem cohort.

## Remote nodes

A `workspace.launch` whose options name `machine` places the Workspace on that machine's remote
node: the node's Worker validates the directory and creates the first terminal, and the committed
Directory names the machine and that Worker. The Server reaches the node before validation and
starts it when none serves, connecting the machine first when it is not online; a node that cannot
serve, or a Server that runs no remote nodes, reports `no-compatible-worker`. A later terminal runs
on the machine its creation names, else on its parent's: a new Tab on its Workspace's, a Tab's
duplicate on its source Tab's, a split on its Tab's, and a child terminal on its Panel's primary
terminal's. One on its Workspace's machine reaches that Workspace's node, or runs on this
computer's Worker, as the Directory's exact Worker constraint requires. One elsewhere reaches that
machine's node, or this computer's Worker, outside every gate, and starts in the Workspace's folder
at the same place under that machine's home, else in the same folder where that machine has it,
else in its home; a creation that names its own folder starts there. On another machine than this
computer a terminal that names no program starts the default profile only where that is a System
shell profile: a custom default profile names a program of this computer, so the built-in System
shell profile starts there in its place, for a Workspace's first terminal, a later one, one started
again there and one whose machine changes to it. It records the machine on its
Presentation, and a Tab created there records it on the Tab, each only while it differs from the
Workspace's; a Panel moved to another Workspace keeps its terminals where they run, naming each
machine that differs from its new Workspace's. A machine whose node cannot serve refuses the
creation the same way, and a placement that changed while the machine was reached refuses it as
`server-busy`.
A machine a person disconnected, whose connect the hub refuses as `disabled-machine`, is never
connected for a node: the launch or creation reports `machine-disconnected` instead, to a Client
whose handshake answer lists that capability, which says how to connect the machine in the TUI,
Desktop and CLI alike. A checkpoint keeps the node's Directory, with its
machine and Worker, each Tab's and Presentation's machine and the folder each node terminal was last
in, and none of those terminals' bindings: a restart binds again the terminals the
[binding record](workbench-checkpoint.md#binding-record) keeps running on each machine and starts
the others there again once that machine's node serves, as
[remote node loss](../README.md#remote-node-loss) states; a node no Directory names is reached under
a fresh Worker id. A terminal starts again on its own machine in the folder it was last in, whichever
machine its Workspace is on. Whether that folder is still there only its machine can say, so
the node's Worker is asked just before the launch, and one it finds gone or cannot open for listing
gives way to that machine's home without an error, where a terminal of this computer is
[held](workbench-checkpoint.md#held-restore) instead. A Worker that does not answer, or cannot tell
within two seconds, as while a network disk is not ready, forgets nothing: the terminal starts in its
Workspace's folder when its Workspace is on that machine and the Worker, asked about that one too,
finds it, else in that machine's home, and each save goes on naming the folder it was last in until
a sample finds that the terminal left the one it started in, or until the Session restarts while
that terminal runs on. Nor is a folder forgotten that the Worker does not find while an
[Agent](agent-session-resume.md#another-machine) was in it, since a disk may come back later: saves go
on naming both the same way. No terminal starts in a folder the Worker cannot tell about: the Terminal
Host would wait there for the disk and serve none of the machine's terminals. While the terminals of
one machine start again, a folder the Worker could not tell about is not asked about again, and
neither is one below it, so the Workspace's folder is asked about before one in it. After eight
folders it could not tell about, the Worker is asked about no other, and every folder it was not
asked about by then counts as one it could not tell about: disks that do not answer hold the
machine's terminals up for 16 seconds at most. A terminal that had ended
waits until a person reopens it: a folder found gone then gives way to that home too, and one the
Worker cannot tell about keeps it held.
A Client places a new Workspace beside one on another machine with a
[current-directory read](../README.md#workspace-current-directory-reads) that names a new Workspace:
it answers that machine's home too, which a Client's typed `~` names, and answers the home in place
of a folder that machine's serving node no longer finds.

A change of the machine a level uses holds no gate while it reaches that machine or asks its Worker
about a folder, and the commit decides again against the Session as it then stands. A Workspace's
change keeps every terminal running where it runs and commits a Directory on the new machine: the
folder the Workspace last used on that machine while its Worker finds it, else that machine's home,
never a folder guessed from the one it leaves; with neither found it reports
`directory-unavailable`. The folder it leaves, where its first terminal was last seen else its
primary Directory's, is kept for the machine it leaves until it goes back there or closes, and the
[checkpoint](workbench-checkpoint.md#workspace-folders) keeps it too. Each Tab and Presentation then
records its machine while that differs from the Workspace's new one, so a Tab already on that
machine follows its Workspace again. A machine whose node does not serve now takes the Workspace all
the same at the folder it last used there, under the Worker id the Session's records name for it,
so a later creation there reaches the node, or refuses while the machine stays disconnected. A
Workspace that used no folder there is refused as the node was, since only the machine can say
where its home is. While a close or a worktree
removal decides over the Workspace, or a creation in it is still settling, the change is refused as
`terminal-busy`. A Tab's change records only the Tab's machine, none for its Workspace's, and moves
no terminal. A terminal's change reaches the machine first, refusing a node that cannot serve as a
creation does; a change that asks first then reads the terminal with the
[conditional Close evidence](terminal-tab-close.md#conditional-idle-admission) and rejects with
`confirmation-required` unless that terminal runs nothing beyond an idle shell or has ended. It
starts that machine's default shell in the old terminal's folder, or its Workspace's when it was
never sampled, moved as a creation's is, shows it in a fresh Presentation in the old one's place in
one revision, and records the stop of the terminal it replaces, which the maintenance turn carries
out on that terminal's Worker as it does any recorded stop. A Panel's change replaces its main
terminal; its other terminals keep running, and a later child takes the main terminal's machine.

## Correctness and evidence

Server alone writes Directory identities, selection, revision and retained command results. Worker owns point-in-time path validation and launch admission. Tests must cover two Clients, concurrent validation, revision changes, Worker replacement, result loss/replay, capacity, exact cwd/Worker, joint commit and at-most-once execution. Unrelated Workspaces and terminals must survive unchanged. This workflow has no separate retained TLA model.

Strict schema and independent Rust/TypeScript bindings must reject dangling Directory or Project
references, duplicate identities, missing required nullable fields, invalid paths and bounds.
Directory references across Project groups are valid. Retained checkpoints admit only the current
normalized navigation; historical per-Project shapes are unreadable, as defined by the
[checkpoint contract](workbench-checkpoint.md#current-normalized-navigation).
Deterministic and stateful tests must map each admission/revalidation branch to its state-preserving
or committing result. Process tests must exercise a real directory, two authorized observers,
Workspace Create and AttachBinding, preserved unrelated Workspace membership, missing/deleted directories and
Worker loss without a home launch. Pure core tests alone do not establish filesystem or carrier behavior.

| Claim                                                                         | Maintained evidence                                                                                                                                                            | Limit                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Admission, revalidation and replay preserve exact Directory ownership         | [Authority directory tests](../src/workbench_authority/tests/workspace_directory.rs) and [service directory tests](../src/local_terminal_service/workspace_directory/tests.rs) | Deterministic in-memory/transport fixtures              |
| Tab creation uses the Workspace Worker/cwd and preserves unrelated membership | [Session creation tests](../src/session_coordinator/tests/tab_create.rs)                                                                                                       | Exact prepared and retained operation facts             |
| Two Clients observe the same real Workspace shell and failure outcomes        | [Workspace directory process witness](../tests/client_process/workspace_directory.rs)                                                                                          | Supported Linux cohort; other platforms remain separate |

The Unix socket and Linux shell witnesses require their native host and built process prerequisites.
A Windows host gate or cross-target compilation does not execute those witnesses.

The lazy-loop regression distinguishes `server_transport::send`'s Host-closure flag from a Server
write error: with no Host yet, a successful validation response must keep the Worker available for
the next validation or Launch. Its two consecutive probes exercise that boundary directly.

## Delivery and compatibility

Protocol, Server and Worker activate together as one unpublished local cohort. No shipped Desktop
state is imported and no legacy writer is switched. Directory configuration retention and strict
version 1–5 migration to normalized version 6 follow the [checkpoint contract](workbench-checkpoint.md).
Association success alone does not prove restart or fresh terminal launch. Association on a
remote node, SSH, installation and public release remain separate work. Rollback restores the
prior unused cohort; it cannot discard accepted execution effects or revive terminated processes.
This file remains with the Server as the maintained behavioral and evidence owner after delivery.
