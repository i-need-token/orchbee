const std = @import("std");

/// Returns the process-wide blocking I/O implementation used only for the
/// futex operations behind the Host's explicitly spawned worker threads.
/// These workers are not `std.Io` tasks, so synchronization is deliberately
/// uncancelable and does not consume an I/O concurrency slot.
pub fn io() std.Io {
    return std.Io.Threaded.global_single_threaded.io();
}

pub const Mutex = struct {
    raw: std.Io.Mutex = .init,

    pub fn tryLock(self: *Mutex) bool {
        return self.raw.tryLock();
    }

    pub fn lock(self: *Mutex) void {
        self.raw.lockUncancelable(io());
    }

    pub fn unlock(self: *Mutex) void {
        self.raw.unlock(io());
    }
};

/// A thread waits in a loop over the state it waits for, since a wait may also end without a wake.
///
/// `std.Io.Condition` instead counts the wakes its waiting threads have yet to take, so that no wait
/// ends without one. There a thread whose time is up can take the wake of another that has not run
/// yet, and that one sleeps on.
pub const Condition = struct {
    /// Counts the wakes. A thread sleeps only while the count is still what it read under the
    /// mutex, so a wake between that and its sleep reaches it.
    wakes: std.atomic.Value(u32) = .init(0),
    /// How many threads wait, so that a wake for none makes no system call.
    waiters: std.atomic.Value(u32) = .init(0),

    pub fn wait(self: *Condition, mutex: *Mutex) void {
        _ = self.sleep(mutex, .none);
    }

    pub fn timedWait(self: *Condition, mutex: *Mutex, timeout_ns: u64) error{Timeout}!void {
        const deadline: std.Io.Clock.Timestamp = .fromNow(io(), .{
            .clock = .awake,
            .raw = .fromNanoseconds(timeout_ns),
        });
        if (self.sleep(mutex, .{ .deadline = deadline })) return;
        if (deadline.untilNow(io()).raw.nanoseconds >= 0) return error.Timeout;
    }

    pub fn signal(self: *Condition) void {
        self.wake(1);
    }

    pub fn broadcast(self: *Condition) void {
        self.wake(std.math.maxInt(u32));
    }

    /// Returns whether a wake came.
    fn sleep(self: *Condition, mutex: *Mutex, timeout: std.Io.Timeout) bool {
        const seen = self.wakes.load(.monotonic);
        _ = self.waiters.fetchAdd(1, .monotonic);
        mutex.unlock();
        io().futexWaitTimeout(u32, &self.wakes.raw, seen, timeout) catch |err| switch (err) {
            // Only a `std.Io` task is cancelled.
            error.Canceled => {},
        };
        mutex.lock();
        _ = self.waiters.fetchSub(1, .monotonic);
        return self.wakes.load(.monotonic) != seen;
    }

    /// The caller holds the mutex, or held it to change what the threads wait for.
    fn wake(self: *Condition, most: u32) void {
        if (self.waiters.load(.monotonic) == 0) return;
        _ = self.wakes.fetchAdd(1, .monotonic);
        io().futexWake(u32, &self.wakes.raw, most);
    }
};
