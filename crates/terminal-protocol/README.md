# Terminal protocol Rust binding

The language-neutral [Terminal authority](../../schemas/terminal/README.md) owns the wire
reference, version policy, constant registry and fixtures. This independent Rust binding reads
those fixtures directly; its private registry test compares production constants without adding
public test-only exports.

## Shared SGR style projection

`terminal_sgr_style` formats one validated cell style without allocation. Native CLI terminal
export and Server event matching share its canonical reset, flags, underline, RGB and ANSI-index sequences.
These sequences describe captured styles, without claiming historical PTY input-byte identity.

This crate decodes and validates the bounded terminal frame and row-window contracts used by native
runtime owners. It performs no process, viewer, file or terminal I/O.

## Exit-code display

`format_exit_code` renders process exit codes as signed 32-bit decimal in human-facing native
output. Unsigned Windows statuses such as `4294967295` display as `-1`; already signed codes and
ordinary success/failure codes retain their values. Wire and JSON numeric fields stay unchanged.

## Bounded frame metadata

The text-frame decoder exposes each row's existing prompt class and the existing extension-4
completion fact: exactly 25 bytes, with positive sequence and completion timestamp, duration in
milliseconds, and one-byte exit code. Duplicate completion or graphics extensions reject the frame.
Extension-2 carries one OBKG generation 1 Kitty graphics record, decoded strictly into
`TerminalGraphics`: owned images (gray, gray-alpha, RGB or RGBA, shared behind an `Arc`) and absolute
placements. A malformed record, an unknown image reference, an out-of-bounds crop, or a
placement-only update inside a terminal snapshot rejects the whole frame, as the packaged
TypeScript store does. `graphics_present` summarizes the decoded record and survives a consumer
taking `graphics` out of the frame. An omitted graphics extension means unchanged on a delta, not
empty. Projection owners carry that state forward and resolve a placement-only update against
their retained resource revision. Tail presentation uses these facts without inventing a
terminal-output heuristic. Completion eligibility, deduplication and notification delivery belong
to clients. Frame-extension tests own malformed and boundary cases.

A render-detail OBRW window validates its complete graphics snapshot at decode and copies its
pixels only when a consumer asks through `TerminalRenderRowWindow::graphics`; its placement rows
count from the window's first row.

## Revision-admitted text selection

`extract_terminal_text_selection` extracts inclusive endpoints from an already captured
`TerminalTextWindowRows`. It checks dimensions, total rows, contiguous row identity, endpoint
membership, the 4096-row span and the caller's UTF-8 byte bound. Wide glyphs and combining tails
are selected once; only proven soft-wrap continuations join without a newline. Hard line ends trim
trailing spaces. Invalid or incomplete windows return a protocol error without partial text.

The caller owns physical source membership, content-revision admission and viewer cleanup. Native
CLI selection and Server configured plugin commands share this pure extractor; their different
output/context byte budgets remain explicit at those boundaries.

## Transport registry lookup

The transport registry has unique, strictly increasing numeric kinds, checked at compile time
before binary-search lookup. Kind 79 admits the existing correlated `ReadProcessInfo` request and
response as control JSON; kinds 80/81 retain their graphics-image contracts. Kinds 82/83 carry
`StageTerminalOutput` and its `TerminalOutputStaged` receipt as raw bytes; `output_staging` encodes
the request and decodes the receipt for the Worker, and the Host owns the output grammar. Kind 84 carries `PromptLineInput`, a raw-bytes request answered by `InputAccepted`; the codec refuses unknown flag bits, nonzero reserved bytes, and content that is empty, over 256 KiB, invalid UTF-8, or holds a C0 control or DEL. `TypedFailure::reason` is the `TypedFailureReason` its code allows: the `PromptUnconfirmedReason` that a `prompt-unconfirmed` refusal requires, or the optional `SpawnFailureReason` of a `spawn-failed` failure; encoding and decoding refuse any other pairing and a present `null`. `ReadProcessInfo::include_launch_kind` asks for `TerminalProcessInfo::launch_kind`, which the response carries only when asked. `PROMPT_LINE_QUIET_MILLISECONDS` mirrors the registry's quiet period: the Host refuses a younger prompt as retryable `settling` instead of waiting, so a sender waits that long and retries once. Kind 85 carries [`ScreenGatedKeyInput`](../../schemas/terminal/references/protocol.md#runtime-binding). The Rust binding includes the Enter, hold and UTF-8 prompt forms. `SCREEN_GATE_QUIET_MILLISECONDS` mirrors the Host's quiet period. Kind 88 carries [`RegionGatedKeyInput`](../../schemas/terminal/references/protocol.md#runtime-binding): one `RegionGatedKey`, pressed up to `MAXIMUM_REGION_GATED_PRESSES` times where it only moves or deletes, or one paste, decided on a `ScreenRegion` whose digest the sender computes. Process-info payload
round trips also pass through transport encoding and decoding with correlation and Host epoch,
so a registered payload cannot silently become an unknown required transport message. Event roles
remain rejected and the existing payload bounds remain unchanged.

## Malformed binary input

Each binary decoder with a canonical fixture rejects malformed bytes without panicking, including
payload decoders reached through the envelope. An accepted transport envelope
re-encodes to exactly its record except for reported and ignored optional flag bits; accepted
input messages and selection-export chunks re-encode to exactly their payload, so no malformed
variant is silently normalized. `tests/byte_mutation.rs` checks this over the canonical binary
fixtures with every single-byte mutation and seeded multi-edit cases, including inserted or
deleted bytes whose length fields are repaired so nested payload decoders are reached. A failure
prints its minimal edits; `ORCHBEE_PROTOCOL_MUTATION_SEED` explores another seed. OBTP stream
framing reads one length-checked record with blocking `read_exact` at each consumer, so
transport-record chunking is not a separate decoder state.

## Process samples

`TerminalProcessInfo` carries at most 256 rows, encoded as compact positional arrays and decoded
strictly by length. Each `TerminalProcess` has PID, creation time, nullable parent, a
`TerminalProcessConsole` (`attached`, `detached`, `none`, `unknown`), and nullable image, command
line, and current directory. A row without an image is opaque; consumers treat it as a live member
whose identity is known and whose program is not, never as absence. The binding validates shape
and bounds only; console meaning and sampling belong to the Host.

A Windows Host reports the process's own command line, and a POSIX Host the argument vector with
each argument quoted as Python's `shlex.quote` quotes it, joined by one space. A reader may run on
another system than the Host, as a Client on a Mac does for a terminal on a Windows computer, so
`TerminalProcess::arguments` never asks which system it was built for: `host_system` tells the
Host's from the image path, Windows text splits as the system's own `CommandLineToArgvW` splits it,
and POSIX text through `split_posix_command_line`. That one splits words as a POSIX shell would, but
admits only quoting that expands nothing: bare safe characters, single quotes, and double quotes
free of `"`, `\`, `$` and `` ` ``. Any other text, including a leading, trailing or doubled space,
decodes to `None`, so a reader treats it as unreadable rather than guessing.

## Read-only PNG decoding

Kinds 80/81 use graphics-image encoding (5) with borrowed `GraphicsDecodeRequest` and `GraphicsDecodeResult` views. The OBPI request has a 40-byte header with attachment, declared dimensions and exact PNG length; the OBPX result has a 56-byte header with attachment, terminal, dimensions and exact RGBA length. The binding checks nonzero identities, PNG header agreement, 1–4096 dimensions, 16 MiB input and 32 MiB decoded pixels. PNG content decoding and physical read authorization belong to Host; Worker and Server check envelope correlation, epoch and target before consuming pixels. This encoding has its own bound and does not broaden raw keyboard or paste limits.
