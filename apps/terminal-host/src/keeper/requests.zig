//! The Keeper's requests, each applied to the table with its lock held: the Worker's registrations,
//! `status`, and recovery requests, and a registered Host's holding requests along the contract's
//! state table. Every kind of holding follows the same table; only its hold, its inspection, its
//! claim, and its release differ, and each platform's file applies those.

const std = @import("std");
const builtin = @import("builtin");
const keeper_protocol = @import("terminal-host-keeper-protocol");
const state = @import("state.zig");

const handles = state.handles;
/// The requests that depend on what a holding holds.
pub const held = if (builtin.os.tag == .windows) @import("requests_windows.zig") else @import("requests_posix.zig");

const message = keeper_protocol.message;
const Process = message.Process;
const RandomId = message.RandomId;
const Reason = message.Reason;
const Body = message.Reply.Body;
const Table = state.Table;
const Holding = state.Holding;
const Effects = state.Effects;

/// Applies one request from `peer` and returns its reply body; slices live in `arena`.
pub fn apply(
    table: *Table,
    arena: std.mem.Allocator,
    peer: state.Peer,
    request: message.Request.Body,
    effects: *Effects,
) error{OutOfMemory}!Body {
    const requester = peer.host orelse return switch (request) {
        .register_host => |process| registerHost(table, process),
        .unregister_host => |process| unregisterHost(table, process, effects),
        .status => |after| status(table, arena, after, peer.capabilities),
        .assign => |assign| assignRequest(table, assign),
        .discard => |holding| discardRequest(table, holding, effects),
        else => refused(.wrong_role),
    };
    switch (request) {
        .mark, .@"resume", .inspect, .claim, .decline, .release, .keep_journal => {},
        else => if (!held.hostRequest(request)) return refused(.wrong_role),
    }
    // A Host that ended while its request was in flight only lets go: what it took over now would
    // name an owner that never answers for it.
    if (!liveHost(table, requester) and !(request == .release and table.findHost(requester) != null))
        return refused(.not_registered);
    return switch (request) {
        .mark => |mark| markRequest(table, requester, mark),
        .@"resume" => |marked| resumeRequest(table, requester, marked),
        .inspect => |marked| try inspectRequest(table, arena, peer, marked, effects),
        .claim => |claim| claimRequest(table, peer, claim, effects),
        .decline => |marked| declineRequest(table, requester, marked),
        .release => |holding| releaseRequest(table, requester, holding, effects),
        .keep_journal => |keep| keepJournalRequest(table, requester, keep, effects),
        else => try held.apply(table, arena, requester, request, effects),
    };
}

fn registerHost(table: *Table, process: Process) Body {
    if (table.findHost(process) != null) return .register_host;
    if (table.lifecycle != .ready) return refused(.draining);
    if (table.registered_hosts >= message.maximum_hosts) return refused(.capacity);
    const index = for (table.hosts, 0..) |slot, index| {
        if (slot == null) break index;
    } else return refused(.capacity);
    const handle = handles.openHost(process) catch |err| return refused(switch (err) {
        error.HandleFailed => .handle_failed,
        error.IdentityMismatch => .identity_mismatch,
    });
    const context = (@as(usize, table.host_generations[index]) << 16) | index;
    const wait = handles.watchEnd(handle, state.hostEnded, context) orelse {
        handles.closeHost(handle);
        return refused(.handle_failed);
    };
    table.hosts[index] = .{ .process = process, .handle = handle, .wait = wait };
    table.registered_hosts += 1;
    return .register_host;
}

fn unregisterHost(table: *Table, process: Process, effects: *Effects) Body {
    const index = table.findHost(process) orelse return .unregister_host;
    for (table.holdings[0..table.holding_count]) |*holding| {
        if (holding.owner.eql(process)) return refused(.holding_exists);
        if (holding.mark) |mark| if (mark.target.eql(process)) return refused(.holding_exists);
    }
    if (table.extra.reserves(process)) return refused(.holding_exists);
    for (table.holdings[0..table.holding_count]) |*holding| {
        if (holding.claimed) |claimed| if (claimed.from.eql(process)) {
            holding.claimed = null;
        };
    }
    table.closeHostConnections(process.pid);
    effects.host = table.forget(index);
    return .unregister_host;
}

/// One page of holdings after `after`, of the kinds the Worker's connection negotiated.
fn status(table: *Table, arena: std.mem.Allocator, after: ?RandomId, capabilities: keeper_protocol.Capabilities) error{OutOfMemory}!Body {
    var start: usize = 0;
    if (after) |last| {
        while (start < table.holding_count and
            !std.mem.lessThan(u8, &last, &table.holdings[start].id)) start += 1;
    }
    var listed: std.ArrayList(message.HoldingEntry) = try .initCapacity(arena, message.maximum_status_entries);
    var more = false;
    for (table.holdings[start..table.holding_count]) |*holding| {
        if (!holding.content.listedTo(capabilities)) continue;
        if (listed.items.len == message.maximum_status_entries) {
            more = true;
            break;
        }
        listed.appendAssumeCapacity(.{
            .holding = holding.id,
            .owner = holding.owner,
            .state = holding.state(),
            .target = if (holding.mark) |mark| mark.target else null,
            .facts = try holding.content.view(arena),
            .journal = capabilities.journal and holding.journal != null,
        });
    }
    const entries = listed.items;
    var hosts: ?[]message.HostEntry = null;
    if (after == null) {
        const list = try arena.alloc(message.HostEntry, table.registered_hosts);
        var count: usize = 0;
        for (table.hosts) |slot| if (slot) |host| {
            list[count] = .{ .process = host.process, .ended = host.ended };
            count += 1;
        };
        hosts = list[0..count];
    }
    const next: ?RandomId = if (more) entries[entries.len - 1].holding else null;
    return .{ .status = .{ .holdings = entries, .hosts = hosts, .next = next } };
}

pub fn insert(table: *Table, index: usize, holding: Holding) void {
    std.mem.copyBackwards(
        Holding,
        table.holdings[index + 1 .. table.holding_count + 1],
        table.holdings[index..table.holding_count],
    );
    table.holdings[index] = holding;
    table.holding_count += 1;
}

/// Whether `requester` holds `holding` again, as a Host does for each terminal and program it runs
/// once it opened a connection anew. That it runs what the holding names settles what became of a
/// move while its last connection failed: a mark it set was given up, and a claim made from it was
/// undone, which the claimant confirmed before this Host went on, so the holding comes back.
pub fn holdAgain(table: *Table, holding: *Holding, requester: Process, effects: *Effects) bool {
    if (holding.owner.eql(requester)) {
        holding.mark = null;
        return true;
    }
    const claimed = holding.claimed orelse return false;
    if (!claimed.from.eql(requester)) return false;
    const claimant = holding.owner;
    holding.owner = requester;
    holding.mark = null;
    holding.claimed = null;
    holding.orphaned = false;
    effects.host = table.forgetIfEndedAndUnnamed(claimant);
    return true;
}

fn markRequest(table: *Table, requester: Process, mark: message.Mark) Body {
    const holding = table.find(mark.holding) orelse return refused(.unknown_holding);
    if (!holding.owner.eql(requester)) return refused(.not_owner);
    if (holding.mark) |current| {
        if (std.mem.eql(u8, &current.id, &mark.mark) and current.target.eql(mark.target)) return .mark;
        return refused(.marked);
    }
    if (mark.target.eql(requester)) return refused(.not_registered);
    const target = table.findHost(mark.target) orelse return refused(.not_registered);
    if (table.hosts[target].?.ended) return refused(.not_registered);
    holding.mark = .{ .id = mark.mark, .target = mark.target };
    return .mark;
}

fn resumeRequest(table: *Table, requester: Process, marked: message.Marked) Body {
    const holding = table.find(marked.holding) orelse return refused(.unknown_holding);
    if (consumedBy(holding, marked.mark)) |claimed| {
        if (claimed.from.eql(requester)) return .{ .@"resume" = .claimed };
    }
    if (!holding.owner.eql(requester)) return refused(.not_owner);
    if (holding.mark) |current| {
        if (!std.mem.eql(u8, &current.id, &marked.mark)) return refused(.stale_mark);
        holding.mark = null;
    }
    return .{ .@"resume" = .resumed };
}

fn inspectRequest(
    table: *Table,
    arena: std.mem.Allocator,
    peer: state.Peer,
    marked: message.Marked,
    effects: *Effects,
) error{OutOfMemory}!Body {
    const holding = table.find(marked.holding) orelse return refused(.unknown_holding);
    if (currentMark(holding, marked.mark) == null) return refused(.stale_mark);
    if (!holding.mark.?.target.eql(peer.host.?)) return refused(.not_target);
    return held.inspect(holding, if (peer.capabilities.journal) holding.journal else null, arena, effects);
}

fn claimRequest(table: *Table, peer: state.Peer, claim: message.Claim, effects: *Effects) Body {
    const requester = peer.host.?;
    const holding = table.find(claim.holding) orelse return refused(.unknown_holding);
    if (consumedBy(holding, claim.mark) != null and holding.owner.eql(requester)) return .claim;
    if (currentMark(holding, claim.mark) == null) return refused(.stale_mark);
    if (!holding.mark.?.target.eql(requester)) return refused(.not_target);
    if (held.claim(holding, claim)) |reason| return refused(reason);
    const previous = holding.owner;
    holding.owner = requester;
    holding.claimed = .{ .from = previous, .mark = claim.mark };
    holding.mark = null;
    holding.orphaned = false;
    // The journal stays until its claimant hands on its own, which takes a moment, and one that
    // hands on none would leave an old one standing.
    if (!peer.capabilities.journal) dropJournal(holding, effects);
    effects.host = table.forgetIfEndedAndUnnamed(previous);
    return .claim;
}

/// The owner's journal of a terminal it holds, in place of the one before. A marked holding stands
/// still: its target pulls the journal by the value `inspect` named, which must name it until then.
fn keepJournalRequest(table: *Table, requester: Process, keep: message.KeepJournal, effects: *Effects) Body {
    const holding = table.find(keep.holding) orelse return refused(.unknown_holding);
    if (!holding.owner.eql(requester)) return refused(.not_owner);
    if (holding.mark != null) return refused(.marked);
    if (!holding.content.isTerminal()) return refused(.identity_mismatch);
    const journal = held.takeJournal(table, requester, keep, effects) catch |err| return refused(switch (err) {
        error.HandleFailed => .handle_failed,
        error.IdentityMismatch => .identity_mismatch,
    });
    dropJournal(holding, effects);
    holding.journal = journal;
    return .keep_journal;
}

fn dropJournal(holding: *Holding, effects: *Effects) void {
    effects.journal = holding.journal;
    holding.journal = null;
}

fn declineRequest(table: *Table, requester: Process, marked: message.Marked) Body {
    const holding = table.find(marked.holding) orelse return refused(.unknown_holding);
    if (currentMark(holding, marked.mark)) |current| {
        if (!current.target.eql(requester)) return refused(.not_target);
        // A quiesced holding returns to its owner; an orphaned one stays orphaned.
        holding.mark = null;
        return .{ .decline = .declined };
    }
    if (consumedBy(holding, marked.mark) != null and holding.owner.eql(requester)) {
        return .{ .decline = .claimed };
    }
    return .{ .decline = .declined };
}

fn releaseRequest(table: *Table, requester: Process, id: RandomId, effects: *Effects) Body {
    const position = table.search(id);
    if (!position.found) return .release;
    const holding = &table.holdings[position.index];
    if (!holding.owner.eql(requester)) return refused(.not_owner);
    if (holding.mark != null) return refused(.marked);
    if (held.released(table, holding)) |reason| return refused(reason);
    remove(table, position.index, effects);
    return .release;
}

/// Takes the holding at `index` out of the table and leaves what it held to `effects`.
fn remove(table: *Table, index: usize, effects: *Effects) void {
    effects.released = table.holdings[index].content;
    dropJournal(&table.holdings[index], effects);
    std.mem.copyForwards(
        Holding,
        table.holdings[index .. table.holding_count - 1],
        table.holdings[index + 1 .. table.holding_count],
    );
    table.holding_count -= 1;
}

/// Recovery: the Worker names the live Host that may claim an orphaned holding, under a mark it
/// mints. The mark the owner left when it ended is replaced: its target can no longer claim under it.
fn assignRequest(table: *Table, assign: message.Mark) Body {
    const holding = table.find(assign.holding) orelse return refused(.unknown_holding);
    if (!holding.orphaned) return refused(.not_orphaned);
    if (!liveHost(table, assign.target)) return refused(.not_registered);
    holding.mark = .{ .id = assign.mark, .target = assign.target };
    return .assign;
}

/// Closes an orphaned holding's duplicates, which ends its program once no other process holds its
/// Job, while no live Host may still claim it.
fn discardRequest(table: *Table, id: RandomId, effects: *Effects) Body {
    const position = table.search(id);
    if (!position.found) return .discard;
    const holding = &table.holdings[position.index];
    if (!holding.orphaned) return refused(.not_orphaned);
    if (holding.mark) |current| if (liveHost(table, current.target)) return refused(.marked);
    if (held.released(table, holding)) |reason| return refused(reason);
    const owner = holding.owner;
    remove(table, position.index, effects);
    effects.host = table.forgetIfEndedAndUnnamed(owner);
    return .discard;
}

/// Whether `process` is a registered Host that has not ended.
pub fn liveHost(table: *const Table, process: Process) bool {
    const index = table.findHost(process) orelse return false;
    return !table.hosts[index].?.ended;
}

pub fn refused(reason: Reason) Body {
    return .{ .refused = reason };
}

fn currentMark(holding: *const Holding, id: RandomId) ?state.Mark {
    const mark = holding.mark orelse return null;
    return if (std.mem.eql(u8, &mark.id, &id)) mark else null;
}

fn consumedBy(holding: *const Holding, id: RandomId) ?state.Claimed {
    const claimed = holding.claimed orelse return null;
    return if (std.mem.eql(u8, &claimed.mark, &id)) claimed else null;
}
