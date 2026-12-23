//! A terminal's journal, format `obtj` generation 1: one region of memory from which another Host
//! rebuilds the terminal after its own Host is gone. It holds the terminal's handover record as it
//! was at one moment, the base, and every byte its program wrote since, the log, with the size of
//! each resize at its place in the log. docs/terminal-journal.md is the format's reference; this
//! file is its only writer and reader.
//!
//! The writer publishes each part after its bytes, so a Host that ends at any moment leaves a
//! journal that reads as it was then.
const std = @import("std");
const model = @import("terminal-host-model");
const platform = @import("terminal-host-platform");
const shared_memory = platform.shared_memory;

const Geometry = model.geometry.Geometry;
const Region = shared_memory.Region;
const flate = std.compress.flate;

pub const magic = "OBTJ";
pub const generation: u32 = 1;
/// The output one journal takes before its writer makes the next one.
pub const log_capacity = 1024 * 1024;
const header_bytes = 4096;
const marks_offset = 64;
pub const maximum_marks = (header_bytes - marks_offset) / @sizeOf(Mark);
/// The most bytes a base's record may take inflated.
const maximum_record_bytes = @import("handover/root.zig").max_record_bytes;

/// A resize, after `position` bytes of the log were applied.
pub const Mark = extern struct {
    position: u32,
    columns: u16,
    rows: u16,
    cell_pixel_width: u16,
    cell_pixel_height: u16,

    pub fn geometry(self: Mark) Geometry {
        return .{
            .columns = self.columns,
            .rows = self.rows,
            .cell_pixel_width = self.cell_pixel_width,
            .cell_pixel_height = self.cell_pixel_height,
        };
    }
};

const Header = extern struct {
    magic: [4]u8,
    generation: u32,
    log_offset: u32,
    log_capacity: u32,
    base_offset: u32,
    /// The base as the region holds it, and the record it inflates to.
    base_bytes: u32,
    record_bytes: u32,
    /// Not zero once the base is whole.
    base_ready: std.atomic.Value(u32),
    /// When the base was made, as Unix nanoseconds.
    base_time_ns: u64,
    log_bytes: std.atomic.Value(u32),
    mark_count: std.atomic.Value(u32),
    /// How many Hosts began to rebuild the terminal from this journal and never said they did.
    attempts: std.atomic.Value(u32),
    reserved: u32,
    /// The `uptime` from which output or a resize may be missing in the log; zero while none is.
    cut_at_ns: std.atomic.Value(u64),
};

comptime {
    std.debug.assert(@sizeOf(Header) == marks_offset);
    std.debug.assert(@sizeOf(Mark) == 12);
}

fn headerOf(region: *const Region) *Header {
    return @ptrCast(region.bytes.ptr);
}

fn marksOf(region: *const Region) *[maximum_marks]Mark {
    return @ptrCast(@alignCast(region.bytes[marks_offset..header_bytes]));
}

/// Nanoseconds this computer has been awake since it started, the same for each of its processes.
fn uptime() u64 {
    const now = std.Io.Timestamp.now(platform.thread_sync.io(), .awake).toNanoseconds();
    return @max(std.math.cast(u64, now) orelse 0, 1);
}

/// From now on the terminal does what this journal does not tell, as once another Host runs it.
/// Whoever reads the journal later finds it cut since the first such moment.
pub fn cutNow(region: *const Region) void {
    _ = headerOf(region).cut_at_ns.cmpxchgStrong(0, uptime(), .release, .monotonic);
}

/// A journal being written. Its owner serializes `append` and `mark`; `publish` may run beside them.
pub const Writer = struct {
    region: Region,
    /// How much of the log has memory behind it.
    backed: usize = 0,

    /// A journal whose base will be the record of `record_bytes` that `publish` takes.
    pub fn create(record_bytes: usize) error{SystemResources}!Writer {
        const base_offset = std.mem.alignForward(usize, header_bytes + log_capacity, shared_memory.step_bytes);
        var region = try Region.create(base_offset + record_bytes);
        errdefer region.close();
        if (!region.back(0, header_bytes)) return error.SystemResources;
        const header = headerOf(&region);
        header.magic = magic.*;
        header.generation = generation;
        header.log_offset = header_bytes;
        header.log_capacity = log_capacity;
        header.base_offset = @intCast(base_offset);
        return .{ .region = region };
    }

    /// Adds output the program wrote. Without room or memory for all of it the journal is cut there.
    pub fn append(self: *Writer, bytes: []const u8) void {
        const header = headerOf(&self.region);
        if (header.cut_at_ns.raw != 0 or bytes.len == 0) return;
        const start = header.log_bytes.raw;
        const end = @as(usize, start) + bytes.len;
        if (end > log_capacity) return cutNow(&self.region);
        if (end > self.backed) {
            const wanted = @min(std.mem.alignForward(usize, end, shared_memory.step_bytes), log_capacity);
            if (!self.region.back(header_bytes, header_bytes + wanted)) return cutNow(&self.region);
            self.backed = wanted;
        }
        @memcpy(self.region.bytes[header_bytes + start ..][0..bytes.len], bytes);
        header.log_bytes.store(@intCast(end), .release);
    }

    /// Notes a resize after `position` bytes of the log were applied.
    pub fn mark(self: *Writer, position: u64, geometry: Geometry) void {
        const header = headerOf(&self.region);
        if (header.cut_at_ns.raw != 0) return;
        const count = header.mark_count.raw;
        if (count == maximum_marks) return cutNow(&self.region);
        marksOf(&self.region)[count] = .{
            .position = @intCast(position),
            .columns = geometry.columns,
            .rows = geometry.rows,
            .cell_pixel_width = geometry.cell_pixel_width,
            .cell_pixel_height = geometry.cell_pixel_height,
        };
        header.mark_count.store(count + 1, .release);
    }

    /// Whether the journal nears its end, so its owner should make the next one.
    pub fn filling(self: *const Writer) bool {
        const header = headerOf(&self.region);
        return header.cut_at_ns.raw != 0 or
            header.log_bytes.raw >= log_capacity / 4 * 3 or
            header.mark_count.raw >= maximum_marks / 4 * 3;
    }

    /// Stores `packed_base`, which `pack` made of the record of `record_bytes`; from now on the
    /// journal can be read. False when there is no memory for it.
    pub fn publish(self: *Writer, packed_base: []const u8, record_bytes: usize, time_ns: u64) bool {
        const header = headerOf(&self.region);
        const start: usize = header.base_offset;
        if (!self.region.back(start, start + packed_base.len)) return false;
        @memcpy(self.region.bytes[start..][0..packed_base.len], packed_base);
        header.base_bytes = @intCast(packed_base.len);
        header.record_bytes = @intCast(record_bytes);
        header.base_time_ns = time_ns;
        header.base_ready.store(1, .release);
        return true;
    }

    /// Lets go of the journal, which misses whatever follows.
    pub fn close(self: *Writer) void {
        cutNow(&self.region);
        self.region.close();
        self.* = undefined;
    }
};

/// The record as `publish` stores it, or null once `stopped` answers true. The caller owns the result.
pub fn pack(allocator: std.mem.Allocator, record: []const u8, context: anytype, comptime stopped: fn (@TypeOf(context)) bool) error{OutOfMemory}!?[]u8 {
    const window = try allocator.alloc(u8, flate.max_window_len);
    defer allocator.free(window);
    var out: std.Io.Writer.Allocating = try .initCapacity(allocator, record.len / 8 + 4096);
    defer out.deinit();
    const compress = try allocator.create(flate.Compress);
    defer allocator.destroy(compress);
    compress.* = flate.Compress.init(&out.writer, window, .raw, .fastest) catch return error.OutOfMemory;
    var rest = record;
    while (rest.len != 0) {
        if (stopped(context)) return null;
        const step = @min(rest.len, 256 * 1024);
        compress.writer.writeAll(rest[0..step]) catch return error.OutOfMemory;
        rest = rest[step..];
    }
    compress.finish() catch return error.OutOfMemory;
    // Its region has room for the record as it is; a record that packs into more is stored so.
    if (out.written().len >= record.len) return try allocator.dupe(u8, record);
    return try out.toOwnedSlice();
}

/// Another Host's journal as it was left.
pub const View = struct {
    region: *const Region,
    log: []const u8,
    marks: []const Mark,
    /// How long ago output or a resize may first have followed that the log does not hold; null when
    /// none did.
    cut_for_ns: ?u64,
    base_time_ns: u64,

    /// Checks a region against the format; nothing in it is trusted before.
    pub fn read(region: *const Region) error{InvalidJournal}!View {
        if (region.bytes.len < header_bytes or !region.back(0, header_bytes)) return error.InvalidJournal;
        const header = headerOf(region);
        if (!std.mem.eql(u8, &header.magic, magic) or header.generation != generation or
            header.base_ready.load(.acquire) == 0) return error.InvalidJournal;
        // The writer's part of the header is settled: its Host is gone.
        const cut_at_ns = header.cut_at_ns.load(.acquire);
        const log_bytes: usize = header.log_bytes.load(.acquire);
        const mark_count: usize = header.mark_count.load(.acquire);
        const log_end = std.math.add(usize, header.log_offset, log_bytes) catch return error.InvalidJournal;
        const base_end = std.math.add(usize, header.base_offset, header.base_bytes) catch return error.InvalidJournal;
        if (header.log_offset < header_bytes or log_bytes > header.log_capacity or log_end > region.bytes.len or
            header.base_offset < header_bytes or base_end > region.bytes.len or header.base_bytes == 0 or
            header.record_bytes > maximum_record_bytes or header.base_bytes > header.record_bytes or
            mark_count > maximum_marks) return error.InvalidJournal;
        if (!region.back(header.log_offset, log_end) or !region.back(header.base_offset, base_end)) return error.InvalidJournal;
        const marks = marksOf(region)[0..mark_count];
        var position: u32 = 0;
        for (marks) |mark| {
            if (mark.position < position or mark.position > log_bytes or
                !model.geometry.isValid(mark.geometry())) return error.InvalidJournal;
            position = mark.position;
        }
        return .{
            .region = region,
            .log = region.bytes[header.log_offset..log_end],
            .marks = marks,
            .cut_for_ns = if (cut_at_ns == 0) null else uptime() -| cut_at_ns,
            .base_time_ns = header.base_time_ns,
        };
    }

    /// The base's record. The caller owns it.
    pub fn record(self: View, allocator: std.mem.Allocator) error{ InvalidJournal, OutOfMemory }![]u8 {
        const header = headerOf(self.region);
        const stored = self.region.bytes[header.base_offset..][0..header.base_bytes];
        if (header.base_bytes == header.record_bytes) return allocator.dupe(u8, stored);
        const bytes = try allocator.alloc(u8, header.record_bytes);
        errdefer allocator.free(bytes);
        const window = try allocator.alloc(u8, flate.max_window_len);
        defer allocator.free(window);
        var in: std.Io.Reader = .fixed(stored);
        var inflate: flate.Decompress = .init(&in, .raw, window);
        inflate.reader.readSliceAll(bytes) catch return error.InvalidJournal;
        return bytes;
    }

    /// Counts one attempt to rebuild the terminal and answers how many came before it and never
    /// ended, so what ends a Host while it reads the journal ends no second one.
    pub fn begin(self: View) u32 {
        return headerOf(self.region).attempts.fetchAdd(1, .acq_rel);
    }

    /// The attempts so far did not end this Host.
    pub fn succeeded(self: View) void {
        headerOf(self.region).attempts.store(0, .release);
    }
};
