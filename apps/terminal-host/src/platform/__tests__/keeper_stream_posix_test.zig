const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");

// Production: a Keeper that stood still held the Host's link thread for as long, because macOS waits
// in a send on a blocking socket whatever its flags say.
test "a frame that its peer does not read ends at the deadline, with and without descriptors" {
    if (builtin.os.tag == .windows) return error.SkipZigTest;
    var ends: [2]std.posix.fd_t = undefined;
    try std.testing.expectEqual(0, std.c.socketpair(std.posix.AF.UNIX, std.posix.SOCK.STREAM, 0, &ends));
    defer platform.posix_compat.close(ends[1]);
    var stream = platform.keeper.native.Stream.init(ends[0]);
    defer stream.deinit();
    // More than any system's socket holds.
    const frame = try std.testing.allocator.alloc(u8, 4 * 1024 * 1024);
    defer std.testing.allocator.free(frame);
    @memset(frame, 0);
    const deadline_ns = 50 * std.time.ns_per_ms;
    try std.testing.expectError(error.WriteTimeout, stream.writeAllWithin(frame, deadline_ns));
    // The socket is full, so the descriptors find no room either.
    try std.testing.expectError(error.WriteTimeout, stream.writeWithDescriptors(frame, &.{ends[1]}, deadline_ns));
}
