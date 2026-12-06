# Orchbee client exchange

`orchbee-client-exchange` holds the Client's typed exchanges with its Session: the send-once
`Exchange` contract and, for each terminal, Workbench, and Agent exchange, the request it encodes,
the answer it accepts, and the receipt or failure that keeps non-submission, a known answer, and an
unknown outcome apart. The [local client](../../apps/orchbee/crates/local-client/README.md) runs
them over the native connection.

It is admitted as one deliberately independent contract: this code builds for the browser target
`wasm32-unknown-unknown` as well as for the native hosts, so a browser connection can run the same
exchanges. It therefore performs no I/O, starts no thread, and reads no clock or environment of its
own; an `Exchange` implementor brings the transport, the clock, and any cancellation.

## Public boundary

[`src/lib.rs`](src/lib.rs) exports the contract, and `Exchanges` offers every typed exchange over one
`Exchange`. The `agent`, `terminal`, and `workbench` modules are public by path and hold the
exchanges' receipts and failures. A typed exchange bounds its caller's deadline by the request
timeout and the connection's ceiling, never replays a request whose outcome is unknown, and retires
the connection after one unless the Server closed only that request.

The `time` module holds the instant that the browser members measure deadlines in: std's own on
native targets, and on the browser target one that the host places on its own clock.

The `test-support` feature exposes the exchanges that only the local client's transport fixtures
send, the no-deadline entry points those fixtures drive, and a deadline constructor for transport
tests. Only development dependencies enable it, so release builds never include it.

## Commands

```sh
cargo test -p orchbee-client-exchange --locked
cargo clippy -p orchbee-client-exchange --target wasm32-unknown-unknown --locked -- -D warnings
```

The [Rust lint](../../docs/RUST.md#platform-specific-code) runs the second command whenever this
crate is in its scope.
