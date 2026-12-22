//! Terminal-owned evidence that the root shell waits at a fresh, empty prompt.
//! The terminal mutex owns this state. Reader effects record OSC 133 prompt marks
//! in stream order; prompt-gated input checks the evidence before it reserves a
//! queue slot and again when it publishes.
const std = @import("std");
const ghostty_vt = @import("ghostty-vt");
const protocol = @import("terminal-protocol");

/// A prompt's input start must be at least this old before gated input writes.
pub const quiet_nanoseconds: u64 = protocol.Limits.prompt_line_quiet_milliseconds * std.time.ns_per_ms;

/// Each refusal names the first rule the terminal fails, in rule order.
pub const Refusal = error{
    PromptNotShell,
    PromptBusy,
    PromptFullScreen,
    PromptUnmarked,
    PromptNotAtPrompt,
    PromptInputPending,
    PromptChanged,
    /// Every other rule holds, but the input start is younger than the quiet
    /// period. Only this refusal is worth retrying once the period has passed.
    PromptSettling,
};

/// A, N, or P with no kind or the initial kind is primary; P may also name a
/// right, continuation, or secondary prompt.
pub const PromptKind = enum { primary, right, other };

pub const Phase = enum {
    /// No primary prompt start has arrived since launch.
    unmarked,
    /// A primary prompt started and its input start has not arrived.
    prompting,
    /// The latest primary prompt reached its input start; the anchor is set.
    input,
    /// A right prompt is drawn after that input start, as fish draws it; the anchor stays.
    right_prompt,
    /// Output, a command end, or a non-primary prompt followed the latest mark.
    away,
};

/// Client input facts read under input_mutex. Focus reports and the Host's own
/// terminal replies are not client input here.
pub const InputFacts = struct {
    /// Count of published client inputs.
    sequence: u64,
    /// Client queue entries that are reserved or not yet written.
    pending_entries: usize,
};

pub const Ready = struct {
    marked_at_nanoseconds: ?u64,
    serial: u64,
};

const Anchor = struct {
    input_pending: bool,
    input_sequence: u64,
    /// The prompt's line at the input start, by which `follow` knows it in another place.
    line: ?Line = null,
    line_digest: u64,
    marked_at_nanoseconds: ?u64,
    pending_wrap: bool,
    pin: *ghostty_vt.Pin,
    screen_generation: usize,
    screen_key: ghostty_vt.ScreenSet.Key,
};

pub const Tracker = struct {
    anchor: ?Anchor = null,
    phase: Phase = .unmarked,
    /// Advances on every transition, so a publication proves no mark arrived
    /// after its preparation.
    serial: u64 = 0,

    pub fn deinit(self: *Tracker, terminal: *ghostty_vt.Terminal) void {
        self.release(terminal);
    }

    /// A primary prompt starts a candidate. A right prompt belongs to the prompt
    /// it draws in; one drawn after the input start keeps the anchor only while
    /// no input is drawn there. A continuation or secondary prompt means the
    /// shell is not at a fresh prompt.
    pub fn promptStart(self: *Tracker, terminal: *ghostty_vt.Terminal, kind: PromptKind) void {
        switch (kind) {
            .primary => self.enter(terminal, .prompting),
            .right => switch (self.phase) {
                .unmarked, .prompting => {},
                .input => if (promptAlone(terminal, self.anchor.?)) {
                    self.advance(.right_prompt);
                } else self.enter(terminal, .away),
                .right_prompt, .away => self.enter(terminal, .away),
            },
            .other => if (self.phase != .unmarked) self.enter(terminal, .away),
        }
    }

    /// B or I. Only the input start of a primary prompt anchors the cursor; the
    /// one that ends a right prompt takes that prompt's text into the anchor.
    /// `repaints` is for fish, which draws its prompt again over the line being
    /// typed and marks all else it draws there: such a prompt is not fresh.
    pub fn inputStart(
        self: *Tracker,
        terminal: *ghostty_vt.Terminal,
        marked_at_nanoseconds: ?u64,
        input: InputFacts,
        repaints: bool,
    ) void {
        switch (self.phase) {
            .unmarked => return,
            .prompting => {},
            .right_prompt => if (onScreen(terminal, self.anchor.?)) {
                const anchor = &self.anchor.?;
                anchor.line = lineAt(terminal.screens.active, anchor.pin.*, anchor.pending_wrap);
                anchor.line_digest = restDigest(anchor.pin.*);
                anchor.marked_at_nanoseconds = marked_at_nanoseconds;
                return self.advance(.input);
            } else return self.enter(terminal, .away),
            .input, .away => return self.enter(terminal, .away),
        }
        self.enter(terminal, .away);
        const screen = terminal.screens.active;
        const key = terminal.screens.active_key;
        const point = cursorPin(screen) orelse return;
        if (repaints and hasTypedText(point, screen.cursor.pending_wrap)) return;
        const pin = screen.pages.trackPin(point) catch return;
        self.anchor = .{
            .input_pending = input.pending_entries != 0,
            .input_sequence = input.sequence,
            .line = lineAt(screen, point, screen.cursor.pending_wrap),
            .line_digest = restDigest(point),
            .marked_at_nanoseconds = marked_at_nanoseconds,
            .pending_wrap = screen.cursor.pending_wrap,
            .pin = pin,
            .screen_generation = terminal.screens.generation(key),
            .screen_key = key,
        };
        self.phase = .input;
    }

    /// C or D. The shell left its prompt; cmd never sends these.
    pub fn commandBoundary(self: *Tracker, terminal: *ghostty_vt.Terminal) void {
        if (self.phase != .unmarked) self.enter(terminal, .away);
    }

    /// Moves the anchor to the cursor while that stands behind the same prompt
    /// in another place. A console host draws its screen anew after a resize and
    /// may put the prompt in another row than Ghostty did, wrap it elsewhere, or
    /// cut what an ended program left behind it. Text typed ahead, or drawn there
    /// since, makes it another line. The caller holds terminal_mutex.
    pub fn follow(self: *Tracker, terminal: *ghostty_vt.Terminal) void {
        const anchor = if (self.anchor) |*anchor| anchor else return;
        const key = terminal.screens.active_key;
        if (key != anchor.screen_key or
            terminal.screens.generation(key) != anchor.screen_generation or
            anchorHolds(terminal, anchor.*)) return;
        const screen = terminal.screens.active;
        const point = cursorPin(screen) orelse return;
        const line = lineAt(screen, point, screen.cursor.pending_wrap) orelse return;
        if (!line.remainsOf(&(anchor.line orelse return))) return;
        const pin = screen.pages.trackPin(point) catch return;
        screen.pages.untrackPin(anchor.pin);
        anchor.line_digest = restDigest(point);
        anchor.pending_wrap = screen.cursor.pending_wrap;
        anchor.pin = pin;
    }

    /// Reads the prompt's line for an anchor that came from another Host without
    /// it, which only an anchor the cursor still stands at can tell.
    pub fn readLine(self: *Tracker, terminal: *ghostty_vt.Terminal) void {
        const anchor = if (self.anchor) |*anchor| anchor else return;
        if (!anchorHolds(terminal, anchor.*)) return;
        anchor.line = lineAt(terminal.screens.active, anchor.pin.*, anchor.pending_wrap);
    }

    /// Checks the screen, mark, input and anchor rules. The caller holds
    /// terminal_mutex and has checked the launch and process rules first.
    /// `own_entries` counts the caller's reserved queue entries.
    pub fn check(
        self: *const Tracker,
        terminal: *ghostty_vt.Terminal,
        input: InputFacts,
        own_entries: usize,
    ) Refusal!Ready {
        const active = terminal.screens.active_key;
        // A program that ended without leaving the alternate screen left the shell to prompt there.
        const prompts_there = if (self.anchor) |anchor| anchor.screen_key == active else false;
        if (active != .primary and !prompts_there) return error.PromptFullScreen;
        const anchor = switch (self.phase) {
            .unmarked => return error.PromptUnmarked,
            .prompting, .right_prompt, .away => return error.PromptNotAtPrompt,
            .input => self.anchor.?,
        };
        if (anchor.input_pending or input.sequence != anchor.input_sequence or
            input.pending_entries != own_entries) return error.PromptInputPending;
        if (!anchorHolds(terminal, anchor)) return error.PromptChanged;
        return .{
            .marked_at_nanoseconds = anchor.marked_at_nanoseconds,
            .serial = self.serial,
        };
    }

    fn enter(self: *Tracker, terminal: *ghostty_vt.Terminal, phase: Phase) void {
        self.release(terminal);
        self.advance(phase);
    }

    fn advance(self: *Tracker, phase: Phase) void {
        self.phase = phase;
        self.serial +%= 1;
    }

    fn release(self: *Tracker, terminal: *ghostty_vt.Terminal) void {
        const anchor = self.anchor orelse return;
        self.anchor = null;
        if (terminal.screens.generation(anchor.screen_key) != anchor.screen_generation) return;
        const screen = terminal.screens.get(anchor.screen_key) orelse return;
        screen.pages.untrackPin(anchor.pin);
    }
};

/// The anchor's row is still on the screen it was taken on, and that screen shows.
fn onScreen(terminal: *ghostty_vt.Terminal, anchor: Anchor) bool {
    const key = terminal.screens.active_key;
    return key == anchor.screen_key and
        terminal.screens.generation(key) == anchor.screen_generation and
        !anchor.pin.garbage;
}

/// The text from the input start to the end of the logical line is the text the anchor was taken
/// with, or none, once the shell cleared what an earlier line left there.
fn promptAlone(terminal: *ghostty_vt.Terminal, anchor: Anchor) bool {
    if (!onScreen(terminal, anchor)) return false;
    const digest = restDigest(anchor.pin.*);
    return digest == anchor.line_digest or digest == empty_digest;
}

/// The screen from the input start on holds text drawn after an input start. When the prompt fills
/// its line, the cell at `start` is its own last one, and the input's place is the line below.
fn hasTypedText(start: ghostty_vt.Pin, prompt_fills_line: bool) bool {
    var row_pin = if (prompt_fills_line) start.down(1) orelse return false else start;
    var subset: ghostty_vt.Pin.CellSubset = if (prompt_fills_line) .all else .right;
    while (true) {
        for (row_pin.cells(subset)) |cell| {
            if (cell.hasText() and cell.semantic_content == .input) return true;
        }
        row_pin = row_pin.down(1) orelse return false;
        subset = .all;
    }
}

/// The cursor is still where the input started, on the same screen, and the
/// text from there to the end of the logical line is unchanged, trailing empty
/// cells aside. After a prompt that fills its line, as fish cuts a longer one
/// to do, the shell may have gone on to the line below, which must be empty.
fn anchorHolds(terminal: *ghostty_vt.Terminal, anchor: Anchor) bool {
    if (!onScreen(terminal, anchor)) return false;
    const screen = terminal.screens.active;
    const cursor = &screen.cursor;
    const point = screen.pages.pointFromPin(.active, anchor.pin.*) orelse return false;
    if (anchor.pending_wrap and cursor.x == 0 and cursor.y == point.active.y + 1) {
        if (restDigest(cursor.page_pin.*) != empty_digest) return false;
    } else if (point.active.x != cursor.x or point.active.y != cursor.y or
        cursor.pending_wrap != anchor.pending_wrap) return false;
    return restDigest(anchor.pin.*) == anchor.line_digest;
}

/// A logical line with the cursor, or the place it was anchored at, in it. Another width
/// wraps the line elsewhere and changes none of this. A console host that draws it anew
/// may leave its spaces unwritten, so a space reads as an empty cell.
const Line = struct {
    /// How many of its cells lie before the cursor, and what they read.
    before: usize,
    before_digest: u64,
    /// What its cells behind the cursor read, up to the last with text and no
    /// further than fits here: text typed there starts at the cursor.
    behind: [256]u21 = @splat(0),
    behind_count: usize = 0,

    /// Whether nothing changed since the line was `earlier` but that its end behind
    /// the cursor is gone.
    fn remainsOf(self: *const Line, earlier: *const Line) bool {
        return self.before == earlier.before and self.before_digest == earlier.before_digest and
            std.mem.startsWith(
                u21,
                earlier.behind[0..earlier.behind_count],
                self.behind[0..self.behind_count],
            );
    }
};

/// The line a cursor at `point` stands in; none when it does not start on the screen.
fn lineAt(screen: *ghostty_vt.Screen, point: ghostty_vt.Pin, pending_wrap: bool) ?Line {
    var start = point;
    var before = @as(usize, start.x) + @intFromBool(pending_wrap);
    var above = (screen.pages.pointFromPin(.active, start) orelse return null).active.y;
    while (start.rowAndCell().row.wrap_continuation) : (above -= 1) {
        if (above == 0) return null;
        start = start.up(1) orelse return null;
        for (start.cells(.all)) |*cell| before += @intFromBool(cell.wide != .spacer_head);
    }
    start.x = 0;
    var cells: LineCells = .from(start);
    var line: Line = .{ .before = before, .before_digest = lineDigest(&cells, before, .as_empty) };
    var at: usize = 0;
    while (cells.next()) |cell| : (at += 1) {
        if (at == line.behind.len) break;
        if (!cell.hasText() or cell.codepoint() == ' ') continue;
        line.behind[at] = cell.codepoint();
        line.behind_count = at + 1;
    }
    return line;
}

fn cursorPin(screen: *ghostty_vt.Screen) ?ghostty_vt.Pin {
    return screen.pages.pin(.{ .active = .{ .x = screen.cursor.x, .y = screen.cursor.y } });
}

/// The cells of a logical line, from a pin on to its end.
const LineCells = struct {
    row: ghostty_vt.Pin,
    rest: []ghostty_vt.Cell,

    fn from(start: ghostty_vt.Pin) LineCells {
        return .{ .row = start, .rest = start.cells(.right) };
    }

    fn next(self: *LineCells) ?*ghostty_vt.Cell {
        while (true) {
            for (self.rest, 1..) |*cell, read| {
                // Only the width leaves this one at the end of a row.
                if (cell.wide == .spacer_head) continue;
                self.rest = self.rest[read..];
                return cell;
            }
            if (!self.row.rowAndCell().row.wrap) return null;
            self.row = self.row.down(1) orelse return null;
            self.rest = self.row.cells(.all);
        }
    }
};

/// What the next `count` cells read. Trailing cells without text do not count: a
/// width change adds or removes them, and a console host leaves resized cells empty
/// rather than repainting them. A written character always counts, and a space
/// unless told otherwise.
fn lineDigest(cells: *LineCells, count: usize, spaces: enum { as_empty, count }) u64 {
    var hasher = std.hash.Wyhash.init(0);
    var pending_blanks: usize = 0;
    for (0..count) |_| {
        const cell = cells.next() orelse break;
        const empty = !cell.hasText() or (spaces == .as_empty and cell.codepoint() == ' ');
        if (empty and cell.wide == .narrow) {
            pending_blanks += 1;
            continue;
        }
        for (0..pending_blanks) |_| hashCell(&hasher, cells.row, &blank_cell);
        pending_blanks = 0;
        hashCell(&hasher, cells.row, cell);
    }
    return hasher.final();
}

/// What a line reads from `start` to its end.
fn restDigest(start: ghostty_vt.Pin) u64 {
    var cells: LineCells = .from(start);
    return lineDigest(&cells, std.math.maxInt(usize), .count);
}

const blank_cell: ghostty_vt.Cell = .{};

/// The digest of a line without text.
const empty_digest = digest: {
    var hasher = std.hash.Wyhash.init(0);
    break :digest hasher.final();
};

fn hashCell(hasher: *std.hash.Wyhash, row_pin: ghostty_vt.Pin, cell: *const ghostty_vt.Cell) void {
    const codepoint: u32 = cell.codepoint();
    hasher.update(std.mem.asBytes(&codepoint));
    hasher.update(&.{@intFromEnum(cell.wide)});
    if (cell.content_tag == .codepoint_grapheme) {
        if (row_pin.grapheme(cell)) |extra| hasher.update(std.mem.sliceAsBytes(extra));
    }
}
