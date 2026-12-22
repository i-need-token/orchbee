//! Keeps the key that follows a resize at the prompt of an MSYS2 or Cygwin bash, Git Bash included.
//!
//! Two threads of that runtime take a resize from the console's input. The one waiting for a key
//! lets go of the input lock while it raises SIGWINCH. When the other removes the resize meanwhile,
//! the first still discards one record, so it waits for the next key and loses it, however much
//! later that is typed: a command loses its first letter, and a paste loses the ESC of its opening
//! marker and shows both markers as text. (`process_input_message` and `cons_master_thread` in
//! `winsup/cygwin/fhandler/console.cc`, runtimes 3.6.10 to 3.6.12.)
//!
//! Only input reaches the console in order with that key, so one NUL goes ahead of it to be the one
//! lost. A NUL that is not lost sets the mark in bash, which shows nothing, and `read` skips it.
//! Other programs act on it, vim by leaving insert mode and PowerShell by opening its completions,
//! so it goes out only while such a bash alone holds the console.
const std = @import("std");
const process_query = @import("process_query_windows.zig");

const windows = std.os.windows;

extern "kernel32" fn GetFileAttributesW([*:0]const u16) callconv(.winapi) windows.DWORD;
extern "kernel32" fn GetTickCount64() callconv(.winapi) u64;

pub const filler = "\x00";

/// How long after its request a resize can still reach the program behind newer input: the console
/// reads the two from separate pipes.
const arrival_ms = 250;

/// The newest resize whose lost key is still ahead.
pub const Pending = struct {
    /// System uptime at the request; zero when no resize is pending.
    requested_ms: std.atomic.Value(u64) = .init(0),

    pub fn note(self: *Pending) void {
        self.requested_ms.store(GetTickCount64(), .release);
    }

    /// Whether input written now can be the first the program sees after a resize. Once the console
    /// was sent every size and had `arrival_ms` to queue it, this input is, and later input is not.
    pub fn precedes(self: *Pending, signalled: bool) bool {
        const requested_ms = self.requested_ms.load(.acquire);
        if (requested_ms == 0) return false;
        if (signalled and GetTickCount64() -| requested_ms >= arrival_ms) {
            _ = self.requested_ms.cmpxchgStrong(requested_ms, 0, .acq_rel, .monotonic);
        }
        return true;
    }
};

/// Whether nothing but such a bash, and the launcher Git for Windows starts it through, holds the
/// Terminal's console.
pub fn holdsConsole(job: windows.HANDLE, root: windows.HANDLE) bool {
    return process_query.consoleImagesMatch(job, root, isBash);
}

fn isBash(image: []const u16) bool {
    const separator = std.mem.lastIndexOfScalar(u16, image, '\\') orelse return false;
    const name = image[separator + 1 ..];
    if (!equalsName(name, "bash.exe") and !equalsName(name, "sh.exe")) return false;
    const directory = image[0 .. separator + 1];
    // The launcher is `bin\bash.exe`, beside the `usr\bin` that holds the runtime and its bash.
    inline for (.{ "msys-2.0.dll", "cygwin1.dll", "..\\usr\\bin\\msys-2.0.dll" }) |runtime| {
        if (exists(directory, std.unicode.utf8ToUtf16LeStringLiteral(runtime))) return true;
    }
    return false;
}

fn equalsName(name: []const u16, comptime expected: []const u8) bool {
    if (name.len != expected.len) return false;
    for (name, expected) |unit, character| {
        if (unit > 0x7f or std.ascii.toLower(@intCast(unit)) != character) return false;
    }
    return true;
}

fn exists(directory: []const u16, name: []const u16) bool {
    var path: [windows.MAX_PATH:0]u16 = undefined;
    const length = directory.len + name.len;
    if (length > path.len) return false;
    @memcpy(path[0..directory.len], directory);
    @memcpy(path[directory.len..length], name);
    path[length] = 0;
    return GetFileAttributesW(path[0..length :0]) != 0xffff_ffff;
}
