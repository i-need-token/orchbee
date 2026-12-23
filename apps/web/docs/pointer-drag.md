# Pointer drag

`src/pointer-drag/` drags things inside the window with the pointer, such as the File Bar's rows. It
turns a press into a drag, shows the drag's label and the `grabbing` cursor, finds the drop target
under the pointer, and ends the drag with a drop or a cancel. It never decides what a drop does: a
target's `drop` hands it to the target's owner, which runs an Action where another invocation path
has the same result, as [Frontend Actions](../../../docs/frontend/actions.md) asks. Files dragged in
from outside Orchbee arrive as the browser's own drag events, which it turns into the same drags for
the targets that take them. The API and its contracts are the TSDoc of `startPointerDrag`,
`carryPointerDrag`, `followReorderPress`, `PointerDragKind`, `registerPointerDropTarget`,
`registerSystemFileDropTarget`, `PointerDragCarrier`, `runningPointerDrags`, `dragScrollStep` and
`pointer-drag-types.ts`. A drag that moves by its own pointer and draws its own label with
`PointerDragLabel`, as a whole Panel's does, lets the targets hear it through a `PointerDragCarrier`
without a label, and gives it the `aim` by which it finds the targets marked `byImage`; once it stops
drawing that label, it shows the carrier's and hands the drag to `carryPointerDrag`, which runs it to
its end as `startPointerDrag` runs one, by the pointer alone. A Tab Strip drag that leaves its strip is handed
over the same way, through the strip's `onDragDetach`.

## Dragging from a surface and dropping on one

- Call `startPointerDrag` from a source's `pointerdown` handler with the element that holds the
  press. `start` runs once the pointer has traveled the Tab Strip's 10 px, so make the cargo there,
  however large the selection is; return null to leave the press a click.
- `followReorderPress` reorders a list's items along the list, as the file tabs and the open editors
  do, with the squeeze motion of the [direct reorder
  vocabulary](../../../docs/frontend/experience-components.md#direct-reorder-vocabulary), and carries
  its cargo to the targets outside the list.
- Give each kind of payload one `PointerDragKind`, exported by the module that owns the payload. A
  source wraps its payload with `carry`, and a target reads it back with `read` and refuses a drag
  of a kind it does not take. Payloads never leave the window, so they stay live objects.
- Register a target's element with `registerPointerDropTarget` while it is mounted, and call the
  returned function when it unmounts. The innermost registered element under the pointer takes the
  drag, unless its target's `takes` turns the drag's kind away, which lets the drag through to the
  target around it, as a terminal that takes only the File Bar's files lets a dragged Panel content
  through to its Panel. `over` runs on every frame while the drag is over the element, so cache its answer by what
  it depends on, as the virtual tree caches it by row and keys held.
- A surface that floats over the places a drag drops on, such as a picture in picture, reads
  `runningPointerDrags` and lets a running drag through to them, unless it takes that drag itself. A
  drag that draws its own label counts itself there while it runs, as a whole Panel's does.
- Register an element that also takes files from outside with `registerSystemFileDropTarget` and the
  same target. Such a drag is of the kind `SYSTEM_FILE_DRAG`, whose payload holds the drop's
  `DataTransfer` once it drops; read what it carries before `drop` returns.

## Decisions

- **Pointer events, not the browser's drag and drop.** A browser drag shows the system's cursor and
  a snapshot for its image and carries only strings; a pointer drag shows the `grabbing` cursor
  every Orchbee drag shows, draws its label with the theme, and carries live objects. Only the
  browser's drag brings files in from outside, so its events stand in for the pointer there: the
  system draws that drag, and Escape and the keys held belong to it.
- **Every key belongs to the drag.** A key pressed during a drag changes only the modifiers its
  targets read, and Escape cancels; no binding beneath hears it, as none hears keys during a system
  drag.
- **A press that dragged never clicks.** Its release swallows the click it causes, after a drop
  and after a cancel by Escape or by the window losing focus alike, so the row beneath is neither
  selected nor opened. A pointer the browser took, or that pressed again before its release
  arrived, has no click left to swallow, so the next press clicks as usual.
- **The target under the pointer hears the drag on every frame**, not only on pointer moves, so a
  list that scrolls or a folder that expands beneath a still pointer updates its feedback, as the
  browser repeats `dragover`.
- **Every drag shows its name beside the pointer, and the pointer aims.** A picture of what moves,
  such as a card of a dragged Panel, covers the places it could land and leaves the person guessing
  which part of it aims, so every drag shows only its label, as VS Code shows an editor's name, and
  a release lands where the pointer is. A drag whose own layout carries it, as a whole Panel's does
  in its Tab, draws the same label with `PointerDragLabel`, and its places tell no words either: a
  place shows only in the accent's tint, or as room that opens where a Tab would go.
- **A drag whose place leaves the window ends.** When the registered element the drag is over
  leaves the document, as an Area another window closes does, the drag cancels as Escape cancels it,
  and a release at that moment drops nothing: what the person aimed at is gone, and whatever took its
  place was never chosen. A drag that its own layout carries, as a whole Panel's is in its Tab,
  ignores this while that layout rearranges itself beneath it, and ends by it once it goes on by
  itself.
- **The label is a pill 10 px right of and below the pointer**, where VS Code places its drag
  image's label, above every layer, as the system draws a drag image. While a drop where the pointer
  is would copy, the label starts with a plus sign, as the cursor of every Orchbee drag stays
  `grabbing`. Only a place whose target answers `forbidden`, one this drag can never drop on, shows
  `no-drop` instead.

## Browser behavior it relies on

- Chromium dispatches `click` in the same task as the `pointerup` that causes it, so a capture
  listener removed by a zero-delay timeout swallows exactly that click.
- While the source holds the pointer's capture, Chromium keeps `:hover` on the source, so nothing
  beneath shows hover during a drag and a target shows only its drop feedback.
- Chromium names the element a drag enters as the `relatedTarget` of `dragleave`, and fires it at the
  element the drag was over even when that element has left the document, where no ancestor hears it.
