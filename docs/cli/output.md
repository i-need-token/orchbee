# CLI Output

## Authority and scope

This standard owns what an Orchbee command-line invocation writes and how it exits: the split
between standard output and standard error, the human and machine formats, the machine document
envelope, the exit-code vocabulary, escaping, bounds, streamed records, and localization. Grammar
follows [`command-surface.md`](command-surface.md); the effects behind the output follow
[`process.md`](process.md). Each executable's concrete schemas, failure kinds, and byte limits are
owned by its application guide and must satisfy the shapes below.

## Streams

| Stream          | Carries                                                                                                                    | Never carries                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Standard output | Exactly one contract document, or one ordered stream of records, for the requested command                                 | Progress, prompts, diagnostics, log lines, or a second document after a failure   |
| Standard error  | Localized human diagnostics: the failure cause, the echoed bounded input that caused it, and one help hint                 | Machine fields, payload data, secrets, stack traces, or free-form internal detail |
| Exit code       | One value from the vocabulary below, derived from the document's failure kind or terminal result through one total mapping | Anything a caller must parse text to recover                                      |

A caller can therefore automate on standard output and the exit code alone and read standard error
only when a person is present. A declared
[release confirmation](command-surface.md#destructive-and-interactive-commands) writes its prompt
to standard error before reading the typed name. A command that waits on a person elsewhere or on
a long transfer may write one localized line on standard error when the wait starts, naming what it
waits for, in every format and at most once per invocation; it never repeats the line or shows
progress. A wait on an accepted operation that an interruption leaves running may write such a line
too, naming the request identity that remains its handle.

## Formats

- `--format text|json` selects the projection; `text` is the default. `json` is the machine format
  and is stable under the owning schema. `text` is a localized human projection that automation
  must not parse, and its layout may change without a version bump.
- Commands whose only consumer is a machine, such as a schema listing or a snapshot export, emit the
  same JSON document under both formats.
- Fixed-text commands such as `help`, `--version`, and `completion` do not accept `--format`. When
  a syntactically valid `--format json` accompanies a grammar failure, the failure is reported as a
  JSON failure document; under `text` the failure keeps standard output empty.
- Under `json`, a failure is one failure document on standard output and the localized diagnostic
  on standard error. Under `text`, a failure writes nothing to standard output.
- An explicitly selected data export may emit the requested UTF-8 content without human quoting
  or headings. Its owning contract must define selection, byte bounds, encoding, and failure
  behavior, and distinguish it from ordinary `text`. Raw bytes and a JSON envelope are mutually
  exclusive output modes. A content-encoding selector may expose the same content in a schema-defined
  JSON projection; an export-only flag conflicts with JSON. Raw export preserves payload bytes rather
  than applying human text rendering rules.

## Machine documents

| Rule                | Contract                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shape               | One JSON object ending in a newline; two-space indentation for documents, one line per record for streams.                                                                                                                                                                                                                                                                                 |
| Envelope            | Every document is the one envelope `{schema, version, source?, result}`, or `{schema, version, source?, failure}` for a failure document. Every fact a command reports is a member of `result` or `failure`; a streamed record adds only its `kind`. No other top-level member exists.                                                                                                     |
| Schema identity     | Every document names its schema identifier, and the identified schema is retrievable offline from the same build.                                                                                                                                                                                                                                                                          |
| Evolution           | Before the first public release, shape changes update the current contract directly and `version` stays `1`; follow [Data boundaries](../ARCHITECTURE.md#data-boundaries). After it, adding an optional member keeps `version`; a breaking change raises it: removing, renaming, or retyping a member, changing its meaning, making it required, or adding a value to a closed vocabulary. |
| Unknown members     | A reader ignores members it does not know. The embedded schema describes its own build exactly and may reject members a later build adds.                                                                                                                                                                                                                                                  |
| Stable members      | The same command exposes the same members across platforms and options. A member with no platform capability is `{ "kind": "unsupported" }`, using the shared `$defs/unsupported` definition through `oneOf: [<value>, { "$ref": "#/$defs/unsupported" }]`.                                                                                                                                |
| Closed vocabularies | Failure kinds, stages, reasons, resource names, and enum values are finite, lowercase, kebab-case, documented values validated by the embedded schema.                                                                                                                                                                                                                                     |
| Failure envelope    | A failure document carries the failure kind, a details object whose shape is fixed per kind, and, only when derived from an authoritative source, that source's identity.                                                                                                                                                                                                                  |
| No prose            | Machine documents contain no `message`, no localized text, and no exception or `Display` text. Presentation belongs to standard error and the `text` projection.                                                                                                                                                                                                                           |
| Provenance          | Every field has a trusted source. `null` means the source said none; `"unknown"` means the source cannot say; the two never mix, and no field is fabricated.                                                                                                                                                                                                                               |
| Untrusted data      | User-controlled labels, paths, and terminal text are preserved losslessly with standard JSON encoding; they are never truncated, sanitized, or translated in `json`.                                                                                                                                                                                                                       |
| Request identity    | A mutation result and a detached acceptance include the request identity so the caller can `get` or `wait` on it later.                                                                                                                                                                                                                                                                    |

Each schema defines `unsupported` as a closed object with only required `kind`, whose value is
`"unsupported"`. `null` means the source said none; `"unknown"` means the source cannot say.
Neither represents an unsupported platform. An unsupported command emits a failure with
`stage: "platform"`, `reason: "unsupported-platform"`, and exit code `4`. A command surface that
a release build withholds emits `stage: "release"`, `reason: "withheld-in-release"`, a closed
`feature` token, and exit code `4`. A Session connection the handshake refuses emits kind
`incompatible`, `stage: "admission"`, a closed `reason` (`client-too-old`, `session-too-old`,
`environment-mismatch`, or `fingerprint-mismatch`), and exit code `6`; the two version reasons add
the Client's `clientVersion` and, when the Session stated one, its `sessionVersion`. A command that
opens a data root whose layout this build cannot read emits kind `incompatible` in the shared
failure document before it reads anything else, with `stage: "data-root"`, `reason`
`layout-newer` (with the root's `layout` and, when recorded, its `newestVersion`) or
`layout-unreadable`, the `dataRoot` path, and exit code `6`. When the access rules for private
data refuse that layout record itself, the command instead emits kind `check-failed` with
`stage: "data-root"`, a `refusal` naming the file and the rule it breaks, and exit code `1`.
Before that check, a command whose environment names no data root, because `ORCHBEE_HOME` holds
no path the data root takes or, without it, the home variable is unset or holds none, emits the
`orchbee.cli.failure.configuration` document with kind `check-failed`, that variable as `field`,
`reason` `invalid-path` or `missing`, and exit code `1`. A command that needs a capability an
admitted peer did not declare refuses before that effect and never falls back to a weaker one: it
emits kind `incompatible`, `stage: "capability"`, a closed `reason` (`session-too-old` or the
capability's own name when the Session's handshake omitted it, `terminal-too-old` when the target
terminal's Host lacks it), and exit code `6`. A command whose failure document nests its causes
reports this shape as the cause.

## Exit codes

The code classifies who decided the outcome, not which command ran. The owning application maps
every failure kind and terminal result to exactly one code, and the mapping is tested to be total.

| Code  | Class           | Meaning                                                                                                                                                                                                         |
| ----- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`   | Success         | The read completed, including an empty result; the mutation completed or was unchanged; a detached submission was accepted                                                                                      |
| `1`   | Local failure   | A local configuration check failed, output could not be prepared or written, or an internal invariant failed before any request                                                                                 |
| `2`   | Usage           | Invalid grammar, option, value, target syntax, input document, or argument envelope                                                                                                                             |
| `3`   | Refused         | The authority definitively declined: not found, ambiguous, denied, rejected, blocked, or conflicting; an activation refusal can follow partial runtime effects rather than promising nothing was applied        |
| `4`   | Unavailable     | No reachable service, capacity exhausted, or the current platform or build cannot serve the request                                                                                                             |
| `5`   | Broken channel  | Transport loss or a protocol violation                                                                                                                                                                          |
| `6`   | Incompatible    | Protocol, environment, or version mismatch                                                                                                                                                                      |
| `7`   | Cancelled       | The operation was accepted and ended in a cancelled terminal result, or a declared deadline elapsed — including a `terminal send` input source that exhausted its acquisition budget before any request existed |
| `8`   | Unknown outcome | An effect may have been applied and cannot be confirmed                                                                                                                                                         |
| `9`   | Failed          | The operation was accepted and ended in a failed terminal result                                                                                                                                                |
| `130` | Interrupted     | Default `SIGINT` semantics                                                                                                                                                                                      |

- A refused, unavailable, broken-channel, or incompatible outcome on a mutation means nothing was
  applied. Only unknown outcome admits that an effect may exist. An activation verb, and a command
  that declares activation as its first phase, follows its own rule: a `rejected` refusal of the
  activation means half-activated runtime state may persist, so the command reports the refusal and
  never claims nothing was applied; the command's own effect was not submitted.
- A stale-base refusal still exits `3` after the
  [stale-base retry](process.md#side-effects-and-request-identity): its bound was reached or a
  target no longer resolved to the same identity. Its document carries the last attempt's request
  identity, and running the command again is a new invocation that reads and resolves afresh.
- An interrupted wait does not cancel the observed operation; see
  [`process.md`](process.md#signals-and-cancellation).
- Codes not in the table are reserved and unreachable, except the source-stage interruption
  exits: a declared `terminal send` input source interrupted inside its materialization window
  exits `128 + signo` — 129, 130, 131, or 143 — on the `orchbee.cli.failure.source` envelope.
- Statuses `75` and `76` exist only under the
  [relaunch protocol](../../apps/orchbee-launcher/README.md#relaunch-protocol), between a launcher
  and the Client it started and announced the protocol to. Both launchers map them back to `1`, `76`
  always and `75` past the relaunch limit, so no caller of a launcher receives either.
- The `orchbee.cli.failure.source` envelope is a machine document only: it is written to
  standard output solely under `--format json`. Under `text` a source failure writes nothing
  to standard output, and the localized diagnostic on standard error carries the cause.

## Text rendering

- User-controlled strings render as quoted, escaped values: backslash and quote are escaped; C0
  and C1 controls including `ESC`, U+2028, U+2029, and bidirectional formatting controls render as
  `\uXXXX` escapes; other Unicode is preserved.
- Terminal text excerpts and unquoted path cells preserve printable backslashes, quotes, and
  Unicode for copying. They still escape the same control and formatting characters; row separators
  come from the renderer. What an Agent answered is such an excerpt and keeps its tabs too, which
  belong to the code in it. JSON encoding and explicit raw exports retain their own contracts.
- Tables truncate only display columns of labels and folders to a declared width with an ellipsis,
  keeping the escapes and closing quote intact. A label loses its end and a folder its start, because
  the end of a path names it. Identifiers are never truncated, and `get` output is complete.
- Display width is measured in terminal cells per
  [TUI Visual Foundations](../tui/visual-foundations.md#display-width-and-text-safety), never in
  bytes or scalars.
- Text output carries no color or styling sequences; a command-line invocation does not query the
  terminal.

## Bounds and write failures

- The complete document is prepared in a bounded buffer before the first byte reaches standard
  output. Exceeding the declared limit is a local failure that writes nothing to standard output.
- A write or flush failure on standard output exits nonzero, never appends a second document, and
  reports on standard error when that stream still works.
- Echoed untrusted tokens on standard error are cut to a declared scalar prefix with an ellipsis;
  non-Unicode and oversized argument lists are described, never echoed.
- Standard error diagnostics are bounded to one cause and one hint per failure; read paths print
  no progress.

## Streamed records

- A command that emits many results over time writes one JSON record per line. Every record names
  its kind in the envelope's `kind` member; the stream ends with one terminal record stating why it
  ended.
- A deadline, stall, or channel loss ends the stream with a typed terminal record and a nonzero
  exit; a partial stream is never presented as success.
- Records within one stream keep the source order, and a record is never split across lines.
- Under `text`, a streamed command renders each record as it arrives with the same escaping rules.

## Localization

- Standard error diagnostics, help, and the `text` projection are localized under
  [Rust](../RUST.md#localized-product-copy); `json` documents, schema identifiers, enum values,
  completion scripts, and exit codes are identical under every locale.
- A help hint names a real path, spelled exactly as the grammar authority spells it, that exits
  `0` without a runtime.
- Every diagnostic exists in both shipped locales in the same change.
