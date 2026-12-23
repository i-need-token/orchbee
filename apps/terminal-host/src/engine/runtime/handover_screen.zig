//! Restores a handover record's screen as far as it decodes. A move fails only when its program
//! cannot move, so what does not restore is dropped rather than refused: the history from a page
//! that does not decode, then the screens' contents, keeping the snapshot's modes and colors while
//! its TERMINAL record decodes, and last the whole snapshot. A screen that starts blank is redrawn
//! by its program once the claim opens it.
const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const model = @import("terminal-host-model");
const platform = @import("terminal-host-platform");
const handover = @import("../handover/root.zig");
const contracts = @import("contracts.zig");
const creation = @import("creation.zig");
const handover_export = @import("handover_export.zig");

/// How much of the record's screen a restore kept.
pub const Kept = enum {
    /// The screens, their history, and the pins into them; the images too, unless `dropped_by`
    /// names why they were dropped.
    whole,
    /// The screens and their newest history, up to a history page that did not decode. The images
    /// and the pins into rows are dropped: they count rows from the top of the whole history.
    screens,
    /// Blank screens with the snapshot's terminal-wide state, such as its modes, colors, and title,
    /// and each screen's Kitty keyboard flags.
    modes,
    /// Blank screens with the record's theme and profile.
    nothing,

    /// Whether the screen starts blank, so its program is asked to redraw.
    pub fn blank(self: Kept) bool {
        return self == .modes or self == .nothing;
    }
};

/// What a restore kept of the record's screen, and why it dropped the rest.
pub const ScreenRestore = struct {
    kept: Kept,
    /// The error behind what was dropped, such as Ghostty's snapshot decode error, `ForeignPin`, or
    /// the image section's, or for a recovery why it did not follow its journal to the end; null when
    /// nothing was.
    dropped_by: ?anyerror = null,
    /// Whether the program wrote or was resized since in a way the screen lacks, as after a journal
    /// that was cut.
    behind: bool = false,

    /// Whether the program is asked to redraw.
    pub fn redraw(self: ScreenRestore) bool {
        return self.kept.blank() or self.behind;
    }
};

/// What a blank screen starts with: the record's theme colors and profile.
pub const Blank = struct {
    colors: ghostty_vt.Terminal.Colors,
    profile: *const contracts.OwnedProfile,
    kitty_temp_directory: [:0]const u8,
};

pub const Restored = struct {
    terminal: ghostty_vt.Terminal,
    screen: ScreenRestore,
};

/// The record's screen, restored as far as it decodes at the record's size. `lifted` keeps the
/// scrollback limits a snapshot's history lifted; `cause` keeps the error behind a refusal. A
/// snapshot another Ghostty wrote is not read at all, and one whose pages cannot be read safely
/// keeps only its modes.
pub fn restore(
    allocator: std.mem.Allocator,
    decoded: *const handover.Decoded,
    blank: Blank,
    lifted: *LiftedLimits,
    cause: ?*handover_export.Cause,
) !Restored {
    const geometry = decoded.terminal.geometry;
    var dropped_by: ?anyerror = decoded.screen_unreadable;
    if (dropped_by == null) {
        if (try decodeSnapshot(allocator, decoded.screen, lifted, &dropped_by, cause)) |snapshot| {
            var restored = snapshot;
            if (fits(&restored.terminal, geometry)) return restored;
            restored.terminal.deinit(allocator);
            lifted.* = .{};
            dropped_by = error.GeometryMismatch;
        }
    }
    const foreign = if (decoded.screen_unreadable) |err| err == error.ForeignPin else false;
    if (!foreign) {
        if (try decodeModes(allocator, decoded.screen)) |modes| {
            var terminal = modes;
            if (fits(&terminal, geometry)) return .{ .terminal = terminal, .screen = .{ .kept = .modes, .dropped_by = dropped_by } };
            terminal.deinit(allocator);
            dropped_by = error.GeometryMismatch;
        }
    }
    const terminal = try creation.freshTerminal(
        allocator,
        blank.profile,
        blank.colors,
        geometry,
        decoded.configuration.configuration.scrollback_bytes,
        blank.kitty_temp_directory,
    );
    return .{ .terminal = terminal, .screen = .{ .kept = .nothing, .dropped_by = dropped_by } };
}

fn fits(terminal: *const ghostty_vt.Terminal, geometry: model.geometry.Geometry) bool {
    return terminal.cols == geometry.columns and terminal.rows == geometry.rows;
}

/// A screen's scrollback byte limit as the record declares it, lifted while its history decodes.
const LiftedLimit = struct { screen: *ghostty_vt.Screen, limit: ?usize };
pub const LiftedLimits = std.EnumMap(ghostty_vt.ScreenSet.Key, LiftedLimit);

/// Restores the snapshot `screen` with every history page the exporting screen held, since the
/// record's prompt anchor and image placements count rows from the top of that history. Ghostty
/// drops the oldest pages that would exceed a screen's byte limit, and a screen can hold more than
/// its limit: a page that needs room for more styles, graphemes, or links grows without pruning
/// another. Each limit stays lifted until `restoreScrollbackLimits`.
///
/// History arrives newest first, so a history page that does not decode, or a FINISH record that
/// does not, ends the history there and keeps the screens. Null when the screens do not decode;
/// `dropped_by` keeps Ghostty's error, and `cause` the one behind a refusal.
fn decodeSnapshot(
    allocator: std.mem.Allocator,
    screen: []const u8,
    lifted: *LiftedLimits,
    dropped_by: *?anyerror,
    cause: ?*handover_export.Cause,
) error{ OutOfMemory, ContinuationPending }!?Restored {
    var reader: std.Io.Reader = .fixed(screen);
    var decoder: ghostty_vt.snapshot.Decoder = .init(&reader);
    var result = decoder.ready(allocator, platform.thread_sync.io(), .{ .max_continuation_bytes = 0 }) catch |err| switch (err) {
        error.OutOfMemory => return error.OutOfMemory,
        error.ContinuationLimitExceeded => {
            handover_export.Cause.keep(cause, err);
            return error.ContinuationPending;
        },
        else => {
            dropped_by.* = err;
            return null;
        },
    };
    defer result.deinit(allocator);
    const terminal = &result.terminal.?;
    var screens = terminal.screens.all.iterator();
    while (screens.next()) |entry| {
        const lifting = entry.value.*;
        const explicit = lifting.pages.limits.bytes.explicit;
        // Ghostty stores an absent limit as the largest value.
        lifted.put(entry.key, .{ .screen = lifting, .limit = if (explicit == std.math.maxInt(usize)) null else explicit });
        lifting.pages.limits.set(.bytes, null);
    }
    const kept: Kept = while (true) {
        const progress = decoder.next(allocator, terminal) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            else => {
                dropped_by.* = err;
                break .screens;
            },
        };
        if (progress == null) break .whole;
    };
    return .{ .terminal = result.toOwned(), .screen = .{ .kept = kept, .dropped_by = dropped_by.* } };
}

/// Blank screens with the terminal-wide state of the snapshot `screen`'s TERMINAL record, its
/// modes, colors, title, working directory, tab stops, and scrolling region, and each Kitty
/// keyboard stack the SCREEN headers after it name; null when the TERMINAL record does not decode.
/// A SCREEN header that does not decode leaves its screen's stack, and those after it, empty.
fn decodeModes(allocator: std.mem.Allocator, screen: []const u8) error{OutOfMemory}!?ghostty_vt.Terminal {
    const snapshot = ghostty_vt.snapshot;
    var reader: std.Io.Reader = .fixed(screen);
    snapshot.envelope.decode(&reader) catch return null;
    var terminal = snapshot.terminal.decode(&reader, platform.thread_sync.io(), allocator) catch |err| switch (err) {
        error.OutOfMemory => return error.OutOfMemory,
        else => return null,
    };
    screens: for (0..terminal.screens.all.count()) |_| {
        const header = screenHeader(&reader) orelse break;
        const keyed = terminal.screens.get(header.key) orelse break;
        keyed.kitty_keyboard = kittyStack(header.kitty_keyboard);
        for (0..header.page_count) |_| snapshot.page.discard(&reader) catch break :screens;
    }
    return terminal;
}

/// The next record's SCREEN header, its whole record checked against its checksum.
fn screenHeader(reader: *std.Io.Reader) ?ghostty_vt.snapshot.screen.Header {
    var record_reader: ghostty_vt.snapshot.record.Reader = undefined;
    record_reader.init(reader) catch return null;
    if (record_reader.header.tag != .screen) return null;
    const payload = record_reader.payloadReader();
    const header = ghostty_vt.snapshot.screen.Header.decode(payload) catch return null;
    _ = payload.discardRemaining() catch return null;
    record_reader.finish() catch return null;
    return header;
}

const KittyStack = @FieldType(ghostty_vt.Screen, "kitty_keyboard");

fn kittyStack(recorded: ghostty_vt.snapshot.screen.KittyKeyboard) KittyStack {
    var stack: KittyStack = .{ .idx = @intCast(recorded.index) };
    for (recorded.flags, &stack.flags) |flags, *native| native.* = .{
        .disambiguate = flags.disambiguate,
        .report_events = flags.report_events,
        .report_alternates = flags.report_alternates,
        .report_all = flags.report_all,
        .report_associated = flags.report_associated,
    };
    return stack;
}

/// Restores each screen's byte limit once the record's screen points are tracked, without pruning:
/// the screen holds what the old Host's held under the same limit, and its next page prunes the
/// oldest as the old Host's would have.
pub fn restoreScrollbackLimits(lifted: *LiftedLimits) void {
    var screens = lifted.iterator();
    while (screens.next()) |entry| entry.value.screen.pages.limits.set(.bytes, entry.value.limit);
}
