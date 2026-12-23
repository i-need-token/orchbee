//! The Windows process table: one system snapshot for creation times, processor time and private
//! commit, each terminal's Job for membership, and the TCP tables for the ports. A process is opened
//! only once, for its image and command line, with rights every program of the user grants.

const std = @import("std");
const codex_commands = @import("codex_commands.zig");
const query = @import("process_query_windows.zig");
const table = @import("process_table.zig");

const windows = std.os.windows;

const name_units = 64;
const text_units = 4096;
const absent = std.math.maxInt(u32);
const member_limit = 1024;

const RawProcess = extern struct {
    creation_time: u64,
    processor_us: u64,
    memory_bytes: u64,
    pid: u32,
    parent_pid: u32,
    name_length: u32,
    reserved: u32,
    name: [name_units]u16,

    fn identity(self: *const RawProcess) table.Identity {
        return .{ .pid = self.pid, .creation_time = self.creation_time };
    }
};
const RawListener = extern struct {
    pid: u32,
    port: u16,
    family: u16,
    address: [16]u8,
};
const RawText = extern struct {
    image_length: u32,
    command_length: u32,
    image: [text_units]u16,
    command: [text_units]u16,
};
comptime {
    std.debug.assert(@offsetOf(RawProcess, "name") == 40);
    std.debug.assert(@sizeOf(RawProcess) == 168);
    std.debug.assert(@sizeOf(RawListener) == 24);
    std.debug.assert(@sizeOf(RawText) == 16392);
}

extern fn ob_windows_table_processes(scratch: [*]u8, scratch_bytes: u32, needed: *u32, rows: [*]RawProcess, capacity: u32, count: *u32) c_int;
extern fn ob_windows_table_members(job: windows.HANDLE, pids: [*]u32, capacity: u32, count: *u32) c_int;
extern fn ob_windows_table_text(job: ?windows.HANDLE, pid: u32, creation_time: u64, scratch: [*]u8, scratch_bytes: u32, text: *RawText) c_int;
extern fn ob_windows_table_open(pid: u32, creation_time: u64) ?windows.HANDLE;
extern fn ob_windows_table_end(job: ?windows.HANDLE, pid: u32, creation_time: u64) c_int;
extern fn ob_windows_table_listeners(scratch: [*]u8, scratch_bytes: u32, needed: *u32, rows: [*]RawListener, capacity: u32, count: *u32) c_int;
extern fn ob_windows_table_job(job: windows.HANDLE) ?windows.HANDLE;
extern fn ob_windows_table_now() u64;
extern "kernel32" fn GetProcessId(process: windows.HANDLE) callconv(.winapi) u32;

/// The terminal's Job.
pub const Containment = windows.HANDLE;
pub const ends_gracefully = false;
pub const now = ob_windows_table_now;

/// Gives the roster a handle of its own to the terminal's Job.
pub fn hold(process: anytype) ?table.Held {
    const root_pid = GetProcessId(process.process_handle);
    if (root_pid == 0) return null;
    return .{ .root_pid = root_pid, .containment = ob_windows_table_job(process.job_handle) orelse return null };
}

pub fn release(containment: *Containment) void {
    _ = windows.CloseHandle(containment.*);
}

const first_scratch_bytes = 512 * 1024;
const most_scratch_bytes = 64 * 1024 * 1024;

pub const Reader = struct {
    allocator: std.mem.Allocator,
    scratch: []align(16) u8 = &.{},
    rows: []RawProcess = &.{},

    pub fn init(allocator: std.mem.Allocator) Reader {
        return .{ .allocator = allocator };
    }

    pub fn deinit(self: *Reader) void {
        self.allocator.free(self.scratch);
        self.allocator.free(self.rows);
        self.* = undefined;
    }

    pub fn read(self: *Reader, texts: *table.Texts, arena: std.mem.Allocator, roster: *const table.Roster, sample: *table.Sample) !void {
        var reading: Reading = .{ .arena = arena, .live = try self.snapshot() };
        try reading.by_pid.ensureTotalCapacity(arena, @intCast(reading.live.len));
        for (reading.live, 0..) |row, index| reading.by_pid.putAssumeCapacity(row.pid, @intCast(index));

        var codex: codex_commands.Reading = .{};
        for (roster.terminals.items, 0..) |terminal, index| {
            var pids: [member_limit]u32 = undefined;
            var count: u32 = 0;
            if (ob_windows_table_members(terminal.containment, &pids, pids.len, &count) == 0) continue;
            for (pids[0..count]) |pid| {
                const row = &reading.live[reading.by_pid.get(pid) orelse continue];
                if (row.creation_time == 0) continue;
                const text = try texts.of(row.identity(), sample.sequence);
                if (!text.described and !try self.describe(texts, text, terminal.containment, row.identity(), sample.sequence)) continue;
                try reading.list(row, @intCast(index), text);
                if (!runsCodex(row)) continue;
                try self.locate(texts, text, row.identity());
                try codex.note(arena, pid, @intCast(index), text);
            }
        }
        for (reading.live) |*row| {
            if (reading.listed.contains(row.pid) or !runsCodex(row)) continue;
            const text = try texts.of(row.identity(), sample.sequence);
            if (!text.described and !try self.describe(texts, text, null, row.identity(), sample.sequence)) continue;
            try self.locate(texts, text, row.identity());
            try codex.note(arena, row.pid, null, text);
        }
        if (codex.served) try self.listCommands(texts, roster, &reading, &codex, sample.sequence);
        sample.processes = reading.processes.items;

        var listeners: std.ArrayList(table.Listener) = .empty;
        for (try self.sockets(arena)) |socket| {
            const outside = !reading.listed.contains(socket.pid);
            if (outside and !sample.others) continue;
            var listener: table.Listener = .{
                .pid = socket.pid,
                .port = socket.port,
                .family = if (socket.family == 6) .six else .four,
                .address = socket.address,
                .outside = outside,
            };
            if (outside) if (reading.by_pid.get(socket.pid)) |index| {
                const row = &reading.live[index];
                const text = try texts.of(row.identity(), sample.sequence);
                if (!text.described) _ = try self.describe(texts, text, null, row.identity(), sample.sequence);
                listener.image = try imageOf(arena, row, text);
                listener.command = if (text.command) |value| try arena.dupe(u8, value) else null;
            };
            try listeners.append(arena, listener);
        }
        sample.listeners = listeners.items;
    }

    /// Lists what Codex's server runs, which no Job contains, under the terminals of its windows.
    fn listCommands(self: *Reader, texts: *table.Texts, roster: *const table.Roster, reading: *Reading, codex: *codex_commands.Reading, sequence: u64) !void {
        for (reading.live) |*row| {
            const contained = reading.listed.contains(row.pid);
            try codex.see(reading.arena, row.identity(), reading.parentOf(row), contained);
            if (contained) continue;
            const text = try texts.of(row.identity(), sequence);
            if (text.codex != null) continue;
            const process = ob_windows_table_open(row.pid, row.creation_time);
            defer if (process) |handle| {
                _ = windows.CloseHandle(handle);
            };
            text.codex = process != null and query.hasVariable(process.?, codex_commands.variable, self.scratch);
        }
        for (reading.live) |*row| {
            const command = codex.commandOf(texts, row.pid) orelse continue;
            const asked = texts.entries.getPtr(command).?;
            try self.locate(texts, asked, command);
            const place = codex.placeOf(roster, asked);
            if (place != .terminal) continue;
            const text = texts.entries.getPtr(row.identity()).?;
            if (!text.described and !try self.describe(texts, text, null, row.identity(), sequence)) continue;
            try reading.list(row, place.terminal, text);
        }
    }

    /// Reads the folder of a process that has none yet.
    fn locate(self: *Reader, texts: *table.Texts, text: *table.Text, identity: table.Identity) !void {
        if (text.folder != null) return;
        const process = ob_windows_table_open(identity.pid, identity.creation_time) orelse return;
        defer _ = windows.CloseHandle(process);
        text.folder = try query.folder(texts.allocator, process, self.scratch);
    }

    /// Every live process, in rows this reader owns until the next snapshot.
    fn snapshot(self: *Reader) ![]const RawProcess {
        if (self.rows.len == 0) self.rows = try self.allocator.alloc(RawProcess, 1024);
        if (self.scratch.len == 0) try self.grow(first_scratch_bytes);
        while (true) {
            var needed: u32 = 0;
            var count: u32 = 0;
            switch (ob_windows_table_processes(self.scratch.ptr, @intCast(self.scratch.len), &needed, self.rows.ptr, @intCast(self.rows.len), &count)) {
                1 => {},
                2 => {
                    try self.grow(needed);
                    continue;
                },
                else => return error.ProcessTableUnavailable,
            }
            if (count < self.rows.len) return self.rows[0..count];
            if (self.rows.len >= 64 * 1024) return error.ProcessTableUnavailable;
            const larger = try self.allocator.alloc(RawProcess, self.rows.len * 2);
            self.allocator.free(self.rows);
            self.rows = larger;
        }
    }

    fn sockets(self: *Reader, arena: std.mem.Allocator) ![]const RawListener {
        const rows = try arena.alloc(RawListener, table.max_listeners);
        while (true) {
            var needed: u32 = 0;
            var count: u32 = 0;
            switch (ob_windows_table_listeners(self.scratch.ptr, @intCast(self.scratch.len), &needed, rows.ptr, @intCast(rows.len), &count)) {
                1 => return rows[0..count],
                2 => try self.grow(needed),
                else => return error.ProcessTableUnavailable,
            }
        }
    }

    fn grow(self: *Reader, bytes: usize) !void {
        if (bytes > most_scratch_bytes) return error.ProcessTableUnavailable;
        const larger = try self.allocator.alignedAlloc(u8, .@"16", @max(bytes, self.scratch.len * 2));
        self.allocator.free(self.scratch);
        self.scratch = larger;
    }

    /// Reads the image and command line of a member of `job`, or without one of any process, that no
    /// earlier sample saw, and answers false when it ended or left the Job meanwhile.
    fn describe(self: *Reader, texts: *table.Texts, text: *table.Text, job: ?windows.HANDLE, identity: table.Identity, sequence: u64) !bool {
        var raw: RawText = undefined;
        if (ob_windows_table_text(job, identity.pid, identity.creation_time, self.scratch.ptr, @intCast(self.scratch.len), &raw) != 1) return false;
        const allocator = texts.allocator;
        const image = try table.bounded(allocator, if (raw.image_length == absent) null else try utf8(allocator, raw.image[0..@min(raw.image_length, text_units)]));
        errdefer if (image) |value| allocator.free(value);
        const command = try table.bounded(allocator, if (raw.command_length == absent) null else try utf8(allocator, raw.command[0..@min(raw.command_length, text_units)]));
        texts.describe(text, sequence, image, command);
        return true;
    }
};

/// One reading so far, in the memory of its sample.
const Reading = struct {
    arena: std.mem.Allocator,
    live: []const RawProcess,
    by_pid: std.AutoHashMapUnmanaged(u32, u32) = .empty,
    listed: std.AutoHashMapUnmanaged(u32, void) = .empty,
    processes: std.ArrayList(table.Process) = .empty,

    fn list(self: *Reading, row: *const RawProcess, terminal: u16, text: *const table.Text) !void {
        if (self.processes.items.len == table.max_processes) return;
        try self.listed.put(self.arena, row.pid, {});
        try self.processes.append(self.arena, .{
            .owner = .{ .terminal = terminal },
            .identity = row.identity(),
            .parent_pid = self.parentOf(row),
            .processor_us = row.processor_us,
            .memory_bytes = row.memory_bytes,
            .first_sample = text.first_sample,
            .image = try imageOf(self.arena, row, text),
            .command = if (text.command) |value| try self.arena.dupe(u8, value) else null,
        });
    }

    /// The live parent of `row`. Windows keeps the PID of a parent that ended, which another process
    /// may have taken since; a parent is never younger than its child.
    fn parentOf(self: *const Reading, row: *const RawProcess) ?u32 {
        if (row.parent_pid == 0) return null;
        const parent = self.live[self.by_pid.get(row.parent_pid) orelse return null];
        return if (parent.creation_time <= row.creation_time) row.parent_pid else null;
    }
};

/// The program file of `row`. Another user's program withholds it; the snapshot names it still.
fn imageOf(arena: std.mem.Allocator, row: *const RawProcess, text: *const table.Text) !?[]const u8 {
    return if (text.image) |value| try arena.dupe(u8, value) else try utf8(arena, row.name[0..row.name_length]);
}

fn runsCodex(row: *const RawProcess) bool {
    var name: [name_units]u8 = undefined;
    for (row.name[0..row.name_length], name[0..row.name_length]) |unit, *byte| byte.* = std.math.cast(u8, unit) orelse return false;
    return codex_commands.named(name[0..row.name_length]);
}

/// UTF-8 of `units`, or null when they are not UTF-16. A cut inside a surrogate pair drops its half.
fn utf8(allocator: std.mem.Allocator, units: []const u16) error{OutOfMemory}!?[]const u8 {
    var whole = units;
    if (whole.len > 0 and std.unicode.utf16IsHighSurrogate(whole[whole.len - 1])) whole = whole[0 .. whole.len - 1];
    return std.unicode.utf16LeToUtf8Alloc(allocator, whole) catch |err| switch (err) {
        error.OutOfMemory => error.OutOfMemory,
        else => null,
    };
}

pub fn end(_: std.mem.Allocator, claim: table.Claim, identity: table.Identity, _: bool) table.Ended {
    const job: ?windows.HANDLE = switch (claim) {
        .terminal => |containment| containment.*,
        // Nothing leaves a Job, so no process is listed under its environment here.
        .environment => return .foreign,
        .listed => null,
    };
    return switch (ob_windows_table_end(job, identity.pid, identity.creation_time)) {
        0 => .gone,
        1 => .ended,
        2 => .foreign,
        else => .refused,
    };
}

pub fn endMember(process: anytype, allocator: std.mem.Allocator, identity: table.Identity, force_now: bool) table.Ended {
    return end(allocator, .{ .terminal = &process.job_handle }, identity, force_now);
}

pub fn force(_: table.Identity) void {}
