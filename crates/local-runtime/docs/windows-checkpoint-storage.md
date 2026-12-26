# Windows checkpoint storage

## Scope and ownership

The private Windows session store transports opaque Workbench documents. The Server validates
their domain meaning and owns capture, restoration and scheduling. This contract implements the
accepted retention and recovery policy: keep three valid snapshots, fall back to a valid copy,
retain unreadable originals, and report an empty restoration when every copy is invalid. It does
not authorize starting beside an unknown or living Session owner. Windows crash admission remains
the local Session runtime's responsibility. macOS and Linux run the same store and records through the
[POSIX storage mapping](../README.md#private-storage-on-macos-and-linux), without the process registry.

The durable catalog and private frame each use their current version 1 shape; the Server owns the
bounded Workbench payload's version and its steps. Checkpoint payloads retain shared ratios and
optional Project organization with global Workspace/Directory identities. Catalog records require the exact PID/creation-FILETIME registry;
there is no older-activator fence or version-dependent recovery. The
[persisted data versions](../README.md#persisted-data-versions) rules govern versions: since the
first automatic-update release a format change adds a migration step that is never removed, while
the stored samples of each released format keep opening.

A stopped Session may use any fixed slot or exactly named owned corrupt archive as storage evidence.
Every fresh default or named activation publishes its current Active record before marker commitment,
Server spawn or storage effects. Unsupported/malformed records are `InvalidData` and remain intact;
they appear as `unreadable` in `session list`. Explicit
`session delete <name> --confirm` can remove them only under the existing idle-owner, endpoint,
private-path and storage-lock guards. The Server independently validates checkpoint contents.

## State and publication

The Session folder, `<data root>/sessions/<session>`, holds the store beside the Session's
`session.json`, and its exclusive `state.lock` remains the sole writer authority.
Three fixed slots are `checkpoint.json`, `checkpoint.previous-1.json` and
`checkpoint.previous-2.json`. Their names do not establish recency. A framed file contains the
five-byte magic consisting of `OBCK` followed by byte `1`, an eight-byte little-endian nonzero
generation, a 32-byte SHA-256 of the preceding magic/generation bytes followed by the payload,
and the unchanged payload bytes. The payload limit remains
2 MiB; the framing adds exactly 45 bytes. Unframed files are invalid; no generation-zero upgrade exists.
Each new frame advances from the greatest generation among completely admitted valid slots. A
generation read from an invalid digest or domain-invalid payload is diagnostic only and never
advances publication. With no valid slot, ordering restarts at one; a completely valid slot at
`u64::MAX` still exhausts the counter and refuses publication.

Loading admits every slot through the private regular-file boundary, bounds its bytes, checks
its framing/digest and asks the Server to validate the complete payload. Missing files are
distinct from invalid files. Permission, identity, reparse and filesystem errors fail admission;
they never become an empty workspace. Every payload validation failure, including an unsupported
version or old shape, invalidates that copy and uses ordinary fallback/empty restoration. Loading
keeps committed bytes unchanged; publication archives an invalid original before replacement.
Pending bytes are not a committed slot. The one exception comes before loading: after a
[fallback](../README.md#persisted-data-versions), the Server puts back each slot and kept output
file it cannot use from the copy a held version's upgrade backup keeps, so the Session opens as it
was before the failed version migrated it; a replaced slot is preserved as a corrupt original
first.

A payload the Server upgrades at load, before it serves anything, goes through
`SessionStore::publish_upgrade`: every existing slot is first copied byte for byte into this
product version's upgrade folder at its path relative to the data root, as a writer's opening
backs up a record, and only then is the upgraded payload published by the transitions below. A
copy that fails publishes nothing and leaves every slot as it was. Those copies are what a held
earlier version restores after a fallback, since that version cannot read the upgraded slot.

The newest valid generation wins. Conflicting payloads with the same generation are invalid;
identical duplicate copies do not invent a different generation. If invalid copies are present,
the result carries a recovery notice. If no valid copy remains, existing invalid or archived
originals require an explicit empty-restoration notice; complete absence means a new workspace.

Publication follows these transitions under the retained state lock:

| Transition        | Guard                                                                | Effect                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare           | Payload is validated and bounded; generation can advance             | Choose a missing slot, otherwise an invalid slot, otherwise the oldest valid slot. Write and flush one private pending file.                   |
| Preserve invalid  | Chosen existing slot is invalid                                      | Move its complete original file to a fresh private `checkpoint.corrupt-<UTC second>.raw` name; never overwrite or truncate the original bytes. |
| Commit            | Pending file is complete; any displaced invalid original is retained | Atomically replace the chosen slot. This replacement is the sole publication point.                                                            |
| Fail or interrupt | Commit has not occurred                                              | Keep the preceding valid slots. Any already moved invalid original remains retained. Discard uncommitted pending bytes on the next store open. |

A successful replacement retains at most three valid slots. Replacing the oldest valid slot
cannot destroy the newest preceding valid snapshot. Failure to preserve invalid bytes prevents
replacement. Generation exhaustion refuses publication and leaves data intact. An unchanged
newest framed payload needs no new publication; periodic sampling does not consume history with
identical copies.

Corrupt originals are user recovery data, outside the three-valid-copy budget. They stay in this
Session's folder, named `checkpoint.corrupt-YYYY-MM-DDTHH-MM-SSZ.raw` after the UTC second they were
preserved, with `-2`, `-3` and on when that name is taken. For a stopped named Session,
`orchbee session delete <name> --confirm` removes its owned corrupt raw archives with its other
owned checkpoint files. The default Session has no delete command; its raw archives remain until a
separately authorized repair removes them. They are not execution logs and must not be silently
garbage-collected. Deletion recognizes only the fixed store files and the exact owned corrupt-name
grammar; unknown files, linked entries and living owners retain the existing refusal boundary.

## Layouts folder from earlier builds

Earlier builds kept a private `layouts` folder beside the slots, one file per kept layout named
`YYYY-MM-DDTHH-MM-SSZ.json` after a UTC second (`-2`, `-3` and on when that name is taken), staged
through `layout.pending`. Nothing reads or writes it now, and start-up neither reads nor removes it.
Session delete removes the folder with the other owned checkpoint files; inside it, deletion
recognizes only those entry and pending names and refuses anything else.

## Kept terminal output

A private `terminal-output` folder beside the slots keeps terminal output for replay after a
restart. Each file is one opaque payload framed like a slot and named `<number>.bin` after a nonzero
sequence number the caller chooses, in decimal without leading zeros; the frame generation must
equal that number, so a renamed file is unreadable and reads as absent. A write flushes one private `output.pending` file
and atomically renames it to the entry name; a failed write leaves every kept file unchanged. The
store lists numbers, reads, writes and removes one file; the
[Server checkpoint contract](../../../apps/orchbee-server/docs/workbench-checkpoint.md#terminal-output-replay)
owns the payload, which numbers a checkpoint names and when files are removed. Session delete removes
the folder with the other owned checkpoint files; inside it, deletion recognizes only the entry and
pending names and refuses anything else.

## Binding record

`bindings.json` beside the slots keeps one opaque document of at most 1 MiB that a Server needs to
adopt running terminals it did not create. Only the holder of `state.lock` writes it: after the
caller's validation accepts the bytes, it flushes one private `bindings.pending` file and
atomically replaces the record, as `session.json` is replaced. A store open discards a leftover
pending file. The store also reads the record back bounded and removes it, and
`read_session_bindings` reads it through the private boundary without the store, for a process that
does not hold it, as `NamedSessionEntry::bindings` reads a listed Session's. Unlike the slots it keeps one copy and no frame: there is no fallback, corrupt
archive or backup restore, and a reader that cannot use it treats it as absent. The
[Server checkpoint contract](../../../apps/orchbee-server/docs/workbench-checkpoint.md#binding-record)
owns the document and when it is written and removed. Session delete removes it and its pending file
with the other owned checkpoint files.

The single-writer rule covers it. The model gives each take of `state.lock` its own writer and lets
only the take that holds the lock publish (`PublishBindings`); no writer of an earlier take replaces
the record once a later take published it (`BindingsCurrent`).

## Record of icon choices

`navigation-icons.json` beside the slots keeps one opaque document of at most 4 MiB: the icons a
person chose for the Session's Projects and Workspaces. Only the holder of `state.lock` writes it,
as it writes the binding record: after the caller's validation accepts the bytes, it flushes one
private `navigation-icons.pending` file and atomically replaces the record. A store open discards a
leftover pending file. The store reads the record back bounded, and nothing reads it without the
store. It keeps one copy and no frame, so there is no fallback, corrupt archive or backup restore.
The
[Server checkpoint contract](../../../apps/orchbee-server/docs/workbench-checkpoint.md#record-of-icon-choices)
owns the document, when it is written and what a record it cannot use means. Session delete removes
it and its pending file with the other owned checkpoint files.

It is no new kind of writer: it publishes under the same guard as the binding record, whose
single-writer property the model states, and the model does not name it.

## Restore notices

The Server publishes a bounded private restore notice before making its managed Client endpoint
ready. The notice is tied to the exact durable activation generation and contains only a closed
outcome, never payload bytes or localized prose. A normal restoration clears the current notice.
Client activation reads the matching notice through the existing private runtime owner.
Notice publication failure prevents endpoint readiness. Controlled restore-notice tests check publication failure, readiness, Client connection and stale-generation reads.

Headless `server start` renders a localized warning on stderr while preserving its existing success
document and exit code. The initial TUI displays the same warning through its existing notice
surface. Reattachment can display the notice for the same activation. Stale generations do not
warn a new boot. This provides visible recovery feedback without reading terminal screens or
adding an external notification destination.

## Evidence and limits

The storage model assumes current admitted storage and has no historical catalog or old-activator
states. Native tests prove current durable publication before storage, unsupported-record refusal
without mutation, unreadable listing and guarded explicit deletion. Server-load tests cover an
unsupported payload with a usable alternate slot and with no usable copy.

The storage model separates an abstract monotonic `publicationId` from the private frame generation.
The model uses `publicationId` only to distinguish each committed original across corruption and
archival; it is not serialized. The adapter maps that identity to the exact pinned slot bytes or
fresh raw archive name. Frame generation models only ordering among currently admitted valid slots,
including restart at one after all valid ordering evidence is lost. The model checks three slots,
invalid-original preservation, atomic commit and fallback; the Server's autosave model checks
final-stop ordering. Its `rotation` variant checks the slots under the full bounds without store
takes; its `single-writer` variant checks the binding record across two takes of the store lock
with one publication, since the record's rule does not depend on the slots and their product
would exceed the configuration deadline. Its adapter mapping treats a successful same-directory atomic replacement as
commit and claims process-crash recovery only after that result. Deterministic storage tests cover rejection of unframed bytes,
digest/format/domain rejection, ordering independent of filenames, generation conflicts,
preservation failure, pending interruption, exhaustion and unchanged publication. Native Windows
tests cover exclusive ownership, private paths, denied replacement and retained original bytes.

The adapter flushes the pending file before replacement but does not claim directory-entry
write-through. These checks do not prove storage hardware survives power loss, and a native machine
restart witness has not yet been run. Native process-crash/restart acceptance and visible notice
evidence are required separately. The Server's [Workbench checkpoint contract](../../../apps/orchbee-server/docs/workbench-checkpoint.md)
owns the payload, scheduling and exact physical-directory fences.
