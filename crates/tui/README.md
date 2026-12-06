# Orchbee TUI

`orchbee-tui` is the Client's terminal interface apart from its host: the Workbench Client's
composition that a host completes, its UI and the features it composes, the Workbench state it
projects, the connection worker and command mailbox behind it, decoded host input and its dispatch,
the shell step that each host's loop turns, terminal projection, copy mode and the line editor,
layout, the frame hit map and rendering, localized copy and themes, the host's clocks as the
interface reads them, the cell frames that a browser host draws, and that browser host, which runs
the interface over a page that plays its Session's Server. The
[Workbench Client](../../apps/orchbee/crates/workbench-client/README.md) is its native host: it
completes the composition and supplies the terminal, transport, lanes, and machine layer behind the
interface's
[host ports](../../apps/orchbee/crates/workbench-client/docs/module-layers.md#host-ports).

It is admitted as one deliberately independent contract: this code builds for the browser target
`wasm32-unknown-unknown` as well as for the native hosts. It therefore performs no I/O, starts no
thread, and reads no clock or environment of its own; a caller passes in every host fact, and every
time or the clock that reads it.

## Public boundary

Each module is public by path, and its items keep the layer that the
[module layers](docs/module-layers.md) give them. The [TUI components](docs/tui-components.md)
reference places the shared primitives and recurring compositions. Fixtures, and the scenario
bodies that the Workbench Client's tests run over its native composition, are gated by `cfg(test)`
or the `test-support` feature, which only development dependencies enable.

## Commands

```sh
cargo test -p orchbee-tui --locked
cargo clippy -p orchbee-tui --target wasm32-unknown-unknown --locked -- -D warnings
```

The [Rust lint](../../docs/RUST.md#platform-specific-code) runs the second command whenever this crate is
in its scope.
