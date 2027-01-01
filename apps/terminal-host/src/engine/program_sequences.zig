//! The private sequences a program sends about itself: a bounded scanner that finds complete
//! `ESC ] 7501 ; ... ST|BEL` (Program Status) and `ESC ] 7577 ; ... ST|BEL` (Program Resume)
//! sequences in child output, and the `key=value` grammar both bodies share.
//!
//! The pinned Ghostty discards these unknown OSCs, so the Host recognizes them beside Ghostty's
//! parser with the same VT500 string boundaries: ESC, CAN, and SUB end any OSC, and only a BEL
//! or `ESC \` completes one. `program_status.zig` and `program_resume.zig` read the bodies.
const std = @import("std");

/// The Program Status specification's whole-sequence limit, introducer and two-byte terminator
/// included. Program Resume asks for at least half of it.
pub const max_sequence_bytes = 4096;
const introducer_length = Protocol.status.introducer().len;
const max_body_bytes = max_sequence_bytes - "\x1b]".len - introducer_length - "\x1b\\".len;

const Protocol = enum {
    status,
    program_resume,

    fn introducer(self: Protocol) *const [5]u8 {
        return switch (self) {
            .status => "7501;",
            .program_resume => "7577;",
        };
    }
};

pub const Terminator = enum { bel, st };

pub const Sequence = union(enum) {
    /// Program Status feature detection; the reply mirrors the query's terminator.
    status_query: Terminator,
    /// The pair list of a Program Status report, borrowed from the scanner until its next `scan`.
    status_report: []const u8,
    /// The pair list of a Program Resume report, borrowed the same way.
    resume_report: []const u8,
};

pub const Step = struct {
    /// Bytes consumed by this step; a completed sequence ends at its last terminator byte.
    consumed: usize,
    sequence: ?Sequence = null,
};

/// Byte state that persists across reader batches, owned by one terminal's reader commit.
pub const Scanner = struct {
    phase: Phase = .ground,
    /// The protocol the introducer's digits read so far can still name.
    protocol: Protocol = .status,
    prefix_length: usize = 0,
    body_length: usize = 0,
    /// A control byte, a non-ASCII byte, or a body beyond the bound: drop at the terminator.
    malformed: bool = false,
    body: [max_body_bytes]u8 = undefined,

    const Phase = enum { ground, escape, prefix, body, body_escape, other_osc };

    /// Whether the scanner is outside every sequence, so a reader may stop here.
    pub fn atGround(self: *const Scanner) bool {
        return self.phase == .ground;
    }

    /// Consumes `bytes` up to and including the terminator of the first complete sequence, or all
    /// of them. Always consumes at least one byte of a nonempty input.
    pub fn scan(self: *Scanner, bytes: []const u8) Step {
        var index: usize = 0;
        while (index < bytes.len) {
            if (self.phase == .ground) {
                const escape = std.mem.indexOfScalarPos(u8, bytes, index, 0x1b) orelse break;
                self.phase = .escape;
                index = escape + 1;
                continue;
            }
            if (self.next(bytes[index])) |sequence| {
                return .{ .consumed = index + 1, .sequence = sequence };
            }
            index += 1;
        }
        return .{ .consumed = bytes.len };
    }

    fn next(self: *Scanner, byte: u8) ?Sequence {
        switch (self.phase) {
            .ground => {
                if (byte == 0x1b) self.phase = .escape;
            },
            .escape => self.phase = switch (byte) {
                ']' => blk: {
                    self.prefix_length = 0;
                    break :blk .prefix;
                },
                0x1b => .escape,
                else => .ground,
            },
            .prefix => {
                if (self.endsString(byte)) return null;
                self.protocol = self.introduced(byte) orelse {
                    self.phase = .other_osc;
                    return null;
                };
                self.prefix_length += 1;
                if (self.prefix_length == introducer_length) {
                    self.phase = .body;
                    self.body_length = 0;
                    self.malformed = false;
                }
            },
            .body => switch (byte) {
                0x07 => {
                    self.phase = .ground;
                    return self.complete(.bel);
                },
                0x1b => self.phase = .body_escape,
                0x18, 0x1a => self.phase = .ground,
                else => self.append(byte),
            },
            .body_escape => {
                if (byte == '\\') {
                    self.phase = .ground;
                    return self.complete(.st);
                }
                // ESC alone already ended the OSC without a valid terminator; this byte
                // follows that ESC as Ghostty's parser sees it.
                self.phase = .escape;
                return self.next(byte);
            },
            .other_osc => _ = self.endsString(byte),
        }
        return null;
    }

    /// The protocol whose introducer goes on with `byte` after the digits read so far.
    fn introduced(self: *const Scanner, byte: u8) ?Protocol {
        const read = self.protocol.introducer()[0..self.prefix_length];
        for (std.enums.values(Protocol)) |protocol| {
            const introducer = protocol.introducer();
            if (introducer[self.prefix_length] == byte and
                std.mem.eql(u8, introducer[0..self.prefix_length], read)) return protocol;
        }
        return null;
    }

    /// Applies the VT500 bytes that end any OSC string, reporting whether `byte` was one.
    fn endsString(self: *Scanner, byte: u8) bool {
        switch (byte) {
            0x07, 0x18, 0x1a => self.phase = .ground,
            0x1b => self.phase = .escape,
            else => return false,
        }
        return true;
    }

    fn append(self: *Scanner, byte: u8) void {
        if (byte < 0x20 or byte >= 0x7f or self.body_length == self.body.len) {
            self.malformed = true;
            return;
        }
        self.body[self.body_length] = byte;
        self.body_length += 1;
    }

    fn complete(self: *Scanner, terminator: Terminator) ?Sequence {
        if (self.malformed) return null;
        const body = self.body[0..self.body_length];
        const query = std.mem.eql(u8, body, "?");
        return switch (self.protocol) {
            .status => if (query) .{ .status_query = terminator } else .{ .status_report = body },
            // Program Resume reserves the query without a meaning or a reply.
            .program_resume => if (query) null else .{ .resume_report = body },
        };
    }
};

/// One `key=value` pair of a body; null when it is not one.
pub const Pair = struct {
    key: []const u8,
    value: []const u8,

    pub fn parse(text: []const u8) ?Pair {
        const separator = std.mem.indexOfScalar(u8, text, '=') orelse return null;
        const key = text[0..separator];
        const value = text[separator + 1 ..];
        if (key.len == 0) return null;
        for (key) |byte| if (!std.ascii.isLower(byte)) return null;
        for (value) |byte| if (!isValueByte(byte)) return null;
        return .{ .key = key, .value = value };
    }
};

fn isValueByte(byte: u8) bool {
    return std.ascii.isAlphanumeric(byte) or std.mem.indexOfScalar(u8, "_.,+/=-", byte) != null;
}

/// The text `encoded` holds as base64, decoded into the start of `buffer`: UTF-8 free of control
/// characters. Null when it is anything else or longer than `buffer`. Padding is optional, and the
/// decoded size is checked before decoding.
pub fn decodeText(encoded: []const u8, buffer: []u8) ?[]u8 {
    const decoder = if (encoded.len % 4 == 0)
        std.base64.standard.Decoder
    else
        std.base64.standard_no_pad.Decoder;
    const length = decoder.calcSizeForSlice(encoded) catch return null;
    if (length > buffer.len) return null;
    decoder.decode(buffer[0..length], encoded) catch return null;
    return if (isPlainText(buffer[0..length])) buffer[0..length] else null;
}

/// Whether `text` is UTF-8 without control characters.
pub fn isPlainText(text: []const u8) bool {
    const view = std.unicode.Utf8View.init(text) catch return false;
    var codepoints = view.iterator();
    while (codepoints.nextCodepoint()) |codepoint| {
        if (codepoint < 0x20 or (codepoint >= 0x7f and codepoint < 0xa0)) return false;
    }
    return true;
}
