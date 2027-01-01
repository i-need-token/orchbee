//! Exports one terminal's handover record. The export reads the runtime under the terminal lock and
//! then the input lock, and changes no terminal state: it writes only the page counts the pinned
//! Ghostty can overstate, setting them to what each page holds. Every refusal or failure therefore
//! leaves the terminal as it was, and a resumed reader reads on. A move fails only when its program
//! cannot move, so screen content the record cannot carry is left out rather than refused, as
//! `handover_snapshot` and `handover_images` describe, and each place on a row moves with the
//! history the record keeps.
const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const model = @import("terminal-host-model");
const handover_options = @import("handover-options");
const handover = @import("../handover/root.zig");
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const clock = @import("clock.zig");
const reader_pause = @import("reader_pause.zig");
const handover_shell = @import("handover_shell.zig");
const handover_input = @import("handover_input.zig");
const handover_images = @import("handover_images.zig");
const handover_screen = @import("handover_screen.zig");
const handover_snapshot = @import("handover_snapshot.zig");

const Page = ghostty_vt.page.Page;
const Key = ghostty_vt.ScreenSet.Key;

/// The exporting Host's Ghostty pin: the package hash its build fetched.
pub const pin = handover_options.ghostty_package_hash;

pub const Inputs = struct {
    terminal: handover.TerminalInputs,
    configuration_revision: u64,
    theme: model.theme.State,
    console: ?handover.ConsoleFacts = null,
};

pub const Error = error{
    /// The terminal failed, or a resize fenced it.
    Fenced,
    /// A resize's platform effect is in flight.
    ResizeInFlight,
    /// Ghostty's parser is inside a sequence too long to carry, or a Kitty medium the reader
    /// stopped at waits to be applied.
    MidSequence,
    /// The reader has not parked.
    NotParked,
    /// Accepted input waits for a writer that did not stop, is more than a record carries, or is
    /// between its reservation and its commit, or an attachment's input change is in flight.
    InputPending,
} || handover.EncodeError;

/// Where an export or a restore leaves, for the Host's diagnostic log, the error it answered with a
/// broader one, such as Ghostty's snapshot error behind `InvalidRecord`, and what an export left out
/// of the screen.
pub const Cause = struct {
    err: ?anyerror = null,
    dropped: ?Dropped = null,

    pub fn keep(self: ?*Cause, err: anyerror) void {
        if (self) |cause| cause.err = err;
    }
};

/// What of the screen a record kept, and the error behind what it left out.
pub const Dropped = struct {
    kept: handover_screen.Kept,
    err: anyerror,
};

pub fn exportRecord(self: *state.State, allocator: std.mem.Allocator, inputs: Inputs, cause: ?*Cause) Error![]u8 {
    return exportRecordWithin(self, allocator, inputs, cause, handover.max_page_memory_bytes);
}

/// `exportRecord` with the snapshot's pages within `page_memory`, as `screen_pages` counts it.
pub fn exportRecordWithin(self: *state.State, allocator: std.mem.Allocator, inputs: Inputs, cause: ?*Cause, page_memory: usize) Error![]u8 {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    // The checks run here, under the lock the reader parks behind, so nothing moves between them
    // and the encode.
    if (self.failure_fenced or self.resize_fenced.load(.acquire)) return error.Fenced;
    if (self.resize_effect_in_flight) return error.ResizeInFlight;
    if (!reader_pause.stoppableLocked(self) or handover_images.mediaPending(self)) return error.MidSequence;
    if (self.reader_pause != .parked) return error.NotParked;
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    if (self.input_queue.entries.items.len != 0 and self.writer_pause != .parked) return error.InputPending;
    return encodeLocked(self, allocator, inputs, .running, cause, page_memory);
}

/// Encodes a settled terminal's record. Its program ended and its output was read to the end, so
/// no byte follows: what the program was last told of keys and buttons is not carried, and a
/// sequence the output ended inside can never complete, so it is not carried either.
pub fn exportSettledRecord(self: *state.State, allocator: std.mem.Allocator, inputs: Inputs, cause: ?*Cause) Error![]u8 {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    return encodeLocked(self, allocator, inputs, .settled, cause, handover.max_page_memory_bytes);
}

/// Whether `exportBaseLocked` could encode the terminal as it stands. The caller owns terminal_mutex.
pub fn baseReadyLocked(self: *const state.State) bool {
    return !self.failure_fenced and !self.resize_fenced.load(.acquire) and
        !self.resize_effect_in_flight and !self.reader_commit_in_progress and
        reader_pause.stoppableLocked(self);
}

/// Encodes the base of the terminal's journal while its program runs, with its newest history within
/// `page_memory`. It names no terminal: the Host that reads it learns which one from the Keeper that
/// kept it. The caller owns terminal_mutex and found `baseReadyLocked`.
pub fn exportBaseLocked(self: *state.State, allocator: std.mem.Allocator, page_memory: usize) Error![]u8 {
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    const no_id = [_]u8{0} ** 16;
    const no_digest = [_]u8{0} ** 32;
    return encodeLocked(self, allocator, .{
        .terminal = .{
            .identity = .{ .creation_id = no_id, .host_epoch = no_id, .terminal_id = no_id },
            .lifecycle = .{ .running = .none },
            .start_geometry = null,
            .launch_fingerprint = no_digest,
            .environment_overlay_digest = no_digest,
        },
        .configuration_revision = 0,
        .theme = .{ .terminal = self.profile.themeDefaults(&self.terminal) },
    }, .base, null, page_memory);
}

const Kind = enum {
    running,
    settled,
    /// A running terminal's journal: what a client or the program was already told or sent is not in
    /// it, since a Host that reads it cannot know how much of that happened.
    base,
};

fn encodeLocked(self: *state.State, allocator: std.mem.Allocator, inputs: Inputs, kind: Kind, cause: ?*Cause, page_memory: usize) Error![]u8 {
    var arena: std.heap.ArenaAllocator = .init(allocator);
    defer arena.deinit();
    try recountPageSets(&self.terminal, allocator);
    var images_dropped = false;
    const uncut: handover_snapshot.Cut = .initFill(0);
    var content: handover.Content = .{
        .product_version = handover_options.host_version,
        .pin = pin,
        .terminal = .{
            .inputs = inputs.terminal,
            .revision = self.revision.load(.acquire),
            .generation = self.generation,
            .geometry = .{
                .columns = self.terminal.cols,
                .rows = self.terminal.rows,
                .cell_pixel_width = self.cell_pixel_width,
                .cell_pixel_height = self.cell_pixel_height,
            },
            .viewport_geometry = self.viewport_geometry,
            .launch_kind = self.process.launch_kind,
            .interactive_shell = self.process.interactive_shell,
        },
        .configuration = .{
            .configuration = .{ .scrollback_bytes = self.scrollback_bytes },
            .revision = inputs.configuration_revision,
            .theme = inputs.theme,
        },
        .screen = "",
        .engine = try engineState(self, arena.allocator(), kind),
        .console = inputs.console,
        .images = try handover_images.exportScreens(self, arena.allocator(), uncut, &images_dropped),
        .unwritten_input = switch (kind) {
            .running => try handover_input.exportUnwritten(&self.input_queue, arena.allocator()),
            .settled, .base => &.{},
        },
        // An ended program has nothing to report any more.
        .resume_records = switch (kind) {
            .running, .base => self.program_resume,
            .settled => .{},
        },
    };
    var screen: std.Io.Writer.Allocating = .init(allocator);
    defer screen.deinit();
    const written = try handover_snapshot.write(allocator, &screen, &self.terminal, .{
        .page_memory = page_memory,
        .bytes = handover.max_record_bytes -| try handover.bytesBesideScreen(allocator, content),
    });
    switch (written.kept) {
        // A cut only leaves out placements and makes places on rows stale, so the record still fits.
        .whole, .screens => if (!std.meta.eql(written.cut, uncut)) {
            content.images = try handover_images.exportScreens(self, arena.allocator(), written.cut, &images_dropped);
            moveRows(&content.engine, written.cut);
        },
        // An import restores no image or place on a row onto blank screens.
        .modes, .nothing => content.images = &.{},
    }
    if (cause) |kept| {
        if (written.dropped_by) |err| {
            kept.dropped = .{ .kept = written.kept, .err = err };
        } else if (images_dropped) kept.dropped = .{ .kept = .whole, .err = error.UncarriedImage };
    }
    content.screen = screen.written();
    return handover.encode(allocator, content);
}

/// Counts each place on a row from the top of the history the record keeps: a place on a row the
/// cut left out travels as stale, and an origin on a screen's oldest row, which the cut moved, as
/// moved.
fn moveRows(engine: *handover.EngineState, cut: handover_snapshot.Cut) void {
    if (engine.prompt_gate.anchor) |*anchor| switch (anchor.place) {
        .holds => |*point| {
            const rows = cut.get(screenKey(point.screen));
            if (rows > point.y) anchor.place = .stale else point.y -= @intCast(rows);
        },
        .stale => {},
    };
    switch (engine.command_observation.origin) {
        .holds => |key| if (cut.get(screenKey(key)) != 0) {
            engine.command_observation.origin = .moved;
        },
        .none, .moved => {},
    }
}

fn screenKey(key: handover.engine_section.shell_state.ScreenKey) Key {
    return switch (key) {
        .primary => .primary,
        .alternate => .alternate,
    };
}

/// Sets each page's style and link counts to the live entries it holds. The pinned Ghostty's
/// `RefCountedSet.addWithIdContext` also counts a style or link that a row copied from another page
/// finds already live under another ID, and a PAGE record announces the count but writes only the
/// live entries, so an import reads past them. A compressed page keeps its counts outside its
/// encoded memory: a decoded copy supplies them and the page stays compressed. Remove this once the
/// pin includes Ghostty's fix, which counts only an entry it inserts.
fn recountPageSets(terminal: *ghostty_vt.Terminal, allocator: std.mem.Allocator) error{OutOfMemory}!void {
    var screens = terminal.screens.all.iterator();
    while (screens.next()) |entry| {
        var node = entry.value.*.pages.pages.first;
        while (node) |current| : (node = current.next) {
            switch (current.data) {
                .resident => |*page| recount(page, page),
                .compressed => |*compressed| {
                    var copy = try current.pagePreservingState(allocator);
                    defer copy.deinit();
                    recount(&compressed.page, copy.page());
                },
            }
        }
    }
}

fn recount(counts: *Page, contents: *const Page) void {
    counts.styles.living = liveEntries(&contents.styles, contents.memory);
    counts.hyperlink_set.living = liveEntries(&contents.hyperlink_set, contents.memory);
}

fn liveEntries(set: anytype, memory: anytype) usize {
    var entries = set.iterator(memory);
    var count: usize = 0;
    while (entries.next()) |_| count += 1;
    return count;
}

fn engineState(self: *state.State, arena: std.mem.Allocator, kind: Kind) error{ InputPending, OutOfMemory }!handover.EngineState {
    const now = clock.monotonicTimeNanoseconds(self);
    const profile = &self.profile;
    const features = try arena.alloc(u16, profile.device_primary_features.len);
    for (features, profile.device_primary_features) |*target, feature| target.* = @intFromEnum(feature);
    const undelivered = kind != .base;
    const signals = try arena.alloc(handover.engine_section.ApplicationSignal, if (undelivered) self.application_signal_pending_count else 0);
    for (signals, 0..) |*signal, offset| {
        const entry = self.application_signal_pending[
            (self.application_signal_pending_head + offset) % contracts.max_pending_application_signals
        ];
        signal.* = .{ .sequence = entry.sequence, .payload = entry.payload };
    }
    return .{
        .profile = .{
            .color_scheme = profile.color_scheme,
            .default_cursor_blinking = profile.default_cursor_blinking,
            .default_cursor_shape = profile.default_cursor_shape,
            .device_primary_conformance_level = profile.device_primary_conformance_level,
            .device_primary_features = features,
            .device_secondary_type = profile.device_secondary_type,
            .device_secondary_firmware_version = profile.device_secondary_firmware_version,
            .device_secondary_rom_cartridge = profile.device_secondary_rom_cartridge,
            .device_tertiary_unit_id = profile.device_tertiary_unit_id,
            .enquiry_response = profile.enquiry_response,
            .version_response = profile.version_response,
        },
        .bell_sequence = self.bell_sequence,
        .bell_overflow_pending = self.bell_sequence_overflow_pending,
        .feedback_overflow_pending = self.feedback_sequence_overflow_pending,
        .metadata_revision = self.metadata_revision.load(.monotonic),
        .progress = self.progress,
        .program_status = self.program_status,
        .command_completion = if (undelivered) self.command_completion else null,
        .command_sequence = self.command_sequence,
        .command_elapsed_ns = if (self.command_started_at_ns) |started|
            if (now) |value| value -| started else null
        else
            null,
        .clipboard_sequence = self.clipboard_write_sequence,
        .clipboard_pending = if (self.clipboard_write_pending) |pending| (if (undelivered)
            .{ .sequence = pending.sequence, .text = pending.text }
        else
            null) else null,
        .application_signal_sequence = self.application_signal_sequence,
        .application_signals = signals,
        .mouse_input_epoch = self.mouse_input_epoch,
        .mouse_input_epoch_exhausted = self.mouse_input_epoch_exhausted,
        .typed_input_sequence = self.typed_input_sequence,
        .held_input = switch (kind) {
            .running => try handover_input.exportHeld(&self.input_ownership, arena),
            .settled, .base => &.{},
        },
        .prompt_gate = handover_shell.exportPromptGate(self, now),
        .command_observation = handover_shell.exportCommandObservation(self),
        .unfinished_output = switch (kind) {
            .running, .base => try unfinishedOutput(self, arena),
            .settled => "",
        },
        .synchronized_output_remaining_ns = remaining(self.synchronized_output_deadline_ns, now),
        .cursor_paint_remaining_ns = remaining(self.cursor_paint_deadline_ns, now),
        .conpty = .{},
    };
}

/// The bytes that put fresh parsers inside the sequence or character these are inside.
fn unfinishedOutput(self: *const state.State, arena: std.mem.Allocator) error{OutOfMemory}![]const u8 {
    if (self.stream.ground()) return "";
    var bytes: std.Io.Writer.Allocating = .init(arena);
    self.stream.writeContinuation(&bytes.writer) catch |err| switch (err) {
        error.WriteFailed => return error.OutOfMemory,
        // The export refused a sequence the stream does not keep whole.
        error.ContinuationDisabled, error.ContinuationUnavailable => unreachable,
    };
    return bytes.written();
}

fn remaining(deadline_ns: ?u64, now_ns: ?u64) ?u64 {
    const deadline = deadline_ns orelse return null;
    const now = now_ns orelse return null;
    return deadline -| now;
}
