//! Encodes and validates the `RegionGatedKeyInput` payload: one key of a fixed set, pressed once or,
//! where it [repeats](RegionGatedKey::repeats), several times, or one paste, that a person asked for,
//! with the rows and frame the sender decided on. Whether the rows still hold is the Host's check.

use std::num::{NonZeroU8, NonZeroU16, NonZeroU32, NonZeroU64};

use super::{
    append_authority, append_u16, append_u32, append_u64, bytes_at, decode_utf8, invalid_field,
    length_mismatch, limit_exceeded, read_u8, read_u16, read_u32, read_u64, truncated,
    unknown_required_flag,
};
use crate::{
    AttachmentId, ProtocolError, input_authority::decode_input_authority,
    limits::MAXIMUM_PASTE_AUTO_INPUT_BYTES,
};

/// The fixed header before a paste's UTF-8.
pub const REGION_GATED_KEY_INPUT_HEADER_BYTES: usize = 104;
/// A region's digest is the SHA-256 of its rows' text, each row followed by one line feed.
pub const SCREEN_REGION_DIGEST_BYTES: usize = 32;

/// How often one region-gated input presses its key at most.
pub const MAXIMUM_REGION_GATED_PRESSES: u8 = 64;

/// One key a region-gated input may type, as a person's keyboard sends it: a key or a chord of the
/// fixed table, an ASCII digit or letter, `!` or `[`. A capital and `!` go in with Shift.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RegionGatedKey(u8);

impl RegionGatedKey {
    pub const ENTER: Self = Self(1);
    pub const ESCAPE: Self = Self(2);
    pub const TAB: Self = Self(3);
    pub const SHIFT_TAB: Self = Self(4);
    pub const SPACE: Self = Self(5);
    pub const ARROW_UP: Self = Self(6);
    pub const ARROW_DOWN: Self = Self(7);
    pub const ARROW_LEFT: Self = Self(8);
    pub const ARROW_RIGHT: Self = Self(9);
    pub const BACKSPACE: Self = Self(10);
    pub const PAGE_UP: Self = Self(11);
    pub const PAGE_DOWN: Self = Self(12);
    pub const CONTROL_END: Self = Self(13);
    pub const F2: Self = Self(14);
    pub const F4: Self = Self(15);
    pub const ALT_J: Self = Self(16);
    pub const ALT_M: Self = Self(17);
    pub const CONTROL_K: Self = Self(18);
    pub const CONTROL_R: Self = Self(19);
    pub const CONTROL_S: Self = Self(20);
    pub const CONTROL_U: Self = Self(21);
    pub const ALT_RIGHT_BRACKET: Self = Self(22);
    pub const SHIFT_ARROW_LEFT: Self = Self(23);
    pub const CONTROL_RIGHT_BRACKET: Self = Self(24);
    pub const CONTROL_A: Self = Self(25);
    pub const CONTROL_B: Self = Self(26);
    pub const CONTROL_C: Self = Self(27);
    pub const CONTROL_N: Self = Self(28);
    pub const CONTROL_P: Self = Self(29);
    pub const CONTROL_SLASH: Self = Self(30);
    pub const ALT_ARROW_LEFT: Self = Self(31);
    pub const SHIFT_ARROW_RIGHT: Self = Self(128);

    /// The wire code, which for a character is its ASCII code; zero is a paste.
    #[must_use]
    pub const fn code(self) -> u8 {
        self.0
    }

    #[must_use]
    pub const fn from_code(code: u8) -> Option<Self> {
        if matches!(code, 1..=31 | 128 | b'!' | b'[') || code.is_ascii_alphanumeric() {
            Some(Self(code))
        } else {
            None
        }
    }

    /// The key that types `value`, an ASCII digit or letter, `!` or `[`.
    pub fn character(value: char) -> Result<Self, ProtocolError> {
        u8::try_from(value)
            .ok()
            .filter(|value| value.is_ascii_alphanumeric() || matches!(value, b'!' | b'['))
            .map(Self)
            .ok_or_else(|| invalid_field("RegionGatedKeyInput types only digits, letters, ! and ["))
    }

    /// Whether one input may press the key more than once: a key that only moves, deletes or goes on
    /// to the next of a few choices.
    #[must_use]
    pub fn repeats(self) -> bool {
        [
            Self::ARROW_UP,
            Self::ARROW_DOWN,
            Self::ARROW_LEFT,
            Self::ARROW_RIGHT,
            Self::BACKSPACE,
            Self::PAGE_UP,
            Self::PAGE_DOWN,
            Self::SHIFT_TAB,
            Self::CONTROL_K,
            Self::CONTROL_U,
        ]
        .contains(&self)
    }
}

/// Visible rows of the active screen, in the geometry they were read at, and their digest.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ScreenRegion {
    pub columns: NonZeroU16,
    pub rows: NonZeroU16,
    pub first_row: u16,
    pub row_count: NonZeroU16,
    pub digest: [u8; SCREEN_REGION_DIGEST_BYTES],
}

/// What a region-gated input is decided on.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RegionGatedRequest {
    pub pid: NonZeroU32,
    pub creation_time: NonZeroU64,
    /// Generation and content revision of the frame the sender decided on.
    pub generation: NonZeroU64,
    pub revision: u64,
    /// Time since the person's request began, by the sender's clock when it sent this.
    pub age_milliseconds: u64,
    pub region: ScreenRegion,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RegionGatedAction {
    /// `key` pressed `count` times, more than once only where it [repeats](RegionGatedKey::repeats).
    Key {
        key: RegionGatedKey,
        count: NonZeroU8,
    },
    /// UTF-8 with no control character but tab and line feed, typed as a bracketed paste.
    Paste(String),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RegionGatedKeyInput {
    pub attachment_id: AttachmentId,
    pub capability_revision: NonZeroU64,
    pub request: RegionGatedRequest,
    pub action: RegionGatedAction,
}

pub(crate) fn decode_region_gated_key_input(
    payload: &[u8],
) -> Result<RegionGatedKeyInput, ProtocolError> {
    if payload.len() < REGION_GATED_KEY_INPUT_HEADER_BYTES {
        return Err(truncated("RegionGatedKeyInput payload is truncated"));
    }
    if payload.len() > REGION_GATED_KEY_INPUT_HEADER_BYTES + MAXIMUM_PASTE_AUTO_INPUT_BYTES {
        return Err(limit_exceeded(
            "RegionGatedKeyInput payload exceeds its bound",
        ));
    }
    let authority = decode_input_authority(payload)?;
    let key = read_u8(payload, 24)?;
    let count = read_u8(payload, 25)?;
    if read_u16(payload, 26)? != 0 {
        return Err(unknown_required_flag(
            "RegionGatedKeyInput has reserved bytes",
        ));
    }
    let (Some(pid), Some(generation), Some(creation_time)) = (
        NonZeroU32::new(read_u32(payload, 28)?),
        NonZeroU64::new(read_u64(payload, 32)?),
        NonZeroU64::new(read_u64(payload, 56)?),
    ) else {
        return Err(invalid_field(
            "RegionGatedKeyInput process and generation must be nonzero",
        ));
    };
    let revision = read_u64(payload, 40)?;
    let age_milliseconds = read_u64(payload, 48)?;
    let region = decode_region(payload)?;
    let request = RegionGatedRequest {
        pid,
        creation_time,
        generation,
        revision,
        age_milliseconds,
        region,
    };
    validate_request(&request)?;
    let content = &payload[REGION_GATED_KEY_INPUT_HEADER_BYTES..];
    let action = if key == 0 {
        let content = decode_utf8(content, "RegionGatedKeyInput paste needs UTF-8")?;
        validate_paste(&content)?;
        if count != 0 {
            return Err(invalid_field("RegionGatedKeyInput pastes once"));
        }
        RegionGatedAction::Paste(content)
    } else {
        let key = RegionGatedKey::from_code(key)
            .ok_or_else(|| invalid_field("RegionGatedKeyInput key is not in its table"))?;
        if !content.is_empty() {
            return Err(length_mismatch(
                "RegionGatedKeyInput key carries no content",
            ));
        }
        RegionGatedAction::Key {
            key,
            count: validate_count(key, count)?,
        }
    };
    Ok(RegionGatedKeyInput {
        attachment_id: authority.attachment_id,
        capability_revision: authority.capability_revision,
        request,
        action,
    })
}

fn decode_region(payload: &[u8]) -> Result<ScreenRegion, ProtocolError> {
    let (Some(columns), Some(rows), Some(row_count)) = (
        NonZeroU16::new(read_u16(payload, 64)?),
        NonZeroU16::new(read_u16(payload, 66)?),
        NonZeroU16::new(read_u16(payload, 70)?),
    ) else {
        return Err(invalid_field(
            "RegionGatedKeyInput region geometry must be nonzero",
        ));
    };
    let digest = bytes_at(payload, 72, SCREEN_REGION_DIGEST_BYTES)?
        .try_into()
        .map_err(|_| truncated("RegionGatedKeyInput digest is truncated"))?;
    Ok(ScreenRegion {
        columns,
        rows,
        first_row: read_u16(payload, 68)?,
        row_count,
        digest,
    })
}

pub(crate) fn encode_region_gated_key_input(
    value: &RegionGatedKeyInput,
) -> Result<Vec<u8>, ProtocolError> {
    validate_request(&value.request)?;
    let (key, count, content) = match &value.action {
        RegionGatedAction::Key { key, count } => {
            validate_count(*key, count.get())?;
            (key.code(), count.get(), "")
        }
        RegionGatedAction::Paste(content) => {
            validate_paste(content)?;
            (0, 0, content.as_str())
        }
    };
    let mut payload = Vec::with_capacity(REGION_GATED_KEY_INPUT_HEADER_BYTES + content.len());
    append_authority(&mut payload, value.attachment_id, value.capability_revision);
    let request = &value.request;
    payload.extend_from_slice(&[key, count, 0, 0]);
    append_u32(&mut payload, request.pid.get());
    append_u64(&mut payload, request.generation.get());
    append_u64(&mut payload, request.revision);
    append_u64(&mut payload, request.age_milliseconds);
    append_u64(&mut payload, request.creation_time.get());
    append_u16(&mut payload, request.region.columns.get());
    append_u16(&mut payload, request.region.rows.get());
    append_u16(&mut payload, request.region.first_row);
    append_u16(&mut payload, request.region.row_count.get());
    payload.extend_from_slice(&request.region.digest);
    payload.extend_from_slice(content.as_bytes());
    Ok(payload)
}

fn validate_request(request: &RegionGatedRequest) -> Result<(), ProtocolError> {
    let region = request.region;
    if u32::from(region.first_row) + u32::from(region.row_count.get())
        > u32::from(region.rows.get())
    {
        return Err(invalid_field(
            "RegionGatedKeyInput region lies outside its rows",
        ));
    }
    Ok(())
}

fn validate_count(key: RegionGatedKey, count: u8) -> Result<NonZeroU8, ProtocolError> {
    NonZeroU8::new(count)
        .filter(|count| {
            count.get() == 1 || (key.repeats() && count.get() <= MAXIMUM_REGION_GATED_PRESSES)
        })
        .ok_or_else(|| invalid_field("RegionGatedKeyInput key cannot be pressed that often"))
}

fn validate_paste(content: &str) -> Result<(), ProtocolError> {
    if content.is_empty() {
        return Err(invalid_field("RegionGatedKeyInput paste is empty"));
    }
    if content
        .bytes()
        .any(|byte| (byte < 0x20 && byte != b'\t' && byte != b'\n') || byte == 0x7f)
    {
        return Err(invalid_field(
            "RegionGatedKeyInput paste has a control character",
        ));
    }
    Ok(())
}
