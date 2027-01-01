# Terminal Protocol Version Policy and Release History

This file is the authority for versions owned by `schemas/terminal` and, after the first
public release, their release history.

## Version domains

Five independent business contracts are in scope. Each carries a generation in the major
component of its existing version field, with minor and patch zero; generation 1 replaced `0.1.0`.
The [generation registry](../../connection/README.md#generation-registry) declares each contract's
supported and superseded generations under the entry named below; this file records what each
generation changed.

| Contract                  | Registry entry | Owns                                                                         |
| ------------------------- | -------------- | ---------------------------------------------------------------------------- |
| Wire protocol             | `worker-host`  | Handshake, transport envelope, control messages, input, and message registry |
| `OBTF` terminal frame     | `obtf`         | Packed terminal-frame bytes                                                  |
| `OBPB` projection buffer  | `obpb`         | Packed Host-to-render projection bytes                                       |
| `OBRW` row window         | `obrw`         | Packed render/text history-window bytes and render-detail graphics           |
| `OBKG` graphics extension | `obkg`         | Owned decoded images, resolved placements, layers, and animation tick        |

The NPM package version, Terminal Host executable version, Zig toolchain version, and third-party
dependency versions belong to their own release owners. They are not wire-compatibility versions
and do not advance with these five contracts automatically.

## Before the first automatic-update release

Releases before 0.1.0-beta.14 followed the repository
[pre-release version rule](../../../docs/ARCHITECTURE.md#data-boundaries): `v1/constants.json` and
the Rust, TypeScript, and Zig constants, encoders, decoders, fixtures, exports, tests, and current
protocol reference changed together whenever the current contract changed.

## From the first automatic-update release

The runtime accepts only its exact current generation; a record of any other generation is
malformed. The accepted
[versioning and upgrade direction](../../../proposals/platform/versioning-and-upgrade.md) adds
negotiated generations and capability names in its P0 phase, and the first automatic-update release
freezes the current generation of each domain. From then on, every externally observable change
adds a release-history entry here in the same change:

- A backward-compatible addition adds a capability name; the generation stays.
- A backward-compatible correction changes neither.
- An incompatible change that no capability can express introduces the next generation of its
  domain, only as the last resort of the direction's
  [compatibility window](../../../proposals/platform/versioning-and-upgrade.md#compatibility-window).

After P0, Worker and Terminal Host negotiate a common wire-protocol generation and capability names
in the handshake, and each attachment negotiates its frame-format generations. The wire-protocol
generation current at the first automatic-update release grows only by capabilities the Host
advertises; if it ever advances, it stays supported in every later 1.x release unless a security
fix requires its removal. Every other generation follows the direction's compatibility window,
which the registry's [`superseded` dates](../../connection/README.md#compatibility-window) start.
Fixtures of a released generation are frozen: tests never change their expected bytes to admit a
new change, and the registry's [frozen fixtures](../../connection/README.md#frozen-fixtures) seal
them.

## Fixture naming

Fixture names describe their content without a version suffix, such as `transport-envelope.bin`
and `ghostty-render-row-window.bin`. The exact owning wire or format version lives in the fixture
contents and implementation constants. `canonical.json` is generator input for the current
fixtures, not a compatibility artifact.

## Released versions

- 0.1.0-beta.14, the first automatic-update release: generation 1 of all five contracts, encoded
  `1.0.0`, is frozen with the fixtures the registry seals.
- 0.1.0-beta.16: the wire protocol declares the capabilities `keeper` and `handover` with the
  [Host handover](../references/protocol.md#host-handover) kinds 90 to 105, the payload encoding
  `handover-record` (6), and its 4 MiB + 32 B bound. Generations stay at 1.
- 0.1.0-beta.22: a Windows Terminal Host offers `keeper` and serves `AttachKeeper`, `DetachKeeper`,
  `KeeperLost`, `KeeperUnresponsive`, `TerminalUnheld`, and `holdingId`, which this release
  freezes; no release Worker offers `keeper`. Generations stay at 1.
- 0.1.0-beta.23: the wire protocol declares the capability `recovery` with `RecoverTerminal` (106).
  A release Worker offers `keeper`, and a Windows Terminal Host on the product's ConPTY offers
  `recovery`, holds its running terminals in the Session's Keeper, and recovers those a Host that
  ended left there; this release freezes the Keeper's claimant, Worker, and recovery fixture
  groups. It declares the capability `background-programs` with the
  [background program](../references/protocol.md#background-programs) kinds 110 to 115, which a
  Windows Terminal Host offers; no release Worker offers it yet. `terminal-lifecycle-read` adds
  [ReadTerminalLifecycle](../references/protocol.md#terminal-lifecycle-lookup) (86), a compact exchange
  scoped to one retained terminal. Generations stay at 1.
- 0.1.0-beta.28: the wire protocol declares the capability `spawn-failure-reason`, which every Host
  and Worker offers: a `spawn-failed` typed failure then names, in `reason`, the working directory
  that kept the process from starting, as
  [Start, termination and disposal](../references/protocol.md#start-termination-and-disposal)
  describes. Generations stay at 1.
- 0.1.0-beta.32: the wire protocol declares the capability `paste-events`, which every Host
  offers: the `PasteAutoInput` clipboard flag and `PasteFileInput` (87), as
  [semantic input](../references/protocol.md#runtime-binding) describes, and the optional `OBTF`
  [paste events extension](../references/protocol.md#paste-events-extension), kind 8. Generations
  stay at 1.
- 0.1.0-beta.35: the wire protocol declares the capability `region-gated-input`, which every Host
  offers: `RegionGatedKeyInput` (88) types one key of a fixed table, or one paste, a person asked
  for while the rows its sender decided on still read as they did, as
  [semantic input](../references/protocol.md#runtime-binding) describes. Generations stay at 1.
- 0.1.0-beta.35: the wire protocol declares the capability `terminal-processes`, which Hosts on
  Windows, macOS and Linux offer: `ReadProcesses` (120) and `EndProcesses` (121) read the
  [processes and ports](../references/protocol.md#processes-and-ports) of a Host's terminals and end
  one of those processes. Generations stay at 1.
- 0.1.0-beta.36: the wire protocol declares the capability `managed-fish`, which every Host offers:
  the `launchKind` of `ReadProcessInfo` (79) then names a fish given the managed startup
  `managed-fish` instead of `other`, and a decoder reads a name it does not know as `other`.
  Generations stay at 1.
- 0.1.0-beta.36: the wire protocol declares the capability `region-gated-send`, which every Host
  offers in place of `region-gated-input`: `RegionGatedKeyInput` (88) numbers its keys anew, takes
  more of them, digits and letters included, and presses one that only moves or deletes up to 64
  times, as [semantic input](../references/protocol.md#runtime-binding) describes. Under the older
  name a number means another key, so no Worker offers that name any more. Generations stay at 1.
- The first release after 0.1.0-beta.38: the wire protocol declares the capability `resume-evidence`,
  which every Host offers: a `ReadProcessInfo` (79) that asks for it is then answered with what the
  terminal's processes said about coming back and with when Enter was pressed, as
  [process samples](../references/protocol.md#process-samples) describes. Generations stay at 1.
