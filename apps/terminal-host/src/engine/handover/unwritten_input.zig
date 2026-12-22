//! The `input` section: what the exporting Host accepted for a program that leaves it unread, so
//! it is not written yet.
const std = @import("std");
const wire = @import("wire.zig");

const Error = wire.Error;
const Allocation = std.mem.Allocator.Error;

/// Where an entry is from, which decides what it is charged to and how the writer orders it.
pub const Source = enum { client, reply, bulk_reply };

pub const Entry = struct {
    source: Source,
    bytes: []const u8,
};

pub const max_entries = 16 * 1024;
pub const max_bytes = 8 * 1024 * 1024;

const SourceCode = wire.Code(Source, &.{ .client, .reply, .bulk_reply });
/// The shortest entry: its code, its length, and one byte.
const min_entry_bytes = 6;

pub fn encode(out: wire.Writer, entries: []const Entry) (Error || Allocation)!void {
    if (entries.len == 0 or entries.len > max_entries) return error.InvalidRecord;
    try out.int(u16, @intCast(entries.len));
    var total: usize = 0;
    for (entries) |entry| {
        total += entry.bytes.len;
        if (entry.bytes.len == 0 or total > max_bytes) return error.InvalidRecord;
        try out.int(u8, SourceCode.encode(entry.source));
        try out.counted(u32, entry.bytes);
    }
}

/// The list lives in `arena` and each entry's bytes borrow `payload`.
pub fn decode(arena: std.mem.Allocator, payload: []const u8) (Error || Allocation)![]const Entry {
    var in: wire.Reader = .init(payload);
    const entries = try arena.alloc(Entry, try in.count(u16, max_entries, min_entry_bytes));
    if (entries.len == 0) return error.InvalidRecord;
    var total: usize = 0;
    for (entries) |*entry| {
        entry.* = .{
            .source = try SourceCode.decode(try in.int(u8)),
            .bytes = try in.counted(u32, max_bytes - total),
        };
        if (entry.bytes.len == 0) return error.InvalidRecord;
        total += entry.bytes.len;
    }
    try in.finish();
    return entries;
}
