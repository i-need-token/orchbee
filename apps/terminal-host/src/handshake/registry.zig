//! This binding's mirror of the `worker-host` and `keeper` entries in
//! `schemas/connection/v1/connections.json`. The generations and capability names are checked
//! against the registry by the conformance tests; the development fingerprints are computed by
//! `build.zig` from the registry's inputs.

const std = @import("std");
const builtin = @import("builtin");
const options = @import("handshake-options");

const admission = @import("admission.zig");
const message = @import("message.zig");

pub const worker_host = struct {
    pub const name = "worker-host";
    pub const generations: message.GenerationRange = .{ .lowest = 1, .highest = 1 };
    const terminal_lifecycle_read = "terminal-lifecycle-read";
    const spawn_failure_reason = "spawn-failure-reason";
    const managed_fish = "managed-fish";
    const paste_events = "paste-events";
    const region_gated_send = "region-gated-send";
    const resume_evidence = "resume-evidence";
    const terminal_processes = "terminal-processes";
    /// Every capability the registry declares for `worker-host`, in its order. `region-gated-input`
    /// is the name the Hosts of 0.1.0-beta.35 list, whose `RegionGatedKeyInput` numbers its keys
    /// otherwise; this Host types none of those and does not list it.
    pub const declared_capabilities: []const []const u8 = &.{ "background-programs", "handover", "keeper", managed_fish, paste_events, "prompt-gated-input", "recovery", "region-gated-input", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read, terminal_processes };
    /// The declared capabilities this Host implements and offers. `background-programs`, on Windows,
    /// macOS and Linux: this Host runs programs without a terminal for its Worker. `keeper`, on
    /// Windows, macOS and Linux: this Host attaches Keepers, holds its running terminals there, and
    /// releases them first.
    /// `prompt-gated-input`: this Host types a `PromptLineInput` only at a confirmed idle prompt.
    /// `screen-gated-input`: this Host types a `ScreenGatedKeyInput` only on the frame it names.
    /// `screen-gated-send`: and an attachment that goes away holding no key and no mouse button
    /// leaves no person's input, which the Hosts of 0.1.0-beta.22 recorded; a Worker sends a gated
    /// key only under this name.
    /// `screen-gated-prompt`: applies the screen gate to a bracketed paste and Enter together.
    /// `region-gated-send`: types a `RegionGatedKeyInput`, one key of its fixed set or one
    /// bracketed paste, only while the rows it names still hash to its digest.
    /// `resume-evidence`: gives each terminal a Program Resume token, and adds what its processes
    /// reported with it, and when Enter was pressed, to a process sample that asks.
    /// `terminal-lifecycle-read`: looks up the current state of one terminal.
    /// `terminal-processes`, on Windows, macOS and Linux: reads the processes and listening ports of
    /// this Host's terminals together, and ends one of those processes.
    /// `spawn-failure-reason`: adds why to a `spawn-failed` typed failure that the terminal's
    /// working directory caused.
    /// `managed-fish`: names that launch kind, which reads `other` without it.
    /// `paste-events`: offers a clipboard `PasteAutoInput` and a `PasteFileInput` as a Kitty paste
    /// event while the program has mode 5522 on, and answers its reads only from that paste.
    /// `recovery`, on macOS and Linux: this Host recovers a terminal or a program the Keeper kept
    /// after its Host ended.
    pub const capabilities: []const []const u8 = if (builtin.os.tag == .windows)
        &.{ "background-programs", "keeper", managed_fish, paste_events, "prompt-gated-input", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read, terminal_processes }
    else if (builtin.os.tag == .macos or builtin.os.tag == .linux)
        &.{ "background-programs", "keeper", managed_fish, paste_events, "prompt-gated-input", "recovery", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read, terminal_processes }
    else
        &.{ managed_fish, paste_events, "prompt-gated-input", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read };
    /// `capabilities` with `handover` and `recovery`, on Windows, macOS and Linux: this Host moves
    /// running terminals to and from another Host through the Keeper, and recovers a program the
    /// Keeper kept after its Host ended. Each works without the other.
    pub const capabilities_with_handover: []const []const u8 = if (builtin.os.tag == .windows)
        &.{ "background-programs", "handover", "keeper", managed_fish, paste_events, "prompt-gated-input", "recovery", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read, terminal_processes }
    else if (builtin.os.tag == .macos or builtin.os.tag == .linux)
        &.{ "background-programs", "handover", "keeper", managed_fish, paste_events, "prompt-gated-input", "recovery", region_gated_send, resume_evidence, "screen-gated-input", "screen-gated-prompt", "screen-gated-send", spawn_failure_reason, terminal_lifecycle_read, terminal_processes }
    else
        capabilities;

    /// What this Host offers; `handover` only where its conpty can take a moved terminal.
    pub fn offered(handover: bool) []const []const u8 {
        return if (handover) capabilities_with_handover else capabilities;
    }
    pub const development_fingerprint: []const u8 = options.worker_host_fingerprint;
};

/// The Keeper's `OBKP` connection, which the Keeper accepts from its Hosts and its Worker.
pub const keeper = struct {
    pub const name = "keeper";
    pub const generations: message.GenerationRange = .{ .lowest = 1, .highest = 1 };
    /// Before the Worker may ask the Keeper to `assign` an orphaned holding to a Host that claims
    /// it, or to `discard` one.
    pub const recovery = "recovery";
    /// Before a Host may hold a background program with `hold-program`, and the Worker's `status`
    /// lists program holdings.
    pub const programs = "programs";
    /// Before a Host may hold a terminal's PTY master with `hold-pty`, and the Worker's `status`
    /// lists PTY holdings.
    pub const pty = "pty";
    /// Before a Host may ask the Keeper to start and parent a terminal's leader with `spawn` and
    /// reap it with `reap`, and the Keeper sends `exited`.
    pub const parent = "parent";
    /// Before the Worker may ask the Keeper to re-execute itself in place with `reexec`.
    pub const reexec = "reexec";
    /// Before a Host may give the Keeper a terminal's journal with `keep-journal`, `inspect` hands it
    /// to the Host that takes the terminal over, and the Worker's `status` tells which terminals have
    /// one.
    pub const journal = "journal";
    pub const declared_capabilities: []const []const u8 = &.{ journal, parent, programs, pty, recovery, reexec };
    /// What this build's Keeper serves and its Hosts offer: Windows holds handles and programs;
    /// macOS and Linux hold PTY masters and program pipes, parent leaders and programs, and
    /// re-execute in place.
    pub const capabilities: []const []const u8 = if (builtin.os.tag == .macos or builtin.os.tag == .linux)
        &.{ journal, parent, programs, pty, recovery, reexec }
    else
        &.{ journal, programs, recovery };
    pub const development_fingerprint: []const u8 = options.keeper_fingerprint;
};

/// This build's acceptor profile for `worker-host`: the registry's generations, the implemented
/// capability names, and the fingerprint exactly when `environment` is not `orchbee`.
pub fn workerHostProfile(
    product_version: []const u8,
    build: message.Build,
    environment: []const u8,
    handover: bool,
) admission.Profile {
    var result = profile(worker_host, product_version, build, environment);
    result.capabilities = worker_host.offered(handover);
    return result;
}

/// This build's acceptor profile for `keeper`, on the same terms.
pub fn keeperProfile(
    product_version: []const u8,
    build: message.Build,
    environment: []const u8,
) admission.Profile {
    return profile(keeper, product_version, build, environment);
}

fn profile(
    comptime entry: type,
    product_version: []const u8,
    build: message.Build,
    environment: []const u8,
) admission.Profile {
    const release = std.mem.eql(u8, environment, message.release_environment);
    return .{
        .connection = entry.name,
        .generations = entry.generations,
        .capabilities = entry.capabilities,
        .product_version = product_version,
        .build = build,
        .environment = environment,
        .fingerprint = if (release) null else entry.development_fingerprint,
    };
}
