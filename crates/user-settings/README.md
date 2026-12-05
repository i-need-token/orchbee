# User Settings

`orchbee-user-settings` is the user settings model: the registry that declares every `config.toml`
key and the reference file derived from it, the common values that both Clients present, the key,
notification, sidebar, and terminal color settings with their profiles, the bounded diagnostics of
their admission, the shells a new launch profile can start, the user path grammars that path
settings and operands follow, the Session name grammar that a Session's folder and a saved
machine's Session follow, the name of a remote node, the local date and minute a computer's time
zone gives an instant, and the literal POSIX command line that Settings shows an Agent's command in.
The [local runtime](../local-runtime/README.md) reads and edits the files, converts the instants,
and re-exports these items unchanged; its [user settings](../local-runtime/README.md#user-settings)
section describes the files, the keys, and their compatibility.

It is admitted as one deliberately independent contract: the terminal interface's browser build
reads the same model, so this crate builds for `wasm32-unknown-unknown` as well as for the native
hosts. It therefore performs no I/O and reads no clock or environment; a caller passes in the
environment and current directory that path resolution needs.

## Public boundary

Each module is public by path. Items that only the local runtime's reader, editor, and snapshot
use, such as `DiagnosticsCollector` and the lenient parsers, are public for that reader and are not
an application API; so are `session_name::valid`, which the local runtime's Session records check
their folder names with, and `node_name::is_identity`, which its records check their identities
with.

## User path operands

`UserPathOperand::parse` admits bounded drive-absolute, home-relative or current-directory-relative syntax without reading process context or probing the filesystem. The opaque operand preserves its spelling; `resolve` uses only the final execution owner's supplied environment or current directory. Absolute literals need neither capability. Invalid required home values never fall through to a lower-priority home source. `normalize_user_path` remains the combined entry point for callers that already own execution context. Applications own grammar completion, routing and the point at which resolution is permitted.

The portable grammar preserves Windows verbatim drive prefixes, including their implicit root. Resolution joins an ordinary relative operand to the supplied context before lexical reconstruction: a slash within an existing verbatim context component stays part of that component during parent traversal. Home suffixes append one component at a time. These rules preserve existing Windows admission and normalization on every host; they do not resolve or probe a Windows path on Unix.

`normalize_posix_user_path` is the POSIX grammar with the same signature and errors: an absolute path as written, `~` or `~/...` under a nonempty absolute `HOME`, or a path relative to the supplied current directory, resolved lexically like a shell's logical `cd`. `~name` is an ordinary relative name, and a drive or `\` spelling is `Input`. It runs on every host, reads no process context and never probes the filesystem. The settings reader's POSIX path keys, the macOS TUI's typed folders and the macOS CLI's Worktree path operands use it. `UserPathGrammar` names either grammar as data.

## Commands

```sh
cargo test -p orchbee-user-settings --locked
cargo clippy -p orchbee-user-settings --target wasm32-unknown-unknown --locked -- -D warnings
```

The [Rust lint](../../docs/RUST.md#platform-specific-code) runs the second command whenever this
crate is in its scope.
