//! Decision table for region-gated input: a key of the fixed set, or a
//! bracketed paste, is typed only while the decided rows hash to the sender's
//! digest in its geometry, on a frame drawn after the last gated key or once
//! that key is the quiet time old, for a process still in the terminal, and with
//! no person acting since the request began or within the quiet time before it.
//! Output elsewhere on the screen does not refuse it. A refusal queues nothing.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const builtin = @import("builtin");
const TerminalRuntime = harness.TerminalRuntime;
const RuntimeTestingHooks = harness.RuntimeTestingHooks;
const ReaderBatchOutcome = harness.ReaderBatchOutcome;
const commitReaderBatch = harness.commitReaderBatch;
const inputQueueSnapshot = harness.inputQueueSnapshot;
const runtimeState = harness.runtimeState;
const protocol = harness.protocol;
const Sha256 = std.crypto.hash.sha2.Sha256;

const second = std.time.ns_per_s;
const quiet_milliseconds = protocol.Limits.screen_gate_quiet_milliseconds;
const quiet = quiet_milliseconds * std.time.ns_per_ms;
const agent: protocol.ProcessIdentity = .{ .pid = 4242, .creation_time = 77 };

/// The dialog's two rows as a text row window carries them, each ended by a
/// line feed: the digest the sender computes from what it read.
const dialog_rows = "Run this command?\n> 1. Yes, run command\n";

/// The key that types an ASCII digit or letter.
fn character(value: u8) protocol.RegionGatedKey {
    return @enumFromInt(value);
}

const one = character('1');
const two = character('2');

const Probe = struct {
    gone: bool = false,
    now: u64 = 1000 * second,

    pub fn hooks(self: *Probe) RuntimeTestingHooks {
        return .{
            .context = self,
            .has_process = hasProcess,
            .monotonic_time_nanoseconds = monotonic,
            .write_pty = swallow,
        };
    }

    fn hasProcess(context: *anyopaque, identity: protocol.ProcessIdentity) anyerror!bool {
        const self: *Probe = @ptrCast(@alignCast(context));
        return !self.gone and identity.pid == agent.pid and identity.creation_time == agent.creation_time;
    }

    fn monotonic(context: *anyopaque) u64 {
        const self: *Probe = @ptrCast(@alignCast(context));
        return self.now;
    }

    fn swallow(_: *anyopaque, bytes: []const u8) anyerror!usize {
        return bytes.len;
    }
};

const Fixture = struct {
    probe: harness.GatedPtyProbe(Probe) = .{ .probe = .{} },
    runtime: *TerminalRuntime = undefined,

    fn init(self: *Fixture) !void {
        self.runtime = try harness.createIdleRuntimeWithGeometryAndHooks(80, 24, .{
            .cell_pixel_height = 16,
            .cell_pixel_width = 8,
        }, self.probe.hooks());
        self.probe.runtime = self.runtime;
        self.probe.reader.wait();
        try self.output("Run this command?\r\n> 1. Yes, run command\r\n\r\n");
    }

    fn deinit(self: *Fixture) void {
        self.probe.reader.release();
        self.runtime.destroy();
    }

    fn output(self: *Fixture, bytes: []const u8) !void {
        try std.testing.expectEqual(ReaderBatchOutcome.committed, commitReaderBatch(self.runtime, bytes));
    }

    fn after(self: *Fixture, nanoseconds: u64) void {
        self.probe.probe.now += nanoseconds;
    }

    fn revision(self: *Fixture) u64 {
        return runtimeState(self.runtime).revision.load(.monotonic);
    }

    /// A key a person asks for now, decided on the current frame about rows 0
    /// and 1, which read `rows`.
    fn request(self: *Fixture, rows: []const u8) protocol.RegionGatedRequest {
        var digest: [32]u8 = undefined;
        Sha256.hash(rows, &digest, .{});
        return .{
            .process = agent,
            .generation = runtimeState(self.runtime).generation,
            .revision = self.revision(),
            .age_milliseconds = 0,
            .region = .{ .columns = 80, .rows = 24, .first_row = 0, .row_count = 2, .digest = digest },
        };
    }

    fn key(self: *Fixture, value: protocol.RegionGatedKey) protocol.RegionGatedKeyInput {
        return .{ .gate = self.request(dialog_rows), .action = .{ .key = .{ .key = value } } };
    }

    /// The same key for a request that began `age` milliseconds ago.
    fn aged(self: *Fixture, value: protocol.RegionGatedKey, age: u64) protocol.RegionGatedKeyInput {
        var input = self.key(value);
        input.gate.age_milliseconds = age;
        return input;
    }

    fn submit(self: *Fixture, input: protocol.RegionGatedKeyInput) ![]const u8 {
        var prepared = try self.runtime.prepareSemanticInput(.{ .region_gated_key = input }, std.math.maxInt(usize));
        defer prepared.deinit();
        const bytes = try std.testing.allocator.dupe(u8, prepared.bytes orelse "");
        errdefer std.testing.allocator.free(bytes);
        _ = try prepared.commit();
        return bytes;
    }

    fn expectRefused(self: *Fixture, expected: anyerror, input: protocol.RegionGatedKeyInput) !void {
        try waitForEmptyQueue(self.runtime);
        if (self.submit(input)) |bytes| {
            std.testing.allocator.free(bytes);
            return error.TestExpectedRefusal;
        } else |actual| try std.testing.expectEqual(expected, actual);
        const after_refusal = inputQueueSnapshot(self.runtime);
        try std.testing.expectEqual(@as(usize, 0), after_refusal.entry_count);
        try std.testing.expectEqual(@as(usize, 0), after_refusal.client_charge.entries);
    }

    fn expectTyped(self: *Fixture, expected: []const u8, input: protocol.RegionGatedKeyInput) !void {
        const bytes = try self.submit(input);
        defer std.testing.allocator.free(bytes);
        try std.testing.expectEqualSlices(u8, expected, bytes);
        try waitForEmptyQueue(self.runtime);
    }

    fn personTypes(self: *Fixture, bytes: []const u8) !void {
        try std.testing.expectEqual(bytes.len, try self.runtime.enqueueRawInput(bytes));
        try waitForEmptyQueue(self.runtime);
    }
};

test "screen gate: region keys are typed while the decided rows hold, whatever the rest of the screen does" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const decided = fixture.key(one);
    // Output below the region, such as a spinner, leaves the decision standing.
    try fixture.output("\x1b[10;1H⣷  Working...");
    try fixture.expectTyped("1", decided);
    // That frame was on screen when the key was typed, so it cannot show what
    // the key did; the next key needs a frame drawn after it.
    try fixture.expectRefused(error.ScreenAlreadyTyped, fixture.key(one));
    try fixture.output("\x1b[11;1H⣯");
    try fixture.expectTyped("2", fixture.key(two));

    // A key the program draws nothing for holds the next one back for the quiet
    // time, and not for good.
    fixture.after(quiet - 1);
    try fixture.expectRefused(error.ScreenAlreadyTyped, fixture.key(one));
    fixture.after(1);
    try fixture.expectTyped("1", fixture.key(one));
    try fixture.expectRefused(error.ScreenAlreadyTyped, fixture.key(two));

    // Output inside the region refuses a key decided before it.
    try fixture.output("\x1b[12;1Hx");
    const stale = fixture.key(one);
    try fixture.output("\x1b[2;1H  1. Yes, run command\x1b[3;1H> 2. No, cancel");
    try fixture.expectRefused(error.ScreenChanged, stale);
    // A digest of other text, or rows read in another geometry, never holds.
    var other_text = fixture.key(one);
    other_text.gate = fixture.request("Run this command?\n> 2. No, cancel\n");
    try fixture.expectRefused(error.ScreenChanged, other_text);
    var other_width = fixture.key(one);
    other_width.gate.region.columns = 81;
    try fixture.expectRefused(error.ScreenChanged, other_width);
    var other_generation = fixture.key(one);
    other_generation.gate.generation += 1;
    try fixture.expectRefused(error.ScreenChanged, other_generation);
    var future = fixture.key(one);
    future.gate.revision += 1;
    try fixture.expectRefused(error.ScreenChanged, future);

    fixture.probe.probe.gone = true;
    try fixture.expectRefused(error.ScreenAgentGone, fixture.key(one));
}

test "screen gate: region keys stop for a person who acted since the request began or just before it, and for no older input" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    // The program draws nothing for this input, so its frame stays the screen.
    const still = fixture.revision();
    try fixture.personTypes("a");
    fixture.after(std.time.ns_per_ms);
    try fixture.expectRefused(error.ScreenPersonRecent, fixture.key(.escape));
    fixture.after(quiet);
    // A request that began before the input stays refused however old the input
    // grows, and one that began just after it stays refused as well.
    try fixture.expectRefused(error.ScreenPersonInput, fixture.aged(.escape, quiet_milliseconds + 1));
    try fixture.expectRefused(error.ScreenPersonInput, fixture.aged(.escape, std.math.maxInt(u64)));
    try fixture.expectRefused(error.ScreenPersonRecent, fixture.aged(.escape, quiet_milliseconds));
    // One that begins now is typed, although the screen never changed.
    try std.testing.expectEqual(still, fixture.revision());
    try fixture.expectTyped("\x1b", fixture.key(.escape));

    // A request's later steps are dated from its beginning too.
    try fixture.output("\x1b[12;1Hx");
    fixture.after(5 * second);
    try fixture.expectTyped("\x1b", fixture.aged(.escape, 5 * std.time.ms_per_s));
}

test "screen gate: a region paste needs bracketed paste and types the person's text as one" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const text = "第一行\n\tsecond line";
    try fixture.expectRefused(error.ScreenChanged, .{
        .gate = fixture.request(dialog_rows),
        .action = .{ .paste = text },
    });
    try fixture.output("\x1b[?2004h");
    try fixture.expectTyped("\x1b[200~第一行\n\tsecond line\x1b[201~", .{
        .gate = fixture.request(dialog_rows),
        .action = .{ .paste = text },
    });
}

test "screen gate: region keys type what a person's keyboard types in the terminal's current mode" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const legacy = [_]struct { protocol.RegionGatedKey, []const u8 }{
        .{ one, "1" },                       .{ .enter, "\r" },                   .{ .escape, "\x1b" },
        .{ .tab, "\t" },                     .{ .shift_tab, "\x1b[Z" },           .{ .space, " " },
        .{ .arrow_up, "\x1b[A" },            .{ .arrow_down, "\x1b[B" },          .{ .arrow_right, "\x1b[C" },
        .{ .arrow_left, "\x1b[D" },          .{ .backspace, "\x7f" },             .{ .page_up, "\x1b[5~" },
        .{ .page_down, "\x1b[6~" },          .{ .control_end, "\x1b[1;5F" },      .{ .f2, "\x1bOQ" },
        .{ .f4, "\x1bOS" },                  .{ .alt_j, "\x1bj" },                .{ .alt_m, "\x1bm" },
        .{ .control_k, "\x0b" },             .{ .control_r, "\x12" },             .{ .control_s, "\x13" },
        .{ .control_u, "\x15" },             .{ character('0'), "0" },            .{ .alt_right_bracket, "\x1b]" },
        .{ character('z'), "z" },            .{ character('A'), "A" },            .{ character('!'), "!" },
        .{ .shift_arrow_left, "\x1b[1;2D" }, .{ .control_right_bracket, "\x1d" }, .{ .control_a, "\x01" },
        .{ .control_b, "\x02" },             .{ .control_c, "\x03" },             .{ .control_n, "\x0e" },
        .{ .control_p, "\x10" },             .{ .alt_arrow_left, "\x1b[1;3D" },   .{ .shift_arrow_right, "\x1b[1;2C" },
    };
    for (legacy) |case| {
        try fixture.output("\x1b[20;1H.");
        try fixture.expectTyped(case[1], fixture.key(case[0]));
    }
    // A key that only moves goes in as often as asked, as one input.
    try fixture.output("\x1b[20;1H,");
    var down = fixture.key(.arrow_down);
    down.action.key.count = 3;
    try fixture.expectTyped("\x1b[B\x1b[B\x1b[B", down);
    // A console program on Windows would take the C0 control for another chord.
    try fixture.output("\x1b[20;1H.");
    try fixture.expectTyped(
        if (builtin.os.tag == .windows) "\x1b[191;53;47;1;8;1_\x1b[191;53;47;0;8;1_" else "\x1f",
        fixture.key(.control_slash),
    );
    // Under the Kitty keyboard protocol the chords are reported as such, press
    // and release alike, exactly as a person's would be.
    try fixture.output("\x1b[>11u");
    try fixture.output("\x1b[20;1H.");
    try fixture.expectTyped("\x1b[107;5u\x1b[107;5:3u", fixture.key(.control_k));
    try fixture.output("\x1b[20;1H,");
    try fixture.expectTyped("\x1b[47;5u\x1b[47;5:3u", fixture.key(.control_slash));
}

test "screen gate: region publication repeats the rules against output after preparation" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();
    var prepared = try fixture.runtime.prepareSemanticInput(.{ .region_gated_key = fixture.key(one) }, std.math.maxInt(usize));
    defer prepared.deinit();
    try fixture.output("\x1b[2;1H> 2. No, cancel     ");
    try std.testing.expectError(error.ScreenChanged, prepared.commit());
    try std.testing.expectEqual(@as(usize, 0), inputQueueSnapshot(fixture.runtime).client_charge.entries);

    // A person's input that reaches the terminal meanwhile refuses the key,
    // even one published long after it.
    try fixture.output("\x1b[2;1H> 1. Yes, run command");
    var overtaken = try fixture.runtime.prepareSemanticInput(.{ .region_gated_key = fixture.key(one) }, std.math.maxInt(usize));
    defer overtaken.deinit();
    fixture.after(std.time.ns_per_ms);
    var click = try fixture.runtime.prepareSemanticInput(.{ .screen_gated_key = .hold }, std.math.maxInt(usize));
    defer click.deinit();
    _ = try click.commit();
    fixture.after(quiet);
    try std.testing.expectError(error.ScreenPersonInput, overtaken.commit());
}

fn waitForEmptyQueue(runtime: *TerminalRuntime) !void {
    var attempts: usize = 0;
    while (inputQueueSnapshot(runtime).entry_count != 0) : (attempts += 1) {
        if (attempts == 2000) return error.InputQueueDidNotDrain;
        harness.platform_boundary.monotonic.sleep(std.time.ns_per_ms);
    }
}
