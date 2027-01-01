# File Bar contract

## Authority

This directory is the language-neutral authority for the records a Client and a Server exchange for
the File Bar under the `files`, `files-edit`, `files-graph`, `files-history`, `files-line-counts`,
`files-search` and `files-terminal` capabilities, and for the record of an Agent conversation under
`agent-conversation-record`: OBFB, the record OBWP stream frames carry, and the JSON of every
operation they add.

| File                                                                                                             | Content                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| This README                                                                                                      | Records, JSON rules, compatibility and the corpus format               |
| [`v1/files.schema.json`](v1/files.schema.json)                                                                   | JSON Schema 2020-12 of every request, result, error and notice         |
| [`v1/files-conformance-v1.json`](v1/files-conformance-v1.json)                                                   | Operations, bounds, and valid and invalid records and documents        |
| [`v1/files-edit-conformance-v1.json`](v1/files-edit-conformance-v1.json)                                         | The same for what `files-edit` adds                                    |
| [`v1/files-graph-conformance-v1.json`](v1/files-graph-conformance-v1.json)                                       | The same for what `files-graph` adds, and samples of a graph           |
| [`v1/files-history-conformance-v1.json`](v1/files-history-conformance-v1.json)                                   | The same for what `files-history` adds                                 |
| [`v1/files-line-counts-conformance-v1.json`](v1/files-line-counts-conformance-v1.json)                           | The same for what `files-line-counts` adds                             |
| [`v1/files-search-conformance-v1.json`](v1/files-search-conformance-v1.json)                                     | The same for what `files-search` adds                                  |
| [`v1/agent-conversation-conformance-v1.json`](v1/agent-conversation-conformance-v1.json)                         | The same for what `agent-conversation-record` adds                     |
| [`workbench-multiplex-files-conformance-v1.json`](../workbench/v1/workbench-multiplex-files-conformance-v1.json) | OBWP stream messages that carry OBFB records, valid only under `files` |

`crates/files-protocol` is the Rust binding, which `orchbee-server`, `orchbee-files` and the Rust
OBWP multiplex use. The web Client's binding has two parts. Its OBWP stream codec in
`apps/web/src/workbench-client/server-connection/` holds `files-record-codec.ts`, which checks and
frames records. Its file sessions in `apps/web/src/workbench-client/server-workbench/file-session/`
hold `files-json.ts`, which applies the JSON rules, and `files-contract.ts`, which reads and writes
the JSON of the operations they send. Bindings are independent implementations of this contract
and consume the corpora unchanged.

The contract is frozen: its corpora are among the connection registry's
[frozen fixtures](../connection/README.md#frozen-fixtures), which the first release that offers the
File Bar seals. Additions arrive under new capability names, and released records never change.

## Records

An OBFB record is a 12-byte header, `OBFB`, u16 version 1, u16 kind and u32 body length, all big
endian, followed by exactly that many body bytes.

| Kind      | Travels in                                  | Body                                                                     | Bound           |
| --------- | ------------------------------------------- | ------------------------------------------------------------------------ | --------------- |
| 1 Request | Client StreamOpen in Request or Events mode | Request JSON                                                             | 1 B – 16 KiB    |
| 2 Result  | Server StreamFrame Result                   | Result or error JSON                                                     | 1 B – 128 KiB   |
| 3 Notice  | Server StreamFrame Snapshot or Update       | Notice JSON                                                              | 1 B – 128 KiB   |
| 4 Put     | Client StreamOpen in Request mode           | u64 transfer, u64 offset, u8 flags, data                                 | 128 KiB of data |
| 5 Chunk   | Server StreamFrame Result                   | u64 transfer, u64 offset, u8 flags, u8 line ending, digest on flag, data | 128 KiB of data |

- A transfer is nonzero; offsets may be any u64.
- Put flags are 0, 1 (`last`) or 3 (`last` and `commit`).
- A Chunk that does not end its read has flags 0 and line ending 0. The final Chunk sets `last` (1)
  and may set `changed` (2), when the file's modification time or size moved during the read, and
  `digest` (4), when 32 bytes of SHA-256 over the file bytes the read consumed follow the line
  ending, which a text read reports so a later save can send it back as its precondition. Its line
  ending is 1 (none), 2 (LF) or 3 (CRLF).
- Any other kind, flag, line ending, length or placement is invalid, and a decoder refuses the
  record rather than skipping it.

## JSON

Every body is one JSON object under the [`OBHS` payload rules](../connection/README.md): UTF-8
without a byte order mark, no repeated member at any depth, at most 32 levels of nesting, and no
second value. Beyond the schema, bindings enforce:

- String bounds in UTF-8 bytes where the schema counts characters: paths at most 4,096 bytes and
  every other `maxLength` as bytes. The corpus marks the cases only a binding refuses as
  `"boundary": "binding"`.
- The record bounds: 16 KiB for a request and 128 KiB for a result or notice.
- `null` only where the schema names it; an optional member is absent instead.
- An integer may be spelled `1.0` or `1e0`, as JSON Schema admits; encoders write it without a
  fraction or exponent and omit an optional boolean that is false.

Each request names `op` and `workspaceId`. A Result carries either the operation's result or
`{"error": …}`; a subscription and `fs.read-chunk` answer with a Result only to fail. The corpus
`operations` table names, for every operation, its stream mode, the least Session grant, whether
it may name a Workspace that has closed, and the definitions of its result and notices.

Under `files-terminal`, `workspaceId` may instead name one of the Session's terminals by its
Presentation, which then stands for a Workspace of its own: its files are those of the machine that
runs the terminal, its root is the terminal's working directory, and a terminal the Session no
longer has is a Workspace that closed. It adds no record, operation or JSON, so it has no corpus.

Under `agent-conversation-record`, which requires `files-terminal`, `fs.follow` names a terminal and
the record its Agent keeps of the conversation, as the connection's Panel Agent `conversation`
stream names it, or a file in the folder that stream names. Its Snapshot and each Update state the
file as it is now: `epoch`, `size` and `mtimeMs`. `epoch` counts the files the path held since the
follow started, from 0, and grows when the file shrank or another file took its place, whose bytes
then count from offset 0. While the follow stays open, `fs.read` of its path reads that file on the
terminal's machine, wherever the terminal's root is; a read transfer opened that way serves no chunk
once the follow ended. The Server relays `fs.follow` only while that `conversation` stream stays
open and ends the follow when the stream closes or names another record. Updates of a collapsed
follow fold into the latest.

## Compatibility

- A Server closes a stream whose `op` it does not serve with StreamClose Unsupported, and one whose
  request breaks the operation's rules with StreamClose InvalidRequest. A request that needs a
  capability the connection's handshake answer does not list closes as unsupported too: without
  `files-edit`, every `files-edit` operation, `fs.grant` with source `save-as` and `fs.read` of an
  export; without `files-graph`, every `files-graph` operation; without `files-history`, every
  `files-history` operation and `fs.read` of a Local History entry; without `files-line-counts`,
  `git.line-counts`; without `files-search`, every `files-search` operation and `fs.stat` and
  `fs.grant` with source `quick-open`; without `agent-conversation-record`, `fs.follow`. A Server
  without `files-terminal` denies a request that names a terminal, as one naming a Workspace it
  never had.
- A Client treats an error code it does not know as `failed`, a `reason` or `gitErrorCode` it does
  not know as absent, and a notice it cannot read as absent. `remote-disconnected` is the Client's
  own code and never crosses the wire.

## Corpus

Each capability has one corpus, which names it as `capability` and holds `bounds`, `operations`,
and `records`, `requests`, `replies`, `notices` and `graphs`, each with `valid` and `invalid` cases;
`requests` also lists `unsupported` cases. A corpus leaves out the sections its capability adds
nothing to.

- `operations` lists the operations the capability adds. Every valid request needs exactly that
  capability; a reply case may name an earlier capability's operation whose results it extends,
  such as `request.outcome`.
- A record case names its `place`: `request-open`, `events-open`, `result-frame` or `notice-frame`.
  A valid case also states the decoded `record`, with u64 values as decimal strings and data as
  hexadecimal.
- A document case holds `json`, a JSON value, or `text`, JSON text a value cannot hold, such as a
  repeated member. Reply and notice cases name their `op`, and notice cases their `kind`,
  `snapshot` or `update`.
- A graph case holds, as `json`, the content a `git.graph` read transfer carries as UTF-8,
  `gitGraphContent` in the schema. `orchbee-files` writes it and a Client reads it; the Rust binding
  has no type for it.
- A binding admits exactly the valid cases and encodes each decoded record to its bytes. The schema
  admits exactly the valid `json` cases, except those marked `"boundary": "binding"`.
