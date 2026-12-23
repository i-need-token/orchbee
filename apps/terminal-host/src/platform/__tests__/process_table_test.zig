//! Reads the real process table. Which program the kernel calls whose, and what an end reaches, no
//! compile for another system can judge, and a wrong answer ends a program nobody asked to end.

const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const monotonic = platform.monotonic;
const process = platform.process;
const subject = platform.process_table;

const allocator = std.testing.allocator;
const windows = builtin.os.tag == .windows;

/// A terminal whose shell runs one program that waits. Its output is drained as the Host drains it:
/// unread output can hold a macOS session leader's exit in the terminal's last close.
const Terminal = struct {
    process: process.Process,
    reader: std.Thread,

    fn start(self: *Terminal) !void {
        const shell: ?[]u8 = if (windows) try process.environmentVariableOwned(allocator, "ComSpec") else null;
        defer if (shell) |value| allocator.free(value);
        const arguments: []const []const u8 = if (windows)
            &.{ "/D", "/S", "/C", "ping -n 120 127.0.0.1 >nul" }
        else
            &.{ "-c", "sleep 120; :" };
        self.process = try process.Process.spawn(allocator, .{
            .arguments = arguments,
            .columns = 80,
            .current_directory = null,
            .environment = &.{},
            .executable = shell orelse "/bin/sh",
            .rows = 24,
        });
        errdefer {
            self.endAll();
            self.process.deinit();
        }
        self.reader = try std.Thread.spawn(.{}, drain, .{&self.process});
        self.process.registerReaderThread(self.reader.getHandle());
    }

    fn drain(source: *process.Process) void {
        var buffer: [1024]u8 = undefined;
        while (true) {
            const length = source.read(&buffer) catch return;
            if (length == 0) return;
        }
    }

    fn endAll(self: *Terminal) void {
        self.process.forceTerminate() catch {};
        for (0..400) |_| {
            if (self.process.processTreeContained() catch false) break;
            monotonic.sleep(5 * std.time.ns_per_ms);
        }
        _ = self.process.wait() catch {};
        self.process.finishPtyAfterChildExit() catch {};
        self.process.releaseProcessIdentity() catch {};
    }

    fn stop(self: *Terminal) void {
        self.endAll();
        self.process.abortRead() catch {};
        self.reader.join();
        self.process.deinit();
    }
};

fn waiting(sample: *const subject.Sample, terminal: u16) ?subject.Identity {
    for (sample.processes) |found| {
        if (found.owner != .terminal or found.owner.terminal != terminal) continue;
        const image = found.image orelse continue;
        if (std.ascii.endsWithIgnoreCase(image, if (windows) "\\ping.exe" else "/sleep")) return found.identity;
    }
    return null;
}

test "a reading gives each program and port to its owner, and an end reaches only what it names" {
    if (!windows and builtin.os.tag != .linux and builtin.os.tag != .macos) return error.SkipZigTest;
    var terminals: [2]Terminal = undefined;
    try terminals[0].start();
    defer terminals[0].stop();
    try terminals[1].start();
    defer terminals[1].stop();
    var roster: subject.Roster = .{ .allocator = allocator };
    defer roster.deinit();
    for (&terminals, 1..) |*terminal, id| {
        const held = subject.hold(&terminal.process) orelse return error.TestUnexpectedResult;
        try roster.terminals.append(allocator, .{ .id = @splat(@intCast(id)), .root_pid = held.root_pid, .containment = held.containment });
    }
    var reader: subject.Reader = .init(allocator);
    defer reader.deinit();
    var sequence: u64 = 0;

    // The test itself is the program outside both terminals that has a port.
    const address: std.Io.net.IpAddress = .{ .ip4 = .loopback(0) };
    var listener = try address.listen(std.testing.io, .{});
    defer listener.deinit(std.testing.io);
    const port = listener.socket.address.getPort();
    const own_pid: u32 = if (windows) std.os.windows.GetCurrentProcessId() else @intCast(std.c.getpid());

    const programs = for (0..400) |_| {
        sequence += 1;
        var sample = try reader.read(allocator, &roster, true, sequence);
        defer sample.deinit();
        const held = for (sample.listeners) |found| {
            if (found.port == port and found.family == .four) break found;
        } else return error.TestUnexpectedResult;
        try std.testing.expect(held.outside);
        try std.testing.expectEqual(@as(?u32, own_pid), held.pid);
        try std.testing.expect(held.image != null and held.command != null);
        if (waiting(&sample, 0)) |first| if (waiting(&sample, 1)) |second| break .{ first, second };
        monotonic.sleep(5 * std.time.ns_per_ms);
    } else return error.TestUnexpectedResult;

    // Nobody asked about other programs: none is read.
    sequence += 1;
    var quiet = try reader.read(allocator, &roster, false, sequence);
    defer quiet.deinit();
    for (quiet.listeners) |found| try std.testing.expect(!found.outside);

    // Whoever reads the samples forgets a program that one of them leaves out, so the next that lists
    // it has to describe it again, and only it.
    sequence += 1;
    roster.terminals.items.len = 1;
    var without = try reader.read(allocator, &roster, false, sequence);
    without.deinit();
    roster.terminals.items.len = 2;
    sequence += 1;
    var again = try reader.read(allocator, &roster, false, sequence);
    defer again.deinit();
    for (again.processes) |found| {
        if (found.owner == .terminal) try std.testing.expectEqual(found.owner.terminal == 1, found.first_sample == sequence);
    }

    const first: subject.Claim = .{ .terminal = &roster.terminals.items[0].containment };
    const second: subject.Claim = .{ .terminal = &roster.terminals.items[1].containment };
    var later = programs[0];
    later.creation_time += 1;
    for ([_]subject.Claim{ first, .listed }) |claim|
        try std.testing.expectEqual(subject.Ended.gone, subject.end(allocator, claim, later, true));
    for ([_]subject.Claim{ second, .{ .environment = @splat('0') } }) |claim|
        try std.testing.expectEqual(subject.Ended.foreign, subject.end(allocator, claim, programs[0], true));
    try std.testing.expectEqual(subject.Ended.ended, subject.end(allocator, first, programs[0], false));
    for (0..400) |_| {
        sequence += 1;
        var sample = try reader.read(allocator, &roster, false, sequence);
        defer sample.deinit();
        try std.testing.expectEqual(@as(?subject.Identity, programs[1]), waiting(&sample, 1));
        if (waiting(&sample, 0) == null) break;
        monotonic.sleep(5 * std.time.ns_per_ms);
    } else return error.TestUnexpectedResult;
}
