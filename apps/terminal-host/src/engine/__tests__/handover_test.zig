//! Exact export and import of one terminal within one Host (TH-030): prototype 2's corpus and a
//! busy shell restore identical state, and a corpus cut at every byte exports only where every
//! parser is at ground and, imported and fed the rest, ends identical to its source. Input a program
//! leaves unread moves with it. A restored terminal's screen gate refuses every key decided before
//! the move.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const screen_text = @import("screen_text.zig");
const scripted_output = @import("scripted_output.zig");
const ScriptedInput = scripted_output.ScriptedInput;
const ScriptedOutput = scripted_output.ScriptedOutput;
const std = harness.std;
const builtin = harness.target_builtin;
const monotonic = harness.platform_boundary.monotonic;
const pty_process = harness.pty_process;
const subject = harness.subject;
const TerminalRuntime = harness.TerminalRuntime;
const ReaderParkWait = subject.ReaderParkWait;
const allocator = fixture.allocator;

const capture_limit_bytes = 512 * 1024;
const output_timeout_ns = 60 * std.time.ns_per_s;
const screen_gate_quiet_ns = harness.protocol.Limits.screen_gate_quiet_milliseconds * std.time.ns_per_ms;

/// Prototype 2's corpus (proposals/platform/host-handover.md, "Prototype 2 result"), with the
/// sequences the Host's own scanners and effects keep beside Ghostty's state.
const prototype_corpus = primary_history ++ primary_state ++ alternate_screen;

const primary_history = history: {
    @setEvalBranchQuota(500_000);
    var bytes: []const u8 = "\x1b]4;1;rgb:12/34/56\x1b\\";
    for (0..60) |line| {
        bytes = bytes ++ std.fmt.comptimePrint(
            "\x1b[1;3{d}m{d:0>3}\x1b[0m \x1b[38;5;{d}mpalette\x1b[0m \x1b[38;2;{d};80;160;48;2;10;20;{d}mrgb\x1b[0m " ++
                "中文字符 😀 👍🏽 e\u{301} " ++
                "\x1b]8;id=doc-{d};https://example.com/doc/{d}\x1b\\explicit\x1b]8;;\x1b\\ " ++
                "\x1b]8;;https://example.com/implicit/{d}\x07implicit\x1b]8;;\x07\r\n",
            .{ line % 8, line, 16 + line, line * 4, line, line, line, line },
        );
        if (line % 10 == 0) bytes = bytes ++ ("w" ** 150) ++ "\r\n";
    }
    break :history bytes;
};

const command_id = "0123456789abcdef0123456789abcdef";
const prompt = "\x1b]133;P\x1b\\handover> \x1b]133;B\x1b\\";

const primary_state = "\x1b]2;handover-title\x1b\\" ++
    "\x1b]7;file://handover-host/work/dir\x1b\\" ++
    "\x1b[?1h\x1b[?2004h\x1b[?1002h\x1b[?1006h\x1b[?1004h\x1b[>4;2m\x1b[5 q" ++
    "\x1b[10;20H\x1b7\x1b[5;35r" ++
    "\x07\x1b]9;4;1;42\x1b\\\x1b]52;c;aGFuZG92ZXI=\x1b\\" ++
    "\x1b_orchbee.agent.v1;eyJraW5kIjoiY29ycmVsYXRpb24iLCJ2ZXJzaW9uIjoxfQ\x1b\\" ++
    prompt ++ "\x1b]133;C\x1b\\\x1b_orchbee.command.v1;start;" ++ command_id ++ "\x1b\\running\r\n" ++
    "\x1b_orchbee.command.v1;finish;" ++ command_id ++ ";0\x1b\\\x1b]133;D;0\x1b\\" ++ prompt ++
    // A prompt ends the program's reported status, so the report follows the last one.
    "\x1b]7501;state=working\x1b\\";

const alternate_screen = alternate: {
    @setEvalBranchQuota(100_000);
    var bytes: []const u8 = "\x1b[?1049h";
    for (1..41) |row| {
        bytes = bytes ++ std.fmt.comptimePrint("\x1b[{d};1H\x1b[3{d}malternate row {d:0>2} ", .{ row, row % 8, row }) ++ ("." ** 90);
    }
    break :alternate bytes ++ "\x1b[0m\x1b[3;30r\x1b[>5u\x1b[4 q\x1b[7;9H\x1b7" ++
        "\x1b]8;id=alt;https://example.com/alt\x1b\\active link";
};

/// Prototype 2's corpus in miniature, one of each kind of sequence a parser keeps across reads,
/// so the cut at every byte stays affordable in the debug build.
const cut_corpus = "a" ++
    "\x1b[1;31m" ++
    "b" ++
    "\x1b[38;2;1;2;3m" ++
    "中" ++
    "😀" ++
    "e" ++
    "\u{301}" ++
    "\x1b[0m" ++
    "\x1b]8;id=x;https://e.x/\x1b\\" ++
    "L" ++
    "\x1b]8;;\x1b\\" ++
    "\x1b]8;;https://i.x/\x07" ++
    "I" ++
    "\x1b]8;;\x07" ++
    "\x1b]2;cut-title\x07" ++
    "\x1b]7;file://h/w\x1b\\" ++
    "\x1b]7501;state=idle\x1b\\" ++
    "\x1b_orchbee.agent.v1;eyJraW5kIjoiY29ycmVsYXRpb24iLCJ2ZXJzaW9uIjoxfQ\x1b\\" ++
    "\x1b_orchbee.command.v1;ready\x1b\\" ++
    "\x1bPzz\x1b\\" ++
    "\x1b[?1002h" ++
    "\x1b[>4;2m" ++
    "\x1b[5 q" ++
    "\x1b7" ++
    "\x07" ++
    "\x1b]133;P\x1b\\" ++
    "$ " ++
    "\x1b]133;B\x1b\\" ++
    "\x1b[?1049h" ++
    "alt" ++
    "\x1b[>1u" ++
    "\x1b[?1049l" ++
    "\x1b8" ++
    "g\r\n";

/// Gives the terminal an attachment that holds focus, a key, and a button, then waits until the
/// writer has written what they sent.
fn holdInput(runtime: *TerminalRuntime) !void {
    const attachment_id = subject.AttachmentId.fromBytes([_]u8{0x51} ** 16);
    var attachment = try runtime.prepareAttachment(attachment_id, .{ .input = true, .read = false, .resize = false });
    attachment.commit();
    const held = [_]harness.protocol.SemanticInput{
        .{ .focus = .{ .focused = true } },
        .{ .key = .{
            .action = .press,
            .composing = false,
            .consumed_modifiers = .{},
            .key = "KeyA",
            .modifiers = .{},
            .text = "a",
            .unshifted_codepoint = 'a',
        } },
        .{ .mouse = .{ .action = .{ .press = .left }, .modifiers = .{}, .pressed_buttons = .{ .left = true }, .x = 5.5, .y = 3.25 } },
    };
    for (held) |input| {
        var prepared = try runtime.prepareAttachmentSemanticInput(attachment_id, input, std.math.maxInt(usize));
        defer prepared.deinit();
        _ = try prepared.commit();
    }
    var timer = try monotonic.Timer.start();
    while (harness.inputQueueSnapshot(runtime).entry_count != 0) {
        if (timer.read() >= output_timeout_ns) return error.InputNotWritten;
        monotonic.sleep(5 * std.time.ns_per_ms);
    }
}

test "export then import restores prototype 2's corpus exactly in every section" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 120, 40);
    defer source.destroy();
    source_output.commit(prototype_corpus);
    try holdInput(source);

    const record = try fixture.exportParked(source);
    defer allocator.free(record);
    var imported_output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(record, &imported_output, &stand_in);
    defer imported.deinit();

    try fixture.expectSameTerminal(source, imported.runtime);
    try fixture.expectDurationsCarried(record, imported.runtime);
    try fixture.expectSameSections(source, imported.runtime);
    try std.testing.expectEqual(@as(usize, 1), imported.facts.held_attachments.len);
    var decoded = try fixture.handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    // Every section is present, and the output ends outside every sequence.
    const engine = decoded.engine;
    try std.testing.expect(engine.prompt_gate.anchor != null);
    try std.testing.expect(engine.command_observation.committed.command != null);
    try std.testing.expect(engine.clipboard_pending != null);
    try std.testing.expect(engine.application_signals.len == 1);
    try std.testing.expect(engine.progress.state == .set and engine.program_status != null and engine.command_completion != null);
    try std.testing.expect(engine.bell_sequence == 1 and engine.held_input.len == 1);
    try std.testing.expectEqual(@as(usize, 0), engine.unfinished_output.len);
    try std.testing.expect(engine.conpty.empty());

    // Both go on identically.
    const more = "\x1b]8;;\x1b\\ closed\r\nafter import\r\n\x1b[?1049l\x1b]133;C\x1b\\back on the primary screen\r\n";
    source_output.commit(more);
    imported_output.commit(more);
    try fixture.expectSameTerminal(source, imported.runtime);
    try fixture.expectSameSections(source, imported.runtime);
}

/// Images on both screens: one with an internal and an external placement that scroll into
/// history, one with no placement, one known only by its number, and one on the alternate screen.
const image_corpus = "\x1b_Ga=T,t=d,f=24,i=7,s=1,v=2,q=2;AQIDBAUG\x1b\\" ++
    "\x1b_Ga=p,i=7,p=3,c=4,r=2,z=-5,q=2\x1b\\" ++
    "\x1b_Ga=t,t=d,f=32,i=9,s=1,v=1,q=2;AQIDBA==\x1b\\" ++
    "\x1b_Ga=T,t=d,f=24,I=5,s=1,v=1,q=2;/wAA\x1b\\" ++
    ("history\r\n" ** 30) ++
    "\x1b[?1049h\x1b_Ga=T,t=d,f=24,i=11,s=1,v=1,q=2;AP8A\x1b\\";

test "export then import restores each screen's Kitty images and placements, and a virtual placement is left out" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
    defer source.destroy();
    source_output.commit(image_corpus);

    const record = try fixture.exportParked(source);
    defer allocator.free(record);
    var decoded = try fixture.handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    try std.testing.expectEqual(@as(usize, 2), decoded.images.len);
    try std.testing.expectEqual(@as(usize, 3), decoded.images[0].images.len);
    try std.testing.expectEqual(@as(usize, 3), decoded.images[0].placements.len);
    try std.testing.expectEqual(@as(usize, 1), decoded.images[1].placements.len);

    var imported_output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(record, &imported_output, &stand_in);
    defer imported.deinit();
    try fixture.expectSameTerminal(source, imported.runtime);
    try fixture.expectSameSections(source, imported.runtime);

    // Both go on identically: an image without an id and a placement without one take the same
    // next ids.
    const more = "\x1b_Ga=T,t=d,f=24,s=1,v=1,q=2;AAD/\x1b\\\x1b[?1049l\x1b_Ga=p,i=7,q=2\x1b\\";
    source_output.commit(more);
    imported_output.commit(more);
    try fixture.expectSameTerminal(source, imported.runtime);
    try fixture.expectSameSections(source, imported.runtime);

    // Unicode placeholders name a virtual placement, which the section does not carry: the record
    // leaves it out and carries every image and placement it can.
    const before = try fixture.exportParked(source);
    defer allocator.free(before);
    source_output.commit("\x1b_Ga=p,U=1,i=9,c=1,r=1,q=2\x1b\\");
    const virtual = try fixture.exportParked(source);
    defer allocator.free(virtual);
    var before_decoded = try fixture.handover.decode(allocator, before, subject.handover_pin);
    defer before_decoded.deinit();
    var virtual_decoded = try fixture.handover.decode(allocator, virtual, subject.handover_pin);
    defer virtual_decoded.deinit();
    // The placement took the screen's next internal id, which travels.
    try std.testing.expectEqual(before_decoded.images.len, virtual_decoded.images.len);
    for (before_decoded.images, virtual_decoded.images) |expected, actual| {
        try std.testing.expectEqualDeep(expected.images, actual.images);
        try std.testing.expectEqualDeep(expected.placements, actual.placements);
    }
}

/// One line in each of 2,000 colors, then a shell prompt. A page holds more styles than a standard
/// page has room for, so each page grows and the screen holds more history than its scrollback
/// limit, while the prompt's anchor counts rows from the top of that history.
fn overgrownHistory() ![]u8 {
    var bytes: std.ArrayList(u8) = .empty;
    errdefer bytes.deinit(allocator);
    for (0..2000) |line| {
        try bytes.print(allocator, "\x1b[38;2;{d};{d};200mline {d:0>4}\x1b[0m\r\n", .{ line % 256, line / 256, line });
    }
    try bytes.appendSlice(allocator, prompt);
    return bytes.toOwnedSlice(allocator);
}

/// The prompt gate's anchor and each placement's row in `record`.
const Places = struct {
    anchor: u32,
    placement: u32,

    fn of(record: []const u8) !Places {
        var decoded = try fixture.handover.decode(allocator, record, subject.handover_pin);
        defer decoded.deinit();
        const anchor = switch (decoded.engine.prompt_gate.anchor.?.place) {
            .holds => |point| point.y,
            .stale => return error.TestUnexpectedResult,
        };
        try std.testing.expectEqual(@as(usize, 1), decoded.images.len);
        try std.testing.expectEqual(@as(usize, 1), decoded.images[0].placements.len);
        return .{ .anchor = anchor, .placement = decoded.images[0].placements[0].row };
    }
};

fn primaryRows(runtime: *TerminalRuntime) usize {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    return state.terminal.screens.get(.primary).?.pages.total_rows;
}

test "an export leaves out what of the screen passes the page bound, the oldest history first" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
    defer source.destroy();
    // Pages of history, then an image and a prompt on the active area.
    var corpus: std.Io.Writer.Allocating = .init(allocator);
    defer corpus.deinit();
    try corpus.writer.writeAll("\x1b]2;bounded-title\x1b\\");
    for (0..3000) |line| try corpus.writer.print("history line {d}\r\n", .{line});
    try corpus.writer.writeAll("\x1b_Ga=T,t=d,f=24,i=7,s=1,v=2,q=2;AQIDBAUG\x1b\\\r\n" ++ prompt);
    source_output.commit(corpus.written());

    const whole = try fixture.exportParked(source);
    defer allocator.free(whole);
    var whole_decoded = try fixture.handover.decode(allocator, whole, subject.handover_pin);
    defer whole_decoded.deinit();
    const memory = try fixture.handover.screen_pages.pageMemory(whole_decoded.screen);
    const cut = try fixture.exportParkedWithin(source, memory - 1);
    defer allocator.free(cut);
    var cut_decoded = try fixture.handover.decode(allocator, cut, subject.handover_pin);
    defer cut_decoded.deinit();
    try std.testing.expect(try fixture.handover.screen_pages.pageMemory(cut_decoded.screen) < memory);

    var imported_output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(cut, &imported_output, &stand_in);
    defer imported.deinit();
    try std.testing.expect(imported.facts.screen.kept == .whole and imported.facts.screen.dropped_by == null);
    const left_out = primaryRows(source) - primaryRows(imported.runtime);
    try std.testing.expect(left_out > 0);
    var capture = try screen_text.read(imported.runtime, allocator, capture_limit_bytes * 4);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "history line 2999") != null);
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "history line 0\n") == null);

    // Each place counts from the top of the history the record keeps, and the import holds it there.
    const before = try Places.of(whole);
    const after = try Places.of(cut);
    try std.testing.expectEqual(before.anchor - left_out, after.anchor);
    try std.testing.expectEqual(before.placement - left_out, after.placement);
    const again = try fixture.exportParked(imported.runtime);
    defer allocator.free(again);
    try std.testing.expectEqual(after, try Places.of(again));

    // Past the bound on the screens alone, the record leaves them out and keeps the terminal's modes.
    const blank = try fixture.exportParkedWithin(source, 1);
    defer allocator.free(blank);
    var blank_output: ScriptedOutput = .{};
    var blank_imported = try fixture.importScripted(blank, &blank_output, &stand_in);
    defer blank_imported.deinit();
    try std.testing.expect(blank_imported.facts.screen.kept == .modes);
    const state = harness.runtimeState(blank_imported.runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    try std.testing.expectEqualStrings("bounded-title", state.terminal.getTitle().?);
}

test "a move keeps the screens when a resize cut a wide character in two" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
    defer source.destroy();
    source_output.commit("shell output\r\n\x1b[?1049h\x1b[2;40H\u{5b57}\x1b[3;1Hprogram output");
    _ = try source.resizeGeometry(40, 24, 0, 0);

    const record = try fixture.exportParked(source);
    defer allocator.free(record);
    var imported_output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(record, &imported_output, &stand_in);
    defer imported.deinit();
    try std.testing.expect(imported.facts.screen.kept == .whole and imported.facts.screen.dropped_by == null);
    var capture = try screen_text.read(imported.runtime, allocator, capture_limit_bytes);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "program output") != null);
    imported_output.commit("\x1b[?1049l");
    var shell_capture = try screen_text.read(imported.runtime, allocator, capture_limit_bytes);
    defer shell_capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, shell_capture.text(), "shell output") != null);
}

const ScrollbackUse = struct { bytes: usize, limit: usize };

fn scrollbackUse(runtime: *TerminalRuntime) ScrollbackUse {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    const pages = &state.terminal.screens.get(.primary).?.pages;
    return .{ .bytes = pages.page_size, .limit = pages.limits.max(.bytes) };
}

test "export then import restores a screen holding more history than its limit exactly" {
    const history = try overgrownHistory();
    defer allocator.free(history);
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    // Below any page's size, so Ghostty's own floor of two standard pages bounds the history.
    const source = try fixture.createScriptedWith(&source_output, &stand_in, 80, 24, .{ .scrollback_bytes = 1 });
    defer source.destroy();
    source_output.commit(history);

    const record = try fixture.exportParked(source);
    defer allocator.free(record);
    const exported = scrollbackUse(source);
    try std.testing.expect(exported.bytes > exported.limit);
    var decoded = try fixture.handover.decode(allocator, record, subject.handover_pin);
    defer decoded.deinit();
    try std.testing.expect(decoded.engine.prompt_gate.anchor.?.place == .holds);

    var imported_output: ScriptedOutput = .{};
    var imported = try fixture.importScripted(record, &imported_output, &stand_in);
    defer imported.deinit();
    try fixture.expectSameTerminal(source, imported.runtime);
    try fixture.expectSameSections(source, imported.runtime);
    // The screen keeps its limit, which prunes the oldest pages from the next page on.
    try std.testing.expectEqual(exported.limit, scrollbackUse(imported.runtime).limit);
}

/// Fills the first page of an 80-column screen, its last row a red word, and starts the next page
/// with a blue and a green line, then deletes two lines at the red row, which copies that green
/// line into it across the page boundary. The pinned Ghostty releases red, finds green already live
/// in the first page under another ID, and counts one more live style for each green cell.
fn overCountingCorpus(page_rows: usize) ![]u8 {
    var bytes: std.ArrayList(u8) = .empty;
    errdefer bytes.deinit(allocator);
    try bytes.appendSlice(allocator, "\x1b[32mgreen\x1b[0m\r\n");
    for (2..page_rows) |_| try bytes.appendSlice(allocator, "plain\r\n");
    try bytes.appendSlice(allocator, "\x1b[31mred\x1b[0m\r\n\x1b[34mblue\x1b[0m\r\n\x1b[32mgreen\x1b[0m");
    for (0..8) |_| try bytes.appendSlice(allocator, "\r\nplain");
    // Of the 24 rows, the red one is the 14th and the green one on the next page the 16th.
    try bytes.appendSlice(allocator, "\x1b[14;1H\x1b[2M");
    return bytes.toOwnedSlice(allocator);
}

/// The rows the first page of the primary screen has room for.
fn firstPageRows(runtime: *TerminalRuntime) usize {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    return state.terminal.screens.get(.primary).?.pages.pages.first.?.capacity().rows;
}

/// Whether a page of the primary screen counts more live styles than it holds. A compressed page
/// is read from a decoded copy and stays compressed.
fn countsMoreStyles(runtime: *TerminalRuntime) !bool {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    var node = state.terminal.screens.get(.primary).?.pages.pages.first;
    while (node) |current| : (node = current.next) {
        var copy = try current.pagePreservingState(allocator);
        defer copy.deinit();
        const page = copy.page();
        var held: usize = 0;
        var entries = page.styles.iterator(page.memory);
        while (entries.next()) |_| held += 1;
        if (page.styles.count() > held) return true;
    }
    return false;
}

/// Compresses the primary screen's history, which holds only its first page.
fn compressFirstPage(runtime: *TerminalRuntime) !void {
    const state = harness.runtimeState(runtime);
    state.terminal_mutex.lock();
    defer state.terminal_mutex.unlock();
    try std.testing.expectEqual(.complete, state.terminal.compress(.full));
    try std.testing.expectEqual(.compressed, state.terminal.screens.get(.primary).?.pages.pages.first.?.storage());
}

test "export then import restores pages that count more styles than they hold, resident or compressed" {
    for ([_]bool{ false, true }) |compressed| {
        var stand_in: fixture.StandIn = try .init();
        defer stand_in.deinit();
        var source_output: ScriptedOutput = .{};
        const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
        defer source.destroy();
        const corpus = try overCountingCorpus(firstPageRows(source));
        defer allocator.free(corpus);
        source_output.commit(corpus);
        if (compressed) {
            // The first page leaves the active area, and compression keeps its counts.
            source_output.commit("\x1b[24;1H" ++ ("\r\nmore" ** 30));
            try compressFirstPage(source);
        }
        // Should this fail after a pin change, Ghostty counts only live styles: remove this test
        // and the export's recount.
        try std.testing.expect(try countsMoreStyles(source));

        const record = try fixture.exportParked(source);
        defer allocator.free(record);
        var imported_output: ScriptedOutput = .{};
        var imported = try fixture.importScripted(record, &imported_output, &stand_in);
        defer imported.deinit();
        try fixture.expectSameTerminal(source, imported.runtime);
        try fixture.expectSameSections(source, imported.runtime);
    }
}

test "export then import restores a busy shell exactly" {
    const flood = "busy-";
    // A slow reader of a flood gets the PTY's whole buffer each read, 4,095 bytes on Linux. Lines
    // of one length that divides it, such as the 21 bytes of a five-digit line, would end every
    // read at one place in a line, inside a sequence for seconds; the padding varies the length.
    const posix_command = "i=1; pad=; while :; do printf '\\033[3%dm" ++ flood ++ "%d%s\\033[0m\\n' $((i%8)) $i \"$pad\"; i=$((i+1)); pad=${pad}x; [ ${#pad} -gt 9 ] && pad=; done";
    const windows_command = "for /L %i in (1,1,1000000) do @echo " ++ flood ++ "%i";
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    const source = if (builtin.os.tag == .windows)
        try harness.createRuntimeWithHooksAndCommand(.{}, stand_in.executable, &.{ "/D", "/S", "/C", windows_command })
    else
        try harness.createRuntimeWithHooksAndCommand(.{}, "/bin/sh", &.{ "-c", posix_command });
    defer harness.destroyRuntimeWithIdentityRetry(source);
    // The shell's own flood is what this test exports.
    harness.deliverProgramOutput(source);

    var exports: usize = 0;
    var timer = try monotonic.Timer.start();
    while (exports < 5) {
        if (timer.read() >= output_timeout_ns) return error.ShellOutputTimedOut;
        monotonic.sleep(200 * std.time.ns_per_ms);
        try source.pauseReader();
        switch (source.awaitReaderParked(fixture.park_timeout_ns)) {
            .parked => {},
            .mid_sequence, .timed_out, .stopped => |outcome| {
                std.debug.print("the busy shell's reader did not park: {s}\n", .{@tagName(outcome)});
                return error.ReaderNotParked;
            },
        }
        defer source.resumeReader() catch |err| std.debug.panic("resume failed: {s}", .{@errorName(err)});
        var capture = try screen_text.read(source, allocator, capture_limit_bytes);
        const busy = std.mem.indexOf(u8, capture.text(), flood) != null;
        capture.deinit();
        if (!busy) continue;
        const record = try source.exportHandover(allocator, fixture.inputs, null);
        defer allocator.free(record);
        var imported_output: ScriptedOutput = .{};
        var imported = try fixture.importScripted(record, &imported_output, &stand_in);
        defer imported.deinit();
        // The source stays parked, so both hold the exported state.
        try fixture.expectSameTerminal(source, imported.runtime);
        exports += 1;
    }
}

test "the corpus cut at every byte exports, and each import fed the rest ends identical" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
    defer source.destroy();

    for (1..cut_corpus.len) |cut| {
        source_output.commit(cut_corpus[0..cut]);
        const record = try fixture.exportParked(source);
        defer allocator.free(record);

        var imported_output: ScriptedOutput = .{};
        var imported = try fixture.importScripted(record, &imported_output, &stand_in);
        defer imported.deinit();
        try fixture.expectSameTerminal(source, imported.runtime);
        try fixture.expectSameSections(source, imported.runtime);
        source_output.commit(cut_corpus[cut..]);
        imported_output.commit(cut_corpus[cut..]);
        try fixture.expectSameTerminal(source, imported.runtime);
        try fixture.expectSameSections(source, imported.runtime);
    }
}

test "input a program leaves unread is written once, by the Host its terminal ends up on" {
    const typed = "typed ahead of a program that reads five bytes";
    const read_first = 5;
    const reply = "\x1b[1;1R";
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var input: ScriptedInput = .{ .room = read_first };
    defer input.deinit();
    var output: ScriptedOutput = .{ .input = &input };
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();
    defer input.readOn();
    try source.enqueueInput(typed);
    input.awaitBlocked();
    // The program asks for the cursor's place and does not read the answer either.
    output.commit("\x1b[6n");

    try source.beginMove();
    try std.testing.expectEqual(.parked, source.parkForMove());
    const record = try source.exportHandover(allocator, fixture.inputs, null);
    defer allocator.free(record);
    var moved: ScriptedInput = .{};
    defer moved.deinit();
    {
        var imported_output: ScriptedOutput = .{ .input = &moved };
        var imported = try fixture.importScripted(record, &imported_output, &stand_in);
        defer imported.deinit();
        try std.testing.expectEqualStrings(reply ++ typed[read_first..], moved.awaitTaken(reply.len + typed.len - read_first));
    }

    // A move that is undone leaves the rest to the old Host, in the same order.
    try std.testing.expectEqualStrings(typed[0..read_first], input.awaitTaken(read_first));
    source.endMove();
    input.readOn();
    try std.testing.expectEqualStrings(typed[0..read_first] ++ reply ++ typed[read_first..], input.awaitTaken(reply.len + typed.len));
}

test "a move stops the write a real program leaves blocked and loses no byte of it" {
    if (comptime !pty_process.write_interruptible) return error.SkipZigTest;
    // Past what a PTY keeps for a program that does not read: 1 KiB on macOS and 68 KiB on Linux.
    var typed: [300_000]u8 = undefined;
    for (&typed, 0..) |*byte, index| byte.* = 'a' + @as(u8, @intCast((index / 7 + index / 1009) % 26));
    var directory = std.testing.tmpDir(.{});
    defer directory.cleanup();
    const path = try directory.dir.realPathFileAlloc(harness.thread_sync.io(), ".", allocator);
    defer allocator.free(path);
    const script = "stty raw -echo; printf ready; while [ ! -e \"$0/read\" ]; do sleep 0.05; done; " ++
        "head -c 300000 > \"$0/taken\"; mv \"$0/taken\" \"$0/all\"; sleep 60";
    const source = try harness.createRuntimeWithHooksAndCommand(.{}, "/bin/sh", &.{ "-c", script, path });
    defer harness.destroyRuntimeWithIdentityRetry(source);
    harness.deliverProgramOutput(source);
    try awaitScreen(source, "ready");
    try source.enqueueInput(&typed);

    for (0..3) |_| {
        try source.beginMove();
        try std.testing.expectEqual(.parked, source.parkForMove());
        const record = try source.exportHandover(allocator, fixture.inputs, null);
        defer allocator.free(record);
        var decoded = try fixture.handover.decode(allocator, record, subject.handover_pin);
        defer decoded.deinit();
        try std.testing.expectEqual(1, decoded.unwritten_input.len);
        const rest = decoded.unwritten_input[0].bytes;
        try std.testing.expect(rest.len > 0 and rest.len < typed.len);
        try std.testing.expectEqualStrings(typed[typed.len - rest.len ..], rest);
        source.endMove();
    }

    try directory.dir.writeFile(harness.thread_sync.io(), .{ .sub_path = "read", .data = "" });
    var timer = try monotonic.Timer.start();
    const taken = while (true) {
        break directory.dir.readFileAlloc(harness.thread_sync.io(), "all", allocator, .unlimited) catch |err| {
            if (err != error.FileNotFound or timer.read() >= output_timeout_ns) return err;
            monotonic.sleep(20 * std.time.ns_per_ms);
            continue;
        };
    };
    defer allocator.free(taken);
    try std.testing.expectEqualStrings(&typed, taken);
}

fn awaitScreen(runtime: *TerminalRuntime, text: []const u8) !void {
    var timer = try monotonic.Timer.start();
    while (true) {
        var capture = try screen_text.read(runtime, allocator, capture_limit_bytes);
        defer capture.deinit();
        if (std.mem.indexOf(u8, capture.text(), text) != null) return;
        if (timer.read() >= output_timeout_ns) return error.ScreenTimedOut;
        monotonic.sleep(10 * std.time.ns_per_ms);
    }
}

test "a failed handover export is discarded and the reader reads on" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const runtime = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer runtime.destroy();
    output.commit("\x1b]133;P\x1b\\before-export\x1b]133;B\x1b\\\x1b]52;c;aGFuZG92ZXI=\x1b\\\r\n");
    try std.testing.expectError(error.NotParked, runtime.exportHandover(allocator, fixture.inputs, null));

    try fixture.park(runtime);
    const revision = harness.runtimeState(runtime).revision.load(.acquire);
    var failures: usize = 0;
    const record = while (true) : (failures += 1) {
        var failing: std.testing.FailingAllocator = .init(allocator, .{ .fail_index = failures });
        if (runtime.exportHandover(failing.allocator(), fixture.inputs, null)) |record| break record else |err| {
            try std.testing.expectEqual(error.OutOfMemory, err);
            try std.testing.expectEqual(failing.allocated_bytes, failing.freed_bytes);
        }
    };
    defer allocator.free(record);
    try std.testing.expect(failures > 0);
    try std.testing.expectEqual(revision, harness.runtimeState(runtime).revision.load(.acquire));
    try runtime.resumeReader();
    output.commit("after-export\r\n");

    var capture = try screen_text.read(runtime, allocator, capture_limit_bytes);
    defer capture.deinit();
    try std.testing.expect(std.mem.indexOf(u8, capture.text(), "before-export\nafter-export") != null);
}

test "a failed handover import is discarded and creates nothing" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();
    output.commit(cut_corpus ++ prompt ++ "\x1b]52;c;aGFuZG92ZXI=\x1b\\");
    try holdInput(source);
    const record = try fixture.exportParked(source);
    defer allocator.free(record);

    // Each allocation the import makes fails once; the last attempt fails only its first worker.
    var attempts: usize = 0;
    while (true) : (attempts += 1) {
        var failing: std.testing.FailingAllocator = .init(allocator, .{ .fail_index = attempts });
        var spawner: fixture.RefusingSpawner = .{};
        const result = subject.testing.importHandoverUsingSpawner(failing.allocator(), record, stand_in.launch(80, 24), &spawner);
        if (result) |_| return error.TestUnexpectedResult else |err| {
            try std.testing.expectEqual(failing.allocated_bytes, failing.freed_bytes);
            if (err == error.InjectedSpawnFailure) {
                try std.testing.expectEqual(@as(usize, 1), spawner.spawns);
                break;
            }
            try std.testing.expectEqual(error.OutOfMemory, err);
            try std.testing.expectEqual(@as(usize, 0), spawner.spawns);
        }
    }
    try std.testing.expect(attempts > 0);
}

const agent: harness.protocol.ProcessIdentity = .{ .pid = 4242, .creation_time = 77 };

/// Scripted reads, an Agent among the terminal's processes, and a clock the test moves.
const GatedOutput = struct {
    output: ScriptedOutput = .{},
    now: std.atomic.Value(u64) = .init(1000 * std.time.ns_per_s),

    fn hooks(self: *GatedOutput) harness.RuntimeTestingHooks {
        var result = self.output.hooks();
        result.has_process = hasProcess;
        result.monotonic_time_nanoseconds = monotonicTime;
        return result;
    }

    fn hasProcess(_: *anyopaque, identity: harness.protocol.ProcessIdentity) anyerror!bool {
        return identity.pid == agent.pid and identity.creation_time == agent.creation_time;
    }

    fn monotonicTime(context: *anyopaque) u64 {
        const output: *ScriptedOutput = @ptrCast(@alignCast(context));
        const self: *GatedOutput = @fieldParentPtr("output", output);
        return self.now.load(.monotonic);
    }
};

/// Enter for the Agent, on the terminal's current frame, for a prompt first seen at `first`.
fn gatedKey(runtime: *TerminalRuntime, first: u64) harness.protocol.ScreenGatedKeyInput {
    const runtime_state = harness.runtimeState(runtime);
    return .{ .key = .{
        .key = .enter,
        .process = agent,
        .generation = runtime_state.generation,
        .revision = runtime_state.revision.load(.acquire),
        .first_revision = first,
    } };
}

/// The bytes the gate typed for `input`.
fn typeGated(runtime: *TerminalRuntime, input: harness.protocol.ScreenGatedKeyInput) ![]const u8 {
    var prepared = try runtime.prepareScreenGatedKeyInput(input, std.math.maxInt(usize));
    defer prepared.deinit();
    const bytes = try allocator.dupe(u8, prepared.bytes orelse "");
    errdefer allocator.free(bytes);
    _ = try prepared.commit();
    return bytes;
}

test "screen gate: a moved terminal types no key decided before the move and answers a prompt first seen after it" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var source_output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&source_output, &stand_in, 80, 24);
    defer source.destroy();
    source_output.commit("Do you want to proceed?\r\n> 1. Yes");
    // Decided on the old Host, on the frame where the prompt first showed.
    const decided = gatedKey(source, harness.runtimeState(source).revision.load(.acquire));
    const record = try fixture.exportParked(source);
    defer allocator.free(record);

    var gated: GatedOutput = .{};
    var spawner: harness.HookedThreadSpawner = .{ .hooks = gated.hooks() };
    const restored = try subject.testing.importHandoverUsingSpawner(allocator, record, stand_in.launch(80, 24), &spawner);
    gated.output.runtime = restored.runtime;
    var imported: fixture.Imported = .{ .runtime = restored.runtime, .facts = restored.facts };
    defer imported.deinit();

    // The move keeps the frame the key names, and a key decided on that screen after the move is
    // the same request: the prompt was first seen before the arrival either way.
    try std.testing.expectEqualDeep(decided, gatedKey(imported.runtime, decided.key.first_revision));
    try std.testing.expectError(error.ScreenPersonInput, typeGated(imported.runtime, decided));

    // A prompt first seen after the arrival waits out the quiet time from the arrival.
    gated.output.commit("\r\nDo you want to proceed?\r\n> 1. Yes");
    const first_seen = harness.runtimeState(imported.runtime).revision.load(.acquire);
    try std.testing.expectError(error.ScreenPersonRecent, typeGated(imported.runtime, gatedKey(imported.runtime, first_seen)));
    _ = gated.now.fetchAdd(screen_gate_quiet_ns, .monotonic);
    const typed = try typeGated(imported.runtime, gatedKey(imported.runtime, first_seen));
    defer allocator.free(typed);
    try std.testing.expectEqualSlices(u8, "\r", typed);
}
