//! The holdings a Keeper may keep that this Host has no use for: of an ending terminal or an ended
//! program whose release it did not answer, or that an earlier attachment left with it, and of a start
//! it did not answer and may make yet. The link releases them while its Keeper answers; what is left
//! once the link ends goes to the next link to the same Keeper.

const std = @import("std");
const platform = @import("terminal-host-platform");

pub const Left = struct {
    mutex: platform.thread_sync.Mutex = .{},
    // Guarded by `mutex`.
    holdings: std.ArrayList([16]u8) = .empty,

    pub fn deinit(self: *Left, allocator: std.mem.Allocator) void {
        self.holdings.deinit(allocator);
        self.* = undefined;
    }

    /// Makes room for one more; without it the holding stays with the Keeper until this Host ends.
    pub fn reserve(self: *Left, allocator: std.mem.Allocator) bool {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.holdings.ensureUnusedCapacity(allocator, 1) catch return false;
        return true;
    }

    pub fn add(self: *Left, allocator: std.mem.Allocator, holding: [16]u8) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.holdings.append(allocator, holding) catch {};
    }

    pub fn take(self: *Left) ?[16]u8 {
        self.mutex.lock();
        defer self.mutex.unlock();
        return self.holdings.pop();
    }

    pub fn clear(self: *Left) void {
        self.mutex.lock();
        defer self.mutex.unlock();
        self.holdings.clearRetainingCapacity();
    }
};
