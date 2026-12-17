//! Defines the region gate of a send a person asked for: the rows of one frame the Server decided
//! on, and the one key of a fixed table, or the one paste, the records may carry under it.

use std::num::{NonZeroU16, NonZeroU32, NonZeroU64};

use crate::{SendKey, SendKeyStroke, SendRecord, SendStrokeKey};

/// A region's digest is the SHA-256 of its rows' text, each row followed by one line feed, as the
/// terminal wire protocol's `RegionGatedKeyInput` defines it.
pub const SEND_REGION_DIGEST_BYTES: usize = 32;

/// The authority of one region-gated input: the process it is for, the frame the Server decided
/// on (its generation and revision), the revision of the first frame the Server read for the
/// person's request (never after `revision`), and the rows of that frame the decision rests on.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SendRegionGate {
    pub pid: NonZeroU32,
    pub creation_time: NonZeroU64,
    pub generation: NonZeroU64,
    pub revision: u64,
    pub first_revision: u64,
    pub columns: NonZeroU16,
    pub rows: NonZeroU16,
    /// The region's first row, counted from the top of the visible screen.
    pub first_row: u16,
    pub row_count: NonZeroU16,
    pub digest: [u8; SEND_REGION_DIGEST_BYTES],
}

impl SendRegionGate {
    /// Whether the revisions are in order and the region ends inside the frame's rows.
    #[must_use]
    pub fn is_consistent(&self) -> bool {
        self.first_revision <= self.revision
            && u32::from(self.first_row) + u32::from(self.row_count.get())
                <= u32::from(self.rows.get())
    }
}

/// One key of the fixed table a region-gated input may type. Each is one stroke a person's
/// keyboard makes; no other stroke is admitted under a region gate.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SendRegionKey {
    Digit1,
    Digit2,
    Digit3,
    Digit4,
    Digit5,
    Digit6,
    Digit7,
    Digit8,
    Digit9,
    Enter,
    Escape,
    Tab,
    ShiftTab,
    Space,
    Up,
    Down,
    Left,
    Right,
    AltM,
    ControlK,
    AltJ,
    ControlR,
}

const CONTROL: u8 = 1;
const ALT: u8 = 2;
const SHIFT: u8 = 4;

impl SendRegionKey {
    pub const ALL: [Self; 22] = [
        Self::Digit1,
        Self::Digit2,
        Self::Digit3,
        Self::Digit4,
        Self::Digit5,
        Self::Digit6,
        Self::Digit7,
        Self::Digit8,
        Self::Digit9,
        Self::Enter,
        Self::Escape,
        Self::Tab,
        Self::ShiftTab,
        Self::Space,
        Self::Up,
        Self::Down,
        Self::Left,
        Self::Right,
        Self::AltM,
        Self::ControlK,
        Self::AltJ,
        Self::ControlR,
    ];

    /// The digit key that chooses option `number`, one to nine.
    #[must_use]
    pub fn digit(number: u8) -> Option<Self> {
        Self::ALL
            .get(usize::from(number.checked_sub(1)?))
            .copied()
            .filter(|_| number <= 9)
    }

    /// The stroke identity and modifiers (Control 1, Alt 2, Shift 4) a person's keyboard sends.
    const fn parts(self) -> (SendStrokeKey, u8) {
        match self {
            Self::Digit1 => (SendStrokeKey::Character('1'), 0),
            Self::Digit2 => (SendStrokeKey::Character('2'), 0),
            Self::Digit3 => (SendStrokeKey::Character('3'), 0),
            Self::Digit4 => (SendStrokeKey::Character('4'), 0),
            Self::Digit5 => (SendStrokeKey::Character('5'), 0),
            Self::Digit6 => (SendStrokeKey::Character('6'), 0),
            Self::Digit7 => (SendStrokeKey::Character('7'), 0),
            Self::Digit8 => (SendStrokeKey::Character('8'), 0),
            Self::Digit9 => (SendStrokeKey::Character('9'), 0),
            Self::Enter => (SendStrokeKey::Named(SendKey::Enter), 0),
            Self::Escape => (SendStrokeKey::Named(SendKey::Escape), 0),
            Self::Tab => (SendStrokeKey::Named(SendKey::Tab), 0),
            Self::ShiftTab => (SendStrokeKey::Named(SendKey::Tab), SHIFT),
            Self::Space => (SendStrokeKey::Character(' '), 0),
            Self::Up => (SendStrokeKey::Named(SendKey::Up), 0),
            Self::Down => (SendStrokeKey::Named(SendKey::Down), 0),
            Self::Left => (SendStrokeKey::Named(SendKey::Left), 0),
            Self::Right => (SendStrokeKey::Named(SendKey::Right), 0),
            Self::AltM => (SendStrokeKey::Character('m'), ALT),
            Self::ControlK => (SendStrokeKey::Character('k'), CONTROL),
            Self::AltJ => (SendStrokeKey::Character('j'), ALT),
            Self::ControlR => (SendStrokeKey::Character('r'), CONTROL),
        }
    }

    /// The one record that types this key under a region gate.
    #[must_use]
    pub fn record(self) -> SendRecord {
        let (key, modifiers) = self.parts();
        SendRecord::Stroke(SendKeyStroke::table(key, modifiers))
    }

    /// The table key `stroke` types, if any.
    #[must_use]
    pub fn from_stroke(stroke: SendKeyStroke) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|key| key.parts() == (stroke.key(), stroke.modifiers()))
    }
}

/// The single input a region-gated send carries.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SendRegionInput<'a> {
    Key(SendRegionKey),
    /// Nonempty UTF-8 with no DEL and no C0 control but tab and line feed, which the Host types
    /// as one bracketed paste.
    Paste(&'a str),
}

/// The region input `records` form: exactly one table stroke or exactly one admissible paste.
pub(super) fn region_input(records: &[SendRecord]) -> Option<SendRegionInput<'_>> {
    match records {
        [SendRecord::Stroke(stroke)] => {
            SendRegionKey::from_stroke(*stroke).map(SendRegionInput::Key)
        }
        [SendRecord::Paste { content }] => {
            let text = std::str::from_utf8(content.as_bytes()).ok()?;
            let admissible = !text.is_empty()
                && !text
                    .bytes()
                    .any(|byte| (byte < 0x20 && byte != b'\t' && byte != b'\n') || byte == 0x7f);
            admissible.then_some(SendRegionInput::Paste(text))
        }
        _ => None,
    }
}
