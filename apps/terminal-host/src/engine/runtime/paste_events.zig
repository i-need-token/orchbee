//! Kitty paste events (DEC mode 5522) and the one rule that answers OSC 5522 clipboard reads.
//!
//! While the program has mode 5522 on, a person's clipboard paste is not typed. The Host holds the
//! paste's content under a fresh one-time password and sends the paste event, which names the
//! content's type and carries the password; the program then reads the content with that
//! password. The Host never reads the system clipboard: it answers only from what a paste handed
//! it.

const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const thread_sync = @import("terminal-host-platform").thread_sync;
const terminal_input = @import("terminal-input");
const input_queue = @import("../input_queue.zig");
const terminal_stream = @import("../terminal_stream.zig");
const clock_ops = @import("clock.zig");
const failure_ops = @import("failure.zig");
const input_admission = @import("input_admission.zig");
const output_ops = @import("output.zig");
const prepared_input = @import("prepared_input.zig");
const state = @import("state.zig");
const terminal_reply = @import("terminal_reply.zig");

const clipboard = ghostty_vt.kitty.clipboard;

/// How long a paste stays readable after the Host prepares its event.
pub const hold_nanoseconds: u64 = 5 * std.time.ns_per_s;
/// The most content one terminal holds across its pastes: the bound of one pasted file.
pub const max_held_bytes: usize = terminal_input.paste_file_max_bytes;
/// The most pastes one terminal holds; the oldest goes first.
pub const max_holds = 4;
/// The type a text paste offers.
pub const text_type = "text/plain";
/// The most reply bytes one queue entry carries: one writer slice.
const entry_bytes = input_queue.writer_slice_bytes;

/// One paste the program may read once: its content, its type and the password its event carried.
pub const Hold = struct {
    password: [clipboard.otp_len]u8,
    /// Static: `text_type` or one of `terminal_input.paste_file_media_types`.
    media_type: []const u8,
    content: []u8,
    prepared_at_nanoseconds: u64,

    pub fn deinit(self: *Hold, allocator: std.mem.Allocator) void {
        allocator.free(self.content);
        self.* = undefined;
    }

    fn fresh(self: *const Hold, now: u64) bool {
        return now >= self.prepared_at_nanoseconds and
            now - self.prepared_at_nanoseconds <= hold_nanoseconds;
    }
};

/// The pastes one terminal holds, oldest first. terminal_mutex guards it.
pub const Holds = struct {
    entries: [max_holds]Hold = undefined,
    count: usize = 0,

    pub fn deinit(self: *Holds, allocator: std.mem.Allocator) void {
        self.clear(allocator);
    }

    pub fn clear(self: *Holds, allocator: std.mem.Allocator) void {
        for (self.entries[0..self.count]) |*hold| hold.deinit(allocator);
        self.count = 0;
    }

    /// Takes `hold`, first dropping stale pastes, then the oldest until it fits.
    fn add(self: *Holds, allocator: std.mem.Allocator, hold: Hold) void {
        std.debug.assert(hold.content.len <= max_held_bytes);
        var index: usize = 0;
        while (index < self.count) {
            if (self.entries[index].fresh(hold.prepared_at_nanoseconds)) {
                index += 1;
            } else {
                self.remove(allocator, index);
            }
        }
        while (self.count == max_holds or self.heldBytes() > max_held_bytes - hold.content.len) {
            self.remove(allocator, 0);
        }
        self.entries[self.count] = hold;
        self.count += 1;
    }

    fn find(self: *const Holds, password: []const u8, now: u64) ?usize {
        if (password.len != clipboard.otp_len) return null;
        for (self.entries[0..self.count], 0..) |*hold, index| {
            if (!hold.fresh(now)) continue;
            if (std.crypto.timing_safe.eql([clipboard.otp_len]u8, password[0..clipboard.otp_len].*, hold.password)) {
                return index;
            }
        }
        return null;
    }

    fn remove(self: *Holds, allocator: std.mem.Allocator, index: usize) void {
        self.entries[index].deinit(allocator);
        std.mem.copyForwards(Hold, self.entries[index .. self.count - 1], self.entries[index + 1 .. self.count]);
        self.count -= 1;
    }

    fn heldBytes(self: *const Holds) usize {
        var total: usize = 0;
        for (self.entries[0..self.count]) |hold| total += hold.content.len;
        return total;
    }
};

/// One OSC 5522 read, as the rule sees it.
pub const Read = struct {
    primary: bool,
    /// The read's password; empty when it carried none, or no name with it.
    password: []const u8,
    /// The data types it asks for, in its order; the listing (`.`) is not among them.
    types: []const []const u8,
};

pub const Answer = union(enum) {
    /// EPERM, with no prompt.
    refuse,
    /// No data: the listing, when asked, of the held paste's types or of none.
    list: ?usize,
    /// The held paste's content for each asked type it offers.
    serve: usize,
};

/// The one rule that answers OSC 5522 reads, the owner's default: a data read is answered only
/// when it carries the password of a paste the person made in this terminal within
/// `hold_nanoseconds`, and only from that paste's own content. Every other data read is refused
/// with EPERM and no prompt. A read that asks for no data, the listing, is always answered: with
/// the types of the paste its password names, or with none. The primary selection holds no paste.
pub fn decide(holds: *const Holds, read: Read, now: ?u64) Answer {
    const held: ?usize = if (read.primary or read.password.len == 0)
        null
    else if (now) |time|
        holds.find(read.password, time)
    else
        null;
    if (read.types.len == 0) return .{ .list = held };
    return if (held) |index| .{ .serve = index } else .refuse;
}

/// The stream hook: takes every OSC 5522 read before Ghostty and answers it by `decide`; every
/// other operation goes on to Ghostty. It runs on the reader with terminal_mutex held.
pub fn readEffect(
    handler: *terminal_stream.Handler,
    value: ghostty_vt.StreamAction.KittyClipboard,
) bool {
    const operation = clipboard.Metadata.operation(value.metadata) orelse return false;
    if (operation != .read) return false;
    answerLocked(output_ops.runtimeFromHostHandler(handler), value);
    return true;
}

/// Answers one read as Ghostty's own read does, apart from where the content comes from: a read
/// with metadata or a type list it cannot decode gets no answer.
fn answerLocked(self: *state.State, value: ghostty_vt.StreamAction.KittyClipboard) void {
    var arena: std.heap.ArenaAllocator = .init(self.allocator);
    defer arena.deinit();
    const metadata = (clipboard.Metadata.parse(arena.allocator(), value.metadata) catch return) orelse
        return;
    const requested = clipboard.Payload.init(arena.allocator(), value.payload orelse "") catch return;
    if (!requested.isValidUtf8()) return;
    var types: [clipboard.max_read_mimes][]const u8 = undefined;
    var type_count: usize = 0;
    var listing = false;
    var iterator = requested.mimeIterator();
    while (iterator.next()) |media_type| {
        if (std.mem.eql(u8, media_type, clipboard.targets_mime)) {
            listing = true;
        } else if (type_count < types.len) {
            types[type_count] = media_type;
            type_count += 1;
        }
    }
    const read: Read = .{
        .primary = metadata.loc == .primary,
        .password = if (metadata.name.len > 0) metadata.pw else "",
        .types = types[0..type_count],
    };
    const reply: Reply = .{
        .id = metadata.id,
        .primary = read.primary,
        .listing = listing,
        .terminator = value.terminator,
    };
    switch (decide(&self.paste_holds, read, clock_ops.monotonicTimeNanoseconds(self))) {
        .refuse => reply.status(self, .EPERM),
        .list => |held| reply.list(self, if (held) |index| self.paste_holds.entries[index].media_type else null),
        .serve => |index| reply.serve(self, index, read.types),
    }
}

const Reply = struct {
    id: []const u8,
    primary: bool,
    listing: bool,
    terminator: clipboard.Terminator,

    fn status(self: Reply, runtime: *state.State, value: clipboard.Status) void {
        var buffer: [64 + clipboard.max_id_len]u8 = undefined;
        var writer: std.Io.Writer = .fixed(&buffer);
        (clipboard.Response{
            .op = .read,
            .status = value,
            .id = self.id,
            .terminator = self.terminator,
        }).encode(&writer) catch return;
        terminal_reply.enqueueLocked(runtime, writer.buffered());
    }

    fn list(self: Reply, runtime: *state.State, media_type: ?[]const u8) void {
        var packets: Packets = .init(runtime.allocator);
        defer packets.deinit();
        self.begin(&packets, media_type) catch return self.status(runtime, .EIO);
        self.end(&packets) catch return self.status(runtime, .EIO);
        terminal_reply.enqueueLocked(runtime, packets.current.items);
    }

    /// Serves the held paste once, for the asked types it offers, then lets it go.
    fn serve(self: Reply, runtime: *state.State, index: usize, types: []const []const u8) void {
        const hold = &runtime.paste_holds.entries[index];
        var packets: Packets = .init(runtime.allocator);
        defer packets.deinit();
        const offered = for (types) |media_type| {
            if (std.mem.eql(u8, media_type, hold.media_type)) break true;
        } else false;
        self.begin(&packets, hold.media_type) catch return self.status(runtime, .EIO);
        if (offered) {
            var offset: usize = 0;
            while (offset < hold.content.len) {
                const length = @min(hold.content.len - offset, clipboard.read_chunk_size);
                packets.add(.{
                    .op = .read,
                    .status = .DATA,
                    .id = self.id,
                    .mime = hold.media_type,
                    .payload = hold.content[offset..][0..length],
                    .terminator = self.terminator,
                }) catch return self.status(runtime, .EIO);
                offset += length;
            }
        }
        self.end(&packets) catch return self.status(runtime, .EIO);
        if (!offered) return terminal_reply.enqueueLocked(runtime, packets.current.items);
        const entries = packets.take() catch return self.status(runtime, .EIO);
        defer runtime.allocator.free(entries);
        // A paste the writer cannot take yet stays held, so the program may read it again.
        terminal_reply.enqueueBulkLocked(runtime, entries) catch |err| return self.status(runtime, switch (err) {
            error.InputBackpressure => .EBUSY,
            error.InputSequenceExhausted, error.OutOfMemory => .EIO,
        });
        runtime.paste_holds.remove(runtime.allocator, index);
    }

    fn begin(self: Reply, packets: *Packets, media_type: ?[]const u8) !void {
        try packets.add(.{
            .op = .read,
            .status = .OK,
            .primary = self.primary,
            .id = self.id,
            .terminator = self.terminator,
        });
        if (!self.listing) return;
        var listed: [clipboard.max_mime_len + 1]u8 = undefined;
        try packets.add(.{
            .op = .read,
            .status = .DATA,
            .id = self.id,
            .mime = clipboard.targets_mime,
            .payload = if (media_type) |value| std.fmt.bufPrint(&listed, "{s}\n", .{value}) catch unreachable else "",
            .terminator = self.terminator,
        });
    }

    fn end(self: Reply, packets: *Packets) !void {
        try packets.add(.{
            .op = .read,
            .status = .DONE,
            .id = self.id,
            .terminator = self.terminator,
        });
    }
};

/// A reply's packets, gathered into entries of whole packets that each fit one writer slice.
const Packets = struct {
    allocator: std.mem.Allocator,
    entries: std.ArrayList([]u8) = .empty,
    current: std.ArrayList(u8) = .empty,
    scratch: std.Io.Writer.Allocating,

    fn init(allocator: std.mem.Allocator) Packets {
        return .{ .allocator = allocator, .scratch = .init(allocator) };
    }

    fn deinit(self: *Packets) void {
        for (self.entries.items) |entry| self.allocator.free(entry);
        self.entries.deinit(self.allocator);
        self.current.deinit(self.allocator);
        self.scratch.deinit();
    }

    fn add(self: *Packets, response: clipboard.Response) !void {
        self.scratch.clearRetainingCapacity();
        response.encode(&self.scratch.writer) catch return error.OutOfMemory;
        const packet = self.scratch.written();
        if (self.current.items.len != 0 and self.current.items.len + packet.len > entry_bytes) {
            try self.flush();
        }
        try self.current.appendSlice(self.allocator, packet);
    }

    fn flush(self: *Packets) !void {
        try self.entries.ensureUnusedCapacity(self.allocator, 1);
        self.entries.appendAssumeCapacity(try self.current.toOwnedSlice(self.allocator));
    }

    /// Moves every entry out to the caller, who frees the list and hands the entries on.
    fn take(self: *Packets) ![][]u8 {
        if (self.current.items.len != 0) try self.flush();
        return self.entries.toOwnedSlice(self.allocator);
    }
};

/// Prepares the paste event that offers `content` as `media_type`, taking `content`. The hold it
/// answers from goes with the prepared input and joins the terminal's holds at commit. The caller
/// holds terminal_mutex and has seen mode 5522 on.
pub fn prepareEventLocked(
    self: *state.State,
    media_type: []const u8,
    content: []u8,
    maximum_bytes: usize,
) !prepared_input.Internal {
    var owned: ?[]u8 = content;
    defer if (owned) |bytes| self.allocator.free(bytes);
    if (content.len > max_held_bytes) return error.InputLimitExceeded;
    const now = clock_ops.monotonicTimeNanoseconds(self) orelse return error.PasteEventUnavailable;
    const password = clipboard.generateOtp(self.terminal.io()) catch return error.PasteEventUnavailable;
    var event: std.Io.Writer.Allocating = .init(self.allocator);
    defer event.deinit();
    (clipboard.PasteEvent{
        .pw = &password,
        .available = &.{media_type},
    }).encode(&event.writer) catch return error.OutOfMemory;
    var prepared = try input_admission.prepareOwnedInputLocked(
        self,
        try event.toOwnedSlice(),
        maximum_bytes,
    );
    prepared.paste_hold = .{
        .password = password,
        .media_type = media_type,
        .content = content,
        .prepared_at_nanoseconds = now,
    };
    owned = null;
    return prepared;
}

/// Prepares the paste event that offers a person's text paste, copying `content`. The caller holds
/// terminal_mutex and has seen mode 5522 on.
pub fn prepareTextEventLocked(
    self: *state.State,
    content: []const u8,
    maximum_bytes: usize,
) !prepared_input.Internal {
    return prepareEventLocked(self, text_type, try self.allocator.dupe(u8, content), maximum_bytes);
}

/// Prepares a pasted file's event: reads the file the Worker staged before taking any lock, then
/// requires mode 5522 still on.
pub fn prepareFileEvent(
    self: *state.State,
    input: terminal_input.PasteFileInput,
    maximum_bytes: usize,
) !prepared_input.Internal {
    if (self.child_exited.load(.acquire)) return error.TerminalExited;
    const content = std.Io.Dir.cwd().readFileAlloc(
        thread_sync.io(),
        input.path,
        self.allocator,
        .limited(max_held_bytes + 1),
    ) catch |err| return switch (err) {
        error.StreamTooLong => error.InputLimitExceeded,
        error.OutOfMemory => error.OutOfMemory,
        else => error.PasteFileUnreadable,
    };
    var owned: ?[]u8 = content;
    defer if (owned) |bytes| self.allocator.free(bytes);
    if (content.len == 0) return error.EmptyInput;
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    try failure_ops.ensureRuntimeWorkAvailableLocked(self);
    if (!self.terminal.modes.get(.kitty_paste_events)) return error.PasteModeChanged;
    owned = null;
    return prepareEventLocked(self, input.media_type, content, maximum_bytes);
}

/// Makes a committed paste readable. It joins the holds before its event is published, so the
/// program's read never arrives first.
pub fn holdForCommit(self: *state.State, hold: Hold) void {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    self.paste_holds.add(self.allocator, hold);
}

/// Lets go of a hold whose event was not published.
pub fn withdraw(self: *state.State, password: *const [clipboard.otp_len]u8) void {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    for (self.paste_holds.entries[0..self.paste_holds.count], 0..) |hold, index| {
        if (!std.mem.eql(u8, &hold.password, password)) continue;
        self.paste_holds.remove(self.allocator, index);
        return;
    }
}

/// RIS and the reset control forget every held paste, as Ghostty forgets its clipboard grants.
pub fn resetLocked(self: *state.State) void {
    self.paste_holds.clear(self.allocator);
}
