//! A terminal's process samples, each read on a thread of its own.
//!
//! A call about another process returns only when that process, or a busy computer, lets it: on
//! Windows single samples have taken ten seconds. The caller is the Host's dispatch thread, which
//! serves every terminal, and a Host whose dispatch stands still is taken for hung and ended. So
//! the caller waits for a read for at most `deadline_ns` and then goes on without a sample. The
//! read is left to finish alone: it owns all it reads with, so its terminal may end or leave this
//! Host meanwhile, and until it has finished, that terminal's next samples are unavailable at once.
const std = @import("std");
const builtin = @import("builtin");
const fatal_record = @import("fatal_record.zig");
const monotonic = @import("monotonic.zig");
const process_sample = @import("process_sample.zig");
const thread_stack = @import("thread_stack.zig");
const thread_sync = @import("thread_sync.zig");

const Error = process_sample.Error;
const Sample = process_sample.Sample;

/// What a read reads with; whoever has it owns all of it. The default holds nothing.
pub const Subject = if (builtin.os.tag == .windows)
    @import("process_query_windows.zig").Subject
else
    @import("process_query_posix.zig").Subject;

/// How long the caller waits for a read.
const deadline_ns: u64 = 250 * std.time.ns_per_ms;

/// The reads of one terminal, asked for by one thread at a time.
pub const Reads = struct {
    /// The read that missed its deadline, until it is seen to have finished.
    late: ?struct { read: *Read, thread: std.Thread } = null,
    hold: if (builtin.is_test) ?*Hold else void = if (builtin.is_test) null else {},

    /// Samples `subject`, which the read gives back when it finishes in time and otherwise keeps,
    /// leaving nothing in its place.
    pub fn sample(self: *Reads, allocator: std.mem.Allocator, subject: *Subject) Error!Sample {
        if (self.late) |late| {
            if (!late.read.finished()) return error.ProcessSampleUnavailable;
            late.thread.join();
            late.read.release();
            self.late = null;
        }
        const timer = monotonic.Timer.start() catch return error.ProcessSampleUnavailable;
        const read = try allocator.create(Read);
        read.* = .{ .allocator = allocator, .subject = subject.*, .hold = self.hold };
        const thread = std.Thread.spawn(thread_stack.default_budget, Read.run, .{read}) catch {
            allocator.destroy(read);
            return error.ProcessSampleUnavailable;
        };
        subject.* = .{};
        if (!read.finishedInTime(&timer)) {
            self.late = .{ .read = read, .thread = thread };
            return error.ProcessSampleUnavailable;
        }
        thread.join();
        defer read.release();
        std.mem.swap(Subject, subject, &read.subject);
        const result = read.result;
        read.result = error.ProcessSampleUnavailable;
        return result;
    }

    /// The terminal ends or leaves: a late read finishes without it.
    pub fn deinit(self: *Reads) void {
        const late = self.late orelse return;
        late.thread.detach();
        late.read.release();
        self.late = null;
    }
};

/// One read, shared by its thread and the terminal; the last release frees it with whatever
/// nobody took.
const Read = struct {
    allocator: std.mem.Allocator,
    subject: Subject,
    hold: if (builtin.is_test) ?*Hold else void,
    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    done: bool = false,
    result: Error!Sample = error.ProcessSampleUnavailable,
    references: std.atomic.Value(u8) = .init(2),

    fn run(self: *Read) void {
        fatal_record.markThread(.@"terminal-processes");
        if (comptime builtin.is_test) if (self.hold) |hold| hold.pass();
        const result = self.subject.collect(self.allocator);
        self.mutex.lock();
        self.result = result;
        self.done = true;
        self.condition.signal();
        self.mutex.unlock();
        self.release();
    }

    fn finished(self: *Read) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.done;
    }

    /// Waits for the read until `timer` reaches the deadline; whether it finished by then.
    fn finishedInTime(self: *Read, timer: *const monotonic.Timer) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (!self.done) {
            const waited = timer.read();
            if (waited >= deadline_ns) return false;
            self.condition.timedWait(&self.mutex, deadline_ns - waited) catch {};
        }
        return true;
    }

    fn release(self: *Read) void {
        if (self.references.fetchSub(1, .acq_rel) != 1) return;
        if (self.result) |*unread| unread.deinit() else |_| {}
        self.subject.deinit();
        self.allocator.destroy(self);
    }
};

/// Holds each read before its first look at a process, as a call that does not return would.
const Hold = if (builtin.is_test) struct {
    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    arrived: usize = 0,
    open: bool = false,

    fn pass(self: *@This()) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.arrived += 1;
        while (!self.open) self.condition.wait(&self.mutex);
    }

    pub fn arrivals(self: *@This()) usize {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.arrived;
    }

    pub fn release(self: *@This()) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.open = true;
        self.condition.broadcast();
    }
} else void;

pub const testing = if (builtin.is_test) struct {
    pub const HoldType = Hold;
    pub const releaseRead = Read.release;
} else struct {};
