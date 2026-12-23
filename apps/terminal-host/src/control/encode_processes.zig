//! The `terminal-processes` capability's answers on `worker-host`. Rows are positional arrays whose
//! first element names their kind:
//!
//! - `["t", terminalId, rootPid]`, one terminal; process rows name it by its place among these;
//! - `["p", owner, pid, parentPid, creationTime, processorMicroseconds, memoryBytes, image, command]`,
//!   where `owner` is a terminal's place, or the terminal identity in the environment of a process
//!   no terminal here contains. A row the reader already has the image and command of ends before
//!   them;
//! - `["l", pid, port, address]`, a TCP port a listed process listens on;
//! - `["o", pid, port, address, image, command]`, one another program does.

const std = @import("std");

/// The most bytes of rows one answer carries, so it fits one record of every carrier on its way.
pub const max_page_bytes = 32 * 1024;
/// More than any single row takes: two texts of 2 KiB whose every byte is escaped, and the numbers.
const max_row_bytes = 26 * 1024;

/// The largest integer every JSON reader holds exactly.
const max_integer: u64 = (1 << 53) - 1;

/// One page of `sample`, a `process_table.Sample`, from its row `offset`; `clock` is the Host's
/// monotonic time of the sample in microseconds. Rows come in the order terminals, processes,
/// listeners.
pub fn page(allocator: std.mem.Allocator, sample: anytype, clock: u64, offset: usize, known: u64) ![]u8 {
    const rows = sample.terminals.len + sample.processes.len + sample.listeners.len;
    const buffer = try allocator.alloc(u8, max_row_bytes);
    defer allocator.free(buffer);
    var body: std.Io.Writer.Allocating = .init(allocator);
    defer body.deinit();
    var at = @min(offset, rows);
    while (at < rows) : (at += 1) {
        var row = std.Io.Writer.fixed(buffer);
        try writeRow(&row, sample, at, known);
        if (body.written().len + row.buffered().len + 1 > max_page_bytes) break;
        if (body.written().len > 0) try body.writer.writeAll(",");
        try body.writer.writeAll(row.buffered());
    }
    var next_text: [20]u8 = undefined;
    const next = if (at < rows) try std.fmt.bufPrint(&next_text, "{d}", .{at}) else "null";
    return std.fmt.allocPrint(
        allocator,
        "{{\"next\":{s},\"rows\":[{s}],\"sample\":{{\"clock\":\"{d}\",\"others\":{},\"sequence\":\"{d}\",\"time\":\"{d}\"}}}}",
        .{ next, body.written(), clock, sample.others, sample.sequence, sample.sampled_at },
    );
}

/// The answer while no sample is finished.
pub const none = "{\"next\":null,\"rows\":[],\"sample\":null}";

fn writeRow(writer: *std.Io.Writer, sample: anytype, index: usize, known: u64) !void {
    if (index < sample.terminals.len) {
        const terminal = sample.terminals[index];
        return writer.print("[\"t\",\"{x}\",{d}]", .{ &terminal.id, terminal.pid });
    }
    const processes_end = sample.terminals.len + sample.processes.len;
    if (index < processes_end) {
        const process = sample.processes[index - sample.terminals.len];
        switch (process.owner) {
            .terminal => |place| try writer.print("[\"p\",{d},", .{place}),
            .environment => |environment| {
                try writer.writeAll("[\"p\",");
                try text(writer, if (std.unicode.utf8ValidateSlice(&environment)) &environment else null);
                try writer.writeAll(",");
            },
        }
        try writer.print("{d},", .{process.identity.pid});
        try std.json.Stringify.value(process.parent_pid, .{}, writer);
        try writer.print(",\"{d}\",{d},{d}", .{
            process.identity.creation_time,
            @min(process.processor_us, max_integer),
            @min(process.memory_bytes, max_integer),
        });
        if (process.first_sample > known) {
            try writer.writeAll(",");
            try text(writer, process.image);
            try writer.writeAll(",");
            try text(writer, process.command);
        }
        return writer.writeAll("]");
    }
    const listener = sample.listeners[index - processes_end];
    try writer.print("[\"{s}\",", .{if (listener.outside) "o" else "l"});
    try std.json.Stringify.value(listener.pid, .{}, writer);
    try writer.print(",{d},\"", .{listener.port});
    if (listener.family == .four) {
        try writer.print("{d}.{d}.{d}.{d}", .{ listener.address[0], listener.address[1], listener.address[2], listener.address[3] });
    } else for (0..8) |group| {
        if (group > 0) try writer.writeAll(":");
        try writer.print("{x}", .{std.mem.readInt(u16, listener.address[group * 2 ..][0..2], .big)});
    }
    try writer.writeAll("\"");
    if (listener.outside) {
        try writer.writeAll(",");
        try text(writer, listener.image);
        try writer.writeAll(",");
        try text(writer, listener.command);
    }
    try writer.writeAll("]");
}

fn text(writer: *std.Io.Writer, value: ?[]const u8) !void {
    try std.json.Stringify.value(value, .{}, writer);
}

/// `EndProcesses`'s answer: what became of each named process, in the request's order.
pub fn ended(allocator: std.mem.Allocator, outcomes: anytype) ![]u8 {
    var body: std.Io.Writer.Allocating = .init(allocator);
    defer body.deinit();
    try body.writer.writeAll("{\"outcomes\":[");
    for (outcomes, 0..) |outcome, index| {
        if (index > 0) try body.writer.writeAll(",");
        try body.writer.print("\"{s}\"", .{@tagName(outcome)});
    }
    try body.writer.writeAll("]}");
    return body.toOwnedSlice();
}
