//! Region-gated input types one key of a fixed set, or one bracketed paste,
//! that a person asked for. It is typed only while the rows the sender decided
//! on still show what it read, the process it answers still runs here, and no
//! person has acted since the request began, nor shortly before it.
const std = @import("std");
const builtin = @import("builtin");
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
        .key => |pressed| try encodeKey(self, pressed.key, pressed.count, maximum_bytes),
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

fn encodeKey(
    self: *state.State,
    key: terminal_input.RegionGatedKey,
    count: u8,
    maximum_bytes: usize,
) ![]u8 {
    var line: std.ArrayList(u8) = .empty;
    errdefer line.deinit(self.allocator);
    const pressed = stroke(&key);
    for (0..count) |_| {
        if (try key_tap.appendStroke(self, &line, pressed) == 0) return error.InvalidKey;
    }
    if (builtin.os.tag == .windows and key == .control_slash and std.mem.eql(u8, line.items, "\x1f")) {
        line.clearRetainingCapacity();
        try line.appendSlice(self.allocator, windows_control_slash);
    }
    if (line.items.len > maximum_bytes) return error.InputLimitExceeded;
    return line.toOwnedSlice(self.allocator);
}

/// Ctrl+/ as ConPTY's own key reports, press and release. The byte that stands for it elsewhere
/// reaches a console program as Ctrl+Shift+-. The reports carry the character itself, so a program
/// that goes by it finds the key under every keyboard layout.
const windows_control_slash = "\x1b[191;53;47;1;8;1_\x1b[191;53;47;0;8;1_";

/// Each key exactly as a person's keyboard delivers it to the Host. A
/// character's text is the byte of `key` itself, its ASCII code.
pub fn stroke(key: *const terminal_input.RegionGatedKey) key_tap.Stroke {
    return switch (key.*) {
        .enter => .{ .name = "Enter" },
        .escape => .{ .name = "Escape" },
        .tab => .{ .name = "Tab" },
        .shift_tab => .{ .name = "Tab", .modifiers = .{ .shift = true } },
        .space => .{ .name = "Space", .text = " ", .unshifted_codepoint = ' ' },
        .arrow_up => .{ .name = "ArrowUp" },
        .arrow_down => .{ .name = "ArrowDown" },
        .arrow_left => .{ .name = "ArrowLeft" },
        .arrow_right => .{ .name = "ArrowRight" },
        .backspace => .{ .name = "Backspace" },
        .page_up => .{ .name = "PageUp" },
        .page_down => .{ .name = "PageDown" },
        .control_end => .{ .name = "End", .modifiers = .{ .control = true } },
        .f2 => .{ .name = "F2" },
        .f4 => .{ .name = "F4" },
        .alt_j => chord("j", .{ .alt = true }),
        .alt_m => chord("m", .{ .alt = true }),
        .control_k => chord("k", .{ .control = true }),
        .control_r => chord("r", .{ .control = true }),
        .control_s => chord("s", .{ .control = true }),
        .control_u => chord("u", .{ .control = true }),
        .alt_right_bracket => chord("]", .{ .alt = true }),
        .shift_arrow_left => .{ .name = "ArrowLeft", .modifiers = .{ .shift = true } },
        .control_right_bracket => chord("]", .{ .control = true }),
        .control_a => chord("a", .{ .control = true }),
        .control_b => chord("b", .{ .control = true }),
        .control_c => chord("c", .{ .control = true }),
        .control_n => chord("n", .{ .control = true }),
        .control_p => chord("p", .{ .control = true }),
        .control_slash => chord("/", .{ .control = true }),
        .alt_arrow_left => .{ .name = "ArrowLeft", .modifiers = .{ .alt = true } },
        .shift_arrow_right => .{ .name = "ArrowRight", .modifiers = .{ .shift = true } },
        _ => character(std.mem.asBytes(key)),
    };
}

fn character(text: *const [1]u8) key_tap.Stroke {
    const unshifted: u8 = if (text[0] == '!') '1' else std.ascii.toLower(text[0]);
    const shift: terminal_input.Modifiers = .{ .shift = unshifted != text[0] };
    return .{
        .name = codeName(unshifted),
        .text = text,
        .modifiers = shift,
        .consumed_modifiers = shift,
        .unshifted_codepoint = unshifted,
    };
}

fn chord(text: *const [1]u8, modifiers: terminal_input.Modifiers) key_tap.Stroke {
    return .{
        .name = codeName(text[0]),
        .text = text,
        .modifiers = modifiers,
        .unshifted_codepoint = text[0],
    };
}

/// The W3C code of the key that types an ASCII digit or letter, `[`, `]` or `/`.
fn codeName(value: u8) []const u8 {
    const digits = "Digit0Digit1Digit2Digit3Digit4Digit5Digit6Digit7Digit8Digit9";
    const letters = "KeyAKeyBKeyCKeyDKeyEKeyFKeyGKeyHKeyIKeyJKeyKKeyLKeyMKeyNKeyOKeyPKeyQKeyRKeySKeyTKeyUKeyVKeyWKeyXKeyYKeyZ";
    if (value == '[') return "BracketLeft";
    if (value == ']') return "BracketRight";
    if (value == '/') return "Slash";
    if (std.ascii.isDigit(value)) return digits[@as(usize, value - '0') * 6 ..][0..6];
    return letters[@as(usize, std.ascii.toUpper(value) - 'A') * 4 ..][0..4];
}
