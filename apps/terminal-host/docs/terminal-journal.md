# Terminal journal

A terminal's journal is shared memory from which another Terminal Host rebuilds the terminal once its
own Host is gone, without an answer from that Host. It holds the terminal's
[handover record](handover-record.md) as it was at one moment, the base, and every byte its program
wrote since, the log, with the size of each resize at its place in the log. This reference owns the
journal's format, frame format `obtj` of the
[generation registry](../../../schemas/connection/README.md#generation-registry);
`src/engine/journal.zig` is its only writer and reader. The
[Keeper contract](../../../schemas/keeper/README.md#journals) owns how a Keeper takes a journal and
hands it on, and the [runtime model](runtime-model.md#terminal-journals) owns when a Host makes or
reads one.

## Compatibility

- This reference describes generation 1. A Host builds the terminal without a journal of another
  generation, and the registry keeps generation 1 supported in every 1.x release.
- The base follows the record's own [compatibility rules](handover-record.md#compatibility): a Host
  with another Ghostty takes the program's modes from it, starts blank screens, and applies the log to
  them.
- Any change to the layout is a new generation with its own stored sample.
  [`terminal-journal-1.obtj`](../src/engine/__tests__/fixtures/terminal-journal-1.obtj) is generation
  1's sample, which every later Host must read. It joins the registry's
  [frozen fixtures](../../../schemas/connection/README.md#frozen-fixtures) with the change that makes
  a Host offer the Keeper `journal`.

## Layout

A region is a pagefile-backed section on Windows, an anonymous file on Linux, and an unlinked shared
memory object on macOS, whose size is a multiple of 64 KiB. Integers are unsigned and little-endian,
and every offset counts from the region's start.

| Offset | Field         | Encoding | Rule                                                                      |
| ------ | ------------- | -------- | ------------------------------------------------------------------------- |
| 0      | Magic         | 4 bytes  | `OBTJ`                                                                    |
| 4      | Generation    | `u32`    | `1`                                                                       |
| 8      | Log offset    | `u32`    | At least 4096                                                             |
| 12     | Log capacity  | `u32`    |                                                                           |
| 16     | Base offset   | `u32`    | At least 4096                                                             |
| 20     | Base length   | `u32`    | At least 1; the base's bytes in the region                                |
| 24     | Record length | `u32`    | At least the base length, and at most the record's bound of 128 MiB       |
| 28     | Base ready    | `u32`    | Not `0` once the base is whole; a region without it is no journal yet     |
| 32     | Base time     | `u64`    | When the base was made, in Unix nanoseconds                               |
| 40     | Log length    | `u32`    | At most the log capacity                                                  |
| 44     | Resize count  | `u32`    | At most 336                                                               |
| 48     | Attempts      | `u32`    | How many Hosts began to rebuild the terminal and never said that they did |
| 52     | Reserved      | `u32`    | `0`                                                                       |
| 56     | Cut time      | `u64`    | `0` while the log misses nothing                                          |
| 64     | Resizes       | 12 bytes | One for each resize, in the log's order                                   |

- A resize is a `u32` position, how many bytes of the log were applied before it, and then `u16`
  columns, `u16` rows, `u16` cell pixel width, and `u16` cell pixel height, within the record's
  bounds for a geometry.
- The base is the record deflated without a wrapper, or the record itself when both lengths are equal.
  It names no terminal, holding, mark, or launch: whoever reads it learns those from the Keeper.
- The cut time is the first moment from which the log misses output or a resize, on the clock that
  every process of the computer shares: the performance counter on Windows, `CLOCK_UPTIME_RAW` on
  macOS, and `CLOCK_MONOTONIC` on Linux, in nanoseconds.
- A writer stores each length, count, and flag after the bytes it covers, so a Host that ends at any
  moment leaves a journal that reads as it was then.
- A region backs only what was written, and on Windows other parts of it cannot be read. A reader
  checks every field, and that what it covers lies inside the region, before it reads further.
