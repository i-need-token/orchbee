//! The wire form of a region-gated input, decoded into the semantic input the
//! runtime checks against the screen.
const std = @import("std");

const terminal_input = @import("terminal-input");
const contract = @import("contract.zig");
const wire = @import("wire.zig");
const DecodedSemanticInput = @import("input.zig").DecodedSemanticInput;

const ProtocolError = contract.ProtocolError;
const Reader = wire.Reader;
const copyIdentifier = wire.copyIdentifier;

/// The fixed 104-byte region gate header: the authority, a key or zero for a
/// paste, how often the key is pressed, zero for a paste, reserved bytes, the
/// process ID, generation, revision, request age and process creation time,
/// then the region's geometry and its SHA-256. A paste's UTF-8 follows; a key
/// has none.
pub const header_bytes = 104;

pub fn validate(bytes: []const u8) ProtocolError!DecodedSemanticInput {
    if (bytes.len < header_bytes) return error.Truncated;
    if (bytes.len > header_bytes + contract.Limits.paste_auto_input_bytes) {
        return error.LimitExceeded;
    }
    var reader = Reader.init(bytes, 0);
    const attachment_id = try copyIdentifier(try reader.readBytes(16));
    const capability_revision = try reader.readInt(u64);
    if (capability_revision == 0) return error.InvalidField;
    const key_code = try reader.readInt(u8);
    const count = try reader.readInt(u8);
    const reserved = try reader.readInt(u16);
    const pid = try reader.readInt(u32);
    const generation = try reader.readInt(u64);
    const revision = try reader.readInt(u64);
    const age_milliseconds = try reader.readInt(u64);
    const creation_time = try reader.readInt(u64);
    const columns = try reader.readInt(u16);
    const rows = try reader.readInt(u16);
    const first_row = try reader.readInt(u16);
    const row_count = try reader.readInt(u16);
    const digest = try reader.readBytes(terminal_input.region_digest_bytes);
    if (reserved != 0) return error.UnknownRequiredFlag;
    if (pid == 0 or creation_time == 0 or generation == 0) return error.InvalidField;
    if (columns == 0 or rows == 0 or row_count == 0 or
        @as(u32, first_row) + row_count > rows) return error.InvalidField;
    const content = bytes[header_bytes..];
    var gate: terminal_input.RegionGatedRequest = .{
        .process = .{ .pid = pid, .creation_time = creation_time },
        .generation = generation,
        .revision = revision,
        .age_milliseconds = age_milliseconds,
        .region = .{
            .columns = columns,
            .rows = rows,
            .first_row = first_row,
            .row_count = row_count,
            .digest = undefined,
        },
    };
    @memcpy(&gate.region.digest, digest);
    const input: terminal_input.RegionGatedKeyInput = if (key_code == 0) paste: {
        try validateRegionPaste(content);
        if (count != 0) return error.InvalidField;
        break :paste .{ .gate = gate, .action = .{ .paste = content } };
    } else key: {
        const key = terminal_input.RegionGatedKey.fromCode(key_code) orelse
            return error.InvalidField;
        if (content.len != 0) return error.LengthMismatch;
        const most: u8 = if (key.repeats()) terminal_input.maximum_region_gated_presses else 1;
        if (count == 0 or count > most) return error.InvalidField;
        break :key .{ .gate = gate, .action = .{ .key = .{ .key = key, .count = count } } };
    };
    return .{
        .attachment_id = attachment_id,
        .capability_revision = capability_revision,
        .input = .{ .region_gated_key = input },
    };
}

/// A region-gated paste is text a person wrote: tabs and line feeds are its
/// only control characters, and the Host types it only as a bracketed paste.
fn validateRegionPaste(content: []const u8) ProtocolError!void {
    if (content.len == 0) return error.InvalidField;
    if (!std.unicode.utf8ValidateSlice(content)) return error.InvalidUtf8;
    for (content) |byte| {
        if ((byte < 0x20 and byte != '\t' and byte != '\n') or byte == 0x7f) return error.InvalidField;
    }
}
