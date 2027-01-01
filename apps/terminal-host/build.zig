const builtin = @import("builtin");
const std = @import("std");
// Imported into the build script (not as a build module) so the envelope
// fixture cap is computed from the authoritative protocol record limit.
const contract = @import("src/protocol/contract.zig");
const fingerprint = @import("build/fingerprint.zig");

const required_zig_version = "0.16.0";
const default_host_version = "0.1.0-beta.38";
// A Host built without an environment matches no peer: no build of any other
// program is named this, so every offer is refused with `environment-mismatch`.
const default_environment = "unconfigured";
const authored_c_flags: []const []const u8 = &.{
    "-std=c17",
    "-Wall",
    "-Wextra",
    "-Wpedantic",
    "-Werror=incompatible-pointer-types",
};
// Cross-language contract: search for `terminal-host-version-wire-limit`
// before changing this value, then update every occurrence together.
const max_host_version_bytes = 64;
// The envelope fixture may legally span the full transport-record bound: a
// 64-byte OBTP header declaring a 44 MiB row-window payload. Tied to the
// authoritative protocol record limit so a framing change cannot silently
// make the boundary fixture unreachable; the conformance test asserts the tie.
const envelope_fixture_max_bytes = contract.Limits.transport_record_bytes;
// Test-harness bound for the JSON corpus itself; it does not change either
// packed format's per-record protocol limit.
const packed_projection_conformance_fixture_max_bytes = 256 * 1024;

// The Worker and Host consume the same owned startup bytes. Arbitrary -Command
// text must never become an interactive-shell exception through a second copy.
fn powershellStartupModule(builder: *std.Build) *std.Build.Module {
    const files = builder.addWriteFiles();
    for ([_][]const u8{ "initialization", "reader", "commands", "start" }) |name| {
        _ = files.addCopyFile(.{ .cwd_relative = builder.pathFromRoot(builder.fmt(
            "../../crates/local-runtime/src/directory/windows/{s}.ps1",
            .{name},
        )) }, builder.fmt("{s}.ps1", .{name}));
    }
    // Copy steps register watch inputs; script-only edits must rebuild the Host.
    return builder.createModule(.{ .root_source_file = files.add("startup.zig",
        \\pub const script: []const u8 = @embedFile("initialization.ps1") ++ @embedFile("reader.ps1") ++ @embedFile("commands.ps1") ++ @embedFile("start.ps1");
        \\
    ) });
}

/// The connection registry and fixtures, embedded so the handshake conformance
/// tests read the authoritative files; copy steps register them as inputs.
fn handshakeFixtureModule(builder: *std.Build) *std.Build.Module {
    const files = builder.addWriteFiles();
    _ = files.addCopyFile(.{ .cwd_relative = builder.pathFromRoot(
        "../../schemas/connection/v1/connections.json",
    ) }, "connections.json");
    for ([_][]const u8{ "admission", "boundary", "dispatch-progress", "host-handover", "host-usage", "invalid", "valid" }) |name| {
        _ = files.addCopyFile(.{ .cwd_relative = builder.pathFromRoot(builder.fmt(
            "../../schemas/connection/v1/fixtures/{s}.json",
            .{name},
        )) }, builder.fmt("{s}.json", .{name}));
    }
    return builder.createModule(.{ .root_source_file = files.add("fixtures.zig",
        \\pub const registry: []const u8 = @embedFile("connections.json");
        \\pub const admission: []const u8 = @embedFile("admission.json");
        \\pub const boundary: []const u8 = @embedFile("boundary.json");
        \\pub const dispatch_progress: []const u8 = @embedFile("dispatch-progress.json");
        \\pub const host_handover: []const u8 = @embedFile("host-handover.json");
        \\pub const host_usage: []const u8 = @embedFile("host-usage.json");
        \\pub const invalid: []const u8 = @embedFile("invalid.json");
        \\pub const valid: []const u8 = @embedFile("valid.json");
        \\
    ) });
}

/// The Keeper protocol fixtures, embedded the same way.
fn keeperFixtureModule(builder: *std.Build) *std.Build.Module {
    const files = builder.addWriteFiles();
    for ([_][]const u8{ "claimant", "claimant-sequences", "journal", "journal-sequences", "owner", "owner-sequences", "pipes", "pty", "recovery", "recovery-sequences", "update", "worker" }) |name| {
        _ = files.addCopyFile(.{ .cwd_relative = builder.pathFromRoot(builder.fmt(
            "../../schemas/keeper/v1/fixtures/{s}.json",
            .{name},
        )) }, builder.fmt("{s}.json", .{name}));
    }
    return builder.createModule(.{ .root_source_file = files.add("fixtures.zig",
        \\pub const claimant: []const u8 = @embedFile("claimant.json");
        \\pub const claimant_sequences: []const u8 = @embedFile("claimant-sequences.json");
        \\pub const journal: []const u8 = @embedFile("journal.json");
        \\pub const journal_sequences: []const u8 = @embedFile("journal-sequences.json");
        \\pub const owner: []const u8 = @embedFile("owner.json");
        \\pub const owner_sequences: []const u8 = @embedFile("owner-sequences.json");
        \\pub const pipes: []const u8 = @embedFile("pipes.json");
        \\pub const pty: []const u8 = @embedFile("pty.json");
        \\pub const recovery: []const u8 = @embedFile("recovery.json");
        \\pub const recovery_sequences: []const u8 = @embedFile("recovery-sequences.json");
        \\pub const update: []const u8 = @embedFile("update.json");
        \\pub const worker: []const u8 = @embedFile("worker.json");
        \\
    ) });
}

fn handshakeName(text: []const u8) bool {
    if (text.len < 1 or text.len > 64) return false;
    for (text) |byte| switch (byte) {
        'a'...'z', '0'...'9', '-' => {},
        else => return false,
    };
    return true;
}

fn lowercaseHex(text: []const u8, digits: usize) bool {
    if (text.len != digits) return false;
    for (text) |byte| switch (byte) {
        '0'...'9', 'a'...'f' => {},
        else => return false,
    };
    return true;
}

/// Gives test runs a home inside the build cache on POSIX hosts. The terminals a test starts
/// inherit its environment, so without one their shells read the person's profile and write the
/// person's shell history.
fn testHome(builder: *std.Build) ?[]const u8 {
    if (builtin.os.tag == .windows) return null;
    const sub_path = "tmp" ++ std.fs.path.sep_str ++ "terminal-host-test-home";
    builder.cache_root.handle.createDirPath(builder.graph.io, sub_path) catch |err|
        std.debug.panic("could not create the test home: {s}", .{@errorName(err)});
    return builder.cache_root.handle.realPathFileAlloc(builder.graph.io, sub_path, builder.allocator) catch |err|
        std.debug.panic("could not resolve the test home: {s}", .{@errorName(err)});
}

/// Runs a test artifact with the test home, when the host has one.
fn addTestRun(builder: *std.Build, artifact: *std.Build.Step.Compile, home: ?[]const u8) *std.Build.Step.Run {
    const run = builder.addRunArtifact(artifact);
    if (home) |path| run.setEnvironmentVariable("HOME", path);
    return run;
}

fn readFixture(
    builder: *std.Build,
    option_name: []const u8,
    description: []const u8,
    maximum_bytes: usize,
) []const u8 {
    const fixture_path = builder.option([]const u8, option_name, description) orelse return "";
    return std.Io.Dir.cwd().readFileAlloc(
        builder.graph.io,
        fixture_path,
        builder.allocator,
        // Zig 0.16's read limit is exclusive: reaching it reports
        // StreamTooLong. Add one so a fixture exactly at the protocol bound is
        // admitted while the first byte over the bound is still rejected.
        .limited(maximum_bytes + 1),
    ) catch |err|
        std.debug.panic("could not read fixture {s}: {s}", .{ fixture_path, @errorName(err) });
}

pub fn build(builder: *std.Build) void {
    if (!std.mem.eql(u8, builtin.zig_version_string, required_zig_version)) {
        std.debug.panic(
            "terminal-host requires Zig {s}, received {s}",
            .{ required_zig_version, builtin.zig_version_string },
        );
    }

    var target = builder.standardTargetOptions(.{});
    // A Host runs on machines other than the one that built it, so a build for this machine's
    // architecture targets the architecture's baseline instead of every feature of the building
    // CPU, which another machine may lack and fault on as an illegal instruction. The build runner
    // reads `-Dcpu=native` as no CPU at all; a named model such as `-Dcpu=znver4` still applies.
    if (target.query.cpu_arch == null and target.query.cpu_model == .determined_by_arch_os) {
        var query = target.query;
        query.cpu_model = .baseline;
        target = builder.resolveTargetQuery(query);
    }
    // For the same reason, a macOS build targets the oldest release Orchbee supports, macOS 13
    // (Zig 0.16's own floor), rather than the building machine's release, which Zig would
    // otherwise record as the minimum.
    if (target.result.os.tag == .macos and target.query.os_version_min == null) {
        var query = target.query;
        query.os_version_min = .{ .semver = .{ .major = 13, .minor = 0, .patch = 0 } };
        target = builder.resolveTargetQuery(query);
    }
    // Zig's bundled MSVC headers fail to compile the Wuffs and Ghostty C/C++
    // sources on some Windows SDK configurations, and Zig links with its own
    // lld anyway, so fall back to the GNU ABI unless one was requested
    // explicitly.
    if (target.result.os.tag == .windows and target.query.abi == null) {
        var query = target.query;
        query.abi = .gnu;
        target = builder.resolveTargetQuery(query);
    }
    const optimize = builder.standardOptimizeOption(.{});
    const test_home = testHome(builder);
    const strip = builder.option(
        bool,
        "strip",
        "Strip the final executable; production SSH Environment releases require true",
    ) orelse false;
    const host_version = builder.option(
        []const u8,
        "host-version",
        "Semantic version embedded in orchbee-terminal-host",
    ) orelse default_host_version;
    _ = std.SemanticVersion.parse(host_version) catch
        std.debug.panic("invalid terminal Host semantic version: {s}", .{host_version});
    if (host_version.len > max_host_version_bytes) {
        std.debug.panic(
            "terminal Host semantic version exceeds {d} bytes",
            .{max_host_version_bytes},
        );
    }
    const environment = builder.option(
        []const u8,
        "environment",
        "Environment name a Worker must offer: orchbee, ob-dev-<16 hex>, or ob-test-<16 hex>",
    ) orelse default_environment;
    if (!handshakeName(environment)) {
        std.debug.panic("invalid terminal Host environment name: {s}", .{environment});
    }
    const source_commit = builder.option(
        []const u8,
        "source-commit",
        "40 lowercase hexadecimal digits of the source commit the Host reports",
    );
    if (source_commit) |commit| if (!lowercaseHex(commit, 40)) {
        std.debug.panic("invalid terminal Host source commit: {s}", .{commit});
    };
    const build_options = builder.addOptions();
    build_options.addOption([]const u8, "host_version", host_version);
    build_options.addOption([]const u8, "environment", environment);
    build_options.addOption(?[]const u8, "source_commit", source_commit);
    // A handover record names the exporting Host's version and its Ghostty pin, the package hash.
    const handover_options = builder.addOptions();
    handover_options.addOption([]const u8, "host_version", host_version);
    handover_options.addOption(
        []const u8,
        "ghostty_package_hash",
        @import("build.zig.zon").dependencies.ghostty.hash,
    );
    const handshake_options = builder.addOptions();
    handshake_options.addOption(
        []const u8,
        "worker_host_fingerprint",
        &fingerprint.forConnection(builder, "worker-host"),
    );
    handshake_options.addOption(
        []const u8,
        "keeper_fingerprint",
        &fingerprint.forConnection(builder, "keeper"),
    );

    const terminal_input_module = builder.createModule(.{
        .root_source_file = builder.path("src/protocol/semantic_input.zig"),
        .target = target,
        .optimize = optimize,
    });
    const protocol_module = builder.createModule(.{
        .root_source_file = builder.path("src/protocol/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const model_module = builder.createModule(.{
        .root_source_file = builder.path("src/model/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const platform_module = builder.createModule(.{
        .root_source_file = builder.path("src/platform/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const conpty_manifest = std.json.parseFromSlice(std.json.Value, builder.allocator, @embedFile("windows-conpty.json"), .{}) catch
        @panic("invalid Windows ConPTY manifest");
    const conpty_files = conpty_manifest.value.object.get("files").?.object;
    const conpty_options = builder.addOptions();
    conpty_options.addOption([]const u8, "dll_sha256", conpty_files.get("dll").?.object.get("sha256").?.string);
    conpty_options.addOption([]const u8, "console_sha256", conpty_files.get("console").?.object.get("sha256").?.string);
    conpty_options.addOption([]const u8, "version", conpty_manifest.value.object.get("version").?.string);
    // The platform and the Keeper's test share one options module, since both link into the test.
    const conpty_options_module = conpty_options.createModule();
    platform_module.addImport("windows-conpty-options", conpty_options_module);
    platform_module.addImport("powershell-startup-options", powershellStartupModule(builder));
    // The fatal record and the diagnostic log write through one C file on every target.
    platform_module.addCSourceFile(.{
        .file = builder.path("src/platform/host_record.c"),
        .flags = authored_c_flags,
    });
    const engine_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const surface_fixture_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/surface_fixture.zig"),
        .target = target,
        .optimize = optimize,
    });
    const surface_fixture_generator_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/surface_fixture_generator.zig"),
        .target = target,
        .optimize = optimize,
    });
    const core_module = builder.createModule(.{
        .root_source_file = builder.path("src/core/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const control_module = builder.createModule(.{
        .root_source_file = builder.path("src/control/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const handshake_module = builder.createModule(.{
        .root_source_file = builder.path("src/handshake/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    handshake_module.addOptions("handshake-options", handshake_options);
    const keeper_protocol_module = builder.createModule(.{
        .root_source_file = builder.path("src/keeper_protocol/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    keeper_protocol_module.addImport("terminal-host-handshake", handshake_module);
    const keeper_link_module = builder.createModule(.{
        .root_source_file = builder.path("src/keeper_link/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const service_module = builder.createModule(.{
        .root_source_file = builder.path("src/service/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const transport_module = builder.createModule(.{
        .root_source_file = builder.path("src/transport/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const cli_module = builder.createModule(.{
        .root_source_file = builder.path("src/cli/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const keeper_module = builder.createModule(.{
        .root_source_file = builder.path("src/keeper/root.zig"),
        .target = target,
        .optimize = optimize,
    });
    const terminal_host_module = builder.createModule(.{
        .root_source_file = builder.path("src/terminal_host.zig"),
        .target = target,
        .optimize = optimize,
    });
    const executable_module = builder.createModule(.{
        .root_source_file = builder.path("src/main.zig"),
        .target = target,
        .optimize = optimize,
        .strip = strip,
    });
    const black_box_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/__tests__/host_black_box_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    const keeper_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/__tests__/keeper_black_box_test.zig"),
        .target = target,
        .optimize = optimize,
    });

    const ghostty = builder.dependency("ghostty", .{
        .target = target,
        .optimize = optimize,
        .@"emit-lib-vt" = true,
        .@"emit-xcframework" = false,
        .@"lib-version-string" = "1.3.2",
    });
    const ghostty_vt_module = ghostty.module("ghostty-vt");
    const wuffs = ghostty.builder.lazyDependency("wuffs", .{
        .target = ghostty_vt_module.resolved_target.?,
        .optimize = ghostty_vt_module.optimize.?,
    }) orelse return;
    const wuffs_module = wuffs.module("wuffs");
    if (target.result.os.tag == .windows) {
        // Ghostty normally lets Wuffs translate through the MinGW libc headers
        // on Windows. Zig 0.16's translate-c currently lowers a MinGW fortify
        // predicate as bool where the builtin requires c_int. Wuffs ships
        // ABI-compatible minimal stdlib/string headers specifically safe on
        // every target, so put those ahead of the system headers without
        // patching the pinned dependency.
        const wuffs_c_module = wuffs_module.import_table.get("wuffs_c") orelse {
            // First configure pass: translate_c is a nested lazy dependency
            // that has not been fetched yet, so Wuffs cannot register wuffs_c.
            // Returning now lets the build runner fetch it and re-run the
            // configure phase, where wuffs_c will be present.
            return;
        };
        wuffs_c_module.addIncludePath(wuffs.path("include"));
        const wuffs_c_root = wuffs_c_module.root_source_file orelse
            @panic("Ghostty Wuffs C module has no generated root");
        const generated = switch (wuffs_c_root) {
            .generated => |value| value,
            else => @panic("Ghostty Wuffs C module root is no longer generated"),
        };
        const translate_run: *std.Build.Step.Run = @fieldParentPtr("step", generated.file.step);
        translate_run.addArg("-I");
        translate_run.addDirectoryArg(wuffs.path("include"));
    }

    protocol_module.addImport("terminal-input", terminal_input_module);
    model_module.addImport("terminal-protocol", protocol_module);
    engine_module.addImport("ghostty-vt", ghostty_vt_module);
    engine_module.addImport("terminal-input", terminal_input_module);
    engine_module.addImport("terminal-protocol", protocol_module);
    engine_module.addImport("terminal-host-model", model_module);
    engine_module.addImport("terminal-host-platform", platform_module);
    engine_module.addImport("wuffs", wuffs_module);
    engine_module.addOptions("handover-options", handover_options);
    surface_fixture_module.addImport("ghostty-vt", ghostty_vt_module);
    surface_fixture_module.addImport("terminal-protocol", protocol_module);
    surface_fixture_module.addImport("terminal-host-model", model_module);
    surface_fixture_generator_module.addImport(
        "terminal-host-surface-fixture",
        surface_fixture_module,
    );
    core_module.addImport("terminal-host-model", model_module);
    control_module.addImport("terminal-protocol", protocol_module);
    control_module.addImport("terminal-host-model", model_module);
    service_module.addImport("terminal-input", terminal_input_module);
    service_module.addImport("terminal-protocol", protocol_module);
    service_module.addImport("terminal-host-control", control_module);
    service_module.addImport("terminal-host-core", core_module);
    service_module.addImport("terminal-host-engine", engine_module);
    service_module.addImport("terminal-host-model", model_module);
    service_module.addImport("terminal-host-platform", platform_module);
    service_module.addImport("terminal-host-handshake", handshake_module);
    service_module.addImport("terminal-host-keeper-link", keeper_link_module);
    // The service, the Keeper link, and the Keeper share one options module, since all link into
    // the executable.
    const build_options_module = build_options.createModule();
    service_module.addImport("build-options", build_options_module);
    keeper_link_module.addImport("terminal-host-handshake", handshake_module);
    keeper_link_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
    keeper_link_module.addImport("terminal-host-platform", platform_module);
    keeper_link_module.addImport("build-options", build_options_module);
    transport_module.addImport("terminal-protocol", protocol_module);
    transport_module.addImport("terminal-host-platform", platform_module);
    transport_module.addImport("terminal-host-handshake", handshake_module);
    transport_module.addImport("terminal-host-service", service_module);
    cli_module.addImport("terminal-host-model", model_module);
    cli_module.addImport("terminal-host-transport", transport_module);
    keeper_module.addImport("terminal-host-handshake", handshake_module);
    keeper_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
    keeper_module.addImport("terminal-host-platform", platform_module);
    keeper_module.addImport("terminal-host-transport", transport_module);
    keeper_module.addImport("build-options", build_options_module);
    terminal_host_module.addImport("terminal-host-cli", cli_module);
    terminal_host_module.addImport("terminal-host-keeper", keeper_module);
    terminal_host_module.addImport("terminal-host-service", service_module);
    terminal_host_module.addImport("terminal-host-transport", transport_module);
    executable_module.addImport("terminal-host", terminal_host_module);
    executable_module.addImport("terminal-host-platform", platform_module);
    keeper_test_module.addImport("terminal-host-handshake", handshake_module);
    keeper_test_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
    keeper_test_module.addImport("terminal-host-platform", platform_module);
    keeper_test_module.addImport("windows-conpty-options", conpty_options_module);
    keeper_test_module.addImport("build-options", build_options_module);
    black_box_test_module.addImport("terminal-protocol", protocol_module);
    black_box_test_module.addImport("terminal-host-platform", platform_module);
    black_box_test_module.addImport("terminal-host-handshake", handshake_module);
    black_box_test_module.addOptions("build-options", build_options);
    const benchmark_module = builder.createModule(.{
        .root_source_file = builder.path("src/benchmark/main.zig"),
        .target = target,
        .optimize = optimize,
    });
    benchmark_module.addImport("terminal-host-cli", cli_module);
    benchmark_module.addImport("terminal-host-engine", engine_module);
    benchmark_module.addImport("terminal-host-model", model_module);
    benchmark_module.addImport("terminal-host-platform", platform_module);

    const cli_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/cli/__tests__/cli_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    cli_test_module.addImport("terminal-host-cli", cli_module);
    cli_test_module.addImport("terminal-host-model", model_module);
    const benchmark_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/benchmark/__tests__/benchmark_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    benchmark_test_module.addImport("terminal-host-benchmark", benchmark_module);
    const protocol_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/protocol/__tests__/protocol_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    protocol_test_module.addImport("terminal-input", terminal_input_module);
    protocol_test_module.addImport("terminal-protocol", protocol_module);
    const model_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/model/__tests__/model_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    model_test_module.addImport("terminal-host-model", model_module);
    const platform_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/platform/__tests__/platform_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    platform_test_module.addImport("terminal-host-platform", platform_module);
    const platform_test_options = builder.addOptions();
    if (target.result.os.tag == .windows) {
        const descendant_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        descendant_module.addCSourceFile(.{
            .file = builder.path("src/platform/__tests__/retained_descendant_windows.c"),
            .flags = authored_c_flags,
        });
        const descendant = builder.addExecutable(.{
            .name = "terminal-host-retained-descendant-fixture",
            .root_module = descendant_module,
        });
        platform_test_options.addOptionPath("retained_descendant_fixture", descendant.getEmittedBin());
        const typed_input_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        typed_input_module.addCSourceFile(.{
            .file = builder.path("src/platform/__tests__/typed_input_windows.c"),
            .flags = authored_c_flags,
        });
        const typed_input = builder.addExecutable(.{
            .name = "terminal-host-typed-input-fixture",
            .root_module = typed_input_module,
        });
        platform_test_options.addOptionPath("typed_input_fixture", typed_input.getEmittedBin());
    } else {
        platform_test_options.addOption([]const u8, "retained_descendant_fixture", "");
        platform_test_options.addOption([]const u8, "typed_input_fixture", "");
    }
    if (target.result.os.tag == .linux or target.result.os.tag == .macos) {
        const waiting_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        waiting_module.addCSourceFile(.{
            .file = builder.path("src/platform/__tests__/waiting_program_posix.c"),
            .flags = authored_c_flags,
        });
        const waiting = builder.addExecutable(.{
            .name = "terminal-host-waiting-program-fixture",
            .root_module = waiting_module,
        });
        platform_test_options.addOptionPath("waiting_program_fixture", waiting.getEmittedBin());
    } else {
        platform_test_options.addOption([]const u8, "waiting_program_fixture", "");
    }
    const fatal_record_fixture_module = builder.createModule(.{
        .root_source_file = builder.path("src/platform/__tests__/fatal_record_fixture.zig"),
        .target = target,
        .optimize = optimize,
        .link_libc = true,
    });
    fatal_record_fixture_module.addImport("terminal-host-platform", platform_module);
    const fatal_record_fixture = builder.addExecutable(.{
        .name = "terminal-host-fatal-record-fixture",
        .root_module = fatal_record_fixture_module,
    });
    platform_test_options.addOptionPath("fatal_record_fixture", fatal_record_fixture.getEmittedBin());
    platform_test_module.addOptions("platform_test_options", platform_test_options);
    const engine_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/__tests__/engine_test.zig"),
        .target = target,
        .optimize = optimize,
        // The release-mode output fuzz names the check that failed too.
        .error_tracing = true,
    });
    engine_test_module.addImport("ghostty-vt", ghostty_vt_module);
    engine_test_module.addImport("terminal-protocol", protocol_module);
    engine_test_module.addImport("terminal-host-engine", engine_module);
    engine_test_module.addImport("terminal-host-model", model_module);
    engine_test_module.addImport("terminal-host-platform", platform_module);
    // The Debug gate runs a short fixed-seed pass; `test-output-fuzz` takes a seed and budget.
    const output_fuzz_options = builder.addOptions();
    output_fuzz_options.addOption(?u64, "seed", builder.option(
        u64,
        "output-fuzz-seed",
        "Seed for the program-output fuzz pass; omitted runs the gate's fixed seeds",
    ));
    output_fuzz_options.addOption(?u64, "batches", builder.option(
        u64,
        "output-fuzz-batches",
        "Reader batches per program-output fuzz seed",
    ));
    engine_test_module.addOptions("output_fuzz_options", output_fuzz_options);
    const conpty_resize_test_options = builder.addOptions();
    if (target.result.os.tag == .windows and target.result.cpu.arch == .x86_64) {
        const conpty_resize_fixture_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        conpty_resize_fixture_module.addCSourceFile(.{
            .file = builder.path("src/engine/__tests__/conpty_resize_cursor_windows.c"),
            .flags = authored_c_flags,
        });
        const conpty_resize_fixture = builder.addExecutable(.{
            .name = "terminal-host-conpty-resize-cursor-fixture",
            .root_module = conpty_resize_fixture_module,
        });
        conpty_resize_test_options.addOptionPath("fixture", conpty_resize_fixture.getEmittedBin());
    } else {
        conpty_resize_test_options.addOption([]const u8, "fixture", "");
    }
    const conpty_resize_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/__tests__/conpty_resize_cursor_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    conpty_resize_test_module.addImport("ghostty-vt", ghostty_vt_module);
    conpty_resize_test_module.addImport("terminal-protocol", protocol_module);
    conpty_resize_test_module.addImport("terminal-host-engine", engine_module);
    conpty_resize_test_module.addImport("terminal-host-model", model_module);
    conpty_resize_test_module.addImport("terminal-host-platform", platform_module);
    conpty_resize_test_module.addOptions("conpty_resize_test_options", conpty_resize_test_options);
    const conpty_orchbee_pointer_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/engine/__tests__/conpty_orchbee_pointer_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    conpty_orchbee_pointer_test_module.addImport("ghostty-vt", ghostty_vt_module);
    conpty_orchbee_pointer_test_module.addImport("terminal-protocol", protocol_module);
    conpty_orchbee_pointer_test_module.addImport("terminal-host-engine", engine_module);
    conpty_orchbee_pointer_test_module.addImport("terminal-host-model", model_module);
    conpty_orchbee_pointer_test_module.addImport("terminal-host-platform", platform_module);
    const core_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/core/__tests__/core_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    core_test_module.addImport("terminal-host-core", core_module);
    core_test_module.addImport("terminal-host-model", model_module);
    const control_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/control/__tests__/control_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    control_test_module.addImport("terminal-protocol", protocol_module);
    control_test_module.addImport("terminal-host-control", control_module);
    control_test_module.addImport("terminal-host-model", model_module);
    const service_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/service/__tests__/service_boundary_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    service_test_module.addImport("terminal-protocol", protocol_module);
    service_test_module.addImport("terminal-host-control", control_module);
    service_test_module.addImport("terminal-host-core", core_module);
    service_test_module.addImport("terminal-host-engine", engine_module);
    service_test_module.addImport("terminal-host-model", model_module);
    service_test_module.addImport("terminal-host-platform", platform_module);
    service_test_module.addImport("terminal-host-service", service_module);
    const service_test_options = builder.addOptions();
    service_test_options.addOption([]const u8, "fixture_build_root", builder.pathFromRoot("."));
    if (target.result.os.tag == .windows) {
        const focus_fixture_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        focus_fixture_module.addCSourceFile(.{
            .file = builder.path("src/service/__tests__/focus_console_windows.c"),
            .flags = authored_c_flags,
        });
        const focus_fixture = builder.addExecutable(.{
            .name = "terminal-host-focus-console-fixture",
            .root_module = focus_fixture_module,
        });
        service_test_options.addOptionPath("focus_console_fixture", focus_fixture.getEmittedBin());
    } else {
        service_test_options.addOption([]const u8, "focus_console_fixture", "");
    }
    service_test_module.addOptions("service_test_options", service_test_options);
    const transport_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/transport/__tests__/transport_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    transport_test_module.addImport("terminal-protocol", protocol_module);
    transport_test_module.addImport("terminal-host-core", core_module);
    transport_test_module.addImport("terminal-host-platform", platform_module);
    transport_test_module.addImport("terminal-host-service", service_module);
    transport_test_module.addImport("terminal-host-transport", transport_module);
    transport_test_module.addImport("terminal-host-handshake", handshake_module);

    switch (target.result.os.tag) {
        .freebsd, .linux, .macos => {
            transport_module.addIncludePath(builder.path("src/transport"));
            transport_module.addCSourceFile(.{
                .file = builder.path("src/transport/posix_endpoint_security.c"),
                .flags = authored_c_flags,
            });
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/process_session.c"),
                .flags = authored_c_flags,
            });
            if (target.result.os.tag != .freebsd) {
                platform_module.addCSourceFile(.{
                    .file = builder.path("src/platform/process_query_posix.c"),
                    .flags = authored_c_flags,
                });
                platform_module.addCSourceFile(.{
                    .file = builder.path("src/platform/process_usage_posix.c"),
                    .flags = authored_c_flags,
                });
                platform_module.addCSourceFile(.{
                    .file = builder.path("src/platform/process_table_posix.c"),
                    .flags = authored_c_flags,
                });
            }
            const pty_c = builder.addTranslateC(.{
                .root_source_file = ghostty.path("src/pty.c"),
                .target = target,
                .optimize = optimize,
            });
            if (target.result.os.tag != .freebsd) {
                platform_module.addCSourceFile(.{
                    .file = builder.path("src/platform/keeper_posix.c"),
                    .flags = authored_c_flags,
                });
            }
            if (target.result.os.tag == .macos) {
                platform_module.linkSystemLibrary("bsm", .{});
                if (builtin.target.os.tag.isDarwin()) {
                    const libc = std.zig.LibCInstallation.findNative(builder.allocator, builder.graph.io, .{
                        .target = &target.result,
                        .environ_map = &builder.graph.environ_map,
                        .verbose = false,
                    }) catch @panic("could not locate native macOS libc headers");
                    pty_c.addSystemIncludePath(.{ .cwd_relative = libc.sys_include_dir.? });
                    platform_module.addLibraryPath(.{ .cwd_relative = builder.pathJoin(&.{
                        std.fs.path.dirname(libc.sys_include_dir.?).?,
                        "lib",
                    }) });
                } else {
                    platform_module.addLibraryPath(
                        builder.path("src/platform/darwin-cross-libraries"),
                    );
                    pty_c.addAfterIncludePath(
                        builder.path("src/platform/darwin-cross-headers"),
                    );
                }
            }
            if (target.result.os.tag == .macos) {
                transport_test_module.addIncludePath(builder.path("src/transport/__tests__"));
                transport_test_module.addCSourceFile(.{
                    .file = builder.path("src/transport/__tests__/posix_endpoint_security_test.c"),
                    .flags = authored_c_flags,
                });
            }
            const pty_module = pty_c.createModule();
            platform_module.addImport("pty-c", pty_module);
        },
        .windows => {
            platform_module.linkSystemLibrary("advapi32", .{});
            transport_module.addIncludePath(builder.path("src/transport"));
            transport_test_module.addIncludePath(builder.path("src/transport"));
            transport_module.addCSourceFile(.{
                .file = builder.path("src/transport/local_ipc_windows.c"),
                .flags = authored_c_flags,
            });
            transport_module.linkSystemLibrary("advapi32", .{});
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/process_job_windows.c"),
                .flags = authored_c_flags,
            });
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/process_query_windows.c"),
                .flags = authored_c_flags,
            });
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/process_usage_windows.c"),
                .flags = authored_c_flags,
            });
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/process_table_windows.c"),
                .flags = authored_c_flags,
            });
            platform_module.linkSystemLibrary("iphlpapi", .{});
            platform_module.addCSourceFile(.{
                .file = builder.path("src/platform/program_windows.c"),
                .flags = authored_c_flags,
            });
            black_box_test_module.addIncludePath(builder.path("src/transport"));
            black_box_test_module.addCSourceFile(.{
                .file = builder.path("src/transport/local_ipc_windows.c"),
                .flags = authored_c_flags,
            });
            black_box_test_module.linkSystemLibrary("advapi32", .{});
            keeper_test_module.addIncludePath(builder.path("src/transport"));
            keeper_test_module.addCSourceFile(.{
                .file = builder.path("src/transport/local_ipc_windows.c"),
                .flags = authored_c_flags,
            });
            keeper_test_module.linkSystemLibrary("advapi32", .{});
        },
        else => {},
    }

    const executable = builder.addExecutable(.{
        .name = "orchbee-terminal-host",
        .root_module = executable_module,
    });
    executable.root_module.link_libc = true;
    builder.installArtifact(executable);
    // A POSIX Host gives zsh, bash and fish their managed startup from these scripts beside it.
    if (target.result.os.tag != .windows) builder.installDirectory(.{
        .source_dir = builder.path("shell-integration"),
        .install_dir = .bin,
        .install_subdir = "shell-integration",
    });

    const black_box_test = builder.addExecutable(.{
        .name = "terminal-host-black-box-test",
        .root_module = black_box_test_module,
    });
    black_box_test.root_module.link_libc = true;
    const black_box_oracle_tests = builder.addTest(.{
        .name = "terminal-host-black-box-oracle-tests",
        .root_module = black_box_test_module,
    });
    const run_black_box_oracle_tests = addTestRun(builder, black_box_oracle_tests, test_home);
    const run_black_box_test = addTestRun(builder, black_box_test, test_home);
    run_black_box_test.step.dependOn(&run_black_box_oracle_tests.step);
    run_black_box_test.addArtifactArg(executable);
    const black_box_test_step = builder.step(
        "test-black-box",
        "Run the real-process local IPC and PTY trace",
    );
    black_box_test_step.dependOn(&run_black_box_test.step);

    const benchmark_executable = builder.addExecutable(.{
        .name = "terminal-host-benchmark",
        .root_module = benchmark_module,
    });
    benchmark_executable.root_module.link_libc = true;
    const run_benchmark = builder.addRunArtifact(benchmark_executable);
    if (builder.args) |arguments| run_benchmark.addArgs(arguments);
    const benchmark_step = builder.step(
        "benchmark",
        "Measure no-demand and active-projection terminal throughput",
    );
    benchmark_step.dependOn(&run_benchmark.step);

    const surface_fixture_generator = builder.addExecutable(.{
        .name = "terminal-host-surface-fixture-generator",
        .root_module = surface_fixture_generator_module,
    });
    surface_fixture_generator.root_module.link_libc = true;
    const run_surface_fixture_generator = builder.addRunArtifact(surface_fixture_generator);
    if (builder.args) |arguments| run_surface_fixture_generator.addArgs(arguments);
    const surface_fixture_step = builder.step(
        "generate-surface-fixture",
        "Generate the pinned-Ghostty projected surface fixtures",
    );
    surface_fixture_step.dependOn(&run_surface_fixture_generator.step);

    const test_step = builder.step("test", "Run terminal Host tests");
    const test_compile_step = builder.step(
        "test-compile",
        "Compile terminal Host executables and tests without running them",
    );
    test_step.dependOn(&run_black_box_test.step);
    test_compile_step.dependOn(&executable.step);
    test_compile_step.dependOn(&black_box_test.step);
    test_compile_step.dependOn(&black_box_oracle_tests.step);
    test_compile_step.dependOn(&benchmark_executable.step);
    const conpty_resize_tests = builder.addTest(.{
        .name = "terminal-host-conpty-resize-tests",
        .root_module = conpty_resize_test_module,
    });
    conpty_resize_tests.root_module.link_libc = true;
    test_compile_step.dependOn(&conpty_resize_tests.step);
    const conpty_resize_step = builder.step(
        "test-conpty-resize",
        "Run ConPTY prompt cursor, synchronization and resize gate regressions",
    );
    const resize_gate_tests = builder.addTest(.{
        .root_module = engine_test_module,
        .filters = &.{ "cursor query read during attachment resize", "Windows prompt resize", "application reset returns alternate" },
    });
    resize_gate_tests.root_module.link_libc = true;
    conpty_resize_step.dependOn(&addTestRun(builder, resize_gate_tests, test_home).step);
    if (target.result.os.tag == .windows and target.result.cpu.arch == .x86_64) {
        const run_conpty_resize_tests = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-conpty-resize-test.mjs"),
            "--test-executable",
        });
        run_conpty_resize_tests.addArtifactArg(conpty_resize_tests);
        conpty_resize_step.dependOn(&run_conpty_resize_tests.step);
        test_step.dependOn(&run_conpty_resize_tests.step);
    }
    const conpty_orchbee_pointer_tests = builder.addTest(.{
        .name = "terminal-host-conpty-orchbee-pointer-tests",
        .root_module = conpty_orchbee_pointer_test_module,
    });
    conpty_orchbee_pointer_tests.root_module.link_libc = true;
    test_compile_step.dependOn(&conpty_orchbee_pointer_tests.step);
    const conpty_orchbee_pointer_step = builder.step(
        "test-conpty-orchbee-pointer",
        "Run the real ConPTY Orchbee pointer-admission witness",
    );
    conpty_orchbee_pointer_step.dependOn(&conpty_orchbee_pointer_tests.step);
    if (target.result.os.tag == .windows and target.result.cpu.arch == .x86_64) {
        const run_conpty_orchbee_pointer_tests = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-conpty-orchbee-pointer-test.mjs"),
            "--test-executable",
        });
        run_conpty_orchbee_pointer_tests.addArtifactArg(conpty_orchbee_pointer_tests);
        conpty_orchbee_pointer_step.dependOn(&run_conpty_orchbee_pointer_tests.step);
        test_step.dependOn(&run_conpty_orchbee_pointer_tests.step);
    }
    // The Keeper exists on Windows only; its real-process test drives the built executable with
    // stand-in Hosts on the pinned conpty, which the runner stages beside the test.
    if (target.result.os.tag == .windows and target.result.cpu.arch == .x86_64) {
        const keeper_test = builder.addExecutable(.{
            .name = "terminal-host-keeper-test",
            .root_module = keeper_test_module,
        });
        keeper_test.root_module.link_libc = true;
        test_compile_step.dependOn(&keeper_test.step);
        const run_keeper_test = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-keeper-test.mjs"),
            "--test-executable",
        });
        run_keeper_test.addArtifactArg(keeper_test);
        run_keeper_test.addArg("--keeper-executable");
        run_keeper_test.addArtifactArg(executable);
        const keeper_test_step = builder.step(
            "test-keeper",
            "Run the Keeper's real-process witnesses with stand-in Hosts",
        );
        keeper_test_step.dependOn(&run_keeper_test.step);
        test_step.dependOn(&run_keeper_test.step);

        // The Host's Keeper link runs its service in the test, with real terminals on the pinned
        // conpty that the runner stages beside it; the Keeper and the stand-in claimant are the
        // built executables.
        const keeper_support_module = builder.createModule(.{
            .root_source_file = builder.path("src/__tests__/keeper_black_box_support.zig"),
            .target = target,
            .optimize = optimize,
        });
        keeper_support_module.addImport("build-options", build_options_module);
        keeper_support_module.addImport("terminal-host-handshake", handshake_module);
        keeper_support_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
        keeper_support_module.addImport("terminal-host-platform", platform_module);
        const keeper_link_test_module = builder.createModule(.{
            .root_source_file = builder.path("src/service/__tests__/keeper_link_test.zig"),
            .target = target,
            .optimize = optimize,
        });
        keeper_link_test_module.addImport("terminal-protocol", protocol_module);
        keeper_link_test_module.addImport("terminal-host-control", control_module);
        keeper_link_test_module.addImport("terminal-host-core", core_module);
        keeper_link_test_module.addImport("terminal-host-engine", engine_module);
        keeper_link_test_module.addImport("terminal-host-model", model_module);
        keeper_link_test_module.addImport("terminal-host-platform", platform_module);
        keeper_link_test_module.addImport("terminal-host-service", service_module);
        keeper_link_test_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
        keeper_link_test_module.addImport("keeper-support", keeper_support_module);
        const keeper_link_test_options = builder.addOptions();
        keeper_link_test_options.addOptionPath("keeper_executable", executable.getEmittedBin());
        keeper_link_test_options.addOptionPath("stand_in_executable", keeper_test.getEmittedBin());
        keeper_link_test_module.addOptions("keeper_link_test_options", keeper_link_test_options);
        keeper_link_test_module.addIncludePath(builder.path("src/transport"));
        keeper_link_test_module.addCSourceFile(.{
            .file = builder.path("src/transport/local_ipc_windows.c"),
            .flags = authored_c_flags,
        });
        keeper_link_test_module.linkSystemLibrary("advapi32", .{});
        const keeper_link_tests = builder.addTest(.{
            .name = "terminal-host-keeper-link-tests",
            .root_module = keeper_link_test_module,
        });
        keeper_link_tests.root_module.link_libc = true;
        test_compile_step.dependOn(&keeper_link_tests.step);
        const run_keeper_link_tests = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-keeper-link-test.mjs"),
            "--test-executable",
        });
        run_keeper_link_tests.addArtifactArg(keeper_link_tests);
        const keeper_link_test_step = builder.step(
            "test-keeper-link",
            "Run the Host's Keeper link witnesses against a real Keeper",
        );
        keeper_link_test_step.dependOn(&run_keeper_link_tests.step);
        test_step.dependOn(&run_keeper_link_tests.step);

        // Moves between two Host processes: Host A is a service in the test, as above, and Host B
        // and the Keeper are the built executable, which the runner stages beside the test.
        const black_box_transport_module = builder.createModule(.{
            .root_source_file = builder.path("src/__tests__/black_box_transport.zig"),
            .target = target,
            .optimize = optimize,
        });
        black_box_transport_module.addImport("terminal-host-handshake", handshake_module);
        black_box_transport_module.addImport("terminal-host-platform", platform_module);
        black_box_transport_module.addImport("terminal-protocol", protocol_module);
        black_box_transport_module.addIncludePath(builder.path("src/transport"));
        const handover_move_support_module = builder.createModule(.{
            .root_source_file = builder.path("src/service/__tests__/handover_move_support.zig"),
            .target = target,
            .optimize = optimize,
        });
        handover_move_support_module.addImport("terminal-protocol", protocol_module);
        handover_move_support_module.addImport("terminal-host-control", control_module);
        handover_move_support_module.addImport("terminal-host-core", core_module);
        handover_move_support_module.addImport("terminal-host-engine", engine_module);
        handover_move_support_module.addImport("terminal-host-model", model_module);
        handover_move_support_module.addImport("terminal-host-platform", platform_module);
        handover_move_support_module.addImport("terminal-host-service", service_module);
        handover_move_support_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
        handover_move_support_module.addImport("terminal-host-handshake", handshake_module);
        handover_move_support_module.addImport("keeper-support", keeper_support_module);
        handover_move_support_module.addImport("black-box-transport", black_box_transport_module);
        handover_move_support_module.addImport("build-options", build_options_module);
        handover_move_support_module.addImport("ghostty-vt", ghostty_vt_module);
        // The black-box moves run real probe programs, which report their state in the window title.
        const handover_probe_module = builder.createModule(.{
            .target = target,
            .optimize = optimize,
            .link_libc = true,
        });
        handover_probe_module.addCSourceFile(.{
            .file = builder.path("src/service/__tests__/handover_probe_windows.c"),
            .flags = authored_c_flags,
        });
        const handover_probe = builder.addExecutable(.{
            .name = "terminal-host-handover-probe",
            .root_module = handover_probe_module,
        });
        const handover_black_box_options = builder.addOptions();
        handover_black_box_options.addOption([]const u8, "build_root", builder.pathFromRoot("."));
        handover_black_box_options.addOptionPath("probe", handover_probe.getEmittedBin());
        // The pause measurement fills 100 MB of history, so only a run that asks for it measures.
        const measure_handover_pause = builder.option(
            bool,
            "handover-pause",
            "Also measure the pause of moves during a flood and at up to 100 MB of history (ReleaseSafe)",
        ) orelse false;
        handover_black_box_options.addOption(bool, "measure_pause", measure_handover_pause);
        // Every move witness runs the probe, the in-process ones included. One module serves every
        // importer, since a file may belong to only one module of a compilation.
        const handover_black_box_options_module = handover_black_box_options.createModule();
        handover_move_support_module.addImport("handover_black_box_options", handover_black_box_options_module);
        // A Debug Host runs Ghostty's integrity checks on every page, so it neither measures the pause
        // that ships nor fills 100 MB of history inside the test's bounds.
        const handover_pause_in_debug: ?*std.Build.Step = if (measure_handover_pause and optimize == .Debug)
            &builder.addFail("-Dhandover-pause measures the build mode that ships: add -Doptimize=ReleaseSafe").step
        else
            null;
        const handover_test_module = builder.createModule(.{
            .root_source_file = builder.path("src/service/__tests__/handover_move_test.zig"),
            .target = target,
            .optimize = optimize,
        });
        handover_test_module.addImport("handover-move-support", handover_move_support_module);
        handover_test_module.addImport("handover_black_box_options", handover_black_box_options_module);
        handover_test_module.addIncludePath(builder.path("src/transport"));
        handover_test_module.addCSourceFile(.{
            .file = builder.path("src/transport/local_ipc_windows.c"),
            .flags = authored_c_flags,
        });
        handover_test_module.linkSystemLibrary("advapi32", .{});
        const handover_tests = builder.addTest(.{
            .name = "terminal-host-handover-tests",
            .root_module = handover_test_module,
        });
        handover_tests.root_module.link_libc = true;
        if (handover_pause_in_debug) |refusal| handover_tests.step.dependOn(refusal);
        test_compile_step.dependOn(&handover_tests.step);
        const run_handover_tests = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-keeper-link-test.mjs"),
            "--test-executable",
        });
        run_handover_tests.addArtifactArg(handover_tests);
        run_handover_tests.addArg("--host-executable");
        run_handover_tests.addArtifactArg(executable);
        const handover_test_step = builder.step(
            "test-handover",
            "Run the moves between two Host processes through a real Keeper, the black-box moves included",
        );
        handover_test_step.dependOn(&run_handover_tests.step);
        test_step.dependOn(&run_handover_tests.step);

        // The black-box moves alone, for a focused run and for measuring the pause; the package test
        // runs them in the move witnesses' executable instead, so it compiles the Host's test graph
        // once for both.
        const handover_black_box_module = builder.createModule(.{
            .root_source_file = builder.path("src/service/__tests__/handover_black_box_test.zig"),
            .target = target,
            .optimize = optimize,
        });
        handover_black_box_module.addImport("handover-move-support", handover_move_support_module);
        handover_black_box_module.addImport("handover_black_box_options", handover_black_box_options_module);
        handover_black_box_module.addIncludePath(builder.path("src/transport"));
        handover_black_box_module.addCSourceFile(.{
            .file = builder.path("src/transport/local_ipc_windows.c"),
            .flags = authored_c_flags,
        });
        handover_black_box_module.linkSystemLibrary("advapi32", .{});
        const handover_black_box_tests = builder.addTest(.{
            .name = "terminal-host-handover-black-box-tests",
            .root_module = handover_black_box_module,
        });
        handover_black_box_tests.root_module.link_libc = true;
        if (handover_pause_in_debug) |refusal| handover_black_box_tests.step.dependOn(refusal);
        const run_handover_black_box_tests = builder.addSystemCommand(&.{
            "node",
            builder.pathFromRoot("scripts/run-keeper-link-test.mjs"),
            "--test-executable",
        });
        run_handover_black_box_tests.addArtifactArg(handover_black_box_tests);
        run_handover_black_box_tests.addArg("--host-executable");
        run_handover_black_box_tests.addArtifactArg(executable);
        const handover_black_box_step = builder.step(
            "test-handover-black-box",
            "Run the moves between two Host processes of the built executable with real programs",
        );
        handover_black_box_step.dependOn(&run_handover_black_box_tests.step);
    }
    if (target.result.os.tag == .macos or target.result.os.tag == .linux) {
        // The Host's Keeper link against a real Keeper on macOS and Linux: the service runs in the
        // test, and the Keeper is the built executable.
        const keeper_link_test_module = builder.createModule(.{
            .root_source_file = builder.path("src/service/__tests__/keeper_link_posix_test.zig"),
            .target = target,
            .optimize = optimize,
        });
        keeper_link_test_module.addImport("terminal-protocol", protocol_module);
        keeper_link_test_module.addImport("terminal-host-control", control_module);
        keeper_link_test_module.addImport("terminal-host-core", core_module);
        keeper_link_test_module.addImport("terminal-host-engine", engine_module);
        keeper_link_test_module.addImport("terminal-host-model", model_module);
        keeper_link_test_module.addImport("terminal-host-platform", platform_module);
        keeper_link_test_module.addImport("terminal-host-service", service_module);
        keeper_link_test_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
        keeper_link_test_module.addImport("terminal-host-keeper-link", keeper_link_module);
        const keeper_link_test_options = builder.addOptions();
        keeper_link_test_options.addOptionPath("keeper_executable", executable.getEmittedBin());
        keeper_link_test_module.addOptions("keeper_link_test_options", keeper_link_test_options);
        const keeper_link_tests = builder.addTest(.{
            .name = "terminal-host-keeper-link-tests",
            .root_module = keeper_link_test_module,
        });
        keeper_link_tests.root_module.link_libc = true;
        test_compile_step.dependOn(&keeper_link_tests.step);
        const run_keeper_link_tests = addTestRun(builder, keeper_link_tests, test_home);
        const keeper_link_test_step = builder.step(
            "test-keeper-link",
            "Run the Host's Keeper link witnesses against a real Keeper",
        );
        keeper_link_test_step.dependOn(&run_keeper_link_tests.step);
        test_step.dependOn(&run_keeper_link_tests.step);
    }
    const focused_cli_tests = builder.addTest(.{
        .name = "terminal-host-cli-tests",
        .root_module = cli_test_module,
    });
    focused_cli_tests.root_module.link_libc = true;
    const run_focused_cli_tests = addTestRun(builder, focused_cli_tests, test_home);
    const focused_cli_test_step = builder.step(
        "test-cli",
        "Run Terminal Host launcher argument tests",
    );
    focused_cli_test_step.dependOn(&run_focused_cli_tests.step);
    const focused_transport_tests = builder.addTest(.{
        .name = "terminal-host-transport-tests",
        .root_module = transport_test_module,
    });
    focused_transport_tests.root_module.link_libc = true;
    const run_focused_transport_tests = addTestRun(builder, focused_transport_tests, test_home);
    const focused_transport_test_step = builder.step(
        "test-transport",
        "Run terminal Host local-transport tests",
    );
    focused_transport_test_step.dependOn(&run_focused_transport_tests.step);
    const focused_transport_compile_step = builder.step(
        "test-transport-compile",
        "Compile terminal Host local-transport tests without running them",
    );
    focused_transport_compile_step.dependOn(&focused_transport_tests.step);
    const graphics_step = builder.step("test-graphics", "Run PNG decoding, attachment authorization and graphics projection checks");
    for ([_]*std.Build.Module{ engine_test_module, service_test_module }) |module| {
        const graphics_tests = builder.addTest(.{ .root_module = module, .filters = &.{ "graphics PNG decode", "Host-installed decoder" } });
        graphics_tests.root_module.link_libc = true;
        graphics_step.dependOn(&addTestRun(builder, graphics_tests, test_home).step);
    }
    const screen_control_step = builder.step("test-screen-control", "Run screen mutation, authorization and wire regressions");
    for ([_]*std.Build.Module{ engine_test_module, service_test_module, control_test_module }) |module| {
        const clear_tests = builder.addTest(.{
            .root_module = module,
            .filters = &.{ "prompt-preserving", "application clear", "terminal control" },
        });
        clear_tests.root_module.link_libc = true;
        screen_control_step.dependOn(&addTestRun(builder, clear_tests, test_home).step);
    }
    const output_fuzz_tests = builder.addTest(.{
        .root_module = engine_test_module,
        .filters = &.{"program output fuzz"},
    });
    output_fuzz_tests.root_module.link_libc = true;
    builder.step("test-output-fuzz", "Feed seeded generated program output through one terminal's reader commits")
        .dependOn(&addTestRun(builder, output_fuzz_tests, test_home).step);
    const powershell_history_tests = builder.addTest(.{
        .root_module = engine_test_module,
        .filters = &.{"managed PowerShell keeps Orchbee-submitted lines"},
    });
    powershell_history_tests.root_module.link_libc = true;
    builder.step("test-powershell-history", "Run real PowerShell history checks for Orchbee-submitted lines")
        .dependOn(&addTestRun(builder, powershell_history_tests, test_home).step);
    const screen_gate_step = builder.step("test-screen-gate", "Run the screen-gated key decision table and its wire refusals");
    for ([_]*std.Build.Module{ engine_test_module, service_test_module }) |module| {
        const screen_gate_tests = builder.addTest(.{ .root_module = module, .filters = &.{"screen gate:"} });
        screen_gate_tests.root_module.link_libc = true;
        screen_gate_step.dependOn(&addTestRun(builder, screen_gate_tests, test_home).step);
    }
    const paste_events_tests = builder.addTest(.{ .root_module = engine_test_module, .filters = &.{"paste events:"} });
    paste_events_tests.root_module.link_libc = true;
    builder.step("test-paste-events", "Run kitty paste events and the clipboard read rule")
        .dependOn(&addTestRun(builder, paste_events_tests, test_home).step);
    const journal_tests = builder.addTest(.{ .root_module = engine_test_module, .filters = &.{"journal:"} });
    journal_tests.root_module.link_libc = true;
    builder.step("test-journal", "Rebuild terminals from the journals they keep")
        .dependOn(&addTestRun(builder, journal_tests, test_home).step);
    const input_tests = builder.addTest(.{
        .root_module = engine_test_module,
        .filters = &.{"programmatic key"},
    });
    input_tests.root_module.link_libc = true;
    const run_input_tests = addTestRun(builder, input_tests, test_home);
    builder.step("test-input-encoding", "Run programmatic key encoding regressions")
        .dependOn(&run_input_tests.step);
    const platform_filter = builder.option([]const u8, "platform-test-filter", "Run platform tests whose names contain this text");
    const focused_platform_tests = builder.addTest(.{
        .name = "terminal-host-platform-tests",
        .root_module = platform_test_module,
        .filters = if (platform_filter) |filter| &.{filter} else &.{},
    });
    focused_platform_tests.root_module.link_libc = true;
    builder.step("test-platform", "Run Terminal Host native platform tests")
        .dependOn(&addTestRun(builder, focused_platform_tests, test_home).step);
    const handshake_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/handshake/__tests__/handshake_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    handshake_test_module.addImport("terminal-host-handshake", handshake_module);
    handshake_test_module.addImport("handshake-fixtures", handshakeFixtureModule(builder));
    const focused_handshake_tests = builder.addTest(.{
        .name = "terminal-host-handshake-tests",
        .root_module = handshake_test_module,
    });
    builder.step("test-handshake", "Run the OBHS binding against the connection fixtures")
        .dependOn(&addTestRun(builder, focused_handshake_tests, test_home).step);
    const keeper_protocol_test_module = builder.createModule(.{
        .root_source_file = builder.path("src/keeper_protocol/__tests__/keeper_protocol_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    keeper_protocol_test_module.addImport("terminal-host-handshake", handshake_module);
    keeper_protocol_test_module.addImport("terminal-host-keeper-protocol", keeper_protocol_module);
    keeper_protocol_test_module.addImport("keeper-fixtures", keeperFixtureModule(builder));
    const focused_keeper_protocol_tests = builder.addTest(.{
        .name = "terminal-host-keeper-protocol-tests",
        .root_module = keeper_protocol_test_module,
    });
    builder.step("test-keeper-protocol", "Run the OBKP binding against the Keeper fixtures")
        .dependOn(&addTestRun(builder, focused_keeper_protocol_tests, test_home).step);
    for ([_]*std.Build.Module{
        cli_test_module,
        handshake_test_module,
        keeper_protocol_test_module,
        benchmark_test_module,
        protocol_test_module,
        model_test_module,
        platform_test_module,
        engine_test_module,
        core_test_module,
        control_test_module,
        service_test_module,
        transport_test_module,
    }) |test_module| {
        const tests = builder.addTest(.{ .root_module = test_module });
        tests.root_module.link_libc = true;
        const run_tests = addTestRun(builder, tests, test_home);
        test_step.dependOn(&run_tests.step);
        test_compile_step.dependOn(&tests.step);
    }

    const conformance_options = builder.addOptions();
    conformance_options.addOption([]const u8, "constants_registry", readFixture(
        builder,
        "constants-registry",
        "Language-neutral terminal constants registry path",
        64 * 1024,
    ));
    conformance_options.addOption([]const u8, "frame_fixture", readFixture(
        builder,
        "frame-fixture",
        "Canonical terminal frame fixture path",
        8 * 1024 * 1024,
    ));
    conformance_options.addOption([]const u8, "projection_fixture", readFixture(
        builder,
        "projection-fixture",
        "Canonical terminal projection-buffer fixture path",
        8 * 1024 * 1024,
    ));
    conformance_options.addOption([]const u8, "packed_projection_conformance_fixture", readFixture(
        builder,
        "packed-projection-conformance-fixture",
        "Canonical packed projection conformance corpus path",
        packed_projection_conformance_fixture_max_bytes,
    ));
    conformance_options.addOption([]const u8, "envelope_fixture", readFixture(
        builder,
        "envelope-fixture",
        "Canonical transport envelope fixture path",
        envelope_fixture_max_bytes,
    ));
    conformance_options.addOption(usize, "envelope_fixture_max_bytes", envelope_fixture_max_bytes);
    conformance_options.addOption([]const u8, "input_fixture", readFixture(
        builder,
        "input-fixture",
        "Canonical WriteInput fixture path",
        1024 * 1024 + 16,
    ));
    inline for (.{
        .{ "key_input_fixture", "key-input-fixture", "Canonical KeyInput fixture path" },
        .{ "text_input_fixture", "text-input-fixture", "Canonical TextInput fixture path" },
        .{ "mouse_input_fixture", "mouse-input-fixture", "Canonical MouseInput fixture path" },
        .{ "focus_input_fixture", "focus-input-fixture", "Canonical FocusInput fixture path" },
        .{ "paste_input_fixture", "paste-input-fixture", "Canonical PasteInput fixture path" },
        .{ "paste_auto_input_fixture", "paste-auto-input-fixture", "Canonical PasteAutoInput fixture path" },
        .{ "paste_file_input_fixture", "paste-file-input-fixture", "Canonical PasteFileInput fixture path" },
        .{ "prompt_line_input_fixture", "prompt-line-input-fixture", "Canonical PromptLineInput fixture path" },
        .{ "screen_gated_key_input_fixture", "screen-gated-key-input-fixture", "Canonical ScreenGatedKeyInput fixture path" },
        .{ "region_gated_key_input_fixture", "region-gated-key-input-fixture", "Canonical RegionGatedKeyInput fixture path" },
    }) |fixture| {
        conformance_options.addOption([]const u8, fixture[0], readFixture(
            builder,
            fixture[1],
            fixture[2],
            32 + 1024 * 1024,
        ));
    }
    conformance_options.addOption([]const u8, "row_window_fixture", readFixture(
        builder,
        "row-window-fixture",
        "Canonical terminal row-window fixture path",
        2 * 1024 * 1024,
    ));
    conformance_options.addOption([]const u8, "terminal_failed_fixture", readFixture(
        builder,
        "terminal-failed-fixture",
        "Canonical TerminalFailed fixture path",
        64 * 1024,
    ));
    conformance_options.addOption([]const u8, "control_fixture", readFixture(
        builder,
        "control-fixture",
        "Canonical cross-language control fixture path",
        2 * 1024 * 1024,
    ));
    conformance_options.addOption([]const u8, "resume_evidence_fixture", readFixture(
        builder,
        "resume-evidence-fixture",
        "Process sample with resume reports conformance fixture path",
        64 * 1024,
    ));
    conformance_options.addOption([]const u8, "utf8_bom_fixture", readFixture(
        builder,
        "utf8-bom-fixture",
        "UTF-8 BOM conformance fixture path",
        64 * 1024,
    ));
    conformance_options.addOption([]const u8, "other_generation_fixture", readFixture(
        builder,
        "other-generation-fixture",
        "Other-generation refusal conformance corpus path",
        64 * 1024,
    ));
    const conformance_module = builder.createModule(.{
        .root_source_file = builder.path("src/__tests__/protocol_conformance_test.zig"),
        .target = target,
        .optimize = optimize,
    });
    conformance_module.addImport("terminal-protocol", protocol_module);
    conformance_module.addImport("terminal-host-control", control_module);
    conformance_module.addOptions("conformance-options", conformance_options);
    const conformance_tests = builder.addTest(.{ .root_module = conformance_module });
    conformance_tests.root_module.link_libc = true;
    const run_conformance_tests = addTestRun(builder, conformance_tests, test_home);
    const conformance_step = builder.step(
        "test-protocol",
        "Run terminal protocol cross-language conformance tests",
    );
    conformance_step.dependOn(&run_conformance_tests.step);
    test_compile_step.dependOn(&conformance_tests.step);
}
