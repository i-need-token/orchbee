//! Screen-gated send witness: a `Screen` request is one Host `ScreenGatedKeyInput` between the
//! transient attach and detach; each screen refusal comes back with its state and zero progress,
//! leaves the attachment detached and serves the next send; a hold is accepted with zero bytes;
//! and a Host without `screen-gated-send` is refused before any record reaches it. A `Region`
//! request is one Host `RegionGatedKeyInput` carrying its key and rows, and a Host without
//! `region-gated-send` gets nothing.
use super::super::*;
use orchbee_capability_node_protocol::{
    HostCreationId, HostTerminalId, HostTerminalIdentity, OperationId, SendCleanupStatus, SendKey,
    SendKeyStroke, SendPasteContent, SendPrecondition, SendProgress, SendRecord, SendRecords,
    SendRegionGate, SendRegionKey, SendRejection, SendScreenGate, SendScreenState, SendStrokeKey,
    TerminalSendOutcome, TerminalSendRequest, WorkerGeneration, WorkerId,
};
use orchbee_terminal_protocol::{
    AttachmentCapabilities, AttachmentControl, AttachmentId, ConnectionControl, Envelope,
    HostEpoch, InputAccepted, InputMessage, MessageRole, PayloadEncoding, RegionGatedAction,
    RegionGatedKey, ScreenGatedAction, ScreenGatedKey, ScreenGatedKeyInput, ScreenGatedKeyRequest,
    ScreenGatedProcess, TRANSPORT_ENVELOPE_HEADER_BYTES, TypedFailure, decode_attachment_control,
    decode_input_message, decode_transport_envelope, encode_attachment_control,
    encode_connection_control, encode_input_message, encode_transport_envelope,
};
use std::{
    cell::RefCell,
    error::Error,
    io::{Read, Write},
    num::{NonZeroU8, NonZeroU16, NonZeroU32, NonZeroU64},
    rc::Rc,
    thread,
};

type TestResult<T = ()> = Result<T, Box<dyn Error>>;
type PeerResult<T = ()> = Result<T, Box<dyn Error + Send + Sync>>;

const EPOCH: [u8; 16] = [4; 16];
const TERMINAL: [u8; 16] = [5; 16];
const REVISION: u64 = 9;

fn host(screen_gated_send: bool) -> TestResult<(HostBrokerConnection, UnixStream)> {
    let (stream, peer) = UnixStream::pair()?;
    Ok((
        HostBrokerConnection {
            endpoint: std::path::PathBuf::new(),
            host_epoch: HostEpoch::from_bytes(EPOCH)?,
            prompt_gated_input: true,
            terminal_lifecycle_read: false,
            terminal_processes: false,
            resume_evidence: false,
            screen_gated_send,
            screen_gated_prompt: false,
            region_gated_send: false,
            keeper: crate::host_connection::KeeperTerms::default(),
            keeper_events: std::cell::Cell::default(),
            background_programs: false,
            paste_events: false,
            program_exits: std::cell::RefCell::default(),
            negotiated_limits: NegotiatedHostLimits {
                frame_bytes: 1_048_576,
                input_bytes: 4096,
                row_window_bytes: 4096,
            },
            stream,
            viewers: RefCell::new(viewers::HostViewers::default()),
            controllers: RefCell::new(controllers::HostControllers::default()),
            retired_targets: RefCell::new(target_cleanup::RetiredTargets::default()),
            left_copies: RefCell::default(),
            titles: std::rc::Rc::default(),
            ended: std::cell::RefCell::default(),
            programs: std::cell::RefCell::default(),
            host_colors: RefCell::new(crate::host_connection::HostColors::default()),
            drain: Rc::new(RefCell::new(crate::agent_drain::AgentDrain::new())),
            pacing: crate::host_connection::Pacing::default(),
            inbound: Default::default(),
        },
        peer,
    ))
}

fn enter() -> TestResult<SendRecord> {
    Ok(SendRecord::Stroke(SendKeyStroke::new(
        SendStrokeKey::Named(SendKey::Enter),
        0,
    )?))
}

/// The gate the Server decided on for the Enter: the frame it read and the process it answers.
fn gate() -> TestResult<SendScreenGate> {
    Ok(SendScreenGate {
        pid: NonZeroU32::new(4242).ok_or("zero process")?,
        creation_time: 77,
        generation: NonZeroU64::MIN,
        revision: 12,
        first_revision: 11,
    })
}

fn screen_request(request: u8, precondition: SendPrecondition) -> TestResult<TerminalSendRequest> {
    Ok(TerminalSendRequest {
        request_id: OperationId::from_bytes([request; 16])?,
        worker_id: WorkerId::from_bytes([3; 16])?,
        worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
        target: HostTerminalIdentity::new(
            HostCreationId::from_bytes([6; 16])?,
            orchbee_capability_node_protocol::HostEpoch::from_bytes(EPOCH)?,
            HostTerminalId::from_bytes(TERMINAL)?,
        ),
        attachment_id: OperationId::from_bytes([request.wrapping_add(100); 16])?,
        precondition,
        records: SendRecords::new(vec![enter()?])?,
    })
}

fn execute(
    request: TerminalSendRequest,
    host: &HostBrokerConnection,
) -> TestResult<TerminalSendOutcome> {
    let (server, _quiet) = UnixStream::pair()?;
    let execution = crate::terminal_send_operation::execute(
        request,
        orchbee_local_worker_protocol::WorkerId::from_bytes([3; 16]),
        NonZeroU64::MIN,
        host,
        &server,
    )?;
    assert!(!execution.host_failed);
    Ok(execution.result.outcome())
}

fn read_record(peer: &mut UnixStream) -> PeerResult<Vec<u8>> {
    let mut header = [0_u8; TRANSPORT_ENVELOPE_HEADER_BYTES];
    peer.read_exact(&mut header)?;
    let length = usize::try_from(u32::from_le_bytes(header[8..12].try_into()?))?;
    let mut record = vec![0_u8; length];
    record[..TRANSPORT_ENVELOPE_HEADER_BYTES].copy_from_slice(&header);
    peer.read_exact(&mut record[TRANSPORT_ENVELOPE_HEADER_BYTES..])?;
    Ok(record)
}

fn reply(
    peer: &mut UnixStream,
    request: &[u8],
    kind: u16,
    role: MessageRole,
    payload: &[u8],
) -> PeerResult {
    let request = decode_transport_envelope(request)?;
    peer.write_all(&encode_transport_envelope(&Envelope {
        correlation_id: request.correlation_id,
        host_epoch: request.host_epoch,
        kind,
        optional_message: false,
        payload,
        payload_encoding: PayloadEncoding::ControlJson,
        protocol: request.protocol,
        role,
    })?)?;
    Ok(())
}

/// Serves one gated send: the attach, one input that `answer` replies to, then the Detach, which
/// the scripted Host accepts. Returns the input the Host received.
fn serve_one_send(
    peer: &mut UnixStream,
    answer: impl FnOnce(&InputMessage) -> PeerResult<(u16, MessageRole, Vec<u8>)>,
) -> PeerResult<InputMessage> {
    let record = read_record(peer)?;
    let envelope = decode_transport_envelope(&record)?;
    let AttachmentControl::AttachTerminal(attach) =
        decode_attachment_control(envelope.kind, envelope.role, envelope.payload)?
    else {
        return Err("the send did not open with AttachTerminal".into());
    };
    let accepted = encode_attachment_control(&AttachmentControl::AttachmentCapabilities(
        AttachmentCapabilities {
            attachment_id: attach.attachment_id,
            capability_revision: NonZeroU64::new(REVISION).ok_or("zero revision")?,
            capabilities: attach.capabilities,
            resize_lease: false,
            terminal_id: attach.terminal_id,
        },
    ))?;
    reply(
        peer,
        &record,
        accepted.kind,
        accepted.role,
        &accepted.payload,
    )?;

    let record = read_record(peer)?;
    let envelope = decode_transport_envelope(&record)?;
    assert_eq!(envelope.payload_encoding, PayloadEncoding::RawBytes);
    let input = decode_input_message(envelope.kind, envelope.role, envelope.payload)?;
    let (kind, role, payload) = answer(&input)?;
    reply(peer, &record, kind, role, &payload)?;

    let record = read_record(peer)?;
    let envelope = decode_transport_envelope(&record)?;
    let AttachmentControl::DetachTerminal(target) =
        decode_attachment_control(envelope.kind, envelope.role, envelope.payload)?
    else {
        return Err("the send did not close with DetachTerminal".into());
    };
    let released = encode_attachment_control(&AttachmentControl::DetachTerminalAccepted(target))?;
    reply(
        peer,
        &record,
        released.kind,
        released.role,
        &released.payload,
    )?;
    Ok(input)
}

/// Accepts the gated input, typing `bytes` of it.
fn accept(input: &InputMessage, bytes: u32) -> PeerResult<(u16, MessageRole, Vec<u8>)> {
    let (attachment_id, capability_revision) = match input {
        InputMessage::ScreenGatedKeyInput(key) => (key.attachment_id, key.capability_revision),
        InputMessage::RegionGatedKeyInput(key) => (key.attachment_id, key.capability_revision),
        _ => return Err("the send did not type one gated input".into()),
    };
    let accepted = encode_input_message(&InputMessage::InputAccepted(InputAccepted {
        accepted_bytes: bytes,
        attachment_id,
        capability_revision,
    }))?;
    Ok((accepted.kind, accepted.role, accepted.payload))
}

/// Refuses the input with the Host's typed failure for one screen rule.
fn refuse(code: &str) -> PeerResult<(u16, MessageRole, Vec<u8>)> {
    let failure = encode_connection_control(&ConnectionControl::TypedFailure(TypedFailure {
        code: code.to_owned(),
        message: "the screen refused the key".to_owned(),
        retryable: false,
        reason: None,
    }))?;
    Ok((failure.kind, failure.role, failure.payload))
}

#[test]
fn screen_send_types_one_gated_key_and_reports_the_host_bytes() -> TestResult {
    let (host, mut peer) = host(true)?;
    let served = thread::spawn(move || -> PeerResult<InputMessage> {
        serve_one_send(&mut peer, |key| accept(key, 2))
    });
    assert_eq!(
        execute(
            screen_request(20, SendPrecondition::Screen(gate()?))?,
            &host
        )?,
        TerminalSendOutcome::Accepted {
            progress: SendProgress::complete(1, 2),
            cleanup: SendCleanupStatus::Confirmed,
        }
    );
    let input = served
        .join()
        .map_err(|_| "the scripted Host panicked")?
        .map_err(|error| -> Box<dyn Error> { error })?;
    let InputMessage::ScreenGatedKeyInput(key) = input else {
        return Err("the scripted Host received a non-screen input".into());
    };
    assert_eq!(key.attachment_id, AttachmentId::from_bytes([120; 16])?);
    assert_eq!(
        key.action,
        ScreenGatedAction::Key(ScreenGatedKeyRequest {
            key: ScreenGatedKey::Enter,
            process: ScreenGatedProcess {
                pid: NonZeroU32::new(4242).ok_or("zero process")?,
                creation_time: 77,
            },
            generation: NonZeroU64::MIN,
            revision: 12,
            first_revision: 11,
        })
    );
    Ok(())
}

#[test]
fn every_screen_refusal_types_nothing_and_keeps_the_carrier_for_the_next_send() -> TestResult {
    const REFUSALS: [(&str, SendScreenState); 6] = [
        ("screen-agent-gone", SendScreenState::AgentGone),
        ("screen-changed", SendScreenState::Changed),
        ("screen-already-typed", SendScreenState::AlreadyTyped),
        ("screen-input-pending", SendScreenState::InputPending),
        ("screen-person-input", SendScreenState::PersonInput),
        ("screen-person-recent", SendScreenState::PersonRecent),
    ];
    let (host, mut peer) = host(true)?;
    let served = thread::spawn(move || -> PeerResult {
        for (code, _) in REFUSALS {
            serve_one_send(&mut peer, |_| refuse(code))?;
        }
        serve_one_send(&mut peer, |key| accept(key, 2))?;
        Ok(())
    });
    for (index, (_, state)) in REFUSALS.into_iter().enumerate() {
        let request = screen_request(30 + index as u8, SendPrecondition::Screen(gate()?))?;
        assert_eq!(
            execute(request, &host)?,
            TerminalSendOutcome::Rejected {
                reason: SendRejection::ScreenRefused(state),
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::Confirmed,
            }
        );
    }
    assert_eq!(
        execute(
            screen_request(40, SendPrecondition::Screen(gate()?))?,
            &host
        )?,
        TerminalSendOutcome::Accepted {
            progress: SendProgress::complete(1, 2),
            cleanup: SendCleanupStatus::Confirmed,
        }
    );
    served
        .join()
        .map_err(|_| "the scripted Host panicked")?
        .map_err(|error| -> Box<dyn Error> { error })?;
    assert!(host.pending_detaches().is_empty());
    assert_eq!(host.pacing.failure(), None);
    Ok(())
}

#[test]
fn screen_hold_types_nothing_and_is_accepted_with_zero_bytes() -> TestResult {
    let (host, mut peer) = host(true)?;
    let served = thread::spawn(move || -> PeerResult<InputMessage> {
        serve_one_send(&mut peer, |key| accept(key, 0))
    });
    assert_eq!(
        execute(screen_request(50, SendPrecondition::ScreenHold)?, &host)?,
        TerminalSendOutcome::Accepted {
            progress: SendProgress::complete(1, 0),
            cleanup: SendCleanupStatus::Confirmed,
        }
    );
    let input = served
        .join()
        .map_err(|_| "the scripted Host panicked")?
        .map_err(|error| -> Box<dyn Error> { error })?;
    let InputMessage::ScreenGatedKeyInput(key) = input else {
        return Err("the scripted Host received a non-screen input".into());
    };
    assert_eq!(key.action, ScreenGatedAction::Hold);
    Ok(())
}

#[test]
fn screen_send_to_an_ungated_host_is_refused_before_any_record() -> TestResult {
    let (host, mut peer) = host(false)?;
    for (request, precondition) in [
        (60, SendPrecondition::Screen(gate()?)),
        (61, SendPrecondition::ScreenHold),
    ] {
        assert_eq!(
            execute(screen_request(request, precondition)?, &host)?,
            TerminalSendOutcome::Rejected {
                reason: SendRejection::HostScreenGateUnsupported,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::NotNeeded,
            }
        );
    }
    drop(host);
    let mut written = Vec::new();
    peer.read_to_end(&mut written)?;
    assert!(written.is_empty(), "the ungated Host received {written:?}");
    Ok(())
}

#[test]
fn a_screen_prompt_is_one_host_exchange_and_requires_the_prompt_capability() -> TestResult {
    let prompt = "继续";
    let mut request = screen_request(71, SendPrecondition::Screen(gate()?))?;
    request.records = SendRecords::new(vec![
        SendRecord::Paste {
            content: SendPasteContent::new(prompt.as_bytes().to_vec())?,
        },
        SendRecord::Stroke(SendKeyStroke::new(SendStrokeKey::Named(SendKey::Right), 0)?),
        enter()?,
    ])?;
    {
        let (old_host, mut peer) = host(true)?;
        assert_eq!(
            execute(request.clone(), &old_host)?,
            TerminalSendOutcome::Rejected {
                reason: SendRejection::HostScreenGateUnsupported,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::NotNeeded,
            }
        );
        drop(old_host);
        let mut written = Vec::new();
        peer.read_to_end(&mut written)?;
        assert!(written.is_empty());
    }

    let (mut host, mut peer) = host(true)?;
    host.screen_gated_prompt = true;
    let served = thread::spawn(move || serve_one_send(&mut peer, |key| accept(key, 19)));
    assert_eq!(
        execute(request, &host)?,
        TerminalSendOutcome::Accepted {
            progress: SendProgress::complete(3, 19),
            cleanup: SendCleanupStatus::Confirmed,
        }
    );
    let input = served
        .join()
        .map_err(|_| "the scripted Host panicked")?
        .map_err(|error| -> Box<dyn Error> { error })?;
    assert!(matches!(
        input,
        InputMessage::ScreenGatedKeyInput(ScreenGatedKeyInput {
            action: ScreenGatedAction::Prompt { content, right_arrow: true, .. }, ..
        }) if content == prompt
    ));
    Ok(())
}

#[test]
fn region_send_types_one_region_key_and_needs_the_host_gate() -> TestResult {
    let nonzero = |value| NonZeroU16::new(value).ok_or("zero geometry");
    let gate = SendRegionGate {
        pid: NonZeroU32::new(4242).ok_or("zero process")?,
        creation_time: NonZeroU64::new(77).ok_or("zero creation time")?,
        generation: NonZeroU64::MIN,
        revision: 12,
        age_milliseconds: 250,
        columns: nonzero(80)?,
        rows: nonzero(24)?,
        first_row: 20,
        row_count: nonzero(3)?,
        digest: [7; 32],
    };
    let mut request = screen_request(40, SendPrecondition::Region(gate))?;
    request.records = SendRecords::new(vec![SendRegionKey::Down.record(); 3])?;
    {
        let (old_host, mut peer) = host(true)?;
        assert_eq!(
            execute(request.clone(), &old_host)?,
            TerminalSendOutcome::Rejected {
                reason: SendRejection::HostScreenGateUnsupported,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::NotNeeded,
            }
        );
        drop(old_host);
        let mut written = Vec::new();
        peer.read_to_end(&mut written)?;
        assert!(written.is_empty());
    }

    let (mut host, mut peer) = host(true)?;
    host.region_gated_send = true;
    let served = thread::spawn(move || serve_one_send(&mut peer, |input| accept(input, 2)));
    assert_eq!(
        execute(request, &host)?,
        TerminalSendOutcome::Accepted {
            progress: SendProgress::complete(3, 2),
            cleanup: SendCleanupStatus::Confirmed,
        }
    );
    let input = served
        .join()
        .map_err(|_| "the scripted Host panicked")?
        .map_err(|error| -> Box<dyn Error> { error })?;
    let InputMessage::RegionGatedKeyInput(key) = input else {
        return Err("the scripted Host received a non-region input".into());
    };
    assert_eq!(
        key.action,
        RegionGatedAction::Key {
            key: RegionGatedKey::ARROW_DOWN,
            count: NonZeroU8::MIN.saturating_add(2),
        }
    );
    let sent = key.request;
    assert_eq!((sent.pid.get(), sent.creation_time.get()), (4242, 77));
    assert_eq!((sent.revision, sent.age_milliseconds), (12, 250));
    assert_eq!(
        (
            sent.region.columns.get(),
            sent.region.rows.get(),
            sent.region.first_row,
            sent.region.row_count.get(),
            sent.region.digest
        ),
        (80, 24, 20, 3, [7; 32])
    );
    Ok(())
}
