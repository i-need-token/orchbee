const std = @import("std");
const target_builtin = @import("builtin");
const thread_sync = @import("terminal-host-platform").thread_sync;
const state = @import("state.zig");

/// Samples the runtime-owned monotonic clock domain. Tests may replace the
/// sample source, while production uses the timer created with the runtime.
pub fn monotonicTimeNanoseconds(self: *state.State) ?u64 {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.monotonic_time_nanoseconds) |read| {
            return read(self.testing_hooks.context.?);
        }
    }
    if (self.command_timer) |*timer| return timer.read();
    return null;
}

/// Samples real time as Unix nanoseconds for facts compared with other processes' clocks. What a
/// replayed journal's output reported is no newer than its Host's end, so it counts from the
/// journal's start.
pub fn wallTimeNanoseconds(self: *state.State) ?u64 {
    return self.replayed_since_ns orelse realTimeNanoseconds(self);
}

/// Samples real time as Unix nanoseconds, also while a journal is replayed. Tests may replace the
/// millisecond source.
pub fn realTimeNanoseconds(self: *state.State) ?u64 {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.wall_time_milliseconds) |read| {
            return std.math.mul(u64, read(self.testing_hooks.context.?), std.time.ns_per_ms) catch null;
        }
    }
    return std.math.cast(
        u64,
        std.Io.Timestamp.now(thread_sync.io(), .real).toNanoseconds(),
    );
}
