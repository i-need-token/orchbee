//! The `program-resume` section: the token a running terminal's programs prove their OSC 7577
//! reports with, and what each process last reported. A terminal that loses it only loses its
//! programs' reports, so no import refuses a record over it.
const std = @import("std");
const Command = @import("terminal-host-model").resume_evidence.Command;
const program_resume = @import("../program_resume.zig");
const wire = @import("wire.zig");

const Error = wire.Error;
const Allocation = std.mem.Allocator.Error;
const Records = program_resume.Records;

const held_command: u8 = 1;
const held_nothing: u8 = 2;
const held_unknown: u8 = 3;
/// A pid, a time, and what is held.
const min_record_bytes = 4 + 8 + 1;

/// Writes `records`, whose terminal has a token.
pub fn encode(out: wire.Writer, records: Records) (Error || Allocation)!void {
    try out.bytes(&(records.token orelse return error.InvalidRecord));
    try out.int(u8, @intCast(records.count));
    for (records.slice()) |record| {
        try out.int(u32, record.pid);
        try out.int(u64, record.time);
        switch (record.held) {
            .command => |command| {
                try out.int(u8, held_command);
                try out.counted(u16, command.words);
                try out.flag(command.directory != null);
                if (command.directory) |directory| try out.counted(u16, directory);
            },
            .nothing => try out.int(u8, held_nothing),
            .unknown => try out.int(u8, held_unknown),
        }
    }
}

/// The records' text borrows `payload`.
pub fn decode(payload: []const u8) Error!Records {
    var in: wire.Reader = .init(payload);
    var records: Records = .{ .token = try in.array(program_resume.token_bytes) };
    if (!program_resume.isToken(&records.token.?)) return error.InvalidRecord;
    for (0..try in.count(u8, program_resume.max_records, min_record_bytes)) |index| {
        const pid = try in.int(u32);
        if (pid == 0) return error.InvalidRecord;
        records.items[index] = .{
            .pid = pid,
            .time = try in.int(u64),
            .held = switch (try in.int(u8)) {
                held_command => .{ .command = try decodeCommand(&in) },
                held_nothing => .nothing,
                held_unknown => .unknown,
                else => return error.InvalidRecord,
            },
        };
        records.count += 1;
    }
    try in.finish();
    return records;
}

fn decodeCommand(in: *wire.Reader) Error!Command {
    const words = try in.counted(u16, program_resume.max_command_bytes);
    const command: Command = .{
        .words = words,
        .directory = if (try in.flag()) try in.counted(u16, program_resume.max_command_bytes) else null,
    };
    return if (program_resume.isValid(command)) command else error.InvalidRecord;
}
