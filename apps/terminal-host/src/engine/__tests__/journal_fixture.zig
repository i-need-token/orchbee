//! Shared steps of the journal tests: a rebuild of a terminal from the journal it keeps, as another
//! Host would do it, and the comparison of the two.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const terminal_equality = @import("terminal_equality.zig");
const std = harness.std;
const monotonic = harness.platform_boundary.monotonic;
const shared_memory = harness.platform_boundary.shared_memory;
const subject = harness.subject;
const TerminalRuntime = harness.TerminalRuntime;
const handover = fixture.handover;
const allocator = std.testing.allocator;

const journal_timeout_ns = 60 * std.time.ns_per_s;

/// Whether the terminal could make a journal as it stands: it is inside no sequence too long to
/// carry.
pub fn ready(runtime: *TerminalRuntime) bool {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    return subject.testing.baseReadyLocked(state);
}

/// Has the terminal make its next journal as soon as it can.
pub fn renew(runtime: *TerminalRuntime) void {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    state.journal.next_at_ns = 0;
    state.journal.changed_at_ns = 0;
    state.animation_condition.broadcast();
}

/// The journal the terminal keeps now, once no newer one is due: output that comes faster than the
/// terminal may make journals fills one, which then ends before the terminal does. The caller closes
/// it.
pub fn open(runtime: *TerminalRuntime) !shared_memory.Region {
    const state = harness.runtimeState(runtime);
    var timer = try monotonic.Timer.start();
    while (timer.read() < journal_timeout_ns) : (monotonic.sleep(std.time.ns_per_ms)) {
        state.terminal_mutex.lock();
        defer state.terminal_mutex.unlock();
        const journal = &state.journal;
        const log = if (journal.current) |*log| log else continue;
        if (log.writer.filling()) {
            journal.next_at_ns = 0;
            state.animation_condition.broadcast();
            continue;
        }
        if (journal.offered_at_ns == 0 or journal.changed_at_ns != null or journal.previous != null) continue;
        return try .open(shared_memory.duplicate(log.writer.region.handle).?);
    }
    return error.JournalNotMade;
}

/// The terminal as another Host rebuilds it; it runs no worker, so the caller abandons it.
pub fn rebuild(runtime: *TerminalRuntime, region: *const shared_memory.Region) !subject.HandoverImportPreparation {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    const theme = state.profile.themeDefaults(&state.terminal);
    state.terminal_mutex.unlock();
    const prepared = try TerminalRuntime.prepareRecovery(allocator, .{
        .identity = fixture.inputs.terminal.identity,
        .holding = [_]u8{0x21} ** 16,
        .mark = [_]u8{0x22} ** 16,
        .geometry = .{ .columns = 80, .rows = 24, .cell_pixel_width = 0, .cell_pixel_height = 0 },
        .profile = .{
            .color_scheme = theme.color_scheme,
            .default_background_rgb = theme.default_background_rgb,
            .default_cursor_rgb = theme.default_cursor_rgb,
            .default_foreground_rgb = theme.default_foreground_rgb,
            .device_primary_conformance_level = 62,
            .device_primary_features = &.{},
            .device_secondary_type = 1,
            .device_secondary_firmware_version = 0,
            .device_secondary_rom_cartridge = 0,
            .device_tertiary_unit_id = 0,
            .enquiry_response = "",
            .palette = &theme.palette,
            .version_response = "",
        },
        .scrollback_bytes = state.scrollback_bytes,
    }, null, .other, region);
    // Its commit would bring the process, whose facts an export reads as well.
    prepared.runtime.process = harness.pty_process.Process.settled(.other, false);
    return prepared;
}

/// What the rebuilt terminal shows, history first, as plain text. The caller owns it.
pub fn text(rebuilt: *const subject.HandoverImportPreparation) ![]u8 {
    var out: std.Io.Writer.Allocating = .init(allocator);
    errdefer out.deinit();
    var formatter: harness.ghostty_vt.formatter.ScreenFormatter = .init(
        rebuilt.runtime.terminal.screens.active,
        .{ .emit = .plain, .trim = true, .unwrap = true },
    );
    try formatter.format(&out.writer);
    return out.toOwnedSlice();
}

/// Requires that the terminal as rebuilt from its journal is the one it is now.
pub fn expectRebuilds(runtime: *TerminalRuntime) !void {
    var region = try open(runtime);
    defer region.close();
    var rebuilt = try rebuild(runtime, &region);
    defer rebuilt.abandon();
    const screen = rebuilt.facts.screen;
    if (screen.kept != .whole or screen.redraw()) {
        const view: harness.engine_boundary.journal.View = try .read(&region);
        std.debug.print("rebuilt {any} from {d} bytes and {d} resizes, cut for {?d} ns\n", .{ screen, view.log.len, view.marks.len, view.cut_for_ns });
        return error.NotRebuilt;
    }
    try expectSame(runtime, &rebuilt);
}

pub fn expectSame(runtime: *TerminalRuntime, rebuilt: *const subject.HandoverImportPreparation) !void {
    const expected = harness.runtimeState(runtime);
    const actual = rebuilt.runtime;
    expected.terminal_mutex.lock();
    defer expected.terminal_mutex.unlock();
    // A capture looks at the oldest row; until then what it moved by stays unseen.
    for ([_]@TypeOf(expected){ expected, actual }) |state| try state.command_observation.refresh(&state.terminal);

    const memory = std.math.maxInt(u32);
    const expected_record = try subject.testing.exportBaseLocked(expected, allocator, memory);
    defer allocator.free(expected_record);
    const actual_record = try subject.testing.exportBaseLocked(actual, allocator, memory);
    defer allocator.free(actual_record);
    // An export clears halves of wide characters, so both are compared after theirs.
    try terminal_equality.compare(&expected.terminal, &actual.terminal, .replayed);
    var expected_decoded = try handover.decode(allocator, expected_record, subject.handover_pin);
    defer expected_decoded.deinit();
    var actual_decoded = try handover.decode(allocator, actual_record, subject.handover_pin);
    defer actual_decoded.deinit();
    try std.testing.expect(actual_decoded.terminal.revision > expected_decoded.terminal.revision);
    try std.testing.expectEqualDeep(expected_decoded.terminal.geometry, actual_decoded.terminal.geometry);
    try std.testing.expectEqualDeep(expected_decoded.terminal.viewport_geometry, actual_decoded.terminal.viewport_geometry);
    try std.testing.expectEqualDeep(expected_decoded.configuration, actual_decoded.configuration);
    try std.testing.expectEqualDeep(expected_decoded.images, actual_decoded.images);
    try fixture.expectSameReports(&expected_decoded, &actual_decoded);
    const expected_rows = commandRows(expected, expected_decoded.engine);
    const actual_rows = commandRows(actual, actual_decoded.engine);
    // Either may have lost count of a command's rows: the one that showed its other screen meanwhile,
    // or the one that pruned more.
    if (expected_rows != null and actual_rows != null) try std.testing.expectEqualDeep(expected_rows, actual_rows);
    try std.testing.expectEqualDeep(comparable(expected, expected_decoded.engine), comparable(actual, actual_decoded.engine));
}

/// Where the last command starts and ends, counted from the newest row; null when its rows no longer
/// count from the oldest one.
fn commandRows(state: anytype, engine: handover.EngineState) ?[2]u64 {
    const committed = engine.command_observation.committed;
    const command = committed.command orelse return null;
    if (command.output_epoch != committed.output_epoch) return null;
    const rows = state.terminal.screens.active.pages.total_rows;
    return .{ rows - command.start_row, if (command.completed) rows - command.end_row else 0 };
}

/// The engine state with what a rebuild cannot repeat reduced to whether it is there: times, the
/// numbers a Host publishes its screens and rows under, and the count of typed inputs, which a
/// rebuild raises so a prompt is typed at only once it shows again. Rows count from the newest.
fn comparable(state: anytype, engine: handover.EngineState) handover.EngineState {
    var result = engine;
    result.metadata_revision = @intFromBool(engine.metadata_revision != 0);
    result.typed_input_sequence = 0;
    if (result.program_status) |*status| status.reported_at_nanoseconds = 0;
    if (result.command_elapsed_ns) |*elapsed| elapsed.* = 0;
    const committed = &result.command_observation.committed;
    if (committed.command) |*command| {
        command.output_epoch = 0;
        command.start_row = 0;
        command.end_row = 0;
        command.started_at_nanoseconds = 0;
        command.generation = 0;
    }
    committed.output_epoch = 0;
    // Both were just looked at, so each counts from its oldest row, or from none when its record left
    // the oldest ones out.
    result.command_observation.origin = .none;
    if (result.synchronized_output_remaining_ns) |*remaining| remaining.* = 0;
    if (result.cursor_paint_remaining_ns) |*remaining| remaining.* = 0;
    if (result.prompt_gate.anchor) |*anchor| {
        if (anchor.marked_age_ns) |*age| age.* = 0;
        if (anchor.place == .holds) {
            const point = &anchor.place.holds;
            const screen = state.terminal.screens.get(if (point.screen == .primary) .primary else .alternate).?;
            point.y = @intCast(screen.pages.total_rows - point.y);
        }
    }
    return result;
}
