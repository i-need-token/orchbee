# Machine Hub Client

Private Rust library holding the machine hub's one client owner and the local endpoints of saved
machines. The [machine hub](../../apps/orchbee/docs/machines.md#machine-hub) runs in the `orchbee`
application, as `orchbee --machine-hub`; this crate is how every other process reaches it.

## Consumers

- The `orchbee` application: the CLI's machine commands reach the hub through the owner, and the
  hub process, its askpass helpers and the link helper bind and connect through the endpoints.
- Its Workbench Client: the TUI's machine discovery and the Session carriers.
- The Server: a Session's remote nodes, through the `node` channels it opens as a hub client.

A shared crate holds them so that a process of another application, which may reach no crate of
this one ([Rust](../../docs/RUST.md#placement-and-workspace-ownership)), can attach too.

## Boundary

`HubClient` attaches to the hub of a `Target`: the data root it serves, the local Session the
client attaches for, and the program that starts a hub when none runs, which serves
`--machine-hub`; a Client names its own program. The owner keeps the attachment across the hub
going away, sends requests, takes events and notices, and opens, writes, ends and reads channels.
`end`, `running` and `present` end or observe a hub on purpose, `deliver` hands a login answer to
its question's own endpoint, and `read_sessions` tells whether a local Session lives, as the hub
reads it for its lifetime. `carry` copies one open channel to and from a local stream, of which
`pair` makes two connected ends, and `nodes` tells whether this build's hub carries `node`
channels, which the release environment's capabilities withhold.

The endpoints are private named pipes on Windows and Unix sockets in this environment's socket
folder elsewhere. Every accepted or connected stream has proved its peer is this user before a byte
is read. The crate names, binds and connects endpoints only; each protocol belongs to its owner.

[Client owner](../../apps/orchbee/docs/machines.md#client-owner) owns the rules, and the contract in
[`schemas/machine`](../../schemas/machine/README.md) owns every byte. The crate depends on the
handshake, local IPC, local runtime and machine protocol crates, and never on an application.

## Verification

Run from the repository root:

```sh
cargo test -p orchbee-machine-hub-client --all-targets --locked
cargo clippy -p orchbee-machine-hub-client --all-targets --locked -- -D warnings
```

The process cases in `apps/orchbee/tests/cli_windows_machine_hub.rs` run the owner against a real
hub.
