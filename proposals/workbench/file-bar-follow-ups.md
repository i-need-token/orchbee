# File Bar Follow-ups

| Field             | Value                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status            | Not started. Each part waits until the File Bar has shipped                                                                                                                                                     |
| Owner             | `@orchbee/web` Workbench maintainers; `@orchbee/desktop` maintainers for hot exit; `apps/orchbee/crates/workbench-client` maintainers for the TUI; `orchbee-files` maintainers for pasting onto another machine |
| Current authority | [File Bar](../../apps/web/docs/file-bar.md), [`orchbee-files`](../../apps/orchbee-files/README.md) and Desktop's [unsaved edits](../../apps/desktop/docs/window-lifecycle.md#unsaved-edits)                     |
| Exit condition    | Once each part is delivered or dropped, delete this page                                                                                                                                                        |

## Hot exit

The first of these once the File Bar has shipped. Unsaved edits would outlive a quit, a restart
and the end of the operating system's session, where today only a reload keeps them, in Desktop
Main's memory ([unsaved edits](../../apps/desktop/docs/window-lifecycle.md#unsaved-edits)). Kept on
disk, they become durable data, so where they live and when they go need the owner's acceptance.
The alternative not taken holds Windows' session end (`query-session-end`) to show the save
question behind Windows' blocking screen.

## The TUI's File Bar

After the Desktop's File Bar has been released and used for a while. The sketch: a column on either
side, toggled by prefix `e`, with the three views as TUI lists; files and diffs in an overlay pane
with a read-only viewer; editing handed to `$EDITOR` in a new Tab; and the same Action IDs and scope
rules over the same protocol, which is client-neutral and needs no change
([terminal interface](../../apps/web/docs/file-bar.md#terminal-interface)). The [Git
graph](../../apps/web/docs/git-graph.md#terminal-interface) follows in an overlay pane, its lines
drawn in character cells beside the commits, and asks before a change what the Desktop asks.

## Pasting onto another machine

Paste is disabled for items copied on another machine. It composes from the existing export and
import, without a new operation in `orchbee-files`.

## A browser host

Desktop is the only host. A browser host would follow VS Code for the web behind a host capability:
auto-save after `1000ms`, `beforeunload` while edits are unsaved, and Upload… and downloads.
