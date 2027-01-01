//! What a terminal knows that helps to open again what its programs show, as the engine keeps it and
//! a process sample carries it.
const std = @import("std");

/// The command that opens what a program shows again.
pub const Command = struct {
    /// Its words, the program first, separated by NUL, which no word can hold.
    words: []const u8,
    /// Where it has to start, when the program said so.
    directory: ?[]const u8,

    pub fn dupe(self: Command, allocator: std.mem.Allocator) error{OutOfMemory}!Command {
        const words = try allocator.dupe(u8, self.words);
        errdefer allocator.free(words);
        return .{
            .words = words,
            .directory = if (self.directory) |directory| try allocator.dupe(u8, directory) else null,
        };
    }

    pub fn deinit(self: Command, allocator: std.mem.Allocator) void {
        allocator.free(self.words);
        if (self.directory) |directory| allocator.free(directory);
    }
};

/// The report of one live process.
pub const Report = struct {
    pid: u32,
    /// Null when the process shows nothing to come back to.
    command: ?Command,

    pub fn deinit(self: Report, allocator: std.mem.Allocator) void {
        if (self.command) |command| command.deinit(allocator);
    }

    pub fn freeAll(reports: []const Report, allocator: std.mem.Allocator) void {
        for (reports) |report| report.deinit(allocator);
        allocator.free(reports);
    }
};

/// What the Server tells from which conversation an Agent of the terminal is in.
pub const Evidence = struct {
    /// What its live processes reported about coming back.
    reports: []const Report,
    /// When Enter was pressed in it last, in Unix milliseconds and in that order.
    enter_times: []const u64,

    pub fn deinit(self: Evidence, allocator: std.mem.Allocator) void {
        Report.freeAll(self.reports, allocator);
        allocator.free(self.enter_times);
    }
};
