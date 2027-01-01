//! The handover record as untrusted bytes (TH-030): a corrupt, truncated, or
//! unknown-required-section record, or one that waits on a continuation, is refused before
//! anything starts; a record whose screen does not restore moves its program with what of the
//! screen did; mutations that keep the checksums never end the Host; and the stored generation-1
//! sample imports with its whole screen.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const screen_text = @import("screen_text.zig");
const ScriptedOutput = @import("scripted_output.zig").ScriptedOutput;
const std = harness.std;
const ghostty_vt = harness.ghostty_vt;
const subject = harness.subject;
const handover = fixture.handover;
const envelope = handover.envelope;
const allocator = fixture.allocator;
const Kept = @FieldType(@FieldType(subject.HandoverFacts, "screen"), "kept");

/// The stored sample's bytes are final: a change to the format is a new generation and a new
/// sample, never a rewrite of this one.
const sample = @embedFile("fixtures/handover-record-1.obhr");

const sample_corpus = "\x1b]2;handover-sample\x1b\\\x1b]7;file://sample-host/work\x1b\\" ++
    // A scroll region homes the cursor, so it comes before the text.
    "\x1b[?1h\x1b[?2004h\x1b[?1002h\x1b[?1006h\x1b[5 q\x1b[3;20r" ++
    "\x1b[1;32msample line\x1b[0m 中文 😀 \x1b]8;id=s;https://example.com/sample\x1b\\link\x1b]8;;\x1b\\\r\n" ++
    "\x07\x1b]52;c;c2FtcGxl\x1b\\\x1b]133;P\x1b\\sample> \x1b]133;B\x1b\\";

/// A Kitty image with two placements, so the record carries an image section.
const image_corpus = "\x1b_Ga=T,t=d,f=24,i=7,s=1,v=2,q=2;AQIDBAUG\x1b\\\x1b_Ga=p,i=7,p=3,c=2,r=1,z=-5,q=2\x1b\\";

/// A record of a terminal fed `sample_corpus` and `image_corpus` whose program left input unread;
/// the caller frees it.
fn sourceRecord(stand_in: *const fixture.StandIn) ![]u8 {
    const record = try recordOf(stand_in, sample_corpus ++ image_corpus);
    defer allocator.free(record);
    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    var content = contentOf(&decoded);
    content.unwritten_input = &.{
        .{ .source = .client, .bytes = "typed ahead" },
        .{ .source = .reply, .bytes = "\x1b[0n" },
        .{ .source = .bulk_reply, .bytes = "pasted" },
    };
    content.resume_records.items[0] = .{ .pid = 7, .time = 1, .held = .{ .command = .{
        .words = "pi\x00--session\x00x",
        .directory = if (harness.target_builtin.os.tag == .windows) "C:\\work" else "/work",
    } } };
    content.resume_records.count = 1;
    return reframe(content);
}

/// A record of an 80x24 terminal fed `corpus`; the caller frees it.
fn recordOf(stand_in: *const fixture.StandIn, corpus: []const u8) ![]u8 {
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, stand_in, 80, 24);
    defer source.destroy();
    output.commit(corpus);
    return fixture.exportParked(source);
}

/// Imports `bytes` up to the start of its first worker; a refusal must come earlier.
fn expectRefused(stand_in: *const fixture.StandIn, bytes: []const u8, expected: ?anyerror) !void {
    var spawner: fixture.RefusingSpawner = .{};
    const result = subject.testing.importHandoverUsingSpawner(allocator, bytes, stand_in.launch(80, 24), &spawner);
    if (result) |_| return error.TestUnexpectedResult else |err| {
        if (expected) |value| try std.testing.expectEqual(value, err);
        try std.testing.expect(err != error.InjectedSpawnFailure);
    }
    try std.testing.expectEqual(@as(usize, 0), spawner.spawns);
}

/// Whether the import of `bytes` reached its first worker, proving the record was accepted, or was
/// refused before anything started.
fn reachesWorkers(stand_in: *const fixture.StandIn, bytes: []const u8) !bool {
    var spawner: fixture.RefusingSpawner = .{};
    const result = subject.testing.importHandoverUsingSpawner(allocator, bytes, stand_in.launch(80, 24), &spawner);
    if (result) |_| return error.TestUnexpectedResult else |err| {
        const reached = err == error.InjectedSpawnFailure;
        try std.testing.expectEqual(@as(usize, @intFromBool(reached)), spawner.spawns);
        return reached;
    }
}

/// Re-frames `content` under fresh checksums.
fn reframe(content: handover.Content) ![]u8 {
    return handover.encode(allocator, content);
}

fn contentOf(decoded: *const handover.Decoded) handover.Content {
    return .{
        .product_version = decoded.product_version,
        .pin = subject.handover_pin,
        .terminal = decoded.terminal,
        .configuration = decoded.configuration,
        .screen = decoded.screen,
        .engine = decoded.engine,
        .console = decoded.console,
        .images = decoded.images,
        .unwritten_input = decoded.unwritten_input,
        .resume_records = decoded.resume_records,
    };
}

test "a corrupt, truncated, or unknown-required-section record, or one with pending continuation, is refused and creates nothing" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const record = try sourceRecord(&stand_in);
    defer allocator.free(record);
    try std.testing.expect(try reachesWorkers(&stand_in, record));

    for (0..record.len) |length| try expectRefused(&stand_in, record[0..length], null);
    const corrupt = try allocator.dupe(u8, record);
    defer allocator.free(corrupt);
    for (0..record.len) |index| {
        corrupt[index] ^= 0x01;
        try expectRefused(&stand_in, corrupt, null);
        corrupt[index] ^= 0x01;
    }

    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    {
        var content = contentOf(&decoded);
        // The bell inside the unfinished sequence would ring again.
        content.engine.unfinished_output = "\x1b[3\x07";
        const repeating = try reframe(content);
        defer allocator.free(repeating);
        try expectRefused(&stand_in, repeating, error.InvalidRecord);
    }
    {
        var content = contentOf(&decoded);
        content.engine.conpty = .{ .clear = true, .size = null, .size_after_clear = null };
        const signalling = try reframe(content);
        defer allocator.free(signalling);
        try expectRefused(&stand_in, signalling, error.SignalPending);
    }
    {
        // A program that ended reads no input.
        var content = contentOf(&decoded);
        content.terminal.inputs.lifecycle = .{ .exited = .{
            .final_revision = content.terminal.revision,
            .termination = .none,
            .result = .{ .exit_code = 0 },
        } };
        const ended = try reframe(content);
        defer allocator.free(ended);
        try expectRefused(&stand_in, ended, error.InvalidRecord);
    }
    {
        // Ghostty's snapshot with an unfinished OSC 8 in its continuation record.
        var reader: std.Io.Reader = .fixed(decoded.screen);
        var snapshot = try ghostty_vt.snapshot.decodeExact(allocator, harness.thread_sync.io(), &reader, .{ .max_continuation_bytes = 0 });
        defer snapshot.deinit(allocator);
        var screen: std.Io.Writer.Allocating = .init(allocator);
        defer screen.deinit();
        try ghostty_vt.snapshot.encode(allocator, &screen.writer, &snapshot.terminal.?, .{
            .continuation = .{ .bytes = "\x1b]8;;https://example.com/cut" },
        });
        var content = contentOf(&decoded);
        content.screen = screen.written();
        const continuing = try reframe(content);
        defer allocator.free(continuing);
        try expectRefused(&stand_in, continuing, error.ContinuationPending);
    }
    {
        const framed = try envelope.decode(record);
        var sections: [envelope.max_sections]envelope.Section = undefined;
        @memcpy(sections[0..framed.count], framed.sections[0..framed.count]);
        sections[framed.count] = .{ .tag = @enumFromInt(std.math.maxInt(u16)), .required = true, .payload = "future" };
        const header: envelope.Header = .{ .product_version = framed.header.product_version, .pin = framed.header.pin };
        const unknown = try envelope.encode(allocator, header, sections[0 .. framed.count + 1]);
        defer allocator.free(unknown);
        try expectRefused(&stand_in, unknown, error.UnknownRequiredSection);
        // A section a later Host may add without requiring it is read past.
        sections[framed.count].required = false;
        const optional = try envelope.encode(allocator, header, sections[0 .. framed.count + 1]);
        defer allocator.free(optional);
        try std.testing.expect(try reachesWorkers(&stand_in, optional));
    }
}

test "every launch kind travels, and a Host before a kind reads another program" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const record = try sourceRecord(&stand_in);
    defer allocator.free(record);
    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    for (std.enums.values(harness.pty_process.LaunchKind)) |kind| {
        var content = contentOf(&decoded);
        content.terminal.launch_kind = kind;
        const moved = try reframe(content);
        defer allocator.free(moved);
        var arrived = try handover.decode(allocator, moved, subject.handover_pin);
        defer arrived.deinit();
        try std.testing.expectEqual(kind, arrived.terminal.launch_kind);
        // A Host before the kind knows neither its code nor the section that names it.
        const framed = try envelope.decode(moved);
        const known = try handover.host_sections.decodeTerminal(framed.find(.terminal).?);
        for (framed.sections[0..framed.count]) |section| if (section.tag == .launch_kind) {
            try std.testing.expect(!section.required);
            try std.testing.expectEqual(.other, known.launch_kind);
        };
    }
}

test "mutations of the Host's sections under fresh checksums are refused or restore without ending the Host" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const record = try sourceRecord(&stand_in);
    defer allocator.free(record);
    const framed = try envelope.decode(record);
    const header: envelope.Header = .{ .product_version = framed.header.product_version, .pin = framed.header.pin };

    var refused: usize = 0;
    var accepted: usize = 0;
    for (0..framed.count) |section_index| {
        // Ghostty's snapshot carries its own checksums and malformed-input evidence.
        if (framed.sections[section_index].tag == .screen) continue;
        const payload = try allocator.dupe(u8, framed.sections[section_index].payload);
        defer allocator.free(payload);
        var sections = framed.sections;
        sections[section_index].payload = payload;
        for (payload) |*byte| {
            for ([_]u8{ 0x01, 0xff }) |mask| {
                byte.* ^= mask;
                defer byte.* ^= mask;
                const mutated = try envelope.encode(allocator, header, sections[0..framed.count]);
                defer allocator.free(mutated);
                if (try reachesWorkers(&stand_in, mutated)) accepted += 1 else refused += 1;
            }
        }
    }
    std.debug.print("handover mutations: {d} refused, {d} accepted\n", .{ refused, accepted });
    try std.testing.expect(refused > 0 and accepted > 0);
}

const PagePlace = enum { screen, history };

/// PAGE header fields a forged page replaces.
const PageFields = struct {
    columns: ?u16 = null,
    rows: ?u16 = null,
    style_count: ?u16 = null,
    grapheme_bytes: ?u32 = null,
    string_bytes: ?u32 = null,
};

/// A copy of the snapshot `screen` whose first PAGE record of a SCREEN, or of a HISTORY, has these
/// header fields, under a fresh record checksum; the caller frees it.
fn forgePage(screen: []const u8, place: PagePlace, fields: PageFields) ![]u8 {
    const snapshot = ghostty_vt.snapshot;
    const forged = try allocator.dupe(u8, screen);
    errdefer allocator.free(forged);
    var offset: usize = snapshot.envelope.encoded_len;
    var in_history = false;
    while (true) {
        var reader: std.Io.Reader = .fixed(forged[offset..]);
        const header = try snapshot.record.Header.decode(&reader);
        const payload = forged[offset + snapshot.record.Header.len ..][0..header.payload_len];
        try std.testing.expect(header.tag != .finish);
        if (header.tag == .ready) in_history = true;
        if (header.tag == .page and in_history == (place == .history)) {
            if (fields.columns) |value| std.mem.writeInt(u16, payload[0..2], value, .little);
            if (fields.rows) |value| std.mem.writeInt(u16, payload[2..4], value, .little);
            if (fields.style_count) |value| std.mem.writeInt(u16, payload[4..6], value, .little);
            if (fields.grapheme_bytes) |value| std.mem.writeInt(u32, payload[12..16], value, .little);
            if (fields.string_bytes) |value| std.mem.writeInt(u32, payload[16..20], value, .little);
            var crc: std.hash.crc.Crc32Iscsi = .init();
            crc.update(forged[offset..][0..6]);
            crc.update(payload);
            std.mem.writeInt(u32, forged[offset + 6 ..][0..4], crc.final(), .little);
            return forged;
        }
        offset += snapshot.record.Header.len + header.payload_len;
    }
}

/// `record` with `screen` in place of its screen section, framed by the envelope alone, as another
/// build's record could be; the caller frees it.
fn withScreen(record: []const u8, screen: []const u8) ![]u8 {
    const framed = try envelope.decode(record);
    var sections = framed.sections;
    for (sections[0..framed.count]) |*section| {
        if (section.tag == .screen) section.payload = screen;
    }
    const header: envelope.Header = .{ .product_version = framed.header.product_version, .pin = framed.header.pin };
    return envelope.encode(allocator, header, sections[0..framed.count]);
}

/// A full-screen program's state on the alternate screen: its title, paste and mouse modes, Kitty
/// keyboard flags, and text.
const full_screen_corpus = "\x1b]2;handover-tier\x1b\\\x1b[?1049h\x1b[?2004h\x1b[?1002h\x1b[?1006h\x1b[>1u" ++
    "full-screen text\r\n";

/// Imports `record`, which must keep `kept` of its screen, and shows its program still runs. The
/// runtime reads through `output` until it is destroyed, so `output` must outlive it.
fn expectMoved(stand_in: *const fixture.StandIn, output: *ScriptedOutput, record: []const u8, kept: Kept) !fixture.Imported {
    try std.testing.expect(try reachesWorkers(stand_in, record));
    var imported = try fixture.importScripted(record, output, stand_in);
    errdefer imported.deinit();
    try std.testing.expectEqual(kept, imported.facts.screen.kept);
    try std.testing.expect(imported.facts.screen.dropped_by != null);
    output.commit("after-import\r\n");
    var capture = try screen_text.read(imported.runtime, allocator, 64 * 1024);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "after-import") != null);
    return imported;
}

test "a record whose screen does not restore moves its program with what of the screen did" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const record = try recordOf(&stand_in, full_screen_corpus);
    defer allocator.free(record);
    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();

    {
        // The screen's own page does not decode: blank screens keep the program's modes.
        const forged = try forgePage(decoded.screen, .screen, .{ .style_count = 0xffff });
        defer allocator.free(forged);
        const moved = try withScreen(record, forged);
        defer allocator.free(moved);
        var output: ScriptedOutput = .{};
        var imported = try expectMoved(&stand_in, &output, moved, .modes);
        defer imported.deinit();
        const state = harness.runtimeState(imported.runtime);
        state.terminal_mutex.lock();
        defer state.terminal_mutex.unlock();
        const terminal = &state.terminal;
        try std.testing.expect(terminal.screens.active_key == .alternate);
        try std.testing.expect(terminal.modes.get(.bracketed_paste));
        try std.testing.expect(terminal.flags.mouse_event == .button);
        try std.testing.expect(terminal.flags.mouse_format == .sgr);
        try std.testing.expect(terminal.screens.active.kitty_keyboard.current().disambiguate);
        try std.testing.expectEqualStrings("handover-tier", terminal.getTitle().?);
    }
    {
        // Another Ghostty wrote the snapshot: none of it is read.
        var content = contentOf(&decoded);
        content.pin = "ghostty-1.3.2-dev-foreign";
        const foreign = try reframe(content);
        defer allocator.free(foreign);
        var output: ScriptedOutput = .{};
        var imported = try expectMoved(&stand_in, &output, foreign, .nothing);
        defer imported.deinit();
        try std.testing.expectEqual(error.ForeignPin, imported.facts.screen.dropped_by.?);
        const state = harness.runtimeState(imported.runtime);
        state.terminal_mutex.lock();
        defer state.terminal_mutex.unlock();
        try std.testing.expect(state.terminal.screens.active_key == .primary);
        try std.testing.expect(state.terminal.getTitle() == null);
    }
}

test "a history page that does not decode ends the history and keeps the screen" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    // Enough lines that the primary screen holds pages of history.
    var corpus: std.Io.Writer.Allocating = .init(allocator);
    defer corpus.deinit();
    for (0..3000) |line| try corpus.writer.print("history line {d}\r\n", .{line});
    const record = try recordOf(&stand_in, corpus.written());
    defer allocator.free(record);
    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();

    const forged = try forgePage(decoded.screen, .history, .{ .style_count = 0xffff });
    defer allocator.free(forged);
    const moved = try withScreen(record, forged);
    defer allocator.free(moved);
    var output: ScriptedOutput = .{};
    var imported = try expectMoved(&stand_in, &output, moved, .screens);
    defer imported.deinit();
    var capture = try screen_text.read(imported.runtime, allocator, 1024 * 1024);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "history line 2999") != null);
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "history line 0\n") == null);
}

test "a screen section whose pages would exceed the page bound moves its program before Ghostty allocates them" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const record = try sourceRecord(&stand_in);
    defer allocator.free(record);
    var decoded = try handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    const memory = try handover.screen_pages.pageMemory(decoded.screen);
    try std.testing.expect(memory > 0 and memory <= handover.max_page_memory_bytes);

    // Past Ghostty's 4 GiB page assert, and about 1 GiB, which Ghostty would allocate and zero.
    for ([_]PageFields{
        .{ .columns = 0xffff, .rows = 0xffff, .grapheme_bytes = 0xffff_ffff, .string_bytes = 0xffff_ffff },
        .{ .columns = 80, .rows = 24, .grapheme_bytes = 1 << 30, .string_bytes = 0 },
    }) |fields| {
        const forged = try forgePage(decoded.screen, .screen, fields);
        defer allocator.free(forged);
        try std.testing.expectError(error.TooLarge, handover.screen_pages.pageMemory(forged));
        var content = contentOf(&decoded);
        content.screen = forged;
        try std.testing.expectError(error.RecordTooLarge, reframe(content));
        const forged_record = try withScreen(record, forged);
        defer allocator.free(forged_record);
        var output: ScriptedOutput = .{};
        var imported = try expectMoved(&stand_in, &output, forged_record, .modes);
        defer imported.deinit();
        try std.testing.expectEqual(error.RecordTooLarge, imported.facts.screen.dropped_by.?);
    }
}

test "the stored generation-1 sample imports" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(sample, &output, &stand_in);
    defer imported.deinit();
    try std.testing.expectEqualStrings("0.1.0-beta.16", imported.facts.product_version);
    // A Ghostty pin bump needs a reader for this snapshot, or the sample loses its screen.
    try std.testing.expectEqual(Kept.whole, imported.facts.screen.kept);
    try std.testing.expectEqual(@as(u16, 80), imported.facts.terminal.geometry.columns);
    try std.testing.expectEqual(@as(u16, 24), imported.facts.terminal.geometry.rows);
    output.commit("echo after-import\r\n");

    var capture = try screen_text.read(imported.runtime, allocator, 64 * 1024);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "sample line 中文 😀 link") != null);
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "sample> echo after-import") != null);
    const state = harness.runtimeState(imported.runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    try std.testing.expectEqualStrings("handover-sample", state.terminal.getTitle().?);
}
