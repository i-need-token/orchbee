//! Decision table for region-gated input: a key of the fixed table, or a
//! bracketed paste, is typed only while the decided rows hash to the sender's
//! digest in its geometry, on a frame drawn after the last gated key, for a
//! process still in the terminal, and with no person acting since the request
//! began or within the quiet time. Output elsewhere on the screen does not
//! refuse it. A refusal queues nothing.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const TerminalRuntime = harness.TerminalRuntime;
const RuntimeTestingHooks = harness.RuntimeTestingHooks;
const ReaderBatchOutcome = harness.ReaderBatchOutcome;
const commitReaderBatch = harness.commitReaderBatch;
const inputQueueSnapshot = harness.inputQueueSnapshot;
const runtimeState = harness.runtimeState;
const protocol = harness.protocol;
const Sha256 = std.crypto.hash.sha2.Sha256;

const second = std.time.ns_per_s;
const quiet = protocol.Limits.screen_gate_quiet_milliseconds * std.time.ns_per_ms;
const agent: protocol.ProcessIdentity = .{ .pid = 4242, .creation_time = 77 };

/// The dialog's two rows as a text row window carries them, each ended by a
/// line feed: the digest the sender computes from what it read.
const dialog_rows = "Run this command?\n> 1. Yes, run command\n";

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

    /// A request decided on the current frame about rows 0 and 1, which read
    /// `rows`, for a person's request first read at `first`.
    fn request(self: *Fixture, first: u64, rows: []const u8) protocol.RegionGatedRequest {
        var digest: [32]u8 = undefined;
        Sha256.hash(rows, &digest, .{});
        return .{
            .process = agent,
            .generation = runtimeState(self.runtime).generation,
            .revision = self.revision(),
            .first_revision = first,
            .region = .{ .columns = 80, .rows = 24, .first_row = 0, .row_count = 2, .digest = digest },
        };
    }

    fn key(self: *Fixture, value: protocol.RegionGatedKey) protocol.RegionGatedKeyInput {
        return .{ .gate = self.request(self.revision(), dialog_rows), .action = .{ .key = value } };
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

    const decided = fixture.key(.digit_1);
    // Output below the region, such as a spinner, leaves the decision standing.
    try fixture.output("\x1b[10;1H⣷  Working...");
    try fixture.expectTyped("1", decided);
    // That frame was on screen when the key was typed, so it cannot show what
    // the key did; the next key needs a frame drawn after it.
    try fixture.expectRefused(error.ScreenAlreadyTyped, fixture.key(.digit_1));
    try fixture.output("\x1b[11;1H⣯");
    try fixture.expectTyped("2", fixture.key(.digit_2));

    // Output inside the region refuses a key decided before it.
    try fixture.output("\x1b[12;1Hx");
    const stale = fixture.key(.digit_1);
    try fixture.output("\x1b[2;1H  1. Yes, run command\x1b[3;1H> 2. No, cancel");
    try fixture.expectRefused(error.ScreenChanged, stale);
    // A digest of other text, or rows read in another geometry, never holds.
    var other_text = fixture.key(.digit_1);
    other_text.gate = fixture.request(fixture.revision(), "Run this command?\n> 2. No, cancel\n");
    try fixture.expectRefused(error.ScreenChanged, other_text);
    var other_width = fixture.key(.digit_1);
    other_width.gate.region.columns = 81;
    try fixture.expectRefused(error.ScreenChanged, other_width);
    var other_generation = fixture.key(.digit_1);
    other_generation.gate.generation += 1;
    try fixture.expectRefused(error.ScreenChanged, other_generation);
    var future = fixture.key(.digit_1);
    future.gate.revision += 1;
    future.gate.first_revision += 1;
    try fixture.expectRefused(error.ScreenChanged, future);

    fixture.probe.probe.gone = true;
    try fixture.expectRefused(error.ScreenAgentGone, fixture.key(.digit_1));
}

test "screen gate: region keys stop for a person who acted since the request began, and wait out the quiet time" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const first = fixture.revision();
    try fixture.personTypes("a");
    fixture.after(quiet);
    const since_start: protocol.RegionGatedKeyInput = .{
        .gate = fixture.request(first, dialog_rows),
        .action = .{ .key = .escape },
    };
    try fixture.expectRefused(error.ScreenPersonInput, since_start);

    // A person's input before the request began does not stop it once it is old.
    try fixture.output("\x1b[12;1Hx");
    try fixture.personTypes("b");
    try fixture.output("\x1b[13;1Hy");
    try fixture.expectRefused(error.ScreenPersonRecent, fixture.key(.escape));
    fixture.after(quiet);
    try fixture.expectTyped("\x1b", fixture.key(.escape));
}

test "screen gate: a region paste needs bracketed paste and types the person's text as one" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const text = "第一行\n\tsecond line";
    try fixture.expectRefused(error.ScreenChanged, .{
        .gate = fixture.request(fixture.revision(), dialog_rows),
        .action = .{ .paste = text },
    });
    try fixture.output("\x1b[?2004h");
    try fixture.expectTyped("\x1b[200~第一行\n\tsecond line\x1b[201~", .{
        .gate = fixture.request(fixture.revision(), dialog_rows),
        .action = .{ .paste = text },
    });
}

test "screen gate: region keys type what a person's keyboard types in the terminal's current mode" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    const legacy = [_]struct { protocol.RegionGatedKey, []const u8 }{
        .{ .digit_1, "1" },          .{ .digit_9, "9" },         .{ .enter, "\r" },
        .{ .escape, "\x1b" },        .{ .tab, "\t" },            .{ .shift_tab, "\x1b[Z" },
        .{ .space, " " },            .{ .arrow_up, "\x1b[A" },   .{ .arrow_down, "\x1b[B" },
        .{ .arrow_right, "\x1b[C" }, .{ .arrow_left, "\x1b[D" }, .{ .alt_m, "\x1bm" },
        .{ .control_k, "\x0b" },     .{ .alt_j, "\x1bj" },       .{ .control_r, "\x12" },
    };
    for (legacy) |case| {
        try fixture.output("\x1b[20;1H.");
        try fixture.expectTyped(case[1], fixture.key(case[0]));
    }
    // Under the Kitty keyboard protocol the chords are reported as such, press
    // and release alike, exactly as a person's would be.
    try fixture.output("\x1b[>11u");
    try fixture.output("\x1b[20;1H,");
    try fixture.expectTyped("\x1b[107;5u\x1b[107;5:3u", fixture.key(.control_k));
}

test "screen gate: region publication repeats the rules against output after preparation" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();
    var prepared = try fixture.runtime.prepareSemanticInput(.{ .region_gated_key = fixture.key(.digit_1) }, std.math.maxInt(usize));
    defer prepared.deinit();
    try fixture.output("\x1b[2;1H> 2. No, cancel     ");
    try std.testing.expectError(error.ScreenChanged, prepared.commit());
    try std.testing.expectEqual(@as(usize, 0), inputQueueSnapshot(fixture.runtime).client_charge.entries);
}

fn waitForEmptyQueue(runtime: *TerminalRuntime) !void {
    var attempts: usize = 0;
    while (inputQueueSnapshot(runtime).entry_count != 0) : (attempts += 1) {
        if (attempts == 2000) return error.InputQueueDidNotDrain;
        harness.platform_boundary.monotonic.sleep(std.time.ns_per_ms);
    }
}
