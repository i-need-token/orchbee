# Desktop Data Root

## Authority and scope

This reference owns how Desktop resolves and prepares its data root and distribution-profile
isolation. The data root scopes Electron `userData`, the single-instance lock, the window-state and
notification-area records, and the root under which Desktop runs `orchbee`. The
[data root owner](../../../crates/local-runtime/README.md#data-root) defines the shared layout. This
reference does not define Session state, which the Server owns, migration between profiles or from
earlier locations, or automatic deletion.

## Resolution

| Distribution profile | Data root                       |
| -------------------- | ------------------------------- |
| Dev                  | `<home>/.ob-dev-<scope-digest>` |
| Test                 | `<home>/.ob-test-<home-digest>` |
| Release              | `<home>/.orchbee`               |

`ORCHBEE_HOME` in Main's environment replaces the profile's folder, as it does for the native
runtime. `<home>` is the variable the bundled Client reads, `USERPROFILE` on Windows and `HOME`
elsewhere, never Electron's home folder, which ignores `USERPROFILE`. Main admits both variables by
the Client's rule and keeps the drive letter as given; search for `data-root-home` before changing
either side. A missing value, or one the Client refuses, such as a relative path or, on Windows,
`\foo` without a drive, fails startup with a dialog that names the variable instead of falling back.
Desktop keeps its own files under `internal/`:

| Path                                  | Contents                                                        |
| ------------------------------------- | --------------------------------------------------------------- |
| `internal/desktop/`                   | Electron `userData`: browser storage, Chromium caches, and lock |
| `internal/state/desktop-window.json`  | Window bounds and state, created by the first save              |
| `internal/state/desktop-tray.json`    | Whether the one-time notification-area notice has been shown    |
| `internal/state/desktop-session.json` | The Session the window last showed, created by the first switch |
| `internal/state/desktop-update.json`  | The version whose window did not open, created by the first one |
| `internal/notified/`                  | The window's claims on Agent notifications, shared with the TUI |
| `internal/state/one-time-hints.json`  | Days of use and the hints shown once, shared with the TUI       |
| `internal/development-checkout.json`  | Development scope marker                                        |
| `internal/version.json`               | Layout record and the newest version that opened the root       |

Browser storage under `internal/desktop/` holds view state, such as the terminal the window last
focused in each Session, and the keyboard shortcut overrides. None of it is a stable contract: a release may reset or reshape it
without migration.

Main appends `started`, `startup-failed`, `renderer-gone` with Electron's reason
and whether the page was reloaded or the person asked, `renderer-crash-answered` with their choice,
diagnostic bundle outcomes, Window Update's `window-update-joinable`, `window-update-restarted`,
`window-update-host-replacement`, with the `terminals` left on a Host the newer version must replace
once the Session runs it, `window-update-host-replaced`, `window-update-terminals-kept` when the
person keeps those terminals, and `window-update-waiting` with its reason, `window-relaunch-started`, `window-relaunch-failed` and
`window-relaunch-gave-way`, the faults it contains without ending (`main-fault-contained` with the
kind, listener site, error class and a named error code for a listener throw, or a throw or
rejection nothing else handled, the window's `window-fault` with its site, and for
`uncaught-error` its `errorClass`: the constructor name of a built-in error class, `none` for an
error event without an error, `non-error`, or `other-error` for any other `Error` subclass,
`window-resize-loop` for a window whose layout kept changing itself, with how many `frames` gave the
browser's notice of it, in how many `milliseconds`, and the `part` of the window, `other` for one
without a name and `none` where nothing was found, and `window-faults-dropped` with a count,
`document-connection-failed`, `server-relay-ended` with reason `input-bound`, and
`server-relay-message-dropped` with its reason, once per connection, and a page message that does
not parse, `server-connection-request-dropped` once per window and
`background-status-message-dropped` once per document), and `exited` to the data root's
[daily diagnostic log](../../../crates/local-runtime/README.md#diagnostic-log), creating
`logs/` with its first record. It writes the natives' records with role `desktop-main` under their
retention, cap, and exclusive-open rules; its event names and text values are string literals in
the source. On macOS the open takes the file's exclusive `flock` lock through `O_EXLOCK`. Node cannot
take that lock on Linux, so Linux Main appends through `O_APPEND` without it: no record overwrites
another, and only records appended while Main reads the file's size can carry the day past its
limit. On both the open never follows a link, and Main writes only to a single-link regular file
and a folder private to the user.

Electron 45 ignores `--disk-cache-dir`, and moving `sessionData` would move browser storage with
the caches, so Chromium's caches stay in `internal/desktop/` rather than `internal/cache/`.

Dev resolves the canonical source-checkout root before hashing, whether launched live by
`pnpm desktop` or from `pnpm desktop:package:dev`. The scope digest is the first 16 lowercase
hexadecimal characters of SHA-256 over a version-tagged identity containing the platform-normalized
real path. The version tag keeps a future identity migration explicit without making process CWD or
a nested package path part of the identity. The live development launcher supplies the checkout
root explicitly; the packaged Dev descriptor records it and startup re-resolves the same canonical
path before accepting the scope.

Every development root contains one bounded scope marker,
`internal/development-checkout.json`, with the complete canonical checkout path and digest version. Startup accepts an existing root only when the marker agrees. A mismatch fails
closed instead of opening another checkout's state. A moved checkout receives a new root; the old
root remains untouched.

## Startup order and ownership

Desktop Main resolves the explicit distribution profile and prepares its data root before
requesting Electron's single-instance lock. Before it reads anything else in the root it reads
`internal/version.json`: a `layout` above 1, or a record it cannot read, stops startup with the
localized refusal in an error dialog, and nothing in the root is read, created, or logged. While
`internal/desktop/` is missing, Main then has its bundled Client create the data root, `internal/`,
and `internal/desktop/` by running `orchbee --create-window-folder`, so they follow the one rule
every Orchbee folder follows and the Session never meets a folder of Main's making that it would
refuse. Main creates none of the three itself, even when the Client fails or reports success while
`internal/desktop/` is still missing. A refusal stops startup with an error dialog that names the
folder and the rule it breaks in the words the TUI and CLI use; any other failure stops it with a
dialog saying the data folder could not be set up. When the
record is absent Main writes `{"layout":1,"newestVersion":"<version>"}`
exclusively; when its own version takes Semantic Versioning precedence over `newestVersion`, it
replaces the record with that entry raised and every other entry kept. The native writers apply
the same rules under the `data-root-version-record` contract. Live development accepts only the launcher-provided source root;
packaged applications accept only the strict descriptor inside `app.asar`, and process environment
cannot override that profile; `ORCHBEE_HOME` moves only the folder. Main sets Electron `userData` to `internal/desktop/` first, so one profile scope
controls both disk state and lock identity. The same checkout therefore admits one Dev instance,
while Dev, Test, Release, and different development checkouts may run concurrently.

The bundled Client is compiled with the profile's artifact stem and derives the same root, and an
inherited `ORCHBEE_HOME` names it for both, so Main passes its environment through unchanged on
every platform. Main creates no configuration file.

The folders Main creates later lie below the ones the Client created: on Windows they take the
access list their parent passes down, and on POSIX Main creates them with owner-only access. Main
never repairs the access of a folder or file it finds, and its own read of `internal/version.json`
does not judge access; the Client refuses an unsafe one, that record included, when the window
starts its Session, and the page shows that refusal. The renderer receives no data-root path,
enumeration, location override, or generic filesystem capability.

## Window state record

`internal/state/desktop-window.json` holds `version` 1, the normal bounds, the maximized state, and
an optional `extensions` object that a later release fills; Main keeps it unread and writes it back
unchanged. Main is the record's only writer, so loading an earlier `version` applies the steps in
`DESKTOP_WINDOW_STATE_STEPS`, of which none ships yet, and requires the result to pass the current
strict parser. Main then copies the original into
`internal/backups/<YYYY-MM-DD>-upgrade-<version>/internal/state/desktop-window.json`, flushed, and
atomically replaces the record before using it. The upgrade folders are shared with the native
writers, which keep the three newest and number a differing copy `-2`, `-3`; search for
`upgrade-backup-folders` before changing either side. A record whose `version` is newer, or earlier
and not migrated, backed up, and replaced, is never rewritten: the window opens at its default size,
and placement changes last only until Main exits. The first launch that finds such a record logs
`record-unusable` with record `desktop-window`, the problem `newer-format` or `not-updated`, and the
version, and shows the matching localized message once in an information dialog.

## Notification-area record

`internal/state/desktop-tray.json` holds `version` 1, `noticeShown`, and an optional `extensions`
object kept unread and written back unchanged. Windows Main writes it once, when the first notice
is shown, through the same flushed atomic replacement as the window state record. A missing,
unreadable, or malformed record shows the notice again; a newer `version` means a newer Orchbee
showed it, so the notice stays hidden and the record is never rewritten.

## Window Session record

`internal/state/desktop-session.json` holds `version` 1, `session`, the name of the Session the
window last showed, and an optional `extensions` object kept unread and written back unchanged.
Main writes it at every Session switch, through the same flushed atomic replacement as the window
state record, and the next start reads it, as
[Session switching](../README.md#session-switching) describes; a window started hidden for
automation does neither. A missing, unreadable, or malformed record names no Session, and a newer
`version` names none to this version and is never rewritten.

## Window update record

`internal/state/desktop-update.json` holds `version` 1, `failed`, the version whose window did not
open when Orchbee last switched to it, or null once one did, and an optional `extensions` object
kept unread and written back unchanged. Main reads it at every start and writes it, through the same
flushed atomic replacement as the window state record, only when that version changes. An opening
and a window's own switch leave that version to a press on Update, as [Opening with a version that
waits](../README.md#opening-with-a-version-that-waits) describes. A missing, unreadable, or
malformed record names none, and a newer `version` names none to this version and is never
rewritten.

Each record keeps a stored sample of its current format beside its reader's tests, named
`desktop-window-v1.json`, `desktop-tray-v1.json`, `desktop-session-v1.json`, or
`desktop-update-v1.json` in a `record-samples/` folder. The sample must keep opening through the
current reader, and a format change adds a migration step instead of editing the sample.

## Invariants

- Dev, Test, and Release roots are pairwise distinct.
- Packaged profile identity and data scope come only from the strict embedded descriptor;
  `ORCHBEE_HOME` changes only where the root lives.
- Equal canonical development checkout paths resolve to equal roots.
- An accepted development root marker names exactly the path used to derive its digest.
- Different paths may not share one accepted root, including after a truncated-digest collision.
- Changing or moving a checkout never deletes or migrates the prior root.
- Desktop never writes the top level of a data root; its files live under `internal/`.
- Desktop never replaces an existing `internal/version.json`.
