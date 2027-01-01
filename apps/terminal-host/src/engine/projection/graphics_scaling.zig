//! Smaller copies of retained images for a reader whose bytes are bounded. A window of rows carries
//! every image its rows touch, so a few screenshots can hold more than the reader takes; smaller
//! copies keep those rows readable, where refusing them would leave no way past the images.

const std = @import("std");

const capture = @import("graphics_capture.zig");

const Image = capture.Image;
const ImageFormat = capture.ImageFormat;
const ImageReference = capture.ImageReference;
const Placement = capture.Placement;

/// Copies come in eighths of an image's sides, so scrolling past an image meets few of them.
pub const full_scale = 8;

/// A copy is another picture to a client that keeps images by their generation. Ghostty counts
/// generations up from one and never reaches these bits.
const generation_scale_shift = 60;

const Pixel = @Vector(4, f32);

/// The largest scale at which the images together stay within `maximum_bytes`, or null when even the
/// smallest copies do not.
pub fn largestScale(references: []const ImageReference, maximum_bytes: usize) ?u32 {
    var scale: u32 = full_scale;
    while (scale > 0) : (scale -= 1) {
        var bytes: usize = 0;
        for (references) |reference| bytes +|= copyLength(reference, scale);
        if (bytes <= maximum_bytes) return scale;
    }
    return null;
}

pub fn copyLength(reference: ImageReference, scale: u32) usize {
    return @as(usize, scaledSide(reference.width, scale)) *
        scaledSide(reference.height, scale) * channelCount(reference.format);
}

/// Whether the images are the copies that `copyAtScale` would make of these references.
pub fn sameCopies(images: []const Image, references: []const ImageReference, scale: u32) bool {
    if (images.len != references.len) return false;
    for (images, references) |image, reference| {
        if (image.id != reference.id or image.generation != copyGeneration(reference, scale) or
            image.width != scaledSide(reference.width, scale) or
            image.height != scaledSide(reference.height, scale) or
            image.format != reference.format)
        {
            return false;
        }
    }
    return true;
}

/// The caller owns the copy's pixels.
pub fn copyAtScale(
    allocator: std.mem.Allocator,
    reference: ImageReference,
    scale: u32,
) std.mem.Allocator.Error!Image {
    const width = scaledSide(reference.width, scale);
    const height = scaledSide(reference.height, scale);
    const data = try allocator.alloc(u8, copyLength(reference, scale));
    errdefer allocator.free(data);
    if (scale == full_scale) {
        @memcpy(data, reference.data);
    } else {
        const lines = try allocator.alloc(Pixel, @as(usize, width) * 2);
        defer allocator.free(lines);
        switch (reference.format) {
            inline else => |format| resample(
                format,
                reference,
                .{ .data = data, .height = height, .width = width },
                lines[0..width],
                lines[width..],
            ),
        }
    }
    return .{
        .data = data,
        .format = reference.format,
        .generation = copyGeneration(reference, scale),
        .height = height,
        .id = reference.id,
        .width = width,
    };
}

/// Names the same part of the image in the copy's pixels, at least one of them.
pub fn scalePlacement(placement: *Placement, reference: ImageReference, scale: u32) void {
    const horizontal = scaledSpan(
        placement.source_x,
        placement.source_width,
        reference.width,
        scaledSide(reference.width, scale),
    );
    placement.source_x = horizontal.start;
    placement.source_width = horizontal.length;
    const vertical = scaledSpan(
        placement.source_y,
        placement.source_height,
        reference.height,
        scaledSide(reference.height, scale),
    );
    placement.source_y = vertical.start;
    placement.source_height = vertical.length;
}

fn copyGeneration(reference: ImageReference, scale: u32) u64 {
    if (scale == full_scale) return reference.generation;
    return reference.generation | (@as(u64, scale) << generation_scale_shift);
}

fn channelCount(format: ImageFormat) usize {
    return switch (format) {
        .gray => 1,
        .gray_alpha => 2,
        .rgb => 3,
        .rgba => 4,
    };
}

fn scaledSide(side: u32, scale: u32) u32 {
    return @max(1, @as(u32, @intCast(@as(u64, side) * scale / full_scale)));
}

fn scaledSpan(start: u32, length: u32, side: u32, target_side: u32) struct { start: u32, length: u32 } {
    const first: u32 = @intCast(@as(u64, start) * target_side / side);
    const end: u32 = @intCast(((@as(u64, start) + length) * target_side + side - 1) / side);
    return .{ .start = first, .length = @max(1, end - first) };
}

/// Gives every pixel of the target the average of the area it covers. Along each axis a source pixel
/// is as many units long as the target has pixels, and a target pixel as many as the source has, so
/// every shared length is a whole number.
fn resample(
    comptime format: ImageFormat,
    source: ImageReference,
    target: struct { data: []u8, height: u32, width: u32 },
    line: []Pixel,
    sum: []Pixel,
) void {
    const zero: Pixel = @splat(0);
    const channels = comptime channelCount(format);
    const source_stride = @as(usize, source.width) * channels;
    const target_stride = @as(usize, target.width) * channels;
    const area = @as(f32, @floatFromInt(source.width)) * @as(f32, @floatFromInt(source.height));
    @memset(sum, zero);
    var target_row: u32 = 0;
    for (0..source.height) |source_row| {
        averageRow(format, source.data[source_row * source_stride ..][0..source_stride], line);
        const row_start = source_row * target.height;
        const row_end = row_start + target.height;
        while (target_row < target.height) {
            const start = @as(usize, target_row) * source.height;
            const end = start + source.height;
            const shared: Pixel = @splat(@floatFromInt(@min(row_end, end) - @max(row_start, start)));
            for (sum, line) |*total, pixel| total.* += pixel * shared;
            if (end > row_end) break;
            const output = target.data[target_row * target_stride ..][0..target_stride];
            for (sum, 0..) |total, column| {
                store(format, output[column * channels ..][0..channels], total, area);
            }
            @memset(sum, zero);
            target_row += 1;
            if (end == row_end) break;
        }
    }
}

fn averageRow(comptime format: ImageFormat, row: []const u8, line: []Pixel) void {
    const channels = comptime channelCount(format);
    const source_width = row.len / channels;
    var total: Pixel = @splat(0);
    var target_column: usize = 0;
    for (0..source_width) |source_column| {
        const pixel = load(format, row[source_column * channels ..][0..channels]);
        const pixel_start = source_column * line.len;
        const pixel_end = pixel_start + line.len;
        while (target_column < line.len) {
            const start = target_column * source_width;
            const end = start + source_width;
            const shared: Pixel = @splat(@floatFromInt(@min(pixel_end, end) - @max(pixel_start, start)));
            total += pixel * shared;
            if (end > pixel_end) break;
            line[target_column] = total;
            total = @splat(0);
            target_column += 1;
            if (end == pixel_end) break;
        }
    }
}

/// Colors weigh by their opacity, so what a transparent pixel holds does not tint the edge beside it.
fn load(comptime format: ImageFormat, bytes: *const [channelCount(format)]u8) Pixel {
    const opacity: f32 = switch (format) {
        .gray, .rgb => 255,
        .gray_alpha => @floatFromInt(bytes[1]),
        .rgba => @floatFromInt(bytes[3]),
    };
    const color: Pixel = switch (format) {
        .gray, .gray_alpha => .{ @floatFromInt(bytes[0]), 0, 0, 1 },
        .rgb, .rgba => .{
            @floatFromInt(bytes[0]),
            @floatFromInt(bytes[1]),
            @floatFromInt(bytes[2]),
            1,
        },
    };
    return color * @as(Pixel, @splat(opacity));
}

fn store(comptime format: ImageFormat, bytes: *[channelCount(format)]u8, total: Pixel, area: f32) void {
    const opacity = total[3];
    const color = if (opacity > 0) total / @as(Pixel, @splat(opacity)) else @as(Pixel, @splat(0));
    switch (format) {
        .gray => bytes[0] = channel(color[0]),
        .gray_alpha => bytes.* = .{ channel(color[0]), channel(opacity / area) },
        .rgb => bytes.* = .{ channel(color[0]), channel(color[1]), channel(color[2]) },
        .rgba => bytes.* = .{
            channel(color[0]),
            channel(color[1]),
            channel(color[2]),
            channel(opacity / area),
        },
    }
}

fn channel(value: f32) u8 {
    return @intFromFloat(@min(255, @round(value)));
}
