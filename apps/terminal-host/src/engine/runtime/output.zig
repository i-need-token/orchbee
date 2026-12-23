const std = @import("std");
const target_builtin = @import("builtin");
const ghostty_vt = @import("ghostty-vt");
const fatal_record = @import("terminal-host-platform").fatal_record;
const monotonic = @import("terminal-host-platform").monotonic;
const output_wake = @import("terminal-host-platform").output_wake;
const pty_process = @import("terminal-host-platform").process;
const terminal_stream = @import("../terminal_stream.zig");
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const animation_ops = @import("animation.zig");
const failure_ops = @import("failure.zig");
const feedback_ops = @import("feedback.zig");
const graphics_media = @import("graphics_media.zig");
const journal_ops = @import("journal.zig");
const process_io_ops = @import("process_io.zig");
const metadata_ops = @import("metadata.zig");
const mode_effects = @import("mode_effects.zig");
const program_status_feed = @import("program_status_feed.zig");
const reader_pause = @import("reader_pause.zig");
const scrollback_compression_ops = @import("scrollback_compression.zig");
const terminal_geometry_effects = @import("terminal_geometry_effects.zig");
const terminal_reply = @import("terminal_reply.zig");
const terminal_resize = @import("terminal_resize.zig");
const paste_events = @import("paste_events.zig");

pub fn writePtyEffect(handler: *ghostty_vt.TerminalStream.Handler, bytes: []const u8) void {
    const self = runtimeFromHandler(handler);
    // The pinned Ghostty size callback serves CSI 14t/16t/18t and mode 2048
    // through one interface, so it cannot withhold only the pixel reports.
    // XTWINOPS replies are emitted as single writes on this host-owned seam;
    // while pixels are unknown the exact 14t/16t reply shapes are dropped
    // rather than answered with fabricated values. Cell geometry stays
    // authoritative: 18t and mode-2048 reports continue with real cells.
    if ((self.cell_pixel_width == 0 or self.cell_pixel_height == 0) and
        isPixelSizeReply(bytes)) return;
    terminal_reply.enqueueLocked(self, bytes);
}

/// Matches one complete XTWINOPS pixel-size reply: `ESC [ 4 ; h ; w t` (the
/// CSI 14t response) or `ESC [ 6 ; h ; w t` (the CSI 16t response). Only exact
/// whole-write matches are suppressed; ordinary program output and every other
/// reply shape pass through untouched.
fn isPixelSizeReply(bytes: []const u8) bool {
    if (bytes.len < "\x1b[4;0;0t".len) return false;
    if (bytes[bytes.len - 1] != 't') return false;
    if (!std.mem.startsWith(u8, bytes, "\x1b[4;") and
        !std.mem.startsWith(u8, bytes, "\x1b[6;")) return false;
    var fields = std.mem.splitScalar(u8, bytes[4 .. bytes.len - 1], ';');
    const height = fields.next() orelse return false;
    const width = fields.next() orelse return false;
    if (fields.next() != null) return false;
    return digitsOnly(height) and digitsOnly(width);
}

fn digitsOnly(field: []const u8) bool {
    if (field.len == 0) return false;
    for (field) |byte| if (!std.ascii.isDigit(byte)) return false;
    return true;
}

pub fn bellEffect(handler: *ghostty_vt.TerminalStream.Handler) void {
    const self = runtimeFromHandler(handler);
    if (self.bell_sequence == std.math.maxInt(u64)) {
        self.bell_sequence_overflow_pending = true;
        return;
    }
    self.bell_sequence += 1;
}

pub fn metadataChangedEffect(handler: *ghostty_vt.TerminalStream.Handler) void {
    metadata_ops.markChangedLocked(runtimeFromHandler(handler));
}

pub fn metadataResetEffect(handler: *terminal_stream.Handler) void {
    metadata_ops.markChangedLocked(runtimeFromHostHandler(handler));
}

pub fn modeChangedEffect(
    handler: *terminal_stream.Handler,
    mode: ghostty_vt.Mode,
    enabled: bool,
) bool {
    const self = runtimeFromHostHandler(handler);
    if (mode == .enable_mode_3 and !terminal_geometry_effects.restoreViewportGeometryEffect(handler)) {
        return false;
    }
    mode_effects.streamModeChangedLocked(self, mode, enabled);
    return true;
}

pub fn fullResetEffect(handler: *terminal_stream.Handler) void {
    const self = runtimeFromHostHandler(handler);
    _ = mode_effects.resetLocked(self);
    program_status_feed.resetLocked(self);
    paste_events.resetLocked(self);
}

pub fn colorSchemeEffect(
    handler: *ghostty_vt.TerminalStream.Handler,
) ?ghostty_vt.device_status.ColorScheme {
    return runtimeFromHandler(handler).profile.reportedColorScheme();
}

pub fn deviceAttributesEffect(handler: *ghostty_vt.TerminalStream.Handler) contracts.DeviceAttributes {
    return runtimeFromHandler(handler).profile.deviceAttributes();
}

pub fn enquiryEffect(handler: *ghostty_vt.TerminalStream.Handler) []const u8 {
    return runtimeFromHandler(handler).profile.enquiry_response;
}

pub fn sizeEffect(
    handler: *ghostty_vt.TerminalStream.Handler,
) ?ghostty_vt.size_report.Size {
    const self = runtimeFromHandler(handler);
    return .{
        .cell_height = self.cell_pixel_height,
        .cell_width = self.cell_pixel_width,
        .columns = self.terminal.cols,
        .rows = self.terminal.rows,
    };
}

pub fn versionEffect(handler: *ghostty_vt.TerminalStream.Handler) []const u8 {
    return runtimeFromHandler(handler).profile.version_response;
}

/// Admits one PTY read while preserving shutdown and failure ordering.
fn beginReaderRead(self: *state.State) bool {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    return !self.failure_fenced and !self.output_abort_requested.load(.acquire);
}

pub fn notifyReaderBatchFinished(
    self: *state.State,
    outcome: contracts.ReaderBatchOutcome,
) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.reader_batch_finished) |notify| {
            notify(self.testing_hooks.context.?, outcome);
        }
    }
}

pub fn notifyReaderStopped(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.reader_stopped) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn notifyPtyDrainPublicationStarting(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.pty_drain_publication_starting) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn commitReaderBatch(
    self: *state.State,
    bytes: []const u8,
) contracts.ReaderBatchOutcome {
    return commitObservedReaderBatch(self, bytes).outcome;
}

const ObservedBatch = struct {
    outcome: contracts.ReaderBatchOutcome,
    urgent: bool = true,
};

/// Commits one PTY read. A Kitty graphics command whose medium must be read splits it: the
/// output before the command commits first, the medium is read without the terminal lock, and
/// the next batch applies the image and goes on with the rest.
pub fn commitObservedReaderBatch(
    self: *state.State,
    bytes: []const u8,
) ObservedBatch {
    journal_ops.noteRead(self, bytes);
    defer journal_ops.noteBatchDone(self);
    graphics_media.releaseFinishedRead(self);
    var rest = bytes;
    var media: ?graphics_media.Loaded = null;
    var urgent = false;
    while (true) {
        var slice_urgent = true;
        switch (commitReaderSlice(self, rest, &media, &slice_urgent)) {
            .finished => |outcome| return .{ .outcome = outcome, .urgent = urgent or slice_urgent },
            .stopped_at_media => |consumed| {
                urgent = urgent or slice_urgent;
                rest = rest[consumed..];
            },
        }
        // Publish the output before the image while its medium is read.
        output_wake.signal();
        media = graphics_media.load(self) orelse {
            notifyReaderBatchFinished(self, .output_aborted);
            return .{ .outcome = .output_aborted, .urgent = true };
        };
    }
}

const ReaderSlice = union(enum) {
    finished: contracts.ReaderBatchOutcome,
    /// The batch committed through a taken Kitty graphics command, this many bytes in.
    stopped_at_media: usize,
};

fn commitReaderSlice(
    self: *state.State,
    bytes: []const u8,
    media: *?graphics_media.Loaded,
    urgent_wake: *bool,
) ReaderSlice {
    // A media read that this batch cannot apply is dropped with it.
    defer if (media.*) |*loaded| {
        loaded.deinit();
        media.* = null;
    };
    self.terminal_mutex.lock();
    while (self.resize_effect_in_flight) {
        if (comptime target_builtin.is_test) {
            if (self.testing_hooks.reader_resize_waiting) |notify| {
                notify(self.testing_hooks.context.?);
            }
        }
        self.terminal_condition.wait(&self.terminal_mutex);
    }
    if (self.failure_fenced) {
        self.terminal_mutex.unlock();
        notifyReaderBatchFinished(self, .failure_fenced);
        return .{ .finished = .failure_fenced };
    }
    if (self.output_abort_requested.load(.acquire)) {
        self.terminal_mutex.unlock();
        notifyReaderBatchFinished(self, .output_aborted);
        return .{ .finished = .output_aborted };
    }

    const current_revision = self.revision.load(.monotonic);
    // An exhausted counter, or batch state an earlier batch failed to clear, fails this terminal
    // alone; asserting it would end the Host and every terminal on it.
    if (current_revision == std.math.maxInt(u64) or
        self.generation == std.math.maxInt(u64) or
        self.reader_commit_in_progress or
        self.bell_sequence_overflow_pending or
        self.feedback_sequence_overflow_pending or
        self.mouse_input_epoch_exhausted or
        self.terminal_resize_failure_pending or
        self.terminal_driven_resize_target != null)
    {
        const won = failure_ops.closeFailureFenceLocked(self, .worker_integrity);
        self.terminal_mutex.unlock();
        notifyReaderBatchFinished(self, .runtime_failed);
        if (won) failure_ops.finishFailureFence(self);
        return .{ .finished = .runtime_failed };
    }

    self.reader_commit_in_progress = true;
    self.stream.handler.beginBatch();
    feedback_ops.beginReaderBatch(self);
    const previous_screen = self.terminal.screens.active_key;
    const previous_graphics_generation = self.terminal.screens.active.kitty_images.generation;
    const previous_columns = self.terminal.cols;
    const previous_rows = self.terminal.rows;
    const previous_cell_pixel_width = self.cell_pixel_width;
    const previous_cell_pixel_height = self.cell_pixel_height;
    // Ghostty's 1049 path can reset the active screen without changing
    // its key (for example, enabling it twice). Isolate the terminal clear
    // marker for this batch so same-key replacement still invalidates
    // history while preserving a clear already pending for the renderer.
    const previous_clear = self.terminal.flags.dirty.clear;
    self.terminal.flags.dirty.clear = false;
    const cursor_was_visible = self.terminal.modes.get(.cursor_visible);
    const cursor_paint_was_open = self.cursor_paint_deadline_ns != null;
    const synchronized_output_was_active = self.terminal.modes.get(.synchronized_output);
    const previous_bell = self.bell_sequence;
    const previous_metadata = self.metadata_revision.load(.monotonic);
    const previous_progress = self.progress;
    const previous_command_sequence = self.command_sequence;
    const previous_command_completion = self.command_completion != null;
    const previous_clipboard = self.clipboard_write_pending != null;
    if (media.*) |*loaded| {
        graphics_media.applyLocked(self, loaded);
        media.* = null;
    }
    const consumed = graphics_media.feedLocked(self, bytes);
    journal_ops.noteAppliedLocked(self, consumed);
    mode_effects.noteCursorVisibilityLocked(self, cursor_was_visible);
    const screen_reset = self.terminal.flags.dirty.clear;
    self.terminal.flags.dirty.clear = previous_clear or screen_reset;
    const geometry_changed = previous_columns != self.terminal.cols or
        previous_rows != self.terminal.rows or
        previous_cell_pixel_width != self.cell_pixel_width or
        previous_cell_pixel_height != self.cell_pixel_height;
    const terminal_resize_target = self.terminal_driven_resize_target;
    self.terminal_driven_resize_target = null;
    const terminal_geometry_unsynchronized = geometry_changed and
        (terminal_resize_target == null or
            terminal_resize_target.?.columns != self.terminal.cols or
            terminal_resize_target.?.rows != self.terminal.rows or
            terminal_resize_target.?.cell_pixel_width != self.cell_pixel_width or
            terminal_resize_target.?.cell_pixel_height != self.cell_pixel_height);
    const terminal_resize_failed = self.terminal_resize_failure_pending or
        terminal_geometry_unsynchronized;
    self.terminal_resize_failure_pending = false;
    if (terminal_resize_failed) {
        std.debug.assert(!self.resize_effect_in_flight);
        self.resize_fenced.store(true, .release);
        self.bell_sequence_overflow_pending = false;
        self.feedback_sequence_overflow_pending = false;
        feedback_ops.abortReaderBatch(self);
        graphics_media.discardPending(self);
        const won = failure_ops.closeFailureFenceLocked(self, .resize);
        finishReaderCommitLocked(self);
        self.terminal_mutex.unlock();
        notifyReaderBatchFinished(self, .runtime_failed);
        if (won) failure_ops.finishFailureFence(self);
        return .{ .finished = .runtime_failed };
    }
    const screen_changed = previous_screen != self.terminal.screens.active_key or
        screen_reset;
    terminal_resize.primaryShownLocked(self);
    const graphics_changed = screen_changed or
        previous_graphics_generation != self.terminal.screens.active.kitty_images.generation;
    if (screen_changed or geometry_changed) self.generation += 1;
    const revision = current_revision + 1;
    self.revision.store(revision, .seq_cst);
    scrollback_compression_ops.noteInteractionLocked(self);
    metadata_ops.commitRevisionLocked(self, revision);
    if (screen_changed) {
        self.history.screenChanged(&self.terminal);
    } else if (geometry_changed) {
        self.history.generationChanged(&self.terminal, revision, self.generation);
    } else {
        self.history.noteMutation(&self.terminal, revision, self.generation);
    }
    _ = self.output_batches_since_sync.fetchAdd(1, .release);

    feedback_ops.commitReaderBatch(self);
    const bell_sequence_overflowed = self.bell_sequence_overflow_pending;
    self.bell_sequence_overflow_pending = false;
    const feedback_sequence_overflowed = self.feedback_sequence_overflow_pending;
    self.feedback_sequence_overflow_pending = false;
    const mouse_input_epoch_exhausted = self.mouse_input_epoch_exhausted;
    const failure_won = if (bell_sequence_overflowed)
        failure_ops.closeFailureFenceLocked(self, .worker_integrity)
    else if (feedback_sequence_overflowed)
        failure_ops.closeFailureFenceLocked(self, .worker_integrity)
    else if (mouse_input_epoch_exhausted)
        failure_ops.closeFailureFenceLocked(self, .worker_integrity)
    else
        false;
    finishReaderCommitLocked(self);
    if (graphics_changed) animation_ops.requestWakeLocked(self);
    urgent_wake.* = self.application_signal_pending_count > 0 or
        (!previous_clipboard and self.clipboard_write_pending != null) or
        (!previous_command_completion and self.command_completion != null) or
        self.command_sequence != previous_command_sequence or
        self.metadata_revision.load(.monotonic) != previous_metadata or
        self.bell_sequence != previous_bell or
        !std.meta.eql(self.progress, previous_progress) or
        screen_changed or
        geometry_changed or
        graphics_changed or
        (self.cursor_paint_deadline_ns != null and
            cursor_was_visible != self.terminal.modes.get(.cursor_visible)) or
        (cursor_paint_was_open and self.cursor_paint_deadline_ns == null) or
        (synchronized_output_was_active and !self.terminal.modes.get(.synchronized_output)) or
        bell_sequence_overflowed or
        feedback_sequence_overflowed or
        mouse_input_epoch_exhausted;
    self.terminal_mutex.unlock();

    const outcome: contracts.ReaderBatchOutcome = if (bell_sequence_overflowed or
        feedback_sequence_overflowed or mouse_input_epoch_exhausted)
        .runtime_failed
    else
        .committed;
    if (graphics_media.pending(self)) {
        // The PTY read finishes once, after its last slice.
        if (outcome == .committed) return .{ .stopped_at_media = consumed };
        graphics_media.discardPending(self);
    }
    notifyReaderBatchFinished(self, outcome);
    if (failure_won) failure_ops.finishFailureFence(self);
    return .{ .finished = outcome };
}

pub fn finishReaderCommitLocked(self: *state.State) void {
    std.debug.assert(self.reader_commit_in_progress);
    self.reader_commit_in_progress = false;
    self.terminal_condition.broadcast();
}

pub fn publishPtyDrained(self: *state.State) bool {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    // This is the natural-drain linearization point. Shutdown publishes
    // the abort request before waiting for terminal_mutex, so an abort
    // that wins first cannot later be represented as normal PTY drain.
    if (self.failure_fenced or self.output_abort_requested.load(.acquire)) {
        return false;
    }
    self.pty_drained.store(true, .release);
    self.writer_stop = true;
    self.input_condition.broadcast();
    // A quiesce waiting for the reader to park learns that it ended.
    self.terminal_condition.broadcast();
    return true;
}

/// Without an active projection, a batch that is not urgent signals at most once per interval.
const headless_wake_floor_ns = 8 * std.time.ns_per_ms;

/// Whether the reader thread signals the output wake after a committed batch. An urgent batch
/// always does. Any other batch does only while the scanner keeps wake-on-output set: with an
/// active projection every such batch does, and without one they are coalesced to the floor.
pub fn batchWakes(self: *state.State, batch: ObservedBatch) bool {
    if (batch.urgent) return true;
    if (!self.wake_on_output.load(.seq_cst)) return false;
    if (self.has_active_projection.load(.acquire)) return true;
    if (self.headless_wake_timer == null) {
        self.headless_wake_timer = monotonic.Timer.start() catch null;
        if (self.headless_wake_timer == null) return true;
    }
    const now_ns = self.headless_wake_timer.?.read();
    if (self.last_headless_wake_ns == 0 or
        now_ns -| self.last_headless_wake_ns >= headless_wake_floor_ns)
    {
        self.last_headless_wake_ns = now_ns;
        return true;
    }
    return false;
}

pub fn readerThread(self: *state.State) void {
    fatal_record.markThread(.@"terminal-output");
    defer notifyReaderStopped(self);
    if (!self.startup.await()) return;
    var buffer: [contracts.max_pty_read_batch_bytes]u8 = undefined;
    var mode: pty_process.ReadMode = .stop_at_pause;
    while (true) {
        if (!beginReaderRead(self)) return;
        const read = process_io_ops.readPty(self, &buffer, mode) catch {
            if (self.output_abort_requested.load(.acquire)) return;
            failure_ops.recordReaderFailure(self);
            return;
        };
        var paused = false;
        switch (read) {
            .end => {
                if (self.output_abort_requested.load(.acquire)) return;
                break;
            },
            .paused => paused = true,
            .bytes => |length| {
                const batch = commitObservedReaderBatch(self, buffer[0..length]);
                if (batch.outcome != .committed) return;
                if (batchWakes(self, batch)) {
                    output_wake.signal();
                }
            },
        }
        mode = .stop_at_pause;
        if (paused or self.reader_pause_pending.load(.acquire)) switch (reader_pause.settle(self)) {
            .read_on => {},
            .read_through => mode = .through_pause,
            .stopped => return,
        };
    }
    if (self.output_abort_requested.load(.acquire)) return;
    notifyPtyDrainPublicationStarting(self);
    _ = publishPtyDrained(self);
    output_wake.signal();
}

pub fn runtimeFromHandler(handler: *ghostty_vt.TerminalStream.Handler) *state.State {
    const host_handler: *terminal_stream.Handler = @fieldParentPtr("terminal_handler", handler);
    return runtimeFromHostHandler(host_handler);
}

pub fn runtimeFromHostHandler(handler: *terminal_stream.Handler) *state.State {
    const stream: *terminal_stream.Stream = @fieldParentPtr("handler", handler);
    return @alignCast(@fieldParentPtr("stream", stream));
}
