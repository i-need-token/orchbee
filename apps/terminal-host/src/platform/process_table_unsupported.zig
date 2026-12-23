//! The process table where no reader exists: every reading fails and nothing is ended.

const std = @import("std");
const table = @import("process_table.zig");

pub const Containment = void;
pub const ends_gracefully = false;

pub fn hold(_: anytype) ?table.Held {
    return null;
}

pub fn release(_: *Containment) void {}

pub fn now() u64 {
    return 0;
}

pub const Reader = struct {
    pub fn init(_: std.mem.Allocator) Reader {
        return .{};
    }
    pub fn deinit(_: *Reader) void {}
    pub fn read(_: *Reader, _: *table.Texts, _: std.mem.Allocator, _: *const table.Roster, _: *table.Sample) !void {
        return error.ProcessTableUnavailable;
    }
};

pub fn end(_: std.mem.Allocator, _: table.Claim, _: table.Identity, _: bool) table.Ended {
    return .refused;
}

pub fn endMember(_: anytype, _: std.mem.Allocator, _: table.Identity, _: bool) table.Ended {
    return .refused;
}

pub fn force(_: table.Identity) void {}
