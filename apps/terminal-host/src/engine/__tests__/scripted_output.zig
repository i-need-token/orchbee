//! A scripted platform read for engine tests: the reader reads only the chunks a test hands it,
//! and a pause acts as the platform's does. Beside it, a program that leaves its input unread.
const harness = @import("runtime_harness.zig");
const std = harness.std;
const pty_process = harness.pty_process;
const thread_sync = harness.thread_sync;
const RuntimeTestingHooks = harness.RuntimeTestingHooks;
const TerminalRuntime = harness.TerminalRuntime;
const ReaderParkWait = harness.subject.ReaderParkWait;

/// Stands in for the platform read: it serves the chunks the test pushes and reports a pause as
/// the platform does. A pause stops a read that stops at pauses, and cancels only the read
/// active when it was requested.
pub const ScriptedOutput = struct {
    condition: thread_sync.Condition = .{},
    mutex: thread_sync.Mutex = .{},
    aborted: bool = false,
    chunk: ?[]const u8 = null,
    committed: usize = 0,
    pause_cancel: bool = false,
    pause_standing: bool = false,
    reading: ?pty_process.ReadMode = null,
    stopped: bool = false,
    /// Runs inside the platform pause instead of standing it, then refuses it.
    refuse_pause: ?*const fn (*ScriptedOutput) void = null,
    refuse_resume: bool = false,
    /// The program's input; null leaves the platform's.
    input: ?*ScriptedInput = null,
    runtime: *TerminalRuntime = undefined,
    refusal_park: ?ReaderParkWait = null,

    fn fromContext(context: *anyopaque) *ScriptedOutput {
        return @ptrCast(@alignCast(context));
    }

    fn read(context: *anyopaque, buffer: []u8, mode: pty_process.ReadMode) anyerror!pty_process.Read {
        const self = fromContext(context);
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.pause_standing and mode == .stop_at_pause) return .paused;
        self.reading = mode;
        self.pause_cancel = false;
        self.condition.broadcast();
        defer {
            self.reading = null;
            self.condition.broadcast();
        }
        while (true) {
            if (self.aborted) return .end;
            if (self.chunk) |chunk| {
                std.debug.assert(chunk.len <= buffer.len);
                @memcpy(buffer[0..chunk.len], chunk);
                self.chunk = null;
                return .{ .bytes = chunk.len };
            }
            if (self.pause_cancel) return .paused;
            self.condition.wait(&self.mutex);
        }
    }

    fn pauseRead(context: *anyopaque) anyerror!void {
        const self = fromContext(context);
        if (self.refuse_pause) |refuse| {
            refuse(self);
            return error.InjectedPauseFailure;
        }
        self.mutex.lock();
        defer self.mutex.unlock();
        if (self.pause_standing) return;
        self.pause_standing = true;
        if (self.reading != null) self.pause_cancel = true;
        self.condition.broadcast();
    }

    fn resumeRead(context: *anyopaque) anyerror!void {
        const self = fromContext(context);
        if (self.refuse_resume) return error.InjectedResumeFailure;
        self.mutex.lock();
        defer self.mutex.unlock();
        self.pause_standing = false;
    }

    fn abortRead(context: *anyopaque) anyerror!void {
        const self = fromContext(context);
        self.mutex.lock();
        defer self.mutex.unlock();
        self.aborted = true;
        self.condition.broadcast();
    }

    fn batchFinished(context: *anyopaque, outcome: harness.ReaderBatchOutcome) void {
        const self = fromContext(context);
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(outcome == .committed);
        self.committed += 1;
        self.condition.broadcast();
    }

    fn readerStopped(context: *anyopaque) void {
        const self = fromContext(context);
        self.mutex.lock();
        defer self.mutex.unlock();
        self.stopped = true;
        self.condition.broadcast();
    }

    pub fn hooks(self: *ScriptedOutput) RuntimeTestingHooks {
        return .{
            .abort_read = abortRead,
            .context = self,
            .interrupt_write = if (self.input != null) interruptWrite else null,
            .pause_read = pauseRead,
            .read_pty_pausable = read,
            .reader_batch_finished = batchFinished,
            .reader_stopped = readerStopped,
            .resume_read = resumeRead,
            .write_pty = if (self.input != null) write else null,
        };
    }

    fn write(context: *anyopaque, bytes: []const u8) anyerror!usize {
        return fromContext(context).input.?.write(bytes);
    }

    fn interruptWrite(context: *anyopaque) void {
        fromContext(context).input.?.interrupt();
    }

    /// Hands the reader one chunk and waits until its batch committed.
    pub fn commit(self: *ScriptedOutput, chunk: []const u8) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        std.debug.assert(self.chunk == null);
        const target = self.committed + 1;
        self.chunk = chunk;
        self.condition.broadcast();
        while (self.committed < target) self.condition.wait(&self.mutex);
    }

    /// Waits until the reader reads on through a standing pause.
    pub fn awaitReadThrough(self: *ScriptedOutput) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (self.reading != .through_pause) self.condition.wait(&self.mutex);
    }

    pub fn awaitStopped(self: *ScriptedOutput) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (!self.stopped) self.condition.wait(&self.mutex);
    }
};

/// Stands in for the platform write to a program that reads `room` bytes and no more until
/// `readOn`: a write blocks past them, and an interrupt ends it as it ends a PTY's.
pub const ScriptedInput = struct {
    condition: thread_sync.Condition = .{},
    mutex: thread_sync.Mutex = .{},
    room: usize = std.math.maxInt(usize),
    taken: std.ArrayList(u8) = .empty,
    blocked: bool = false,
    interrupted: bool = false,

    pub fn deinit(self: *ScriptedInput) void {
        self.taken.deinit(std.testing.allocator);
    }

    fn write(self: *ScriptedInput, bytes: []const u8) !usize {
        self.mutex.lock();
        defer self.mutex.unlock();
        // An interrupt that came before the write ends nothing.
        self.interrupted = false;
        defer self.blocked = false;
        var count: usize = 0;
        while (true) {
            const fitting = @min(bytes.len - count, self.room);
            try self.taken.appendSlice(std.testing.allocator, bytes[count..][0..fitting]);
            self.room -= fitting;
            count += fitting;
            self.blocked = count < bytes.len;
            self.condition.broadcast();
            if (!self.blocked) return count;
            if (self.interrupted) return if (count == 0) error.WriteInterrupted else count;
            self.condition.wait(&self.mutex);
        }
    }

    fn interrupt(self: *ScriptedInput) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.interrupted = true;
        self.condition.broadcast();
    }

    /// Waits until the program left a write blocked.
    pub fn awaitBlocked(self: *ScriptedInput) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (!self.blocked) self.condition.wait(&self.mutex);
    }

    /// The program reads everything from here on.
    pub fn readOn(self: *ScriptedInput) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.room = std.math.maxInt(usize) - self.taken.items.len;
        self.condition.broadcast();
    }

    /// Waits until the program read `count` bytes in all, and returns them.
    pub fn awaitTaken(self: *ScriptedInput, count: usize) []const u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        while (self.taken.items.len < count) self.condition.wait(&self.mutex);
        return self.taken.items;
    }
};
