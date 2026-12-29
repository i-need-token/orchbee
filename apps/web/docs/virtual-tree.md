# Virtual tree

`src/virtual-tree/` is the list and tree engine of the File Bar's Explorer, Search results and
Source Control views. It holds the loaded items, the flat array of visible rows, and focus,
selection and anchor, and turns every change into the fewest row splices it can. It never knows
about files, Git, or where its items come from: a view hands it a `VirtualTreeSource` and draws
each row's content in `VirtualTree`. The public API and its contracts are the TSDoc of
`virtual-tree-types.ts`, `virtual-tree-events.ts`, `virtual-tree-drag.ts`, `virtual-tree-find.ts`,
`VirtualTreeModel` and `VirtualTree`.

## Connecting a data source

- `key` is the identity that focus, selection, expansion and view state follow. Make it unique
  across the whole tree and stable across refreshes; a path is a good key for a file tree. An item
  that moves to another parent arrives there as a new row, and its old row leaves when the refresh
  that named it ends.
- `children` returns the items in display order. The engine never sorts, so a view that sorts does
  it in its source.
- Return an array when the children are at hand, as Source Control's changes and Search results
  are: the rows change in the same call, and expanding a row loads and shows its children in one
  splice. Return a promise when they must be fetched, as Explorer's directory reads are: the row
  shows expanded and empty until the children arrive, and once a read has taken 800 ms its twistie
  turns into a spinner until it ends, as in VS Code.
- The model reads one item's children once at a time, and everyone who needs them while the read
  runs shares it. Pass the `AbortSignal` on to the read: it aborts when the row collapses or leaves
  the tree, or when the model is disposed, and an answer after that is dropped. A failed read
  collapses the row and rejects the operation that asked, and expanding the row reads again. Reject
  with an `AbortError` when the source itself cancels a read: the row collapses the same way, but
  the operation settles without an error, as VS Code takes a cancelled read.
- Call `refresh(key)` when the source's data under an item changed, or `refresh(null)` for the top
  level. A collapsed row only forgets its children and fetches them again when it next expands, so
  refreshing a large collapsed folder costs nothing. Expanded rows below the refreshed one fetch
  theirs too; `recursive` also makes collapsed rows below forget theirs. A refresh asked while an
  older read runs waits for it and reads once more, however many refreshes arrive meanwhile, so a
  burst of watcher events costs a folder at most two reads.
- `compressible` turns on compact rows: an expanded item whose only child the source calls
  compressible shares a row with it, as VS Code's Explorer joins a folder with its only subfolder.
  Answer false for files, which VS Code keeps out of compact folders. `compressed` and
  `setCompressed` turn compact rows off and on, as VS Code's Explorer does for screen readers.
- A view restores a tree with `restoreViewState`, which expands the saved rows as they load, and
  calls `dispose` when the tree goes away for good.
- Source callbacks must not call back into the model.

## Rendering a tree

- `VirtualTree` fills its container, which must give it a definite height. A resize observer hands
  it its size, so it reads no layout while it renders or scrolls, and the rows for a new size paint
  in the frame that resized it.
- `renderRow` draws a row's content; the tree draws the row around it: its tile, which shows hover,
  selection, focus and a drop, 8 px a level of indentation from the tile's start, and the twistie
  column, 16 px and 6 px after it. The row's numbers are the
  [visual foundations'](../../../docs/frontend/visual-foundations.md#list-rows-section-headings-and-labels),
  and a view sets none of them again. It runs only when a slot shows
  another row or the row's revision, position, focus, selection or hover changes, which includes the
  characters the find highlights in it, so content that depends on other data subscribes to that
  data itself. Draw a row's inline buttons only while they show, which the row's state tells: hidden
  ones cost every row that scrolls in. No row counts as hovered while the tree scrolls, so the rows
  that pass under a resting pointer draw none. A row that `controlKey` names an element for, such as Source Control's commit input,
  draws no twistie and paints no hover or selection, as VS Code's `force-no-twistie` and
  `force-no-hover`, starts at the tile's start whatever its level, so that a field or a button in it
  is as wide as the tiles around it, and keeps that element while it is in sight, so its controls
  keep their focus and state as rows come and go above it.
- A row that cannot expand and that `alignIconWithTwistie` names draws no twistie either, so the
  icon its content starts with takes the twistie's place and lines up with the twisties of the
  rows beside it, as VS Code's trees align file icons when the file icon theme has none for
  folders; the Explorer names its files, since Seti has no folder icons. Name only rows that start
  with an icon: any other row keeps the room, so its label stays in line with the others.
- Rows are 24 px, `VIRTUAL_TREE_ROW_HEIGHT`, unless `rowHeight` says otherwise. A function reads each row's height
  into a Fenwick index, which answers position and row lookups in O(log n); it is read for every
  row whenever its identity changes or rows change in place, and for inserted rows otherwise, so
  keep it stable and cheap. The index, `HeightIndex`, and the wheel arithmetic below live in
  `src/list-scrolling`, so other lists that scroll as these do, such as the code editor's
  multi-diff, use them without the tree's components and styles.
- `paddingBottom` leaves empty room below the last row that the tree scrolls into, as VS Code's
  lists do; VS Code's Explorer leaves one row's height. The room takes no row, so a click, a context
  menu or a drop there acts on the empty space.
- The scroll offset is model state: `scrollTop`, `setScrollTop` and the view state carry it, so a
  tree shown again opens where it was left, and the view pulls an offset that the rows and the room
  below them no longer reach back within them. Rows that come and go above those in sight leave these
  where they show, unless the tree is at its top; VS Code keeps the offset, which moves them.
  `reveal(key, { relativeTop })` expands a row's parents and asks the view to scroll it into sight as
  VS Code does; a request that arrives before the view has a height waits for it.
- The wheel scrolls as VS Code's lists do, without smoothing: 50 px a notch, Alt five times as far,
  never sideways, and a list keeps every wheel event. The scrollbar is the Panels' scrollbar as the
  Sidebar shows it.
- Expanded rows whose descendants scroll beneath them stick at the top, as VS Code's sticky scroll
  does: outermost first, at most `maxStickyRows`, 7 unless set and 0 for none, and never more than
  40% of the tree's height. A row slides up beneath its parent as its last descendant scrolls past,
  and `renderRow` draws sticky rows too, never focused or selected, with `state.sticky` set, so
  what a row may show only once, such as an input, stays in its own place. Clicking a sticky row
  scrolls its row to just below its ancestors' sticky rows, then focuses, anchors and selects it;
  clicking its twistie also collapses it, with Alt every row below it too. `reveal` keeps a row
  clear of the rows that would stick above it.

## Compact rows

- A compact row's `segments` are its items, outermost first; the row's key, element, expansion and
  loading state are its last item's. Expanding or collapsing the row expands or collapses that
  item, and selection and the anchor hold rows' last items.
- Focus may rest on any item of a compact row: a click on an item's name focuses that item, and
  Left, Right, Home and End move among the items before they collapse, expand or move to another
  row, as in VS Code. The context menu and dragging one row alone take the focused or pressed item.
- Draw a compact row's names with `VirtualTreeSegments`, which takes the names and the row state
  `renderRow` receives. It separates the names with `/`, underlines the focused item's name, lights
  the item a drag would drop on, and makes each item a tree item that the tree names while the item
  has focus; a renderer that draws them otherwise leaves the tree naming an element that does not
  exist. Join the names with `/` for type navigation and the find, as VS Code's Explorer does; the
  find's highlights fall in that label, and `VirtualTreeSegments` splits them among the names:

  ```tsx
  const namesOf = (row: VirtualTreeRow<string, Resource>) =>
  	row.segments.map((segment) => segment.element.name);

  <VirtualTree
  	keyboardNavigationLabel={(row) => namesOf(row).join('/')}
  	label={label}
  	model={model}
  	platform={platform}
  	renderRow={(row, state) => <VirtualTreeSegments names={namesOf(row)} state={state} />}
  />;
  ```

## Keys, clicks and the context menu

- Keys and clicks work as in VS Code's trees: `interaction/tree-keys.ts` holds each platform's keys,
  `interaction/tree-commands.ts` what each does, and `useTreePointer` the clicks. Pass the
  `platform` the Workbench resolves, so the tree answers to that platform's keys.
- Keys act while the tree element itself has focus, which names the focused row through
  `aria-activedescendant`. A control inside a row, a code editor's included, keeps its own keys,
  clicks and context menu, and Tab moves into the focused row's first element with a `tabindex` of
  its own.
- `onOpen` hears each row the tree asks the view to open. A click, Space on a row that does not
  expand, and Shift with an arrow or Select All when it leaves one row selected preview the row and
  keep focus in the tree; Enter, a double click or a middle click opens it for good, and Ctrl, Cmd
  or Alt with a click asks for it beside the current editor. Rows that expand ask too, as in VS
  Code, so a view that opens only files ignores the others. A view whose rows act on a click though
  they expand, as a repository of Source Control's list selects itself, sets `expandsOnTwistieOnly`.
- `keyboardNavigationLabel` turns on type navigation, where typing moves focus to the next row whose
  label starts with the typed word, and the find below. Without it, typing does nothing.
- The view owns the context menu: it wraps the tree in `VirtualTreeMenu` with what
  `useVirtualTreeMenu` returns, which builds a menu for each request and gives the keys back to the
  tree before a chosen command runs, or in a `ContextMenu` trigger of its own. A right click,
  Shift+F10 or the context menu key focuses the row and calls `onContextMenu` with it and the item
  the menu is for, or with `null` on the empty space, before the same `contextmenu` event reaches
  the trigger; from a key it opens at the focused row's bottom-left corner, or below the focused
  item's name in a compact row.
- Name the tree's widget in the shortcut catalog with `keyboardScope`, and the tree registers itself
  as that widget's keyboard scope. While it has focus, the widget's bindings, such as F2 to rename,
  come first; then the tree's own keys, which no wider binding, such as the window's
  `Mod+Shift+Enter`, takes from it:

  ```tsx
  <VirtualTree
  	keyboardScope={{ actionScope, widget: 'explorer' }}
  	label={label}
  	model={model}
  	platform={platform}
  	renderRow={renderRow}
  	onOpen={openRow}
  />
  ```

## Finding rows

- A tree with `keyboardNavigationLabel` has VS Code's tree find. Mod+Alt+F or F3 opens it above the
  rows with its input focused, and the rows take the rest of the tree's height. It highlights the
  rows whose label matches the pattern, or filters the tree down to them and the rows above them,
  matching the pattern's characters in order anywhere in the label or as one run. Its toggles switch
  the mode and the match type; `find` sets what they start as, `highlight` and `fuzzy` unless set,
  as VS Code's settings do by default, and a new default applies at once.
- Every keystroke finds among every loaded item, collapsed or not, and moves focus from the focused
  row to the first match, revealing it in the middle of the view when it is out of sight. While two
  or more rows match, keys that move focus land only on matched rows; Alt with Up, Down, Home or End,
  and Ctrl+Alt+N or P on macOS, reach every row, as VS Code's `focusAny` commands do.
- In the input, Enter returns to the tree and leaves the find open, Up and Down walk the last 100
  patterns, and Down past the newest returns to the tree. Escape, in the input or in the tree,
  closes the find: every row shows again and focus returns to the tree. The find opens again with
  the pattern it closed with, selected. With no find open, Escape runs `onEscape`, the view's own
  Escape, and clears the selection and focus only when that reports it did nothing, as VS Code's
  Explorer cancels a cut before it clears its selection.
- The find says under its input when nothing matched, and announces each pattern's count politely
  through a status region that the tree keeps while it can find. Rows that load or change while a
  pattern applies update the count without announcing it again.
- A label may be several texts, such as a file's name and then its path, which the find tries in
  order: the first that matches stands for the row, and typing matches the first alone.
- `renderRow` receives the characters of the row's `keyboardNavigationLabel` the find matched in
  `state.highlights`, and which of its texts they are in in `state.highlightedLabel`.
  `VirtualTreeLabel` draws a text with them highlighted; put it in an element
  that keeps it one line of text and clips it, such as the Explorer's name element, since the row's
  content is a flex container that would make each part an item of its own. `VirtualTreeSegments`
  highlights its names itself.
- `find.provider` connects an asynchronous source, as VS Code's Explorer finds files that never
  loaded through its search. The tree still finds among the loaded rows on every keystroke, and
  asks the provider once typing rests for 250 ms, one request at a time, with only the latest
  pattern waiting behind it. A newer pattern, closing the find or unmounting the tree aborts the
  request's `signal`, and its answer is dropped. Load what the provider found into the model before
  answering, for example by expanding the folders that hold it, so the tree finds those rows too.
  The answer's `matchCount` and `warning` replace the tree's own count and message, its `isMatch`
  adds rows that keys may land on, and while filtering, `isVisible` may hide rows until the next
  answer or a change of mode. `startSession` runs before a session's first request, and
  `endSession` once the input empties or the tree goes. Emptying the input while filtering leaves
  the rows filtered until `endSession` settles, so the provider takes back what it loaded first, as
  VS Code's asynchronous find does. A provider that rejects leaves the rows and the message as they
  were, so it reports its own failures:

  ```tsx
  <VirtualTree
  	find={{
  		provider: {
  			find: async (pattern, { matchType }, signal) => {
  				const found = await searchFiles(pattern, { limit: 512, matchType, signal });
  				await loadFolders(model, found, signal);
  				const keys = new Set(found.map((file) => file.path));
  				return {
  					isMatch: (row) => keys.has(row.key),
  					matchCount: found.length,
  					warning: found.length === 512 ? limitWarning : undefined,
  				};
  			},
  		},
  	}}
  	keyboardNavigationLabel={(row) => row.element.name}
  	label={label}
  	model={model}
  	platform={platform}
  	renderRow={renderRow}
  />
  ```

## Dragging rows

- `dragAndDrop` turns on dragging rows and dropping on them; each of its parts is optional,
  and the drag itself is [Pointer drag](pointer-drag.md)'s. Its parts take items, so a compact row
  drags and takes drops for one of its items. `drag` makes the cargo for the rows a press drags: a
  selected row drags the whole selection in tree order, any other row drags alone, and neither
  changes the selection, as in VS Code; one compact row that drags alone carries the item whose name
  was pressed. `drag` also receives the pressed item, for a tree some of whose rows start no drag. A
  sticky row takes drops for its row but starts no drag.
- `over` answers whether the drag may drop on a row, or on the tree for null, and how the tree shows
  it. Answer for a folder with the default `down`, which lights the row and its visible rows, and
  with `autoExpand`, which expands the row once the drag has rested on it for 500 ms; answer for a
  file with `up`, which lights its folder, or the whole tree for a top-level file, as VS Code's
  Explorer does. Over the name of an item that a compact row joins, `over` hears that item, and an
  accepted drop lights its name alone while `autoExpand` still expands the row. `drop` receives the
  item the drag was released on, not the folder it bubbled to, so the view resolves where the drop
  goes and invokes its Action. In a list whose rows have an order, answer with `between`, which shows
  a line at the half of the row the pointer is on and gives `drop` that side:

  ```tsx
  const resources = new PointerDragKind<readonly Resource[]>();

  const dragAndDrop: VirtualTreeDragAndDrop<string, Resource> = {
  	drag: (items) =>
  		resources.carry(
  			items.map((item) => item.element),
  			dragLabel(items),
  		),
  	over: (drag, target) => {
  		if (resources.read(drag) === undefined) return null;
  		return target?.collapsible === true ? { autoExpand: true } : { bubble: 'up' };
  	},
  	drop: (drag, target) => {
  		const dropped = resources.read(drag);
  		if (dropped !== undefined) moveResources(dropped, folderOf(target), drag.modifiers);
  	},
  };
  ```

- `takes` names the drags the tree takes at all. Any other drag goes through to the drop target
  around the tree, as a whole Tab or Area dragged to the File Bar's edge reaches the File Bar; without
  `takes` the tree takes every drag and refuses through `over`.
- `reorder` lets a drag put the rows of a flat list in another order, each row sliding to its place
  as the drag moves; `drag` then makes only what the rows carry elsewhere. Every row of the list
  mounts while such a drag lasts, so give it only to a list that stays short.
- While a drag is over the tree, the tree scrolls within 35 px of its top or bottom edge, faster
  nearer the edge, as VS Code's lists do, whether or not the view takes the drop there.

## Row hovers

- A row says what VS Code's list shows over it: an element of its content with `data-tree-hover`
  shows that text below itself, and a row without one shows the card `hoverCard` draws, beside the
  tree. Rows mount no tooltip of their own, since one set of listeners and one hover serve the tree
  however many rows it has; a control in a row that is a tooltip's trigger keeps its own.
- The focused row's shows with `Mod+K Mod+I` and takes the keys: the first text its content says,
  else its card. Say a row's main text before the texts of its parts for that reason.
- A press, a drag, a context menu and a scroll hide it, and so does a change that takes the row from
  under the pointer, so content may change its text at any time without closing anything.

## Performance constraints

- `key` and `hasChildren` run for every child on every refresh of its parent; keep them
  constant-time and free of allocation.
- Return the same item object for an item that did not change. A new object under an existing key
  updates the row in place and bumps its `revision`, so a renderer draws it again, though no splice
  is sent.
- A refresh whose children keep their order merges in linear time, comparing each key with the old
  child in the same place; children that move cost O(n log n) to place, and only the rows that moved
  are respliced. The key index hashes a key once, when its row is created, which is most of the cost
  of a first load.
- `rowAt` allocates nothing, and the row object stays the same while its key stays in the tree.
  `indexOf` is constant-time for rows above the last splice; the first lookup below it walks from
  the splice to the row once.
- Listeners hear an operation's events once it has finished: at most one `rows` event, then its
  collapse, focus, selection, anchor and scroll events, and a reveal request last, once the rows it
  names are in place. A renderer reads only the rows it shows; `{ kind: 'rows', splices: [] }`
  means rows changed in place.
- Only the rows in sight have elements, plus the focused row while it is scrolled away, so
  `aria-activedescendant` always names an element. Slot `s` shows the row whose index leaves
  remainder `s`, so a row that scrolls in takes the element of the row that scrolled out, and a
  frame of scrolling renders only the rows it brings in. Keep `renderRow` cheap: a fast scroll calls
  it for every row in sight. A row that `controlKey` names takes no slot: a frame that brings one in
  or out renders the rows it names and no others.
- Hand a component the row's `element` and the state it draws, never the row. A row links to its
  parent's children, and React's development build diffs a component's changed props a few levels
  deep on every render, so a row prop walks a large folder's children whenever the component draws
  another row; the tree's own row element takes plain values for that reason.
- The tree hears a drag on every frame but asks `over` again only when the row under the pointer or
  the keys held change, so `over` may read the whole payload. A drag from a selection collects its
  rows once, when it starts.
- The find matches labels in slices of 8 ms with a task between them, so a keystroke never blocks
  input however many items are loaded, and the rows keep showing the applied find until the new
  pattern has matched every item. A pattern that extends the applied one looks only at the items
  that matched it. A keystroke only tests labels; the characters to highlight are scored when a row
  in sight asks for them.
- `keyboardNavigationLabel` runs for every item a pattern looks at, so keep it cheap, and make it
  depend only on the row's items: the find matches a row again only when its items change.
- `pnpm --filter @orchbee/web benchmark:virtual-tree` times the model's
  [performance targets](#performance-targets) and the height index; run it before and after a change
  to the model or the index.
  `pnpm --filter @orchbee/web test:system virtual-tree` checks which row elements exist, how keys,
  clicks and the context menu act, how rows drag and take drops and how compact rows act on their
  items, and how the find opens, highlights, filters and closes, and prints the render benchmark:
  expanding the folder of 100,000 files to its painted frame, selecting all of it, with the
  select-all key from one of its files too, a typed character that matches no row, starting a drag
  from all 100,003 rows selected, typing into the find over it in each mode, with each keystroke's
  own task, its painted frame and the longest task until then, and scrolling it at fixed speeds, with
  each frame's script time, long tasks and the layouts that script forced. It needs an installed
  Playwright Chromium.

## Performance targets

The model runs in Node over 100,000 rows with labels like `file-123.ts`, or 1,000 folders of 100 files,
with 2 warm-up runs and the median of 7; rendering runs in a Desktop development build, with long-task
observation and frame intervals under fixed-speed scroll. VS Code's numbers are its model's at the
[pinned commit](file-bar.md#what-specifies-the-behavior), on the same scenarios. Ours are from
`a9af9d20e` on a Ryzen AI 9 HX 470 under Windows 11: the model's in Node 22.23.3, the rendering's on
the render benchmark's page, built for production, at 60 Hz, where a painted frame includes the wait
for the display. [The File Bar](file-bar.md#measured-performance) has those of its views' rows.

| Metric                                                    | Target                                           | VS Code                        | Measured                                   |
| --------------------------------------------------------- | ------------------------------------------------ | ------------------------------ | ------------------------------------------ |
| Expand a node with 100,000 children, model                | ≤5 ms, one splice                                | 1.6 ms                         | 1.5 ms                                     |
| Same, to the first painted frame                          | ≤1 frame (16.7 ms)                               | Not measured                   | 6.4 ms of work, painted at 19 ms           |
| Collapse any node, model                                  | ≤1 ms                                            | 0.02 ms                        | 0.04 ms                                    |
| Insert 100,000 nodes, model                               | ≤25 ms, one splice                               | 13.6–19.2 ms                   | 40–43 ms                                   |
| Script per scroll frame                                   | ≤4 ms, no forced layout, no long task over 50 ms | Not measured                   | 1.2 ms at 1,100 px a frame, 1.8 ms at most |
| Live row elements                                         | Visible rows and the focused row                 | Visible rows                   | As the target                              |
| Variable-height lookup at 100,000 rows                    | O(log n), ≤2 µs                                  | 77 µs                          | 0.13 µs                                    |
| Select all of 100,000 siblings, with the painted frame    | ≤50 ms, O(n)                                     | 34.8 s for index mapping alone | 18 ms                                      |
| Identity refresh, 100,000 children, 10% scattered changes | ≤100 ms, merged splices                          | 11.9 s, 10,000 splices         | 31 ms                                      |
| Identity refresh, 100,000 unchanged                       | No splice, ≤30 ms                                | 26.7 ms                        | 8–19 ms                                    |
| Find keystroke over 100,000 nodes                         | ≤16 ms per slice; input never blocks             | 13–42 ms                       | 10 ms, 14 ms at most                       |
| Concurrent loads of one node                              | One request; no indicator before 800 ms          | Same                           | As the target                              |

An insertion misses its target: hashing the new keys takes most of it. VS Code's numbers there are of
the model without identities; the one its trees use takes 88 ms for 100,000 leaves.

## Decisions

- **The node is the row.** Reading rows allocates nothing and a row keeps its identity, where a row
  snapshot per change would cost O(n) for every expansion.
- **Row indexes are cached, not indexed.** A row remembers its last index and a watermark marks
  where the cache stops being trustworthy, so lookups above a splice cost nothing. An
  order-statistic tree would make every lookup O(log n) to speed up only the first one after a
  splice.
- **A refresh rewrites its rows once.** VS Code's identity refresh sends one list splice per change,
  10,000 of them for 10% scattered changes among 100,000 children. Here the merge rebuilds the
  parent's row range in one copy and reports splices composed into final positions: changes fewer
  than eight rows apart merge, and more than 16 in one range or 64 in one operation become one
  replacement, which a renderer handles faster than many small splices.
- **Moved children are the complement of a longest increasing run** of their old positions, so the
  fewest rows are reported as moved.
- **Recursive expansion follows the source.** VS Code's object tree holds every node and expands
  them all, while its asynchronous tree collapses stale descendants back. Here stale descendants
  load when the source answered their parent synchronously, so an in-memory tree expands whole, and
  stay collapsed when it answered asynchronously, so a recursive expansion never starts a fetch per
  folder.
- **A refresh never takes an answer older than itself.** Each read is stamped with the refresh count
  when it starts: an expansion shares any running read, a refresh only one that started after it was
  asked, and the rest share one follow-up read that starts when the running one ends. VS Code's
  asynchronous tree waits for an intersecting refresh and then refreshes again for each caller, so
  refreshes during one read cost a read each; aborting the running read instead would starve a
  folder whose watcher fires faster than it reads.
- **Collapsing aborts the read.** VS Code lets a collapsed row's read finish; here collapsing aborts
  it. A refresh it aborted, like a failed read, leaves the row stale, so the next expansion reads
  again instead of showing children the read was meant to replace. VS Code keeps the old children of
  a failed row and shows them on the next expansion without reading.
- **A key under a new parent wins.** The node it displaces leaves with its subtree when the refresh
  ends; a key that would make a row its own ancestor is skipped, and a key repeated in one list keeps
  its first row. VS Code leaves these cases undefined, and silent duplicates would corrupt focus and
  selection.
- **The view's first frame has rows.** The root hears its slot count in the layout phase, where an
  external-store subscription would hear the first size only after passive Effects, a frame late.
- **Traits follow keys.** Focus, anchor and selection survive collapse and drop only when their key
  leaves the tree. The selection is a set snapshot, so selecting all of 100,000 rows is one O(n)
  pass, where VS Code's mapping of every element back to a list index is O(n²).
- **Sticky rows are hidden from assistive technology.** They repeat rows the tree already lists, and
  VS Code's copies reuse the rows' ids, which leaves two elements with one id.
- **A reveal clears at most 40% of the tree.** VS Code pads a reveal by every ancestor up to the row
  limit, so in a short tree the padding can push the row out of sight; here the padding counts the
  same ancestors only while they fit the sticky rows' share.
- **A sticky click also sets the anchor**, so a Shift-click after it extends from the row clicked;
  VS Code moves focus and selection and leaves the anchor where it was.
- **Sticky rows show the default cursor**, as every row does; VS Code's pointer stays with links.
- **Keys act only while the tree itself has focus.** VS Code's list commands also run while a button
  inside a row has focus, moving list focus away from the control that holds DOM focus; here every
  control inside a row keeps its keys.
- **A tree yields the same keys whatever its state.** VS Code resolves each key against context keys
  at the moment it is pressed, so Escape with nothing selected or focused reaches its other bindings;
  a keyboard scope declares its keys once, so such a key goes to the tree, which leaves it unused.
  No wider binding uses one of these keys today.
- **Select All starts from the selected row that shows highest.** VS Code starts from the first row
  of its selection, in the order the rows were selected, which is the same row unless a row joined
  the selection above it later.
- **The open and expand modes are VS Code's defaults.** A click opens its row and a click on an
  expandable row's label toggles it, as `workbench.list.openMode` and `workbench.tree.expandMode`
  set by default; the File Bar has neither setting.
- **A row is a tile.** VS Code paints hover, selection and focus across the list's whole width, in
  rows of 22 px; here a row is 24 px and paints them on a tile 8 px in from the list's edges and
  1 px short of its neighbors, so rows selected together read as a stack. The pointer and the keys
  still reach a row across the whole width. A row that starts with a lead, such as a graph's lanes,
  starts at the tile's start, and a drop between two rows draws its line as wide as the tiles.
- **The focus ring shows once a key is pressed.** The focused row's ring follows `:focus-visible`,
  so a click shows the selection without a ring and the next key shows it. VS Code outlines the
  focused row whenever the list has focus.
- **Rows stay in slot order in the document.** The rows in sight are in the document in slot order,
  which starts at whichever row's index leaves remainder zero, so a screen reader's browse mode
  reads them from there; VS Code keeps rows in visual order. The tree's own navigation is
  unaffected, since `aria-activedescendant`, level, position and set size name the focused row, and
  keeping visual order would move elements on every scrolled frame.
- **Rows drag with the pointer.** VS Code's lists use the browser's drag and drop; these trees use
  [Pointer drag](pointer-drag.md), so a drag shows Orchbee's `grabbing` cursor and label and carries
  live rows.
- **The row under the pointer has the last word.** When a row's answer bubbles up, VS Code asks the
  view again about the parent and lets that answer decide; here the first answer decides, since a
  view that bubbles a file up already knows its folder.
- **A drop lights rows with the hover color.** No theme defines a drop color, and one would take a
  role in every named theme; while a drag holds the pointer no row shows hover, so the color is
  free, and it covers the selection as VS Code's `list.dropBackground` does.
- **Edge scrolling stops once the pointer leaves the tree.** VS Code's lists keep scrolling for a
  second after the last `dragover`; here the tree scrolls only while it hears the drag.
- **Sticky rows neither drag nor light up**, as in VS Code, though each takes drops for its row.
- **Only expanded items join.** An item joins its only child's row while it is expanded, and
  collapsing a compact row collapses its last item, so the row stays whole. VS Code's compressed
  tree joins a loaded item with its only child whatever their state, and turning compact rows off
  gives every item the row's state; here each item keeps its own, so a collapsed compact row that
  comes apart shows the path down to its collapsed last item.
- **Focus stays on its item.** The focused item of a compact row stays focused while the row draws
  again, and while the row comes apart or joins others, as long as the item shows. VS Code keeps the
  focused name in the row's rendered template, so the last name takes focus back whenever the row
  renders again.
- **Each item is announced at its own level.** VS Code announces a compact row's names at the
  row's depth plus their index, which is wrong for a compact row inside another; here each item
  announces its own level, its place among its siblings and whether its row is selected. Its label
  is localized and names its parents in the row as a list, where VS Code joins them with spaces
  after an English "compact".
- **A drag carries the item it was pressed on.** VS Code reads the name under the point where the
  browser's drag starts; a pointer drag starts once the pointer is 10 px away, which can be over
  another name, so the tree keeps the item the press landed on.
- **The find takes the rows' top.** VS Code floats its find widget over the top of the tree, where
  it can be dragged aside; in the File Bar's narrow lists it would cover the first rows, which a
  find focuses most often, so the find takes its height from the rows while it is open.
- **The find matches in slices.** VS Code refilters the whole tree in one task, 13 to 42 ms a
  keystroke over 100,000 rows; here no task of a keystroke runs longer than a slice and the input's
  own work, and the rows keep the previous find for the frame or two the slices take.
- **Model changes update the find quietly.** VS Code announces the count again whenever the model
  changes while a pattern applies, so every folder that loads repeats it; here only a pattern, a
  mode or a match type announces.
- **Keys keep to the tree's matches while a provider works.** VS Code lets keys land on every row
  until the provider's first answer, and then on rows it or the tree matched; here the tree's own
  matches hold until the answer arrives.
- **A recalled pattern is not announced.** VS Code's history input box announces each pattern Up or
  Down recalls; here the input's new value speaks for itself, and the count follows as for any
  pattern.
- **Matches use the link color.** VS Code paints them with `list.highlightForeground`, a link blue in
  its themes; no Orchbee theme defines a highlight role, so they take the text link role that every
  theme defines.
- **A keyboard context menu goes through the view's trigger.** The tree dispatches a `contextmenu`
  event at the focused row's corner once the key is released and prevents the key's default, so the
  browser's own menu event for the key never arrives. VS Code's list raises its own context menu
  event and calls the menu service directly.
