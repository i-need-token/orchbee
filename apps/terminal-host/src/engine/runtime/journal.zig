//! A running terminal's journal (`../journal.zig`), which its Keeper keeps so that another Host can
//! rebuild the terminal after this one is gone. The reader adds every byte it read before it applies
//! it, and each resize is noted where it took effect. The terminal's animation thread, which nothing
//! waits for, makes the next journal once a Keeper that keeps journals holds the terminal, once this
//! one fills, and after a change that is neither output nor a resize.
//!
//! The journal before stays written until every Keeper took the new one, so the one a Keeper has
//! misses nothing the reader read.
const std = @import("std");
const model = @import("terminal-host-model");
const platform = @import("terminal-host-platform");
const thread_sync = platform.thread_sync;
const format = @import("../journal.zig");
const clock = @import("clock.zig");
const completion_ops = @import("completion.zig");
const handover_export = @import("handover_export.zig");
const state = @import("state.zig");

/// The page memory of history a journal keeps, newest first: some 17,000 rows of 120 columns. It
/// bounds how long making one holds the terminal's lock, 10 to 50 ms for so many rows.
pub const history_bytes = 16 * 1024 * 1024;
/// The least time between two journals, and how many times what one cost passes before the next. A
/// program that writes more than a log's room in that time leaves a journal that ends before it.
const interval_ns = 250 * std.time.ns_per_ms;
const cost_factor = 50;
/// How long a journal waits after a change that is neither output nor a resize, for more of them.
const change_ns = std.time.ns_per_s;
const failure_ns = 30 * std.time.ns_per_s;
/// How soon to try again while the terminal is inside a sequence, moving, or being resized, and
/// while another terminal's journal is being made.
const busy_ns = 250 * std.time.ns_per_ms;
const turn_ns = 20 * std.time.ns_per_ms;

/// One journal at a time is made in a Host: each takes its record's memory and a processor.
var making: thread_sync.Mutex = .{};

pub const Journal = struct {
    // terminal_mutex owns these.
    wanted: std.atomic.Value(bool) = .init(false),
    /// How much of the output the reader read is applied.
    applied: u64 = 0,
    /// Since when the terminal differs from what the journal makes of it.
    changed_at_ns: ?u64 = null,
    /// The animation thread was woken because the journal fills.
    asked: bool = false,
    next_at_ns: u64 = 0,
    offered_at_ns: u64 = 0,
    // This mutex, taken after terminal_mutex, owns the rest. `current` and `previous` change under
    // both, and only on the animation thread.
    mutex: thread_sync.Mutex = .{},
    read: u64 = 0,
    /// What the reader read last, in its own buffer, until it is applied.
    batch: []const u8 = "",
    current: ?Log = null,
    previous: ?Log = null,
};

const Log = struct {
    writer: format.Writer,
    /// How much output its base holds.
    start: u64,
};

/// Whether a Keeper that keeps journals holds the terminal. The first true starts its journal.
pub fn want(self: *state.State, wanted: bool) void {
    if (self.journal.wanted.load(.monotonic) == wanted) return;
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    self.journal.wanted.store(wanted, .monotonic);
    self.animation_condition.broadcast();
}

/// Adds what the reader read and applies next. The caller holds no lock and keeps `bytes` until
/// `noteBatchDone`.
pub fn noteRead(self: *state.State, bytes: []const u8) void {
    const journal = &self.journal;
    journal.mutex.lock();
    defer journal.mutex.unlock();
    journal.read += bytes.len;
    journal.batch = bytes;
    if (journal.current) |*log| log.writer.append(bytes);
    if (journal.previous) |*log| log.writer.append(bytes);
}

pub fn noteBatchDone(self: *state.State) void {
    self.journal.mutex.lock();
    defer self.journal.mutex.unlock();
    self.journal.batch = "";
}

pub fn noteAppliedLocked(self: *state.State, bytes: usize) void {
    self.journal.applied += bytes;
    askWhenFillingLocked(self);
}

/// Notes the size a resize asked for, at the output it follows.
pub fn noteResizeLocked(self: *state.State, geometry: model.geometry.Geometry) void {
    const journal = &self.journal;
    {
        journal.mutex.lock();
        defer journal.mutex.unlock();
        if (journal.current) |*log| log.writer.mark(journal.applied - log.start, geometry);
        if (journal.previous) |*log| log.writer.mark(journal.applied - log.start, geometry);
    }
    askWhenFillingLocked(self);
}

/// Notes a change of the terminal that is neither output nor a resize: only a new base carries it.
pub fn noteChangeLocked(self: *state.State) void {
    const journal = &self.journal;
    if (!journal.wanted.load(.monotonic) or journal.changed_at_ns != null) return;
    journal.changed_at_ns = clock.monotonicTimeNanoseconds(self) orelse return;
    self.animation_condition.broadcast();
}

fn askWhenFillingLocked(self: *state.State) void {
    const journal = &self.journal;
    const log = if (journal.current) |*log| log else return;
    if (journal.asked or !log.writer.filling()) return;
    journal.asked = true;
    self.animation_condition.broadcast();
}

pub const Next = union(enum) {
    /// The terminal's lock was let go of meanwhile, so the caller looks at everything again.
    again,
    /// Nanoseconds until this wants to run again; null until something wakes the thread.
    after: ?u64,
};

/// The animation thread's work for the journal. The caller owns terminal_mutex.
pub fn maintainLocked(self: *state.State) Next {
    const journal = &self.journal;
    if (!journal.wanted.load(.monotonic) or completion_ops.settledLocked(self)) {
        dropLocked(self);
        return .{ .after = null };
    }
    const now = clock.monotonicTimeNanoseconds(self) orelse return .{ .after = null };
    const gate = platform.keeper.gate(&self.process) orelse return .{ .after = null };
    if (journal.previous != null) {
        // A Keeper that does not answer is asked about ever more seldom.
        if (!gate.journalKept()) return .{ .after = std.math.clamp(now -| journal.offered_at_ns, busy_ns / 5, std.time.ns_per_s) };
        journal.mutex.lock();
        defer journal.mutex.unlock();
        journal.previous.?.writer.close();
        journal.previous = null;
    }
    const due = dueLocked(journal, now) orelse return .{ .after = null };
    if (due > now) return .{ .after = due - now };
    if (self.move != .none or !handover_export.baseReadyLocked(self)) return .{ .after = busy_ns };
    if (!making.tryLock()) return .{ .after = turn_ns };
    defer making.unlock();
    makeLocked(self, gate, now);
    return .again;
}

fn dueLocked(journal: *const Journal, now: u64) ?u64 {
    const log = if (journal.current) |*log| log else return journal.next_at_ns;
    const at = if (log.writer.filling()) now else (journal.changed_at_ns orelse return null) + change_ns;
    return @max(at, journal.next_at_ns);
}

/// Makes the next journal: its base under the terminal's lock, and the rest without it.
fn makeLocked(self: *state.State, gate: *platform.keeper.Gate, began: u64) void {
    const journal = &self.journal;
    journal.asked = false;
    journal.changed_at_ns = null;
    journal.next_at_ns = began + failure_ns;
    const made_at = clock.wallTimeNanoseconds(self) orelse 0;
    const record = handover_export.exportBaseLocked(self, self.allocator, history_bytes) catch return;
    defer self.allocator.free(record);
    var writer = format.Writer.create(record.len) catch return;
    {
        journal.mutex.lock();
        defer journal.mutex.unlock();
        const waiting = @min(journal.read -| journal.applied, journal.batch.len);
        writer.append(journal.batch[journal.batch.len - waiting ..]);
        journal.previous = journal.current;
        journal.current = .{ .writer = writer, .start = journal.applied };
    }
    self.terminal_mutex.unlock();
    const published = publish(self, record, made_at);
    self.terminal_mutex.lock();
    if (!published) {
        journal.mutex.lock();
        defer journal.mutex.unlock();
        journal.current.?.writer.close();
        journal.current = journal.previous;
        journal.previous = null;
        return;
    }
    const now = clock.monotonicTimeNanoseconds(self) orelse began;
    journal.next_at_ns = now + @max(interval_ns, (now -| began) * cost_factor);
    journal.offered_at_ns = now;
    gate.offerJournal(journal.current.?.writer.region.handle);
}

fn publish(self: *state.State, record: []const u8, made_at: u64) bool {
    const stored = format.pack(self.allocator, record, self, stopping) catch return false;
    const bytes = stored orelse return false;
    defer self.allocator.free(bytes);
    // Only this thread replaces the journal, and the reader adds to another part of it.
    return self.journal.current.?.writer.publish(bytes, record.len, made_at);
}

/// The terminal's end joins the animation thread, so packing stops for it.
fn stopping(self: *state.State) bool {
    return self.output_abort_requested.load(.acquire) or self.failure_fenced_atomic.load(.acquire);
}

/// Lets go of the journal: no Keeper keeps one for the terminal, or its thread ends. The caller owns
/// terminal_mutex.
pub fn dropLocked(self: *state.State) void {
    const journal = &self.journal;
    if (journal.current == null) return;
    if (platform.keeper.gate(&self.process)) |gate| gate.withdrawJournal();
    journal.mutex.lock();
    defer journal.mutex.unlock();
    for ([_]*?Log{ &journal.current, &journal.previous }) |slot| if (slot.*) |*log| {
        log.writer.close();
        slot.* = null;
    };
    journal.asked = false;
    journal.changed_at_ns = null;
    journal.next_at_ns = 0;
}
