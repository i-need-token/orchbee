//! Orchbee's managed startup for an interactive zsh, bash or fish on POSIX. The scripts live in the
//! `shell-integration` directory installed beside the Host executable: zsh gets `ZDOTDIR` pointed
//! at its directory, with the person's own value kept in `ORCHBEE_ZSH_ZDOTDIR`; bash gets
//! `--rcfile` naming its script in place of a login flag, with `ORCHBEE_BASH_LOGIN` set when a
//! login was asked for; and fish gets `--init-command` to read its script after its own startup
//! files. The person's own startup files run in each, and the scripts mark the prompt and its
//! commands. Only a shell given nothing but plain interactive or login flags is managed; any other
//! launch, a fish before 3.1, and every launch whose script is missing, runs as given, and the
//! variables only a managed launch reads are removed from it.
const std = @import("std");
const process_types = @import("process_types.zig");
const thread_sync = @import("thread_sync.zig");

/// The variable through which a launch asks a managed shell to run an Agent as its first command.
pub const agent_start_variable = "ORCHBEE_AGENT_START";
const zsh_directory_variable = "ORCHBEE_ZSH_ZDOTDIR";
const bash_login_variable = "ORCHBEE_BASH_LOGIN";

pub const Prepared = struct {
    /// What starts in place of the launch's own program and then becomes it.
    executable: ?[]const u8 = null,
    arguments: []const []const u8,
    launch_kind: process_types.LaunchKind,
};

pub const Shell = enum { zsh, bash, fish };

/// The managed shell `executable` names, when every argument is a plain interactive or login flag.
pub fn managedShell(executable: []const u8, arguments: []const []const u8) ?Shell {
    const shell = std.meta.stringToEnum(Shell, std.fs.path.basenamePosix(executable)) orelse return null;
    for (arguments) |argument| {
        if (!oneOf(argument, &.{ "-i", "-l", "-il", "-li", "--login" })) return null;
    }
    return shell;
}

/// The arguments and environment that give `executable` the managed startup, completing
/// `environment` in place. A name without a folder runs from the first of `candidates` there is.
pub fn prepare(
    arena: std.mem.Allocator,
    environment: *std.process.Environ.Map,
    executable: []const u8,
    candidates: []const [*:0]const u8,
    arguments: []const []const u8,
) !Prepared {
    const managed: ?Prepared = if (managedShell(executable, arguments)) |shell| switch (shell) {
        .zsh => try zsh(arena, environment, arguments, integrationDirectory(arena)),
        .bash => try bash(arena, environment, arguments, integrationDirectory(arena)),
        .fish => try fish(arena, environment, executable, candidates, arguments, integrationDirectory(arena)),
    } else null;
    const prepared = managed orelse unmanaged(arguments);
    if (prepared.launch_kind != .managed_zsh) _ = environment.orderedRemove(zsh_directory_variable);
    if (prepared.launch_kind != .managed_bash) _ = environment.orderedRemove(bash_login_variable);
    if (prepared.launch_kind == .other) _ = environment.orderedRemove(agent_start_variable);
    return prepared;
}

fn unmanaged(arguments: []const []const u8) Prepared {
    return .{ .arguments = arguments, .launch_kind = .other };
}

fn zsh(
    arena: std.mem.Allocator,
    environment: *std.process.Environ.Map,
    arguments: []const []const u8,
    root: ?[]const u8,
) !?Prepared {
    const directory = try std.fs.path.join(arena, &.{ root orelse return null, "zsh" });
    if (!readable(arena, directory, ".zshenv") or !readable(arena, directory, "orchbee.zsh")) return null;
    if (environment.get("ZDOTDIR")) |original| {
        try environment.put(zsh_directory_variable, original);
    } else {
        _ = environment.orderedRemove(zsh_directory_variable);
    }
    try environment.put("ZDOTDIR", directory);
    return .{ .arguments = arguments, .launch_kind = .managed_zsh };
}

/// bash reads `--rcfile` only when it is not a login shell, so a login flag becomes the script's
/// login emulation, and `--rcfile` comes first, as bash takes long options only there.
fn bash(
    arena: std.mem.Allocator,
    environment: *std.process.Environ.Map,
    arguments: []const []const u8,
    root: ?[]const u8,
) !?Prepared {
    const directory = try std.fs.path.join(arena, &.{ root orelse return null, "bash" });
    if (!readable(arena, directory, "orchbee.bash")) return null;
    var prepared: std.ArrayList([]const u8) = .empty;
    try prepared.appendSlice(arena, &.{ "--rcfile", try std.fs.path.join(arena, &.{ directory, "orchbee.bash" }) });
    var login = false;
    for (arguments) |argument| {
        if (oneOf(argument, &.{ "-l", "--login" })) {
            login = true;
        } else if (oneOf(argument, &.{ "-il", "-li" })) {
            login = true;
            try prepared.append(arena, "-i");
        } else {
            try prepared.append(arena, argument);
        }
    }
    if (login) {
        try environment.put(bash_login_variable, "1");
    } else {
        _ = environment.orderedRemove(bash_login_variable);
    }
    return .{ .arguments = prepared.items, .launch_kind = .managed_bash };
}

/// fish runs `--init-command` after every startup file and before its first prompt, for a login
/// shell too, so the given flags stay. One argument holds the option and its command, in which the
/// script's path is a fish single-quoted word.
///
/// The functions installed with a fish tell its version without running it. Up to 3.0 `eval` is
/// one: such a fish cannot read the script, and before 2.7 it ends at an option it does not know.
/// From 3.2 on `fish_add_path` is one. fish 3.1 takes the terminal back from an Agent start only
/// while it ignores SIGTTOU, which later ones do by themselves, so a shell that ignores the signal
/// becomes that fish; it gives the programs it runs the default again.
fn fish(
    arena: std.mem.Allocator,
    environment: *const std.process.Environ.Map,
    executable: []const u8,
    candidates: []const [*:0]const u8,
    arguments: []const []const u8,
    root: ?[]const u8,
) !?Prepared {
    const directory = try std.fs.path.join(arena, &.{ root orelse return null, "fish" });
    if (!readable(arena, directory, "orchbee.fish")) return null;
    const functions = fishFunctions(arena, executable, candidates);
    if (functions) |own| if (readable(arena, own, "eval.fish")) return null;
    var option: std.ArrayList(u8) = .empty;
    try option.appendSlice(arena, "--init-command=source '");
    for (try std.fs.path.join(arena, &.{ directory, "orchbee.fish" })) |byte| {
        if (byte == '\\' or byte == '\'') try option.append(arena, '\\');
        try option.append(arena, byte);
    }
    try option.append(arena, '\'');
    const prepared = try arena.alloc([]const u8, arguments.len + 1);
    @memcpy(prepared[0..arguments.len], arguments);
    prepared[arguments.len] = option.items;
    const ignores = if (functions) |own| readable(arena, own, "fish_add_path.fish") else true;
    if (ignores or environment.get(agent_start_variable) == null)
        return .{ .arguments = prepared, .launch_kind = .managed_fish };
    const ignoring = [_][]const u8{ "-c", "trap '' TTOU; exec \"$0\" \"$@\"", executable };
    return .{
        .executable = "/bin/sh",
        .arguments = try std.mem.concat(arena, []const u8, &.{ &ignoring, prepared }),
        .launch_kind = .managed_fish,
    };
}

/// The folder of the functions installed with the fish a launch runs. Null when there is none
/// beside the program, as with a fish in one file, which only later versions come as.
fn fishFunctions(arena: std.mem.Allocator, executable: []const u8, candidates: []const [*:0]const u8) ?[]const u8 {
    const io = thread_sync.io();
    var buffer: [std.fs.max_path_bytes]u8 = undefined;
    const length = if (std.mem.indexOfScalar(u8, executable, '/') != null)
        std.Io.Dir.cwd().realPathFile(io, executable, &buffer) catch return null
    else for (candidates) |candidate| {
        break std.Io.Dir.cwd().realPathFile(io, std.mem.span(candidate), &buffer) catch continue;
    } else return null;
    const programs = std.fs.path.dirnamePosix(buffer[0..length]) orelse return null;
    const prefix = std.fs.path.dirnamePosix(programs) orelse return null;
    const functions = std.fs.path.join(arena, &.{ prefix, "share/fish/functions" }) catch return null;
    std.Io.Dir.accessAbsolute(io, functions, .{}) catch return null;
    return functions;
}

fn integrationDirectory(arena: std.mem.Allocator) ?[]const u8 {
    const executable_directory = std.process.executableDirPathAlloc(thread_sync.io(), arena) catch return null;
    return std.fs.path.join(arena, &.{ executable_directory, "shell-integration" }) catch null;
}

fn readable(arena: std.mem.Allocator, directory: []const u8, name: []const u8) bool {
    const path = std.fs.path.join(arena, &.{ directory, name }) catch return false;
    std.Io.Dir.accessAbsolute(thread_sync.io(), path, .{ .read = true }) catch return false;
    return true;
}

fn oneOf(value: []const u8, choices: []const []const u8) bool {
    for (choices) |choice| if (std.mem.eql(u8, value, choice)) return true;
    return false;
}
