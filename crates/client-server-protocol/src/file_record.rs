//! Encodes and decodes one bounded OBCF file record with exact request, attachment and transfer
//! fields before admitting its name, media type and content. It neither stores the file nor
//! chooses where it goes.

use std::io::Read;

use crate::{
    ClientMessage, FileTransferId, MAXIMUM_FILE_CHUNK_BYTES, MAXIMUM_FILE_MEDIA_TYPE_BYTES,
    MAXIMUM_FILE_NAME_BYTES, ProtocolError, ReadMessageError, RequestId, TerminalFileRequest,
    ViewerId,
    record_identities::{identity, identity_bytes},
};

pub const FILE_RECORD_MAGIC: [u8; 4] = *b"OBCF";

const HEADER: usize = 12;
const PREFIX: [u8; 8] = *b"OBCF\0\x01\0\0";
/// Request, attachment and transfer IDs, offset, size, and the two length fields.
const BODY_PREFIX: usize = 16 + 16 + 16 + 8 + 8 + 2 + 1;
const MAXIMUM_BODY: usize = BODY_PREFIX
    + MAXIMUM_FILE_NAME_BYTES
    + MAXIMUM_FILE_MEDIA_TYPE_BYTES
    + MAXIMUM_FILE_CHUNK_BYTES;

pub(crate) fn encode(request: &TerminalFileRequest) -> Result<Vec<u8>, ProtocolError> {
    let name = u16::try_from(request.name().len()).map_err(|_| ProtocolError::InvalidPayload)?;
    let media_type =
        u8::try_from(request.media_type().len()).map_err(|_| ProtocolError::InvalidPayload)?;
    let length =
        BODY_PREFIX + request.name().len() + request.media_type().len() + request.content().len();
    let mut bytes = Vec::with_capacity(HEADER + length);
    bytes.extend_from_slice(&PREFIX);
    bytes.extend_from_slice(
        &u32::try_from(length)
            .map_err(|_| ProtocolError::InvalidPayload)?
            .to_be_bytes(),
    );
    bytes.extend_from_slice(&identity_bytes(request.request_id())?);
    bytes.extend_from_slice(&identity_bytes(request.attachment_id())?);
    bytes.extend_from_slice(&identity_bytes(request.transfer_id())?);
    bytes.extend_from_slice(&request.offset().to_be_bytes());
    bytes.extend_from_slice(&request.size().to_be_bytes());
    bytes.extend_from_slice(&name.to_be_bytes());
    bytes.extend_from_slice(request.name().as_bytes());
    bytes.push(media_type);
    bytes.extend_from_slice(request.media_type().as_bytes());
    bytes.extend_from_slice(request.content());
    Ok(bytes)
}

pub(crate) fn decode(bytes: &[u8]) -> Result<ClientMessage, ProtocolError> {
    let header = bytes.get(..HEADER).ok_or(ProtocolError::InvalidPayload)?;
    let length = body_length(header)?;
    if bytes.len() != HEADER + length {
        return Err(ProtocolError::InvalidPayload);
    }
    decode_body(&bytes[HEADER..])
}

pub(crate) fn read(
    reader: &mut impl Read,
    prefix: [u8; 8],
) -> Result<ClientMessage, ReadMessageError> {
    let mut header = [0; HEADER];
    header[..8].copy_from_slice(&prefix);
    reader.read_exact(&mut header[8..])?;
    let length = body_length(&header)?;
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    decode_body(&body).map_err(Into::into)
}

fn body_length(header: &[u8]) -> Result<usize, ProtocolError> {
    if header[..4] != PREFIX[..4] {
        return Err(ProtocolError::InvalidMagic);
    }
    let version = u16::from_be_bytes([header[4], header[5]]);
    if version != 1 {
        return Err(ProtocolError::IncompatibleFrameVersion { received: version });
    }
    if header[6..8] != [0, 0] {
        return Err(ProtocolError::InvalidPayload);
    }
    let length = usize::try_from(u32::from_be_bytes(
        header[8..12]
            .try_into()
            .map_err(|_| ProtocolError::InvalidPayload)?,
    ))
    .map_err(|_| ProtocolError::InvalidPayload)?;
    if length < BODY_PREFIX {
        return Err(ProtocolError::InvalidPayload);
    }
    if length > MAXIMUM_BODY {
        return Err(ProtocolError::PayloadTooLarge {
            actual: length,
            maximum: MAXIMUM_BODY,
        });
    }
    Ok(length)
}

fn decode_body(body: &[u8]) -> Result<ClientMessage, ProtocolError> {
    let request_id = identity::<RequestId>(body.get(..16))?;
    let attachment_id = identity::<ViewerId>(body.get(16..32))?;
    let transfer_id = identity::<FileTransferId>(body.get(32..48))?;
    let offset = u64_at(body, 48)?;
    let size = u64_at(body, 56)?;
    let name_length = usize::from(u16::from_be_bytes(
        body.get(64..66)
            .ok_or(ProtocolError::InvalidPayload)?
            .try_into()
            .map_err(|_| ProtocolError::InvalidPayload)?,
    ));
    let name_end = 66 + name_length;
    let name = text(body.get(66..name_end))?;
    let media_type_length = usize::from(*body.get(name_end).ok_or(ProtocolError::InvalidPayload)?);
    let media_type_end = name_end + 1 + media_type_length;
    let media_type = text(body.get(name_end + 1..media_type_end))?;
    let content = body
        .get(media_type_end..)
        .ok_or(ProtocolError::InvalidPayload)?
        .to_vec();
    TerminalFileRequest::new(
        request_id,
        attachment_id,
        transfer_id,
        offset,
        size,
        name,
        media_type,
        content,
    )
    .map(ClientMessage::TerminalFile)
}

fn u64_at(body: &[u8], start: usize) -> Result<u64, ProtocolError> {
    Ok(u64::from_be_bytes(
        body.get(start..start + 8)
            .ok_or(ProtocolError::InvalidPayload)?
            .try_into()
            .map_err(|_| ProtocolError::InvalidPayload)?,
    ))
}

fn text(bytes: Option<&[u8]>) -> Result<String, ProtocolError> {
    std::str::from_utf8(bytes.ok_or(ProtocolError::InvalidPayload)?)
        .map(str::to_owned)
        .map_err(|_| ProtocolError::InvalidPayload)
}
