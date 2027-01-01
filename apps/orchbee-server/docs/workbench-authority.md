# Native Workbench authority

The [restart checkpoint contract](workbench-checkpoint.md) owns retained configuration and fresh
authority reconstruction; it does not by itself enable disk persistence or resume terminal processes.

## Close authority and local integration

[Canonical terminal Tab Close](terminal-tab-close.md) owns known Host disposal and exact target cleanup before removal, reserved revision/ledger/Resume capacity, and publication rebased over current membership. Other canonical writes may proceed during cleanup. Removing the last Tab leaves its Workspace empty; closing the last Workspace leaves an empty Workbench. New execution requires explicit Workspace/Tab creation.

The Server library implements the retained authority and continuation core below. Session, exact
controller/Worker cleanup and the process-lifetime maintenance owner compose it with the local
Close/Read/Resume endpoints. Deterministic and Linux protocol-client process tests cover credits,
retained controls, current-snapshot removal, and idle reservation release while live Client
connections hold every controller slot. Native confirmation and membership/Empty runtime have
separate Linux TUI process evidence in the Close record; these Server checks alone do not
establish them. Installed-cohort convergence remains unfinished.

## Close authority runtime refinement

The accepted implementation cut retains each primary Close in the existing command ledger as one
`CloseRecord`. It owns the immutable command, fixed acknowledgment, complete Workspace member and
validated Worker generation/Host identity/fence, attempt generation, one last accepted Resume
receipt and reserved serialized charge. Aliases retain only their own command and the primary's
fixed acknowledgment. The nested `CloseContinuation` exclusively owns phase, the terminal's own
attempt and step numbers, attempt deadline, submitted steps, query spacing, acknowledged signal/grace facts, bounded inventory walk and the
prepared/admitted outstanding step seal. Service code carries only transient tokens and scheduling
mechanisms; it does not retain another mutable Close status or generation.
Effect-free binding lookup includes closed tombstones and fences new target effects. That Boolean
is not exact cleanup authority: cleanup additionally compares the retained Worker generation,
complete Host identity and binding fence. Original launch/Start replay keeps its existing precedence.

Close admission checks lifecycle authority, exact retained replay/conflict, retirement, ledger
entry capacity, Session/base/context and the applicable strict or tree membership. Session validates
composition before target resolution. A visible existing primary is joined before any fresh runtime lookup, including an
Unknown or disposed primary whose Worker is now unavailable. A new primary requires exact runtime
association and all reservations before joint acceptance. Close replay remains readable after
retirement; ordinary commands keep their existing retirement-first preflight. Status reads and
Resume use the retained primary, including closed tombstones, without ordinary ledger insertion.
The inline Resume cell replaces only its last accepted fingerprint/response after generation,
resumability, outstanding-step, exact dependency and checked deadline preparation succeed.

Credit is derived by scanning non-Closed primary records in the ledger, bounded by 4096 entries;
there is no second mutable credit counter. Every actual ordinary revision advance, including
bootstrap, Create and Move, checks `r + 1 + c <= u64::MAX`; a primary checks the same inequality
without advancing revision. No-ops and terminal-result settlement spend no credit. Primary storage
reserves the maximum encoded command/acknowledgment, status/tombstone and Resume request/response
charge, covering maximum decimal generation/revision and every bounded classification. Tombstones
retain that charge. These byte limits do not establish allocation, panic or crash atomicity.

After known Dispose and exact local cleanup, a borrowed publication plan validates the complete
retained target against current applicable membership and prepares the current projection, encoded
delta/full-snapshot fallback and final Closed revision/status. For an aggregate tree Close it
captures the ordered `exact_removed_members` and exposes the before/after membership to Session's
disjoint slot-only retarget preparation.
Both plans commit under the same Session gate with no further fallible work. Dropping preparation
leaves membership and credit unchanged; failure retains disposed classification and permits only
the remaining cleanup/publication. The continuation preserves outstanding receipts across expiry,
and explicit Resume preserves signal, grace and query facts.

Authority tests own concrete ledger/encoded bounds, alias/replay precedence, maximum revision and
generation, receipt replacement, preparation rollback and current-snapshot removal. Continuation
tests own clock/step/query boundaries and exact receipt settlement. Session and process tests must
establish the joint association, cleanup and actual carrier/Host cuts before Close delivery is
claimed. `cargo test -p orchbee-server --lib --locked` runs these authority/continuation tests;
`cargo clippy -p orchbee-server --lib --locked -- -D warnings` checks the library implementation.
These focused checks do not replace the root gate or the owning cross-process evidence.
No separate Close workflow TLA model is retained.

## Accepted Panel Split and aggregate Tab Close refinement

`panel.split` is the first accepted tree mutation. Workbench validates the exact context, Tab and
leaf Panel, refuses `resource-limit` when the resulting tree passes its depth or node bound, and
commits the source leaf, new leaf, split orientation, two slot identities and presentation identity
before dispatching the second terminal launch. The
Server and Session retain all leaf bindings as one exact tree membership; a missing or unknown leaf
outcome quarantines the pending operation and cannot publish a partial tree.

Aggregate Close captures a Tab's ordered bound membership, disposes and cleans each target, and publishes only after all proofs are known. Leaf-scoped `panel.close` removes that leaf and collapses its parent Split; a sole leaf closes the Tab. What an open Close [holds back](terminal-tab-close.md#overlapping-closes) answers the transient `terminal-busy`, after normal grant/replay/revision/context checks, and everything else proceeds. Publication re-proves the captured scope against current membership. Native membership recovery attaches a surviving leaf or retains a retryable unavailable state; protocol/deadline failure follows the existing retirement rules. Provisional TUI split, close and move shortcuts use this authority.

## Accepted Panel relocation model

`panel.relocate` moves a complete Panel into another Tab, a new Tab in an existing Workspace, a new Tab of its own Workspace's [floating window](#floating-window), or a new Workspace with nullable Project membership. Workbench owns topology; Client view authority owns zoom and focus, and canonical split ratios retain their existing owner. Relocation never launches, stops or rebinds a terminal and never deletes a directory or Git tree.

The source tuple and expected revision are exact. Existing destination forms retain their
source-context default. An explicit destination context enables cross-context moves, and an
optional target Panel selects the graft leaf; absence retains the existing root-graft contract.
A new Workspace specifies nullable Project membership, an optional Directory from the Session pool and labels. A new `primaryDirectoryPath` alternatively creates a Directory in that same commit. It is mutually exclusive with an existing directory ID. The local service probes the path through the current Worker, rechecks its generation and requires directory-association authority; the proven Worker must own the retained source terminal. Missing proof, capacity or path failure cannot publish topology. A created Directory adds one allocated identity and `transfer.createdDirectoryId`. Only new structural and directory identities are allocated. A moved leaf retains its Panel, Presentation, binding,
custom label, including every ordered child Presentation. Unbound-member lifecycle
remains separately tracked.

| Guard or transition                                                               | Observable result                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing source/destination, foreign directory, stale revision or exhausted bounds | Refuse before any topology or identity allocation is published.                                                                                                           |
| Destination is the source Tab                                                     | Existing typed same-Tab refusal; the CLI workflow owns the no-op projection.                                                                                              |
| Source has another leaf                                                           | Detach the leaf and collapse its parent Split.                                                                                                                            |
| Source has only that leaf                                                         | Remove the source Tab with a group only it held, without disposing its terminal.                                                                                          |
| Move to another Workspace leaves no Tab in any Area of Tabs of the source's       | Remove that Workspace, its contexts and its display-order entry; keep Project/directories and all bindings.                                                               |
| Move empties an Area of Tabs                                                      | The Area goes with its context on commit; a Workspace keeps its last docked Area of Tabs, even empty.                                                                     |
| Same-context move                                                                 | Retain the context; a new Tab may replace the removed last Tab at the collection bound.                                                                                   |
| Existing target Tab                                                               | Graft at the requested leaf or root with a fresh Split and two slots; enforce depth and resulting node bounds.                                                            |
| New Tab or Workspace                                                              | Append the new Tab, or place it at its `index` as [a content's new Tab](#content-move) is placed; append a new Workspace to explicit display order, preserving ownership. |
| Floating window                                                                   | Add the new Tab at the end of the Workspace's [floating window](#floating-window), which opens where there is none.                                                       |
| Lifecycle operation overlaps source/destination or a moved pending terminal       | Transient terminal-busy; no retained success or partial move.                                                                                                             |

One cloned candidate is validated and encoded before ledger admission. One commit publishes the snapshot, identity high-water and exact result. Replay returns that result; conflict and publication failure cannot allocate another move. Transfer facts identify the destination Context and removed/created Tab/Workspace identities. The Session-wide binding multiset is conserved under the shared commit gate.

Public Windows integration must additionally resolve the selected Client's target leaf, enforce
zoom/no-op behavior and apply requested ratio/focus through that Client. These are separately
acknowledged phases; a later failure preserves the known topology commit. Structural tests cover
the decision table, conservation, replay and bounded exchange; shared wire fixtures cover both
language bindings. Real multi-Client Windows movement, shell survival, refresh and restart are
required for complete user acceptance. Generic semantic events remain a separate event contract.

## Floating window

A Workspace has at most one floating window: one floating Area of Tabs beside its docked Areas. Whatever a command floats, a Panel, a content, a Tab, a Tab group, a new file or page, joins it as Tabs at its end; only where the Workspace has none does the window open, as a new Terminal Context of the source's Workspace, which first gives a Workspace without a layout the one it shows. What stands in the window already is `area-unavailable` as its own destination, except a content alone in its Tab, which answers `unchanged`. The File Bar always docks.

A layout template, or a checkpoint of a development build, may still hold several floating Areas or a floating File Bar. As either is read, the Tabs of the later floating Areas join the oldest one, in order and with their Tab groups, and the File Bar docks along the layout's edge on its side.

## Area merge

`area.merge` moves every Tab of an Area of Tabs, docked or floating, in order and with its Tab groups, to the end of another Area of Tabs of the same Workspace in one commit. Its pinned Tabs join the end of the target's pinned ones, and the emptied source goes as the candidate settles. An unknown context is refused `terminal-context-unavailable`; a target that is the source or belongs to another Workspace, `area-unavailable`; the Workspace's last docked Area of Tabs into a floating one, `last-docked-area`; a target that would exceed its Tab, group or node bound, `resource-limit`. After those refusals, an open Close of the Workspace, or a terminal still settling in the source, answers `terminal-busy`; a closing Tab moves with the others. Terminals keep their bindings and keep running.

## Area relocation

`area.relocate` moves one Area of a Workspace, an Area of Tabs or the File Bar, in one commit; no Tab, Panel or terminal changes. An unknown Workspace is refused `workspace-unavailable`, an unknown context `terminal-context-unavailable`, and an Area of another Workspace `area-unavailable`.

| Destination  | Result                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edge`       | Docks the Area beside the docked Area `target`, or along the layout's edge without one, taking half of that place; a docked Area leaves its place first, the other side of its split taking the split's. A target that is not docked, the Area itself, or a move that leaves the split tree arranged as it was is `area-unavailable`. |
| `split-edge` | Docks the Area in the same way beside all that the split `splitId` holds. A split the layout does not hold, or no longer once a docked Area has left it, is `split-unavailable`.                                                                                                                                                      |
| `float`      | Takes a docked Area of Tabs out of the split tree: its Tabs join the Workspace's [floating window](#floating-window), or it becomes that window where there is none. The Workspace's last docked Area of Tabs is `last-docked-area`; the File Bar and the floating window are `area-unavailable`.                                     |
| `layout`     | Docks the floating window as an Area of Tabs right of the docked Areas, left of a File Bar at the right edge, taking a third of their width. A docked Area and the File Bar are `area-unavailable`.                                                                                                                                   |

A Workspace without a layout first takes the four identities of the one it shows, and a docked placement takes three more, its split's and two slots'. A tree past its depth bound is `resource-limit`. After the refusals, an open Workspace Close answers `terminal-busy`. As the candidate settles, an emptied docked Area that a put-back Area joins goes, and the Workspace's `terminalContextId` follows its first docked Area of Tabs; `area-relocated` carries only the revision.

`area.set-split-ratio` sets the share of the first of the two Areas a split of a Workspace's layout divides, as `layout.set-split-ratio` does for Panels: an unknown Workspace is `workspace-unavailable`, a split the layout lacks `split-unavailable`, and a `previousRatio` the split no longer has `revision-mismatch`; the share it already has answers `unchanged`. No Close fences it, since no Close captures a layout.

## Tab relocation

`tab.relocate` moves one Tab, or one Tab group with every Tab it holds, out of an Area of Tabs in one commit; the Tabs keep their identities, Panels and bindings. The source and destination resolve before anything else: an unknown context is refused `terminal-context-unavailable`, Tab `tab-unavailable`, and a group the source lacks or that holds no Tab `tab-group-unavailable`. An `area` destination is another Area of Tabs of any Workspace, and the source itself is `area-unavailable`. A `new-area` destination docks a new Area of Tabs of the source's Workspace beside a docked Area of it, or along the layout's edge without a target; a target that does not dock there is `area-unavailable`, and so is every Tab of a docked Area moved beside that Area, or along the edge of a tree that holds only it. A `float` destination is the [floating window](#floating-window) of the source's Workspace; a Tab of that window is `area-unavailable` there.

A single Tab leaves its group, and the group goes when no other Tab holds it; a moved group keeps its identity, name and color. In an existing Area the Tabs stand at `index`, a boundary among its Tabs, else a pinned Tab at the end of the pinned ones and unpinned Tabs at the end. An `index` past its Tabs is `tab-unavailable`; one that would put a pinned Tab after an unpinned one, an unpinned one among the pinned ones, or anything inside a group is `tab-move-order-conflict`. Tabs past the target's Tab, group or node bound, a Workspace already at its Area bound, or a tree past its depth bound are `resource-limit`. Tabs that reach another Workspace keep running where they run and keep their machine for new Panels, naming it wherever it differs from the new Workspace's; a move that leaves no Tab in any Area of Tabs of the source's Workspace removes that Workspace as a relocation does.

A new docked Area takes four identities, its Terminal Context, its split and two slots, after the four a Workspace without a layout takes for the one it shows; it splits the target's place, or the whole tree's, at even shares. A floating window that opens takes its identities less the Tab's. After the refusals, an open Close of the source or the destination Workspace, or a terminal still settling in a moved Tab or in a source Area the move empties, answers `terminal-busy`; a closing Tab moves as any other does. `tab-relocated` names the Area and the Tab, for a group its first, where it now sits; an emptied source Area goes as the candidate settles.

## Content move

`content.move` moves a Panel's content, named by its full path, in one commit. Its terminals keep their bindings and keep running where they run, naming their machine wherever that differs from a new Workspace's; a file content keeps its machine. The source and destination resolve before anything else: an unknown context is refused `terminal-context-unavailable`, Tab `tab-unavailable`, Panel `panel-unavailable`, and a content the source Panel does not hold `content-unavailable`. A candidate past a Tab, depth, node or Area bound is `resource-limit`. No destination puts a content into an existing Panel, since a Panel holds one content.

| Destination | Result                                                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `split`     | A new Panel with a fresh Split and two slots, beside `targetPanelId` or the whole Tab; a content beside its own Panel, or beside the whole Tab that Panel fills, is `unchanged`. |
| `new-tab`   | A new Tab under `label` or an automatic one, at `index` or else at the end of the context.                                                                                       |
| `float`     | A new Tab with one Panel at the end of the [floating window](#floating-window) of the source's Workspace.                                                                        |

Identities are allocated as four for a split, two for a new Tab, and for a floating window that opens its own plus one for its Panel. The Panel the move empties closes, collapsing its parent split, then an emptied Tab, then an emptied floating Area as the candidate settles; a move to another Workspace that leaves no Tab in any Area of Tabs of the source's removes that Workspace as a relocation does. After the refusals, an open Close of the source Panel or its Tab, of the Tab a `split` destination names, or of the source's or the destination's Workspace, and a terminal still settling in the source Panel or in that Tab, answer `terminal-busy`. `content-moved` names the Panel the content now sits in.

The `index` of a `new-tab` destination, of `content.move` or of `panel.relocate`, is a boundary among the Area's Tabs before the move that counts a source Tab the move closes, as `tab.move-index` counts its own Tab. Placed there, the unpinned new Tab joins the group of the Tab it follows, as `tab.create`'s `after-tab` placement does; without an `index` it goes at the end in no group. An `index` past the Area's Tabs is `tab-unavailable`, and one before a pinned Tab the move leaves is `tab-move-order-conflict`; both resolve with the destination, before any fence.

## File contents

`content.file.open` opens a file content of a Workspace in one commit. The Workspace must exist, else `workspace-unavailable`. A file content of that Workspace on the same machine with equal editor text is the same view: the first one in the order of the Workspace's Areas, Tabs and Panels is named in `file-content-opened` with `existing: true`, at the current revision, and nothing opens, whatever the destination. Otherwise the file opens, in a Tab of its own with one Panel unless it splits one. A `new-tab` destination resolves its Terminal Context (`terminal-context-unavailable`), which must be an Area of Tabs of that Workspace (`area-unavailable`), and places the new Tab at its `index` as [a content's new Tab](#content-move) is placed, else at the end; the file content, its Panel and its Tab take three identities. A `split` destination opens it in a new Panel on the `direction` side of a Panel instead, in that Panel's Tab: the Tab and the Panel must be in the Area named (`tab-unavailable`, `panel-unavailable`), and the content, its Panel, the two slots and the split take five identities. A `float` destination opens it as a Tab at the end of the Workspace's [floating window](#floating-window), which takes the same three, or its own identities plus two where it opens. After the refusals, an open Close of the destination Area of Tabs, or for `float` of the Workspace, answers `terminal-busy`, as does, for `split`, a Close or a terminal still settling over that Tab.

`content.file.update` changes the `label`, `path` and `editor` text it names on the file content `contentId`, wherever it sits. A terminal content or an identity no content holds is `content-unavailable`, and an update that leaves the file content as it stands is `unchanged`. Neither command reads or touches a file: the File Bar's editors own what the text means.

## Unsaved file contents

A Client's view may list the file contents whose text it holds unsaved changes for. The Client view
registry keeps the list in that Client's record, from a Client whose handshake answer lists
`workbench-areas` only, and mirrors it into a holder the authority reads; the list goes when the
view does. While any Client lists a file content, no request removes it, whoever sends it, and each
request refuses before any effect:

| Request                                                                                                                               | Answer                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `content.close` of the file content, `panel.close` without `presentationId`, `tab.close`, `workspace.close` and their `if-idle` forms | `content-unsaved`, retained as any rejection is |
| `workspace.replace-layout`                                                                                                            | `content-unsaved`, retained as any rejection is |
| A Tab set close, a Workspace group close, or a Worktree removal, at its Start or a removal's Resume                                   | That operation's `busy`                         |

A close checks the scope it admits: a Panel close the Panel's content, a Tab close every Panel of
the Tab, a Workspace close or layout replacement every Area of Tabs of the Workspace. Closing a child terminal goes ahead,
as do moves and `content.file.update`. An open Close of [something wider](terminal-tab-close.md#overlapping-closes)
answers `terminal-busy` first, and a request that joins an open Close goes ahead. A member close an
operation submits later meets the same refusal, which the operation reports as it reports any
refused member. A Client without `workbench-areas` reads `content-unsaved` as `terminal-busy`.

## Clients without Areas

A Client whose handshake answer does not list `workbench-areas` reads each Workspace's first Area of Tabs alone, without its `layout`, and only the Panels holding a terminal. A Panel holding a file leaves its split, and a Tab left without a Panel leaves its Terminal Context with any Tab group only it held. Its snapshot reads answer that projection. Beside each publication the journal keeps the one such a Client reads: the changes between its projections of the previous and the committed snapshot, else its projection of the committed snapshot. While neither snapshot holds a layout or a Panel holding a file, both Clients read the same publication, and a commit that changes only what such a Client cannot read reaches it as a delta without changes.

Its event subscriptions read the one Session event journal with one cursor. While either side of a commit holds what such a Client cannot read, the journal keeps the commit's events twice, once for each kind of Client, unless both lists match: such a Client reads the events between its projections of the two sides. Of the events published outside commits it reads only those whose Panel, Presentation, Tab or Terminal Context its projection of the committed snapshot keeps, and a subscription source it cannot read is `not-found`.

Such a Client's `tab.close`, `panel.close` without `presentationId`, `workspace.close` and their `if-idle` forms, a Tab set close, a Workspace group close and a Worktree removal are answered with their own busy form, `terminal-busy` or `busy`, when they would close a floating Area of Tabs or a file content: it closes those from a Client that shows them. The check reads the snapshot just before the request runs.

## Clients without web pages

A Client whose handshake answer lists `workbench-areas` but not `workbench-web-pages` reads the Session without its browser profiles and web pages: a Panel holding a page leaves its split, a Tab left without a Panel leaves its Area of Tabs with any Tab group only it held, and an Area of Tabs left without a Tab leaves its Workspace's layout as an emptied one does. A Client without `workbench-areas` reads that projection as [Clients without Areas](#clients-without-areas) states. The journal keeps such a Client's publications and events beside the others, by the same rules, and its closes, `content.close` included, are refused alike when they would close a page.

Such a Client's [web page commands](../../../schemas/workbench/README.md#web-page-commands), Peeks and [page requests](../../../schemas/workbench/README.md#web-page-registry-operations-and-page-host) are answered `denied`, and a command answer it reads with a page rejection reason, such as `page-unsaved`, reaches it as `unavailable: terminal-busy`. Its closes never run a page's leave check, since one that would close a page is refused before it runs. The Server settles a Peek aimed at such a Client as `rejected: unsupported` at Submit, before delivery, and a Peek operation such a Client reads is `not-found`.

## Clients without local pages

A Client whose handshake answer lists `workbench-web-pages` but not `workbench-local-pages` reads the Session without the pages that show a file of their machine, dropped as [web pages](#clients-without-web-pages) are for a Client that reads none. A page goes to a file and back while it stays the same content, so such a Client sees it leave the layout and come back. Its closes that would close such a page are refused alike, its commands and page operations that name a file are `denied`, and a page host without the capability is handed no navigation to one: the operation ends `unavailable`. A Client that reads no web pages reads none of these either.

## Clients without the page of ports and processes

A Client whose handshake answer lists `workbench-areas` but not `workbench-processes` reads the Session without its pages of ports and processes, dropped as [web pages](#clients-without-web-pages) are for a Client that cannot read those; one that lists neither reads it without both. Its closes that would close such a page are refused alike, and its page commands and `workbench.processes` are `denied`.

## Clients without the usage page

A Client whose handshake answer lists `workbench-areas` but not `workbench-usage` reads the Session without its usage pages, dropped as [web pages](#clients-without-web-pages) are. Its closes that would close such a page are refused alike, and `content.usage.open` and `workbench.usage` are `denied`.

A Client can lack any of these kinds and read the others. The journal keeps a publication for each set of kinds a Client may lack, of those the Session holds a page of, so a kind nobody opened costs a commit nothing. A Client that reads web pages keeps the leave checks of those its commands unload, whichever other kinds it lacks.

## Page of ports and processes

`content.processes.open` shows the page of a Workspace on the category it names. A Workspace has at most one: the page is a view of the whole Session that sorts by its Workspace, so a second beside it would show the same. The one there is stays where the person put it and only turns, answered with `existing: true`, or at the current revision when it stands on that category already. Without one it opens as a Tab of its own at the end of the [floating window](#floating-window), where a new page stands in nobody's way and from which it is dragged anywhere. A Workspace that is gone is `workspace-unavailable`, and an open Close of the floating window `terminal-busy`. The page takes three identities, and a floating window that opens its own below them.

`content.processes.update` turns the page `contentId`; an identity no such page holds is `content-unavailable`, and one that shows the category is `unchanged`. The command changes nothing but the layout: what the page lists is no part of the snapshot, and [Ports and processes](ports-and-processes.md) owns it.

## Usage page

`content.usage.open` shows the usage page of a Workspace by the same rules: at most one, which stays where the person put it, and without one a Tab of its own at the end of the floating window. The page has nothing to turn, so an open of the one there is answers at the current revision. What it shows is no part of the snapshot: a window asks for it with [`workbench.usage`](../../../schemas/workbench/README.md#session-usage-reads), which the Server passes to one machine's [`orchbee-files`](../README.md#file-bar).

## Web pages

`content.web.open` opens a page of a Workspace in one commit, with one Panel. Its address is a file's or an absolute `http` or `https` one, by its type, and the latter must name a host a page can load: an empty host, one holding anything but letters, digits, hyphens, dots and underscores outside an IPv6 address's brackets, or a port past 65535 is `url-invalid`, and so is a file for a page on another machine than the Session's, since Desktop shows the files of its own computer alone. The Workspace must exist, else `workspace-unavailable`; an `adopt` that names no Peek page the page host registered and has not ended is `content-unavailable`, and any other page past the 1,024 the registry lists, Peek pages included, is `resource-limit`; and the profile of any page but an adopted one resolves before the destination: a named profile the catalog does not list or is deleting, or a Temporary instance no page uses, is `profile-unavailable`. The destination resolves its Terminal Context (`terminal-context-unavailable`), which must be an Area of Tabs of that Workspace (`area-unavailable`), for `beside` the caller's Tab (`tab-unavailable`) and Panel (`panel-unavailable`), and for `split` the Tab and Panel it names alike.

| Destination              | Result                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new-tab`                | A new Tab placed as [a content's new Tab](#content-move) is, in the background: `new-tab`.                                                                                                                                                                                                                                                                                                                      |
| `split`                  | A new Panel on the side `direction` of the named Panel, at even shares: `split`. A Tab past its Panel or split bound is `resource-limit`.                                                                                                                                                                                                                                                                       |
| `float`                  | A new Tab at the end of the Workspace's [floating window](#floating-window), which opens where there is none: `float`.                                                                                                                                                                                                                                                                                          |
| `beside` a docked Area   | The nearest left-right split that holds the caller's Area on its left decides, past the splits that hold it on their right, above or below, and nothing above it counts: a new Tab at the end of the first Area of Tabs of its right side in reading order, in the background (`new-tab`); else, when that side holds only the File Bar or no such split exists, a new Area right of the caller's (`new-area`). |
| `beside` a floating Area | A split right of the caller's Panel while no left-right split holds that Panel on its left (`split`), else a new Tab right after the caller's Tab in the float (`new-tab`).                                                                                                                                                                                                                                     |

The page and its Panel take two identities; a new Tab takes one more, a split three, a new Area five after the four a layout the Workspace lacks takes, a floating window that opens its own, and a new Temporary instance one. An adopted Peek page keeps its identity, the title it showed, the machine it runs on and the profile it uses, its Temporary instance included, whatever the request names, and leaves the Peek pages in the same commit.

When the new Area or the split passes a bound, of Areas, depth, Panel nodes or Areas of Tabs, the page opens in a new Tab right after the caller's Tab instead, past its pinned Tabs, with `fallback` `area-limit` or `split-limit`; past a bound even then, the command is `resource-limit`. Before anything opens in an existing Area of Tabs, a page of that Area with the same `url`, machine and profile is named in `web-content-opened` with `existing: true`, at the current revision, and nothing opens; a blank page, a new Temporary instance or an adopted Peek page is never one. After that, an open Close of the Area the page joins, a Close or settling terminal over the Tab a split divides, or for a new Area or float an open Close of the Workspace or the caller's Area, answers `terminal-busy`. An opener is kept as sent: it may close while the page stays.

`content.web.set-machine` and `content.web.set-profile` change the page `contentId` wherever it sits, the profile resolving as an open's does; a terminal or file content, or an identity no content holds, is `content-unavailable`, and a change that leaves the page as it stands is `unchanged`. Each answers `web-content-updated`; a change of a Peek page, which no Workspace holds, leaves the layout as it is and takes the next revision all the same, so a repeat of the command never runs again. Both first run the leave check of the page, as the [page registry](#page-registry) does for every command that unloads pages. `content.web.update` is the page host's report of what a page of the layout shows, not a ledger request, and commits at the rate its [command](../../../schemas/workbench/README.md#web-page-commands) states. It describes the page rather than what a window saw, so it is never `revision-mismatch`; another Session is `session-mismatch`, and a Peek page, whose page host reports it with `update-peek`, or an identity no page of the layout holds, is `content-unavailable`.

The browser profile catalog keeps each named profile `listed` or `deleting`. `browser-profile.create` refuses a name the catalog holds in any case, a deleting profile's included, as `profile-name-taken`, and a full catalog as `resource-limit`; the new profile takes one identity. Deletion takes two requests:

| Profile    | `browser-profile.delete`                                             | `browser-profile.delete-complete`                     |
| ---------- | -------------------------------------------------------------------- | ----------------------------------------------------- |
| Not listed | `profile-unavailable`                                                | `profile-unavailable`                                 |
| `listed`   | `profile-in-use` while a page uses it, else it becomes `deleting`    | `profile-unavailable`                                 |
| `deleting` | `browser-profile-deleting` at the current revision, changing nothing | `profile-in-use` while a page uses it, else it leaves |

A page uses a profile from any Workspace. Only the Session's page host sends `content.web.update` and `browser-profile.delete-complete`; from any other connection, and while no page host attaches, they are `denied`.

The registry and an operation that only looks at a page need read permission, an operation that acts on a page needs navigation permission, and only a Client connection with both may host the Session's pages, never the Session API. A drained Server keeps serving the reads and the page host's answers, unloads and detach, which settle what it already handed out, and refuses the rest. The registry and a page host's `attach` open State streams; a page operation runs once and never becomes a stream, since each evaluation would run it on the page again. `attach` is answered only on its stream, which the page host holds while it attaches, and elsewhere is `unavailable`.

While the Session setting `agents.web_pages` is off, a page request from a connection on which no window publishes its view, so through the Session API, is refused once its permission holds: `content.web.open`, `content.web.set-machine` and `content.web.set-profile` as `rejected: agent-pages-disabled` at the current revision without a ledger entry, a Peek as `rejected: agent-pages-disabled` at Submit, and `workbench.pages` and `workbench.page-operation` as `failed: agent-pages-disabled`. Closing and moving pages, the profile catalog and layout reads stay open, since none of them reads what a page holds. The Desktop and the TUI publish their views on the connection they send commands on, so a person's own pages are never refused.

## Page registry

The Server's page registry lists the pages of the layout and the Peek pages, reading them again after each commit with the profiles being deleted, and holds what the page host reports and the page operations it runs. Its states and events are explicit, and the caller gives it the time, the live pages, the Agent switch and whether a Desktop process runs, so [its tests](../src/page_registry/tests.rs) replay each harmful order of instance changes, host losses, Session switches and the switch. The page host's inbox changes when a profile starts or ends deleting and when the switch turns, which every connection's wait for a setting change brings to the registry at once.

One page host attaches at a time: another `attach` while it does is `busy`, the page host's own stream asking again reads its inbox, and the stream that left last is `not-attached`. The page host leaves with `detach`, when its attach stream closes or when its connection ends, and its Peek pages end with it; the next page host registers them again. `desktop` is `running` while a page host attaches or a Desktop window publishes its view; after a page host left for `session-switched`, `elsewhere` while the Desktop main process it named in `attach` still runs, known by its process ID and start time so a later process reusing the ID never counts, and asked again every 5 seconds; else `not-running`. A page's `state` is the one its page host reported for the machine and profile it loads with now: `placed` while a Desktop runs without such a report, and `waiting-for-desktop` otherwise. A page shows its operator while an operation of its runs and for 3 seconds after: for a `caller`, the label the terminal's Agent reports, else the terminal's name, on one line and cut to 128 bytes; `external` for a caller no Tab holds or none.

Each page runs one operation at a time, in the order they came; the others wait within their timeouts, at most 256 in all, past which an operation is `unavailable`. An operation waits for a page host to attach while a Desktop window shows the Session, and is handed over with what remains of its timeout; the page host loads a page that has not loaded. Without a Desktop it is `desktop-not-running` or `desktop-elsewhere` at once. A page that leaves ends what waits for it as `content-unavailable`, and an operation that acts and was handed over as `outcome-unknown`. One second past its timeout, an operation the page host has not answered is `timed-out` when it only looks at the page and `outcome-unknown` when it acts. When the page host leaves or the page loads as a new instance, on another machine or with another profile, an operation that acts and was handed over is `outcome-unknown`, and one that only looks runs again for the next page host or instance. Turning the Agent switch off ends every operation through the Session API as `agent-pages-disabled`, and a drain lets the operations the Server already took run to their answers. An operation whose Client leaves first is withdrawn: when its stream or its connection closes, which a connection without multiplexing, reading nothing else until the answer, sees within a quarter second. Each Server names the operations it hands over apart from an earlier Server's, so a late answer never ends another operation.

The registry also runs the leave checks of the [commands that unload pages](../../../schemas/workbench/README.md#web-page-commands), which [their tests](../src/page_registry/leave/tests.rs) replay in their harmful orders. Such a command meets its leave gate under the Session gate of its admission, where its scope's loaded pages that no running command unloaded, less those known to ask when a window's connection confirmed leaving them, must be checked first; while any remain, it changes nothing and its answer waits, asked again as its checks advance. An `if-idle` form meets the gate once its terminals are proven quiet, and `content.close-if-idle` before it closes anything. The page host is handed one page's `unload` at a time for each command and for each page, at most 64 at once, and has 10 seconds from when it was handed over to answer. Once every page passed, the command meets the gate again at the revision current then, so a page that loaded meanwhile is checked as well; the Client's revision is checked only when the command arrives. A page a running command unloaded passes another command's check and stays unloaded until the last such command ends; unless that one committed, the page host is handed its `reload` while the page still loads as the same instance, as it is when the page of a check that ended unloads late. An admitted Tab set Close, Workspace group Close or Worktree removal counts as committed, so a page the operation then keeps is loaded again by the page host itself. A refusal, a drain, or the command's stream or connection closing ends its checks; a page host that leaves ends them as passed, since its pages leave with it. The closes the Server makes itself, for a Worktree removal it admitted or a terminal that exited, meet no gate.

## Accepted Workspace ordering model

Users reorder a Session-wide Workspace list without moving Projects, directories, terminal contexts,
or running terminals. Navigation retains identity-sorted membership and an optional complete
`workspaceOrder` permutation; absent/empty means the global Workspace identity order. Historical
checkpoint migration materializes the former Project traversal as an explicit permutation. Display
order remains independent of optional Project membership and supports a block spanning groups.

| Decision                                                                       | Result                                                                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Indexed source missing, or original insertion boundary exceeds Workspace count | Reject before mutation.                                                                     |
| Source S, original insertion boundary N                                        | Destination is N - 1 when S < N, otherwise N; S and S + 1 are no-ops.                       |
| Empty block, duplicate/missing source or missing target                        | Reject the whole block.                                                                     |
| Before-target belongs to the block                                             | Reject; no partial reorder.                                                                 |
| Valid block and optional before-target                                         | Remove all source IDs, insert them in caller order before the target or at the end.         |
| Effective order unchanged                                                      | Retain Unchanged without revision, identity allocation or a redundant ordering field.       |
| Effective order changed                                                        | Publish the complete permutation and one revision through the existing pure command commit. |

The existing mutation grant, Session/revision checks, request replay/conflict and bounded ledger own
admission and publication; a lost result does not authorize replay under a fresh identity. Every
fallible permutation/projection preparation precedes the authoritative commit. Reordering leaves
Workspace/Project membership, Directory references, terminal bindings, worktree associations and
Client-local selected IDs unchanged. New Workspace creation appends to an explicit order; Close
removes the committed closed ID. Checkpoint capture/restore retains and validates ordering.

Moves use original insertion boundaries, caller-ordered noncontiguous blocks, atomic validation and preserved logical selection. The Windows CLI exposes
`workspace move <target> --insert-index N`; block moves come from GUI and TUI Clients. All of them
use this shared order, including filtered-list subsequences.
Generic moved/reordered event delivery belongs to the separate event-stream owner and remains an
explicit integration obligation; an ordering receipt is not event-delivery evidence.

Evidence obligations are shared Rust/TypeScript permutation and delta conformance; cross-Project
indexed/block/no-op/invalid/replay/stale cases; create/close/checkpoint continuation; bounded full
Workspace capacity; per-Client selection preservation; and real Windows list/TUI/terminal survival
and restart. Focused evidence does not establish full parity, Desktop UI behavior or other platform
delivery. There are no process, Git or filesystem effects in the ordering commit itself.

## Accepted canonical Tab move model

### Insertion boundary extension

`tab.move-index` carries exact `terminalContextId`, `tabId` and integer `insertIndex` in 0..256.
The existing scoped Move owner handles both strict action variants; `tab.move` retains its direction
wire unchanged. For original zero-based source position S and original Tab count L, accept N in
0..L and choose destination N - 1 when S < N, otherwise N. Boundaries S and S + 1 are no-ops;
0 moves first and L appends. No clamping or repeated relative commands are permitted. Invalid
current bounds yield retained `tab-move-index-out-of-bounds` after target/composition validation,
before no-op/revision allocation, with unchanged order and identity cursor. Exact request replay,
conflict, capacity, pending creation settlement and context-close fencing use the existing owner.
Complete records, including nested Panel trees, move intact. No Client focus,
terminal attachment, controller, Host input or Worker action belongs to this transition.

### Workspace context extension

Move resolves an exact Workspace-owned Terminal Context. Every command that names a Terminal Context resolves it in whichever Area of Tabs of its Workspace it fills, docked or floating, and takes that Workspace's machine and folder. An ungrouped Workspace has a null Project ID and the same mutation rights as a grouped Workspace. Move requires neither an accepted Directory nor a live Worker. There is no reserved context, first-terminal slot or Open reference to reconcile.

Navigation grant, retirement, retained replay/conflict, ledger capacity, Session and expected revision precede context and target lookup. Pending aggregate Close fences changed membership; an unchanged boundary move preserves revision. Candidate validation, publication and result-byte reservation complete before the one commit. Exact replay returns the original order and revision even after later writes; changed content under the same request ID conflicts. Moving Tabs preserves every Panel, Presentation, binding, naming mode and group/pinned invariant. No Worker effect is dispatched.

## Accepted multi-leaf membership model

Every Terminal Context belongs to exactly one Workspace. Membership enumerates primary and child Presentations in canonical Tab/tree order, retaining the complete Context/Tab/Panel/Presentation/Worker/Terminal tuple. An unbound primary cannot borrow a child's binding. Read-only inventory may retain unbound layout while complete-bound operations apply their own strict admission.

Split, relocation and aggregate Close preserve unrelated leaves and exact runtime identities. Close captures its scope before effects and removes it only after known disposal and exact cleanup; publication rebases over unrelated committed writes. A last-Tab removal leaves an empty Workspace. A Workspace whose floating Area of Tabs still holds a Tab is not empty: it keeps its last docked Area of Tabs even without a Tab, takes no primary Directory, and its Close, idle check, machine change and Agent list cover every one of its Areas of Tabs. Removing the last Workspace leaves a valid empty Workbench. Neither transition creates a terminal.

Pending creation settlement stays tied to its original operation token, including after another Tab is moved or closed. Exact replay and stale/foreign settlement checks must preserve the original terminal result. The retained authority, service and process tests exercise these interleavings using real Workspace owners.

## Scope and ownership

The native Server owns one canonical Workbench per Session. Projects hold organization metadata; Workspaces and Directories belong to the Session. Navigation stores global identity-sorted registries plus exact optional display-order permutations. Each Workspace owns the Context of each of its Areas of Tabs, docked or floating; its `terminalContextId` names its first docked one. It may have a null Project or primary Directory. Zero Workspaces/Contexts is valid. Every Context must have an owner; old ownerless navigation is rejected. Counts, paths, identity uniqueness and references are validated before publication.

The projection store is a private implementation component of this authority. It has no public
whole-snapshot mutation entry; only this authority may advance it. Every candidate settles its Areas
before the store validates it: an Area of Tabs whose Terminal Context holds no Tab goes with that
context, a floating one from the floating Areas and a docked one from the split tree, where the
other side of its split takes the split's place. A Workspace keeps one docked Area of Tabs, even
empty: the last one, or the first while every docked one is empty. The Workspace's
`terminalContextId` then names its first docked Area of Tabs, and a layout that shows what its
Workspace shows without one, the first Area of Tabs with the File Bar on its right at even shares
and nothing floating, reverts to none. No command removes an emptied Area itself. Every committed
publication is
retained in a bounded 64-entry journal served through `workbench.publication.read` under the same
read grant, so baseline-holding Clients fast-forward with ordered publications. Push subscriptions
and complete Client Workbench integration remain unfinished.

The language-neutral request/result authority is
[the Workbench contract](../../../schemas/workbench/README.md). Workbench uses its own OBWP carrier
on the same admitted local connection; OBCS remains the terminal-only contract. Same-user OBLC
admission precedes either protocol. The Server then selects an explicit Session-scoped Workbench grant.
Development composition grants snapshot and publication reading plus the pure Workbench
operations;
`tab.create` also requires the explicit terminal-create grant. Directory association requires navigation
and its independent directory-association grant, and so does `workspace.set-machine`, which commits
a primary Directory; `panel.set-machine` requires navigation, terminal creation and terminal
lifecycle, since it starts one terminal and stops another. A `panel.set-machine` or
`panel.set-machine-if-idle` to the machine the terminal already runs on is `unchanged`, except to
`local` for a terminal the serving Worker's Terminal Hosts show running on a Host older than the
Server: the terminal service asks those Hosts, at most for one second, only when the change would
otherwise be unchanged, and the authority then admits the change as a restart in place, which the
commit re-checks against the binding it replaces and which starts
[the program a restart would](workbench-checkpoint.md#terminal-programs), or the default one. For externally submitted OBWP reads and commands, the
authority checks that grant before any state read or ledger lookup. Read-only and denied policies
remain representable. An absent or wrong-Session grant returns typed denied without state, revision,
identity or ledger disclosure; a grant never comes from wire input. Clients submit semantic operations and expected revisions;
they cannot supply new product identities, replace the shared document, or publish Client deltas.

## Navigation model

`panel.rename` adds exact context/Tab/leaf-primary Presentation overrides to the pure metadata owner.
It renames the Panel's terminal, refused `panel-unavailable` for a Panel holding a file.
Its [Panel label contract](../../orchbee/docs/native-panel-labels.md) keeps the creation fallback
immutable and defines bounded normalized set/clear, no-op and projection semantics.
[Panel label authority tests][panel-label-tests] exercise normalization, set/clear, replay,
missing targets, authorization and capacity while preserving the binding and fallback.

| Field              | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem            | Independent admitted Clients must modify and observe one shared navigation structure without lost updates or duplicate logical effects.                                                                                                                                                                                                                                                                                                                               |
| Inputs             | A strict snapshot or publication read intent, or a strict command with request identity, exact Session, expected revision, and an admitted pure action. Creation and Tab labels preserve their exact nonempty text, bounded to 512 Unicode code points; Panel overrides normalize bounded nullable updates as defined above. A Tab rename fingerprint includes its context, Tab, label, and base revision.                                                            |
| Data               | Active or retired authority, one validated Snapshot, a Server-owned non-reusing identity cursor, and a bounded request/result ledger. The initial revision is zero and the Workspace Terminal Context is empty. The adapter obtains a nonzero Session identity from operating-system randomness. The cursor never reuses navigation aggregate identities; unrelated Terminal/operation identity domains retain their existing owners.                                 |
| Outputs            | Read returns correlated available { snapshot }, denied {}, or unavailable { reason }. Publication read returns current { revision }, published { publications }, denied {}, or unavailable { reason }. Command returns its typed navigation commit, unchanged, rejected, denied, or unavailable. Created identities appear only in their corresponding success variants.                                                                                              |
| Invariants         | Only Server commits shared structure. Every context belongs to exactly one Workspace, as one of its Areas of Tabs. Rejection preserves structure, revision and allocation state. A changed candidate advances exactly one revision. An equal fixed-name rename preserves revision. Tab rename changes only its target `Tab.label` and `Tab.automaticLabel`; non-target labels and every other projection fact remain exact. One request identity cannot commit twice. |
| Decisions          | Authorization precedes retired-state and ledger inspection. Active exact replay precedes expected-revision checks. Changed content under a retained request identity is a conflict. A rejected command has no structural effect. An unexpected internal invariant failure retires the authority atomically; every later authorized read or command, including replay, is unavailable.                                                                                 |
| Model              | A deterministic serialized transition over the complete candidate; network, clock, filesystem, randomness and process effects stay in adapters.                                                                                                                                                                                                                                                                                                                       |
| Dependencies       | Existing Workbench snapshot validation and bounds, strict OBWP framing, and the admitted local Session. No Worker or Host is required for these navigation operations.                                                                                                                                                                                                                                                                                                |
| Ownership          | The authority owns snapshot/cursor/ledger together. The service owns initialization and serialization of calls. The application-session adapter owns protocol selection and bounded response delivery after the lock is released.                                                                                                                                                                                                                                     |
| Verification       | Schema-authored Rust/TypeScript conformance, deterministic stateful command traces with reduction and a real two-Client Server-process witness cover navigation and replay behavior.                                                                                                                                                                                                                                                                                  |
| Correctness limits | Deterministic tests cover concrete labels, identity encoding and JSON; generated traces and process schedules are finite. The Linux process cohort requires its native prerequisites. This transition group alone does not establish persistence, transport retry, restart identity or complete Client integration.                                                                                                                                                   |

| Action                   | Guard                                                                                         | Committed result                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| project.create           | Label and projection capacity accepted                                                        | One new Project with no Workspace; a named one already present is unchanged      |
| project.rename           | Exact Project exists                                                                          | Its label changes; equal text is unchanged                                       |
| workspace.create         | Optional Project exists and context capacity accepted                                         | One new Workspace and its one empty Terminal Context                             |
| workspace.rename         | Exact Workspace exists                                                                        | Its label changes and automatic naming clears; equal fixed text is unchanged     |
| workspace.set-project    | Exact Workspace and optional destination Project exist; changed membership has no Close fence | Change only nullable Project membership; equal membership is unchanged           |
| workspace.create-project | Exact Workspace exists; no Close fence; label and capacity accepted                           | Atomically create a Project and move that Workspace into it                      |
| project.dissolve         | Exact Project exists; its members have no Close fence                                         | Remove the Project and ungroup its Workspaces, preserving execution resources    |
| tab.rename               | Exact context contains the exact Tab                                                          | Its Tab label changes and automatic naming clears; equal fixed text is unchanged |
| panel.rename             | Exact context/Tab contains the Panel                                                          | Primary override changes or clears; equal normalized value is unchanged          |

A new Project's identity is derived from the cursor and the Session identity above every Project,
unless `project.create` names the identity another Session's Project has
([Project identities](workbench-checkpoint.md#project-identities)).

Only Panel override updates normalize whitespace. No optimistic Client commit, automatic conflict retry, focus change or terminal
effect accompanies these operations. Reading does not occupy a command-ledger entry.

## Commit and replay

Authorization linearizes at the Server policy check, before any state read or ledger lookup.
Read linearizes at snapshot cloning under the same commit gate used by writes. A changed command
linearizes at the atomic snapshot/cursor/ledger commit; a settled rejection or unchanged command
linearizes at ledger insertion. Same-identity equal and conflicting races follow that same gate.

For an authorized valid command, the owner first resolves exact replay or request-identity conflict. A new
command is evaluated against the current Session and revision. It stages the complete candidate,
identity cursor, typed result and ledger entry before committing any of them. Candidate validation,
encoding, and projection publication preflight precede ledger-byte reservation. `CommitPlan` retains
an optional `PreparedProjectionAdvance`; after reservation, commit performs only `commit_prepared`
and cursor/ledger moves, with no recoverable check after the first mutation. An invalid or
unpublishable candidate cannot consume an identity or ledger capacity. The transport writes the correlated response after releasing state ownership.
Losing that response never rolls back the committed state.

Decision precedence is authorization, retired state, retained replay/conflict, ledger room, Session,
expected revision, exact target context and then target member, equal-rename no-op, collection capacity, identity allocation,
changed revision, and encoded candidate capacity. An equal rename is unchanged at `u64::MAX`.
Workspace creation preflights both identities together. Finally, canonical ledger byte accounting
must admit the staged request/result before any new settlement; byte exhaustion overrides that
prospective outcome with unavailable and leaves all state unchanged. This last check also covers
prospective rejections and no-ops. Existing replay is never subject to either capacity check.

The service serializes retirement under the same gate as reads and writes. A failed initialization
random source leaves only Workbench unavailable; unrelated terminal admission and execution remain
available. No retired authority automatically resets or accepts new work in this process.

Replay equality compares validated semantic command values, independent of JSON whitespace,
key order and equivalent escapes. Duplicate JSON keys are protocol failures before typed admission.
The ledger retains settled well-formed requests, including rejections and unchanged results.
Reusing an identity with different content does not replace its existing record. The limits are
4,096 retained request identities and 8 MiB of combined canonical request/result JSON. These are
serialized accounting bounds, not an exact heap-size claim. A new request takes the room it needs
from the longest settled ones, so a Session never refuses work because of its own history. A request
still in flight never gives way: a creation until its terminal answered, and a Close until it ended
and every terminal binding it proves ended has [retired](../README.md#terminal-binding-retirement).
Only when those alone leave no room is new work unavailable, without effects.

A replay whose record gave way is judged as a new request, and no effect happens twice. Every effect
advanced the revision past the one its request named, so its replay is `revision-mismatch`; a
request that had none is answered again. Two rules cover the effects outside that check.
`panel.update-agent-draft` and `panel.start-agent-draft` also commit against an earlier revision, so
they are `revision-mismatch` once a request naming the same revision or a later one gave way. A
Close that joined an open one took no revision, and its replay joins the same Close again, which at
most renews it as any other Close of that target does.

This ledger and Session identity are process-local until the persistence/recovery integration is
implemented. A disconnected Client does not destroy the Session, and a replacement Client may
reconcile an exact request in the same Session process. This does not authorize blind input replay or
cross-restart request replay. A new Session identity rejects requests addressed to the former Session.

| Condition                                                                      | Result                                                                                                     |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Missing or wrong-Session grant, or a mutation under a read-only grant          | denied; no current revision or state is disclosed                                                          |
| Command addresses another Session                                              | rejected: session-mismatch                                                                                 |
| Expected revision differs                                                      | rejected: revision-mismatch                                                                                |
| Project missing                                                                | rejected: project-unavailable                                                                              |
| Workspace missing or unavailable for the addressed operation                   | rejected: workspace-unavailable                                                                            |
| Terminal Context missing                                                       | rejected: terminal-context-unavailable                                                                     |
| Tab missing from the named Terminal Context                                    | rejected: tab-unavailable                                                                                  |
| Retained identity with different semantic command content                      | rejected: request-identity-conflict                                                                        |
| Project, Workspace, Area, Tab, tree or encoded snapshot bound exceeded         | rejected: resource-limit                                                                                   |
| Navigation identity cursor or changed revision cannot advance                  | rejected: identity-exhausted or revision-exhausted                                                         |
| Requests in flight alone leave a new one no room in the ledger                 | unavailable: request-ledger-full                                                                           |
| Service retired or unexpected internal candidate/serialization invariant fails | unavailable: service-unavailable; the service retires rather than representing a bug as a client rejection |

## Launch Profile catalog

The authority also owns one ephemeral, per-Session Launch Profile catalog: private Server state that
names reusable custom-executable launch selections for `tab.create` and `panel.split`. The catalog
is memory-only and dies with the Session process; it never enters the public snapshot, so a
navigation commit cannot observe or mutate it and `deny_unknown_fields` fences old readers from
new shapes entirely.

| Field        | Contract                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem      | Admitted Clients must list, resolve, create and delete named custom-executable selections and consume them at terminal creation without a second catalog writer or a persisted registry.                                                                                                                                                                                                                              |
| Inputs       | A strict `workbench.launch-profile-catalog.read` intent with request identity and an optional selector, or a strict `launch-profile.create`/`launch-profile.delete` command. A selector is opaque 1–512-byte text; a name shares the label envelope; a selection is the closed launch contract.                                                                                                                       |
| Data         | A bounded entry vector (64 entries, 256 KiB serialized aggregate), a private monotonically increasing catalog revision, and the same request/result ledger the navigation group uses. Profiles mint opaque ids `<sessionHex>:<counterHex>` from the Session identity and the existing Server identity cursor.                                                                                                         |
| Outputs      | Read returns catalog { entries }, profile { entry }, not-found, ambiguous { candidateIds }, denied, or unavailable. Commands return launch-profile-created/deleted { revision, catalogRevision, profileId }, the journaled selector resolutions launch-profile-unavailable and launch-profile-ambiguous { candidateIds }, plus the ordinary rejected/denied/unavailable set.                                          |
| Invariants   | Only Server commits catalog state. A committed create/delete advances the Workbench revision and the private catalog revision together, atomically with projection, ledger and retained-request updates. An exact profile-id match resolves before any name lookup; otherwise zero name matches is not-found, one is found, and more than one is ambiguous with the bounded id list captured at that same resolution. |
| Decisions    | Reads carry the same site-identity grant semantics as snapshot reads and never enter the command ledger. Selector failures journal like every other settled outcome, so an identical request replays the same answer. Byte-capacity and revision-exhaustion rejections precede any catalog mutation. A dead Session's ids embed that Session identity and can never alias a different Session's entries.              |
| Model        | The same deterministic serialized transition: candidate state is staged under the commit gate, and no recoverable check follows the first mutation.                                                                                                                                                                                                                                                                   |
| Ownership    | The authority owns catalog entries, the private catalog revision and minting. The service owns policy mapping (reads under the read grant, mutations under navigation) and call serialization. Terminal creation consumes a resolved `LaunchProfileUse` — never the selector text — so the Worker launch payload still carries only executable and arguments.                                                         |
| Verification | Authority stateful tests covering id-first/cardinality resolution, replay and conflict, count and serialized bounds, revision exhaustion with zero mutation, and cross-Session id non-aliasing; coordinator tests covering prepare-time freeze and provenance publication.                                                                                                                                            |

`tab.create` and `panel.split` accept either the existing explicit `launch` selection or a `profile`
selector, never both — the wire shape rejects the combination at parse and at serialize. A `profile`
selector resolves inside command admission under the same coordinator lock that owns the catalog:
the resolved selection and a `{profileId, catalogRevision}` provenance pair are frozen before the
asynchronous Worker gap, so a profile deleted after dispatch still launches its captured payload and
the terminal's launch read still publishes its provenance. Resolution failures settle as journaled
typed outcomes, and the ambiguity payload carries only candidate ids, captured at that resolution —
never executable text from another resolution.

## Evidence and refinement

| Claim                                                                                             | Required witness                                                                               | Bounds                                                                        |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| One commit for competing expected revisions                                                       | [Authority traces][authority-tests] and [two-Client process race][authority-process]           | Controlled competing requests; serialized in-process authority                |
| Reads observe one committed state; denied calls reveal none                                       | [Publication history and grant tests][authority-tests]                                         | Read linearizes at cloning under the commit gate                              |
| Retirement fences subsequent reads, writes and replay                                             | [Authorization/retirement tests][authority-tests]                                              | Process-local retirement, no recovery claim                                   |
| A slow snapshot writer does not block another Client                                              | [Stalled-writer application-session test][session-tests]                                       | Controlled stalled writer; response I/O follows cloning and lock release      |
| Exact replay survives response loss without a new effect                                          | [Replay/conflict traces][authority-stateful] and [disconnect process trace][authority-process] | Retained Session-process ledger only                                          |
| A Session's own history refuses no request, and a replay whose record gave way has no effect      | [Replays of retired requests][authority-replay]                                                | Requests in flight within the ledger's limits                                 |
| A Tab rename changes only its target label and replays its original revision after a later commit | [Concrete rename tests][authority-tests] and [stateful traces][authority-stateful]             | Exact target, Unicode and byte cases; finite generated histories              |
| Navigation remains valid and rejection is effect-free                                             | [Stateful command traces][authority-stateful] and snapshot validator                           | Existing snapshot collection, identity and byte limits                        |
| Contract meanings agree across languages                                                          | Shared navigation command corpus consumed by Rust and TypeScript                               | Strict decoded JSON plus encoded carrier limits                               |
| Large snapshots preserve framing and direction                                                    | OBWP codec and [process traces][authority-process]                                             | 16 KiB requests/command results; snapshot results at most 1 MiB + 1,024 bytes |

Run from the repository root:

```sh
cargo test -p orchbee-server -p orchbee-workbench-protocol --locked
pnpm --filter @orchbee/workbench-client-protocol test
pnpm --filter @orchbee/workbench-client-protocol typecheck
cargo test --locked -p orchbee-server --all-targets --all-features
pnpm verify
```

The [stateful authority suite][authority-stateful] runs 96 fixed seeds of 80 steps with replay and
deletion shrinking. It covers navigation, exact replay, conflict, stale revision, denied admission
and reads; [deterministic tests][authority-tests] cover concrete target resolution, Unicode labels,
identity allocation, publication history and separate count/byte preflight boundaries.
[Application-session tests][session-tests] and [Server-process traces][authority-process] own the
transport and competing-Client witnesses. These finite traces are not an exhaustive interleaving
proof, and passing core or binding tests does not complete the native process witness.

## Workspace terminal membership model

A new authority contains zero Workspaces and zero Terminal Contexts. `workspace.create` creates one real Workspace and its empty Context; `workspace.launch` additionally commits its first terminal and its optional `automaticLabel`, fingerprinted with the request. Every Workspace the authority creates, these and a relocation's, takes the File Bar side the service gives it from `appearance.file_bar.position` in the Session's settings, at startup and after each settings commit: on the left, a layout from four identities after the Workspace's own; on the right, none. Open Workspaces keep theirs. Server alone advances a Workspace's `terminalDirectory` and an automatic Workspace's label from its first terminal's sampled directory, as one commit without a request; the [location label contract](../../orchbee/docs/native-location-labels.md#automatic-workspace-names) owns that rule. Workspace Project membership is required-nullable. The navigation/context relation is a bijection, bounded by 1,024 Workspaces and contexts, with no identity-less compatibility owner.

Terminal creation uses the Workspace's accepted Directory and exact Worker. Missing directory configuration or unavailable runtime produces a typed refusal, never a home-directory fallback or hidden Workspace. The canonical snapshot exposes bindings for `attach-binding`; attachment grants no creation or navigation authority.

Prepared membership and terminal reservations are effect-free until their joint commit under the Session gate. Failure before commit leaves identities, revision, ledger and terminal state unchanged. No retained singleton Open state participates in creation, close, move or checkpoint restoration.

## Terminal selection from Workbench bindings

An admitted local Client selects an exact Session/Worker/logical Terminal binding from a canonical snapshot through `attach-binding`. Workbench proves current exposure before runtime lookup; Session then checks the retained Worker generation and Host identity. Selection grants no create, navigation, input or resize authority. Missing membership, unavailable runtime and changed attachment identity remain distinct typed outcomes.

| Field        | Contract                                                                                                                                                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem      | A Client reading shared product state must select its retained terminal without depending on an internal Create reference or silently following a different execution identity.                                                                                     |
| Input        | An admitted Session and the exact Session/Worker/Server-terminal tuple. All three are independent opaque identity domains; none is a Host identity, generation, operation, lease or Create reference.                                                               |
| Data         | Canonical exposed bindings, retained terminal authorization/phase, current Worker placement and Session-local attachment state.                                                                                                                                     |
| Output       | Existing Attached scope, or a typed refusal/unavailability. Selection has no terminal creation, start, input, resize, controller grant or Workbench effect.                                                                                                         |
| Invariants   | Resolve only a binding exposed by the active current Session; pin the retained exact Worker generation; never substitute a terminal or Worker; refuse before allocating attachment identities when target validation fails.                                         |
| Ownership    | WorkbenchAuthority checks canonical membership; TerminalCoordinator resolves retained execution; SessionCoordinator composes those checks under the existing registry-then-Session lock order. ViewerSession owns attachment IPC and cleanup after releasing locks. |
| Model        | Resolve a typed target, prepare an attachment, dispatch through the pinned handle, and commit the Session attachment at the existing current-Worker check.                                                                                                          |
| Dependencies | Unpublished OBCS v1 values, unchanged OBCN/OBSR relay, existing OBWP snapshot read, and the native Client's existing absolute submission deadline.                                                                                                                  |
| Limits       | Same-user local target resolution and no takeover. The Selection model does not prove multiple viewer routes, remote authorization, persistence, restart adoption, selection UI or continuous Worker availability.                                                  |

The [Session routing owner](../README.md#connection-viewer-routing) first
reaps exact known-Disposed entries and enforces its capacity bound. With capacity available, a
duplicate resolved live target in the same Session returns `already-attached` before Worker IPC;
different targets can coexist. Within target resolution, poisoned registry or Session ownership returns
`server-busy`. Missing or retired Workbench returns `workbench-unavailable`; a wrong Session or a
tuple absent from its currently exposed Presentation bindings returns `terminal-unavailable`.
A missing current Worker or mismatched Worker identity is `terminal-runtime-unavailable`.
Next, a missing exact retained record is `terminal-unavailable`; a mismatched retained generation
is `terminal-runtime-unavailable`. Another Client's change can expose a terminal before its launch or
start answers, so an attach waits for that answer: resolution runs again until it arrives, at most
for the twenty-second Worker response budget, and a phase that still cannot attach is
`terminal-unavailable`. These target refusals precede attachment identity allocation and Worker
IPC. Identity capacity and known unchanged queue/attachment capacity retain the existing
`server-busy` meaning. The existing known-unchanged `server-busy` viewer retry may submit the identical binding tuple with
a fresh OBCS request identity under the same logical deadline. Apart from that wait and
that retry, there is no snapshot-read retry, fallback, terminal creation, retargeting or
unknown-effect replay.

Membership validation and target resolution linearize together under the Session gate while the
Worker registry is held. Selection does not require the snapshot's revision to remain current:
unrelated navigation may commit while the exact binding remains exposed. The prepared target pins
the retained Worker generation and Host identity; the Client supplies neither. Later Workbench
retirement does not cancel an already resolved attachment. Successful attachment linearizes at
the existing post-IPC current-Worker check. Worker loss after that check can race response delivery;
the next viewer/control operation still applies existing generation fencing. Attached is not a
promise that the Worker stays available.

OBCS retains the existing same-user terminal admission. OBWP reading/navigation policy still owns
only its respective requests; knowing a tuple creates no new authorization source. Production Session composition commits membership from the exact planned terminal authorization.
An exposed tuple with no matching retained record, including a terminal stored under another
Worker, is therefore unreachable through that construction. The query still returns
`terminal-unavailable` for such an inconsistent fixture; it introduces no retirement or repair.
The Workbench lookup is an internal read, not a second snapshot writer or a command-ledger entry.

Required attachment witnesses cover foreign Session and missing membership precedence, retained generation/Host identity, exact primary-versus-child selection, terminal failure/unknown outcomes, retirement and attachment races. They must prove no launch or mutation occurs during selection and that unrelated canonical members remain unchanged.

The Client's read-error and structural-selection rules belong to [Workspace startup](../../orchbee/README.md#workspace-terminal-startup). Typed identity domains and current snapshot membership remain the authority; labels or row positions never substitute for them.

## Workspace Tab creation model

`tab.create` requires navigation and terminal-create grants, the exact Workspace Context and an accepted Directory owned by the selected Worker. Canonical command preflight preserves grant, retirement, exact replay/conflict, capacity, Session and revision precedence. Placement validates the addressed Tab/group and all resulting collection/tree bounds. Geometry, launch profile/options and directory facts are frozen before mutation.

### Admission and joint commit

Workbench prepares the candidate Tab/Panel/Presentation, publication, identities and pending/final ledger reservation. The terminal coordinator separately prepares its exact runtime reservation. Session validates both plans before committing either under one gate; Worker I/O runs after releasing it. Dropping preparation has no effect. Transient precommit Worker/resource refusal does not retain success. A known launch failure retains the committed member and reports failure; an uncertain outcome remains unknown and never causes an automatic second launch.

An encoded launch exceeding the existing Capability Node frame limit is a definite precommit
`rejected {reason:launch-request-too-large}`, not retryable `unavailable {reason:server-busy}`.
The direct terminal-create protocol uses the same rejected reason. Plugin environment and captured
preferences count toward that unchanged frame budget. No terminal reservation, Workbench revision,
identity allocation or Worker dispatch occurs. Shorten the custom program's arguments or environment
before submitting again. Worktree restore reports the same named failure without making it resumable.
Worktree creation/opening preserves this failure before association. A failed removal keeps its
original Git failure and records the oversized launch in its separate shell-restoration receipt;
neither path offers Resume for that deterministic launch refusal. Clients localize the restoration
cause as well as the main failure, and the CLI's embedded command, operation and event schemas mirror
the extended reason vocabulary.
Other encoding failures retain their existing invariant-failure classification and planning is unchanged.

This extends the closed OBCS/OBWP v1 reason sets. Deploy the matching Server, native and GUI Clients
together; older strict readers can reject the new value. Rust/TypeScript mirrors, public JSON schemas
and conformance fixtures travel in this delivery. There is no frame-version, size-limit or persistent
state migration; reverting the matched cohort restores the previous reason vocabulary.

### Completion and replay

Origin-bound consuming tokens name the original pending command, retained runtime request and exact binding. Completion validates those facts before publishing a final result. A stale or foreign token cannot settle another request. Close or relocation can change current membership without rewriting a historical Create result; replay returns that original result and dispatches no Worker effect. Postcommit internal inconsistency closes the mixed carrier without fabricating a result.

### Creation evidence and limits

Maintained authority/service tests cover effect-free preparation, directory/Worker admission, placement and resource bounds, exact replay, failure/unknown settlement, and concurrent Close or Move. Process evidence uses [Workspace terminal operations][workspace-process], [parked Tab creation][create-process], [rename during creation][rename-process] and [multi-leaf interleavings][multi-leaf-process]. These require the supported Linux process cohort and Worker/Terminal Host prerequisites; Windows checks or cross-target compilation do not execute them. Test source and earlier candidate results do not establish that a changed candidate has passed its final gate.

## Automatic Tab naming

The [Tab label contract](../../orchbee/docs/native-tab-labels.md) owns optional canonical mode, compatibility and consumer refinement. Server fingerprints `tab.create` `automaticLabel` and commits it atomically to the Tab; omission is fixed, while Workspace launch requests automatic naming. Move and close preserve surviving naming metadata. Rename sets text and fixed mode together; pending creation settlement and replay never restore the previous mode. Abstract label equality includes text and mode, so clearing automatic naming is changed even when text is equal.

## Panel presentation metadata

`WorkbenchAuthority::panel_metadata` owns transient reports for each logical terminal binding
(`workerId`, `terminalId`). Legacy reports resolve a Panel's current primary binding and require an exact
`expectedBinding`; a changed, missing or unbound target fails before applying the report. Primary
and child memberships retain the resource across moves and swaps. An operation prunes bindings
absent from all committed memberships. Session disposal or restart drops this state.

Inputs are strict `PanelMetadataRequest` values with normalized source, display text, token keys,
optional sequence and a 1–86,400,000 ms TTL. Read takes 0–4 unique ordered Panel IDs and returns
binding, tokens and source presentation records. Source and text reuse the Workspace metadata
canonical forms. Display states are `idle`, `working`, `blocked`, `done`, `error`, `unknown`. Guards on
Agent label and authority source compare exact observed facts; missing context never matches.
A generic observation category such as `hook` is not an authority-source identity.

| Transition                                        | Guard and result                                                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh report with presentation sets and no clears | Replace that source's entire presentation, including guards and omitted fields; assign write order to supplied fields                    |
| Report containing a clear flag                    | Clear only named fields, apply supplied values/guards, preserve untouched field priority; setting and clearing the same field is invalid |
| Presentation TTL                                  | Sets or explicit TTL refresh the source presentation expiry; clear-only without TTL preserves it                                         |
| Token patch                                       | Update or remove named global terminal tokens; each value has its own expiry; unrelated keys retain their expiry                         |
| Old or equal source sequence                      | Return `stale` without mutation or expiry refresh; omitted sequence never resets the high-water mark                                     |
| Read or report time boundary                      | Expire values at the supplied monotonic time; retain sequence fences until binding disposal                                              |
| Capacity or checked revision/deadline failure     | Reject the whole report without consuming its sequence or partially applying fields                                                      |

Effective presentation selects the newest eligible value independently for title, display Agent
and each state label. A clear of an unrelated field cannot promote an older title. Metadata has
its own checked revision and never increments canonical Workbench revision. Expiry/pruning is an
independent maintenance transition before an otherwise valid operation. Limits are 32 sources,
32 token keys per binding, 4,096 retained bindings and 16 MiB of accounted retained payload; the
accounting is not a process RSS bound. Sequence-only records count toward the source limit.

The Session gate is the single writer and samples time after admission. This reducer has no I/O,
background expiry timer, durable storage, canonical topology mutation or notification event.
Read/report DTOs and the deterministic owner tests cover replacement, selective clearing,
per-field precedence, guards, sequence replay, TTL boundaries, atomic capacity failures,
revision exhaustion and primary/child binding lifetime. Provider state authority and TUI rendering remain separate consumers. A metadata report never creates
an Agent authority or changes OSC terminal title. Public CLI integration requires the carrier and
query projection; the owner alone does not establish CLI parity.

The [Agent report model](agent-report-model.md) owns explicit report transitions, the bounded
physical-generation registry and the Windows report/read carrier. Its trusted process operation
prepares report and metadata cleanup together under this commit gate, preserving tokens and newer
custom presentation. Later metadata from a retained exited Agent is stale. Canonical observations
retain their existing owner. Automatic Host process production, names and joined query/TUI context
remain integration obligations; the report wire cannot assert process existence.

## Structural operations preserve child Presentations

A Panel remains a layout leaf when it owns child Presentations. Bound tree membership enumerates
the primary followed by every ordered child, retaining each exact binding. `member_for_panel`
selects the primary; a member count is a Presentation count, not a Panel count. Legacy single-leaf
membership still rejects additional Presentations and grouped/pinned Tabs. Complete tree membership
includes group/pin metadata under canonical validation. Unbound members remain in the canonical
Panel tree but do not enter the runtime-binding vector; explicit primary-role metadata prevents a
bound child from satisfying `member_for_panel` for an unbound primary. Agent registration can
observe surviving bound members while other members remain unbound.

Canonical occupancy is separate from bound inventory. An unbound layout remains occupied and attachment creates no terminal. Explicit Tab Create, Split or member creation can establish bindings through Workspace directory admission. Close captures canonical addresses/topology; unbound siblings survive and entirely unbound scopes use publication-only Close. Mixed and empty-scope evidence covers registration, settlement, replay and exact publication.

Tab creation and ordering admit child Presentations. Split wraps the complete source Panel and a fresh sibling; same-Tab move/swap and cross-Tab/Context relocation transfer the complete Panel payload, including ordered children, labels and bindings. No existing Presentation is recreated or rebound. Relocation retains Workspace directory ownership and checks canonical Close fences, including unbound members, without starting another process.

Evidence compares full Panel payloads after split/move/swap/relocation, preserves primary-versus-child identity, and verifies Close fences and binding conservation. [Native groups](../../orchbee/docs/native-tab-groups.md) owns group/pin consumer coverage. The current strict wire/checkpoint shape rejects older incompatible documents; no compatibility owner or migration path is retained.

## Grouped and pinned structural operations

Workbench accepts canonical group metadata and pinned prefixes for bound structural operations.
Tab creation without placement appends one ungrouped/unpinned Tab; typed placement also admits
target-relative creation, group-tail creation, an atomic new group with Tab, and exact single-Tab duplication; several Tabs duplicate through the [retained operation](#tab-duplication-operation). Panel split/move/swap and relocation preserve
complete existing Panel payloads and surviving Tab/group metadata. A relocation that removes the
final Panel removes its Tab with a group only that Tab held, whatever its destination, as closing
that Tab or moving its last content does; unrelated groups, empty ones included, remain independent
metadata apart from new-group creation cleanup. Moving into a new Tab creates an unpinned
destination, ungrouped unless an `index` places it after a grouped Tab. Structural operations without explicit Tab
placement do not implicitly pin, unpin, group or ungroup a Tab.

For Tab Move, the existing direction or original insertion boundary first determines one exact
permutation. No-op returns unchanged before revision allocation. The candidate must retain a pinned
prefix and contiguous members for every group; otherwise `tab-move-order-conflict` is retained
without mutation or retirement. Request replay, context-Close fences, all-member
Session composition, capacity and rollback retain their existing owners. No process operation occurs.

Evidence compares complete records against independent remove/insert and contiguous-span oracles,
including legal/illegal placements, all directions, all insertion boundaries, no-op at exhausted
revision, exact refusal replay and subsequent valid work. Restored grouped/pinned Session composition
and child-preserving create/split/placement/relocation remain required integration witnesses.
Rust/TypeScript/wire schemas and native failure classification include the new reason together.
Native indexed failures use v2 while schema v1 remains closed; direction uses the dedicated v2
envelope only for this new refusal. Matched protocol/Server/Client rollout or source rollback does
not compensate already committed order. Native group/pin creation UI is covered by [native groups](../../orchbee/docs/native-tab-groups.md);
unbound lifecycle and actual Windows multi-Client TUI acceptance remain separate obligations.

## Tab duplication operation

`workbench.tab-duplicate` (OBWP 69/70) copies several Tabs of one terminal context as one retained
Server operation, so a Client sends one request and the same request, repeated after a lost reply,
observes the same operation instead of copying again. `start` names the context, 1–256 distinct
Tabs in its current order, the expected revision and the terminal geometry every copy starts at;
`read` observes the operation by its ID. The [wire schema](../../../schemas/workbench/v1/workbench-tab-duplicate.schema.json)
owns the bytes.

Admission runs under the Session gate with the navigation and terminal-creation grant; a Read needs
only the read policy. It requires the current revision, the context and every named Tab in
canonical order (`tab-order-mismatch` otherwise), and room in the context for one copy of every
member (`resource-limit`). A Close that fences the context, or a pending group Close of its
Workspace, answers `busy`, since every copy would be refused. At most 64 operations are retained:
the oldest settled one gives way, a pending one never does (`capacity`). A repeated Start with
equal context, members, expected revision and geometry observes the existing operation; any change
under the same operation ID is a `conflict`, and so is a Start repeated after its operation gave way.
Refusals retain nothing and the operation ID stays free.

One owner thread, `orchbee-tab-duplicate`, runs pending operations in admission order, each for at
most 120 seconds, one member at a time. For each member it takes the registry → Session gates,
reads the source's current label (a renamed source is copied under its new name; a source or
context that is gone stops the operation with `source-unavailable`) and admits an ordinary
duplicate `tab.create` at the current revision, so no revision race can refuse it. That creation
copies the source's raw label, naming mode, pin and group, inserts the copy right after the source
and starts the default shell; the copy has no split tree, child Presentations, launch profile or
current directory of its source. The committed copy is published under the gate that committed
it, with a null terminal outcome, before its launch is delivered outside the gates; the settled
outcome is published next. A refused creation stops the operation with `copy-refused`, a copy whose
terminal is unavailable or failed with `terminal-not-started`, and an unknown launch or settlement
with `outcome-unknown`. Earlier copies stay, later members are never copied, and nothing is
replayed; there is no Cancel or Resume. A Client that disconnects ends only its own observation:
the operation continues and any Client with the read policy can read it by ID. Another
duplication waits for the owner; a concurrent Close or rename meets each copy at its own turn.
Windows managed stop stops this owner while the Worker still runs; every operation it reaches
fails `session-stopping`, and one whose time runs out fails `deadline`. Publication only moves
forward: a member keeps its copy's Tab once committed, the copy's revision never falls, a settled
terminal outcome is final, and `duplicated` requires every copy started.

## Exact Presentation metadata reads

Panel metadata `read-presentations` accepts at most four unique Presentation IDs in request order, including primary and child members and empty revision fences. Each `presentations-read` row contains `presentationId` and a nested `panel` row with owning Panel ID and the selected member’s binding, tokens and source records. Duplicate Panel IDs across different members are allowed. Unknown members reject the batch; unbound members expose empty metadata. Source uniqueness and nonzero field orders bounded by metadata revision apply identically to both read paths. Membership and binding-owned resources are resolved under the existing Session gate; reads do not mutate topology, selection or input ownership. Existing primary Panel reads and metadata writes retain their scope.

## Exact Presentation metadata writes

`report-presentation` extends the existing metadata carrier with a required Presentation ID. The
Session gate proves exact Panel ownership and a nonnull matching expected binding before applying
source guards, sequence ordering, token patches or TTL. It reuses the binding-owned resource;
primary and child records therefore remain isolated, while moves retain the same terminal data.
A wrong owner/member, unbound target or stale binding produces a typed failure with no redirected
write. `presentation-reported` echoes the exact identity and both revisions, including stale
no-op reports. Legacy `report` remains primary-only. Both write variants require navigation
permission. Shared contract and owner traces cover correlation, isolation, replay and rejection;
existing TTL and resource accounting remain authoritative. The native
[metadata command](../../orchbee/docs/windows-panel-metadata.md#exact-member-targets) owns CLI
selection and unknown outcomes. Matched cohort deployment introduces no durable migration.

## Reports and reads that name only a Panel

The Panel Agent and Panel metadata carriers' `report` and `read` name a Panel without a
Presentation. Each addresses the main terminal of the Panel's terminal; a Panel holding a file is
`not-found`.
`read-presentations` and `report-presentation` name any member exactly.

## Terminal creation inside an existing Panel

`panel.create-terminal` appends a child or binds one exact unbound primary/child. A child joins the
Panel's terminal, refused `panel-unavailable` for a Panel holding a file. The shared
`terminal_panel_create` authority owns split and member placement; the placement sum stores split
identities only for a real split. Allocation is five/one/zero identities for split/child/bind.
The canonical Panel, existing member order, labels and overrides survive. The 16-child bound,
exact member eligibility, current revision, both navigation/create grants, Workspace Worker/directory,
Close scope and profile resolution are preconditions. An open leaf Close blocks creation inside
that Panel; aggregate Close blocks its Tab. Pending creation fences relocation of the actual
terminal-owning Panel, including a retained Panel receiving a child.

Session freezes cwd/environment/program/provenance and prepares canonical/runtime plans before joint commit and dispatch. Prebuilt bounded results and opaque settlement seals apply to primary and child creation. Receipts carry actual Context/Tab/Panel/Presentation identities. Unknown results stay unknown, replay never launches again, and known failure retains the committed member. Evidence covers allocation budgets, bounds/refusals, dropped preparation, foreign settlement, exact literal dispatch and Close fences; layout/member consumers share this owner.

Binding a member a restore held for an unavailable directory drops that hold with the new binding.
`panel.restore-terminal` is a separate Windows path that needs the same navigation and
terminal-creation grants; the [checkpoint owner](workbench-checkpoint.md#held-restore) defines it.

## Unbound layout creation

`tab.create-layout` creates a complete Tab structure in one canonical transaction. Its identity-free
layout contains primary and ordered child labels, optional manual labels, files, pages
and binary Split orientations. The Server allocates every Tab, Panel, Presentation, content, Split
and slot identity; all Presentations begin unbound. No Worker or terminal is created, reused or
required. A navigation grant admits structure creation; launching each intended member later uses
the separate `panel.create-terminal` lifecycle and its navigation plus terminal-creation grants.

A file node becomes a file content of its path, machine and label, with the `editor` text the
template gives, else none until a window names its view with `content.file.update`. A page node
becomes a page of the Default profile at its address, else blank, with no title and no opener,
which the page host loads as it loads a page `content.web.open` placed. A template holding a page
is refused as `content.web.open` refuses one: `url-invalid` for an address whose host no page can
load, `resource-limit` for pages past the 1,024 the registry lists, Peek pages included, and
`agent-pages-disabled`.

The template admits at most 24 Panels of any content, 16 levels including the root and 16 children
per Panel, within a 1 MiB command envelope. Existing context, Tab, projection, identity and
retained-request limits still apply. An open Context Close fences creation. Revision checking, publication, identity
allocation and the final `tab-layout-created` receipt commit together; exact request replay returns
the same IDs without another effect. Labels survive materialization. Client focus,
ratios, group assignment, pinning and physical launches are separate owners and are not implied by
this receipt. An all-unbound Tab participates in checkpoint, selection and zero-terminal Close.

`workspace.replace-layout` builds each Tab of its template's Areas this way when it replaces a
Workspace's Areas; its [lifecycle](terminal-tab-close.md#workspace-layout-replacement) is a
Workspace Close's. The Workspace's File Bar keeps its identity wherever the template places it, and
every other Area takes new identities: an Area of Tabs its Terminal Context, a split its own and two
slots, and the floating window those it opens with. A template holding a page is refused
`agent-pages-disabled` as `tab.create-layout` is.

[multi-leaf-tests]: ../src/session_coordinator/tests/multileaf_membership.rs
[move-tests]: ../src/session_coordinator/tests/tab_create/tab_move.rs
[create-tests]: ../src/session_coordinator/tests/tab_create.rs
[failed-close-tests]: ../src/session_coordinator/tests/failed_launch_close.rs
[create-service-tests]: ../src/local_terminal_service/tab_create/tests.rs
[multi-leaf-process]: ../tests/client_process/tab_create/multileaf.rs
[panel-label-tests]: ../src/workbench_authority/tests/panel_labels.rs
[authority-tests]: ../src/workbench_authority/tests.rs
[authority-stateful]: ../src/workbench_authority/tests/stateful.rs
[authority-replay]: ../src/workbench_authority/tests/request_replay.rs
[authority-process]: ../tests/client_process/workbench.rs
[session-tests]: ../src/local_client_service/application_connection/tests/workbench.rs
[workspace-process]: ../tests/client_process/terminal_operations/workspace.rs
[selection-tests]: ../src/session_coordinator/tests/terminal_selection.rs
[viewer-tests]: ../src/local_terminal_service/viewer_connection/tests.rs
[placement-tests]: ../src/workbench_authority/terminal_tab_create/tests/placement.rs
[rename-process]: ../tests/client_process/tab_create/tab_rename.rs
[create-process]: ../tests/client_process/tab_create.rs
[create-authority-tests]: ../src/workbench_authority/terminal_tab_create/tests.rs
