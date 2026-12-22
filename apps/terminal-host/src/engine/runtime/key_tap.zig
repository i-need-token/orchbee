//! One key typed as a press and its release in the terminal's current keyboard
//! encoding, so a release-reporting keyboard mode sees no held key.
const std = @import("std");
const terminal_input = @import("terminal-input");
const terminal_input_encoding = @import("../input_encoding.zig");
const contracts = @import("contracts.zig");
const state = @import("state.zig");

/// A key as a person's keyboard sends it: its W3C code, the text its press
/// types, its modifiers, those of them the text took up, as a capital takes
/// Shift, and the character it types without Shift. Its Alt is the terminal's
/// Alt chord on every platform, as a macOS Option key that acts as Alt sends
/// it.
pub const Stroke = struct {
    name: []const u8,
    text: []const u8 = "",
    modifiers: terminal_input.Modifiers = .{},
    consumed_modifiers: terminal_input.Modifiers = .{},
    unshifted_codepoint: u21 = 0,
};

/// Appends the tap of an unmodified key that types no text and returns how many
/// bytes the press took; zero means this terminal encodes the key as nothing.
/// Caller holds terminal_mutex.
pub fn append(self: *state.State, line: *std.ArrayList(u8), name: []const u8) !usize {
    return appendStroke(self, line, .{ .name = name });
}

/// Appends the tap of `stroke`; its release types no text. Caller holds
/// terminal_mutex.
pub fn appendStroke(self: *state.State, line: *std.ArrayList(u8), stroke: Stroke) !usize {
    const key = try terminal_input_encoding.parseKey(stroke.name);
    var press_bytes: usize = 0;
    for ([_]terminal_input.KeyAction{ .press, .release }) |action| {
        var buffer: [contracts.max_key_encoded_bytes]u8 = undefined;
        const encoded = try terminal_input_encoding.encodeKey(&buffer, &self.terminal, key, .{
            .action = action,
            .composing = false,
            .consumed_modifiers = if (action == .press) stroke.consumed_modifiers else .{},
            .key = stroke.name,
            .modifiers = stroke.modifiers,
            .option_as_alt = true,
            .text = if (action == .press) stroke.text else "",
            .unshifted_codepoint = stroke.unshifted_codepoint,
        });
        if (action == .press) press_bytes = encoded.len;
        try line.appendSlice(self.allocator, encoded);
    }
    return press_bytes;
}
