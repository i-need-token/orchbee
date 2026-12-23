# Machine Hub Client

Private Rust library holding the machine hub's one client owner and the local endpoints of saved
machines. The [machine hub](../../apps/orchbee/docs/machines.md#machine-hub) runs in the `orchbee`
application, as `orchbee --machine-hub`; this crate is how every other process reaches it.

## Consumers

- The `orchbee` application: the CLI's machine commands reach the hub through the owner, and the
  hub process, its askpass helpers and the link helper bind and connect through the endpoints.
- Its Workbench Client: the TUI's machine discovery and the Session carriers.
- The Server: a Session's remote nodes, through the `node` channels it opens as a hub client, and
  the `PortForward` of each remote port a person forwarded to this computer.
- The Desktop's page process: the `PageProxy` of each remote Machine its pages use, and a
  `MachinePort` for each debug connection a program on a Machine uses.

A shared crate holds them so that a process of another application, which may reach no crate of
this one ([Rust](../../docs/RUST.md#placement-and-workspace-ownership)), can attach too.

## Boundary

`HubClient` attaches to the hub of a `Target`: the data root it serves, the local Session the
client attaches for, and the program that starts a hub when none runs, which serves
`--machine-hub`; a Client names its own program. The owner keeps the attachment across the hub
going away, sends requests, takes events and notices, and opens, writes, ends and reads channels.
`end`, `running` and `present` end or observe a hub on purpose, `deliver` hands a login answer to
its question's own endpoint, and `read_holding_sessions` tells whether a local Session that lives
holds the hub, its Server not newer than the hub, or every live Session moved past it, as the hub
reads it for its lifetime. `carry` copies one open channel to and from a local stream, of which
`pair` makes two connected ends.

The endpoints are private named pipes on Windows and Unix sockets in this environment's socket
folder elsewhere. Every accepted or connected stream has proved its peer is this user before a byte
is read. The crate names, binds and connects endpoints only; each protocol belongs to its owner.

## Page proxy

`PageProxy` is the loopback SOCKS5 front of one remote Machine's web pages, which the page process
starts for each Machine its pages use and points those pages' proxy at, so a page's whole traffic,
outside addresses included, leaves from the Machine, and nothing falls back to this computer.

- It listens on 127.0.0.1 at a port the system picks and serves CONNECT without authentication;
  any other method, command or address type gets the SOCKS5 refusal for it. Each CONNECT opens one
  `tcp` channel, and a name goes to the Machine unresolved: nothing resolves on this computer.
- On Linux it admits a connection only when `loopback_peer` of the local runtime finds a process of
  this user at its other end, as `/proc/self/net/tcp` and `tcp6` show, and closes any other before
  reading a byte. On Windows and macOS it admits every loopback connection without a peer lookup,
  as a forwarded port of VS Code's does: the listener takes loopback connections alone, at a port
  the system picks, and runs only while its Machine has pages.
- A page has 10 seconds for its handshake, a CONNECT waits up to 25 seconds for the Machine, which
  stays within the 30 seconds Chromium allows, and the reply codes follow the refusal, though
  Chromium reads every refusal alike. The front serves at most 192 connections at once, the
  Machine's bound of `tcp` channels.
- Each direction ends on its own. Once the page's side ended, the channel is cancelled when the
  far end stays silent for 5 seconds; `stop` ends every connection and waits up to 2 seconds.
- Chromium reads every refusal alike, so `unsupported()` tells the owner what no page can: the last
  CONNECT that reached the Machine was reset `unsupported`, as by a helper of an earlier release
  without `tcp`. A CONNECT the Machine accepts or refuses itself clears it.
- Nothing it writes names a destination, a port or a byte.

## Port forward

`PortForward` is a port of this computer whose connections reach a port of one remote Machine, for
the system browser and any other program here.

- It listens on the same port number as the Machine's, or on the next one nothing here serves when
  that is taken, on 127.0.0.1 and, where this computer has IPv6, on `::1`, so `localhost` names the
  forward whichever address a program tries first. Ports below 1024 fall back above 8000, as 80 to 8080. A port counts as taken when a program accepts on it at either address, because Windows and
  macOS let a loopback listener take the connections of one that listens on every address.
- Each connection opens one `tcp` channel to `localhost` of the Machine, which resolves it itself.
  A connection is admitted, counted and ended as the page proxy's are.
- The listener does not depend on the Machine's link: while the Machine is away each connection is
  closed at once, and connections are carried again once it is back. A forward connects no Machine
  that a person disconnected.
- Nothing it writes names a port or a byte.

## Machine port

`MachinePort` is a port of a remote Machine's 127.0.0.1 whose connections reach one port of this
computer's, which a program in that Machine's terminal uses as its own loopback. It is one
[`listen` channel](../../schemas/machine/README.md#listen-channel), and an `inbound` channel for each
connection made to it.

- `open` returns at once. `state()` reads `Opening` until the Machine answers, within 10 seconds,
  then `Open` with the port the Machine's system picked, and `Ended` once the Machine opened none or
  the port went, as it does with the Machine's link; the owner's callback follows each change. An
  ended port is not opened again, since a program holds its number.
- Anything on that Machine that can open a loopback connection reaches the port, so the service
  behind it authenticates its callers itself, as the debug connection's token does.
- `stop` closes the port and every connection it carries, and returns once they are gone here;
  dropping it closes them without waiting.
- Nothing it writes names a port or a byte.

## Contract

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
