//! Carries one file chunk in the dedicated `OBNF` record beside the frame stream, since its
//! content passes the frame bound, and the Worker's answer as frame kind 47. It validates wire
//! fields without choosing a folder, a stored name, or writing anything.

use std::io::Read;
use std::num::NonZeroU64;

use super::PayloadReader;
use crate::{
    CapabilityNodeMessage, FilePathStyle, FileStageChunk, FileTransferId,
    MAXIMUM_FILE_STAGE_CHUNK_BYTES, MAXIMUM_FILE_STAGE_MEDIA_TYPE_BYTES,
    MAXIMUM_FILE_STAGE_NAME_BYTES, OperationId, ProtocolError, ReadMessageError, StoredFilePath,
    TerminalFileStageOutcome, TerminalFileStageRequest, TerminalFileStageResult, WorkerGeneration,
    WorkerId,
};

pub(super) const RESULT_KIND: u8 = 47;
const HEADER_BYTES: usize = 12;
const PREFIX: [u8; 8] = *b"OBNF\0\x01\0\0";
/// Request, Worker and transfer IDs, generation, offset, size, and the two length fields.
const BODY_PREFIX_BYTES: usize = 16 + 16 + 8 + 16 + 8 + 8 + 2 + 1;
const MAXIMUM_BODY_BYTES: usize = BODY_PREFIX_BYTES
    + MAXIMUM_FILE_STAGE_NAME_BYTES
    + MAXIMUM_FILE_STAGE_MEDIA_TYPE_BYTES
    + MAXIMUM_FILE_STAGE_CHUNK_BYTES;

const ACCEPTED: u8 = 1;
const STORED: u8 = 2;
const OUT_OF_ORDER: u8 = 3;
const NO_SPACE: u8 = 4;
const NOT_WRITTEN: u8 = 5;
const WORKER_UNAVAILABLE: u8 = 6;
const POSIX: u8 = 1;
const WINDOWS: u8 = 2;

pub(super) fn encode_request(request: &TerminalFileStageRequest) -> Result<Vec<u8>, ProtocolError> {
    let chunk = &request.chunk;
    let name = u16::try_from(chunk.name().len()).map_err(|_| ProtocolError::InvalidPayload)?;
    let media_type =
        u8::try_from(chunk.media_type().len()).map_err(|_| ProtocolError::InvalidPayload)?;
    let body_length =
        BODY_PREFIX_BYTES + chunk.name().len() + chunk.media_type().len() + chunk.content().len();
    let mut bytes = Vec::with_capacity(HEADER_BYTES + body_length);
    bytes.extend_from_slice(&PREFIX);
    bytes.extend_from_slice(
        &u32::try_from(body_length)
            .map_err(|_| ProtocolError::InvalidPayload)?
            .to_be_bytes(),
    );
    bytes.extend(request.request_id.as_bytes());
    bytes.extend(request.worker_id.as_bytes());
    bytes.extend(request.worker_generation.get().to_be_bytes());
    bytes.extend(chunk.transfer_id().as_bytes());
    bytes.extend(chunk.offset().to_be_bytes());
    bytes.extend(chunk.size().to_be_bytes());
    bytes.extend(name.to_be_bytes());
    bytes.extend(chunk.name().as_bytes());
    bytes.push(media_type);
    bytes.extend(chunk.media_type().as_bytes());
    bytes.extend(chunk.content());
    Ok(bytes)
}

pub(super) fn decode_request(record: &[u8]) -> Result<CapabilityNodeMessage, ProtocolError> {
    let header = record
        .get(..HEADER_BYTES)
        .ok_or(ProtocolError::InvalidPayload)?;
    let body_length = body_length(header)?;
    if record.len() != HEADER_BYTES + body_length {
        return Err(ProtocolError::InvalidPayload);
    }
    decode_body(&record[HEADER_BYTES..])
}

pub(super) fn read_request(
    reader: &mut impl Read,
    prefix: [u8; 8],
) -> Result<Result<CapabilityNodeMessage, ProtocolError>, ReadMessageError> {
    let mut header = [0; HEADER_BYTES];
    header[..8].copy_from_slice(&prefix);
    reader.read_exact(&mut header[8..])?;
    let body_length = body_length(&header)?;
    let mut body = vec![0; body_length];
    reader.read_exact(&mut body)?;
    Ok(decode_body(&body))
}

fn body_length(header: &[u8]) -> Result<usize, ProtocolError> {
    if header[..4] != PREFIX[..4] {
        return Err(ProtocolError::InvalidMagic);
    }
    let version = u16::from_be_bytes([header[4], header[5]]);
    if version != 1 {
        return Err(ProtocolError::IncompatibleVersion { received: version });
    }
    if header[6..8] != [0, 0] {
        return Err(ProtocolError::InvalidPayload);
    }
    let body_length = usize::try_from(u32::from_be_bytes(
        header[8..12]
            .try_into()
            .map_err(|_| ProtocolError::InvalidPayload)?,
    ))
    .map_err(|_| ProtocolError::InvalidPayload)?;
    if body_length < BODY_PREFIX_BYTES {
        return Err(ProtocolError::InvalidPayload);
    }
    if body_length > MAXIMUM_BODY_BYTES {
        return Err(ProtocolError::PayloadTooLarge {
            actual: body_length,
            maximum: MAXIMUM_BODY_BYTES,
        });
    }
    Ok(body_length)
}

fn decode_body(body: &[u8]) -> Result<CapabilityNodeMessage, ProtocolError> {
    let mut reader = PayloadReader::whole(body);
    let request_id = OperationId::from_bytes(reader.read_array()?)?;
    let worker_id = WorkerId::from_bytes(reader.read_array()?)?;
    let worker_generation = WorkerGeneration::new(
        NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?,
    );
    let transfer_id = FileTransferId::from_bytes(reader.read_array()?)?;
    let offset = reader.read_u64()?;
    let size = reader.read_u64()?;
    let name_length = usize::from(reader.read_u16()?);
    let name = std::str::from_utf8(reader.read_slice(name_length)?)
        .map_err(|_| ProtocolError::InvalidPayload)?
        .to_owned();
    let media_type_length = usize::from(reader.read_u8()?);
    let media_type = std::str::from_utf8(reader.read_slice(media_type_length)?)
        .map_err(|_| ProtocolError::InvalidPayload)?
        .to_owned();
    let consumed = BODY_PREFIX_BYTES + name_length + media_type_length;
    let content = body
        .get(consumed..)
        .ok_or(ProtocolError::InvalidPayload)?
        .to_vec();
    let chunk = FileStageChunk::new(transfer_id, offset, size, name, media_type, content)?;
    Ok(CapabilityNodeMessage::TerminalFileStageRequest(
        TerminalFileStageRequest {
            request_id,
            worker_id,
            worker_generation,
            chunk,
        },
    ))
}

pub(super) fn encode_result(result: &TerminalFileStageResult) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(32);
    bytes.push(RESULT_KIND);
    bytes.extend(result.request_id.as_bytes());
    match &result.outcome {
        TerminalFileStageOutcome::Accepted => bytes.push(ACCEPTED),
        TerminalFileStageOutcome::Stored { path, style } => {
            bytes.push(STORED);
            bytes.push(match style {
                FilePathStyle::Posix => POSIX,
                FilePathStyle::Windows => WINDOWS,
            });
            // A stored path holds at most 4,096 bytes, so its length fits.
            bytes.extend((path.as_str().len() as u16).to_be_bytes());
            bytes.extend(path.as_str().as_bytes());
        }
        TerminalFileStageOutcome::OutOfOrder => bytes.push(OUT_OF_ORDER),
        TerminalFileStageOutcome::NoSpace => bytes.push(NO_SPACE),
        TerminalFileStageOutcome::NotWritten => bytes.push(NOT_WRITTEN),
        TerminalFileStageOutcome::WorkerUnavailable => bytes.push(WORKER_UNAVAILABLE),
    }
    bytes
}

pub(super) fn decode_result(payload: &[u8]) -> Result<TerminalFileStageResult, ProtocolError> {
    let mut reader = PayloadReader::after_kind(payload, RESULT_KIND)?;
    let request_id = OperationId::from_bytes(reader.read_array()?)?;
    let outcome = match reader.read_u8()? {
        ACCEPTED => TerminalFileStageOutcome::Accepted,
        STORED => {
            let style = match reader.read_u8()? {
                POSIX => FilePathStyle::Posix,
                WINDOWS => FilePathStyle::Windows,
                _ => return Err(ProtocolError::InvalidPayload),
            };
            let length = usize::from(reader.read_u16()?);
            let path = std::str::from_utf8(reader.read_slice(length)?)
                .map_err(|_| ProtocolError::InvalidPayload)?;
            TerminalFileStageOutcome::Stored {
                path: StoredFilePath::new(path.to_owned())?,
                style,
            }
        }
        OUT_OF_ORDER => TerminalFileStageOutcome::OutOfOrder,
        NO_SPACE => TerminalFileStageOutcome::NoSpace,
        NOT_WRITTEN => TerminalFileStageOutcome::NotWritten,
        WORKER_UNAVAILABLE => TerminalFileStageOutcome::WorkerUnavailable,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    Ok(TerminalFileStageResult {
        request_id,
        outcome,
    })
}
