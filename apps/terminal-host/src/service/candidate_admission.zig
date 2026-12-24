//! The Host's acceptor side of the `OBHS` handshake on its broker endpoint. Every connection's
//! first frame is judged here before any OBTP byte: an admitted Worker offer continues as the
//! single Worker session, and a control request gets its one reply. The decision reads only the
//! build's identity and an explicit `Facts` snapshot, never `HostService`, so the dispatch thread
//! and the control lanes share it.

const std = @import("std");
const builtin = @import("builtin");
const build_options = @import("build-options");
const handshake = @import("terminal-host-handshake");
const platform = @import("terminal-host-platform");

const host_lifecycle = @import("host_lifecycle.zig");

const message = handshake.message;

pub const product_version: []const u8 = build_options.host_version;
pub const environment: []const u8 = build_options.environment;
const build: message.Build = .{ .commit = build_options.source_commit };

/// This build's `worker-host` acceptor profile, with `handover` where its conpty can take a moved
/// terminal.
pub fn profile() handshake.admission.Profile {
    return handshake.registry.workerHostProfile(product_version, build, environment, platform.keeper.takesMoves());
}

/// What a reply reports about the Host when it is composed.
pub const Facts = struct {
    terminals: u32,
    state: host_lifecycle.State,
    /// The turns the dispatch loop has completed, which `query` reports as `dispatch-progress`.
    dispatch_turns: u64,
};

/// The processor time and memory a `query` that asks for `usage` reports.
pub const Usage = platform.process.Usage;

/// The largest integer a reply reports, such as `dispatch-progress`: the largest every reader holds
/// exactly.
const maximum_wire_integer: u64 = (1 << 53) - 1;
const dispatch_progress_name = "dispatch-progress";
/// The `query` extension that asks a Host for its usage, and the `query-result` extension that
/// reports it.
const usage_name = "usage";

/// TH-003 handoff between the control lanes and the dispatch thread. The dispatch thread
/// publishes its latest `Facts`, and a lane replies from them, never from `HostService`, so a
/// reply may lag the live terminal count by one dispatch iteration. A lane posts `drain` or `exit`
/// instead of performing it: the dispatch thread applies posted requests between two Worker
/// requests and publishes the resulting state, and the lane answers once that state shows its
/// request applied. States only move forward, so the lane cannot miss that moment.
pub const LaneHandoff = struct {
    terminals: std.atomic.Value(u32) = .init(0),
    state: std.atomic.Value(host_lifecycle.State) = .init(.ready),
    dispatch_turns: std.atomic.Value(u64) = .init(0),
    /// One bit per request; lanes set them and only the dispatch thread clears them.
    posted: std.atomic.Value(u8) = .init(0),
    /// How many `usage` samples lanes have asked for; each ask's ticket is its count.
    usage_asked: std.atomic.Value(u64) = .init(0),
    /// Guards `usage_answered` and `usage_sample`, which only the dispatch thread writes and lanes
    /// read together.
    usage_lock: platform.thread_sync.Mutex = .{},
    /// The tickets the latest sample answers: every ask up to this count.
    usage_answered: u64 = 0,
    usage_sample: Usage = .{},

    /// Called only by the dispatch thread.
    pub fn publish(self: *LaneHandoff, facts: Facts) void {
        self.terminals.store(facts.terminals, .release);
        self.state.store(facts.state, .release);
        self.dispatch_turns.store(facts.dispatch_turns, .release);
    }

    pub fn load(self: *const LaneHandoff) Facts {
        return .{
            .terminals = self.terminals.load(.acquire),
            .state = self.state.load(.acquire),
            .dispatch_turns = self.dispatch_turns.load(.acquire),
        };
    }

    /// Posts `request` for the dispatch thread; posting a pending request again changes nothing.
    pub fn post(self: *LaneHandoff, request: host_lifecycle.Request) void {
        _ = self.posted.fetchOr(requestBit(request), .acq_rel);
    }

    /// Takes every posted request. Called only by the dispatch thread.
    pub fn take(self: *LaneHandoff) Posted {
        return .{ .bits = self.posted.swap(0, .acq_rel) };
    }

    /// Asks the dispatch thread for a usage sample; the ticket names this ask.
    pub fn askUsage(self: *LaneHandoff) u64 {
        return self.usage_asked.fetchAdd(1, .acq_rel) + 1;
    }

    /// The latest sample once it was taken after the ask `ticket`, or null until one is.
    pub fn usageAnswering(self: *LaneHandoff, ticket: u64) ?Usage {
        self.usage_lock.lock();
        defer self.usage_lock.unlock();
        return if (self.usage_answered >= ticket) self.usage_sample else null;
    }

    /// Takes one sample from `service` for every ask since the last sample. Called only by the
    /// dispatch thread, which alone writes `usage_answered`, so its unlocked read here is current.
    pub fn answerUsage(self: *LaneHandoff, service: anytype) void {
        const asked = self.usage_asked.load(.acquire);
        if (asked == self.usage_answered) return;
        const sample = service.usage();
        self.usage_lock.lock();
        defer self.usage_lock.unlock();
        self.usage_answered = asked;
        self.usage_sample = sample;
    }
};

pub const Posted = struct {
    bits: u8,

    pub fn contains(self: Posted, request: host_lifecycle.Request) bool {
        return self.bits & requestBit(request) != 0;
    }
};

fn requestBit(request: host_lifecycle.Request) u8 {
    return @as(u8, 1) << @intFromEnum(request);
}

pub const Reply = struct {
    /// The caller-owned frame to send.
    frame: []u8,
    kind: Kind,
    /// Whether an accepted session's answer lists `keeper`.
    keeper: bool = false,
    /// Whether an accepted session's answer lists `handover`.
    handover: bool = false,
    /// Whether an accepted session's answer lists `recovery`.
    recovery: bool = false,
    /// Whether an accepted session's answer lists `background-programs`.
    programs: bool = false,
    /// Whether an accepted session's answer lists `terminal-processes`.
    processes: bool = false,
    /// Whether an accepted session's answer lists `spawn-failure-reason`.
    spawn_reasons: bool = false,
    /// Whether an accepted session's answer lists `managed-fish`.
    managed_fish: bool = false,

    pub const Kind = enum {
        /// The connection continues as the Worker session.
        session,
        /// An offer, or a payload that decodes as no message, was rejected; close after `frame`.
        offer_refused,
        /// A control request got its one reply; close after `frame`.
        request_answered,
    };
};

/// How to answer one candidate.
pub const Judgment = union(enum) {
    /// Send this reply.
    reply: Reply,
    /// A `drain` or `exit` request passed admission. Have the dispatch thread apply it, then send
    /// `performed` with the state that shows it applied.
    perform: host_lifecycle.Request,
    /// A `query` that asks for `usage` passed admission. Have the dispatch thread sample the Host's
    /// usage, then send `queried` with that sample, or with none when no sample came in time.
    sample_usage,
};

pub const RespondError = error{ OutOfMemory, InvalidReply };

/// Judges one candidate payload. Only the dispatch thread, while no Worker session exists, passes
/// `session_slot_free`; a control lane is itself the free control slot.
pub fn respond(
    allocator: std.mem.Allocator,
    payload: []const u8,
    facts: Facts,
    session_slot_free: bool,
) RespondError!Judgment {
    var arena_state = std.heap.ArenaAllocator.init(allocator);
    defer arena_state.deinit();
    const arena = arena_state.allocator();
    const host = profile();
    const candidate = handshake.decode.initiatorPayload(arena, payload) catch |err| switch (err) {
        error.OutOfMemory => return error.OutOfMemory,
        error.Encoding, error.Message => return .{ .reply = .{
            .frame = try rejection(allocator, .malformed),
            .kind = .offer_refused,
        } },
    };
    const decision = try host.decide(arena, candidate, .{
        .session_slot_free = session_slot_free,
        .control_slot_free = true,
        .state = facts.state.processState(),
    });
    const reply: message.AcceptorMessage = switch (decision) {
        .accept => |answer| .{ .answer = answer },
        .reject => |refusal| .{ .rejection = refusal },
        .unsupported => |unsupported| .{ .unsupported = unsupported },
        .serve => |request| switch (request) {
            .query => return if (asksUsage(candidate))
                .sample_usage
            else
                .{ .reply = try queried(allocator, facts, null) },
            .drain => return .{ .perform = .drain },
            .exit => return .{ .perform = .exit },
        },
    };
    const kind: Reply.Kind = switch (decision) {
        .accept => .session,
        else => switch (candidate) {
            .offer => .offer_refused,
            .request, .unknown_request => .request_answered,
        },
    };
    const negotiated: []const []const u8 = switch (decision) {
        .accept => |answer| answer.capabilities,
        else => &.{},
    };
    return .{ .reply = .{
        .frame = try encodeReply(allocator, reply),
        .kind = kind,
        .keeper = lists(negotiated, "keeper"),
        .handover = lists(negotiated, "handover"),
        .recovery = lists(negotiated, "recovery"),
        .programs = lists(negotiated, "background-programs"),
        .processes = lists(negotiated, "terminal-processes"),
        .spawn_reasons = lists(negotiated, "spawn-failure-reason"),
        .managed_fish = lists(negotiated, "managed-fish"),
    } };
}

/// The one reply to a `query`: the Host's own entry and its `dispatch-progress`, with `usage` when
/// a sample is given.
pub fn queried(allocator: std.mem.Allocator, facts: Facts, usage: ?Usage) RespondError!Reply {
    var arena_state = std.heap.ArenaAllocator.init(allocator);
    defer arena_state.deinit();
    const arena = arena_state.allocator();
    const host = profile();
    // The Host lists only the connection kind it accepts; it takes part in no delivery.
    const connections = [_]message.ConnectionEntry{.{
        .kind = handshake.registry.worker_host.name,
        .generations = handshake.registry.worker_host.generations,
        .capabilities = host.capabilities,
    }};
    const processes = [_]message.ProcessEntry{.{
        .role = .terminal_host,
        .product_version = product_version,
        .build = build,
        .environment = environment,
        .pid = processId(),
        .state = facts.state.processState(),
        .terminals = facts.terminals,
        .connections = &connections,
    }};
    const sample = usage orelse Usage{};
    // Members in bytewise name order, as every `extensions` object keeps them.
    const sample_members = [_]handshake.json.Member{
        .{ .name = "memory", .value = .{ .number = try wireInteger(arena, sample.memory_bytes) } },
        .{ .name = "processor", .value = .{ .number = try wireInteger(arena, sample.processor_us) } },
    };
    const members = [_]handshake.json.Member{
        .{ .name = dispatch_progress_name, .value = .{ .number = try wireInteger(arena, facts.dispatch_turns) } },
        .{ .name = usage_name, .value = .{ .object = &sample_members } },
    };
    const reply: message.AcceptorMessage = .{ .query_result = .{
        .processes = &processes,
        .restart_keeps_terminals = null,
        .extensions = if (usage == null) members[0..1] else &members,
    } };
    return .{ .frame = try encodeReply(allocator, reply), .kind = .request_answered };
}

/// Whether `candidate` is a request whose `extensions` hold `usage` as `true`.
fn asksUsage(candidate: message.InitiatorMessage) bool {
    const request = switch (candidate) {
        .request => |request| request,
        .offer, .unknown_request => return false,
    };
    for (request.extensions) |member| {
        if (!std.mem.eql(u8, member.name, usage_name)) continue;
        return switch (member.value) {
            .boolean => |asked| asked,
            else => false,
        };
    }
    return false;
}

/// `value` as a JSON integer no larger than every reader holds exactly.
fn wireInteger(arena: std.mem.Allocator, value: u64) error{OutOfMemory}![]const u8 {
    return std.fmt.allocPrint(arena, "{d}", .{@min(value, maximum_wire_integer)});
}

fn lists(capabilities: []const []const u8, name: []const u8) bool {
    for (capabilities) |capability| if (std.mem.eql(u8, capability, name)) return true;
    return false;
}

/// The one reply to a `drain` or `exit` request, once `state` shows it applied.
pub fn performed(
    allocator: std.mem.Allocator,
    request: host_lifecycle.Request,
    state: host_lifecycle.State,
) RespondError!Reply {
    std.debug.assert(host_lifecycle.applied(state, request));
    const reply: message.AcceptorMessage = switch (request) {
        .drain => .{ .drain_result = .{ .state = state.processState() } },
        .exit => .{ .exit_result = .{} },
    };
    return .{ .frame = try encodeReply(allocator, reply), .kind = .request_answered };
}

/// The rejection for a candidate that never produced a decodable frame: `malformed` for a foreign
/// protocol or an out-of-bounds length, `timeout` when the candidate deadline passed.
pub fn rejection(allocator: std.mem.Allocator, reason: message.RejectionReason) RespondError![]u8 {
    return encodeReply(allocator, .{ .rejection = profile().reject(reason) });
}

fn encodeReply(allocator: std.mem.Allocator, reply: message.AcceptorMessage) RespondError![]u8 {
    return handshake.encode.acceptorFrame(allocator, reply) catch |err| switch (err) {
        error.OutOfMemory => error.OutOfMemory,
        // Build options and decoded names already satisfy every grammar; a refusal is a bug that
        // closes this connection instead of ending the Host.
        error.InvalidMessage, error.PayloadTooLarge => error.InvalidReply,
    };
}

fn processId() u32 {
    return switch (builtin.os.tag) {
        .windows => std.os.windows.GetCurrentProcessId(),
        else => @intCast(std.c.getpid()),
    };
}
