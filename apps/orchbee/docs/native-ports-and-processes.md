# Ports & Processes page

The TUI shows the Session's Ports & Processes page in its Panel, in the layout and in a floating
window alike. The Server decides
[what is a service and what a stop ends](../../orchbee-server/docs/ports-and-processes.md); the TUI
lists what it is told and never looks at a process itself.

The category is the content's, so every window shows the same one. The cursor, folds, order, filter
and scroll are this window's and go with it: two people looking at one page keep their own places.

## Reading

- A category has a State stream only while a frame of this window shows a page on it, since the
  Server reads every machine, remote ones included, for as long as anyone watches. A page behind
  another Tab or covered whole by a floating window has none.
- The other programs are asked for only while their fold is open or a filter stands: naming every
  listener of a machine is the part of a reading that no list needs at rest.
- While a stream comes back, the page keeps the last report. An empty list would say that nothing
  runs.
- Terminals and Agents go by the names the sidebar and the Tabs show. The sidebar's sources are read
  while a page is on screen even where the sidebar is hidden.

## A row stays where it is

People aim at rows whose numbers change every two seconds, so the page moves nothing without need.
The cursor follows the service or process it stands on, never a place in the list, and the list
keeps the rows that stay as far up as they were. In Processes a row passes its neighbor only once it
leads by more than 5 percent, and by 1 percent of a core or 1 MB: below that, programs that do
nothing trade places all day. Rows that are equal stand by memory. No row changes places for three
seconds after a key, a press or a movement of the pointer over the list, nor while a row's menu or
question is open. A pointer that merely rests there holds nothing: it may have been left there. A
column or direction a person chooses orders the list at once, and so does showing a list that was
not on screen.

What there is to say about a machine stands below the list, so that no row moves when a machine goes
away or comes back, and keeps its height while the machine is tried again and again.

A filter opens every fold, since what it finds would otherwise stay hidden, and leaves the person's
own folds as they were for when it goes. Only the fold of the row the cursor stands on stays open
then: a person who found something wants to see it in its place.

## Actions

A row's own press opens a service as `Ctrl`+click on its address in its terminal does, by the same
[link setting](native-mouse-input.md#link-activation). It always opens the service's own port on
the service's own machine, never the forwarded one, which only the system browser needs.

- A stop needs no question unless its terminal ends with it: a service is started again by one
  command. Ending a process always asks, since only its owner knows what it holds unsaved.
- What was told to end says so for nine seconds: its machine lets it end by itself for five, and the
  next reading can take the rest. After that the row says it still runs and offers the action again.
- On a machine that cannot be reached, what the page itself knows still works: copying, going to the
  terminal, and ending a forward, which this computer holds. Its notice says why and connects it as
  its button in Settings › Machines does, which the machine manager carries out for both.
- An action that failed says why below its row until the person's next one, where they look, instead
  of on the status line.

The page has every key no binding takes while its Panel has the keyboard, and drops those it has no
use for: there is no program below it that they could reach.

## Adding an action

An action is one `Act` in `processes_page::values`, where `offers` sets which rows have it and in
which order, and `Waits::allow` what holds it back. Its words are in `localization::processes_page`,
its identity in `action_projection::menu` and in the
[action identity registry](../../../schemas/workbench/v1/workbench-action-identities-v1.json), its
key in `processes_page::keys`, and what it does in `workbench_client::ui::processes_page::actions`.
