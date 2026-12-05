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
```

The [Rust lint](../../../../docs/RUST.md#platform-specific-code) runs this command whenever this
crate is in its scope.
