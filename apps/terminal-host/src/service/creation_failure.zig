//! The typed failure a settled creation sends when its build produced no runtime, encoded into a
//! fixed record so a settle never allocates to answer.
const std = @import("std");

const control = @import("terminal-host-control");
const identifiers = @import("terminal-host-model").identifiers;
const protocol = @import("terminal-protocol");
const host_response = @import("response.zig");

const record_bytes = protocol.transport_envelope_header_bytes + 512;

/// A complete typed-failure record.
pub const FailureRecord = struct {
    storage: [record_bytes]u8,
    len: usize,

    pub fn bytes(self: *const FailureRecord) []const u8 {
        return self.storage[0..self.len];
    }
};

/// A build that created or started a terminal.
pub const BuildFailure = enum { allocation, spawn, missing_launch };

/// Why a terminal's working directory kept its process from starting, which a `spawn-failed`
/// failure names to a Worker that negotiated `spawn-failure-reason`.
pub const DirectoryReason = enum {
    @"directory-missing",
    @"not-a-directory",
    @"directory-inaccessible",
};

/// Why `directory` kept a failed create or start from spawning, found on the creator thread,
/// which holds no Host lock: null for an allocation failure or a launch without a directory.
pub fn spawnDirectoryReason(io: std.Io, err: anyerror, directory: ?[]const u8) ?DirectoryReason {
    if (err == error.OutOfMemory) return null;
    return probeDirectory(io, directory orelse return null);
}

/// What stands at `path` once a spawn there failed, as the Worker's own directory check decides:
/// null for a folder the account can open for listing, which did not cause the failure. A
/// component that is not a folder means the folder cannot exist.
fn probeDirectory(io: std.Io, path: []const u8) ?DirectoryReason {
    const cwd = std.Io.Dir.cwd();
    const stat = cwd.statFile(io, path, .{}) catch |err| return switch (err) {
        error.FileNotFound, error.NotDir => .@"directory-missing",
        else => .@"directory-inaccessible",
    };
    if (stat.kind != .directory) return .@"not-a-directory";
    const directory = cwd.openDir(io, path, .{ .iterate = true }) catch |err| return switch (err) {
        error.FileNotFound => .@"directory-missing",
        error.NotDir => .@"not-a-directory",
        else => .@"directory-inaccessible",
    };
    directory.close(io);
    return null;
}

/// The failure a create or start whose build produced no runtime answers, naming
/// `directory_reason`, which only a requester that negotiated `spawn-failure-reason` is given.
pub fn buildFailure(err: anyerror, directory_reason: ?DirectoryReason) host_response.FailureDetails {
    if (err == error.OutOfMemory) return details(.allocation);
    var failure = details(.spawn);
    if (directory_reason) |reason| failure.reason = @tagName(reason);
    return failure;
}

pub fn details(failure: BuildFailure) host_response.FailureDetails {
    return switch (failure) {
        .allocation => .{ .code = "resource-exhausted", .message = "Host could not allocate terminal runtime state", .retryable = true },
        .spawn => .{ .code = "spawn-failed", .message = "PTY or child creation failed", .retryable = true },
        .missing_launch => .{ .code = "internal-error", .message = "deferred terminal launch state is missing", .retryable = false },
    };
}

/// The record answering `correlation_id` with `failure`, whose text the Host fixes, so it fits.
pub fn encode(
    failure: host_response.FailureDetails,
    correlation_id: identifiers.IdentifierBytes,
    host_epoch: identifiers.HostEpoch,
) FailureRecord {
    var record: FailureRecord = .{ .storage = undefined, .len = 0 };
    var payload: std.Io.Writer = .fixed(record.storage[protocol.transport_envelope_header_bytes..]);
    control.encode.writeTypedFailureWithReason(&payload, failure.code, failure.message, failure.retryable, failure.reason) catch unreachable;
    record.len = (protocol.finalizeTransportEnvelope(
        &record.storage,
        protocol.MessageKind.typed_failure,
        .control_json,
        payload.buffered().len,
        correlation_id,
        host_epoch.bytes,
        true,
        false,
    ) catch unreachable).len;
    return record;
}
