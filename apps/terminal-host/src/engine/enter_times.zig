//! When Enter was pressed in a terminal. An Agent writes down when it was sent a message, so of
//! several that share one folder and one store the Server finds the one in whose terminal Enter was
//! pressed just then. Nothing else of what was typed is kept.
const std = @import("std");

/// The presses held, the latest ones.
pub const max_times = 32;

const paste_start = "\x1b[200~";
const paste_end = "\x1b[201~";

pub const EnterTimes = struct {
    /// Unix milliseconds. The next one goes to `count % max_times`, over the oldest.
    ring: [max_times]u64 = undefined,
    count: usize = 0,

    pub fn note(self: *EnterTimes, at: u64) void {
        self.ring[self.count % max_times] = at;
        self.count += 1;
    }

    /// The times held, in the order of the presses.
    pub fn copy(self: *const EnterTimes, allocator: std.mem.Allocator) error{OutOfMemory}![]u64 {
        const held = @min(self.count, max_times);
        const times = try allocator.alloc(u64, held);
        for (times, self.count - held..) |*time, index| time.* = self.ring[index % max_times];
        return times;
    }
};

/// Whether `input`, as it goes to the program, presses Enter outside a bracketed paste.
pub fn pressesEnter(input: []const u8) bool {
    var rest = input;
    while (std.mem.indexOf(u8, rest, paste_start)) |start| {
        if (holdsEnter(rest[0..start])) return true;
        const end = std.mem.indexOfPos(u8, rest, start, paste_end) orelse return false;
        rest = rest[end + paste_end.len ..];
    }
    return holdsEnter(rest);
}

/// The carriage return, or the key as the Kitty keyboard protocol (`CSI 13 … u`, `CSI 57414 … u` on
/// the keypad) and xterm's modifyOtherKeys (`CSI 27 ; … ; 13 ~`) write it. A release is no press.
fn holdsEnter(input: []const u8) bool {
    if (std.mem.indexOfScalar(u8, input, '\r') != null) return true;
    var rest = input;
    while (std.mem.indexOf(u8, rest, "\x1b[")) |start| {
        rest = rest[start + 2 ..];
        const end = std.mem.indexOfNone(u8, rest, "0123456789:;") orelse return false;
        var fields = std.mem.splitScalar(u8, rest[0..end], ';');
        const key = std.mem.sliceTo(fields.first(), ':');
        switch (rest[end]) {
            'u' => if (std.mem.eql(u8, key, "13") or std.mem.eql(u8, key, "57414")) {
                if (!std.mem.endsWith(u8, fields.next() orelse "", ":3")) return true;
            },
            '~' => if (std.mem.eql(u8, key, "27")) {
                _ = fields.next();
                if (std.mem.eql(u8, fields.rest(), "13")) return true;
            },
            else => {},
        }
    }
    return false;
}
