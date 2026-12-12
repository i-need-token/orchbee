use std::{io::Cursor, num::NonZeroU64};

use orchbee_capability_node_protocol::{
    CapabilityNodeMessage, FilePathStyle, FileStageChunk, FileTransferId, OperationId,
    ProtocolError, ReadMessageError, StoredFilePath, TerminalFileStageOutcome,
    TerminalFileStageRequest, TerminalFileStageResult, WorkerGeneration, WorkerId, decode_message,
    encode_message, read_message,
};

type TestResult<T = ()> = Result<T, Box<dyn std::error::Error>>;

const HEADER: usize = 12;
const PREFIX: usize = 75;
const MAXIMUM_BODY: usize = PREFIX + 1024 + 127 + 262_144;

fn request(
    offset: u64,
    size: u64,
    name: &str,
    content: Vec<u8>,
) -> TestResult<CapabilityNodeMessage> {
    Ok(CapabilityNodeMessage::TerminalFileStageRequest(
        TerminalFileStageRequest {
            request_id: OperationId::from_bytes([1; 16])?,
            worker_id: WorkerId::from_bytes([2; 16])?,
            worker_generation: WorkerGeneration::new(
                NonZeroU64::new(9).ok_or(ProtocolError::InvalidPayload)?,
            ),
            chunk: FileStageChunk::new(
                FileTransferId::from_bytes([3; 16])?,
                offset,
                size,
                name.to_owned(),
                "image/png".to_owned(),
                content,
            )?,
        },
    ))
}

#[test]
fn file_stage_record_round_trips_and_streams_as_obnf() -> TestResult {
    let message = request(
        262_144,
        262_150,
        "Screen Shot 2026.png",
        vec![0, 0x1b, 0xff, 7, 8, 9],
    )?;
    let record = encode_message(&message)?;
    assert!(record.starts_with(b"OBNF\0\x01\0\0"));
    assert_eq!(record.len(), HEADER + PREFIX + 20 + 9 + 6);
    assert_eq!(decode_message(&record)?, message);

    let mut stream = record.clone();
    stream.extend_from_slice(&record);
    let mut reader = Cursor::new(stream);
    assert_eq!(read_message(&mut reader)?, message);
    assert_eq!(read_message(&mut reader)?, message);

    let largest = request(0, 64 * 1024 * 1024, &"n".repeat(1024), vec![1; 262_144])?;
    let record = encode_message(&largest)?;
    assert_eq!(record.len(), HEADER + PREFIX + 1024 + 9 + 262_144);
    assert_eq!(decode_message(&record)?, largest);
    Ok(())
}

#[test]
fn file_stage_record_refuses_chunks_outside_the_bounds() -> TestResult {
    let transfer = FileTransferId::from_bytes([3; 16])?;
    let chunk = |offset, size, content: Vec<u8>| {
        FileStageChunk::new(
            transfer,
            offset,
            size,
            String::new(),
            String::new(),
            content,
        )
    };
    assert!(chunk(0, 64 * 1024 * 1024 + 1, vec![1]).is_err());
    assert!(chunk(0, 300_000, vec![1; 262_145]).is_err());
    assert!(chunk(5, 6, vec![1, 2]).is_err());
    assert!(chunk(0, 1, Vec::new()).is_err());
    assert!(chunk(u64::MAX, u64::MAX, vec![1]).is_err());
    assert!(chunk(0, 0, Vec::new())?.completes());
    assert!(
        FileStageChunk::new(transfer, 0, 1, "a\0b".to_owned(), String::new(), vec![1]).is_err()
    );
    assert!(
        FileStageChunk::new(
            transfer,
            0,
            1,
            String::new(),
            "image/ png".to_owned(),
            vec![1]
        )
        .is_err()
    );

    let record = encode_message(&request(0, 3, "a.png", vec![1, 2, 3])?)?;
    let mut oversized = record.clone();
    oversized[8..12].copy_from_slice(&((MAXIMUM_BODY + 1) as u32).to_be_bytes());
    assert!(matches!(
        read_message(&mut Cursor::new(oversized)),
        Err(ReadMessageError::Protocol(ProtocolError::PayloadTooLarge { maximum, .. }))
            if maximum == MAXIMUM_BODY
    ));

    let mut past_size = record.clone();
    past_size[HEADER + 64..HEADER + 72].copy_from_slice(&2_u64.to_be_bytes());
    assert_eq!(
        decode_message(&past_size),
        Err(ProtocolError::InvalidPayload)
    );

    let mut zero_transfer = record.clone();
    zero_transfer[HEADER + 40..HEADER + 56].fill(0);
    assert_eq!(
        decode_message(&zero_transfer),
        Err(ProtocolError::InvalidIdentity)
    );

    let mut long_name = record.clone();
    long_name[HEADER + 72..HEADER + 74].copy_from_slice(&200_u16.to_be_bytes());
    assert_eq!(
        decode_message(&long_name),
        Err(ProtocolError::InvalidPayload)
    );

    let mut trailing = record;
    trailing.push(0);
    assert_eq!(
        decode_message(&trailing),
        Err(ProtocolError::InvalidPayload)
    );
    Ok(())
}

#[test]
fn file_stage_result_round_trips_every_outcome() -> TestResult {
    for outcome in [
        TerminalFileStageOutcome::Accepted,
        TerminalFileStageOutcome::Stored {
            path: StoredFilePath::new("/tmp/orchbee-paste-501/image.png".to_owned())?,
            style: FilePathStyle::Posix,
        },
        TerminalFileStageOutcome::Stored {
            path: StoredFilePath::new(
                r"C:\Users\a b\AppData\Local\Temp\orchbee-paste\x.pdf".to_owned(),
            )?,
            style: FilePathStyle::Windows,
        },
        TerminalFileStageOutcome::OutOfOrder,
        TerminalFileStageOutcome::NoSpace,
        TerminalFileStageOutcome::NotWritten,
        TerminalFileStageOutcome::WorkerUnavailable,
    ] {
        let message = CapabilityNodeMessage::TerminalFileStageResult(TerminalFileStageResult {
            request_id: OperationId::from_bytes([4; 16])?,
            outcome,
        });
        let encoded = encode_message(&message)?;
        assert_eq!(encoded[8], 47);
        assert_eq!(decode_message(&encoded)?, message);
    }

    let accepted = encode_message(&CapabilityNodeMessage::TerminalFileStageResult(
        TerminalFileStageResult {
            request_id: OperationId::from_bytes([4; 16])?,
            outcome: TerminalFileStageOutcome::Accepted,
        },
    ))?;
    let mut unknown = accepted.clone();
    let last = unknown.len() - 1;
    unknown[last] = 7;
    assert_eq!(decode_message(&unknown), Err(ProtocolError::InvalidPayload));
    assert!(StoredFilePath::new(String::new()).is_err());
    assert!(StoredFilePath::new("x".repeat(4097)).is_err());
    Ok(())
}
