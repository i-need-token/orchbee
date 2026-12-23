//! Normalized semantic input shared by protocol decoding and terminal encoding.
//! Wire validation happens before these values are constructed, so adapters can
//! work with domain types instead of repeating numeric tag and bit-mask checks.
const std = @import("std");

pub const KeyAction = enum(u8) {
    release = 0,
    press = 1,
    repeat = 2,
};

pub const Modifiers = packed struct(u16) {
    shift: bool = false,
    control: bool = false,
    alt: bool = false,
    meta: bool = false,
    caps_lock: bool = false,
    num_lock: bool = false,
    shift_right: bool = false,
    control_right: bool = false,
    alt_right: bool = false,
    meta_right: bool = false,
    _reserved: u6 = 0,

    /// The protocol boundary must reject reserved bits and a right-side bit
    /// whose corresponding base modifier is not active before calling this.
    pub fn fromValidatedBits(_bits: u16) @This() {
        return @bitCast(_bits);
    }

    pub fn bits(self: @This()) u16 {
        return @bitCast(self);
    }
};

pub const MouseButton = enum(u8) {
    left = 1,
    right = 2,
    middle = 3,
    four = 4,
    five = 5,
    six = 6,
    seven = 7,
    eight = 8,
    nine = 9,
    ten = 10,
    eleven = 11,
};

pub const MouseButtons = packed struct(u16) {
    left: bool = false,
    right: bool = false,
    middle: bool = false,
    four: bool = false,
    five: bool = false,
    six: bool = false,
    seven: bool = false,
    eight: bool = false,
    nine: bool = false,
    ten: bool = false,
    eleven: bool = false,
    _reserved: u5 = 0,

    /// The protocol boundary must reject bits above `eleven` before calling this.
    pub fn fromValidatedBits(_bits: u16) @This() {
        return @bitCast(_bits);
    }

    pub fn bits(self: @This()) u16 {
        return @bitCast(self);
    }

    pub fn any(self: @This()) bool {
        return self.bits() != 0;
    }

    pub fn contains(self: @This(), button: MouseButton) bool {
        return switch (button) {
            .left => self.left,
            .right => self.right,
            .middle => self.middle,
            .four => self.four,
            .five => self.five,
            .six => self.six,
            .seven => self.seven,
            .eight => self.eight,
            .nine => self.nine,
            .ten => self.ten,
            .eleven => self.eleven,
        };
    }
};

pub const KeyInput = struct {
    action: KeyAction,
    composing: bool,
    consumed_modifiers: Modifiers,
    key: []const u8,
    modifiers: Modifiers,
    option_as_alt: bool = false,
    text: []const u8,
    unshifted_codepoint: u21,
};

pub const MouseMotion = union(enum) {
    /// Pointer movement with no held mouse button.
    hover,
    /// Pointer movement while the named active button is held.
    drag: MouseButton,
};

pub const MouseAction = union(enum) {
    press: MouseButton,
    release: MouseButton,
    motion: MouseMotion,
};

pub const MouseInput = struct {
    action: MouseAction,
    modifiers: Modifiers,
    /// The complete current pressed-button state. It is empty for hover and
    /// contains the active drag button for drag; a wheel press is stateless.
    pressed_buttons: MouseButtons,
    x: f32,
    y: f32,
};

pub const FocusInput = struct {
    focused: bool,
};

pub const PasteInput = struct {
    bracketed: bool,
    text: []const u8,
};

pub const PasteAutoInput = struct {
    content: []const u8,
    /// A person pasted this from the clipboard. While the program has Kitty paste events (mode
    /// 5522) on, such a paste is offered as a paste event instead of being typed.
    clipboard: bool = false,
};

/// The most content one pasted file carries, as one file transfer does.
pub const paste_file_max_bytes: usize = 64 * 1024 * 1024;

/// The types a pasted file may be offered as.
pub const paste_file_media_types = [_][]const u8{ "image/png", "image/jpeg", "image/gif", "image/webp" };

/// A file a person pasted from the clipboard, which the Worker staged on this machine. The Host
/// reads it and offers it to the program as a Kitty paste event; it types nothing.
pub const PasteFileInput = struct {
    /// One of `paste_file_media_types`, static.
    media_type: []const u8,
    /// The staged file's absolute path, UTF-8.
    path: []const u8,
};

pub const TextInput = struct {
    text: []const u8,
};

/// One shell command line that the Host types only at a confirmed fresh, empty
/// prompt: the content as a paste, an optional Right press, then Enter.
pub const PromptLineInput = struct {
    /// UTF-8 text without control characters; Enter is the only submission.
    content: []const u8,
    right_arrow: bool,
};

/// The key a screen-gated input types, with or without a preceding paste.
pub const ScreenGatedKey = enum(u8) {
    enter = 1,
};

/// The process a screen-gated key is meant for, as the Host's own process
/// sample reports it.
pub const ProcessIdentity = struct {
    pid: u32,
    creation_time: u64,
};

/// One key that the Host types only while the screen is still the frame the
/// sender read, the process it answers still runs here, and no person has
/// acted since the sender first saw what it answers.
pub const ScreenGatedKeyRequest = struct {
    key: ScreenGatedKey,
    process: ProcessIdentity,
    /// Generation and content revision of the frame the sender decided on.
    generation: u64,
    revision: u64,
    /// Content revision of the frame in which the sender first saw what it
    /// answers; never after `revision`.
    first_revision: u64,
};

/// A screen-gated request may type a key or a bracketed prompt followed by
/// Enter. A hold counts as a person's action on the current screen.
pub const ScreenGatedKeyInput = union(enum) {
    key: ScreenGatedKeyRequest,
    prompt: struct { gate: ScreenGatedKeyRequest, content: []const u8, right_arrow: bool = false },
    hold,
};

/// The keys a region-gated input may type, each as a person's keyboard sends
/// it: the named ones, whose codes lie below and above ASCII's printable
/// characters, and every ASCII digit and letter, `!` and `[` under its own
/// code, a capital with Shift. No other key, and no text but a paste, can be
/// asked for.
pub const RegionGatedKey = enum(u8) {
    enter = 1,
    escape = 2,
    tab = 3,
    shift_tab = 4,
    space = 5,
    arrow_up = 6,
    arrow_down = 7,
    arrow_left = 8,
    arrow_right = 9,
    backspace = 10,
    page_up = 11,
    page_down = 12,
    control_end = 13,
    f2 = 14,
    f4 = 15,
    alt_j = 16,
    alt_m = 17,
    control_k = 18,
    control_r = 19,
    control_s = 20,
    control_u = 21,
    alt_right_bracket = 22,
    shift_arrow_left = 23,
    control_right_bracket = 24,
    control_a = 25,
    control_b = 26,
    control_c = 27,
    control_n = 28,
    control_p = 29,
    control_slash = 30,
    alt_arrow_left = 31,
    shift_arrow_right = 128,
    _,

    pub fn fromCode(code: u8) ?RegionGatedKey {
        const named = (code >= 1 and code <= 31) or code == 128;
        const known = named or std.ascii.isAlphanumeric(code) or code == '!' or code == '[';
        return if (known) @enumFromInt(code) else null;
    }

    /// Whether one input may press the key more than once: a key that only
    /// moves, deletes or goes on to the next of a few choices.
    pub fn repeats(self: RegionGatedKey) bool {
        return switch (self) {
            .arrow_up, .arrow_down, .arrow_left, .arrow_right => true,
            .backspace, .page_up, .page_down, .control_k, .control_u, .shift_tab => true,
            else => false,
        };
    }
};

/// How often one region-gated input presses its key at most.
pub const maximum_region_gated_presses = 64;

/// SHA-256 of the region's rows.
pub const region_digest_bytes = 32;

/// The visible rows of the active screen a region-gated sender decided on, in
/// the geometry it read them at. The digest covers each row's text as a text
/// row window carries it, each followed by one line feed.
pub const ScreenRegion = struct {
    columns: u16,
    rows: u16,
    first_row: u16,
    row_count: u16,
    digest: [region_digest_bytes]u8,
};

/// What a region-gated input is decided on: the process it answers, the frame
/// the sender read, how long ago its person asked for the input, and the rows
/// the decision rests on.
pub const RegionGatedRequest = struct {
    process: ProcessIdentity,
    /// Generation and content revision of the frame the sender decided on.
    generation: u64,
    revision: u64,
    /// Time since the person's request began, by the sender's clock when it
    /// sent this.
    age_milliseconds: u64,
    region: ScreenRegion,
};

/// One key, or one paste, that a person asked for. The Host types it only while
/// the region still shows what the sender read.
pub const RegionGatedKeyInput = struct {
    gate: RegionGatedRequest,
    action: union(enum) {
        /// `key` pressed `count` times, more than once only where it repeats.
        key: struct { key: RegionGatedKey, count: u8 = 1 },
        /// UTF-8 without control characters other than tab and line feed,
        /// typed as a bracketed paste.
        paste: []const u8,
    },
};

pub const SemanticInput = union(enum) {
    focus: FocusInput,
    key: KeyInput,
    mouse: MouseInput,
    paste: PasteInput,
    paste_auto: PasteAutoInput,
    paste_file: PasteFileInput,
    prompt_line: PromptLineInput,
    region_gated_key: RegionGatedKeyInput,
    screen_gated_key: ScreenGatedKeyInput,
    text: TextInput,
};
