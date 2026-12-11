use orchbee_capability_node_protocol::*;
use std::num::NonZeroU64;

type TestResult = Result<(), Box<dyn std::error::Error>>;

fn target() -> Result<HostTerminalIdentity, ProtocolError> {
    Ok(HostTerminalIdentity::new(
        HostCreationId::from_bytes([2; 16])?,
        HostEpoch::from_bytes([3; 16])?,
        HostTerminalId::from_bytes([4; 16])?,
    ))
}

fn version() -> ViewerFrameVersion {
    ViewerFrameVersion {
        generation: NonZeroU64::new(7).unwrap_or(NonZeroU64::MIN),
        revision: 9,
    }
}

/// A Sample that names a seen version is the Sample without one, tag 23 for 21, followed by that
/// version's generation and revision; one without keeps its earlier bytes.
#[test]
fn a_sample_naming_a_seen_version_changes_the_tag_and_adds_the_version() -> TestResult {
    let message = |seen| -> Result<CapabilityNodeMessage, Box<dyn std::error::Error>> {
        Ok(CapabilityNodeMessage::TerminalViewerRequest(
            TerminalViewerRequest {
                request_id: OperationId::from_bytes([1; 16])?,
                attachment_id: OperationId::from_bytes([5; 16])?,
                worker_id: WorkerId::from_bytes([6; 16])?,
                worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
                action: TerminalViewerAction::Sample {
                    target: target()?,
                    rows: ViewerSampleRows::Text,
                    seen,
                },
            },
        ))
    };
    let unseen = encode_message(&message(None)?)?;
    let seen = message(Some(version()))?;
    let seen_bytes = encode_message(&seen)?;
    // The action tag follows the OBCN header, kind, request, Worker, generation and attachment.
    assert_eq!(unseen[65], 21);
    let mut expected = unseen.clone();
    expected[65] = 23;
    expected.extend_from_slice(&7_u64.to_be_bytes());
    expected.extend_from_slice(&9_u64.to_be_bytes());
    let length = u16::from_be_bytes([unseen[6], unseen[7]]) + 16;
    expected[6..8].copy_from_slice(&length.to_be_bytes());
    assert_eq!(seen_bytes, expected);
    assert_eq!(decode_message(&seen_bytes)?, seen);

    // A zero generation names no version.
    let mut zero = seen_bytes.clone();
    let generation = zero.len() - 16;
    zero[generation..generation + 8].fill(0);
    assert!(decode_message(&zero).is_err());
    Ok(())
}

/// Only a sample's Poll step keeps its frame with the Worker: superseded by the sample's own
/// snapshot, or unchanged from the version the sample names. No other answer carries either.
#[test]
fn a_kept_frame_is_only_a_sample_polls_answer() -> TestResult {
    let id = OperationId::from_bytes([1; 16])?;
    let step = |byte, action, outcome| -> Result<ViewerSampleStep, ProtocolError> {
        Ok(ViewerSampleStep {
            request_id: OperationId::from_bytes([byte; 16])?,
            action,
            outcome,
        })
    };
    let target = target()?;
    let attach = TerminalViewerAction::Attach {
        host_epoch: target.host_epoch(),
        terminal_id: target.terminal_id(),
        delivery: ViewerDelivery::Hinted,
    };
    let superseded = step(
        8,
        TerminalViewerAction::Poll,
        TerminalViewerOutcome::FrameSuperseded,
    )?;
    let snapshot = step(
        9,
        TerminalViewerAction::NeedSnapshot {
            sequence: NonZeroU64::MIN,
            reason: ViewerSnapshotReason::StoreReset,
        },
        TerminalViewerOutcome::FeedbackAccepted,
    )?;
    let unchanged = step(
        10,
        TerminalViewerAction::Poll,
        TerminalViewerOutcome::FrameUnchanged,
    )?;
    let detach = step(
        11,
        TerminalViewerAction::Detach,
        TerminalViewerOutcome::Detached,
    )?;
    let steps = vec![
        step(7, attach, TerminalViewerOutcome::Attached)?,
        superseded.clone(),
        snapshot.clone(),
        unchanged,
        detach.clone(),
    ];
    let result = |outcome| {
        CapabilityNodeMessage::TerminalViewerResult(TerminalViewerResult {
            request_id: id,
            attachment_id: id,
            outcome,
        })
    };
    let sampled = result(TerminalViewerOutcome::Sampled(steps.clone()));
    assert_eq!(decode_message(&encode_message(&sampled)?)?, sampled);

    let sample = |seen| TerminalViewerAction::Sample {
        target,
        rows: ViewerSampleRows::Text,
        seen,
    };
    let outcome = TerminalViewerOutcome::Sampled(steps);
    assert!(sample(Some(version())).admits(&outcome));
    assert!(!sample(None).admits(&outcome));
    assert!(sample(None).admits(&TerminalViewerOutcome::Sampled(vec![
        superseded, snapshot, detach
    ])));
    for kept in [
        TerminalViewerOutcome::FrameSuperseded,
        TerminalViewerOutcome::FrameUnchanged,
    ] {
        let read = step(12, TerminalViewerAction::ReadProcessInfo, kept.clone())?;
        assert!(!sample(Some(version())).admits(&TerminalViewerOutcome::Sampled(vec![read])));
        assert!(!TerminalViewerAction::Poll.admits(&kept));
        assert!(encode_message(&result(kept)).is_err());
    }

    // Outside a sample the step tags 9 and 10 are no answer.
    let mut empty = encode_message(&result(TerminalViewerOutcome::Empty))?;
    // The outcome tag follows the OBCN header, kind, request and attachment.
    assert_eq!(empty[41], 2);
    for tag in [9, 10] {
        empty[41] = tag;
        assert!(decode_message(&empty).is_err());
    }
    Ok(())
}
