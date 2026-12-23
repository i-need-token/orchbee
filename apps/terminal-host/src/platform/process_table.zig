//! The processes of every terminal of this Host and the TCP ports they listen on, read together
//! from one observation of the computer. A `Roster` names each terminal by what contains its
//! processes, so a reader on another thread needs no terminal: on Windows a duplicated Job handle,
//! on macOS and Linux the session its root leads. A program that starts a session of its own leaves
//! that one, as an Agent's background command does; it is listed under the terminal identity its
//! environment inherited, which the reader does not judge. What Codex runs is listed under the
//! terminal of the window that asked for it, as `codex_commands.zig` finds it.
//!
//! A process is named by its PID and creation time, and ending one confirms both and that it still
//! belongs to its owner, so a PID another process took is never ended.

const std = @import("std");
const builtin = @import("builtin");

const native = switch (builtin.os.tag) {
    .windows => @import("process_table_windows.zig"),
    .linux, .macos => @import("process_table_posix.zig"),
    else => @import("process_table_unsupported.zig"),
};

/// Whether this platform reads process tables.
pub const supported = switch (builtin.os.tag) {
    .windows, .linux, .macos => true,
    else => false,
};

/// The value of `ORCHBEE_TERMINAL_ID`, which every program of an Orchbee terminal inherits.
pub const Environment = [32]u8;

/// What contains one terminal's processes.
pub const Containment = native.Containment;

/// What a running terminal gives a `Roster`, which releases it.
pub const Held = struct { root_pid: u32, containment: Containment };

/// What the running terminal process `process` gives a `Roster`; null once it holds no process.
pub const hold = native.hold;

pub const Terminal = struct {
    id: [16]u8,
    root_pid: u32,
    containment: Containment,
};

/// The terminals one reading covers; it owns what each `Containment` holds.
pub const Roster = struct {
    allocator: std.mem.Allocator,
    terminals: std.ArrayList(Terminal) = .empty,

    pub fn deinit(self: *Roster) void {
        for (self.terminals.items) |*terminal| native.release(&terminal.containment);
        self.terminals.deinit(self.allocator);
        self.* = undefined;
    }
};

/// Where a process belongs.
pub const Owner = union(enum) {
    /// The terminal at this index of the sample, which contains the process or whose Codex runs it.
    terminal: u16,
    /// The terminal the process's own environment names; no terminal here contains it.
    environment: Environment,
};

pub const Identity = struct {
    pid: u32,
    /// 100 ns units since 1601.
    creation_time: u64,
};

pub const Process = struct {
    owner: Owner,
    identity: Identity,
    parent_pid: ?u32,
    processor_us: u64,
    memory_bytes: u64,
    /// Every sample since this one listed the process with this image and command.
    first_sample: u64,
    image: ?[]const u8,
    command: ?[]const u8,
};

pub const Listener = struct {
    /// Null when the socket's process cannot be read.
    pid: ?u32,
    port: u16,
    family: enum(u8) { four = 4, six = 6 },
    /// An IPv4 address fills the first four bytes.
    address: [16]u8,
    /// Whether no listed process holds the socket, and then what the program that does runs.
    outside: bool,
    image: ?[]const u8 = null,
    command: ?[]const u8 = null,
};

pub const Root = struct { id: [16]u8, pid: u32 };

/// One finished reading; everything in it lives in its arena.
pub const Sample = struct {
    arena: std.heap.ArenaAllocator,
    sequence: u64,
    /// The computer's wall clock, in 100 ns units since 1601.
    sampled_at: u64,
    /// Whether `listeners` also holds the ports of programs outside the terminals.
    others: bool,
    terminals: []const Root = &.{},
    processes: []const Process = &.{},
    listeners: []const Listener = &.{},

    pub fn deinit(self: *Sample) void {
        self.arena.deinit();
        self.* = undefined;
    }

    /// Whether it lists the process `identity` under the terminal `id`.
    pub fn lists(self: *const Sample, id: [16]u8, identity: Identity) bool {
        for (self.processes) |process| {
            if (process.identity.pid != identity.pid or process.identity.creation_time != identity.creation_time) continue;
            return process.owner == .terminal and std.mem.eql(u8, &self.terminals[process.owner.terminal].id, &id);
        }
        return false;
    }
};

pub const max_processes = 4096;
pub const max_listeners = 4096;

/// The bytes of one image or command line a sample keeps; a longer one ends in an ellipsis.
pub const max_text_bytes = 2048;

/// What a process runs, kept while consecutive samples see the process.
pub const Text = struct {
    image: ?[]const u8 = null,
    command: ?[]const u8 = null,
    environment: ?Environment = null,
    /// The folder it was in, once `codex_commands.zig` needed that.
    folder: ?[]const u8 = null,
    /// Whether its environment names a conversation of Codex, once that was needed.
    codex: ?bool = null,
    /// The terminal it was given to as a command of Codex.
    window: ?[16]u8 = null,
    /// The kernel's name of the program these were read under, which an exec replaces.
    name: [32]u8 = @splat(0),
    /// Whether the environment, and the image and command, were read under `name`, and whether the
    /// process was old enough then that a program it is about to start would show.
    known: bool = false,
    described: bool = false,
    settled: bool = false,
    /// As `Process.first_sample`, up to the sample `listed`; zero while none listed it with these.
    first_sample: u64 = 0,
    listed: u64 = 0,
    seen: u64,

    fn deinit(self: Text, allocator: std.mem.Allocator) void {
        if (self.image) |value| allocator.free(value);
        if (self.command) |value| allocator.free(value);
        if (self.folder) |value| allocator.free(value);
    }
};

pub const Texts = struct {
    allocator: std.mem.Allocator,
    entries: std.AutoHashMapUnmanaged(Identity, Text) = .empty,
    /// The last finished sample.
    finished: u64 = 0,

    pub fn deinit(self: *Texts) void {
        var values = self.entries.valueIterator();
        while (values.next()) |text| text.deinit(self.allocator);
        self.entries.deinit(self.allocator);
        self.* = undefined;
    }

    /// The process's texts, empty when no sample saw it before. Valid until the next call.
    pub fn of(self: *Texts, identity: Identity, sequence: u64) error{OutOfMemory}!*Text {
        const slot = try self.entries.getOrPut(self.allocator, identity);
        if (!slot.found_existing) slot.value_ptr.* = .{ .seen = sequence };
        slot.value_ptr.seen = sequence;
        return slot.value_ptr;
    }

    /// Forgets where the process ran, which another program in it may have changed.
    pub fn moved(self: *Texts, text: *Text) void {
        if (text.folder) |value| self.allocator.free(value);
        text.folder = null;
        text.window = null;
    }

    /// Gives `text` an image and command this owner's allocator holds, or frees them when they are
    /// what it has.
    pub fn describe(self: *Texts, text: *Text, image: ?[]const u8, command: ?[]const u8) void {
        const next: Text = .{ .image = image, .command = command, .seen = 0 };
        text.described = true;
        if (same(text.image, image) and same(text.command, command)) return next.deinit(self.allocator);
        if (text.image) |value| self.allocator.free(value);
        if (text.command) |value| self.allocator.free(value);
        text.image = image;
        text.command = command;
        text.first_sample = 0;
    }

    /// Notes that the sample `sequence` lists the process, and answers its `Process.first_sample`. A
    /// reader forgets a process that a sample leaves out, and none has told it of one that was only
    /// described as a program outside the terminals.
    pub fn list(self: *const Texts, text: *Text, sequence: u64) u64 {
        if (text.first_sample == 0 or text.listed != self.finished) text.first_sample = sequence;
        text.listed = sequence;
        return text.first_sample;
    }

    fn same(left: ?[]const u8, right: ?[]const u8) bool {
        const a = left orelse return right == null;
        return std.mem.eql(u8, a, right orelse return false);
    }

    /// Ends the sample `sequence` and drops the texts of the processes it did not see.
    fn finish(self: *Texts, sequence: u64) void {
        self.finished = sequence;
        while (true) {
            var stale: [64]Identity = undefined;
            var count: usize = 0;
            var entries = self.entries.iterator();
            while (entries.next()) |entry| {
                if (entry.value_ptr.seen == sequence) continue;
                stale[count] = entry.key_ptr.*;
                count += 1;
                if (count == stale.len) break;
            }
            if (count == 0) return;
            for (stale[0..count]) |identity| {
                if (self.entries.fetchRemove(identity)) |removed| removed.value.deinit(self.allocator);
            }
        }
    }
};

/// Takes `text` from `allocator` and gives back at most `max_text_bytes` of it.
pub fn bounded(allocator: std.mem.Allocator, text: ?[]const u8) error{OutOfMemory}!?[]const u8 {
    const whole = text orelse return null;
    if (whole.len <= max_text_bytes) return whole;
    defer allocator.free(whole);
    const ellipsis = "\u{2026}";
    var end_at: usize = max_text_bytes - ellipsis.len;
    while (end_at > 0 and whole[end_at] & 0xc0 == 0x80) end_at -= 1;
    return try std.mem.concat(allocator, u8, &.{ whole[0..end_at], ellipsis });
}

/// Reads tables for one thread, which keeps it between readings.
pub const Reader = struct {
    texts: Texts,
    platform: native.Reader,

    pub fn init(allocator: std.mem.Allocator) Reader {
        return .{ .texts = .{ .allocator = allocator }, .platform = .init(allocator) };
    }

    pub fn deinit(self: *Reader) void {
        self.texts.deinit();
        self.platform.deinit();
        self.* = undefined;
    }

    /// Reads the processes of `roster`'s terminals and their listening ports, and with `others` the
    /// listening ports of every other program this user may see. `sequence` is above every earlier one.
    pub fn read(self: *Reader, allocator: std.mem.Allocator, roster: *const Roster, others: bool, sequence: u64) !Sample {
        var sample: Sample = .{
            .arena = .init(allocator),
            .sequence = sequence,
            .sampled_at = native.now(),
            .others = others,
        };
        errdefer sample.arena.deinit();
        const arena = sample.arena.allocator();
        const roots = try arena.alloc(Root, roster.terminals.items.len);
        for (roots, roster.terminals.items) |*root, terminal| root.* = .{ .id = terminal.id, .pid = terminal.root_pid };
        sample.terminals = roots;
        try self.platform.read(&self.texts, arena, roster, &sample);
        self.texts.finish(sequence);
        return sample;
    }
};

/// What a caller says a process belongs to.
pub const Claim = union(enum) {
    terminal: *const Containment,
    environment: Environment,
    /// The terminal a sample lists it under, as a command of Codex that nothing of the system ties
    /// to that terminal.
    listed,
};

/// What became of one process a caller asked to end.
pub const Ended = enum {
    /// Windows took its termination, or its signal was sent.
    ended,
    /// No process with that PID and creation time lives.
    gone,
    /// It lives but does not belong to the claimed owner.
    foreign,
    /// The system refused.
    refused,
};

/// Ends the process `identity` names when it belongs to `claim`. A POSIX process gets `SIGTERM`,
/// or `SIGKILL` with `force`; Windows has one way to end a process.
pub fn end(allocator: std.mem.Allocator, claim: Claim, identity: Identity, force_now: bool) Ended {
    return native.end(allocator, claim, identity, force_now);
}

/// Ends one process of the running terminal process `process`, as `end` does.
pub const endMember = native.endMember;

/// Whether a process may live on after `end` until `force`.
pub const ends_gracefully = native.ends_gracefully;

/// Forces the end of a process `end` asked to stop, unless it is gone.
pub fn force(identity: Identity) void {
    native.force(identity);
}
