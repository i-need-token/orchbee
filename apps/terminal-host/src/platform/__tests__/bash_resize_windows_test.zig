const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const test_options = @import("platform_test_options");

const Process = platform.process.Process;

const Screen = struct {
    process: *Process,
    bytes: [8192]u8 = undefined,
    length: std.atomic.Value(usize) = .init(0),

    fn run(self: *Screen) void {
        var length: usize = 0;
        while (length < self.bytes.len) {
            const count = self.process.read(self.bytes[length..]) catch return;
            if (count == 0) return;
            length += count;
            self.length.store(length, .release);
        }
    }

    fn waitFor(self: *const Screen, text: []const u8) !void {
        const timer = try platform.monotonic.Timer.start();
        while (std.mem.indexOf(u8, self.bytes[0..self.length.load(.acquire)], text) == null) {
            if (timer.read() > 15 * std.time.ns_per_s) return error.ProgramDidNotAnswer;
            platform.monotonic.sleep(5 * std.time.ns_per_ms);
        }
    }
};

/// What the program at `name` reads when "a" is typed before a resize and "bc" long after it.
fn typedAroundResize(name: []const u8, beside_runtime: bool, buffer: []u8) ![]const u8 {
    const allocator = std.testing.allocator;
    var temporary = std.testing.tmpDir(.{});
    defer temporary.cleanup();
    try std.Io.Dir.cwd().copyFile(test_options.typed_input_fixture, temporary.dir, name, std.testing.io, .{});
    if (beside_runtime) try temporary.dir.writeFile(std.testing.io, .{ .sub_path = "msys-2.0.dll", .data = "" });
    const executable = try temporary.dir.realPathFileAlloc(std.testing.io, name, allocator);
    defer allocator.free(executable);
    const directory = std.fs.path.dirname(executable).?;
    var process = try Process.spawn(allocator, .{
        .executable = executable,
        .arguments = &.{"typed"},
        .current_directory = directory,
        .environment = &.{},
        .columns = 80,
        .rows = 24,
    });
    defer process.deinit();
    var screen: Screen = .{ .process = &process };
    const reader = try std.Thread.spawn(.{}, Screen.run, .{&screen});
    process.registerReaderThread(reader.getHandle());
    var joined = false;
    defer if (!joined) {
        process.forceTerminate() catch {};
        process.abortRead() catch {};
        reader.join();
    };
    try screen.waitFor("ready");
    _ = try process.write("a");
    try screen.waitFor(".");
    try process.resize(90, 24);
    platform.monotonic.sleep(400 * std.time.ns_per_ms);
    for ([_][]const u8{ "b", "c", "\r" }) |key| _ = try process.write(key);
    const exit = try process.wait();
    try process.finishPtyAfterChildExit();
    reader.join();
    joined = true;
    try std.testing.expectEqual(platform.process.ExitResult{ .exit_code = 0 }, exit);
    return temporary.dir.readFile(std.testing.io, "typed", buffer);
}

// An MSYS bash can lose the first key after a resize, so a NUL goes ahead to be lost instead. Any
// other program would act on that NUL.
test "a NUL precedes the first input after a resize for an MSYS bash and for no other program" {
    if (builtin.os.tag != .windows) return error.SkipZigTest;
    var buffer: [64]u8 = undefined;
    try std.testing.expectEqualStrings("a\x00bc", try typedAroundResize("bash.exe", true, &buffer));
    try std.testing.expectEqualStrings("abc", try typedAroundResize("vim.exe", true, &buffer));
    try std.testing.expectEqualStrings("abc", try typedAroundResize("bash.exe", false, &buffer));
}
