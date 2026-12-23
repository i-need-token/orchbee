//! The macOS and Linux process table. A terminal's processes are the members of the session its root
//! leads, and beside them every process of this user whose environment names an Orchbee terminal,
//! read once for each program a process runs.

const std = @import("std");
const codex_commands = @import("codex_commands.zig");
const table = @import("process_table.zig");
const query = @import("process_query_posix.zig");

const terminal_variable = "ORCHBEE_TERMINAL_ID";

const RawProcess = extern struct {
    start: u64,
    processor_us: u64,
    memory_bytes: u64,
    pid: i32,
    parent_pid: i32,
    session: i32,
    own: u32,
    name: [32]u8,
};
const RawListener = extern struct {
    pid: i32,
    port: u16,
    family: u16,
    address: [16]u8,
};
comptime {
    std.debug.assert(@offsetOf(RawProcess, "name") == 40);
    std.debug.assert(@sizeOf(RawProcess) == 72);
    std.debug.assert(@sizeOf(RawListener) == 24);
}

const gone = 0;
const read_whole = 1;
const more = 2;

extern fn ob_posix_table_pids(pids: [*]i32, capacity: u32, count: *u32) c_int;
extern fn ob_posix_table_process(pid: i32, row: *RawProcess) c_int;
extern fn ob_posix_table_variable(pid: i32, name: [*:0]const u8, out: [*]u8, capacity: u32, scratch: [*]u8, scratch_bytes: usize) u32;
extern fn ob_posix_table_arguments(pid: i32, scratch: [*]u8, scratch_bytes: usize, length: *usize) ?[*]const u8;
extern fn ob_posix_table_scratch_bytes() usize;
extern fn ob_posix_table_listeners(pids: [*]const i32, pid_count: u32, unclaimed: c_int, rows: [*]RawListener, capacity: u32, count: *u32) void;
extern fn ob_posix_table_signal(pid: i32, start: u64, signal_number: c_int) c_int;

/// The session the terminal's root leads.
pub const Containment = struct { session: std.posix.pid_t };
pub const ends_gracefully = true;

/// Null once the leader's identity is released, when its session holds no process.
pub fn hold(process: anytype) ?table.Held {
    const root_pid = std.math.cast(u32, process.child_id) orelse return null;
    if (!process.sessionNamed() or process.identity.isReleased()) return null;
    return .{ .root_pid = root_pid, .containment = .{ .session = process.child_id } };
}

pub fn release(_: *Containment) void {}

pub fn now() u64 {
    var time: std.posix.timespec = undefined;
    if (std.posix.errno(std.posix.system.clock_gettime(.REALTIME, &time)) != .SUCCESS or time.sec < 0) return 0;
    return 116_444_736_000_000_000 + @as(u64, @intCast(time.sec)) * 10_000_000 + @as(u64, @intCast(time.nsec)) / 100;
}

/// How long after its start a process may still replace the program it was forked from.
const settling = 2 * 10_000_000;

/// One process of the computer, with the place of the terminal whose session it is in.
const Seen = struct { row: RawProcess, identity: table.Identity, terminal: ?u16 };

pub const Reader = struct {
    allocator: std.mem.Allocator,
    scratch: []align(16) u8 = &.{},
    pids: []i32 = &.{},

    pub fn init(allocator: std.mem.Allocator) Reader {
        return .{ .allocator = allocator };
    }

    pub fn deinit(self: *Reader) void {
        self.allocator.free(self.scratch);
        self.allocator.free(self.pids);
        self.* = undefined;
    }

    pub fn read(self: *Reader, texts: *table.Texts, arena: std.mem.Allocator, roster: *const table.Roster, sample: *table.Sample) !void {
        if (self.scratch.len == 0)
            self.scratch = try self.allocator.alignedAlloc(u8, .@"16", @max(ob_posix_table_scratch_bytes(), query.argumentScratchBytes()));
        const clock = query.Clock.read() catch return error.ProcessTableUnavailable;
        var sessions: std.AutoHashMapUnmanaged(i32, u16) = .empty;
        for (roster.terminals.items, 0..) |terminal, index| try sessions.put(arena, terminal.containment.session, @intCast(index));

        var seen: std.ArrayList(Seen) = .empty;
        var codex: codex_commands.Reading = .{};
        for (try self.list()) |pid| {
            var row: RawProcess = undefined;
            if (ob_posix_table_process(pid, &row) != read_whole) continue;
            const identity: table.Identity = .{ .pid = @intCast(pid), .creation_time = clock.creationTime(row.start) orelse continue };
            const terminal = sessions.get(row.session);
            try seen.append(arena, .{ .row = row, .identity = identity, .terminal = terminal });
            if (terminal == null and row.own == 0) continue;
            const text = try self.textOf(texts, row, identity, terminal == null, sample);
            if (!codex_commands.named(nameText(&row.name) orelse continue)) continue;
            if (!text.described) try self.describe(texts, text, row, sample.sequence);
            try self.locate(texts, text, row);
            try codex.note(arena, identity.pid, terminal, text);
        }
        if (codex.served) try self.findCommands(texts, arena, seen.items, &codex);

        var processes: std.ArrayList(table.Process) = .empty;
        // The processes whose sockets are asked for, and those of them outside the terminals.
        var holders: std.ArrayList(i32) = .empty;
        var outsiders: std.AutoHashMapUnmanaged(i32, Seen) = .empty;
        for (seen.items) |process| {
            const row = process.row;
            const owner = try self.ownerOf(texts, roster, seen.items, &codex, process);
            if (owner == null or processes.items.len == table.max_processes) {
                if (!sample.others) continue;
                try outsiders.put(arena, row.pid, process);
                if (row.own != 0) try holders.append(arena, row.pid);
                continue;
            }
            const known = texts.entries.getPtr(process.identity).?;
            if (!known.described) try self.describe(texts, known, row, sample.sequence);
            try holders.append(arena, row.pid);
            try processes.append(arena, .{
                .owner = owner.?,
                .identity = process.identity,
                .parent_pid = if (row.parent_pid > 0) @intCast(row.parent_pid) else null,
                .processor_us = row.processor_us,
                .memory_bytes = row.memory_bytes,
                .first_sample = known.first_sample,
                .image = if (known.image) |value| try arena.dupe(u8, value) else null,
                .command = if (known.command) |value| try arena.dupe(u8, value) else null,
            });
        }
        sample.processes = processes.items;

        const sockets = try arena.alloc(RawListener, table.max_listeners);
        var count: u32 = 0;
        ob_posix_table_listeners(holders.items.ptr, @intCast(holders.items.len), @intFromBool(sample.others), sockets.ptr, @intCast(sockets.len), &count);
        const listeners = try arena.alloc(table.Listener, count);
        for (listeners, sockets[0..count]) |*listener, socket| {
            const outsider = outsiders.get(socket.pid);
            listener.* = .{
                .pid = if (socket.pid > 0) @intCast(socket.pid) else null,
                .port = socket.port,
                .family = if (socket.family == 6) .six else .four,
                .address = socket.address,
                .outside = socket.pid <= 0 or outsider != null,
            };
            const holder = outsider orelse continue;
            const text = if (holder.row.own != 0)
                texts.entries.getPtr(holder.identity).?
            else
                try self.textOf(texts, holder.row, holder.identity, true, sample);
            if (!text.described) try self.describe(texts, text, holder.row, sample.sequence);
            listener.image = if (text.image) |value| try arena.dupe(u8, value) else null;
            listener.command = if (text.command) |value| try arena.dupe(u8, value) else null;
        }
        sample.listeners = listeners;
    }

    /// Reads which processes outside the terminals' sessions a conversation of Codex started.
    fn findCommands(self: *Reader, texts: *table.Texts, arena: std.mem.Allocator, seen: []const Seen, codex: *codex_commands.Reading) !void {
        for (seen) |process| {
            const row = process.row;
            try codex.see(arena, process.identity, if (row.parent_pid > 0) @intCast(row.parent_pid) else null, process.terminal != null);
            if (process.terminal != null or row.own == 0) continue;
            const text = texts.entries.getPtr(process.identity).?;
            if (text.codex != null) continue;
            var value: [128]u8 = undefined;
            text.codex = ob_posix_table_variable(row.pid, codex_commands.variable, &value, value.len, self.scratch.ptr, self.scratch.len) > 0;
        }
    }

    /// Where `process` belongs: to the terminal whose session it is in, to that of the window of
    /// Codex that asked for it, or to the one its environment names.
    fn ownerOf(self: *Reader, texts: *table.Texts, roster: *const table.Roster, seen: []const Seen, codex: *const codex_commands.Reading, process: Seen) !?table.Owner {
        if (process.terminal) |at| return .{ .terminal = at };
        if (process.row.own == 0) return null;
        if (codex.commandOf(texts, process.identity.pid)) |command| {
            const text = texts.entries.getPtr(command).?;
            if (text.folder == null) for (seen) |other| {
                if (other.identity.pid == command.pid) try self.locate(texts, text, other.row);
            };
            switch (codex.placeOf(roster, text)) {
                .terminal => |at| return .{ .terminal = at },
                .outside => return null,
                .unknown => {},
            }
        }
        return if (texts.entries.getPtr(process.identity).?.environment) |value| .{ .environment = value } else null;
    }

    /// Reads the folder of a process that has none yet.
    fn locate(self: *Reader, texts: *table.Texts, text: *table.Text, row: RawProcess) !void {
        if (text.folder == null) text.folder = try query.folder(texts.allocator, row.session, row.pid, row.start, self.scratch);
    }

    fn list(self: *Reader) ![]const i32 {
        if (self.pids.len == 0) self.pids = try self.allocator.alloc(i32, 4096);
        while (true) {
            var count: u32 = 0;
            switch (ob_posix_table_pids(self.pids.ptr, @intCast(self.pids.len), &count)) {
                read_whole => return self.pids[0..count],
                more => {},
                else => return error.ProcessTableUnavailable,
            }
            if (self.pids.len >= 256 * 1024) return error.ProcessTableUnavailable;
            const larger = try self.allocator.alloc(i32, self.pids.len * 2);
            self.allocator.free(self.pids);
            self.pids = larger;
        }
    }

    /// What is known of the process `row`, with the terminal its environment names when `detached`.
    /// A program that replaced the one it was read under is read again, and so is one read while its
    /// process was too young to have started its own.
    fn textOf(self: *Reader, texts: *table.Texts, row: RawProcess, identity: table.Identity, detached: bool, sample: *const table.Sample) !*table.Text {
        const text = try texts.of(identity, sample.sequence);
        if (text.settled and text.known and std.mem.eql(u8, &text.name, &row.name)) return text;
        text.name = row.name;
        text.known = true;
        text.described = false;
        text.settled = sample.sampled_at >= identity.creation_time +| settling;
        text.environment = null;
        text.codex = null;
        texts.moved(text);
        if (detached and row.own != 0) {
            var value: [@sizeOf(table.Environment) + 1]u8 = undefined;
            const length = ob_posix_table_variable(row.pid, terminal_variable, &value, value.len, self.scratch.ptr, self.scratch.len);
            if (length == @sizeOf(table.Environment)) text.environment = value[0..@sizeOf(table.Environment)].*;
        }
        return text;
    }

    /// Gives a program whose file the system no longer names, as one an update replaced, the kernel's
    /// own name for it, so no row is blank.
    fn describe(self: *Reader, texts: *table.Texts, text: *table.Text, row: RawProcess, sequence: u64) !void {
        const allocator = texts.allocator;
        var program = try query.program(allocator, row.session, row.pid, row.start, self.scratch) orelse
            query.Program{ .image = null, .command_line = null };
        errdefer if (program.command_line) |value| allocator.free(value);
        errdefer if (program.image) |value| allocator.free(value);
        if (program.image == null) if (nameText(&row.name)) |name| {
            program.image = try allocator.dupe(u8, name);
        };
        var length: usize = 0;
        if (program.command_line == null) if (ob_posix_table_arguments(row.pid, self.scratch.ptr, self.scratch.len, &length)) |arguments| {
            program.command_line = try query.commandLine(allocator, arguments[0..length]);
        };
        const image = program.image;
        program.image = null;
        program.image = try table.bounded(allocator, image);
        const command_line = program.command_line;
        program.command_line = null;
        program.command_line = try table.bounded(allocator, command_line);
        texts.describe(text, sequence, program.image, program.command_line);
    }
};

/// The kernel's name in the sample's own memory, or null when it is not text.
fn nameText(name: *const [32]u8) ?[]const u8 {
    const length = std.mem.indexOfScalar(u8, name, 0) orelse name.len;
    return if (length > 0 and std.unicode.utf8ValidateSlice(name[0..length])) name[0..length] else null;
}

/// The process `identity` names, or null once it is gone.
fn find(identity: table.Identity) ?RawProcess {
    const pid = std.math.cast(i32, identity.pid) orelse return null;
    const clock = query.Clock.read() catch return null;
    var row: RawProcess = undefined;
    if (ob_posix_table_process(pid, &row) != read_whole) return null;
    return if (clock.creationTime(row.start) == identity.creation_time) row else null;
}

fn signal(row: RawProcess, number: std.posix.SIG) table.Ended {
    return switch (ob_posix_table_signal(row.pid, row.start, @intCast(@intFromEnum(number)))) {
        read_whole => .ended,
        gone => .gone,
        else => .refused,
    };
}

pub fn end(allocator: std.mem.Allocator, claim: table.Claim, identity: table.Identity, force_now: bool) table.Ended {
    const row = find(identity) orelse return .gone;
    switch (claim) {
        .terminal => |containment| if (row.session != containment.session) return .foreign,
        .environment => |environment| {
            const scratch = allocator.alignedAlloc(u8, .@"16", ob_posix_table_scratch_bytes()) catch return .refused;
            defer allocator.free(scratch);
            var value: [@sizeOf(table.Environment) + 1]u8 = undefined;
            const length = ob_posix_table_variable(row.pid, terminal_variable, &value, value.len, scratch.ptr, scratch.len);
            if (length != environment.len or !std.mem.eql(u8, value[0..environment.len], &environment)) return .foreign;
        },
        .listed => {},
    }
    return signal(row, if (force_now) .KILL else .TERM);
}

/// Judges the member inside the leader's identity fence, so the session cannot name a later one
/// meanwhile.
pub fn endMember(process: anytype, allocator: std.mem.Allocator, identity: table.Identity, force_now: bool) table.Ended {
    const Ender = struct {
        allocator: std.mem.Allocator,
        identity: table.Identity,
        force_now: bool,

        pub fn observe(self: @This(), session: std.posix.pid_t) error{}!table.Ended {
            const containment: Containment = .{ .session = session };
            return end(self.allocator, .{ .terminal = &containment }, self.identity, self.force_now);
        }
    };
    if (!process.sessionNamed()) return .gone;
    const ended = process.identity.observe(table.Ended, process.child_id, Ender{
        .allocator = allocator,
        .identity = identity,
        .force_now = force_now,
    }) catch |err| switch (err) {};
    return ended orelse .gone;
}

pub fn force(identity: table.Identity) void {
    if (find(identity)) |row| _ = signal(row, .KILL);
}
