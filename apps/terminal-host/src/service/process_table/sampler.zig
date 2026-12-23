//! The thread that reads process tables and forces the end of processes that outlive a request to
//! stop. It lives from the first use to ten seconds after the last, so a Host nobody asks keeps
//! neither the thread nor what it read. The dispatch thread owns it, hands it one roster per
//! reading, and reads finished samples under `mutex`, which the thread never holds while it reads
//! the computer or signals a process.

const std = @import("std");
const platform = @import("terminal-host-platform");
const process_table = platform.process_table;

/// How long the thread outlives the last read.
const idle_ns = 10 * std.time.ns_per_s;
/// How long a process asked to stop may go on.
const grace_ns = 5 * std.time.ns_per_s;
/// The least time between a finished sample and the start of the next.
const interval_ns = 500 * std.time.ns_per_ms;

/// A sample with the thread's clock when it was read.
pub const Finished = struct {
    sample: process_table.Sample,
    at_ns: u64,
};

const Wanted = struct {
    roster: process_table.Roster,
    others: bool,
};

const Ending = struct {
    identity: process_table.Identity,
    at_ns: u64,
};

pub const Sampler = struct {
    allocator: std.mem.Allocator,
    thread: std.Thread,
    timer: platform.monotonic.Timer,
    mutex: platform.thread_sync.Mutex = .{},
    changed: platform.thread_sync.Condition = .{},
    // Everything below is read and written under `mutex`.
    stopping: bool = false,
    /// The thread is about to end by itself and takes nothing more.
    ended: bool = false,
    reading: bool = false,
    asked_ns: u64 = 0,
    sequence: u64,
    wanted: ?Wanted = null,
    current: ?Finished = null,
    /// The sample before `current`, for a reader still going through its pages.
    previous: ?Finished = null,
    endings: std.ArrayList(Ending) = .empty,

    /// `sequence` is the last one an earlier thread gave a sample.
    pub fn start(allocator: std.mem.Allocator, sequence: u64) !*Sampler {
        const self = try allocator.create(Sampler);
        errdefer allocator.destroy(self);
        self.* = .{ .allocator = allocator, .thread = undefined, .timer = try .start(), .sequence = sequence };
        self.thread = try std.Thread.spawn(platform.thread_stack.default_budget, run, .{self});
        return self;
    }

    /// Locks a sampler whose thread still takes work, or answers false for one that ended by
    /// itself, which `stop` then only releases.
    pub fn enter(self: *Sampler) bool {
        self.mutex.lock();
        if (!self.ended) return true;
        self.mutex.unlock();
        return false;
    }

    /// Ends the thread, waiting for a reading in progress, and answers the last sequence.
    pub fn stop(self: *Sampler) u64 {
        self.mutex.lock();
        self.stopping = true;
        self.changed.signal();
        self.mutex.unlock();
        self.thread.join();
        const sequence = self.sequence;
        self.release();
        self.endings.deinit(self.allocator);
        self.allocator.destroy(self);
        return sequence;
    }

    fn release(self: *Sampler) void {
        if (self.wanted) |*wanted| wanted.roster.deinit();
        if (self.current) |*finished| finished.sample.deinit();
        if (self.previous) |*finished| finished.sample.deinit();
        self.wanted = null;
        self.current = null;
        self.previous = null;
    }

    /// Whether a reader that starts over now should bring a roster for the next sample. The caller
    /// holds `mutex`.
    pub fn due(self: *const Sampler, others: bool) bool {
        if (self.wanted) |wanted| return others and !wanted.others;
        if (self.reading) return false;
        const current = self.current orelse return true;
        return (others and !current.sample.others) or self.timer.read() -| current.at_ns >= interval_ns;
    }

    /// Takes `roster` for the next sample. The caller holds `mutex`.
    pub fn want(self: *Sampler, roster: process_table.Roster, others: bool) void {
        if (self.wanted) |*earlier| earlier.roster.deinit();
        self.wanted = .{ .roster = roster, .others = others };
        self.changed.signal();
    }

    /// Records that a reader is there. The caller holds `mutex`.
    pub fn touch(self: *Sampler) void {
        self.asked_ns = self.timer.read();
    }

    /// The sample `sequence` while it is kept, or else the latest. The caller holds `mutex`.
    pub fn sampleAt(self: *const Sampler, sequence: ?u64) ?*const Finished {
        if (sequence) |wanted| if (self.previous) |*finished| if (finished.sample.sequence == wanted) return finished;
        return if (self.current) |*finished| finished else null;
    }

    /// Whether a kept sample lists `identity` under the terminal `id`. The caller holds `mutex`.
    pub fn lists(self: *const Sampler, id: [16]u8, identity: process_table.Identity) bool {
        for ([_]*const ?Finished{ &self.current, &self.previous }) |kept| {
            if (kept.*) |*finished| if (finished.sample.lists(id, identity)) return true;
        }
        return false;
    }

    /// Forces the end of `identity` once its grace is over. The caller holds `mutex`.
    pub fn expectEnd(self: *Sampler, identity: process_table.Identity) void {
        // Without memory for it the process keeps its request to stop.
        self.endings.append(self.allocator, .{ .identity = identity, .at_ns = self.timer.read() + grace_ns }) catch return;
        self.changed.signal();
    }

    fn run(self: *Sampler) void {
        platform.fatal_record.markThread(.@"terminal-processes");
        var reader = process_table.Reader.init(self.allocator);
        defer reader.deinit();
        self.mutex.lock();
        defer {
            self.release();
            self.ended = true;
            self.mutex.unlock();
        }
        self.asked_ns = self.timer.read();
        while (!self.stopping) {
            if (self.wanted) |wanted| {
                self.wanted = null;
                self.read(&reader, wanted);
                continue;
            }
            const now = self.timer.read();
            if (self.takeDue(now)) |identity| {
                self.mutex.unlock();
                defer self.mutex.lock();
                process_table.force(identity);
                continue;
            }
            const idle_at = self.asked_ns + idle_ns;
            if (self.endings.items.len == 0 and now >= idle_at) return;
            var wake_at = if (now >= idle_at) std.math.maxInt(u64) else idle_at;
            for (self.endings.items) |ending| wake_at = @min(wake_at, ending.at_ns);
            // A timeout is how the thread learns that time has passed.
            self.changed.timedWait(&self.mutex, wake_at - now) catch {};
        }
    }

    fn takeDue(self: *Sampler, now: u64) ?process_table.Identity {
        for (self.endings.items, 0..) |ending, index| {
            if (ending.at_ns <= now) return self.endings.swapRemove(index).identity;
        }
        return null;
    }

    /// Reads one sample without `mutex` and publishes it.
    fn read(self: *Sampler, reader: *process_table.Reader, wanted: Wanted) void {
        self.reading = true;
        self.sequence += 1;
        const sequence = self.sequence;
        self.mutex.unlock();
        var roster = wanted.roster;
        const at_ns = self.timer.read();
        const sample = reader.read(self.allocator, &roster, wanted.others, sequence);
        roster.deinit();
        self.mutex.lock();
        self.reading = false;
        // A reading that failed leaves the latest sample, and the next read asks again.
        const finished: Finished = .{ .sample = sample catch |err| {
            std.log.warn("the terminals' processes could not be read: {s}", .{@errorName(err)});
            return;
        }, .at_ns = at_ns };
        if (self.previous) |*earlier| earlier.sample.deinit();
        self.previous = self.current;
        self.current = finished;
    }
};
