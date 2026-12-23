//! Writes a terminal's Ghostty snapshot for its handover record. A move fails only when its program
//! cannot move, so what of the screen cannot travel is left out rather than refused: the oldest
//! history past the record's bounds or from a page Ghostty cannot write; then the screens, when one
//! cannot be written, keeping the TERMINAL record; and last everything after the envelope. An import
//! restores what is left as `handover_screen` describes.
const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const handover = @import("../handover/root.zig");
const handover_screen = @import("handover_screen.zig");

const snapshot = ghostty_vt.snapshot;
const Key = ghostty_vt.ScreenSet.Key;
const Node = @typeInfo(@FieldType(ghostty_vt.PageList.Pin, "node")).pointer.child;
const Page = ghostty_vt.page.Page;

/// The HISTORY records and the FINISH record, which follow the history pages.
const closing_bytes = std.enums.values(Key).len * (snapshot.record.Header.len + snapshot.history.Header.len) +
    snapshot.record.Header.len;

/// Each screen's history rows the snapshot leaves out, counted from its oldest row.
pub const Cut = std.EnumArray(Key, usize);

/// What of the screen a snapshot carries, and why it leaves out the rest.
pub const Written = struct {
    kept: handover_screen.Kept = .whole,
    dropped_by: ?anyerror = null,
    cut: Cut = .initFill(0),

    fn drop(self: *Written, kept: handover_screen.Kept, err: anyerror) void {
        self.kept = kept;
        self.dropped_by = err;
    }
};

pub const Bounds = struct {
    /// The page memory the snapshot's pages may make an import allocate.
    page_memory: usize,
    /// The bytes the snapshot may take.
    bytes: usize,
};

/// Writes the snapshot of `terminal`, at ground, into `out` within `bounds`, and clears what is left
/// of wide characters cut in two. Fails only for memory.
pub fn write(
    allocator: std.mem.Allocator,
    out: *std.Io.Writer.Allocating,
    terminal: *const ghostty_vt.Terminal,
    bounds: Bounds,
) error{OutOfMemory}!Written {
    var written: Written = .{};
    var stream: snapshot.record.Writer = .init(allocator, &out.writer);
    defer stream.deinit();
    snapshot.envelope.encode(stream.writer()) catch return error.OutOfMemory;
    const envelope_end = out.written().len;
    snapshot.terminal.encode(terminal, &stream) catch |err| {
        try memoryOnly(err);
        out.shrinkRetainingCapacity(envelope_end);
        written.drop(.nothing, err);
        return written;
    };
    const terminal_end = out.written().len;
    var active_memory: usize = 0;
    for (std.enums.values(Key)) |key| {
        const screen = terminal.screens.get(key) orelse continue;
        encodeScreen(screen, key, &stream, out) catch |err| {
            try memoryOnly(err);
            out.shrinkRetainingCapacity(terminal_end);
            written.drop(.modes, err);
            return written;
        };
        var node: ?*Node = screen.pages.getTopLeft(.active).node;
        while (node) |current| : (node = current.next) active_memory += nodeBytes(current);
    }
    snapshot.continuation.encode(.ground, &stream) catch return error.OutOfMemory;
    snapshot.checkpoint.encode(.ready, &stream) catch return error.OutOfMemory;
    const screens_bytes = out.written().len + closing_bytes;
    if (active_memory > bounds.page_memory or screens_bytes > bounds.bytes) {
        // An import would read none of these pages, or the record would pass its bound.
        out.shrinkRetainingCapacity(terminal_end);
        written.drop(.modes, error.RecordTooLarge);
        return written;
    }
    var budget: Bounds = .{
        .page_memory = bounds.page_memory - active_memory,
        .bytes = bounds.bytes - screens_bytes,
    };
    for (std.enums.values(Key)) |key| {
        const screen = terminal.screens.get(key) orelse continue;
        try writeHistory(allocator, &stream, out, screen, key, &budget, &written);
    }
    snapshot.checkpoint.encode(.finish, &stream) catch return error.OutOfMemory;
    return written;
}

/// The screen's HISTORY record with its newest pages that fit `budget` and that Ghostty can write.
/// The rows of every page left out become the screen's cut.
fn writeHistory(
    allocator: std.mem.Allocator,
    stream: *snapshot.record.Writer,
    out: *std.Io.Writer.Allocating,
    screen: *const ghostty_vt.Screen,
    key: Key,
    budget: *Bounds,
    written: *Written,
) error{OutOfMemory}!void {
    // The page count leads the pages, so they are written aside first.
    var pages: std.Io.Writer.Allocating = .init(allocator);
    defer pages.deinit();
    var page_stream: snapshot.record.Writer = .init(allocator, &pages.writer);
    defer page_stream.deinit();
    var count: u32 = 0;
    var node = screen.pages.getTopLeft(.active).node.prev;
    while (node) |current| : (node = current.prev) {
        const memory = nodeBytes(current);
        if (memory > budget.page_memory) {
            written.drop(.screens, error.RecordTooLarge);
            break;
        }
        const start = pages.written().len;
        var preserved = try current.pagePreservingState(allocator);
        defer preserved.deinit();
        encodePage(switch (preserved) {
            .borrowed => current.page(),
            .owned => |*owned| &owned.page,
        }, &page_stream) catch |err| {
            try memoryOnly(err);
            pages.shrinkRetainingCapacity(start);
            written.drop(.screens, err);
            break;
        };
        const bytes = pages.written().len - start;
        if (bytes > budget.bytes) {
            pages.shrinkRetainingCapacity(start);
            written.drop(.screens, error.RecordTooLarge);
            break;
        }
        budget.page_memory -= memory;
        budget.bytes -= bytes;
        count += 1;
    }
    var rows: usize = 0;
    while (node) |current| : (node = current.prev) rows += current.rows();
    written.cut.set(key, rows);
    const header: snapshot.history.Header = .{ .key = key, .page_count = count };
    header.encode(stream.begin(.history)) catch {
        stream.cancel();
        return error.OutOfMemory;
    };
    stream.finish() catch return error.OutOfMemory;
    out.writer.writeAll(pages.written()) catch return error.OutOfMemory;
}

fn encodeScreen(screen: *ghostty_vt.Screen, key: Key, stream: *snapshot.record.Writer, out: *std.Io.Writer.Allocating) !void {
    const start = out.written().len;
    snapshot.screen.encode(screen, key, stream) catch |err| {
        if (err != error.InvalidWideCell) return err;
        out.shrinkRetainingCapacity(start);
        var node: ?*Node = screen.pages.getTopLeft(.active).node;
        while (node) |current| : (node = current.next) clearHalves(current.page());
        return snapshot.screen.encode(screen, key, stream);
    };
}

fn encodePage(page: *Page, stream: *snapshot.record.Writer) !void {
    snapshot.page.encode(page, stream) catch |err| {
        if (err != error.InvalidWideCell) return err;
        clearHalves(page);
        return snapshot.page.encode(page, stream);
    };
}

/// Clears each cell of a wide character that lacks its other half. A resize without reflow, which a
/// full-screen program's screen gets, leaves the first half of one that crossed the new right edge,
/// and Ghostty writes no page that has one.
fn clearHalves(page: *Page) void {
    for (0..page.size.rows) |y| {
        const row = page.getRow(y);
        const cells = page.getCells(row);
        for (cells, 0..) |cell, x| {
            const whole = switch (cell.wide) {
                .narrow => true,
                .wide => x + 1 < cells.len and cells[x + 1].wide == .spacer_tail,
                .spacer_tail => x > 0 and cells[x - 1].wide == .wide,
                .spacer_head => x + 1 == cells.len and row.wrap,
            };
            if (!whole) page.clearCells(row, x, x + 1);
        }
    }
}

/// The memory an import allocates for the node's page, from its metadata alone, as
/// `handover.screen_pages` counts it from the page's record.
fn nodeBytes(node: *const Node) usize {
    const capacity = node.capacity();
    return handover.screen_pages.pageBytes(.{
        .cols = node.cols(),
        .rows = node.rows(),
        .styles = capacity.styles,
        .hyperlink_bytes = capacity.hyperlink_bytes,
        .grapheme_bytes = capacity.grapheme_bytes,
        .string_bytes = capacity.string_bytes,
    });
}

/// Passes on a failure of memory, which a write into memory is; any other error is a state Ghostty's
/// snapshot cannot represent.
fn memoryOnly(err: anyerror) error{OutOfMemory}!void {
    if (err == error.OutOfMemory or err == error.WriteFailed) return error.OutOfMemory;
}
