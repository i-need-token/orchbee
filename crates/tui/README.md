# Orchbee TUI

`orchbee-tui` is the platform-neutral part of the native Client's terminal interface: decoded host
input, terminal text projection and the line editor, terminal viewports and live views, the geometry
of the scrollbar, sidebar, and drawers, the presentation lifetime of TUI surfaces, the values that
the Client's views hold about Agents, machines, Workspaces, and the host terminal, the canonical
xterm palette, the host's clocks as the interface reads them, and the cell frames that a browser
host draws. The [Workbench Client](../../apps/orchbee/crates/workbench-client/README.md) composes
it with the native host.

It is admitted as one deliberately independent contract: this code builds for the browser target
`wasm32-unknown-unknown` as well as for the native hosts. It therefore performs no I/O, starts no
thread, and reads no clock or environment of its own; a caller passes in every host fact, and every
time or the clock that reads it.

## Public boundary

Each module is public by path, and its items keep the layer that the
[module layers](docs/module-layers.md) give them. Fixtures that the Workbench Client's tests build
on are gated by `cfg(test)` or the `test-support` feature, which only development dependencies
enable.

## Commands

```sh
cargo test -p orchbee-tui --locked
cargo clippy -p orchbee-tui --target wasm32-unknown-unknown --locked -- -D warnings
```

The [Rust lint](../../docs/RUST.md#platform-specific-code) runs the second command whenever this crate is
in its scope.
