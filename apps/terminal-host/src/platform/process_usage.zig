//! The processor time and memory that a terminal's processes and the Host itself use, which a
//! `query` asking for `usage` reports. A terminal counts the processes it contains: on Windows its
//! Job, whose accounting also counts members that ended; on macOS and Linux the session its root
//! leads, each member with the children it reaped. Memory is what the processes hold alone: their
//! private commit on Windows, their physical footprint on macOS, and their anonymous resident
//! memory on Linux. A process that cannot be read adds nothing, and a terminal holding more than
//! the sample bound counts its first members only.

const std = @import("std");
const builtin = @import("builtin");

/// Processor time and memory, summed over processes.
pub const Usage = struct {
    /// Microseconds of processor time, user and system together.
    processor_us: u64 = 0,
    /// Bytes of memory.
    memory_bytes: u64 = 0,

    pub fn add(self: *Usage, other: Usage) void {
        self.processor_us +|= other.processor_us;
        self.memory_bytes +|= other.memory_bytes;
    }
};

const RawUsage = extern struct {
    processor_us: u64,
    memory_bytes: u64,
};
comptime {
    std.debug.assert(@offsetOf(RawUsage, "memory_bytes") == 8);
    std.debug.assert(@sizeOf(RawUsage) == 16);
}

const windows = std.os.windows;
extern fn ob_windows_job_usage(job: windows.HANDLE, usage: *RawUsage) c_int;
extern fn ob_windows_self_usage(usage: *RawUsage) c_int;
extern fn ob_posix_session_usage(session: c_int, usage: *RawUsage) c_int;
extern fn ob_posix_self_usage(usage: *RawUsage) c_int;

/// What a shim wrote, once it reported success with 1; nothing otherwise.
fn read(status: c_int, raw: *const RawUsage) Usage {
    if (status != 1) return .{};
    return .{ .processor_us = raw.processor_us, .memory_bytes = raw.memory_bytes };
}

/// The usage of every process `job` holds or held. Windows only.
pub fn ofJob(job: windows.HANDLE) Usage {
    var raw: RawUsage = .{ .processor_us = 0, .memory_bytes = 0 };
    const status = ob_windows_job_usage(job, &raw);
    return read(status, &raw);
}

/// The usage of the members of `session`. macOS and Linux only; the caller keeps the session's
/// identifier naming the terminal's session while it reads.
pub fn ofSession(session: std.posix.pid_t) Usage {
    var raw: RawUsage = .{ .processor_us = 0, .memory_bytes = 0 };
    const status = ob_posix_session_usage(session, &raw);
    return read(status, &raw);
}

/// The usage of the Host process itself, with the children it reaped where the platform counts
/// them.
pub fn ofHost() Usage {
    var raw: RawUsage = .{ .processor_us = 0, .memory_bytes = 0 };
    const status = switch (builtin.os.tag) {
        .windows => ob_windows_self_usage(&raw),
        .linux, .macos => ob_posix_self_usage(&raw),
        else => return .{},
    };
    return read(status, &raw);
}
