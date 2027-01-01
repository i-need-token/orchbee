//! OSC 7577 program resume: the token one terminal's programs prove their reports with, the judge of
//! a report, and the last report of each process that sent one. `program_sequences.zig` finds the
//! reports in child output.
//!
//! A report names the command that opens what a program shows again. The rules follow the Program
//! Resume specification (https://www.superlogical.com/rex/docs/build/program-resume). The Host keeps
//! the words and never runs them: the Server takes only a conversation from them, and only of an
//! Agent it knows how to open again.
const std = @import("std");
const builtin = @import("builtin");
const platform = @import("terminal-host-platform");
const program_sequences = @import("program_sequences.zig");
const resume_evidence = @import("terminal-host-model").resume_evidence;

const Command = resume_evidence.Command;
const Report = resume_evidence.Report;
const Sha256 = std.crypto.hash.sha2.Sha256;
const Process = platform.process.SampledProcess;
const windows = builtin.os.tag == .windows;

pub const token_bytes = 32;
pub const Token = [token_bytes]u8;
/// The processes of one terminal whose last report is held; past it the least useful one goes.
pub const max_records = 8;
pub const max_words = 256;
/// Every byte of a command comes from one sequence, whose base64 is longer than the text.
pub const max_command_bytes = program_sequences.max_sequence_bytes;
/// How far a report's time may lie from the Host's clock.
const window_seconds = 60;

/// A new token, from a cryptographically secure source.
pub fn mintToken() Token {
    const encoder = std.base64.url_safe_no_pad.Encoder;
    var entropy: [token_bytes / 4 * 3]u8 = undefined;
    comptime std.debug.assert(encoder.calcSize(entropy.len) == token_bytes);
    platform.thread_sync.io().random(&entropy);
    var token: Token = undefined;
    _ = encoder.encode(&token, &entropy);
    return token;
}

/// Whether `text` can be a token this module minted.
pub fn isToken(text: []const u8) bool {
    if (text.len != token_bytes) return false;
    for (text) |byte| if (!std.ascii.isAlphanumeric(byte) and byte != '_' and byte != '-') return false;
    return true;
}

/// The times a report read now may name, in seconds since the epoch.
pub const Window = struct {
    earliest: u64,
    latest: u64,

    /// Output read between two moments, in Unix nanoseconds, carries reports made between them.
    pub fn between(first_ns: u64, last_ns: u64) Window {
        return .{
            .earliest = first_ns / std.time.ns_per_s -| window_seconds,
            .latest = last_ns / std.time.ns_per_s +| window_seconds,
        };
    }
};

/// Whether a report could have stated `command`.
pub fn isValid(command: Command) bool {
    var words = std.mem.splitScalar(u8, command.words, 0);
    if (!isProgram(words.first())) return false;
    words.reset();
    var count: usize = 0;
    while (words.next()) |word| : (count += 1) {
        if (count == max_words or !program_sequences.isPlainText(word)) return false;
    }
    const directory = command.directory orelse return true;
    return program_sequences.isPlainText(directory) and isAbsolute(directory);
}

/// What a process last said about coming back.
pub const Held = union(enum) {
    command: Command,
    /// It shows nothing to come back to.
    nothing,
    /// It said something this Host cannot take, so what it said before no longer holds.
    unknown,

    fn deinit(self: Held, allocator: std.mem.Allocator) void {
        switch (self) {
            .command => |command| command.deinit(allocator),
            .nothing, .unknown => {},
        }
    }
};

pub const Record = struct {
    pid: u32,
    /// When the last accepted report was made, in seconds since the epoch.
    time: u64,
    held: Held,
};

/// One terminal's token and records, owned by its terminal lock. Nothing but a report changes a
/// record: no escape sequence of untrusted output can, so a reset keeps them.
pub const Records = struct {
    /// Null for a terminal a Host without this protocol started, which admits no report.
    token: ?Token = null,
    items: [max_records]Record = undefined,
    count: usize = 0,

    pub fn deinit(self: *Records, allocator: std.mem.Allocator) void {
        for (self.slice()) |record| record.held.deinit(allocator);
        self.* = .{};
    }

    pub fn slice(self: *const Records) []const Record {
        return self.items[0..self.count];
    }

    /// Judges one report. A report without a valid proof or time has no effect. Past both, one that
    /// breaks a rule withdraws what its process said before.
    pub fn take(self: *Records, allocator: std.mem.Allocator, body: []const u8, window: Window) void {
        const pairs = proven(body, &(self.token orelse return)) orelse return;
        const time = number(u64, valueOf(pairs, "time") orelse return) orelse return;
        if (time < window.earliest or time > window.latest) return;
        // A report without a usable pid has no owner, so there is nothing to withdraw.
        const pid = number(u32, valueOf(pairs, "pid") orelse return) orelse return;
        const earlier = self.find(pid);
        if (earlier) |record| if (time < record.time) return;

        var scratch: [max_command_bytes]u8 = undefined;
        const accepted: ?Held = switch (parse(pairs, &scratch) orelse .unknown) {
            .command => |command| if (command.dupe(allocator)) |owned| .{ .command = owned } else |_| null,
            .nothing => .nothing,
            .unknown => null,
        };
        if (earlier) |record| {
            record.held.deinit(allocator);
            record.held = accepted orelse .unknown;
            if (accepted != null) record.time = time;
        } else if (accepted) |said| self.add(allocator, .{ .pid = pid, .time = time, .held = said });
    }

    /// Takes over what another Host held. On failure `self` holds a part, which `deinit` frees.
    pub fn adopt(self: *Records, allocator: std.mem.Allocator, kept: Records) error{OutOfMemory}!void {
        self.token = kept.token;
        for (kept.slice()) |record| self.add(allocator, .{
            .pid = record.pid,
            .time = record.time,
            .held = switch (record.held) {
                .command => |command| .{ .command = try command.dupe(allocator) },
                .nothing => .nothing,
                .unknown => .unknown,
            },
        });
    }

    fn add(self: *Records, allocator: std.mem.Allocator, record: Record) void {
        if (self.count == max_records) {
            const spare = self.leastUseful();
            self.items[spare].held.deinit(allocator);
            self.items[spare] = record;
            return;
        }
        self.items[self.count] = record;
        self.count += 1;
    }

    /// What the processes of a sample said, in the records' order, owned by `allocator`. A process
    /// that started after a report was made only took over the identifier of the one that made it.
    pub fn ofProcesses(
        self: *const Records,
        allocator: std.mem.Allocator,
        processes: []const Process,
    ) error{OutOfMemory}![]Report {
        var reports: std.ArrayList(Report) = try .initCapacity(allocator, self.count);
        errdefer {
            for (reports.items) |report| report.deinit(allocator);
            reports.deinit(allocator);
        }
        for (self.slice()) |record| {
            const process = for (processes) |process| {
                if (process.pid == record.pid) break process;
            } else continue;
            if (process.creation_time > madeBefore(record.time)) continue;
            const command: ?Command = switch (record.held) {
                .command => |command| try command.dupe(allocator),
                .nothing => null,
                .unknown => continue,
            };
            reports.appendAssumeCapacity(.{ .pid = record.pid, .command = command });
        }
        return reports.toOwnedSlice(allocator);
    }

    fn find(self: *Records, pid: u32) ?*Record {
        for (self.items[0..self.count]) |*record| if (record.pid == pid) return record;
        return null;
    }

    /// The record to give up when every place is taken: one that names no command, or the oldest.
    fn leastUseful(self: *const Records) usize {
        var least: usize = 0;
        for (self.slice(), 0..) |record, index| {
            const chosen = self.items[least];
            const names = record.held == .command;
            const chosen_names = chosen.held == .command;
            if (if (names == chosen_names) record.time < chosen.time else chosen_names) least = index;
        }
        return least;
    }
};

/// The end of the second a report names, on the scale of a process's creation time.
fn madeBefore(seconds: u64) u64 {
    const intervals_per_second = std.time.ns_per_s / 100;
    return (seconds +| 1) *| intervals_per_second +| platform.process.unix_epoch_creation_time;
}

const mac_key = "mac";
const mac_marker = ":" ++ mac_key ++ "=";
const mac_digits = Sha256.digest_length * 2;

/// The pairs before the mac that ends `body`, when the mac proves them with `token`.
pub fn proven(body: []const u8, token: []const u8) ?[]const u8 {
    const tail = mac_marker.len + mac_digits;
    if (body.len < tail) return null;
    const pairs = body[0 .. body.len - tail];
    if (!std.mem.eql(u8, body[pairs.len..][0..mac_marker.len], mac_marker)) return null;
    const digits = body[body.len - mac_digits ..];
    for (digits) |digit| if (std.ascii.isUpper(digit)) return null;
    var stated: [Sha256.digest_length]u8 = undefined;
    _ = std.fmt.hexToBytes(&stated, digits) catch return null;
    var hash: Sha256 = .init(.{});
    hash.update(pairs);
    hash.update(":");
    hash.update(token);
    return if (std.crypto.timing_safe.eql([Sha256.digest_length]u8, stated, hash.finalResult())) pairs else null;
}

/// The value the first pair with `key` has.
fn valueOf(pairs: []const u8, key: []const u8) ?[]const u8 {
    var all = std.mem.splitScalar(u8, pairs, ':');
    while (all.next()) |pair| {
        if (pair.len > key.len and pair[key.len] == '=' and std.mem.startsWith(u8, pair, key)) {
            return pair[key.len + 1 ..];
        }
    }
    return null;
}

/// A positive decimal number without a leading zero that `T` can hold.
fn number(comptime T: type, digits: []const u8) ?T {
    if (digits.len == 0 or digits[0] == '0') return null;
    for (digits) |digit| if (!std.ascii.isDigit(digit)) return null;
    return std.fmt.parseInt(T, digits, 10) catch null;
}

const Key = enum { pid, time, argv, cwd, clear, need };

/// What the proven `pairs` say, with their text in `scratch`; null when they break a rule.
fn parse(pairs: []const u8, scratch: *[max_command_bytes]u8) ?Held {
    var values: [std.enums.values(Key).len]?[]const u8 = @splat(null);
    var all = std.mem.splitScalar(u8, pairs, ':');
    while (all.next()) |text| {
        const pair = program_sequences.Pair.parse(text) orelse return null;
        if (std.mem.eql(u8, pair.key, mac_key) or valueOf(all.rest(), pair.key) != null) return null;
        // An unknown key has no meaning unless `need` names it.
        const key = std.meta.stringToEnum(Key, pair.key) orelse continue;
        values[@intFromEnum(key)] = pair.value;
    }
    if (values[@intFromEnum(Key.need)]) |names| {
        var each = std.mem.splitScalar(u8, names, ',');
        while (each.next()) |name| {
            if (std.meta.stringToEnum(Key, name) == null and !std.mem.eql(u8, name, mac_key)) return null;
        }
    }
    var used: usize = 0;
    const directory: ?[]const u8 = if (values[@intFromEnum(Key.cwd)]) |encoded| directory: {
        const text = program_sequences.decodeText(encoded, scratch) orelse return null;
        if (!isAbsolute(text)) return null;
        used = text.len;
        break :directory text;
    } else null;
    const argv = values[@intFromEnum(Key.argv)] orelse {
        const clear = values[@intFromEnum(Key.clear)] orelse return null;
        return if (std.mem.eql(u8, clear, "1")) .nothing else null;
    };
    if (values[@intFromEnum(Key.clear)] != null) return null;
    const start = used;
    var count: usize = 0;
    var elements = std.mem.splitScalar(u8, argv, ',');
    while (elements.next()) |element| : (count += 1) {
        if (count == max_words) return null;
        if (count != 0) {
            scratch[used] = 0;
            used += 1;
        }
        const word = program_sequences.decodeText(element, scratch[used..]) orelse return null;
        if (count == 0 and !isProgram(word)) return null;
        used += word.len;
    }
    return .{ .command = .{ .words = scratch[start..used], .directory = directory } };
}

/// A bare command name or an absolute path of this system.
fn isProgram(word: []const u8) bool {
    if (isAbsolute(word)) return true;
    if (word.len == 0 or word[0] == '-' or std.mem.indexOfScalar(u8, word, '/') != null) return false;
    return !windows or (std.mem.indexOfScalar(u8, word, '\\') == null and !hasDrive(word));
}

fn isAbsolute(path: []const u8) bool {
    if (!windows) return std.mem.startsWith(u8, path, "/");
    if (std.mem.startsWith(u8, path, "\\\\")) return path.len > 2 and !isSeparator(path[2]);
    return hasDrive(path) and path.len > 2 and isSeparator(path[2]);
}

fn hasDrive(path: []const u8) bool {
    return path.len > 1 and std.ascii.isAlphabetic(path[0]) and path[1] == ':';
}

fn isSeparator(byte: u8) bool {
    return byte == '\\' or byte == '/';
}
