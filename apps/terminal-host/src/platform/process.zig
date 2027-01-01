const std = @import("std");
const builtin = @import("builtin");

const posix_process = @import("process_posix.zig");
const process_common = @import("process_common.zig");
const process_table = @import("process_table.zig");
const process_types = @import("process_types.zig");
const windows_process = @import("process_windows.zig");

pub const EnvironmentDelta = process_types.EnvironmentDelta;
pub const Launch = process_types.Launch;
pub const ExitResult = process_types.ExitResult;
pub const LaunchKind = process_types.LaunchKind;
pub const ReadMode = process_types.ReadMode;
pub const Read = process_types.Read;
pub const ProcessSample = @import("process_sample.zig").Sample;
pub const SampledProcess = @import("process_sample.zig").Process;
pub const ProcessConsole = @import("process_sample.zig").Console;
pub const unix_epoch_creation_time = @import("process_sample.zig").unix_epoch_creation_time;
pub const Usage = @import("process_usage.zig").Usage;
/// The Host process's own usage.
pub const hostUsage = @import("process_usage.zig").ofHost;
pub const environmentVariableOwned = process_common.environmentVariableOwned;
pub const resume_token_name = process_common.resume_token_name;
/// Windows Host startup clears inherited signal suppression before any child launch.
pub const prepareWindowsTerminalChildren = windows_process.prepareTerminalChildren;

/// Whether the console behind a child keeps a screen of its own, which starts blank and by whose
/// rows later output is placed. A POSIX PTY keeps none: output goes wherever the cursor is.
pub const keeps_console_screen = builtin.os.tag == .windows;

/// Samples the terminal's processes, waiting for at most 250 ms; see `process_reads.zig`.
pub fn sampleProcesses(process: *Process, allocator: @import("std").mem.Allocator) @import("process_sample.zig").Error!ProcessSample {
    return switch (builtin.os.tag) {
        .windows, .linux, .macos => if (process.inert)
            error.ProcessSampleUnavailable
        else
            process.sampleProcesses(allocator),
        else => error.ProcessSampleUnsupported,
    };
}

/// The usage of the processes the terminal contains; none for a settled terminal restored from a
/// record, or where the platform has no reader.
pub fn sampleUsage(process: *Process) Usage {
    return switch (builtin.os.tag) {
        .windows => if (process.inert) .{} else @import("process_usage.zig").ofJob(process.job_handle),
        .linux, .macos => if (process.inert) .{} else process.sampleUsage(),
        else => .{},
    };
}

/// Adds the terminal `id` to `roster`, unless it holds no processes any more.
pub fn enroll(process: *Process, roster: *process_table.Roster, id: [16]u8) error{OutOfMemory}!void {
    if (comptime !process_table.supported) return;
    if (process.inert) return;
    try roster.terminals.ensureUnusedCapacity(roster.allocator, 1);
    const held = process_table.hold(process) orelse return;
    roster.terminals.appendAssumeCapacity(.{ .id = id, .root_pid = held.root_pid, .containment = held.containment });
}

/// Ends one of the terminal's processes as `process_table.end` does.
pub fn endProcess(process: *Process, allocator: std.mem.Allocator, identity: process_table.Identity, force: bool) process_table.Ended {
    if (comptime !process_table.supported) return .refused;
    return if (process.inert) .gone else process_table.endMember(process, allocator, identity, force);
}

/// The exact prompt recipient still shares the PTY, and is in its foreground
/// group where the platform exposes one. Windows assigns input by console.
pub fn acceptsScreenPrompt(process: *const Process, member: @import("process_sample.zig").Process) !bool {
    if (member.console != .attached) return false;
    return switch (builtin.os.tag) {
        .windows => true,
        .linux, .macos => process.isForeground(member.pid),
        else => false,
    };
}

/// Stable platform-process facade. Each operating-system implementation owns
/// its launch, signaling, wait, containment, and resource-release details.
pub const Process = switch (builtin.os.tag) {
    .windows => windows_process.Process,
    .freebsd, .linux, .macos => posix_process.Process,
    else => @compileError("terminal-host has no process implementation for this target"),
};

/// The undoable stop of a terminal's reader is the same on every platform, so the PTY owns it.
/// Reads one batch, reporting a standing pause apart from end of output and abort.
pub fn readPausable(process: *Process, buffer: []u8, mode: ReadMode) !Read {
    return process.pty.readPausable(buffer, mode);
}

/// Stands a pause: the read in progress, if any, reports it or returns the bytes it already
/// has. A pause after an abort does nothing.
pub fn pauseRead(process: *Process) !void {
    return process.pty.pauseRead();
}

/// Withdraws a standing pause, so the next read reads.
pub fn resumeRead(process: *Process) !void {
    return process.pty.resumeRead();
}

/// Whether terminals can move to and from this Host: Windows, macOS and Linux Hosts move them.
pub const moves_supported = builtin.os.tag == .windows or builtin.os.tag == .macos or builtin.os.tag == .linux;

/// Whether this Host recovers a program the Keeper kept after its Host ended.
pub const recovery_supported = moves_supported;

/// A held console whose duplicates a claim checked, or on macOS and Linux a recovered PTY master
/// and its leader, as `Process.adopt` takes it.
pub const Held = if (recovery_supported) Process.Held else void;

/// Closes what a `Held` holds, for an adoption that did not take it.
pub fn closeHeld(held: *Held) void {
    switch (builtin.os.tag) {
        .windows => @import("keeper.zig").handles.closeAll(&held.duplicates),
        .linux, .macos => _ = std.posix.system.close(held.master),
        else => unreachable,
    }
}

/// Wakes the terminal's wait thread without its program's end, so a terminal that leaves this Host
/// joins it. Only a Host that moves or recovers terminals calls it.
pub fn stopWait(process: *Process) void {
    if (comptime !recovery_supported) unreachable;
    process.stopWait();
}

/// Whether a wait ended because `stopWait` woke it rather than because the program ended.
pub fn waitStopped(err: anyerror) bool {
    return err == error.Stopped;
}

/// Whether `interruptWrite` ends a write that a program leaves blocked. A Windows console takes every
/// byte whether or not its program reads, so no write to it stays blocked.
pub const write_interruptible = recovery_supported and builtin.os.tag != .windows;

/// Ends the write that `thread` is blocked in; one it has not started yet blocks all the same.
pub fn interruptWrite(thread: std.Thread) void {
    if (comptime !write_interruptible) unreachable;
    @import("posix_compat.zig").interrupt(thread);
}

/// Whether the writer may stop: the signal sender holds no resize the console has not taken.
pub fn signalsIdle(process: *Process) bool {
    if (comptime builtin.os.tag != .windows) return true;
    return process.signalsIdle();
}

pub const testing = if (builtin.is_test) struct {
    pub const interactiveShellLaunchFn = @import("interactive_shell.zig").isInteractive;
    pub const cmdPromptFn = @import("cmd_integration.zig").prompt;
    pub const launchKindFn = @import("interactive_shell.zig").launchKind;
    pub const powershellArgumentsFn = @import("powershell_integration.zig").arguments;
    pub const process_query = @import("process_query_windows.zig").testing;
    pub const posix_process_query = @import("process_query_posix.zig").testing;
    pub const process_reads = @import("process_reads.zig").testing;
    pub const foregroundCommandActiveFn = posix_process.foregroundCommandActive;
    pub const posixExecutableCandidatesFn = posix_process.executableCandidatesForTesting;
    pub const PosixProcessType = posix_process.Process;
    pub const SessionIdentityStateType = posix_process.SessionIdentityState;
    pub const windowsCommandLineFn = windows_process.windowsCommandLine;
    pub const windowsBatchCommandLineFn = @import("windows_command_line.zig").batch;
    pub const windowsChildCurrentDirectoryFn = windows_process.childCurrentDirectory;
    pub const windows_environment = @import("windows_environment.zig").testing;
    pub const windowsSearchCandidatesFn = windows_process.windowsSearchCandidates;
    pub const windowsTerminatedExitResultFn = windows_process.windowsTerminatedExitResult;
} else struct {};
