//! The process-table kinds of the message registry, 120 and 121, which only a Worker that negotiated
//! `terminal-processes` sends or receives. `contract.zig` owns every other kind.

const contract = @import("contract.zig");

const MessageContract = contract.MessageContract;
const RequestOperation = contract.RequestOperation;
const M = contract.MessageKind;

pub fn messageContract(kind: u16) ?MessageContract {
    return switch (kind) {
        M.read_processes => controlRequest("ReadProcesses", .read_processes, M.read_processes),
        M.end_processes => controlRequest("EndProcesses", .end_processes, M.end_processes),
        else => null,
    };
}

/// A control request answered by a control response of its own kind.
fn controlRequest(name: []const u8, operation: RequestOperation, kind: u16) MessageContract {
    return .{
        .name = name,
        .request = .{ .operation = operation, .payload_encoding = .control_json, .success_kind = kind },
        .response_encoding = .control_json,
    };
}
