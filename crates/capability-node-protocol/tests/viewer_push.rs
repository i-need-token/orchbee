use orchbee_capability_node_protocol::*;
use std::{io::Cursor, num::NonZeroU64};

type TestResult = Result<(), Box<dyn std::error::Error>>;

/// A pushed Attach differs from a hinted one only in its action tag, 22 for 1, so a hinted Attach
/// keeps its earlier bytes.
#[test]
fn a_pushed_attach_changes_only_the_action_tag() -> TestResult {
    let request = |delivery| -> Result<TerminalViewerRequest, Box<dyn std::error::Error>> {
        Ok(TerminalViewerRequest {
            request_id: OperationId::from_bytes([1; 16])?,
            attachment_id: OperationId::from_bytes([5; 16])?,
            worker_id: WorkerId::from_bytes([6; 16])?,
            worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
            action: TerminalViewerAction::Attach {
                host_epoch: HostEpoch::from_bytes([3; 16])?,
                terminal_id: HostTerminalId::from_bytes([4; 16])?,
                delivery,
            },
        })
    };
    let hinted = encode_message(&CapabilityNodeMessage::TerminalViewerRequest(request(
        ViewerDelivery::Hinted,
    )?))?;
    let pushed = CapabilityNodeMessage::TerminalViewerRequest(request(ViewerDelivery::Pushed)?);
    let pushed_bytes = encode_message(&pushed)?;
    // The action tag follows the OBCN header, kind, request, Worker, generation and attachment.
    assert_eq!(hinted[65], 1);
    let mut expected = hinted;
    expected[65] = 22;
    assert_eq!(pushed_bytes, expected);
    assert_eq!(decode_message(&pushed_bytes)?, pushed);
    Ok(())
}

/// A pushed record rides its own envelope: `OBNP`, version 1, two reserved zero bytes, the
/// big-endian length of the attachment and record, then both. Its record is bounded as a Poll's.
#[test]
fn a_pushed_record_has_its_own_envelope_and_fails_closed_at_its_bounds() -> TestResult {
    let attachment_id = OperationId::from_bytes([9; 16])?;
    let record: Vec<u8> = (0..1000).map(|index| (index % 251) as u8).collect();
    let message = CapabilityNodeMessage::TerminalViewerRecordPushed(TerminalViewerRecordPushed {
        attachment_id,
        record: record.clone(),
    });
    let encoded = encode_message(&message)?;
    assert_eq!(&encoded[..8], b"OBNP\0\x01\0\0");
    assert_eq!(encoded[8..12], (16 + 1000_u32).to_be_bytes());
    assert_eq!(encoded[12..28], attachment_id.as_bytes());
    assert_eq!(&encoded[28..], record.as_slice());
    assert_eq!(decode_message(&encoded)?, message);

    // A reader finds the frame after it where the length says the record ends.
    let next = CapabilityNodeMessage::TerminalViewerRecordReady(TerminalViewerRecordReady {
        attachment_id,
    });
    let mut stream = encoded.clone();
    stream.extend_from_slice(&encode_message(&next)?);
    let mut stream = Cursor::new(stream);
    assert_eq!(read_message(&mut stream)?, message);
    assert_eq!(read_message(&mut stream)?, next);

    let smallest = TerminalViewerRecordPushed {
        attachment_id,
        record: vec![0; 64],
    };
    assert!(
        encode_message(&CapabilityNodeMessage::TerminalViewerRecordPushed(
            smallest.clone()
        ))
        .is_ok()
    );
    let too_small = TerminalViewerRecordPushed {
        record: vec![0; 63],
        ..smallest
    };
    assert!(
        encode_message(&CapabilityNodeMessage::TerminalViewerRecordPushed(
            too_small
        ))
        .is_err()
    );
    for length in [
        0,
        16 + 63,
        u32::try_from(16 + MAXIMUM_VIEWER_RECORD_BYTES + 1)?,
        u32::MAX,
    ] {
        let mut header = encoded[..12].to_vec();
        header[8..12].copy_from_slice(&length.to_be_bytes());
        assert!(matches!(
            read_message(&mut Cursor::new(header)),
            Err(ReadMessageError::Protocol(_))
        ));
    }
    for (offset, value) in [(5, 2), (6, 1), (7, 1)] {
        let mut changed = encoded.clone();
        changed[offset] = value;
        assert!(decode_message(&changed).is_err());
    }
    let mut trailing = encoded.clone();
    trailing.push(0);
    assert!(decode_message(&trailing).is_err());
    assert!(decode_message(&encoded[..encoded.len() - 1]).is_err());
    Ok(())
}
