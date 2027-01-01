//! OSC 7501 program status: the parser of a report's root record. `program_sequences.zig` finds the
//! reports in child output.
//!
//! The grammar follows the Program Status specification
//! (https://www.superlogical.com/rex/docs/build/program-status). Only the root record is
//! retained; records with an `id` and every display field are validated and then dropped.
const std = @import("std");
const protocol = @import("terminal-protocol");
const program_sequences = @import("program_sequences.zig");

pub const State = protocol.TerminalProgramStatusState;

/// The effect of one report on the root record.
pub const Report = union(enum) {
    set: State,
    clear,
};

const Field = enum { state, id, app, msg, title };

/// Parses one report body. Returns null when the report must be ignored: a missing or unknown
/// state, a record other than the root, or an exceeded limit, undecodable base64, or control
/// text, which discards the whole report. A pair without `=`, with an empty or non-`[a-z]` key,
/// or with a byte outside the value set is skipped; unknown keys are ignored, and a repeated key
/// keeps its last value.
pub fn parse(body: []const u8) ?Report {
    var values: [std.enums.values(Field).len]?[]const u8 = @splat(null);
    var pairs = std.mem.splitScalar(u8, body, ':');
    while (pairs.next()) |text| {
        const pair = program_sequences.Pair.parse(text) orelse continue;
        if (pair.key.len > 16) return null;
        const field = std.meta.stringToEnum(Field, pair.key) orelse continue;
        values[@intFromEnum(field)] = pair.value;
    }
    if (values[@intFromEnum(Field.app)]) |app| if (app.len > 32) return null;
    if (values[@intFromEnum(Field.msg)]) |msg| if (!validText(msg, 2732, 2048)) return null;
    if (values[@intFromEnum(Field.title)]) |title| if (!validText(title, 256, 192)) return null;
    // Any id, valid or not, addresses no root effect: a child record or an ignored report.
    if (values[@intFromEnum(Field.id)] != null) return null;
    const state = values[@intFromEnum(Field.state)] orelse return null;
    if (std.mem.eql(u8, state, "clear")) return .clear;
    return .{ .set = std.meta.stringToEnum(State, state) orelse return null };
}

/// Base64 text within its encoded and decoded limits.
fn validText(encoded: []const u8, max_encoded: usize, comptime max_decoded: usize) bool {
    if (encoded.len > max_encoded) return false;
    var buffer: [max_decoded]u8 = undefined;
    return program_sequences.decodeText(encoded, &buffer) != null;
}
