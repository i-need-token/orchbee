//! Times of Enter: which input presses the key, and what a terminal tells of it.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const ScriptedOutput = @import("scripted_output.zig").ScriptedOutput;
const std = harness.std;
const enter_times = harness.engine_boundary.testing.enter_times;
const allocator = std.testing.allocator;

test "a press of Enter is found in every form a program asks for it, and nothing else is one" {
    const presses = [_][]const u8{
        "\r",
        "hello\r",
        "\x1b\r",
        "\x1b[13u",
        "\x1b[13;1u",
        "\x1b[13;5:1u",
        "\x1b[13;1:2u",
        "\x1b[57414;1u",
        "\x1b[27;5;13~",
        "\x1b[200~two\rlines\x1b[201~\r",
        "\x1b[200~a\x1b[201~\x1b[13u\x1b[13;1:3u",
    };
    for (presses) |input| {
        errdefer std.debug.print("press: {f}\n", .{std.ascii.hexEscape(input, .lower)});
        try std.testing.expect(enter_times.pressesEnter(input));
    }
    const others = [_][]const u8{
        "",
        "hello",
        "\n",
        "\x1b[13;1:3u",
        "\x1b[57414;1:3u",
        "\x1b[130u",
        "\x1b[97;5u",
        "\x1b[27;5;9~",
        "\x1b[13;2~",
        "\x1b[<0;13;13M",
        "\x1b[200~two\rlines\x1b[201~",
        "\x1b[200~two\r",
        "\x1b[",
    };
    for (others) |input| {
        errdefer std.debug.print("no press: {f}\n", .{std.ascii.hexEscape(input, .lower)});
        try std.testing.expect(!enter_times.pressesEnter(input));
    }
}

test "a terminal tells when Enter was pressed in it last" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const runtime = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer runtime.destroy();
    var sample = try runtime.sampleProcesses(allocator);
    defer sample.deinit();

    try runtime.enqueueInput("hello");
    {
        const evidence = try runtime.resumeEvidence(allocator, sample);
        defer evidence.deinit(allocator);
        try std.testing.expectEqual(@as(usize, 0), evidence.enter_times.len);
    }
    const before = nowMilliseconds();
    try runtime.enqueueInput("\r");
    try runtime.enqueueInput("more");
    const after = nowMilliseconds();
    {
        const evidence = try runtime.resumeEvidence(allocator, sample);
        defer evidence.deinit(allocator);
        try std.testing.expectEqual(@as(usize, 1), evidence.enter_times.len);
        try std.testing.expect(before <= evidence.enter_times[0] and evidence.enter_times[0] <= after);
    }

    var times: enter_times.EnterTimes = .{};
    for (1..enter_times.max_times + 4) |at| times.note(at);
    const held = try times.copy(allocator);
    defer allocator.free(held);
    try std.testing.expectEqual(enter_times.max_times, held.len);
    for (held, 4..) |time, expected| try std.testing.expectEqual(expected, time);
}

fn nowMilliseconds() u64 {
    return @intCast(@divFloor(std.Io.Timestamp.now(harness.thread_sync.io(), .real).toNanoseconds(), std.time.ns_per_ms));
}
