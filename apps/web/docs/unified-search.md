# Unified search

## Authority and scope

This reference owns the maintained Workbench search interaction model, provider coordination,
result projection, and correctness claims. `@orchbee/actions` owns registration, prepared
invocations, execution, confirmation, concurrency, and cancellation after invocation. Search
providers and their semantic data remain with their feature owners; the application composition
selects providers and platform adapters.

The current implementation includes bounded synchronous and asynchronous provider coordination,
local Actions, Settings, Agent, and Workspace projections, a Files provider where the window opens
files, deterministic ranking, nested Action input, retry, failure isolation, accessibility behavior,
and stale-completion rejection. No active Terminal-instance provider is composed, and a window that
opens no files offers no `Files` filter.

Where Search offers `Files`, Go to File opens Search there; elsewhere Go to File's Quick Open in
`src/file-search/` remains a [quick input session](#quick-input-sessions) of its own, whose file
search Search's Files share. Persistent query or action history, user-defined keybindings, action chaining, opaque
ranking, telemetry containing query or result data, and Workbench-owned Agent or Terminal runtime
state are excluded.

## Domain contract

| Field           | Contract                                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem         | A person must discover and invoke capabilities through one surface while independently owned providers load, fail, retry, and change order.   |
| Trusted input   | Reviewed open filter, mounted Action scope, registered providers, validated provider results, locale, and shortcut platform                   |
| Untrusted input | Query text and pointer or keyboard events; query text remains in mounted memory and is never executed                                         |
| Output          | Deterministically grouped visible results, loading or failure projections, semantic announcements, and at most one prepared Action invocation |
| No-op           | Stale completions, completions after close, unavailable results, repeated current selections, and cancellation before invocation              |
| Side effects    | Provider request acquisition and cancellation, Action invocation after selection, focus movement, scrolling, and accessibility announcements  |

## Ownership

| Mutable fact                                                        | Sole owner                                      |
| ------------------------------------------------------------------- | ----------------------------------------------- |
| Open session, filter, query revision, the filter a `>` left, picker | Workbench search interaction state              |
| Results chosen and Workspaces shown in the current run              | Workbench view state, in memory                 |
| Provider request identity, phase, and result set                    | Workbench provider-coordination state           |
| Provider data and navigation meaning                                | The contributing feature                        |
| Action availability and execution                                   | Mounted `ActionRuntime` and the semantic owner  |
| Agent session, composer, and submission lifecycle                   | Agent capability owner                          |
| Terminal instance and process lifecycle                             | Application composition and Terminal capability |
| DOM focus, measured scroll, and live announcement                   | Narrow Workbench React adapter                  |

Providers return values and runtime-owned invocation tokens. They never receive a Workbench state
writer and never contribute an arbitrary execution callback.

The local Action catalog subscribes to its mounted runtime and reconciles again after subscribing,
so registry changes between rendering and subscription cannot leave the visible catalog stale.

## Canonical data

A provider has one stable ID, declares the kind of its results (Agents, Workspaces, Actions,
Settings, or Files) and the filters it supports, exposes bounded default and query operations, and
optionally notifies the coordinator when its owned read model changes. Each result has stable
provider-local identity, prepared presentation, explicit grouping metadata, searchable terms,
availability, and either a prepared or unbound Action invocation.

The coordinator assigns repository-wide result identity from provider ID plus provider-local result
ID, and keeps the order in which its provider listed each result. Provider completion order is not
ranking input. Whether the text names a result whole, how well the query matched, how urgently an
Agent waits for the person, the results used in the current run, the kind's place among the filters,
the shorter name, the provider's own order, and stable identity form the complete deterministic
comparison.

One provider run records:

- provider ID;
- open-session ID;
- query revision;
- retry attempt;
- `loading`, `ready`, or `failed` phase;
- bounded result sections when ready; and
- a stable internal failure code when failed.

Raw exceptions never enter product presentation.

## Interaction

Search on the [rail](workbench.md#rail) and the All-search binding, `Mod+Shift+K`, open Search at `All`;
`Mod+Shift+P` opens it at `Actions`, and Go to File, by its keys or as an Action, at `Files`. Each
opening starts afresh, with no text, at its entry filter and the first row, and closing keeps
nothing. Search answers those entry keys itself while it is open, Go to File's included wherever
it was opened from, because its dialog keeps every key it does not bind: the key of the filter it
shows closes it, and another's turns to that filter and keeps the text. A `>` typed first outside `Actions` turns
to `Actions` and takes no part in matching; deleting it returns to the filter it left, and choosing
a filter drops it. Where the window opens files, a `:` typed first goes to a line as Quick Open's
does: while the overlay shows a text editor, Search closes and Go to Line opens with the rest of the
text; otherwise the list says to open a text editor first and searches nothing.

Under the field the filters `All`, `Agents`, `Workspaces`, `Actions`, `Settings`, and `Files` stand
on one line in that order; once there is text, each after `All` shows how many results that can run
it found. Tab and Shift+Tab step through them and a click chooses one, while the keys stay in the
field, so the filters never take focus. A narrow box scrolls the line to keep the chosen filter in
view, and the key hint at its end gives way first, whole rather than cut. A window that offers one
filter shows no line.

Before anything is typed, `All` lists Waiting for you, the Agents stopped on a prompt, then those
that failed and those that finished; then Recent, up to five results used in
this run that can still run, other than what the person is in now, the Workspace shown or the file
the overlay shows, or what already waits; then
Suggested, a short reviewed list for someone new to the window. `Agents` lists those that wait
first, then the rest in the sidebar's order. `Workspaces` lists the current one first, then those
shown most recently, then the rest in the sidebar's order, and highlights the one after the
current, so Enter goes back to the Workspace shown before. `Actions` lists up to three Recent, then
every Action under its category, and `Settings` lists by category. `Files` lists, under Recent, the
files the overlay showed in this run, the latest first, other than the one it shows now, or else
says in which Workspace a typed name is looked for.

Typed text splits into words, each of which must match a result's name, its name in the other
application language, a reviewed alias, or its detail, with the matcher Settings and pickers share;
a file also matches a word whose letters come in order in its name, or along its path from its root
for a word with `/`. Files match the text without a line typed after it, and the file a typed path
names needs no match: it comes first of the files, wholly highlighted.
`All` then shows the best match that can run, other than a file, as the Top hit, then each kind in
the filters' order with its four best and, while more of the kind can run, a Show all row that turns
to that kind's filter. A filter lists every match. A result that cannot run is listed only where the
text matches it, after those that can, in grey with its reason in place of keys; choosing it runs
nothing, and no count includes it. Where nothing matches, one line says so; a filter also offers to
search everything for the text, with how many results `All` holds, which turns to `All` and keeps
the text. Where nothing matches in `All` and no kind still searches, it offers to find the text in
the terminal in focus, whose find opens with it, and, where Search finds files, in the Workspace's
files, which the Search view searches for it. A kind whose provider still searches says so in its place, under its label in `All` and
in place of the line that nothing matched in its filter, and the progress line runs under the field;
one that failed says so there, with a Retry row. Until its results come, a filter's count shows `…`,
and one that failed shows none.

The list keeps one height while browsing, so the box does not jump as results come and go; an
Action's choice sizes to its options, and a short window shrinks the list first. Up and Down move
the highlight and stop at either end, Page Up and Page Down move a page, and Control with Home or End
goes to either end. The pointer moving over a row highlights it, a click runs it, and Enter runs the
highlighted row. New text or another filter starts from the first row at the top of the list;
coming back from an Action's choice restores the row that opened it. Escape leaves an Action's
choice, or else closes Search. The footer names the keys that apply now: Up and Down, Enter with
what it does to the highlighted row, Tab while the filters show, and Escape.

Choosing a result notes it for the current run, as showing a Workspace does however it came to
show, the latest first and twenty at most; Recent, the order of `Workspaces`, and the order of equal
matches read the notes, and nothing outlives the window. For an Action that asks for a choice,
making the choice notes the Action.

The local catalog projects Actions by requesting subtree discovery from the mounted application
`ActionRuntime`. It keeps every runtime-owned prepared or unbound invocation intact, names each
Action in both application languages with its keywords in both as aliases, follows its name with its
category, and shows the composing application's current shortcut label for Workbench and descendant
terminal Actions. An Action several scopes register, as each mounted terminal registers its own, is
listed once: the copy under the terminal the Workbench has in focus, so it acts where the person was,
or else the first found; the Action that opens Search is not listed. A selected ready result runs
through `executePrepared(...)`. An Action that needs
input opens an in-surface picker supplied by `argumentPickerForAction`, binds the selected value
through `prepareInvocation(...)`, and then executes that same scope-bound token; one that needs input
no picker offers is not listed, since it could never run from here.

The application composition hands the Workbench, from Settings, each fixed row the Settings window
shows now, in its order, with its category, its aliases, and what it is set to. The Workbench names
each in both application languages with its aliases in both, follows its name with its category,
shows its value at its end, and binds it through `prepareInvocation(...)` to
`workbench.settings.open-setting`, which declares discovery availability for this. Choosing one
opens Settings at that row; Search only navigates, never changes a value. A row that holds the
person's own words shows no value, no value is matched, and rows the window builds from a list, as
each Agent's, are not listed.

The Workbench projects its own Agents and Workspaces from the read models its sidebar shows, in the
sidebar's order, each bound through `prepareInvocation(...)` to `workbench.agent.navigate` or
`workbench.workspace.activate`, which declare discovery availability for this. An Agent's row shows
its state glyph, its title, its program and Workspace with any machine mark, and its state word at
its end; a Workspace's row shows its branch or folder with any machine mark, and `Current` at its
end for the one shown. What runs on a machine that is saved but not connected shows grey with
`Not connected` in place of its state, waits for nobody, and still goes there. Choosing an Agent or
a Workspace runs its prepared invocation through the activation the sidebar's rows use, which hands
the destination terminal the keys once it shows.

Where the window opens files, the File Bar host composes a Files provider for the shown Workspace
from Quick Open's file search. Its files come last in `All` and are never the Top hit, as they are
often late. As in Quick Open, a line typed after the file part, as `:12`, is where the chosen file
opens; a path typed whole, from the machine's root or from `~`, that names a file lists that file
alone, and one typed below the root that names a file joins the files found. It answers each file
part once, whichever filter asks, so every filter's count includes them, and searches again only
once the root moves or a failed search is retried. It lists the first 200 files Quick Open's scorer
ranks best, and past them the `Files` filter ends with a line that says it lists only the first.
Each file is bound through `prepareInvocation(...)` to `file-overlay.file.open`, which declares
discovery availability for this; choosing one opens it pinned in the overlay with the keys there,
and a file a typed path names or Recent lists opens even outside the root. A file's row shows its
icon, its name, and its folder below the root, which gives way from its start. The provider holds
the Workspace's file session from the first text, or from the first file it lists before any, until
Search closes, so a Search that lists no file costs nothing.
While the shown Workspace's machine is not connected, `Files` says so in its place instead of
searching, and searches as soon as the machine connects.

The dialog keeps DOM focus in its combobox, which names the highlighted row through
`aria-activedescendant`. Closing occurs before a selected Action begins; it does not cancel or
assume ownership of that Action's asynchronous lifecycle. The keys go back to where they were before
Search opened unless what it ran took them, as an opened file, a terminal's find, or a dialog does,
or now shows over that place, as a file opened over the terminal does, which then takes them.

## Transitions

| Event                  | Guard                                                                  | Result                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Open                   | Closed                                                                 | Create a new session at the entry filter with no text, and request applicable providers                                |
| Open                   | Open at the entry's filter                                             | Close, as Close does                                                                                                   |
| Open                   | Open at another filter                                                 | Leave any picker and change the filter, as Filter changed does                                                         |
| Query changed          | Query value differs                                                    | Increment revision, start from the first row, cancel prior runs, clear their projection, and request current providers |
| Query changed          | A leading `>` appears outside `Actions`, or the one that chose it goes | Turn to `Actions`, or back to the filter the `>` left, as well                                                         |
| Filter changed         | Browsing and filter differs                                            | Keep the query less a leading `>`, start from the first row, increment revision, and request applicable providers      |
| Provider started       | Session and revision are current                                       | Record one loading run for that provider                                                                               |
| Provider completed     | Current execution, session, revision, provider, and attempt match      | Replace only that provider projection with bounded ready results                                                       |
| Provider failed        | Current execution, session, revision, provider, and attempt match      | Replace only that provider projection with a stable failed state                                                       |
| Retry provider         | Failed run is current                                                  | Increment only that provider attempt and start a replacement run                                                       |
| Provider model changed | Provider remains applicable                                            | Replace only that provider run; other providers and current highlight remain stable                                    |
| Start argument picker  | Current result carries supported unbound input                         | Preserve the browsing snapshot and enter the nested picker                                                             |
| Picker read settled    | The same picker entry is still open                                    | Replace the one reading line with the choices, or with one line saying why                                             |
| Back                   | Picking an argument                                                    | Restore filter, query, revision, highlight, and provider projection, with the highlighted row in view                  |
| Close or unmount       | Surface is open                                                        | Cancel provider work, clear the mounted projection, restore semantic focus, invoke nothing                             |

A picker either carries its options or reads them. The composition supplies a reading picker for an
Action whose choices only it can see, such as the checkouts Git lists where the focused Panel stands.
It reads once per entry into the picker; going back, closing, or unmounting aborts the read and
discards its answer, so entering again reads again. Until the read settles, one line says it is
reading; a read with nothing to offer, or one that rejects, leaves one line in the picker's words,
which no key or pointer can choose. A catalog projection that replaces the picker object while it is
open does not start another read.

An `AbortController` is disposal assistance, not correctness authority. Every completion is checked
against the exact active execution as well as session, revision, provider ID, and attempt even when
its provider ignores cancellation. Reconnecting with the same request fields never authorizes a prior
connection's completion.

The coordinator commits each transition and retires superseded executions before calling external
cancellation handlers or snapshot listeners. A synchronous callback may submit a newer query or
provider model change; the older invocation cannot overwrite, cancel, or start work for that newer
run. Each current loading run starts at most once, and queued work checks ownership again before
invoking a provider. Releasing a connection refuses further provider transitions during cleanup.

Each connection owns its provider subscriptions. A partial connection failure releases earlier
subscriptions; cleanup releases every owned subscription once before reporting any failures. An old
connection handle cannot close a newer connection. Acquisition and cleanup failures remain available
to the engineering caller and never become raw product copy.

## Invariants

- Every visible asynchronous result belongs to the current open session and query revision.
- At most one current run exists for one provider and attempt.
- A stale, cancelled, failed, or post-close completion never changes visible results.
- Provider completion order does not change the final grouped result order.
- A highlighted result is absent or resolves in the current visible result set.
- Failure in one provider does not remove or disable another provider's results.
- Retrying one provider neither restarts nor clears unrelated ready providers.
- One accepted result reaches at most one prepared Action execution.
- Closing, provider cancellation, picker cancellation, highlight, hover, and prefetch invoke no
  product Action.

## Quick input sessions

Where the File Bar is offered, the Workbench holds one `WorkbenchQuickInputSessions` coordinator and
renders its current session with the search surface's geometry. A feature requests a pick session
(items with buttons, separators, descriptions, title, step and busy state, buttons at its field's
end, and the part of its field's text it selects; it settles with one item's value, or with those of
the items the person checked) or an input session (prompt, value, masking, a value check with
severity, and surviving blur on request; it settles with the value).

- One session is current at a time. A new request cancels the current one before it opens, and
  every request settles exactly once, as accepted or cancelled; Escape, a Cancel button, a blur the
  session does not survive, and unmounting the Workbench cancel it.
- An event names its session, so one that arrives after that session ended changes nothing.
- An input session shows only the current value's check: a change aborts the previous check, and an
  answer for an older value is dropped. Enter accepts only once the current check answered without
  an error.
- An open session registers the `quick-input` keyboard scope, the narrowest, so keys a picker binds
  win over wider bindings while it has focus; see
  [Keyboard scopes](keyboard-shortcuts.md#keyboard-scopes).
- A pick lists one line per item and ends in a footer naming the keys it answers to. The arrows
  stop at either end of the list, while a quick navigate's chords cycle round it; once the list
  has scrolled its active item out of sight, the first arrow only brings that item back. The item
  under a moving pointer becomes active, unless the pick puts its active item's text in its field,
  as Save As does; a pointer at rest, as the list opens, scrolls or changes under it, moves
  nothing. A busy pick runs a progress line under its field.

## Maintenance

- Keep provider transitions, coordinator, React adapters and deterministic/generated regressions aligned when provider lifecycle semantics change.
- Reduce discovered failures to deterministic regressions before changing implementation.
- Compose providers through public provider and Action Runtime contracts, without a Workbench state writer or arbitrary execution callback.
- Admit Terminal results only after their semantic owner exposes an accepted read-model and Action contract; Agent and Workspace results stay bound to the read models the sidebar shows and to their navigation Actions.
