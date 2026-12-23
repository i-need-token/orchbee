//! Decision table for prompt-gated input: only a fresh, empty, quiet prompt of
//! the root interactive shell admits the line, and a refusal queues nothing.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const TerminalRuntime = harness.TerminalRuntime;
const RuntimeTestingHooks = harness.RuntimeTestingHooks;
const ReaderBatchOutcome = harness.ReaderBatchOutcome;
const commitReaderBatch = harness.commitReaderBatch;
const createRuntimeWithHooks = harness.createRuntimeWithHooks;
const inputQueueSnapshot = harness.inputQueueSnapshot;
const runtimeState = harness.runtimeState;

const ms = std.time.ns_per_ms;
const prompt = "\x1b]133;P\x1b\\C:\\>\x1b]133;B\x1b\\";
const line: harness.protocol.PromptLineInput = .{ .content = "echo hi", .right_arrow = false };

const Observation = enum { inactive, active, failed };

const GateProbe = struct {
    observation: Observation = .inactive,
    now: u64 = 0,

    pub fn hooks(self: *GateProbe) RuntimeTestingHooks {
        return .{
            .context = self,
            .has_active_command = hasActiveCommand,
            .monotonic_time_nanoseconds = monotonic,
            .write_pty = swallow,
        };
    }

    fn hasActiveCommand(context: *anyopaque) anyerror!bool {
        const self: *GateProbe = @ptrCast(@alignCast(context));
        return switch (self.observation) {
            .active => true,
            .inactive => false,
            .failed => error.InjectedProcessObservationFailure,
        };
    }

    fn monotonic(context: *anyopaque) u64 {
        const self: *GateProbe = @ptrCast(@alignCast(context));
        return self.now;
    }

    /// Accepted lines never reach the test's real child process.
    fn swallow(_: *anyopaque, bytes: []const u8) anyerror!usize {
        return bytes.len;
    }
};

const Fixture = struct {
    probe: harness.GatedPtyProbe(GateProbe) = .{ .probe = .{} },
    runtime: *TerminalRuntime = undefined,

    fn init(self: *Fixture) !void {
        self.runtime = try createRuntimeWithHooks(self.probe.hooks());
        self.probe.runtime = self.runtime;
        self.probe.reader.wait();
        runtimeState(self.runtime).process.interactive_shell = true;
    }

    /// The hooks stay installed: the reader and the writer read them until `destroy` joins
    /// those threads, and the probe outlives it.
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

    /// Prepares and commits one line; returns the committed bytes or the refusal.
    fn submit(self: *Fixture, input: harness.protocol.PromptLineInput) ![]const u8 {
        var prepared = try self.runtime.preparePromptLineInput(input, std.math.maxInt(usize));
        defer prepared.deinit();
        const bytes = try std.testing.allocator.dupe(u8, prepared.bytes.?);
        errdefer std.testing.allocator.free(bytes);
        _ = try prepared.commit();
        return bytes;
    }

    /// A refusal reserves no queue entry.
    fn expectRefused(self: *Fixture, expected: anyerror) !void {
        try waitForEmptyQueue(self.runtime);
        if (self.submit(line)) |bytes| {
            std.testing.allocator.free(bytes);
            return error.TestExpectedRefusal;
        } else |actual| try std.testing.expectEqual(expected, actual);
        const after_refusal = inputQueueSnapshot(self.runtime);
        try std.testing.expectEqual(@as(usize, 0), after_refusal.entry_count);
        try std.testing.expectEqual(@as(usize, 0), after_refusal.client_charge.entries);
    }

    fn expectAccepted(self: *Fixture, input: harness.protocol.PromptLineInput, expected: []const u8) !void {
        const bytes = try self.submit(input);
        defer std.testing.allocator.free(bytes);
        try std.testing.expectEqualSlices(u8, expected, bytes);
        // The shell reads the line before it draws its next prompt.
        try waitForEmptyQueue(self.runtime);
    }

    fn publishTyped(self: *Fixture, bytes: []const u8) !void {
        try std.testing.expectEqual(bytes.len, try self.runtime.enqueueRawInput(bytes));
    }
};

test "only a quiet, fresh, empty prompt of the root interactive shell admits a line" {
    {
        // Idle prompt: the whole line and Enter enter the queue as one entry.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
        // The line itself is input after the anchor: a second line waits for a new prompt.
        try fixture.expectRefused(error.PromptInputPending);
        try fixture.output("\r\n\x1b]133;P\x1b\\C:\\>\x1b]133;B\x1b\\");
        fixture.after(100 * ms);
        try fixture.expectAccepted(.{ .content = "codex", .right_arrow = true }, "codex\x1b[C\r");
    }
    {
        // Launch record: a program that is not an interactive shell never admits.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        runtimeState(fixture.runtime).process.interactive_shell = false;
        try fixture.output(prompt);
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptNotShell);
    }
    for ([_]Observation{ .active, .failed }) |observation| {
        // Process evidence: a console program, or an unreadable sample, refuses.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(100 * ms);
        fixture.probe.probe.observation = observation;
        try fixture.expectRefused(error.PromptBusy);
    }
    {
        // Alternate screen.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.output("\x1b[?1049h");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptFullScreen);
        // A program that ended without leaving it leaves the shell to prompt there.
        try fixture.output("\r\n" ++ prompt);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
    {
        // A shell that never marked a prompt, such as `cmd /Q` or an unmanaged PowerShell.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output("C:\\>");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptUnmarked);
    }
}

test "a prompt that has not reached or has left its input start refuses" {
    const sequences = [_][]const u8{
        // The prompt started but its input start has not arrived.
        "\x1b]133;P\x1b\\C:\\>",
        // Read-Host or Start-Sleep: the command started and no new prompt followed.
        prompt ++ "\x1b]133;C\x1b\\",
        // A command end follows the input start.
        prompt ++ "\x1b]133;D;0\x1b\\",
        // A continuation prompt is not a fresh prompt.
        prompt ++ "\r\n\x1b]133;P;k=c\x1b\\>> \x1b]133;B\x1b\\",
        // An input start that no primary prompt opened.
        prompt ++ "\x1b]133;B\x1b\\",
        // The right prompt drawn after the input start has not ended.
        prompt ++ "\r\x1b[70C\x1b]133;P;k=r\x1b\\12:00",
        // Type-ahead stands before the right prompt, as fish draws both again for each key.
        prompt ++ "x\r\x1b[70C\x1b]133;P;k=r\x1b\\12:00\x1b]133;B\x1b\\\r\x1b[5C",
    };
    for (sequences) |sequence| {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(sequence);
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptNotAtPrompt);
    }
    {
        // A fresh-line prompt start (A) and a right prompt drawn before the input start admit.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output("\x1b]133;A\x1b\\$ \x1b]133;P;k=r\x1b\\\x1b[s\x1b[70G12:00\x1b[u\x1b]133;B\x1b\\");
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
    {
        // fish draws its right prompt after the input start, once the line an earlier program left
        // there is cleared, and settles from its end.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output("left over text\r" ++ prompt ++ "\x1b[K");
        fixture.after(100 * ms);
        try fixture.output("\r\x1b[70C\x1b]133;P;k=r\x1b\\12:00\x1b]133;B\x1b\\\r\x1b[4C");
        try fixture.expectRefused(error.PromptSettling);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
}

test "a prompt fish draws again over a line being typed refuses" {
    // The cursor stands at the start of that line, where a fresh prompt's input would begin. The
    // other line's first row is empty.
    for ([_][]const u8{ "rm\r" ++ prompt ++ "rm\r\x1b[4C", "\r\n    rm\x1b[A\r" ++ prompt }) |typed| {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        runtimeState(fixture.runtime).process.launch_kind = .managed_fish;
        try fixture.output(prompt);
        try fixture.output(typed);
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptNotAtPrompt);
        try fixture.output("\x1b[J\r" ++ prompt);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
}

test "a prompt that fills its line leaves the input to the line below" {
    // fish cuts a longer prompt to the width and moves on; fish 3 marks its end alone.
    const wide = "p" ** 80 ++ "\x1b]133;P\x07\x1b]133;B\x07\r\r\n";
    for ([_][]const u8{ "", "\x1b[A" ++ wide }) |again| {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        runtimeState(fixture.runtime).process.launch_kind = .managed_fish;
        try fixture.output(wide);
        try fixture.output(again);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
    // Type-ahead there, with the cursor behind it and back at its start, and a line further down.
    for ([_][]const u8{ "x", "x\r", "\r\n" }) |more| {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(wide);
        try fixture.output(more);
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptChanged);
    }
}

test "a prompt fish's read draws while its command runs refuses" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();
    runtimeState(fixture.runtime).process.launch_kind = .managed_fish;
    const id = "0123456789abcdef0123456789abcdef";
    try fixture.output(prompt ++ "\x1b]133;C\x1b\\\x1b_orchbee.command.v1;start;" ++ id ++ "\x1b\\\r\n\x1b]133;A\x1b\\read> \x1b]133;B\x1b\\");
    fixture.after(100 * ms);
    try fixture.expectRefused(error.PromptBusy);
    try fixture.output("\r\n\x1b]133;D;0\x1b\\\x1b_orchbee.command.v1;finish;" ++ id ++ ";0\x1b\\" ++ prompt);
    fixture.after(100 * ms);
    try fixture.expectAccepted(line, "echo hi\r");
}

test "any input or screen change after the input start refuses" {
    {
        // set /p or pause read a typed line: input arrived after the anchor.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.publishTyped("ab");
        try fixture.output("ab");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptInputPending);
    }
    {
        // Typed and erased again still counts as input after the anchor.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.publishTyped("a\x08");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptInputPending);
    }
    {
        // Input queued before the prompt and written after it.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        const reservation = try harness.reserveInput(fixture.runtime, 1, false, .client);
        try fixture.output(prompt);
        try harness.publishInput(fixture.runtime, reservation, try std.testing.allocator.dupe(u8, "q"));
        try waitForEmptyQueue(fixture.runtime);
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptInputPending);
    }
    {
        // Type-ahead echoed by the shell moves the cursor off the anchor.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.output("x");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptChanged);
    }
    {
        // Text after the anchor changed while the cursor returned to it.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.output("abc\x1b[3D");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptChanged);
    }
    {
        // A console host draws the prompt in another row after a resize, wrapped or not: the line
        // it stands behind is the same, unless type-ahead or anything else is in it.
        for ([_][]const u8{ "C:\\>", "C:\\" ++ "folder\\" ** 14 ++ ">" }) |shown| {
            var fixture: Fixture = .{};
            try fixture.init();
            defer fixture.deinit();
            try fixture.output("above\r\n\x1b]133;P\x1b\\");
            try fixture.output(shown);
            try fixture.output("\x1b]133;B\x1b\\");
            for ([_][]const u8{ "dir", "" }) |typed_ahead| {
                try fixture.output("\x1b[2J\x1b[3;1H");
                try fixture.output(shown);
                try fixture.output(typed_ahead);
                fixture.after(100 * ms);
                if (typed_ahead.len != 0) try fixture.expectRefused(error.PromptChanged);
            }
            try fixture.expectAccepted(line, "echo hi\r");
        }
    }
    // A narrower window cuts what an ended program left behind the prompt, or the end of the prompt
    // too, where the cursor then stands at what is left. Type-ahead is no such rest.
    for ([_][]const u8{ "C:\\>==\x1b[2D", "C:\x1b[D" }) |left| {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output("\x1b[5G====\r" ++ prompt);
        fixture.after(100 * ms);
        for ([_][]const u8{ "C:\\>dir\x1b[3D", "C:x\x1b[D", "C:\x1b[2D" }) |typed| {
            try fixture.output("\x1b[2J\x1b[3;1H");
            try fixture.output(typed);
            try fixture.expectRefused(error.PromptChanged);
        }
        try fixture.output("\x1b[2J\x1b[3;1H");
        try fixture.output(left);
        try fixture.expectAccepted(line, "echo hi\r");
    }
    {
        // A focus report is not typed input.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output("\x1b[?1004h" ++ prompt);
        _ = try fixture.runtime.enqueueFocusInput(true);
        try waitForEmptyQueue(fixture.runtime);
        fixture.after(100 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
}

test "a young prompt refuses as settling without waiting, and only when every other rule holds" {
    {
        // The Host never waits: the caller retries once the quiet period has passed.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(40 * ms);
        try fixture.expectRefused(error.PromptSettling);
        fixture.after(60 * ms);
        try fixture.expectAccepted(line, "echo hi\r");
    }
    {
        // A prompt replaced while the caller waited is a new, young prompt.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(40 * ms);
        try fixture.expectRefused(error.PromptSettling);
        fixture.after(60 * ms);
        try fixture.output("\r\n" ++ prompt);
        try fixture.expectRefused(error.PromptSettling);
    }
    {
        // Type-ahead echoed while the caller waited moves the cursor off the anchor.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        try fixture.expectRefused(error.PromptSettling);
        try fixture.output("dir");
        fixture.after(100 * ms);
        try fixture.expectRefused(error.PromptChanged);
    }
    {
        // Settling is the last rule: a young prompt that fails another rule names that rule.
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.probe.probe.observation = .active;
        try fixture.expectRefused(error.PromptBusy);
        fixture.probe.probe.observation = .inactive;
        try fixture.publishTyped("a");
        try fixture.expectRefused(error.PromptInputPending);
    }
}

test "publication repeats the rule against output and input after preparation" {
    {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(100 * ms);
        var prepared = try fixture.runtime.preparePromptLineInput(line, std.math.maxInt(usize));
        defer prepared.deinit();
        try fixture.output("x");
        try std.testing.expectError(error.PromptChanged, prepared.commit());
        try std.testing.expectEqual(@as(usize, 0), inputQueueSnapshot(fixture.runtime).client_charge.entries);
    }
    {
        var fixture: Fixture = .{};
        try fixture.init();
        defer fixture.deinit();
        try fixture.output(prompt);
        fixture.after(100 * ms);
        var prepared = try fixture.runtime.preparePromptLineInput(line, std.math.maxInt(usize));
        defer prepared.deinit();
        try fixture.publishTyped("a");
        try std.testing.expectError(error.PromptInputPending, prepared.commit());
    }
}

fn waitForEmptyQueue(runtime: *TerminalRuntime) !void {
    var attempts: usize = 0;
    while (inputQueueSnapshot(runtime).entry_count != 0) : (attempts += 1) {
        if (attempts == 2000) return error.InputQueueDidNotDrain;
        harness.platform_boundary.monotonic.sleep(ms);
    }
}
