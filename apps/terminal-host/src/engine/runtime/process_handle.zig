const std = @import("std");
const platform = @import("terminal-host-platform");
const pty_process = platform.process;
const ResumeEvidence = @import("terminal-host-model").resume_evidence.Evidence;
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const completion_ops = @import("completion.zig");
const process_io_ops = @import("process_io.zig");

// Process-facing adapters preserve the opaque public runtime boundary.
pub fn Type(comptime Runtime: type) type {
    return struct {
        pub fn sampleProcesses(self: *Runtime, allocator: std.mem.Allocator) !pty_process.ProcessSample {
            return pty_process.sampleProcesses(&stateFrom(self).process, allocator);
        }

        /// What tells how the processes of `sample` come back to what they show; the caller owns it.
        pub fn resumeEvidence(
            self: *Runtime,
            allocator: std.mem.Allocator,
            sample: pty_process.ProcessSample,
        ) error{OutOfMemory}!ResumeEvidence {
            const runtime = stateFrom(self);
            const enter_times = times: {
                runtime.input_mutex.lock();
                defer runtime.input_mutex.unlock();
                break :times try runtime.enter_times.copy(allocator);
            };
            errdefer allocator.free(enter_times);
            runtime.terminal_mutex.lock();
            defer runtime.terminal_mutex.unlock();
            return .{
                .reports = try runtime.program_resume.ofProcesses(allocator, sample.processes),
                .enter_times = enter_times,
            };
        }

        /// The processor time and memory of the processes the terminal contains.
        pub fn sampleUsage(self: *Runtime) pty_process.Usage {
            return pty_process.sampleUsage(&stateFrom(self).process);
        }

        /// Adds the terminal `id` to a process table's roster while it holds processes.
        pub fn enroll(self: *Runtime, roster: *platform.process_table.Roster, id: [16]u8) error{OutOfMemory}!void {
            return pty_process.enroll(&stateFrom(self).process, roster, id);
        }

        /// Ends one process of the terminal.
        pub fn endProcess(
            self: *Runtime,
            allocator: std.mem.Allocator,
            identity: platform.process_table.Identity,
            force: bool,
        ) platform.process_table.Ended {
            return pty_process.endProcess(&stateFrom(self).process, allocator, identity, force);
        }

        /// How the Host started the root process; fixed for the runtime's life.
        pub fn launchKind(self: *const Runtime) pty_process.LaunchKind {
            return stateFromConst(self).process.launch_kind;
        }

        pub fn completion(self: *const Runtime) contracts.Completion {
            return completion_ops.completion(stateFromConst(self));
        }

        pub fn waitForCompletion(self: *Runtime) !contracts.Completion {
            return completion_ops.waitForCompletion(stateFrom(self));
        }

        pub fn terminate(self: *Runtime) !void {
            return process_io_ops.terminate(stateFrom(self));
        }

        pub fn containmentConfirmed(self: *const Runtime) bool {
            return process_io_ops.containmentConfirmed(stateFromConst(self));
        }

        pub fn forceTerminate(self: *Runtime) !void {
            return process_io_ops.forceTerminate(stateFrom(self));
        }

        /// Goes on with a forced end that waited for a Keeper's release. The owner calls it from
        /// its maintenance, and an error fails the end as a failed dispatch would.
        pub fn continueForcedEnd(self: *Runtime) !void {
            return process_io_ops.continueForcedEnd(stateFrom(self));
        }

        /// The platform process, for the Keeper link alone: it reads the release-first gate and
        /// takes a hold's snapshot of the handles, and the gate keeps them open while it does.
        pub fn keeperSubject(self: *Runtime) *pty_process.Process {
            return &stateFrom(self).process;
        }

        fn stateFrom(runtime: *Runtime) *state.State {
            return @ptrCast(@alignCast(runtime));
        }
        fn stateFromConst(runtime: *const Runtime) *const state.State {
            return @ptrCast(@alignCast(runtime));
        }
    };
}
