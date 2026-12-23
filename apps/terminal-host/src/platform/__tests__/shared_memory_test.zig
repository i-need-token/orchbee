const std = @import("std");
const shared_memory = @import("terminal-host-platform").shared_memory;

const Region = shared_memory.Region;

test "a shared memory region keeps what was written after its maker let go of it" {
    const size = 1024 * 1024 + 1;
    var made = try Region.create(size);
    var made_open = true;
    defer if (made_open) made.close();
    try std.testing.expect(made.bytes.len >= size);
    try std.testing.expect(made.back(99_000, 100_000));
    try std.testing.expect(!made.back(0, made.bytes.len + 1));
    const written = "written by the maker";
    @memcpy(made.bytes[99_000..][0..written.len], written);

    // Another process would get the handle; this one opens it through a second mapping.
    const handle = shared_memory.duplicate(made.handle) orelse return error.TestUnexpectedResult;
    var other = Region.open(handle) catch |err| {
        shared_memory.closeHandle(handle);
        return err;
    };
    defer other.close();
    made.close();
    made_open = false;

    try std.testing.expect(other.bytes.len >= size);
    // Backing what the maker backed keeps it, and what it never backed reads as zero.
    try std.testing.expect(other.back(0, size));
    try std.testing.expectEqualStrings(written, other.bytes[99_000..][0..written.len]);
    try std.testing.expectEqual(@as(u8, 0), other.bytes[99_000 + written.len]);
    try std.testing.expect(std.mem.allEqual(u8, other.bytes[200_000..size], 0));
}
