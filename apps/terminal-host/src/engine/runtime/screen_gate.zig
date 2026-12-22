//! The screen gate: the rules one screen-gated key passes, at preparation and
//! again at publication, before the Host types it. The sender decided on a
//! frame it read earlier; the gate holds only while that frame is still the
//! screen and no person has acted on this terminal since the sender first saw
//! what it answers, nor shortly before the key. A region gate holds while the
//! rows the decision rests on still show what the sender read, whatever the
//! rest of the screen does, only on a frame drawn after the last gated key or
//! once that key is long past, and only while no person has acted since the
//! request the key belongs to began, nor shortly before it.
const std = @import("std");
const protocol = @import("terminal-protocol");

/// A person's input this recent refuses the key, and so does the last gated key
/// for a region key on a screen that shows nothing since. The sender cannot
/// shorten it.
pub const quiet_nanoseconds: u64 = protocol.Limits.screen_gate_quiet_milliseconds * std.time.ns_per_ms;

pub const Error = error{
    ScreenChanged,
    ScreenAlreadyTyped,
    ScreenInputPending,
    ScreenPersonInput,
    ScreenPersonRecent,
};

/// The frame the sender decided on and what a person's input is dated against.
pub const Gate = struct {
    generation: u64,
    revision: u64,
    since: Since,
    requires_bracketed_paste: bool = false,
    /// The rows a region gate compares; a screen gate compares the whole frame.
    region: ?Region = null,
};

/// From when on a person's input refuses the key.
pub const Since = union(enum) {
    /// The revision at which the sender first saw the prompt it answers.
    first_seen: u64,
    /// When the person asked for the key, on the runtime's clock; null when it
    /// has none. A revision cannot say it: a screen that stays still keeps the
    /// revision an older input landed on, so that input would never grow old.
    asked_nanoseconds: ?u64,
};

/// Visible rows of the active screen and the digest the sender read them with,
/// in the geometry it read them at.
pub const Region = struct {
    columns: u16,
    rows: u16,
    first_row: u16,
    row_count: u16,
    digest: [32]u8,
};

/// The content revision and the time at which a person last acted.
pub const PersonInput = struct {
    revision: u64,
    /// Null when the runtime had no clock; such an input never grows old.
    at_nanoseconds: ?u64,
};

/// When pointer motion without a button last reached the program.
pub const PointerInput = struct {
    /// Null when the runtime had no clock; such motion never grows old.
    at_nanoseconds: ?u64,
};

/// The last gated key: the revision the screen showed as it was typed, and when.
pub const TypedInput = struct {
    revision: u64,
    /// Null when the runtime had no clock; such a key never grows old.
    at_nanoseconds: ?u64,
};

/// What the runtime remembers about client input. Every client input is a
/// person's, whether or not it encodes to bytes, except a focus report,
/// pointer motion without a button, a screen-gated key, and the cleanup of an
/// attachment that held no key or button. input_mutex protects this.
pub const InputRecord = struct {
    /// Until its runtime starts a terminal, a record refuses every key, as if a
    /// person had acted on every screen. A launched terminal starts as
    /// `launched`, a restored one with a person's input on its arrival screen.
    person: ?PersonInput = .{ .revision = std.math.maxInt(u64), .at_nanoseconds = null },
    /// Pointer motion without a button that reached the program. It is not a
    /// person's input, but a program that tracks the pointer may move a
    /// highlight under it, so a key waits until the program has drawn that.
    pointer: ?PointerInput = null,
    typed: ?TypedInput = null,

    /// A terminal this Host launched: no person has acted on it yet.
    pub const launched: InputRecord = .{ .person = null };

    pub fn notePerson(self: *InputRecord, revision: u64, now_nanoseconds: ?u64) void {
        self.person = .{ .revision = revision, .at_nanoseconds = now_nanoseconds };
    }

    pub fn notePointer(self: *InputRecord, now_nanoseconds: ?u64) void {
        self.pointer = .{ .at_nanoseconds = now_nanoseconds };
    }

    pub fn noteTyped(self: *InputRecord, revision: u64, now_nanoseconds: ?u64) void {
        self.typed = .{ .revision = revision, .at_nanoseconds = now_nanoseconds };
    }
};

/// The terminal facts one check reads, sampled under terminal_mutex then
/// input_mutex.
pub const Screen = struct {
    generation: u64,
    revision: u64,
    /// A reader batch is between its parse and its commit.
    committing: bool,
    /// Client entries reserved or queued, the checked key's own included.
    pending_entries: usize,
    now_nanoseconds: ?u64,
    /// A region gate's rows show its digest in its geometry. A screen gate
    /// reads no region.
    region_holds: bool = true,
};

/// Returns the first rule that fails. `own_entries` is what the checked key
/// itself holds in the queue: nothing at preparation, one entry at publication.
pub fn check(gate: Gate, screen: Screen, record: InputRecord, own_entries: usize) Error!void {
    if (gate.region != null) {
        // The screen may have moved on elsewhere, but not on the decided rows.
        if (screen.committing or screen.generation != gate.generation or
            screen.revision < gate.revision or !screen.region_holds) return error.ScreenChanged;
        // A frame that was already on screen when the last gated key was typed
        // cannot show what that key did, so nothing is decided on it yet. Once
        // the quiet time has passed the key changed nothing there, as at the
        // end of a list; refused for good, no later key would ever go in.
        if (record.typed) |typed| {
            if (typed.revision >= gate.revision and
                !quietBetween(typed.at_nanoseconds, screen.now_nanoseconds)) return error.ScreenAlreadyTyped;
        }
    } else {
        if (screen.committing or screen.generation != gate.generation or
            screen.revision != gate.revision) return error.ScreenChanged;
        if (record.typed) |typed| {
            if (typed.revision == gate.revision) return error.ScreenAlreadyTyped;
        }
    }
    if (screen.pending_entries != own_entries) return error.ScreenInputPending;
    if (record.person) |person| {
        const until = switch (gate.since) {
            .first_seen => |revision| until: {
                if (person.revision >= revision) return error.ScreenPersonInput;
                break :until screen.now_nanoseconds;
            },
            .asked_nanoseconds => |asked| until: {
                if (person.at_nanoseconds) |at| {
                    if (at >= asked orelse at) return error.ScreenPersonInput;
                }
                break :until asked;
            },
        };
        if (!quietBetween(person.at_nanoseconds, until)) return error.ScreenPersonRecent;
    }
    // Pointer motion delivered at or after the decided frame could have moved a
    // highlight that frame does not show yet, and motion is not numbered by the
    // frame it reached. Within the quiet time the program has drawn what the
    // motion changed, and the sender reads that later frame and decides again.
    if (record.pointer) |pointer| {
        if (!quietBetween(pointer.at_nanoseconds, screen.now_nanoseconds)) return error.ScreenPersonRecent;
    }
}

/// Whether the quiet time lies between `at` and `until`; never without both.
fn quietBetween(at_nanoseconds: ?u64, until_nanoseconds: ?u64) bool {
    const at = at_nanoseconds orelse return false;
    const until = until_nanoseconds orelse return false;
    return until -| at >= quiet_nanoseconds;
}
