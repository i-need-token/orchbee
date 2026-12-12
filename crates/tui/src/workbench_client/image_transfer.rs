//! An image a paste sends to the machine its terminal runs on, as it travels there one chunk at a
//! time, and the path that machine stored it at, written as that machine's shell reads it.

// module-layer: values

use std::{fmt, sync::Arc};

use orchbee_client_server_protocol::{
    FilePathStyle, FileTransferId, MAXIMUM_FILE_CHUNK_BYTES, MAXIMUM_FILE_TRANSFER_BYTES,
    ProtocolError, RequestId, TerminalFileRequest, ViewerId,
};

/// Why an image paste typed nothing in its terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ImagePasteFailure {
    /// The terminal's machine has no room for the image.
    NoSpace,
    /// The image is larger than one paste carries.
    TooLarge,
    /// The outer terminal sent no usable image.
    NotRead,
    /// The image did not reach the terminal's machine, or its path could not be typed there.
    NotSent,
}

/// One pasted image on its way: its content, the offset of its next chunk, and the identity its
/// chunks share once the first went.
#[derive(Clone)]
pub(crate) struct ImageTransfer {
    content: Arc<[u8]>,
    media_type: &'static str,
    offset: usize,
    transfer_id: Option<FileTransferId>,
}

impl ImageTransfer {
    /// The transfer of `content`, an image of `media_type`; none when one paste cannot carry it.
    pub(crate) fn new(
        content: Vec<u8>,
        media_type: &'static str,
    ) -> Result<Self, ImagePasteFailure> {
        if content.is_empty() {
            return Err(ImagePasteFailure::NotRead);
        }
        if u64::try_from(content.len()).map_or(true, |size| size > MAXIMUM_FILE_TRANSFER_BYTES) {
            return Err(ImagePasteFailure::TooLarge);
        }
        Ok(Self {
            content: content.into(),
            media_type,
            offset: 0,
            transfer_id: None,
        })
    }

    pub(crate) const fn transfer_id(&self) -> Option<&FileTransferId> {
        self.transfer_id.as_ref()
    }

    /// The request that carries the next chunk under `transfer_id` for the viewer
    /// `attachment_id`. The file goes without a name, so its machine names it from its type.
    pub(crate) fn chunk(
        &self,
        request_id: RequestId,
        attachment_id: ViewerId,
        transfer_id: FileTransferId,
    ) -> Result<TerminalFileRequest, ProtocolError> {
        let end = self.chunk_end();
        let to_wire =
            |value: usize| u64::try_from(value).map_err(|_| ProtocolError::InvalidPayload);
        TerminalFileRequest::new(
            request_id,
            attachment_id,
            transfer_id,
            to_wire(self.offset)?,
            to_wire(self.content.len())?,
            String::new(),
            self.media_type.to_owned(),
            self.content
                .get(self.offset..end)
                .ok_or(ProtocolError::InvalidPayload)?
                .to_vec(),
        )
    }

    /// Whether the next chunk ends the image.
    pub(crate) fn last_chunk(&self) -> bool {
        self.chunk_end() == self.content.len()
    }

    /// The transfer of the chunks after the one its machine just took under `transfer_id`.
    pub(crate) fn advanced(&self, transfer_id: FileTransferId) -> Self {
        Self {
            content: Arc::clone(&self.content),
            media_type: self.media_type,
            offset: self.chunk_end(),
            transfer_id: Some(transfer_id),
        }
    }

    fn chunk_end(&self) -> usize {
        self.offset
            .saturating_add(MAXIMUM_FILE_CHUNK_BYTES)
            .min(self.content.len())
    }
}

impl fmt::Debug for ImageTransfer {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("ImageTransfer")
            .field("media_type", &self.media_type)
            .field("size", &self.content.len())
            .field("offset", &self.offset)
            .finish_non_exhaustive()
    }
}

/// `path` as the window types a pasted file's path into a terminal on a machine whose paths take
/// `style`, as that platform's own terminal pastes a drop: Windows Terminal quotes a path that
/// holds a space; Terminal.app escapes each character a POSIX shell reads specially and ends the
/// path with a space.
pub(crate) fn typed_path(path: &str, style: FilePathStyle) -> String {
    match style {
        FilePathStyle::Windows if path.contains(' ') => format!("\"{path}\""),
        FilePathStyle::Windows => path.to_owned(),
        // A backslash before a line break would continue the line, so such a path is
        // single-quoted.
        FilePathStyle::Posix if path.chars().any(|character| character.is_ascii_control()) => {
            format!("'{}' ", path.replace('\'', "'\\''"))
        }
        FilePathStyle::Posix => {
            let mut typed = String::with_capacity(path.len() + 1);
            for character in path.chars() {
                if posix_special(character) {
                    typed.push('\\');
                }
                typed.push(character);
            }
            typed.push(' ');
            typed
        }
    }
}

/// The characters the window escapes for a POSIX shell: JavaScript's white space and the shell's
/// own specials.
const fn posix_special(character: char) -> bool {
    matches!(
        character,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
                | '"'
                | '\''
                | '\\'
                | '$'
                | '`'
                | '!'
                | '&'
                | ';'
                | '|'
                | '<'
                | '>'
                | '('
                | ')'
                | '['
                | ']'
                | '{'
                | '}'
                | '*'
                | '?'
                | '#'
                | '~'
                | '^'
    )
}

#[cfg(test)]
mod tests;
