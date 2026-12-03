# Session switcher

The Session switcher shows this computer's Sessions in a window or the TUI, switches it to one,
and creates, renames, stops and deletes one. `session_control` reads the Sessions and makes those
changes for the `session` commands and the switcher alike, so a Session the switcher stops or
deletes ends as `session stop` and `session delete` end it. Rename sets only the display name; a
Session's name is its folder and runtime name and never changes.

Development and test builds offer the switcher, and a release build withholds it; see
[release-withheld surfaces](../README.md#release-withheld-surfaces). Offering it in a release is a
change to `session_control::switcher_offered()` alone.

## Desktop sessions process

The desktop window reaches this computer's Sessions through `orchbee --desktop-sessions`, which its
Main starts once with pipes and keeps for Desktop's life. Like the
[machines process](machines.md#desktop-machines-process), it is an internal pairing of one build,
so its name carries no version and a release may change it. Main starts it with `ORCHBEE_SESSION`
naming the window's Session where Desktop names one, and the process reports the Session its
environment names, which the window shows until the person switches. Every line is one UTF-8 JSON
object ended by LF with `"version": 1`. Main's lines are at most 16 KiB, and a longer one is
discarded up to its LF; a line of another shape is dropped with a diagnostic on standard error, and
answered `refused` with `malformed` when it carried a request number. Its standard input ending
ends it.

| From    | `kind`     | Members                        | Meaning                                                                                                                          |
| ------- | ---------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Process | `started`  | `available`, `session`         | Its first line; `available` is `false` where the build withholds the switcher, and the process exits                             |
| Process | `sessions` | `sessions`                     | Every Session but one being deleted, `default` first and the rest in the order they were made, whenever the list changes         |
| Process | `answer`   | `request`, `outcome`, `reason` | How a request ended: `done`, `refused` with the reason `session` gives, or `failed` with the stage that failed                   |
| Main    | `refresh`  |                                | Read the list again at once, as the menu asks when it opens                                                                      |
| Main    | `request`  | `request`, `intent`            | One change, under a number from 1 to 2⁵³ − 1 that its answer repeats; the process carries requests out side by side as they come |

A Session is its `name`, `label` (its display name, or null), `state`, `terminals` (how many
its Server runs, or null while none answers) and `agents` (the Agents its Server lists in its
[`query` answer](../../../schemas/connection/README.md#messages), as that answer spells them, or
null while none answers or lists them), and `machines` (how many of those terminals run on each
machine other than this computer and whether its remote node serves them, as that answer counts
them, or null while none answers or says; for a stopped Session, how many its
[binding record](../../orchbee-server/docs/workbench-checkpoint.md#binding-record) says still run on
each machine, none of them reachable, which its Delete confirmation says a deletion leaves running
there). One line carries at most 256 Agents, and a Session whose
Agents would pass that carries null. `state` is `running`, `starting`, `stopping` or
`stopped`; a Session the read cannot place reads `stopped`, since switching to it starts it and a
start that fails says why. An intent is `create` with `name`, `label` and `copy` (the Session whose
settings and saved machines it copies, or null for the defaults), `rename` with `name` and `label`
(null clears it), `stop` with `name`, or `delete` with `name`.

The process reads every Session about every one and a half seconds without starting one, and at
once when Main asks or a request ends, because Sessions start and stop from processes that tell no
one: `session` commands, a TUI, an Agent. A stop and a deletion run in the process, as `session
stop` and `session delete` run them, rather than through the page's Server connection, because the
switcher acts on Sessions the window does not show. A stop answers once the Session has stopped,
and the Session reads `stopping` meanwhile, even while its Server still answers.
A switch never reaches the process: Main carries it out, as the
[Desktop README](../../desktop/README.md#session-switching) describes.

## Sessions in the background

A Session the window or TUI does not show is in the background. While one of its Agents needs
attention, failed, or finished a turn no one has looked at since, as its Server's `agents` say, the
switcher shows the unread dot after the Session's label in the menu and after the current Session's
label on the switcher itself; the desktop switcher's tooltip says, for each such Session, how many
of its Agents ask for each. The dot follows the Agents, so it goes once they no longer ask, and a
Session the window or TUI shows marks its Agents on its sidebar and Tabs instead. A stopped Session
has no Agents to list.

Their Agents notify as the shown Session's do, under the same profile, delay and transitions, read
from each reading's `agents`: a finished turn, or a new request for input. The body begins with the
Session's label, as a shown Session's body does while two or more Sessions exist, such as
`Personal · Blog redesign · Fix the login page · Panel 1 · Main terminal` on the desktop. Nothing on
screen shows those Agents, so no paint withholds one; an Agent first read, and every Agent after a
switch, is a baseline, so a switch raises nothing. Opening the notification shows its Session and
then that Agent. The TUI's card, by a click or `Ctrl+b o`, switches and then
[opens the Agent](windows-notifications.md#opening-the-notification-target) through the same checks
as a shown Session's card. A desktop notification switches the window, whose next document opens at
that terminal's Tab and Panel while the Session still holds it, as a relaunched window opens at its
place.

## In the TUI

`Ctrl+b s` opens the switcher's menu, centered, at every presentable tier, and the switcher control
opens it where the [shell layout](tui-shell-layout.md#session-switcher-control) places one. The `s`
has no binding of its own to configure: it opens the menu unless a configured binding takes
`Ctrl+b s`. In the menu `Enter` switches to the row under the cursor, and `→` or the row's `▸`
opens its actions, which `←` and `Esc` close; a right-click stays reserved, as
[mouse input](../../../docs/tui/mouse-input.md) keeps it. The TUI reads the Sessions as the desktop
sessions process does, through `session_control`, about every one and a half seconds, and at once
when the menu opens, a change ends or its Session's Server is lost, so that it marks the
[Sessions in the background](#sessions-in-the-background) and a notification knows whether two or
more Sessions exist; it carries out a change on its own thread.

A switch starts the Session when it is stopped and opens what the Session holds, as a later desktop
document does: a Session holding no Workspace shows the no-Workspace entry. The Session this TUI
leaves keeps running, and its surface stays on screen until the new one can draw; a switch that
fails leaves it there and says "Couldn't open the Session.", and `Esc` while one runs abandons it,
as picking another Session or leaving the TUI does. A Session an abandoned switch started stops
again once the TUI neither shows it nor opens it, and one that already ran keeps running; the
stopped page's Start, whose point is to start its Session, keeps the Session it started. A Session
whose terminal this TUI runs in is refused, since the TUI would show its own terminal.
Once a switch lands, every later start, route and command of the process names the new Session,
as does the command that reopens this TUI after it exits.

When the Session this TUI shows stops, by its switcher, `session stop` or the tray, the TUI stays.
Once a reading finds the Session stopped while nothing serves it, its page stands in for the Tabs
and terminals: "This Session is stopped", what Start brings back, and Start, which `Enter` presses.
The sidebar keeps the switcher control, its toggle, Settings and Help; the Tab strip shows no Tabs,
and no key or paste reaches a terminal. Start runs a switch to the same Session. A Server that
serves the Session again while the TUI [waits for one](machines.md#session-carrier), such as one
someone else started, brings its terminals back without Start.
