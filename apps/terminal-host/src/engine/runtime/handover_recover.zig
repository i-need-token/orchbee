//! Builds a recovered terminal for a running program the Keeper kept after its Host ended: from the
//! journal that Host left with the Keeper, or, without one that reads, as a fresh engine at the size
//! and with the profile the Worker names. `handover_restore.start` then adopts the held console and
//! starts every worker behind the startup gate, as for a restored record, and only the claim opens
//! it.
//!
//! A journal rebuilds the terminal by running its log through the output path again, so whatever
//! ended the lost Host while it applied that output may end this one too. The journal counts the
//! attempts: the second Host reads only its base, and the third starts fresh.
const std = @import("std");
const model = @import("terminal-host-model");
const platform = @import("terminal-host-platform");
const handover = @import("../handover/root.zig");
const png_decoder = @import("../png_decoder.zig");
const terminal_profile = @import("../profile.zig");
const terminal_stream = @import("../terminal_stream.zig");
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const clock = @import("clock.zig");
const creation = @import("creation.zig");
const feedback_ops = @import("feedback.zig");
const handover_restore = @import("handover_restore.zig");
const journal = @import("../journal.zig");
const output_ops = @import("output.zig");
const reader_pause = @import("reader_pause.zig");
const resize_ops = @import("resize.zig");
const theme_ops = @import("theme.zig");

/// A journal that misses more than this no longer says which modes the terminal is in, and a wrong
/// one sends the program input it does not expect, such as mouse reports into a shell.
const stale_ns = 60 * std.time.ns_per_s;

/// What the Worker names for a recovery: the terminal the program ran as, the holding and mark it
/// is claimed under, and the size, profile, and scrollback of its fresh engine.
pub const Recovery = struct {
    identity: handover.host_sections.TerminalIdentity,
    holding: [16]u8,
    mark: [16]u8,
    geometry: model.geometry.Geometry,
    profile: model.profile.Profile,
    scrollback_bytes: usize,
};

/// The recovered terminal's runtime, running no worker yet, and the facts its commit and claim
/// read, with `console` and `launch_kind` as the Keeper reported them; the runtime borrows none of
/// the arguments. A macOS or Linux terminal has no console facts.
pub fn prepare(
    allocator: std.mem.Allocator,
    recovery: Recovery,
    console: ?handover.ConsoleFacts,
    launch_kind: platform.process.LaunchKind,
    kept: ?*const platform.shared_memory.Region,
) !handover_restore.Prepared {
    var prepared = prepared: {
        var dropped_by: anyerror = error.NoJournal;
        if (kept) |region| if (try rebuild(allocator, region, &dropped_by)) |rebuilt| break :prepared rebuilt;
        var blank = try fresh(allocator, recovery);
        blank.facts.screen.dropped_by = dropped_by;
        break :prepared blank;
    };
    const self = prepared.runtime;
    const no_digest = [_]u8{0} ** 32;
    const theme = model.profile.theme(recovery.profile);
    // The theme may have changed since the lost Host heard of one.
    if (!model.theme.eql(self.profile.themeDefaults(&self.terminal), theme)) _ = theme_ops.applyTheme(self, theme) catch {};
    renumber(self);
    prepared.facts.product_version = "";
    prepared.facts.terminal = .{
        .inputs = .{
            .holding_id = recovery.holding,
            .mark_id = recovery.mark,
            .identity = recovery.identity,
            .lifecycle = .{ .running = .none },
            .start_geometry = recovery.geometry,
            // No launch travels with a recovery, so no creation replay can match it.
            .launch_fingerprint = no_digest,
            .environment_overlay_digest = no_digest,
        },
        .revision = self.revision.load(.monotonic),
        .generation = self.generation,
        .geometry = .{
            .columns = self.terminal.cols,
            .rows = self.terminal.rows,
            .cell_pixel_width = self.cell_pixel_width,
            .cell_pixel_height = self.cell_pixel_height,
        },
        .viewport_geometry = self.viewport_geometry,
        .launch_kind = launch_kind,
        .interactive_shell = interactive(launch_kind),
    };
    prepared.facts.configuration = .{
        .configuration = .{ .scrollback_bytes = self.scrollback_bytes },
        .revision = 0,
        .theme = .{ .terminal = theme },
    };
    prepared.facts.console = console;
    return prepared;
}

/// The terminal as its lost Host's journal has it, or null when the journal does not read, misses too
/// much, or already ended a Host that read only its base; `dropped_by` tells which.
fn rebuild(
    allocator: std.mem.Allocator,
    region: *const platform.shared_memory.Region,
    dropped_by: *anyerror,
) error{OutOfMemory}!?handover_restore.Prepared {
    const view = journal.View.read(region) catch |err| return try dropped(dropped_by, err);
    if (view.cut_for_ns) |missed| if (missed > stale_ns) return try dropped(dropped_by, error.StaleJournal);
    const attempts = view.begin();
    if (attempts > 1) return try dropped(dropped_by, error.JournalEndsHosts);
    const record = view.record(allocator) catch |err| return try dropped(dropped_by, err);
    defer allocator.free(record);
    // A log that does not replay leaves the terminal as its base has it.
    for ([_]bool{ true, false }) |replayed| {
        if (replayed and attempts != 0) continue;
        var prepared = handover_restore.prepare(allocator, record, null) catch |err| return try dropped(dropped_by, err);
        if (replayed and !replay(prepared.runtime, view)) {
            prepared.abandon();
            continue;
        }
        const skipped = !replayed and (view.log.len != 0 or view.marks.len != 0);
        const behind = skipped or view.cut_for_ns != null;
        if (behind) endSequence(prepared.runtime, view.base_time_ns);
        settle(prepared.runtime);
        const screen = &prepared.facts.screen;
        screen.behind = behind;
        if (behind and screen.dropped_by == null) screen.dropped_by = if (skipped) error.JournalNotReplayed else error.JournalCut;
        view.succeeded();
        return prepared;
    }
    return null;
}

fn dropped(dropped_by: *anyerror, err: anyerror) error{OutOfMemory}!?handover_restore.Prepared {
    if (err == error.OutOfMemory) return error.OutOfMemory;
    dropped_by.* = err;
    return null;
}

/// Applies the log as the lost Host did, each resize where it took effect; false when the terminal
/// failed over it.
fn replay(self: *state.State, view: journal.View) bool {
    self.replayed_since_ns = view.base_time_ns;
    defer self.replayed_since_ns = null;
    var at: usize = 0;
    for (view.marks) |mark| {
        if (!apply(self, view.log[at..mark.position])) return false;
        at = mark.position;
        const size = mark.geometry();
        _ = resize_ops.resizeGeometry(self, size.columns, size.rows, size.cell_pixel_width, size.cell_pixel_height) catch return false;
    }
    return apply(self, view.log[at..]);
}

fn apply(self: *state.State, output: []const u8) bool {
    var rest = output;
    while (rest.len != 0) {
        const batch = rest[0..@min(rest.len, contracts.max_pty_read_batch_bytes)];
        if (output_ops.commitReaderBatch(self, batch) != .committed) return false;
        rest = rest[batch.len..];
    }
    return true;
}

/// Ends the sequence or character the parsers are inside: what followed it is lost, so the
/// program's next byte does not belong to it.
fn endSequence(self: *state.State, since_ns: u64) void {
    if (self.stream.ground() and reader_pause.stoppableLocked(self)) return;
    self.replayed_since_ns = since_ns;
    defer self.replayed_since_ns = null;
    _ = apply(self, "\x18");
}

/// Makes a rebuilt terminal one that arrived: what clients were told is not told again, and its
/// prompt may have been typed at since, which no journal records.
fn settle(self: *state.State) void {
    feedback_ops.dropUndelivered(self);
    self.typed_input_sequence +%= 1;
    self.output_batches_since_sync.store(0, .monotonic);
    self.journal = .{};
}

/// Numbers what the terminal publishes from the time on, past everything its lost Host published. It
/// runs under that Host's epoch, so a key or an output cursor made from that Host's screen would
/// otherwise match another screen here.
fn renumber(self: *state.State) void {
    const now_ms = (clock.wallTimeNanoseconds(self) orelse 0) / std.time.ns_per_ms;
    self.revision.store(@max(self.revision.load(.monotonic) +| 1, now_ms), .release);
    self.command_observation.renumber(now_ms);
}

fn fresh(allocator: std.mem.Allocator, recovery: Recovery) !handover_restore.Prepared {
    png_decoder.install();
    const geometry = recovery.geometry;
    if (!model.geometry.isValid(geometry)) return error.InvalidGeometry;
    const colors = try terminal_profile.terminalColors(recovery.profile);
    const held_attachments = try allocator.alloc(contracts.AttachmentId, 0);
    errdefer allocator.free(held_attachments);
    const self = try allocator.create(state.State);
    errdefer allocator.destroy(self);
    const resources = resources: {
        var profile = try contracts.OwnedProfile.init(allocator, recovery.profile);
        errdefer profile.deinit(allocator);
        const kitty_temp_directory = try platform.temp_directory.resolveOwned(allocator);
        errdefer allocator.free(kitty_temp_directory);
        const terminal = try creation.freshTerminal(allocator, &profile, colors, geometry, recovery.scrollback_bytes, kitty_temp_directory);
        break :resources .{
            .kitty_temp_directory = kitty_temp_directory,
            .profile = profile,
            .terminal = terminal,
        };
    };
    self.* = .{
        .allocator = allocator,
        .cell_pixel_height = geometry.cell_pixel_height,
        .cell_pixel_width = geometry.cell_pixel_width,
        .command_timer = platform.monotonic.Timer.start() catch null,
        .input_queue = .init(allocator),
        .input_ownership = .init(allocator),
        .kitty_temp_directory = resources.kitty_temp_directory,
        .viewport_geometry = geometry,
        .process = undefined,
        .profile = resources.profile,
        .projection = .init(allocator),
        .history = .init(allocator),
        .stream = undefined,
        .stream_allocator = .init(allocator, terminal_stream.osc_allocation_limit_bytes),
        .scrollback_bytes = recovery.scrollback_bytes,
        .terminal = resources.terminal,
    };
    creation.wireStream(self);
    return .{
        .runtime = self,
        // `prepare` fills in the rest.
        .facts = .{
            .product_version = undefined,
            .terminal = undefined,
            .configuration = undefined,
            .console = undefined,
            .held_attachments = held_attachments,
            .screen = .{ .kept = .nothing },
        },
    };
}

/// A managed shell or cmd is an interactive shell; any other program is not, so a recovered
/// terminal admits no prompt-gated input it could not confirm.
pub fn interactive(kind: platform.process.LaunchKind) bool {
    return kind != .other;
}
