//! The canonical screen holds the rows of the bundled ConPTY's own screen: below earlier output,
//! after a resize, and after one behind the alternate screen. `cmd.exe` is the oracle. It draws a
//! typed line at the console's cursor with an absolute position, so the text lands behind the
//! prompt only while both screens agree. Back from the alternate screen the console first takes the
//! terminal's cursor for its own, so there the rows themselves are compared.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const builtin = harness.target_builtin;
const platform = harness.platform_boundary;
const pty_process = harness.pty_process;
const TerminalRuntime = harness.TerminalRuntime;

const allocator = std.testing.allocator;
const step_timeout_ns = 10 * std.time.ns_per_s;
/// How long the console may take a size the Host already applied: nothing a person sees tells.
const resize_settle_ns = 300 * std.time.ns_per_ms;
const prompt = "obx>";
const environment = [_]pty_process.EnvironmentDelta{
    .{ .name = "PROMPT", .value = "obx$G" },
    .{ .name = "ALTERNATE", .value = "\x1b[?1049h" },
    .{ .name = "PRIMARY", .value = "\x1b[?1049l" },
};
const Size = struct { u16, u16 };
/// Thirty lines that take two rows of a 100-column screen, so its history holds wrapped lines.
const fill = "for /L %i in (1,1,30) do @echo %i" ++ "v" ** 141;

test "console screen witness: cmd below earlier output draws a typed line at its prompt" {
    if (builtin.os.tag != .windows or builtin.cpu.arch != .x86_64) return error.SkipZigTest;
    const divider = "-- Output before restart --";
    var shell = try Shell.start(100, 24, "w" ** 150 ++ "\r\nearlier\r\n\x1b[0;2m" ++ divider ++ "\x1b[0m");
    defer shell.stop();
    // The console started blank, so the earlier output is above its screen, one scroll away.
    try shell.expectInHistory(divider);
    try shell.run("echo one");
    try shell.resize(.{ 60, 24 });
    try shell.run("echo two");
    try shell.resize(.{ 110, 34 });
    try shell.typeText("echo " ++ "0123456789" ** 13);
    try shell.resize(.{ 70, 30 });
    try shell.typeText(" narrower");
    try shell.expectInHistory(divider);
}

test "console screen witness: a resize leaves history above cmd's screen" {
    if (builtin.os.tag != .windows or builtin.cpu.arch != .x86_64) return error.SkipZigTest;
    // One command moves the lines by an odd number of rows, so in one of the two runs the top edge
    // of the screen cuts a line in half.
    for ([_]bool{ false, true }) |odd| {
        var shell = try Shell.start(100, 24, null);
        defer shell.stop();
        try shell.run(fill);
        if (odd) try shell.run("echo odd");
        for ([_]Size{ .{ 100, 34 }, .{ 70, 34 }, .{ 130, 24 }, .{ 45, 30 }, .{ 160, 20 } }) |size| {
            try shell.resize(size);
            try shell.run("echo resized");
        }
    }
}

test "console screen witness: resizes behind the alternate screen bring back the screen it covered" {
    if (builtin.os.tag != .windows or builtin.cpu.arch != .x86_64) return error.SkipZigTest;
    var shell = try Shell.start(100, 24, null);
    defer shell.stop();
    try shell.run(fill);
    try shell.show(.alternate);
    const covered = try shell.primaryText();
    defer allocator.free(covered);
    // The console resizes the screen behind once, from 24 rows to 40, and loses none of them.
    for ([_]Size{ .{ 60, 14 }, .{ 100, 40 } }) |size| try shell.resize(size);
    try shell.show(.primary);
    const returned = try shell.primaryText();
    defer allocator.free(returned);
    try std.testing.expectStringStartsWith(returned, covered);
    try shell.run("echo resized");
}

const Shell = struct {
    runtime: *TerminalRuntime,
    /// What the test typed behind the last prompt.
    typed: std.ArrayList(u8) = .empty,

    fn start(columns: u16, rows: u16, seed: ?[]const u8) !Shell {
        try std.testing.expect(try platform.testing.conpty.initializedFromBundle());
        const comspec = try pty_process.environmentVariableOwned(allocator, "ComSpec");
        defer allocator.free(comspec);
        const runtime = try TerminalRuntime.createWithOptions(allocator, .{
            .arguments = &.{"/D"},
            .columns = columns,
            .current_directory = null,
            .environment = &environment,
            .executable = comspec,
            .rows = rows,
        }, .{ .output_seed = seed, .scrollback_bytes = 2 * 1024 * 1024 });
        var shell: Shell = .{ .runtime = runtime };
        errdefer shell.stop();
        try shell.waitForTyped();
        return shell;
    }

    fn stop(self: *Shell) void {
        self.typed.deinit(allocator);
        self.runtime.destroy();
    }

    fn resize(self: *Shell, size: Size) !void {
        _ = try self.runtime.resizeGeometry(size[0], size[1], 0, 0);
        platform.monotonic.sleep(resize_settle_ns);
    }

    /// Types `text` and waits until it stands behind the prompt.
    fn typeText(self: *Shell, text: []const u8) !void {
        try self.typed.appendSlice(allocator, text);
        try self.send(text);
        try self.waitForTyped();
    }

    /// Types `line` as [`typeText`], runs it and waits for the next prompt.
    fn run(self: *Shell, line: []const u8) !void {
        try self.typeText(line);
        self.typed.clearRetainingCapacity();
        try self.send("\r");
        try self.waitForTyped();
    }

    fn show(self: *Shell, screen: enum { primary, alternate }) !void {
        try self.send(if (screen == .primary) "echo %PRIMARY%\r" else "echo %ALTERNATE%\r");
        var timer = try platform.monotonic.Timer.start();
        while (true) {
            {
                const state = self.lock();
                defer state.terminal_mutex.unlock();
                if ((state.terminal.screens.active_key == .primary) == (screen == .primary)) break;
            }
            try self.waitMore(&timer);
        }
        if (screen == .primary) try self.waitForTyped();
    }

    /// The rows of the primary screen, also while the alternate one covers it.
    fn primaryText(self: *Shell) ![]const u8 {
        const state = self.lock();
        defer state.terminal_mutex.unlock();
        return state.terminal.screens.get(.primary).?.dumpStringAlloc(allocator, .{ .active = .{} });
    }

    fn send(self: *Shell, bytes: []const u8) !void {
        try std.testing.expectEqual(bytes.len, try self.runtime.enqueueRawInput(bytes));
    }

    fn lock(self: *Shell) @TypeOf(harness.runtimeState(self.runtime)) {
        const state = harness.runtimeState(self.runtime);
        state.terminal_mutex.lock();
        while (state.reader_commit_in_progress) state.terminal_condition.wait(&state.terminal_mutex);
        return state;
    }

    /// Waits until the last prompt on the screen has exactly the typed text behind it, wrapped onto
    /// the rows below, and the cursor right after it.
    fn waitForTyped(self: *Shell) !void {
        var timer = try platform.monotonic.Timer.start();
        while (!try self.showsTyped()) try self.waitMore(&timer);
    }

    fn showsTyped(self: *Shell) !bool {
        const state = self.lock();
        defer state.terminal_mutex.unlock();
        const screen = state.terminal.screens.active;
        const text = try screen.dumpStringAlloc(allocator, .{ .active = .{} });
        defer allocator.free(text);
        const start_of_last = if (std.mem.lastIndexOf(u8, text, "\n" ++ prompt)) |index|
            index + 1
        else if (std.mem.startsWith(u8, text, prompt)) 0 else return false;
        const prompt_row = std.mem.count(u8, text[0..start_of_last], "\n");
        var shown: std.ArrayList(u8) = .empty;
        defer shown.deinit(allocator);
        var rows = std.mem.splitScalar(u8, text[start_of_last + prompt.len ..], '\n');
        while (rows.next()) |row| try shown.appendSlice(allocator, row);
        return std.mem.eql(u8, std.mem.trimEnd(u8, shown.items, " "), self.typed.items) and
            screen.cursor.y == prompt_row + (prompt.len + self.typed.items.len) / state.terminal.cols;
    }

    fn expectInHistory(self: *Shell, expected: []const u8) !void {
        const state = self.lock();
        defer state.terminal_mutex.unlock();
        const screen = state.terminal.screens.active;
        const all = try screen.dumpStringAlloc(allocator, .{ .screen = .{} });
        defer allocator.free(all);
        const shown = try screen.dumpStringAlloc(allocator, .{ .active = .{} });
        defer allocator.free(shown);
        try std.testing.expect(std.mem.indexOf(u8, all, expected) != null);
        try std.testing.expect(std.mem.indexOf(u8, shown, expected) == null);
    }

    fn waitMore(self: *Shell, timer: *platform.monotonic.Timer) !void {
        if (self.runtime.primaryFailure() != null) return error.TerminalRuntimeFailed;
        if (timer.read() < step_timeout_ns) return platform.monotonic.sleep(10 * std.time.ns_per_ms);
        const state = self.lock();
        defer state.terminal_mutex.unlock();
        const screen = state.terminal.screens.active;
        const text = try screen.dumpStringAlloc(allocator, .{ .active = .{} });
        defer allocator.free(text);
        std.debug.print("typed {s}, cursor {d},{d}, screen {d}x{d}:\n{s}\n", .{
            self.typed.items, screen.cursor.x, screen.cursor.y, state.terminal.cols, state.terminal.rows, text,
        });
        return error.ConsoleScreenOutOfStep;
    }
};
