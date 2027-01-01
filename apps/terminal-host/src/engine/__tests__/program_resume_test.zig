//! Program Resume: the proof and the rules of a report against the specification's own examples, and
//! which process's report a terminal holds while it runs, is reset, and moves.
const harness = @import("runtime_harness.zig");
const fixture = @import("handover_fixture.zig");
const ScriptedOutput = @import("scripted_output.zig").ScriptedOutput;
const std = harness.std;
const builtin = harness.target_builtin;
const program_resume = harness.engine_boundary.testing.program_resume;
const resume_evidence = harness.model_boundary.resume_evidence;
const TerminalRuntime = harness.TerminalRuntime;
const allocator = std.testing.allocator;

const now = 1_795_543_200;
const window: program_resume.Window = .between(now * std.time.ns_per_s, now * std.time.ns_per_s);
const test_token: program_resume.Token = "test-token_0123456789-abcdefghij".*;

/// `pairs` followed by the mac that proves them with `token`.
fn signed(buffer: []u8, token: []const u8, pairs: []const u8) []const u8 {
    var hash: std.crypto.hash.sha2.Sha256 = .init(.{});
    hash.update(pairs);
    hash.update(":");
    hash.update(token);
    return std.fmt.bufPrint(buffer, "{s}:mac={x}", .{ pairs, hash.finalResult() }) catch unreachable;
}

test "OSC 7577 proof accepts the specification's examples and nothing altered" {
    const token = "dummy-token-replace-me";
    const examples = [_][]const u8{
        "pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,L2hvbWUvdXNlci8ubG9jYWwvc3RhdGUvbnZpbS9zZXNzaW9ucy84ZjJjMWQudmlt:mac=9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b",
        "pid=74877:time=1795543200:clear=1:mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93",
        "pid=74877:time=1795543200:argv=bGF6eWdpdA==:cwd=L2hvbWUvdXNlci9zcmMvcHJvamVjdA==:mac=35cb909805c380336efd3689a125acc774a9dec8422a1d21492ebec06ca758e1",
        "pid=90412:time=1795543200:argv=cmVzdW1lLXdyYXA=,c3No,ZGV2Ym94:mac=e76149d0ba54a83570ffab0583867dacdfa23928ba9d18604f0badea88b62b65",
    };
    for (examples) |body| {
        const pairs = program_resume.proven(body, token) orelse return error.NotProven;
        try std.testing.expect(std.mem.startsWith(u8, body, pairs) and std.mem.startsWith(u8, body[pairs.len..], ":mac="));
        try std.testing.expect(program_resume.proven(body, "another-token-of-22-ch") == null);
        try std.testing.expect(program_resume.proven(pairs, token) == null);
        var altered: [256]u8 = undefined;
        @memcpy(altered[0..body.len], body);
        for (0..body.len) |index| {
            altered[index] ^= 0x01;
            defer altered[index] ^= 0x01;
            try std.testing.expect(program_resume.proven(altered[0..body.len], token) == null);
        }
        // The mac is the last key.
        const moved = try std.fmt.bufPrint(&altered, "{s}:{s}", .{ body[pairs.len + 1 ..], pairs });
        try std.testing.expect(program_resume.proven(moved, token) == null);
    }
}

test "OSC 7577 report replaces, clears, withdraws, or leaves what its process said before" {
    const Outcome = union(enum) { command: resume_evidence.Command, nothing, unknown, unchanged };
    const windows = builtin.os.tag == .windows;
    const nvim: Outcome = .{ .command = .{ .words = "nvim", .directory = null } };
    const cases = [_]struct { pairs: []const u8, outcome: Outcome }{
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==,LVM=,L3gvcy52aW0=", .outcome = .{ .command = .{ .words = "nvim\x00-S\x00/x/s.vim", .directory = null } } },
        // Keys come in any order, padding is optional, and a later argument may be empty.
        .{ .pairs = "argv=bnZpbQ,:time=1795543259:pid=7", .outcome = .{ .command = .{ .words = "nvim\x00", .directory = null } } },
        // An unknown key means nothing unless `need` names it.
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:later=x:need=argv,cwd,mac", .outcome = nvim },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:need=later", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:clear=1", .outcome = .nothing },
        // A directory, and a program with one, is absolute on the system it runs on.
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:cwd=L3NyYw==", .outcome = if (windows) .unknown else .{ .command = .{ .words = "nvim", .directory = "/src" } } },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:cwd=QzpcYmlu", .outcome = if (windows) .{ .command = .{ .words = "nvim", .directory = "C:\\bin" } } else .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=L2Jpbi9waQ==", .outcome = if (windows) .unknown else .{ .command = .{ .words = "/bin/pi", .directory = null } } },
        .{ .pairs = "pid=7:time=1795543200:argv=QzpwaQ==", .outcome = if (windows) .unknown else .{ .command = .{ .words = "C:pi", .directory = null } } },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:cwd=cHJvamVjdA==", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=Li9ydW4uc2g=", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=LVM=", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=", .outcome = .unknown },
        // Exactly one of `argv` and `clear`, and no key twice.
        .{ .pairs = "pid=7:time=1795543200", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:clear=1", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:clear=2", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:x=1:x=2", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:mac=1", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==:X=1", .outcome = .unknown },
        // Text that does not decode, is no UTF-8, or holds a control character.
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpb", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ=", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==,/w==", .outcome = .unknown },
        .{ .pairs = "pid=7:time=1795543200:argv=bnZpbQ==,Cg==", .outcome = .unknown },
        // Without a time to check, or one off the Host's clock or before the last report, nothing.
        .{ .pairs = "pid=7:argv=bnZpbQ==", .outcome = .unchanged },
        .{ .pairs = "pid=7:time=01795543200:argv=bnZpbQ==", .outcome = .unchanged },
        .{ .pairs = "pid=7:time=1795543261:argv=bnZpbQ==", .outcome = .unchanged },
        .{ .pairs = "pid=7:time=1795543139:argv=bnZpbQ==", .outcome = .unchanged },
        .{ .pairs = "pid=7:time=1795543189:clear=1", .outcome = .unchanged },
        // A report without a usable pid has no owner.
        .{ .pairs = "time=1795543200:clear=1", .outcome = .unchanged },
        .{ .pairs = "pid=4294967296:time=1795543200:clear=1", .outcome = .unchanged },
    };
    for (cases) |case| {
        var records: program_resume.Records = .{ .token = test_token };
        defer records.deinit(allocator);
        var buffer: [512]u8 = undefined;
        records.take(allocator, signed(&buffer, &test_token, "pid=7:time=1795543190:argv=ZmlzaA=="), window);
        records.take(allocator, signed(&buffer, &test_token, case.pairs), window);
        errdefer std.debug.print("report: {s}\n", .{case.pairs});
        try std.testing.expectEqual(@as(usize, 1), records.slice().len);
        const held = records.slice()[0].held;
        switch (case.outcome) {
            .command => |command| try std.testing.expectEqualDeep(command, held.command),
            .unchanged => try std.testing.expectEqualDeep(resume_evidence.Command{ .words = "fish", .directory = null }, held.command),
            .nothing => try std.testing.expect(held == .nothing),
            .unknown => try std.testing.expect(held == .unknown),
        }
    }

    // A terminal without a token takes no report at all.
    var closed: program_resume.Records = .{};
    var buffer: [512]u8 = undefined;
    closed.take(allocator, signed(&buffer, "", "pid=7:time=1795543200:argv=bnZpbQ=="), window);
    try std.testing.expectEqual(@as(usize, 0), closed.slice().len);
}

test "a terminal holds a bounded number of reports and gives up those that name no command first" {
    var records: program_resume.Records = .{ .token = test_token };
    defer records.deinit(allocator);
    var pairs: [128]u8 = undefined;
    var buffer: [512]u8 = undefined;
    for (1..program_resume.max_records + 3) |pid| {
        const said = if (pid == 5) "clear=1" else "argv=bnZpbQ==";
        const text = try std.fmt.bufPrint(&pairs, "pid={d}:time={d}:{s}", .{ pid, now + pid, said });
        records.take(allocator, signed(&buffer, &test_token, text), window);
    }
    var held: std.StaticBitSet(program_resume.max_records + 3) = .initEmpty();
    for (records.slice()) |record| held.set(record.pid);
    try std.testing.expectEqual(program_resume.max_records, held.count());
    try std.testing.expect(!held.isSet(1) and !held.isSet(5) and held.isSet(2) and held.isSet(program_resume.max_records + 2));
}

/// Has the terminal's program send `pairs` now.
fn send(output: *ScriptedOutput, token: []const u8, comptime pairs: []const u8, arguments: anytype) !void {
    const seconds: u64 = @intCast(@divFloor(std.Io.Timestamp.now(harness.thread_sync.io(), .real).toNanoseconds(), std.time.ns_per_s));
    var text: [256]u8 = undefined;
    var body: [512]u8 = undefined;
    var sequence: [512]u8 = undefined;
    const proven = signed(&body, token, try std.fmt.bufPrint(&text, pairs ++ ":time={d}", arguments ++ .{seconds}));
    output.commit(try std.fmt.bufPrint(&sequence, "\x1b]7577;{s}\x1b\\", .{proven}));
}

fn expectReport(runtime: *TerminalRuntime, sample: harness.pty_process.ProcessSample, command: ?resume_evidence.Command) !void {
    const evidence = try runtime.resumeEvidence(allocator, sample);
    defer evidence.deinit(allocator);
    try std.testing.expectEqual(@as(usize, 1), evidence.reports.len);
    try std.testing.expectEqual(sample.root_pid, evidence.reports[0].pid);
    try std.testing.expectEqualDeep(command, evidence.reports[0].command);
}

test "a live process's report stands beside its sample through a reset, a lost Host, and a move" {
    var stand_in: fixture.StandIn = try .init();
    defer stand_in.deinit();
    var output: ScriptedOutput = .{};
    const source = try fixture.createScripted(&output, &stand_in, 80, 24);
    defer source.destroy();
    source.keepJournal(true);
    const token = harness.runtimeState(source).program_resume.token.?;
    try std.testing.expect(program_resume.isToken(&token) and !std.mem.eql(u8, &token, &program_resume.mintToken()));
    var sample = try source.sampleProcesses(allocator);
    defer sample.deinit();

    const command: resume_evidence.Command = .{ .words = "pi\x00--session\x00x", .directory = null };
    try send(&output, &token, "pid={d}:argv=cGk=,LS1zZXNzaW9u,eA==", .{sample.root_pid});
    // The record of a process the terminal does not hold is no answer about it, and a process that
    // started after a report only took over the identifier.
    try send(&output, &token, "pid={d}:argv=cGk=", .{std.math.maxInt(u32)});
    // Text that reaches the terminal without its token says nothing, nor does a reset.
    try send(&output, &test_token, "pid={d}:clear=1", .{sample.root_pid});
    output.commit("\x1bc");
    try expectReport(source, sample, command);
    const root = for (sample.processes) |*process| {
        if (process.pid == sample.root_pid) break process;
    } else return error.RootNotSampled;
    const started = root.creation_time;
    root.creation_time = std.math.maxInt(u64);
    const none = try source.resumeEvidence(allocator, sample);
    defer none.deinit(allocator);
    try std.testing.expectEqual(@as(usize, 0), none.reports.len);
    root.creation_time = started;

    const record = try fixture.exportParked(source);
    defer allocator.free(record);
    var moved_output: ScriptedOutput = .{};
    var moved = try fixture.importScripted(record, &moved_output, &stand_in);
    defer moved.deinit();
    try expectReport(moved.runtime, sample, command);
    // The program goes on proving its reports with the token it was started with.
    try send(&moved_output, &token, "pid={d}:clear=1", .{sample.root_pid});
    try expectReport(moved.runtime, sample, null);
}
