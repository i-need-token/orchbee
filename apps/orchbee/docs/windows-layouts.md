# Windows reusable layouts

The native CLI owns portable layout export and composition of canonical Workbench membership,
Client view state and read-only terminal facts.

## Export

`layout export [--tab <target> | --panel <target> | --current | --workspace <target>] [--client <id>]
[--timeout <milliseconds>] [--format text|json]` emits `orchbee.layout.export` v2 JSON in either
format on success; failures follow the requested format. The default total timeout is 30,000 ms.
Ctrl+C exits 130 and releases owned temporary viewers and the admitted session.

An explicit Tab/Panel without `--client` reads canonical shared structure without a TUI.
Its source has `scope:shared`, null `clientId`/`viewRevision`, and null maximized-state and focus observations.
With `--client` or an omitted target, select the explicit, caller-matched or sole Ready Client; its source uses `scope:client`.
A missing, ambiguous or unready Client fails. Ratios always come from the shared tree. The
maximized state and focused Panel are those the Client's view reports when its focused Area of
Tabs shows the exported Tab; otherwise `maximized` is false and `focusedPanelId` null. Export never
asks a Client for its layout, so a Desktop window serves it as a TUI does. An omitted target uses the validated caller Panel or
selected Client Panel. Explicit targets ignore caller metadata. Tab targets admit ID, suffix or
unique label; Panel targets admit ID or suffix. Exporting a Panel exports its containing Tab.
Export never activates a Tab, changes focus, resizes a Host or acquires terminal control.
A Panel holds a terminal, a file or a page. A view without a file, such as changes or a search
editor, lives only in editor state an export never writes, so a Tab with one is refused with
`denied` and reason `content-unsupported` before any read.

A Tab export's result contains `layout:{workspaceId,terminalContextId,tabId,maximized,focusedPanelId,root}`.
The Workspace ID is required. Splits contain `type:split`, `direction:right|down`, `ratio`,
`first` and `second`. A Panel holding a terminal contains `type:panel`, descriptive `panelId`, `primary`
and ordered `children`, as in v1. A Panel holding a file or a page contains `type:panel`, `panelId` and
`content`: a file is `kind:file` with its `path`, `machine` and `label`; a page is `kind:web` with
its `machine` and its `url` without query and fragment, null for a blank page. A Temporary page
exports as a blank page. No browser profile, login, debug token, opener, title, editor state
or unsaved text is exported. Members contain descriptive `presentationId`, fallback `name`, required-nullable
manual `label`, `cwd` and `command`, plus `start` and empty `env`. Bound members carry available cwd
and immutable explicit command argv; unavailable cwd and default-shell command are null. Unbound members have `start:false`
and cause neither terminal reads nor a later default-shell launch. No environment values are exported.

`--workspace` exports a whole Workspace from shared structure without a Client (`scope:shared`;
it conflicts with `--client`). Its result is `workspace:{workspaceId,root,floating}`: `root` is the
docked Area tree, whose splits match the Panel splits and whose leaves are `type:tabs`, with the
descriptive `terminalContextId` and every Tab as `{tabId,label,root}` (a manual label, else null),
or `type:file-bar` with its nullable `areaId`. `floating` holds the Workspace's floating window, one
more `type:tabs`, or nothing. A Workspace the Server keeps on the implicit
layout exports one Area of Tabs beside the File Bar on its right at even shares. Every Tab is
checked before any terminal read.

At most 24 Panels, 16 levels including the root and 16 children per Panel are admitted in each Tab,
and 1 MiB in all.
Split IDs are unique and every bound primary/child must match the captured tree. Runtime facts
are joined by exact Presentation identity and binding. Unknown launch facts or unavailable runtime
observations fail without partial success. The source contains Session/revision and, for Client export, the Client/view
revision used for preflight, not a later publication revision. Sequential cwd samples are not an
atomic process snapshot. A final canonical revision check rejects interleaved membership changes.

## Apply

`layout apply (--file <path> | --stdin) [--tab <target> --confirm | --workspace <target> [--confirm]] [--label <label>] [--client <id>] [--focus | --no-focus]
[--timeout <milliseconds>] [--format text|json]` creates a new Tab, replaces the selected Tab, or with
`--workspace --confirm` [replaces a Workspace's whole layout](#workspace-replacement).
An omitted destination opens the new Tab in the caller's Area of Tabs, else in the selected
Client's focused one. Apply opens a layout's terminals, files and pages: a file by its path,
machine and label, whose view a window names as opening it from the File Bar would; a page at its
exported address, or blank, on its machine in the Default profile; the page of ports and processes on
its category; and the usage page. A Session that does not list `workbench-areas` for files,
`workbench-web-pages` for web pages, `workbench-local-pages` for a page that shows a file,
`workbench-processes` for the page of ports and processes or `workbench-usage` for the usage page is
refused with `incompatible` and `content-unsupported` before any effect, and the Session refuses
pages as `content.web.open` does, with `url-invalid`, `agent-pages-disabled` or `resource-limit`. Replacement requires confirmation; exported
IDs never select a destination or reuse processes. Explicit destinations without `--client` or
`--focus` run headlessly (v1), including confirmed replacement. Ratios use the shared Server CAS.
An omitted destination, `--client` or `--focus` requires a Ready Client (v1). Default focus is false;
replacing that selected Client's active Tab selects the new Tab. Explicit label wins;
otherwise the old custom Tab label is retained or numbering remains automatic.

Acquire the entire file or inherited noninteractive stdin before effects, with optional UTF-8 BOM
and the export bounds. Accept v1 and v2 native export envelopes, descriptions containing root or bare
nodes. Native envelopes require all fields and exact shapes of their version; other versions return
`layout-version-unsupported` and other shapes `invalid-layout`, both typed layout-input errors. No migration occurs.
A v2 Workspace layout replaces a Workspace and nothing else takes one; the other pairings of layout and destination
are refused with `invalid-usage` and `layout-scope-mismatch` before any effect. A Panel
`rightClick` of `orchbee` or `panel`, written by earlier builds, is accepted and ignored. Flat `type:panel` templates describe one starting primary with numeric fallback names;
layout identity fields use camelCase. Structured members preserve their fallback names, labels and start intent.
Description IDs and focus and maximized state remain descriptive; new layouts start unmaximized. Mixing flat launch
fields with structured members, duplicate/unknown fields and malformed nested children is invalid.
A non-starting member cannot supply cwd, command or nonempty env. Ratios are finite and clamped
to 0.1..0.9. Validate every cwd, literal argv and environment overlay and resolve every intended
program before creation, without evaluating shell syntax. Environment values never enter receipts.
A member cwd resolves in the host's path grammar: the Windows drive grammar, or on macOS the POSIX
grammar with `~` from `HOME` and relative paths from the caller's directory. A bare program name
searches the member's `PATH` overlay or the caller's `PATH`, at most 256 absolute entries: Windows
matches the overlay name in any case and adds `.exe` to a name without an extension; macOS matches
`PATH` exactly and takes the first executable regular file. A name with a slash follows the
caller's directory.

First create the complete unbound tree with one `tab.create-layout` transaction. Labels and ordered
members are present immediately. Then bind only starting members through
exact `panel.create-terminal` commands, primary before children. Missing root cwd follows the
replaced Tab's remembered focused primary with a TUI, the focused one with a Desktop window that
shows that Tab, or its first primary otherwise; without a replaced Tab it follows the caller's
primary in the destination Area, else the selected Client's focused primary there, else the default.
A split primary follows its source primary's cwd or inherited directory; children follow their
primary or the same inherited directory. An unbound primary never borrows a child's runtime.
Explicit cwd wins. Every intended member must reach Started before readiness and old-Tab Close.

One workflow retains every request and known effect within one total deadline; only a Windows stdin
pipe reader's start moves that deadline, and its recovery reserve, later by the start's length. A binding receipt
permits only that exact unbound-to-bound change in the owned tree, plus the launch failure the
Server records on that binding in its next revision when the launch fails; that member reports
`launch-failed`, and recovery still closes the owned Tab. No concurrent topology or label edit is
adopted. The original replacement target is also fenced. Both fences take what the Session records
without anyone editing the layout: the view a window names for a file placed by its path, and the
address and title a page reports as it loads. A step the Server refuses only because the Session
moved on applied nothing and goes again at a fresh revision, as does an observation the Session
outran, until the deadline: every such refusal means another change took its turn, and windows and
pages keep reporting while a layout loads. Apply exact split identities and
ratios, then verify readiness. Required focus is acknowledged before old-Tab Close, which the Server
refuses with `content-unsaved` while a window holds unsaved changes to a file of the old Tab and
with `page-unsaved` while a page of it asks before it is left. Close acceptance
is not completion: observe retained Closed status and, when a Client is selected, its publication before success. Final
observation rechecks topology, labels, member order/start intent, ratios, and each file's path,
machine and label and each page's machine.

Before readiness, definite failure may close only the exact unchanged owned Tab. Concurrent edits
or unknown outcomes preserve resources and explicit incomplete receipts. Recovery uses a reserved
part of the original timeout. Once ready, focus/Close/final-observation failure preserves the new
layout. The old tree remains usable until its Close is submitted; accepted or unknown Close is
never called rolled back. Ctrl+C finishes bounded known recovery and preserves uncertain effects.

The result is `orchbee.layout.apply` v1: completed/incomplete, stage, old/new Tab IDs, up to 448
bounded effect receipts, recovery, structured final layout and failure, under the native 8 MiB
output ceiling. A Workspace replacement names `workspaceId`, `newTabIds` in the layout's order and the
final `workspace` in place of the Tab IDs and `layout`, with up to 8192 effect receipts. The final
export still has its own 1 MiB limit; exceeding it leaves an incomplete
post-ready receipt with the new Tab and effects preserved. Layout effects record only
action, Session, request, base revision and validated outcome, never launch arguments or environment.
The catalog describes the export v2 and apply v1 documents and the layout-apply failure v1.
Headless v1 records null source Client identity and retains each shared ratio CAS effect separately. Text diagnostics
remain localized. Group/pin roundtrip and complete saved-focus restoration remain separate work.

### Workspace replacement

`--workspace <target> --confirm` takes a v2 Workspace layout and replaces everything the Workspace
holds: its Areas, its floating window and every Tab. It runs headlessly and refuses `--label`,
`--client` and `--focus`, which speak of one Tab. Besides the export bounds in each Tab, at most 256
Areas, 256 Tabs in an Area and 16 Area levels are admitted, and Areas a Workspace cannot hold, as a
second floating window or a floating File Bar, are `invalid-layout`. Before any effect, a Session that does not list `workbench-areas` is refused with
`incompatible` and `workspace-template-unsupported`, and a command run in a terminal of that
Workspace, which the replacement would end, with `invalid-usage` and `own-workspace`.

The phases run in this order:

1. `replace` sends one `workspace.replace-layout` without leave confirmation. A refusal changes
   nothing: `content-unsaved` or `page-unsaved` while a file or page there would lose unsaved work,
   `terminal-busy` while something else closes or replaces the Workspace or a terminal there is
   still starting, or a page reason above. An accepted one is
   followed as a Workspace Close to its retained Closed status, whose revision is the commit point:
   the old terminals have ended and the whole new layout stands with every member unbound.
2. `ratio` sets the shared split ratios that are not half, Tab by Tab in the layout's order.
3. `launch` starts the starting members one at a time under the directory rules above, where a Tab's
   first Panel without a cwd starts in the Workspace's own directory. A member that definitely did not
   start (`launch-failed`, `launch-unavailable`) leaves the others their turn, and the first such
   failure then ends the workflow.
4. `ready` and `observation` confirm every started member and compare a Workspace export at one
   revision with the layout: its Areas with their shares and sides, its Tabs and labels, and in each
   Tab what the final observation above rechecks.

The fences and the repeated stale step are those above, over the workflow's own new Tabs; what else
the Session changes never stops it. Nothing is taken back, since the commit ended the old layout: a
failure, an unknown outcome, the deadline or Ctrl+C after acceptance answers an incomplete receipt
with `recovery` `preserved`, and an accepted replacement finishes on the Server without the command.
One whose Close did not finish answers `close-incomplete`, and `operation resume` continues it.

## Ownership and evidence

The pure template/projector owns shape, bounds, member intent and identity-free reconstruction.
The Server owns canonical membership and launches; the Client owns view observations. The CLI
adapter owns exact binding joins, submission that never replays a request, ownership fences,
cancellation and cleanup.
Shared ratios persist in the current version 1 checkpoint and catalog; no dependency is introduced. Mixed releases require a matched private cohort.

Headless export, topology reads, ratio changes, pair swaps and apply reuse existing Server transitions; no virtual viewport, new canonical mutation or hidden
Client registration is introduced.

Server shares and persists split ratios. Export records the current nominal ratios; apply uses the same canonical mutation path. Each window retains its own focus, maximized state and control. See the [shared ratio contract](../../orchbee-server/docs/shared-split-ratios.md) for compatibility.

Each known shared-ratio receipt advances the workflow-owned Tab copy by exactly that identified ratio change. The next Server read still fences the complete new and replaced Tabs, including every other ratio, label, binding and ordered identity. Unknown results do not widen or refresh ownership; no concurrent edit is adopted as part of the workflow.
