const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const monotonic = platform.monotonic;
const subject = platform.process;
const reads = subject.testing.process_reads;
const allocator = std.testing.allocator;

/// How long the test waits for what must come; a loaded computer takes long to run a thread.
const patience_ns: u64 = 60 * std.time.ns_per_s;

/// A program that runs until it is ended, its output drained as the Host drains it.
const Waiting = struct {
    process: subject.Process,
    reader: std.Thread,

    fn start(self: *Waiting) !void {
        const windows = builtin.os.tag == .windows;
        const executable = if (windows)
            try subject.environmentVariableOwned(allocator, "ComSpec")
        else
            try allocator.dupe(u8, "/bin/sh");
        defer allocator.free(executable);
        self.process = try subject.Process.spawn(allocator, .{
            .arguments = if (windows) &.{ "/D", "/S", "/C", "ping -t 127.0.0.1 >nul" } else &.{ "-c", "sleep 600" },
            .columns = 80,
            .current_directory = null,
            .environment = &.{},
            .executable = executable,
            .rows = 24,
        });
        errdefer {
            self.endProgram();
            self.process.deinit();
        }
        self.reader = try std.Thread.spawn(.{}, drain, .{&self.process});
        self.process.registerReaderThread(self.reader.getHandle());
    }

    fn drain(process: *subject.Process) void {
        var buffer: [1024]u8 = undefined;
        while (true) if ((process.read(&buffer) catch return) == 0) return;
    }

    fn endProgram(self: *Waiting) void {
        self.process.forceTerminate() catch {};
        while (!(self.process.processTreeContained() catch true)) monotonic.sleep(5 * std.time.ns_per_ms);
        _ = self.process.wait() catch {};
        self.process.finishPtyAfterChildExit() catch {};
        self.process.releaseProcessIdentity() catch {};
    }

    fn end(self: *Waiting) void {
        self.endProgram();
        self.process.abortRead() catch {};
        self.reader.join();
        self.process.deinit();
    }
};

test "a process read that does not return holds neither its caller nor its ending terminal" {
    switch (builtin.os.tag) {
        .windows, .linux, .macos => {},
        else => return error.SkipZigTest,
    }
    var waiting: Waiting = undefined;
    try waiting.start();
    var ended = false;
    defer if (!ended) waiting.end();
    const process = &waiting.process;
    const timer = try monotonic.Timer.start();

    var first: reads.HoldType = .{};
    defer first.release();
    process.reads.hold = &first;
    try std.testing.expectError(error.ProcessSampleUnavailable, subject.sampleProcesses(process, allocator));
    // Until that read has finished, the terminal starts no other.
    while (first.arrivals() == 0 and timer.read() < patience_ns) monotonic.sleep(std.time.ns_per_ms);
    try std.testing.expectError(error.ProcessSampleUnavailable, subject.sampleProcesses(process, allocator));
    try std.testing.expectEqual(@as(usize, 1), first.arrivals());

    first.release();
    const sampled = while (timer.read() < patience_ns) {
        var sample = subject.sampleProcesses(process, allocator) catch |err| switch (err) {
            error.ProcessSampleUnavailable => {
                monotonic.sleep(5 * std.time.ns_per_ms);
                continue;
            },
            else => return err,
        };
        defer sample.deinit();
        if (sample.processes.len > 0) break true;
    } else false;
    try std.testing.expect(sampled);

    // The terminal ends while a read is held, which then finishes and frees what it read with.
    var second: reads.HoldType = .{};
    defer second.release();
    process.reads.hold = &second;
    try std.testing.expectError(error.ProcessSampleUnavailable, subject.sampleProcesses(process, allocator));
    const late = process.reads.late.?.read;
    _ = late.references.fetchAdd(1, .monotonic);
    waiting.end();
    ended = true;
    second.release();
    while (late.references.load(.acquire) != 1 and timer.read() < patience_ns) monotonic.sleep(std.time.ns_per_ms);
    try std.testing.expectEqual(@as(u8, 1), late.references.load(.acquire));
    reads.releaseRead(late);
}
