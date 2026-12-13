# Windows Worktree operations

This record owns native CLI Worktree creation, opening, removal and recovery. Git effects belong to the Worker; the Server owns retained operations and canonical Workspace association. Every platform serves every command here. The CLI waits for observations and never runs Git itself. `worktree list` supports source-based discovery and preserves its existing registered-directory query contract.

## Commands and defaults

Git checkout creation suppresses progress. Bounded stderr retains the final 2048 bytes so the failure cause survives large diagnostics. A failed partial Create resumes by observing its original path, never by replaying `git worktree add`. If that observation proves the checkout absent, the operation becomes nonresumable. Inspect the retained branch and Git error, then submit a new Create after correcting the cause; the CLI does not delete the branch or silently retry effects.

```powershell
orchbee worktree create --project demo --cwd C:/code/demo --branch feature/example
orchbee worktree open --project demo --cwd C:/code/demo --branch feature/example
orchbee worktree remove --workspace example --confirm
orchbee operation status <operation-id> --format json
orchbee operation resume <operation-id> --generation <attempt> --confirm
```

Create and Open accept either `--workspace <target>` or `--cwd <path>`. Without either, source selection follows the Client/caller rules below; CLI cwd is used only when neither exists. A partial, stale or invalid caller identity never falls back to cwd. Only Directory sources accept optional `--project <target>`; Workspace sources and Remove always submit required-nullable `projectId: null`. The server atomically creates a Project for an ungrouped Workspace source and the new peer, or reuses its existing group. Linked source Workspaces create peers too. A Directory source without an explicit Project creates an ungrouped Workspace. No CLI Project setup phase runs.

Create accepts optional `--branch`, `--base`, `--path` and `--label`. The default branch is `worktree/<full-operation-id>`, base follows the [repository default](#repository-defaults) or `HEAD`, and path is `<main-repository-parent>/<main-repository-name>-worktrees/<branch-slug>`. The slug replaces characters outside ASCII letters, digits, `_` and `-` with `-`; an existing path is never overwritten. Existing local branches ignore the base. Open requires exactly one `--path` or `--branch`; ambiguous branches require a path. Both main and linked checkouts may be opened. An existing single Workspace standing at the selected checkout, where its first terminal was last followed or, with nothing followed away from it, its primary directory, is reused globally; `--label` also renames it. A reused ungrouped Workspace joins the requested Project or the source's Project, or a new Project the two found together; one that already has a Project stays in it, and a Directory source without a Project leaves it ungrouped. A Workspace created in the checkout that moved elsewhere is not reused. A new association creates a Workspace and launches its first default-shell terminal; its primary directory records the checkout with the `\` separators Windows reports, while checkout facts in the result keep Git's spelling. On macOS both use the checkout's real path, which the Worker resolves, so a checkout reached through `/tmp` reads `/private/tmp/...`. The optional four geometry flags follow `tab create`; a committed Workspace with failed or unknown terminal startup remains visible in the result.

Remove requires `--workspace` and `--confirm`. It checks registration, common Git directory and dirty state before closing the Workspace. `--force` explicitly permits Git to discard checkout changes. Main/bare checkouts and checkouts another known Workspace stands at or has as its primary directory are refused. Successful removal preserves the branch. There is no recursive filesystem deletion fallback. Git can delete a checkout's registration and contents yet leave the directory another process still holds; Remove settles that unlisted residue only when the path is absent or an empty ordinary directory, deleted non-recursively. Content, links or a path Git still lists keep the failure.

`--trust-repository` grants command-local Git trust without changing global or repository configuration. Windows Worktree `--cwd` and create/open `--path` accept absolute drive paths, relative paths anchored to the final executing CLI current directory, and a leading `~`, `~/` or `~\`. Absolute spellings are preserved. Home expansion selects nonempty `USERPROFILE`, then `HOMEDRIVE` plus `HOMEPATH`, then `HOME`; a selected malformed home fails and never falls back. Complete grammar and machine routing precede context resolution. The sender and relay preserve raw operands; only the final executing CLI reads these variables for an explicit home operand, never the Worker. Resolution failures precede request identity, configuration, signal ownership and runtime access. Inputs and expanded UTF-8 paths are bounded at 4096 bytes. No file is opened or canonicalized during path resolution, so a new checkout path need not exist. Unsupported UNC/device namespaces and drive-relative paths are refused. Invalid raw path syntax is refused before reading home or current-directory context. Shell, wildcard, `$VAR` and `%VAR%` substitution never occurs; those characters in ordinary components remain literal. Other commands retain their declared path policies. Source paths may point inside a checkout. Reference operands are nonempty, at most 1024 UTF-8 bytes, and cannot start with `-` or contain ASCII controls. Git validates branch syntax. Create and Open optionally focus an existing Client with `--focus`; the default is `--no-focus`. On macOS the same four path slots take the POSIX grammar of `local-runtime`: an absolute path as written, `~` or `~/...` under `HOME`, or a path relative to the final executing CLI's current directory, resolved lexically; `~name` is a relative name, and a drive or `\` spelling is refused. The same resolution order, bounds and redaction apply. Linux execution and Desktop command exposure are outside this implementation.

## Repository defaults

The Server uses the user's `config.toml` for GUI, TUI and CLI creation and alone places a new checkout: Clients send a path only when the person gives one. `worktrees.path` is the location rule for every repository. `{repo}` stands for the repository folder's name and `{branch}`, which the rule must hold, for the branch as one folder name, so `feature/login` becomes `feature-login`. A relative rule starts in the main repository's folder and `~` in the home folder; the default `../{repo}-worktrees/{branch}` puts checkouts beside the repository. Settings → Worktrees shows where the rule puts a branch of an example repository, and the New Worktree forms show where this checkout goes. The earlier `worktrees.directory` still places checkouts under `<directory>/{repo}/{branch}` while `worktrees.path` is unset, and saving the location in Settings removes it. An explicit GUI location or CLI `--path` specifies the entire destination for one creation. A Server whose handshake answer lacks `worktrees-path`, such as 0.1.0-beta.31, publishes only its `worktrees.directory`: there GUI, TUI and CLI place a create under that folder themselves as that release's Clients did, or send no path without one, and show neither the location nor its setting.

Add one `[[worktrees.repositories]]` entry per trusted repository. Its `root` names the main checkout, even when you start in a linked checkout or subdirectory.

```toml
worktrees.path = '~/worktrees/{repo}/{branch}'

[[worktrees.repositories]]
root = '~/code/example'
base = 'main'
after_create = ['pnpm install', 'pnpm build']
```

Both options are independent. An explicit Base or `--base` wins over `base` for a new branch. Use `HEAD` explicitly to start at the source commit in a repository with a different default.

Only configure `after_create` for code you trust, including the branch you check out. After a fresh Create opens its new Workspace, a separate Worktree setup Tab runs the commands in the new checkout. The Server joins the lines with `&&` for the configured command shell (Windows command processor or macOS login shell). Output stays separate from the first terminal and any Agent it runs. Creation finishes independently of setup. A failed command leaves the checkout and Workspace in place. Opening or reusing a Workspace and recovering an already created checkout do not start setup.

## Waiting and machine output

All operations emit `orchbee.worktree.operation` v1, with nullable original requested Project metadata and no `setup` phase. `Available.projectId` describes the original request, not the Workspace's current grouping. Known/unknown operation identity and partial Git/terminal truth survive later failure. See the [Workspace creation model](windows-workspace-creation.md).

Create, Open and Remove accept a caller-provided nonzero 32-lowercase-hex `--request-id` or generate an operation identity before submission. Exchange request IDs are separate. Equal identity and intent observes the retained operation; changed intent conflicts. `--detach` returns the first accepted observation. Default CLI waiting is 120000 ms; `--timeout` accepts 1–3600000 ms. Each exchange is bounded at two seconds and polls are separated by 50 ms. Timeout, Ctrl+C or connection loss stops waiting; accepted Server work continues. The CLI submits Start or Resume once and follows only with Read. An uncertain handoff is never automatically replayed.

`operation status` is a pure read with a five-second total budget and does not activate the Session or start maintenance. `operation resume` requires the exact `attempt` from a resumable failed status, supplied as `--generation`, and `--confirm` because the retained intent can remove user work. Attempt numbers range from 1 to 64. Records survive Client disconnection but not Server restart.

The `orchbee.worktree.operation` v1 envelope is registered in `api schema` catalog v1. It contains the operation ID, local Session identity when known, a correlated Server reply or explicit unavailable/unknown observation, and a separate nullable waiting disposition. Pending and detached observations exit 0; terminal launch failures retain their own nonzero exit; Git or association failures exit 3, unavailable admission exits 4, lost connection exits 5, internal or inconsistent observation exits 1 while retaining the last reply, timeout exits 7, physical/submission uncertainty exits 8, and cancellation exits 130. Parsing and pre-submission target failures use the existing CLI failure envelope. Raw bounded Git diagnostics remain byte arrays in JSON and are escaped in localized text.

## Source and post-open focus model

Source-form List, Create and Open accept an exact `--client`. An explicit Workspace/cwd takes precedence and ignores unrelated caller environment. Otherwise an explicit Client overrides the caller; without it, use a validated caller, then a unique current ready Client, then CLI cwd only when both caller and Clients are absent. Invalid callers and stale, unavailable or ambiguous Clients fail before Git, without cwd fallback.

The CLI prepares the source; Server remains the only Worktree/Workspace writer. Every Workspace source retains its globally stable Workspace ID, and Server validates its canonical primary Directory. Missing identity or directory fails before Git; a Panel's process cwd cannot substitute for Workspace ownership. Explicit Directory sources may choose an existing Project; no group is inferred from a sole Project. Remove retains its explicit Workspace contract. Configured checkout paths belong to [Windows CLI configuration](windows-cli-configuration.md).

Create and Open accept mutually exclusive `--focus` and `--no-focus` (default). Focus rejects `--detach`, requires an existing ready Client, and never launches a TUI. Remove, Status and Resume reject Client/focus flags.

| Transition                                                         | Guard and observable result                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Preflight                                                          | Pin one ready Client and its semantic selection before Git                                                                                             |
| Known Opened with Started terminal or reused Workspace             | Read fresh same-Session snapshot and exact Client; require unchanged semantic selection and global Workspace membership independent of current Project |
| Submit focus                                                       | Use fresh view revision and canonical revision for one existing Context intent; wait for rendered/seen acknowledgement                                 |
| Selection changed, disconnected, rejected, timeout or cancellation | Stop focus; retain canonical operation and Workspace identity; never roll back or replay Git                                                           |
| Uncertain focus handoff                                            | Preserve Client receipt; never automatically resubmit                                                                                                  |
| No focus requested                                                 | Keep v1 output and canonical waiting behavior                                                                                                          |

Semantic selection is context, Tab, Panel and maximized-state identity; derived panel counts and ordinary revision refreshes are not navigation changes. Focus shares the invocation deadline and bounded exchanges. Explicit focus uses `orchbee.worktree.operation` v1 with a separate `postOpen` receipt: Client ID, stage, focus receipt, failure, and completed/incomplete outcome. Canonical success survives focus failure, which produces a nonzero exit. This is not an atomic Git/UI transaction. Server work survives CLI disconnection; focus is invocation-owned and is not resumed by `operation resume`.

## Retained continuation

| State or event     | Admission and next step                                                                              | Retained truth                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Start              | Exact Session grant, optional Project, source and Worker incarnation; one pending operation globally | Intent and operation ID before Worker handoff                                          |
| Create             | Observe source, create with Git, verify checkout and branch, attach Workspace                        | Candidate path and possible Git effect survive failed verification                     |
| Open               | Observe the selected checkout, reuse or create its Workspace                                         | Canonical Workspace identity and terminal launch outcome                               |
| Remove             | Inspect first, hold Workspace publication, dispose terminals, remove with Git, publish Close         | Canonical layout survives Git failure; verified recovery launches fresh default shells |
| Resume             | Same intent and Worker incarnation, exact failed attempt, explicit eligibility                       | New fenced attempt; old callbacks cannot overwrite it                                  |
| Read or disconnect | Read retained state only; disconnect does not cancel continuation                                    | No duplicate Git or Workspace creation                                                 |
| Session stop       | Stop and join the retained submitter before Close maintenance and Worker freeze                      | Cancellation is not rollback; Worker owns physical settlement                          |

The Server retains at most 64 operations and permits at most 64 attempts per operation. Worker jobs have their separate retained 64-admission bound. A continuation has a cooperative 120-second work budget; each Git step is bounded at 40 seconds, while the Worker owns its 30-second execution and five-second physical cleanup budgets. Reads and duplicate observations remain available when fresh admission fills. Unknown physical or transport settlement is not resumable. A Create with possible Git effects resumes by observing its retained path and branch rather than issuing another Git add. Remove retains canonical layout until known Git success. Its exact Close publication is held after terminal disposal and cleanup; Unknown deletion retains that hold and the existing structural fences. The hold pauses that Close's 30-second attempt budget, so a held Close never parks while the user decides; its release restarts the budget, and a Remove attempt resumes a Close parked for another reason once instead of waiting on it. A known Git failure starts the shell recovery below. Resume re-inspects from the retained repository root; it reuses a held Close or captures a fresh Close after shell recovery. If that inspection no longer finds the checkout after the Close began, Resume keeps the retained checkout facts and lets Remove settle the residue. A Remove that still cannot find its checkout is not resumable; while its Workspace stays closing, status text names `orchbee workspace close <workspace-id> --confirm`. After a failed Worktree, explicit ordinary Workspace Close can release the hold without Git and then finishes the Close itself, with no `operation resume`; while pending it returns busy. `operation resume` never ends a hold: it only reopens a parked attempt, so a held Close it resumes still waits for that explicit Close or a successful Remove. A known successful Git removal is retained before releasing publication, so retries of final Close never repeat Git. Workspace, Tab and Panel identities survive recovery; Presentation and physical terminal identities are replaced together.

## Shell restoration after failed removal

After a returned Git removal failure, a read-only inspection must prove the original checkout path, common Git directory and repository root still match. A failed verification retains the closed terminal bindings and publication hold; no shell starts. After successful verification the Server restores each captured native primary presentation, with a fresh default-shell binding, checkout cwd, empty custom environment and initial 80×24 geometry. Existing layout, labels and navigation identities remain unchanged. Old Agent commands, custom programs and launch profiles are never replayed. Existing native Close still rejects child presentations and grouped/pinned Tabs before effects; restoration does not broaden that membership contract.

Each replacement is reserved in the canonical projection and TerminalCoordinator before IPC. The old Close remains fenced while serial launches settle. Completion records known success, known failure or uncertainty without repeating a launch. The old Close then ends with nonresumable `workspace-retained`; its old-binding tombstones remain, while current structure becomes usable and a new Close captures fresh bindings. A partial recovery can leave unattempted disposed bindings or failed new shells. Unknown launches forbid Remove Resume. Other eligible failures can explicitly retry deletion, including closing the restored shells first. Session shutdown preserves partial truth; it does not resurrect disposed processes.

All progress observations use `orchbee.worktree.operation` v1. The separate `progress.restoration` receipt contains `total`, `attempted`, `started`, `failed`, `unknown` (each 0–4096) and nullable `failure`. Completed counts cannot exceed attempted, attempted cannot exceed total, and at most one serial launch is pending. Final receipts have no pending launch. The original Git error remains the operation failure; verification/preparation failures stay inside restoration. Exact per-presentation binding and Create outcome are available from the canonical and terminal queries rather than copied into this bounded 96 KiB operation document. Text output reports all counts and the extra failure in both locales. Any unknown restored launch exits 8; known Git failure remains exit 3.

Registry-to-Session locking protects admission and canonical checks; IPC occurs outside both locks. While Remove is pending, new Workspace launches and primary-directory admissions are reserved globally. Existing associations are rechecked before close and deletion. These checks do not exclude arbitrary external Git/filesystem writers or constitute a filesystem transaction. Terminal outcomes are immutable once published. Maintenance owns its thread and explicitly joins on Session shutdown; Drop only requests cancellation.

## Source-based discovery

`worktree list --workspace <target>` and `worktree list --cwd <path>` select one source, with optional `--trust-repository`. With neither selector, the Client/caller rules above apply. An exact `--client` is also accepted. Invalid caller identity never falls back. Listing needs no Project, creates no Workspace and changes no focus. The registered-directory form is now `--directory <id>` alone and uses `orchbee.worktree.list` v1 without Project identity; the source form uses `orchbee.worktree.query`.

Source queries use a five-second total CLI budget, do not activate a Session, and never replay an exchange. The source and legacy selector sets are mutually exclusive. JSON emits `{schema:"orchbee.worktree.query",version:1,result:<typed-reply>}` from catalog v1; a Server failure remains a typed reply. Exits are 0 for Found, 3 for missing/denied/changed source or Git failure, 4 for unsupported/unavailable, 5 for transport/malformed listing, 7 for timeout, and 1 for I/O/spawn/output-limit failure. Pre-admission/transport failures use the generic CLI failure schema; Ctrl+C exits 130 after releasing the signal owner. Human text escapes untrusted paths/labels and labels main/linked, detached/bare, locked/prunable and Workspace identities.

The Server resolves the source and live Worker incarnation, releases all gates during Git IPC, then rechecks both before publishing. A Workspace source is read by the Worker of its primary Directory, on the remote node of a Workspace on another machine, and a literal directory by this computer's Worker. Create, Open and Remove run on this computer's Worker only and refuse a source in a Workspace on another machine as unavailable. One read-only Worker job observes the common Git directory, source checkout root and porcelain listing. Command-local trust applies only to the selected canonical repository, without persistent configuration changes. Admission checks only path syntax: a drive path on Windows, an absolute path on macOS. Filesystem canonicalization and trust preparation run inside the owned task, followed by cancellation/deadline checks before child creation; missing directories return a typed preparation failure. OS filesystem calls are cooperative, not forcibly preempted. The read owner retains its five-second budget, one physical slot, bounded output and sixty-second receipt; it consumes no mutation-operation capacity. Windows Git drive paths pass the same absolute-path validation as other Worktree entries.

The result reports the main repository root, common directory, source checkout, Git entry facts and the known Workspaces standing at each checkout. Multiple associations remain explicit, never an arbitrary first Workspace. Each association has required-nullable `projectId`; text displays ungrouped Workspaces explicitly. Explicit source-Workspace membership is supported by its own Git observation; other associations require a known matching checkout path. This is an observation of Git followed by a canonical membership check, not an atomic filesystem transaction or proof about unknown path aliases.

| Transition                          | Requirement                                   | Result                                          |
| ----------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| Admit                               | Valid read policy, source and live Worker     | Capture source membership and Worker generation |
| Observe                             | No coordinator/registry gate held             | One bounded read-only Git job                   |
| Recheck                             | Same source membership and Worker incarnation | Join current known Workspace identities         |
| Source or Worker changes            | Do not reuse the old observation              | Explicit failure                                |
| Timeout, cancellation or disconnect | Worker retains physical cleanup ownership     | No mutation and no inferred success             |

## Verification

`operation status` finds a Worktree operation by its identity alone and answers an identity that no
store keeps with exit 3.

The Windows path adapter is a bounded pure transformation over explicit environment and
current-directory inputs. A resolved relative or tilde operand is normalized lexically, as Windows
does: `.` is dropped, `..` removes one earlier component but never the drive root, and no trailing
separator remains; absolute literals are kept verbatim. Text output shows Git-reported paths with
native separators, and a probe-stage Git failure says the directory is not a Git repository or Git
does not trust its owner. Pure parsing retains all four explicit path slots; injected capabilities
verify target-before-source resolution and unchanged selection, identity, geometry and wait policy.
`cli_windows_machine_routing` checks raw routed operands, grammar-before-context, machine-selection
and relay admission. `cli_windows_worktree_context` checks complete typed Create/Open intents and
List source under separately supplied final-process home and cwd. Actual Windows Git
query/create/open exercises relative and tilde operands.

## Project close-all

Ordinary `workspace close <target> --confirm` closes only the selected Workspace, including a main-checkout Workspace with linked peers. It does not delete a checkout or branch. `project close-all <target> --confirm` explicitly closes the current members of one organizational Project, even when they span repositories. The Project remains after closure; `project dissolve <target>` is a separate metadata action that ungroups and retains all Workspaces.

Admission freezes at most 256 exact Workspace IDs in global navigation order. Empty Projects are valid. Newly added Workspaces are not silently included. Each captured child is handed to ordinary Workspace Close; grouping and checkout ancestry do not broaden that scope. A changed or unavailable member produces retained partial truth. Closed terminals are not resurrected.

The native `workbench.workspace-group-close` operation now means one Project. Start carries `operationId` and `projectId`; results carry `projectId`, attempt, status and members, each with `workspaceId`, label and a required-nullable child Close. No source Workspace or per-member Project ID is present. Child request identity is retained before waiting; null `close` means unsubmitted, while null child `observation` means accepted but unobserved. Unknown or unobserved effects never authorize replay. Results are bounded at 1 MiB, membership at 256, and attempts at 64. Equal identity/scope observes retained truth; changed scope conflicts.

```powershell
orchbee project close-all <project> --confirm [--request-id <id>] [--detach] [--timeout <ms>]
orchbee operation status <operation-id>
orchbee operation resume <operation-id> --generation <1..64> --confirm [--detach] [--timeout <ms>]
```

Start/Resume use one total budget (default 120000 ms, allowed 1–3600000); status is a five-second read. CLI submits one mutation and then only reads, checking the same attempt and captured child identities. Detach, timeout and Ctrl+C stop waiting while Server continuation remains responsible for accepted work. Resume is explicit and only available for a known eligible failure. Records survive CLI disconnection, not Server restart.

`orchbee.project.close-all` v1 separates retained Server truth from nullable wait disposition. Pending/Closed exits 0, known refusal/failure 3, unavailable/Worker loss/Session stopping 4, unknown 8, inconsistent/internal observation 1, and interrupted waiting transport/timeout/cancellation 5/7/130 with the last reply preserved. It is distinct from the ordinary Workspace close status that `operation status <close-request-id>` reads in `orchbee.operation.close` v1. Offline help, completion and `--skill` declare both forms; retired `workspace close --group` is rejected.
