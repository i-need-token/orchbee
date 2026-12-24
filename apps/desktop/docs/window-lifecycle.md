# Desktop Window Lifecycle

## Problem and scope

Desktop now owns the minimum durable window lifecycle expected by a terminal user: maximize/restore,
native full-screen toggling, safe normal bounds restoration, and one semantic Action path for menu
selection and menu accelerators.

This contract is limited to the current single local Desktop window. Multi-window identity, moving
tabs between windows, Quick Terminal, always-on-top, native title-bar replication, and renderer or
Host authority over window state remain out of scope.

## Ownership and boundaries

Electron Main is the only owner of native window state and effects. The renderer, the Server's
Workbench, Terminal Host, and projected terminals neither persist nor decide window geometry. The window-state file is a recoverable device-local preference beneath Electron's
product `userData` directory; it is not terminal recovery or shared product state.

The strict version-1 record is:

```ts
interface DesktopWindowStateV1 {
	readonly version: 1;
	readonly bounds: {
		readonly x: number;
		readonly y: number;
		readonly width: number;
		readonly height: number;
	};
	readonly maximized: boolean;
}
```

Coordinates and dimensions are bounded integers. Missing, malformed, unreadable, or obsolete input
falls back to a `1280 × 800` launch, or to the primary work area's own size where that is smaller. A
valid record is projected through the current Electron display topology: choose the work area with
the greatest intersection, otherwise use the primary work area, shrink oversize dimensions, and
clamp both axes so the complete window is visible. This projection also handles negative display
coordinates and a removed monitor.

Only `BrowserWindow.getNormalBounds()` enters the record. Maximize records the restorable normal
bounds plus `maximized: true`. Full-screen is transient and is never restored across process start.
Geometry and maximize events enqueue atomic file replacements in observation order. Window close,
same-process reopen, and application shutdown wait behind the same queue; write failure is a
recoverable preference failure and never blocks terminal or application-lifetime behavior.

## Actions and platform projection

The Main-owned Action runtime registers two stable, non-automatable intents:

| Action ID                           | Effect                                                                             | Menu accelerator                          |
| ----------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------- |
| `desktop.window.toggle-maximized`   | Maximize a normal window or restore a maximized window; disabled while full-screen | None                                      |
| `desktop.window.toggle-full-screen` | Request entry to or exit from Electron native full-screen                          | macOS `Ctrl+Cmd+F`; other platforms `F11` |

The application menu and the full-screen accelerator call the same prepared Action path. Maximize
has no key of its own; macOS keeps its menu row, and the window controls and a double-click on the
blank Tab bar maximize everywhere. Native traffic lights
and compositor controls remain operating-system inputs to the same BrowserWindow state; they publish
the normal Electron maximize, unmaximize, and full-screen events consumed by persistence.

Focusing an existing minimized or hidden window first restores and shows it, then focuses it.
Closing the window or quitting ends only this Client, never its Session, so the window asks nothing
before it closes unless the File Bar holds unsaved edits or a web page asks before it is left
([Unsaved edits](#unsaved-edits)), and the window's place is captured at close and flushed before
the process exits. A window started
hidden for automation neither restores nor records its place.

## Running in the notification area

Desktop shows an icon from the moment it starts until it quits, whether its window shows, is
hidden, or has not opened yet: in the notification area on Windows, in the menu bar on macOS
([Running in the menu bar](#running-in-the-menu-bar)), and on Linux in the panel, as a
StatusNotifierItem, so long-running terminals and Agents stay one click away.

On Windows and Linux a close while terminals run hides the window instead of closing it, so Desktop and its
Client connection keep running with the window's document intact. The page reports a summary over
its background-status port: the running terminal and working Agent counts of the window's
Session, whether a finished turn still awaits acknowledgement, and the named Agents waiting for
attention or in error. Main keeps the latest report across document replacement. A Session that
ends reports none.

`desktop-background-lifecycle.ts` holds the model: the window as `absent`, `shown`, or `hidden`; the
application as running, `quitting`, or `session-ending`; Quit All as `idle`, `confirming`,
`asking`, `stopping`, or `failed`; the latest summary; whether the one-time notice has been shown;
where the window offers the Session switcher, the window's Session label and what the other
Sessions run, as the Sessions' list last read them; and the platform's release, what ends a hidden
window that nothing is left to reopen for (`quit` on Windows and Linux, `close-window` on macOS).
`transitionDesktopBackground` applies close, show, closed, summary, switcher, quit, held-quit,
session-end, notice, and Quit All events and returns `hide-window`, `close-window`, `quit`,
`show-notice`, `record-notice`, `confirm-quit-all`, `ask-to-leave`, `stop-sessions`,
`report-quit-all-failure`, and `stay` commands; `projectDesktopTray` derives the icon,
`projectDesktopBackgroundMenu` its menu, which the macOS application menu's background items follow,
and `countDesktopQuitAll` what Quit All's confirmation counts.
`DesktopBackgroundRuntime` runs the model for every platform behind one surface port,
`desktop-background-surface.ts`, which `DesktopBackgroundTray` implements as the notification-area
icon on Windows, the menu-bar icon on macOS and the panel icon on Linux.

- A close while the window shows with terminals running becomes a hide. Without a running
  terminal, the close proceeds and Desktop quits, as it always has.
- A close while the window is hidden cannot come from the window's own controls; it comes from
  another program, such as a graceful `taskkill` or an installer. It proceeds: Desktop quits and
  leaves the Session running, as Quit Orchbee does.
- No close is turned into a hide once the application is quitting, which every quit passes through
  in `before-quit`, the development runtime's restart included, or once the window has reported
  `query-session-end` or `session-end`. Desktop never delays logoff or shutdown.
- The icon is created when the background runtime starts, before the first window opens, and is
  removed only once the application is quitting. The end of the person's Windows session keeps it,
  so Desktop stays reachable when another program cancels the logoff. A hidden window therefore
  always has an icon to reopen it from.
- The icon's image marks the most urgent Agent state the page reports while the window is shown or
  hidden. Its tooltip counts the Agents in the menu, with the window's Session label where two or
  more Sessions exist ([Session switching](../README.md#session-switching)).
- The menu lists the Agents of the window's Session waiting for attention or in error, wherever
  their terminals run. Selecting one brings the window forward and uses the sidebar's Agent
  navigation to open its Workspace, Tab, Panel and terminal. The page resolves the target's
  terminal binding. This entry point belongs
  to Desktop's system tray. The TUI opens Agents through its sidebar. Open Orchbee follows the list,
  followed by Stop All Sessions and Quit… and Quit Orchbee. Stop All Sessions and Quit… is the item
  this record and the code call Quit All; it is offered only while a window is open and a Session
  runs, the application is not ending, and no Quit All is under way, and an item that is not
  offered is left out rather than disabled. A Session runs while the page reports running terminals
  or the Sessions' list reads one as running, starting, or stopping.
- When the last terminal ends while the window is hidden, Desktop quits, unless a Quit All is
  stopping the Sessions, which ends every terminal before it completes, or has failed.
- The first hide shows a notice: from the icon on Windows, which withholds it during Do Not
  Disturb, and as a notification on Linux. Only a notice the system reports as shown is recorded in
  `internal/state/desktop-tray.json`, so a withheld one is shown at a later hide. Each distribution profile records its own.
- Clicking or double-clicking the icon or its notice, on Linux the activation the panel sends for
  the icon, a click on most desktops, Open Orchbee, starting Orchbee again, and a
  notification clicked while the window is hidden all show and focus the window: a hidden window
  shows, a minimized one is restored, and a shown one comes forward. The page asks Main for it,
  because a page cannot show a window Main hid. Quit Orchbee quits Desktop
  and leaves the Session running. A switch through Update quits the same way once the window entry
  has started ([Window Update](../README.md#window-update)).
- Stop All Sessions and Quit… asks every time, in a native dialog that needs no window, with Cancel
  focused and on Esc; its body counts the terminals that stop in every Session and the Agents
  working in them, the window's Session as its page reports it and the others as the Sessions' list
  last read them. Cancel changes nothing. Only a confirmation stops the Sessions, once unsaved edits
  let it ([Unsaved edits](#unsaved-edits)), and one confirmed Quit All stops them all and quits.
  Where the window offers the Session switcher, Main asks the Sessions' process to stop the window's
  Session and every other one its list reads as running, starting, or stopping, side by side, each
  as the switcher's Stop and `orchbee session stop` do; a Session the process no longer finds has
  nothing to stop. Where it does not, or while the list names no Session, Main stops the window's
  Session alone through its page: Main chooses a stop identity and asks the page over the
  background-status port, the page sends `workbench.session-stop` once through its Server connection
  and answers, and Main then reads `operation status` every half second. Desktop quits only once
  every stop has completed, which also ends every Client of those Sessions, an attached TUI
  included. A stop that was refused, never sent, failed, or not proven within 75 seconds shows the
  window with each Session that did not stop and why, in plain words, naming the Session by its
  label where more than one was stopped, records each reason in the diagnostic log, and nothing
  quits.
  Once the Server gave up reconnecting a lost Worker's terminals, each terminal's Stop All Sessions
  and Quit… button opens the same confirmation: the page asks for it over the background-status
  port, and the bootstrap's `quitAllAvailable` offers the button only to a window whose Main keeps
  Quit All. While the stops run, the menu holds only its status line and Open Orchbee.
- Only a release icon has a fixed GUID, so Windows remembers whether it is shown in the taskbar and
  macOS keeps the place the person dragged it to in the menu bar; Linux ignores it. Test and Dev
  run from changing paths, to which Windows ties an unsigned executable's GUID.
- A Linux desktop that hosts no StatusNotifierItem, such as GNOME without its AppIndicator
  extension, shows no icon. The close still hides the window, and starting Orchbee again shows it.
- A window started hidden for automation keeps no icon and closes as before; macOS follows
  [Running in the menu bar](#running-in-the-menu-bar).

## Running in the menu bar

On macOS the same model runs with the `close-window` release, so Desktop follows the Dock
convention of Terminal, iTerm2, and Ghostty: the application keeps running after its window closes,
whether or not terminals run, and never quits by itself.

- A close while the window shows with terminals running hides the window, keeping its document and
  Client connection, as on Windows. A full-screen window leaves full screen first and hides once it
  has, so no empty Space is left behind. Without a running terminal the close proceeds and the
  window closes, as before.
- When the last terminal ends while the window is hidden, or a Quit All failure is dismissed with
  none running, Main closes the hidden window and Desktop stays in the Dock.
- The menu-bar icon shows from start until quit, as the Windows icon does, with the same menu.
  Clicking it opens that menu, as menu-bar icons do, rather than the window. Its image is a
  template image, which macOS draws in the menu bar's own color: the hive ring and, outside a
  release, the environment's circle or square in its upper-left corner. One color cannot tell the
  states apart, so the image marks none; the item's title beside it counts, in monospaced digits,
  the Agents waiting for attention or in error, and is empty while there are none or Quit All stops
  the Sessions.
- The Dock keeps what macOS gives every application: clicking its icon reopens the window, and its
  menu is the system's, with the window list, Options, Hide, and Quit, which keeps the Sessions
  running. Orchbee adds no Dock menu items, because they would repeat the menu-bar icon's menu.
- The application menu ends with `Command+Q`, Quit Orchbee, which stays the native quit and asks
  nothing, because nothing ends with it, unless the File Bar holds unsaved edits
  ([Unsaved edits](#unsaved-edits)). Stop All Sessions and Quit… comes just above it and is enabled
  as in the icon's menu. The Window menu holds Open Orchbee while no window shows.
- Clicking the Dock icon, starting Orchbee again, Open Orchbee, and a notification clicked while
  the window is hidden show and focus the window. Open Orchbee also makes Orchbee the active
  application, because a menu-bar menu leaves the application that was active before it.
- Quit All asks, stops the Sessions, reports a failure, and quits exactly as on Windows.
- The first hide shows a notification, the macOS counterpart of the icon's notice, that names the
  running terminals and says how to reopen Orchbee from the Dock and reach Stop All Sessions and
  Quit from the menu-bar icon. Only a notification macOS reports as shown is recorded, in the same
  `internal/state/desktop-tray.json`; one that is never delivered is shown at a later hide, and
  clicking it reopens the window.

## Unsaved edits

A quit, and a close of the window that the background lifecycle does not turn into a hide, end the
window's document, the edits its File Bar holds unsaved and the file operations it runs. While the
page says over its file-host port that it has any, `DesktopQuitVeto` holds that quit in
`before-quit`, before the background lifecycle hears it, or that close in the window's `close`; it
shows the window and asks the page, which asks about the running operations and then shows VS
Code's save question about every Workspace's unsaved files, a gone Workspace's and those that wait
for a machine the window does not show included. The page's answer lets the quit or close go ahead,
or cancels it and changes nothing else.

The window's web pages hold a quit or close the same way, as Chrome runs their leave checks before
it quits: while the window runs any, `DesktopQuitVeto` first runs the leave check of every page.
The pages that leave unload, and load again at once if Desktop stays after all, or shortly by
themselves; those that ask before they are left stay, and the question names them. Only a page that
asks, or an unsaved edit, makes the window ask; otherwise the quit or close goes ahead unasked.

- What Main does that ends in a quit, a close or a stopped Session asks the same question before it
  starts, because nothing can be saved once the Session has stopped: Stop All Sessions and Quit…
  after its confirmation, a terminal Host's replacement before its stop, and a switch to another
  window version before it starts that version's Client and again before it starts the launcher,
  which waits for this window to end. A switch the window makes by itself, which nobody pressed,
  asks nothing and leaves the window where it is: it waits while edits are unsaved or a web page
  asks before it is left, and tries again later. Only the leave checks, which run before the
  launcher starts, show the first time that a page asks, so the other pages load again that once.
  Cancelling the question stops and starts nothing, and
  is not reported as a failure. Edits the person let go unsaved, and pages whose leave checks ran,
  are not asked about again by the quit or close that follows, unless Desktop stays after all, as
  when the stop fails.
- The page asks it itself before it shows another Session, or stops or deletes the one the window
  shows. A switch to another Session first runs every web page's leave check over the web-pages
  port, and the question names the pages that ask, even once the window's Session has stopped; a
  cancel loads the pages the check unloaded again at once. Before it closes Workspaces or removes
  their worktrees, it asks about their files alone.
- A second quit, close or leave while the question waits joins it, and a quit joined to a close
  quits.
- A page that ends, crashes or stops answering while it is asked lets a quit go ahead, since its
  edits are gone with it, and drops a close or a leave, which asks again the next time.
- Logoff and shutdown are never held, since the system ends the session whatever the answer:
  Windows tells the window, and Linux and macOS tell `powerMonitor`. Nothing is asked from then
  on. The development runtime's restart is never held either.
- A window started hidden for automation asks nothing that Main would ask.

A reload keeps them instead, as VS Code's hot exit does, because the connection that could save them
has often ended: as a document ends, its page leaves Main the text, cursor and scroll position of
every unsaved tab over the file-host port, and the next document of the same Session takes them and
shows each tab unsaved again, over what the disk holds by then; edits of files on a machine that no
longer holds their Workspace's files wait for a document that finds them there. Main keeps them in memory alone, never on disk, until then or until the window closes, at
most `DESKTOP_HELD_EDITS_MAXIMUM_LENGTH` (16 MiB) as the page encodes them. Main asks the page before a reload of its own. Edits that do not
fit hold that reload back, and the disconnected status says so; the person's Reconnect then asks the
question first.

## State model and invariants

The durable state is `normal bounds + maximized`. Runtime observation additionally distinguishes
normal, maximized, full-screen, and unavailable window states. Inputs are load, geometry completion,
maximize, unmaximize, full-screen entry/exit, close, reopen, and application shutdown.

The owner preserves these invariants:

- no durable record contains full-screen state;
- every durable rectangle originates from normal bounds, never the maximized or full-screen frame;
- every restored rectangle is fully contained by one current display work area;
- queued writes preserve capture order and a completed flush observes the last successful capture;
- unavailable or full-screen-incompatible Actions produce no hidden effect;
- window state and Actions never mutate a Workbench document, terminal binding, Host session, or
  projected attachment.

## Evidence limits

Electron and the operating system remain trusted for display enumeration, `getNormalBounds()`,
maximize events, and native full-screen transitions. Every platform is covered by deterministic
model and adapter tests only; Wayland compositors may constrain absolute positioning even though
Orchbee always supplies a safe requested rectangle.

On Windows, a hidden window has been checked in a real process for the title-bar overlay,
the enabled window Actions, the second start, and the absent record. A visible window's restore and record
were not exercised there; they share the owner and store above.

A real development Desktop showed its icon while the window was shown and kept it after a close hid
the window, on Windows, where the shell reported the notification-area icon, and on macOS, where
the window server listed the menu-bar item. The icon's menu and notices were not exercised there.
