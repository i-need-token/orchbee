const std = @import("std");
const builtin = @import("builtin");

/// Closes every descriptor above standard error that this image inherited, on Linux or macOS.
/// Call it at executable startup, before acquiring owned descriptors or starting workers, or, in a
/// Keeper image executed in place, once it has marked close-on-exec every descriptor it took over.
/// Electron can leave non-CLOEXEC Chromium descriptors in a spawned Host; retaining them also
/// retains its debugger and storage locks. On macOS a parent can also leak a descriptor it was
/// creating on another thread while it spawned this Host, because macOS marks a new socket or pipe
/// close-on-exec only after creating it.
pub fn closeInheritedDescriptors(io: std.Io) !void {
    const listing = comptime if (builtin.os.tag == .linux)
        "/proc/self/fd"
    else if (builtin.os.tag.isDarwin())
        "/dev/fd"
    else
        @compileError("closeInheritedDescriptors supports Linux and macOS");
    var descriptors = try std.Io.Dir.openDirAbsolute(io, listing, .{ .iterate = true });
    defer descriptors.close(io);
    var iterator = descriptors.iterate();
    while (try iterator.next(io)) |entry| {
        const descriptor = try std.fmt.parseInt(std.posix.fd_t, entry.name, 10);
        if (descriptor <= 2 or descriptor == descriptors.handle) continue;
        // An inherited descriptor never carries close-on-exec, which exec would have honored, so
        // a descriptor that does belongs to this image and stays: one its system runtime opened,
        // or one a Keeper executed in place took over.
        const flags = std.c.fcntl(descriptor, std.posix.F.GETFD, @as(c_int, 0));
        if (flags >= 0 and flags & std.posix.FD_CLOEXEC != 0) continue;
        close(descriptor);
    }
}

extern "c" fn getdtablesize() c_int;

/// One past the highest descriptor this process may hold. Read it in the parent before fork.
pub fn descriptorTableSize() std.posix.fd_t {
    return getdtablesize();
}

/// Closes every descriptor from 3 below `limit` except `keep`. It only calls close, so a forked child
/// may call it before exec; `limit` comes from `descriptorTableSize` in the parent.
pub fn closeNonStandardDescriptors(limit: std.posix.fd_t, keep: std.posix.fd_t) void {
    var descriptor: std.posix.fd_t = 3;
    while (descriptor < limit) : (descriptor += 1) {
        if (descriptor != keep) close(descriptor);
    }
}

pub const PipeError = error{
    SystemFdQuotaExceeded,
    ProcessFdQuotaExceeded,
} || std.posix.UnexpectedError;

pub fn pipe2(flags: std.posix.O) PipeError![2]std.posix.fd_t {
    if (@TypeOf(std.posix.system.pipe2) != void) {
        var descriptors: [2]std.posix.fd_t = undefined;
        switch (std.posix.errno(std.posix.system.pipe2(&descriptors, flags))) {
            .SUCCESS => return descriptors,
            .INVAL, .FAULT => unreachable,
            .NFILE => return error.SystemFdQuotaExceeded,
            .MFILE => return error.ProcessFdQuotaExceeded,
            else => |err| return std.posix.unexpectedErrno(err),
        }
    }

    var descriptors: [2]std.posix.fd_t = undefined;
    switch (std.posix.errno(std.posix.system.pipe(&descriptors))) {
        .SUCCESS => {},
        .INVAL, .FAULT => unreachable,
        .NFILE => return error.SystemFdQuotaExceeded,
        .MFILE => return error.ProcessFdQuotaExceeded,
        else => |err| return std.posix.unexpectedErrno(err),
    }
    errdefer {
        for (descriptors) |descriptor| _ = std.posix.system.close(descriptor);
    }

    if (flags.CLOEXEC) {
        for (descriptors) |descriptor| {
            switch (std.posix.errno(std.posix.system.fcntl(
                descriptor,
                std.posix.F.SETFD,
                @as(u32, std.posix.FD_CLOEXEC),
            ))) {
                .SUCCESS => {},
                .INVAL, .BADF => unreachable,
                else => |err| return std.posix.unexpectedErrno(err),
            }
        }
    }

    const status_flags: u32 = flags: {
        var value = flags;
        value.CLOEXEC = false;
        break :flags @bitCast(value);
    };
    if (status_flags != 0) {
        for (descriptors) |descriptor| {
            switch (std.posix.errno(std.posix.system.fcntl(
                descriptor,
                std.posix.F.SETFL,
                status_flags,
            ))) {
                .SUCCESS => {},
                .INVAL, .BADF => unreachable,
                else => |err| return std.posix.unexpectedErrno(err),
            }
        }
    }
    return descriptors;
}

pub fn fork() !std.posix.pid_t {
    const result = std.posix.system.fork();
    switch (std.posix.errno(result)) {
        .SUCCESS => return @intCast(result),
        .AGAIN, .NOMEM => return error.SystemResources,
        else => |err| return std.posix.unexpectedErrno(err),
    }
}

pub fn close(descriptor: std.posix.fd_t) void {
    _ = std.posix.system.close(descriptor);
}

/// The null device, open close-on-exec for reading and writing.
pub fn openNullDevice() !std.posix.fd_t {
    const result = std.c.open("/dev/null", .{ .ACCMODE = .RDWR, .CLOEXEC = true });
    if (result >= 0) return result;
    return switch (std.posix.errno(result)) {
        .MFILE => error.ProcessFdQuotaExceeded,
        .NFILE => error.SystemFdQuotaExceeded,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub fn dup2(source: std.posix.fd_t, target: std.posix.fd_t) !std.posix.fd_t {
    const result = std.c.dup2(source, target);
    if (result >= 0) return result;
    return switch (std.posix.errno(result)) {
        .BADF => error.FileDescriptorInvalid,
        .BUSY, .INTR => error.OperationInterrupted,
        .MFILE => error.ProcessFdQuotaExceeded,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub fn fcntl(descriptor: std.posix.fd_t, command: c_int, argument: c_int) !c_int {
    const result = std.c.fcntl(descriptor, command, argument);
    if (result >= 0) return result;
    return switch (std.posix.errno(result)) {
        .BADF => error.FileDescriptorInvalid,
        .INTR => error.OperationInterrupted,
        .MFILE => error.ProcessFdQuotaExceeded,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

/// Makes a read or a send on `descriptor` answer `WouldBlock` where it would have to wait. macOS
/// ignores `MSG_DONTWAIT` on a send, so there only this keeps a peer that reads nothing from holding
/// the sending thread past its deadline.
pub fn setNonblocking(descriptor: std.posix.fd_t) !void {
    const nonblocking: u32 = @bitCast(std.posix.O{ .NONBLOCK = true });
    const flags = try fcntl(descriptor, std.posix.F.GETFL, 0);
    _ = try fcntl(descriptor, std.posix.F.SETFL, flags | @as(c_int, @intCast(nonblocking)));
}

pub fn chdir(path: []const u8) !void {
    const path_z = try std.posix.toPosixPath(path);
    if (std.c.chdir(&path_z) == 0) return;
    return switch (std.posix.errno(-1)) {
        .ACCES => error.AccessDenied,
        .LOOP => error.SymLinkLoop,
        .NAMETOOLONG => error.NameTooLong,
        .NOENT => error.FileNotFound,
        .NOTDIR => error.NotDir,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub fn fchdir(descriptor: std.posix.fd_t) !void {
    if (std.c.fchdir(descriptor) == 0) return;
    return switch (std.posix.errno(-1)) {
        .ACCES => error.AccessDenied,
        .BADF => error.FileDescriptorInvalid,
        .NOTDIR => error.NotDir,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub fn send(descriptor: std.posix.fd_t, bytes: []const u8, flags: u32) !usize {
    const result = std.c.send(descriptor, bytes.ptr, bytes.len, flags);
    if (result >= 0) return @intCast(result);
    return switch (std.posix.errno(result)) {
        .AGAIN => error.WouldBlock,
        .BADF => error.FileDescriptorInvalid,
        .CONNRESET => error.ConnectionResetByPeer,
        .INTR => error.OperationInterrupted,
        .NOTCONN, .PIPE => error.SocketUnconnected,
        .NOBUFS, .NOMEM => error.SystemResources,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub const ExecveError = error{
    AccessDenied,
    FileBusy,
    FileNotFound,
    InvalidExe,
    NameTooLong,
    NotDir,
    SymLinkLoop,
    SystemResources,
} || std.posix.UnexpectedError;

pub fn execveZ(
    path: [*:0]const u8,
    argv: [*:null]const ?[*:0]const u8,
    environment: [*:null]const ?[*:0]const u8,
) ExecveError {
    const result = std.c.execve(path, argv, environment);
    std.debug.assert(result < 0);
    return switch (std.posix.errno(result)) {
        .ACCES, .PERM => error.AccessDenied,
        .AGAIN, .NOMEM => error.SystemResources,
        .LOOP => error.SymLinkLoop,
        .NAMETOOLONG => error.NameTooLong,
        .NOENT => error.FileNotFound,
        .NOEXEC => error.InvalidExe,
        .NOTDIR => error.NotDir,
        .TXTBSY => error.FileBusy,
        .FAULT => unreachable,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

pub const WaitResult = struct {
    pid: std.posix.pid_t,
    status: u32,
};

pub fn waitpid(pid: std.posix.pid_t, options: c_int) WaitResult {
    var status: c_int = 0;
    while (true) {
        const result = std.c.waitpid(pid, &status, options);
        if (result >= 0) return .{ .pid = result, .status = @bitCast(status) };
        switch (std.posix.errno(result)) {
            .INTR => continue,
            .CHILD => return .{ .pid = 0, .status = 0 },
            else => |err| std.debug.panic("waitpid failed: {s}", .{@tagName(err)}),
        }
    }
}

pub fn write(descriptor: std.posix.fd_t, bytes: []const u8) !usize {
    while (true) {
        return writeInterruptible(descriptor, bytes) catch |err| switch (err) {
            error.WriteInterrupted => continue,
            else => |failure| return failure,
        };
    }
}

/// One write, which `interrupt` ends while it blocks: it returns what it wrote, or
/// `WriteInterrupted` when it wrote nothing.
pub fn writeInterruptible(descriptor: std.posix.fd_t, bytes: []const u8) !usize {
    if (bytes.len == 0) return 0;
    const result = std.posix.system.write(
        descriptor,
        bytes.ptr,
        @min(bytes.len, std.math.maxInt(isize)),
    );
    return switch (std.posix.errno(result)) {
        .SUCCESS => @intCast(result),
        .INTR => error.WriteInterrupted,
        .AGAIN => error.WouldBlock,
        .BADF => error.NotOpenForWriting,
        .DESTADDRREQ => error.NoAddress,
        .DQUOT => error.DiskQuota,
        .FAULT, .INVAL => unreachable,
        .FBIG => error.FileTooBig,
        .IO => error.InputOutput,
        .NOSPC => error.NoSpaceLeft,
        .PERM => error.AccessDenied,
        .PIPE => error.BrokenPipe,
        .CONNRESET => error.ConnectionResetByPeer,
        else => |err| std.posix.unexpectedErrno(err),
    };
}

/// Ends the system call `thread` is blocked in with `EINTR`. A call it has not entered yet goes on,
/// so the caller repeats this until the thread answers. Nothing else here uses `SIGURG`, which a
/// process without this handler ignores.
pub fn interrupt(thread: std.Thread) void {
    const action: std.posix.Sigaction = .{
        .handler = .{ .handler = takeInterrupt },
        .mask = std.posix.sigemptyset(),
        // Without SA_RESTART, which would enter the call again.
        .flags = 0,
    };
    std.posix.sigaction(.URG, &action, null);
    _ = std.c.pthread_kill(thread.getHandle(), .URG);
}

fn takeInterrupt(_: std.posix.SIG) callconv(.c) void {}

pub fn exit(status: u8) noreturn {
    std.c._exit(status);
}
