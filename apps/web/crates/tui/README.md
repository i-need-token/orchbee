# Web TUI

`web-tui` is the WebAssembly module of the Orchbee terminal interface that the
[web application](../../README.md) loads: a page sizes the interface and draws the frames it
returns, whose cells carry the color, style, and width codes of the
[terminal frame protocol](../../../../schemas/terminal/references/protocol.md). It is the web
application's [wasm seam crate](../../../../docs/RUST.md#placement-and-workspace-ownership): the
application's build consumes the module, no Cargo package depends on it, and on every target other
than `wasm32-unknown-unknown` it builds an empty library.

## Public boundary

The JavaScript classes `Tui` and `TuiFrame`, with the TypeScript declarations that wasm-bindgen
generates for them; the Rust documentation comments carry over to those declarations.

## Commands

```sh
cargo clippy -p web-tui --target wasm32-unknown-unknown --locked -- -D warnings
node apps/web/crates/tui/scripts/build-module.mjs
```

The build needs the wasm-bindgen version that `Cargo.lock` resolves, which `mise.toml` pins and the
CI job downloads by its digest; a change to one changes all three, and `mise install` then installs
it. The build writes the module and its bindings to `target/web-tui/` and fails when the module,
compressed with Brotli, exceeds the budget that the script declares. The
[Rust lint](../../../../docs/RUST.md#platform-specific-code) runs the first command whenever this
crate is in its scope, and the `wasm` job of [CI](../../../../docs/VERIFICATION.md#ci-contract)
runs the second.
