//! Region-gated input types one key of the fixed table, or one bracketed paste,
//! that a person asked for. It is typed only while the rows the sender decided
//! on still show what it read, the process it answers still runs here, and no
//! person has acted since the request began, nor shortly before it.
const std = @import("std");
const terminal_input = @import("terminal-input");
const terminal_input_encoding = @import("../input_encoding.zig");
const clock = @import("clock.zig");
const state = @import("state.zig");
const failure_ops = @import("failure.zig");
const input_admission_ops = @import("input_admission.zig");
const input_commit_ops = @import("input_commit.zig");
const key_tap = @import("key_tap.zig");
const prepared_input = @import("prepared_input.zig");
const screen_gate = @import("screen_gate.zig");
const screen_gated_key_input = @import("screen_gated_key_input.zig");

/// Checks every gate rule and reserves the encoded key or paste. It never waits
/// and the sender never resends: a refusal means the sender reads the screen
/// again. Publication repeats every rule except the process sample, under the
/// same two locks as the write.
pub fn prepare(
    self: *state.State,
    input: terminal_input.RegionGatedKeyInput,
    maximum_bytes: usize,
) !prepared_input.Internal {
    if (self.child_exited.load(.acquire)) return error.TerminalExited;
    const request = input.gate;
    // A process sample is too slow for terminal_mutex, so it comes first. An
    // unreadable sample refuses like a missing process.
    if (!(screen_gated_key_input.hasProcess(self, request.process, false) catch false)) {
        return error.ScreenAgentGone;
    }
    self.terminal_mutex.lock();
    defer self.terminal_mutex.unlock();
    try failure_ops.ensureRuntimeWorkAvailableLocked(self);
    if (self.child_exited.load(.acquire)) return error.TerminalExited;
    var gate: screen_gate.Gate = .{
        .generation = request.generation,
        .revision = request.revision,
        .since = .{ .asked_nanoseconds = null },
        // A paste is typed only where the program can tell it from typing.
        .requires_bracketed_paste = input.action == .paste,
        .region = .{
            .columns = request.region.columns,
            .rows = request.region.rows,
            .first_row = request.region.first_row,
            .row_count = request.region.row_count,
            .digest = request.region.digest,
        },
    };
    {
        self.input_mutex.lock();
        defer self.input_mutex.unlock();
        // Publication checks this same moment, however long the key waits for it.
        if (clock.monotonicTimeNanoseconds(self)) |now| {
            gate.since.asked_nanoseconds = now -| request.age_milliseconds *| std.time.ns_per_ms;
        }
        try input_commit_ops.checkScreenGateLocked(self, gate, 0);
    }
    const encoded = switch (input.action) {
        .key => |key| try encodeKey(self, key, maximum_bytes),
        .paste => |content| try terminal_input_encoding.encodePaste(
            self.allocator,
            &self.terminal,
            content,
            maximum_bytes,
        ),
    };
    var prepared = try input_admission_ops.prepareOwnedInputLocked(self, encoded, maximum_bytes);
    prepared.screen_gate = gate;
    return prepared;
}

fn encodeKey(self: *state.State, key: terminal_input.RegionGatedKey, maximum_bytes: usize) ![]u8 {
    var line: std.ArrayList(u8) = .empty;
    errdefer line.deinit(self.allocator);
    if (try key_tap.appendStroke(self, &line, stroke(key)) == 0) return error.InvalidKey;
    if (line.items.len > maximum_bytes) return error.InputLimitExceeded;
    return line.toOwnedSlice(self.allocator);
}

/// Each key exactly as a person's keyboard delivers it to the Host.
pub fn stroke(key: terminal_input.RegionGatedKey) key_tap.Stroke {
    return switch (key) {
        .digit_1 => digit("Digit1", "1"),
        .digit_2 => digit("Digit2", "2"),
        .digit_3 => digit("Digit3", "3"),
        .digit_4 => digit("Digit4", "4"),
        .digit_5 => digit("Digit5", "5"),
        .digit_6 => digit("Digit6", "6"),
        .digit_7 => digit("Digit7", "7"),
        .digit_8 => digit("Digit8", "8"),
        .digit_9 => digit("Digit9", "9"),
        .enter => .{ .name = "Enter" },
        .escape => .{ .name = "Escape" },
        .tab => .{ .name = "Tab" },
        .shift_tab => .{ .name = "Tab", .modifiers = .{ .shift = true } },
        .space => .{ .name = "Space", .text = " ", .unshifted_codepoint = ' ' },
        .arrow_up => .{ .name = "ArrowUp" },
        .arrow_down => .{ .name = "ArrowDown" },
        .arrow_left => .{ .name = "ArrowLeft" },
        .arrow_right => .{ .name = "ArrowRight" },
        .alt_m => letter("KeyM", "m", .{ .alt = true }),
        .control_k => letter("KeyK", "k", .{ .control = true }),
        .alt_j => letter("KeyJ", "j", .{ .alt = true }),
        .control_r => letter("KeyR", "r", .{ .control = true }),
        .control_u => letter("KeyU", "u", .{ .control = true }),
    };
}

fn digit(name: []const u8, text: []const u8) key_tap.Stroke {
    return .{ .name = name, .text = text, .unshifted_codepoint = text[0] };
}

fn letter(name: []const u8, text: []const u8, modifiers: terminal_input.Modifiers) key_tap.Stroke {
    return .{ .name = name, .text = text, .modifiers = modifiers, .unshifted_codepoint = text[0] };
}
