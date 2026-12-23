//! A terminal's journal: whatever moment its base was made at, the output and resizes it logged
//! since rebuild the terminal its Host had; one that misses something, or ended the Hosts that read
//! it, still rebuilds what it can; and the stored generation-1 sample rebuilds its whole screen.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const journal_fixture = @import("journal_fixture.zig");
const ScriptedOutput = @import("scripted_output.zig").ScriptedOutput;
const std = harness.std;
const journal = harness.engine_boundary.journal;
const shared_memory = harness.platform_boundary.shared_memory;

/// The stored sample's bytes are final, as the record's are. It is a journal a Host made, without the
/// room its log left unused.
const sample = @embedFile("fixtures/terminal-journal-1.obtj");

test "journal: a terminal rebuilds from its base and what followed it" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();
    output.commit("\x1b]2;before\x1b\\\x1b[?2004h\x1b[31mred\x1b[0m\r\nhalf a character: \xe4\xb8");
    source.keepJournal(true);
    try journal_fixture.expectRebuilds(source);
    output.commit("\xad\r\n\x1b[1;32mgreen and half a sequence\x1b[3");
    _ = try source.resizeGeometry(100, 30, 0, 0);
    output.commit("5mmagenta\x1b[0m\r\n\x1b[?1049h\x1b[2J\x1b[5;5Hfull screen");
    try journal_fixture.expectRebuilds(source);
    _ = try source.resizeGeometry(60, 20, 0, 0);
    output.commit("\x1b[?1049lback\r\n\x1b]2;after\x1b\\\x1b]133;A\x1b\\$ \x1b]133;B\x1b\\");
    try journal_fixture.expectRebuilds(source);
}

test "journal: one that misses output or ended Hosts rebuilds less, and says so" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();
    output.commit("in the base\r\n");
    source.keepJournal(true);
    var region = try journal_fixture.open(source);
    defer region.close();
    output.commit("in the log\x1b[3");

    // The first Host that began to read it ended over it: its successor leaves the log out.
    _ = (try journal.View.read(&region)).begin();
    try expectLess(source, &region, error.JournalNotReplayed, "in the base", "in the log");
    // One rebuild that did not end its Host is no reason to leave anything out.
    try journal_fixture.expectRebuilds(source);

    // From here on the terminal may have done anything, such as ending the sequence it was inside.
    journal.cutNow(&region);
    try expectLess(source, &region, error.JournalCut, "in the log", null);

    // A second Host that ended over it leaves the third a blank terminal.
    for (0..2) |_| _ = (try journal.View.read(&region)).begin();
    try expectLess(source, &region, error.JournalEndsHosts, null, "in the base");
}

test "journal: the stored generation-1 sample rebuilds" {
    var region = try shared_memory.Region.create(sample.len);
    defer region.close();
    try std.testing.expect(region.back(0, sample.len));
    @memcpy(region.bytes[0..sample.len], sample);
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();

    var rebuilt = try journal_fixture.rebuild(source, &region);
    defer rebuilt.abandon();
    // A Ghostty pin bump needs a reader for this snapshot, or the sample loses its screen.
    try std.testing.expectEqual(.whole, rebuilt.facts.screen.kept);
    try std.testing.expect(!rebuilt.facts.screen.redraw());
    try std.testing.expectEqual(@as(u16, 72), rebuilt.facts.terminal.geometry.columns);
    try std.testing.expectEqual(@as(u16, 20), rebuilt.facts.terminal.geometry.rows);
    const shown = try journal_fixture.text(&rebuilt);
    defer std.testing.allocator.free(shown);
    for ([_][]const u8{ "sample line 中文 😀 link", "after the base", "after the resize" }) |line|
        try std.testing.expect(std.mem.indexOf(u8, shown, line) != null);
    try std.testing.expectEqualStrings("journal-sample", rebuilt.runtime.terminal.getTitle().?);
}

/// Requires a rebuild that asks for a redraw for `reason`, inside no sequence, which shows `present`
/// and not `absent`.
fn expectLess(source: *harness.TerminalRuntime, region: *const shared_memory.Region, reason: anyerror, present: ?[]const u8, absent: ?[]const u8) !void {
    var rebuilt = try journal_fixture.rebuild(source, region);
    defer rebuilt.abandon();
    try std.testing.expect(rebuilt.facts.screen.redraw());
    try std.testing.expectEqual(@as(?anyerror, reason), rebuilt.facts.screen.dropped_by);
    try std.testing.expect(rebuilt.runtime.stream.ground());
    const shown = try journal_fixture.text(&rebuilt);
    defer std.testing.allocator.free(shown);
    if (present) |line| try std.testing.expect(std.mem.indexOf(u8, shown, line) != null);
    if (absent) |line| try std.testing.expect(std.mem.indexOf(u8, shown, line) == null);
}
