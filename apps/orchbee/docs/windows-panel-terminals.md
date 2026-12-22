# Windows Panel terminal creation

`orchbee panel create-terminal [<panel>|--panel <target>|--current] [--client <id>]
[--child|--presentation <id>] [--label <label>] [--exec <path|name> --arg <value>...|--profile <selector>]
[--cwd follow|home|current|workspace|<absolute-path>] [--env NAME=VALUE] [--timeout <ms>]`
creates a terminal inside an existing Panel without splitting its geometry.
Omitted member selection binds the unbound primary and `--child` appends a fresh child, both to the
one terminal the Panel holds: a Panel with several terminals or none is refused as every Panel
target for a terminal is. `--presentation` selects an exact unbound primary or child of any
terminal in that Panel. A bound target is refused,
and a Presentation in another Panel is never selected. `--label` is child-only and names the new
child as `panel rename` names a Panel, so both Clients and `terminal list` show it; a Session that
does not list `child-terminal-label` refuses it as incompatible before anything is created. Without
it the child is named automatically. Binding an existing member preserves its labels.

An explicit Panel works without a TUI. An omitted/current Panel uses the validated caller, then
one Ready Client; `--client` selects that Client and conflicts with an explicit Panel. Targets use
the existing Panel IDs/handles. The command does not alter Client focus.

`orchbee terminal close <terminal> --confirm` closes one child terminal alone, as its Close in
Desktop or the TUI does: the CLI resolves the terminal in one snapshot and sends one `panel.close`
naming that child's Presentation, which the Server removes while the Panel, its main terminal and
its other children stay. The terminal closes even while its program runs, so `--confirm` is
required. A Panel's main terminal is refused as `main-terminal` before any request, since it closes
only with its Panel through `panel close`, and a Session that does not list `child-terminal-actions`
is refused as incompatible. A refusal with `terminal-busy`, while a close of its Panel, Tab or
Workspace ends the terminal already, is retried as `panel close` retries it.

Launch/profile are mutually exclusive. Geometry uses the existing columns/rows/cell-pixel flags.
Arguments and environment values remain literal. Existing creation configuration and cwd policies
apply: follow reads only the owning Panel primary's process cwd, never a child in place of an
unbound primary; missing runtime cwd uses the launch default. Input validation occurs before
runtime discovery. The default total deadline is 30000 ms.

The CLI resolves one canonical snapshot and sends one retained `panel.create-terminal` request,
again only after a `revision-mismatch`, by the [mutation contract](native-cli-query.md#mutations). The Server owns grants, revision/Close fences, identity allocation, launch and settlement.
`orchbee.panel.terminal-create` v1 retains Session/request/base revision, exact target, directory
provenance and the full pending or final outcome without exporting argv or environment values.
Pending means accepted, not yet started. Known physical failure/unavailability and unknown outcomes
return nonzero while retaining committed identities. Lost, invalid or mismatched post-write replies
retire the connection and report unknown; no retry or compensating close occurs. Signal cleanup
preserves the recorded outcome and produces the cancellation exit when required.

The shared creation adapter also serves layout materialization/binding. Matched native CLI/Server
binaries roll out and roll back together; no durable migration is introduced.

Executable names use the final CLI PATH and retain the resolved absolute path in receipts; see [Executable names](native-terminal-creation.md#executable-names).
