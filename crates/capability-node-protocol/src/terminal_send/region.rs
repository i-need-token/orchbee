//! Defines the region gate of a send a person asked for: the rows of one frame the Server decided
//! on, and the one key of a fixed set, or the one paste, the records may carry under it.

use std::num::{NonZeroU8, NonZeroU16, NonZeroU32, NonZeroU64};

use crate::{SendKey, SendKeyStroke, SendRecord, SendStrokeKey};

/// A region's digest is the SHA-256 of its rows' text, each row followed by one line feed, as the
/// terminal wire protocol's `RegionGatedKeyInput` defines it.
pub const SEND_REGION_DIGEST_BYTES: usize = 32;

/// The authority of one region-gated input: the process it is for, the frame the Server decided
/// on (its generation and revision), how long ago the person's request began, by the Server's
/// clock when it sent this, and the rows of that frame the decision rests on.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SendRegionGate {
    pub pid: NonZeroU32,
    pub creation_time: NonZeroU64,
    pub generation: NonZeroU64,
    pub revision: u64,
    pub age_milliseconds: u64,
    pub columns: NonZeroU16,
    pub rows: NonZeroU16,
    /// The region's first row, counted from the top of the visible screen.
    pub first_row: u16,
    pub row_count: NonZeroU16,
    pub digest: [u8; SEND_REGION_DIGEST_BYTES],
}

impl SendRegionGate {
    /// Whether the region ends inside the frame's rows.
    #[must_use]
    pub fn is_consistent(&self) -> bool {
        u32::from(self.first_row) + u32::from(self.row_count.get()) <= u32::from(self.rows.get())
    }
}

/// One key a region-gated input may type: a key or a chord of a fixed table, an ASCII digit or
/// letter, a capital with Shift, or `[`. Each is one stroke a person's keyboard makes; no other
/// stroke is admitted under a region gate.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SendRegionKey {
    Enter,
    Escape,
    Tab,
    ShiftTab,
    Space,
    Up,
    Down,
    Left,
    Right,
    Backspace,
    PageUp,
    PageDown,
    ShiftLeft,
    ShiftRight,
    AltLeft,
    ControlEnd,
    F2,
    F4,
    AltJ,
    AltM,
    AltRightBracket,
    ControlA,
    ControlB,
    ControlC,
    ControlK,
    ControlN,
    ControlP,
    ControlR,
    ControlS,
    ControlU,
    ControlRightBracket,
    ControlSlash,
    Character(SendRegionCharacter),
}

/// An ASCII digit or letter, `!` or `[`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SendRegionCharacter(char);

impl SendRegionCharacter {
    #[must_use]
    pub const fn get(self) -> char {
        self.0
    }
}

const CONTROL: u8 = 1;
const ALT: u8 = 2;
const SHIFT: u8 = 4;

impl SendRegionKey {
    /// Every key of the fixed table, which leaves out the characters.
    pub const TABLE: [Self; 32] = [
        Self::Enter,
        Self::Escape,
        Self::Tab,
        Self::ShiftTab,
        Self::Space,
        Self::Up,
        Self::Down,
        Self::Left,
        Self::Right,
        Self::Backspace,
        Self::PageUp,
        Self::PageDown,
        Self::ShiftLeft,
        Self::ShiftRight,
        Self::AltLeft,
        Self::ControlEnd,
        Self::F2,
        Self::F4,
        Self::AltJ,
        Self::AltM,
        Self::AltRightBracket,
        Self::ControlA,
        Self::ControlB,
        Self::ControlC,
        Self::ControlK,
        Self::ControlN,
        Self::ControlP,
        Self::ControlR,
        Self::ControlS,
        Self::ControlU,
        Self::ControlRightBracket,
        Self::ControlSlash,
    ];

    /// The key that types `value`, an ASCII digit or letter or `[`.
    #[must_use]
    pub const fn character(value: char) -> Option<Self> {
        if value.is_ascii_alphanumeric() || matches!(value, '!' | '[') {
            Some(Self::Character(SendRegionCharacter(value)))
        } else {
            None
        }
    }

    /// The digit key that chooses option `number`, one to nine.
    #[must_use]
    pub fn digit(number: u8) -> Option<Self> {
        (1..=9)
            .contains(&number)
            .then(|| Self::character(char::from(b'0' + number)))
            .flatten()
    }

    /// Whether one input may press the key more than once: a key that only moves, deletes or goes on
    /// to the next of a few choices.
    #[must_use]
    pub const fn repeats(self) -> bool {
        matches!(
            self,
            Self::Up
                | Self::Down
                | Self::Left
                | Self::Right
                | Self::Backspace
                | Self::PageUp
                | Self::PageDown
                | Self::ShiftTab
                | Self::ControlK
                | Self::ControlU
        )
    }

    /// The stroke identity and modifiers (Control 1, Alt 2, Shift 4) a person's keyboard sends.
    const fn parts(self) -> (SendStrokeKey, u8) {
        match self {
            Self::Enter => (SendStrokeKey::Named(SendKey::Enter), 0),
            Self::Escape => (SendStrokeKey::Named(SendKey::Escape), 0),
            Self::Tab => (SendStrokeKey::Named(SendKey::Tab), 0),
            Self::ShiftTab => (SendStrokeKey::Named(SendKey::Tab), SHIFT),
            Self::Space => (SendStrokeKey::Character(' '), 0),
            Self::Up => (SendStrokeKey::Named(SendKey::Up), 0),
            Self::Down => (SendStrokeKey::Named(SendKey::Down), 0),
            Self::Left => (SendStrokeKey::Named(SendKey::Left), 0),
            Self::Right => (SendStrokeKey::Named(SendKey::Right), 0),
            Self::Backspace => (SendStrokeKey::Named(SendKey::Backspace), 0),
            Self::PageUp => (SendStrokeKey::Named(SendKey::PageUp), 0),
            Self::PageDown => (SendStrokeKey::Named(SendKey::PageDown), 0),
            Self::ShiftLeft => (SendStrokeKey::Named(SendKey::Left), SHIFT),
            Self::ShiftRight => (SendStrokeKey::Named(SendKey::Right), SHIFT),
            Self::AltLeft => (SendStrokeKey::Named(SendKey::Left), ALT),
            Self::ControlEnd => (SendStrokeKey::Named(SendKey::End), CONTROL),
            Self::F2 => (SendStrokeKey::Function(2), 0),
            Self::F4 => (SendStrokeKey::Function(4), 0),
            Self::AltJ => (SendStrokeKey::Character('j'), ALT),
            Self::AltM => (SendStrokeKey::Character('m'), ALT),
            Self::AltRightBracket => (SendStrokeKey::Character(']'), ALT),
            Self::ControlA => (SendStrokeKey::Character('a'), CONTROL),
            Self::ControlB => (SendStrokeKey::Character('b'), CONTROL),
            Self::ControlC => (SendStrokeKey::Character('c'), CONTROL),
            Self::ControlK => (SendStrokeKey::Character('k'), CONTROL),
            Self::ControlN => (SendStrokeKey::Character('n'), CONTROL),
            Self::ControlP => (SendStrokeKey::Character('p'), CONTROL),
            Self::ControlR => (SendStrokeKey::Character('r'), CONTROL),
            Self::ControlS => (SendStrokeKey::Character('s'), CONTROL),
            Self::ControlU => (SendStrokeKey::Character('u'), CONTROL),
            Self::ControlRightBracket => (SendStrokeKey::Character(']'), CONTROL),
            Self::ControlSlash => (SendStrokeKey::Character('/'), CONTROL),
            Self::Character(value) => (SendStrokeKey::Character(value.0), 0),
        }
    }

    /// The one record that types this key under a region gate; as many of them as records may
    /// follow one another press it that often, where it [repeats](Self::repeats).
    #[must_use]
    pub fn record(self) -> SendRecord {
        let (key, modifiers) = self.parts();
        SendRecord::Stroke(SendKeyStroke::table(key, modifiers))
    }

    /// The key `stroke` types, if a region gate admits it.
    #[must_use]
    pub fn from_stroke(stroke: SendKeyStroke) -> Option<Self> {
        let parts = (stroke.key(), stroke.modifiers());
        match parts {
            (SendStrokeKey::Character(value), 0) if value != ' ' => Self::character(value),
            _ => Self::TABLE.into_iter().find(|key| key.parts() == parts),
        }
    }
}

/// The single input a region-gated send carries.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SendRegionInput<'a> {
    /// `key` pressed `count` times.
    Key {
        key: SendRegionKey,
        count: NonZeroU8,
    },
    /// Nonempty UTF-8 with no DEL and no C0 control but tab and line feed, which the Host types
    /// as one bracketed paste.
    Paste(&'a str),
}

/// The region input `records` form: exactly one admitted stroke, the same one several times where
/// its key repeats, or exactly one admissible paste.
pub(super) fn region_input(records: &[SendRecord]) -> Option<SendRegionInput<'_>> {
    match records {
        [SendRecord::Paste { content }] => {
            let text = std::str::from_utf8(content.as_bytes()).ok()?;
            let admissible = !text.is_empty()
                && !text
                    .bytes()
                    .any(|byte| (byte < 0x20 && byte != b'\t' && byte != b'\n') || byte == 0x7f);
            admissible.then_some(SendRegionInput::Paste(text))
        }
        [first @ SendRecord::Stroke(stroke), more @ ..] => {
            let key = SendRegionKey::from_stroke(*stroke)?;
            let count = NonZeroU8::new(u8::try_from(records.len()).ok()?)?;
            let same = more.iter().all(|record| record == first);
            (more.is_empty() || (same && key.repeats()))
                .then_some(SendRegionInput::Key { key, count })
        }
        _ => None,
    }
}
