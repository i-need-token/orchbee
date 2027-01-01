# Remote machines

The native Client owns the catalog of saved remote machines. The `machine` commands manage
labels, connections, and enabled state; the machines themselves
are reached from Windows, macOS and Linux, and the far end runs Windows, macOS or Linux, each on x64
or ARM64. The person's own configuration for a connection kind owns everything else: for SSH,
OpenSSH owns credentials, keys, ports, host trust, and SSH configuration.

## Catalog and transitions

Each Session keeps its own saved machines in `sessions/<session>/machines.json`, a private, atomic
document in the data root; an explicit `ORCHBEE_CONFIG_FILE` does not move it. A process reads and
edits the catalog of the Session it targets, the one `--session`, `ORCHBEE_RUNTIME_SCOPE` or
`ORCHBEE_SESSION` selects, and `default` otherwise; no Session reads another's. `default`, and
every Session that `session create` did not make, such as one an earlier release started by name,
reads `internal/state/machines.json`, where releases before per-Session catalogs kept the one
catalog every Session shared, until its first committed edit saves its own; that copy stays as it
was, so an earlier release still reads it. A Session `session create` made never reads it and has
no saved machines until it saves one. `session create --copy` gives the new Session a copy of its
source's catalog, whose machines keep their IDs, so both Sessions use the answers this computer
[remembers](#remembered-answers) for them. A read keeps a record of an
earlier version migrated in memory; the first committed edit backs the original up under
`internal/backups/` and saves the migration before applying the edit. A record with a version this
build cannot use, saved by a newer version or not updated from an earlier one, is never rewritten:
saved machines read as none, edits last only until the process ends, and the process shows the
record message once.

Each machine has a color: one of twelve presets, `cyan`, `teal`, `sky`, `blue`, `indigo`,
`violet`, `purple`, `magenta`, `pink`, `brown`, `slate` and `grey`, or a color of the person's own,
`#rrggbb` in lowercase. It is kept in the profile's `extensions`, the record's forward slot, as
`color`, always one of the four presets earlier releases know: cyan, purple, pink or grey, the one
nearest in hue, and for a custom color that of its nearest preset. Any other color is also kept as
`colorValue`. An earlier release that rejects unknown members therefore still reads the catalog,
shows a near color and writes both members back unchanged; `colorValue` stands only while `color`
still names its nearer earlier preset, so a color an earlier release sets on the machine stands. A
machine added without a color takes the preset the fewest saved machines use, the earliest in that
order among equals; a record without a color, or with another value, takes the same default at
load, counting only the machines before it in the catalog, and keeps it from the next save.
Nothing recolors a saved machine by itself.
The color is text color only, on the machine's name: its `@name` on Workspace rows and the other
[machine marks](#machine-marks), the Change machine list and the machine that list's entry ends
with, Settings › Machines and a machine's page title, and the color choices. Add Machine opens on
the default and Settings › Machines › Color
changes it; both list the presets, then Custom…, which takes a typed `#rrggbb`, and the desktop
window also offers the system color picker. Every theme raises each preset to text contrast on its
surfaces, as [color-themes](../../../crates/color-themes/README.md#resolver) resolves it; a custom
color is drawn as chosen. At 16 colors and in `terminal-native` the TUI maps a preset by name, cyan
and teal to Cyan, sky to bright Cyan, blue and violet to bright Blue, indigo to Blue, purple and
magenta to Magenta, pink to bright Magenta, brown to bright Black, and slate and grey to the default
foreground dimmed, so a preset never takes an Agent state's red, yellow or green; a custom color
takes the nearest color the terminal shows. Monochrome and `NO_COLOR` show the name alone.

Each machine also has its updates: Automatic, `managed`, keeps it on this computer's version, so
that before this computer moves to a newer version Orchbee installs that version there; Manual,
`manual`, has Orchbee ask before it installs anything there. Adding a machine consents to
Automatic, and its page, Settings › Machines › Updates, and `machine set-updates` change it. Every
record before this choice existed wrote the top-level `remoteInstall: "manual"` by default, so that
member decides nothing: a machine reads Manual only from its `extensions` member `remoteInstall:
"manual"`, and Automatic otherwise, the catalog record keeping version 1. A save writes the
top-level member as a mirror of the choice, which earlier releases require as `managed` or
`manual`, and the `extensions` member only for Manual. An earlier release writes that member back
unchanged, as it does every member of `extensions`, so a choice survives its edits; a machine it
adds reads Automatic.

A connection `kind` this build does not know is kept verbatim with every member it carries and
written back unchanged. That machine is listed as unsupported, the same word in every client,
cannot be placed on, chosen, or discovered, and leaves every other machine usable. The record never stores a
credential, password, or the remote platform; a port is part of the target, and a key's path is one
of the [`ssh` options](#addresses-and-commands). Duplicate target/session pairs may
have distinct IDs. It holds as many machines as the person saves; a read admits at most 64 MiB, a
guard against a damaged file that no person's machines reach.

Releases up to 0.1.0-beta.26, where a saved machine joined that computer's own Session, kept a
last-seen list in `internal/state/machine-spaces.json`: what each enabled saved machine last
answered of its Workspaces, so a machine that was not connected still listed its Workspaces after
a restart. A saved machine no longer joins that Session, so no process reads or writes the list,
and the list such a release wrote stays as it was for that release to read.

Every command that names a saved machine takes `<id|label>` and resolves it with the one rule
that `--machine` uses: an exact ID first, otherwise the only machine with that exact,
case-sensitive label. No match is `not-found`; several machines with that label are
`ambiguous-machine`, and only the ID selects one of them. `local`, in any letter case, always
means this computer, so a person or an Agent can name every machine, this one included, the same
way: no saved machine is added or renamed to it, and naming it where a saved machine is expected
is `reserved-name`. A record an earlier version saved under that label still loads, and its ID
names it. Edits resolve the operand under the
writer lock, so the machine changed is the one the catalog names at commit time.

A command that commits an edit then asks a running [machine hub](#machine-hub) to `reload`,
through one attachment that holds and watches nothing, so the hub stops carrying a removed or
disabled record and carries a changed one as it now reads. The attachment opens
[`present`](#attach-or-start): it reaches only the hub serving the data root at that moment, and
when none does, or that hub is closing or goes before it answers, the command starts, replaces and
waits for no hub and does nothing more. A hub binds its endpoint before it reads the catalog, so a
hub that serves later reads the edit. The edit stands whatever the hub answers; only an interrupt
during that wait changes the receipt, to `cancelled` with `committed` true.

Corruption never becomes an empty catalog and its bytes are preserved. A failed local commit does not roll back a remotely started Session. Cancellation after commit preserves the committed receipt.

## SSH host suggestions

A form that adds a machine may offer the host aliases of the person's OpenSSH client configuration as address suggestions. They come from `.ssh/config` below the home folder (`USERPROFILE` on Windows, `HOME` elsewhere) and the files it includes, read as ssh_config(5) reads them: case-insensitive keywords, a keyword separated from its arguments by whitespace or one `=`, `#` comments, and quoted arguments. Every `Host` alias is kept except a pattern with `*` or `?`, a `!` negation, and anything the `ssh` target rule rejects. `Include` follows each argument wherever it appears, even inside a `Match` or `Host` block: `~/` starts at the home folder, a relative path at `.ssh/`, and `*` and `?` components expand to the matching files sorted by path. Nothing else is read and nothing but the aliases is kept. A configuration beyond the read's bounds, or a file that includes itself through its own chain, leaves no suggestions at all. The form opens at once and reads the suggestions on a thread of its own; a read that fails, or has not ended 5 seconds after the form opened, as on a path that does not answer, leaves the form without suggestions and says nothing. The suggestions never change how `ssh` connects.

## Connect and disconnect

`machine connect <id|label>` and `machine disconnect <id|label>` resolve the operand in the
catalog, then ask the [machine hub](#machine-hub) through one attachment that holds nothing and
watches nothing. Each first saves the machine as [Settings](#machines-in-settings) does: connect saves it enabled and disconnect disabled, under
the writer lock and before the hub is asked, so a machine a person disconnected stays
disconnected, whatever needs it, until someone connects it. The receipt reports that save, and a
save that fails ends the command before the hub is asked. A `--machine` command that places on such
a machine fails `disabled-machine`, which tells how to connect it, and a terminal created on its
remote node is [refused](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) with the same
words.

- **Connect** starts a hub when none runs, asks it to `reload` so a machine saved after the hub
  started is known to it, then sends `connect` with `origin` `command`. It returns when the reply
  arrives: once the Machine is `online`, with `remote: "ready"` and the remote product version, or
  with the reason it is not. The deadline is 90 seconds: a hub start, then the hub's own
  [60-second attempt](#carrying-a-machine). The connection stays after the command ends, carried
  by the hub until it is disconnected or the hub expires.
- **Asking on a terminal.** When standard input and standard error are both consoles, the command
  sends `answers` true and becomes the claimant of the [login episode](#login-episode), so the hub
  puts each question `ssh` asks to this terminal; otherwise it sends `answers` false and a sign-in
  that needs a person ends `auth-required` at once, as before. With a client that `asks` attached,
  such as a running TUI, and the Machine not [muted](#login-episode), the interface asks instead,
  as the design's commands that wait for a login do, and the command, with or without `answers`,
  writes `Waiting for login to <label>…` on standard error, in the person's locale, and waits for
  the hub's reply: the person logs in there, declines, or the hub's bound on the question passes,
  which ends it `auth-required`. The 90 seconds stand still for as long as that wait lasts, and a
  request sent again through a hub that replaced a closing one writes no second line. The line
  does not say where the person answers: another terminal's `machine connect` may hold the login
  as well as an interface, and the reply does not tell them apart. Each question goes on standard error in the person's locale: first
  `ssh`'s own prompt, every line marked `ssh:` and escaped, so control characters, escape
  sequences and bidirectional controls show as `\u{…}`, its last 16 lines, each its last 200
  characters, with `…` standing for what was cut, so the sentence that asks always shows, then one
  line naming the Machine's `ssh` target and what is asked, with the host key's algorithm
  and fingerprint for a new host and a note when `ssh` refused the previous answer of that kind.
  The client reads each prompt as the hub does ([kinds](#login-episode)), so only `ssh`'s own
  first-time host sentence for the Machine's host is read with echo and trusted by typing `yes`;
  every other answer is read without echo. Every answer goes straight to the question's
  [answer endpoint](#answer-path), never to the hub. One the endpoint does not take is reported at
  once: an answer holding a character `ssh` cannot take, such as NUL, reached nothing, so the same
  question is asked again; an endpoint that is gone or refuses it dismisses the episode, and the
  command ends with the hub's reply, `auth-required` when the dismissal ended the attempt. An
  empty line, or `yes` missing for a new host, sends `dismiss`, which ends the attempt
  `auth-required`; Ctrl+C sends `dismiss`, closes the attachment and ends `cancelled` with exit 130. Either way the console's echo is restored. Time spent at a question does not count against
  the 90 seconds; each question has the hub's own bound.
- **`--remember`.** A password or key passphrase typed at the console is kept, in a buffer wiped
  when dropped, until the login ends; a login that ends `succeeded`, or a reply `online`, writes it
  to the [credential store](#remembered-answers), and any other end wipes it. `ssh` asking the
  same kind again refused the kept answer, which goes. Where no store can be used, or the local
  `ssh` is older than OpenSSH 8.5 or names no release, the command says why once, at the first
  password or passphrase question: that passwords cannot be remembered in this kind of login, or
  that they can be with OpenSSH 8.5 or later; it then asks as without the option. Without a
  console nothing is typed, so nothing is remembered. Whatever the option, a question marked `remembered: rejected` is preceded
  by a line saying that the saved password no longer works.
- **`--install`.** The command sends `connect` with `install` true, the person's
  consent to [installing](#installing-on-a-machine) this computer's release on a machine that
  lacks it or holds an older one before it connects, within the same request. The deadline is then
  30 minutes.
- **Agents in a Panel.** An Orchbee Panel gives a command a console on both streams, so an Agent
  that runs `machine connect` there is asked and waits for a person. An Agent that cannot answer
  redirects standard input away from the console, for example from the null device; the command
  then sends `answers` false and a sign-in that needs an answer ends `auth-required` at once.
- **Disconnect** starts no hub: it attaches [`present`](#attach-or-start), and with no hub
  running, or only a closing one, there is no connection, and it succeeds with
  `remote: "not-contacted"` once the operand resolves. Otherwise it asks the hub to `reload`
  before it resolves the operand, so a record that was removed or changed without telling the hub
  ends there too, then sends `disconnect`; a hub whose catalog does not list the machine carries
  nothing for it, and a closing hub, or one that went with no other in its place, ends every
  carrier, so all read as disconnected. The deadline is 15 seconds. The machine's terminals keep
  running.
- A `reload` answered `invalid-catalog` or `storage` leaves the hub on the catalog it had, which
  may name a record as it was, so the command ends with that code and asks for nothing more.
- A reply `stopping`, or a connection lost with the request in flight, is asked once more through
  the hub that takes the closing one's place, from its `reload`; a connect whose second ask meets
  `stopping` again reads `hub-unavailable`.
- An interrupt ends the wait with `cancelled` and exit 130 and leaves the hub's attempt running,
  unless a question is open on this terminal, which it dismisses as above. A
  connect that a `disconnect` from elsewhere ended, or a `reload` that changed the record's target
  or Session, reads `cancelled` with exit 7, the accepted operation's cancelled result; the reply
  does not tell the two apart, so the message names both.
- `remote` reads `unchanged` from the moment `connect` is sent, a deadline or an interrupt
  included, since the hub starts no Session there and nothing else there outlives the link; a
  reply settles it: `ready` once online, `not-contacted` when the hub never tried the machine
  (`not-found`, `disabled-machine`, `unsupported-machine`, `ssh-unavailable`, or a failure of the
  hub itself), and `unchanged` otherwise.

## Machine receipt

`orchbee.machine` reports a connection kind this build does not know as the shared `{ "kind": "unsupported" }`; the content of an unknown kind is never echoed. `error` is a closed list that grows as remote-machine support lands; a reader treats a value it does not know as `unknown`.

`machineState` is the Machine's [state](../../../schemas/machine/README.md#machine-state) when the
hub answered a `connect` of `machine connect` or `machine add` that did not reach `online`, and null
otherwise. Exactly with `remote-install-failed`, `installFailure` is why the last way of the
install failed, and `installTried` lists each way it tried, in order, as `{method, failure}`, with
method `unknown` where the hub named none; both are null otherwise. These names are closed lists
that grow, read as `unknown` when not known. In text, a line after the error's own says which side
is older for `version-incompatible` and how to update it: the machine with `--install`, or this
computer, in a release with `orchbee update`; for `remote-install-failed`, a line for each way tried says why it failed, and a
last line how to install Orchbee on the machine by hand. A `connect` that ends as an install begins
there, such as the install a machine that [follows](#following-this-computer) this computer takes,
reads `machineState` `installing`; for `version-incompatible` and `remote-not-installed` the text
then says, in place of the error's own line, that the install is under way and that the machine
connects by itself once it finishes.

## Addresses and commands

The add forms and `machine add <address>` take an address or a whole `ssh` command, which
`machine_address` reads the same way for all of them.

- **An address** is `[user@]host`, `[user@]host:port`, `ssh://[user@]host[:port]` or a `Host` alias
  from the SSH configuration.
- **A command** is one as it is copied: `ssh` by name or path, after a shell prompt or not, quoted
  as `sh`, PowerShell or `cmd` quote, continued over lines, its options before or after the
  address. Its user and port are read into the target.
- **Kept** as the machine's options is what decides how it is reached and how the login goes: `-i`,
  `-J`, `-F`, `-4`, `-6`, `-C`, `-c`, `-m`, `-b`, `-B` and the `-o` settings of the same effect,
  listed in `machine_address`. A path to a file must be one `ssh` finds from any folder, and is
  kept as typed, `~` included.
- **Left out** without a word is what a background connection has no use for and what Orchbee sets
  itself. What the person may count on, such as a forwarded port or agent, X11 or a command after
  the address, is left out with one line naming it.
- **Refused**, with what is wrong: no host, a port that is no number, an open quote, an option that
  is not known by its name, a password, a relative path.

Once the text is more than a plain address, the forms show what was read of it: host, user, port,
key and jump host, each only if given. Everywhere the address shows it reads `user@host:port`;
the machine's page and `machine list --format json` also give the options.

The record's `connection` is `{"kind": "ssh", "target": ...}`, the target as `[user@]host`, or as
`ssh://[user@]host[:port]` where the port is not 22 or the host is an IPv6 address, which earlier
releases read. The options are the profile's `extensions.sshOptions`, which earlier releases keep
and leave unused: they connect to the same host and may fail to log in. Where an option can send
the connection elsewhere (`-J`, `-F`, `-b`, `-B`, or `-o` `HostName`, `ProxyJump`,
`ProxyCommand` and the like), the kind is `ssh-routed`, which an earlier release lists as
unsupported and never connects. Options this build does not read make the machine unsupported.

`ssh` takes the options after Orchbee's own, so where both name a setting, Orchbee's holds.

## Adding a machine

`machine add <address>` and the TUI's add form run one staged pipeline, `machine_add` in the
workbench Client crate, apart from any drawing, so each check passes or fails the same way in both
and another interface reuses it. The new machine gets its random ID first and is connected through
the [machine hub](#machine-hub) as a [draft](#draft-machines) under that ID: `connect` carries
`draft` with the target, its options and the remote Session name, and the hub carries it as it carries a saved
Machine, so every check after the first runs on one connection with one login. The record is saved
only once the draft reads `online`, under the writer lock against the latest catalog; the hub that
then rereads the catalog finds the ID with the same connection and Session and keeps the draft's
link as the saved Machine's. A draft that never comes `online` is dropped with its link, its login
and any answer remembered for it, and nothing was saved.

The add forms, the TUI's and the desktop page's, ask for the color and the
[address](#addresses-and-commands) only: the color
before the address on one line, which opens a list of the colors, and the SSH config hosts below
it, one a line, any of which the address takes. The machine is saved under its host's name, as
`machine add` names one without `--name`, or under the whole target when that name is no name a
machine takes, such as `local`; Rename and the machine's page change it once it is saved.

Below the address and its hosts both forms say that Orchbee keeps the machine on this computer's
version and that its page changes that: adding it consents to
[Automatic updates](#catalog-and-transitions), and `machine add` says the same in text after it
saves the machine.

- **The TUI.** The form sends `connect` with `origin` `user` through the TUI's
  [holder](#the-tui-as-a-hub-client), starting it, and a hub, when no saved Machine started one yet,
  so its login asks in the TUI's [login overlay](#login-questions) and the draft's events reach this
  TUI alone. Once every check passed it saves the record and rereads the catalog at once, so the new
  row is there and selected when the form closes. A failed check gives the add up at once, and so
  does Escape during the checks: the holder's `disconnect` drops the draft, and a retry takes a new
  ID. A check that ends offering to [install](#installing-on-a-machine) keeps its draft instead,
  until the form closes or another add starts: the form's button then reads Install or Update, and
  pressing it for the unchanged address sends `connect` with `install` true for that draft, so the
  hub copies at once, using any answer remembered at the check. The holder also asks the hub to
  disconnect any draft it is told about that is neither the add in progress nor the add it just
  saved, and the add it saved when the hub's catalog at that save's revision or later does not name
  it, so a draft whose `connect` overtook its `disconnect`, or whose record went before the hub
  reread the catalog, does not stay connected.

`ssh` never changes the person's files by itself. The `ssh` command line Orchbee builds sets
`UpdateHostKeys=no`: since OpenSSH 8.5 the default otherwise lets `ssh` add and remove a host's keys
in `known_hosts` after a login, which a background hub would repeat at every connection.

The remote command, the launch line, is one text for every far end, since the near side cannot know
which shell the remote OpenSSH runs it with. Its first line is for `cmd.exe`, Win32-OpenSSH's default
shell, which runs only that line: `power%OS:Windows_NT=%shell.exe`, where cmd replaces Windows' own
`OS` variable with its whole value removed, starts an encoded PowerShell program with literal data.
Every other shell finds no program of that literal name, which holds no character a shell globs, not
even zsh's `^` or `~` under `extendedglob`, and runs the second line. PowerShell, as a Windows `DefaultShell`, fails its `exec` and starts the same PowerShell
program. A POSIX shell, fish or csh replaces itself with `/bin/sh` running a program that needs no
quote, in one single-quoted word: on macOS and Linux it reads the store under `$HOME/.local/share`,
and on a Windows whose OpenSSH shell is MSYS or Cygwin, such as Git Bash, the Windows store. The line
holds no double quote, which Win32-OpenSSH passes to PowerShell unescaped, and no `\` or `!`, which
fish and csh read inside single quotes. A system or processor no release runs on exits 124, read as
`unsupported` with `remote-platform`.

The launch line resolves the remote program through the remote store, never through `PATH`: in the
store root (`ORCHBEE_INSTALL_DIR`, or a folder under `%LOCALAPPDATA%\Programs` on Windows and under
`$HOME/.local/share` on macOS and Linux) it runs `versions/<version>/<name>` of the hub's own
version where the store holds it, so a remote that [follows](#following-this-computer) this
computer ahead of the hub, or that holds the hub's release beside a newer active one, still serves
the hub's release, and otherwise of the active version that `active.json` names, with the
[link helper](#link-helper)'s word, `--machine-link-v1` for a release up to 0.1.0-beta.24 and
`--machine-link` for any other version, and exits 125, read as
`remote-not-installed`, when it resolves no program or cannot start it. Each build looks only for its own environment's
installation, so builds never meet on the remote either: a release build reads the `Orchbee` store
and looks for `orchbee.exe` on Windows, and the `orchbee` store and `orchbee` elsewhere, and a
development or test build reads only its own `<stem>` store and looks only for `<stem>.exe` or
`<stem>`. It never runs the release installation or another build's, so nothing of theirs starts
and nothing is written into their data folder; a remote without its own installation reads as
`remote-not-installed`, whose sentence in a development or test build says that this environment's
Orchbee is not there. A macOS or Linux store is filled by `install.sh`, or by the desktop application
the first time it starts a Session, a Windows store by Setup or `install.ps1`, and every store
also by an [install from another computer](#installing-on-a-machine). See
[Windows release installation](windows-cli-configuration.md#windows-release-installation).
Every build requires the machine's release to be its own ([versions](#versions)). The launch line
first writes one report line on standard error, `OBLR1 <platform> <architecture>` with the
remote's system as a release names it, so a hub that finds no Orchbee to run there, or one it
cannot use, knows which release to offer; the hub reads only that line of standard error into a
record.

An enabled profile is not evidence of a live connection. Nothing in Orchbee stops a machine's own
Session.

## Installing on a machine

Every build installs its own release on a machine that lacks it, over the link's
[`install` channel](../../../schemas/machine/README.md#install-channel), and only with the person's
consent.

- **When.** A Machine reads `not-installed` when its store for this environment names no program to
  run, and `needs-update` with cause `remote-too-old` when its active release is older than this
  computer's ([versions](#versions)). Either state offers Install or Update while the hub holds a
  [release](#releases-to-install) for the remote's system, with the version and the size of the
  copy, or while the remote can install the release itself or this computer can download it, with
  the version alone; otherwise it says that this computer has none for that system, and how to
  install Orchbee there by hand. A machine whose release is newer reads `local-needs-update`, which
  this computer's own update answers; a machine that [follows](#following-this-computer) this
  computer also takes this computer's release beside its own.
- **Consent.** Only the person's act installs, and each act sends `connect` with `install` true:
  Install or Update on the machine's Status row in Settings › Machines, in the TUI and on the
  desktop page; the add form's button once a check ended in either state with an offer, which then
  reads Install or Update, for the address the check was asked for, as typed; and `--install` on
  `machine connect` or `machine add`. The hub's own attempts and a terminal placed on the machine
  never install. A `connect` without consent ends with the state's own outcome.
- **Ways.** The hub tries each way it has to install, in order, the next only after the one
  before failed by its actual result; nothing is probed in advance. First the remote downloads
  this computer's version with `install.sh` on macOS and Linux, or with `install.ps1` where Windows
  PowerShell runs the [copy line](#the-copy-line), and installs it itself: in a release it fetches
  the scripts from orchbee.com, which read the feed published with that version, and from a test
  hub only where the hub names the installer scripts and their feed ([environment](#environment)).
  A remote that cannot download it goes on to the next way, and any other failure ends the install.
  A development hub skips this way, since `orchbee install` refuses a development release, and so
  does an install below the release a remote was found running, which it refuses too. Then the
  hub copies the release this computer holds for the remote's system; where it holds none, this
  computer first downloads its own version for that system and copies that, a release from the feed
  published with that version and a development or test hub only from a feed it names
  ([environment](#environment)), except a Windows release on Linux, whose zip archive Linux's `tar`
  does not read.
- **Progress.** While the install runs the Machine reads `installing`: the Status row and the add
  form say that the remote is downloading and installing Orchbee itself, or that this computer is
  downloading Orchbee for it and how many megabytes arrived, or how many megabytes of the copy
  reached the machine, then that the release just installed is starting. The hub gives the
  remote's own install up after 15 minutes, this computer's download when no byte arrives for 60
  seconds, and the copy when a mebibyte takes longer than 60 seconds to move, and after the copy's
  last byte it waits up to 11 minutes for the remote to publish the release.
- **Result.** The Machine comes `online` on the installed release, which stays the remote's active
  one for every later connection. Where the remote's active release is higher, it stays active, and
  the installed one is published beside it for this computer's nodes alone; the remote's store
  removes it as it removes any version nothing runs from. Otherwise the request ends
  `remote-install-failed`, the Machine returns to the state the attempt found, and until the person
  asks again the Status row and the add form say why each way tried failed, then how to install
  Orchbee there by hand: the remote could not download the release, or could not install it itself,
  this computer could not download it, this version is not published for that system, the release
  this computer downloaded did not match its signature, the files that arrived did not match the
  signed list, this computer has no release for that system, the store there holds Orchbee for
  another processor, the store cannot be written, the disk is full, another build of this version
  holds its files there, or the install may not have finished, which the next connection finds out.
  A remote whose own install refuses the release because its active release is higher is installed
  again with the copy alone, and a helper of 0.1.0-beta.30 or earlier that refuses the copy with
  `downgrade` leaves the Machine reading `local-needs-update`.
- **Isolation.** The release goes only into the remote's store for this environment, the one the
  [launch line](#adding-a-machine) reads: the `<stem>` folder under `%LOCALAPPDATA%\Programs` on
  Windows and under `$HOME/.local/share` on macOS and Linux, or `ORCHBEE_INSTALL_DIR` where the
  remote's environment sets it. The [link helper](#link-helper) publishes it, and activates it
  unless the active release is higher, through the same verified steps and store lock as
  `orchbee update`; nothing reaches the store before the manifest's signature verifies, and a
  transfer that ends early leaves only the store's private download folder, which is emptied again.
  The release installation and other environments' stores and data roots on the remote stay
  untouched.

### Versions

A Session's Server and its remote Workers run one release, and the older side updates. The hub
therefore reads the release each helper answers with against its own: a lower product version reads
`needs-update` with cause `remote-too-old`, and so, in a development or test build, do another
source commit of the same version where both builds name one and a helper that refuses this build's
fingerprint, another build of this environment, so this computer's build replaces it; a higher
version reads `local-needs-update`.

`local-needs-update` asks this computer to update itself through its own path: automatic updates,
About's Check for updates or `orchbee update` put the newer release in its store, and the Update
control moves the Session there with the restart that keeps every terminal. The first client of
the newer version to reach an older hub replaces it at once, unless a sign-in question waits for
its answer there or it carries the remote nodes of a Session still on the older release
([incompatible hubs](#incompatible-hubs)), and the new hub connects the Machine on matching
releases; nothing has to restart for the update to take effect. An older hub that no such client
reaches ends by itself: once every live Session runs a newer release, none holds it, and it
[expires](#lifetime). A development build has no store and is built again from a newer checkout. A
machine lent to two computers on different releases serves both while its store holds both: the
newer one installs its release there, the store keeps the version that release replaced, and the
[launch line](#adding-a-machine) runs each hub's own version. Once the store no longer holds the
older computer's release, that computer reads `local-needs-update` and updates itself, unless the
machine [follows](#following-this-computer) it, when its hub puts its release back beside the
newer one.

### Releases to install

The hub finds the releases of its own product version it holds to copy once, as it starts, and
those of a version it [follows](#following-this-computer) as it is asked to follow it; a download
brings one as a copy or a staging needs it:

| Source           | Release                                                                                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Its own folder   | A store version folder, as an installed release or a packaged test build holds it, or the cohort a desktop application bundles, holding `release.json`, `release.json.sig` and every listed file at its listed size: copied as it is                                       |
| Its own cohort   | A folder with `cohort.json`, as `pnpm desktop` and native staging stage a development or test cohort: every regular file below it, in path order, for this build's platform, under a manifest the hub writes over each file's size and SHA-256 and signs with the test key |
| The store        | For a followed version other than its own, that version's signed folder `versions/<version>` in this computer's release store, for this computer's platform                                                                                                                |
| Further releases | Each signed release folder of the version directly below `ORCHBEE_MACHINE_INSTALL_RELEASES`, an absolute folder, such as one packaged for another platform; the hub's own folder or the store's wins for its own platform                                                  |
| A download       | The release a copy or a staging downloads for a remote's system none of the others holds, from the feed published with that version, or in a development or test build the feed `ORCHBEE_MACHINE_DOWNLOAD_FEED` names, as the next paragraphs say                          |

A release platform names one release, `<platform>-<architecture>`, which the remote's report or
`facts` picks. A source holds at most 4,096 files and 2 GiB under release paths, its Client among
them, or it offers nothing. A plain Cargo build has neither a signed folder nor a cohort, so it
holds nothing to copy unless `ORCHBEE_MACHINE_INSTALL_RELEASES` names a release of its version. The
test key's private half is public in the repository and only development and test builds hold it; a
development or test helper trusts that key alone and a release helper only the release keys, so
such a signature proves only that the files are the ones the hub listed, and a development or test
build can install only into its own environment's store. The remote verifies a release as
`orchbee update` verifies one, its Agent observation adapter capsule included, and the new Client
must answer `--version` before the release activates.

A download fills `{platform}` and `{version}` in the feed's address with the remote's release
platform and the version it installs; the address is an HTTPS address, an absolute local path or,
in a test build, a loopback address. Before anything in it is read, the feed must verify with this
build's keys as `orchbee update` verifies one and name that version; a feed that is not there, or
names another version, reads as a version not published for that system. The archive it names
must match its size and SHA-256 before this computer's `tar` unpacks it, and the signed manifest
inside must verify and name the feed's release. The download runs in
`internal/machines/downloads/<carrier>` under the data root, a private folder removed once the
copy or the staging no longer needs the release, and the hub empties `downloads` as it starts. A
copy carrier that ends, and a staging given up, gives its download up.

`offer.bytes` and the copy's total count what the copy sends: the Client once to start the helper,
then every listed file. Where the hub holds no release for a remote that can install one itself,
or that this computer can download one for, its offer names this computer's version without
`bytes`.

### The copy line

An install runs on a carrier of its own whose remote command, the copy line, takes the launch
line's place: it starts the helper from a Client it receives over the connection, so a remote with
no Orchbee, or an older one, can take the release.

1. The copy line writes `OBLR1 <platform> <architecture>` on standard output, or exits 124 on a
   system or processor no release runs on. In Windows PowerShell the line carries only the start
   of its program, which adds `powershell`, and the hub writes the rest as one line, which the copy
   line reads and runs, so no version lengthens the line past `cmd.exe`'s 8,191 characters. A
   Windows MSYS or Cygwin shell reads no program.
2. Where the remote installs the release itself ([ways](#installing-on-a-machine)), the hub then
   writes one line, a program the copy line runs, which stays out of the remote command's length.
   On macOS and Linux an `sh` program downloads `install.sh` from the scripts folder with `curl`
   into a private temporary folder and runs it with `--version <version> --no-path` and the feed in
   `ORCHBEE_INSTALL_SH_FEED`, under the login's own file mode mask. In Windows PowerShell a
   PowerShell program downloads `install.ps1` with `curl.exe` into a private temporary folder and
   runs it in a Windows PowerShell of its own with `-Version <version> -NoPath` and the feed in
   `ORCHBEE_INSTALL_PS1_FEED`. Either script runs apart from the line's standard streams. The
   program writes `OBLR1 installed` when the script exits 0, then runs `versions/<version>/<stem>`
   as step 6 does and the hub writes its offer as on the helper's `bye`; `OBLR1 offline` when the
   script or the release could not be downloaded, `curl` missing or the script's status 10, and
   the copy goes on; and `OBLR1 failed <status> <active>` otherwise, with the script's status, or 1
   where PowerShell could not start the script, and the version the store's `active.json` makes
   active, read as the launch line reads it and left out where it names none, then exits 1.
3. The hub picks the release for that system, downloading it first where it holds none
   ([releases to install](#releases-to-install)), and writes its Client's size in decimal digits
   and an LF, then the Client.
4. The copy line reads exactly that many bytes into `.bootstrap/<stem>`, with `.exe` on Windows,
   under the store root, through a `.part` file it then renames, writes `OBLR1 ready`, and runs that
   Client with `--machine-link` on the same standard streams. It exits 123 when the volume has no
   room for the Client: on Windows the volume refuses to reserve the Client's size before a byte is
   written, and elsewhere `head`'s message in the C locale says the volume is full. It exits 125
   when it cannot place or start the Client otherwise, and a Client it could not place leaves no
   `.part` file.
5. On `OBLR1 ready` the hub writes its `OBHS` offer, and the link runs as any other: after `facts`
   the hub opens the `install` channel and sends the release.
6. When the helper answers `installed`, `present` or `beside`, the hub ends the link with `bye`
   `done`, and the helper answers with its own `bye`, its last frame, reads nothing more and
   exits 0. The copy line then runs `versions/<version>/<stem>` of the version it installed, with
   `.exe` on Windows, with `--machine-link` on the same standard streams, on macOS and Linux under
   the login's own file mode mask rather than the copy's; it exits 125 when that program is
   missing. A Client that exits otherwise ends the line with its status.
7. On the helper's `bye` the hub writes its offer again, and the installed release's helper answers
   it as a launch carrier's would, so the copy's one login also starts the release.

Each line is at most 80 bytes; a longer one, such as text a remote shell writes first, fails the
install. The Client in `.bootstrap` stays until the next copy replaces it; only `versions/` and
`active.json` make an installation.

Until its helper answers, a copy carrier that ends reads as a launch carrier would where `ssh`
failed or the copy line exited 124, `store-unwritable` where the copy line exited 125, `disk-full`
where it exited 123, and `failed` otherwise; after that it reads `failed` before the release's last
byte went and `unknown` after. A download here reads `offline` when it could not reach the feed or
the archive, or when no byte arrived for 60 seconds, `no-release` and `verification-failed` as
above, and `failed` otherwise. A remote's own install that has not answered within 15 minutes reads
`unknown`, and its `OBLR1 failed` reads `unknown` for status 8, with which `orchbee install` leaves
the release's activation unsettled, and `failed` otherwise, except that status 3, its refusal, with
an active version above the one the hub installs starts the install again with the copy alone,
whose helper publishes the release beside that version.
`facts` that offer no install read `foreign-architecture` or `store-unwritable` by their reason.
Once the installed release's helper follows, the carrier reads as a launch carrier's attempt does,
except that a release it then finds missing or older fails the install.

A development or test hub's [stand-in](#the-carrier-child) runs in place of `ssh` and the copy line
with this computer's own shell and the copy line as arguments,
`<system folder>\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand <copy line>`
on Windows and `/bin/sh -c <copy line>` elsewhere, which it runs as `sshd` would. A stand-in that
stands for another computer gives that command the far end's environment without the askpass
pairing (`ORCHBEE_MACHINE_ASKPASS`, `SSH_ASKPASS`, `SSH_ASKPASS_REQUIRE`, `DISPLAY`), since any
start of this program with the pairing set and arguments other than the link helper's word is an
[askpass helper](#askpass-helper).

### Following this computer

A machine whose [updates](#catalog-and-transitions) are Automatic follows the version this computer
moves to. Each Session's Server tells the hub the version it follows with the
[`follow` request](../../../schemas/machine/README.md#follow): its own, and the store's active
version once that is newer while the Session saves a machine
([the Server's side](../../orchbee-server/README.md#managed-machines-follow-this-computer)).
The hub follows the newest of them, and nothing older than its own version. While it follows a
version it installs that version, without a person's consent, on each enabled SSH Machine of a
catalog whose record is `managed` and whose remote runs another one; a Manual Machine and an add's
draft are never installed this way. A remote that another computer moved to a newer version keeps
it active and takes the followed version beside it, for this computer's nodes alone.

- **Over the link that is up.** A Machine that is `online` is sent the release on its link's
  [`install` channel](../../../schemas/machine/README.md#install-channel), the staging, which this
  computer downloads first where it holds none for the remote's system
  ([releases to install](#releases-to-install)). The Machine stays `online` on the release it runs,
  and its terminals and other channels go on; the release becomes the remote's active version, or
  is published beside a newer one, and the next link of a hub of that version runs it. The hub
  gives the staging up when no byte moves for 60 seconds, and after its last byte waits up to 11
  minutes for the remote to publish it, as for a copy; a lost link ends it unsettled.
- **Through the copy line.** A Machine without this computer's release, `not-installed` or
  `needs-update` with cause `remote-too-old`, and one whose remote runs a newer version than the
  hub's other than the followed one, which reads `local-needs-update`, is installed through the
  [copy line](#the-copy-line), as a `connect` with `install` installs it, when an attempt finds it
  so, or at once while it is idle in that state. It reads `installing` meanwhile, and once the
  release is installed its helper answers with the followed version, so it reads
  `local-needs-update` until this computer moves to that version.
- **Once each.** The hub installs a followed version once per Machine in its life. A failure that
  met no connection, ended unsettled or met another install, `offline`, `unknown` or `busy`, is
  tried once more when the Machine is next reached, and any other is not tried again for that
  version. Install or Update on the machine, a person's act, installs this computer's own version
  and is tried whatever failed before.

## Removing a machine

`machine remove <id|label> --confirm` removes the record and forgets its
[remembered answers](#remembered-answers), unless another Session still saves the machine, as a
copy made by `session create --copy` does; a catalog that cannot be read counts as saving it.
Nothing on the remote is deleted: its Orchbee, its files and its own Session stay.

A saved machine joins no Session of the machine's own, so nothing names one or stops it:
`machine add` takes no `--remote-session` and saves `default`, which an earlier release that reads
the record joins, and `machine remove` takes no `--stop-session`. Each is a usage failure, as an
option the command does not take.

Removing a machine ends the Session's terminals on it, so `machine remove` requires
`--confirm` and waits up to 30 seconds. Before the record goes, a running Session whose Server lists
`machine-release` [releases the machine](../../orchbee-server/README.md#remote-node-loss): its
terminals there end while the machine's node serves, and otherwise keep running there until they
are reclaimed on the machine or it restarts, which a warning on standard error then says. Their
Workspaces stay, and each such terminal shows that its machine was removed. The JSON receipt's
`release` holds how many of the Session's `terminals` ran there and whether they `ended`, or null
where no Session ran or its Server cannot release a machine. A release that fails keeps the record
with `release-failed` (exit 9); once the Session released the machine, the record goes even if the
command is interrupted.

## Command routing contract

`orchbee --machine <id-or-exact-label> <command>` selects an enabled saved machine by the
[`<id|label>` rule](#catalog-and-transitions) and never changes the catalog; `--machine local` runs
the command on this computer as if the option were absent. Help is local. No command travels to
another computer: the prefix places what a command creates, and narrows what a list shows, in this
computer's Session, so `--session` still names this computer's Session beside it, and that
Session's catalog resolves the selector.

A command runs on the machine of the terminal it is typed in, though it works in this computer's
Session, whose catalog only this computer has. On another machine the Session's Server
[names the saved machines](../../orchbee-server/README.md#client-handshake-and-process-query) to
it, and `--machine` finds one by the same rule; a Server of an earlier release names none, which
leaves `local` alone there. `machine list` shows them there too, with the state each has at this
computer's hub: it marks the machine the command runs on, reads what is free on that one alone, and
gives no color, `profiles` or `revision`. Every other `machine` command would change or connect
what only this computer keeps, and is refused there as `node-terminal` (exit 3). Without the prefix `workspace create` makes a Workspace on the machine the command runs on, and
`agent start` places its Agent as [Agent startup](windows-agent-start.md#invocation-and-prerequisites)
describes.

With the prefix, `workspace create` makes a Workspace that runs on the machine's
[remote node](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes), which the
Session's Server starts through the hub, connecting the Machine; `tab create`, `panel split` and
`panel create-terminal --child` make a terminal that runs there the same way, whatever machine its
Workspace is on. `--machine local` places either on this computer. `workspace list`, `tab list`,
`panel list` and `terminal list` keep only what runs on the machine the prefix names, connected or
not, or on this computer for `local`: a Workspace by its own machine, a Tab by the machine its new
terminals open on, a Panel by its main terminal's and a terminal by its own. `port list` and
`process list` keep what runs on that machine, `port get`, `port stop` and `process end` look for
their port or process there alone, and `port forward` and `port unforward` name with it the machine
whose port is reached from the Session's computer, so they refuse `local`. `machine list` adds
`terminals`, how many of the selected Session's terminals run on each machine as that Session's
Server counts them, or `unknown` when the Session does not answer within two seconds, as when it is
not running.

A creation's `--cwd` names a folder on the machine its new terminal runs on: the one the prefix
names, else the one it takes from its Workspace, Tab or main terminal. An absolute path goes as
written, and that machine's Worker checks it; one in another system's form than that machine's home
folder is refused like a relative path, because the caller's shell may have put in its own home
folder for an unquoted `~`. On another machine than the
command's, `home`, `~` and a `~/` path start from the home folder that machine reports through the
hub that serves the data root, which the command asks without starting a hub or connecting the
machine: a machine that is not online fails as `service-unavailable` with reason
`machine-disconnected`, and one that does not say within three seconds with stage `machine-home`,
before anything is submitted. A command on another machine has no hub to ask and takes every such
home, this computer's included, from the Session's Server, which learns a machine's once it is
online. `follow` and an omitted `--cwd` follow a folder only
on that machine; otherwise a terminal starts where the Server places it there, and a Workspace in a
source Workspace's folder on that machine, else in that machine's home. `current` and a relative
path name folders of the machine the command runs on, and `workspace create --cwd workspace` with a
source Workspace on another machine names a folder there: for a terminal elsewhere each is a usage
failure (exit 2) that names what to give instead. A `terminal.new_cwd` of `current` or a path, which
names a folder of this computer, follows there instead.

A selector the catalog cannot resolve, or that names a disabled or unsupported machine, fails before
anything is submitted with a failure document `orchbee.cli.failure.machine-route`, which names its
`reason`, the `remoteOutcome` `not-submitted` and a failure kind; the exit code follows from the
kind alone. Every other command, `server stop` and the `set-machine` commands included, runs on this
computer with `--machine local` and refuses any other machine as an option it does not take, a
usage failure (exit 2) before anything is read; help stays local.

Releases up to 0.1.0-beta.26 forwarded the whole command line to the machine's own Session over the
hub's [`route` channel](#channels). The [link helper](#link-helper) still runs such a routed command
for a hub of an earlier release: it refuses a `machine-route` generation it does not read, then
revalidates the Session, argument grammar and command allowlist under its own grammar before
spawning its own executable with literal arguments in an owned Windows Job or process group, with
the private `ORCHBEE_ROUTED_COMMAND=1`, so a creating command does not start its Session there. It
refuses a routed `server stop` as not submitted, and its reply carries output bytes, diagnostics and
the exit status, bounded, never reconstructed from SSH diagnostics.

## Changing a Workspace's machine

`workspace set-machine <workspace> --to <machine|local>` changes, within its Session, the machine a Workspace opens new terminals on, and `tab set-machine`, `panel set-machine` and `terminal set-machine` do the same one level down; the [Server](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) owns what each change keeps and refuses. A Workspace or Tab change keeps every running terminal where it runs and takes neither `--confirm` nor `--dry-run`; it may name a disconnected machine, whose new terminals are refused until it connects, though a Workspace only one it has used before. A Panel or terminal change starts that terminal again on the machine, ending what runs in it, so it requires `--confirm`, and it refuses a disconnected machine with the words that say how to connect it. A Workspace in a linked worktree keeps its machine: the command refuses it with `rejected` and reason `worktree` once Git answers, and when Git cannot say the change goes ahead. Each answers `orchbee.mutation.result` with its action, the `machine` it names, `local` or a machine ID, and the identities it touched; a Session that does not list `machine-placement` is refused with `incompatible` before anything is sent. No build re-creates a Workspace in another computer's Session, as releases up to 0.1.0-beta.26 did.

### Change machine

The TUI and the desktop window offer `Change machine ▸` at every level once the Session has saved another machine, and also while a level runs on a machine no longer saved, so that it can leave that machine. The change runs the same command a level's `set-machine` runs:

- **Where.** A Workspace's menu offers it after Move to Project; a Tab's after its group rows; a Panel's, for its main terminal, before Close; a main Agent row's and a sub-Agent row's after Allow confirmations, the menu a desktop terminal bar item opens included; and the TUI's main terminal row after Rename. The global action menu offers it for the Workspace in use. In the desktop window a web page offers it after Copy URL, in its `⋯` menu and in the menu of a Tab that is the page, and the machine mark in its address bar opens the list itself.
- **The list.** The heading says what the level's machine decides, `New terminals open on` for a Workspace or a Tab and `Runs on` for a Panel, a terminal or a web page, and ends with the names of the columns every row ends with: `Free CPU`, `Memory`, `Disk` and `Terminals`. This computer leads, then every saved machine: usable ones with room first, then usable ones low on something, ones that need a login, and ones that cannot take a terminal now (not connected, connecting or of another version), each band by name as Settings orders it, the order taken once when the list opens, so a row never moves under the pointer. A row is one line: the machine's name, then what it has free and how many of the Session's terminals run there, each figure at the end of its column under the column's name, read as Settings reads it while the list is open; a machine that cannot take a terminal shows its state word from the first column's start in place of the figures. A number turns amber below 20% CPU, 4 GB of memory or 25 GB of disk, a value its source cannot give reads "—", and no row is disabled. The list is as wide as its names and columns need: a TUI column is never narrower than `100%` or `999 GB`, so a reading in that range moves no row, and the desktop window's list widens past the menu width to fit them. Where the room is short, a name shortens before the columns, and the heading's words before the columns' names; a TUI list whose names would keep fewer than eight cells, like the list in a desktop window too narrow to leave its names about as many characters, shows the names alone. The level's machine carries the check, and choosing it changes nothing; choosing the machine of the level above makes the level follow that level again. Past eight saved machines a `Find a machine` query leads, and `Manage machines…` ends the list.
- **A Workspace or a Tab** changes at once: running terminals stay where they run, and new ones open on the machine chosen, which may be a disconnected one whose new terminals are refused until it connects. A Workspace goes to a disconnected machine only when it has used that machine before, and is otherwise refused with the [notice](#disconnected-machines) that says why and how to connect it. A Workspace first asks whether [what is open in it](#what-goes-along-with-a-workspace) goes along, and in the desktop window then settles the File Bar's unsaved edits, since its files follow it. A Workspace in a linked worktree keeps its machine, and once Git has answered its row says so.
- **A Panel or a terminal** starts that terminal again on the machine chosen, in the same folder relative to home where it exists there and in home otherwise; its child terminals stay where they run. While it runs a program it asks first: `Restart this terminal on MacBook?`, the program that would stop and `Files are not moved.`, with Restart focused in the destructive tone. The question appears on its own once the Server says the terminal is busy, so Enter and Restart act only after it has shown for a second with no other key pressed. A disconnected machine is refused with the [notice](#disconnected-machines) that says how to connect it.
- **A web page** opens its address again on the machine chosen, with the same profile, in a new instance of the page, and asks nothing.

A new terminal that opens on another machine than this computer, a new Tab on its Workspace's and a child terminal on its Panel's main terminal's, starts that machine's System shell: the saved profiles name programs of this computer, so there the New Tab and child terminal menus of the TUI and the desktop window offer the System shell alone of them, marked Default, and the [Server](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) starts it in place of a custom default profile for `+` and a split as well.

The desktop window starts an Agent wherever the new terminal runs, and lists the ones that machine's own Worker finds there: in Start Agent for the place chosen, in a Workspace's menus and on its sidebar row's `+`, and in the New Tab and child terminal menus after the System shell. A machine that is not connected yet is reached once the person opens such a list, as a new terminal there would reach it, and the list says that it looks for installed Agents meanwhile; one that a person disconnected stays so, and the list says that they could not be checked. An Agent whose conversation Orchbee shows opens as one there too. The TUI lists only this computer's Agents and starts none on another machine: its [Start Agent picker](start-agent-picker.md) shows a place whose terminal would run there — a new Tab, a split, or the focused Panel, whose main terminal the start types into — grey, lists no Agent while it is shown and says why, and its Workspace menu's Start Agent is grey with the reason "Agents can’t start on another machine yet" while that Workspace's new Tabs open there. The desktop window does the same with a Session of 0.1.0-beta.38 or older, which tells only this computer's Agents. A new Worktree's Workspace runs on this computer, so an Agent starts there in either. `orchbee agent start` has no such list to show: it starts the program it is given on the place's machine or on the one `--machine` names, and reports one that is not installed there, as [Agent startup](windows-agent-start.md) describes.

#### What goes along with a Workspace

When the machine chosen can take a terminal, and a terminal that runs nothing or a web page is open on the machine a Workspace leaves, the TUI and the desktop window ask before anything changes: `Move “api” to MacBook?`, in the TUI `Move Workspace to MacBook?` over the Workspace's name. Otherwise the Workspace changes at once. The question's one option, `Also move 3 idle terminals and 1 web page`, is on, and beneath it stands by name what goes along and what stays: a terminal starts again there without its output so far, a page loads again there, and a terminal that runs something stays where it is. Move changes the Workspace's machine, with or without the rest; Cancel changes nothing.

- **What can go along** is every terminal and web page of the Workspace, in every Area of it, on the machine the Workspace leaves. What the person put on a third machine stays there. So does a terminal in which an Agent waits to start, a new conversation's draft or a conversation held after a restart, because another machine starts none; the question does not name it. A Tab without a machine of its own follows its Workspace by itself.
- **Which terminals are idle** the Session's [idle check](../../orchbee-server/docs/terminal-tab-close.md#workspace-idle-check) tells. The question opens with its answer, or after 400 ms without it and fills it in, which leaves the option as the person set it. One the Session could not tell about, as on a machine nothing reaches, stays. A Session without that check, or one that gives no answer, lets the question say the rule in place of the names, and each terminal is then asked as its turn comes.
- **The moves** start once the Workspace itself has changed: three terminals at a time, each by the change a terminal's own Change machine makes, but only while it still runs nothing, and beside them the pages one after the other, since each may ask before it is left. The TUI cannot show what a page asks, so there such a page stays. Each stands on its own, so one that cannot go, or a lost connection, leaves the Workspace and the rest of it as they are. A terminal that started a program meanwhile stays without another question. Once the machine is disconnected or the Session is full, the terminals after that are not tried.
- **What was to go along and stayed** one notice names, with the reason, until the next press, in the TUI until the next command. A second change of the same Workspace waits until the moves of the first are done; the TUI offers none of any level until then. A TUI that lost its connection meanwhile names nothing: what had not moved is where it was.

## Disconnected machines

A machine a person disconnected stays disconnected until someone connects it, so a task that needs it is refused instead of connecting it: a new Workspace, Tab, split or child terminal there, a Panel's or a terminal's Change machine to it, and a Workspace's Change machine to it while that Workspace has used no folder there. The [Server](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) names such a refusal `machine-disconnected`.

The status line already says the machine is disconnected, so the Clients answer the press with a notice that names the machine and how to connect it, and a press never looks ignored:

- **The TUI** shows a notice dialog over the screen, below a login or a question: the task as its title, `New Workspace`, `New Tab`, `Split Panel`, `New Child Terminal`, `New Terminal` or `Change Machine`; `Windows mini is disconnected.`, or for a Workspace's change `Windows mini is disconnected, and this Workspace has no folder there yet.`; `To connect it, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'.`; and Close. Enter, Esc, Close, `[x]` and a press outside it close it, and a later refusal replaces it. A machine the TUI cannot tell is named as this Workspace's machine, or that machine for a change.
- **The desktop window** says the same sentences as one notice, `Windows mini is disconnected. To connect it, …`, which stays until the next press; its task is the one just pressed, so the notice does not name it.
- **The CLI** fails with `service-unavailable` and reason `machine-disconnected`, naming the machine, as [command routing](#command-routing-contract) describes; for `workspace set-machine` its text also says that this Workspace has no folder there yet.

## Machine marks

A level of a Workspace names the machine it runs on with a mark one space after its title: `@` and the machine's name, the name in the machine's color at the title's regular weight, this computer as `@local`. A machine no longer saved is named by the first eight characters of its ID. A Workspace row names the machine its primary Directory is on at the end of its first line, only where that is another machine than this computer, so this computer's Workspaces carry no mark; a Workspace on a machine no longer saved names it even while no machine is saved. A lower level names its machine only where it differs from the level shown above it:

- a Tab, against its Workspace, except that a Tab that is one web page names the page's machine
  unless both the page and its Workspace are this computer, as the page's address bar does;
- a Panel's main terminal, in the Panel's title, against its Tab;
- a child terminal, in its Panel's terminal selector and on its drawer, against its main terminal;
- an Agent row in the sidebar: a main terminal's against its Workspace, a sub-Agent's against its main terminal.

In the desktop window a Workspace row carries the mark at the end of its second line, since its tools end the first, and the person can hide it. An Agent row, and a folded Workspace's line that names its one Agent, carry it at their end only once the person has the rows show it, and then wherever the [card](../../web/docs/project-workspace.md#row-cards) beside the row names a machine; the folded Workspace's line leaves out the machine the line above it names. Each is `@` alone until its row is current, under the pointer or focused, and then has the name. A card names its row's machine in the machine's color, without `@` and only where that is another machine than this computer.

A Project's New Workspace menus list each of its folders once on each machine, and a folder on another machine than this computer follows its name with that machine's mark, as in `web` and `web @Windows mini`; choosing that row creates the Workspace in that folder on that machine.

Choose directory for new Workspace… beside a Workspace on another machine than this computer names a folder of that machine, where the new Workspace runs: `~` is the home that machine reports, so beside a Workspace on Windows mini `~\code\web` opens `code\web` under Windows mini's home, and the desktop window offers its path form in place of this computer's folder picker. The folder it starts with, like the one New Workspace opens beside that Workspace, is that machine's home where the [Server](../../orchbee-server/docs/workspace-terminal-directory.md#remote-nodes) finds the folder that Workspace works in gone from the machine.

A Panel alone in its Tab has no title, so where its main terminal runs on another machine than its Tab's, the TUI names that machine at the end of the Tab strip and the desktop window gives the Panel its title bar, with the main terminal's title and the mark; on the Tab's machine neither shows anything.

Short of room, a lower level's mark gives way before its title: the machine's name shortens in its middle, down to `@`, an ellipsis and its last three characters, and only then does the title shorten. A mark at a row's end, as on a Workspace row and in the desktop window on an Agent row, gives way first too, but a machine name of up to eight characters stays whole and a longer one keeps its start before the ellipsis, as in `@build…t-2`. A Panel's title bar in the desktop window too narrow for a title beside even the shortened name shows the mark as `@` alone, in the machine's color, whose accessible name and tooltip still say the machine. A place that shows a glyph alone, such as a narrow item of a Panel's terminal bar, drops the mark, which its accessible name and its tooltip still say.

The TUI reads the marks from the canonical Snapshot in `crate::machine_marks`, and paints them on the sidebar's Workspace and Agent rows, the Tabs on the strip and in the Mobile tier's list, pane titles, a bare pane's strip end, the rows of a Panel's terminal selector, the top edge of its child terminal drawer and a Project's folder rows. The desktop window reads the same Snapshot as its machines surfaces publish, and paints them on the Tabs, the Panel title bar, the items of a Panel's terminal bar, the header of its child terminal drawer and, where the person has them there, the sidebar's Workspace and Agent rows, and writes them after a Project's folder rows' names.

A mark only names its machine and opens nothing: a press on it is a press on the row, Tab or title it stands in, and [Change machine](#change-machine) stays in that level's menu. A web page's mark in its address bar is the exception: it opens the page's Change machine list.

## Link helper

`orchbee --machine-link`, with no other argument, is the remote end of the
[`machine-link`](../../../schemas/machine/README.md) connection: the hub starts it over `ssh` and
speaks to it on its standard input and output. One pair of pipes carries several remote nodes at
once. A hub of this build opens no `session`, `route` or `ensure-session` channel; the helper keeps
serving them, Sessions' byte streams, [routed commands](#command-routing-contract) and Session
starts, for a hub of an earlier release, whose saved machines joined the machine's own Session. Windows, macOS and Linux serve
it; elsewhere it answers unsupported before reading a byte. It is the only remote entry Orchbee
starts over `ssh`, and it also answers `--machine-link-v1`, the only spelling a release up to
0.1.0-beta.24 answers or asks for. The contract owns every byte; this section owns how the helper
meets it.

Before it reads any Orchbee state, a Windows helper reads its own token; a macOS or Linux helper
has none to check. Win32-OpenSSH gives an
administrator's logon an elevated token, and a Session started with it refuses the Clients the
person starts at the desktop. A token above Medium integrity or with BUILTIN Administrators enabled
therefore never serves the link: the helper starts itself again with a
[standard token](../../../crates/local-runtime/README.md#windows-standard-rights) derived from its
own (administrator groups for deny only, the privileges a filtered token keeps, Medium integrity,
the user as owner, a default access list of the user and SYSTEM), hands it its standard input,
output and error, closes its own copies, and exits with the child's status. The child is the
helper, and the Session it starts runs with standard rights. When the derivation or the start
fails, or the derived token is still elevated, the helper exits 5 and writes `link-rights` to the
remote's [daily log](../../../crates/local-runtime/README.md#diagnostic-log) with
`outcome` `refused` and `reason` `derive`, `still-elevated` or `start`; it never starts an elevated
Session. A child status above 255 also ends with 5 and `link-rights` `outcome` `child-failed` with
that `status`. Every helper that passes the check writes `link-rights` with `level` `low` or
`medium`, `admin` `deny-only` or `absent`, and `elevated`, the token's `TokenIsElevated` as 0 or 1.
An administrator who wants an elevated remote terminal opens a plain `ssh` session instead.

`ensure-session` uses the same activation as `server start`; the Server it starts outlives the helper. A Session's endpoint is found as a local Client finds it and must belong to the same user.

On macOS the Server a helper starts leaves the helper's session and process group, as every local
start's Server does, so the end of the connection leaves it running. On Linux it stays in the
session `sshd` created for the connection, which has no terminal, so no hangup reaches it when the
connection ends; a host whose systemd-logind sets `KillUserProcesses=yes` still ends it with the
login, an [accepted limit](#accepted-limits). Win32-OpenSSH runs each connection's processes in one Job that ends every member when the
connection closes and lets a member create a child outside it on request
(`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` and `JOB_OBJECT_LIMIT_BREAKAWAY_OK`, set in
`contrib/win32/win32compat/w32-doexec.c` from 7.9 on and in `session.c` in 7.7.2). The helper
therefore creates the Server with `CREATE_BREAKAWAY_FROM_JOB`: the Server, its Worker, Host and
terminals run outside that Job, so disconnecting, a killed `ssh` and a dropped connection leave
them running, and the next link's `ensure-session` joins the same Server. An elevated helper and
the standard helper it starts both stay in the Job and end with the connection. A Job that keeps its
processes refuses the request, and the Server then starts inside it, as before, and ends with the
connection. The start itself succeeds either way. Each start writes `session-start-source` and
`server-job` to the remote's
[daily log](../../../crates/local-runtime/README.md#diagnostic-log), the latter with
`outcome` `outside`, or `inside` with the refused request's error kind as `reason`.

A `node` channel, which the helper serves only when the hub negotiated capability `node`, starts
one [remote node](../../../schemas/machine/README.md#node-channel). A node of another release is
reset `version-mismatch` before anything starts. A node this machine's person
[reclaimed](#lent) is reset `reclaimed` under its record's writer lock, after any of its processes
still running ended, until an open says the Session recorded the reclaim; that open removes the
mark, and the node begins afresh with nothing kept. Otherwise the helper begins the node's next
generation in its record in `internal/nodes/<installation>/<session>/`, which is also the node's
runtime folder: under the record's writer lock it ends the Worker the earlier generation recorded,
by its process ID and creation time, and keeps every Host and Keeper still running registered for
the new Worker to adopt. The record also keeps the names the open gives for the Session's computer
and the Session, which this machine's [Lent](#lent) group shows. It then binds a Worker endpoint
named by a fresh ticket and starts the node's Worker as a restart's Server starts its own, with
that ticket and the Worker ID the open names, so the Worker connects to the helper and adopts what
the node keeps. A Worker registers only in the
generation its helper began, so of two helpers that start one node at once, the later one's Worker
serves. The Worker is created as `ensure-session` creates a Server, outside Win32-OpenSSH's Job
when the Job allows it, and each start writes `node-job` as `server-job` is written; on macOS and
Linux it stays in the session `sshd` created for the connection, which has no terminal, and leads a
process group of its own. The helper
sends `accept` once the Worker connected, within 20 seconds, and otherwise resets the channel
`unavailable`; a Worker that started without connecting exits once it finds no endpoint or its
connection closes. Every `node` channel it serves writes `node-start` to the remote's daily log,
with `outcome` `connected`, `version-mismatch`, `reclaimed`, or `failed` with the failed `step`
(`name`, `cohort`, `record`, `endpoint`, `spawn` or `connect`) and the error kind as `reason`.

While it serves a node's `node` channel, the helper also serves that node's Client endpoint for the
node's [`relay` channels](../../../schemas/machine/README.md#relay-channel), so `orchbee` in the
node's terminals reaches the Session the node serves: the endpoint the node's runtime folder names,
bound as a local Session's Client endpoint is, for this user alone. While another helper of the
node, one whose link was lost, still holds the endpoint, the new helper binds again every 100
milliseconds until it can; on macOS and Linux a socket file that no listener holds gives way at
once. A `relay` channel the hub opens waits in the node's table, a connection waits there for at
most 2 seconds, and each connection takes the oldest waiting channel and is then relayed as a
`session` channel's connection is. When the `node` channel ends, the endpoint closes, the
connections still waiting end, and the channels still waiting are reset `unavailable`. A Client in
a node's terminal never starts a Session in the node's folder: it only connects, and when no helper
listens there, or the connection ends before any answer, it says that the Session's computer cannot
be reached.

While it serves a node, the helper also answers the node's
[`files` channels](../../../schemas/machine/README.md#files-channel), which carry the File Bar
process the node's Worker starts for the Session. Each binds a fresh one-shot endpoint that the
node's runtime folder names, for this user alone, accepts the channel with the endpoint's address,
relays the first connection made there as a `session` channel's connection is, and closes the
endpoint. A channel that no connection reaches within 30 seconds closes `failed`.

A `tcp` channel, which the helper serves only when the hub negotiated capability `tcp`, carries one
connection of a web page of the Session, or of a port it
[forwards](../../orchbee-server/docs/ports-and-processes.md#port-forwards), from this machine, as
the [tcp channel](../../../schemas/machine/README.md#tcp-channel) states. A worker of its own
resolves the destination with the system's resolver, which reports no reason it could tell apart, so
any failure there reads `unresolved`, and connects within the contract's 20 seconds. Once connected
it starts the channel's writer, sends `accept`, and relays as a `session` channel relays, except
that each direction ends on its own: the opener's `end` shuts the connection's sending side, and the
connection's end of input sends `end` and waits for the writer before `close` with `ended`. The
helper keeps at most 192 of them, `inbound` channels counted with them, and resets one beyond with
`capacity`. Neither the helper nor the hub writes a destination, a port or a byte of one to any log.

A `listen` channel, under the same capability, holds a port of this machine at which its programs
reach the Session's computer, as the
[listen channel](../../../schemas/machine/README.md#listen-channel) states. One worker accepts the
connections and names each, only once the helper keeps it, so the `inbound` channel its name brings
finds it; at 16 waiting it accepts no more until one is taken or closed. The other closes those
whose 10 seconds passed. When the channel ends, it wakes the first, which waits in the system's
accept, by connecting to the port itself, so the port closes at once. An `inbound` channel takes its
connection and relays it as a `tcp` channel does.

An `install` channel, which the helper serves only when the hub negotiated capability `install`
and its `facts` offered installs, installs the release its records carry into this environment's
store, as the [install channel](../../../schemas/machine/README.md#install-channel) states; while
one runs, another is reset `unavailable`. The helper takes the store's download lock, which
`orchbee update` takes too, and writes each listed file into a private folder in the store as the
file arrives, checking its path, size and digest against the signed manifest once it is complete;
it returns credit only for bytes it wrote and raises the channel's window to 4 MiB. After the
opener's `end` it installs that folder as `orchbee update` installs a release directory, verified
with the keys this build trusts, without the `PATH` step and never below the active version, within
10 minutes, and closes the channel with the outcome. A development or test build first removes a
version of its own number that another build of its environment published, by the store's
[rename and deletion](windows-cli-configuration.md#windows-release-installation), and activates a
release of its own version in this process, since a development build's completion helper refuses
to run. Once that version moved aside, what cannot be deleted, such as a program of that build that
still runs on Windows, stays among the store's leftovers until a later completion finds nothing
running from it. A version that cannot move makes the install `in-use`: on Windows a file open
inside the folder holds it, as that build's
[Terminal Host](../../terminal-host/README.md#windows-observation-transport-runtime) holds its
pseudoconsole files for as long as each of its terminals runs.

A channel is begun once an effect may have started on it: a `session`, a `node` or a `relay`
from its `accept`, once its pipe writer runs; a `files` once its process connected and its pipe
writer runs; a `tcp` or an `inbound` from its `accept`, once its connection's writer runs; a
`listen` from its `accept`, after which programs may reach its port; a `route` from the opener's
`end`, once its command worker runs; an `install` from the opener's `end`, once publication may
change the store; an `ensure-session` from its `accept`, since its start runs at once. The contract
lets a responder's
`reset` say only that nothing happened, so the helper never resets a begun channel: it ends with
`close` and its outcome, or, when the link ends first, without a result as the carrier closes, which
the hub reads as an unknown effect. A channel on which nothing began may still be reset. The link
ends when its standard input ends or fails, on the hub's `bye`, and after 90 seconds without a
received frame; each of the three ends every channel alike:

| Channel          | Nothing began    | Begun                                                                                  |
| ---------------- | ---------------- | -------------------------------------------------------------------------------------- |
| `session`        | Reset `stopping` | The pipe connection closes; no further frame                                           |
| `route`          | Reset `stopping` | The command ends through its Job, as the contract requires; no reply, no other frame   |
| `ensure-session` | Never the case   | The start runs to its own 30-second deadline unobserved; no further frame              |
| `node`           | Reset `stopping` | The Worker's connection closes and the Worker exits; no further frame                  |
| `relay`          | Reset `stopping` | The command's connection closes; no further frame                                      |
| `files`          | Reset `stopping` | The process's connection closes and the process exits; no further frame                |
| `install`        | Reset `stopping` | The install stops at its next check, which may come after activation; no further frame |
| `tcp`            | Reset `stopping` | The connection closes; no further frame                                                |
| `listen`         | Reset `stopping` | The port closes with the connections that wait; no further frame                       |
| `inbound`        | Reset `stopping` | The connection closes; no further frame                                                |

Frames committed before the end, a begun channel's data and a `close` included, are written ahead
of `bye` within the writer's 2 seconds.

### Ownership and bounds

The helper is one reader of standard input, one writer of standard output, a supervisor, and
workers per channel. One lock guards the connection state machine of `crates/machine-protocol` and
the channel table; no thread holds it across I/O, and no thread is started per frame.

Backpressure is per channel: a hub that reads slowly blocks the writer, so the stalled channel's workers stop committing and its pipe reader stops reading, and the Session sees its pipe fill while other channels keep their turns; a Session pipe that reads slowly returns no credit, so the hub stops sending on that channel only. At exit a Session start runs to its own deadline and is never abandoned halfway. Ending a channel never stops a Session, its Server, Worker, Host or terminals, nor a node's Host or terminals: the helper only closes its own connection, and a node's Worker ends with it.

## Machine hub

`orchbee --machine-hub`, with no other argument, is the hub: the one process per data root
through which interfaces reach saved machines over
[`machine-hub`](../../../schemas/machine/README.md#hub-records). It serves every Session of the
data root, each only its own catalog, as well as its own lifetime and each Machine's state, and [carries](#carrying-a-machine) each Machine it connects over
one child: `ssh` running the remote [link helper](#link-helper), and [relays](#channels) the
channels its clients open over that child. Windows, macOS and Linux serve it;
elsewhere both hub entries answer unsupported before they touch the data root. A macOS or Linux hub
leaves the session and process group of the client that started it at once, so the client's terminal
signals it neither at an interrupt nor when it closes. The entry is an internal pairing
between this program and its own start path, not a command: nothing outside one installation runs
it, and a release may rename it. Every client reaches the hub through one
[client owner](#client-owner). Two diagnostic entries, equally internal, use it:
`orchbee --machine-hub-state` attaches with `watch`, starting the hub when none runs, prints the
hub's state, its process id, and each Machine's state, with the host key's algorithm and
fingerprint for `untrusted` and `key-changed`, and holds nothing;
`orchbee --machine-hub-hold` attaches with `presence` and `watch` and prints one line per
attachment and event until its standard input ends. None appears in help, completion, or the Agent
guide, and each also answers its spelling up to 0.1.0-beta.24, with a `-v1` suffix.

### Names that freeze

| Name                | Spelling                                                                                                                                                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lock                | `<data root>/internal/machines/hub.lock`                                                                                                                                                                                                              |
| Windows endpoint    | `\\.\pipe\orchbee-<id>-hub`: `<id>` is the first 32 lowercase hexadecimal digits of the SHA-256 of `orchbee-windows-machine-hub-v1`, one NUL byte, and the UTF-16LE code units of the data root's canonical `\\?\` path with ASCII letters lowercased |
| macOS, Linux socket | `<socket folder>/<id>-hub.sock` in the environment's `/tmp/<stem>-<uid>` (`/private/tmp/` on macOS), `<id>` as on Windows over `orchbee-posix-machine-hub-v1`, NUL, and the canonical path's bytes, at most 90 bytes                                  |

The lock and the Windows endpoint freeze at the first public release. After an update an older hub
meets a newer interface, or the reverse, so they must find each other by these spellings alone; a
later release changes the connection through the `OBHS` generation, never through the names. The
macOS and Linux spelling freezes with the first public release that serves saved machines there. A
macOS or Linux hub creates the socket folder through `prepare_socket_root` and holds it shared for as long as it
serves, as Session endpoints do, and binds under its lock, removing a socket file a killed hub left
behind; whether the canonical path stays stable on macOS is unverified.

- **One data root, one hub.** The hub serves one data root's catalog and Sessions, so its lock
  lives in that root; a hub under another `ORCHBEE_HOME` never contends for it. `internal/` holds
  what people do not edit, and `internal/machines/` is the hub's own folder for what later slices
  add.
- **Named like a Session endpoint.** The `orchbee-` prefix in every environment, a hash of a
  canonical location so the length never depends on the home folder, a role suffix, and a domain
  tag in the hash so a hub id never equals a Session id. Environments have distinct default data
  roots and so distinct names, and the hub runs as the Client's `<stem>.exe`, so a development hub
  never carries a release name.
- **The data root alone names it.** The stem stays out of the Windows hash so that the endpoint and
  the lock always name the same hub. Two environments that share one data root through
  `ORCHBEE_HOME`, which the layout does not support, reach one hub, and its handshake refuses the
  other environment's clients with `environment-mismatch`; on macOS and Linux the second
  environment's hub cannot take the lock and its clients report the hub unavailable.
- **Holding is a handle, never a file.** The hub holds an operating-system lock on its open handle
  of `hub.lock`, which the system releases when the process ends however it ends. The file is never
  deleted, so a leftover file means nothing and every hub locks the same file.

### Lifetime

A holder is a connection attached with `presence` or a live local Session of the data root whose
Server is not newer than the hub. The hub's state follows the contract's
[hub lifetime](../../../schemas/machine/README.md#hub-lifetime).

- **Start.** The hub takes the lock and binds its endpoint at once, then reads the catalog and
  every Session before it accepts a connection, so its first client sees `held` or `expiring`; a
  client that connects meanwhile waits in the pipe within its own deadline. With no Session holding
  it the expiry counts from that read.
- **Session reads.** A Session is live while its Server holds its lifetime lock. The hub reads every
  Session folder in the runtime base of the environment it started in, where every Session started
  in that environment keeps its runtime. It reads once when the last `presence` connection closes
  or attaches again without `presence`, then every 30 seconds while none is attached, once more at
  `expiresAt`, or when the last route ends after it, before the hub may close, and never while one
  is attached. One read covers every Session within 5 seconds; a read that fails or runs out of time
  finds no live Session. The read at `expiresAt` sees a Session started without an interface since
  the last periodic read, so the hub never closes under it.
- **Versions.** A live Session holds the hub only while its Server is not newer than the hub, while
  a Session still on the hub's release keeps it. After its probes, a read asks each live Session's
  Server its version through `query` on its client endpoint, within 2 seconds and the read's 5,
  until one holds the hub; a Server that does not answer holds it, and so does one left unasked
  when the read's time ends. A hub an update left behind ends without the expiry: a read that
  covers every Session and finds each live one on a newer release, with no `presence` connection
  attached, begins `closing` at once, or once the last route ends; a read that finds no live
  Session at all leaves the expiry as it is.
- **What a read opens.** A read opens no Session record and nothing in the data root's
  `sessions/`. First it lists the runtime base, holding the listing open only while it reads it,
  and keeps the folders whose names are Session names; a base with more than 256 of them is not
  probed, and the read finds no live Session. Then it probes one folder at a time: it pins the
  base's ancestors, the base and the folder, shared for reading and writing but not for deletion,
  opens the folder's existing `activation.lock` and never creates it, and closes all of them before
  the next folder. No file means no Session; a lock someone holds means an activation, a stop, or a
  deletion is running, which counts as live; otherwise the hub holds the activation lock for the
  instant of `observe_session_lifetime_lock`, which opens the existing `session-lifetime.lock` the
  same way; on macOS each lock file is opened relative to its folder, never through a link, and
  checked as a Session start checks it. Neither lock file is replaced by rename: each is created once and removed only with its
  folder. A probe takes a few system calls and never waits; a Session operation that meets it tries
  again, as the next race below describes.
- **A probe never meets a Server.** A Server takes its lifetime lock once, at start, while its
  activator holds the activation lock, and releases it during its stop under the same lock, so a
  probe can never take a free lifetime lock at the moment a Server takes it. The bare
  `observe_session_lifetime_lock` that `session list` uses could.
- **Time.** The lifetime state machine takes the time as an argument; only the hub's supervisor
  reads the clocks, monotonic for deadlines and the wall clock for `expiresAt`. The Windows
  monotonic clock counts time asleep, so after a long sleep the deadline has passed at the first
  wake; the read at `expiresAt` then decides, so a Session that lives across the sleep holds the
  hub. The macOS monotonic clock stops while asleep, so a hub there closes that much later. In
  development and test builds `ORCHBEE_MACHINE_HUB_EXPIRY_MS`, from 1,000 to 600,000,
  replaces the 10,000 ms expiry; a release build never reads it. The hub reads it from its
  view of the environment ([environment](#environment)); nothing in Orchbee sets it. It
  is listed with every other variable in [environment variables](environment-variables.md).
- **A connect restarts the countdown.** Every `connect` reply `online`, joined or answered at once
  for a Machine already `online`, moves `expiresAt` to 10,000 ms after that reply while the hub is
  `expiring`, and the new state goes to every watcher; in `held` and `closing` it changes nothing.
  A channel, opening or ending, and any other request restart nothing.
- **Expiry never ends work in flight.** A route is a hub `route` channel until its outcome, which
  only an interface of an earlier release opens. While one is open the expiry does not begin closing:
  past `expiresAt` the hub stays `expiring`, the state and every watcher keep the past `expiresAt`,
  and no event is sent for the overdue interval; the state printer reads such a hub as expired and
  closing once no remote command runs. The last route ending wakes the supervisor, whose
  read is then due at once; it closes the hub when it finds no live Session and still no route
  open. Closing for any other reason, `drain`, replacement or uninstall, still gives open routes
  the 60-second allowance below.

In `closing` the hub rejects offers with `stopping` and still answers control requests, `query`
with state `stopping`; it answers every request `stopping`, resets every `open` `stopping`, starts
no attempt, and answers every waiting `connect` `stopping`. Every open `session` channel closes
`lost` toward its client at once and its link channel is reset `stopping`. Open `route` channels
may finish until 60 seconds after `closing` began; catalog reads already in flight finish within
the same allowance and reply `stopping`. At the allowance a route still open ends as a lost link
would end it ([channels](#channels)). The hub then queues `bye`
`stopping` on every connection, gives its writers at most 2 seconds, ends every carrier child,
closes the endpoint, releases the lock, and exits 0. Which channel ends when is a rule over the
time `closing` began and the time now, which the supervisor passes in. `drain` enters `closing`;
`exit` replies and ends the process at once, without the allowance; its children end with it
through their Jobs.

### Carrying a Machine

The hub owns one record per catalog Machine, and per [draft](#draft-machines): its reported state, its retry history, at most one
carrier, and the `connect` requests waiting on it. A carrier is one child process whose standard
input and output are the Machine's [`machine-link`](../../../schemas/machine/README.md#link-records)
connection, with the hub as initiator. The record is a state machine that takes the time and each
carrier event as arguments and returns its effects (start a carrier, end one, reply to waiters)
for the hub to apply; it reads no clock and starts nothing itself. It never opens
`ensure-session`: the helper's `facts` of a matching release are the last check, so the Machine is
`online` once they arrive and nothing starts a Session there; a terminal's node starts when one is
placed on the machine.

| Phase        | Carrier | Reports                                                                                                                                                                                                                        |
| ------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `idle`       | None    | Its last result: `offline` (with or without a cause), a state that waits for a person or a change, or `disabled` and `unsupported` from the catalog                                                                            |
| `waiting`    | None    | `reconnecting` with the cause and `nextAttempt`                                                                                                                                                                                |
| `attempting` | One     | `connecting` for a first attempt, `reconnecting` with the last cause for an attempt after a failure or a lost link; `stage` `authenticating` while a [login episode](#login-episode) runs, `starting` once the helper answered |
| `online`     | One     | `online`, or `unresponsive` while a `ping` has gone unanswered for 15 seconds                                                                                                                                                  |

- **Failure.** An attempt that fails records `lastAttempt` and replies to every waiter with the
  `connect` outcome the [state table](../../../schemas/machine/README.md#machine-state) gives the
  result, and `state`. An `offline` cause is transient. A transient failure of a Machine the hub
  keeps goes to `waiting`; of any other Machine to `idle` reporting `offline` with the cause and
  no next attempt. Every other result (`needs-login`, `login-failed`, `key-changed`,
  `not-installed`, `unsupported`, `needs-update`, `local-needs-update`, `incompatible`) is
  permanent: `idle` until a `connect`, a `presence` attachment or a reload asks again.
- **Kept.** The hub keeps a Machine, retrying it by itself, while a `presence` connection is
  attached or once the Machine has been `online` since its last `disconnect`, permanent failure,
  or change. A command-line `connect` that fails therefore leaves no retry running behind it.
- **Start slots.** A `presence` attachment, and a record a reload adds or changes while one is
  attached, queue each idle Machine of its Session instead of starting it. The hub starts a
  Session's queued Machines in catalog order while fewer than four of that Session's attempts of
  any kind run. A `connect` request and a retry start at once. A queued Machine
  reads as an idle one does until its attempt starts.
- **Retry policy.** The workbench Client crate's `machine_retry` owns it; the TUI uses the same
  schedule for its own attachment. After the n-th consecutive failure,
  from 0, the next attempt waits 500 ms × 2ⁿ, at most 120 seconds. A failure after 60 seconds or more `online`
  starts the count again. Permanent failures schedule nothing.
- **Questions.** Every attempt runs `ssh` with this program's [askpass mode](#askpass-helper) as its
  only way to ask, so no attempt can wait on a console and none is silent by `ssh`'s batch mode:
  the hub's [login episode](#login-episode) decides each question. A key or an agent login connects
  without one.
- **One carrier.** A Machine has at most one carrier and at most one attempt; every `connect` for
  it joins that attempt. Each carrier has a number unique in the hub's life, and an event of a
  carrier that is no longer the Machine's is ignored, so a carrier that ends late never moves a
  Machine that has moved on.

#### The carrier child

| Rule           | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Program        | The system `ssh` (`<system folder>\OpenSSH\ssh.exe` on Windows, `/usr/bin/ssh` on macOS and Linux, never found through `PATH`) with the command line `machine_ssh::carrier_command` builds: `-T`, `StrictHostKeyChecking=ask`, `UpdateHostKeys=no`, no forwarding, no multiplexing, then `-- <target> <launch line>`. Batch mode is off                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Askpass        | Every carrier, the stand-in included, gets `SSH_ASKPASS` set to this program's own path, `SSH_ASKPASS_REQUIRE=force`, a placeholder `DISPLAY`, and `ORCHBEE_MACHINE_ASKPASS` with the hub's askpass endpoint and the carrier's own 16-byte ticket, so `ssh` never reads a console and an [askpass helper](#askpass-helper) is the only way a question reaches anyone                                                                                                                                                                                                                                                                                                                                                                                                               |
| Launch line    | The two-line command that resolves the remote store's active version on Windows, macOS and Linux, as [adding a machine](#adding-a-machine) describes, and runs it with the link helper's word for that version; it exits 125 when it finds none and 124 on a system or processor no release runs on. An install's carrier runs the [copy line](#the-copy-line) in its place, as one text for every far end built the same way                                                                                                                                                                                                                                                                                                                                                      |
| Stand-in       | In a development or test build only, `ORCHBEE_MACHINE_HUB_SSH_STAND_IN` in the hub's view names an absolute program that runs with the one argument `--machine-link` in place of `ssh` and the launch line, with everything else unchanged, and with `-V` alone in place of `ssh -V`; any other value fails every attempt with `ssh-unavailable` and never falls back to `ssh`. A release never reads it. The node a local far end starts outlives the carrier as it outlives an `ssh` connection: on Windows the stand-in's Job lets a process that asks leave it, as the Job Win32-OpenSSH gives each connection does, so the node's Worker leaves it, and on macOS and Linux the node's Worker leads its own process group, which the end of the carrier's group does not reach |
| Process        | No console window (`CREATE_NO_WINDOW`) on Windows, the system folder as working directory (`/` on macOS and Linux), an empty signal mask, which on macOS the launch gives the child itself (the owner thread clears its own mask before every start), standard input and output the link, standard error a pipe the hub reads, the [child environment](#environment)                                                                                                                                                                                                                                                                                                                                                                                                               |
| Descriptors    | On macOS the child inherits no descriptor but its three standard streams, even while other hub threads create descriptors, because the child starts through the native launch. Linux closes every other descriptor in the launch; Windows is unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Job or group   | On Windows each carrier starts suspended inside its own Job, which ends every process in it when its last handle closes. Only the hub holds the handle, so the hub's exit, however it happens, a kill or a panic included, ends every carrier and whatever it started, except what left a stand-in's Job. On macOS and Linux each carrier leads its own process group, which the hub ends with `SIGKILL`; when the hub is killed outright, `ssh` ends once its input closes, while an askpass helper waiting on a question keeps its 250-second bound                                                                                                                                                                                                                              |
| Standard error | The last 4 KiB are kept only to classify an end and are never copied into a record, an event, a log or product copy; the hub also reads the platform and architecture of the launch line's last `OBLR1` report there, nothing else of it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reaping        | Each carrier has one owner thread, its only reaper: it starts the child, waits for the root process, then terminates whatever is left in the Job or group, takes the exit status, and reports the end once the carrier's reader, writer and standard-error threads have ended. Ending a carrier stops its writer, which closes the child's input, and terminates the root process; the owner does the rest. An output that ends before the helper answered only stops the writer and lets the root exit by itself, so its exit status tells what happened: OpenSSH on macOS closes its output a few milliseconds before it exits. One that has not exited 5 seconds later is ended and reads `remote-protocol`                                                                     |

The link client writes its `OBHS` offer the moment the child starts, since the helper counts its
2-second candidate deadline from its own start, then reads the answer and the frames that follow.
It never opens a channel before the Machine's `facts` is accepted. Once `online` it sends `ping`
every 30 seconds, well inside the helper's 90-second idle limit; an attempt's 60-second deadline
comes before that limit.

#### How a carrier end reads

| Seen                                                                                                                                                        | Result                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| The program cannot be started because it does not exist                                                                                                     | `offline` cause `ssh-unavailable`                                                        |
| The program cannot be started otherwise                                                                                                                     | `ssh-failed`                                                                             |
| Before the answer, exit 125                                                                                                                                 | `not-installed`                                                                          |
| Before the answer, exit 255 with `Permission denied` after the claimant delivered a password, passphrase or other answer in this attempt                    | `login-failed` cause `password-rejected`                                                 |
| Before the answer, exit 255 with `Permission denied` and a password or keyboard-interactive method, or `Host key verification failed` without a changed key | `needs-login` cause `auth-required`                                                      |
| Before the answer, exit 255 with `Permission denied` and only `publickey`                                                                                   | `login-failed` cause `key-rejected`                                                      |
| Before the answer, exit 255 with `REMOTE HOST IDENTIFICATION HAS CHANGED`                                                                                   | `key-changed`, with `hostKey` when `ssh` printed the offered key                         |
| A question nobody can answer in the [login episode](#login-episode)                                                                                         | `untrusted` with `hostKey` for a new host, otherwise `needs-login` cause `auth-required` |
| An [askpass helper](#askpass-helper) the hub cannot ask while attempting                                                                                    | `needs-login` cause `auth-required`                                                      |
| Before the answer, exit 255 with a resolution, refusal, timeout or route failure                                                                            | `host-unresolved`, `host-refused`, `host-timeout` or `host-unreachable`                  |
| Before the answer, exit 255 otherwise                                                                                                                       | `ssh-failed`                                                                             |
| Before the answer, exit 124: a system or processor no release runs on                                                                                       | `unsupported` cause `remote-platform`                                                    |
| Before the answer, any other end, or a frame that is not an `OBHS` answer                                                                                   | `remote-protocol`                                                                        |
| `initiator-too-old`                                                                                                                                         | `local-needs-update`                                                                     |
| `initiator-too-new`, or `fingerprint-mismatch`: another build of this development or test environment, which [this computer's replaces](#versions)          | `needs-update` cause `remote-too-old`                                                    |
| `environment-mismatch`                                                                                                                                      | `incompatible`                                                                           |
| Any other refusal                                                                                                                                           | `remote-protocol`                                                                        |
| After the answer, a violation by either end, `bye`, or the end of the output                                                                                | `remote-protocol` while attempting; `link-lost` once `online`                            |

OpenSSH exits 255 for every failure and only its standard error tells them apart; the phrases
above are the OpenSSH 9.5 wording [M0](#accepted-limits) recorded. A changed host key is never a
question: `StrictHostKeyChecking=ask` makes `ssh` refuse it before it asks anything. No end is
ever a hub failure: a far end that speaks another version, sends a wrong frame, or closes becomes
the Machine's state.

#### Login episode

An episode is one occasion on which a person is asked to log in to one Machine, as the contract's
[login episode](../../../schemas/machine/README.md#login-episode) defines it. It lives inside one
attempt, at most one per Machine, and the Machine's state machine owns it: questions, answers taken,
the clients' claims, dismissals and leavings, the requests waiting and the clock are its inputs, and
its outputs are effects the hub applies: events to the clients that show it, closing the open
question's helper, ending the carrier, and replies.

An episode holds its `trigger`; its claimant, none while it is `offered`; its audience, the clients
its `login` events go to: the claimant alone for a `user` episode, and every client that `asks`, the
claimant included, for a `command` one; and at most one open question. A question is put to the
claimant only. While the episode is `offered` the open question is held, unshown, for at most 120
seconds from when `ssh` asked it; when a client claims it the held question goes to that client,
which has the whole 120-second question bound from then. A waiter is a `command` request, with or without `answers`, that waits on the
attempt; each starts its own 120-second bound when the hub sends it `connect-waiting`, either when
the episode begins or when it joins a running one, and the bound lifts when the episode ends, so a
login that succeeded waits for `online` under the attempt clock alone. `waiters` in every `login`
event counts the `command` requests waiting, the claimant's own excluded. The Machine also holds
`muted`.

| From                 | Event                                                                                                                                                    | To and effects                                                                                                                                                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| None                 | A question, and a `user` request waits; the first in arrival order                                                                                       | `claimed` by it, trigger `user`: `connect-waiting` for its request and for each waiter, `login` `claimed` `you`, then `question` 1; `stage` `authenticating`; the 60-second attempt clock stops while a question is open                                                                                               |
| None                 | A question, a waiter, a client that `asks` attached, and the Machine not muted                                                                           | `offered`, trigger `command`: `connect-waiting` for each waiter, `login` `offered` to every client that `asks`; the question is held; `stage` `authenticating`; the attempt clock stops while a question is open                                                                                                       |
| None                 | A question, a `command` with `answers` waits, and no client `asks` or the Machine is muted; the first in arrival order                                   | `claimed` by it, trigger `user`, as for a `user` request                                                                                                                                                                                                                                                               |
| None                 | A question and nobody to ask: a silent attempt, a reconnect, or only `command` requests without `answers` while no client `asks` or the Machine is muted | No episode and no event: the carrier ends at once, then the helper is closed; `untrusted` with `hostKey` for a new host, otherwise `needs-login`, with cause `login-dismissed` while muted, `remembered-rejected` when `ssh` refused a remembered answer, and `auth-required` otherwise; waiters replied by that state |
| `offered`            | `claim` from a client that `asks`                                                                                                                        | `claimed` by it: `login` `claimed` `you` to it and `claimed` `other` to the rest of the audience, then the held question to it, 120 seconds from now, but never past 240 seconds after `ssh` asked it                                                                                                                  |
| `offered`            | A `user` `connect` for the Machine                                                                                                                       | `claimed` by its requester as by a `claim`, after `connect-waiting` for its request; the mute, if any, lifts                                                                                                                                                                                                           |
| `offered`            | `dismiss` from a client that `asks`                                                                                                                      | `login` `ended` `dismissed`; the carrier is ended; waiters replied `auth-required`; the Machine is muted                                                                                                                                                                                                               |
| `offered`            | The last waiter left: its connection closed or its 120 seconds passed; or the last client that `asks` closed or stopped asking                           | `login` `ended` `abandoned`; the carrier is ended; `needs-login` `auth-required`; waiters replied `auth-required`                                                                                                                                                                                                      |
| `offered`, open      | Nobody claims the open question within its bound: 120 seconds after `ssh` asked it, or the bound a claimant that left still had                          | `login` `ended` `abandoned`; the question closes; the carrier is ended; `needs-login` `auth-required`; every waiter replied `auth-required`, whenever it joined                                                                                                                                                        |
| `claimed`, `command` | The claimant's connection closes or it stops asking, a waiter remains, and another client `asks`                                                         | `offered` again to every client that `asks`; an open question is held again, its bound still running                                                                                                                                                                                                                   |
| `claimed`            | The claimant's connection closes, or a `command` episode's claimant stops asking, and nobody else can be asked                                           | `login` `ended` `abandoned`; the open question closes; the carrier is ended; `needs-login` `auth-required`; other waiters replied `auth-required`                                                                                                                                                                      |
| `claimed`            | The claimant's `dismiss`                                                                                                                                 | `login` `ended` `dismissed`; the open question closes; the carrier is ended; `needs-login` `auth-required`; waiters replied `auth-required`; a `command` episode mutes the Machine                                                                                                                                     |
| Either               | A waiter's 120 seconds pass                                                                                                                              | It is replied `auth-required` and leaves; a claimed episode stays claimed and its audience reads the new count                                                                                                                                                                                                         |
| Either               | A request joins, or a waiter's connection closes                                                                                                         | The audience reads the new count; a joining waiter receives `connect-waiting` and starts its bound                                                                                                                                                                                                                     |
| Either               | A client starts asking                                                                                                                                   | A `command` episode adds it to its audience and sends it the current phase: `offered`, or `claimed` `other`                                                                                                                                                                                                            |
| `claimed`, open      | The helper reports the answer taken                                                                                                                      | The question closes as answered; the attempt clock runs again                                                                                                                                                                                                                                                          |
| Either, open         | The helper leaves without an answer, or a second question arrives while one is open                                                                      | `login` `ended` `unavailable`; the carrier is ended before either helper is closed, so `ssh` never sends an empty answer; `needs-login` `auth-required`; waiters replied `auth-required`, except a person's own request `timeout` when the helper left                                                                 |
| Either, none open    | A question                                                                                                                                               | Next id; `repeated` when an answer of the same kind was taken earlier in the episode; put to the claimant, or held while `offered`                                                                                                                                                                                     |
| Either               | The helper answers the carrier's offer: `ssh` authenticated                                                                                              | `login` `ended` `succeeded`; waiters then wait for `online`                                                                                                                                                                                                                                                            |
| `claimed`            | The carrier ends with `Permission denied` after a password, passphrase or other answer                                                                   | `login` `ended` `failed`; `login-failed` `password-rejected`; waiters replied `auth-failed`                                                                                                                                                                                                                            |
| Either               | The Machine itself says what it lacks: no Orchbee there, another version or environment, a system the hub does not support                               | `login` `ended` `succeeded`, as `ssh` authenticated; the Machine's state names the reason; waiters replied as that state says                                                                                                                                                                                          |
| Either               | The carrier ends otherwise, or a reload, `disconnect` or `closing` ends the attempt                                                                      | `login` `ended` `unavailable`; the Machine's state names the reason; waiters replied as that end says                                                                                                                                                                                                                  |
| `claimed`, open      | The question stays open to its bound: 120 seconds after the claim put it, never past 240 seconds after `ssh` asked it                                    | `login` `ended` `unavailable`; the question closes; the carrier is ended; `needs-login` `auth-required`; `command` waiters replied `auth-required`, as nothing was submitted, and a person's own request `timeout`                                                                                                     |

- **Invariants.** A `command` episode's audience is exactly the clients that `asks`, plus a claimant
  that came by a `user` `connect`; an `offered` episode has a waiter and a client that `asks`; every
  open question has a bound, offered or claimed; a waiter has a bound only while an episode runs;
  a `command` request is never replied `timeout` for a login that did not complete.
- **Mute.** A `command` episode that ends `dismissed` mutes the Machine: every waiter has already
  failed, the hub offers it no `command` episode, and its `needs-login` reads cause
  `login-dismissed`. A `user` `connect` lifts the mute, and so does the last client that `asks`
  closing or no longer asking, which turns that cause back into `auth-required`. A reload that
  changes the record starts the Machine anew, unmuted.

- **Remembered first.** Before any of the rows above, the first password and the first key
  passphrase question of each attempt is held while its helper reads the
  [remembered answer](#remembered-answers), when the local `ssh` is OpenSSH 8.5 or later and no
  hold keeps that kind back; only when none is usable does the question go on as the table says.
  So a `command` attempt tries a usable remembered answer before any client is offered the login:
  its waiters receive no `connect-waiting` and no interface shows anything. A remembered answer
  `ssh` refuses goes on as the table says, the question it refused marked `rememberedRejected`
  when it is put to a claimant, which for a `command` episode is when a client claims it.
- **No retry of the hub's own.** Wrong answers lead wherever `ssh` goes: its next question, whose
  `repeated` says the last one was refused, or its end, which the table above reads. The hub never
  asks again by itself and never starts another attempt for a person.
- **One question at a time, in order.** `ssh` asks one question at a time and waits for its
  answer, and the episode admits one open question; ids ascend within the episode, and login ids
  ascend in the hub's process life.
- **Kinds.** The [askpass helper](#askpass-helper) reads the kind from `ssh`'s prompt alone, since
  `ssh` passes none, and only `ssh`'s own local sentences, whole and from their first word, read
  as a kind: the one line `Enter passphrase for key '…':` is a key passphrase, the one line
  `user@host's password:` a password, and `The authenticity of host '…' can't be established`
  with a later line exactly `<algorithm> key fingerprint is <fingerprint>.` and a last line asking
  to continue connecting is a host-key confirmation with that key. Anything else is `other`: a
  keyboard-interactive prompt, which OpenSSH 8.5 and later prefix with `(user@host) `, a server's
  text, a confirmation whose key it cannot read. The hub reads the prompt again against the
  Machine's `ssh` target, and so does the asking client: a password or a new host that names
  another host than the target's, such as a jump host's, is `other`, so it is never shown as the
  Machine's own, never read with echo, and never marks the Machine `untrusted`. The host compared
  is the target's host part, without its user and port; an alias whose `HostName` differs reads
  `other` too.
- **The question bound.** A question nobody claims ends 120 seconds after `ssh` asked it, the bound
  the contract gives a command's wait for a login. A claim gives the person the whole 120 seconds
  from then, and a claim after a claimant left gives 120 seconds again, but a question never stays
  open past 240 seconds after `ssh` asked it. The hub ends the carrier, and with it the helper,
  before it closes the question; the helper's own 250-second bound, past those 240 seconds, comes
  only for a hub that stopped working. A waiter's 120 seconds are the same figure. In development
  and test builds `ORCHBEE_MACHINE_HUB_QUESTION_MS`, from 1,000 to 120,000, shortens all of them
  but the helper's for tests; a release never reads it.
- **A server that stopped waiting.** OpenSSH's default `LoginGraceTime` on the server is also 120
  seconds, so a late claim can meet a connection the server already dropped. `ssh` then ends on
  its own words for a closed connection, which read `ssh-failed`: the episode ends `unavailable`,
  the interface says the connection failed and to try again, and nothing reads as a refused
  answer, so no remembered answer is deleted and no answer typed is saved. An `ssh` that ends
  while the question is still open reads as its helper leaving, `auth-required`, or as its own
  end when the hub sees that first; the episode ends `unavailable` either way.

#### Askpass helper

`ssh` runs this program as its askpass with the question's prompt as its argument. Whenever
`ORCHBEE_MACHINE_ASKPASS` is set, the program is the helper and nothing else, before it parses any
command line and whatever its arguments are, so text from the far side never selects a local
command; the prompt is every argument joined by single spaces, since `ssh` passes one and how
OpenSSH quotes it is not proven. The one exception is a development or test build started
with exactly `--machine-link` or `--machine-link-v1`, the far end a [stand-in](#the-carrier-child) starts, which runs as
the link helper; a release never makes it. Such a far end inherits the variable, which a far end
over `ssh` never has, so the routed commands it runs start without it. The variable is private: the hub sets it only in its
carrier children, as `<askpass endpoint> <ticket>`, with the ticket as 32 lowercase hexadecimal
digits.

1. It connects to the hub's askpass endpoint within 5 seconds, which admits only the hub's user.
2. It reads the prompt as text, replacing what is not Unicode and cutting at 4,096 bytes on a
   character boundary, and reads the [kind](#login-episode) from it.
3. It binds its own one-shot answer endpoint, `\\.\pipe\orchbee-answer-<pid>-<random>` on Windows
   and `answer-<pid>-<random>.sock` in the socket folder on macOS and Linux, and draws a 16-byte token.
4. It writes one record: `OBAQ`, a big-endian `u32` length, and a JSON object with the ticket and
   the question: the kind, the prompt, the host key when there is one, the answer endpoint and the
   token. A helper that cannot ask, for an empty prompt or when it cannot draw random bytes or bind
   its endpoint, writes the ticket alone. A record holds at most 32 KiB, which any 4,096-byte
   prompt fits. The hub reads it within 5 seconds and matches the ticket to a carrier it is
   running.
5. For the first password or key passphrase question of an attempt that the
   [remembered-answer rules](#remembered-answers) let it recall, the hub writes a recall record: `R`, the kind byte, `p` or `k`, and the Machine's 32-digit id. The helper reads that
   Machine's item of that kind from the [credential store](#remembered-answers) of this build's
   environment. A usable answer, nonempty, at most 1,024 bytes and holding nothing `ssh` cannot
   take, goes as step 7 says after the helper wrote `M`; otherwise the helper writes `N` and the
   question stands. The hub never sends a recall for any other question.
6. It waits for an answer on its endpoint, for the hub to close its connection, or for 250 seconds,
   whichever comes first. A connection whose record is malformed or carries another token is closed
   without a byte and the endpoint keeps waiting, for at most eight such connections.
7. With an answer it writes the byte `T` to the hub, so the hub knows the question was answered,
   replies 0x06, drops the endpoint, writes the answer and one line feed to its standard output for
   `ssh`, wipes its buffer and exits 0.

A helper without an answer writes nothing and does not exit before its 250-second bound, because
`ssh` reads a helper that exits as an empty answer and may send it, which a server counts as a
failed password. The helper runs inside its carrier's Job or process group, so the carrier's end
ends it first:

- Every helper the hub cannot ask whose ticket names a running carrier ends that carrier before
  its connection is closed: a ticket alone, a record the hub does not admit, a second helper while
  one is open, a question once the attempt cannot ask, which ends the attempt `auth-required` or,
  once `online`, loses the link, and a question nobody can answer. Dismissal, the question bound,
  the claimant leaving and `closing` likewise end the carrier before they close the helper.
- A helper that gives up after it handed over its question, at the eighth stranger, drops its
  connection, which the hub reads as an unanswered question.
- A record whose ticket names no running carrier is closed; such a carrier is already ending.
- A helper that cannot reach the hub, cannot read its pairing, or meets a full askpass endpoint,
  where the 17th connection is closed unread, waits for the attempt's 60-second clock, or an open
  question's bound, to end the carrier; a Windows hub that exits ends the Job and every helper in
  it.
- Only when nothing ends the carrier within 250 seconds, a hub that stops working without exiting
  or a helper that cannot reach the hub after its Machine is `online`, where no attempt clock runs,
  does the helper exit 1; `ssh` may then send one empty answer.

The helper never reads its standard input, which `ssh` shares with the link, and never writes its
standard error. Its pairing with the hub is internal to this program and may change in any
release; only the `OBMA` record of the answer endpoint is frozen. A carrier whose ticket could not
be drawn does not start and reads `ssh-failed`.

Both endpoints are bound as the first instance of their name, so an existing pipe of that name is
never adopted, but the library adds a fresh instance after each accept, so the name alone is not
exclusive. What protects them: a security descriptor that grants only the current user, so only a
process of that user can add an instance or connect; no remote clients; a check, before any byte
is read, that the peer runs as the same user; for the answer endpoint, a name with the helper's
process id and 8 random bytes, the question's 16-byte token, and one record taken once. A process
of the same user is not a boundary: it could read the console or the helper's memory. A hub that
admits a report only from a process inside that carrier's Job, and a client that checks the answer
endpoint's server process against the id in its name, are not part of this build. On macOS both
endpoints are sockets in the socket folder of this user and environment, a folder only that user
can enter, which the hub holds while it serves; binding never replaces an existing file, and every
accept proves the peer's effective user before a byte is read.

#### Answer path

An answer travels from the client that asked straight to the helper's one-shot endpoint in the
contract's [`OBMA` record](../../../schemas/machine/README.md#answer-delivery), and from the helper
to `ssh` over the standard output pipe `ssh` gave it. The hub learns only that a question was
answered.

| Process                                      | Holds the answer                                                                                                                 | For how long                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The console host of the terminal             | The keys typed into its line-input buffer; not echoed                                                                            | Until `ReadConsoleW` returns them; outside Orchbee's control                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `orchbee machine connect`, the asking client | The UTF-16 read buffer, the UTF-8 answer and the `OBMA` record, each in a buffer sized up front so nothing is copied as it grows | From Enter until the helper's 0x06 or its 5-second bound; each buffer is wiped then, before the next step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| The TUI, the asking client                   | Each input read and the key or paste decoded from it; the login field's fixed buffer; the `OBMA` record                          | Wiped: the Windows reader's batch of console records once the next batch is read, each key's encoded bytes once collected, a collected burst, which never outgrows its first allocation, and a held run left over by a burst; the Unix read buffer once copied; the decoder's partial character and paste run once their item leaves, and its old allocation when one grows; a read and its decoded item of a shown login once the overlay took them; the field at Enter, when it moves unchanged to the delivery thread, which wipes it after the helper's 0x06 or its 5-second bound, and at Escape, the login's end, a dismissal or its drop. Kept through a resize or a lost focus: the field. Not wiped: the console's own input queue and the console host crate's native record array, the copies of one key on the stack and in the reader's surrogate state, CSI and SS3 bytes, which carry no typed character since Orchbee asks no terminal for keys in CSI u form, and what the terminal and the operating system hold |
| The operating system's credential store      | A remembered answer, written by the client that took it                                                                          | Until a refusal, Forget password, the Machine's removal or uninstall with `--delete-data` deletes it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The TUI, remembering                         | A copy of a ticked answer in a second fixed buffer; the writing thread's copy                                                    | From Enter until the login ends: wiped at any end but `succeeded`, at a repeated question of its kind, and at the episode's drop; after `succeeded` it moves to a writing thread, which wipes it once the store took it. The store adapter's own copy is wiped by the crate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `machine connect --remember`                 | A copy of a typed password or passphrase                                                                                         | Until the login ends; written after `succeeded`, wiped either way                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The askpass helper                           | The record's answer bytes, or a remembered answer it read, and the line it writes                                                | From reading the record until its standard output takes the line, milliseconds; wiped, and the process exits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ssh`                                        | The line it reads from the helper                                                                                                | As OpenSSH handles a passphrase or password                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

The answer never passes the hub, a Session's Server or Worker, the Terminal Host or any remote
Orchbee, and is never an argument, an environment variable, a log line, a diagnostic, a persisted
record, a panic message or a debug form: the buffers that hold it have no debug form and are wiped
when dropped. The contract's token reaches the claimant in the `question` event and is never
logged; its debug form shows no digit. The asking client connects only to an endpoint whose peer
runs as its own user and waits at most 5 seconds for 0x06. The helper takes one record, for its own
token only, then drops the endpoint, so a second answer, an answer for another question, and an
answer after the question closed all meet a closed or missing endpoint.

#### Remembered answers

The client that took an answer remembers it in the operating system's credential store, after the
login ended `succeeded` and only when the person asked: the TUI's "Remember password" box, unticked
by default, or `machine connect --remember`. The hub never holds an answer and learns only, from
the helper, that a remembered one went to `ssh`; nothing falls back to a file, and the Desktop
application calls no store.

- **Items.** One item per Machine and kind, shared by every Session that saves the Machine, named
  `Orchbee/<environment>/machine/<machine id>/<kind>`:
  the environment is `orchbee` for a release and the build's `ob-dev-*` or `ob-test-*` stem
  otherwise, so builds never share items; the kind is `password` or `key-passphrase`. The item's
  readable label, `Orchbee: <machine label>` without control characters and at most 120 of its
  characters, is written once, when the answer is saved. The answer is its UTF-8 bytes.
- **Stores.** One port in the workbench Client crate selects this platform's store; every caller
  goes through it. Windows uses Credential Manager: a generic credential with local-computer
  persistence, written through the `keyring-core` and `windows-native-keyring-store` crates, since
  the workspace admits no authored `unsafe` for the Win32 calls. The store is never listed; each
  call names one item. A process makes one Credential Manager call at a time, a write's secret and
  label together: calls made at once, even on different items, were seen to bring back an item
  already deleted. macOS uses the login Keychain: a generic password whose service is the item's
  name and whose account is `orchbee`, written through `keyring-core` and
  `apple-native-keyring-store`, the same store family, for the same reason. That store writes no
  label, so Keychain Access names the item by its service. The Keychain's access list trusts the
  program that created an item by its code signature. A release build is signed with the project's
  Developer ID, whose signature names the team rather than one build, so an update keeps that
  trust; an ad-hoc-signed development or test build gets a new signature with every build, so after
  a rebuild macOS asks once more before it reads an answer it remembered earlier. Linux uses the
  Secret Service's default collection, the login keyring that GNOME Keyring, KWallet or KeePassXC
  serve: an item whose attributes are `service`, the item's name, and `username` `orchbee`, and
  whose label is the readable label, written through `oo7`'s D-Bus client on the session bus,
  whose address is `DBUS_SESSION_BUS_ADDRESS` or else `$XDG_RUNTIME_DIR/bus`, and never through its
  file keyring. A write makes the default collection where the service has none. A locked
  collection or item is unlocked first, which shows the desktop's unlock prompt; a dismissed
  prompt fails the call, and so does one unanswered after 60 seconds, the bound on every call,
  since a prompt can go unseen, as in an SSH login to a computer whose desktop session holds the
  keyring. A store that cannot be reached, such as Credential Manager in an SSH
  logon, a Keychain this session cannot reach, or a Linux login with no session bus or no Secret
  Service on it, as on a server or in WSL, answers unavailable: the TUI shows
  "Passwords can't be remembered in this kind of login." in place of the box. The TUI asks the
  store, and the `ssh` release below, on a thread of its own when the first password or passphrase
  question arrives or a remote row is first selected, and shows the box once they answered. A
  ticked answer the store does not take after a login that succeeded shows "Couldn't save the password." in
  the status line.
- **The `ssh` release.** Only an `ssh` of OpenSSH 8.5 or later is given a remembered answer: an
  older one may pass a server's keyboard-interactive prompt without the `(user@host) ` prefix, so
  a server or a jump host could ask in `ssh`'s own words for the Machine's password or passphrase.
  The hub runs `ssh -V`, or the stand-in with `-V`, once in its life for the program it carries
  with, which contacts nothing, and reads the first line of its standard error, or of its standard
  output when that is empty: `OpenSSH_<major>.<minor>`, with `for_Windows_` after the underscore in
  Microsoft's builds. A release below 8.5, or a line that names none, sends no recall. The TUI and
  `machine connect --remember` read the same line for the program the hub would run and treat the
  store as unable to remember: no box, and in its place, as for `--remember`, "Passwords can be
  remembered with OpenSSH 8.5 or later."; "Forget password" is still offered. Typed answers work as
  they do without remembering.
- **Reading.** The helper reads the item for the first password and the first key passphrase
  question of every attempt, the silent ones too: one a kept Machine starts when an interface
  attaches, and one after a lost link. It is tried once per kind per attempt.
- **Held back.** An attempt that handed a kind's remembered answer to `ssh`, or let the helper read
  it, and then ended before the link handshake, whatever ended it, holds that kind back: a server
  that closes the connection after too many tries is no refusal, and the hub's own retries would
  otherwise send the same answer again. No later attempt recalls a held kind until the Machine has
  been `online`, a person asks for the connection with origin `user`, or a person's answer is taken.
  A refused answer whose deletion fails, or whose deletion thread cannot start, is held back until
  a person logs in with answers of their own. The hub keeps only these marks, never an answer.
- **A refusal.** `ssh` asking for a password again after the remembered one, or ending with
  `Permission denied` after it, refused it. A remembered key passphrase is refused only by the next
  passphrase question in exactly the words it was given for; another key's question is asked as any
  question and deletes nothing, and an end with `Permission denied` after it deletes nothing either,
  since the server may have refused the key rather than the passphrase. The hub deletes a refused
  item on a thread of its own and never tries it again in that attempt. With a claimant the next
  question carries `remembered: rejected`, which the TUI and the console show as "The saved
  password no longer works."; without one the attempt ends `needs-login` `remembered-rejected`.
- **Forgetting.** "Forget password" in a remote row's [actions](#managing-machines-in-the-tui), or
  its key, offered while the store can be used, deletes both of its items without reading them; the
  key is taken only while the selected row can forget, so elsewhere it goes on to the picker's
  other bindings. Every forget tries both kinds, even when one fails, then reports. `machine remove`
  deletes them after the catalog commit; the removal succeeds either way, and standard error
  carries one line when they could not be deleted. The TUI's Remove deletes them on a thread of its
  own and reports nothing, since nothing reads the items of a removed Machine. `uninstall --delete-data` deletes the items of every Machine the
  catalog still names before it removes the data; the default uninstall keeps them, as it keeps the
  catalog. As a current limit it cannot delete an item whose Machine the catalog no longer names,
  or every item when the catalog cannot be read: such an item, left by a removal while the store
  could not be reached, stays, since the store is never listed and never searched by prefix.

### Channels

The hub relays the contract's [hub channel kinds](../../../schemas/machine/README.md#hub-channel-kinds).
Each channel a client opens is one pair: the client's channel on its connection and one link
channel on the Machine's current carrier, a link `session` for the record's Session, a link
`route`, or a link `node` with the open's node members. A client of this build opens `node`,
`relay` and `files` alone; the hub still relays `session` and `route` for an interface of an earlier
release that still runs after an update. The relay table in the hub state holds each pair: its two
ends, its kind, whether the link accepted, whether the hub has queued the opener's `end` toward the
link, and the bytes each direction holds.

- **Bounds.** A relay grants credit on one side only as the other side commits the bytes, so a pair
  holds at most one window, 262,144 bytes, per direction in the table, and the receiving side's
  state machine holds at most what that side's credit admits. A client that stops reading, or a far
  end that stops reading, holds back its own pair only: the other pairs of that client, that link
  and every other Machine keep their turns, and no queue grows with the stall.
- **A queued `end` counts as dispatched.** The hub cannot tell whether a queued `end` reached the
  helper before the link ended, so a `route` whose `end` was queued ends `lost`, which its opener
  reads as unknown. Claiming no effect then could be false; claiming an unknown one never is.
- **A far reset after dispatch is no statement of no effect.** The [link helper](#link-helper)
  never resets a begun channel, but earlier builds of it reset every open channel `stopping` when
  their link ended, a route whose command had begun included, and the hub cannot check a far end's
  no-effect claim. The hub is the one place that knows whether the opener's `end` was queued, so it
  reads a reset after that point as it reads a lost link, and its client never retries a command
  that may have run.
- **Carrier ends reach every pair.** A lost link, `disconnect`, a reload that changes or removes the
  record, and a failed attempt all end the carrier, and each ends its pairs the same way.
- **A node needs both answers.** The hub relays a `node`, `relay` or `files` channel only from a
  client whose answer listed `node` and over a link whose helper's answer listed it, and resets it
  `unsupported` otherwise. It relays it as a `session`, without reading its bytes, and passes on the helper's
  `version-mismatch` as it came.
- **A page's connection needs both answers too.** A `tcp`, `listen` or `inbound` channel decodes
  only on a client connection whose answer listed `tcp`, and the hub relays it only over a link whose
  helper's answer listed it, resetting it `unsupported` otherwise. Before it opens the link channel,
  it counts the pairs on that carrier, every client's, and resets a 193rd `tcp` or `inbound` one, or
  a 17th `listen` one, `capacity`. A build
  lists `tcp` only while `web_pages_live` says pages are live, so a release before 0.1.0-beta.36
  neither offers nor serves it. A page cannot tell a reset `unsupported` from any other refusal, so
  the [page proxy](../../../crates/machine-hub-client/README.md#page-proxy) keeps it for the page
  process, and the Machine's pages say its Orchbee is too old.

### Environment

The hub outlives the client that started it and serves every client of its data root, so it
carries no client's route or context. A client starts the hub with its own environment, as it
starts any detached helper; at start the hub takes one view of that environment, reads every
variable from the view and nothing from the process environment afterwards:

| Variable                                                     | In the hub's view                                                                                                                                                          |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ORCHBEE_HOME`, `ORCHBEE_INSTALL_DIR`, `ORCHBEE_CONFIG_FILE` | Unchanged: they select the data root, the store, and the device settings file, which every client shares                                                                   |
| `ORCHBEE_RUNTIME_BASE`                                       | Only when it applies to this build, as a Session route does; the hub reads its Sessions there                                                                              |
| `ORCHBEE_MACHINE_HUB_EXPIRY_MS`                              | Unchanged in a development or test build; never in a release                                                                                                               |
| `ORCHBEE_MACHINE_HUB_QUESTION_MS`                            | Unchanged in a development or test build; never in a release                                                                                                               |
| `ORCHBEE_MACHINE_HUB_SSH_STAND_IN`                           | Unchanged in a development or test build, naming the [stand-in](#the-carrier-child); never in a release                                                                    |
| `ORCHBEE_MACHINE_INSTALL_RELEASES`                           | Unchanged in a development or test build, naming the folder of [further releases](#releases-to-install); never in a release                                                |
| `ORCHBEE_MACHINE_INSTALL_SCRIPTS`                            | Unchanged in a development or test build, naming the folder, ending in `/`, of the scripts a remote [installs itself](#installing-on-a-machine) with; never in a release   |
| `ORCHBEE_MACHINE_INSTALL_FEED`                               | Unchanged in a development or test build, naming the feed those scripts read, as the remote reaches it; the remote installs itself only with both; never in a release      |
| `ORCHBEE_MACHINE_DOWNLOAD_FEED`                              | Unchanged in a development or test build, naming the feed this computer [downloads](#releases-to-install) a remote's release from; never in a release                      |
| Every other `ORCHBEE_*`                                      | Never: `ORCHBEE_RUNTIME_SCOPE`, `ORCHBEE_ENVIRONMENT`, `ORCHBEE_SESSION`, terminal, Worker, Workspace, Tab, Panel, command, Agent, plugin, Desktop, TUI and test variables |
| Every other variable                                         | Unchanged                                                                                                                                                                  |

Names compare without letter case on Windows, as Windows does, and exactly on macOS and Linux. A variable whose name or value is not valid
Unicode is left out of the view.

A [carrier child](#the-carrier-child) receives the view without any `ORCHBEE_*` variable but the
askpass pairing `ORCHBEE_MACHINE_ASKPASS`, and without the terminal's own variables `TERM`, `COLORTERM`, `TERM_PROGRAM`, `TERM_PROGRAM_VERSION`,
`WT_SESSION` and `WT_PROFILE_ID`, since it runs in no terminal, plus only the variables its command
line sets and the [askpass settings](#the-carrier-child), which win over the view. One spawn path
clears the inherited environment first. The child has no console, piped standard streams and the
system folder as working directory, `/` on macOS and Linux. An askpass program inherits `ssh`'s whole environment, so
whatever the hub passes to `ssh` also reaches the askpass: that is the endpoint and the ticket,
never an answer. `PATH` stays as the view has it, an
[accepted limit](#accepted-limits).

### Admission and requests

The endpoint admits only the current user: its DACL grants access to the hub's own token user
alone, it refuses remote clients, and every accepted connection proves, by the token the client
opened the pipe with, that the client's token user equals the hub's before a byte is read, as
[`local-ipc`](../../../crates/local-ipc/README.md) does for machine and Session Client endpoints.
The `OBHS` frame must arrive within 2 seconds of the accept.

A disabled record reads `disabled`, a connection kind this build does not know `unsupported` with
cause `connection-kind`, and any other Machine starts `offline` without a cause or a next attempt.
A catalog that cannot be read when the hub starts serves as empty with revision 0 until a `reload`
succeeds.

Each connection belongs to one local Session, fixed by its first request as the
[attachment](../../../schemas/machine/README.md#attachment) rule says: a client whose answer lists
`sessions` names its own, and every other connection is `default`'s. The hub reads `default`'s
catalog when it starts and any other Session's when a connection first names it, and it rereads a
Session's catalog before it answers each connection's first `attach`. Requests, channels, login
questions and events reach only the connection's Session: a Machine of another Session reads as
absent, its `presence` starts nothing elsewhere, and only that Session's connections are asked its
questions. Carrier numbers and login ids stay unique across Sessions, and a remembered answer stays
keyed by the machine ID, so a forgotten one is forgotten for every Session that saves that ID. A
draft a crashed hub left behind is settled against every catalog in the data root, and stays while
any of them cannot be read.

### Draft Machines

A draft is a Machine a connection asks the hub to carry before the catalog holds it, so
[adding a machine](#adding-a-machine) checks it on the connection it keeps once saved. It is carried
as a catalog Machine is, by the same state machine and carrier, with these differences.

- **Options.** A draft's connection names its `ssh` options in `options`, which the hub reads under
  its capability `ssh-options`. A client sends no draft with options to a hub without it, which
  would reach the target without them.
- **Admission.** `connect` with a `draft` whose ID the catalog does not hold makes, or reuses, this
  connection's draft of that target and Session. `invalid-draft` answers a target the record's rule
  rejects, an ID the catalog holds with another connection or Session, and another connection's
  draft. A draft the catalog already holds as it is goes on as that record. A connection keeps one
  draft: a `connect` that makes a new one first drops the one it already has.
- **The owner alone.** Only the owning connection sees the draft: its `machine` events carry
  `draft: true` and go to the owner alone, while it watches; `catalog` never lists it; another
  connection's `connect` and `disconnect` find no such Machine, and a channel `open` finds none for
  anyone until it is saved. Its login episode asks only the owner, another
  connection's `claim` or `dismiss` of it reads `ended`, and `presence` never starts an attempt for
  it.
- **Saved.** A reread catalog that holds the ID with the same connection and Session makes it an
  ordinary Machine that keeps its carrier, and every watcher gets its `machine` event.
- **Dropped.** The owner's `disconnect`, the owner's leaving, the owner's next draft, and a reread
  catalog that holds the ID otherwise drop it: its carrier ends, its waiters are replied `cancelled`, and the hub forgets it.
  An answer remembered for it is forgotten with it.

### Locks

A terminal stream carries many frames a second on one connection while others idle, so a frame
wakes only the threads of the two sides it touches.

| Lock             | Guards                                                                                                                                                                                                                                                                                           | Its signal wakes                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Hub state        | The lifetime, each Session's catalog with every Machine record, the carriers, the registry of connections with each one's Session, `presence`, `asks`, `watch` and thread count, the open helper connections, the relay table, the candidate and control counts, and the catalog reads in flight | The supervisor and the closing                                 |
| Connection state | One connection's protocol state machine and whether it is still open at the hub                                                                                                                                                                                                                  | That connection's writer, and its reader paused at the backlog |
| Link state       | One carrier's `machine-link` state machine and whether it is still open                                                                                                                                                                                                                          | That carrier's writer, and its reader paused at the backlog    |

- **Order.** A thread that holds the hub state's lock and a connection's or a link's lock took the
  hub state's first. A thread holding a connection's or a link's lock takes no other lock, and no
  thread holds any of them while it reads or writes a pipe, reads the catalog, reads the Sessions,
  or starts a process.

### Ends and races

- **A panic ends the hub.** No hub thread may unwind while the others serve: a listener that
  unwound would leave the lock held with no endpoint, so every attach would fail, and a reader that
  unwound would leave its `presence` counted, so the hub would never expire. The hub's panic hook
  writes a structured `panicked` diagnostic log record with `thread` (naming its role token such as
  `orchbee-hub-listener` or `orchbee-hub-peer-reader`), `file` stem and `line`, without any panic
  message, then reports and aborts the process, which the design recovers from as from a kill.
- **Simultaneous starts.** Several clients that find no endpoint each start a hub; one takes the
  lock, the others exit before binding, and every client connects to the one that binds. The lock
  precedes the bind, and a bind never adopts an existing name.
- **Lock without endpoint.** A client that connects in the instant between another hub's lock and
  bind finds no endpoint and tries again; its own hub, if it started one, loses the lock and exits,
  and the client starts another only after a growing pause.
- **A pipe outliving its lock.** A killed hub's handles close in no fixed order, so its name can
  outlast its lock by a moment; the new holder retries its bind for 2 seconds. A clean exit closes
  the endpoint before it releases the lock.
- **Presence changing during a read.** A read's result applies only while no `presence` connection
  is attached and the hub is not closing; another leave during a read schedules the next read at
  once.
- **A read beside a Session start, stop, or deletion.** The activation lock excludes a Server's
  lifetime acquire and release, and the read holds no file a Server writes or replaces. What
  remains is the probe's own instant, which every Session operation outlasts: an activation or a
  stop that meets the activation lock retries 10 ms later, and deletion's activation and lifetime
  takes and its removals try again for up to half a second, the
  [momentary hold](../../../crates/local-runtime/README.md#durable-session-catalog) every Session
  writer allows a reader. Only a machine that stalls a probe past that bound refuses a deletion, an
  accepted limit. A Server still starting when its activator gave up at its deadline takes its
  lifetime lock without the activation lock; a read at that instant is the one meeting left open.
- **Admission beside closing.** A candidate's slot and decision are taken together under the hub
  state's lock, so an accepted connection is registered before `closing` can begin and receives its
  `bye`, and an offer decided after it is rejected `stopping`.
- **Expiry beside attachment.** The read at `expiresAt` runs outside the hub state's lock and
  applies under it, as every read does: an attachment with `presence` before it applies returns the
  hub to `held` and the read changes nothing; one after `closing` is answered `stopping`.

### Accepted limits

- **A Session read that keeps failing finds no Session.** A runtime base with more than 256 Session
  folders, or one the hub cannot list, fails every read, so the hub, and any Machine login it holds
  once it can connect, can expire under a live Session.
- **A Session outside the runtime base is not read.** A Session whose record names a runtime folder
  elsewhere, started under another `ORCHBEE_RUNTIME_BASE`, never holds this hub.
- **A deletion that meets a stalled probe stops.** When a probe holds a Session's activation lock,
  runtime folder or one of its lock files for longer than deletion's half-second retry, as only a
  stalled machine would, `session delete` is refused `in-use` before it marks the Session
  `deleting`, or its removal fails after the mark and the Session stays marked `deleting`; running
  `session delete` again completes it.
- **A Server that outlives its activator's deadline** takes its lifetime lock without the
  activation lock, so a read at that instant is the one meeting with a Server left open.
- **The check of a hub that is not older errs toward holding.** No record shows an incompatible
  client a hub's `presence` attachments, so for a hub of a later version or of this version's
  other build every process that could be a client of that version counts as a holder, as does a
  process whose program file cannot be read or a Session read that cannot finish; the hub stays
  until the person closes that program, or uninstall ends the hub.
- **Replacing an older hub drops what it carried.** A client of a newer release replaces an older
  hub while clients of the older release use it, and a Server replaces it while its own Session's
  predecessor still uses it: routes still open get the 60-second allowance, each Machine's link
  then ends as a lost link, and the new hub connects it again as after any lost link. The
  terminals there keep running. A client of the older release re-attaches to the newer hub, which
  admits its offer while their generations overlap; one whose generations it refuses reports the
  newer hub held and connects no Machine until it updates.
- **An older hub that cannot name its node Sessions waits for every older Session.** A hub of
  0.1.0-beta.30 or earlier lists no `node-sessions`, so every live local Session whose Server
  answers `query` with an older version, or does not answer, keeps it, whether or not that Session
  has remote nodes, until that Session runs the newer release or stops; a Server skips only its
  own Session.
- **A hub of 0.1.0-beta.30 or earlier stays for any live Session.** Such a hub counts every live
  Session as a holder whatever its Server's version, so after an update it stays, with its links,
  until a client of the newer release attaches and replaces it, or every Session stops.
- **A carrier child keeps the hub's `PATH`.** `ssh` reads its own configuration, and an askpass,
  `ProxyCommand` or `Match exec` program it starts finds programs through `PATH`, so the child
  keeps the `PATH` of the client that started the hub, which may be a terminal's or an Agent's.
  Replacing it would break those configurations; a `PATH` that changes after the hub started does
  not reach later carriers.
- **An unresponsive link stays until something ends it.** A Machine that stops answering `ping`
  reads `unresponsive` and keeps its carrier; the helper's 90-second idle limit or the end of the
  `ssh` process ends the link, which then reconnects.
- **A connection Job that keeps its processes ends the Session with the connection.** A remote
  `sshd` whose Job refuses `CREATE_BREAKAWAY_FROM_JOB`, which none of the Win32-OpenSSH releases
  read, 7.7.2 to 10.4, does, gets the Server [inside it](#link-helper); the Machine still comes
  `online` and nothing on screen tells the two apart, only `server-job` `inside` in the remote's
  daily log.
- **A Linux login that ends its processes ends the Session.** A Linux far end whose systemd-logind
  sets `KillUserProcesses=yes` ends the Server the [link helper](#link-helper) started when the
  connection's login ends, so the next connection starts the Session again with no terminal of the
  last one. Most distributions leave it off; a person who keeps it on enables lingering for the user
  (`loginctl enable-linger`).
- **The `ssh` phrases are one version's.** The classification reads OpenSSH 9.5's standard error
  wording and the prompts M0 recorded; another wording reads `ssh-failed`, and a prompt it does not
  recognize is asked as `other`.
- **Only a claimant is asked.** A silent attempt that meets a new host, or a password or key
  passphrase with nothing usable remembered, ends at that question, so an interface or a terminal
  must ask once per hub life of the link unless the person chose to
  [remember](#remembered-answers) the answer. No real `ssh` has run these questions yet: the first
  real run checks every kind against OpenSSH.
- **Two processes' store calls can meet.** Each process makes one Credential Manager call at a
  time, but the hub and a TUI, or two clients, calling at the same instant can still fail a write
  or leave a deleted answer behind, as two test processes did; nothing orders calls across
  processes. The macOS adapter does not serialize its calls within a process either.
- **An ad-hoc-signed macOS build is asked about again after each rebuild.** The Keychain trusts
  the program that saved an answer by its code signature, which only release builds keep across
  versions, so each development or test rebuild brings one more access request before a remembered
  answer is used; a request declined, or made where no dialog can be shown, reads as no answer and
  `ssh` asks.
- **A killed hub sweeps orphaned draft answers on restart.** Before a draft can start a carrier
  that might save remembered answers, the hub persists the draft's ID in
  `internal/machines/drafts.json` off the hub's lock and keeps it there until promotion or deletion
  completes (on normal shutdown or bounded `exit`, failed or timed-out deletions stay on disk). A
  hub that is killed rather than closed leaves those draft IDs behind; once its listeners are
  running, the next hub for that data root sweeps every recorded ID absent from the saved catalog on
  a background thread at startup or on its first clean catalog reload if the catalog was unreadable at
  startup. If no hub starts again for that data root or the catalog stays unreadable, orphaned draft
  items stay in the store until one does.
- **A remembered answer's deletion runs on.** The hub deletes a refused remembered answer on a
  thread of its own; an attempt the person starts at once may still read it, and is refused once
  more.
- **Holds last one hub life.** The marks that [hold back](#remembered-answers) a remembered answer
  live in the hub's memory, since keeping them would need a new record; a hub that starts again
  may recall a held answer once more in its first attempt.
- **The same key through a jump host.** With `ProxyJump` each hop's `ssh` asks for the key's
  passphrase in the same words, so the second hop's question reads as a refusal of the remembered
  passphrase: it is deleted and the person is told the saved password no longer works.
- **A question's prompt is `ssh`'s.** A one-time code's prompt comes from the server and is shown
  as `ssh` passed it, its control characters stripped; it may name an account or a host.
- **An install logs in once more.** Its copy runs `ssh` again after the login that found the
  machine lacking a release, so a host that asks for a password with none remembered asks again
  there; the copy's login also starts the release it installed. Remembering the answer at the
  first question asks once.
- **A store that cannot run programs cannot take an install.** The copy line runs the Client it
  receives from the store, so a remote whose home volume is mounted `noexec` reads
  `store-unwritable`.
- **Terminals of another build of the same version hold its files on Windows.** A development or
  test build replaces another build of its own version there, but while that build's terminals run
  on a Windows machine its Terminal Host holds files in the version's folder open, so the folder
  cannot move and the install reads `in-use` until those terminals end. Its programs that merely
  run do not stop the install.

### Client owner

One owner reaches the hub for every client: the diagnostic entries, `machine connect`, uninstall,
the [TUI](#persistent-tui-connections) and the Desktop's
[page process](desktop-pages.md#remote-machines), which only watches the Machines its pages use,
today, the Desktop's Client in a later slice. It is the shared
[machine hub client](../../../crates/machine-hub-client/README.md) crate, built on every platform
and used where saved machines are served, Windows, macOS and Linux, beside the local endpoints of
saved machines. A client names its `Target`: the data root, the Session it attaches for and the
program that starts a hub; the Workbench Client's `hub_target` names this program and the Session
the invocation targets. The hub process stays in the application, as a Server stays apart from its
clients. No second client loop exists: the state printer is a caller of the owner.

#### Attach or start

A call resolves the data root and the Session the process targets, creates `internal/machines/`
privately unless it opens `present`, names the endpoint, and within its deadline connects and
offers `machine-hub`. A hub whose answer lists `sessions` reads the Session from every `attach` the
owner sends. Its opening decides whether it may start a hub; the answers below then apply as far as
the opening allows.

| Opening   | No endpoint                                                                               | A closing hub                                       | Another version's hub                                                                        |
| --------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `start`   | Starts one                                                                                | Waits for it to go, then starts one                 | Replaced when nothing holds it                                                               |
| `restart` | Starts one                                                                                | Fails `closing` at once                             | Replaced when nothing holds it                                                               |
| `join`    | Waits for one somebody else starts; fails `closing` 10 seconds after the endpoint is gone | Waits for it to go and for one somebody else starts | An older one replaced when nothing holds it, starting its successor; any other reported only |
| `present` | Fails `closing` at once and creates nothing                                               | Fails `closing` at once                             | Reported, never replaced                                                                     |

A hub the call started that exits 0 lost the lock to another hub: the call connects again and starts one more only after a growing pause. One that exits 1 ends the call at once, `unavailable`. `capacity` and `stopping` answers are retried within the deadline; a deadline that passes with the hub still closing fails `closing`, never `timeout`. A refusal no retry can cure fails at once: `elevated` for a standard process refused by the [High label](../../../crates/local-ipc/README.md#windows-transport-refinement) of a hub started as administrator, `denied` when the DACL refused this process or the server runs as another user. Another version of this environment's hub is [replaced](#incompatible-hubs) when nothing holds it; otherwise an older hub whose sign-in question is open is reported `incompatible` `asking`, and any other `incompatible` `held`, each naming its version. A build of another environment that serves this data root refuses control requests too, so nothing here can end it.

The hub belongs to no Session's Server and outlives its starter.

**Closing within the caller's deadline.** A hub in `closing` normally exits within milliseconds. It
lasts up to the 60-second allowance only while a catalog read it had started or a `route` channel
is still running.
An attachment waits within its caller's deadline, 10 seconds for the diagnostic entries, and not
the whole allowance. The call attaches to the successor the moment the old hub is gone, so a longer
wait would only delay a failure. Only the caller knows how long a person or a task can wait. The
result names the real cause, `closing` rather than `timeout`, so the person knows that trying again
will work. The owner's re-attachment, which no person waits on, covers the whole allowance.

#### Administrator and standard processes

On Windows a data root keeps one hub, which runs at the integrity level of the token it was
started with, standard or administrator. Every machine endpoint, the hub's, its askpass endpoint,
each helper's answer endpoint and each carrier's, proves a client by the token the client opened it
with rather than by its process
([local IPC](../../../crates/local-ipc/README.md#windows-transport-refinement)), so a hub that runs
with standard rights admits the same user's processes started as administrator. Every start of a
hub by a process whose token is above Medium integrity or has BUILTIN Administrators enabled, such
as a TUI opened over Win32-OpenSSH or in an administrator terminal, therefore starts it with a
[standard token](../../../crates/local-runtime/README.md#windows-standard-rights) derived from the
process's own, as the [link helper](#link-helper) derives its own, and otherwise as every hub start:
the same executable, arguments, environment and working directory, no inherited handles, and the
same Job placement and exit observation. When the derivation or that start fails, or the derived
token is still elevated, the process starts the hub with its own token, as before, and writes
`machine-hub-rights` to its [daily log](../../../crates/local-runtime/README.md#diagnostic-log),
where it keeps one, with `reason` `derive`, `still-elevated` or `start` and, for `start`, the
start's `error` kind.

A hub started as administrator, by that fallback or by an earlier release, carries the High label,
which refuses every standard process at the open: such a client fails `elevated` at once, without
retrying or starting a hub. The TUI's Machines rows, Settings › Machines and the sidebar's
Workspace rows on another machine read Blocked (`hub-elevated`) for each machine no person
disconnected, which stays Disconnected, and the selected row's detail says
that an Orchbee running as administrator on this computer, such as one opened over SSH or in an
administrator terminal, keeps the machine connections and that closing it reconnects the machines
by themselves. A Session's Server refused so names each node it reaches again `hub-elevated` in the
[terminal runtime](../../orchbee-server/README.md#remote-node-loss) from the first refused attach
until an attach succeeds or fails another way, and keeps reaching them, so their terminals say the
same in place of Reconnecting and offer no action. `machine` commands and the state printer report
`hub-unavailable`, exit 4, or the printer's exit 3, with a message that names the elevated hub and
tells the person to close the Orchbee running as administrator or to run the command as
administrator. The TUI then watches that hub and attaches once it goes, which, as for any hub,
happens only when nothing holds it: once the Orchbee running as administrator quits, the hub closes
about 10 seconds after its last holder, the next start runs with standard rights, and the machines
reconnect by themselves. Another user's processes stay refused at every level.

#### Re-attachment

After `bye` `idle` or a lost connection, the owner re-attaches by the same rules, starting a hub
when none runs, and restores the caller's last `presence`, `asks` and `watch`.

- **An owner opened `present` ends with its hub.** Whether its hub stopped or was lost, it
  re-attaches only to a hub serving the data root at that moment and otherwise ends `closing` at
  once, so it never starts, replaces or waits for a hub.
- **A stopped hub stays stopped.** A hub that sends `bye` `stopping` or a `closing` state event,
  or answers an attachment or the re-attachment `stopping`, was asked to stop or expired with
  nothing holding it. The owner never starts a hub in reaction: it waits for that hub to go and
  attaches to one somebody else starts. Ten seconds after the endpoint is gone it ends
  `closing`; a hub of another version that appears is reported `incompatible` and left running.
  A client that opens a new owner afterwards keeps the rule: the [TUI](#the-tui-as-a-hub-client)
  starts the next hub only on a person's act, and uninstall relies on that.
- **Bound.** One attempt has 10 seconds. A hub that is stopping is waited for until 75 seconds
  after the loss: the allowance, the writers' bound, and a margin. A fifth loss within 60 seconds
  ends the owner `unavailable` instead, so a hub that drops every connection cannot keep it
  looping.
- **Telling the caller.** Once attached again, the next notice is `reattached` with the new hub's
  state. Everything the caller read before must be read again: the hub state, the catalog and each
  Machine. A watcher receives `catalog` and every `machine` again from the new hub. A request in
  flight at the loss fails `lost`, since the old hub may or may not have acted on it. A request made
  while re-attaching waits for the new connection within its own deadline. Every channel of the
  lost connection delivers `lost` as its last delivery, which its opener reads as an unknown effect
  unless its kind says otherwise; a new channel waits for the new connection.
- **Pace.** Events wait in the owner for `next`. While 256 wait, the owner stops reading, so a
  watcher that never calls `next` also stops its requests' replies; the hub's own queue holds the
  rest under its bound.

#### Incompatible hubs

A hub of another build of a development or test environment refuses the offer, and so does a hub
whose generations do not overlap the client's; each still answers control requests. A release hub
compares generations alone, so a hub that outlived an update admits the newer client's offer. The
client reads the product version in the answer and counts a hub older than itself as a hub of
another version, since it would serve the earlier release's behavior. A hub of an earlier release
that admits the offer without listing `sessions` serves one catalog to every client, the one in
`internal/state/machines.json`: a client of `default` uses it, as before, and a client of any other
Session counts it as a hub of another version, since its catalog is not that Session's. A catalog
`default` saves of its own while such a hub runs reaches the hub that replaces it. The owner
replaces such a hub only when nothing holds it, and only as its [opening](#attach-or-start)
allows: `start` and `restart` replace any such hub, `join` only one older than the caller, since
the caller cannot use it and its successor replaces a hub rather than one a person stopped, and
`present` none.

1. `query` proves the endpoint is a `machine-hub` of this environment and gives its process id.
   Its `extensions` say, as [`login-question`](../../../schemas/machine/README.md#authority) true,
   that a sign-in question `ssh` asked waits for its answer, and list as `node-sessions` each local
   Session whose Server carries remote nodes through the hub, with the oldest version they run.
2. A hub whose product version, from its answer or its refusal, orders below the caller's is
   replaced at once, with two exceptions:
   - A sign-in question is open there. The owner fails `incompatible` `asking` with the running
     version, and the person answers or cancels the question in that version. A hub of an earlier
     release that does not list `login-question` has none open.
   - It carries the remote nodes of a local Session whose version orders below the caller's,
     other than the caller's own when the caller is that Session's Server. A hub of the newer
     version would read that Session's remote helpers as `needs-update`, and a remote helper of
     the newer version starts no Worker of the older one, so that Session's remote terminals would
     stay unreachable until it updates. The owner fails `incompatible` `carrying` with the first
     such Session it finds and the version that Session's Server runs, and the hub stays until that
     Session's update: its new Server replaces the hub under this same rule. A hub of an earlier
     release that does not list `node-sessions` cannot say, so each local Session that lives, as
     the Session read finds it, is asked its Server's version through `query` on its client
     endpoint, within 2 seconds; one whose version orders below the caller's, one that does not
     answer, and a Session read that cannot finish keep the hub, and the failure names the first
     that answered an older version. Where none did, or the hub reports a name no Session folder
     could have, the failure carries the running hub's version and no Session. No Session record
     is read, since a binding record belongs to its Server and is written while it runs.

   Only a Server skips its own Session, which it has just become, so a successor after its commit
   or a fresh start replaces the hub its predecessor used. A TUI or Desktop that updated before
   its Session restarted counts that Session like any other: the hub stays, `carrying`, while the
   Session's older Server has remote nodes through it, and the Session's successor Server replaces
   it. No client process keeps an older hub: an update must take effect while the computer keeps
   running, and a client of the older release re-attaches to the newer hub ([accepted
   limits](#accepted-limits)). An older hub whose `query` cannot be read now fails `unavailable`,
   so a later attachment asks again, and one gone meanwhile leaves nothing to replace.

3. For any other hub, of a later version or of this version's other build, the holder check reads
   every Session as the hub does, in the same runtime base; a live Session, whatever its Server's
   version, or a read that cannot finish, counts as a holder. It then scans the processes whose
   program file name equals the hub's: each may be a client of that version attached with
   `presence`, so it counts as a holder, except the hub, the caller and the caller's ancestors, a
   launcher in a store's `bin\` folder, which only waits for the client it started, and any process
   running the caller's own program file. A process whose program file cannot be read, a scan that
   fails, or a `query` that cannot be read counts as a holder. A holder fails the owner
   `incompatible` `held` with the running version and leaves the hub alone, so an older client never
   replaces a newer hub that is in use.
4. With no holder, the owner sends `drain` once and continues attach or start: `stopping`, then no
   endpoint, then a start of its own version's hub.

#### Ending a hub

`end` ends a hub on purpose and waits for its process; uninstall uses it. The replacement above
sends one `drain` and lets attach or start wait out the closing. Nothing ends a hub with holders
unless the person asked for that.

1. `query` gives the process id; no endpoint means no hub runs. A hub started as administrator
   refuses a standard process's `query` at the open, which fails `elevated` at once.
2. The owner opens the process for waiting, then queries again: the same id proves that the handle
   is the hub's and not a reused id's. A process already gone is queried again; one this process
   may not wait for fails `denied` at once.
3. `drain` puts the hub in `closing`. The owner waits up to 10 seconds for the process to exit,
   then sends `exit` and waits up to 5 seconds more.
4. It queries once more: a hub that a client started meanwhile is ended the same way, within the
   caller's deadline.

When `end` returns success, the hub's program file is free. An owner whose hub `end` drains starts
none in reaction, so a hub found afterwards was started by a client that was starting anyway. A
hub of another environment refuses `drain` and `exit`; `end` reports it and leaves it.

`orchbee uninstall` treats the hub of its data root as a background process kind, ended after the
Sessions; an interface still running starts no hub in reaction to that ending. Its listing names
the hub's process id and says that every machine login the hub holds ends with it; the run ends it
with `end`, and the store wait then covers its program file and any hub a client started anyway.
The uninstall document is unchanged: the hub has no member of its own, and a hub that will not end
stops the run at the store wait, which names it.

## Machines in Settings

Settings' Machines category, on Windows, macOS and Linux where the TUI reaches saved machines, is where a
person adds and looks after them; [native settings](native-settings.md#machines) owns how it is
drawn. It lists this computer and every saved machine, each with what it has free while it is
online and its state otherwise, and a machine's own page offers the one act its state calls for.
The page never reaches a machine or the machines store itself: it hands the TUI one request, which
the TUI carries out on its next tick through [discovery](#the-tui-as-a-hub-client) and the store,
and it learns the result from the facts the TUI gives it on every tick while Settings is open.
Nothing on that path waits for the hub, so a machine that does not answer never stalls the page or
the local Session.

- **Order.** Machines are listed by name, comparing runs of digits by their value and ignoring
  letter case, then by ID, so `devbox2` comes before `devbox10`. Once more than eight machines are
  saved, a filter narrows the list by name or address. Focus follows the machine, not the row,
  when the list re-sorts.
- **Status.** The act a machine's page offers follows its state: Connect while it is disconnected,
  Retry while it is offline, Retry now while it waits to reconnect, Log in while it needs a login,
  Install or Update while it lacks this computer's release and this computer has one for its
  system ([installing on a machine](#installing-on-a-machine)), in a release build Update this
  computer while this computer's release is older than the machine's, which opens About on Updates
  and checks for one, nothing while it connects, and Disconnect
  otherwise, which also stops an install under way. The sentence beside it is the state's
  [explanation](#states-and-details), followed by every line on how an install went or why none
  can be made; the TUI wraps it under the row to at most eight lines, the last ending in an
  ellipsis when more remains.
- **Disconnect and Connect.** Disconnect saves the machine disabled and then ends its link, so
  nothing, the hub's own retries included, connects it again until Connect saves it enabled. The
  hub connects a machine saved enabled once it reloads the
  catalog, as it keeps every enabled machine while the TUI holds it. A save that fails leaves the
  machine as it was and says so. The terminals this Session runs on the machine's remote node
  keep running too and show the machine
  [unreachable](native-panel-lifecycle.md#unreachable-machine) until it is connected.
- **Logins.** Connect, Retry, Retry now, Log in, Install and Update let that machine's login ask
  this TUI for 60 seconds, and for as long as its question is open or its install runs, since only
  a login the person waits for may [ask](#login-questions); an install logs in again for its copy,
  which also starts the release it installed.
- **Remove machine.** It ends this Session's terminals on the machine first, as
  [`machine remove`](#removing-a-machine) does, and their Workspaces stay. The TUI counts
  them from the Session's snapshot: each bound Presentation whose terminal runs on the machine, by
  its own machine or else its Workspace's, less those whose terminal never started and those a
  machine stopped for good. While any run
  there, the first Enter says how many stop and, while the machine cannot be reached, that they keep
  running there until they are reclaimed on it or it restarts; the second removes the machine, and
  Esc asks nothing. With none there, the first Enter removes it. The row says Removing… while the
  Session releases the machine, and nothing else on its page acts meanwhile; a release that fails
  keeps the record and says so on the status line, and a Session whose Server does not list
  `machine-release` is not asked.
- **Names.** A rename follows the [catalog rule](#catalog-and-transitions): at most 128 bytes, no
  control characters, and never `local` in any letter case. The name field takes no more than a
  name may hold.
- **Updates.** The machine's [updates](#catalog-and-transitions), Automatic or Manual, chosen from
  a list, as Color is; choosing the other value saves it at once, and the hub reloads the
  catalog as it does after every committed edit. The description follows the value: Automatic says
  that Orchbee updates the machine to this computer's version before this computer moves to it,
  Manual that Orchbee asks before it installs anything there.
- **What is free.** While the page shows, the TUI asks the hub what this computer and each online
  machine have free, at most once a second, with one request per machine at a time, each answer
  awaited for at most 4 seconds; the hub answers from a sample up to 3 seconds old. A machine shows
  what it has free only while it is online, and a value its source cannot give reads "—".
- **Add.** Add machine… opens the [add form](#adding-a-machine) over Settings; once the form saves
  the machine, it closes and the list focuses the new machine.
- **Outcomes.** How a request ended shows on the page's status line until the next input; one that
  ends while Settings is closed shows when it opens again. A request that ended as asked with
  nothing more to know, such as a removal that left none of this Session's terminals running there
  or a forgotten password, shows only on the page itself, and the desktop window's notice line
  takes an earlier notice away for it.

### Lent

While Sessions of other computers run terminals on this computer's
[remote nodes](#link-helper), a Lent group follows the machine list. It says that Orchbee shows
nothing of what runs in those terminals, while people signed in to this computer can still see and
end their processes like any other. It is read on this computer alone, so a Session whose computer
is offline is still listed.

- **Rows.** One row per node whose Terminal Hosts hold terminals: the computer's name and the
  Session's, as its Server gave them when it opened the node, then how many terminals run, the share
  of this whole computer's processor time its Hosts and their terminals' processes used, and the
  memory those processes hold for themselves. A computer that gave no name reads as another
  computer, and a `default` Session without a display name takes the name the Session switcher gives
  it. Nothing else of the terminals shows.
- **Order.** Computers by name as the machine list orders names, one without a name last, then within
  one computer a `default` Session without a display name first and the others by name. The numbers
  never move a row.
- **Reading.** While the page shows, a thread of its own reads the nodes at most every 2 seconds:
  each node's record names its running Hosts, and each Host answers a
  [`query`](../../../schemas/connection/README.md#messages) that asks for `usage` within a second. The
  processor share is the growth of the Hosts' processor time between the last two reads, at most
  10 seconds apart, over the time between them on every logical processor, so one busy core of eight
  reads 13%. A number not read yet, or one a Host did not report, reads "—". A node with no terminal
  left is not listed.
- **Reclaim.** Each row ends with Reclaim, in the destructive tone. Its first press, or the first
  Enter on the row in the TUI, puts what it stops in place of the numbers, in the warning tone, such
  as "The 3 terminals Luna-PC's Default Session runs here will stop, and the programs in them will
  end."; the desktop window adds Not now beside Reclaim. Reclaim there, or the second Enter,
  reclaims, and Not now or Esc leaves the row as it was. Reclaiming marks the node's record
  reclaimed and then ends its Worker, its Terminal Hosts and its Keepers by their process IDs and
  creation times, which ends the programs in its terminals, waiting at most 10 seconds on a thread
  of its own while the row reads Reclaiming…. The row then leaves the group, and comes back only
  when a read that began after the reclaim ended lists the node again, as one does once that
  Session borrows this computer again. A node that no longer runs here counts as reclaimed; one
  whose processes could not all be proven ended keeps its row, and the page says so. The other
  computer's Session shows those terminals as stopped by this computer
  ([stopped terminal](native-panel-lifecycle.md#stopped-terminal)) and never starts them again;
  its next new terminal here starts the node afresh.

## Lent commands

`orchbee lent list` lists what the [Lent](#lent) group lists, read
the same way and in the same order: when the first read finds anything, a second read follows a
second later, and each processor share covers the time between them. It starts nothing and
connects to no machine. `orchbee lent close <ID> --confirm` reclaims the node `lent list` printed
as `<ID>`, as the group's Reclaim does, and waits at most 10 seconds for its processes to end; it
too acts on this computer alone. Without `--confirm` it is refused as invalid usage before
anything is read. An interrupt during the reclaim waits for it and then ends the command as
interrupted, and `lent list` shows what still runs.

In text each node is a labeled record: its ID, the computer's and the Session's names quoted as
that computer gave them, how many terminals run, the processor share and the memory; a computer
that gave no name reads as another computer, a `default` Session without a display name takes the
Session switcher's name, and a number not read reads "—". With nothing lent, one line says so. The
`orchbee.lent.list` document gives each node's `id`, the 64 lowercase hexadecimal digits of the
computer's installation followed by the Session's ID there; `computer` and `session` as given, or
`null`; `terminals`; and `cpuPercent` and `memoryBytes`, each `"unknown"` when not read. Once a node
was reclaimed, `lent close` prints one line in text, and its `orchbee.lent.close` document gives the
node's `id`.

A terminal of a remote node, which another computer's Session runs here, is refused before anything
is read or ended. Every failure is an `orchbee.cli.failure.lent` document with `stage` `lent` and a
`reason`: `denied` with `node-terminal` in such a terminal, exit 3; `not-found` with `no-node` when
no node of that ID runs here, exit 3; `check-failed` with `unreadable` when the data folder or the
nodes cannot be read, or with `not-stopped` when not every process of the node could be proven
ended or its record could not be written, exit 1; `cancelled` with `interrupted` after an
interrupt, exit 130; `output-too-large`, exit 1; and `internal-failure` with `internal`, exit 1.

## Desktop machines process

The desktop window reaches the saved machines through `orchbee --desktop-machines`, which its
Main starts with pipes. It is an internal pairing of one build, which Main and the bundled Client
ship together, so its name carries no version and a release may change it. It takes no Session
argument: where Desktop names its Session, in development and test, Main starts it with
`ORCHBEE_SESSION` naming it and without an inherited `ORCHBEE_RUNTIME_SCOPE`, so it reaches the
saved machines of the Session the window shows. A switch to another Session with the [Session switcher](session-switcher.md) starts the
machines process again for that Session. Every line is one UTF-8 JSON object ended by LF with
`"version": 1`; a line of another shape, version or kind is dropped with a diagnostic on standard
error and never ends the process. Main's lines are at most 512 KiB, a longer one is discarded up to
its LF, and the process's records for the page are at most 1 MiB. The process holds the hub as the
TUI does, once the catalog holds an enabled machine of a known kind, reads the catalog each second,
and words every fact the TUI words, in the page's locale, from the same messages, so the window
says what the TUI says. Its standard input ending ends it: the holder gets one second to stop.

| From    | `kind`    | Members              | Meaning                                                                                                     |
| ------- | --------- | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| Process | `started` | `available`          | Its first line; `false` where the host lacks saved machines, and the process exits                          |
| Main    | `window`  | `exists`             | Whether Desktop has a window; the hub attachment `asks` only while it has, and Main restates it at a start  |
| Main    | `attach`  | `document`           | That document's page is listening; it replaces an attached one and is sent a whole view                     |
| Main    | `detach`  | `document`           | That document ended; its unacknowledged view and capacity watch end with it                                 |
| Main    | `page`    | `document`, `record` | A page record as text, at most 196,608 bytes; one from a document that is not attached is never carried out |
| Process | `page`    | `document`, `record` | A record text for that document's page                                                                      |

The page's records are `ack` with the `sequence` of the view it took, `locale` with `en-US` or
`zh-CN`, `watch` with `capacity` true while it shows what the machines have free, and `intent` with
a `request` number from 1 to 2⁵³ − 1 and an `intent`. The process's records are `view`, with a
`sequence` that grows by one with each view in the process's life and the whole `view`, and
`outcome`, with the intent's `request` and `{"result": "done"}` or
`{"result": "refused", "reason": "malformed"}`, sent at once. A view waits for the acknowledgment
of the last, and the changes meanwhile coalesce into it, so a slow page holds one view.

The view is `catalog` (`read` or `unreadable`), `hub` (why no hub is reached, in one paragraph,
or null), `local` (this computer's capacity), `passwords` (whether answers can be remembered),
`added` (the machine the last add saved, until listed), `notice` (`{number, text}`, how the last
request ended, worded once per number), `login` (the question below, or null), `offer` (the
command login notice below, or null), `placement` (Change machine below, or null where remote
nodes do not run), `add` (Add Machine below), `machines` in catalog order, and `lent` (the
[Lent](#lent) group's nodes, each `{node, name, summary, confirmation, reclaiming}` in the TUI's
words). A machine is its `machine` id, `label`, `address`, `color`, `updates` (`managed` or
`manual`, its [updates](#catalog-and-transitions)), `state` (the
[Settings](#machines-in-settings) state: `online`, `connecting`, `reconnecting`, `offline`,
`disabled`, `needs-login`, `needs-update`, `local-needs-update`, or the picker word of another),
`word`, `status` and `lines` (the TUI's words), `action` (`{act, label}` of its button, or null;
the page carries out `update-this-computer` itself, opening About and checking for an update),
`version`, `capacity` and `removeDescription`. A capacity, this computer's included, is
`{summary, parts: [{text, low}], long}`: the short form, its three facts, each "—" until it is
read, and the sentence, all worded. An intent names a saved `machine` and an `act`: `connect`,
`disconnect`, `retry`, `retry-now`, `log-in`, `install` and `update` as its button does, `rename`
with `label`, `set-color` with `color`, `set-updates` with `updates`, `forget-password` and
`remove`, each carried out as
Settings › Machines carries it.

A login asked for on the page asks the window as the TUI's [login questions](#login-questions) ask
the TUI: only the machine whose Connect, Retry, Log in, Install or Update the page asked for may ask, and any other
login is dismissed. `login` is the open question, or the last one of a login that ended without the
person: its `login` and `question` ids, `machine` (`{name} · {target}`), `kind` (`password`,
`passphrase`, `host-key` or `other`), `said` (`ssh`'s own last lines), `asked` (Orchbee's asking
sentence; a new host's lead, whole fingerprint and what to type), `remember` (`{label, ticked}` of
the box, or null), `rememberLine` (the line in its place when answers cannot be remembered),
`notice` (why it asks again), `sending`, `ended` (`{text, succeeded}`, or null) and the overlay's
worded `labels`; nothing typed is ever in it. The person's acts are intents naming `login` and
`question`: `login-answer` with the `answer` and `remember` (the box, or null when none is offered),
`login-trust`, which answers a new host `yes` itself, `login-cancel` and `login-close`. An act on a
question no longer shown changes nothing, and an answer holding a control character or longer than
1,024 bytes is refused `malformed`. The answer goes into the episode's fixed buffer as a typed one
does and leaves only through its delivery; the process wipes every buffer of its input that held it
once read, and no diagnostic prints a record. The page clears its field on submission,
cancellation, failure and unmount; JavaScript strings cannot be wiped, so the page's and Main's
copies last until garbage collection, as with any Electron password field.

While Desktop has a window the process's hub attachment `asks`, so a command's login is offered
to the window as to a TUI, and the offers it did not show go when the window does. Without a
window it asks for none, so unless another interface asks, a waiting command fails
`auth-required` at once. `offer` is the
TUI's notice: `login`, `machine` (`{name} · {target}`), `count` and `consequence` (how many
commands wait and what Not now does to them, null once none waits), `accepted`, `ended`
(`{text, tone}` of an accepted login that ended before its question, `success`, `warning` or
`error`) and worded `labels`. `offer-accept` and `offer-decline` with its `login` choose Log in or
Not now, and either closes an ended notice; a choice on a notice no longer shown changes nothing.
Log in claims the login, whose question then asks as `login`. The page counts a choice only once
the notice has shown for a second with no other key pressed on it.

Add Machine on the page adds as the TUI's form adds: the same [address](#addresses-and-commands)
rule and name, the same checks on one draft connection, a failed check giving the add up unless it
offers to [install](#installing-on-a-machine), and the record saved once every check passed. The
add is the process's, and goes on while the page shows no form of it: only `add-close` gives it up.
The page shows it then as a row of its Machines page, and a login it asks for shows over whatever
the window holds. An add that ends while its form is away makes a `report`, which the page shows as
a notification; a saved add is over at once, and a failed one stays until the person gives it up or
adds again. A page that goes leaves the add in the background.

`add` is the form's worded `labels`, among them `follows`, the line on the machine's updates; its
`form` while there is an add, or null: `hosts` (the SSH config hosts, each `{host, label}`), `shown`
(whether the page shows the form), `address` (as last submitted, empty before), `color` (at first
the least-used color), `running`, `status` (`{text, tone}`, `pending` or `error`), `lines` (a failed
check's), `progress` (`{done, total}` in bytes while a copy or download says both, or null), `read`
(`{summary, leftOut}` of the typed text once it is more than a plain address, or null), `problem`
(`{field, text}`, `address`, which also reports an address that gives no name, or null for a save
that failed), `submit` (Add, or the failed check's action, Install or Update among them) and
`blocked` (a failure with no way on until the address changes); and `report`, `{number, tone,
text}` with `tone` `success` or `error`, or null. The intents are `add-open`, which shows the form
of the add in progress or a new one, `add-read` with `address`, `add` with `address` and `color`,
which after a check that offered to install, for the address that check was asked for as typed, is
the person's consent, `add-hide`, which puts the form away, dropping an add never asked for,
`add-close`, which gives an add up with its login, and `add-seen` with the report's `number`. The
proposal's login asks as a page-asked one does, named as the machine will be saved.

[Change machine](#change-machine) in the window runs as the TUI's does. `placement` is `here`, the
word a level's [mark](#machine-marks) says for this computer, the list's worded `labels` (`title`,
`newTerminals`, `runsOn`, the column names `cpu`, `memory`, `disk` and `terminals`,
`thisComputer`, `find`, `noMatch`, `manage`, `worktree`) and
`rows`, the order the TUI's list takes when it opens: `{machine, band}`, `machine` null for this
computer, `band` `room`, `low`, `login` or `unusable`. The window runs the change itself, through
the Session's Server, as the level's `set-machine` command does.

## Persistent TUI connections

The Windows, macOS and Linux TUI reads the saved catalog while open and holds the hub for it;
`Ctrl+b Shift+M` and the action menu's `Machines…` open Settings › Machines, and its
`Browse machines` opens the [machine picker](#selection) on the saved machines. There is no permanent
footer indicator. A saved machine runs terminals of the TUI's own Session and has no Session of its
own to show, so the sidebar lists only this Session's Workspaces and no other machine's surface
opens; releases up to 0.1.0-beta.26 joined each saved machine's own Session and listed its
Workspaces beside this computer's. A disabled, removed, ambiguous, or corrupt entry cannot
silently become another machine, and saved enabled state is never online evidence.

### The TUI as a hub client

The TUI reaches saved machines only through the [machine hub](#machine-hub), as one more client of
the [client owner](#client-owner). It starts no `ssh`, runs no remote program and probes nothing:
the hub's carrier is the one connection to each Machine, which Settings › Machines, the Session's
remote nodes and every `orchbee --machine` command share.

| Rule            | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Presence        | The first catalog read that holds an enabled Machine of a known connection kind, or the first [add](#adding-a-machine), starts one background holder. It attaches with `presence` and `watch`, starting a hub when none runs, and keeps that attachment, across the owner's re-attachments, until the TUI exits or its hub is asked to stop. The hub's countdown begins only when its last holder leaves, so a TUI opened again within the expiry finds each Machine as the hub kept it: `online` at once, on the same carrier child. A TUI whose catalog never holds such a Machine starts no hub                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Questions       | The holder attaches with `asks` true and a selection sends `connect` with `origin` `user`, so the hub puts that login's questions to this TUI, as [login questions](#login-questions) shows them. The hub also offers this TUI every `command` episode, which it shows as a [notice](#login-questions) and claims when the person accepts it; the claim, a dismissal and a release ride on the holder's own requests, off the frame                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Off the frame   | Attaching, the hub's events, every request and every channel run on background threads that publish into one shared view and wake the UI loop. A frame reads that view and never waits for the hub                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Row words       | A row shows the hub's state of the Machine only while the holder's owner holds a live connection and the hub has not said it is closing. Otherwise it reads what the holder knows of the hub: Unknown while it attaches or re-attaches, or while the hub has not reported the Machine; Stopped; or Unavailable. No row reads Online without a live attachment, and the holder notices a lost connection within 100 ms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Hub stopped     | A hub that says it is closing, or that an attachment finds closing, was asked to stop, by a person or by uninstall, or expired with nothing holding it. The holder starts no hub in its place: its rows read Stopped, the picker's status line says machine connections stopped and that choosing a Machine starts them, and Local remains available. The holder joins a hub somebody else starts, which it looks for once a second, and a selection, a person's act, starts one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Hub crashed     | A connection lost without `closing` is the owner's to re-attach, starting a hub when none runs. When the owner ends, or no hub could start, the rows read Unavailable and the picker's status line says machine connections are unavailable; the holder starts a hub again under the [retry policy](#carrying-a-machine), but none in place of a hub that answers it is stopping. A selection skips the pause                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Lasting failure | A failure that trying again cannot cure is not retried on a timer: a hub of another version that something still holds, an older hub whose sign-in question is open, another environment's hub, another user's endpoint, a hub [started as administrator](#administrator-and-standard-processes) that refuses this standard process, repeated or handshake protocol violations, or a data root that cannot be used. The rows read Unavailable with the error tone, the picker's status line says machine connections cannot start, and the selected row's details say why and what to do, naming the held version. The holder waits on that hub's process, or, when it cannot open the process, looks at the endpoint once a second, reading a missing name or a hub that names another process to `query` as a later hub, and attaches again once the hub is gone; a selection tries once more at once. An older hub that a sign-in question keeps is asked again every 2 seconds instead, since the question ends while that hub runs on, and is replaced once none is open; its details name that version and say to answer or cancel the sign-in question there. So is an older hub that another Session's remote nodes keep, replaced once that Session updates: the status line says that another Session still runs an older Orchbee and keeps the machine connections, and that machines connect by themselves once it updates, and the details name that Session, as the Session switcher shows it, and its version, and say that switching to it updates it; where the check named none, they say that switching to an older Session does, and where it named this TUI's own, that this Session still runs that version. A data root that cannot be used names no hub, so only a selection tries again |
| Exit            | Quitting asks the holder to stop and does not wait for it, so the terminal is restored at once. An attachment in progress ends at once and starts no hub; the holder's thread writes nothing to the terminal, holds nothing that keeps the process alive, and ends with the process                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Catalog         | The TUI rereads `machines.json` every second. When the revision it read differs from the hub's last `catalog` revision, the holder asks the hub to `reload`, once per revision, so a Machine saved, changed or removed while the TUI runs reaches the hub                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Re-attachment   | After `reattached` the view forgets every Machine state until the new hub reports it again; the rows read Unknown meanwhile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### Managing machines in the TUI

[Settings › Machines](#machines-in-settings) manages the saved machines; `Ctrl+b Shift+M` and the
action menu's `Machines…` open it. Its Add machine opens the [add form](#adding-a-machine) over the
page, which closes once the add is saved or given up and leaves the page on the machine it saved.

The action menu's `Browse machines` opens the machine picker on the same machines, each with its
state, and its own Add machine…. A machine's actions there rename, disable or enable and disconnect
it and forget its password, as the page does; removing one is left to the page, which ends this
Session's terminals on that machine first.
The page carries what the person asks to [discovery](#the-tui-as-a-hub-client) and the machines
store once per frame tick and never waits for the hub; a commit's catalog refreshes the list at once.

Disable saves the Machine disabled and then disconnects it, so nothing connects it again; a save
that fails leaves it as it was. Disconnect ends the link without asking, and the record stays.

Saved machines that need a login nobody is asked for are one notice on the status line that never
takes the keyboard: `devbox needs login · Ctrl+b Shift+M Machines`, or `3 machines need login` for
several, naming the key bound to Settings › Machines. Showing that page puts the notice away until
another machine needs a login.

### Login questions

The TUI asks a person exactly what `machine connect` asks on a console, from the same wording and
`ssh`'s prompt shown beside it, escaped and bounded. The episode's client-side rules are one model
in the workbench Client crate, apart from the overlay that draws it, so another interface reuses
them; the holder brings the hub's events and carries out the model's deliveries and dismissals on
threads of their own. A machine being added is named by the name its form will save, never by its
draft's id, which the person never sees.

| Rule         | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notice       | A `command` episode the hub offers shows first as a notice, never as the field, since the person may be typing in a Panel: the Machine and its target, how many commands wait to log in to it, that they fail without a login, and `Esc` Not now and `Enter` Log in. It is a capturing overlay, the one place where a background request takes the keyboard, so every other key and a paste are discarded rather than reaching a Panel or a field; `Enter`, `Esc` and its buttons act only once frames have shown the whole notice for one second in which no key or paste was discarded: every discarded key or paste, and a resize, starts that second again, so a person who is typing, for a Panel or for the question they expect, never accepts or declines it. `Enter` claims the login, and the login overlay opens with the question the hub then puts; `Esc` dismisses it, which fails every waiting command, closes the notice in every interface and mutes the Machine's command logins until the person selects it or every asking interface has closed. The count follows the hub's `waiters` |
| Kinds        | A password, a key passphrase and `other` ask for a secret. A new host shows its algorithm and fingerprint and asks for a typed `yes` before Trust and continue, and Orchbee then answers `yes` itself. The client reads the kind again against the Machine's target, so a question naming another host is `other` and a changed host key never offers trust                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Awaited only | Only the selection the person still waits on, or a `command` login the person accepted from its notice, may ask. A selection that ends any other way, such as by choosing another Machine or letting the picker go before the question came, abandons its login: the contract has no request that cancels a waiting `connect`, so its attempt runs on, and the login the hub claims for it at the first question is dismissed on arrival and never shown, as is a login of any Machine the person does not wait on; that Machine reads `needs-login`. A shown login is never replaced: while one overlay is open, another login is dismissed on arrival                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| On screen    | An answer can be given only once a frame has shown the whole question: Orchbee's asking sentence, `ssh`'s asking line for a question only `ssh` words, a new host's whole fingerprint, the field and the buttons. `ssh`'s lines are kept from the last one up, a `ssh: …` line marking the cut; a fingerprint wraps on lines of its own, never shortened, and widens the overlay where the terminal allows. A window that cannot hold all that shows the size notice instead: the overlay keeps every key, takes only Escape, and keeps the typed field, which shows again once the window grows. A resize counts the question unshown until the next frame shows it                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| The secret   | Typed and pasted characters go straight into the field's fixed buffer, which never grows and is shared, not copied, by every copy of the view. The overlay paints one mask glyph per character, except that a new host's field shows what was typed while it begins `yes`, ignoring case, and the field's debug form shows nothing. Enter moves the buffer to the delivery thread; Escape, the login's end, a dismissal and dropping it wipe it, and a resize or a lost focus keeps it. Enter on an empty password or passphrase sends nothing; another question may be answered empty. Keys that arrive after Enter do not join the answer. What else is wiped, and what is not, is in the [answer path](#answer-path)                                                                                                                                                                                                                                                                                                                                                                                     |

### Reconnecting

The surface comes back by itself once its Server connection ends. For up to 150 seconds
the TUI connects only, starting nothing, and opens the Workspace it showed once a Server serves the
Session again: the one a restart handed it to, or one someone started. The status line reads
Reconnecting… meanwhile. A Session the automatic update's idle move ended names the version it moved
to: a TUI whose update to that version is ready leaves for it as a click on Update does, and any
other starts the Session within 20 seconds. The TUI does the same once the Session's Server has been
gone for two seconds without a stop while its programs run on, as after a crash: that start adopts
them. It does so at most three times in ten minutes, since a Server that keeps ending is the person's
to start. A person's stop, or a start that failed, leaves the lost connection's status once the wait
ends; a selection the person makes ends it. Where
the TUI offers the [Session switcher](session-switcher.md#in-the-tui), a Session read as stopped
shows its stopped page instead, with no status, while the wait goes on beneath it.

## Automatic machine discovery

The running Windows, macOS or Linux TUI reconciles enabled profiles by ID, connection and Session; a connection
kind this build does not know is never reached, and the machine reads Unsupported. Corrupt catalog
input suspends all discovery without changing the current terminal surface. Renaming preserves
connection identity. Discovery creates no terminal, claims no control, changes no focus and starts
no Session.

### State words

A remote row shows one word, the hub's state of the Machine; every Orchbee interface uses the same
words, and the selected row adds its [details and action](#states-and-details).

`machine_status` in the workbench Client crate maps each hub state to its word and tone, and the crate's localization words them. When the hub's state of a Machine does not hold, as [row words](#the-tui-as-a-hub-client) set out, the row reads the holder's knowledge instead: Unknown, Stopped or Unavailable. A disabled record reads Disabled from the catalog, and a connection kind this build does not know reads Unsupported, without asking the hub; the CLI uses the same words.

### States and details

Beside its word, the selected row shows why the Machine is in its state and the one action that
helps; Enter or a click performs the action. `machine_status` in the workbench Client crate chooses
them from the hub's state and the facts its `machine` event carries, apart from drawing, and its
localization words them, so every interface says the same.

| State                                                     | Detail                                                                                                                                                                                                                                                                                     | Action                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `online`                                                  | The remote's Orchbee version                                                                                                                                                                                                                                                               | Open                                                           |
| `connecting`                                              | None                                                                                                                                                                                                                                                                                       | None                                                           |
| `installing`                                              | How many megabytes of the copy reached the remote, or that the release just installed is starting                                                                                                                                                                                          | None                                                           |
| `reconnecting`                                            | The cause, worded as for `offline`, or the lost link, and the time of the next attempt                                                                                                                                                                                                     | Retry now                                                      |
| `offline`                                                 | The cause: the host as the record names it could not be reached (timed out, refused, did not resolve, or no route), this computer has no OpenSSH and how to install it, `ssh` failed, the remote broke the protocol, or the remote Orchbee did not start; then when the last attempt ended | Retry, except without OpenSSH                                  |
| `unresponsive`                                            | The link is up but the remote does not answer                                                                                                                                                                                                                                              | Reconnect: end the link and connect                            |
| `disabled`                                                | None                                                                                                                                                                                                                                                                                       | Enable                                                         |
| `needs-login`, `login-failed`, `untrusted`, `key-changed` | As [login questions](#login-questions) explain them                                                                                                                                                                                                                                        | Log in, Log in again, Review and trust; none for a changed key |
| `not-installed`                                           | Orchbee is not on the remote; then why each way of the last install failed, if it did, and how to install it by hand; or the version and size this computer would [install](#installing-on-a-machine), or that it has none for that system and how to install it by hand                   | Install, while this computer has a release for it              |
| `unsupported`                                             | The remote's system and processor where known, and the systems Orchbee runs on; nothing for a connection kind                                                                                                                                                                              | None                                                           |
| `needs-update`                                            | The remote's Orchbee, with its version, or its running Session is too old; then as for `not-installed`, or else how to update it there                                                                                                                                                     | Update, while this computer has a release for it               |
| `local-needs-update`                                      | This computer's Orchbee is too old for the remote, and to update it here                                                                                                                                                                                                                   | None                                                           |
| `incompatible`                                            | The remote is an Orchbee of another environment                                                                                                                                                                                                                                            | None                                                           |
| A holder status                                           | Why no state of the hub's holds now                                                                                                                                                                                                                                                        | None                                                           |

The host shows a port only when the target names one, since the `ssh` configuration may name
another. Times are local hours and minutes; a system without a local clock shows none.

### Selection

The centered machine picker is a capturing overlay. Remote labels are data and cannot supply terminal control bytes.

Every close, mode, Agent-control and row target is recorded only in the candidate
frame's central hit map. The target carries the picker episode, mode, effective
Agent evaluation basis and ordered stable selections; the list scroll target also
carries the exact painted window. Only a successful terminal draw publishes that
map. Release and each bounded wheel step revalidate the source against live state;
a changed episode, query, filter, order or catalog fails closed, while copy, status,
theme and pointer-only refreshes do not change semantic authority. List wheel moves
only the viewport and never changes the selection; the next key returns the viewport
to the selection, and `Enter` accepts only a selection inside the painted viewport,
so an `Enter` after scrolling it away only reveals it. Escape preserves the current surface.

The picker owns keyboard and mouse input while open. Escape cancels; Enter and
click choose an exact painted identity. Resizing or catalog replacement invalidates
painted rows; pasted text and the remainder of a closing input packet cannot leak
into the underlying terminal. Each asynchronous attempt has an identity and a
cancellation owner; stale completion cannot switch the active machine.

## Cross-machine workspace navigation

The machine picker lists Machines alone, and the action menu's `Browse machines` opens it; the sidebar and [Search](native-action-menus.md#search) list the Workspaces and the Agents, and the Machines action opens Settings › Machines. The Workspaces follow this Session's last accepted canonical navigation; their rows carry the Session ID and a stable Workspace/context ID pair. Nullable Project membership is metadata, not part of selection identity, and labels and row positions never route a selection. Duplicate names are allowed, so same-named Workspaces show their names alone. Renaming, regrouping or reordering preserves selection identity; removal invalidates painted hits and cannot retarget a pending selection.

Context selection inside an explicitly opened picker uses a separately admitted native lane. The
candidate reads a
fresh snapshot and verifies the exact Session and context before any attachment.
This path never creates a terminal as a navigation side effect. A vanished/replaced target fails without selecting a fallback. An empty
context bootstraps Empty membership with no viewer or terminal; normal create
actions remain available after switching. The mailbox allocates a fresh generation
for empty and populated bootstrap alike. Startup reads canonical Workspace membership. Every
candidate supplies an explicit startup deadline.

Workspace activation from the sidebar never opens a picker. A selection episode
has its own generation and origin; connection progress and cancellation do not
depend on modal visibility. Activating a context on the current machine uses its
existing Session's [context selection](native-context-selection.md), preserving
per-location Tab/Panel memory and retained execution. While that Session is busy,
one bounded slot retains only the latest exact target, including a return to the
still-displayed source. Once accepted work settles, that last intent is admitted;
an idle exact-current activation has no effect. The waiting slot expires after
60 seconds. Escape or explicitly opening a picker discards unadmitted sidebar
work; an already accepted Session transition retains its existing settlement
contract. A direct failure uses a localized status notice, never an implicit picker.

Queued selection freezes endpoint and destination identity. A candidate replaces
the current surface only after the selected context is drawable; failure, timeout
and Escape keep the current surface, with no mutation replay. Local is retained
when switching away; replacing the same machine retires its previous surface
only after commit. A candidate derived from the current origin is a lane on the same
carrier with its own claim, so retiring the previous surface closes only that surface's
lanes and claim; the carrier and its Client identity continue under the installed surface.
Cached machine-only selection preserves its selected context, including empty workspaces
and unbound placeholders.

A targeted fresh lane for the same exact endpoint may inherit the bounded,
render-only text-image bank from that endpoint's active or cached surface before
the old surface is released. The candidate's fresh canonical Snapshot prunes the
bank by exact Session, context, Tab, Panel, Presentation and worker/terminal binding;
its own newer frame wins an identity collision. Geometry and any known HostEpoch
remain renderer gates. The handoff carries no attachment, selection, input,
controller, feedback or retained-context authority, and never crosses an endpoint
replacement.

## Cross-machine Agent navigation

The Agent list reads on-demand physical Agent observations of this Session. Each complete read joins a native Workbench snapshot to
bounded physical state batches at one Workbench/report revision. Missing,
unavailable or stale observations are distinct from a successful empty list.
Only observations with a reported Agent label become rows; primary and child
Presentations retain their own identity. Labels are sanitized display data.
Rows carry machine, Session, context, Tab, Panel, Presentation and complete physical
binding; no name or row number grants navigation authority.

Each source registers one shared-carrier invalidation stream
before its first read and waits for an accepted initial snapshot. A commit during a read schedules
another complete read. Gap/Disconnected retire even a completed old job before consuming results
and wait for a fresh subscription snapshot; a canonical source withdraws its observation there, and
coalesced reset/snapshot delivery still preserves retirement. Source identity includes the carrier,
not just the saved choice. Registration or read failure retries only while failed, starting at 500
milliseconds and doubling to at most 30 seconds; successful canonical checkpoints have no periodic
fallback. Agent Host process titles and requested external Git state have no notification source,
so those observations retain a two-second sampling cooldown and ten-second age from job completion.
A read is an optimistic multi-request round, so a commit landing inside one fails it without saying
anything about the facts: a sampling source keeps presenting its last complete checkpoint through
failed reads, Gap/Disconnected and carrier loss until that age passes. Workspaces answer a commit
with a canonical read alone; their Git read runs only when its cooldown ends or after a fresh
subscription snapshot. One Client's requests run in order on the carrier its terminals share, so
that cooldown stretches to three times a slow sampled read, capped at four seconds so that the next
read completes within the age. Completed reads
signal the UI wakeup; invalidations are consumed in the existing UI tick with at most the existing
50-millisecond input wait, without an extra forwarding thread. Attached-machine hints also expedite
Agent attention and Panel report reads. Hiding the last consumer cancels jobs and subscriptions;
removed/disabled/replaced sources discard their results. Only explicit activation opens a terminal.
The candidate revalidates the selected snapshot and physical checkpoint, starts
at the exact member, and checks the returned Host identity before taking control.
No terminal creation or unrelated attachment precedes that selection. Old
surfaces survive failure, cancellation and target replacement; commit still
requires drawable content. There is no replay of terminal input or mutations.

The native canonical Agent list retains unattached canonical sessions; cross-machine aggregation of those sessions is a separate capability.

## Agent metadata and navigation

The Agent list joins physical-state and Agent-report facts with independently
owned metadata only across overlapping stable reads: every batch has the same Workbench revision,
exact member/parent/terminal binding, and one revision for each read owner. Physical
and Agent-report reads share the report revision; metadata has its separate revision. After
all initial batches, metadata, report and physical fences confirm those versions.
Failure, missing members or a changed revision refuses the whole observation.
All reads share the existing deadline, row and serialized-state byte bounds.
Agent and authority facts guard effective metadata; display titles/providers/state
labels and tokens never replace the physical navigation target.

`Ctrl+b {` or `Ctrl+b }` requests the previous or next Agent; the configured
`previous_agent`/`next_agent` actions use the same projector over every Agent the active source
view admits. An eight-second intent
waits for bounded observations, wraps relative to the exact current member, chooses
last/first if it is absent, and excludes unavailable rows. Nothing shows while it waits, and keys
keep reaching the terminal; another choice cancels it. Empty lists, an intent that finds no Agent
within the eight seconds and a single already-focused target change nothing, as in the GUI. Either
way the Agent is chosen as its sidebar row is: it is revalidated on a lane of the current Session,
then reached by that Session's own navigation, with no new connection, and a failure preserves the
previous surface.

## Source-owned Agent views

Each Windows Session's Server owns one transient revisioned specification, which the
Workbench `agent-view` request reads, sets and clears; no shipped command sets it, and the
TUI projects it when present. The latest valid set replaces it; a clear
without a source removes it, and a source-qualified clear removes only an exact
match. Restart removes the override. Reads require read permission; changes
require navigation management. Invalid, denied or unavailable operations preserve
the previous specification. No mutation is automatically retried after handoff;
lost mutation replies report an unknown outcome. Read or pre-submission exchange
failures have a distinct `exchange-failed` receipt and never claim a Server refusal
or uncertain mutation. Plugin sources use `plugin:<id>` and
require an installed enabled plugin; the next read clears a view whose
plugin has been disabled or removed. Other source names are attribution, not an
authentication credential.

A row whose Agent is opening has status `opening`, which no filter value names; it ranks with working. Sort values compare without display sanitation; missing values sort last in either direction, and complete ties preserve canonical placement. Attention ranks Blocked, Error, Done, Working, Idle, Unknown. Sequence is an observation version, not a shared wall clock.

The active machine's stable source specification filters the merged list and
global Agent cycle; other machines' overrides do not stack. ID operands and
current-context values are qualified by that active machine. Workspace IDs are
native workspace identities (required for every terminal), Tab IDs are native
Tab identities, and pane IDs are exact Presentation identities, including child
Presentations. Placement order comes from the snapshot's ordered workspace, Tab
and pane placement. A missing context operand compares as missing, and two missing
operands compare as equal. Explicit source sorting applies, otherwise canonical placement order
applies.
The source specification is read before and fenced after physical checkpoints;
a changed or unavailable source never silently means an empty override.

Seen belongs to this Client. The first complete endpoint checkpoint is the seen
baseline; new/changed binding versions are unseen. Status always describes the
reported Agent fact, independently of seen. Existing native attention supplies exact binding/version acknowledgements
from visible terminal drawing or explicit focus. Listing, filtering and ordinary
read requests cannot acknowledge terminals. Endpoint replacement/restart and
physical rebinding cannot inherit another identity's acknowledgement; a terminal that moved to
another Host, whose versions go on, keeps its own.

Projection reuses unchanged source checkpoints and reconciles each attention
batch once. Private paint-version stamps are scoped to the current machine and
invalidated on Client handoff; a new Client cannot inherit an identical counter.
Hiding the last Agent read consumer releases cached rows/specifications; bounded binding-version
acknowledgements remain Client-owned, and removed/disabled sources are pruned.

## Ordinal Agent focus

Windows `[keys] focus_agent` accepts configured `1..9` digits or ranges, with
prefix/direct modifiers and explicit disabling. It is unbound by default. A
matched binding digit selects the corresponding zero-based entry in the same
active-source-filtered, stable merged list used by previous/next actions. The
first nine eligible Agent rows display those numbers; loading/unavailable/empty
placeholders never take an ordinal. The binding registry keeps the actual
configured triggers, including disabled bindings. Shifted digit symbols from
legacy terminals resolve the binding digit; an exact configured symbol binding
takes precedence over that compatibility path.

The existing eight-second intent waits for loading observations. Unknown active
sources remain explicit refusals; absent ordinals neither wrap nor clamp, and a
target already focused causes no attachment. Further input cancels the pending
intent. Once resolved, the selection freezes exact endpoint/member identity and
activates through the same current-Session or candidate path as cycle navigation.
No terminal acknowledgement follows from choosing or reading an ordinal.

## Main Agent sidebar

On Windows, the main sidebar joins the eligible Agent projection to
each exact Machine/Session/Context and renders Agents beneath their owning Workspace,
including the nonempty legacy Workspace. Labels never establish ownership. The active machine's source
view defines eligibility.
The first nine eligible entries retain their global filtered-list ordinals for
ordinal focus even when other parents are collapsed; the sidebar does not paint them.
The focused physical member is marked.
[Sidebar navigation](tui-shell-layout.md#sidebar-navigation-model) owns disclosure
and the shared tree window. The sidebar's Search and `Ctrl+b /` open
[Search](native-action-menus.md#search),
which lists the same Agents and Workspaces. Loading, unavailable, empty and no-match placeholders
never become nested Agent rows or navigation targets.
Sidebar rows are navigation entries: a left press
freezes their painted endpoint/member/physical identity, re-resolves eligibility,
and starts the existing revalidated drawable candidate. A current target is a
no-op. Changed, removed, disabled or unavailable identities never redirect to a
replacement row. Other buttons, modifiers, releases and drags cannot activate. A chosen Search
row for an Agent or a Workspace starts the same selection as a press on that sidebar row, whether
or not the sidebar shows the row, and goes nowhere once the row is gone.

A visible sidebar or an open Search is a read consumer.
Their shared collector
uses the existing endpoint, freshness, deadline, row/byte and cancellation bounds;
closing only Search leaves a visible sidebar current, while hiding the last
consumer releases source rows/specifications and cancels reads. Sidebar rendering,
scrolling and opening the list do not acknowledge terminal versions. Geometric
sidebar overlays suppress terminal-draw acknowledgements even when short height
has undocked a Wide Client's sidebar.

## Agent sidebar row model

An Agent row is one fixed line beside the vertical guide and status glyph: what names the Agent, or
its product alone, as
[Sidebar display identity](native-agent-navigation.md#sidebar-display-identity) defines, and at its
end what the person has every row show there. Parent Machine/Workspace text stays in the tree rather
than each Agent. Status color stays on the glyph. The current Agent's name is bold primary text and
its end secondary; every other row is muted text.

The eyes on an Agent's card and two menu rows choose how long the state has lasted and which Agent it
is; the TUI keeps the choice for the computer in
[its own record](../../../crates/local-runtime/README.md#what-the-sidebars-rows-show). No setting
changes an Agent row: the file has no Agent row keys, and a file that still sets
`appearance.sidebar.agents` receives an `unknown-key` diagnostic for the table, which is ignored.
Agent rows have no gap between them. The configuration snapshot still carries a fixed
`agentSidebarProfile` that the Client does not read. Paint geometry and input geometry share the
same resolved window; empty trailing space is a non-activating sidebar surface.

## Live terminal title observation model

An Agent row's identity title can come from the OSC title of the exact physical terminal.
The existing Host metadata event is the only title writer. The Worker on every platform
keeps a connection-owned, bounded projection keyed by the complete Host identity
and metadata revision, independent of Agent report sequence, view filters and
Client seen state. Closing the Host connection drops that projection; confirmed
physical disposal removes its entry. Missing observations remain unavailable,
while an observed null title means a confirmed clear. Neither case substitutes a
pane label or a custom `$terminal_title` token.

A read requests exact physical bindings on the existing owned observation lane. The Session checks membership and retained Worker, creation and Host generations before and after the Worker read, and the Worker reads without attaching a viewer, claiming input or resize, reading a terminal screen, starting a Host, or acknowledging a draw. Repeated exact physical identities across presentation aliases are read once and projected back to each independently fenced binding. Titles are sequential observations rather than an atomic snapshot of all Host terminals; the sidebar refreshes at the observation cadence and samples raw glyphs without promising every animation frame.

Newer metadata replaces the prior value; identical replay is a no-op; a decreasing revision, changed replay or reused terminal identity is invalid. The Client paints raw and stripped forms from that same observation. Stripping removes one Windows elevation prefix and at most one recognized leading activity glyph followed by whitespace, preserving Unicode text. Rules inspect the selected original form before display sanitization and grapheme truncation. Title-only changes may alter row height and cancel pending old scroll geometry, but do not change Agent attention or navigation identity.

No new public CLI command, persisted title registry, Host protocol, input authority, or independent terminal acknowledgement follows from these presentation tokens.

Agent rows retain a fixed leading state symbol independently of configured text tokens. `state_icon` remains accepted for configuration compatibility but cannot hide, duplicate, move or recolor that fixed status slot.

## Workspace sidebar model

The Windows main sidebar resolves workspace rows from exact Session/context identities, not display labels or Agent source-view filtering. The settings owner admits `appearance.sidebar.workspaces` rows and `row_gap`; `$custom` values come from the Workspace report owner. Styles and first-match text rules inspect original values before terminal sanitization. Nonempty configured rows retain their slots when values are missing or hidden; an empty configuration retains one identity row for navigation.

Workspace state aggregates complete physical Agent facts independently of seen, using the established attention/error/outcome/working/idle/unknown ordering: blocked, error, done, working, idle, unknown. `state_text` shows the most urgent state, and a folded Workspace's status line lists every Agent's state in that order. Without an observed Agent both stay empty; neither manufactures idle. A known Agent with insufficient state evidence is unknown. Source filters and custom display labels do not change this authority.
Git observations follow the Workspace's first terminal, the leading Panel primary
of its first Tab, on the selected Worker. Its directory is the latest OSC 7/9;9
report, otherwise the root process cwd, from the Server's existing periodic process
sampler. Without a sample the canonical Workspace directory applies. A `cd` into or
out of a checkout therefore reaches the sidebar without changing the canonical
directory. Shells that change location without reporting it, such as
PowerShell without a prompt that emits OSC 7 or 9;9, keep their launch directory.
Each Workspace reads separately because equal canonical directories may diverge.
`git_status` shows the nonzero counts of lines added and removed by uncommitted changes. Detached
and unborn branches, absent upstream, and nonrepositories remain explicit; a
nonrepository is an observation without branch facts, so earlier facts are not retained.
`location` shows the observed branch, even where it equals the Workspace name, otherwise the name of
the first terminal's recorded directory, else of the canonical Workspace folder; the Client's home
folder itself reads `~`.
Reads never fetch, change configuration, start a terminal or execute a plugin.
For a Client that shows them, the read also counts on the Workspace's machine the lines that the
uncommitted changes of its whole checkout add and remove: staged and unstaged changes to tracked
files against `HEAD`, and untracked files that are not ignored, whose lines count as added. A count
past its time or size bounds, a Worker that cannot count and any failure leave the counts absent,
never zero, and the branch facts stand. The counts arrive with the sampled reads, and nothing else
reads them. A Worker starts Git for them only when the checkout
[may have changed](../../orchbee-worker/README.md#workspace-git-status-reads), at most every four
seconds, so counts can trail an edit by that long, and by up to two minutes where the checkout cannot
be watched.

The Git read reuses the owned Windows discovery slot: checked start, poll,
cancel, five-second deadline, retained receipt and child/pipe settlement.
Server discovery exchanges use nonblocking queue admission and absolute-deadline
waits. Late checked discovery replies may be discarded without retiring a healthy
carrier; effectful operations retain required completion delivery. A timed-out
start is never resubmitted. Its known operation/job identity is cancelled once
through the same FIFO high lane without waiting; if admission or transport fails,
the Worker still owns the physical job and its five-second TTL. The Server does
not report that cleanup has been confirmed.
Literal Git arguments use command-local repository selection without trust
expansion. Session membership, directory and Worker generation are checked before
and after I/O. Branch text is control-free UTF-8 capped at 1024 bytes;
ahead/behind counts are uint32. Metadata reads retain their own revision and an empty final
fence; topology is rechecked before admitting a complete candidate.

Client presentation retains its last accepted Workspace checkpoint while a refresh is loading,
unavailable, expired or temporarily missing. Project disclosure, current identity and the manual
scroll window remain stable. A newer complete checkpoint replaces canonical membership; decreasing
Workbench or metadata revisions from the same Session cannot overwrite it. A partial Git failure
retains only the last result for the exact Workspace/context, directory ID, path, terminal directory
and Worker. An observed null branch confirms absence and clears the old branch; a changed directory
or Session never inherits it. A complete round that asked for Git and got none makes the retained
fact stale; a commit, a metadata-only read and a read that asked about other Workspaces say nothing
about Git and leave its freshness unchanged. The sidebar paints no marker for it.
A directory change moves the row once: its name and `location` line change together, to their final
value, and neither shows another directory's facts. The Client keeps the Session's last Git answer
for up to 64 directories, so a return to a known directory paints with the commit. For an unknown
directory the row keeps the name, location and counts it last settled on, an automatic name committed
with the directory included, and asks one read of that Workspace's Git ahead of the sampling cooldown,
once per Workspace and directory; the answer replaces all it kept. The wait lasts at most one second,
which covers a read of about 200 ms and one retry after a commit interrupted it, and a further
directory change does not restart it. At the bound, or after a complete round without an answer, a
withdrawn checkpoint or a rename, the row shows its real name and folder, and a late answer corrects
the line. A view that shows nothing from Git never waits. A kept answer is a presentation hint that
the next sampled round corrects; it grants nothing.
Endpoint replacement/removal invalidates its retained checkpoint;
hiding the last Workspace consumer releases it. No retained fact grants navigation or effect authority.

Agent and workspace observations share the bounded job lifecycle with separate job pools, cancellation and joined disposal. Pure metadata follows commit/expiry invalidations and the carrier progress deadline; external Host/Git sampling retains its ten-second freshness. Rendering performs no I/O. Workspaces and their expanded Agent children share one Client scroll window. Activation rechecks the exact machine/Session/context; labels cannot redirect it. Text tokens truncate to make room for icons and the Git line counts.

The Session publishes keys, notifications and both bounded canonical sidebar profiles as one candidate. Fatal source failure or a malformed private publication retains every prior Client setting; an invalid configured sidebar uses its safe default and warning in the atomic candidate.
