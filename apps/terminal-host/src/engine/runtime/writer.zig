const std = @import("std");
const target_builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const fatal_record = platform.fatal_record;
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const failure_ops = @import("failure.zig");
const input_commit_ops = @import("input_commit.zig");
const process_io_ops = @import("process_io.zig");

pub fn closeClientInput(self: *state.State) void {
    self.input_mutex.lock();
    self.client_input_closed = true;
    self.input_condition.broadcast();
    self.input_mutex.unlock();
}

pub fn notifyWriterSliceCopied(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.writer_slice_copied) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn notifyWriterWaitingForInput(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.writer_waiting_for_input) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn notifyWriterSliceStarted(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.writer_slice_started) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn notifyWriterSliceRetired(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.writer_slice_retired) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn notifyWriterSliceAccounted(self: *state.State) void {
    if (comptime target_builtin.is_test) {
        if (self.testing_hooks.writer_slice_accounted) |notify| {
            notify(self.testing_hooks.context.?);
        }
    }
}

pub fn startWriterSlice(
    self: *state.State,
    slice: contracts.WriterSlice,
) contracts.WriterSliceStart {
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    if (self.failure_fenced or self.writer_stop) {
        input_commit_ops.clearInputQueueLocked(self);
        return .stopped;
    }
    if (self.mouse_input_epoch_exhausted) return .integrity_failure;
    const outcome = self.input_queue.startWriterSlice(slice, self.mouse_input_epoch);
    if (outcome == .retired) self.input_condition.broadcast();
    // This successful recheck is the write-start linearization point. A
    // later fence may stop the next slice, but this exact bounded platform
    // call is allowed to complete and is accounted once.
    return switch (outcome) {
        .started => .started,
        .retired => .retired,
        .ownership_lost => .ownership_lost,
    };
}

pub fn accountWriterSlice(
    self: *state.State,
    slice: contracts.WriterSlice,
    written: usize,
) bool {
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    const outcome = self.input_queue.accountWriterSlice(slice, written);
    return switch (outcome) {
        .advanced => true,
        .completed => completed: {
            self.input_condition.broadcast();
            break :completed true;
        },
        .ownership_lost => false,
    };
}

pub fn stopWriterAfterOwnershipLoss(self: *state.State) void {
    const won = failure_ops.closeFailureFence(self, .worker_integrity);
    self.input_mutex.lock();
    input_commit_ops.clearInputQueueLocked(self);
    self.input_mutex.unlock();
    if (won) failure_ops.finishFailureFence(self);
}

/// How often a pause interrupts a write again that had not started when it last did.
const interrupt_interval_ns: u64 = 2 * std.time.ns_per_ms;

/// Stops the writer between two writes, also one that a program leaves blocked, and returns whether
/// it stopped within `timeout_ns`. What it has not written stays queued. False, with the writer
/// writing on, where the platform cannot end a blocked write.
pub fn pause(self: *state.State, timeout_ns: u64) bool {
    if (!process_io_ops.writeInterruptible(self)) return false;
    var timer = platform.monotonic.Timer.start() catch return false;
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    if (self.writer_pause == .none) self.writer_pause = .requested;
    self.input_condition.broadcast();
    while (self.writer_pause != .parked) {
        const elapsed = timer.read();
        if (elapsed >= timeout_ns or self.writer_stopped.load(.acquire)) {
            self.writer_pause = .none;
            self.input_condition.broadcast();
            return false;
        }
        process_io_ops.interruptWrite(self);
        self.input_condition.timedWait(&self.input_mutex, @min(interrupt_interval_ns, timeout_ns - elapsed)) catch {};
    }
    return true;
}

/// Lets a paused writer write on from the byte it stopped at.
pub fn writeOn(self: *state.State) void {
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    self.writer_pause = .none;
    self.input_condition.broadcast();
}

/// How long a failed write waits to learn that its program ended: a PTY refuses a write once nobody
/// holds its other end, which on macOS comes a moment before the exit is seen.
const program_end_wait_ns: u64 = std.time.ns_per_s;

/// Whether the program ended before a write that failed, as its exit or the end of its output shows.
/// Nobody is left to read what is queued, so it goes, and the exit settles the terminal, not the write.
fn programEnded(self: *state.State) bool {
    var timer = platform.monotonic.Timer.start() catch return false;
    self.input_mutex.lock();
    defer self.input_mutex.unlock();
    while (!self.child_exited.load(.acquire) and !self.writer_stop and !self.failure_fenced) {
        const elapsed = timer.read();
        if (elapsed >= program_end_wait_ns) return false;
        self.input_condition.timedWait(&self.input_mutex, program_end_wait_ns - elapsed) catch {};
    }
    self.writer_stop = true;
    input_commit_ops.clearInputQueueLocked(self);
    return true;
}

pub fn writerThread(self: *state.State) void {
    fatal_record.markThread(.@"terminal-input");
    defer {
        self.writer_stopped.store(true, .release);
        self.input_mutex.lock();
        self.input_condition.broadcast();
        self.input_mutex.unlock();
    }
    if (!self.startup.await()) return;
    var batch: [contracts.max_pty_write_slice_bytes]u8 = undefined;
    while (true) {
        self.input_mutex.lock();
        while (!self.writer_stop and !self.failure_fenced and
            (self.writer_pause != .none or !self.input_queue.hasWritableEntry()))
        {
            if (self.writer_pause == .requested) {
                self.writer_pause = .parked;
                self.input_condition.broadcast();
            }
            notifyWriterWaitingForInput(self);
            self.input_condition.wait(&self.input_mutex);
        }
        if (self.writer_stop or self.failure_fenced) {
            input_commit_ops.clearInputQueueLocked(self);
            self.input_mutex.unlock();
            return;
        }
        const slice = self.input_queue.copyNextWriterSlice(&batch);
        self.input_mutex.unlock();

        notifyWriterSliceCopied(self);
        switch (startWriterSlice(self, slice)) {
            .started => {},
            .retired => {
                notifyWriterSliceRetired(self);
                continue;
            },
            .stopped => return,
            .integrity_failure => {
                stopWriterAfterOwnershipLoss(self);
                return;
            },
            .ownership_lost => {
                stopWriterAfterOwnershipLoss(self);
                return;
            },
        }
        notifyWriterSliceStarted(self);
        const written = process_io_ops.writePtySlice(self, batch[0..slice.length]) catch |err| {
            // A pause ended the write before it wrote anything.
            if (err == error.WriteInterrupted) continue;
            if (!programEnded(self)) failure_ops.recordWriterFailure(self);
            return;
        };
        if (written == 0 or written > slice.length) {
            failure_ops.recordWriterFailure(self);
            return;
        }
        if (!accountWriterSlice(self, slice, written)) {
            stopWriterAfterOwnershipLoss(self);
            return;
        }
        notifyWriterSliceAccounted(self);
        if (slice.source == .client) {
            _ = self.written_since_sync.fetchAdd(written, .release);
        }
    }
}
