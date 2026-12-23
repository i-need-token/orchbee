//! Whose a command of Codex is. A wrong answer lists one person's server under another terminal, or
//! lets a stop reach a program that no terminal here asked for.

const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const subject = platform.testing.codex_commands;
const table = platform.process_table;

const root = if (builtin.os.tag == .windows) "C:\\code" else "/code";

test "a command goes to the window in the deepest folder that holds its own" {
    const windows = [_]subject.Window{
        .{ .terminal = 3, .folder = root },
        .{ .terminal = 2, .folder = root ++ "/shop" },
        .{ .terminal = 1, .folder = root ++ "/shop/" },
        .{ .terminal = 4, .folder = root ++ "/docs" },
        .{ .terminal = null, .folder = root ++ "/docs" },
    };
    const find = subject.testing.findFn;
    const terminal = struct {
        fn at(place: u16) subject.Place {
            return .{ .terminal = place };
        }
    }.at;
    try std.testing.expectEqual(terminal(1), find(&windows, root ++ "/shop/web"));
    try std.testing.expectEqual(terminal(3), find(&windows, root ++ "/shop-2"));
    try std.testing.expectEqual(subject.Place.outside, find(&windows, root ++ "/docs"));
    try std.testing.expectEqual(subject.Place.unknown, find(&windows, "/elsewhere"));
    if (builtin.os.tag == .windows)
        try std.testing.expectEqual(terminal(1), find(&windows, "\\\\?\\c:\\Code\\shop\\web"));
}

test "only what a server of Codex runs is a command, also once what started it is gone" {
    var arena: std.heap.ArenaAllocator = .init(std.testing.allocator);
    defer arena.deinit();
    var texts: table.Texts = .{ .allocator = arena.allocator() };
    var reading: subject.Reading = .{};
    const Process = struct { pid: u32, parent: ?u32 = null, runs: ?[]const u8 = null, named: bool = false, contained: bool = false };
    for ([_]Process{
        .{ .pid = 10, .runs = "\"\\\\?\\C:\\x\\codex.exe\" app-server --listen unix:// --managed-daemon" },
        .{ .pid = 11, .parent = 10 },
        .{ .pid = 12, .parent = 11, .named = true },
        .{ .pid = 13, .parent = 9, .named = true },
        .{ .pid = 14, .parent = 13 },
        .{ .pid = 15, .parent = 9 },
        // The server of an editor runs its own commands.
        .{ .pid = 20, .runs = "/opt/codex app-server" },
        .{ .pid = 21, .parent = 20, .named = true },
        .{ .pid = 30, .contained = true },
        .{ .pid = 31, .parent = 30, .named = true },
    }) |process| {
        const identity: table.Identity = .{ .pid = process.pid, .creation_time = process.pid };
        const text = try texts.of(identity, 1);
        text.codex = process.named;
        text.command = process.runs;
        if (process.runs != null) try reading.note(arena.allocator(), process.pid, null, text);
        try reading.see(arena.allocator(), identity, process.parent, process.contained);
    }
    try std.testing.expect(reading.served);
    for ([_]struct { u32, ?u32 }{ .{ 10, null }, .{ 11, 11 }, .{ 12, 11 }, .{ 13, 13 }, .{ 14, 13 }, .{ 15, null }, .{ 21, null }, .{ 31, null } }) |case| {
        const command = reading.commandOf(&texts, case[0]);
        try std.testing.expectEqual(case[1], if (command) |identity| identity.pid else null);
    }
}
