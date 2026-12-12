//! Defines one chunk of a file the Server hands the Worker that runs a terminal, which stores it in
//! its machine's temporary folder, and the Worker's closed answer. It writes nothing: the Worker
//! chooses the folder and the stored name, and owns their cleanup.

use crate::{FileTransferId, OperationId, ProtocolError, WorkerGeneration, WorkerId};

/// The largest file one transfer carries.
pub const MAXIMUM_FILE_STAGE_BYTES: u64 = 64 * 1024 * 1024;
/// The most content one chunk carries.
pub const MAXIMUM_FILE_STAGE_CHUNK_BYTES: usize = 256 * 1024;
/// The longest original name a chunk carries, in UTF-8 bytes.
pub const MAXIMUM_FILE_STAGE_NAME_BYTES: usize = 1024;
/// The longest media type a chunk carries, in bytes.
pub const MAXIMUM_FILE_STAGE_MEDIA_TYPE_BYTES: usize = 127;
/// The longest stored path a result carries, in UTF-8 bytes.
pub const MAXIMUM_FILE_STAGE_PATH_BYTES: usize = 4096;

/// One chunk of one file. It lies within the file, the file within the bound, and only an empty
/// file has an empty chunk. The chunk that ends the file completes it; only that chunk's name and
/// media type count.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FileStageChunk {
    transfer_id: FileTransferId,
    offset: u64,
    size: u64,
    name: String,
    media_type: String,
    content: Vec<u8>,
}

impl FileStageChunk {
    /// A chunk of the file `size` bytes long that `transfer_id` names, at `offset`. `name` is the
    /// original name, empty when the file has none; `media_type` is ASCII without controls, empty
    /// when unknown.
    pub fn new(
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
        if size > MAXIMUM_FILE_STAGE_BYTES
            || content.len() > MAXIMUM_FILE_STAGE_CHUNK_BYTES
            || end > size
            || (content.is_empty() && size != 0)
            || name.len() > MAXIMUM_FILE_STAGE_NAME_BYTES
            || name.contains('\0')
            || media_type.len() > MAXIMUM_FILE_STAGE_MEDIA_TYPE_BYTES
            || !media_type.bytes().all(|byte| byte.is_ascii_graphic())
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self {
            transfer_id,
            offset,
            size,
            name,
            media_type,
            content,
        })
    }

    #[must_use]
    pub const fn transfer_id(&self) -> FileTransferId {
        self.transfer_id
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

    /// Whether this chunk ends the file.
    #[must_use]
    pub fn completes(&self) -> bool {
        self.offset + self.content.len() as u64 == self.size
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalFileStageRequest {
    pub request_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub chunk: FileStageChunk,
}

/// How the machine that stored a file writes its paths, which decides how a terminal there quotes
/// them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FilePathStyle {
    Posix,
    Windows,
}

/// Where a completed file now is: an absolute path of 1 through 4,096 UTF-8 bytes without NUL.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StoredFilePath(String);

impl StoredFilePath {
    pub fn new(path: String) -> Result<Self, ProtocolError> {
        if path.is_empty() || path.len() > MAXIMUM_FILE_STAGE_PATH_BYTES || path.contains('\0') {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self(path))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum TerminalFileStageOutcome {
    /// The chunk is stored; the file is not complete yet.
    Accepted,
    /// The chunk completed the file, which is now at `path`.
    Stored {
        path: StoredFilePath,
        style: FilePathStyle,
    },
    /// The chunk continues no file this Worker holds where it begins, or a first chunk names a
    /// transfer that already has one.
    OutOfOrder,
    /// The machine has no room for the file.
    NoSpace,
    /// The folder or the file could not be written.
    NotWritten,
    /// The request named another Worker or generation; nothing was written.
    WorkerUnavailable,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TerminalFileStageResult {
    pub request_id: OperationId,
    pub outcome: TerminalFileStageOutcome,
}
