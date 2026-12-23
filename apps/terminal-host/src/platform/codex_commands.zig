//! Which terminal a command of Codex goes to. One server in the background runs the commands of all
//! its windows, so what contains a command, and the terminal its environment names, are those of that
//! server: a terminal that closed days ago, or none. A window runs in the folder it was opened in and
//! a command in its conversation's, so a command goes to the window in the deepest folder that holds
//! its own. A person can end what a terminal lists, so a command that a window outside the terminals
//! read may have asked for goes to none of them.

const std = @import("std");
const builtin = @import("builtin");
const table = @import("process_table.zig");

/// Names its conversation to every command, and to all that a command starts.
pub const variable = "CODEX_SESSION_ID";

/// What a process does that runs Codex's own program.
pub const Part = enum {
    /// Runs the commands of windows that are other processes.
    server,
    window,
    /// Runs its own commands, as the server of an editor does, or none.
    other,
};

/// Whether a program whose file is named `name` is Codex's own.
pub fn named(name: []const u8) bool {
    return if (windows_paths) std.ascii.eqlIgnoreCase(name, "codex.exe") else std.mem.eql(u8, name, "codex");
}

fn partOf(command: []const u8) Part {
    var words = std.mem.tokenizeScalar(u8, afterProgram(command), ' ');
    if (!std.mem.eql(u8, words.next() orelse return .window, "app-server")) return .window;
    while (words.next()) |word| if (std.mem.eql(u8, word, "--listen")) return .server;
    return .other;
}

fn afterProgram(command: []const u8) []const u8 {
    if (command.len == 0) return command;
    const quoted = command[0] == '"' or command[0] == '\'';
    const end = if (quoted)
        std.mem.indexOfScalarPos(u8, command, 1, command[0])
    else
        std.mem.indexOfScalar(u8, command, ' ');
    return command[(end orelse return "") + 1 ..];
}

pub const Window = struct {
    /// Its terminal's place among those read; null for a window outside them.
    terminal: ?u16,
    folder: []const u8,
};

pub const Place = union(enum) {
    terminal: u16,
    outside,
    /// No window is in a folder that holds the command's.
    unknown,
};

const Seen = struct {
    identity: table.Identity,
    parent: ?u32,
    contained: bool,
};

/// What one reading found of Codex, in the memory of its sample.
pub const Reading = struct {
    windows: std.ArrayList(Window) = .empty,
    /// What Codex's own programs outside the terminals do.
    parts: std.AutoHashMapUnmanaged(u32, Part) = .empty,
    /// Whether a server runs, without which nothing else here is needed.
    served: bool = false,
    processes: std.AutoHashMapUnmanaged(u32, Seen) = .empty,

    /// Notes a process that runs Codex's own program, whose command and folder `text` has.
    pub fn note(self: *Reading, arena: std.mem.Allocator, pid: u32, terminal: ?u16, text: *const table.Text) !void {
        const part = partOf(text.command orelse return);
        if (terminal == null) {
            try self.parts.put(arena, pid, part);
            if (part == .server) self.served = true;
        }
        if (part == .window) if (text.folder) |folder|
            try self.windows.append(arena, .{ .terminal = terminal, .folder = folder });
    }

    /// Notes a process of the computer; `contained` when a terminal read contains it.
    pub fn see(self: *Reading, arena: std.mem.Allocator, identity: table.Identity, parent: ?u32, contained: bool) !void {
        try self.processes.put(arena, identity.pid, .{ .identity = identity, .parent = parent, .contained = contained });
    }

    /// The outermost command of a server that the process `pid` runs in, itself included, or null
    /// when it runs in none. The server is the parent of a command, but what a command started in the
    /// background outlives it, and only the variable still tells of that.
    pub fn commandOf(self: *const Reading, texts: *const table.Texts, pid: u32) ?table.Identity {
        if (self.parts.contains(pid)) return null;
        var process = self.processes.get(pid) orelse return null;
        var found: ?table.Identity = null;
        for (0..most_ancestors) |_| {
            if (process.contained) return null;
            const text = texts.entries.getPtr(process.identity);
            if (text != null and text.?.codex == true) found = process.identity;
            const parent = process.parent orelse break;
            if (self.parts.get(parent)) |part| return if (part == .server) process.identity else null;
            process = self.processes.get(parent) orelse break;
        }
        return found;
    }

    /// Where the command `text`, whose folder was asked for, goes. It stays with its terminal for as
    /// long as that is read, also once the window closed.
    pub fn placeOf(self: *const Reading, roster: *const table.Roster, text: *table.Text) Place {
        if (text.window) |id| for (roster.terminals.items, 0..) |terminal, at| {
            if (std.mem.eql(u8, &terminal.id, &id)) return .{ .terminal = @intCast(at) };
        };
        const place = find(self.windows.items, text.folder orelse return .unknown);
        if (place == .terminal) text.window = roster.terminals.items[place.terminal].id;
        return place;
    }
};

const most_ancestors = 64;

/// The place of a command that runs in `folder`. Of two terminals in one folder the first takes it.
fn find(windows: []const Window, folder: []const u8) Place {
    var place: Place = .unknown;
    var deepest: usize = 0;
    for (windows) |window| {
        const depth = depthOf(window.folder, folder) orelse continue;
        if (place != .unknown and depth < deepest) continue;
        const deeper = place == .unknown or depth > deepest;
        deepest = depth;
        const terminal = window.terminal orelse {
            place = .outside;
            continue;
        };
        if (deeper or (place == .terminal and terminal < place.terminal)) place = .{ .terminal = terminal };
    }
    return place;
}

/// How deep `folder` lies where it is `path` or holds it, by the length of its name.
fn depthOf(folder: []const u8, path: []const u8) ?usize {
    const holder = plain(folder);
    const held = plain(path);
    if (held.len < holder.len or (held.len > holder.len and !separates(held[holder.len]))) return null;
    for (holder, held[0..holder.len]) |a, b| {
        if (a == b or (separates(a) and separates(b))) continue;
        if (!windows_paths or std.ascii.toLower(a) != std.ascii.toLower(b)) return null;
    }
    return holder.len;
}

const windows_paths = builtin.os.tag == .windows;

fn separates(byte: u8) bool {
    return byte == '/' or (windows_paths and byte == '\\');
}

/// `path` without the prefix that only Windows' own calls need and without a separator at its end.
fn plain(path: []const u8) []const u8 {
    const prefix = "\\\\?\\";
    const named_path = if (windows_paths and std.mem.startsWith(u8, path, prefix)) path[prefix.len..] else path;
    return std.mem.trimEnd(u8, named_path, if (windows_paths) "\\/" else "/");
}

pub const testing = if (builtin.is_test) struct {
    pub const findFn = find;
} else struct {};
