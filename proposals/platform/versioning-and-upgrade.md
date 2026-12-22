# Versioning and Upgrade

| Field             | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Status            | Accepted by the product owner on 2026-11-07 in ORC-384; ORC-393 settled the P0 details on 2026-11-08. Windows first; macOS and Linux adopt the same rules with ORC-328.                                                                                                                                                                                                                                                                                                                                            |
| Owner             | Maintainers of `crates/local-runtime`, `apps/orchbee`, `apps/orchbee-server`, `apps/orchbee-worker`, `apps/terminal-host`, and `apps/desktop`, with the owner of each contract in [Connections](#connections)                                                                                                                                                                                                                                                                                                      |
| Current authority | [Data boundaries](../../docs/ARCHITECTURE.md#data-boundaries), the [connection contract](../../schemas/connection/README.md), the [terminal version policy](../../schemas/terminal/docs/version-history.md), the [development cohort contract](../../crates/local-runtime/README.md#development-cohort-contract), [Windows release installation](../../apps/orchbee/docs/windows-cli-configuration.md#windows-release-installation), and [native runtime status](../../apps/orchbee/docs/native-runtime-status.md) |
| Exit condition    | Delete this proposal once P0, P1, and P2 ship and their rules live in the owning standards and package references. P3 has its own proposal, [Host handover](host-handover.md).                                                                                                                                                                                                                                                                                                                                     |

## Outcomes

- An upgrade never interrupts running terminals or Agents.
  [Automatic updates](automatic-updates.md#outcomes) rank this above every other outcome.
- An update replaces only the components it changed: a Client-only change needs only a Client
  reopen.
- Versions coexist: a CLI and Desktop of different versions share one Session. A machine the
  Session borrows runs the Session's own release, and the older side updates
  ([Sessions and Machines](sessions-and-machines.md#versions)).
- An upgrade that skips releases inside the [compatibility window](#compatibility-window) behaves
  exactly like one from the release before.
- One explicit rule decides whether a restart is needed, including after changes that no code
  anticipated.

Everything a person can lose — shells, Agents, builds, screens, and history — lives in the Terminal
Host, and so will the Worker's background programs once B1 of
[Host handover](host-handover.md#background-programs-the-worker-runs) moves them there. Every other
process may be replaced at any time. A Host is never restarted; it is replaced only by moving each
of its terminals to a newer Host through [Host handover](host-handover.md), which stops no program.

## Version kinds

| Kind                                     | Example                                        | Used by                                               | Changes when                                                                  |
| ---------------------------------------- | ---------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Product version                          | `1.4.2`                                        | People, the release feed, and bug reports             | Every release                                                                 |
| Protocol generation and capability names | Terminal generation 1 with `clear` and `reset` | Each connection's [handshake](#handshake)             | The generation only on an incompatible change; a name with each added feature |
| Handover format version                  | Host handover format `1`                       | [Host handover](host-handover.md#the-terminal-record) | The terminal record's format changes                                          |
| Data format version                      | Session checkpoint format `2`                  | Reading and writing persisted data                    | A persisted format changes (ORCL-29)                                          |

Only the product version is shown to people. Build identity — the source commit and the
installation's cohort digest — serves diagnostics and integrity; only
[exact pairs](#what-stays-exact) compare it.

## Connections

| Connection                                       | Contracts                                                              | Today                                                   | Target                                                                                            |
| ------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Client ↔ Server                                  | OBHS, then OBLC, OBWP, OBCS, OBAP                                      | OBLC `ClientHello` admits only an equal cohort identity | Negotiated in the [handshake](#handshake)                                                         |
| Terminal frames, Host → Worker → Server → Client | OBTF, OBPB, OBRW, OBKG                                                 | Exact `0.1.0`                                           | A generation per format, negotiated per attachment                                                |
| Worker ↔ Terminal Host                           | OBHS, then OBTP                                                        | OBTP `Hello` with exact `0.1.0`                         | Negotiated; the first released generation stays through 1.x                                       |
| Agent hook → Server                              | Rich observation envelope, correlation hint, and private APC           | Closed `version: 1`; older Capsules stay installed      | [Agent hook deliveries](#agent-hook-deliveries)                                                   |
| Server ↔ local Worker                            | OBLW, OBCN                                                             | Exact cohort identity                                   | [Exact](#what-stays-exact)                                                                        |
| Desktop Main ↔ bundled Client                    | OBWP relayed over stdio                                                | One package                                             | [Exact](#what-stays-exact)                                                                        |
| Saved machine, local Client → remote Orchbee     | `machine-link` helper, a hub Session stream, and routed command packet | Equal product version, protocols, and cohort            | [Saved machines](#saved-machines)                                                                 |
| Server ↔ remote Worker                           | OBCN                                                                   | Equal product version; managed machines follow          | Same release; the older side updates ([Sessions and Machines](sessions-and-machines.md#versions)) |
| Release feed → `orchbee update`                  | Release manifest                                                       | Closed, unsigned `schemaVersion: 1`; never published    | [Release manifest](#release-manifest)                                                             |
| Client → runtime store                           | Store layout, active version, and Server start                         | Built on Windows: the store's active version starts     | [Shared runtime store](#shared-runtime-store)                                                     |
| Persisted data                                   | Session catalogs, checkpoints, configuration, and plugin registrations | No migration step yet                                   | [Persisted data](#persisted-data)                                                                 |

## Handshake

Every negotiated connection starts with one offer from the initiator and one answer or rejection
from the acceptor, before any other record, and keeps the result for its lifetime. The generation
and capability names cover every record family the connection carries.

| Connection kind | Initiator → endpoint              | After the answer                                                                                                                                                      |
| --------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client-server` | Client → Server's Client endpoint | OBLC drops its cohort fields: kind 1 enters the Client phase and kind 2 accepts it, or kinds 4/5 run a Session stop. [`query`](#control-requests) replaces kinds 6/7. |
| `worker-host`   | Worker → Host's broker endpoint   | OBTP `Hello` keeps its session limits; its protocol field carries the generation, and its feature list stays empty.                                                   |

The permanent handshake frame `OBHS` carries the offer, answer, rejection, and
[control requests](#control-requests): four ASCII bytes `OBHS`, a big-endian `u32` payload length
from 1 to 1,048,576, and that many bytes holding one UTF-8 JSON object.

- Every message is a closed object with a `type` member. An unknown or duplicate member, or a value
  out of bounds, is malformed. The optional `extensions` object is the only open slot: its member
  names follow the capability-name grammar, and a receiver ignores names it does not know.
- `generations` is `{lowest, highest}`, with 1 ≤ `lowest` ≤ `highest` ≤ 65,535.
- `capabilities` lists at most 256 distinct names in bytewise order, each 1–64 bytes of `a`–`z`,
  `0`–`9`, and `-`.
- `productVersion` is 1–64 printable ASCII bytes, for status and the
  [restart decision](#restart-decision).
- `build` is `{commit, cohort}`, both optional: the 40-hex source commit that release packaging
  passes as `ORCHBEE_SOURCE_COMMIT`, and the 64-hex cohort identity. Host sends no cohort.
- `environment` is the compiled identity from [What stays exact](#what-stays-exact): 1–64 bytes of
  `a`–`z`, `0`–`9`, and `-`, compared bytewise.
- `fingerprint` is 64 lowercase hex digits, present exactly when `environment` is not `orchbee`.

ORC-393 phase A resolved the byte-level details this section leaves open by taking the smallest,
strictest reading; the [connection contract](../../schemas/connection/README.md) states them
normatively:

- The payload is one RFC 8259 object with optional surrounding whitespace; a byte order mark or a
  second value is malformed. Duplicate members are malformed at every depth, including inside
  `extensions` values, and arrays and objects nest at most 32 deep.
- Integer members use plain integer tokens: `1.0`, `1e0`, and `-0` are malformed. Numbers must be
  finite binary64 values, and a lone surrogate escape is malformed.
- `null` is malformed for every member, and absent optional members are omitted. `extensions`
  appears only on the message object, and an empty `extensions` equals an absent one.
- `capabilities` must arrive in strictly ascending bytewise order; a receiver never sorts.
  "Printable ASCII" in `productVersion` excludes the space (0x21–0x7E).
- An initiator frame whose `type` is a name but no known message type is a request of an unknown
  type: it needs a valid `environment`, its other members are unread, and it passes the request
  checks before getting `unsupported`. A known type sent in the wrong direction is malformed.
- Outside `orchbee`, equal fingerprints whose ranges share no generation are a
  `fingerprint-mismatch`; the answer selects the highest common generation in every environment.
- A request is checked only for environment and then for a free control slot, rejected with
  `capacity`; draining and stopping processes still answer it.
- `query-result` lists 1 to 258 processes. `pid` is 1 to 4,294,967,295 and `terminals` 0 to
  4,294,967,295. Each process lists at most 64 connections in strictly ascending `kind` order,
  `capabilities` appears exactly in the answering process's entries, and `restartKeepsTerminals`
  appears exactly when the first process is a Server. `drain-result` uses the query's state names.
- A reader reports a foreign protocol at the first byte that differs from `OBHS`, and refuses an
  out-of-bounds length before reading the payload. An initiator also closes on a reply that pairs
  with neither its offer nor its request.

| Message     | Sent by   | Members besides `type` and `extensions`                                                                              |
| ----------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| `offer`     | Initiator | `connection`, `generations`, `capabilities`, `productVersion`, `build`, `environment`, and `fingerprint`             |
| `answer`    | Acceptor  | `generation`, the highest in both ranges; `capabilities`, the names both sides listed; `productVersion`; and `build` |
| `rejection` | Acceptor  | `reason`, plus the acceptor's `generations`, `productVersion`, and `environment`                                     |

The acceptor runs these checks in order and rejects at the first failure:

| Check                                                                              | Rejection                |
| ---------------------------------------------------------------------------------- | ------------------------ |
| The frame decodes as an offer or a control request                                 | `malformed`              |
| `connection` is the endpoint's kind                                                | `connection-unsupported` |
| `environment` equals the acceptor's                                                | `environment-mismatch`   |
| In `orchbee`, the initiator's highest generation is at least the acceptor's lowest | `initiator-too-old`      |
| In `orchbee`, the initiator's lowest generation is at most the acceptor's highest  | `initiator-too-new`      |
| In any other environment, the [fingerprints](#development-builds) are equal        | `fingerprint-mismatch`   |
| A connection slot is free                                                          | `capacity`               |
| The acceptor is neither draining nor stopping                                      | `stopping`               |

- A candidate that sends no complete frame within 2 seconds is closed after a best-effort `timeout`
  rejection. A receiver reads an unknown `reason` as `unknown`.
- The initiator closes a connection whose answer selects a generation outside its range or lists a
  name it did not offer. A reply that does not start with `OBHS` comes from a peer that predates the
  handshake; the initiator reports that peer as the older side, without a version.
- The rejection's product version and range suffice for a message such as "Desktop 1.2 is too old
  for the running Session 1.6; update Desktop"; [Status and diagnostics](#status-and-diagnostics)
  lists the messages.
- The environment check is the connection-level check that
  [environment isolation](environment-isolation.md#out-of-scope) assigns here; it backs up the
  separate names each environment already uses.
- Records after the answer carry the negotiated generation in their existing version field: the
  OBLC, OBWP, OBCS, and OBAP frame versions, and the OBTP envelope major with minor and patch zero.
  Generation 1 replaces OBTP `0.1.0`. A record with any other version is malformed.
- Each frame format carries its own generation in its major byte, with minor zero; generation 1
  replaces `0.1.0`. A generation 1 attachment carries no format list, which means generation 1 of
  every format. The release that first adds a format generation adds the capability
  `frame-generations` to both negotiated connections: the Client then lists the range it decodes
  for each format, Server forwards the list unchanged, and Worker has the Host produce the highest
  common generation or converts one the Host produces; otherwise the attachment is rejected with
  `format-unsupported`, naming the format. Inside the [window](#compatibility-window) every
  Client–Host pair attaches: a release that changes a format keeps the older generation in the Host,
  in the Client, or as a Worker conversion.
- From the first automatic-update release, `OBHS` and its messages never change except by new
  members of `extensions`.

## Generation registry

`schemas/connection` becomes the language-neutral authority for `OBHS` and its valid, boundary, and
invalid fixtures, and holds the one declaration of generation numbers. Its `v1/connections.json`
lists, for each negotiated connection (`client-server`, `worker-host`), frame format (`obtf`,
`obpb`, `obrw`, `obkg`), and unnegotiated delivery (`agent-hook`, `machine-route`), the supported
generation range and the capability names with the release that added each, plus each negotiated
connection's [fingerprint inputs](#development-builds). Each generation that a later one superseded
also names the release that superseded it and that release's date, which start its
[window](#compatibility-window).

- Every contract starts at generation 1 with no capability names. Only negotiated connections
  carry capability names, as `{name, addedIn}` entries; a frame format or a delivery gains features
  through its connection's names or its `extensions`.
- `crates/connection-handshake` is the Rust binding and the Host's `src/handshake` the Zig binding.
  Their constants, and those of the TypeScript frame decoders, mirror the registry under a
  conformance check, as `schemas/terminal/v1/constants.json` works today.
- Each contract's version history records what a generation changed and links to the registry
  instead of declaring numbers.

## What stays exact

- Server ↔ local Worker keeps OBLW admission on the cohort identity, which serves as its build
  identity; its `IncompatibleCohort` rejection becomes `BuildMismatch`. Each pair comes from one
  installation and starts and restarts together, so it keeps no generation range, and OBLW and OBCN
  never freeze. A [Server handoff](../../apps/orchbee-worker/docs/windows-server-handoff.md) that
  keeps its Worker is therefore valid only between identical builds.
- Desktop Main ↔ bundled Client is exact by construction: Main starts only the `orchbee` executable
  bundled or staged with it, which verifies its own `cohort.json`. No check is added on stdio, and
  the relay may change freely. Desktop reaches the Server through that Client's `server connect`,
  which runs the Client ↔ Server handshake.
- Every connection requires one environment. Negotiated connections check it in the handshake, each
  exact pair shares one build and so one environment, and an Agent hook reaches only the endpoint
  its terminal's Session exported.
- The environment is the build's compiled identity. `crates/local-runtime` derives it on every
  platform the way Windows does today: `ORCHBEE_ARTIFACT_STEM`, otherwise
  `ob-test-<checkout digest>`. Host receives it as the `environment` build option from staging,
  packaging, and the test gate, and a Host built without it matches no peer. On macOS and Linux,
  development staging passes its `ob-dev-` identity while file, socket, and directory names stay
  `orchbee` until ORC-328, so there the check alone keeps a development Client out of a release
  Session.
- Known fields stay strictly parsed; out-of-bound or malformed values are rejected. Unknown content
  is accepted only in declared extension slots.
- `cohort.json` keeps its pre-start digest check as the installation's integrity manifest and plays
  no part in connection admission.

## Control requests

From the first automatic-update release, every version sends and answers three requests with
unchanged meaning, and from P1b a fourth, `handover`, which an older Server answers `unsupported`.
They belong to the permanent handshake layer and need no common generation, so a newer side can
always inspect and stop an older one.

- A request is the only `OBHS` frame its connection sends, in place of an offer, and carries the
  requester's `environment`. The acceptor checks user and environment as for an offer, replies once,
  and closes. An unknown request type gets `unsupported`, carrying the requested type.
- Server answers on its Client endpoint, on every platform, for itself, its Worker, and its Hosts.
  Each Host answers on its broker endpoint beside its single Worker session, with at most four
  control connections at a time; an offer while a Worker session is active is rejected with
  `capacity`.
- `query` replaces the OBLC metadata request (P0 delivered it as the
  [process query](../../crates/local-client-protocol/README.md#process-query)).
  Session stop stays an OBLC request after the handshake; without a common generation, a newer side
  ends an older Session with `exit` to its Server and then to each Host (P1).
- Request types, reply members, and their meanings freeze with `OBHS`; later facts go into
  `extensions`.

| Request    | Reply                                                                                             | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `query`    | `query-result`                                                                                    | Changes nothing. `processes` lists the answering process first, then for a Server its Worker and up to 256 connected Hosts. Each entry has `role` (`server`, `worker`, or `terminal-host`, read as `unknown` otherwise), `productVersion`, `build`, `environment`, `pid`, `state` (`ready`, `draining`, or `stopping`, read as `unknown` otherwise), `terminals`, and `connections`: each connection or delivery kind the process takes part in, with its `generations`, plus `capabilities` in the answering process's entry. A Server adds `restartKeepsTerminals`, true once it answers `handover`; from then its `extensions` list each connected Client's version and `client-server` range and the count of running background programs. |
| `drain`    | `drain-result` with `state`                                                                       | Idempotent; stops accepting new work while existing work continues. A drained Server rejects offers with `stopping`, accepts no new intents, finishes in-flight operations, and drains its Worker. A drained Host accepts no new terminals and exits after its last terminal closes.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `exit`     | `exit-result`                                                                                     | Settles in-flight work, replies, and ends the process. A Server ends itself and its Worker and never asks a Host to end or a terminal to be disposed; once its Worker is gone it records the generation as `exited` in the Session record, so the next activation counts no crash. A Host ends its terminals, so it receives `exit` only after the person confirms ending them.                                                                                                                                                                                                                                                                                                                                                                |
| `handover` | `handover-result` with `state` (`prepared`, `committed`, `aborted`, or `refused` with a `reason`) | Server only. Carries `step` (`prepare`, `commit`, or `abort`) and the ticket of the successor recorded in the Session record. `prepare` releases the Session store and the Worker as [Server and Worker restart](#server-and-worker-restart) describes and starts a thirty-second lease; `abort`, the lease, or the successor's end takes them back; `commit` ends the Server once the Session record names its successor. An unknown step or a ticket that is not recorded is `refused`.                                                                                                                                                                                                                                                      |

## Message evolution

P0 adopts these rules in every negotiated contract; they bind from the first automatic-update
release.

1. A new feature adds a capability name, not a generation. A peer without it loses only that
   feature, never the connection: a Client shows the actions that need it as unavailable.
2. A released message never changes a field's meaning or encoding and never loses a field; a change
   adds a message or a capability. New fields go only into declared extension slots. If an older
   peer that ignores a field could report false success, use a new message or capability instead.
3. An enum that may grow declares its fallback: an older peer maps an unknown value to unknown or
   refuses only that request.
4. An unknown request gets an `unsupported` reply and an unknown event is ignored; the connection
   stays.
5. Once a generation appears in a release, its fixtures freeze. Tests never change an older
   generation's expected bytes to admit a new change.

These mechanisms enforce the rules:

- Unnegotiated messages — `OBHS`, [Agent hook deliveries](#agent-hook-deliveries), the routed
  [machine packet](#saved-machines), and the [release manifest](#release-manifest) — are closed
  objects whose only open slot is `extensions`, because their receiver cannot first announce what
  it understands.
- Negotiated record families keep closed decoders and gain a field, message, or enum value only
  under a capability name, which a sender uses only when the answer lists it. For them the
  capability is the extension slot of rule 2.
- A growable enum names its fallback value in its schema, and decoders map unknown values to it.
- Each negotiated record family defines one `unsupported` reply to an unknown request kind and
  ignores unknown event kinds; OBTP keeps its optional flag for this.
- The first automatic-update release records the SHA-256 of each released generation's fixtures in
  the [registry](#generation-registry), and a gate check fails when one changes.

## Compatibility window

Until the first automatic-update release ([automatic updates](automatic-updates.md) slice 1),
every negotiated connection stays at generation 1 and changes shape in place, as
[Data boundaries](../../docs/ARCHITECTURE.md#data-boundaries) states; no generation is advanced or
dropped.

From that release, compatibility counts time, not releases (decided 2026-11-15):

- A superseded generation stays supported for at least 90 days after the release that superseded it
  ships, however many releases come in between; a later release may then drop it. An upgrade that
  skips releases inside the window behaves exactly like one from the release before.
- A change uses a new capability name whenever one can express it. A generation advances only as a
  last resort, and the change that advances it also advances the frame versions that carry it, with
  their fixtures: for `client-server` the OBLC, OBWP, OBCS, and OBAP frame versions; for
  `worker-host` the OBTP major in the Rust, Zig, and TypeScript bindings and `constants.json`, the
  versioned fixtures, and the other generation that `other-generation-conformance.json` names.
- `worker-host` changes only by addition, through capabilities the Host advertises, because a Host
  can run for weeks. Advancing its generation needs its own decision, and the superseded generation
  then stays supported in every later 1.x release.
- A security fix may end any generation before its window closes; a process left without a common
  generation then reaches the `required` [tier](#restart-decision).
- Outside the window an update waits for the idle move instead of interrupting anything, as
  [automatic updates](automatic-updates.md#compatibility-counts-time) describes.

The [generation registry](#generation-registry) lists each contract's supported generations, and
the [release gate](automatic-updates.md#the-release-gate) proves the window before every Publish.

## Agent hook deliveries

- The rich envelope's `version`, its observation's `version`, and the correlation hint's `version`
  carry one generation, declared as `agent-hook` in the registry.
- Server accepts any generation inside its window and answers with that generation's ACK, whose
  bytes never change: generation 1 answers `{"accepted":true,"version":1}` and LF. For any other
  generation it closes without an ACK, and the hook exits silently and successfully.
- The envelope and the hint gain an optional `extensions` object; their other members stay closed.
- The private APC prefix `orchbee.agent.v1;` is a permanent channel name, not a generation. Host
  forwards the payload unread, so only Server judges a hook's generation.
- Before any delivery the hook compares its Capsule's owner record with the inherited
  `ORCHBEE_ENVIRONMENT` and stays silent for another environment, as
  [environment isolation](environment-isolation.md#agent-integrations) describes; the check changes
  no generation.

## Saved machines

- A hub Session stream carries an ordinary Client ↔ Server connection, so the remote Session admits
  the local Client through the handshake.
- The hub's `machine-link` offer to the remote helper is admitted through the same handshake; one
  side too old reads as the Machine's `needs-update` or `local-needs-update` state. A release build
  compares no product version, protocol version, or cohort otherwise across machines; a development
  or test build also requires a machine's release to be its own, as
  [installing on a machine](../../apps/orchbee/docs/machines.md#versions) states under
  [decision 7](sessions-and-machines.md#versions).
- The remote helper is `--machine-link`, with no other argument. Its grammar never changes; a
  change adds a new helper name.
- The routed command packet and its reply drop `cohort`; their `version` is their generation,
  declared as `machine-route`, and each gains an optional `extensions` object. The remote CLI parses
  the routed arguments under its own grammar and reports usage errors as usual.

## Release manifest

The current
[release manifest](../../apps/orchbee/docs/windows-cli-configuration.md#windows-release-installation)
is closed, unsigned JSON with `schemaVersion: 1`. No updater that reads it was ever released: the
repository has no release tag, GitHub Release, or public feed. P0 therefore replaces it with version
2 outright and deletes the version 1 reader, without a bridge release; every released
`orchbee update` reads version 2 and its later additions.

- Each version and platform has one manifest, `release.json`, with a detached signature document,
  `release.json.sig`, beside it in the signed release directory that the release `.zip` carries.
  The default feed is the channel's signed
  [feed document](release-distribution.md#release-feed) under orchbee.com, which names that `.zip`
  on GitHub Releases by size and SHA-256; GitHub Releases keeps every release.
  `ORCHBEE_UPDATE_FEED` overrides the feed location, and both signatures are required either way.
- The updater reads at most 1 MiB of manifest and 4 KiB of signature document, verifies the
  signature over the exact bytes before parsing, and checks product, platform, and channel. It then
  downloads every file and verifies its size and SHA-256 before it publishes the version directory.
  These bounds never shrink.
- Installation requires `cohort.json` and every file it names, and installs every listed file; the
  fixed file list of version 1 goes away.
- The reader and the verification compile on every platform. Install effects stay Windows-only
  until ORC-328 and ORC-381 add macOS and Linux; ORC-397 decides where release data lives.

| Member          | Content                                                                                                                                                                                                                                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` | `2`                                                                                                                                                                                                                                                                                                                                     |
| `product`       | `orchbee`                                                                                                                                                                                                                                                                                                                               |
| `channel`       | 1–32 bytes of `a`–`z`, `0`–`9`, and `-`                                                                                                                                                                                                                                                                                                 |
| `platform`      | `windows-x86_64`, `macos-aarch64`, `macos-x86_64`, `linux-x86_64`, or another 1–32 bytes of `a`–`z`, `0`–`9`, `_`, and `-`; an updater accepts only its own                                                                                                                                                                             |
| `version`       | The product version, SemVer 2.0.0 without build metadata                                                                                                                                                                                                                                                                                |
| `buildId`       | As in version 1                                                                                                                                                                                                                                                                                                                         |
| `files`         | Up to 4,096 `{path, url, sha256, size}` entries within the version 1 bounds                                                                                                                                                                                                                                                             |
| `components`    | Entries for `client`, `server`, `worker`, `terminal-host`, and `agent-observation-capsule`, each with `id`, `version`, `files` (paths listed in `files`), `connections` (each kind with its `generations`), and optional `securityFloor` and `recommendedFloor`. An updater skips an unknown `id`, and a missing entry imposes nothing. |
| `extensions`    | The only open slot, in the manifest and in each component                                                                                                                                                                                                                                                                               |

| Signature element  | Decision                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Algorithm          | Ed25519 as defined in RFC 8032                                                                                                                                                                                                                                                                                                                                                |
| Signed bytes       | UTF-8 `orchbee-release-manifest-v2`, LF, then the exact manifest bytes                                                                                                                                                                                                                                                                                                        |
| Signature document | Closed JSON with 1–4 `signatures`, each `{keyId, algorithm: "ed25519", signature}`, and optional `extensions`. `signature` is base64 of 64 bytes; `keyId` is the first 16 hex digits of SHA-256 over the 32-byte public key. One entry from a compiled key that verifies suffices; other entries are skipped.                                                                 |
| Public keys        | A constant table of `keyId` and public key compiled into `orchbee update`; tests use a separate test key and never the release table                                                                                                                                                                                                                                          |
| Private key        | Generated and held by the product owner outside the repository. The release workflow reads it from the GitHub Actions secret `ORCHBEE_RELEASE_SIGNING_KEY`, PKCS #8 PEM, in a protected environment, and signs with Node's built-in `crypto.sign`.                                                                                                                            |
| Rotation           | A release adds the next public key to the table; later manifests carry signatures from both keys until the old key retires, and then a release removes the old public key. An updater that trusts only a retired key needs a manual reinstall, so a key retires no sooner than a year after its successor ships unless it is compromised, which stops its signatures at once. |
| Verifier           | `ed25519-dalek` with default features off, subject to dependency admission                                                                                                                                                                                                                                                                                                    |

`securityFloor` is the lowest version of the component that may keep running. `recommendedFloor` is
the lowest version that gains nothing from a restart; release tooling proposes the release in which
the component last changed. A person sets both when publishing, so the decision never depends on
code predicting future changes. An absent floor imposes nothing.

## Restart decision

The newer side decides; an older process only answers `query` and obeys `drain` and `exit`.
`orchbee update` queries every running Session of its environment, and a newly opened TUI or
Desktop queries its Session. Each gives every Server, Worker, and Host older than the
[active version](#shared-runtime-store) one tier, from the generation ranges and floors in the
active version's manifest, so every evaluator reaches the same tier:

| Tier          | Condition, first match                                                                                                        | Shown as                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `required`    | No common generation with the active version's Client (for Server) or Worker (for a Host), or a version below `securityFloor` | For Server and Worker, the Update control as below; for a Host, the confirmation of a [Host replacement](#required-host-replacement) |
| `recommended` | For Server and Worker, any older version; for a Host, a version below `recommendedFloor`                                      | The [Update control](automatic-updates.md#the-update-control), whose click restarts Server and Worker from P1b                       |
| `none`        | Otherwise, which only a Host reaches                                                                                          | Nothing                                                                                                                              |

- Server and Worker share one tier, the higher of their two. A Host below its `recommendedFloor`
  raises that shared tier to at least `recommended`, because only Restart Session moves new
  terminals to a newer Host; the Host itself is never restarted for `recommended`, since under the
  new Worker it drains.
- Restart Session in TUI and Desktop, and the `server restart` command, replace only Server and
  Worker through [Server and Worker restart](#server-and-worker-restart); terminals and Agents
  continue.
- The only confirmation is a Host replacement. It names the effect, such as "These 3 terminals
  restart; supported Agents resume", lists the terminals, and defaults to No; declining keeps the
  older Host running and the tier visible. From H4 of [Host handover](host-handover.md#phases) it
  lists only the terminals that cannot move. A Server and Worker restart whose new Worker would share
  no generation with a running Host is that Host's replacement, and declining it keeps the old
  Server and Worker as well.
- A running TUI or Desktop older than the active version shows the Update control, whatever its
  Client floors say, and switches only when the person clicks it, as
  [automatic updates](automatic-updates.md#what-a-click-does) describes.
- Decided by the owner on 2026-11-25: a TUI or Desktop that joins a Session whose Server runs an
  older version than its own moves the Session onto its own version by itself, without asking:
  on Windows and macOS it runs its own `server restart`, whatever the tier, since the tier reads the
  active version, which a macOS application copied from the disk image may still be installing.
  A Session too old to join is restarted the same way before its refusal shows. Only when the move
  cannot happen, because a background program runs, a connected Client is too old to reconnect, a
  Host must be replaced, or the restart fails, does the Update control offer it, with the reason
  in a notice; a click tries again, and a Host replacement still asks first. Desktop copy never
  names a command.
- `update` text and `orchbee.update` JSON, under [CLI output](../../docs/cli/output.md), list each
  older running process with its tier. `update` itself never restarts or stops a process.

## Component upgrade

| Component                         | After a newer version installs                                                                                                                                                                                                                  | The person sees                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| CLI command                       | The next invocation runs it                                                                                                                                                                                                                     | Nothing                                             |
| TUI                               | Keeps running and shows the [Update control](automatic-updates.md#the-update-control); a click relaunches it on the newer version in the same console and Session                                                                               | One click; terminals continue                       |
| Desktop                           | Its newer version installs beside it; a click relaunches it through the [window launcher](automatic-updates.md#how-the-window-updates); the Session is untouched                                                                                | One click; terminals continue                       |
| Server and Worker                 | Keep running while compatible; a newer TUI or Desktop that joins restarts them onto its own version, and Restart Session replaces them                                                                                                          | A few seconds of "reconnecting"; terminals continue |
| Terminal Host                     | Never restarted; from H4 of [Host handover](host-handover.md#phases) each terminal moves to the newest Host, and the old Host exits; see [Host lifetime](#host-lifetime)                                                                        | Nothing; output pauses for a moment                 |
| Keeper, from H2                   | From H4, replaced at every update that changes the Terminal Host executable: on Windows a new Keeper takes the handles, and on macOS and Linux the Keeper re-executes in place; see [updating the Keeper](host-handover.md#updating-the-keeper) | Nothing                                             |
| Terminal that cannot move, rarely | See [Required Host replacement](#required-host-replacement)                                                                                                                                                                                     | One confirmation                                    |

## Server and Worker restart

Decided 2026-11-15 with [automatic updates](automatic-updates.md#make-before-break), and in detail
on 2026-11-20: a restart never ends the old Server and Worker before the new pair has taken the
Session store and every running Host. Terminal processes keep running, and Hosts keep their output
and screens. The newer side decides here too: the Client that asks for the restart starts the
active version's `orchbee`, which reserves a successor in the Session record and starts the active
version's Server; that Server runs these steps.

1. **Check.** It queries the old Server, whose answer must report `restartKeepsTerminals`, no
   running background program, and in `extensions` each connected Client's version and generation
   range, and it queries each Host. It compares them with its own ranges, reads every Session
   record through the opener that writes nothing, and starts its Worker, which waits. A failure
   ends the attempt with nothing changed.
2. **Prepare.** It sends `handover` with `prepare`. The old Server holds new intents, shows
   Reconnecting through the terminal-runtime read, settles in-flight operations, records the
   Workbench and the [binding record](#host-adoption) exactly, releases the Session store, and ends
   its Worker with the Keep shutdown, which frees every Host's Worker session. It sends no `drain`:
   a drained Server cannot reopen.
3. **Take.** The new Server opens the store, and its Worker takes each Host through
   [Host adoption](#host-adoption) against the recorded bindings.
4. **Commit.** The new Server publishes the Session record that names it and its Worker, in one
   atomic write under the record's writer lock. It then sends `handover` with `commit`; the old
   Server sees itself replaced in the record and exits. Hosts keep running.
5. **Open.** The new Server takes the Session lifetime lock and binds the Session endpoints.
   Clients reconnect and renegotiate without user action.

- Until the commit the old Server takes back what it released: it retakes the store, replaces its
  Worker as after a [Worker loss](#host-adoption), and lifts the hold, when the new Server asks
  with `abort`, when the new pair ends, or when thirty seconds pass. Both sides decide under the
  record's writer lock, so a lost or late message changes nothing: the old Server removes the
  successor before it takes anything back, and the new Server commits only while the successor is
  still recorded. The update then waits for the idle move. Server and Worker never run different
  versions.
- The successor entry names the new Server and, before that Server resumes it, the new Worker, each
  by process ID and creation time. Whoever removes the entry first ends what it names by that
  identity, the Worker first, under the writer lock and before its publish; an identity that
  matches no live process is gone. The old Server does so through the handles it opened at
  `prepare`, before it takes anything back. Holding nothing, it clears an entry whose new Server is
  gone or whose ticket reached no `prepare` within 120 seconds, and so do its stop and `exit`. With
  both Servers gone, the next start ends what the entry names before it recovers; only a process it
  cannot observe or end refuses that one attempt.
- The Session lifetime lock and the endpoints move only after the commit and are never handed back.
- A Host holds one Worker session at a time, so the hand-over leaves it without a Worker for a
  moment: its program keeps running, its output waits in the Host, and Clients show Reconnecting.
  The Host gains no standby Worker session: Clients must reconnect to the new Server in any case,
  `query` already compares a Host with the new Worker, and a running Host could never gain it.
- The [Windows Server handoff](../../apps/orchbee-worker/docs/windows-server-handoff.md) keeps the
  Worker and works between identical builds; this restart does not use it.
- An old Client that cannot join the new Server switches itself to the active version, as a click
  does. A connected Client too old to reconnect by itself fails the check.
- Input during the gap is neither queued nor replayed; Clients show that input is unavailable.
- Until B1 of [Host handover](host-handover.md#background-programs-the-worker-runs), the old Worker's
  ordinary stop would cancel the configured `shell` commands, plugin jobs, and plugin hooks it runs.
  The check therefore asks the old Server, whose own Worker answers the idle move's read-only query,
  and waits while one runs; `prepare` holds admission and asks again, and a nonzero count refuses
  it with nothing changed. From B1 they run in the Host and need no check.
- No [Host handover](host-handover.md#how-a-terminal-moves) runs during a restart.
- A Session whose Server does not report `restartKeepsTerminals` cannot take part and waits for the
  idle move.
- After the commit nothing goes back to the old pair. A new pair that fails is brought back by the
  next activation, which adopts the running Host from the binding record, and a new version that
  keeps failing falls back inside the bound of
  [automatic updates](automatic-updates.md#falling-back-after-a-failed-move); the previous version
  adopts the same way.

## Host adoption

Decided with [automatic updates](automatic-updates.md) on 2026-11-15: one mechanism lets a new
Worker take over the terminals of a running Host, and both cases that need it share it.

| Case                                                    | Who starts the new Worker                         | Bindings come from         | Phase |
| ------------------------------------------------------- | ------------------------------------------------- | -------------------------- | ----- |
| A Worker loss while Server, Clients, and Host live      | The running Server, at once, inside a restart cap | The Server's memory        | P1a   |
| [Server and Worker restart](#server-and-worker-restart) | The active version's Server, beside the old pair  | The durable binding record | P1b   |

1. **Session record.** One new transition, taken only by the recorded Server under the Session's
   writer lock, returns the Worker slot to spawning once the recorded Worker is proven gone through
   the Server's own handle to it, or once a failed replacement is known to have left no process. The
   Host slot keeps its registration, identified or not started; a Host still spawning blocks the
   transition. The existing create-suspended, identify, publish, and resume steps follow unchanged,
   so a crash at any point leaves only states the record already classifies. The record keeps its
   shape and version 1. Only its parse rule changes, from "a recorded Host needs an identified
   Worker" to "a spawning Host needs an identified Worker, and an identified Host needs a registered
   one", so an older reader refuses the new combination instead of misreading it, as
   [Data boundaries](../../docs/ARCHITECTURE.md#data-boundaries) allows before the first
   automatic-update release.
2. **Server.** It admits exactly one replacement Worker per Session at a time and rebinds every
   binding to the new Worker generation: coordinator, viewer routes, titles, Agent carriers and
   observers, and authorizations. The Worker registry already keys everything by generation, so an
   older Worker never clears a newer one. A replacement keeps the Session's Worker id, which every
   binding, Directory, title, and attach request names and every terminal's environment carries as
   `ORCHBEE_WORKER_ID`; only its generation is new. The Server passes that id to the replacement it
   starts and admits only that id from the process it recorded.
3. **Request.** One additive Server–Worker request on the capability-node connection, `AdoptHost`,
   carries the bindings to the new Worker, with its codec and golden fixtures. OBCN is exact between
   one installation's Server and Worker and [never freezes](#what-stays-exact), so the request takes
   the next two unused kinds and no capability name. No Host request or `worker-host` capability
   changes.
4. **Worker.** In adopt mode it dials the Host's recorded endpoint instead of refusing it, verifies
   the Host by recorded process id and creation time, the endpoint's server process, user,
   environment, and Host epoch, negotiates `worker-host`, pages the inventory with `ListTerminals`,
   and imports each terminal that matches a binding through one kernel import transition. A terminal
   it cannot match enters `RecoveryRequired` quarantine and is never guessed at, deleted, or sent
   input. It holds a handle to the Host process, because Stop waits on it. It never trusts a parent
   process id: an orphaned Host keeps the ended Worker's.
5. **Clients.** Each affected terminal shows a short Reconnecting state and returns with its screen,
   scrollback, and running program; Clients reattach on their own. Input during the gap is refused,
   never replayed.

Adoption never ends a program and never starts a second copy of one; the Host stays the only owner.

Decided by the product owner on 2026-11-14 for a Worker loss:

- The Server replaces a lost Worker by itself, and every terminal comes back after a few seconds.
  Repeated failures stop at a restart cap, and Clients say so plainly.
- Past the cap, or when adoption is impossible, the person may end the stranded programs, but only
  after a confirmation that says how many terminals stop. Quit All and `orchbee server stop` then
  really stop: the Server verifies the Host by recorded process id and creation time, sends it the
  Host's `exit` control request, and waits for it to end; the next start restores the layout.
  Without confirmation the programs keep running.
- Clients say what happened in a word or two, with the explanation in a description. The Retry that
  cannot succeed goes, and quitting stays possible and visible. The TUI and the window use the same
  words, and new copy is shown to the owner before it ships.
- The design holds for any Worker death, including one caused by data the Host sends back; the cap
  is what ends a loop.

### Worker loss

Decided on 2026-11-15 for P1a, from the 2026-11-14 recovery research. The product owner may veto
the picks named at the end of this section.

**Loss.** The Server sees a loss when its Worker connection ends. A Worker that misses a reply's
response window but keeps its connection is not lost: the existing unbounded hold stays. Load slows
a live Worker, it answers late rather than never, and ending it would turn a slow moment into
replacements that the same load can make fail. Whether a connected Worker
that stays silent should ever count as lost waits for evidence of how late a live Worker answers
under load. The Server then proves the Worker gone through its own handle: it waits up to 2
seconds for the exit status, ends a process still running through that handle, and waits up to 5
more seconds. Only the first loss report for a generation counts.

At a loss the Server takes the first action that applies:

| Condition                                  | Action                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| A stop is admitted                         | The stop goes on without a Worker, as in **Stop** below                                     |
| The Worker cannot be proven gone           | Give up                                                                                     |
| The Host is proven gone, or still spawning | The Server stops itself, as today when the Host is gone; the next start restores the layout |
| The restart cap allows no attempt          | Give up                                                                                     |
| Otherwise                                  | Replace the Worker                                                                          |

A Host still spawning never ran, because a child resumes only after its identity is published, so
it counts as gone. The restart cap allows 3 replacement attempts in any trailing 10 minutes of one
Server process. An attempt counts when it starts; a creation or admission failure, an adoption
failure, or a loss before the replacement serves ends it as a failure. Attempts run one at a time,
the first at once and each later one a second after the previous failure. Giving up lasts until the
Session stops; a Host that ends meanwhile makes the Server stop itself, as today. Built: the
Server owns these rules in
[Managed Worker replacement](../../apps/orchbee-server/README.md#managed-worker-replacement).

**Replacement.** The Server takes the record transition, starts the replacement with the Session's
Worker id, admits it inside the existing 20-second admission deadline, and sends `AdoptHost` as its
first request, which must be answered inside one response window. Until then the replacement
refuses every terminal request as Worker-unavailable. With no Host recorded it adopts nothing and
starts a Host on the next launch, as today. Once it adopts, the Server rebinds each imported
binding, restarts title reads, the Agent drain, and process observation on the new generation, and
moves checkpoints to it. `query`, and with it `status server`, lists no Worker while none serves and
the replacement once it serves, where today it keeps listing a lost Worker as ready. Viewers of the
lost generation are already closed, so Clients reattach. Built: the same Server section owns the
replacement.

**`AdoptHost`.** The request names the adoption, the Worker id and generation, and the recorded
Host by process id, creation time, and Host epoch, or no Host. It carries, in pages of at most 256
bindings that the Worker applies together after the last page, each binding awaiting start or
started: its terminal id, its Host terminal identity, the highest fence the Server issued for it,
and a Close in flight with its operation id, highest attempt and step, and whether a step's effect
is unknown. A binding whose launch or start outcome is unknown is never sent. The result counts the
imported, quarantined, and missing terminals and lists the missing terminal ids, or names one
failure: `host-gone`, `host-unreachable`, `host-unverified`, `host-mismatch`, `host-refused`, or
`inventory-failed`. Built: the wire contract is
[AdoptHost messages](../../crates/capability-node-protocol/README.md#adopthost-messages).

**Adopt mode.** The Worker opens the Host process by its recorded id, compares its creation time,
and keeps the handle; dials the endpoint and requires its server process to be that Host; offers
the handshake, retrying `capacity` for up to 5 seconds while the Host releases the lost Worker's
session; requires the accepted Host epoch to match; and pages `ListTerminals`, starting again if
the inventory changes. One kernel import transition then applies the whole result:

- Each matched binding is imported with its Host identity, its fence as a floor that refuses every
  request at or below it, and its Close's receipts, so a resend of a step the lost Worker may have
  run is refused and only a later attempt is accepted.
- A Host terminal that matches no binding is quarantined: never addressed, attached, sent input, or
  deleted; it ends with the Host.
- A binding missing from the complete inventory is reported missing. The Server completes its Close
  as disposed, or ends the terminal with an unknown exit.
- A terminal whose program exited during the gap is imported as exited and follows the ordinary exit
  path.

Built: the Worker side is
[Replacement adoption](../../apps/orchbee-worker/README.md#replacement-adoption).

`host-gone` makes the Server stop itself, as above. `host-unverified`, `host-mismatch`, and
`host-refused` give up at once; the other failures count against the cap. Since the
[review of 2026-12-22](host-handover.md#decision-record) giving up only spaces the attempts: they go
on while the programs run, as the Server's
[Managed Worker replacement](../../apps/orchbee-server/README.md#managed-worker-replacement) says.

**In flight at the loss.**

| Operation                                               | Outcome                                                                                                                                 |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Input                                                   | Fails as not delivered, or as unknown when it may have reached the Host; refused until the replacement serves; never queued or replayed |
| Viewer leases and controllers                           | Released with the lost Worker; Clients reattach once the replacement serves                                                             |
| A Close with no step outstanding                        | Waits as Worker-unavailable inside its existing budget and continues on the replacement, or stays resumable as today                    |
| A Close with a step outstanding                         | Parks as unknown and continues only through a later attempt, because the replacement refuses the step's resend                          |
| An Agent drain                                          | Fails; the replacement's drain starts fresh and treats signals lost in the gap as an overflow gap                                       |
| A Tab being created                                     | An undelivered launch fails `unavailable` and rolls back; a delivered one stays unknown, and its Host terminal is quarantined           |
| A launch, split, or Server job submitted during the gap | Refused or failed as Worker-unavailable under its existing rule; none is replayed                                                       |

**Stop.** A stop admitted during a replacement ends the replacement through the Server's handle at
the next step boundary and goes on without a Worker; `exit` to the Server ends the replacement and
leaves the Host. Without a Worker, a stop verifies the Host by recorded process id and creation
time, connects to its endpoint, requires the endpoint's server process to be that Host, sends it
`exit`, and waits for the process to end inside the stop's existing 60-second attempt. A Host
already gone, or still spawning, counts as gone. If `exit` fails, the stop fails at `host-exit` and
may be retried; it never ends a Host by force. No replacement starts once a stop is admitted, and
stops that arrive together share the one admitted attempt, as today. Built: the Server's
[managed shutdown](../../apps/orchbee-server/README.md#managed-windows-session-shutdown) owns the
stop without a Worker, and its
[Worker replacement](../../apps/orchbee-server/README.md#managed-worker-replacement) a stop during a
replacement.

**Clients.** A Session read, `workbench.terminal-runtime`, built like the
[Session Agent catalog read](../../schemas/workbench/README.md#session-agent-catalog-reads), states
`serving`, `reconnecting`, or `given-up` in its State stream, under the `client-server` capability
`terminal-runtime`. A Client without it keeps today's behavior, and its Retry now succeeds after a
replacement.

- While reconnecting, every terminal shows Reconnecting, and keys typed meanwhile are dropped, never
  sent; the window pauses its own retries.
- On serving, every Client reattaches each shown terminal at once, the TUI under a fresh recovery
  deadline, and reopens closed Agent streams. Nothing announces the return.
- On giving up, every terminal shows Can't reconnect. The window puts the explanation in the
  description and replaces Retry with Quit All…, which opens the existing Quit All confirmation. The
  TUI shows the explanation as its status notice, and Exit still leaves the view.
- Quarantined terminals appear nowhere, and no confirmation counts them.
- The release CLI's stop prompt adds the terminal count from `query`, ahead of the existing request
  to type the Session name.

Built: the read is
[Session terminal-runtime reads](../../schemas/workbench/README.md#session-terminal-runtime-reads);
the TUI follows it as [Worker replacement](../../apps/orchbee/docs/native-panel-lifecycle.md#worker-replacement)
says, and the window as the [web guide](../../apps/web/README.md#composition-boundary) says. The
stop prompt is in the
[release destructive confirmation](../../apps/orchbee/README.md#release-destructive-confirmation).

| Text                           | `en-US`                                                                                                                                                 | `zh-CN`                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Reconnecting state             | Reconnecting…                                                                                                                                           | 正在重新连接…                                                                                                     |
| Its description                | Orchbee lost contact with its terminals and is reconnecting. Programs keep running; anything you type until then isn't sent.                            | Orchbee 与终端失去联系，正在重新连接。程序会继续运行；在此之前输入的内容不会发送。                                |
| Given-up state                 | Can't reconnect                                                                                                                                         | 无法重新连接                                                                                                      |
| Its description, window        | Programs keep running, but Orchbee can't reach them. Quit All stops them; the next start reopens your layout.                                           | 程序仍在运行，但 Orchbee 无法连接它们。“全部退出”会停止这些程序，下次启动时恢复布局。                             |
| Its description, TUI           | Programs keep running, but Orchbee can't reach them. To stop them, leave with {detach} and run orchbee server stop; the next start reopens your layout. | 程序仍在运行，但 Orchbee 无法连接它们。如需停止，按 {detach} 离开后运行 orchbee server stop，下次启动时恢复布局。 |
| Window button, existing        | Quit All…                                                                                                                                               | 全部退出…                                                                                                         |
| CLI stop prompt, one           | This stops Session {name} and its 1 terminal.                                                                                                           | 这会停止会话 {name} 及其中的 1 个终端。                                                                           |
| CLI stop prompt, several       | This stops Session {name} and its {count} terminals.                                                                                                    | 这会停止会话 {name} 及其中的 {count} 个终端。                                                                     |
| CLI stop prompt, count unknown | This stops Session {name} and every terminal in it.                                                                                                     | 这会停止会话 {name} 及其中的所有终端。                                                                            |

The TUI keeps its `{label} ·` prefix before a state, and a Session with no terminal keeps today's
CLI prompt.

**Diagnostics.** The Server's daily log records `worker-lost` and `worker-replaced`, with tokens,
counts, and flags only, never terminal content, a path, or an error's text:

- `worker-lost`: the generation; the cause, `exited`, or `disconnected` when the connection ended
  while the process still ran; the exit status when known;
  the attempts in the cap's window; the action, `replace`, `stop`, or `give-up`; and for the last
  two the reason, `stop-admitted`, `worker-not-gone`, `host-gone`, or
  `cap-reached`.
- `worker-replaced`: the generation; the outcome, `adopted` or `failed`; for a failure the stage,
  `create`, `admit`, or `adopt`, the `AdoptHost` failure or `timed-out`, and the action that
  follows, `retry`, `stop`, or `give-up`; the imported, quarantined, and missing counts; and the
  elapsed milliseconds.

Built: the [Server's diagnostic records](../../apps/orchbee-server/README.md#diagnostic-log) own
both records, and `worker-lost` also reports `host-unverified` when the Host cannot be observed.

**Models.** `SessionCrashRecovery` gains Worker incarnations, the replacement, and an admitted stop:
each role still has at most one live process across generations and incarnations, only the current
Worker incarnation runs, a replacement leaves the Host's registration alone, and a stopped Session
runs no Worker or Host. `LocalSessionStartup` drops its one-Worker assumption with a replacement
that leaves the Host and its dispatch alone and never acts on a dispatch made to the lost Worker.
`LocalTerminalCoordinator` moves a binding to a newer Worker generation only through that
generation's import, never an unknown one. Each change carries one mutant that drops its guard.

The owner may veto these picks: the cap of 3 attempts in 10 minutes; keeping the Worker id; the
unbounded hold for a Worker that misses a reply but stays connected; no notice on return; quarantined terminals left uncounted; a stop that never
ends a Host by force; and the count in the CLI prompt.

P1b reuses the adopt mode, `AdoptHost` and the kernel import, quarantine, rebinding, the
`terminal-runtime` read and its copy, the diagnostics, the replacement itself as the old Server's
way back, and the stop without a Worker. It adds the binding record, which supplies bindings in
place of the Server's memory: one file in the Session folder under the store's writer lock, with
the Session Worker id, each Host's identity and epoch, and per terminal the fields of an
`AdoptHost` binding and its Presentation; the checkpoint saver writes it, and every final capture
writes it exactly. It adds an activation that adopts a running Host when Server and Worker are
gone, the successor entry in the Session record, the `handover` request, and a newer Worker
adopting an older Host inside the `worker-host` window. `drain` and `exit` are built; `exit` now
records its end, so the next activation counts no crash.

## Host lifetime

- No update, restart, or tier ends a terminal without the person's confirmation. From H4 of
  [Host handover](host-handover.md#phases), a Host is replaced only by moving each of its terminals
  to the newest Host.
- Each Host has its own endpoint, Host epoch, inventory, and registration in the Session runtime
  directory. One Worker brokers Hosts of several versions at once.
- A Worker starts Hosts only from its own installation, and every new terminal goes to that Host. It
  sends `drain` to an older Host it adopted once that Host holds no terminal, because a drained Host
  refuses every later Worker; until then the older Host only receives no new terminals. From H4 its
  terminals move instead.
- From H2, the Session's [Keeper](host-handover.md#the-keeper) holds what keeps each terminal's
  programs alive, so a Host that crashes or hangs costs its screens, not its programs.
- A Host outlives Server and Worker exit, and the next Worker adopts it as in
  [Server and Worker restart](#server-and-worker-restart).
- A machine restart still loses Hosts; the next activation restores the layout and resumes supported
  Agents (ORC-363).

## Required Host replacement

A Host must change only when it is below the Host `securityFloor` or shares no generation with the
active version's Worker. Inside 1.x, only a security fix can cause either.

- From H4 of [Host handover](host-handover.md#phases), such a Host's terminals move to the newest
  Host with no confirmation.
- The confirmation remains for a terminal that cannot move: one whose Host was released before H1,
  or before H5 on macOS, or lies outside the window, and one whose record the new Host refuses. It lists those terminals and
  defaults to No; once the person confirms, they restart on the current Host, supported Agents
  resume (ORC-363), and the old Host exits. Declining keeps the old Host running. A CLI path that
  ends terminals follows the
  [release destructive-command rule](environment-isolation.md#release-destructive-commands).
- Host handover replaces the P3 prototype and the opt-in P4 handoff planned here. Ghostty's binary
  snapshot now serializes terminal state, and the Host split is decided there.

## Shared runtime store

- Release Desktop and CLI share one per-user store with one immutable directory per installed
  version, extending the existing
  [Windows release store](../../apps/orchbee/docs/windows-cli-configuration.md#windows-release-installation).
  Desktop copies its bundled runtime into the store when it is installed or updated, and
  [automatic updates](automatic-updates.md#how-the-window-updates) install a newer window beside a
  running one.
- One atomic pointer names the store's active version, and activation starts that version.
  Installing a version moves the pointer to it, except that only the person's explicit choice, such
  as switching channel, or the bounded
  [fallback after a failed move](automatic-updates.md#falling-back-after-a-failed-move) moves it to
  a lower version. A Client activates a Session only from a verified store directory, and every
  process starts its children from its own directory.
- Installing only adds directories; running files are never overwritten.
- The store layout, the choice of active version, and how a Client starts the active Server never
  change incompatibly after the first automatic-update release, because every released Client
  activates Sessions through them.
- A version directory is deleted only when no process runs from it, it is not the rollback target,
  and no Session, Host, or Capsule references it. The previous version stays as the rollback target.
- A Capsule stays while an Agent integration references it; `update` lists those integrations, and
  the person updates them.
- Built on Windows: a release or test Client outside the store that finds no Session starts it
  through the active version's `server start`, unless that version is lower than its own; see
  [Windows release installation](../../apps/orchbee/docs/windows-cli-configuration.md#windows-release-installation).
- Development builds keep starting their staged cohort; see
  [Development builds](#development-builds). A test build follows the rule against its own store.
- ORC-381 still selects the Desktop installer; that choice may change how Desktop copies its
  runtime, not these rules.

## Status and diagnostics

- `orchbee --version` prints the product version.
- Session status, in text and JSON
  ([`status server`](../../apps/orchbee/docs/native-runtime-status.md) today), lists Server, Worker,
  and each Host with its product version, terminal count, and tier.
- TUI and Desktop show the [Update control](automatic-updates.md#the-update-control) while a newer
  version is active, and a Host replacement's confirmation at `required`; the explanation lives in
  the control's tooltip or in the confirmation.
- A rejection names the side that is too old and the action to take, without internal terms such
  as generation, capability, or cohort. P0 ships the messages below; a missing version is left out
  of the text, and P1 replaces "stop it" with Restart Session.
- Every message ships in `en-US` and `zh-CN` through the localization system.

| Rejection              | TUI `StartupFailure` and CLI `failure.details.reason` | Desktop `session.connection.unavailable.*` | `en-US` text                                                                                                                                       |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initiator-too-old`    | `ClientTooOld`, `client-too-old`                      | `desktopTooOld`                            | "Orchbee {client} is too old for the running Session ({session}). Update Orchbee, then try again." Desktop names itself and says "Update Desktop." |
| `initiator-too-new`    | `SessionTooOld`, `session-too-old`                    | `sessionTooOld`                            | "The running Session ({session}) is too old for Orchbee {client}. Run `orchbee server stop`, then try again."                                      |
| `environment-mismatch` | `OtherEnvironment`, `environment-mismatch`            | `otherEnvironment`                         | "This copy of Orchbee belongs to another environment and cannot join the running Session."                                                         |
| `fingerprint-mismatch` | `DevelopmentBuildMismatch`, `fingerprint-mismatch`    | `developmentBuildMismatch`                 | "This development build cannot join the running Session. Stop it with `orchbee server stop`, then try again."                                      |

- On Windows and macOS the TUI's `SessionTooOld` names `orchbee server restart`, which keeps
  terminals, since the TUI and Desktop restart the Session themselves before the refusal shows.
  Desktop's `sessionTooOld` names no command: it says Orchbee couldn't update the Session and points
  to restarting the computer or ending the Session's processes.
- The CLI failure keeps kind `incompatible` and adds `clientVersion` and `sessionVersion` details
  when known; Desktop reads them from `server start --format json`. These messages replace
  `StartupFailure::Incompatible`, and every other message that says "cohort" says "installation".

## Integrity and trust

- Windows binaries are signed through SignPath. macOS builds are ad-hoc signed and not notarized at
  first, and Linux binaries carry no code signature (ORC-381). On every platform `orchbee update`
  verifies the [manifest](#release-manifest) signature and every file digest before installing.
- Dropping cohort comparison does not widen the local boundary: it stays the same operating-system
  user, through pipe permissions and peer token checks, plus the environment check.
- Cohort narrows to one installation's file set and its integrity manifest and no longer means
  connection compatibility. Product copy says "installation" instead; code names such as `Cohort`
  stay. P0 rewrites the [Glossary](../../docs/GLOSSARY.md#runtime-roles) entry to "One
  installation's matched set of executables and the Agent observation Capsule, verified against its
  integrity manifest `cohort.json` before any of them starts; it decides no connection admission",
  and adds Protocol generation: "The number naming one incompatible revision of a connection's
  records; peers use the highest generation both support. Never shown to people."
- [Environment isolation](environment-isolation.md) still decides file, pipe, and data names;
  compatibility is judged only inside one environment.

## Development builds

- A protocol fingerprint is the lowercase hexadecimal SHA-256 of UTF-8
  `orchbee-protocol-fingerprint-v1` and LF, followed, for each input file in bytewise order of its
  repository-relative `/`-separated path, by that path, one NUL byte, the file's lowercase
  hexadecimal SHA-256, and LF.
- Inputs are the `.rs`, `.zig`, and `.json` files under the directories the
  [registry](#generation-registry) lists for the connection, except paths with a `tests` or
  `__tests__` component and files named `tests.rs`. `client-server` lists `schemas/connection`,
  `schemas/client-server`, `schemas/workbench`, `schemas/agent-observation`, `schemas/terminal/v1`,
  and the `src` directories of `crates/connection-handshake`, `crates/local-client-protocol`,
  `crates/client-server-protocol`, `crates/workbench-protocol`, `crates/agent-observation-protocol`,
  and `crates/terminal-protocol`. `worker-host` lists `schemas/connection`, `schemas/terminal/v1`,
  `crates/connection-handshake/src`, `crates/terminal-protocol/src`, and the Host's `src/handshake`,
  `src/protocol`, and `src/control`. The Host's `src/handshake` joins the list in the change that
  creates it, because every listed directory must exist. The list is strictly ascending and never
  nests one directory in another.
- Input files must be regular files: a symbolic link, a non-Unicode name, or another entry type
  under an input directory fails the build rather than being skipped.
- `crates/connection-handshake/build.rs` and the Host's `build.zig` compute fingerprints at build
  time from the registry and those files, so each build describes its own source. Frame formats need
  no fingerprint of their own, because both lists include the terminal schema and binding.
- Development and test builds admit a peer only with an equal fingerprint, in place of a generation
  range. A rebuilt Client with unchanged fingerprints joins the running development Session; a
  changed fingerprint is rejected with `fingerprint-mismatch`.
- `pnpm desktop` keeps the running development Session when the newly staged Server, Worker, and
  Terminal Host digests in `cohort.json` equal those of the cohort that started it, and otherwise
  stops it as today; cohort cleanup keeps the cohort that started a running Session. Elsewhere until
  P1, a Server, Worker, or Host change takes effect only after a Session stop.
- After P1, a rebuilt Server or Worker restarts only those two and keeps every Host whose Worker ↔
  Host fingerprint still matches; any other Host follows
  [Required Host replacement](#required-host-replacement).
- Release builds use maintained generations and capability names, backed by cross-version tests;
  fingerprints play no part in release decisions.

## Persisted data

Until the first automatic-update release, persisted formats follow
[Data boundaries](../../docs/ARCHITECTURE.md#data-boundaries) without migration. From that release,
Session and Client records read forward from every format since then, by migration on read, so an
idle move or a restart never resets the layout, even across skipped releases; this is a pick of
[automatic updates](automatic-updates.md#records-follow-the-window) that the owner may veto. The
other records start at the first public release. A newer version backs up data before migrating
it, and an older version refuses to open data in a newer format and never rewrites it, so rollback
stays possible; a fallback after a failed move first restores what the failed version migrated.
The [data root layout](data-root-layout.md#persisted-data-versions-and-migration) gives every
persisted file its version, migration owner, backups, and failure behavior (ORCL-29).

## Cross-version tests

- Until the first automatic-update release, tests cover the handshake and negotiation rules inside
  one build.
- P2 is the [release gate](automatic-updates.md#the-release-gate): before every Publish, upgrade
  paths from up to four earlier releases inside the window, the oldest included, keep a program
  running through the update and check that it was never interrupted and that the new Client
  joins. The oldest path pairs the current Worker with the oldest Host generation in the window.
  Earlier release archives come from GitHub Releases.
- From the first automatic-update release, each released generation's frozen fixtures and a stored
  sample of each released record format must keep reading; a changed fixture fails the check of
  [message evolution](#message-evolution).
- Tests assert these rules, not one implementation, under [Testing](../../docs/TESTING.md).

## Out of scope

- Operating-system process migration such as CRIU.
- System services or daemons that need administrator rights.
- Compatibility outside the window.
- Browser and mobile Client version policy: they follow the Client ↔ Server rules, refined when
  their work is scheduled.
- Automatic Server and Worker restart at `recommended`, until P1 is stable.

## Delivery phases

| Phase                              | Content                                                                                                                                                                                                                                                                                                                                                                                                                    | Depends on                          | Gate                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------ |
| P0. Handshake                      | `OBHS`, the generation registry, control requests, and evolution rules on every negotiated connection; exact pairs on build identity; frame-format and Agent hook generations; saved machines on the handshake; signed release manifest version 2 with floors; the environment check on every platform; development fingerprints; the pre-release generation rule in Data boundaries; Glossary and product copy for cohort | ORC-382 slice 1, shipped            | Before the first public release                                                |
| P1a. Host adoption (ORC-296)       | [Host adoption](#host-adoption) with Worker-loss recovery: replacement inside a restart cap, a confirmed stop that ends a stranded Host, and Client reconnect states                                                                                                                                                                                                                                                       | P0 and the Windows Host check below | Starts now, beside slice 1 of [automatic updates](automatic-updates.md#phases) |
| P1b. Upgrade without terminal loss | Restart decision and display; Server and Worker restart by make before break: the binding record, adoption at activation, the check, the successor Server, the hand-over with its way back; required Host replacement; status output; the Update click moves the Session                                                                                                                                                   | P1a                                 | Right after P1a, before the first public release                               |
| P1c. Host rollover                 | [Host lifetime](#host-lifetime): one Worker brokers several Hosts, new terminals start on the newest, and older Hosts drain                                                                                                                                                                                                                                                                                                | P1b                                 | Right after P1b                                                                |
| P2. Release gate                   | The [release gate](automatic-updates.md#the-release-gate) and the other [cross-version tests](#cross-version-tests)                                                                                                                                                                                                                                                                                                        | Automatic updates' slice 1          | From the release after slice 1; P1b adds its restart checks                    |
| Host handover                      | [Host handover](host-handover.md#phases), H0–H5 and B1, which replace P3 and P4: prototypes, the Keeper, recovery after a Host crash or hang, moves across versions and in updates, macOS, and the Worker's background programs in the Host                                                                                                                                                                                | H0 none; H3 P1c; H4 P2; B1 P1b      | H0 now; on by default from H4                                                  |

Automatic updates' slice 1 ships before P1, because none of its automatic paths touches a running
terminal; P1a starts at the same time.

P1 starts only after a Windows check shows that a Host and its running terminal processes survive
Server and Worker exit, in Sessions started by the CLI and by Desktop. The check ends Server and
Worker by means other than explicit Session stop, which disposes every terminal today. That check
passed on 2026-11-15 in all four cases: ending the Worker, or the Server, by process id left the
Host and its running program alive in Sessions started by either. It also found that nothing
restarts a Worker, that `status server` keeps listing a lost Worker as ready, and that an orphaned
Host keeps the ended Worker's process id as its parent. P1a's own trace must confirm what that check
did not: the Host keeps reading a program's output with no Worker attached, releases the lost
Worker's session at once, keeps its Host epoch, and accepts a new Worker's offer; `ListTerminals`
then lists each terminal with its identity, and an attach restores its screen and scrollback; ending
a Worker that stopped reading releases a Host blocked writing to it; and `exit` with no Worker
attached ends the Host and every terminal's process tree. P1 also closes two current gaps: a Worker
cannot adopt a running Host
([Worker](../../apps/orchbee-worker/README.md#managed-lazy-host-startup)), and Server keeps no
binding record.

## Acceptance

- **P0:** a Client rebuilt after a Client-only change joins the running development Session
  without a restart; an unsupported generation produces a structured rejection and a localized
  message naming the older side; a Client of another environment that reaches a Session through
  explicit runtime variables is refused; `query` reports every process's version; `orchbee update`
  installs only a manifest whose signature verifies with a compiled key.
- **P1a**, on real Windows, in a test-owned Session under a scratch home: ending its Worker by
  process id brings every terminal back by itself within seconds, with the same program process
  still running and the output it printed during the gap on screen; keys typed during the gap never
  reach the program, and the TUI and the window show Reconnecting meanwhile. A fourth loss inside 10
  minutes leaves Can't reconnect with the programs running; a confirmed stop then ends the Host and
  every program, and the next start restores the layout. A stop admitted during a replacement leaves
  no Worker or Host behind. `SessionCrashRecovery`, `LocalSessionStartup`, and
  `LocalTerminalCoordinator` pass with their new mutants caught, and rule tests cover the record
  transition's guards, the kernel import's fence floor and quarantine, the `AdoptHost` codec, and
  the Server's cap and stop precedence.
- **P1b and P1c**, on real Windows: with Claude Code or a long-running script in a terminal,
  upgrading Client, Server, and Worker keeps the process running and its output continuous, TUI and
  Desktop reconnect by themselves, and no input is replayed. Desktop and CLI of different versions
  share one Session. A restart whose check fails, or that fails before its commit, leaves the old
  pair serving every terminal. With different Host versions, new terminals start on the new Host,
  old terminals continue, and the old Host exits when empty. ORC-296's acceptance scenarios pass.
- **P2:** every release passes its upgrade paths before Publish, and a failing path leaves the
  release unpublished; the oldest path pairs the current Worker with the oldest Host generation in
  the window.
- **Host handover:** its own [acceptance](host-handover.md#acceptance).
