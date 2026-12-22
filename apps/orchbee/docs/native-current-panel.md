# Native current Panel queries

## Authority and scope

This reference owns Windows target selection and process lifetime for `panel current` and
`panel process-info`. [Native CLI queries](native-cli-query.md) owns their result projections;
[Windows Client control](windows-client-control.md) owns Client records and routing failures.
The existing caller resolver owns Terminal/Worker identity validation. These commands observe an
existing Session; they never activate it or change selection, input, geometry, or control authority.

## Target model

The grammar produces exactly one of `Current`, `Panel(target)`, or `Client(id)`:

| Input                                                            | Resolution                                                                                                    |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `<panel-id-or-handle>`                                           | Resolve against the snapshot, ignoring caller environment and without reading Clients.                        |
| `--client <id>` with omitted target or `--current`               | Select that current Client, ignoring caller environment.                                                      |
| Omitted target or `--current`, with both caller variables absent | Require exactly one current Client.                                                                           |
| Omitted target or `--current`, with caller metadata present      | Validate both `ORCHBEE_TERMINAL_ID` and `ORCHBEE_WORKER_ID`, then resolve the caller's Panel in the snapshot. |

In a command Codex runs, its conversation goes before the caller variables, present or absent, as
[commands of Codex](native-cli-query.md#commands-of-codex) defines.

Explicit Panel and Client selectors conflict. Partial, malformed, or stale caller metadata never
falls back to Client selection. Multiple Clients are ambiguous; a missing or stale explicit Client
fails. `panel current` accepts Ready or Busy observations (history reading is Busy);
`process-info` retains Ready-only selection. The selected Panel must still belong to the reported
Context and Tab in the snapshot. Missing or changed membership fails with
`client-panel-unavailable`; the query never follows that Panel into another location implicitly.
A selected Panel that holds only files fails as `not-found` with `reason: "panel-without-terminal"`
before the member read. A Client that reports no member of a Panel holding a terminal, such as while
it shows one of the Panel's files, fails with `client-terminal-unavailable`, whatever the cause.

The snapshot and Client record are successive observations. `panel current` pins the
selected Client's selection and current member before joining Agent, terminal, report,
metadata and viewport observations for that member. It never reselects a Client or redirects to a new
Panel. Before publication, the canonical revision must still match and the Client must still show
the same selection and member token, or the same terminal in a Desktop window. The Client's view
revision is not fenced: it also steps when an unrelated commit refreshes the Client. A Client read
refused only as stale or busy is addressed again at the Client's current view revision, at most
eight times in all, while a changed selection fails as `client-changed`. A Client read answered at a
later Workbench revision fails as `workbench-changed`, like the canonical check. A move away and
back therefore passes only when it leaves the member token unchanged. These fences do not make
Host/process/scroll observations atomic; each retains its own provenance.

Explicit/caller `panel current` reads remain headless: they receive resolved-member Agent membership, terminal
title, directory and process observations, but no inferred Client focus. `scroll` is null with
`scrollObservation.state: no-client`. Unique/explicit Client reads include focus, its observed
live/history scroll or explicit unavailable/pending state, and read-operation provenance.
`process-info` reads the exact caller/Client member as defined below; explicit Panel targets use
the primary. Optional OS facts are not guaranteed to remain current after sampling.

## Lifetime and failures

One absolute five-second deadline covers discovery, cancellable admission/snapshot, optional
Client list, enrichment, and final revision checks. Client listing retains its two-second
exchange limit. One interrupt owner supplies the wake handle to every cancellable read; there
is no second admission, renewed budget or replay. Pending cancellation is settled before output
(exit 130); deadline expiry yields exit 7. Terminal/process unavailability remains explicit data
in enriched queries; protocol, permission or transport failures produce no partial success.

Session ownership follows `prepare → admit/snapshot → resolve → enrich/read → fence → drop → emit`.
Read-only Agent-attention, Presentation and viewport operations may create bounded Client operation receipts;
they do not acknowledge attention, focus, scroll, resize or send terminal input. Each Host viewer
detaches on outcome; retiring the admitted connection is the cleanup fallback. A partial reply
that times out retires the connection, while actual EOF remains transport loss.

Routing refusals retain `orchbee.cli.failure.client-control` v1. Enrichment uses the existing
Workbench-query failures, including `client-changed` and `workbench-changed`, without partial
results. Generic current-stage failures retain the exact `current-panel` stage. Windows success
uses `orchbee.panel.current` v1, with canonical Panel structure and an explicit `currentPresentation`.
All supported platforms use this version and these members; unsupported enrichment is explicitly `{kind:"unsupported"}`.
`orchbee.panel.process-info` remains v1. The offline catalog lists the current documents and command paths.

## Refinement and evidence

The invocation owner enforces the target sum type and selector exclusions. The caller owner
validates environment identity; the pure Client selection owner validates availability, readiness,
and snapshot membership. Windows query composition owns the deadline, signal owner, one session,
and result emission. The Workbench-query collector owns shared enrichment and final consistency
checks. Existing process-query code owns Viewer cleanup and Host decoding.

Actual Windows PowerShell 5.1/7 and two ConPTY Clients exercise selection and unchanged focus; a
partial reply plus Ctrl+C exercises cancellation and peer teardown.

The passive Presentation read extends the matched private wire cohort; no dependency, durable state,
or migration changes. Existing non-Windows
query behavior remains unchanged; `--client` is Windows-only. Consumers of Windows current v1
must accept the v1 enrichment contract. Rollout and rollback replace the CLI executable within
the existing cohort; they do not migrate saved data.

## Exact current Presentation for process information

Windows `panel process-info` resolves an explicit Panel to the primary terminal of the one
terminal it holds, refusing a Panel with several terminals or none as every Panel target for a
terminal does. With caller
metadata it retains the exact validated terminal, including a child Presentation. With a Client
it passively reads `Presentation { panelId }` before querying the Host: the Workbench Client owns
the selected Presentation, binding, attachment generation and pane incarnation. Missing local
membership is unavailable, never a fallback to the primary. Existing process-info v1 already
identifies the exact terminal and Presentation and remains closed.

A Desktop window refuses the `Presentation` read. Its `workspace-view` read names the terminal each
Panel of a shown Tab shows, and the snapshot at the same revision gives that terminal's binding. Both
commands take the terminal from there and read it again before publication: the window must still
select the same Panel and name the same terminal, while an attachment change is not seen. A Session
or window without that read keeps the window's refusal, published as `client-refused` with its
`clientReason`.

The workflow is snapshot → exact member read → Host process read/viewer cleanup → canonical
revision fence → exact member read. Both Client reads require the original selection under the
same fence as `panel current`; their Presentation ID, binding, attachment generation and
incarnation must agree. Viewport updates alone do not invalidate process information. Canonical
change, Client selection change or detach/reattach fails before publication.
Explicit/caller reads also fence canonical membership. All phases share the existing session,
five-second absolute deadline and cancellation owner; reads send no input or focus request.

The passive DTO is bounded to 4 KiB and has a required nullable `presentation` field. A bound
member contains its exact installed viewport observation; an absent member does not manufacture
viewport facts. Native projection validates canonical owner and binding before exporting the
existing local generation token. Server retains only a bounded operation receipt. The private
matched cohort rolls out together and rolls back with source; no durable migration is required.
Client control receipt v1 admits this new intent.

The following enrichment uses this same member identity; [Report
writes](windows-panel-agent-reports.md#exact-member-targets) select an explicit member separately.

## Current member enrichment

`panel current` v1 resolves one canonical Presentation before joining observations.
Explicit Panel targets choose their primary (including an unbound primary), caller metadata
chooses that exact bound terminal, and Client targets use the passive exact-member read.
`currentPresentation` identifies this member, its canonical label/override/binding and origin
(`primary`, `caller`, `client` with local attachment generation/incarnation,
`client-unbound` with selection generation, or `client-view` for the terminal a Desktop window's view
names, whose `scrollObservation` is `unsupported`). Canonical `primaryPresentation` and
`childPresentations` retain their actual structure. Panel Get/List retain their existing primary
semantics.

Current Agent membership, terminal title/directory/runtime, reports, metadata and Client scroll
all use the same resolved member. Exact report reads validate Presentation ID, owning Panel and
binding against the initial snapshot; missing or mismatched rows fail. Metadata/report revisions
are independently fenced with the existing empty global reads, whose empty rows name no primary
and whose revision owners are shared with exact-member reads. Aggregate limits and the overlapping
read/fence order remain unchanged. Headless reads do not infer Client focus or scroll.

A Client member read brackets the joins and final canonical-revision check. Both receipts require
the original Client selection; local member tokens must agree, while viewport updates and
view-revision steps alone are allowed. Both operation IDs are retained in query provenance, which
lists none for a Desktop window's view. Missing member, canonical change, reattachment or selection
change yields no partial result. This uses one admitted session, the original five-second deadline,
and existing signal/viewer cleanup owners. It does not claim atomic Host/process/Agent observations,
and creates no input or focus effects.

No new dependency or durable migration is required; the unbound wire alternative is described below.
Roll out the updated native CLI with its existing matched cohort, and roll back by source. [Report
writes](windows-panel-agent-reports.md#exact-member-targets) select an explicit member separately.

## Unbound current member

A stable selected empty Presentation is a real Client-local member. Its passive wire selection is
`{presentationId, selectionGeneration}`; the nonzero decimal generation is the existing selected
anchor, not a fabricated attachment. Bound selections keep their existing binding, attachment,
incarnation and viewport shape. Null still means no local member. Only Ready or stable
SelectedWithoutAttachment may export empty identities; a pending Switch target is not an observation.
The Client checks exact canonical Panel/member membership and absence of binding before answering.

Windows current v1 uses `source: {kind: "client-unbound", selectionGeneration}` with `binding:
null`. Both member reads must retain the same kind, ID and generation, alongside existing canonical
and Client view fences. Exact report/metadata/Agent joins retain the empty member, scroll is
not-attached, and no physical terminal is queried. Client process-info fails with the existing
missing-terminal result; it never borrows a bound sibling. This extends the matched private cohort
and public current v1/control v1; source rollback needs no data migration.
