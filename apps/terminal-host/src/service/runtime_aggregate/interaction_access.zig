const core_module = @import("terminal-host-core").state;
const terminal_runtime = @import("terminal-host-engine").runtime;
const contracts = @import("contracts.zig");
const process_table = @import("terminal-host-platform").process_table;

const HistoryAccess = contracts.HistoryAccess;
const InteractionAccessError = contracts.InteractionAccessError;
const SelectionAccess = contracts.SelectionAccess;

const AccessBinding = struct {
    attachment_id: core_module.AttachmentId,
    terminal_id: core_module.TerminalId,
    runtime: *terminal_runtime.TerminalRuntime,
    theme_revision: u64,
};

fn resolveAccess(
    self: anytype,
    connection_id: core_module.ConnectionId,
    attachment_id: core_module.AttachmentId,
) InteractionAccessError!AccessBinding {
    const attachment = self.core_state.resolveAttachment(
        connection_id,
        attachment_id,
        .read,
    ) catch return error.InteractionAccessUnavailable;
    const terminal = self.core_state.findTerminal(attachment.terminal_id) orelse
        return error.InteractionAccessUnavailable;
    const runtime = self.runtimeFor(attachment.terminal_id) orelse
        return error.TerminalRuntimeMissing;
    if (!terminal.hasReadableRuntimeState() or !runtime.readableStateAvailable()) {
        return error.InteractionAccessUnavailable;
    }
    return .{
        .attachment_id = attachment_id,
        .terminal_id = attachment.terminal_id,
        .runtime = runtime,
        .theme_revision = terminal.themeState().revision,
    };
}

pub fn graphicsDecodeTarget(self: anytype, connection_id: core_module.ConnectionId, attachment_id: core_module.AttachmentId) InteractionAccessError!core_module.TerminalId {
    return (try resolveAccess(self, connection_id, attachment_id)).terminal_id;
}

pub fn sampleTerminalProcesses(
    self: anytype,
    allocator: @import("std").mem.Allocator,
    connection_id: core_module.ConnectionId,
    attachment_id: core_module.AttachmentId,
) !contracts.TerminalProcessSample {
    const binding = try resolveAccess(self, connection_id, attachment_id);
    var sample = try binding.runtime.sampleProcesses(allocator);
    errdefer sample.deinit();
    return .{
        .launch_kind = binding.runtime.launchKind(),
        .terminal_id = binding.terminal_id,
        .sample = sample,
        .resume_evidence = try binding.runtime.resumeEvidence(allocator, sample),
    };
}

/// The processor time and memory of every retained terminal's processes; a terminal without a
/// runtime, or whose processes cannot be read, adds none.
pub fn sampleUsage(self: anytype) @import("terminal-host-platform").process.Usage {
    var total: @import("terminal-host-platform").process.Usage = .{};
    for (self.core_state.terminalValues()) |session| {
        const runtime = self.runtimeFor(session.terminal_id) orelse continue;
        total.add(runtime.sampleUsage());
    }
    return total;
}

/// Adds every retained terminal that holds processes to `roster`.
pub fn enrollTerminals(self: anytype, roster: *process_table.Roster) error{OutOfMemory}!void {
    for (self.core_state.terminalValues()) |session| {
        const runtime = self.runtimeFor(session.terminal_id) orelse continue;
        try runtime.enroll(roster, session.terminal_id.bytes);
    }
}

/// Ends one process of the terminal, or answers null when the Host retains no such terminal.
pub fn endTerminalProcess(
    self: anytype,
    allocator: @import("std").mem.Allocator,
    terminal_id: core_module.TerminalId,
    identity: process_table.Identity,
    force: bool,
) ?process_table.Ended {
    const runtime = self.runtimeFor(terminal_id) orelse return null;
    return runtime.endProcess(allocator, identity, force);
}

pub fn historyAccess(
    self: anytype,
    connection_id: core_module.ConnectionId,
    attachment_id: core_module.AttachmentId,
) InteractionAccessError!HistoryAccess {
    const binding = try resolveAccess(self, connection_id, attachment_id);
    return HistoryAccess.init(binding.attachment_id, binding.runtime, binding.theme_revision);
}

pub fn selectionAccess(
    self: anytype,
    connection_id: core_module.ConnectionId,
    attachment_id: core_module.AttachmentId,
) InteractionAccessError!SelectionAccess {
    const binding = try resolveAccess(self, connection_id, attachment_id);
    return SelectionAccess.init(binding.attachment_id, binding.runtime);
}
