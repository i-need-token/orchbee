# Release Records

Private, experimental Rust library for the closed JSON records of Orchbee's native release
distribution and the names one release passes to another. The Client's install and update owners, the local runtime's store reader, which
Session start uses, and the Windows launcher read the same grammar from here, so the store pointer
has one parser.

## Contract

- `parse_object`, `closed_object` and `check_extensions` read one strict JSON object: no repeated
  member at any depth, at most 32 nested arrays and objects, a closed member set, and an optional
  `extensions` object as the only open slot. Callers own every value rule.
- `valid_version` admits a SemVer 2.0.0 version of at most 64 bytes without build metadata, which
  is also a safe store directory name; `lowercase_sha256` admits a digest in 64 lowercase
  hexadecimal digits.
- `Pointer` is the store's `active.json`: format `1`, the `active` entry, the optional `previous`
  rollback target, and `extensions`, which every rewrite keeps. Its `noPath` member is `true` after an install with `--no-path`, and `Pointer::no_path` reads only that value; its `stem` member names the environment stem of the builds whose store it is, which every completion records and `Pointer::stem` reads as text only. Bytes that are not such a record
  parse to `None`, which means no active version.
- `Opening` is the pointer's `extensions.opening` member, `{ "version", "installed" }`: the version
  an [opening of
  Orchbee](../../apps/orchbee/docs/windows-cli-configuration.md#opening-orchbee-with-a-ready-version)
  last set out to install by itself, and whether it did. A member of any other shape reads as absent.
- `Fallback` is the pointer's `extensions.fallback` member: the held versions, at most eight, and
  the `Move` that made an entry active, with `back`, `restore` and the bounded Client and Session
  windows. Every object is closed and every value bounded; a member of any other shape reads as
  absent. `counting_move` returns the move only while its entry is the active one. This crate owns
  the format alone; the local runtime's
  [release store](../local-runtime/README.md#fallback-after-a-failed-move) owns its transitions.
- `client_failure_helper` names the previous version's Client that records a failed start or join
  of a store Client, and that version, from that Client's path and the pointer read again, only while the failed
  version is active through a counting move whose `back` is true. The Windows launcher and a macOS or
  Linux TUI that no launcher started share it; the npm launcher keeps its own copy of the rule.
- `Pointer::counts_client_failure` is whether the store counts a failed start or join of a
  version's Client at a given time: that version is active through a counting move whose `back` is
  true, and the move's Client window has not opened yet or is open and not full.
  `client_failure_counts` asks it for a store Client's path, so a relaunch returns to the version a
  failed Client replaced only while the store counts the failure; the store's recorder counts with
  the same check, and the npm launcher keeps its own copy.
- `CrossBuildName` is a name one release passes to another, such as a hidden helper, a launcher
  switch or the relaunch protocol's variable, in its current and its earlier spelling. `is`
  accepts either; `for_release` gives the one a release reads: the earlier spelling for
  0.1.0-beta.1 through 0.1.0-beta.24, which know only that one, and the current one for any other
  version.

The record layouts are owned by
[Release distribution](../../proposals/platform/release-distribution.md#runtime-store). This crate
reads no file, takes no lock and starts no process.

`fixtures/pointers.json` holds store pointer samples, each with the active version it names, or
`null`, the versions a well-formed fallback record holds, and what an opening installed, where the
sample records it. The format has readers in JavaScript too: the npm launcher and Desktop's window
pointer check the same samples, so a rule change edits the samples and every reader with them.

## Verification

Run from the repository root:

```sh
cargo clippy -p orchbee-release-records --all-targets --locked -- -D warnings
cargo test -p orchbee-release-records --locked
cargo test -p orchbee --bins --locked update::tests
```

The Client's release feed suite exercises manifest, signature and pointer admission through these
functions.
