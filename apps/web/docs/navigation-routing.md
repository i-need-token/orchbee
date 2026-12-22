# Navigation Routing

## Scope

`@orchbee/web` owns the route tree and the synchronization between router history and one
client's Workbench Client View. Reusable Workbench packages remain router-independent. Every origin
uses the same paths. A Desktop window has no address bar, so its router keeps memory history: a
reload or a new start begins at `/`, and a [reopened window](#reopened-window) returns to where it
was left.

| Runtime              | Origin example           | Route owner    |
| -------------------- | ------------------------ | -------------- |
| Development renderer | `http://127.0.0.1:45538` | `@orchbee/web` |
| Packaged Electron    | `orchbee://app`          | `@orchbee/web` |
| Shared Web, reserved | `https://192.0.2.1:8443` | `@orchbee/web` |

The development renderer's port is derived from the checkout and lies in 41000–48999, as the
[Desktop development runtime](../../desktop/README.md#development) describes.

LAN serving, token exchange, Cookie authentication, a Settings screen, a login screen, and
operating-system delivery of external deep links are outside this contract. They must extend the
route tree through a separately accepted change before becoming current behavior.

## Route tree

| Path                                   | Resolution                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `/`                                    | No Workspace while none exists; otherwise the canonical route from reconciled Client View |
| `/workspaces/$workspaceId`             | First Tab or empty Workspace context                                                      |
| `/workspaces/$workspaceId/tabs`        | First Tab or empty Workspace route                                                        |
| `/workspaces/$workspaceId/tabs/$tabId` | Exact Workspace and Tab, independent of grouping                                          |
| `/projects`                            | First globally ordered Workspace, including ungrouped, or `/`                             |
| `/projects/$projectId`                 | First current member Workspace and its first Tab                                          |
| `/projects/$projectId/workspaces`      | Same current-member resolution                                                            |

As in the TUI, No Workspace is a location only while no Workspace exists, and `/` is its only path. Any path outside the tree shows the localized route-unavailable state. Workspace links use stable Workspace/Tab identities. Old Project-qualified Workspace paths are outside the route tree. Group-only links still require the current Project. Missing explicit Workspace or Tab identity remains unavailable at the entered address and never selects a different entity. An empty group has no terminal route.

Incomplete routes resolve by authoritative order, then replace history with the deepest available canonical route. Parameters are stable IDs, encoded as one segment and decoded once. Query strings and fragments do not select objects. `/settings` and `/login` remain outside the current route tree.

## State model

The route is authoritative for the displayed location and active Tab. The Workbench Client View
remains authoritative for non-routed local state such as expanded Projects, multi-selected Tabs,
panel focus, and maximization. The Server's publication remains authoritative for Project,
Workspace, Tab, Panel, Split weight, and terminal membership, and history navigation never changes
it.

| Input                                    | Transition                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| Initial `/`                              | Replace with the canonical route derived from the reconciled Client View             |
| Initial structurally incomplete route    | Resolve ordered first descendants and replace with their deepest canonical route     |
| Initial valid canonical route            | Apply its location and active Tab to the Client View before displaying the Workbench |
| Initial route naming a missing entity    | Display the localized route-unavailable state without changing the Client View       |
| In-app location or active-Tab navigation | Push the target route; route reconciliation then applies the target Client View      |
| Back or Forward                          | Apply the observed route to the Client View without creating another history entry   |
| Current entity removed after display     | Replace with the canonical route derived from the reconciled Client View             |
| Non-navigation Client View change        | Preserve the current route and history entry                                         |

The coordinator serializes observation through a re-entrancy guard. A route application records
its target before synchronously mutating the Client View, and the resulting Client View
notification acknowledges that target instead of producing a second navigation. A later Client
View notification that no longer resolves the displayed route is a domain reconciliation and
replaces, rather than pushes, the canonical fallback.

The navigation port exposes a read-only `isActive` predicate for the currently accepted exact
target. It excludes pending navigation to another target, unavailable routes and disposal. When the
existing activation Action supplies a Project creation receipt, the coordinator retains at most one
exact route acceptance owned by that Action. History dispatch commits the request but leaves its
completion pending until `prepare` accepts that exact location and the full receipt still matches.
Other navigation, a different or unavailable prepared route, abort, disposal, or a 10-second
deadline settles a bounded blocked outcome and releases the timer and abort listener. A late prepare
cannot settle a retired or replaced acceptance. No navigation is polled or replayed. Desktop New
Folder then rechecks canonical and current receipt plus the accepted current route before success
ACK.

## Reopened window

- **Problem and inputs:** Reloading the Electron renderer replaces its in-memory Client View while
  the native window and the Server's Session survive, and a window that starts again finds its
  Session's Tabs restored. Without a client-local record, the window shows its first Workspace,
  every Area of Tabs its first Tab and that Tab its first Panel, and later keyboard input can reach
  a different terminal. Trusted inputs are the runtime's latest publication and reconciled Client
  View, and the Session name the bootstrap reports; the optional `localStorage` values are untrusted
  and strict-parsed at the Web composition boundary. Missing, malformed, unavailable, or stale
  input, or a bootstrap that names no Session, means no recovery hint.
- **Data and ownership:** The Desktop composition owns two version-1 records, each for at most 32
  Sessions, the most recently written first; letter case does not tell Sessions apart. The
  `orchbee:web:session-view:v1` record keeps where the window is: its Workspace, for each of at most
  1024 Areas of Tabs, docked or floating, the Tab it shows and that Tab's focused Panel, and the
  Areas that have the window's keys, in each Workspace the docked one that last had them and then
  the floating one that has them. The `orchbee:web:session-terminal-focus:v1` record keeps the one
  bounded `TerminalPresentationId` that has the keys, and nothing while a file or a page has them;
  it names a child terminal too, finds its terminal in whichever Area holds it by then, and is the
  one that releases up to 0.1.0-beta.34 write and read. Workbench remains the sole Client View and
  logical-focus writer, the route remains authoritative for location and active Tab, and Terminal
  Host remains authoritative for the process and terminal. Both records are device-local view state,
  hold no terminal or file content, and resolve after a restart because a restored Session keeps its
  identities. Releases up to 0.1.0-beta.32 kept one identity for the page's lifetime in
  `sessionStorage` under `orchbee:web:terminal-focus-recovery:v1`, which no later release reads or
  writes.
- **Outputs and model:** A deterministic projector starts from the default Client View and gives
  each Area the Tab and the focused Panel recorded for it, or its first ones where it no longer
  holds that Tab, in the recorded Workspace. A recorded terminal that still resolves goes over that,
  with its Workspace, exact Tab, focused Panel and displayed child presentation. The recorded Areas
  that still exist have the keys in their Workspaces again, the recorded terminal's own last. A
  floating window whose Area has them opens large, as it was left; every other one starts as picture
  in picture. Subsequent explicit route navigation retains authority. Workbench's existing
  `autoFocus` projection moves real DOM focus, or a page's keyboard, only after the recovered
  terminal, file or page is ready. A missing target is an intentional no-op that retains the view it
  started from.
- **Transitions:** The view a window starts with, and every committed Client View after it, a move
  of the keys to another Area included, writes its Session's entry of the view record when it
  changed. The same views and every terminal-topology notification write the terminal the focused
  Panel displays, or remove that entry while it displays none. A written entry goes first in its
  record, and one past the bound leaves. Renderer bootstrap reads its Session's entries once, before
  the window's first view writes them, and supplies the projected candidate to Workbench before
  route reconciliation. Storage read, write, validation, or quota failure never blocks startup or
  changes the current in-memory focus.
- **Invariants and exclusions:** Only bounded identities are stored. Recovery cannot create an
  identity, revive what was removed, change shared state, send terminal input, or restore
  maximization, Split weights, the focused Panels of Tabs that did not show, multi-selection,
  scroll, search, output, or unrelated Client View or viewport facts. Full Client View recovery
  remains excluded. A window that Update relaunches receives its place as the bootstrap member
  `relaunchPlace` of its first document, either the displayed terminal, projected as the recorded one
  is, or else the selected Workspace; the first document after a Session switch that names a terminal
  receives that terminal the same way. It takes the place of the recorded terminal for that document,
  over the recorded view, nothing stores it, and a place that no longer resolves changes nothing.
- TLA+ is not selected because each record has one synchronous writer, no asynchronous completion,
  and no ordering or cancellation state.

## Resolution invariants

- A canonical Tab route resolves to exactly one terminal context and one active Tab.
- An empty-context canonical route resolves to exactly one terminal context and no active Tab.
- A Workspace route is valid when the stable Workspace owns the terminal context containing the Tab; group membership does not participate.
- The no-Workspace route is valid only while no Workspace exists.
- Partial-route resolution uses published order and never depends on mutable display names, locale,
  object enumeration, or asynchronous arrival order.
- Applying the current route twice is idempotent.
- A pushed in-app navigation creates one history entry; canonicalization and domain reconciliation
  replace the current entry.
- Back and Forward never append history and never send a Server command.
- A direct unavailable route never silently opens a different Project, Workspace, or Tab.
- Runtime detection may choose a transport adapter, but it never changes route semantics.

## Runtime detection

The packaged `orchbee:` origin and an Electron user-agent token select the Desktop adapter. The
user-agent check is only adapter discovery for loopback development; it is not an authorization
boundary. Desktop capabilities still arrive exclusively through the validated sandboxed bootstrap
ports. Unsupported explicit runtime markers are rejected, and any other page renders nothing.

## Ownership boundaries

| Owner                | Responsibility                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `@orchbee/web`       | Route declarations, history, route resolution, unavailable state, and Workbench navigation port |
| `src/workbench`      | Router-neutral navigation intent port and Client View transitions                               |
| `@orchbee/tab-strip` | Router-neutral Tab-selection intent port and multi-selection semantics                          |
| `@orchbee/desktop`   | `orchbee://app` resource delivery and the initial renderer URL                                  |

No reusable package imports TanStack Router, reads `window.location`, inspects the user agent, or
constructs an application URL.

## Packaging

The packaging command builds the Web renderer before Desktop, packages the renderer as a read-only
resource, and places the executable Terminal Host outside `app.asar`. Release verification must
launch the unpacked application against `orchbee://app` and reject a candidate if the custom origin
cannot load a nested canonical route. Reverting the release restores the previous renderer entry
with no migration because routing changes only the Client View.
