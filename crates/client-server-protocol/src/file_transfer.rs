//! `terminal.file`: one chunk of a file a Client hands the Server for the Worker that runs a viewed
//! terminal to store on that terminal's machine, and its closed result. The request names no
//! folder or stored name; it writes nothing and grants no other file access.

use serde::{Deserialize, Deserializer, Serialize, de};

use crate::{FileTransferId, ProtocolError, RequestId, ViewerId};

/// The largest file one transfer carries.
pub const MAXIMUM_FILE_TRANSFER_BYTES: u64 = 64 * 1024 * 1024;
/// The most content one chunk carries.
pub const MAXIMUM_FILE_CHUNK_BYTES: usize = 256 * 1024;
/// The longest original name a chunk carries, in UTF-8 bytes.
pub const MAXIMUM_FILE_NAME_BYTES: usize = 1024;
/// The longest media type a chunk carries, in bytes.
pub const MAXIMUM_FILE_MEDIA_TYPE_BYTES: usize = 127;
/// The longest stored path a result carries, in UTF-8 bytes.
pub const MAXIMUM_STORED_FILE_PATH_BYTES: usize = 4096;

/// One chunk of the file `transfer_id` names, for the terminal the viewer `attachment_id` shows.
/// The chunk lies within the file, the file within the bound, and only an empty file has an empty
/// chunk. The chunk that ends the file completes it; only that chunk's name and media type count.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalFileRequest {
    request_id: RequestId,
    attachment_id: ViewerId,
    transfer_id: FileTransferId,
    offset: u64,
    size: u64,
    name: String,
    media_type: String,
    content: Vec<u8>,
}

impl TerminalFileRequest {
    /// `name` is the original file name, empty when it has none; `media_type` is printable ASCII,
    /// empty when unknown.
    #[expect(
        clippy::too_many_arguments,
        reason = "each field is one wire field of the record"
    )]
    pub fn new(
        request_id: RequestId,
        attachment_id: ViewerId,
        transfer_id: FileTransferId,
        offset: u64,
        size: u64,
        name: String,
        media_type: String,
        content: Vec<u8>,
    ) -> Result<Self, ProtocolError> {
        let length = u64::try_from(content.len()).map_err(|_| ProtocolError::InvalidPayload)?;
        let end = offset
            .checked_add(length)
            .ok_or(ProtocolError::InvalidPayload)?;
        if size > MAXIMUM_FILE_TRANSFER_BYTES
            || content.len() > MAXIMUM_FILE_CHUNK_BYTES
            || end > size
            || (content.is_empty() && size != 0)
            || name.len() > MAXIMUM_FILE_NAME_BYTES
            || name.contains('\0')
            || media_type.len() > MAXIMUM_FILE_MEDIA_TYPE_BYTES
            || !media_type.bytes().all(|byte| byte.is_ascii_graphic())
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self {
            request_id,
            attachment_id,
            transfer_id,
            offset,
            size,
            name,
            media_type,
            content,
        })
    }

    #[must_use]
    pub const fn request_id(&self) -> &RequestId {
        &self.request_id
    }

    #[must_use]
    pub const fn attachment_id(&self) -> &ViewerId {
        &self.attachment_id
    }

    #[must_use]
    pub const fn transfer_id(&self) -> &FileTransferId {
        &self.transfer_id
    }

    #[must_use]
    pub const fn offset(&self) -> u64 {
        self.offset
    }

    #[must_use]
    pub const fn size(&self) -> u64 {
        self.size
    }

    #[must_use]
    pub fn name(&self) -> &str {
        &self.name
    }

    #[must_use]
    pub fn media_type(&self) -> &str {
        &self.media_type
    }

    #[must_use]
    pub fn content(&self) -> &[u8] {
        &self.content
    }

    /// The owned name, media type and content, for handing the chunk on.
    #[must_use]
    pub fn into_file_parts(self) -> (String, String, Vec<u8>) {
        (self.name, self.media_type, self.content)
    }
}

/// How the machine that stored a file writes paths, which decides how a terminal there quotes
/// them.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum FilePathStyle {
    Posix,
    Windows,
}

/// The absolute path the Worker stored a file at: 1 through 4,096 UTF-8 bytes without NUL.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct StoredFilePath(String);

impl StoredFilePath {
    pub fn new(path: String) -> Result<Self, ProtocolError> {
        if path.is_empty() || path.len() > MAXIMUM_STORED_FILE_PATH_BYTES || path.contains('\0') {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self(path))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for StoredFilePath {
    fn deserialize<DeserializerType>(
        deserializer: DeserializerType,
    ) -> Result<Self, DeserializerType::Error>
    where
        DeserializerType: Deserializer<'de>,
    {
        Self::new(String::deserialize(deserializer)?)
            .map_err(|_error| de::Error::custom("invalid stored file path"))
    }
}

/// The type of a stored file a person pasted, which a `paste-file` control action offers the
/// terminal's program through a kitty paste event.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub enum PasteFileMediaType {
    #[serde(rename = "image/png")]
    Png,
    #[serde(rename = "image/jpeg")]
    Jpeg,
    #[serde(rename = "image/gif")]
    Gif,
    #[serde(rename = "image/webp")]
    Webp,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalFileRejectedReason {
    /// The attachment names no viewer this connection holds.
    ViewerUnavailable,
    /// The chunk does not begin where the stored part of its file ends.
    OutOfOrder,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalFileFailedReason {
    /// The terminal's machine has no room for the file.
    NoSpace,
    /// The terminal's machine could not write the file.
    NotWritten,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalFileUnavailableReason {
    ServerBusy,
    TerminalRuntimeUnavailable,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum TerminalFileOutcome {
    /// The chunk is stored; the file is not complete yet.
    Accepted {},
    /// The chunk completed the file, which is now at `path`.
    Stored {
        path: StoredFilePath,
        path_style: FilePathStyle,
    },
    Rejected {
        reason: TerminalFileRejectedReason,
    },
    Failed {
        reason: TerminalFileFailedReason,
    },
    Unavailable {
        reason: TerminalFileUnavailableReason,
    },
    OutcomeUnknown {},
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalFileResult {
    pub(crate) request_id: RequestId,
    pub(crate) outcome: TerminalFileOutcome,
}

impl TerminalFileResult {
    #[must_use]
    pub const fn new(request_id: RequestId, outcome: TerminalFileOutcome) -> Self {
        Self {
            request_id,
            outcome,
        }
    }

    #[must_use]
    pub const fn request_id(&self) -> &RequestId {
        &self.request_id
    }

    #[must_use]
    pub const fn outcome(&self) -> &TerminalFileOutcome {
        &self.outcome
    }
}
