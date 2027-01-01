//! The handover record, generation 1: one terminal's complete state as one Host exports it and
//! another imports it. docs/handover-record.md is the format's reference.
const std = @import("std");
const program_resume = @import("../program_resume.zig");
pub const envelope = @import("envelope.zig");
pub const host_sections = @import("host_sections.zig");
pub const engine_section = @import("engine_section.zig");
pub const screen_pages = @import("screen_pages.zig");
pub const image_section = @import("image_section.zig");
pub const resume_section = @import("resume_section.zig");
pub const unwritten_input = @import("unwritten_input.zig");

pub const generation = envelope.generation;
pub const max_record_bytes = envelope.max_record_bytes;
pub const max_page_memory_bytes = screen_pages.max_page_memory_bytes;
pub const TerminalInputs = host_sections.TerminalInputs;
pub const TerminalFacts = host_sections.TerminalFacts;
pub const ConfigurationFacts = host_sections.ConfigurationFacts;
pub const ConsoleFacts = host_sections.ConsoleFacts;
pub const EngineState = engine_section.EngineState;

pub const Content = struct {
    product_version: []const u8,
    pin: []const u8,
    terminal: TerminalFacts,
    configuration: ConfigurationFacts,
    /// Ghostty's binary snapshot, version 1, with its continuation record empty.
    screen: []const u8,
    engine: EngineState,
    /// Present on Windows.
    console: ?ConsoleFacts,
    /// Each screen's Kitty images; none leaves the section out.
    images: []const image_section.Screen = &.{},
    /// Accepted input a running program left unread, in the queue's order; none leaves the section
    /// out.
    unwritten_input: []const unwritten_input.Entry = &.{},
    /// What the programs of a terminal with a token reported; one without leaves the section out.
    resume_records: program_resume.Records = .{},
};

pub const EncodeError = error{ InvalidRecord, RecordTooLarge } || std.mem.Allocator.Error;

pub fn encode(allocator: std.mem.Allocator, content: Content) EncodeError![]u8 {
    try checkPages(content.screen);
    return encodeSections(allocator, content);
}

/// The bytes `encode` writes for `content` beside its screen section's payload, which an export
/// bounds by what is left of the record's bound.
pub fn bytesBesideScreen(allocator: std.mem.Allocator, content: Content) EncodeError!usize {
    var bare = content;
    bare.screen = "";
    bare.images = &.{};
    const record = try encodeSections(allocator, bare);
    defer allocator.free(record);
    if (content.images.len == 0) return record.len;
    return record.len + envelope.section_header_bytes + image_section.encodedBytes(content.images);
}

fn encodeSections(allocator: std.mem.Allocator, content: Content) EncodeError![]u8 {
    var terminal: std.ArrayList(u8) = .empty;
    defer terminal.deinit(allocator);
    try host_sections.encodeTerminal(.{ .allocator = allocator, .list = &terminal }, content.terminal);
    var configuration: std.ArrayList(u8) = .empty;
    defer configuration.deinit(allocator);
    try host_sections.encodeConfiguration(.{ .allocator = allocator, .list = &configuration }, content.configuration);
    var engine: std.ArrayList(u8) = .empty;
    defer engine.deinit(allocator);
    try engine_section.encode(.{ .allocator = allocator, .list = &engine }, content.engine);
    var console: std.ArrayList(u8) = .empty;
    defer console.deinit(allocator);
    if (content.console) |facts| {
        try host_sections.encodeConsole(.{ .allocator = allocator, .list = &console }, facts);
    }
    var images: std.ArrayList(u8) = .empty;
    defer images.deinit(allocator);
    if (content.images.len != 0) {
        try image_section.encode(.{ .allocator = allocator, .list = &images }, content.images);
    }
    var input: std.ArrayList(u8) = .empty;
    defer input.deinit(allocator);
    if (content.unwritten_input.len != 0) {
        try unwritten_input.encode(.{ .allocator = allocator, .list = &input }, content.unwritten_input);
    }

    var resume_records: std.ArrayList(u8) = .empty;
    defer resume_records.deinit(allocator);
    if (content.resume_records.token != null) {
        try resume_section.encode(.{ .allocator = allocator, .list = &resume_records }, content.resume_records);
    }

    var sections: [9]envelope.Section = undefined;
    var count: usize = 0;
    for ([_]struct { envelope.Tag, []const u8 }{
        .{ .terminal, terminal.items },
        .{ .configuration, configuration.items },
        .{ .screen, content.screen },
        .{ .engine, engine.items },
    }) |entry| {
        sections[count] = .{ .tag = entry[0], .required = true, .payload = entry[1] };
        count += 1;
    }
    if (content.console != null) {
        sections[count] = .{ .tag = .console, .required = true, .payload = console.items };
        count += 1;
    }
    // An import that cannot restore images must refuse them rather than drop them.
    if (content.images.len != 0) {
        sections[count] = .{ .tag = .images, .required = true, .payload = images.items };
        count += 1;
    }
    // An import that cannot write the rest of the input must refuse it rather than lose it.
    if (content.unwritten_input.len != 0) {
        sections[count] = .{ .tag = .input, .required = true, .payload = input.items };
        count += 1;
    }
    // An import that does not know the section keeps the `terminal` section's `other`.
    if (host_sections.launchKindPayload(content.terminal.launch_kind)) |name| {
        sections[count] = .{ .tag = .launch_kind, .required = false, .payload = name };
        count += 1;
    }
    // An import that does not know the section ignores the reports of the terminal's programs.
    if (content.resume_records.token != null) {
        sections[count] = .{ .tag = .program_resume, .required = false, .payload = resume_records.items };
        count += 1;
    }
    return envelope.encode(allocator, .{
        .product_version = content.product_version,
        .pin = content.pin,
    }, sections[0..count]);
}

pub const DecodeError = envelope.DecodeError || std.mem.Allocator.Error || error{
    /// ConPTY signals were queued; H1 moves a terminal only once its signal sender is idle.
    SignalPending,
};

/// Why an import cannot read a record's screen section, judged before Ghostty allocates any of it.
pub const Unreadable = error{
    /// Another Ghostty wrote the snapshot, and Ghostty may change its format without a new version.
    ForeignPin,
    /// The snapshot's framing is malformed or truncated.
    InvalidRecord,
    /// The snapshot's pages would take more memory than a quiesce admits.
    RecordTooLarge,
};

/// A validated record. Its screen, console, image pixels, unwritten input, and resume records
/// borrow the record's bytes; the engine state and the lists live in its own arena.
pub const Decoded = struct {
    arena: std.heap.ArenaAllocator,
    product_version: []const u8,
    terminal: TerminalFacts,
    configuration: ConfigurationFacts,
    /// Ghostty's snapshot as the record carries it. Its pages are read only while
    /// `screen_unreadable` is null, and none of it under a foreign pin.
    screen: []const u8,
    screen_unreadable: ?Unreadable,
    engine: EngineState,
    console: ?ConsoleFacts,
    /// Empty when the record has no image section or `images_unreadable`.
    images: []const image_section.Screen,
    /// Whether the record's image section did not decode.
    images_unreadable: bool,
    /// Empty when the record has no input section.
    unwritten_input: []const unwritten_input.Entry,
    /// Empty, without a token, when the record has no resume section that decodes.
    resume_records: program_resume.Records,

    pub fn deinit(self: *Decoded) void {
        self.arena.deinit();
        self.* = undefined;
    }
};

/// Decodes untrusted bytes. Every refusal leaves nothing allocated. A screen or image section the
/// import cannot read is noted rather than refused: a move drops screen content it cannot restore
/// and fails only when its program cannot move.
pub fn decode(allocator: std.mem.Allocator, bytes: []const u8, expected_pin: []const u8) DecodeError!Decoded {
    const framed = try envelope.decode(bytes);
    const terminal = framed.find(.terminal) orelse return error.InvalidRecord;
    const configuration = framed.find(.configuration) orelse return error.InvalidRecord;
    const screen = framed.find(.screen) orelse return error.InvalidRecord;
    const engine = framed.find(.engine) orelse return error.InvalidRecord;

    var arena: std.heap.ArenaAllocator = .init(allocator);
    errdefer arena.deinit();
    const engine_state = engine_section.decode(arena.allocator(), engine) catch |err| return switch (err) {
        error.InvalidRecord => error.InvalidRecord,
        error.OutOfMemory => error.OutOfMemory,
    };
    if (!engine_state.conpty.empty()) return error.SignalPending;
    var facts = try host_sections.decodeTerminal(terminal);
    if (framed.find(.launch_kind)) |name| facts.launch_kind = host_sections.decodeLaunchKind(name);
    const unwritten: []const unwritten_input.Entry = if (framed.find(.input)) |section|
        try unwritten_input.decode(arena.allocator(), section)
    else
        &.{};
    // Only a running program reads.
    if (unwritten.len != 0 and facts.inputs.lifecycle != .running) return error.InvalidRecord;
    // Decoded before the arena is copied into the result.
    var images_unreadable = false;
    const images: []const image_section.Screen = if (framed.find(.images)) |section|
        image_section.decode(arena.allocator(), section) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            error.InvalidRecord => unreadable: {
                images_unreadable = true;
                break :unreadable &.{};
            },
        }
    else
        &.{};
    return .{
        .arena = arena,
        .product_version = framed.header.product_version,
        .terminal = facts,
        .configuration = try host_sections.decodeConfiguration(configuration),
        .screen = screen,
        .screen_unreadable = unreadable(framed.header.pin, expected_pin, screen),
        .engine = engine_state,
        .console = if (framed.find(.console)) |console| try host_sections.decodeConsole(console) else null,
        .images = images,
        .images_unreadable = images_unreadable,
        .unwritten_input = unwritten,
        .resume_records = if (framed.find(.program_resume)) |section|
            resume_section.decode(section) catch .{}
        else
            .{},
    };
}

/// Why the snapshot `screen` cannot be read: another Ghostty wrote it, or its pages would take more
/// memory than a quiesce admits. The envelope judged every checksum first, so a damaged pin never
/// reads as a foreign one.
fn unreadable(pin: []const u8, expected_pin: []const u8, screen: []const u8) ?Unreadable {
    if (!std.mem.eql(u8, pin, expected_pin)) return error.ForeignPin;
    _ = screen_pages.pageMemory(screen) catch |err| return switch (err) {
        error.InvalidRecord => error.InvalidRecord,
        error.TooLarge => error.RecordTooLarge,
    };
    return null;
}

/// Refuses a screen section whose pages would take more memory than a quiesce admits, before
/// Ghostty allocates any of it.
fn checkPages(screen: []const u8) error{ InvalidRecord, RecordTooLarge }!void {
    _ = screen_pages.pageMemory(screen) catch |err| return switch (err) {
        error.InvalidRecord => error.InvalidRecord,
        error.TooLarge => error.RecordTooLarge,
    };
}
