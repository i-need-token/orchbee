# Machine Protocol Rust Binding

## Scope

`orchbee-machine-protocol` is the Rust binding of the two machine connections that follow an `OBHS`
answer: `machine-link`, from the remote-machine hub to the remote helper, and `machine-hub`, from a
client to the hub. The language-neutral contract and its fixtures live under
[`schemas/machine`](../../schemas/machine/README.md), which is the authority for every byte, member,
bound, and rule. The crate owns the `OBMX` frame codec, the JSON payload rules, the closed typed
records of both connections, the answer delivery record `OBMA`, and one end's channel state
machine: channel ids, credit, the request and `ping` ledgers, the receiver's verdicts, and the fair
sender.

The crate performs no I/O, starts no thread, and keeps no clock. It does not open a carrier or an
endpoint, start `ssh`, run the `OBHS` exchange, time out a peer, decide hub policy, relay between
connections, hold or copy a login answer, or localize an outcome. It builds for every platform the
workspace targets.

## Public API

| API                                                               | Contract                                                                                                                                                                                                                                |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Frame`, `FrameKind`, `decode_frame`, `FrameDecoder`              | Build a frame only within its kind's channel and length rules; decode one complete frame, or feed partial input and get each frame once its last byte arrives. A `FrameError` closes the connection through `Connection::frame_failed`. |
| `Record<P>::decode`, `Record<P>::encode`                          | Decode one frame's record for the sending role without connection state, refusing it at the `encoding` or `record` layer; encode with compact JSON, refusing a payload above 65,536 bytes.                                              |
| `Gates`, `Record<P>::decode_gated`                                | The capability-gated records a connection admits, from the capabilities its `OBHS` answer lists; without a gate its records decode as a build without that capability reads them.                                                       |
| `link`, `hub`                                                     | Each connection's typed channels, outcomes, requests, replies, events, and wire values; growable names decode their fallback, and constructors enforce cross-member rules.                                                              |
| `Connection<P>`                                                   | One end of a connection: `initiator`, `acceptor` (a link acceptor queues its `facts` first), `set_gates` before the first frame, `receive` with a `Receipt` of `accepted`, `discarded`, or `reply`, or the `Violation` that closes it.  |
| `Connection::open` … `Connection::bye`                            | The send side: every call checks the same rules the peer enforces and returns a `SendError` instead of queueing a frame the peer would refuse.                                                                                          |
| `Connection::unsupported`                                         | Answers a received request of a known type with `unsupported`, for an end that does not serve that request yet; it settles the request like a reply.                                                                                    |
| `Connection::take`                                                | The consumer's report of taken bytes; `credit` follows at 131,072 taken bytes, and a responder holds it until it sends `accept`.                                                                                                        |
| `Connection::widen`                                               | Widens one receiving channel's window beyond the initial 262,144 bytes, at most to 4,194,304, counting the bytes still to be regranted.                                                                                                 |
| `MachineEvent::without_install`, `ConnectResult::without_install` | The records as a client without capability `install` reads them, for an end that serves both.                                                                                                                                           |
| `MachineEvent::without_follow`                                    | The event as a client without capability `follow` reads it.                                                                                                                                                                             |
| `Connection::poll_transmit`                                       | The next frame to write: other frames first, with state events replaced in place by subject, then one `data` frame per ready channel per round, `end` and `close` behind their data, and `bye` last.                                    |
| `Connection::queued_frames`, `Connection::queued_bytes`           | What waits to be written: the frames other than `data` and `bye`, and one channel's committed `data` bytes, so a carrier can bound what a slow writer leaves queued.                                                                    |
| `Violation`, `Verdict`                                            | The fixture vocabulary for a receiver's outcome; after a violation the connection sends only `bye` with reason `violation`.                                                                                                             |
| `INITIAL_CREDIT`, `MAXIMUM_CREDIT`, and the other bounds          | The contract's numeric bounds, for carriers and tests that size buffers by them.                                                                                                                                                        |
| `Extensions`                                                      | The open `extensions` member, shared with `orchbee-connection-handshake`.                                                                                                                                                               |
| `encode_answer`, `decode_answer_header`, `wipe`                   | Write an `OBMA` record into a buffer the caller sized, read a header for the expected token with a full-length comparison, and zero a buffer that held an answer; the caller owns every answer byte and wipes it.                       |

The JSON payload rules reuse `parse_strict_object` from `orchbee-connection-handshake` and add the
encoding-layer refusal of `null` and of any number that is not a non-negative integer outside the
top-level `extensions` member.

## Maintenance

- Add contract cases to [`schemas/machine/v1/fixtures/`](../../schemas/machine/v1/fixtures/) rather
  than Rust-only cases. Rules that need thousands of frames or two connected ends stay in
  `tests/exercise.rs`: the flood, half-close, cancel, and relay exercises, the 257th `open`, the
  route reply bound, event coalescing, and a widened window.
- A capability-gated part decodes only with its gate, so the sealed baseline fixtures keep reading
  it as unknown. Its cases go into the capability's own fixture files, which `tests/conformance.rs`
  decodes with that gate.
- Change the records and the contract together; the fixtures freeze the bytes of both connections.
- `cargo test -p orchbee-machine-protocol` runs every fixture and the two-ended exercise.
