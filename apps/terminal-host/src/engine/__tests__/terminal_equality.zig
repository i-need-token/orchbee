//! Test probe: whether two terminals hold the same state, compared as the Host handover's
//! prototype 2 compared a restored terminal. It checks every row, cell, grapheme, width, resolved
//! style, link URI and ID, and row flag except dirty, and the modes, cursors, saved cursors,
//! charsets, Kitty keyboard stack, palette, title, directory, and scroll region. Page-local
//! numbering such as style and link IDs is left out; what they resolve to is compared. A flag that
//! may stand without its reason is compared one way: it must stand wherever the reason does.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const ghostty_vt = harness.ghostty_vt;

const Terminal = ghostty_vt.Terminal;
const Screen = ghostty_vt.Screen;
const Pin = ghostty_vt.Pin;
const expect = std.testing.expect;
const expectEqual = std.testing.expectEqual;
const kitty_virtual_placeholder = 0x10EEEE;

pub fn expectEqualTerminals(expected: *const Terminal, actual: *const Terminal) !void {
    return compare(expected, actual, .restored);
}

/// How the actual terminal came to its state: restored from the expected one, or replayed from an
/// earlier one, which put the same rows into other pages. What Ghostty does by the page then differs:
/// - it prunes scrollback a page at a time, so either may have more of the oldest rows;
/// - a screen that grows wider without reflow keeps its rows' wrap flags in a page with room and
///   drops them from one it copies;
/// - a link without an ID that the program gave takes a new number on each page, and the cursor
///   forgets its link on a page without room for it.
pub const Origin = enum { restored, replayed };

pub fn compare(expected: *const Terminal, actual: *const Terminal, origin: Origin) !void {
    try expectEqual(expected.cols, actual.cols);
    try expectEqual(expected.rows, actual.rows);
    try expectEqual(expected.width_px, actual.width_px);
    try expectEqual(expected.height_px, actual.height_px);
    try expectSame("modes", expected.modes, actual.modes);
    try expectSame("scrolling_region", expected.scrolling_region, actual.scrolling_region);
    try expectSame("colors", expected.colors, actual.colors);
    try expectSame("cursor defaults", expected.cursor, actual.cursor);
    try expectEqual(expected.previous_char, actual.previous_char);
    try expectEqual(expected.status_display, actual.status_display);
    try expectEqual(expected.mouse_shape, actual.mouse_shape);
    var expected_flags = expected.flags;
    var actual_flags = actual.flags;
    inline for (.{ &expected_flags, &actual_flags }) |flags| {
        flags.dirty = .{};
        flags.search_viewport_dirty = false;
    }
    try expectSame("flags", expected_flags, actual_flags);
    try std.testing.expectEqualStrings(expected.getTitle() orelse "", actual.getTitle() orelse "");
    try std.testing.expectEqualStrings(expected.getPwd() orelse "", actual.getPwd() orelse "");
    for (0..expected.cols) |column| try expectEqual(expected.tabstops.get(column), actual.tabstops.get(column));
    try expectEqual(expected.screens.active_key, actual.screens.active_key);
    for ([_]ghostty_vt.ScreenSet.Key{ .primary, .alternate }) |key| {
        const expected_screen = expected.screens.get(key);
        const actual_screen = actual.screens.get(key);
        try expectEqual(expected_screen == null, actual_screen == null);
        errdefer std.debug.print("on the {t} screen\n", .{key});
        if (expected_screen) |screen| try expectEqualScreens(screen, actual_screen.?, origin);
    }
}

/// Names what differs, which `expect` leaves out.
fn expectSame(comptime name: []const u8, expected: anytype, actual: @TypeOf(expected)) !void {
    if (std.meta.eql(expected, actual)) return;
    std.debug.print("{s}: expected {any}, found {any}\n", .{ name, expected, actual });
    return error.TestExpectedEqual;
}

fn expectEqualScreens(expected: *const Screen, actual: *const Screen, origin: Origin) !void {
    const expected_cursor = &expected.cursor;
    const actual_cursor = &actual.cursor;
    try expectSame("cursor x", expected_cursor.x, actual_cursor.x);
    try expectSame("cursor y", expected_cursor.y, actual_cursor.y);
    try expectSame("cursor cursor_style", expected_cursor.cursor_style, actual_cursor.cursor_style);
    try expectSame("cursor pending_wrap", expected_cursor.pending_wrap, actual_cursor.pending_wrap);
    try expectSame("cursor protected", expected_cursor.protected, actual_cursor.protected);
    try expect(expected_cursor.style.eql(actual_cursor.style));
    try expectSame("cursor semantic_content", expected_cursor.semantic_content, actual_cursor.semantic_content);
    try expectSame("cursor semantic_content_clear_eol", expected_cursor.semantic_content_clear_eol, actual_cursor.semantic_content_clear_eol);
    if (origin == .restored) {
        try expectSame("cursor hyperlink_implicit_id", expected_cursor.hyperlink_implicit_id, actual_cursor.hyperlink_implicit_id);
        try expectSame("cursor without hyperlink", expected_cursor.hyperlink == null, actual_cursor.hyperlink == null);
    }
    if (expected_cursor.hyperlink) |link| if (actual_cursor.hyperlink) |other| {
        try std.testing.expectEqualStrings(link.uri, other.uri);
        try expectEqualLinkIds(link.id, other.id, origin);
    };
    try expectSame("saved_cursor", expected.saved_cursor, actual.saved_cursor);
    try expectSame("charset", expected.charset, actual.charset);
    try expectSame("protected_mode", expected.protected_mode, actual.protected_mode);
    try expectSame("kitty_keyboard", expected.kitty_keyboard, actual.kitty_keyboard);
    // A snapshot restores whether the screen saw a prompt from its rows, so a mark that a reset left
    // in history counts again.
    try expectSame("semantic_prompt.click", expected.semantic_prompt.click, actual.semantic_prompt.click);
    if (expected.semantic_prompt.seen) try expect(actual.semantic_prompt.seen);
    try expectSame("no_scrollback", expected.no_scrollback, actual.no_scrollback);
    if (origin == .restored) try expectEqual(expected.pages.total_rows, actual.pages.total_rows);
    const shared = @min(expected.pages.total_rows, actual.pages.total_rows);
    var expected_rows = newestRows(expected, shared);
    var actual_rows = newestRows(actual, shared);
    var row: usize = 0;
    while (expected_rows.next()) |expected_row| : (row += 1) {
        errdefer std.debug.print("in row {d} of {d}\n", .{ row, shared });
        try expectEqualRows(expected_row, actual_rows.next() orelse return error.TestExpectedEqual, origin);
    }
    try expect(actual_rows.next() == null);
}

fn newestRows(screen: *const Screen, count: usize) ghostty_vt.PageList.RowIterator {
    return screen.pages.rowIterator(.right_down, .{ .screen = .{ .y = @intCast(screen.pages.total_rows - count) } }, null);
}

fn expectEqualRows(expected: Pin, actual: Pin, origin: Origin) !void {
    const expected_row = expected.rowAndCell().row.*;
    const actual_row = actual.rowAndCell().row.*;
    if (origin == .restored) {
        try expectSame("wrap", expected_row.wrap, actual_row.wrap);
        try expectSame("wrap_continuation", expected_row.wrap_continuation, actual_row.wrap_continuation);
    }
    try expectSame("semantic_prompt", expected_row.semantic_prompt, actual_row.semantic_prompt);
    const expected_cells = expected.cells(.all);
    const actual_cells = actual.cells(.all);
    try expectEqual(expected_cells.len, actual_cells.len);
    for (expected_cells, actual_cells, 0..) |*expected_cell, *actual_cell, column| {
        errdefer std.debug.print("in column {d}: expected {any}, found {any}\n", .{ column, expected_cell.*, actual_cell.* });
        try expectEqualCells(expected, expected_cell, actual, actual_cell, origin);
        // A row's flags say that it may have such a cell. A snapshot sets them from its cells, while
        // a row that lost its last one keeps them, so only a missing flag is a difference.
        if (actual_cell.content_tag == .codepoint_grapheme) try expect(actual_row.grapheme);
        if (actual_cell.style_id != 0) try expect(actual_row.styled);
        if (actual_cell.hyperlink) try expect(actual_row.hyperlink);
        if (actual_cell.codepoint() == kitty_virtual_placeholder) try expect(actual_row.kitty_virtual_placeholder);
    }
}

fn expectEqualCells(
    expected_pin: Pin,
    expected: *const ghostty_vt.Cell,
    actual_pin: Pin,
    actual: *const ghostty_vt.Cell,
    origin: Origin,
) !void {
    try expectEqual(expected.content_tag, actual.content_tag);
    switch (expected.content_tag) {
        .codepoint, .codepoint_grapheme => try expectEqual(expected.content.codepoint.data, actual.content.codepoint.data),
        .bg_color_palette => try expectEqual(expected.content.color_palette.data, actual.content.color_palette.data),
        .bg_color_rgb => try expect(std.meta.eql(expected.content.color_rgb, actual.content.color_rgb)),
    }
    try expectEqual(expected.wide, actual.wide);
    try expectEqual(expected.protected, actual.protected);
    try expectEqual(expected.semantic_content, actual.semantic_content);
    try expect(expected_pin.style(expected).eql(actual_pin.style(actual)));
    const expected_grapheme: []const u21 = expected_pin.grapheme(expected) orelse &.{};
    const actual_grapheme: []const u21 = actual_pin.grapheme(actual) orelse &.{};
    try std.testing.expectEqualSlices(u21, expected_grapheme, actual_grapheme);
    if (origin == .restored) try expectSame("hyperlink", expected.hyperlink, actual.hyperlink);
    if (!expected.hyperlink or !actual.hyperlink) return;
    const expected_page = expected_pin.node.page();
    const actual_page = actual_pin.node.page();
    const expected_link = expected_page.hyperlink_set.get(expected_page.memory, expected_page.lookupHyperlink(expected).?);
    const actual_link = actual_page.hyperlink_set.get(actual_page.memory, actual_page.lookupHyperlink(actual).?);
    try std.testing.expectEqualStrings(expected_link.uri.slice(expected_page.memory), actual_link.uri.slice(actual_page.memory));
    switch (expected_link.id) {
        .implicit => |id| switch (actual_link.id) {
            .implicit => |other| if (origin == .restored) try expectEqual(id, other),
            .explicit => return error.TestExpectedEqual,
        },
        .explicit => |id| switch (actual_link.id) {
            .explicit => |other| try std.testing.expectEqualStrings(
                id.slice(expected_page.memory),
                other.slice(actual_page.memory),
            ),
            .implicit => return error.TestExpectedEqual,
        },
    }
}

fn expectEqualLinkIds(expected: anytype, actual: @TypeOf(expected), origin: Origin) !void {
    switch (expected) {
        .implicit => |id| switch (actual) {
            .implicit => |other| if (origin == .restored) try expectEqual(id, other),
            .explicit => return error.TestExpectedEqual,
        },
        .explicit => |id| switch (actual) {
            .explicit => |other| try std.testing.expectEqualStrings(id, other),
            .implicit => return error.TestExpectedEqual,
        },
    }
}
