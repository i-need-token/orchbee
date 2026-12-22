//! The reader's undoable stop against scripted platform reads, at each cut of a corpus of
//! sequences. The real-PTY witnesses are in conpty_reader_pause_test.zig.
const harness = @import("runtime_harness.zig");
const screen_text = @import("screen_text.zig");
const ScriptedOutput = @import("scripted_output.zig").ScriptedOutput;
const std = harness.std;
const TerminalRuntime = harness.TerminalRuntime;
const ReaderParkWait = harness.subject.ReaderParkWait;

const park_timeout_ns = 10 * std.time.ns_per_s;
const capture_limit_bytes = 512 * 1024;

/// Every kind of sequence the Host's parsers keep across reads: Ghostty's CSI, OSC, DCS, APC and
/// escape states, its UTF-8 decoder, the OSC 7501 scanner, and the private APC beside them.
const corpus = "a\x1b[31mb\x1b[0m\x1b]2;pause-title\x07c\x1b]7501;state=idle\x1b\\d" ++
    "\x1b_orchbee.agent.v1;eyJraW5kIjoiY29ycmVsYXRpb24iLCJ2ZXJzaW9uIjoxfQ\x1b\\e" ++
    "\x1b_orchbee.command.v1;ready\x1b\\f\x1bPzz\x1b\\" ++
    "\xc3\xa9\xe4\xb8\xad\xf0\x9f\x98\x80\x1b7\x1b8g\r\n";

const corpus_line = "abcdef\xc3\xa9\xe4\xb8\xad\xf0\x9f\x98\x80g";

fn createScriptedRuntime(output: *ScriptedOutput) !*TerminalRuntime {
    const runtime = try harness.createRuntimeWithHooks(output.hooks());
    output.runtime = runtime;
    return runtime;
}

fn countLines(text: []const u8, expected: []const u8) struct { matching: usize, other: usize } {
    var matching: usize = 0;
    var other: usize = 0;
    var lines = std.mem.splitScalar(u8, text, '\n');
    while (lines.next()) |line| {
        if (line.len == 0) continue;
        if (std.mem.eql(u8, line, expected)) matching += 1 else other += 1;
    }
    return .{ .matching = matching, .other = other };
}

test "reader pause parks at every cut of sequences across reads and loses nothing" {
    var output: ScriptedOutput = .{};
    const runtime = try createScriptedRuntime(&output);
    defer runtime.destroy();

    for (1..corpus.len) |cut| {
        output.commit(corpus[0..cut]);
        try runtime.pauseReader();
        try std.testing.expectEqual(ReaderParkWait.parked, runtime.awaitReaderParked(park_timeout_ns));
        try runtime.resumeReader();
        output.commit(corpus[cut..]);
    }

    var capture = try screen_text.read(runtime, std.testing.allocator, capture_limit_bytes);
    defer capture.deinit();
    const counts = countLines(capture.text(), corpus_line);
    try std.testing.expectEqual(corpus.len - 1, counts.matching);
    try std.testing.expectEqual(@as(usize, 0), counts.other);
}

test "a pause inside a sequence too long to keep reads on and parks once it ends" {
    var output: ScriptedOutput = .{};
    const runtime = try createScriptedRuntime(&output);
    defer runtime.destroy();
    output.commit("\x1b_" ++ "x" ** (64 * 1024));
    try runtime.pauseReader();
    output.awaitReadThrough();
    try std.testing.expectEqual(ReaderParkWait.mid_sequence, runtime.awaitReaderParked(0));
    output.commit("\x1b\\after the sequence\r\n");
    try std.testing.expectEqual(ReaderParkWait.parked, runtime.awaitReaderParked(park_timeout_ns));
    try runtime.resumeReader();

    var capture = try screen_text.read(runtime, std.testing.allocator, capture_limit_bytes);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "after the sequence") != null);
}

test "reader pause the platform refuses is withdrawn and the reader reads on" {
    const Refusal = struct {
        /// The reader parks at ground before the platform refuses, so the rollback must wake it.
        fn parkFirst(self: *ScriptedOutput) void {
            self.commit("parked-before-refusal\r\n");
            self.refusal_park = self.runtime.awaitReaderParked(park_timeout_ns);
        }
    };
    var output: ScriptedOutput = .{ .refuse_pause = Refusal.parkFirst };
    const runtime = try createScriptedRuntime(&output);
    defer runtime.destroy();

    try std.testing.expectError(error.InjectedPauseFailure, runtime.pauseReader());
    try std.testing.expectEqual(ReaderParkWait.parked, output.refusal_park.?);
    try std.testing.expectEqual(ReaderParkWait.timed_out, runtime.awaitReaderParked(0));
    output.commit("read-on-after-refusal\r\n");

    var capture = try screen_text.read(runtime, std.testing.allocator, capture_limit_bytes);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "parked-before-refusal\nread-on-after-refusal") != null);
}

test "a parked reader ends when its terminal fails or shuts down" {
    {
        var output: ScriptedOutput = .{};
        const runtime = try createScriptedRuntime(&output);
        defer runtime.destroy();
        output.commit("before-failure\r\n");
        try runtime.pauseReader();
        try std.testing.expectEqual(ReaderParkWait.parked, runtime.awaitReaderParked(park_timeout_ns));
        harness.recordReaderFailure(runtime);
        output.awaitStopped();
        try std.testing.expectEqual(ReaderParkWait.stopped, runtime.awaitReaderParked(0));
    }
    {
        var output: ScriptedOutput = .{};
        const runtime = try createScriptedRuntime(&output);
        output.commit("before-shutdown\r\n");
        try runtime.pauseReader();
        try std.testing.expectEqual(ReaderParkWait.parked, runtime.awaitReaderParked(park_timeout_ns));
        runtime.destroy();
        try std.testing.expect(output.stopped);
    }
}

test "a pause the platform cannot withdraw fails only its terminal" {
    var output: ScriptedOutput = .{};
    const runtime = try createScriptedRuntime(&output);
    defer runtime.destroy();
    output.commit("before-resume\r\n");
    try runtime.pauseReader();
    try std.testing.expectEqual(ReaderParkWait.parked, runtime.awaitReaderParked(park_timeout_ns));
    output.refuse_resume = true;
    try std.testing.expectError(error.InjectedResumeFailure, runtime.resumeReader());
    output.awaitStopped();
    try std.testing.expectEqual(harness.subject.RuntimeFailureKind.pty_read, runtime.primaryFailure().?);
}
