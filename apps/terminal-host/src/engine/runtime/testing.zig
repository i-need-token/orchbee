const std = @import("std");
const builtin = @import("builtin");
const terminal_input_encoding = @import("../input_encoding.zig");
const terminal_configuration = @import("terminal-host-model").configuration;
const terminal_geometry = @import("terminal-host-model").geometry;
const terminal_theme = @import("terminal-host-model").theme;
const contracts = @import("contracts.zig");
const state = @import("state.zig");
const handle = @import("handle.zig");
const handover_handle = @import("handover_handle.zig");
const handover_export = @import("handover_export.zig");
const attachment_input_admission_ops = @import("attachment_input_admission.zig");
const animation_ops = @import("animation.zig");
const creation_ops = @import("creation.zig");
const lifecycle_ops = @import("lifecycle.zig");
const completion_ops = @import("completion.zig");
const failure_ops = @import("failure.zig");
const input_admission_ops = @import("input_admission.zig");
const input_commit_ops = @import("input_commit.zig");
const output_ops = @import("output.zig");
const resize_ops = @import("resize.zig");
const scrollback_compression_ops = @import("scrollback_compression.zig");
const terminal_control_ops = @import("terminal_control.zig");
const writer_ops = @import("writer.zig");

pub const testing = if (builtin.is_test) struct {
    pub const ScrollbackMemoryStats = struct {
        compressed_pages: usize,
        decommitted_raw_bytes: usize,
        encoded_bytes: usize,
        estimated_resident_bytes: usize,
        estimated_savings: usize,
        raw_bytes: usize,
        resident_backing_bytes: usize,
        resident_pages: usize,
        resident_raw_bytes: usize,
    };

    pub const InputQueueSnapshot = struct {
        client_charge: contracts.InputCharge,
        /// Entries of clipboard replies charged apart from the bounded reply queue.
        bulk_reply_entries: usize,
        entry_count: usize,
        focused_attachment_count: usize,
        input_attachment_count: usize,
        published_client_entries: usize,
        repair_charge: contracts.InputCharge,
        terminal_reply_charge: contracts.InputCharge,
    };

    pub const RuntimeObservation = struct {
        client_input_closed: bool,
        completion: contracts.Completion,
        configuration: terminal_configuration.Configuration,
        containment_confirmed: bool,
        failure_fenced: bool,
        generation: u64,
        geometry: terminal_geometry.Geometry,
        history_attachment_count: usize,
        history_selection_count: usize,
        history_viewing_count: usize,
        input: InputQueueSnapshot,
        projection_captured_generation: u64,
        projection_captured_revision: u64,
        projection_resident: bool,
        resize_fenced: bool,
        threads_joined: bool,
        theme: terminal_theme.Theme,
        writer_stop: bool,
    };

    pub const InvariantError = error{
        ClientInputChargeOverflow,
        DuplicateHistoryAttachment,
        FailedCompletionWithoutFence,
        FailureFenceWithoutWriterStop,
        FocusOwnershipMismatch,
        HistoryFlightAttachmentMismatch,
        HistoryFlightSequenceInvalid,
        HistorySelectionCountMismatch,
        HistoryViewingCountMismatch,
        InputQueueEntryCountMismatch,
        InvalidRuntimeConfiguration,
        InvalidRuntimeGeometry,
        InvalidRuntimeTheme,
        NormalCompletionIncomplete,
        RepairChargeEntryOverflow,
        RepairChargeOverflow,
        TerminalReplyChargeOverflow,
    };

    pub const applyScrollbackBytesFn = terminal_control_ops.applyScrollbackBytes;
    pub const scrollbackCompressionIdleIntervalNs = scrollback_compression_ops.idle_interval_ns;
    pub const tickAnimationLockedAtFn = animation_ops.tickLockedAt;
    pub const cancelInputFn = cancelInput;
    pub const closeClientInputFn = closeClientInput;
    pub const closeFailureFenceFn = closeFailureFence;
    pub const commitReaderBatchFn = commitReaderBatch;
    pub const commitReaderBatchWakesFn = commitReaderBatchWakes;
    pub const publishInputFn = publishInput;
    pub const markNormalCompletionReadyFn = markNormalCompletionReady;
    pub const recordWorkerIntegrityFailureFn = recordWorkerIntegrityFailure;
    pub const recordReaderFailureFn = recordReaderFailure;
    pub const recordWriterFailureFn = recordWriterFailure;
    pub const reserveInputFn = reserveInput;
    pub const completionClassificationLoadFn = contracts.CompletionClassification.load;
    pub const deinitOwnedProfileFn = contracts.OwnedProfile.deinit;
    pub const InputReservationType = contracts.InputReservation;
    pub const InputSourceType = contracts.InputSource;
    pub const FirstContainmentAttemptType = contracts.FirstContainmentAttempt;
    pub const initOwnedProfileFn = contracts.OwnedProfile.init;
    pub const modifiersFn = terminal_input_encoding.testing.modifiersFn;
    pub const mouseEncodeEventFn = terminal_input_encoding.testing.mouseEncodeEventFn;
    pub const mouseHasPressedButtonFn = terminal_input_encoding.testing.mouseHasPressedButtonFn;
    pub const pending_input_entry_limit = contracts.max_pending_client_input_entries;
    pub const pending_input_limit = contracts.pending_input_capacity_bytes;
    pub const pending_terminal_reply_entry_limit = contracts.max_pending_terminal_reply_entries;
    pub const pending_terminal_reply_limit = contracts.pending_terminal_reply_capacity_bytes;
    pub const writer_slice_limit = contracts.max_pty_write_slice_bytes;
    pub const ReaderBatchOutcomeType = contracts.ReaderBatchOutcome;
    pub const ReadCommitCheckpointType = contracts.ReadCommitCheckpoint;
    pub const resizePtyWithRollbackFn = resize_ops.resizePtyWithRollback;
    pub const RuntimeTestingHooksType = contracts.RuntimeTestingHooks;

    pub fn cancelInput(self: *handle.TerminalRuntime, identifier: u64) void {
        return input_commit_ops.cancelInput(handle.stateFrom(self), identifier);
    }

    pub fn closeClientInput(self: *handle.TerminalRuntime) void {
        return writer_ops.closeClientInput(handle.stateFrom(self));
    }

    pub fn closeFailureFence(
        self: *handle.TerminalRuntime,
        failure: ?contracts.RuntimeFailureKind,
    ) bool {
        return failure_ops.closeFailureFence(handle.stateFrom(self), failure);
    }

    pub fn commitReaderBatch(
        self: *handle.TerminalRuntime,
        bytes: []const u8,
    ) contracts.ReaderBatchOutcome {
        return output_ops.commitReaderBatch(handle.stateFrom(self), bytes);
    }

    pub fn commitReaderBatchWakes(
        self: *handle.TerminalRuntime,
        bytes: []const u8,
    ) bool {
        const state_ref = handle.stateFrom(self);
        return output_ops.batchWakes(state_ref, output_ops.commitObservedReaderBatch(state_ref, bytes));
    }

    pub fn publishInput(self: *handle.TerminalRuntime, reservation: contracts.InputReservation, bytes: []u8) !void {
        return input_commit_ops.publishInput(handle.stateFrom(self), reservation, bytes);
    }

    pub fn markNormalCompletionReady(self: *handle.TerminalRuntime) void {
        return completion_ops.markNormalCompletionReady(handle.stateFrom(self));
    }

    pub fn recordWorkerIntegrityFailure(self: *handle.TerminalRuntime) void {
        return failure_ops.recordWorkerIntegrityFailure(handle.stateFrom(self));
    }

    pub fn recordReaderFailure(self: *handle.TerminalRuntime) void {
        return failure_ops.recordReaderFailure(handle.stateFrom(self));
    }

    pub fn recordWriterFailure(self: *handle.TerminalRuntime) void {
        return failure_ops.recordWriterFailure(handle.stateFrom(self));
    }

    pub fn reserveInput(
        self: *handle.TerminalRuntime,
        byte_count: usize,
        wait: bool,
        source: contracts.InputSource,
    ) !contracts.InputReservation {
        return input_admission_ops.reserveInput(handle.stateFrom(self), byte_count, wait, source);
    }

    pub fn createWithOptionsUsingSpawner(
        allocator: std.mem.Allocator,
        launch: contracts.ProcessLaunch,
        options: contracts.Options,
        spawner: anytype,
    ) !*handle.TerminalRuntime {
        return handle.fromState(try creation_ops.createWithOptionsUsingSpawner(
            allocator,
            launch,
            options,
            spawner,
        ));
    }

    pub const createWithOptionsUsingSpawnerFn = createWithOptionsUsingSpawner;
    pub const importHandoverUsingSpawner = handover_handle.Type(handle.TerminalRuntime).importHandoverUsingSpawner;

    /// Exports a parked terminal's record with its snapshot's pages within `page_memory`.
    pub fn exportHandoverWithin(
        runtime: *handle.TerminalRuntime,
        allocator: std.mem.Allocator,
        inputs: handover_export.Inputs,
        page_memory: usize,
    ) handover_export.Error![]u8 {
        return handover_export.exportRecordWithin(handle.stateFrom(runtime), allocator, inputs, null, page_memory);
    }

    pub const baseReadyLocked = handover_export.baseReadyLocked;
    pub const exportBaseLocked = handover_export.exportBaseLocked;

    pub fn stateForTesting(runtime: *handle.TerminalRuntime) *state.State {
        return handle.stateFrom(runtime);
    }

    pub fn scrollbackMemoryStats(runtime: *handle.TerminalRuntime) ScrollbackMemoryStats {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        const memory = runtime_state.terminal.screens.get(.primary).?.pages.memoryStats();
        return .{
            .compressed_pages = memory.compressed_pages,
            .decommitted_raw_bytes = memory.decommitted_raw_bytes,
            .encoded_bytes = memory.encoded_bytes,
            .estimated_resident_bytes = memory.estimatedResidentBytes(),
            .estimated_savings = memory.estimatedSavings(),
            .raw_bytes = memory.raw_bytes,
            .resident_backing_bytes = memory.resident_backing_bytes,
            .resident_pages = memory.resident_pages,
            .resident_raw_bytes = memory.resident_raw_bytes,
        };
    }

    /// Clears every hook and never writes `context`, which each test keeps alive until the runtime
    /// is destroyed: a worker that read a hook just before the clear, as a reader starting inside
    /// the harness's own read hook does, still finds the context that hook was installed with.
    pub fn clearTestingHooks(runtime: *handle.TerminalRuntime) void {
        const hooks = &handle.stateFrom(runtime).testing_hooks;
        inline for (@typeInfo(contracts.RuntimeTestingHooks).@"struct".fields) |field| {
            if (comptime !std.mem.eql(u8, field.name, "context")) @field(hooks, field.name) = null;
        }
    }

    pub fn firstContainmentAttempt(
        runtime: *const handle.TerminalRuntime,
    ) contracts.FirstContainmentAttempt {
        return handle.stateFromConst(runtime).first_containment_attempt.load();
    }

    pub fn hasAttachmentInputOwnership(
        runtime: *handle.TerminalRuntime,
        attachment_id: contracts.AttachmentId,
    ) bool {
        return attachment_input_admission_ops.hasOwnership(
            handle.stateFrom(runtime),
            attachment_id,
        );
    }

    pub fn attachmentFocusClaim(
        runtime: *handle.TerminalRuntime,
        attachment_id: contracts.AttachmentId,
    ) bool {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.input_mutex.lock();
        defer runtime_state.input_mutex.unlock();
        return runtime_state.input_ownership.attachmentFocused(attachment_id);
    }

    pub fn inputQueueSnapshot(runtime: *handle.TerminalRuntime) InputQueueSnapshot {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.input_mutex.lock();
        defer runtime_state.input_mutex.unlock();
        return .{
            .client_charge = runtime_state.input_queue.charge(.client),
            .bulk_reply_entries = runtime_state.input_queue.bulk_reply_charge.entries,
            .entry_count = runtime_state.input_queue.entryCount(),
            .focused_attachment_count = runtime_state.input_ownership.focusedCount(),
            .input_attachment_count = runtime_state.input_ownership.attachments.count(),
            .published_client_entries = runtime_state.input_queue.publishedCount(.client),
            .repair_charge = runtime_state.input_ownership.repairCharge(),
            .terminal_reply_charge = runtime_state.input_queue.charge(.terminal),
        };
    }

    /// Captures all composition-relevant runtime facts while following the
    /// runtime's canonical projection -> terminal -> input lock order. The
    /// value is an observation only; no semantic owner is duplicated.
    pub fn observe(runtime: *handle.TerminalRuntime) RuntimeObservation {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.projection_mutex.lock();
        defer runtime_state.projection_mutex.unlock();
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        failure_ops.waitForReaderCommitLocked(runtime_state);
        runtime_state.input_mutex.lock();
        defer runtime_state.input_mutex.unlock();

        return observeLocked(runtime_state);
    }

    pub fn checkInvariants(runtime: *handle.TerminalRuntime) InvariantError!void {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.projection_mutex.lock();
        defer runtime_state.projection_mutex.unlock();
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        failure_ops.waitForReaderCommitLocked(runtime_state);
        runtime_state.input_mutex.lock();
        defer runtime_state.input_mutex.unlock();

        const observation = observeLocked(runtime_state);
        if (!terminal_configuration.valid(observation.configuration)) {
            return error.InvalidRuntimeConfiguration;
        }
        if (!terminal_geometry.isValid(observation.geometry)) {
            return error.InvalidRuntimeGeometry;
        }
        if (!terminal_geometry.isValid(runtime_state.viewport_geometry)) {
            return error.InvalidRuntimeGeometry;
        }
        if (!terminal_theme.valid(observation.theme)) return error.InvalidRuntimeTheme;
        if (observation.input.client_charge.bytes > contracts.pending_input_capacity_bytes) {
            return error.ClientInputChargeOverflow;
        }
        if (observation.input.client_charge.entries > contracts.max_pending_client_input_entries or
            observation.input.terminal_reply_charge.entries >
                contracts.max_pending_terminal_reply_entries)
        {
            return error.InputQueueEntryCountMismatch;
        }
        if (observation.input.terminal_reply_charge.bytes >
            contracts.pending_terminal_reply_capacity_bytes)
        {
            return error.TerminalReplyChargeOverflow;
        }
        if (observation.input.client_charge.entries +
            observation.input.terminal_reply_charge.entries +
            observation.input.bulk_reply_entries != observation.input.entry_count)
        {
            return error.InputQueueEntryCountMismatch;
        }
        if (observation.input.repair_charge.bytes >
            contracts.pending_input_capacity_bytes -| observation.input.client_charge.bytes)
        {
            return error.RepairChargeOverflow;
        }
        if (observation.input.repair_charge.entries >
            contracts.max_pending_client_input_entries -| observation.input.client_charge.entries)
        {
            return error.RepairChargeEntryOverflow;
        }
        if (!runtime_state.input_ownership.invariantHolds() or
            observation.input.focused_attachment_count >
                observation.input.input_attachment_count)
        {
            return error.FocusOwnershipMismatch;
        }
        if (observation.failure_fenced and !observation.writer_stop) {
            return error.FailureFenceWithoutWriterStop;
        }
        switch (observation.completion.classification) {
            .pending => {},
            .normal => if (!observation.completion.child_exited or
                !observation.completion.pty_drained or
                !observation.completion.writer_stopped or
                observation.completion.exit_result == null)
            {
                return error.NormalCompletionIncomplete;
            },
            .failed => if (!observation.failure_fenced) {
                return error.FailedCompletionWithoutFence;
            },
        }

        var viewing_count: usize = 0;
        var selection_count: usize = 0;
        for (runtime_state.history.states.items, 0..) |history_state, index| {
            viewing_count += @intFromBool(history_state.demand == .viewing_history);
            selection_count += @intFromBool(history_state.selection_state.active());
            for (runtime_state.history.states.items[index + 1 ..]) |candidate| {
                if (candidate.attachment_id.eql(history_state.attachment_id)) {
                    return error.DuplicateHistoryAttachment;
                }
            }
            if (history_state.history_in_flight) |flight| {
                if (!flight.attachment_id.eql(history_state.attachment_id)) {
                    return error.HistoryFlightAttachmentMismatch;
                }
                if (flight.sequence == 0 or flight.sequence >= history_state.history_next_sequence) {
                    return error.HistoryFlightSequenceInvalid;
                }
            }
        }
        if (viewing_count != observation.history_viewing_count) {
            return error.HistoryViewingCountMismatch;
        }
        if (selection_count != observation.history_selection_count) {
            return error.HistorySelectionCountMismatch;
        }
    }

    pub fn hasHistoryAttachment(
        runtime: *handle.TerminalRuntime,
        attachment_id: contracts.AttachmentId,
    ) bool {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        failure_ops.waitForReaderCommitLocked(runtime_state);
        for (runtime_state.history.states.items) |history_state| {
            if (history_state.attachment_id.eql(attachment_id)) return true;
        }
        return false;
    }

    pub fn failureFenced(runtime: *handle.TerminalRuntime) bool {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        return runtime_state.failure_fenced;
    }

    pub fn releaseOutputForShutdown(runtime: *handle.TerminalRuntime) !void {
        const runtime_state = handle.stateFrom(runtime);
        lifecycle_ops.stopIoForShutdown(runtime_state);
        try lifecycle_ops.releaseOutputForShutdown(runtime_state);
    }

    pub fn resizeEffectInFlight(runtime: *handle.TerminalRuntime) bool {
        const runtime_state = handle.stateFrom(runtime);
        runtime_state.terminal_mutex.lock();
        defer runtime_state.terminal_mutex.unlock();
        return runtime_state.resize_effect_in_flight;
    }

    pub fn fenceResizeFailure(runtime: *handle.TerminalRuntime) void {
        resize_ops.fenceResizeFailure(handle.stateFrom(runtime));
    }

    fn observeLocked(runtime_state: *state.State) RuntimeObservation {
        const client_charge = runtime_state.input_queue.charge(.client);
        const terminal_reply_charge = runtime_state.input_queue.charge(.terminal);
        return .{
            .client_input_closed = runtime_state.client_input_closed,
            .completion = completion_ops.completion(runtime_state),
            .configuration = .{ .scrollback_bytes = runtime_state.scrollback_bytes },
            .containment_confirmed = runtime_state.containment_confirmed.load(.acquire),
            .failure_fenced = runtime_state.failure_fenced,
            .generation = runtime_state.generation,
            .geometry = .{
                .cell_pixel_height = runtime_state.cell_pixel_height,
                .cell_pixel_width = runtime_state.cell_pixel_width,
                .columns = runtime_state.terminal.cols,
                .rows = runtime_state.terminal.rows,
            },
            .history_attachment_count = runtime_state.history.states.items.len,
            .history_selection_count = runtime_state.history.selection_count,
            .history_viewing_count = runtime_state.history.viewing_count,
            .input = .{
                .bulk_reply_entries = runtime_state.input_queue.bulk_reply_charge.entries,
                .client_charge = client_charge,
                .entry_count = runtime_state.input_queue.entryCount(),
                .focused_attachment_count = runtime_state.input_ownership.focusedCount(),
                .input_attachment_count = runtime_state.input_ownership.attachments.count(),
                .published_client_entries = runtime_state.input_queue.publishedCount(.client),
                .repair_charge = runtime_state.input_ownership.repairCharge(),
                .terminal_reply_charge = terminal_reply_charge,
            },
            .projection_captured_generation = runtime_state.projection.captured_generation,
            .projection_captured_revision = runtime_state.projection.captured_revision,
            .projection_resident = runtime_state.projection.isResident(),
            .resize_fenced = runtime_state.resize_fenced.load(.acquire),
            .threads_joined = runtime_state.threads_joined,
            .theme = runtime_state.profile.themeDefaults(&runtime_state.terminal),
            .writer_stop = runtime_state.writer_stop,
        };
    }
} else struct {};
