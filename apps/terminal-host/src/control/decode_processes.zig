//! The `terminal-processes` capability's requests on `worker-host`.

const std = @import("std");
const control_wire = @import("wire.zig");
const decode_common = @import("decode_common.zig");

pub const max_ended_processes = 256;

/// `ReadProcesses`.
pub const Read = struct {
    /// Goes on with the sample `sample` from its row `offset`; null starts over.
    after: ?struct { offset: u32, sample: u64 },
    /// The latest sample the reader has whole, whose images and commands it does not need again.
    known: u64,
    /// Whether the reader wants the ports of programs outside the terminals.
    others: bool,
};

pub const Process = struct {
    pid: u32,
    creation_time: u64,
};

/// `EndProcesses`.
pub const End = struct {
    owner: Owner,
    force: bool,
    count: usize,
    storage: [max_ended_processes]Process,

    pub const Owner = union(enum) {
        terminal: [16]u8,
        /// The terminal the processes' own environment names.
        environment: [32]u8,
    };

    pub fn processes(self: *const End) []const Process {
        return self.storage[0..self.count];
    }
};

const WireAfter = struct {
    offset: u32,
    sample: []const u8,
};

const WireRead = struct {
    after: ?WireAfter = null,
    known: ?[]const u8 = null,
    others: bool,
};

const WireProcess = struct {
    creationTime: []const u8,
    pid: u32,
};

const WireEnd = struct {
    environment: ?[]const u8 = null,
    force: bool,
    processes: []const WireProcess,
    terminalId: ?[]const u8 = null,
};

pub fn decodeRead(allocator: std.mem.Allocator, payload: []const u8) decode_common.Error!decode_common.Decoded(WireRead, Read) {
    var parsed = try control_wire.decode(WireRead, allocator, payload);
    errdefer parsed.deinit();
    const wire = parsed.value;
    return .{ .parsed = parsed, .value = .{
        .after = if (wire.after) |after| .{
            .offset = after.offset,
            .sample = try decode_common.parsePositiveCanonicalU64(after.sample),
        } else null,
        .known = if (wire.known) |known| try decode_common.parsePositiveCanonicalU64(known) else 0,
        .others = wire.others,
    } };
}

pub fn decodeEnd(allocator: std.mem.Allocator, payload: []const u8) decode_common.Error!decode_common.Decoded(WireEnd, End) {
    var parsed = try control_wire.decode(WireEnd, allocator, payload);
    errdefer parsed.deinit();
    const wire = parsed.value;
    if (wire.processes.len == 0 or wire.processes.len > max_ended_processes) return error.InvalidField;
    const owner: End.Owner = if (wire.terminalId) |text| owner: {
        if (wire.environment != null) return error.InvalidField;
        var id: [16]u8 = undefined;
        if (!lowerHex(text)) return error.InvalidIdentifier;
        _ = std.fmt.hexToBytes(&id, text) catch return error.InvalidIdentifier;
        break :owner .{ .terminal = id };
    } else owner: {
        const text = wire.environment orelse return error.InvalidField;
        if (!lowerHex(text)) return error.InvalidIdentifier;
        break :owner .{ .environment = text[0..32].* };
    };
    var value: End = .{ .owner = owner, .force = wire.force, .count = wire.processes.len, .storage = undefined };
    for (wire.processes, value.storage[0..wire.processes.len]) |process, *target| {
        if (process.pid == 0) return error.InvalidField;
        target.* = .{ .pid = process.pid, .creation_time = try decode_common.parsePositiveCanonicalU64(process.creationTime) };
    }
    return .{ .parsed = parsed, .value = value };
}

fn lowerHex(text: []const u8) bool {
    if (text.len != 32) return false;
    for (text) |byte| switch (byte) {
        '0'...'9', 'a'...'f' => {},
        else => return false,
    };
    return true;
}
