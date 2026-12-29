# Desktop

Sandboxed Electron window that joins an Orchbee Session as a Server Client.

## Current scope

Desktop is a Server Client, as the TUI is, on the
[native runtime topology](../../proposals/platform/native-runtime-topology.md#web-and-desktop-client-migration-plan).
The Server owns the Session's Workbench and terminals, the Worker brokers the Terminal Host, and
`apps/web` renders the window's Workbench. Electron Main owns only what a page cannot do: the native
window, its menu and Actions, the native folder picker, and the `orchbee` processes that reach the
Server. The page has no Node integration, generic IPC, filesystem capability, or Host access, and
Main never reads terminal content.

Main keeps one instance; starting Orchbee again switches to a newer joinable window version when
Setup or an update just placed one, and otherwise brings the window forward. On macOS the
application stays open without a window, and activating it opens one. A renderer that crashes is reloaded once,
and the new document connects again; a second crash within a minute of the last stops reloading,
and a native dialog, like VS Code's, offers Reopen or Close (Esc closes). Closing destroys the dead
page, so the window opens afresh later. Closing the window or quitting ends no terminal: Main records
the window's place and the Session's terminals keep running, so neither asks anything, unless the
File Bar holds unsaved edits or runs file operations, which end with the window
([Window lifecycle](docs/window-lifecycle.md#unsaved-edits)). From start until
quit, Desktop shows an icon in the Windows notification area, the macOS menu bar or the Linux panel,
with or without a window, whose menu counts the running terminals. On Windows and Linux, closing the
window while terminals run hides it, and Desktop keeps running until the window is reopened, Orchbee is quit from the
icon, or the last terminal ends, as
[Window lifecycle](docs/window-lifecycle.md#running-in-the-notification-area) describes; with no
terminal running, closing it quits as before. On macOS the same close hides the window, and Desktop
stays in the Dock whatever runs, as
[Running in the menu bar](docs/window-lifecycle.md#running-in-the-menu-bar) describes. Stop All
Sessions and Quit… (Quit All in the code), in the icon's menu and the macOS application menu, is the
one quit that stops every Session, and it asks first.

## Server connection

Each document gets one `orchbee server connect` process and ten transferred ports, in the order
`DESKTOP_SERVER_CONNECTION_PORT_ROLES` fixes. `ServerConnectionRelay` moves bytes between the
process and the first port without reading any, bounded both ways: the page reports each chunk
it has read, and Main pauses the process's output while 4 MiB it relayed are unread. A slow page then
slows only its own connection, and as each chunk it reads lets another through, only a page that
stops reading meets the Server's bound on a slow Client. A process that leaves 64 MiB of the page's
input untaken ends that connection alone. The second is the document's
[Project Folder acquisition](docs/project-folder-acquisition.md) port, served by a broker that lives
as long as the connection; the third is its background-status port, over which the page reports how
many terminals run and which Agent states need the person, and asks for the window when a
notification is clicked. Main parses each report and counts nothing itself; where Desktop keeps no
notification-area or menu-bar icon, on Linux and for a window started hidden, it closes that port. Over the same port Main asks the page to stop
the window's Session, for a Host replacement and for Quit All where Main cannot reach this
computer's Sessions, which the page sends through its Server connection because Main never speaks
the Client protocol. The fourth is its window-update port, described under
[Window Update](#window-update). The fifth is its machines port, which `src/main/remote-machines/` connects to
the saved machines' process, `orchbee --desktop-machines` ([contract](../orchbee/docs/machines.md#desktop-machines-process));
the page's Settings › Machines, the machine marks and Change machine read it. Where the process answers that the host lacks saved machines, Main closes the port, so no view arrives and Settings shows no Machines category.
A saved machine runs terminals of the window's own Session, so the page asks for no connection to
another machine's Session; releases up to 0.1.0-beta.26 relayed one for each saved machine.

The sixth is its sessions port, which `src/main/session-switcher/` connects to this computer's
Sessions' process, `orchbee --desktop-sessions`
([contract](../orchbee/docs/session-switcher.md#desktop-sessions-process)), which Main starts once
for Desktop's life; the page's Session switcher reads it. A page's request reaches the process under
a number of Main's own, so its answer reaches only the document that asked.

The seventh is its file-host port, over which `src/main/file-host/` does what the
[File Bar](../web/docs/file-bar.md) asks of this computer: its file manager, save dialogs and
downloads, the questions and held edits of
[Unsaved edits](docs/window-lifecycle.md#unsaved-edits), the
[keys pressed in a frame](../web/docs/keyboard-shortcuts.md#keys-in-frames), and, for the
conversation of an Agent on this computer, the dialog for opening files, whose files the next
message names by their paths. Only a faulty page sends a message that does not parse or a path that
is not absolute, so either ends the port.

The eighth is its notification-claims port. Before the page raises a notification about an Agent,
`src/main/notification-claims/` claims that Agent state among this computer's Clients
([claims](../../crates/local-runtime/README.md#agent-notification-claims)) and answers whether the
window raises it; a claim Main leaves unanswered for two seconds counts as won.

The ninth is its web-pages port, over which `src/main/web-pages/` shows the Session's
[web pages](#web-pages) over the document. Main serves it only to a document whose Session
negotiated `workbench-web-pages`, which a Session of a release before 0.1.0-beta.36 does not, and
otherwise closes it and every page the window holds.

The tenth is its star-hint port, over which the page counts the days a person uses the window and
claims the [one-time hint](../../crates/local-runtime/README.md#one-time-hints) that asks for a star
on GitHub. `src/main/star-hint/` runs each step through the bundled Client's hidden `--star-hint`, so
one program alone writes that record, under the lock this computer's TUIs use.

Besides its connections, the page reaches other servers only for the web images of a
[Markdown preview](../web/docs/markdown-preview.md#links-and-images) and for what the page of an
[HTML preview](../web/docs/html-preview.md#what-a-page-reaches) loads, and Main keeps cookies and client
certificates out of those requests.

A connection the process ends before Main or the page closed it, because its Server ended, is
waited on for `DESKTOP_SESSION_REJOIN_MILLISECONDS`, as the TUI waits. Main runs `status server`
about once a second, which starts nothing, and reloads the window once a Server serves the Session
again. A Server that a stop is still ending answers too, but does not count, because the reload would
start the Session again behind the stop. A Session the automatic update's idle move ended reports
`movedTo`: Main switches to the newer window as a click on Update does when its Client joins, the
File Bar holds no unsaved edits and no web page asks before it is left, and otherwise reloads,
which starts the Session and keeps them. It does the same for a Session that reads `interrupted` for
two seconds, whose Server ended without a stop while its programs run on: once for each connection
the page loses, at most three times in ten minutes, and not after a start of its own that failed.
Edits too large to keep hold that reload back
([Window lifecycle](docs/window-lifecycle.md#unsaved-edits)). The page reads Reconnecting… meanwhile
and Disconnected after it; the person's Reconnect reloads at any time, and a newer document ends the
wait. Where the Sessions' list reads the window's Session stopped, the page says so instead, as
[Session switching](#session-switching) describes, unless the list marks it `interrupted` and this
document's own start did not fail.

One window, connection, message, or request never ends Main. A document whose connection cannot be
made gets none, and a reload asks again; a throw or rejection that nothing else handled is
recorded as `main-fault-contained` and Main goes on, because every fault Main can meet belongs to
one of them. A throw from a notification-area or menu-bar icon, application menu, IPC or port
listener costs only that call and is recorded with its site.

The page reports the site of every fault it contains, and of every error or rejection that escapes
it, by posting it to its own window; the preload forwards a parsed site to Main, which records it
as `window-fault`. A window records at most 20 a minute, and once that minute ends one
`window-faults-dropped` record counts the rest, so a page that keeps failing cannot fill the log.
The browser's "ResizeObserver loop" notice is no error of the page: the page counts the frames that
give one, and tells 30 or more of them, one upon the other, as one run, at its end and once a minute
while it lasts, with the part of the window that kept changing size. A size the person drags starts
no run. Main records it as `window-resize-loop`, at most 5 a minute besides the 20. Nothing leaves
the computer.

Before connecting, Main runs `orchbee server start --format json`, because whether a restore lost
anything is known only to the activating process and the connection's bytes are opaque. It announces
the result with the ports: whether the document may open a first Workspace, which only the first
document a window connects may, along with the home directory, whether a login shell is available,
the shells installed on this computer that Add profile lists, read once from the places the TUI's
local runtime reads them, and the host name. The announcement also says why that start was refused, because the connection
then ends before the page reads anything and only Main saw why: until the Session is recovered,
naming the process an earlier start left running when the CLI names one; because the system would
not create the Server, with the system's `ioKind` and `osError`; or by the Session's handshake as
the CLI reports it, with this Desktop too old, the Session too old, another environment, or a
development build of another protocol; or because the Client refused a data folder or file, naming
it and the rule it breaks, which the page words as the TUI and CLI do under this system's rules;
or because an AppImage's Client found no store version to start the Session from
(`store-unavailable`). A
version refusal carries the bundled Client's version and
the Session's, which a Session older than the handshake never states. Any other failure, including
a reason a newer CLI names, announces no reason, and so does a refusal the page cannot read, so the
page shows its general sentence. A successful start also names the Session's `sessionVersion`, which
[Session update](#session-update) compares with the window's own.

A document whose start failed gets no `server connect` process. That command starts a Session too, and
one it started then would reach a page that was told neither the Session's name nor its capabilities.
Main ends that document's connection and waits for a Server as for a connection that ended. A Server
that refused the start would refuse the next one too, so only a later one counts.

### Session switching

A switch the Session switcher asks for is Main's. From then on Main names the chosen Session to
every process it starts for the window, with `--session` to the Client's commands and
`ORCHBEE_SESSION` to the machines process; it starts the
[machines process](../orchbee/docs/machines.md#desktop-machines-process) again for that Session's
saved machines, ends the [page process](../orchbee/docs/desktop-pages.md), whose Server records
that the window switched away, and it loads the window again. The next document connects to that Session, which
starts when it is stopped, as `--session` starts one, and the Session the window showed keeps
running. A switch that a notification about one of that Session's Agents asks for names that
Agent's terminal, which the next document receives as `relaunchPlace` and opens at, as a window
that Update relaunched opens at its place; nothing stores it. Moving the document's connection in
place was rejected: every port a document holds was made for the Session it connected to, and a
reload makes them all again.

Main keeps the Session each switch chooses in the
[window Session record](docs/data-root.md#window-session-record), so a later start, an Update
relaunch included, opens the Session the window last showed. Before it starts anything for the
window, Main waits at most two seconds for the Sessions' list and reopens that Session only when
the list names it, because naming a Session that does not exist creates it; a Session deleted
since, or a list that comes late, leaves the window on its distribution's own. A Session that
`ORCHBEE_DESKTOP_SESSION` names outside a release, or that a release's own environment names with
`ORCHBEE_SESSION` or an Orchbee terminal's `ORCHBEE_RUNTIME_SCOPE`, wins over the kept one. In each
Session the window opens where it was last left there, as a
[reopened window](../web/docs/navigation-routing.md#reopened-window) does.

The window stays when its Session stops, by the switcher's Stop Session… or anywhere else but Quit
All, as the TUI stays. Once its connection has ended and the Sessions' list reads that Session stopped, the page
says the Session is stopped and offers Start, which loads the window again and so starts it. The
switcher shows on that page and on a start refusal's, so the window can always go to another
Session.

Where the switcher is offered, the icon follows the window's Session: it counts that Session's
Agents, and its first line begins with that Session's label while two or more Sessions exist. Stop
All Sessions and Quit… stops every Session through the Sessions' process, as the switcher's Stop
does each, and quits once all have stopped; its confirmation counts the terminals and working
Agents of every Session, the other Sessions' as the list last read them
([Window lifecycle](docs/window-lifecycle.md#running-in-the-notification-area)).

## Window Update

A window that runs from `desktop\versions\<its own version>\` switches by itself, with no press,
once the window pointer `desktop\active.json` names a version of higher precedence than its own,
and to any other version the pointer names once the store moved off the window's own version, as a
fallback does. It never switches to a version the store pointer's fallback record holds back, nor,
until a press, to one whose window did not open the last time ([Opening with a version that
waits](#opening-with-a-version-that-waits)). A development build, a flat layout, and a build's
output folder never switch. `src/main/window-update/` watches `desktop\` and the store root above
it, because each record there is replaced by a rename, and watches again after an error, two seconds
later at first and at most a minute later. It reads at most 16 KiB of `desktop\active.json` and of
the root's `active.json` and `ready.json`, and at most 512 KiB of the release notes `notes.json`
there, and re-reads them directly from disk when an update check settles or a second launch starts.
A switch nobody pressed waits while the page holds unsaved edits or a web page asks before it is
left ([Window lifecycle](docs/window-lifecycle.md#unsaved-edits)) and tries again every fifteen
seconds. It runs the new version's bundled Client with this window's Session arguments,
`server start --format json`, and switches at once when the start succeeds and its
`negotiatedCapabilities` include `compatibility-window`; otherwise that Client first restarts the
Session onto its version, as [Session update](#session-update) describes for a move, and a
Terminal Host that must be replaced asks the focused document first. A switch that cannot go ahead
tells every document why it waits, which the diagnostic log records too, and Update in the rail
and About offers it until a press or the next connect tries again. A press, or Setup's launch
below, first asks about unsaved edits, and cancelling that leaves the update offered.

Main's offer also says where its update stands. From a press, or from the next try of a switch
already offered, until the window has left, it is running, at one of the steps downloading,
installing and switching, with how many managed machines a Session restart still waits for. Once
that try waits or fails, it names why, until another one begins or the store names something else.
A document that loads meanwhile gets the same offer, so Update never hides under a press. A switch
nobody pressed that was never offered shows nothing while it runs.

Update also offers the store's ready version: the version an automatic update staged and named in
`ready.json`, while its runtime and window parts are staged in `versions\<version>\` and
`desktop\versions\<version>\`, it is higher than the store's active version, this window's own and
the active window version, and the fallback record does not hold it back. A press runs the store's
active Client, `install <version> --format json`, which activates the staged version with no
download while the page says it installs; the window then switches as above, asking about unsaved
edits first and showing the progress of any Session restart. An install that fails says so, and
Update offers the version again, by downloading it where the store no longer has it, as after a
[damaged one](../orchbee/docs/windows-cli-configuration.md#damaged-stored-versions). Where nobody
presses, the next opening of Orchbee installs it.

The release notes go to every document as text, when its port opens and at each change, also while
Main offers nothing: the page reads them and knows of a version that only the Session's Server does.

A press on a version nothing has downloaded, which only the Session's Server knows while automatic
download is off, reaches Main as well, which offers it as downloading. The page then has the Server
run the download and tells Main how the run ended; Main reads the store again and, once it names
that version or a newer one, installs and switches as for a press on a ready version, or names why
the download failed. A document that loads while Main waits for that end asks the Server anew, which
joins the run under way.

A second launch only brings the
open window forward, except Setup's own launch on Windows: Setup's `[Run]` entry first writes
`desktop\setup-launch.json` naming the window version it installed, and Main switches the window to
that version, through the same start and place steps, only when the file is at most 120 seconds old,
parses, and names the version the window switches to. Main deletes the file on every read, so a refused or failed
switch leaves nothing behind, and a first instance deletes a leftover file when it starts. The place
is asked of the focused document, or of the most recently focused one, and no answer within one
second relaunches with no place. macOS has no Setup marker, so a second launch only brings the
window forward there. A joinable version is switched to through the window entry
`desktop\<this window's file name>`: Main starts it detached, with `desktop\` as working folder and
the arguments `--relaunch-after <its process id>` and `--relaunched`, which tells the window it
starts that nobody opened Orchbee, followed by the place the asking document shows,
`--select-terminal=<TerminalPresentationId>` for its displayed terminal or else
`--select-workspace=<WorkspaceId>` for its Workspace, and then quits as Quit Orchbee, Keep
Terminals Running does. An entry that cannot start leaves the window running and is recorded. The
[window launcher](../orchbee-desktop-launcher/README.md) waits for the window to end and starts the
active version, whose Main strict-parses the place and gives it to its first document only as
`relaunchPlace`; nothing is stored. At start Main removes `ORCHBEE_RELAUNCH` and
`ORCHBEE_RELAUNCH_V1`, its spelling up to 0.1.0-beta.24, from its environment, so nothing it starts
inherits either. When either named its parent and its first `server start`
answer, within 90 seconds of its start, refuses with `session-too-old`, Main exits with status 1
instead of showing the refusal, and the launcher starts the version it replaced. The Jump List task of a window that runs from a version folder names the entry, so it outlives that
version, and 15 seconds after startup Main runs `--tend-window-store` through its bundled Client
so retired window versions and flat-layout leftovers leave disk once any replaced process has
exited. Main gives every switch in its current spelling, and reads `--fallback-from=`,
`--select-terminal=` and `--select-workspace=` in their earlier spelling with a `-v1` suffix too,
the only one launchers and windows up to 0.1.0-beta.24 write. The maintained design is the
[automatic-update proposal](../../proposals/platform/automatic-updates.md#window).

On macOS the application bundle is the entry. A packaged window that runs from a bundle,
`<name>.app/Contents/MacOS/<program>`, reads `desktop/active.json` under the store root that the
Client reads too (`ORCHBEE_INSTALL_DIR`, or `$HOME/.local/share/<stem>`), unless the bundle is one of
the store's own copies under `desktop/`. Each window version there is
`desktop/versions/<version>/<name>.app`, and the join check runs the Client in that bundle's
`Contents/Resources/cohort/`. A joinable version is switched to through the window launcher in that
same cohort, `<stem>-desktop-launcher`, with `--replace-application=<this window's bundle>` as its
third argument, before `--relaunched`. Once the window has ended, the launcher replaces the bundle
in place, or installs into `~/Applications` when its folder cannot be written, and leaves the
Session running. Window versions reach the macOS store through `orchbee update` and install.sh's
`--desktop` in test and release builds. An application dragged from the disk image makes or advances its store on its own: while the store
has no active runtime version, or its active version is lower than the bundle's, a Session start of
its bundled Client installs that bundle's release directory (`orchbee install` with its PATH step
when no store version is active, or `orchbee install --no-path` when upgrading a lower store so an
existing `~/.local/bin` store link and `desktop/` advance without repeating the profile step), and
when joining an already-running Session it starts the same store install detached in the background
without delaying the join. The install also makes the window store `desktop/`, empty, since a copy
from the image carries no window list to store its own version with. The bundle stays the entry, the Session runs from the
store, and the window part of each later update installs the next window version there. An
install that fails leaves the start to the bundle's own cohort, as before, and is tried again at
the next start. Because `desktop/` may first appear during that start, the window follows
`desktop/active.json` from the first document served after a start that found no folder to watch.

On Linux the window store has the Windows layout: each window version is
`desktop/versions/<version>/` with its program `<stem>-desktop`, the entry `desktop/<stem>-desktop`
is a copy of the active version's window launcher, and the person's menu entry names that entry. A
window that runs from a version folder switches and offers as on Windows. A packaged window
anywhere else, such as an AppImage's mount or the Debian package's `/opt/<stem>/`, reads
`desktop/active.json` under the store root as on macOS and switches to a window version of higher
precedence made active there, through the store's entry, `desktop/<stem>-desktop`, after the same
start check; it never moves to a lower one. Its bundled Client brings its runtime version into
the store and makes an empty window store as an application dragged from the macOS disk image does,
so the window part of each later update installs window versions there. The Debian package's
bundled Client also stores the package's window as a window version, so the store's menu entry,
which shadows the package's own under the same file name, starts the package's version; after a
package upgrade, the next window start runs the newer package's install once, so the upgrade
reaches the store. An AppImage's mount ends when its window quits, so no Session runs from it: its
start goes to the store, and is refused with a message when the store has no version to start.

The page has the Client authority of the Session it joined. That adds nothing to what it could
already do by typing into a terminal. A link the page opens asks for a window, which Main refuses,
handing an `http`, `https`, or `mailto` address to the person's browser instead; top-level
navigation stays within the renderer's origin.

A release joins the default Session, Test joins `desktop-test`, and Dev joins
`desktop-dev-<scope-digest>` until a switch chooses another, which later starts reopen
([Session switching](#session-switching)), so each distribution profile keeps its own terminals;
`ORCHBEE_DESKTOP_SESSION` names another in a development or test build; a packaged release ignores
it, and `ORCHBEE_SESSION` chooses its Session as it does for the CLI. Outside a release, both `orchbee` commands run under the
data root's configuration file, as [Desktop data root](docs/data-root.md) describes, so a Session
they start keeps its [settings](../../crates/local-runtime/README.md#user-settings) apart from the
installed release's. A Session already running keeps the configuration it started with.

### Opening with a version that waits

Opening Orchbee installs the store's ready version, with no press and no download. An opening is a
start that a person or the system makes and that takes the instance lock: not one with
`--relaunched`, with `--fallback-from=`, or with a place, which is all that windows up to
0.1.0-beta.37 give the version they switch to, nor the taskbar's Save Diagnostic Bundle task. While
Electron starts, Main reads the store's records. Only when they name a newer version to go on with,
the ready one that Update would offer or an active one that this window would switch to, as a macOS
application or an AppImage finds after a TUI's update, does it run its bundled Client's
[opening helper](../orchbee/docs/windows-cli-configuration.md#opening-orchbee-with-a-ready-version),
which decides, installs, and names the version the opening goes on with. Main then starts the window
launcher, with no place, and quits before it ever had a window. Where the helper names none, this
version opens and Update offers the other one, so nothing is asked before there is a window.

One second after the start, a small window that takes no focus says which version Orchbee updates
to, in the system's language and appearance, until Main leaves or opens its own window. On macOS
Main leaves once the launcher has copied the new application and says `prepared`, which it waits for
up to a minute ([macOS](../orchbee-desktop-launcher/README.md#macos)). The helper bounds itself, and
Main ends one that still runs after a hundred seconds.

A version whose window did not open, because its launcher could not start or prepare it or came back
to this window with `--fallback-from=<version>`, is recorded in
[`desktop-update.json`](docs/data-root.md#window-update-record). From then on no opening goes on
with it and no window switches to it by itself; Update offers it, says that it could not be opened,
and a press tries it again. A window of that version that opens clears the record.

The store's pointer keeps the version that an opening installed. A window of that version says so in
its document's bootstrap, `installedOnOpening`, and the page then shows
[what the update brought](../web/docs/workbench.md#updates-sign), since nobody saw Update's card.

### Manual self-test

Run these steps on real windows before merging a change to the window's switch, the opening, the
Update action and its refusal and failure notices, the relaunch, the window launcher, or the window
store handover. The unit tests do not start a real window. Use
three Test builds: they join the `desktop-test` Session, so the release Session is not touched.
Keep a terminal with a long-running command open through every step (`ping -t 127.0.0.1` on
Windows, `sleep 600` on macOS). On Windows, clear Launch Orchbee on Setup's last page, so that the
window's own switch is what moves it. On macOS, install each newer build with `orchbee update` or
the `--installer-window` install, not with `install.sh --desktop`, which asks a window that stays
open to quit, and not by copying from the `.dmg`, which needs the app to quit.

1. Install the oldest build and start it. Install the next one without closing the window: its
   window version lands in `desktop\versions\<newer>\` (on macOS,
   `desktop/versions/<newer>/<name>.app`), `desktop\active.json` names it, and within seconds the
   window quits and opens again running it, with no press: About's version row shows it, and the
   terminal and its command still run.
2. Change a file in the File Bar without saving it, then install the newest build. The window keeps
   running, and the foot of its sidebar says that a new version is available, or, with the sidebar
   hidden, the update sign above the rail's doors does.
3. Refusal: move the newest version's bundled Client aside (`<stem>.exe` in its
   `resources\cohort\` folder; on macOS `<stem>` in `Contents/Resources/cohort/`). Press Update,
   leave the change unsaved at the save question, and check that the waiting notice appears, the
   window keeps running, and the terminal is untouched. Move the Client back.
4. Failure: move the window entry aside (Windows: `desktop\<stem>-desktop.exe`, the file the
   relaunch starts, which is not the running copy; macOS: `<stem>-desktop-launcher` in the newest
   version's `Contents/Resources/cohort/`). Press Update and check that the failure notice appears,
   the window keeps running, and the terminal is untouched. Move the file back.
5. Success: press Update. The window quits and opens again running the newest version: About's
   version row shows it, and the terminal and its command still run.

A ready version needs an automatic update to stage it. For a Test build, run its Client's
`--automatic-update` with `ORCHBEE_UPDATE_FEED` naming the newer build's feed; on a release build
that a newer published release follows, Check for updates in Settings › About stages that release.
Update offers it; a press installs it, and the window switches as in step 1. For the opening, stage
the newer build again, quit Orchbee instead of pressing, and check three starts:

1. With no Session running, best after restarting the computer: only a window of the newer version
   opens, after the small window if that takes longer than a second, and the rail shows that Orchbee
   was updated until its card was looked at.
2. With the Session still running: the same, and the terminal and its command go on.
3. With a byte changed in a staged file of `desktop\versions\<newer>\`: the older window opens, and
   Update's sign comes once an automatic run has downloaded the version again; the next start opens
   the older window without trying again. With the byte changed while the window is open instead, a
   press on Update says that the install failed, the sign stays, and another press downloads the
   version and installs it.

`<stem>` is the build's artifact stem: `orchbee` in a release, `ob-test-` plus 16 hex digits in a
Test build.

## Session update

A `sessionVersion` of lower precedence than the window's own means the Session's Server runs an
older version, as after the person replaced the application while its Session kept running. Main
then moves the Session onto the window's version by itself once the document has its connection,
with nothing to confirm: it runs the bundled Client's `server restart --format json` whatever the
Session's restart tier says, because that tier reads the store's active version, which an
application copied from the disk image may still be installing.
The restart's new Server runs from the store's folder of this version once that version is active,
and never from an AppImage's mount: there the restart fails and the Session keeps running.
Meanwhile the page's notice says the Session is updating, and Update hides, or shows that it runs
where a press asked for the move. The restart ends the
document's connection as any Server end does, and the window reloads once the new Server serves the
Session, as [Server connection](#server-connection) describes.

This restart, and a window switch's, first waits up to five minutes while the Session's managed
machines install the version, when the Session's Server runs another version than the Client that
restarts it. Main reads how many still do from `status server`'s `machineUpdates`
every two seconds and sends the count over each document's window-update port. The page's notice
says Updating Orchbee on {n} machines… until none does; a move's notice then says again that the
Session is updating.

Each restart first reads `status server` and restarts nothing once the Session runs the restarting
Client's version or a newer one. One refused as `busy`, because another restart, a stop or a Worker
replacement is under way, reads and asks again every five seconds for as long as a restart may
take. A restart the Session refuses, or one that fails, leaves it on the older version. The
window-update port then offers the move, and the page shows Update in the rail and About
with a notice that names why it waits: a configured command or plugin job runs, an older Client
that cannot reconnect by itself is connected, another update of the Session is still under way, a
Terminal Host must be replaced, or another reason. A press tries again. For the first three, a
Session whose Server runs a release after 0.1.0-beta.30 also moves by itself once the cause ends,
when the version it waits for is the store's active one, so the offer and the window's waiting
message carry `movesItself` and the notice says the Session then updates by itself rather than
asking for a press; a Server of 0.1.0-beta.30 or older never moves its Session while terminals run.
A Session too old to hand
over its terminals, or one with no room for another Terminal Host and no Keeper that holds its
terminals (`hosts-full`), needs a Host replacement too. A Host replacement asks first, as a window switch's does. While the question is
open Main reads `status server` every ten seconds, and once the Session runs the version the
question is about or a newer one, the question is withdrawn and the page says the Session was
updated in the meantime and no terminal restarts. The confirmed replacement decides again first and
stops the Session through the page's connection only while the Session still runs an older version
and still needs the replacement; the window then reloads, and its start runs
the Session on this version with every terminal restarted. A switch to a newer window version, or a
ready version to install, takes Update's place. The diagnostic log records each outcome as
`session-update-restarted`, `session-update-waiting`, `session-update-refused`, or
`session-update-host-replaced`.

Another Client, such as a TUI of another version, may move the Session meanwhile. Each move
therefore first reads `status server`, and one that finds the Session's Server on the window's
version or a newer one restarts nothing, so no press moves a newer Session back. A move's answer
that arrives after a later connect found the Session as it now runs changes no offer: once the
move ends, that connect's Session decides again, and a Host replacement asked for a move no longer
offered stops nothing.

A Session that runs the window's version can still run terminals on a Terminal Host of an older
version, which its Worker moves one at a time; one it cannot move now holds back no other and is
tried again. After each connect, Main reads the bundled Client's `status server --format json` every
two seconds for three minutes, every fifteen seconds until twelve and then every minute, while its
[`server.moves`](../orchbee/docs/native-runtime-status.md#status-server) `state` is `running`.
Once it is `stopped` or `settled` with product terminals listed in `left`, the port names them as
`terminals-left`, with their terminal identities and `hostVersion`, the oldest such Host's version,
and offers no Update: neither a press nor anything else restarts the Session for them, since its
new Worker would fail on them the same way. The Worker keeps trying them, so Main goes on reading
every minute until none is left. The page's status line names the first of them in the
sidebar's order, by the name its sidebar row shows, with its Workspace, and counts the rest, with
Show terminals, which About › Updates offers too beside Check for updates. It opens their list: each
terminal by that name and its Workspace, with its Agent and state as the sidebar shows them, Go to,
which closes the list and shows the terminal, focused, and Restart, then Restart all and Close.
Restart asks nothing more: it changes the terminal's machine to this computer, the same
`panel.set-machine` the machine picker sends, without waiting for it to be idle, which starts it
again in its folder on the current Terminal Host and ends what ran in it. Restarts run one at a
time; a restarting row says so until its terminal leaves the list, a restart that fails says so on
its row only, and after each one the page asks Main to read the moves again. Closing the list stops
no restart, and the status line names the terminals still left; once none is left, the list closes
and the notice goes. Moves that run again, or a Session that lists none left, withdraw the notice,
and another document's connect keeps it until its own read says so. The diagnostic log records the terminals
left as `session-terminals-left` with their count.

A window switch never asks about terminals that could not move: the newer version's restart reads
its tier as before and switches, and the new window's own watch names any terminals left. Only a
Terminal Host that must be replaced, whose terminals its Worker does not move at all, asks before
every terminal restarts.

A start refused with `session-too-old` runs the same restart first and starts again, so a Session
the window cannot join at all moves too where its Server can hand over its terminals. A window that
switches to the store's active version, or whose version the store holds back, restarts nothing:
it switches to the active version, whose Client serves the Session instead. Only a
refusal that remains reaches the page. Where the release store holds the Client of the Session's
version and that release's `server stop` asks for the Session's name itself (every Windows
release, macOS from 0.1.0-beta.14, Linux from 0.1.0-beta.25), the page offers Restart Terminals,
as the TUI asks in the same case. It opens a console window, through `cmd.exe` on Windows, in
Terminal on macOS, and in the first terminal program found on Linux, where that Client runs
`server stop` with the window's Session arguments and Main's environment; on macOS and Linux a
script in a private temporary folder, which removes itself, sets or unsets the Session's identity
variables as Main has them. The person types the Session's name there, and nothing types it for
them; a refused stop keeps the window open until the person closes it. Main then reads
`status server` through the window's own Client every two seconds, and once no Server runs, the
window loads again, whose start runs the Session on the window's version with each terminal again
in its folder. Where no window opens, as on a Linux system with no terminal program, the page
shows the command with the program's full path and the identity variables Main sets, to copy and
run in a terminal, and Main follows the stop the same way. After 15 minutes without a stop the
offer returns. The diagnostic log records `older-session-console-opened`,
`older-session-console-unavailable`, `older-session-console-failed` and `older-session-stopped`.
Without that offer the page says Orchbee could not update the Session, to try again in a moment,
and otherwise to run `server stop` with the Orchbee that started it and try again, after which its
terminals start again in their folders; a Session from before version checks gets that advice
alone. Try Again runs the start, and so the restart, again. A start refused with
`desktop-too-old` switches the window to the newer version the store names active once that version
joins the Session; otherwise the page says to update Orchbee with `orchbee update` and try again,
and the window then switches by itself.

## Web pages

Main shows each web content of the Session as a `WebContentsView` over the document, one display
for every page of the window. The document lays them out over the web-pages port
(`desktop-web-pages-contract.ts` in `@orchbee/desktop-client-protocol`): the catalog of the
Session's web contents, with each one's machine, profile and address, and the pages it shows, bottom
to top, in its CSS pixels, which Main scales by the document's zoom, each marked when a menu or a
floating Area covers it. Picture in picture and what the window says in its corner get room beside
the page instead, which stays in use there. A page starts once the layout first shows it or an
operation uses it, so a restore loads only the pages on screen, and one the layout leaves out hides
and keeps running, throttled. Pages outlive a document: a reload or a renderer crash hides them
until the next document lays them out, and that document's first catalog closes those whose content
left. A document of another Session closes them all, and so does one whose Session does not carry
pages. A machine or profile change opens a new page instance at the address the page had.

The keyboard stays where the person put it, as the W0 spike settled on Windows. A page never takes
it by navigating (`focusOnNavigation: false`); a window activated again gives it back to the page
only when the person was in one, or when the document asked for one meanwhile, since focusing a page
would bring a window the person left to the front; when a page takes it, Main tells the document, so
that it lets go of its own focused element and no terminal keeps a caret, unless the document had
asked for the page and another of its elements took the focus since, as the address field of a page
just opened does, which then keeps the keyboard; and a covered page is swapped for a still: Main
captures it with `capturePage` and sends it as PNG, and hides the page once the document says it
shows the still, or after two seconds. Where the document shows the page as a picture, as picture in
picture does, Main captures it again each second while the document is visible and sends what changed
as a JPEG half as wide, which keeps Main free for the terminals' output. A page that has drawn
nothing yet, as one an Agent opened there, has nothing to capture, and only an unthrottled one draws
while it hides, so a page whose still is still made runs unthrottled. Nothing of the document clips
a page drawn over it, so the document names how round a page's corners are where its place reaches
into those of the floating window; Electron rounds all four or none. A page that stops taking input,
covered, hidden, closed or showing a card, gives the keyboard back to the document.
The keys the document lists, each a `KeyboardEvent.code` with its complete set of modifiers, never
reach a page: Main passes them to the document, giving it the keyboard first for a key that moves
the person into it. Of every other press in a page Main tells the document only that there was one,
which ends a notice there as a press in the document does.

Each page runs in a partition of its Session, profile and machine on this computer, so the same
site keeps separate logins for each, and a Temporary instance's only in memory, cleared once no web
content uses it. A partition is named by digests, `persist:page-<session>-<profile>-<machine>`, so
every partition of one Session, or of one of its profiles, shares the start of its name; the Session
is compared without regard to case. No page uses the window's own session, whose requests carry no
cookie.

Clearing a profile's logins clears the cookies, storage, cache and sign-ins of its partition for
every machine on this computer, those no page opened since Desktop started included, as the
`Partitions` folder lists them, and the certificates the person accepted there. Each page that uses
the profile first runs its leave check unless the person chose to leave them: when one asks before
it is left, nothing is cleared, it stays as it is, and the document hears which pages asked, while
the others load again. Pages that left load again at their addresses once the logins are cleared. A
named profile's deletion clears its logins on every machine the same way, without leave checks, and
marks the folders of its partitions, which Electron holds while Desktop runs, for Desktop's next
start to remove before any page opens.

Before Desktop quits, the window closes, or the window leaves for another version or Session, the
leave check of every page runs at once: one that asks before it is left stays as it is, and the
question about leaving names it; one that leaves unloads as for the Server. The pages that left load
again at once when the window stays after all
([Unsaved edits](docs/window-lifecycle.md#unsaved-edits)). The web-pages port carries the same check
and the stay that follows, for the document to run before it shows another Session.

A page is sandboxed and context-isolated, with no preload, Node or `<webview>`, and holds no bridge
into Orchbee. Its frames navigate only to `http`, `https`, `blob`, `about:blank` and `about:srcdoc`,
its subframes also to `data`, and the frame Chromium's PDF viewer shows a PDF in to an address of that
viewer; only the page of a file goes to files ([Pages of files](#pages-of-files)), and no page opens
another program through its protocol. A link that opens a window, and a script's window without a size of its own, open no window: the document hears the request and opens the address as a new page beside it. A script's window at a size of its own, as a sign-in opens, is the page's popup instead, made from the contents Chromium created for it, so `window.opener`, its messages and `popup.closed` work as in Chrome; it shows over the page's place, below a header the document draws at the height each layout slot gives, in the page's partition under the same rules, and only the last popup a page opened shows. A popup ends when it closes itself or the person closes it from the header, taking the popups it opened with it, and the one beneath shows again. The page beneath keeps running at full speed, though it reads as hidden, so it answers its popup at once; the keyboard moves into a popup that opens while the person is in its page, and back once it closes. A hidden page asks for neither, and a page asks for at most five at once, one more every two seconds, and holds four popups at most. The document's zoom, find and DevTools requests act on the popup while one shows, and its navigation on the page. A page asks the person through the document for the camera, the microphone,
notifications, its location or reading the clipboard, only while it shows; the answers hold for that
page instance and site, for its notifications also while it is hidden, and a navigation withdraws
what is still asked. A page that shows may write
to the clipboard, as in Chrome. Every other permission, device chooser, screen capture, full screen,
pointer and keyboard lock among them, is refused, and so is every client certificate; on macOS its
location is too, since Electron never asks the system for that permission. A certificate
error fails the load and shows a card; only the person accepts that certificate, for that host and
error in that partition, until Desktop quits. A site's sign-in request shows a card the person
answers; a proxy's is refused. Downloads go to this computer's Downloads folder, made again when it
is gone, numbered as Chrome numbers a name a file or a running download takes; the document can
cancel one or show it in its folder, and says when the line of one that ended left, which the page's
state then leaves out. Pages have no spellchecker, so no dictionary is downloaded, and sites see
Chromium's own user agent, without Orchbee's and Electron's names, which lead some sites to refuse to
sign the person in.

A right click in a page opens a menu of the system's own, which lies over the page without a still and
leaves it the keyboard: what the link, image, text field or selected text under the pointer offers, or
else Back, Forward and Reload, and last Inspect, which opens the page's developer tools at that
element. A link or an image opens in a new Tab, which leaves this page shown. An address in the
machine's own loopback cannot open in the person's browser from a remote machine's page, since that
browser would reach this computer's. For a file, Open in System Browser runs this computer's own program
for it, so it takes only a file of this computer of a kind such a program shows and never runs.

A page or its popup shows a card instead of itself, drawn by the document, when its load failed, for a
certificate or a sign-in, when its process ended or stopped answering, when it closed itself, as a page may while it has been at one address only, until a reload opens it again at that address, and, for a page of a
remote machine, while that machine cannot carry it. Where a site answers with an HTTP error and an
empty body, Main writes that error into the blank page. The port's first message says whether
Chromium's sandbox contains the pages: Linux starts without it, with `--no-sandbox`, where the
system refuses it, so that the document can warn on each page.

A page of a remote machine reaches the network only through that machine, where its `localhost` is
the machine's own, and never through this computer's. Each partition of a remote machine names as
its only proxy the SOCKS5 front the [page host](../orchbee/docs/desktop-pages.md#remote-machines)
runs for that machine, bypassing nothing, loopback included, and Main confirms that Chromium routes
the partition there before it loads anything; while no front runs, a loopback port of Main's that
closes every connection stands in for it, so no page reaches this computer's network, through a port
a stopped front left included. Each change of proxy closes the connections the partition held.
WebRTC sends nothing outside the proxy, and no page of Desktop prefetches names, which Chromium
would resolve on this computer past any proxy and Electron cannot stop for one session alone. A page
loads only while the page host says its machine is online, and shows the machine's card otherwise:
that the machine isn't connected, or that the machine's Orchbee is too old to open web pages,
which the page host learns from the machine, since Chromium reports every refused connection alike.
When the machine stops carrying it, a page's popups and debug connection close, and operations on it
fail and are not sent again; once the machine is online again, the page opens anew the address it
showed, or the one the person entered meanwhile, so nothing it was sending is sent twice.

The Session's page host is `orchbee --desktop-pages`
([contract](../orchbee/docs/desktop-pages.md)), which Main starts while the window holds a page and
ends ten seconds after the last, so operations outlive a document reload. Through it Main reports
what each page is and the address and title it shows, which the Workbench keeps, runs the operations
the Server hands over and stops one the Server withdraws, clears the logins of a profile being
deleted on every machine before the deletion completes, and closes every debug connection while
Agents may not use pages. When the process stops being the page host or ends, the Server ends what it
handed over, and Main stops those operations; one that ends on its own starts again.

Main runs the page host's operations on the page itself, never on its popups, over its
`webContents.debugger` and Electron's input, one after another for each page and each within its
deadline. A snapshot lists the accessibility tree with a reference for each element an Agent can act
on, numbered as agent-browser v0.45 numbers them, same-origin frames included and cross-origin ones
left out; a reference holds only for the operator that read it and in the load it was read in. A read
gives the page's text, or the errors and warnings its console showed since the load, network
failures among them, up to 500; a screenshot captures the viewport with `capturePage`. Input arrives
as a person's, through `sendInputEvent` and `insertText`, so the keyboard never moves into the page,
and on macOS a key of the Edit menu runs the menu's command unless the page keeps the key for itself:
an element takes a pointer at the centre of its largest box once it shows, is enabled, is in the
viewport after scrolling, holds still and is not covered, and an operation waits for that until its
deadline, as Playwright does; a scroll is the page's own, as agent-browser's is. Chromium gives the
keyboard to a page whose ended process starts again, and when an operation's reload starts it, Main
hands the keyboard back where the person had it. A page no window showed loads for an operation
hidden, laid out through the protocol's device metrics at its place's size or else the window's, and
a page runs unthrottled while operations use it and for 30 seconds after.

The person picks an element of a page for an Agent as with DevTools' element picker. On the
document's request the page takes the keyboard and Chromium's inspect overlay, through the page's
own protocol session, marks the element under the pointer with its tag and size; a click picks it
without reaching the page, `Tab` and `Shift+Tab` step between the elements a person acts on, `Enter`
picks the marked one, and `Escape` ends without a pick. Main reads the element in a script world of
its own, which neither the page's scripts nor any bridge reach, and hands the document its page's
address without query, fragment or credentials, its role or else its tag, its accessible name or
else its text on one line of at most 80 characters, without control or format characters and
escape sequences and never the value a person types, and up to three enclosing landmarks. The
document then asks for the element's reference for the Agent of a terminal, which only that Agent's
operations resolve, in that load. The selection ends when the page leaves its document, is covered,
shows a popup or no longer takes input, and an operation's input meanwhile reaches the page.

A page's JavaScript dialogs show in its place instead of as the system's message boxes: Main takes
them from Electron's own handler, covers the page with its still, and the document shows the alert
or confirm over it, taking the keyboard only when the person was in the page, which gets it back once
they answer; a navigation or the page's end dismisses one. Electron's pages have no `prompt`, and one
a frame still reaches is dismissed, as Electron dismisses it. A dialog that opens while an operation
runs on the page is answered at once, an alert accepted and a confirm or prompt dismissed, and the
operation's answer names it; an operation on a page whose dialog waits for the person fails at once,
naming that dialog. A file chooser an operation's input opens is cancelled through the protocol, and
the answer says so; the person's own input still opens this computer's.

An operation opens a page's debug connection: a WebSocket on the loopback of the computer whose
terminal runs the operation that shows Playwright, agent-browser and other DevTools protocol programs
a browser holding that page alone. For a terminal on a remote machine the page process holds a port
of that machine's loopback whose connections reach the one here; the connection then answers at that
port alone, and each ends the other. Each start makes a new random token, sent as the address's first
path segment or as
`Authorization: Bearer`, and voids the one before with its connections; a request with an `Origin`
header, another host or another token gets nothing. Each connection attaches a session of its own
through the page's, so what it enables stays its own; the relay answers the browser's commands
itself, sends keyboard input through Electron, and refuses what reaches past the page: other
targets, other sites' cookies and storage, the browser's and this computer's domains, uploads,
downloads, certificate overrides and credentials. While a program is connected the page runs
unthrottled and its file choosers are cancelled, and a dialog a program answers leaves the person's
place. A crash, or a page that stopped answering, ends the connections until it loads again; the
token is void once the connection is closed, by an operation, by the person from the address bar or
by Main for Agents that may no longer use pages, and once the page ends or another profile or machine
makes a new instance of it.

Any program that can run `orchbee` in a Session can list, read, capture and operate every page of
it, open debug connections to them, and open pages with any profile. So an Agent in one Workspace
can read and act in another Workspace's pages where the person is signed in, such as an admin
console; `orchbee` in a terminal on a remote machine comes back to the Session through the relay and
is accepted as a local command is, so it reaches this computer's signed-in pages; and a page opened
with a profile carries all of that profile's logins.

A page that asks before it is left, as `will-prevent-unload` shows, reports that it confirms leaving,
and a navigation an operation starts there fails as unsaved. Any other, by the window's controls or
the page itself, stops at a question over the page the person sees, and Main starts it again past the
check once they leave. Chromium names none of a page's own navigations that the check refuses, so a
script in an isolated world of each document follows the `navigate` events, which come before the
check; a frame's inside the page stays refused unasked. To unload a page for the Server, Main
closes it with its leave check, `close({ waitForBeforeUnload: true })`: one that asks stays as it
is, and one that leaves stays unloaded for five seconds while the catalog still holds its content
unchanged, then loads again where the layout shows it, as the Server's change then failed. A page
reports its state with the id of each load, and one whose process ended as crashed. Chromium tells
only of a page that shows that it stopped answering, so a page that leaves an operation unanswered
until its deadline and then a check for five more seconds shows so too; reloading such a page ends
its process and reloads it once that process is gone.

### Pages of files

A page of this computer also shows a file, at a `file:///` address: one the person or a command of the
Session opens, or a page that shows a file itself. No page of the web reaches a file, by a link, a
frame, a window, a redirect or anything it loads. Chromium refuses that first; Main refuses it again
where a page or a frame navigates, opens a window or is redirected, and, once a session has opened a
file, at every request of it for one, with one rule (`mayReadFile`) that takes a file's own document or
an address Orchbee opens itself, and only a file of this computer. On Windows an address with a host is
a network share, and merely asking for one hands the person's sign-in to whoever owns that host, so no
address but one on a drive passes, and no `.lnk` shortcut, which Chromium follows wherever it leads.
Chromium also downloads a link pressed with Alt past every check, so a file's page on Windows takes no
click or `Enter` with Alt. A debug connection takes a page to a file only from a file, and never puts another
address than one of the web in place of what a page asked for. A page that shows a file keeps every
other refusal of a page, and has no site a permission could be asked for.

A file's page reads no other file by script, as in Chrome. Electron grants its own pages that by the
`grant_file_protocol_extra_privileges` fuse of its program, which is on as Electron ships it, so the
packages and the development shells of Windows and macOS turn it off in theirs
(`withdrawElectronFilePrivileges`), before macOS signs the application. Main reads the fuse of the program
it runs as before the first such page loads, and loads none where it is on, as in any shell that runs
Electron's own program, the development shell of Linux among them.

## Window

- A hidden title bar, with the system's controls drawn over the page. On macOS the traffic lights sit
  at `(12, 12)`, and while the sidebar hides the renderer centers its toggle in the same `36px`
  horizontal Tab row at x `76`, after the reserved native-control space. On Windows
  and Linux the caption overlay matches the `36px` horizontal Tab row, aligning the window controls
  with the File Bar toggle, and the caption buttons draw over the page's top end, so the
  horizontal Tab bar, the mobile bar, and the Tab list each end in a trailing reserve as wide as the
  window leaves past `env(titlebar-area-x)` and `env(titlebar-area-width)`. Tabs that do not fit
  overflow within the remaining width, and the New Tab control stays clear of the caption buttons at
  every window width. A Linux desktop may draw some or all of the caption buttons at the top start,
  as its own setting says; `env(titlebar-area-x)` is then their width, and the sidebar's name, or its
  toggle while the sidebar hides, starts after them.
- On Windows and Linux, caption buttons in the page's theme. They draw with no background, so the
  page's own chrome shows beneath them, and their symbols read as the top bar's own icons: the color
  the page's theme gives `--ob-sys-color-icon-secondary`, named color themes included, blended over
  the window's ground (`--ob-sys-color-surface-ground`) into an opaque color. Under buttons that
  stand over the rail or the Sidebar it is the color of the theme those wear, and halfway between
  the two where some stand over the content, since the system takes one color for all. The page
  posts that color, converted to `#rrggbb`, to its own window whenever its theme attributes change;
  the preload forwards it to Main, which calls `setTitleBarOverlay`. The buttons therefore follow
  the application's theme, and the system's when the theme setting follows the system, without a
  restart. Until a document reports, the symbols keep the system's color. The hover fill behind
  minimize and maximize stays Electron's. Setting `nativeTheme.themeSource` from the page's theme
  was rejected: Electron gives the overlay the classic system button colors whatever that source
  says, so the buttons would not change, and the override would also redefine
  `prefers-color-scheme`, from which the page resolves a theme that follows the system.
- The window's title is its page's, which the taskbar and window switcher show; the page follows the
  Session's title policy as the TUI's outer title does.
- A right click in a text field of the page opens the system's menu with Cut, Copy, Paste and Select
  All, and one on selected text with Copy, wherever the page opens no menu of its own; Electron shows
  none by itself. A menu the page drew would take the focus from the field, which ends a rename and
  drops a typed address. These menus and those of the web pages are in the page's language, which it
  posts to its own window and the preload forwards.
- Files and folders dropped on a terminal paste their paths into it as ordinary paste, the terminal
  under the pointer taking focus first. Only the preload can read a dropped file's path
  (`webUtils.getPathForFile`), so it listens for the drop before the page does and posts the text to
  its own window, which the terminal that took the drop pastes. The preload formats the text for its
  own platform with `@orchbee/terminal/dropped-paths`, as the platform's own terminal pastes a drop.
  A terminal on another machine gets copies of the files instead where its Session stores them, as
  [Terminal paste routing](../web/docs/keyboard-shortcuts.md#terminal-paste-routing) describes. A
  served Web Client takes no file drops.
- The window's place, restored and recorded as [Window lifecycle](docs/window-lifecycle.md)
  describes.
- On Windows, the notification-area icon, from start until quit. Its image is the Orchbee mark
  with a hexagon for the most urgent Agent state, red for a failure, yellow for one needing
  attention, green for a finished turn not yet seen, and outside a release the Dev circle or Test
  square. Hovering shows the number of Agents waiting for attention or in error. The menu opens
  those Agents directly. Left click and double-click show and focus the window, hidden, minimized
  or behind others. The menu also holds Open Orchbee, then, while a Session runs, Stop All Sessions
  and Quit…, which asks in a native dialog before it stops every Session and quits, and last Quit
  Orchbee. The icons are generated
  into `resources/brand/ico/tray/`, which a Windows package carries as `resources/tray`.
- On macOS, the menu-bar icon, from start until quit, with the same menu, which a click opens. Its
  image is a template image that follows the menu bar's color: the hive ring and, outside a
  release, the Dev circle or Test square. The item's title counts the Agents in the menu.
  The icons are generated into `resources/brand/png/tray/`, which a macOS package carries as
  `resources/tray`. The Dock keeps the system's own menu. The application menu ends with Stop All
  Sessions and Quit… and then `Command+Q` Quit Orchbee, and the Window menu holds Open Orchbee while
  no window shows.
- On Linux, the panel icon, a StatusNotifierItem, from start until quit, with the Windows icon's
  state hexagon and the same menu; the activation the panel sends shows and focuses the window.
  GNOME shows it only with its AppIndicator extension. The icons are generated into
  `resources/brand/png/linux/tray/`, which a Linux package carries as `resources/tray`.
- Save Diagnostic Bundle… in the Help menu, and, since the title bar overlay hides the menu bar,
  on Windows also in the taskbar's Jump List of a packaged build and on Linux in the menu entry's
  own menu, as its one action, which the dock and application grid show. It asks
  where to save, starting in the
  Desktop folder, or in the home folder when the system cannot name the Desktop, runs
  `orchbee diagnostics create`, shows the bundle in its folder, and says in a dialog when it failed;
  one save runs at a time and cancelling the dialog writes nothing. The bundle's contents belong to
  the [CLI command](../orchbee/README.md#diagnostic-bundle).
- The menu with the window Actions and, on macOS, Secure Keyboard Entry. Every menu and item, the
  standard ones included, carries a label in the system's preferred language, as the icon's menu
  and Main's dialogs do, so none shows Electron's English default; the standard items keep their
  roles, so the system still performs them. It is installed once the window has opened, because a hidden title bar never opens the menu that would refresh what its
  accelerators may do. On macOS, Workbench owns `Command+W` as Close Terminal: the native Close
  Window item stays clickable but registers no accelerator, so a terminal-close key cannot fall
  through and close the window. Workbench sizes text with the standard zoom keys, so the zoom items
  show the [keys it leaves to the window](../web/docs/keyboard-shortcuts.md#initial-catalog); the
  standard keys zoom where no Workbench shortcut acts, as in Settings.

### Native window drag-region projection

- **Problem and scope:** A Desktop user must be able to move a frameless native window from every
  unoccupied point in its `36px` top chrome without losing Tabs, groups, the sidebar toggle, the
  new-Tab control, or operating-system window controls. This projection covers the sidebar top row
  in every sidebar presentation, a horizontal Tab bar, the mobile bar, the open Tab list's top band,
  and the no-Workspace row. Content below the top chrome, Panel and sidebar
  interactions, resize separators, and the native move lifecycle are non-goals.
- **Inputs, data, and ownership:** Trusted Workbench layout supplies sidebar visibility, Tab Strip
  orientation, the horizontal chrome boundary, the rendered control geometry, the sidebar toggle's
  place in each chrome beneath it, and whether a surface covers the layout; `windowControls`
  supplies the operating-system control side. There is no durable drag-region state and no missing
  input is inferred. Workbench owns the shell geometry, the Desktop renderer exclusively projects
  CSS app regions, and Electron and the operating system own native-control precedence plus pointer
  activation, movement, release, and cancellation.
- **Model and output:** The renderer applies this hit-test policy after every layout projection:

  | Horizontal-chrome target                                                                  | CSS app region | Observable result                                |
  | ----------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------ |
  | Unoccupied sidebar top-row background, docked, overlaid, or filling the window            | `drag`         | Starts native window movement                    |
  | Unoccupied horizontal Tab-bar, mobile-bar, open Tab-list band, or no-Workspace background | `drag`         | Starts native window movement                    |
  | Reserved trailing space under the Windows caption buttons                                 | `drag`         | The native caption buttons take the pointer      |
  | Sidebar toggle, Session switcher, their place in the chrome beneath, Tab, group, button   | `no-drag`      | Retains the control's ordinary pointer behavior  |
  | The part of a scrolling Tab row that shows its Tabs, instead of each Tab in it            | `no-drag`      | The Tabs scrolled out of it leave the bar free   |
  | Overlay sidebar's scrim                                                                   | `no-drag`      | A click outside the overlay closes it            |
  | Layout covered by the overlay or filling sidebar, the Tab list, or a stopped Session      | Unset          | The covering surface alone decides               |
  | Content outside the horizontal chrome                                                     | Unset          | Retains its existing non-window-drag interaction |

- **Invariants and transitions:** Native window controls and rendered Workbench controls always
  take precedence over a background drag region. Electron folds app regions in document order, a
  drag region adding its box and a no-drag region removing its own, so a drag region later in the
  document covers an earlier control whatever their stacking. A region is the element's whole border
  box: Chromium never clips it by an ancestor that scrolls or clips, so an element that scrolls out
  of sight keeps its region where it would stand. Every drag region therefore precedes
  the controls over it: a control inside a drag region follows it; the sidebar toggle and the Session
  switcher floating after it, which precede the layout to stay first in the focus order, have a
  no-drag place inside each chrome that can lie beneath them; and the surfaces that cover the layout, which precede it for the same reason,
  leave the covered layout without any app region. The z-index never decides the projection.
  Because the blank Tab bar is a drag region, a double-click there maximizes or restores the window,
  as the operating system does, and never reaches the Tab Strip's blank-track New Tab double-click;
  no Desktop drag projection extends below the `36px` boundary. Showing or hiding the sidebar and switching between the wide and mobile layouts recompute the
  projection without starting, committing, or cancelling a native drag. Unsupported or absent
  horizontal chrome is an intentional no-op.
- **Dependencies and verification:** Electron's CSS app-region contract is the only platform
  capability. Synthetic and DevTools Protocol clicks bypass the operating system's hit test and pass
  even where a real pointer drags the window, so evidence comes from a real window: `WM_NCHITTEST`
  returns `HTCLIENT` at a control and `HTCAPTION` at unoccupied chrome.

## Native Project Folder acquisition

Desktop is the only composition that injects the Workbench existing-Folder acquisition capability.
One correlated renderer request asks Main to open
`dialog.showOpenDialog(..., { properties: ['openDirectory'] })` for the owning window. Main accepts
at most one active request for that renderer, requires exactly one selected path, normalizes it to an
absolute path, and checks that it still names a readable, traversable directory. Validation follows
a symbolic link while preserving the user's selected path spelling. The renderer cannot submit a
path for validation or request directory contents.

A selected result enters the Workbench Project-create or Project-directory-add Action. Cancellation
and bounded dialog, type, existence, permission, or validation failures change no Project state.
Retiring the document or closing its connection revokes delivery, so a late native completion cannot
reach the replacement page. `New Folder…` uses a native-selected parent token and a single name,
then atomically creates one absent directory only after explicit Create. A new Project still comes
from the Server's Workspace launch; when a document ends before its new folder's Project is
confirmed, Main reports the kept folder in a message box over the window. The maintained behavior,
evidence, limits, and rollback contract live in
[`docs/project-folder-acquisition.md`](docs/project-folder-acquisition.md).

## Development

`pnpm desktop` builds shared dependencies and Web resources, runs the Web development server, and
supervises one Electron process:

- At start it builds the checkout's native cohort (`orchbee`, Server, Worker, Terminal Host, and the
  File Bar's process with its rg) with the checkout's development stem compiled in on every
  platform, and stages it once per distinct build under `target/desktop-development`, reusing an
  identical staged cohort. The running development Session stays when the new `cohort.json` and
  `file-bar.json` name the same Server, Worker, Terminal Host, and File Bar process as the cohort
  that started it, because the rebuilt Client joins it by protocol fingerprint; otherwise that
  cohort's Client stops it first, which ends its terminals. That cohort is the one holding the
  executable of the Server process `session list` reports, when the platform says, and otherwise
  the one the Session's marker beside the cohorts names. The marker records that cohort, the cohort
  whose Client the latest run used, and the Server's process ID, so cleanup removes only cohorts no
  running Session can be using, and nothing while `session list` cannot answer. When that Client
  cannot stop the Session, the cohorts the marker names and the rebuilt Client try; a Session none of
  them stops keeps running, its marker still names its cohort, and the console says how to stop it.
  Native sources are not watched; restart `pnpm desktop` after changing them.
- A Web change reloads the renderer through the development server. A Main or preload build asks
  Electron to quit and starts it again; the Session outlives every restart, and outlives
  `pnpm desktop` itself, as it outlives a released Desktop.
- The runtime removes `PAGER` and `GIT_PAGER` from Electron's environment, which the Session's
  shells inherit through `orchbee` and where a non-interactive pager would stick.

Each checkout's development servers listen on loopback ports derived from its checkout digest, so
two checkouts run `pnpm desktop` side by side: the Web renderer on an even port of 41000–48999 and
this package's Main and preload server on the next one, both strict. `scripts/development-server-ports.mjs`
at the repository root owns the rule. Electron loads that Web port unless
`ORCHBEE_DESKTOP_RENDERER_URL` selects another loopback Web server; two checkouts landing in one
slot fail at start, and `rsbuild dev --port` serves either one elsewhere. Packaged builds run no
development server. To run the built entry without the development runtime, run
`pnpm --filter @orchbee/web build` and `pnpm --filter @orchbee/desktop build`, set these, and run
`electron dist/main/main.cjs` in this directory:

| Variable                                  | Meaning                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `ORCHBEE_DESKTOP_CLIENT_EXECUTABLE`       | A staged cohort's `orchbee`, from the same cohort as the Session's Server |
| `ORCHBEE_DESKTOP_DEVELOPMENT_SOURCE_ROOT` | This checkout, which scopes the development data root                     |
| `ORCHBEE_DESKTOP_RENDERER_ROOT`           | `apps/web/dist`, or set `ORCHBEE_DESKTOP_RENDERER_URL` for a loopback URL |
| `ORCHBEE_DESKTOP_SESSION`                 | Optional Session name; a packaged release ignores it                      |
| `ORCHBEE_DESKTOP_WINDOW_HIDDEN`           | Optional; for automation, a window never shown, restored, or recorded     |
| `ORCHBEE_DESKTOP_DEBUG_PORT`              | Optional; for automation, a loopback DevTools port, `0` for a free one    |

Main runs as development exactly when Electron's default app loaded its entry, as `pnpm desktop`
and `electron dist/main/main.cjs` both do, whatever the executable is named; Electron's
`app.isPackaged` only compares that name with `electron`, so Main never reads it. A packaged
application ships no default app, so no environment variable makes it run as development. It
ignores all but the last three variables, and a packaged release ignores those as well: it runs its
bundled cohort and serves its bundled renderer through the secure `orchbee:` scheme. A window that stays hidden produces no
frames; automation that needs pixels shows it off-screen with `showInactive`. With
`ORCHBEE_DESKTOP_DEBUG_PORT`, Chromium serves the DevTools protocol on the loopback interface; `0`
takes a free port, which Chromium writes to `DevToolsActivePort` in `<data root>/internal/desktop/`.
Any local program can then drive the window with the Session's Client authority, so set it only for
automation.

On Windows, the command mirrors Electron's distribution, by hard links where the volume allows,
into a content-addressed directory beneath `apps/desktop/out/development-runtime/`, with a copy of
the executable named `ob-dev-<scope-digest>-desktop.exe`, and launches that. Task Manager then tells
the development shell apart from its own `ob-dev-<scope-digest>.exe` Client, another checkout's
shell, and an installed `orchbee-desktop.exe`.

On macOS, the command materializes and ad-hoc signs a content-addressed `Orchbee Dev.app` beneath
`apps/desktop/out/development-runtime/`, then launches its exact executable. Its application name,
checkout-scoped bundle identifier, Dev-badged Orchbee icon, and checkout-scoped data root are
separate from the installed release application. Development diagnostics must target that exact
bundle path or identifier and never fall back to `/Applications/Orchbee.app`.

The Rsbuild configuration can be inspected without workspace build artifacts or an installed
Electron executable. Development dependencies and Electron resolution are loaded inside the
development startup hook.

### Distribution profiles

Runtime identity and descriptor parsing belong to `src/distribution/desktop-distribution-profile.ts`; packaging-only argument parsing and descriptor encoding live in `src/distribution/tooling/`. The application-name rules and the default `Orchbee Dev` and `Orchbee Test` names belong to `src/distribution/desktop-application-name.ts`, which the profile and the tooling both import. These source-executed commands require Node native type stripping (enabled by default in Node 22.18 and newer). Node-executed scripts import source modules through explicit `.ts` paths under the [TypeScript module contract](../../docs/TYPESCRIPT.md#module-syntax); the no-emit Desktop typecheck enables `allowImportingTsExtensions`, and the distribution tests include a real Node import witness. `@electron/packager` is a development dependency.

Desktop owns exactly three explicit distribution profiles:

| Command                        | Application        | Bundle identifier                         | Data root                  | Icon             | Output                      |
| ------------------------------ | ------------------ | ----------------------------------------- | -------------------------- | ---------------- | --------------------------- |
| `pnpm desktop:package:dev`     | `Orchbee Dev.app`  | `com.orchbee.desktop.dev.d<scope-digest>` | `~/.ob-dev-<scope-digest>` | Purple Dev badge | `apps/desktop/out/dev/`     |
| `pnpm desktop:package:test`    | `Orchbee Test.app` | `com.orchbee.desktop.test`                | `~/.ob-test-<home-digest>` | Green Test badge | `apps/desktop/out/test/`    |
| `pnpm desktop:package:release` | `Orchbee.app`      | `com.orchbee.desktop`                     | `~/.orchbee`               | Orchbee mark     | `apps/desktop/out/release/` |

The bundle identifier is also the Windows AppUserModelID: a packaged Windows application sets it at
startup and the installer's Start menu shortcut carries it, so Windows groups the window, its
taskbar button and its notifications under that shortcut.

On macOS each profile uses its committed `.icns` from `resources/brand/icns/`, drawn on Apple's 824 px icon grid with the Dev or Test badge over the lower-right corner. The disk image background in `resources/brand/png/dmg/` comes from the same kit. After changing `resources/icon.svg` or a kit definition in the repository's `scripts/brand-assets.mjs`, run `pnpm generate:brand-assets` (requires Google Chrome); `pnpm audit:brand-assets` fails while `resources/brand/` is stale. Every Windows profile uses `resources/brand/ico/orchbee.ico`. A Linux package carries the brand's PNG icons as `resources/linux/icons/<n>x<n>.png` beside its menu entry template `resources/linux/<stem>.desktop`, whose `StartupWMClass` is the application name and whose one action passes `--save-diagnostic-bundle`, and Main gives each window the 256 px icon, which X11 window managers show.

Packages name their native cohort by an environment stem, so the operating system and the agent can tell the release, development, and test processes apart. The stem is `orchbee` for release, `ob-dev-<scope-digest>` for dev (one per checkout, so parallel worktrees never share names), and `ob-test-<home-digest>` for test (one per home directory). The Client, Server, Worker, and Terminal Host carry the same stem, for example `ob-dev-<scope-digest>` and `ob-dev-<scope-digest>-server`, with `.exe` on Windows. The packaged Windows Desktop executable is `<stem>-desktop.exe` (release `orchbee-desktop.exe`), so the shell never shares an image name with its own Client; the packaged output folder takes that executable's name. Display names and bundle identifiers do not change, and every data root is the same stem with a leading dot. Every cohort also compiles in the stem, which the handshake compares, so a Client of one environment never joins another's Session. In a development Desktop's terminals on Windows `orchbee` is that cohort's own Client ([Child CLI routing](../orchbee-worker/README.md#child-cli-routing)). In a test Desktop's, and on macOS and Linux, it is the installed release's, which leaves the terminal's Session alone and acts on its own.

`ORCHBEE_DESKTOP_DEVELOPMENT_APPLICATION_NAME` optionally overrides the default `Orchbee Dev` name
for `pnpm desktop` and `pnpm desktop:package:dev`.
`ORCHBEE_DESKTOP_TEST_APPLICATION_NAME` independently overrides the default `Orchbee Test` name
for `pnpm desktop:package:test`. Each value must be 1–64 characters, have no leading or trailing
whitespace, and contain no path separators, control characters, or platform-invalid filename
characters. The selected name is persisted in the corresponding distribution descriptor so the
packaged application keeps it without the shell variable. Neither override changes its profile's
bundle identifier or data root, and the `release` profile ignores both variables.

```sh
ORCHBEE_DESKTOP_DEVELOPMENT_APPLICATION_NAME="Orchbee Dev Canary" \
pnpm desktop:package:dev

ORCHBEE_DESKTOP_TEST_APPLICATION_NAME="Terminal" \
pnpm desktop:package:test
```

`pnpm desktop` uses the `dev` identity without creating a packaged application. Packaging requires
an explicit dev/test/release profile. Each command builds Web resources and the Main and preload
bundles, then stages the whole native cohort with `scripts/stage-local-runtime.mjs`: the Client,
Server, Worker, Terminal Host, the observation Capsule, the platform's terminal runtime, and on
macOS and Linux the window launcher that a relaunch runs ([Window Update](#window-update)). The
application carries it because the window's Session may run it: on every system the bundled
Client of a test or release package hands a Session start to the store's active version, and starts
this cohort only when the store holds no usable version, which an AppImage's Client refuses instead
([store start](../orchbee/docs/windows-cli-configuration.md#windows-release-installation)); a
development package runs this cohort. The cohort and the Web resources stay
outside `app.asar` as `resources/cohort` and `resources/dist`.

On every system the test and release commands then make the cohort a signed release directory
before packaging it: `scripts/package-native-release.mjs` writes its `release.json` for the `stable`
channel, the workspace version (which must equal this package's version) and a build id, and
`scripts/sign-release-manifest.mjs` signs it. `--build-id <id>` sets the build id, which the release
workflow passes as `<commit>.<run number>`; otherwise it is `<commit>.local`. `--key-file <absolute
PEM>` or `--key-env <VARIABLE>`, repeatable, choose the signing keys; otherwise a test build signs
with the repository's test key and a release with the key in `ORCHBEE_RELEASE_SIGNING_KEY`.
`--cohort <absolute directory>` instead packages a signed release directory staged and signed
earlier, unchanged, after checking its stem and that its version is the workspace version; it takes
neither a build id nor keys. The release workflow uses it so that only a job of its own holds the
release key. A development cohort is never signed, so the bundled Client of a dev package cannot
install it.

On Windows the test and release commands also write `desktop-files.json` at the root of the
packaged directory once the packager returns, before Setup is compiled:
`scripts/desktop-files.mjs write` lists every other file by path, size and SHA-256 under the release
manifest's file rules and refuses links and names outside its path grammar. Setup installs that
list with the window, and the release tooling's window archive carries the same directory, so the
signed update feed binds every window file
([window archive](../../proposals/platform/automatic-updates.md#window-archive-and-file-list)).
On macOS they write it beside the signed application once signing is done, since a file at the
bundle's root would break its seal; it lists only the bundle, with its links and execute bits, and
refuses an empty folder, which no entry would bring back, so before signing the package command
gives each empty localization folder of the bundle's resources an `InfoPlist.strings`, which holds
the reasons macOS shows for its permissions in a language Orchbee speaks and nothing in another:
macOS reads the window's languages from those folders. The window archive carries the list and the bundle
([macOS window versions](../../proposals/platform/automatic-updates.md#macos-window-versions)).
On Linux they write it at the packaged directory's root as on Windows, marking each file its owner
may run as executable
([Linux window versions](../../proposals/platform/automatic-updates.md#linux-window-versions)).

On macOS the package command then signs the packaged application ad hoc
(`codesign --force --deep --sign -`) and checks it with `codesign --verify --deep --strict`: Apple
silicon runs no unsigned code, and the packager's renames break Electron's own signatures. The
[release workflow](../../docs/RELEASING.md) seals the assembled release bundle with Developer ID
before notarization. Application signing keeps the cohort sealed as resources: the package command
compares every bundled cohort file with the staged cohort by SHA-256 after signing, checks the four
programs against `cohort.json` and the File Bar's two against `file-bar.json`, and checks a signed
release directory against its `release.json`, and stops on any difference.

All three package commands write beneath their profile-specific directory in `apps/desktop/out/`.
They do not perform Developer ID signing, notarization, publication, or update distribution; the
Windows installer, the macOS disk image and the Linux packages below are built from the test and
release packages.

### Windows installer

On Windows, `pnpm desktop:installer:test` and `pnpm desktop:installer:release` package their
profile as above and then compile `installer/windows/orchbee.iss` with Inno Setup into
`apps/desktop/out/<profile>/installer/`. Extra arguments after `--` reach `scripts/package.mjs`, for
example `pnpm desktop:installer:release --build-id <id> --key-env <VARIABLE>`. The compiler is
`ORCHBEE_INNO_SETUP_COMPILER`, an absolute path to `ISCC.exe`, or else `ISCC.exe` in the default
Inno Setup 6 folder. The script refuses every compiler but Inno Setup 6.7.1, the version the release
workflow installs and checks. Next to the setup file, `<setup name>.files.txt` lists every compiled
file with its SHA-256, so a release can compare it with the signed `release.json`.

| Profile | Setup file                                                 | Start menu and Settings › Apps | Store root folder       | Registration                            |
| ------- | ---------------------------------------------------------- | ------------------------------ | ----------------------- | --------------------------------------- |
| release | `Orchbee-<version>-windows-x86_64-setup.exe`               | `Orchbee`                      | `Orchbee`               | `com.orchbee.desktop_is1`               |
| test    | `ob-test-<home-digest>-<version>-windows-x86_64-setup.exe` | `ob-test-<home-digest>`        | `ob-test-<home-digest>` | `com.ob-test-<home-digest>.desktop_is1` |

The store root is `%LOCALAPPDATA%\Programs\<store root folder>`, or `ORCHBEE_INSTALL_DIR` when it is
set, as for `orchbee install`. A value that no Orchbee program can use, such as a relative path,
stops Setup before it changes anything, with a message that names the value. A development checkout
has no installer. A test installer uses none of the release names, so it installs beside a release
one.

Setup runs for the current user without administrator rights. It shows no welcome, folder,
component, Start menu folder or licence page: only Ready to Install, progress, and a finish page with
a Launch box, in English or Simplified Chinese by the Windows display language. The Chinese messages
are Orchbee's reviewed copy of Inno Setup's unofficial `ChineseSimplified.isl`, kept beside the
script under the Inno Setup License; the installer's own messages are in the script in both
languages.

An install changes exactly this:

1. `<store root>\desktop\` holds the window. Setup unpacks the packaged window application into its
   own temporary folder, and step 4 installs it as the window version `desktop\versions\<version>\`
   and places the window entry `desktop\<executable>`, a copy of that version's window launcher,
   which starts the active window version. A window that a release before the window self-update
   left directly in `desktop\` moves on there: its files go once that window has quit, and its
   bundled cohort once no Session runs from it, as does a `desktop.previous` an earlier Setup left.
   A build whose window updates are still switched off, which Setup asks its bundled Client first,
   writes the window application directly into `desktop\` instead: a previous version's folder
   first moves aside to `desktop.previous`, which goes once the new one is in place and comes back
   if the install fails.
2. The Start menu entry `%APPDATA%\Microsoft\Windows\Start Menu\Programs\<name>.lnk` points at
   the window entry with the profile's AppUserModelID.
3. The registration `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\<registration>`
   gives Settings › Apps the name, version, publisher `Orchbee`, icon, size and the uninstaller
   `<store root>\unins000.exe`, which Setup writes with `unins000.dat`.
4. Setup runs the bundled Client, `resources\cohort\<client>.exe` below the unpacked window, as
   `install --format json` and then as `--installer-window`, with `ORCHBEE_INSTALL_DIR` set to the
   store root. The window installer helper installs the window as step 1 says whatever `install`
   answered, and a higher window version already active stays active. The store root inherits the access list of
   `%LOCALAPPDATA%\Programs`, which on some profiles lets another account in; that bundled Client
   first replaces the root's list with its private rule when the root holds only what Setup wrote
   there, and leaves `Programs` as it is. It then verifies its signed release
   directory, copies it to `versions\<version>`, activates it unless a higher version is active,
   puts the launcher at `bin\<client>.exe` and adds `bin` to the user `Path`. When `install` fails
   while another install of the store explains it (`busy`, `activation` or `activation-unknown`),
   Setup runs it again every two seconds for up to a minute, and any failure after which the store's
   pointer names this version is no failure. Setup copies nothing into the store itself and edits no `Path`;
   it only broadcasts the environment change at the end, so a terminal opened afterwards finds the
   command.

Installing a newer setup over an older one replaces it in place: one Settings entry, one Start menu
entry, the new window version active, and the new version active in the store. When window versions
are enabled, Setup stops before it changes anything while a flat layout's window runs: its
`resources\app.asar` lies beside `desktop\<executable>`, which is in use, and that window must quit
first. A running window launcher has no such file beside it and never blocks Setup: its entry moves
aside as `.remove-flat-<pid>-<n>.exe` so the new launcher takes `desktop\<executable>` at once, and
launching Orchbee at the end of Setup triggers a live window switch when a versioned window is
already running; the helper removes no file a process runs from, so a Session an earlier window
started blocks nothing.

A build whose window updates are still switched off stops instead while any program or library
below `desktop\` is loaded, and exits with code 7, saying which program to quit. When the bundled cohort's Server,
Worker or Terminal Host is among them, a Session runs from there, started by an earlier version's
window or by a start that found no usable store version: Setup asks the person to close those
terminals or choose Stop All Sessions and Quit…, which is needed only once, because a later window
starts its Session from the store. Otherwise only the window runs from there, and Setup asks the person to quit it
while keeping its terminals running. Sessions that run from the store keep running, because
installing only adds a version directory and replaces `desktop\`; the new window joins them while
they are compatible and otherwise says they are too old.

Removal from Settings › Apps runs the uninstaller, which asks for confirmation and then, in this
order:

1. asks whether to delete the person's data too, naming settings, Sessions and saved passwords,
   with No as the default; a silent removal, or one that finds no Client left, asks nothing and
   keeps the data;
2. runs `<store root>\bin\<client>.exe --installer-uninstall`, with `--delete-data` after a
   Yes, or, when no launcher is left, a flat window's bundled Client or else a window version's,
   asks a Client up to 0.1.0-beta.24 that refuses that word as an unknown option again with
   `--installer-uninstall-v1`, the only spelling it knows,
   and waits for it from `unins000.exe` in the store root; the Client does not count that waiting
   uninstaller as Orchbee running. It ends no terminal: while one is open, or while any other
   program runs from the installation, it changes nothing, data included, and the uninstaller
   shows its reason and stops. Otherwise it removes the store's versions, `bin`, `desktop\`, the
   `Path` entry, the Agent integrations, the Start menu entry and the registration, keeps the data
   root, or after a Yes deletes it with the saved Machine passwords, and leaves `unins000.exe` and
   `unins000.dat`; its own program files go a moment after it exits;
3. removes whatever it installed that is still there and its own two files. The empty store root
   goes with whichever of the uninstaller and the Client's removal of its last files finishes
   last.

A second removal finds no Client and nothing of Orchbee's, and removes only what remains of its
own. A data root (`~/.orchbee` for release) the removal kept stays until
`orchbee uninstall --delete-data`. The uninstaller is the one the last Setup wrote, since an update
writes none: an installation updated in place since a Setup older than the question removes
without asking and keeps the data.

`orchbee uninstall` run in a terminal removes the same things and the uninstaller's two files with
them, so the store root goes too and nothing is left that Settings › Apps no longer lists. That is
a contract between the script and the Client: Setup keeps its uninstaller in the store root as
`unins000.exe` with its log `unins000.dat`, Inno Setup's names for the first uninstaller in a
folder, and the Client removes exactly these two names, only from a store root that holds its
pointer; any other file there stays and the command counts it.

For workflows, `<setup>.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LOG="<file>"` installs
without a window, and `<store root>\unins000.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
/LOG="<file>"` removes and keeps the data root. Without `/LOG`, Setup still writes
`Setup Log <date> #<n>.txt` in `%TEMP%`, with the exit code and output of each Client command.
Setup exits 0 on success, 7 while Orchbee runs from the installation, 10 when the window
application was installed but `orchbee install` failed, 11 when the window could not be installed,
which it reports instead of a failed `install`, and otherwise with Inno Setup's own codes, such as
2 when cancelled before installing. The uninstaller exits 0 when the removal finished and non-zero
when it stopped.

### macOS disk image

On macOS, `pnpm desktop:installer:test` and `pnpm desktop:installer:release` package their profile
as above and then write `apps/desktop/out/<profile>/installer/<name>.dmg` with `hdiutil`: a
compressed read-only HFS+ image whose volume is named after the application and holds the signed
application beside an `Applications` link to `/Applications`. `hdiutil verify` checks the image
before the command reports it. `<platform>` is the signed `release.json`'s token, `macos-aarch64` or
`macos-x86_64`, so the command names nothing by the host's architecture.

The image opens in a fixed Finder window, which `scripts/mac-disk-image.mjs` lays out without a
Finder session: it creates the image writable, mounts it with `-nobrowse`, writes the volume's
`.DS_Store` itself, and converts the image to the compressed format. The window shows 660 × 400
points of icon view with no toolbar, sidebar, status bar or path bar; 128 px icons with the
application centred at (180, 180) and `Applications` at (480, 180); and the background
`.background.tiff`, which `tiffutil -cathidpicheck` joins from the 1x and 2x pictures in
`resources/brand/png/dmg/`. The picture carries only an arrow, since it cannot switch language,
and is light because Finder draws a window with a background picture in its light appearance, so
the black icon labels read in light and dark mode. The arrow is centred between the icons' visible
art rather than their boxes, so the picture's arrow, the layout's positions and the two icons form
one contract: change the repository's `scripts/brand-assets.mjs` and this package's
`scripts/mac-disk-image.mjs` together.

| Profile | Disk image                                       | Application        |
| ------- | ------------------------------------------------ | ------------------ |
| release | `Orchbee-<version>-<platform>.dmg`               | `Orchbee.app`      |
| test    | `ob-test-<home-digest>-<version>-<platform>.dmg` | `Orchbee Test.app` |

The release workflow's form, from a release directory staged and signed in a job of its own, is
`node apps/desktop/scripts/package.mjs --profile release --installer --cohort <signed cohort>`.
The workflow then signs the application and image again with the Developer ID, has Apple notarize
the image and staples the tickets to both (`scripts/sign-macos-release.mjs`), so a downloaded image
opens without Gatekeeper's Open Anyway steps. A locally packaged image stays ad-hoc signed and not
notarized: `spctl --assess` rejects it and a browser download meets those steps, while a download
without the quarantine attribute opens directly.
The image carries no window list beside the application, so the application's first start brings
its runtime version into the store and makes an empty window store, as the window section above
says, and updates reach it from then on.

### Linux packages

On Linux, `pnpm desktop:installer:test` and `pnpm desktop:installer:release` package their profile
as above and then write an AppImage and a Debian package into
`apps/desktop/out/<profile>/installer/` with `scripts/linux-packages.mjs`, named like the disk image
with `.AppImage` and `.deb`. Both copy the packaged application with its folders and programs 0755
and its other files 0644, since the staged cohort is private to the builder and every user of the
installed copy runs its bundled Client. The AppImage needs `mksquashfs` and an AppImage runtime
named by an absolute path in `ORCHBEE_APPIMAGE_RUNTIME`, which the release workflow builds from a
pinned AppImage/type2-runtime commit; its `AppRun` adds `--no-sandbox` only where the system
restricts unprivileged user namespaces. The Debian package needs `dpkg-deb`, installs the
application under `/opt/<stem>/` with its menu entry and icons under `/usr/share/`, and keeps
Chromium's sandbox: its `postinst` loads an AppArmor profile that lets `/opt/<stem>/<stem>-desktop`
create user namespaces when `apparmor_parser` accepts it, and makes `chrome-sandbox` setuid root
only where user namespaces are disabled outright. The AppImage stores no window version of its own,
while the Debian package's bundled Client stores its window; the [Window Update](#window-update)
section says how both reach the store.

### Verification

Run package checks from the repository root:

```sh
pnpm --filter @orchbee/desktop typecheck
pnpm --filter @orchbee/desktop test
pnpm --filter @orchbee/desktop build
```
