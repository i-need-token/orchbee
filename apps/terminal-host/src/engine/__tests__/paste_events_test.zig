//! Kitty paste events: while the program has mode 5522 on, a clipboard paste goes out as a paste
//! event, and an OSC 5522 read gets the paste's content only with its password and a name, once,
//! within the hold time. Every other data read is refused; a listing is always answered.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const TerminalRuntime = harness.TerminalRuntime;
const RuntimeTestingHooks = harness.RuntimeTestingHooks;
const ReaderBatchOutcome = harness.ReaderBatchOutcome;
const commitReaderBatch = harness.commitReaderBatch;
const thread_sync = harness.thread_sync;
const monotonic = harness.platform_boundary.monotonic;

const second = std.time.ns_per_s;
const allocator = std.testing.allocator;

/// What the writer sent the program: the bytes and the end of each write.
const Received = struct {
    bytes: []u8,
    ends: []usize,

    fn deinit(self: Received) void {
        allocator.free(self.bytes);
        allocator.free(self.ends);
    }
};

/// Keeps every byte the writer sends the program, and the Host's clock.
const Capture = struct {
    mutex: thread_sync.Mutex = .{},
    condition: thread_sync.Condition = .{},
    bytes: std.ArrayList(u8) = .empty,
    ends: std.ArrayList(usize) = .empty,
    now: std.atomic.Value(u64) = .init(1000 * second),

    pub fn hooks(self: *Capture) RuntimeTestingHooks {
        return .{
            .context = self,
            .monotonic_time_nanoseconds = clock,
            .write_pty = write,
        };
    }

    fn write(context: *anyopaque, bytes: []const u8) anyerror!usize {
        const self: *Capture = @ptrCast(@alignCast(context));
        self.mutex.lock();
        defer self.mutex.unlock();
        try self.bytes.appendSlice(allocator, bytes);
        try self.ends.append(allocator, self.bytes.items.len);
        self.condition.broadcast();
        return bytes.len;
    }

    fn clock(context: *anyopaque) u64 {
        const self: *Capture = @ptrCast(@alignCast(context));
        return self.now.load(.acquire);
    }

    /// Waits until `done` holds for what the program received, then takes it.
    fn take(self: *Capture, comptime done: fn ([]const u8, usize) bool, length: usize) !Received {
        self.mutex.lock();
        defer self.mutex.unlock();
        var timer = try monotonic.Timer.start();
        while (!done(self.bytes.items, length)) {
            const elapsed = timer.read();
            if (elapsed >= 10 * second) return error.WriteTimedOut;
            self.condition.timedWait(&self.mutex, 10 * second - elapsed) catch return error.WriteTimedOut;
        }
        const bytes = try self.bytes.toOwnedSlice(allocator);
        errdefer allocator.free(bytes);
        return .{ .bytes = bytes, .ends = try self.ends.toOwnedSlice(allocator) };
    }

    /// Takes one whole reply: one whose last packet is DONE or an error.
    fn takeReply(self: *Capture) !Received {
        return self.take(replyEnded, 0);
    }

    fn expectTyped(self: *Capture, expected: []const u8) !void {
        const received = try self.take(reached, expected.len);
        defer received.deinit();
        try std.testing.expectEqualStrings(expected, received.bytes);
    }

    fn deinit(self: *Capture) void {
        self.bytes.deinit(allocator);
        self.ends.deinit(allocator);
    }
};

fn replyEnded(bytes: []const u8, _: usize) bool {
    if (!std.mem.endsWith(u8, bytes, "\x1b\\")) return false;
    const start = std.mem.lastIndexOf(u8, bytes, "\x1b]") orelse return false;
    const last = bytes[start..];
    return std.mem.indexOf(u8, last, "status=DONE") != null or
        std.mem.indexOf(u8, last, "status=E") != null;
}

fn reached(bytes: []const u8, length: usize) bool {
    return bytes.len >= length;
}

const Fixture = struct {
    probe: harness.GatedPtyProbe(Capture) = .{ .probe = .{} },
    runtime: *TerminalRuntime = undefined,

    fn init(self: *Fixture) !void {
        self.runtime = try harness.createIdleRuntimeWithGeometryAndHooks(80, 24, .{}, self.probe.hooks());
        self.probe.runtime = self.runtime;
        self.probe.reader.wait();
    }

    /// The hooks stay installed until `destroy` joins the reader and the writer.
    fn deinit(self: *Fixture) void {
        self.probe.reader.release();
        self.runtime.destroy();
        self.probe.probe.deinit();
    }

    fn capture(self: *Fixture) *Capture {
        return &self.probe.probe;
    }

    fn output(self: *Fixture, bytes: []const u8) !void {
        try std.testing.expectEqual(ReaderBatchOutcome.committed, commitReaderBatch(self.runtime, bytes));
    }

    fn paste(self: *Fixture, content: []const u8, clipboard: bool) !void {
        var prepared = try self.runtime.prepareSemanticInput(
            .{ .paste_auto = .{ .content = content, .clipboard = clipboard } },
            std.math.maxInt(usize),
        );
        defer prepared.deinit();
        _ = try prepared.commit();
    }

    /// Pastes `content` from the clipboard, checks its paste event and returns the event's password.
    fn pasteEvent(self: *Fixture, content: []const u8) ![]u8 {
        try self.paste(content, true);
        const event = try self.capture().takeReply();
        defer event.deinit();
        const start = (std.mem.indexOf(u8, event.bytes, ":pw=") orelse return error.TestUnexpectedResult) + 4;
        const end = std.mem.indexOfPos(u8, event.bytes, start, "\x1b\\") orelse return error.TestUnexpectedResult;
        const password = try allocator.dupe(u8, event.bytes[start..end]);
        errdefer allocator.free(password);
        const expected = try std.fmt.allocPrint(
            allocator,
            "\x1b]5522;type=read:status=OK:pw={0s}\x1b\\" ++
                "\x1b]5522;type=read:status=DATA:mime=Lg==:pw={0s};dGV4dC9wbGFpbgo=\x1b\\" ++
                "\x1b]5522;type=read:status=DONE:pw={0s}\x1b\\",
            .{password},
        );
        defer allocator.free(expected);
        try std.testing.expectEqualStrings(expected, event.bytes);
        return password;
    }

    fn expectReply(self: *Fixture, request: []const u8, expected: []const u8) !void {
        try self.output(request);
        const reply = try self.capture().takeReply();
        defer reply.deinit();
        try std.testing.expectEqualStrings(expected, reply.bytes);
    }
};

/// A read for text with `password`, with or without a name beside it.
fn textRead(comptime id: []const u8, password: []const u8, name: bool) ![]u8 {
    return std.fmt.allocPrint(
        allocator,
        "\x1b]5522;type=read:id=" ++ id ++ ":pw={s}{s};dGV4dC9wbGFpbg==\x1b\\",
        .{ password, if (name) ":name=dGVzdA==" else "" },
    );
}

test "paste events: a clipboard paste becomes a paste event only while mode 5522 is on, and its password reads it once" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();

    try fixture.paste("one\ntwo", true);
    try fixture.capture().expectTyped("one\rtwo");

    try fixture.output("\x1b[?5522h");
    // A paste that did not come from the clipboard is still typed.
    try fixture.paste("sent", false);
    try fixture.capture().expectTyped("sent");

    const password = try fixture.pasteEvent("line 1\nline 2");
    defer allocator.free(password);

    // A password without a name is no password.
    const nameless = try textRead("a", password, false);
    defer allocator.free(nameless);
    try fixture.expectReply(nameless, "\x1b]5522;type=read:status=EPERM:id=a\x1b\\");

    // A listing needs no password, but only the password lists the paste's type.
    try fixture.expectReply(
        "\x1b]5522;type=read:id=b;Lg==\x1b\\",
        "\x1b]5522;type=read:status=OK:id=b\x1b\\" ++
            "\x1b]5522;type=read:status=DATA:id=b:mime=Lg==\x1b\\" ++
            "\x1b]5522;type=read:status=DONE:id=b\x1b\\",
    );
    const listing = try std.fmt.allocPrint(allocator, "\x1b]5522;type=read:id=c:pw={s}:name=dGVzdA==;Lg==\x1b\\", .{password});
    defer allocator.free(listing);
    try fixture.expectReply(
        listing,
        "\x1b]5522;type=read:status=OK:id=c\x1b\\" ++
            "\x1b]5522;type=read:status=DATA:id=c:mime=Lg==;dGV4dC9wbGFpbgo=\x1b\\" ++
            "\x1b]5522;type=read:status=DONE:id=c\x1b\\",
    );

    // A data read with no password is refused.
    try fixture.expectReply(
        "\x1b]5522;type=read:id=e;aW1hZ2UvcG5n\x1b\\",
        "\x1b]5522;type=read:status=EPERM:id=e\x1b\\",
    );

    const read = try textRead("d", password, true);
    defer allocator.free(read);
    try fixture.expectReply(
        read,
        "\x1b]5522;type=read:status=OK:id=d\x1b\\" ++
            "\x1b]5522;type=read:status=DATA:id=d:mime=dGV4dC9wbGFpbg==;bGluZSAxCmxpbmUgMg==\x1b\\" ++
            "\x1b]5522;type=read:status=DONE:id=d\x1b\\",
    );
    try fixture.expectReply(read, "\x1b]5522;type=read:status=EPERM:id=d\x1b\\");

    try fixture.output("\x1b[?5522l");
    try fixture.paste("three", true);
    try fixture.capture().expectTyped("three");
}

test "paste events: a held paste ends after five seconds and at a full reset" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();
    try fixture.output("\x1b[?5522h");

    const late = try fixture.pasteEvent("late");
    defer allocator.free(late);
    _ = fixture.capture().now.fetchAdd(5 * second + 1, .acq_rel);
    const late_read = try textRead("f", late, true);
    defer allocator.free(late_read);
    try fixture.expectReply(late_read, "\x1b]5522;type=read:status=EPERM:id=f\x1b\\");

    const reset = try fixture.pasteEvent("reset");
    defer allocator.free(reset);
    try fixture.output("\x1bc");
    const reset_read = try textRead("g", reset, true);
    defer allocator.free(reset_read);
    try fixture.expectReply(reset_read, "\x1b]5522;type=read:status=EPERM:id=g\x1b\\");
}

test "paste events: content beyond the bounded reply queue reaches the program whole, and no write splits a packet" {
    var fixture: Fixture = .{};
    try fixture.init();
    defer fixture.deinit();
    try fixture.output("\x1b[?5522h");

    const content = try allocator.alloc(u8, 300 * 1024);
    defer allocator.free(content);
    for (content, 0..) |*byte, index| byte.* = 'a' + @as(u8, @intCast(index % 26));
    const password = try fixture.pasteEvent(content);
    defer allocator.free(password);
    const read = try textRead("h", password, true);
    defer allocator.free(read);
    try fixture.output(read);
    const reply = try fixture.capture().takeReply();
    defer reply.deinit();

    // Client input the writer lets in between two writes can never land inside a packet.
    try std.testing.expect(reply.ends.len > 1);
    for (reply.ends) |end| try std.testing.expectEqualStrings("\x1b\\", reply.bytes[end - 2 .. end]);

    var received: std.ArrayList(u8) = .empty;
    defer received.deinit(allocator);
    const data = "\x1b]5522;type=read:status=DATA:id=h:mime=dGV4dC9wbGFpbg==;";
    var packets = std.mem.splitSequence(u8, reply.bytes[0 .. reply.bytes.len - 2], "\x1b\\");
    while (packets.next()) |packet| {
        if (!std.mem.startsWith(u8, packet, data)) continue;
        const decoder = std.base64.standard.Decoder;
        const length = try decoder.calcSizeForSlice(packet[data.len..]);
        try std.testing.expect(length <= 4096);
        const start = received.items.len;
        try received.resize(allocator, start + length);
        try decoder.decode(received.items[start..], packet[data.len..]);
    }
    try std.testing.expectEqualSlices(u8, content, received.items);
}
