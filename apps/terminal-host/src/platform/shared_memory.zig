//! Memory two processes share by handing each other its handle: a pagefile-backed section on Windows,
//! an anonymous file on Linux, and an unlinked shared memory object on macOS. It has no name, no
//! other process of any user can open it, and it goes away with its last handle and mapping, so what
//! a process wrote survives that process while another one keeps the handle.
//!
//! A region reserves its whole size and takes memory only for the parts `back` was asked for.

const std = @import("std");
const builtin = @import("builtin");
const posix_compat = @import("posix_compat.zig");
const thread_sync = @import("thread_sync.zig");

const os = builtin.os.tag;
const posix = std.posix;
const windows = std.os.windows;

/// What another process is given: a section handle on Windows, a descriptor elsewhere.
pub const Handle = if (os == .windows) windows.HANDLE else posix.fd_t;

/// A region takes memory in steps of this size.
pub const step_bytes = 64 * 1024;

pub const Region = struct {
    handle: Handle,
    /// The whole region, of which only the parts `back` covered may be read or written.
    bytes: []align(std.heap.page_size_min) u8,

    /// A region of at least `size` bytes, all of them zero and none backed yet.
    pub fn create(size: usize) error{SystemResources}!Region {
        const bytes = std.mem.alignForward(usize, size, step_bytes);
        const handle = try createObject(bytes);
        errdefer closeHandle(handle);
        return .{ .handle = handle, .bytes = try map(handle, bytes) };
    }

    /// Maps the region another process made, taking `handle` over; on failure the caller keeps it.
    pub fn open(handle: Handle) error{ InvalidRegion, SystemResources }!Region {
        const size = objectSize(handle) orelse return error.InvalidRegion;
        if (size == 0) return error.InvalidRegion;
        return .{ .handle = handle, .bytes = try map(handle, size) };
    }

    /// Backs the bytes from `start` to `end`, widened to whole steps; what was written there, also by
    /// another process, stays. False when they pass the region's end or the system has no memory
    /// left.
    pub fn back(self: *const Region, start: usize, end: usize) bool {
        if (end > self.bytes.len or start > end) return false;
        if (start == end) return true;
        return backRange(
            self,
            std.mem.alignBackward(usize, start, step_bytes),
            @min(std.mem.alignForward(usize, end, step_bytes), self.bytes.len),
        );
    }

    pub fn close(self: *Region) void {
        unmap(self.bytes);
        closeHandle(self.handle);
        self.* = undefined;
    }
};

pub fn closeHandle(handle: Handle) void {
    if (comptime os == .windows) {
        _ = win32.CloseHandle(handle);
    } else posix_compat.close(handle);
}

/// Whether `handle` is a region's, which another process sent.
pub fn isRegion(handle: Handle) bool {
    return (objectSize(handle) orelse 0) != 0;
}

/// Another handle of this process to the same region.
pub fn duplicate(handle: Handle) ?Handle {
    if (comptime os == .windows) {
        const process = win32.GetCurrentProcess();
        var copy: windows.HANDLE = undefined;
        if (!win32.DuplicateHandle(process, handle, process, &copy, 0, .FALSE, win32.DUPLICATE_SAME_ACCESS).toBool()) return null;
        return copy;
    }
    const copy = std.c.fcntl(handle, posix.F.DUPFD_CLOEXEC, @as(c_int, 0));
    return if (copy < 0) null else copy;
}

fn createObject(size: usize) error{SystemResources}!Handle {
    switch (os) {
        .windows => return win32.CreateFileMappingW(
            windows.INVALID_HANDLE_VALUE,
            null,
            win32.PAGE_READWRITE | win32.SEC_RESERVE,
            @truncate(size >> 32),
            @truncate(size),
            null,
        ) orelse error.SystemResources,
        .linux => {
            // A kernel before 6.3 does not know that an anonymous file can be created without the
            // right to execute it, and refuses the flag.
            var descriptor = linux.memfd_create("orchbee-journal", linux.CLOEXEC | linux.NOEXEC_SEAL);
            if (descriptor < 0) descriptor = linux.memfd_create("orchbee-journal", linux.CLOEXEC);
            if (descriptor < 0) return error.SystemResources;
            errdefer posix_compat.close(descriptor);
            if (std.c.ftruncate(descriptor, @intCast(size)) != 0) return error.SystemResources;
            return descriptor;
        },
        .macos => {
            var random: [8]u8 = undefined;
            thread_sync.io().random(&random);
            var buffer: [32]u8 = undefined;
            const name = std.fmt.bufPrintZ(&buffer, "/orchbee-{x}", .{&random}) catch unreachable;
            const flags: std.c.O = .{ .ACCMODE = .RDWR, .CREAT = true, .EXCL = true };
            const descriptor = std.c.shm_open(name, @bitCast(flags), @as(c_uint, 0o600));
            if (descriptor < 0) return error.SystemResources;
            errdefer posix_compat.close(descriptor);
            if (std.c.shm_unlink(name) != 0) return error.SystemResources;
            if (std.c.ftruncate(descriptor, @intCast(size)) != 0) return error.SystemResources;
            return descriptor;
        },
        else => return error.SystemResources,
    }
}

fn objectSize(handle: Handle) ?usize {
    if (comptime os == .windows) {
        var information: win32.SectionBasicInformation = undefined;
        if (win32.NtQuerySection(handle, 0, &information, @sizeOf(win32.SectionBasicInformation), null) != .SUCCESS) return null;
        return std.math.cast(usize, information.maximum_size);
    }
    var size: u64 = 0;
    if (orchbee_shared_memory_size(handle, &size) != 0) return null;
    return std.math.cast(usize, size);
}

fn map(handle: Handle, size: usize) error{SystemResources}![]align(std.heap.page_size_min) u8 {
    if (comptime os == .windows) {
        const view = win32.MapViewOfFile(handle, win32.FILE_MAP_READ | win32.FILE_MAP_WRITE, 0, 0, size) orelse return error.SystemResources;
        const start: [*]align(std.heap.page_size_min) u8 = @ptrCast(@alignCast(view));
        return start[0..size];
    }
    return posix.mmap(null, size, .{ .READ = true, .WRITE = true }, .{ .TYPE = .SHARED }, handle, 0) catch error.SystemResources;
}

fn unmap(bytes: []align(std.heap.page_size_min) u8) void {
    if (comptime os == .windows) {
        _ = win32.UnmapViewOfFile(bytes.ptr);
    } else posix.munmap(bytes);
}

fn backRange(region: *const Region, start: usize, end: usize) bool {
    return switch (os) {
        // Pages that are backed already keep their contents.
        .windows => win32.VirtualAlloc(region.bytes.ptr + start, end - start, win32.MEM_COMMIT, win32.PAGE_READWRITE) != null,
        // Without its pages allocated here, a write that finds no memory would end the process.
        .linux => while (true) switch (posix.errno(std.c.fallocate(region.handle, 0, @intCast(start), @intCast(end - start)))) {
            .SUCCESS => break true,
            .INTR => {},
            else => break false,
        },
        else => true,
    };
}

extern "c" fn orchbee_shared_memory_size(descriptor: c_int, size: *u64) c_int;

const linux = struct {
    const CLOEXEC: c_uint = 1;
    const NOEXEC_SEAL: c_uint = 8;
    extern "c" fn memfd_create(name: [*:0]const u8, flags: c_uint) c_int;
};

const win32 = struct {
    const PAGE_READWRITE: windows.DWORD = 0x04;
    const SEC_RESERVE: windows.DWORD = 0x0400_0000;
    const FILE_MAP_WRITE: windows.DWORD = 0x0002;
    const FILE_MAP_READ: windows.DWORD = 0x0004;
    const MEM_COMMIT: windows.DWORD = 0x1000;
    const DUPLICATE_SAME_ACCESS: windows.DWORD = 0x0002;

    const SectionBasicInformation = extern struct {
        base_address: ?*anyopaque,
        attributes: u32,
        maximum_size: i64,
    };

    extern "kernel32" fn CreateFileMappingW(file: windows.HANDLE, attributes: ?*anyopaque, protection: windows.DWORD, size_high: windows.DWORD, size_low: windows.DWORD, name: ?[*:0]const u16) callconv(.winapi) ?windows.HANDLE;
    extern "kernel32" fn MapViewOfFile(section: windows.HANDLE, access: windows.DWORD, offset_high: windows.DWORD, offset_low: windows.DWORD, size: usize) callconv(.winapi) ?*anyopaque;
    extern "kernel32" fn UnmapViewOfFile(address: *const anyopaque) callconv(.winapi) windows.BOOL;
    extern "kernel32" fn VirtualAlloc(address: ?*anyopaque, size: usize, allocation: windows.DWORD, protection: windows.DWORD) callconv(.winapi) ?*anyopaque;
    extern "kernel32" fn CloseHandle(handle: windows.HANDLE) callconv(.winapi) windows.BOOL;
    extern "kernel32" fn GetCurrentProcess() callconv(.winapi) windows.HANDLE;
    extern "kernel32" fn DuplicateHandle(source_process: windows.HANDLE, source: windows.HANDLE, target_process: windows.HANDLE, target: *windows.HANDLE, access: windows.DWORD, inherit: windows.BOOL, options: windows.DWORD) callconv(.winapi) windows.BOOL;
    extern "ntdll" fn NtQuerySection(section: windows.HANDLE, class: c_int, information: *SectionBasicInformation, length: usize, returned: ?*usize) callconv(.winapi) windows.NTSTATUS;
};
