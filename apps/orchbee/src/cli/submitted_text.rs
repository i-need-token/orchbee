//! The text a command submits, read from its argument or from the one source it declares.
use super::command_interrupt::{self, ArmedSignals};
use super::source::SourceFailure;
use super::{Failure, FailureKind};
use crate::invocation::{MAXIMUM_SEND_PASTE_BYTES, TextSource};
use std::time::Instant;

/// Why a source gave no text.
pub(super) enum Unread {
    /// The file or standard input cannot be read, as its failure tells.
    Source(Failure),
    /// The deadline passed, or a signal came, before the source ended.
    Ended(FailureKind),
    /// It is empty, or not UTF-8.
    NoText,
}

/// The UTF-8 text `source` gives: an argument as it was written, a file or standard input with LF
/// line breaks and without those it ends with.
pub(super) fn read(
    source: &TextSource,
    deadline: &mut Instant,
    signals: &mut ArmedSignals,
) -> Result<String, Unread> {
    let path = match source {
        TextSource::Argument(text) => return Ok(text.clone()),
        TextSource::File(path) => Some(path.as_str()),
        TextSource::Stdin => None,
    };
    let bytes =
        command_interrupt::acquire_document(path, MAXIMUM_SEND_PASTE_BYTES, deadline, signals)
            .map_err(|failure| match failure {
                SourceFailure::Standard(failure) => Unread::Source(failure),
                SourceFailure::Timeout { .. } => Unread::Ended(FailureKind::Timeout),
                SourceFailure::Cancelled { .. } => Unread::Ended(FailureKind::Cancelled),
            })?;
    let text = String::from_utf8(bytes)
        .map_err(|_| Unread::NoText)?
        .replace("\r\n", "\n");
    let text = text.trim_end_matches(['\r', '\n']);
    if text.is_empty() {
        Err(Unread::NoText)
    } else {
        Ok(text.to_owned())
    }
}
