//! What a macOS or Linux terminal's Keeper links read and change: its release-first gate, the facts
//! a `hold-pty` names, and, when a Keeper started its leader, that parent's state. The record lives
//! apart from the process value, so a pointer to it stays valid from the spawn on, however the
//! process value moves.
//!
//! A parented leader's exit reaches the Host as the Keeper's `exited`, and its reap is the Keeper's
//! `reap`; both run on the link that parents it, which the terminal's threads wake through the
//! gate. Once that link released the holding or ended, the Keeper or `launchd` reaps the leader
//! and the Host sees its end only by its start time. A link that failed leaves its leaders with a
//! Keeper that may go on: it keeps each that ends, whose status the next link to it brings.

const std = @import("std");
const keeper_posix = @import("keeper_posix.zig");
const monotonic = @import("monotonic.zig");
const posix_compat = @import("posix_compat.zig");
const thread_sync = @import("thread_sync.zig");
const process_types = @import("process_types.zig");
const Gate = @import("keeper_gate.zig").Gate;

const ExitResult = process_types.ExitResult;

extern "c" fn orchbee_observe_process_exit_until_stopped(
    process_id: c_int,
    stop_descriptor: c_int,
    result_kind: *c_int,
    result_value: *u32,
) c_int;

/// How often a leader no link parents any more is checked for its end.
const end_poll_ns = 50 * std.time.ns_per_ms;
/// How long an ended leader whose Keeper's link failed waits for the next link to bring its status.
const status_patience_ns = 10 * std.time.ns_per_s;

/// A recovered terminal's PTY master and leader, which the claim checks passed: the leader is not
/// this Host's child. `Process.adopt` owns the master once it returns.
pub const Held = struct {
    master: std.posix.fd_t,
    leader: struct { pid: std.posix.pid_t, created: u64 },
    /// The Keeper parents the leader.
    parented: bool,
    launch_kind: process_types.LaunchKind,
    interactive_shell: bool,
};

/// A Keeper's process: its id and start time.
pub const Keeper = struct { pid: u32, created: u64 };

/// A Keeper that starts a terminal's leader for the Host and parents it.
pub const Spawn = struct {
    context: *anyopaque,
    spawn: *const fn (context: *anyopaque, plan: *const Plan) Outcome,
};

/// The leader as the Host prepared it, and the descriptors the Keeper receives.
pub const Plan = struct {
    record: *Record,
    master: std.posix.fd_t,
    slave: std.posix.fd_t,
    input: ?std.posix.fd_t,
    executable: []const u8,
    argv: [*:null]const ?[*:0]const u8,
    environment: [*:null]const ?[*:0]const u8,
    candidates: []const [*:0]const u8,
    directory: ?[]const u8,
    launch_kind: process_types.LaunchKind,
};

/// A Keeper that starts a background program for the Host and parents it.
pub const ProgramSpawn = struct {
    context: *anyopaque,
    spawn: *const fn (context: *anyopaque, plan: *const ProgramPlan) Outcome,
};

/// The program as the Host prepared it, with the null device as its input.
pub const ProgramPlan = struct {
    record: *Record,
    /// An absolute path.
    executable: []const u8,
    argv: [*:null]const ?[*:0]const u8,
    environment: [*:null]const ?[*:0]const u8,
    directory: []const u8,
    /// Each captured stream's read end and write end, stdout first.
    pipes: [2]?[2]std.posix.fd_t,
    program_id: [16]u8,
    label: []const u8,
};

pub const Outcome = union(enum) {
    /// The Keeper started and parents this leader; the record is parented and held.
    started: std.posix.pid_t,
    /// The Keeper started nothing, so the Host forks the leader itself.
    refused,
    /// The child could not run the executable.
    spawn_failed,
    /// The Keeper may have started the leader; the terminal fails.
    unanswered,
};

pub const Parent = enum {
    /// The Host forked the leader and reaps it.
    none,
    /// A Keeper parents the leader and keeps it until the Host's `reap`.
    parented,
    /// The parent's holding was released; the Keeper reaps the leader once it ends.
    released,
    /// The parent's link ended or failed; another process reaps the leader.
    lost,
};

pub const Record = struct {
    gate: Gate = .{},
    /// The leader's start time in microseconds since 1970; zero when it could not be read, and
    /// then no Keeper holds the terminal.
    leader_created: u64 = 0,
    slave: [keeper_posix.maximum_slave_bytes]u8 = undefined,
    slave_length: usize = 0,

    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    // Guarded by `mutex`.
    parent: Parent = .none,
    /// The attachment whose Keeper parents the leader; only its link reaps it or ends the parent.
    parent_serial: u64 = 0,
    /// The Keeper that parents the leader, or did for a link that failed.
    parent_keeper: ?Keeper = null,
    exit: ?ExitResult = null,
    reap: enum { idle, requested, done } = .idle,
    /// Set when the terminal leaves this Host: the wait for the leader's end returns.
    stopped: bool = false,
    /// The terminal or program was asked to end or is shut down: nobody waits for its status.
    status_unwanted: bool = false,
    /// The write end of the pipe a wait for a forked leader watches, while one waits.
    stop_signal: ?std.posix.fd_t = null,
    /// A recovered leader the Keeper parents, until the link that claims its holding becomes its
    /// parent: the Keeper keeps it once it ends.
    claims_parent: bool = false,

    /// A record for the PTY whose master is `master`; its slave name is read now.
    pub fn create(allocator: std.mem.Allocator, master: std.posix.fd_t) !*Record {
        const record = try allocator.create(Record);
        record.* = .{};
        if (keeper_posix.slaveName(master, &record.slave)) |name| record.slave_length = name.len;
        return record;
    }

    /// Frees the record once no link touches its gate.
    pub fn destroy(self: *Record, allocator: std.mem.Allocator) void {
        std.debug.assert(self.gate.idle());
        allocator.destroy(self);
    }

    /// Records the start time of a leader the Host forked, read once it runs.
    pub fn started(self: *Record, leader: std.posix.pid_t) void {
        self.leader_created = keeper_posix.processStart(@intCast(leader)) orelse 0;
    }

    /// The slave's name, or null when it could not be read.
    pub fn slaveName(self: *const Record) ?[]const u8 {
        if (self.slave_length == 0) return null;
        return self.slave[0..self.slave_length];
    }

    /// The link thread of attachment `serial`: `keeper` started this leader, which it parents.
    pub fn parentedBy(self: *Record, serial: u64, keeper: Keeper, created: u64) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.leader_created = created;
        self.parent = .parented;
        self.parent_serial = serial;
        self.parent_keeper = keeper;
        self.claims_parent = false;
        self.condition.broadcast();
    }

    /// The link thread of attachment `serial`: `keeper` holds the terminal or program again. It
    /// parents the leader still when it did for a link that failed, and sends the end of one that
    /// ended meanwhile after this hold.
    pub fn regainedBy(self: *Record, serial: u64, keeper: Keeper) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.parent != .lost or !std.meta.eql(self.parent_keeper, keeper)) return;
        self.parent = .parented;
        self.parent_serial = serial;
        self.condition.broadcast();
    }

    /// Whether a process keeps the ended leader, so its session identifier stays its own: this Host
    /// for a leader it forked, or the Keeper that parents it, until its `reap`.
    pub fn keepsLeader(self: *Record, adopted: bool) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return switch (self.parent) {
            .none => !adopted or self.claims_parent,
            .parented => true,
            .released, .lost => false,
        };
    }

    /// The terminal or program was asked to end or is shut down, so the leader's end is enough for
    /// the wait where no link brings its status.
    pub fn dropStatus(self: *Record) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.status_unwanted = true;
        self.condition.broadcast();
    }

    /// Whether the leader, running or not yet reaped, still has its id and recorded start time.
    pub fn leaderRuns(self: *const Record, leader: std.posix.pid_t) bool {
        return self.leader_created != 0 and keeper_posix.processStart(@intCast(leader)) == self.leader_created;
    }

    /// The terminal leaves this Host: the wait for its leader's end returns null.
    pub fn stop(self: *Record) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.stopped = true;
        self.condition.broadcast();
        if (self.stop_signal) |descriptor| _ = posix_compat.write(descriptor, &.{1}) catch {};
    }

    /// The wait thread: the leader's exit, from its parent when a Keeper parents it or it is not
    /// this Host's child, and otherwise from the kernel. Null once the terminal leaves this Host.
    pub fn awaitLeader(self: *Record, leader: std.posix.pid_t, adopted: bool) !?ExitResult {
        if (adopted or self.isParented()) return self.awaitExit(leader);
        return self.awaitChildExit(leader);
    }

    /// The wait thread: the exit of a leader this Host forked, as the kernel reports it without
    /// reaping it, or null once the terminal leaves this Host, which `stop` tells the wait through
    /// a pipe it watches beside the leader.
    fn awaitChildExit(self: *Record, leader: std.posix.pid_t) !?ExitResult {
        const pipe = try posix_compat.pipe2(.{ .CLOEXEC = true });
        defer posix_compat.close(pipe[0]);
        {
            self.mutex.lock();
            defer self.mutex.unlock();
            if (self.stopped) {
                posix_compat.close(pipe[1]);
                return null;
            }
            self.stop_signal = pipe[1];
        }
        defer {
            self.mutex.lock();
            self.stop_signal = null;
            self.mutex.unlock();
            posix_compat.close(pipe[1]);
        }
        var kind: c_int = 0;
        var value: u32 = 0;
        const failure = orchbee_observe_process_exit_until_stopped(leader, pipe[0], &kind, &value);
        if (failure == @intFromEnum(std.posix.E.CANCELED)) return null;
        if (failure != 0) return error.ProcessObservationFailed;
        return switch (kind) {
            1 => .{ .exit_code = value },
            2 => .{ .signal = value },
            else => .{ .unknown = value },
        };
    }

    pub fn isParented(self: *Record) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.parent != .none;
    }

    /// The link thread: the parent sent `exited`.
    pub fn exited(self: *Record, status: ExitResult) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.parent != .parented or self.exit != null) return;
        self.exit = status;
        self.condition.broadcast();
    }

    /// The link thread of attachment `serial`: whether the terminal waits for its `reap`.
    pub fn reapRequestedOf(self: *Record, serial: u64) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.parent == .parented and self.parent_serial == serial and self.reap == .requested;
    }

    /// The parent's link: the `reap` was answered, or the Keeper will reap nothing for this Host.
    pub fn reapedBy(self: *Record, serial: u64) void {
        self.settle(serial, .parented);
    }

    /// The parent's link: the holding was released, so the Keeper reaps the leader once it ends.
    pub fn releasedBy(self: *Record, serial: u64) void {
        self.settle(serial, .released);
    }

    /// The parent's link ended or failed.
    pub fn lostBy(self: *Record, serial: u64) void {
        self.settle(serial, .lost);
    }

    fn settle(self: *Record, serial: u64, parent: Parent) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.parent != .parented or self.parent_serial != serial) return;
        self.parent = parent;
        if (self.reap == .requested) self.reap = .done;
        self.condition.broadcast();
    }

    /// The wait thread: the parented leader's exit, once the parent sent it. A leader no link
    /// parents, such as a recovered one its Host forked, is watched by its start time and ends with
    /// an unknown status, at once unless a failed link's Keeper keeps it with its status. Null once
    /// the terminal leaves this Host.
    pub fn awaitExit(self: *Record, leader: std.posix.pid_t) ?ExitResult {
        self.mutex.lock();
        defer self.mutex.unlock();
        var patience: u64 = status_patience_ns / end_poll_ns;
        while (true) {
            if (self.stopped) return null;
            if (self.exit) |status| return status;
            const claimed_soon = self.parent == .none and self.claims_parent and !self.status_unwanted;
            if (self.parent == .parented or claimed_soon) {
                self.condition.wait(&self.mutex);
                continue;
            }
            const patient = self.parent == .lost and !self.status_unwanted and patience > 0;
            self.mutex.unlock();
            const waits = switch (self.leaderState(leader)) {
                .running => true,
                .ended => ended: {
                    patience -|= 1;
                    break :ended patient;
                },
                .gone => false,
            };
            if (waits) monotonic.sleep(end_poll_ns);
            self.mutex.lock();
            if (!waits and !self.stopped and self.exit == null and self.parent != .parented) self.exit = .{ .unknown = 0 };
        }
    }

    fn leaderState(self: *const Record, leader: std.posix.pid_t) keeper_posix.ProcessState {
        if (self.leader_created == 0) return .gone;
        return keeper_posix.processState(@intCast(leader), self.leader_created);
    }

    /// The identity release: asks the parent to reap the leader and waits until it did, or until
    /// no link parents it. Nothing is left to reap for a leader whose parent is gone.
    pub fn awaitReap(self: *Record) void {
        self.mutex.lock();
        if (self.parent != .parented or self.reap == .done) return self.mutex.unlock();
        self.reap = .requested;
        self.mutex.unlock();
        self.gate.wakeActive();
        self.mutex.lock();
        defer self.mutex.unlock();
        while (self.parent == .parented and self.reap == .requested) self.condition.wait(&self.mutex);
    }
};
