//! Resizes the canonical terminal and, on Windows, keeps its screen in step with the console's.
//!
//! The console behind a Windows terminal (`process.keeps_console_screen`) has a screen of its own
//! and no history: a resize keeps that screen's rows at the top and leaves blank ones below them,
//! and later output is placed by those rows. `cmd.exe` draws every typed line with an absolute
//! cursor position, for example. Ghostty fills the same room with rows from history instead, which
//! would put that output so many rows above its line. On Windows a row in history therefore stays
//! there across a resize, as it does in Windows Terminal and VS Code.
const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const terminal_geometry = @import("terminal-host-model").geometry;
const keeps_console_screen = @import("terminal-host-platform").process.keeps_console_screen;
const reflow_hyperlinks = @import("reflow_hyperlinks.zig");
const state = @import("state.zig");

/// Applies `geometry` to every screen of the terminal. The caller holds the terminal mutex, and an
/// error leaves the terminal unusable.
pub fn applyLocked(self: *state.State, geometry: terminal_geometry.Geometry) !void {
    const primary = self.terminal.screens.get(.primary).?;
    if (keeps_console_screen and self.console_top == null) {
        self.console_top = try .init(&primary.pages);
    }
    reflow_hyperlinks.fitReflow(&self.terminal, geometry.columns);
    // Ghostty reflows to fewer columns from the row the cursor had before added rows moved it, and
    // then pushes rows of the console's screen into history. Added on their own, they do not.
    if (keeps_console_screen and geometry.columns < self.terminal.cols and
        geometry.rows > self.terminal.rows)
    {
        try self.terminal.resize(self.allocator, .{
            .cols = self.terminal.cols,
            .rows = geometry.rows,
        });
    }
    try self.terminal.resize(self.allocator, .{
        .cell_size_px = .{
            .height = geometry.cell_pixel_height,
            .width = geometry.cell_pixel_width,
        },
        .cols = geometry.columns,
        .rows = geometry.rows,
    });
    if (self.console_top) |top| try top.keep(primary);
    primaryShownLocked(self);
}

/// The console resizes a screen hidden behind the alternate one only when it shows again, once and
/// from the size it had. Its top therefore stays where the first hidden resize found it until then.
pub fn primaryShownLocked(self: *state.State) void {
    const top = self.console_top orelse return;
    if (self.terminal.screens.active_key != .primary) return;
    self.terminal.screens.active.pages.untrackPin(top.line);
    self.console_top = null;
}

/// Where the console's screen starts in the canonical primary screen.
pub const ConsoleTop = struct {
    /// The first line that starts on the console's screen.
    line: *ghostty_vt.Pin,
    /// The rows above it, which end a line from history, and the cells they hold. The console lays
    /// them out on their own, since it no longer has the rest of that line.
    rows: usize = 0,
    cells: usize = 0,
    columns: usize,

    fn init(pages: *ghostty_vt.PageList) std.mem.Allocator.Error!ConsoleTop {
        const top = pages.getTopLeft(.active);
        var found: ConsoleTop = .{ .line = undefined, .columns = pages.cols };
        var line = top;
        while (line.rowAndCell().row.wrap_continuation) {
            const cells = line.cells(.all);
            var used = cells.len;
            while (used > 0 and cells[used - 1].isEmpty()) used -= 1;
            found.cells = found.rows * found.columns + used;
            found.rows += 1;
            // One line fills the whole screen, so its first row there is all there is to hold on to.
            line = line.down(1) orelse {
                found = .{ .line = undefined, .columns = pages.cols };
                line = top;
                break;
            };
        }
        found.line = try pages.trackPin(line);
        return found;
    }

    /// Puts the rows a resize took from history back there, with as many blank ones at the bottom.
    fn keep(self: ConsoleTop, screen: *ghostty_vt.Screen) std.mem.Allocator.Error!void {
        const line = screen.pages.pointFromPin(.active, self.line.*) orelse return;
        const above = if (self.rows == 0 or screen.pages.cols == self.columns)
            self.rows
        else
            @max(1, std.math.divCeil(usize, self.cells, screen.pages.cols) catch unreachable);
        const taken = @min(line.active.y -| above, screen.cursor.y);
        if (taken == 0) return;
        for (0..taken) |_| _ = try screen.pages.grow();
        screen.cursorReload();
        if (screen.saved_cursor) |*saved| saved.y -|= @intCast(taken);
        // Rows moved under the image placements.
        if (comptime @TypeOf(screen.kitty_images) != void) screen.kitty_images.dirty = true;
    }
};
