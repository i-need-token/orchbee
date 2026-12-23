//! The `terminal-processes` capability: what the programs of this Host's terminals are, what they
//! use, and which TCP ports they listen on, and ending one of them. A read never waits for the
//! computer: it answers the latest finished sample at once and has the sampler read the next.

const std = @import("std");

const control = @import("terminal-host-control");
const core_module = @import("terminal-host-core").state;
const host_outgoing = @import("../outgoing.zig");
const host_request_context = @import("../request_context.zig");
const host_response = @import("../response.zig");
const identifiers = @import("terminal-host-model").identifiers;
const platform = @import("terminal-host-platform");
const protocol = @import("terminal-protocol");
const Sampler = @import("sampler.zig").Sampler;

const decode = control.decode.processes;
const encode = control.encode.processes;
const process_table = platform.process_table;
const MessageKind = protocol.MessageKind;
const Outgoing = host_outgoing.Outgoing;

pub const ProcessTable = struct {
    allocator: std.mem.Allocator,
    negotiated: bool = false,
    sampler: ?*Sampler = null,
    /// The last sequence a sample had, so one is never given twice.
    sequence: u64 = 0,

    pub fn init(allocator: std.mem.Allocator) ProcessTable {
        return .{ .allocator = allocator };
    }

    pub fn admit(self: *ProcessTable, negotiated: bool) void {
        self.negotiated = negotiated;
    }

    pub fn forSession(self: *ProcessTable) ?*ProcessTable {
        return if (self.negotiated) self else null;
    }

    pub fn teardown(self: *ProcessTable) void {
        if (self.sampler) |sampler| self.sequence = sampler.stop();
        self.sampler = null;
    }

    /// Releases a sampler nobody has used for a while.
    pub fn settle(self: *ProcessTable) void {
        const sampler = self.sampler orelse return;
        if (sampler.enter()) sampler.mutex.unlock() else self.teardown();
    }

    /// The sampler, started when none runs, with its `mutex` held.
    fn entered(self: *ProcessTable) !*Sampler {
        while (true) {
            const sampler = self.sampler orelse started: {
                const sampler = try Sampler.start(self.allocator, self.sequence);
                self.sampler = sampler;
                break :started sampler;
            };
            if (sampler.enter()) return sampler;
            self.teardown();
        }
    }

    pub fn handle(
        self: *ProcessTable,
        context: *host_request_context.Context,
        operation: protocol.RequestOperation,
        envelope: protocol.EnvelopeSummary,
        correlation_id: identifiers.IdentifierBytes,
        outgoing: *Outgoing,
    ) !void {
        if (!try context.requireControl(envelope, correlation_id, outgoing)) return;
        switch (operation) {
            .read_processes => {
                var decoded = decode.decodeRead(context.allocator, envelope.payload) catch |err|
                    return context.rejectControlDecode(outgoing, correlation_id, err, "ReadProcesses payload is invalid");
                defer decoded.deinit();
                const payload = self.read(context, decoded.value) catch |err| return switch (err) {
                    error.OutOfMemory, error.WriteFailed, error.NoSpaceLeft => error.OutOfMemory,
                    else => context.addFailure(outgoing, correlation_id, "resource-exhausted", "The Host could not read its processes now", true),
                };
                defer context.allocator.free(payload);
                _ = try host_response.appendControlSuccess(
                    outgoing,
                    .{ .kind = MessageKind.read_processes },
                    payload,
                    host_response.responseDelivery(correlation_id, context.hostEpoch()),
                );
            },
            .end_processes => {
                var decoded = decode.decodeEnd(context.allocator, envelope.payload) catch |err|
                    return context.rejectControlDecode(outgoing, correlation_id, err, "EndProcesses payload is invalid");
                defer decoded.deinit();
                try self.end(context, &decoded.value, correlation_id, outgoing);
            },
            else => unreachable,
        }
    }

    fn read(self: *ProcessTable, context: *host_request_context.Context, request: decode.Read) ![]u8 {
        const sampler = try self.entered();
        defer sampler.mutex.unlock();
        sampler.touch();
        if (request.after == null and sampler.due(request.others)) {
            var roster: process_table.Roster = .{ .allocator = self.allocator };
            errdefer roster.deinit();
            try context.runtime_aggregate.enrollTerminals(&roster);
            sampler.want(roster, request.others);
        }
        const finished = sampler.sampleAt(if (request.after) |after| after.sample else null) orelse
            return context.allocator.dupe(u8, encode.none);
        const sample = &finished.sample;
        // A page of a sample no longer kept starts over with the latest, and a reader that has the
        // latest whole gets no rows of it again.
        const offset: usize = if (request.after) |after|
            if (after.sample == sample.sequence) after.offset else 0
        else if (request.known == sample.sequence) std.math.maxInt(usize) else 0;
        return encode.page(context.allocator, sample, finished.at_ns / std.time.ns_per_us, offset, request.known);
    }

    fn end(
        self: *ProcessTable,
        context: *host_request_context.Context,
        request: *const decode.End,
        correlation_id: identifiers.IdentifierBytes,
        outgoing: *Outgoing,
    ) !void {
        var outcomes: [decode.max_ended_processes]process_table.Ended = undefined;
        for (request.processes(), outcomes[0..request.count]) |process, *outcome| {
            const identity: process_table.Identity = .{ .pid = process.pid, .creation_time = process.creation_time };
            outcome.* = switch (request.owner) {
                .terminal => |id| ended: {
                    const contained = context.runtime_aggregate.endTerminalProcess(
                        context.allocator,
                        core_module.TerminalId{ .bytes = id },
                        identity,
                        request.force,
                    ) orelse return context.addFailure(outgoing, correlation_id, "missing-resource", "terminal is absent", false);
                    // The terminal contains none of the commands of Codex a sample lists under it.
                    if (contained != .foreign or !self.lists(id, identity)) break :ended contained;
                    break :ended process_table.end(context.allocator, .listed, identity, request.force);
                },
                .environment => |environment| process_table.end(context.allocator, .{ .environment = environment }, identity, request.force),
            };
            if (comptime process_table.ends_gracefully) if (outcome.* == .ended and !request.force) self.expectEnd(identity);
        }
        const payload = try encode.ended(context.allocator, outcomes[0..request.count]);
        defer context.allocator.free(payload);
        _ = try host_response.appendControlSuccess(
            outgoing,
            .{ .kind = MessageKind.end_processes },
            payload,
            host_response.responseDelivery(correlation_id, context.hostEpoch()),
        );
    }

    fn lists(self: *ProcessTable, id: [16]u8, identity: process_table.Identity) bool {
        const sampler = self.entered() catch return false;
        defer sampler.mutex.unlock();
        return sampler.lists(id, identity);
    }

    /// Has the sampler force the end of a process that ignores the request to stop.
    fn expectEnd(self: *ProcessTable, identity: process_table.Identity) void {
        const sampler = self.entered() catch return;
        defer sampler.mutex.unlock();
        sampler.expectEnd(identity);
    }
};
