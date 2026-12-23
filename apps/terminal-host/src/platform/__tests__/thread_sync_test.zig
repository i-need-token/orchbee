const std = @import("std");
const platform = @import("terminal-host-platform");
const monotonic = platform.monotonic;
const thread_sync = platform.thread_sync;

/// Threads that wait for each turn without a time limit and answer it on the condition they wait on.
const Turns = struct {
    const count = 200;

    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    turn: usize = 0,
    answers: usize = 0,

    fn follow(self: *Turns) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        for (1..count + 1) |turn| {
            while (self.turn != turn) self.condition.wait(&self.mutex);
            self.answers += 1;
            self.condition.broadcast();
        }
    }
};

// One thread asks and then waits for the answers with a time limit, as a move does that stops a
// terminal's writer. Its time is often up before those it asked have run, and sometimes just as they
// answer. Neither may cost them a wake, now or at the next turn: a thread that a wake passes by
// sleeps on with all that waits for it.
test "a wait whose time is up costs no other thread its wake" {
    for ([_]usize{ 1, 6 }) |followers| {
        // Followers that a wake passed by outlive a failed test, and so does what they wait on.
        const turns = try std.heap.page_allocator.create(Turns);
        turns.* = .{};
        var threads: [6]std.Thread = undefined;
        for (threads[0..followers]) |*thread| thread.* = try std.Thread.spawn(.{}, Turns.follow, .{turns});
        var limit_ns: u64 = 0;
        for (1..Turns.count + 1) |turn| {
            // Time to fall asleep: a thread that still runs takes its wake at once.
            monotonic.sleep(100 * std.time.ns_per_us);
            const timer = try monotonic.Timer.start();
            turns.mutex.lock();
            defer turns.mutex.unlock();
            turns.turn = turn;
            turns.condition.broadcast();
            while (turns.answers != followers) {
                if (timer.read() > 10 * std.time.ns_per_s) return error.WakeLost;
                limit_ns = limit_ns % 5000 + 1;
                turns.condition.timedWait(&turns.mutex, limit_ns) catch {};
            }
            turns.answers = 0;
        }
        for (threads[0..followers]) |thread| thread.join();
        std.heap.page_allocator.destroy(turns);
    }
}
