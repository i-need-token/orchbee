# Terminal Agent report transitions

The Server owns transient custom terminal reports separately from canonical hook observations in
`AgentRuntime`. [Native report commands](../../orchbee/docs/windows-panel-agent-reports.md) submit
source-attributed state; only correlated Host observations establish process presence or exit.

## Inputs and ownership

An author has an exact source and a normalized nonempty Agent label. Every source uses the same
custom-report policy. State is idle/working/blocked/done/error/unknown; explicit done/error describe
turn outcomes and are never inferred from screen matching or read acknowledgement. Source names
cannot grant provider identity, lifecycle authority or resumability. The public protocol admits only state, clear and release inputs; unknown kinds or fields are rejected before a transition.

One aggregate belongs to one physical terminal generation, and follows a terminal whose Worker was
replaced or that moved to another Host: its programs ran on, so its reports, completion and history
stay, and only the identity that names them changes, under a new report revision. It retains current
authority, source sequence watermarks, detected provider, fallback evidence and the latest confirmed
exit. The core has no I/O, clock, canonical Session allocator, Names registry or persistence. The
caller supplies owner-clock ticks; process observations retain their sample-start tick so an older
exit cannot erase a newer custom report. Preparation returns a candidate without changing the input.

Presence-only process confirmation preserves fallback and its evidence time. Exit, provider change
or a confirmed post-exit replacement clears old fallback when no fresh screen evidence is supplied.
A missing, failed or ambiguous Host sample is not an exit.

## Transition decisions

| Input   | Decision                                                                                                                                              |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| State   | Reject a known provider conflicting with the detected process or a confirmed exit; then require a fresh source sequence and replace custom authority. |
| Clear   | Require the current matching source, or omit source to select it; sequence gates clearing authority.                                                  |
| Release | Reject foreign authority; require the matching effective Agent and fresh sequence. Preserve an independently confirmed live process.                  |
| Process | Reconcile provider/fallback evidence and clear matching exited-generation reports while preserving a newer custom report.                             |

Sequences use the full unsigned 64-bit domain encoded as canonical decimal strings. After a source
accepts a sequence, equal/lower and unsequenced reports are stale. Clear retains its watermark;
confirmed exit may reset the matching report source. A newer visible blocker may override the
reported state without inventing a report source. Effective views contain Agent label, state,
authority source and message. Clearing reports does not end a canonical Agent Session.

## Completion remains Done until later typing

The Session retains completion for the exact terminal generation. A Working turn that reaches Idle
publishes `awaiting-input`; Clients present green Done while preserving raw Idle for Agent rules. An
explicit Done publishes `awaiting-input` when its Agent was not already shown Done, even with no
Working turn before it.
Input accepted during Working cannot consume the future completion, including typing ahead of an
Idle observation. A transient Unknown does not lose that turn. The next Working observation starts
a new turn and clears the previous completion.

An error episode keeps an errored turn red. It starts when an Agent's effective status becomes Error
and ends when a new turn starts from any source (a Working observation, including a detection
fallback hidden by an explicit authority), the Agent changes, the process exits, or the authority is
cleared. During the episode, raw Idle and Done are presented as Error and never set
`awaiting-input`; Blocked is not overridden. After the episode ends, a Working turn that reaches Idle
publishes `awaiting-input` again.

When a new turn ends an error episode while an explicit Idle or Done is still current, that stale
status stands in for the turn: it is presented as Idle and publishes no `awaiting-input` until the
turn signals completion. The signal is an Idle or Done report that arrives after the turn began, or a
fallback that turns Idle or Done. A signal that a blocker masks completes the turn once the status is visibly
Idle. The stale status reappearing when a blocker clears is not a signal. A change of Agent ends the stand-in.

Only accepted keys, text or paste **after** `awaiting-input` acknowledge it, besides a Client's
`completion-acknowledge` for that exact terminal binding, which a person's double-click on a Done
Agent row sends. Focus, read/unread acknowledgements, viewport visibility and mouse reports never
do. Semantic Focus/Mouse records are
excluded explicitly. Raw controller input skips complete focus and mouse reports, including
concatenated reports; a record with typed bytes as well still counts as typing. This classification
does not change or drop the bytes delivered to the child. One-shot send uses the same raw-byte
classification and inspects only its confirmed accepted record prefix, so an unsent key cannot
acknowledge a preceding report-only send.

Raw classification treats complete report encodings in one input record as reports; other raw
bytes retain their key/text meaning. A lone Escape remains a key. This record-level boundary is a
vetoable decision: Clients should send complete generated reports, or use typed semantic records,
rather than splitting terminal reports across requests.

An input arriving just before the Server observes Idle may leave Done visible until the next typed
input or Working edge. The user explicitly accepts this ordering in preference to losing Done.
TUI terminal chrome, sidebar and Agent board, and the corresponding GUI surfaces all project this
Server fact; Client-local unread acknowledgement does not change completion.

## Commit and verification boundary

`changed` describes candidate state independently of applied/ignored disposition. Report and matching
Agent-guarded metadata cleanup prepare and pass revision, capacity and encoded-result admission
before either commits. Exit cleanup preserves global tokens and newer presentations. Late metadata
for a confirmed exited Agent remains stale until process confirmation.

Each terminal admits at most 128 retained sources and 512 KiB of encoded report state. The registry
admits 4096 terminals and accounts at most 32 MiB. Refusal never consumes candidate sequence;
no-ops remain available at capacity. Membership removal or positive physical replacement retires
resources. Missing Host facts do not. Independent checked report revisions leave Workbench and
canonical AgentRuntime revisions unchanged. Owner-clock nanoseconds use a checked origin at 2^63.

## Windows report carrier

`workbench.panel-agent` uses OBWP request/result kinds 35/36. Read permission admits up to four
unique Panel IDs; navigation permission admits reports. Writes require current logical membership,
expected binding and retained Worker/Host generation. Source/message remain literal; labels use
shared normalization. Requests are bounded by 16 KiB and results by 512 KiB. Public requests cannot
submit process observations. Receipts carry independent revisions, binding, disposition, change flag
and effective view; reads preserve requested order and nullable unbound rows.

Decision traces cover source ordering, foreign clear/release, process preservation, delayed exit,
visible blockers and immutable preparation. Generated custom-source traces retain watermark and
no-invented-process invariants. Owner/carrier traces cover capacity, revision exhaustion, atomic
metadata cleanup, exact member fencing and physical replacement. Canonical Hook behavior and ordinary
terminal restoration remain separate contracts.

## Windows process sample adapter

The Windows viewer adapter is the first live producer of trusted process observations. It consumes only a fully correlated successful Host `ProcessInfo` response after I/O, then holds the Worker registry and Session coordinator gates through a second physical-generation check and commit. A sample retains its request-start time, logical binding, Worker generation and Host creation/epoch/terminal identity. The Host pins process objects and verifies identical Job membership before and after collecting all rows. A typed failure, missing identity or ambiguous Agent chain is not an exit.

Executable/entrypoint recognition and ancestry selection are shared pure Agent input rules; Windows command-line parsing remains in each OS adapter. The coordinator retains the selected PID plus creation time and the latest admitted sample start. Older/equal samples cannot supersede newer observations. Complete membership can prove that a previously confirmed process has left that Job or its PID was reused. Exit and metadata cleanup commit as one owner operation; a replacement is confirmed from a subsequent sample, rather than partially committing two transitions. Failed owner admission does not advance the retained process identity. Repeated identity with unchanged explicit-report input revision does not churn report revisions; a new report permits renewed confirmation. Missing retained facts never generate an exit. Cache entries are bounded by current registrations and released with their physical membership.

Process-only reads supply provider presence without inventing fresh fallback evidence. The [screen detection model](agent-screen-model.md) defines the periodic live producer; names and provider execution remain separate owners. The Windows TUI consumes correlated report and metadata observations through [Panel report presentation](../../orchbee/docs/windows-panel-report-presentation.md). Existing CLI diagnostic process reads remain available even if the report owner cannot admit the sample; they do not promise report freshness.

## Periodic Windows sampling owner

The Windows Session owns one periodic sampler, started after restored terminals are launched and before Client admission. It also starts in the unmanaged Windows Session. Each turn selects at most eight distinct committed logical bindings of this computer's Worker, including primary and child presentations; a remote node's terminals are sampled beside them, as described below. Known Agents and ordinary discovery have independent sorted round-robin cursors. With known Agents, one discovery sample precedes the Agent samples so idle terminals cannot delay an Agent for a whole scan and discovery cannot starve. Turns target 50 ms with known Agents and 250 ms otherwise, including time spent sampling; a 100 ms between-target budget limits a turn while admitting at least one Agent after discovery. Required I/O and cleanup still settle even if that budget expires. The cursors choose among due terminals. Due in every turn is one whose Agent's confirmation [run](agent-confirmation.md#run-decision) is on while the Agent is detected as working or shows a confirmation the run will press once it settles, so a confirmation that follows work is read within a turn of appearing and pressed a settle time later, and one into which a `terminal.send` typed and submitted text within the last five seconds, so that a turn of an Agent that lasts a second is seen. One that a person sees as a conversation, which an [`interface` stream](agent-interface.md#surface-streams) reads, is due in every turn too while its screen changes, and a quarter of a second after its last sample once the screen has stood still for two seconds: a finished answer is looked at far longer than it took to write. One that a person sees only as a terminal, which a Client holds a viewer of, is due a quarter of a second after its last sample while its screen changes, which the turning mark of an Agent does for as long as the Agent works, and like any other once it stands still: each sample costs the terminal's Host a scan of that computer's processes and a whole screen. A Client's typing in either, an Agent there that seems to have stopped working, a stream without a reading yet and an intent under way bring every turn back at once. Any other is due a second after its last sample, so its Agent state and folder reach Clients up to about a second late, and up to two seconds when an Agent's work ends without a visible idle sign, which waits for a second sample. These private parameters bound scheduling work, not end-to-end latency under arbitrary load. A successful scan with no registrations releases obsolete tracking. Target discovery and admission separately verify the retained Worker generation and Host creation/epoch/terminal identity.

At this computer's Worker the sampler owns one temporary read-only viewer at a time. It attaches, collects process and coherent live screen evidence and detaches through the existing carrier and Host validation path; it never acquires a controller, sends input, focuses a Client or acknowledges display frames. A remote node's Worker takes the whole sample as one [`Sample`](../../../crates/capability-node-protocol/README.md#sampled-observation) request, and the sampler reads its steps as the answers to its own requests. It waits for no node: each has at most one sample outstanding, and its answer, whenever it comes, is weighed at once and brings the question for the next terminal the last turn found due there. A node's terminals are therefore read as fast as its link allows, and one that does not answer holds up only its own. A late answer still counts, because the next one over the same link would be no sooner. While a known Agent and an ordinary terminal of one node are both due they take turns, and of a kind the one sampled longest ago goes first. A sample asks for the rows a terminal's earlier samples showed it needs: none without a known Agent, the text with one, and the styles as well while the last capture held a dialog told apart by style. A turn that asked for too few reads no screen, and the next asks for them. The sampler keeps the screen a terminal's last remote sample read, with its rows, and names that screen's version to the next sample when it holds every row that sample asks for; while the terminal still shows it, the Worker sends neither the frame nor its rows, and the sampler weighs the kept screen with the new process samples. The coordinator folds admitted process and optional screen facts together. This computer's required carrier completions must be consumed: cancellation stops new sampling phases, settles the in-flight response and releases the owned viewer. It never abandons a required completion or sends cleanup before the Attach outcome settles. An uncertain Detach retains one exact `PendingCleanup` and blocks new Attach attempts at that Worker, and at no other, until the viewer is confirmed Detached, the Worker answers that it has no such viewer, or the terminal is positively Disposed; later attempts only repeat idempotent cleanup for that same viewer, and a node is asked once, whose answer later turns look for. Shutdown joins this owner before Worker shutdown; a cooperative deadline failure retains the thread handle and pending ownership for the same shutdown attempt to retry. Once the producer stops, remaining cleanup is explicitly owned by Session shutdown and released only after the matching Worker/Host stop and actual Worker exit; what a remote node still owes holds back neither the final capture nor the stop. Startup rollback also stops it. Drop signals cancellation; the thread keeps only a weak Session reference between turns and performs no I/O under registry or coordinator locks. The same owner serves bounded on-demand reads between its samples: physical explain, a current directory, and the evidence of a [conditional Tab or Panel Close](terminal-tab-close.md#tab-and-panel). Each kind holds one active and one waiting request and refuses a third; a waiting read takes the sampler after at most one periodic sample, and a Close's read goes first because a person waits on it. A read at a remote node waits for the node no longer than its own window, and attaches nothing there while the node owes the end of an earlier viewer. The reads that decide what is typed into a terminal, for an [Agent's interface](agent-interface.md#keys-and-gates), a resume or an Agent start, come to this owner only for a terminal of this computer. At a remote node each is one `Sample` that its caller asks for and waits for, so that a far machine answers within the window and holds up no other terminal.

Missing targets, capacity refusal, transport failure and invalid samples preserve prior report facts, with one exception: screen evidence counts only between two process samples that name the run, so the screen goes unread while samples of a terminal fail. Once its process identity turns stale, a published run's screen fallback becomes Unknown instead of the last observation, which a turn may have outlived, and the next successful sample's screen decides it again. A later round is a fresh observation, not mutation replay. The scheduler does not authenticate provider identity, create canonical Agent Sessions or persist report state. Deterministic turn selection, transport effect traces, lifecycle/deadline tests and an isolated Windows Session without user-driven process reads establish its claims.

## Physical semantic observations

Physical Agent observations reuse the report owner for primary and child presentations. `observe`
pins presentation, Worker generation, Host epoch and Host terminal identity. Current membership and
retained physical proof must agree under Worker registry and Session gates; missing proof refuses the
read. A terminal that no Worker serves now, such as one on a machine that is disconnected or was
removed, has no current physical observation: `states` answers it with no snapshot while the other
rows stand, so it never refuses a Session's Agent lists, and `observe` refuses it. A replacement
cannot inherit an old cursor, and neither can a terminal that moved to another Host, whose history
stays under its new identity. Results include the effective report view,
independent report revision and terminal-local semantic sequence. Names do not prove interactive readiness. Explicit reports may include done/error; screen observations do not infer those outcomes.

Once the Server accepts a Close of a Panel, Tab, Tab set, Workspace or Workspace group, every
terminal it removes has no Agent: `states` answers it with no snapshot and `observe` with
not-found, although the terminal stays a member until the Close's publication lands. The CLI
`agent list`, `agent:<n>` numbering and the TUI and Desktop Agent lists all read `states`, so the
Agent leaves each of them at acceptance rather than after the Windows terminate grace. A set or
group counts every member it froze, including members it has not reached. A Close that stops, whose
outcome is unknown or that may resume gives its terminals back, as the Clients' own close display
does. A change of that set advances the report revision every Client uses to check that its reads
agree. Report resources and process facts stay untouched until membership removal.

The sequence starts at zero with unknown/no Agent and advances by checked addition only when the
effective Agent label or state changes. Message, watermark and sample-time updates alone
do not advance it. All report and process writers prepare the resource
and history before commit. History retains at most 128 changes and 64 KiB per physical resource,
counted within the existing aggregate admission. Eviction advances an explicit floor. Empty report
state with history remains until membership removal or confirmed physical replacement.

Null `afterSequence` checkpoints the current head with no changes. A cursor at the retained floor
receives every subsequent change through that head in order; a cursor below it fails with
`history-limit`, and a future cursor fails with `invalid-request`. Reads never advance the sequence
or replace lost history with sampled success. Historical state is distinct from current state.
CLI physical Agent Get is the first consumer;
wait/prompt activity gates and Client attention remain dependent consumers, not completion claims
of this boundary. Traces cover quiet updates, transients, eviction, overflow, admission rollback,
generation reset and primary/child isolation. Shared wire vectors check closed shapes and cursor
coverage. State is transient; rollback replaces the matched cohort, without checkpoint migration.

## Exact Presentation reads

`read-presentations` reads up to four ordered unique primary or child Presentation IDs under the same read policy and Session gate as primary Panel reads. `presentations-read` retains independent Workbench/report revisions and wraps each exact member’s Panel row with its Presentation ID. Shared Panel IDs are valid; unknown members fail the whole batch with `not-found`. Unbound members have null binding/report; bound members without reports have the existing unknown view. Queries reuse binding-owned resources and never borrow the primary report. Empty reads fence report revisions. Existing primary read and write semantics are unchanged; callers must correlate Presentation, Panel, binding and Workbench revision.

## Exact Presentation writes

`report-presentation` names a Panel, one primary or child Presentation, its expected binding and
the existing report payload. Under the Session gate, the membership owner first proves that the
Presentation belongs to that Panel, then requires its nonnull matching binding and retained
physical fact. Wrong owners, missing members, unbound targets and stale bindings fail before the
report transition. This reuses the binding-keyed owner, source sequence, resource admission and
physical-generation lifecycle; canonical structure and other members' reports stay unchanged.
`presentation-reported` echoes Panel, Presentation and binding plus the existing independent
revisions, disposition, change flag and view. Result byte admission still precedes commit.
Navigation permission is required, as for legacy primary-only `report`. Exact-member traces cover
isolation, replay, wrong owner/binding and unbound targets. No durable migration is introduced;
replace the matched cohort to roll out or roll back.
