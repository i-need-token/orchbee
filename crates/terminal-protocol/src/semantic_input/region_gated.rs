//! Encodes and validates the `RegionGatedKeyInput` payload: one key of a fixed table, or one
//! paste, that a person asked for, with the rows and frame the sender decided on. Whether the
//! rows still hold is the Host's check.

use std::num::{NonZeroU16, NonZeroU32, NonZeroU64};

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

/// The fixed table of keys a region-gated input may type, each as a person's keyboard sends it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u8)]
pub enum RegionGatedKey {
    Digit1 = 1,
    Digit2 = 2,
    Digit3 = 3,
    Digit4 = 4,
    Digit5 = 5,
    Digit6 = 6,
    Digit7 = 7,
    Digit8 = 8,
    Digit9 = 9,
    Enter = 10,
    Escape = 11,
    Tab = 12,
    ShiftTab = 13,
    Space = 14,
    ArrowUp = 15,
    ArrowDown = 16,
    ArrowLeft = 17,
    ArrowRight = 18,
    AltM = 19,
    ControlK = 20,
    AltJ = 21,
    ControlR = 22,
}

impl RegionGatedKey {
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
        Self::ArrowUp,
        Self::ArrowDown,
        Self::ArrowLeft,
        Self::ArrowRight,
        Self::AltM,
        Self::ControlK,
        Self::AltJ,
        Self::ControlR,
    ];

    /// The wire code; zero is a paste.
    #[must_use]
    pub const fn code(self) -> u8 {
        self as u8
    }

    #[must_use]
    pub fn from_code(code: u8) -> Option<Self> {
        Self::ALL.into_iter().find(|key| key.code() == code)
    }

    /// The digit key that chooses option `number`, one to nine.
    #[must_use]
    pub fn digit(number: u8) -> Option<Self> {
        (1..=9)
            .contains(&number)
            .then(|| Self::from_code(number))
            .flatten()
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
    /// Content revision of the first frame the sender read for its person's request; never after
    /// `revision`.
    pub first_revision: u64,
    pub region: ScreenRegion,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RegionGatedAction {
    Key(RegionGatedKey),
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
    if read_u8(payload, 25)? != 0 || read_u16(payload, 26)? != 0 {
        return Err(unknown_required_flag(
            "RegionGatedKeyInput has unknown flags or reserved bytes",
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
    let first_revision = read_u64(payload, 48)?;
    let region = decode_region(payload)?;
    let request = RegionGatedRequest {
        pid,
        creation_time,
        generation,
        revision,
        first_revision,
        region,
    };
    validate_request(&request)?;
    let content = &payload[REGION_GATED_KEY_INPUT_HEADER_BYTES..];
    let action = if key == 0 {
        let content = decode_utf8(content, "RegionGatedKeyInput paste needs UTF-8")?;
        validate_paste(&content)?;
        RegionGatedAction::Paste(content)
    } else {
        let key = RegionGatedKey::from_code(key)
            .ok_or_else(|| invalid_field("RegionGatedKeyInput key is not in its table"))?;
        if !content.is_empty() {
            return Err(length_mismatch(
                "RegionGatedKeyInput key carries no content",
            ));
        }
        RegionGatedAction::Key(key)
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
    let (key, content) = match &value.action {
        RegionGatedAction::Key(key) => (key.code(), ""),
        RegionGatedAction::Paste(content) => {
            validate_paste(content)?;
            (0, content.as_str())
        }
    };
    let mut payload = Vec::with_capacity(REGION_GATED_KEY_INPUT_HEADER_BYTES + content.len());
    append_authority(&mut payload, value.attachment_id, value.capability_revision);
    let request = &value.request;
    payload.extend_from_slice(&[key, 0, 0, 0]);
    append_u32(&mut payload, request.pid.get());
    append_u64(&mut payload, request.generation.get());
    append_u64(&mut payload, request.revision);
    append_u64(&mut payload, request.first_revision);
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
    if request.first_revision > request.revision {
        return Err(invalid_field(
            "RegionGatedKeyInput first revision is after its revision",
        ));
    }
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
